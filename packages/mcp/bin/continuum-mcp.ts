#!/usr/bin/env node
// stdio MCP server. Add to an MCP client, e.g.:
//   { "command": "node", "args": ["<repo>/packages/mcp/bin/continuum-mcp.ts"] }
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from '../src/server.ts';

await createServer().connect(new StdioServerTransport());
