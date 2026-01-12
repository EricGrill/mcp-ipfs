import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { registerNodeTools } from '../../src/tools/node.js';
import { HeliaBackend } from '../../src/backends/helia.js';
import { JobManager } from '../../src/jobs/manager.js';
import type { ServerContext } from '../../src/server.js';

describe('Node Tools', () => {
  let context: ServerContext;
  let tools: ReturnType<typeof registerNodeTools>;

  beforeAll(async () => {
    const backend = new HeliaBackend({
      persistence: { enabled: false, path: '' },
      libp2p: { bootstrap: false, addresses: [] },
    });
    await backend.start();

    const jobManager = new JobManager({ maxConcurrent: 2, defaultTimeout: 5000 });

    context = {
      backend,
      jobManager,
      config: {
        backend: 'helia',
        persistence: { enabled: false, path: '' },
        helia: { libp2p: { addresses: [], bootstrap: false } },
        jobs: { maxConcurrent: 2, defaultTimeout: 5000 },
      },
    };

    tools = registerNodeTools(context);
  }, 30000);

  afterAll(async () => {
    await context.backend.stop();
  });

  const findTool = (name: string) => tools.find(t => t.definition.name === name)!;

  it('node_id returns peer info', async () => {
    const tool = findTool('node_id');
    const result = await tool.handler({});

    expect(result.peerId).toBeTruthy();
    expect(result.agentVersion).toBeTruthy();
  });

  it('node_status returns running status', async () => {
    const tool = findTool('node_status');
    const result = await tool.handler({});

    expect(result.running).toBe(true);
  });

  it('peers_count returns number', async () => {
    const tool = findTool('peers_count');
    const result = await tool.handler({});

    expect(typeof result.count).toBe('number');
  });
});
