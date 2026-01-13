import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool as MCPTool,
} from '@modelcontextprotocol/sdk/types.js';
import { Config } from './config.js';
import { IPFSBackend } from './backends/interface.js';
import { HeliaBackend } from './backends/helia.js';
import { JobManager } from './jobs/manager.js';
import { registerContentTools } from './tools/content.js';
import { registerNodeTools } from './tools/node.js';
import { registerJobTools } from './tools/jobs.js';
import { registerIPNSTools } from './tools/ipns.js';
import { registerDHTTools } from './tools/dht.js';

export interface Tool {
  definition: MCPTool;
  handler: (args: Record<string, unknown>) => Promise<unknown>;
}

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
    ...registerIPNSTools(context),
    ...registerDHTTools(context),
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
