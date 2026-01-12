# MCP-IPFS Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build an MCP server that gives Claude full control over IPFS operations via embedded Helia.

**Architecture:** TypeScript MCP server with three tool groups (content, node, jobs), a pluggable backend layer starting with Helia, and a job manager for async operations. Uses @modelcontextprotocol/sdk for MCP, Helia ecosystem for IPFS.

**Tech Stack:** TypeScript 5.0+, Node.js 18+, @modelcontextprotocol/sdk, helia, @helia/unixfs, @helia/mfs, @helia/ipns, vitest

---

## Task 1: Project Setup

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `.gitignore`
- Create: `src/index.ts`

**Step 1: Initialize package.json**

```json
{
  "name": "mcp-ipfs",
  "version": "0.1.0",
  "description": "MCP server for IPFS operations",
  "type": "module",
  "main": "dist/index.js",
  "scripts": {
    "build": "tsc",
    "dev": "tsc --watch",
    "start": "node dist/index.js",
    "test": "vitest run",
    "test:watch": "vitest",
    "lint": "eslint src --ext .ts"
  },
  "keywords": ["mcp", "ipfs", "helia", "claude"],
  "license": "MIT",
  "engines": {
    "node": ">=18.0.0"
  },
  "dependencies": {
    "@modelcontextprotocol/sdk": "^1.0.0",
    "helia": "^5.0.0",
    "@helia/unixfs": "^4.0.0",
    "@helia/mfs": "^4.0.0",
    "@helia/ipns": "^8.0.0",
    "@helia/dag-cbor": "^4.0.0",
    "@helia/dag-json": "^4.0.0",
    "@libp2p/bootstrap": "^11.0.0",
    "@libp2p/identify": "^3.0.0",
    "@chainsafe/libp2p-noise": "^16.0.0",
    "@chainsafe/libp2p-yamux": "^7.0.0",
    "@libp2p/tcp": "^10.0.0",
    "blockstore-level": "^2.0.0",
    "datastore-level": "^11.0.0",
    "multiformats": "^13.0.0",
    "zod": "^3.23.0"
  },
  "devDependencies": {
    "@types/node": "^22.0.0",
    "typescript": "^5.6.0",
    "vitest": "^2.0.0",
    "eslint": "^9.0.0",
    "@typescript-eslint/eslint-plugin": "^8.0.0",
    "@typescript-eslint/parser": "^8.0.0"
  }
}
```

**Step 2: Create tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "resolveJsonModule": true
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist", "test"]
}
```

**Step 3: Create .gitignore**

```
node_modules/
dist/
ipfs-data/
.worktrees/
*.log
.env
.DS_Store
coverage/
```

**Step 4: Create placeholder entry point**

Create `src/index.ts`:

```typescript
#!/usr/bin/env node

console.log('MCP-IPFS server starting...');
```

**Step 5: Install dependencies and verify**

Run: `npm install`
Expected: Dependencies installed successfully

**Step 6: Build and verify**

Run: `npm run build`
Expected: Compiles to dist/index.js without errors

**Step 7: Commit**

```bash
git add package.json tsconfig.json .gitignore src/index.ts
git commit -m "chore: initial project setup with dependencies"
```

---

## Task 2: Configuration Module

**Files:**
- Create: `src/config.ts`
- Create: `test/config.test.ts`
- Create: `vitest.config.ts`

**Step 1: Create vitest config**

Create `vitest.config.ts`:

```typescript
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['test/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
    },
  },
});
```

**Step 2: Write failing test for config**

Create `test/config.test.ts`:

```typescript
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
```

**Step 3: Run test to verify it fails**

Run: `npm test`
Expected: FAIL with "Cannot find module '../src/config.js'"

**Step 4: Write config implementation**

Create `src/config.ts`:

```typescript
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
      ...envOverrides.jobs as object,
      defaultTimeout: parseInt(process.env.MCP_IPFS_JOBS_TIMEOUT, 10),
    };
  }

  const merged = { ...fileConfig, ...envOverrides };
  return ConfigSchema.parse(merged);
}
```

**Step 5: Run test to verify it passes**

Run: `npm test`
Expected: All tests pass

**Step 6: Commit**

```bash
git add vitest.config.ts src/config.ts test/config.test.ts
git commit -m "feat: add configuration module with env var support"
```

---

## Task 3: Backend Interface

**Files:**
- Create: `src/backends/interface.ts`
- Create: `test/backends/interface.test.ts`

**Step 1: Write the type definitions (no tests needed for pure types)**

Create `src/backends/interface.ts`:

```typescript
import type { CID } from 'multiformats/cid';

export interface PeerInfo {
  peerId: string;
  publicKey?: string;
  agentVersion: string;
  protocolVersion: string;
  addresses: string[];
}

export interface PeerConnection {
  peerId: string;
  addresses: string[];
  direction: 'inbound' | 'outbound';
  latency?: number;
}

export interface BandwidthStats {
  totalIn: bigint;
  totalOut: bigint;
  rateIn: number;
  rateOut: number;
}

export interface RepoStats {
  repoSize: bigint;
  storageMax: bigint;
  numBlocks: number;
  path: string;
}

export interface AddOptions {
  pin?: boolean;
  wrapWithDirectory?: boolean;
}

export interface PinInfo {
  cid: string;
  type: 'recursive' | 'direct' | 'indirect';
}

export interface DirectoryEntry {
  name: string;
  cid: string;
  size: bigint;
  type: 'file' | 'directory';
}

export interface IPFSBackend {
  // Lifecycle
  start(): Promise<void>;
  stop(): Promise<void>;
  isRunning(): boolean;

