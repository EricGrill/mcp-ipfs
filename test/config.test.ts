import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { loadConfig, Config } from '../src/config.js';

describe('Config', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns default config when no file or env vars', async () => {
    const config = await loadConfig();

    expect(config.backend).toBe('helia');
    expect(config.persistence.enabled).toBe(true);
    expect(config.persistence.path).toBe('./ipfs-data');
    expect(config.jobs.maxConcurrent).toBe(3);
    expect(config.jobs.defaultTimeout).toBe(300000);
  });

  it('env vars override defaults', async () => {
    process.env.MCP_IPFS_PERSISTENCE_ENABLED = 'false';
    process.env.MCP_IPFS_DATA_PATH = '/custom/path';
    process.env.MCP_IPFS_JOBS_MAX_CONCURRENT = '5';

    const config = await loadConfig();

    expect(config.persistence.enabled).toBe(false);
    expect(config.persistence.path).toBe('/custom/path');
    expect(config.jobs.maxConcurrent).toBe(5);
  });
});
