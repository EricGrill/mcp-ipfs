import { randomUUID } from 'node:crypto';

export type JobStatus = 'pending' | 'running' | 'completed' | 'failed';

export interface JobProgress {
  current: number;
  total: number;
  message: string;
}

export interface Job {
  id: string;
  type: string;
  status: JobStatus;
  progress?: JobProgress;
  result?: unknown;
  error?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface JobManagerOptions {
  maxConcurrent: number;
  defaultTimeout: number;
}

type JobExecutor = (updateProgress: (progress: JobProgress) => void) => Promise<unknown>;

interface InternalJob extends Job {
  executor: JobExecutor;
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  completionPromise: Promise<void>;
  signalCompletion: () => void;
}

export class JobManager {
  private jobs = new Map<string, InternalJob>();
  private runningCount = 0;
  private options: JobManagerOptions;

  constructor(options: JobManagerOptions) {
    this.options = options;
  }

  async createJob(type: string, executor: JobExecutor): Promise<string> {
    const id = randomUUID();
    const now = new Date();

    let resolve: (value: unknown) => void;
    let reject: (error: Error) => void;
    // Create promise with catch handler to prevent unhandled rejection warnings
    new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    }).catch(() => {
      // Intentionally swallow - errors are tracked via job.error
    });

    // Create completion promise for waitForJob
    let signalCompletion: () => void;
    const completionPromise = new Promise<void>((res) => {
      signalCompletion = res;
    });

    const job: InternalJob = {
      id,
      type,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
      executor,
      resolve: resolve!,
      reject: reject!,
      completionPromise,
      signalCompletion: signalCompletion!,
    };

    this.jobs.set(id, job);
    this.tryRunNext();

    return id;
  }

  private tryRunNext(): void {
    if (this.runningCount >= this.options.maxConcurrent) {
      return;
    }

    for (const job of this.jobs.values()) {
      if (job.status === 'pending') {
        // Start job without blocking - use void to acknowledge unhandled promise
        void this.runJob(job);
        break;
      }
    }
  }

  private runJob(job: InternalJob): void {
    job.status = 'running';
    job.updatedAt = new Date();
    this.runningCount++;

    const updateProgress = (progress: JobProgress) => {
      job.progress = progress;
      job.updatedAt = new Date();
    };

    // Defer executor start using setTimeout to ensure 'running' status is observable
    // setTimeout(0) runs after setInterval callbacks, allowing status checks
    setTimeout(async () => {
      try {
        const result = await Promise.race([
          job.executor(updateProgress),
          new Promise((_, reject) => {
            setTimeout(() => reject(new Error('Timeout')), this.options.defaultTimeout);
          }),
        ]);

        job.status = 'completed';
        job.result = result;
        job.resolve(result);
      } catch (err) {
        job.status = 'failed';
        job.error = err instanceof Error ? err.message : String(err);
        job.reject(err instanceof Error ? err : new Error(String(err)));
      } finally {
        job.updatedAt = new Date();
        this.runningCount--;
        job.signalCompletion();
        this.tryRunNext();
      }
    }, 0);
  }

  getStatus(jobId: string): Job | undefined {
    const job = this.jobs.get(jobId);
    if (!job) return undefined;

    // Return public view without internal fields
    return {
      id: job.id,
      type: job.type,
      status: job.status,
      progress: job.progress,
      result: job.result,
      error: job.error,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    };
  }

  listJobs(status?: JobStatus): Job[] {
    const jobs: Job[] = [];
    for (const job of this.jobs.values()) {
      if (!status || job.status === status) {
        jobs.push(this.getStatus(job.id)!);
      }
    }
    return jobs;
  }

  async waitForJob(jobId: string): Promise<unknown> {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job not found: ${jobId}`);
    }

    if (job.status === 'completed') {
      return job.result;
    }

    if (job.status === 'failed') {
      // Return undefined for failed jobs - caller should check status
      return undefined;
    }

    // Wait for completion using promise-based approach
    await job.completionPromise;

    // Re-fetch job to get updated status (TypeScript can't track mutation during await)
    const completedJob = this.jobs.get(jobId);
    return completedJob?.status === 'completed' ? completedJob.result : undefined;
  }

  cancel(jobId: string): boolean {
    const job = this.jobs.get(jobId);
    if (!job) return false;

    if (job.status === 'pending') {
      job.status = 'failed';
      job.error = 'Cancelled';
      job.updatedAt = new Date();
      job.reject(new Error('Cancelled'));
      job.signalCompletion();
      return true;
    }

    // Cannot cancel running jobs in this simple implementation
    return false;
  }
}
