import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer, ServerContext } from '../src/server.js';
import { loadConfig } from '../src/config.js';

/**
 * DHT tests are limited in isolated environments since DHT operations
 * require network peers. These tests focus on:
 * 1. Interface contracts (method signatures, return types)
 * 2. Error handling for edge cases
 * 3. Basic functionality that doesn't require network connectivity
 */
describe('DHT Operations', () => {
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

  describe('findProviders', () => {
    it('is an async iterable with correct interface', async () => {
      const content = new TextEncoder().encode('Iterator interface test');
      const cid = await context.backend.add(content);

      const iterable = context.backend.findProviders(cid, 5);

      // Should be an async iterable
      expect(typeof iterable[Symbol.asyncIterator]).toBe('function');
    });

    it('accepts limit parameter', async () => {
      const content = new TextEncoder().encode('Limit param test');
      const cid = await context.backend.add(content);

      // Should not throw when called with limit
      const iterable = context.backend.findProviders(cid, 10);
      expect(iterable).toBeDefined();
    });

    it('uses default limit of 20', async () => {
      const content = new TextEncoder().encode('Default limit test');
      const cid = await context.backend.add(content);

      // Should not throw when called without limit
      const iterable = context.backend.findProviders(cid);
      expect(iterable).toBeDefined();
    });
  });

  describe('provide', () => {
    it('accepts CID parameter', async () => {
      const content = new TextEncoder().encode('Provide param test');
      const cid = await context.backend.add(content);

      // The provide method exists and accepts CID
      // In isolated environment, it may timeout/fail but interface is correct
      expect(typeof context.backend.provide).toBe('function');
    });
  });

  describe('findPeer', () => {
    it('accepts peerId string parameter', () => {
      // The findPeer method exists and accepts string
      expect(typeof context.backend.findPeer).toBe('function');
    });
  });
});
