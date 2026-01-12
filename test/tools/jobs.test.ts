import { describe, it, expect, beforeEach } from 'vitest';
import { registerJobTools } from '../../src/tools/jobs.js';
import { JobManager } from '../../src/jobs/manager.js';
import type { ServerContext } from '../../src/server.js';

describe('Job Tools', () => {
  let context: Partial<ServerContext>;
  let tools: ReturnType<typeof registerJobTools>;

  beforeEach(() => {
    const jobManager = new JobManager({ maxConcurrent: 2, defaultTimeout: 5000 });

    context = {
      jobManager,
      config: {
        backend: 'helia',
        persistence: { enabled: false, path: '' },
        helia: { libp2p: { addresses: [], bootstrap: false } },
        jobs: { maxConcurrent: 2, defaultTimeout: 5000 },
      },
    };

    tools = registerJobTools(context as ServerContext);
  });

  const findTool = (name: string) => tools.find(t => t.definition.name === name)!;

  it('jobs_list returns empty list initially', async () => {
    const tool = findTool('jobs_list');
    const result = await tool.handler({});

    expect(result.jobs).toEqual([]);
  });

  it('job_status returns job details', async () => {
    const jobId = await context.jobManager!.createJob('test', async () => 'done');
    await context.jobManager!.waitForJob(jobId);

    const tool = findTool('job_status');
    const result = await tool.handler({ jobId });

    expect(result.status).toBe('completed');
    expect(result.result).toBe('done');
  });
});
