# IPNS and DHT Implementation Design

**Date**: 2026-01-13
**Status**: Approved

## Overview

Add IPNS (InterPlanetary Name System) and DHT (Distributed Hash Table) operations to the MCP-IPFS server. These features enable mutable naming for content and peer/content discovery on the IPFS network.

## Design Decisions

1. **IPNS Key Management**: Auto-create keys on demand. When publishing with a named key that doesn't exist, create it automatically. No manual key management tools.

2. **DHT Provider Limits**: Configurable via `limit` parameter (default: 20 providers).

## IPNS Implementation

### Backend Methods (`src/backends/helia.ts`)

```typescript
// Uses @helia/ipns dependency
async publishIPNS(cid: CID, key?: string): Promise<string>
async resolveIPNS(name: string): Promise<CID>
async listIPNSKeys(): Promise<Array<{ name: string; id: string }>>
```

**publishIPNS behavior**:
- If `key` is provided and doesn't exist, auto-create via keychain
- If `key` is omitted, use the node's default "self" key
- Returns the IPNS name (e.g., `/ipns/k51...`)

### Tools (`src/tools/ipns.ts`)

| Tool | Description | Parameters |
|------|-------------|------------|
| `ipns_publish` | Publish CID under IPNS name | `cid` (required), `key` (optional) |
| `ipns_resolve` | Resolve IPNS name to CID | `name` (required) |
| `ipns_keys_list` | List available IPNS keys | none |

## DHT Implementation

### Backend Methods (`src/backends/helia.ts`)

```typescript
// Uses helia.libp2p.services.dht (KadDHT)
async findPeer(peerId: string): Promise<string[]>
async *findProviders(cid: CID, limit?: number): AsyncIterable<PeerInfo>
async provide(cid: CID): Promise<void>
```

### Tools (`src/tools/dht.ts`)

| Tool | Description | Parameters |
|------|-------------|------------|
| `dht_find_peer` | Find addresses for peer ID | `peerId` (required) |
| `dht_find_providers` | Find content providers | `cid` (required), `limit` (optional, default: 20) |
| `dht_provide` | Announce content availability | `cid` (required) |

**Note**: DHT operations can be slow (seconds to tens of seconds) and work best when the node has been running long enough to populate its routing table.

## File Changes

### New Files
- `src/tools/ipns.ts` - IPNS tool definitions (~80 lines)
- `src/tools/dht.ts` - DHT tool definitions (~100 lines)
- `test/ipns.test.ts` - IPNS tests
- `test/dht.test.ts` - DHT tests

### Modified Files
- `src/backends/helia.ts` - Implement 6 backend methods
- `src/server.ts` - Register new tool modules
- `package.json` - Add `@helia/ipns` dependency

## Dependencies

**New**:
- `@helia/ipns` - Official Helia IPNS module

## Testing Strategy

- **IPNS tests**: Test publish/resolve cycle, key auto-creation, key listing
- **DHT tests**: May require mocking since real DHT needs network peers; test interface contracts

## Implementation Order

1. Add `@helia/ipns` dependency
2. Implement IPNS backend methods
3. Create IPNS tools and register
4. Implement DHT backend methods
5. Create DHT tools and register
6. Add tests
7. Verify build and existing tests pass
