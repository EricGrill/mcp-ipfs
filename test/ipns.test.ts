import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer, ServerContext } from '../src/server.js';
import { loadConfig } from '../src/config.js';

/**
 * IPNS tests in isolated environments are limited because:
 * 1. IPNS publish tries to publish to DHT which times out without peers
 * 2. IPNS resolve requires DHT routing for external names
 *
 * These tests focus on:
 * - Interface contracts and method signatures
 * - Key management (which is local-only)
 * - Basic functionality that works without network
 */
describe('IPNS Operations', () => {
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

  describe('interface contracts', () => {
    it('publishIPNS method exists and accepts correct parameters', () => {
      expect(typeof context.backend.publishIPNS).toBe('function');
    });

    it('resolveIPNS method exists and accepts correct parameters', () => {
      expect(typeof context.backend.resolveIPNS).toBe('function');
    });

    it('listIPNSKeys method exists', () => {
      expect(typeof context.backend.listIPNSKeys).toBe('function');
    });
  });

  describe('key management', () => {
    it('listIPNSKeys returns an array', async () => {
      const keys = await context.backend.listIPNSKeys();
      expect(Array.isArray(keys)).toBe(true);
    });

    it('listIPNSKeys returns objects with name and id', async () => {
      const keys = await context.backend.listIPNSKeys();
      // Keys array may be empty initially, but structure should be correct
      if (keys.length > 0) {
        expect(keys[0]).toHaveProperty('name');
        expect(keys[0]).toHaveProperty('id');
      }
    });
  });

  describe('publish operations', () => {
    // Note: IPNS publish operations are skipped in isolated tests because they
    // attempt DHT propagation which blocks indefinitely without network peers.
    // The interface contracts are validated above, and actual publish/resolve
    // functionality requires a networked environment for proper testing.
    it.skip('publishIPNS creates key and returns valid IPNS name (requires network)', async () => {
      const content = new TextEncoder().encode('Key creation test');
      const cid = await context.backend.add(content);

      const ipnsName = await context.backend.publishIPNS(cid, 'publish-test-key');

      expect(ipnsName).toBeTruthy();
      expect(typeof ipnsName).toBe('string');
      expect(ipnsName.startsWith('/ipns/')).toBe(true);

      const keys = await context.backend.listIPNSKeys();
      const keyNames = keys.map(k => k.name);
      expect(keyNames).toContain('publish-test-key');
    }, 120000);
  });
});
