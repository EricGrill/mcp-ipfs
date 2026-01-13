import { CID } from 'multiformats/cid';
import type { ServerContext, Tool } from '../server.js';

export function registerDHTTools(context: ServerContext): Tool[] {
  const { backend } = context;

  return [
    // ========================
    // DHT Operations
    // ========================
    {
      definition: {
        name: 'dht_find_peer',
        description:
          'Find the network addresses for a peer using the DHT. Returns multiaddresses where the peer can be reached. Note: DHT queries can take several seconds.',
        inputSchema: {
          type: 'object',
          properties: {
            peerId: {
              type: 'string',
              description: 'The peer ID to find addresses for',
            },
          },
          required: ['peerId'],
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const peerId = args.peerId as string;
        const addresses = await backend.findPeer(peerId);
        return {
          peerId,
          addresses,
          count: addresses.length,
        };
      },
    },

    {
      definition: {
        name: 'dht_find_providers',
        description:
          'Find peers that are providing (have) specific content by CID. Returns a list of peers that can serve the content. Note: DHT queries can take several seconds.',
        inputSchema: {
          type: 'object',
          properties: {
            cid: {
              type: 'string',
              description: 'The CID of the content to find providers for',
            },
            limit: {
              type: 'number',
              description: 'Maximum number of providers to return (default: 20)',
            },
          },
          required: ['cid'],
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const cidStr = args.cid as string;
        const limit = (args.limit as number) || 20;
        const cid = CID.parse(cidStr);

        const providers: Array<{ peerId: string; addresses: string[] }> = [];
        for await (const provider of backend.findProviders(cid, limit)) {
          providers.push({
            peerId: provider.peerId,
            addresses: provider.addresses,
          });
        }

        return {
          cid: cidStr,
          providers,
          count: providers.length,
        };
      },
    },

    {
      definition: {
        name: 'dht_provide',
        description:
          'Announce to the DHT that this node is providing (has) specific content. This helps other peers discover that they can retrieve this content from this node.',
        inputSchema: {
          type: 'object',
          properties: {
            cid: {
              type: 'string',
              description: 'The CID of the content to announce as providing',
            },
          },
          required: ['cid'],
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const cidStr = args.cid as string;
        const cid = CID.parse(cidStr);
        await backend.provide(cid);
        return {
          cid: cidStr,
          providing: true,
        };
      },
    },
  ];
}
