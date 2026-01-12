import type { ServerContext, Tool } from '../server.js';

export function registerNodeTools(context: ServerContext): Tool[] {
  const { backend, jobManager } = context;

  return [
    // ========================
    // Node Identity
    // ========================
    {
      definition: {
        name: 'node_id',
        description: 'Get the peer ID, public key, agent version, protocol version, and addresses of this IPFS node',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      handler: async () => {
        const info = await backend.id();
        return {
          peerId: info.peerId,
          publicKey: info.publicKey,
          agentVersion: info.agentVersion,
          protocolVersion: info.protocolVersion,
          addresses: info.addresses,
        };
      },
    },

    // ========================
    // Node Status
    // ========================
    {
      definition: {
        name: 'node_status',
        description: 'Quick health check of the IPFS node',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      handler: async () => {
        const running = backend.isRunning();
        const peerCount = await backend.peerCount();
        const repoStats = await backend.repoStats();
        return {
          running,
          peerCount,
          repoSize: repoStats.repoSize.toString(),
          numBlocks: repoStats.numBlocks,
        };
      },
    },

    {
      definition: {
        name: 'node_version',
        description: 'Get detailed version information about the IPFS node',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      handler: async () => {
        const info = await backend.id();
        return {
          agentVersion: info.agentVersion,
          protocolVersion: info.protocolVersion,
          backend: context.config.backend,
        };
      },
    },

    // ========================
    // Peers
    // ========================
    {
      definition: {
        name: 'peers_list',
        description: 'List all connected peers with their details',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      handler: async () => {
        const peers = await backend.peers();
        return {
          peers: peers.map((peer) => ({
            peerId: peer.peerId,
            addresses: peer.addresses,
            direction: peer.direction,
            latency: peer.latency,
          })),
          count: peers.length,
        };
      },
    },

    {
      definition: {
        name: 'peers_count',
        description: 'Get the number of connected peers',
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

    // ========================
    // Bandwidth
    // ========================
    {
      definition: {
        name: 'bandwidth_stats',
        description: 'Get network bandwidth metrics',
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

    // ========================
    // Swarm
    // ========================
    {
      definition: {
        name: 'swarm_connect',
        description: 'Connect to a peer by multiaddr',
        inputSchema: {
          type: 'object',
          properties: {
            multiaddr: {
              type: 'string',
              description: 'The multiaddr of the peer to connect to',
            },
          },
          required: ['multiaddr'],
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const multiaddr = args.multiaddr as string;
        await backend.connect(multiaddr);
        return { connected: true, multiaddr };
      },
    },

    {
      definition: {
        name: 'swarm_disconnect',
        description: 'Disconnect from a peer',
        inputSchema: {
          type: 'object',
          properties: {
            peerId: {
              type: 'string',
              description: 'The peer ID to disconnect from',
            },
          },
          required: ['peerId'],
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const peerId = args.peerId as string;
        await backend.disconnect(peerId);
        return { disconnected: true, peerId };
      },
    },

    // ========================
    // Repository
    // ========================
    {
      definition: {
        name: 'repo_stats',
        description: 'Get repository statistics',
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

    {
      definition: {
        name: 'repo_gc',
        description: 'Trigger garbage collection to remove unpinned content (returns job ID for tracking)',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      handler: async () => {
        const jobId = await jobManager.createJob('repo_gc', async (updateProgress) => {
          const removed: string[] = [];
          let count = 0;

          for await (const cid of backend.repoGc()) {
            removed.push(cid.toString());
            count++;
            updateProgress({
              current: count,
              total: count, // Unknown total, so set equal to current
              message: `Removed ${count} blocks`,
            });
          }

          return { removed, count };
        });

        return {
          jobId,
          message: 'Garbage collection started. Use job_status to check progress.',
        };
      },
    },
  ];
}
