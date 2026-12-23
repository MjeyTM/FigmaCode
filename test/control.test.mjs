import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHmac, randomBytes } from 'node:crypto';
const dir = mkdtempSync(path.join(tmpdir(), 'figctl-test-'));
process.env.FIGMACODE_HOME = path.join(dir, 'private');
process.env.FIGMACODE_PORT = '49871';
const { designURL, home, local, port, run, start, status, root } = await import('../client.mjs');
test('only opens direct Figma file links', () => {
  assert.equal(
    designURL('https://www.figma.com/design/ABC234/Title?node-id=1-2&t=example'),
    'https://www.figma.com/file/ABC234/?node-id=1-2',
  );
  for (const url of [
    'https://www.figma.com.example.org/file/foo',
    'file:///tmp/other',
    'https://www.figma.com/login',
    'https://abc@figma.com/file/a',
  ])
    assert.throws(() => designURL(url));
});
test('Figma manifest permits the same localhost endpoint the UI calls', () => {
  const manifest = JSON.parse(readFileSync(path.join(root, 'plugin/manifest.json'), 'utf8'));
  const ui = readFileSync(path.join(root, 'plugin/ui.html'), 'utf8');
  const url = 'http://localhost:39487';
  assert.deepEqual(manifest.networkAccess.devAllowedDomains, [url]);
  assert.deepEqual(manifest.networkAccess.allowedDomains, ['none']);
  assert.ok(ui.includes("fetch('" + url + "'+path"));
});
test('authenticated session, wrong session, replay protection, multiple files', async (t) => {
  await start();
  t.after(async () => {
    await local('/stop');
    await new Promise((r) => setTimeout(r, 200));
    rmSync(dir, { recursive: true, force: true });
  });
  const doc = { protocol: 2, name: 'Fixture', page: 'Example', pageId: '0:1' };
  const session = 'a'.repeat(12);
  const base = 'http://localhost:' + port;
  const key = readFileSync(path.join(home, 'key'), 'utf8');
  assert.equal(statSync(home).mode & 0o077, 0);
  const sign = (text) => createHmac('sha256', key).update(text).digest('hex');
  function packet(url, data) {
    const body = JSON.stringify({ session, issued: Date.now(), ...data });
    const nonce = randomBytes(16).toString('hex');
    return {
      method: 'POST',
      body,
      headers: { 'X-Nonce': nonce, 'X-Proof': sign(url + '|' + nonce + '|' + body) },
    };
  }
  async function send(url, msg) {
    const res = await fetch(base + url, msg);
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.equal(res.headers.get('x-reply'), sign('reply|' + msg.headers['X-Nonce'] + '|' + text));
    return JSON.parse(text);
  }
  assert.equal((await fetch(base + '/poll', { method: 'POST' })).status, 403);
  assert.equal((await fetch(base + '/run', { method: 'POST' })).status, 404);
  await assert.rejects(run({ op: 'info' }), /No file/);
  const first = packet('/poll', { doc });
  await send('/poll', first);
  assert.equal((await fetch(base + '/poll', first)).status, 403);
  assert.equal((await status()).sessions.length, 1);
  await assert.rejects(run({ op: 'info' }, 'invalid'), /offline/);
  await assert.rejects(run({ op: 'create', type: 'TEXT' }), /Pin a session/);
  const pending = run({ op: 'info' }, session);
  const job = await send('/poll', packet('/poll', { doc }));
  assert.deepEqual(job.command, { op: 'info' });
  await assert.rejects(run({ op: 'info' }, session), /busy/);
  await send('/reply', packet('/reply', { id: job.id, result: { ok: true, value: doc } }));
  assert.deepEqual(await pending, doc);
  await send('/poll', packet('/poll', { doc, session: 'b'.repeat(12) }));
  await assert.rejects(run({ op: 'info' }), /Multiple files/);
});
test('a configured read-only bridge refuses mutations before dispatch', async (t) => {
  process.env.FIGMACODE_READ_ONLY = '1';
  await start();
  t.after(async () => {
    delete process.env.FIGMACODE_READ_ONLY;
    await local('/stop');
    await new Promise((r) => setTimeout(r, 200));
    rmSync(dir, { recursive: true, force: true });
  });
  assert.equal((await status()).readonly, true);
  await assert.rejects(run({ op: 'create', type: 'TEXT' }, 'a'.repeat(12)), /read-only/);
});
