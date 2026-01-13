import { CID } from 'multiformats/cid';
import type { ServerContext, Tool } from '../server.js';

export function registerIPNSTools(context: ServerContext): Tool[] {
  const { backend } = context;

  return [
    // ========================
    // IPNS Operations
    // ========================
    {
      definition: {
        name: 'ipns_publish',
        description:
          'Publish a CID to IPNS under a named key. If the key does not exist, it will be created automatically. Returns the IPNS name that can be used to resolve the content.',
        inputSchema: {
          type: 'object',
          properties: {
            cid: {
              type: 'string',
              description: 'The CID of the content to publish',
            },
            key: {
              type: 'string',
              description:
                'Name of the key to publish under (default: "self"). If the key does not exist, it will be created.',
            },
          },
          required: ['cid'],
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const cidStr = args.cid as string;
        const key = args.key as string | undefined;
        const cid = CID.parse(cidStr);
        const name = await backend.publishIPNS(cid, key);
        return {
          name,
          cid: cidStr,
          key: key || 'self',
        };
      },
    },

    {
      definition: {
        name: 'ipns_resolve',
        description:
          'Resolve an IPNS name to its current CID. Accepts either a full IPNS path (/ipns/...) or just the peer ID.',
        inputSchema: {
          type: 'object',
          properties: {
            name: {
              type: 'string',
              description: 'The IPNS name to resolve (e.g., /ipns/k51... or just the peer ID)',
            },
          },
          required: ['name'],
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const name = args.name as string;
        const cid = await backend.resolveIPNS(name);
        return {
          name,
          cid: cid.toString(),
        };
      },
    },

    {
      definition: {
        name: 'ipns_keys_list',
        description: 'List all IPNS keys available on this node. Each key can be used to publish content under a unique IPNS name.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      handler: async () => {
        const keys = await backend.listIPNSKeys();
        return {
          keys,
          count: keys.length,
        };
      },
    },
  ];
}
