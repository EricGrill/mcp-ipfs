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
  findProviders(cid: CID, limit?: number): AsyncIterable<PeerInfo>;
  provide(cid: CID): Promise<void>;
}
