import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer, ServerContext } from '../src/server.js';
import { loadConfig } from '../src/config.js';

describe('MCP-IPFS Integration', () => {
  let context: ServerContext;

  beforeAll(async () => {
    const config = await loadConfig();
    config.persistence.enabled = false;
    config.helia.libp2p.bootstrap = false;
    config.helia.libp2p.addresses = [];

    const { context: ctx } = await createServer(config);
    context = ctx;
    await context.backend.start();
  }, 60000);

  afterAll(async () => {
    await context.backend.stop();
  });

  it('full content workflow: add, get, pin, unpin', async () => {
    const content = new TextEncoder().encode('Integration test content');

    // Add
    const cid = await context.backend.add(content, { pin: true });
    expect(cid).toBeTruthy();

    // Get
    const retrieved = await context.backend.get(cid);
    expect(new TextDecoder().decode(retrieved)).toBe('Integration test content');

    // List pins
    let found = false;
    for await (const pin of context.backend.listPins()) {
      if (pin.cid === cid.toString()) found = true;
    }
    expect(found).toBe(true);

    // Unpin
    await context.backend.unpin(cid);
  });

  it('MFS workflow: mkdir, write, read, ls', async () => {
    await context.backend.mfsMkdir('/integration-test', { parents: true });

    const content = new TextEncoder().encode('MFS test');
    await context.backend.mfsWrite('/integration-test/file.txt', content);

    const read = await context.backend.mfsRead('/integration-test/file.txt');
    expect(new TextDecoder().decode(read)).toBe('MFS test');

    const entries: string[] = [];
    for await (const entry of context.backend.mfsLs('/integration-test')) {
      entries.push(entry.name);
    }
    expect(entries).toContain('file.txt');

    // Cleanup
    await context.backend.mfsRm('/integration-test', { recursive: true });
  });

  it('job manager tracks async operations', async () => {
    const jobId = await context.jobManager.createJob('test_async', async () => {
      await new Promise(r => setTimeout(r, 100));
      return { success: true };
    });

    // Should be running or completed
    const status = context.jobManager.getStatus(jobId);
    expect(['running', 'completed']).toContain(status?.status);

    // Wait and check completed
    await context.jobManager.waitForJob(jobId);
    const final = context.jobManager.getStatus(jobId);
    expect(final?.status).toBe('completed');
    expect(final?.result).toEqual({ success: true });
  });
});
