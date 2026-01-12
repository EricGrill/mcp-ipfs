import { CID } from 'multiformats/cid';
import type { ServerContext, Tool } from '../server.js';

export function registerContentTools(context: ServerContext): Tool[] {
  const { backend } = context;

  return [
    // ========================
    // Content Operations
    // ========================
    {
      definition: {
        name: 'ipfs_add',
        description: 'Add text or JSON content to IPFS and return the CID. Content is pinned by default.',
        inputSchema: {
          type: 'object',
          properties: {
            content: {
              type: 'string',
              description: 'Text or JSON string to add to IPFS',
            },
            pin: {
              type: 'boolean',
              description: 'Whether to pin the content (default: true)',
            },
          },
          required: ['content'],
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const content = args.content as string;
        const pin = args.pin !== false;
        const bytes = new TextEncoder().encode(content);
        const cid = await backend.add(bytes, { pin });
        return { cid: cid.toString(), pinned: pin };
      },
    },

    {
      definition: {
        name: 'ipfs_get',
        description: 'Retrieve content from IPFS by CID. Returns the content as a string.',
        inputSchema: {
          type: 'object',
          properties: {
            cid: {
              type: 'string',
              description: 'The CID of the content to retrieve',
            },
          },
          required: ['cid'],
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const cidStr = args.cid as string;
        const cid = CID.parse(cidStr);
        const bytes = await backend.get(cid);
        const content = new TextDecoder().decode(bytes);
        return { cid: cidStr, content, size: bytes.length };
      },
    },

    // ========================
    // Pinning Operations
    // ========================
    {
      definition: {
        name: 'ipfs_pin',
        description: 'Pin content by CID to prevent garbage collection',
        inputSchema: {
          type: 'object',
          properties: {
            cid: {
              type: 'string',
              description: 'The CID of the content to pin',
            },
          },
          required: ['cid'],
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const cidStr = args.cid as string;
        const cid = CID.parse(cidStr);
        await backend.pin(cid);
        return { cid: cidStr, pinned: true };
      },
    },

    {
      definition: {
        name: 'ipfs_unpin',
        description: 'Unpin content by CID, allowing it to be garbage collected',
        inputSchema: {
          type: 'object',
          properties: {
            cid: {
              type: 'string',
              description: 'The CID of the content to unpin',
            },
          },
          required: ['cid'],
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const cidStr = args.cid as string;
        const cid = CID.parse(cidStr);
        await backend.unpin(cid);
        return { cid: cidStr, unpinned: true };
      },
    },

    {
      definition: {
        name: 'ipfs_pins_list',
        description: 'List all pinned CIDs',
        inputSchema: {
          type: 'object',
          properties: {
            type: {
              type: 'string',
              enum: ['recursive', 'direct', 'all'],
              description: 'Type of pins to list (default: all)',
            },
          },
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const type = args.type as 'recursive' | 'direct' | 'all' | undefined;
        const pins: Array<{ cid: string; type: string }> = [];
        for await (const pin of backend.listPins(type)) {
          pins.push({ cid: pin.cid, type: pin.type });
        }
        return { pins, count: pins.length };
      },
    },

    // ========================
    // MFS (Mutable File System) Operations
    // ========================
    {
      definition: {
        name: 'mfs_write',
        description: 'Write content to a path in the Mutable File System',
        inputSchema: {
          type: 'object',
          properties: {
            path: {
              type: 'string',
              description: 'The MFS path to write to (e.g., /documents/file.txt)',
            },
            content: {
              type: 'string',
              description: 'The content to write',
            },
          },
          required: ['path', 'content'],
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const path = args.path as string;
        const content = args.content as string;
        const bytes = new TextEncoder().encode(content);
        await backend.mfsWrite(path, bytes);
        return { path, written: true, size: bytes.length };
      },
    },

    {
      definition: {
        name: 'mfs_read',
        description: 'Read content from a path in the Mutable File System',
        inputSchema: {
          type: 'object',
          properties: {
            path: {
              type: 'string',
              description: 'The MFS path to read from',
            },
          },
          required: ['path'],
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const path = args.path as string;
        const bytes = await backend.mfsRead(path);
        const content = new TextDecoder().decode(bytes);
        return { path, content, size: bytes.length };
      },
    },

    {
      definition: {
        name: 'mfs_ls',
        description: 'List contents of a directory in the Mutable File System',
        inputSchema: {
          type: 'object',
          properties: {
            path: {
              type: 'string',
              description: 'The MFS directory path to list (default: /)',
            },
          },
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const path = (args.path as string) || '/';
        const entries: Array<{ name: string; cid: string; size: string; type: string }> = [];
        for await (const entry of backend.mfsLs(path)) {
          entries.push({
            name: entry.name,
            cid: entry.cid,
            size: entry.size.toString(),
            type: entry.type,
          });
        }
        return { path, entries, count: entries.length };
      },
    },

    {
      definition: {
        name: 'mfs_mkdir',
        description: 'Create a directory in the Mutable File System',
        inputSchema: {
          type: 'object',
          properties: {
            path: {
              type: 'string',
              description: 'The MFS directory path to create',
            },
            parents: {
              type: 'boolean',
              description: 'Create parent directories if they do not exist (default: false)',
            },
          },
          required: ['path'],
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const path = args.path as string;
        const parents = args.parents === true;
        await backend.mfsMkdir(path, { parents });
        return { path, created: true };
      },
    },

    {
      definition: {
        name: 'mfs_rm',
        description: 'Remove a file or directory from the Mutable File System',
        inputSchema: {
          type: 'object',
          properties: {
            path: {
              type: 'string',
              description: 'The MFS path to remove',
            },
            recursive: {
              type: 'boolean',
              description: 'Remove directories recursively (default: false)',
            },
          },
          required: ['path'],
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const path = args.path as string;
        const recursive = args.recursive === true;
        await backend.mfsRm(path, { recursive });
        return { path, removed: true };
      },
    },

    {
      definition: {
        name: 'mfs_flush',
        description: 'Flush MFS changes and return the root CID',
        inputSchema: {
          type: 'object',
          properties: {
            path: {
              type: 'string',
              description: 'The MFS path to flush (default: /)',
            },
          },
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const path = args.path as string | undefined;
        const cid = await backend.mfsFlush(path);
        return { cid: cid.toString(), path: path || '/' };
      },
    },

    // ========================
    // DAG (IPLD) Operations
    // ========================
    {
      definition: {
        name: 'dag_put',
        description: 'Store IPLD data (JSON object) and return the CID',
        inputSchema: {
          type: 'object',
          properties: {
            data: {
              type: 'object',
              description: 'The JSON data to store as an IPLD node',
            },
          },
          required: ['data'],
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const data = args.data as unknown;
        const cid = await backend.dagPut(data);
        return { cid: cid.toString() };
      },
    },

    {
      definition: {
        name: 'dag_get',
        description: 'Retrieve IPLD data by CID',
        inputSchema: {
          type: 'object',
          properties: {
            cid: {
              type: 'string',
              description: 'The CID of the IPLD node to retrieve',
            },
            path: {
              type: 'string',
              description: 'Optional path within the IPLD node',
            },
          },
          required: ['cid'],
        },
      },
      handler: async (args: Record<string, unknown>) => {
        const cidStr = args.cid as string;
        const path = args.path as string | undefined;
        const cid = CID.parse(cidStr);
        const data = await backend.dagGet(cid, path);
        return { cid: cidStr, data };
      },
    },
  ];
}
