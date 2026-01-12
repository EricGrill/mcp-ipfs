import { describe, it, expect, beforeEach } from 'vitest';
import { JobManager, JobStatus } from '../../src/jobs/manager.js';

describe('JobManager', () => {
  let manager: JobManager;

  beforeEach(() => {
    manager = new JobManager({ maxConcurrent: 2, defaultTimeout: 5000 });
  });

  it('creates a job and returns job ID', async () => {
    const jobId = await manager.createJob('test_op', async () => 'result');
    expect(jobId).toMatch(/^[a-z0-9-]+$/);
  });

  it('job starts as pending then runs', async () => {
    let resolve: (value: string) => void;
    const promise = new Promise<string>((r) => { resolve = r; });

    const jobId = await manager.createJob('test_op', () => promise);

    // Should be running (we have capacity)
    const status = manager.getStatus(jobId);
    expect(status?.status).toBe('running');

    resolve!('done');
    await manager.waitForJob(jobId);

    const final = manager.getStatus(jobId);
    expect(final?.status).toBe('completed');
    expect(final?.result).toBe('done');
  });

  it('respects maxConcurrent limit', async () => {
    const jobs: string[] = [];
    let resolve1: () => void;
    let resolve2: () => void;

    const p1 = new Promise<void>((r) => { resolve1 = r; });
    const p2 = new Promise<void>((r) => { resolve2 = r; });

    const job1 = await manager.createJob('op1', () => p1);
    const job2 = await manager.createJob('op2', () => p2);
    const job3 = await manager.createJob('op3', async () => 'quick');

    // First two should be running, third pending
    expect(manager.getStatus(job1)?.status).toBe('running');
    expect(manager.getStatus(job2)?.status).toBe('running');
    expect(manager.getStatus(job3)?.status).toBe('pending');

    resolve1!();
    await manager.waitForJob(job1);

    // Now job3 should start
    expect(manager.getStatus(job3)?.status).toBe('running');

    resolve2!();
  });

  it('handles job failure', async () => {
    const jobId = await manager.createJob('fail_op', async () => {
      throw new Error('Something went wrong');
    });

    await manager.waitForJob(jobId);

    const status = manager.getStatus(jobId);
    expect(status?.status).toBe('failed');
    expect(status?.error).toBe('Something went wrong');
  });

  it('lists all jobs', async () => {
    await manager.createJob('op1', async () => 'a');
    await manager.createJob('op2', async () => 'b');

    const jobs = manager.listJobs();
    expect(jobs.length).toBe(2);
  });

  it('cancels a pending job', async () => {
    let resolve: () => void;
    const p = new Promise<void>((r) => { resolve = r; });

    // Fill up the queue
    await manager.createJob('blocker1', () => p);
    await manager.createJob('blocker2', () => p);
    const pendingJob = await manager.createJob('pending', async () => 'x');

    expect(manager.getStatus(pendingJob)?.status).toBe('pending');

    const cancelled = manager.cancel(pendingJob);
    expect(cancelled).toBe(true);
    expect(manager.getStatus(pendingJob)?.status).toBe('failed');
    expect(manager.getStatus(pendingJob)?.error).toBe('Cancelled');

    resolve!();
  });
});
