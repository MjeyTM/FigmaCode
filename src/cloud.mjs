import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';
import { version } from '../client.mjs';

export const endpoint = 'https://mcp.figma.com/mcp';
export async function connectCloud() {
  const client = new Client({ name: 'figmacode', version });
  const proxy = fileURLToPath(import.meta.resolve('mcp-remote/dist/proxy.js'));
  const env = {};
  for (const k of [
    'DISPLAY',
    'WAYLAND_DISPLAY',
    'XDG_RUNTIME_DIR',
    'DBUS_SESSION_BUS_ADDRESS',
    'MCP_REMOTE_CONFIG_DIR',
  ])
    if (process.env[k]) env[k] = process.env[k];
  const transport = new StdioClientTransport({
    env,
    command: process.execPath,
    args: [proxy, endpoint, '--transport', 'http-only'],
    stderr: 'inherit',
  });
  try {
    await client.connect(transport, { timeout: 180000 });
    return client;
  } catch (e) {
    await client.close();
    throw e;
  }
}
export async function collect(client, method, key) {
  const items = [];
  let cursor;
  const seen = new Set();
  do {
    if (seen.has(cursor)) throw Error('Repeated cloud cursor');
    seen.add(cursor);
    const result = await client[method](cursor ? { cursor } : {});
    items.push(...result[key]);
    cursor = result.nextCursor;
  } while (cursor);
  return items;
}
