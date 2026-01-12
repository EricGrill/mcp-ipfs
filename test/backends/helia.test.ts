import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { HeliaBackend } from '../../src/backends/helia.js';
import { CID } from 'multiformats/cid';

describe('HeliaBackend', () => {
  let backend: HeliaBackend;

  beforeAll(async () => {
    backend = new HeliaBackend({
      persistence: { enabled: false, path: '' },
      libp2p: { bootstrap: false, addresses: [] },
    });
    await backend.start();
  }, 30000);

  afterAll(async () => {
    await backend.stop();
  });

  it('reports running status', () => {
    expect(backend.isRunning()).toBe(true);
  });

  it('returns node identity', async () => {
    const id = await backend.id();
    expect(id.peerId).toBeTruthy();
    expect(id.agentVersion).toContain('helia');
  });

  describe('content operations', () => {
    it('adds and retrieves content', async () => {
      const content = new TextEncoder().encode('Hello IPFS!');
      const cid = await backend.add(content);

      expect(cid).toBeInstanceOf(CID);

      const retrieved = await backend.get(cid);
      expect(new TextDecoder().decode(retrieved)).toBe('Hello IPFS!');
    });

    it('pins and unpins content', async () => {
      const content = new TextEncoder().encode('Pin me');
      const cid = await backend.add(content, { pin: false });

      await backend.pin(cid);

      const pins: string[] = [];
      for await (const pin of backend.listPins()) {
        pins.push(pin.cid);
      }
      expect(pins).toContain(cid.toString());

      await backend.unpin(cid);
    });
  });

  describe('MFS operations', () => {
    it('writes and reads files', async () => {
      const content = new TextEncoder().encode('MFS content');
      await backend.mfsWrite('/test.txt', content);

      const read = await backend.mfsRead('/test.txt');
      expect(new TextDecoder().decode(read)).toBe('MFS content');
    });

    it('creates directories and lists contents', async () => {
      await backend.mfsMkdir('/testdir', { parents: true });
      await backend.mfsWrite('/testdir/file.txt', new TextEncoder().encode('nested'));

      const entries: string[] = [];
      for await (const entry of backend.mfsLs('/testdir')) {
        entries.push(entry.name);
      }
      expect(entries).toContain('file.txt');
    });
  });

  describe('DAG operations', () => {
    it('stores and retrieves DAG data', async () => {
      const data = { name: 'test', value: 42 };
      const cid = await backend.dagPut(data);

      const retrieved = await backend.dagGet(cid);
      expect(retrieved).toEqual(data);
    });
  });
});
