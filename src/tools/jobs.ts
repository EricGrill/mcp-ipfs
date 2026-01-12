import type { ServerContext, Tool } from '../server.js';
import type { JobStatus } from '../jobs/manager.js';

export function registerJobTools(context: ServerContext): Tool[] {
  const { jobManager } = context;

  return [
    // ========================
    // Job Management Operations
    // ========================
    {
      definition: {
        name: 'job_status',
        description: 'Get the status of a background job by its ID',
        inputSchema: {
          type: 'object',
          properties: {
            jobId: {
              type: 'string',
              description: 'The ID of the job to check',
            },
          },
          required: ['jobId'],
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const jobId = args.jobId as string;
        const job = jobManager.getStatus(jobId);

        if (!job) {
          return { error: 'Job not found', code: 'NOT_FOUND' };
        }

        return {
          id: job.id,
          type: job.type,
          status: job.status,
          progress: job.progress,
          result: job.result,
          error: job.error,
          createdAt: job.createdAt.toISOString(),
          updatedAt: job.updatedAt.toISOString(),
        };
      },
    },

    {
      definition: {
        name: 'jobs_list',
        description: 'List all background jobs, optionally filtered by status',
        inputSchema: {
          type: 'object',
          properties: {
            status: {
              type: 'string',
              enum: ['pending', 'running', 'completed', 'failed'],
              description: 'Filter jobs by status (optional)',
            },
          },
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const status = args.status as JobStatus | undefined;
        const jobs = jobManager.listJobs(status);

        return {
          jobs: jobs.map(job => ({
            id: job.id,
            type: job.type,
            status: job.status,
            createdAt: job.createdAt.toISOString(),
            updatedAt: job.updatedAt.toISOString(),
          })),
          count: jobs.length,
        };
      },
    },

    {
      definition: {
        name: 'job_cancel',
        description: 'Cancel a pending background job. Running jobs cannot be cancelled.',
        inputSchema: {
          type: 'object',
          properties: {
            jobId: {
              type: 'string',
              description: 'The ID of the job to cancel',
            },
          },
          required: ['jobId'],
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const jobId = args.jobId as string;
        const cancelled = jobManager.cancel(jobId);

        if (cancelled) {
          return {
            jobId,
            cancelled: true,
            message: 'Job cancelled successfully',
          };
        }

        const job = jobManager.getStatus(jobId);
        if (!job) {
          return {
            jobId,
            cancelled: false,
            message: 'Job not found',
          };
        }

        return {
          jobId,
          cancelled: false,
          message: `Cannot cancel job with status: ${job.status}`,
        };
      },
    },
  ];
}
