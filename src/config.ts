import { z } from 'zod';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const ConfigSchema = z.object({
  backend: z.enum(['helia', 'kubo']).default('helia'),
  persistence: z.object({
    enabled: z.boolean().default(true),
    path: z.string().default('./ipfs-data'),
  }).default({}),
  helia: z.object({
    libp2p: z.object({
      addresses: z.array(z.string()).default(['/ip4/0.0.0.0/tcp/4002']),
      bootstrap: z.boolean().default(true),
    }).default({}),
  }).default({}),
  jobs: z.object({
    maxConcurrent: z.number().default(3),
    defaultTimeout: z.number().default(300000),
  }).default({}),
});

export type Config = z.infer<typeof ConfigSchema>;

export async function loadConfig(configPath?: string): Promise<Config> {
  let fileConfig = {};

  // Try to load config file
  const path = configPath || join(process.cwd(), 'mcp-ipfs.config.json');
  try {
    const content = await readFile(path, 'utf-8');
    fileConfig = JSON.parse(content);
  } catch {
    // No config file, use defaults
  }

  // Apply environment variable overrides
  const envOverrides: Record<string, unknown> = {};

  if (process.env.MCP_IPFS_BACKEND) {
    envOverrides.backend = process.env.MCP_IPFS_BACKEND;
  }

  if (process.env.MCP_IPFS_PERSISTENCE_ENABLED !== undefined) {
    envOverrides.persistence = {
      ...(fileConfig as Record<string, unknown>).persistence as object,
      enabled: process.env.MCP_IPFS_PERSISTENCE_ENABLED === 'true',
    };
  }

  if (process.env.MCP_IPFS_DATA_PATH) {
    envOverrides.persistence = {
      ...envOverrides.persistence as object,
      path: process.env.MCP_IPFS_DATA_PATH,
    };
  }

  if (process.env.MCP_IPFS_JOBS_MAX_CONCURRENT) {
    envOverrides.jobs = {
      ...(fileConfig as Record<string, unknown>).jobs as object,
      maxConcurrent: parseInt(process.env.MCP_IPFS_JOBS_MAX_CONCURRENT, 10),
    };
  }

  if (process.env.MCP_IPFS_JOBS_TIMEOUT) {
    envOverrides.jobs = {
      ...(fileConfig as Record<string, unknown>).jobs as object,
      ...envOverrides.jobs as object,
      defaultTimeout: parseInt(process.env.MCP_IPFS_JOBS_TIMEOUT, 10),
    };
  }

  const merged = { ...fileConfig, ...envOverrides };
  return ConfigSchema.parse(merged);
}
