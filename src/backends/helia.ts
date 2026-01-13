import { createHelia } from 'helia';
import { unixfs } from '@helia/unixfs';
import { mfs } from '@helia/mfs';
import { dagCbor } from '@helia/dag-cbor';
import { ipns } from '@helia/ipns';
import { generateKeyPair, privateKeyFromProtobuf, privateKeyToProtobuf } from '@libp2p/crypto/keys';
import { LevelBlockstore } from 'blockstore-level';
import { MemoryBlockstore } from 'blockstore-core';
import { LevelDatastore } from 'datastore-level';
import { MemoryDatastore } from 'datastore-core';
import { Key } from 'interface-datastore';
import { CID } from 'multiformats/cid';
import { peerIdFromPublicKey } from '@libp2p/peer-id';
import { readFile } from 'node:fs/promises';
import type { Helia } from '@helia/interface';
import type { UnixFS } from '@helia/unixfs';
import type { MFS } from '@helia/mfs';
import type { DAGCBOR } from '@helia/dag-cbor';
import type { IPNS } from '@helia/ipns';
import type { PrivateKey } from '@libp2p/interface';
import type { Blockstore } from 'interface-blockstore';
import type { Datastore } from 'interface-datastore';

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
    bootstrap: boolean;
    addresses: string[];
  };
}

export class HeliaBackend implements IPFSBackend {
  private helia: Helia | null = null;
  private unixFs: UnixFS | null = null;
  private mfsFs: MFS | null = null;
  private dagCborFs: DAGCBOR | null = null;
  private ipnsFs: IPNS | null = null;
  private blockstore: Blockstore | null = null;
  private datastore: Datastore | null = null;
  private running = false;
  private readonly options: HeliaBackendOptions;
  private static readonly IPNS_KEY_PREFIX = '/ipns-keys/';

  constructor(options: HeliaBackendOptions) {
    this.options = options;
  }

  async start(): Promise<void> {
    if (this.running) return;

    // Create blockstore and datastore based on persistence settings
    if (this.options.persistence.enabled) {
      this.blockstore = new LevelBlockstore(`${this.options.persistence.path}/blocks`);
      this.datastore = new LevelDatastore(`${this.options.persistence.path}/data`);
    } else {
      this.blockstore = new MemoryBlockstore();
      this.datastore = new MemoryDatastore();
    }

    // Create Helia node
    this.helia = await createHelia({
      blockstore: this.blockstore,
      datastore: this.datastore,
      start: true,
    });

    // Initialize helpers
    this.unixFs = unixfs(this.helia);
    this.mfsFs = mfs(this.helia);
    this.dagCborFs = dagCbor(this.helia);
    this.ipnsFs = ipns(this.helia);

    this.running = true;
  }

  async stop(): Promise<void> {
    if (!this.running || !this.helia) return;

    await this.helia.stop();
    this.helia = null;
    this.unixFs = null;
    this.mfsFs = null;
    this.dagCborFs = null;
    this.ipnsFs = null;
    this.blockstore = null;
    this.datastore = null;
    this.running = false;
  }

  isRunning(): boolean {
    return this.running;
  }

  private ensureRunning(): void {
    if (!this.running || !this.helia) {
      throw new Error('Helia backend is not running');
    }
  }

  async id(): Promise<PeerInfo> {
    this.ensureRunning();
    const libp2p = this.helia!.libp2p;
    const peerId = libp2p.peerId.toString();
    const addresses = libp2p.getMultiaddrs().map((ma) => ma.toString());

    return {
      peerId,
      agentVersion: 'helia/5.0.0',
      protocolVersion: '1.0.0',
      addresses,
    };
  }

