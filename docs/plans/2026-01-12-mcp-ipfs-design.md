# MCP-IPFS Server Design

## Overview

MCP-IPFS is a TypeScript MCP server that gives Claude full control over IPFS operations through an embedded Helia node with a pluggable backend architecture.

**Core capabilities:**
- Content storage and retrieval (add, get, pin, directories, IPNS, MFS, DAG)
- Node monitoring and management (status, peers, bandwidth, repo, DHT)
- Background job queue for long-running operations

## Architecture

```
┌─────────────────────────────────────────────────┐
│                   Claude                         │
└─────────────────────┬───────────────────────────┘
                      │ MCP Protocol
┌─────────────────────▼───────────────────────────┐
│              MCP-IPFS Server                     │
│  ┌───────────┐  ┌───────────┐  ┌─────────────┐ │
│  │  Content  │  │   Node    │  │    Job      │ │
│  │   Tools   │  │   Tools   │  │   Manager   │ │
│  └─────┬─────┘  └─────┬─────┘  └──────┬──────┘ │
│        └──────────┬───┴───────────────┘        │
│           ┌───────▼───────┐                     │
│           │ Backend Layer │                     │
│           └───────┬───────┘                     │
└───────────────────┼─────────────────────────────┘
          ┌─────────┼─────────┐
    ┌─────▼────┐ ┌──▼───┐ ┌───▼────┐
    │  Helia   │ │ Kubo │ │Pinning │
    │(embedded)│ │ API  │ │Services│
    └──────────┘ └──────┘ └────────┘
```

**Key components:**
- **Content Tools**: Add, get, pin, IPNS, MFS, DAG operations
- **Node Tools**: Status, peers, bandwidth, repo stats, swarm, DHT
- **Job Manager**: Queues long operations, tracks progress, enables polling
- **Backend Layer**: Abstraction over Helia (v1), Kubo, and pinning services (future)

## Content Tools

### Basic Operations
- `ipfs_add` - Add text, JSON, or file paths to IPFS. Returns CID. Options: pin (default true), wrap in directory
- `ipfs_get` - Retrieve content by CID. Returns text/JSON directly, or file path for binary
- `ipfs_pin` / `ipfs_unpin` - Manage pinned content to prevent garbage collection
- `ipfs_pins_list` - List all pinned CIDs with optional type filter (recursive, direct, indirect)

### Directory Operations (UnixFS)
- `ipfs_add_directory` - Add folder from local path, returns root CID
- `ipfs_ls` - List contents of a directory CID
- `ipfs_get_file` - Get specific file from within a directory by path

### IPNS (Mutable Names)
- `ipns_publish` - Publish CID to an IPNS name (key). Creates key if needed
- `ipns_resolve` - Resolve IPNS name to current CID
- `ipns_keys_list` - List available IPNS keys

### MFS (Mutable File System)
- `mfs_write` - Write content to a mutable path (e.g., `/docs/readme.md`)
- `mfs_read` - Read content from MFS path
- `mfs_ls` / `mfs_mkdir` / `mfs_rm` / `mfs_mv` - Standard file operations
- `mfs_flush` - Flush MFS to get current root CID

### DAG Operations
- `dag_put` - Store arbitrary IPLD data, returns CID
- `dag_get` - Retrieve IPLD node by CID, optionally traverse path

## Node Monitoring Tools

### Status & Identity
- `node_id` - Returns peer ID, public key, agent version, protocol version
- `node_status` - Quick health check: running, peer count, repo size, uptime
- `node_version` - Detailed version info for the IPFS implementation

### Network & Peers
- `peers_list` - Connected peers with addresses, latency, direction (inbound/outbound)
- `peers_count` - Simple peer count for quick checks
- `bandwidth_stats` - Total and rate of bytes in/out, optionally per-peer or per-protocol
- `swarm_connect` - Manually connect to a peer by multiaddr
- `swarm_disconnect` - Disconnect from a specific peer

### Repository
- `repo_stats` - Repo size, storage max, number of blocks, datastore path
- `repo_gc` - Trigger garbage collection (returns job ID - can be slow)

### DHT (Distributed Hash Table)
- `dht_findpeer` - Find addresses for a peer ID
- `dht_findprovs` - Find peers providing a specific CID
- `dht_provide` - Announce that this node provides a CID

