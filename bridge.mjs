import fs from 'node:fs';
import http from 'node:http';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { setup, port, socketPath, manifest, version, home } from './client.mjs';
import { catalog, validate } from './src/catalog.mjs';
import path from 'node:path';
process.umask(0o077);
const readonly = process.env.FIGMACODE_READ_ONLY === '1';
function audit(job, status) {
  if (process.env.FIGMACODE_AUDIT !== '1') return;
  const event = { time: new Date().toISOString(), request: job.id, op: job.command.op, status };
  const file = path.join(home, 'audit.jsonl');
  try {
    if (fs.existsSync(file) && fs.statSync(file).size > 5000000) fs.renameSync(file, file + '.1');
    fs.appendFileSync(file, JSON.stringify(event) + '\n', { mode: 0o600 });
  } catch {
    console.error('Audit log write failed');
  }
}

const key = setup();
const sign = (s) => createHmac('sha256', key).update(s).digest('hex');
const sessions = new Map(),
  seen = new Map();
let lastUse = Date.now();
function status() {
  return {
    running: true,
    version,
    readonly,
    manifest,
    port,
    sessions: [...sessions.values()]
      .filter((s) => s.job || s.waiter || Date.now() - s.last < 6000)
      .map((s) => ({ session: s.session, ...s.doc, busy: !!s.job })),
  };
}
async function read(req) {
  let text = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 32 * 1024 * 1024) throw Error('Message over 32 MiB');
  }
  return text;
}
function respond(res, value, nonce) {
  if (res.destroyed || res.writableEnded) return;
  const text = JSON.stringify(value);
  if (nonce) res.setHeader('X-Reply', sign('reply|' + nonce + '|' + text));
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(text);
}
function reject(res, error) {
  respond(res, { ok: false, error });
}
function deliver(s) {
  if (!s.waiter || !s.job || s.job.sent) return;
  clearTimeout(s.job.timer);
  const active = s.job;
  active.timer = setTimeout(
    () => finish(s, { ok: false, error: 'Result unavailable. Inspect the document before retrying.' }),
    180000,
  );
  audit(s.job, 'dispatched');
  s.job.sent = true;
  s.waiter({ id: s.job.id, command: s.job.command });
}
function finish(s, result) {
  const job = s.job;
  if (!job) return;
  clearTimeout(job.timer);
  s.job = null;
  s.last = Date.now();
  audit(job, result.ok ? 'ok' : 'failed');
  respond(job.res, result);
}
// Editor traffic only. Commands come from the separate, owner-only Unix socket.
const editor = http.createServer(async (req, res) => {
  try {
    if (req.headers.host !== 'localhost:' + port || !['/poll', '/reply'].includes(req.url))
      return res.writeHead(404).end();
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Nonce, X-Proof');
    res.setHeader('Access-Control-Expose-Headers', 'X-Reply');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    res.setHeader('Access-Control-Max-Age', '600');
    if (req.method === 'OPTIONS') return res.writeHead(204).end();
    const nonce = req.headers['x-nonce'],
      proof = req.headers['x-proof'];
    if (req.method !== 'POST' || !/^[0-9a-f]{32}$/.test(nonce) || !/^[0-9a-f]{64}$/.test(proof))
      return res.writeHead(403).end();
    const body = await read(req);
    if (
      seen.has(nonce) ||
      !timingSafeEqual(Buffer.from(proof), Buffer.from(sign(req.url + '|' + nonce + '|' + body)))
    )
      return res.writeHead(403).end();
    seen.set(nonce, Date.now());
    const { session, doc, id, result, issued } = JSON.parse(body);
    if (!Number.isFinite(issued) || Math.abs(Date.now() - issued) > 120000) throw Error();
    if (!/^[a-f0-9]{12}$/.test(session)) throw Error();
    let s = sessions.get(session);
    if (req.url === '/reply') {
      if (s?.job?.sent && s.job.id === id && typeof result?.ok === 'boolean') finish(s, result);
      return respond(res, {}, nonce);
    }
    const first = !s;
    if (!s) {
      s = { session };
      sessions.set(session, s);
    }
    s.doc = {
      name: doc.name,
      page: doc.page,
      pageId: doc.pageId,
      editor: doc.editor,
      locked: doc.locked,
      protocol: doc.protocol ?? 1,
    };
    s.last = Date.now();
    if (s.waiter) s.waiter({});
    if (first) return respond(res, {}, nonce);
    const clear = () => {
      if (s.waiter === reply) s.waiter = null;
      clearTimeout(timer);
    };
    const reply = (value) => {
      clear();
      respond(res, value, nonce);
    };
    const timer = setTimeout(() => reply({}), 3500);
    s.waiter = reply;
    res.once('close', clear);
    deliver(s);
  } catch {
    if (!res.headersSent) res.writeHead(400).end();
  }
});
const cli = http.createServer(async (req, res) => {
  try {
    const { session, command } = JSON.parse(await read(req));
    if (req.url === '/status') {
      lastUse = Date.now();
      return respond(res, { ok: true, value: status() });
    }
    if (req.url === '/stop') {
      if ([...sessions.values()].some((s) => s.job)) throw Error('A command is still running');
      respond(res, { ok: true, value: { running: false } });
      return setImmediate(stop);
    }
    if (req.url !== '/run' || !command?.op) throw Error('Invalid command');
    const { op, ...params } = command;
    const clean = validate(op, params);
    const mode = catalog.get(op).mode;
    if (readonly && mode !== 'read') throw Error('Bridge is read-only');
    const active = status().sessions;
    if (!active.length) throw Error('No file connected. Run FigmaCode in a design.');
    if (!session && active.length !== 1)
      throw Error('Multiple files connected. Set FIGMA_SESSION to a session from figctl status.');
    const match = active.find((item) => !session || item.session === session);
    if (!match) throw Error('That file session is offline');
    if (mode !== 'read' && !session)
      throw Error('Pin a session before changing a document or its view');
    // The plugin enforces its live lock. Metadata in a long poll can lag a user click.
    if (match.protocol !== 2) {
      // Running 1.x widgets can finish read-only reviews during an upgrade.
      const legacyReads = ['info', 'get', 'tree', 'styles', 'export'];
      if (match.protocol !== 1 || mode !== 'read' || !legacyReads.includes(op))
        throw Error('Reopen the updated FigmaCode plugin in the editor');
    }
    const s = sessions.get(match.session);
    if (s.job) throw Error('This file is busy');
    lastUse = Date.now();
    const job = { id: randomUUID(), command: { op, ...clean }, res, sent: false };
    s.job = job;
    job.timer = setTimeout(
      () => finish(s, { ok: false, error: 'The plugin disconnected before delivery.' }),
      8000,
    );
    res.on('close', () => {
      if (s.job === job && !job.sent) finish(s, { ok: false, error: 'Cancelled' });
    });
    deliver(s);
  } catch (e) {
    reject(res, e.message);
  }
});
function stop() {
  editor.close();
  cli.close();
  setTimeout(() => process.exit(), 100).unref();
  clearInterval(prune);
}
const prune = setInterval(() => {
  const now = Date.now();
  for (const [id, t] of seen) if (now - t > 300000) seen.delete(id);
  for (const [id, s] of sessions) if (!s.job && !s.waiter && now - s.last > 12000) sessions.delete(id);
  if (now - lastUse > 3600000 && ![...sessions.values()].some((s) => s.job)) stop();
}, 3000);
for (const server of [editor, cli])
  server.on('error', (e) => {
    console.error(e.message);
    process.exit(1);
  });
editor.listen(port, '127.0.0.1', async () => {
  // The client checks for a live bridge before launching this process.
  if (fs.existsSync(socketPath) && fs.lstatSync(socketPath).isSocket()) {
    const existing = await import('./client.mjs').then((m) => m.status());
    if (existing.running) throw Error('Bridge already running');
    fs.unlinkSync(socketPath);
  }
  cli.listen(socketPath, () => {
    fs.chmodSync(socketPath, 0o600);
    if (process.send) process.send(status());
    else console.log('FigmaCode listening locally. Plugin manifest at ' + manifest);
  });
});
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