  async add(content: Uint8Array, options?: AddOptions): Promise<CID> {
    this.ensureRunning();
    const cid = await this.unixFs!.addBytes(content);

    // Pin by default unless explicitly disabled
    if (options?.pin !== false) {
      await this.pin(cid);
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
    for await (const chunk of this.unixFs!.cat(cid)) {
      chunks.push(chunk);
    }

    // Concatenate all chunks
    const totalLength = chunks.reduce((acc, chunk) => acc + chunk.length, 0);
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
    // Consume the async generator to complete the pin operation
    for await (const _ of this.helia!.pins.add(cid)) {
      // drain the generator
    }
  }

  async unpin(cid: CID): Promise<void> {
    this.ensureRunning();
    // Consume the async generator to complete the unpin operation
    for await (const _ of this.helia!.pins.rm(cid)) {
      // drain the generator
    }
  }

  async *listPins(type?: 'recursive' | 'direct' | 'all'): AsyncIterable<PinInfo> {
    this.ensureRunning();
    for await (const pin of this.helia!.pins.ls()) {
      yield {
        cid: pin.cid.toString(),
        type: pin.depth === Infinity ? 'recursive' : 'direct',
      };
    }
  }

  async addDirectory(path: string, options?: AddOptions): Promise<CID> {
    this.ensureRunning();
    // For now, create an empty directory
    // Full directory import would use globSource
    const cid = await this.unixFs!.addDirectory();

    if (options?.pin !== false) {
      await this.pin(cid);
    }

    return cid;
  }

  async *ls(cid: CID): AsyncIterable<DirectoryEntry> {
    this.ensureRunning();
    for await (const entry of this.unixFs!.ls(cid)) {
      yield {
        name: entry.name,
        cid: entry.cid.toString(),
        size: entry.size ?? BigInt(0),
        type: entry.type === 'directory' ? 'directory' : 'file',
      };
    }
  }

  // IPNS key management helpers
  private async getOrCreateKey(keyName: string): Promise<PrivateKey> {
    this.ensureRunning();
    const datastoreKey = new Key(`${HeliaBackend.IPNS_KEY_PREFIX}${keyName}`);

    try {
      // Try to load existing key
      const keyBytes = await this.datastore!.get(datastoreKey);
      return privateKeyFromProtobuf(keyBytes);
    } catch {
      // Key doesn't exist, create new one
      const privateKey = await generateKeyPair('Ed25519');
      const keyBytes = privateKeyToProtobuf(privateKey);
      await this.datastore!.put(datastoreKey, keyBytes);
      return privateKey;
    }
  }

  private async getSelfKey(): Promise<PrivateKey> {
    // Use the node's peerId private key for 'self'
    // Fall back to creating a 'self' key in datastore
    return this.getOrCreateKey('self');
  }

  // IPNS methods
  async publishIPNS(cid: CID, key?: string): Promise<string> {
    this.ensureRunning();

    const keyName = key || 'self';
    const privateKey = keyName === 'self'
      ? await this.getSelfKey()
      : await this.getOrCreateKey(keyName);

    // Publish to IPNS
    await this.ipnsFs!.publish(privateKey, cid);

    // Return the IPNS name (peer ID derived from public key)
    const peerId = peerIdFromPublicKey(privateKey.publicKey);
    return `/ipns/${peerId.toString()}`;
  }

  async resolveIPNS(name: string): Promise<CID> {
    this.ensureRunning();

    // Parse the IPNS name - accept both /ipns/... and raw peer ID
    const peerIdStr = name.startsWith('/ipns/') ? name.slice(6) : name;
    const { peerIdFromString } = await import('@libp2p/peer-id');
    const peerId = peerIdFromString(peerIdStr);

    // For Ed25519 peer IDs, the public key is embedded inline
    // For other types, we need to have the key stored locally
    if (!peerId.publicKey) {
      throw new Error('Cannot resolve IPNS name: peer ID does not contain embedded public key. Only Ed25519 IPNS names are supported for external resolution.');
    }

    // Resolve the IPNS name using the embedded public key
    const result = await this.ipnsFs!.resolve(peerId.publicKey);
    return result.cid;
  }

  async listIPNSKeys(): Promise<Array<{ name: string; id: string }>> {
    this.ensureRunning();

    const keys: Array<{ name: string; id: string }> = [];

    // Iterate through all stored keys with the IPNS prefix
    for await (const entry of this.datastore!.query({ prefix: HeliaBackend.IPNS_KEY_PREFIX })) {
      const keyPath = entry.key.toString();
      const keyName = keyPath.slice(HeliaBackend.IPNS_KEY_PREFIX.length);
      try {
        const keyBytes = await this.datastore!.get(entry.key);
        const privateKey = privateKeyFromProtobuf(keyBytes);
        const peerId = peerIdFromPublicKey(privateKey.publicKey);
        keys.push({ name: keyName, id: peerId.toString() });
      } catch {
        // Skip invalid keys
      }
    }

    return keys;
  }

  // MFS operations
  async mfsWrite(path: string, content: Uint8Array): Promise<void> {
    this.ensureRunning();
    await this.mfsFs!.writeBytes(content, path);
  }

  async mfsRead(path: string): Promise<Uint8Array> {
    this.ensureRunning();
    const chunks: Uint8Array[] = [];
    for await (const chunk of this.mfsFs!.cat(path)) {
      chunks.push(chunk);
    }

    const totalLength = chunks.reduce((acc, chunk) => acc + chunk.length, 0);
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
    for await (const entry of this.mfsFs!.ls(path)) {
      yield {
        name: entry.name,
        cid: entry.cid.toString(),
        size: entry.size ?? BigInt(0),
        type: entry.type === 'directory' ? 'directory' : 'file',
      };
    }
  }

  async mfsMkdir(path: string, options?: { parents?: boolean }): Promise<void> {
    this.ensureRunning();
    await this.mfsFs!.mkdir(path, { force: options?.parents ?? false });
  }

  async mfsRm(path: string, options?: { recursive?: boolean }): Promise<void> {
    this.ensureRunning();
    await this.mfsFs!.rm(path);
  }

  async mfsMv(from: string, to: string): Promise<void> {
    this.ensureRunning();
    // MFS doesn't have a direct move, so we copy then delete
    await this.mfsFs!.cp(from, to);
    await this.mfsFs!.rm(from);
  }

  async mfsFlush(path?: string): Promise<CID> {
    this.ensureRunning();
    const stats = await this.mfsFs!.stat(path ?? '/');
    return stats.cid;
  }

  // DAG operations
  async dagPut(data: unknown): Promise<CID> {
    this.ensureRunning();
    return this.dagCborFs!.add(data);
  }

  async dagGet(cid: CID, path?: string): Promise<unknown> {
    this.ensureRunning();
    return this.dagCborFs!.get(cid);
  }

  // Network operations
  async peers(): Promise<PeerConnection[]> {
    this.ensureRunning();
    const connections = this.helia!.libp2p.getConnections();
    return connections.map((conn) => ({
      peerId: conn.remotePeer.toString(),
      addresses: [conn.remoteAddr.toString()],
      direction: conn.direction as 'inbound' | 'outbound',
    }));
  }

  async peerCount(): Promise<number> {
    this.ensureRunning();
    return this.helia!.libp2p.getConnections().length;
  }

  async bandwidth(): Promise<BandwidthStats> {
    this.ensureRunning();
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
    await this.helia!.libp2p.dial(ma(multiaddr));
  }

  async disconnect(peerId: string): Promise<void> {
    this.ensureRunning();
    const { peerIdFromString } = await import('@libp2p/peer-id');
    const id = peerIdFromString(peerId);
    const connections = this.helia!.libp2p.getConnections(id);
    for (const conn of connections) {
      await conn.close();
    }
  }

  // Repo operations
  async repoStats(): Promise<RepoStats> {
    this.ensureRunning();
    // Basic stats - actual implementation would need to query blockstore
    return {
      repoSize: BigInt(0),
      storageMax: BigInt(0),
      numBlocks: 0,
      path: this.options.persistence.path || 'memory',
    };
  }

  async *repoGc(): AsyncIterable<CID> {
    this.ensureRunning();
    // Helia's gc doesn't return removed CIDs via progress events easily
    // For now, just run gc without yielding CIDs
    await this.helia!.gc();
  }

  // DHT operations
  async findPeer(peerId: string): Promise<string[]> {
    this.ensureRunning();
    const { peerIdFromString } = await import('@libp2p/peer-id');
    const id = peerIdFromString(peerId);

    // Use libp2p's peer routing to find the peer
    const peerInfo = await this.helia!.libp2p.peerRouting.findPeer(id);
    return peerInfo.multiaddrs.map((ma) => ma.toString());
  }

  async *findProviders(cid: CID, limit: number = 20): AsyncIterable<PeerInfo> {
    this.ensureRunning();

    let count = 0;
    for await (const provider of this.helia!.libp2p.contentRouting.findProviders(cid)) {
      if (count >= limit) break;

      yield {
        peerId: provider.id.toString(),
        agentVersion: 'unknown',
        protocolVersion: 'unknown',
        addresses: provider.multiaddrs.map((ma) => ma.toString()),
      };
      count++;
    }
  }

  async provide(cid: CID): Promise<void> {
    this.ensureRunning();
    await this.helia!.libp2p.contentRouting.provide(cid);
  }
}