  // Identity
  id(): Promise<PeerInfo>;

  // Content operations
  add(content: Uint8Array, options?: AddOptions): Promise<CID>;
  addFile(path: string, options?: AddOptions): Promise<CID>;
  get(cid: CID): Promise<Uint8Array>;

  // Pinning
  pin(cid: CID): Promise<void>;
  unpin(cid: CID): Promise<void>;
  listPins(type?: 'recursive' | 'direct' | 'all'): AsyncIterable<PinInfo>;

  // Directory operations
  addDirectory(path: string, options?: AddOptions): Promise<CID>;
  ls(cid: CID): AsyncIterable<DirectoryEntry>;

  // IPNS
  publishIPNS(cid: CID, key?: string): Promise<string>;
  resolveIPNS(name: string): Promise<CID>;
  listIPNSKeys(): Promise<Array<{ name: string; id: string }>>;

  // MFS
  mfsWrite(path: string, content: Uint8Array): Promise<void>;
  mfsRead(path: string): Promise<Uint8Array>;
  mfsLs(path: string): AsyncIterable<DirectoryEntry>;
  mfsMkdir(path: string, options?: { parents?: boolean }): Promise<void>;
  mfsRm(path: string, options?: { recursive?: boolean }): Promise<void>;
  mfsMv(from: string, to: string): Promise<void>;
  mfsFlush(path?: string): Promise<CID>;

  // DAG
  dagPut(data: unknown): Promise<CID>;
  dagGet(cid: CID, path?: string): Promise<unknown>;

  // Network
  peers(): Promise<PeerConnection[]>;
  peerCount(): Promise<number>;
  bandwidth(): Promise<BandwidthStats>;
  connect(multiaddr: string): Promise<void>;
  disconnect(peerId: string): Promise<void>;

  // Repo
  repoStats(): Promise<RepoStats>;
  repoGc(): AsyncIterable<CID>;

  // DHT
  findPeer(peerId: string): Promise<string[]>;
  findProviders(cid: CID): AsyncIterable<PeerInfo>;
  provide(cid: CID): Promise<void>;
}
```

**Step 2: Write type test to verify exports**

Create `test/backends/interface.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import type { IPFSBackend, PeerInfo, AddOptions } from '../../src/backends/interface.js';

describe('Backend Interface', () => {
  it('exports required types', () => {
    // Type-level test - if this compiles, the interface is correct
    const mockBackend: Partial<IPFSBackend> = {
      isRunning: () => false,
    };
    expect(mockBackend.isRunning?.()).toBe(false);
  });

  it('AddOptions has correct shape', () => {
    const options: AddOptions = { pin: true, wrapWithDirectory: false };
    expect(options.pin).toBe(true);
  });
});
```

**Step 3: Run test to verify it passes**

Run: `npm test`
Expected: All tests pass

**Step 4: Commit**

```bash
git add src/backends/interface.ts test/backends/interface.test.ts
git commit -m "feat: add IPFS backend interface with full type definitions"
```

---

## Task 4: Job Manager

**Files:**
- Create: `src/jobs/manager.ts`
- Create: `test/jobs/manager.test.ts`

**Step 1: Write failing test for job manager**

Create `test/jobs/manager.test.ts`:

```typescript
import { describe, it, expect, beforeEach } from 'vitest';
import { JobManager, JobStatus } from '../src/jobs/manager.js';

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
```

**Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL with "Cannot find module '../src/jobs/manager.js'"

**Step 3: Write job manager implementation**

Create `src/jobs/manager.ts`:

```typescript
import { randomUUID } from 'node:crypto';

export type JobStatus = 'pending' | 'running' | 'completed' | 'failed';

export interface JobProgress {
  current: number;
  total: number;
  message: string;
}

export interface Job {
  id: string;
  type: string;
  status: JobStatus;
  progress?: JobProgress;
  result?: unknown;
  error?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface JobManagerOptions {
  maxConcurrent: number;
  defaultTimeout: number;
}

type JobExecutor = (updateProgress: (progress: JobProgress) => void) => Promise<unknown>;

interface InternalJob extends Job {
  executor: JobExecutor;
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

export class JobManager {
  private jobs = new Map<string, InternalJob>();
  private runningCount = 0;
  private options: JobManagerOptions;

  constructor(options: JobManagerOptions) {
    this.options = options;
  }

  async createJob(type: string, executor: JobExecutor): Promise<string> {
    const id = randomUUID();
    const now = new Date();

    let resolve: (value: unknown) => void;
    let reject: (error: Error) => void;
    new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });

    const job: InternalJob = {
      id,
      type,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
      executor,
      resolve: resolve!,
      reject: reject!,
    };

    this.jobs.set(id, job);
    this.tryRunNext();

    return id;
  }

  private tryRunNext(): void {
    if (this.runningCount >= this.options.maxConcurrent) {
      return;
    }

    for (const job of this.jobs.values()) {
      if (job.status === 'pending') {
        this.runJob(job);
        break;
      }
    }
  }

  private async runJob(job: InternalJob): Promise<void> {
    job.status = 'running';
    job.updatedAt = new Date();
    this.runningCount++;

    const updateProgress = (progress: JobProgress) => {
      job.progress = progress;
      job.updatedAt = new Date();
    };

    try {
      const result = await Promise.race([
        job.executor(updateProgress),
        new Promise((_, reject) => {
          setTimeout(() => reject(new Error('Timeout')), this.options.defaultTimeout);
        }),
      ]);

      job.status = 'completed';
      job.result = result;
      job.resolve(result);
    } catch (err) {
      job.status = 'failed';
      job.error = err instanceof Error ? err.message : String(err);
      job.reject(err instanceof Error ? err : new Error(String(err)));
    } finally {
      job.updatedAt = new Date();
      this.runningCount--;
      this.tryRunNext();
    }
  }

