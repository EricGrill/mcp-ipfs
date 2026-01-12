import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { registerContentTools } from '../../src/tools/content.js';
import { HeliaBackend } from '../../src/backends/helia.js';
import { JobManager } from '../../src/jobs/manager.js';
import type { ServerContext } from '../../src/server.js';

describe('Content Tools', () => {
  let context: ServerContext;
  let tools: ReturnType<typeof registerContentTools>;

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

    tools = registerContentTools(context);
  }, 30000);

  afterAll(async () => {
    await context.backend.stop();
  });

  const findTool = (name: string) => tools.find(t => t.definition.name === name)!;

  it('ipfs_add adds text content and returns CID', async () => {
    const tool = findTool('ipfs_add');
    const result = await tool.handler({ content: 'Hello IPFS!' });

    expect(result.cid).toBeTruthy();
    expect(result.cid).toMatch(/^baf/); // CIDv1 prefix (bafk for raw, bafy for dag-pb)
  });

  it('ipfs_get retrieves content by CID', async () => {
    const addTool = findTool('ipfs_add');
    const { cid } = await addTool.handler({ content: 'Test content' });

    const getTool = findTool('ipfs_get');
    const result = await getTool.handler({ cid });

    expect(result.content).toBe('Test content');
  });

  it('ipfs_pins_list lists pinned content', async () => {
    const addTool = findTool('ipfs_add');
    await addTool.handler({ content: 'Pinned content', pin: true });

    const listTool = findTool('ipfs_pins_list');
    const result = await listTool.handler({});

    expect(result.pins.length).toBeGreaterThan(0);
  });
});