### Configuration
- `config_get` - Read config value by key
- `config_set` - Update config value (some require restart)

## Job Manager

Long-running IPFS operations run as background jobs with progress tracking.

### Job Lifecycle
```
Start Operation → Job Created → Running → Completed/Failed
                      │              │
                      └── Poll ──────┘
```

### Job Tools
- `job_status` - Get status of a job by ID: `pending`, `running`, `completed`, `failed`
- `jobs_list` - List all jobs, optionally filter by status
- `job_cancel` - Cancel a running job if possible

### Job Response Structure
```typescript
{
  jobId: string;
  status: "pending" | "running" | "completed" | "failed";
  type: string;           // e.g., "ipfs_add", "repo_gc"
  progress?: {
    current: number;
    total: number;
    message: string;      // e.g., "Uploading chunk 3/10"
  };
  result?: any;           // Present when completed
  error?: string;         // Present when failed
  createdAt: string;
  updatedAt: string;
}
```

### Operations that return job IDs
- `ipfs_add` (large files/directories)
- `ipfs_get` (large content)
- `ipfs_add_directory`
- `repo_gc`
- `dht_findprovs` (can take time)
- `ipns_publish` (DHT propagation)

Small operations return results directly - the server auto-detects based on content size and operation type.

## Backend Layer

The backend layer abstracts IPFS implementations so you can swap or combine them.

### Backend Interface
```typescript
interface IPFSBackend {
  // Content
  add(content: Uint8Array, options?: AddOptions): Promise<CID>;
  get(cid: CID): Promise<Uint8Array>;
  pin(cid: CID): Promise<void>;
  unpin(cid: CID): Promise<void>;
  // ... other operations
}
```

### V1: Helia Backend
- Embedded in the MCP server process
- No external dependencies to run
- Uses `@helia/unixfs`, `@helia/mfs`, `@helia/ipns`
- Blockstore: LevelDB (persistent) or MemoryBlockstore (ephemeral)

### Future Backends
- **Kubo** - HTTP API client for existing go-ipfs nodes
- **Pinning Services** - Pinata, Web3.Storage via IPFS Pinning Service API

## Configuration

**Config file (`mcp-ipfs.config.json`):**
```json
{
  "backend": "helia",
  "persistence": {
    "enabled": true,
    "path": "./ipfs-data"
  },
  "helia": {
    "libp2p": {
      "addresses": ["/ip4/0.0.0.0/tcp/4002"],
      "bootstrap": true
    }
  },
  "jobs": {
    "maxConcurrent": 3,
    "defaultTimeout": 300000
  }
}
```

Environment variables override config: `MCP_IPFS_PERSISTENCE_ENABLED`, `MCP_IPFS_DATA_PATH`, etc.

## Project Structure

```
mcp-ipfs/
├── src/
│   ├── index.ts              # MCP server entry point
│   ├── server.ts             # MCP server setup
│   ├── tools/
│   │   ├── content.ts        # Content operation tools
│   │   ├── node.ts           # Node monitoring tools
│   │   └── jobs.ts           # Job management tools
│   ├── backends/
│   │   ├── interface.ts      # Backend abstraction
│   │   └── helia.ts          # Helia implementation
│   ├── jobs/
│   │   └── manager.ts        # Job queue and tracking
│   └── config.ts             # Configuration loading
├── test/
│   ├── content.test.ts
│   ├── node.test.ts
│   └── jobs.test.ts
├── package.json
├── tsconfig.json
└── mcp-ipfs.config.json
```

## Error Handling

- All tools return structured errors with `code` and `message`
- Codes: `INVALID_CID`, `NOT_FOUND`, `TIMEOUT`, `NETWORK_ERROR`, `JOB_FAILED`
- Network errors include retry suggestion where applicable
- Jobs capture errors with stack traces for debugging

## Testing Strategy

- Unit tests with in-memory blockstore (fast, isolated)
- Integration tests spin up real Helia node
- Mock MCP client for end-to-end tool testing

## Key Dependencies

- `@modelcontextprotocol/sdk` - MCP server framework
- `helia` + `@helia/unixfs`, `@helia/mfs`, `@helia/ipns`
- `@libp2p/bootstrap`, `@chainsafe/libp2p-noise`, `@chainsafe/libp2p-yamux`
- `vitest` for testing