  getStatus(jobId: string): Job | undefined {
    const job = this.jobs.get(jobId);
    if (!job) return undefined;

    // Return public view without internal fields
    return {
      id: job.id,
      type: job.type,
      status: job.status,
      progress: job.progress,
      result: job.result,
      error: job.error,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    };
  }

  listJobs(status?: JobStatus): Job[] {
    const jobs: Job[] = [];
    for (const job of this.jobs.values()) {
      if (!status || job.status === status) {
        jobs.push(this.getStatus(job.id)!);
      }
    }
    return jobs;
  }

  async waitForJob(jobId: string): Promise<unknown> {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job not found: ${jobId}`);
    }

    if (job.status === 'completed') {
      return job.result;
    }

    if (job.status === 'failed') {
      throw new Error(job.error);
    }

    // Wait for completion
    return new Promise((resolve, reject) => {
      const check = setInterval(() => {
        const current = this.jobs.get(jobId);
        if (current?.status === 'completed') {
          clearInterval(check);
          resolve(current.result);
        } else if (current?.status === 'failed') {
          clearInterval(check);
          reject(new Error(current.error));
        }
      }, 10);
    });
  }

  cancel(jobId: string): boolean {
    const job = this.jobs.get(jobId);
    if (!job) return false;

    if (job.status === 'pending') {
      job.status = 'failed';
      job.error = 'Cancelled';
      job.updatedAt = new Date();
      job.reject(new Error('Cancelled'));
      return true;
    }

    // Cannot cancel running jobs in this simple implementation
    return false;
  }
}
```

**Step 4: Run test to verify it passes**

Run: `npm test`
Expected: All tests pass

**Step 5: Commit**

```bash
git add src/jobs/manager.ts test/jobs/manager.test.ts
git commit -m "feat: add job manager for async operations"
```

---

## Task 5: Helia Backend Implementation

**Files:**
- Create: `src/backends/helia.ts`
- Create: `test/backends/helia.test.ts`

**Step 1: Write failing test for Helia backend basics**

Create `test/backends/helia.test.ts`:

```typescript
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
```

**Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL with "Cannot find module '../../src/backends/helia.js'"

**Step 3: Write Helia backend implementation**

Create `src/backends/helia.ts`:

```typescript
import { createHelia, Helia } from 'helia';
import { unixfs, UnixFS } from '@helia/unixfs';
import { mfs, MFS } from '@helia/mfs';
import { ipns, IPNS } from '@helia/ipns';
import { dagCbor } from '@helia/dag-cbor';
import { dagJson } from '@helia/dag-json';
import { CID } from 'multiformats/cid';
import { LevelBlockstore } from 'blockstore-level';
import { MemoryBlockstore } from 'blockstore-core';
import { createLibp2p } from 'libp2p';
import { noise } from '@chainsafe/libp2p-noise';
import { yamux } from '@chainsafe/libp2p-yamux';
import { tcp } from '@libp2p/tcp';
import { identify } from '@libp2p/identify';
import { bootstrap } from '@libp2p/bootstrap';
import { readFile, stat, readdir } from 'node:fs/promises';
import { join } from 'node:path';

import type {
  IPFSBackend,
  PeerInfo,
  PeerConnection,
  BandwidthStats,
  RepoStats,
  AddOptions,
  PinInfo,
  DirectoryEntry,
} from './interface.js';

export interface HeliaBackendOptions {
  persistence: {
    enabled: boolean;
    path: string;
  };
  libp2p: {
    addresses: string[];
    bootstrap: boolean;
  };
}

const BOOTSTRAP_NODES = [
  '/dnsaddr/bootstrap.libp2p.io/p2p/QmNnooDu7bfjPFoTZYxMNLWUQJyrVwtbZg5gBMjTezGAJN',
  '/dnsaddr/bootstrap.libp2p.io/p2p/QmQCU2EcMqAqQPR2i9bChDtGNJchTbq5TbXJJ16u19uLTa',
  '/dnsaddr/bootstrap.libp2p.io/p2p/QmbLHAnMoJPWSCR5Zhtx6BHJX9KiKNN6tpvbUcqanj75Nb',
];

export class HeliaBackend implements IPFSBackend {
  private helia: Helia | null = null;
  private fs: UnixFS | null = null;
  private mfsInstance: MFS | null = null;
  private ipnsInstance: IPNS | null = null;
  private options: HeliaBackendOptions;

  constructor(options: HeliaBackendOptions) {
    this.options = options;
  }

  async start(): Promise<void> {
    const blockstore = this.options.persistence.enabled
      ? new LevelBlockstore(join(this.options.persistence.path, 'blocks'))
      : new MemoryBlockstore();

    const libp2pOptions: Parameters<typeof createLibp2p>[0] = {
      addresses: {
        listen: this.options.libp2p.addresses,
      },
      transports: [tcp()],
      connectionEncrypters: [noise()],
      streamMuxers: [yamux()],
      services: {
        identify: identify(),
      },
    };

    if (this.options.libp2p.bootstrap) {
      (libp2pOptions.services as Record<string, unknown>).bootstrap = bootstrap({
        list: BOOTSTRAP_NODES,
      });
    }

    const libp2p = await createLibp2p(libp2pOptions);

    this.helia = await createHelia({
      blockstore,
      libp2p,
    });

    this.fs = unixfs(this.helia);
    this.mfsInstance = mfs(this.helia);
    this.ipnsInstance = ipns(this.helia);
  }

  async stop(): Promise<void> {
    if (this.helia) {
      await this.helia.stop();
      this.helia = null;
      this.fs = null;
      this.mfsInstance = null;
      this.ipnsInstance = null;
    }
  }

  isRunning(): boolean {
    return this.helia !== null;
  }

  private ensureRunning(): asserts this is { helia: Helia; fs: UnixFS; mfsInstance: MFS; ipnsInstance: IPNS } {
    if (!this.helia || !this.fs || !this.mfsInstance || !this.ipnsInstance) {
      throw new Error('Backend not started');
    }
  }

  async id(): Promise<PeerInfo> {
    this.ensureRunning();
    const peerId = this.helia.libp2p.peerId;

    return {
      peerId: peerId.toString(),
      agentVersion: `helia/${this.helia.libp2p.services.identify ? 'identify-enabled' : 'basic'}`,
      protocolVersion: '1.0.0',
      addresses: this.helia.libp2p.getMultiaddrs().map(ma => ma.toString()),
    };
  }

  async add(content: Uint8Array, options?: AddOptions): Promise<CID> {
    this.ensureRunning();
    const cid = await this.fs.addBytes(content);

    if (options?.pin !== false) {
      await this.helia.pins.add(cid);
    }

    return cid;
  }

  async addFile(path: string, options?: AddOptions): Promise<CID> {
    const content = await readFile(path);
    return this.add(content, options);
  }

  async get(cid: CID): Promise<Uint8Array> {
    this.ensureRunning();
    const chunks: Uint8Array[] = [];

    for await (const chunk of this.fs.cat(cid)) {
      chunks.push(chunk);
    }

    const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const result = new Uint8Array(totalLength);
    let offset = 0;

    for (const chunk of chunks) {
      result.set(chunk, offset);
      offset += chunk.length;
    }

    return result;
  }

  async pin(cid: CID): Promise<void> {
    this.ensureRunning();
    await this.helia.pins.add(cid);
  }

  async unpin(cid: CID): Promise<void> {
    this.ensureRunning();
    await this.helia.pins.rm(cid);
  }

  async *listPins(type?: 'recursive' | 'direct' | 'all'): AsyncIterable<PinInfo> {
    this.ensureRunning();

    for await (const pin of this.helia.pins.ls()) {
      yield {
        cid: pin.cid.toString(),
        type: pin.depth === Infinity ? 'recursive' : 'direct',
      };
    }
  }

  async addDirectory(path: string, options?: AddOptions): Promise<CID> {
    this.ensureRunning();

    const addDir = async (dirPath: string): Promise<CID> => {
      const entries = await readdir(dirPath, { withFileTypes: true });
      const files: Array<{ path: string; content: Uint8Array }> = [];

      for (const entry of entries) {
        const fullPath = join(dirPath, entry.name);
        if (entry.isFile()) {
          const content = await readFile(fullPath);
          files.push({ path: entry.name, content });
        }
      }

      let dirCid: CID | undefined;
      for await (const entry of this.fs!.addAll(files.map(f => ({
        path: f.path,
        content: f.content,
      })))) {
        dirCid = entry.cid;
      }

      return dirCid!;
    };

    const cid = await addDir(path);

    if (options?.pin !== false) {
      await this.helia.pins.add(cid);
    }

    return cid;
  }

  async *ls(cid: CID): AsyncIterable<DirectoryEntry> {
    this.ensureRunning();

    for await (const entry of this.fs.ls(cid)) {
      yield {
        name: entry.name,
        cid: entry.cid.toString(),
        size: BigInt(entry.size || 0),
        type: entry.type === 'directory' ? 'directory' : 'file',
      };
    }
  }

  async publishIPNS(cid: CID, key?: string): Promise<string> {
    this.ensureRunning();
    const result = await this.ipnsInstance.publish(this.helia.libp2p.peerId, cid);
    return result.toString();
  }

  async resolveIPNS(name: string): Promise<CID> {
    this.ensureRunning();
    // Simplified - would need proper IPNS name parsing
    throw new Error('IPNS resolve not yet implemented');
  }

  async listIPNSKeys(): Promise<Array<{ name: string; id: string }>> {
    this.ensureRunning();
    return [{ name: 'self', id: this.helia.libp2p.peerId.toString() }];
  }

  async mfsWrite(path: string, content: Uint8Array): Promise<void> {
    this.ensureRunning();
    await this.mfsInstance.writeBytes(content, path, { create: true, parents: true });
  }

  async mfsRead(path: string): Promise<Uint8Array> {
    this.ensureRunning();
    const chunks: Uint8Array[] = [];

    for await (const chunk of this.mfsInstance.cat(path)) {
      chunks.push(chunk);
    }

    const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const result = new Uint8Array(totalLength);
    let offset = 0;

    for (const chunk of chunks) {
      result.set(chunk, offset);
      offset += chunk.length;
    }

    return result;
  }

  async *mfsLs(path: string): AsyncIterable<DirectoryEntry> {
    this.ensureRunning();

    for await (const entry of this.mfsInstance.ls(path)) {
      yield {
        name: entry.name,
        cid: entry.cid.toString(),
        size: BigInt(entry.size || 0),
        type: entry.type === 'directory' ? 'directory' : 'file',
      };
    }
  }

  async mfsMkdir(path: string, options?: { parents?: boolean }): Promise<void> {
    this.ensureRunning();
    await this.mfsInstance.mkdir(path, options);
  }

  async mfsRm(path: string, options?: { recursive?: boolean }): Promise<void> {
    this.ensureRunning();
    await this.mfsInstance.rm(path, options);
  }

  async mfsMv(from: string, to: string): Promise<void> {
    this.ensureRunning();
    await this.mfsInstance.mv(from, to);
  }

  async mfsFlush(path?: string): Promise<CID> {
    this.ensureRunning();
    const stat = await this.mfsInstance.stat(path || '/');
    return stat.cid;
  }

  async dagPut(data: unknown): Promise<CID> {
    this.ensureRunning();
    const dag = dagCbor(this.helia);
    return dag.add(data);
  }

  async dagGet(cid: CID, path?: string): Promise<unknown> {
    this.ensureRunning();
    const dag = dagCbor(this.helia);
    return dag.get(cid);
  }

  async peers(): Promise<PeerConnection[]> {
    this.ensureRunning();
    const connections = this.helia.libp2p.getConnections();

    return connections.map(conn => ({
      peerId: conn.remotePeer.toString(),
      addresses: [conn.remoteAddr.toString()],
      direction: conn.direction,
    }));
  }

  async peerCount(): Promise<number> {
    this.ensureRunning();
    return this.helia.libp2p.getConnections().length;
  }

  async bandwidth(): Promise<BandwidthStats> {
    // Helia doesn't expose bandwidth stats directly
    return {
      totalIn: BigInt(0),
      totalOut: BigInt(0),
      rateIn: 0,
      rateOut: 0,
    };
  }

  async connect(multiaddr: string): Promise<void> {
    this.ensureRunning();
    const { multiaddr: ma } = await import('@multiformats/multiaddr');
    await this.helia.libp2p.dial(ma(multiaddr));
  }

  async disconnect(peerId: string): Promise<void> {
    this.ensureRunning();
    const connections = this.helia.libp2p.getConnections();
    for (const conn of connections) {
      if (conn.remotePeer.toString() === peerId) {
        await conn.close();
      }
    }
  }

  async repoStats(): Promise<RepoStats> {
    this.ensureRunning();
    // Simplified stats
    return {
      repoSize: BigInt(0),
      storageMax: BigInt(0),
      numBlocks: 0,
      path: this.options.persistence.path,
    };
  }

  async *repoGc(): AsyncIterable<CID> {
    this.ensureRunning();
    // Helia handles GC automatically
    return;
  }

  async findPeer(peerId: string): Promise<string[]> {
    this.ensureRunning();
    // Would require DHT service
    throw new Error('DHT findPeer not yet implemented');
  }

  async *findProviders(cid: CID): AsyncIterable<PeerInfo> {
    this.ensureRunning();
    // Would require DHT service
    throw new Error('DHT findProviders not yet implemented');
  }

  async provide(cid: CID): Promise<void> {
    this.ensureRunning();
    // Would require DHT service
    throw new Error('DHT provide not yet implemented');
  }
}
```

**Step 4: Run test to verify it passes**

Run: `npm test`
Expected: All tests pass (may take ~30s for Helia startup)

**Step 5: Commit**

```bash
git add src/backends/helia.ts test/backends/helia.test.ts
git commit -m "feat: add Helia backend implementation"
```

---

## Task 6: MCP Server Core

**Files:**
- Create: `src/server.ts`
- Modify: `src/index.ts`

**Step 1: Write MCP server setup**

Create `src/server.ts`:

```typescript
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { Config } from './config.js';
import { IPFSBackend } from './backends/interface.js';
import { HeliaBackend } from './backends/helia.js';
import { JobManager } from './jobs/manager.js';
import { registerContentTools } from './tools/content.js';
import { registerNodeTools } from './tools/node.js';
import { registerJobTools } from './tools/jobs.js';

export interface ServerContext {
  backend: IPFSBackend;
  jobManager: JobManager;
  config: Config;
}

export async function createServer(config: Config): Promise<{ server: Server; context: ServerContext }> {
  const backend = new HeliaBackend({
    persistence: config.persistence,
    libp2p: config.helia.libp2p,
  });

  const jobManager = new JobManager({
    maxConcurrent: config.jobs.maxConcurrent,
    defaultTimeout: config.jobs.defaultTimeout,
  });

  const context: ServerContext = {
    backend,
    jobManager,
    config,
  };

  const server = new Server(
    {
      name: 'mcp-ipfs',
      version: '0.1.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  // Collect all tool definitions
  const allTools = [
    ...registerContentTools(context),
    ...registerNodeTools(context),
    ...registerJobTools(context),
  ];

  // Handle list tools request
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: allTools.map(t => t.definition),
  }));

  // Handle tool calls
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const tool = allTools.find(t => t.definition.name === request.params.name);

    if (!tool) {
      throw new Error(`Unknown tool: ${request.params.name}`);
    }

    try {
      const result = await tool.handler(request.params.arguments || {});
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    } catch (error) {
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            error: error instanceof Error ? error.message : String(error),
            code: 'TOOL_ERROR',
          }, null, 2),
        }],
        isError: true,
      };
    }
  });

  return { server, context };
}

export async function runServer(config: Config): Promise<void> {
  const { server, context } = await createServer(config);

  // Start the backend
  await context.backend.start();

  // Connect to stdio transport
  const transport = new StdioServerTransport();
  await server.connect(transport);

  // Handle shutdown
  process.on('SIGINT', async () => {
    await context.backend.stop();
    process.exit(0);
  });
}
```

**Step 2: Update entry point**

Replace `src/index.ts`:

```typescript
#!/usr/bin/env node

import { loadConfig } from './config.js';
import { runServer } from './server.js';

async function main(): Promise<void> {
  try {
    const config = await loadConfig();
    console.error('MCP-IPFS server starting...');
    await runServer(config);
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

main();
```

**Step 3: Commit (tools files created in next tasks)**

```bash
git add src/server.ts src/index.ts
git commit -m "feat: add MCP server core with tool registration"
```

---

## Task 7: Content Tools

**Files:**
- Create: `src/tools/content.ts`
- Create: `test/tools/content.test.ts`

**Step 1: Write failing test for content tools**

Create `test/tools/content.test.ts`:

```typescript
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
    expect(result.cid).toMatch(/^bafy/); // CIDv1 prefix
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
```

**Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL with "Cannot find module '../../src/tools/content.js'"

**Step 3: Write content tools implementation**

Create `src/tools/content.ts`:

```typescript
import { CID } from 'multiformats/cid';
import type { ServerContext } from '../server.js';

interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

interface Tool {
  definition: ToolDefinition;
  handler: (args: Record<string, unknown>) => Promise<unknown>;
}

export function registerContentTools(context: ServerContext): Tool[] {
  const { backend } = context;

  return [
    // ipfs_add
    {
      definition: {
        name: 'ipfs_add',
        description: 'Add text, JSON, or binary content to IPFS. Returns the CID.',
        inputSchema: {
          type: 'object',
          properties: {
            content: { type: 'string', description: 'Text or JSON content to add' },
            pin: { type: 'boolean', description: 'Whether to pin the content (default: true)' },
          },
          required: ['content'],
        },
      },
      handler: async (args) => {
        const content = new TextEncoder().encode(args.content as string);
        const pin = args.pin !== false;
        const cid = await backend.add(content, { pin });
        return { cid: cid.toString(), pinned: pin };
      },
    },

    // ipfs_get
    {
      definition: {
        name: 'ipfs_get',
        description: 'Retrieve content from IPFS by CID.',
        inputSchema: {
          type: 'object',
          properties: {
            cid: { type: 'string', description: 'The CID of the content to retrieve' },
          },
          required: ['cid'],
        },
      },
      handler: async (args) => {
        const cid = CID.parse(args.cid as string);
        const data = await backend.get(cid);
        const content = new TextDecoder().decode(data);
        return { cid: args.cid, content, size: data.length };
      },
    },

    // ipfs_pin
    {
      definition: {
        name: 'ipfs_pin',
        description: 'Pin content to prevent garbage collection.',
        inputSchema: {
          type: 'object',
          properties: {
            cid: { type: 'string', description: 'The CID to pin' },
          },
          required: ['cid'],
        },
      },
      handler: async (args) => {
        const cid = CID.parse(args.cid as string);
        await backend.pin(cid);
        return { cid: args.cid, pinned: true };
      },
    },

    // ipfs_unpin
    {
      definition: {
        name: 'ipfs_unpin',
        description: 'Unpin content to allow garbage collection.',
        inputSchema: {
          type: 'object',
          properties: {
            cid: { type: 'string', description: 'The CID to unpin' },
          },
          required: ['cid'],
        },
      },
      handler: async (args) => {
        const cid = CID.parse(args.cid as string);
        await backend.unpin(cid);
        return { cid: args.cid, unpinned: true };
      },
    },

    // ipfs_pins_list
    {
      definition: {
        name: 'ipfs_pins_list',
        description: 'List all pinned CIDs.',
        inputSchema: {
          type: 'object',
          properties: {
            type: {
              type: 'string',
              enum: ['recursive', 'direct', 'all'],
              description: 'Filter by pin type'
            },
          },
        },
      },
      handler: async (args) => {
        const pins: Array<{ cid: string; type: string }> = [];
        for await (const pin of backend.listPins(args.type as 'recursive' | 'direct' | 'all')) {
          pins.push(pin);
        }
        return { pins, count: pins.length };
      },
    },

    // mfs_write
    {
      definition: {
        name: 'mfs_write',
        description: 'Write content to a mutable file path.',
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'MFS path (e.g., /docs/readme.txt)' },
            content: { type: 'string', description: 'Content to write' },
          },
          required: ['path', 'content'],
        },
      },
      handler: async (args) => {
        const content = new TextEncoder().encode(args.content as string);
        await backend.mfsWrite(args.path as string, content);
        return { path: args.path, written: true, size: content.length };
      },
    },

    // mfs_read
    {
      definition: {
        name: 'mfs_read',
        description: 'Read content from a mutable file path.',
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'MFS path to read' },
          },
          required: ['path'],
        },
      },
      handler: async (args) => {
        const data = await backend.mfsRead(args.path as string);
        return { path: args.path, content: new TextDecoder().decode(data), size: data.length };
      },
    },

    // mfs_ls
    {
      definition: {
        name: 'mfs_ls',
        description: 'List contents of an MFS directory.',
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'MFS directory path (default: /)' },
          },
        },
      },
      handler: async (args) => {
        const path = (args.path as string) || '/';
        const entries: Array<{ name: string; cid: string; type: string; size: string }> = [];
        for await (const entry of backend.mfsLs(path)) {
          entries.push({
            name: entry.name,
            cid: entry.cid,
            type: entry.type,
            size: entry.size.toString(),
          });
        }
        return { path, entries, count: entries.length };
      },
    },

    // mfs_mkdir
    {
      definition: {
        name: 'mfs_mkdir',
        description: 'Create a directory in MFS.',
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Directory path to create' },
            parents: { type: 'boolean', description: 'Create parent directories if needed' },
          },
          required: ['path'],
        },
      },
      handler: async (args) => {
        await backend.mfsMkdir(args.path as string, { parents: args.parents as boolean });
        return { path: args.path, created: true };
      },
    },

    // mfs_rm
    {
      definition: {
        name: 'mfs_rm',
        description: 'Remove a file or directory from MFS.',
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Path to remove' },
            recursive: { type: 'boolean', description: 'Remove directories recursively' },
          },
          required: ['path'],
        },
      },
      handler: async (args) => {
        await backend.mfsRm(args.path as string, { recursive: args.recursive as boolean });
        return { path: args.path, removed: true };
      },
    },

    // mfs_flush
    {
      definition: {
        name: 'mfs_flush',
        description: 'Flush MFS changes and get the root CID.',
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Path to flush (default: /)' },
          },
        },
      },
      handler: async (args) => {
        const cid = await backend.mfsFlush(args.path as string);
        return { path: args.path || '/', cid: cid.toString() };
      },
    },

    // dag_put
    {
      definition: {
        name: 'dag_put',
        description: 'Store IPLD data and return CID.',
        inputSchema: {
          type: 'object',
          properties: {
            data: { description: 'JSON data to store as IPLD' },
          },
          required: ['data'],
        },
      },
      handler: async (args) => {
        const cid = await backend.dagPut(args.data);
        return { cid: cid.toString() };
      },
    },

    // dag_get
    {
      definition: {
        name: 'dag_get',
        description: 'Retrieve IPLD data by CID.',
        inputSchema: {
          type: 'object',
          properties: {
            cid: { type: 'string', description: 'CID of the IPLD data' },
            path: { type: 'string', description: 'Optional path within the data' },
          },
          required: ['cid'],
        },
      },
      handler: async (args) => {
        const cid = CID.parse(args.cid as string);
        const data = await backend.dagGet(cid, args.path as string);
        return { cid: args.cid, data };
      },
    },
  ];
}
```

**Step 4: Run test to verify it passes**

Run: `npm test`
Expected: All tests pass

**Step 5: Commit**

```bash
git add src/tools/content.ts test/tools/content.test.ts
git commit -m "feat: add content tools (add, get, pin, MFS, DAG)"
```

---

## Task 8: Node Tools

**Files:**
- Create: `src/tools/node.ts`
- Create: `test/tools/node.test.ts`

**Step 1: Write failing test for node tools**

Create `test/tools/node.test.ts`:

```typescript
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
```

**Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL with "Cannot find module '../../src/tools/node.js'"

**Step 3: Write node tools implementation**

Create `src/tools/node.ts`:

```typescript
import type { ServerContext } from '../server.js';

interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

interface Tool {
  definition: ToolDefinition;
  handler: (args: Record<string, unknown>) => Promise<unknown>;
}

export function registerNodeTools(context: ServerContext): Tool[] {
  const { backend, jobManager } = context;

  return [
    // node_id
    {
      definition: {
        name: 'node_id',
        description: 'Get the node peer ID, public key, and version info.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      handler: async () => {
        const id = await backend.id();
        return {
          peerId: id.peerId,
          publicKey: id.publicKey,
          agentVersion: id.agentVersion,
          protocolVersion: id.protocolVersion,
          addresses: id.addresses,
        };
      },
    },

    // node_status
    {
      definition: {
        name: 'node_status',
        description: 'Quick health check of the IPFS node.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      handler: async () => {
        const running = backend.isRunning();
        const peerCount = running ? await backend.peerCount() : 0;
        const repoStats = running ? await backend.repoStats() : null;

        return {
          running,
          peerCount,
          repoSize: repoStats?.repoSize.toString() || '0',
          numBlocks: repoStats?.numBlocks || 0,
        };
      },
    },

    // node_version
    {
      definition: {
        name: 'node_version',
        description: 'Get detailed version information.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      handler: async () => {
        const id = await backend.id();
        return {
          agentVersion: id.agentVersion,
          protocolVersion: id.protocolVersion,
          backend: context.config.backend,
        };
      },
    },

    // peers_list
    {
      definition: {
        name: 'peers_list',
        description: 'List all connected peers with details.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      handler: async () => {
        const peers = await backend.peers();
        return {
          peers: peers.map(p => ({
            peerId: p.peerId,
            addresses: p.addresses,
            direction: p.direction,
            latency: p.latency,
          })),
          count: peers.length,
        };
      },
    },

    // peers_count
    {
      definition: {
        name: 'peers_count',
        description: 'Get the number of connected peers.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      handler: async () => {
        const count = await backend.peerCount();
        return { count };
      },
    },

    // bandwidth_stats
    {
      definition: {
        name: 'bandwidth_stats',
        description: 'Get network bandwidth statistics.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      handler: async () => {
        const stats = await backend.bandwidth();
        return {
          totalIn: stats.totalIn.toString(),
          totalOut: stats.totalOut.toString(),
          rateIn: stats.rateIn,
          rateOut: stats.rateOut,
        };
      },
    },

    // swarm_connect
    {
      definition: {
        name: 'swarm_connect',
        description: 'Connect to a peer by multiaddress.',
        inputSchema: {
          type: 'object',
          properties: {
            multiaddr: { type: 'string', description: 'Multiaddress of the peer' },
          },
          required: ['multiaddr'],
        },
      },
      handler: async (args) => {
        await backend.connect(args.multiaddr as string);
        return { connected: true, multiaddr: args.multiaddr };
      },
    },

    // swarm_disconnect
    {
      definition: {
        name: 'swarm_disconnect',
        description: 'Disconnect from a peer.',
        inputSchema: {
          type: 'object',
          properties: {
            peerId: { type: 'string', description: 'Peer ID to disconnect from' },
          },
          required: ['peerId'],
        },
      },
      handler: async (args) => {
        await backend.disconnect(args.peerId as string);
        return { disconnected: true, peerId: args.peerId };
      },
    },

    // repo_stats
    {
      definition: {
        name: 'repo_stats',
        description: 'Get repository statistics.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      handler: async () => {
        const stats = await backend.repoStats();
        return {
          repoSize: stats.repoSize.toString(),
          storageMax: stats.storageMax.toString(),
          numBlocks: stats.numBlocks,
          path: stats.path,
        };
      },
    },

    // repo_gc
    {
      definition: {
        name: 'repo_gc',
        description: 'Run garbage collection. Returns a job ID for long-running operation.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      handler: async () => {
        const jobId = await jobManager.createJob('repo_gc', async (updateProgress) => {
          const removed: string[] = [];
          for await (const cid of backend.repoGc()) {
            removed.push(cid.toString());
            updateProgress({
              current: removed.length,
              total: 0,
              message: `Removed ${removed.length} blocks`,
            });
          }
          return { removed, count: removed.length };
        });

        return { jobId, message: 'Garbage collection started' };
      },
    },
  ];
}
```

**Step 4: Run test to verify it passes**

Run: `npm test`
Expected: All tests pass

**Step 5: Commit**

```bash
git add src/tools/node.ts test/tools/node.test.ts
git commit -m "feat: add node tools (status, peers, bandwidth, repo)"
```

---

## Task 9: Job Tools

**Files:**
- Create: `src/tools/jobs.ts`
- Create: `test/tools/jobs.test.ts`

**Step 1: Write failing test for job tools**

Create `test/tools/jobs.test.ts`:

```typescript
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
```

**Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL with "Cannot find module '../../src/tools/jobs.js'"

**Step 3: Write job tools implementation**

Create `src/tools/jobs.ts`:

```typescript
import type { ServerContext } from '../server.js';

interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

interface Tool {
  definition: ToolDefinition;
  handler: (args: Record<string, unknown>) => Promise<unknown>;
}

export function registerJobTools(context: ServerContext): Tool[] {
  const { jobManager } = context;

  return [
    // job_status
    {
      definition: {
        name: 'job_status',
        description: 'Get the status of a background job.',
        inputSchema: {
          type: 'object',
          properties: {
            jobId: { type: 'string', description: 'The job ID to check' },
          },
          required: ['jobId'],
        },
      },
      handler: async (args) => {
        const job = jobManager.getStatus(args.jobId as string);

        if (!job) {
          return { error: 'Job not found', code: 'NOT_FOUND' };
        }

        return {
          id: job.id,
          type: job.type,
          status: job.status,
          progress: job.progress,
          result: job.result,
          error: job.error,
          createdAt: job.createdAt.toISOString(),
          updatedAt: job.updatedAt.toISOString(),
        };
      },
    },

    // jobs_list
    {
      definition: {
        name: 'jobs_list',
        description: 'List all background jobs.',
        inputSchema: {
          type: 'object',
          properties: {
            status: {
              type: 'string',
              enum: ['pending', 'running', 'completed', 'failed'],
              description: 'Filter by job status'
            },
          },
        },
      },
      handler: async (args) => {
        const jobs = jobManager.listJobs(args.status as 'pending' | 'running' | 'completed' | 'failed' | undefined);

        return {
          jobs: jobs.map(job => ({
            id: job.id,
            type: job.type,
            status: job.status,
            createdAt: job.createdAt.toISOString(),
            updatedAt: job.updatedAt.toISOString(),
          })),
          count: jobs.length,
        };
      },
    },

    // job_cancel
    {
      definition: {
        name: 'job_cancel',
        description: 'Cancel a pending job.',
        inputSchema: {
          type: 'object',
          properties: {
            jobId: { type: 'string', description: 'The job ID to cancel' },
          },
          required: ['jobId'],
        },
      },
      handler: async (args) => {
        const cancelled = jobManager.cancel(args.jobId as string);

        return {
          jobId: args.jobId,
          cancelled,
          message: cancelled ? 'Job cancelled' : 'Could not cancel job (may already be running or completed)',
        };
      },
    },
  ];
}
```

**Step 4: Run test to verify it passes**

Run: `npm test`
Expected: All tests pass

**Step 5: Commit**

```bash
git add src/tools/jobs.ts test/tools/jobs.test.ts
git commit -m "feat: add job management tools"
```

---

## Task 10: Integration Test & Final Polish

**Files:**
- Create: `test/integration.test.ts`
- Update: `README.md` (ensure commands work)

**Step 1: Write integration test**

Create `test/integration.test.ts`:

```typescript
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
```

**Step 2: Run all tests**

Run: `npm test`
Expected: All tests pass

**Step 3: Build and verify**

Run: `npm run build`
Expected: Compiles without errors

**Step 4: Commit**

```bash
git add test/integration.test.ts
git commit -m "test: add integration tests for full workflows"
```

**Step 5: Final commit with README and docs**

```bash
git add -A
git commit -m "docs: finalize README and project documentation"
```

---

## Summary

This plan implements MCP-IPFS in 10 tasks:

1. **Project Setup** - package.json, tsconfig, dependencies
2. **Configuration** - Config loading with env overrides
3. **Backend Interface** - Type definitions for IPFS operations
4. **Job Manager** - Async job queue with progress tracking
5. **Helia Backend** - Embedded IPFS implementation
6. **MCP Server Core** - Server setup and tool registration
7. **Content Tools** - add, get, pin, MFS, DAG
8. **Node Tools** - status, peers, bandwidth, repo
9. **Job Tools** - status, list, cancel
10. **Integration Tests** - End-to-end workflows

Each task follows TDD: write failing test → implement → verify → commit.

Total: ~30 bite-sized steps with frequent commits.
