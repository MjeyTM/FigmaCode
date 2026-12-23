import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/mcp.mjs';
import { catalog, validate, jsonSchema } from '../src/catalog.mjs';
import { diffSnapshots } from '../src/files.mjs';
import { execFileSync } from 'node:child_process';
const who = { name: 'figmacode-test', version: '1.0.0' };
const session = 'abcdef123456';
async function pair(t, opts) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  const server = createServer(opts),
    client = new Client(who);
  t.after(async () => {
    await client.close();
    await server.close();
  });
  await server.connect(b);
  await client.connect(a);
  return client;
}
test('real stdio server works with the SDK and validates without a file', async (t) => {
  const client = new Client(who);
  const dir = mkdtempSync(path.join(tmpdir(), 'fc-stdio-'));
  const env = { FIGMACODE_HOME: path.join(dir, 'data'), FIGMACODE_PORT: '49872' };
  t.after(async () => {
    await client.close();
    execFileSync(process.execPath, ['figctl', 'stop'], { env: { ...process.env, ...env } });
    rmSync(dir, { recursive: true, force: true });
  });
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: ['figctl', 'mcp'], env }),
  );
  const names = (await client.listTools()).tools.map((t) => t.name);
  assert(names.includes('sessions') && names.includes('get_screenshot') && !names.includes('create'));
  const sessions = await client.callTool({ name: 'sessions', arguments: {} });
  assert.deepEqual(JSON.parse(sessions.content[0].text).sessions, []);
  const steps = JSON.parse(readFileSync('examples/card.json'));
  const answer = await client.callTool({ name: 'validate', arguments: { steps } });
  assert.equal(JSON.parse(answer.content[0].text).valid, true);
  assert.equal((await client.callTool({ name: 'batch', arguments: { session, steps } })).isError, true);
  assert.equal((await client.listResources()).resources.length, 3);
  assert.equal((await client.readResource({ uri: 'figmacode://example/card' })).contents.length, 1);
  assert.equal((await client.listPrompts()).prompts.length, 3);
  assert.match((await client.getPrompt({ name: 'review_design' })).messages[0].content.text, /audit/);
});
test('write mode pins the file, denies delete by default, formats images', async (t) => {
  const sent = [];
  const client = await pair(t, {
    write: true,
    pin: session,
    dispatch: async (command, chosen) => {
      sent.push({ command, chosen });
      if (command.op === 'get_screenshot') return { base64: 'AQID', format: 'PNG' };
      return { id: '1:2' };
    },
  });
  const { tools } = await client.listTools();
  assert(tools.find((t) => t.name === 'create') && !tools.find((t) => t.name === 'remove'));
  for (const args of [{ session: 'deadbeef1234' }, {}, { session, op: 'remove' }])
    assert((await client.callTool({ name: 'info', arguments: args })).isError);
  assert.equal(sent.length, 0);
  const screenshot = await client.callTool({
    name: 'get_screenshot',
    arguments: { session, id: '1:3' },
  });
  assert.equal(screenshot.content[0].mimeType, 'image/png');
  assert.equal(sent[0].chosen, session);
});
test('cloud delegation preserves paginated tool schemas and prevents name collisions', async (t) => {
  const cloud = {
    getServerCapabilities: () => ({ tools: {}, prompts: {}, resources: {} }),
    listTools: async ({ cursor }) => ({
      tools: [
        {
          name: cursor ? 'create_branch' : 'info',
          inputSchema: { type: 'object', properties: {} },
          annotations: { readOnlyHint: !cursor },
        },
      ],
      nextCursor: cursor ? undefined : 'page2',
    }),
    callTool: async ({ name }) => ({ content: [{ type: 'text', text: name }] }),
    listPrompts: async () => ({ prompts: [{ name: 'test' }] }),
    getPrompt: async ({ name }) => ({
      messages: [{ role: 'user', content: { type: 'text', text: name } }],
    }),
    listResources: async () => ({ resources: [{ uri: 'fixture://example', name: 'example' }] }),
    listResourceTemplates: async () => ({ resourceTemplates: [] }),
    readResource: async ({ uri }) => ({ contents: [{ uri, text: 'example' }] }),
  };
  for (const write of [false, true]) {
    const client = await pair(t, { write, cloud });
    const names = (await client.listTools()).tools.map((t) => t.name);
    assert(names.includes('info') && names.includes('cloud_info'));
    assert.equal(names.includes('cloud_create_branch'), write);
    assert.equal((await client.callTool({ name: 'cloud_info' })).content[0].text, 'info');
    assert.equal((await client.callTool({ name: 'cloud_create_branch' })).isError === true, !write);
    assert.equal((await client.getPrompt({ name: 'cloud_test' })).messages[0].content.text, 'test');
    assert.equal((await client.readResource({ uri: 'fixture://example' })).contents[0].text, 'example');
  }
});
test('schema and reference checks reject unsafe batches before dispatch', () => {
  for (const t of catalog.values()) assert.equal(jsonSchema(t.schema).additionalProperties, false);
  for (const step of [
    { op: 'batch', steps: [] },
    { op: 'remove' },
    { op: 'select', ids: ['$unknown'] },
    { op: 'create', type: 'INSTANCE' },
    { op: 'create', type: 'TEXT', props: { text: 'Hello', code: 'x' } },
  ])
    assert.throws(() => validate('batch', { steps: [step] }));
  assert.throws(() => validate('remove', { id: '3:2', expectedName: 'A' }));
  assert.throws(() => validate('update', { id: '1:1', props: { opacity: 5 } }));
  assert.throws(() => validate('upload_assets', { name: 'Empty' }));
  assert.throws(() =>
    validate('batch', { steps: [0, 1].map(() => ({ op: 'create', type: 'FRAME', as: 'x' })) }),
  );
});
test('snapshot diff tracks changes, reparenting, additions and removals', () => {
  const a = { root: { id: '1', children: [{ id: '2', text: 'Hi' }, { id: '3' }] } };
  const b = { root: { id: '1', children: [{ id: '4', children: [{ id: '2', text: 'Bye' }] }] } };
  const diff = diffSnapshots(a, b);
  assert.equal(diff.added[0].id, '4');
  assert.equal(diff.removed[0].id, '3');
  assert.deepEqual(diff.changed[0].fields.sort(), ['parent', 'text']);
});
