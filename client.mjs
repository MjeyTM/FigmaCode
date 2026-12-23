import http from 'node:http';
import fs from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
export const root = path.dirname(fileURLToPath(import.meta.url));
export const home = path.resolve(
  process.env.FIGMACODE_HOME ||
    path.join(process.env.XDG_DATA_HOME || path.join(homedir(), '.local/share'), 'figma-code'),
);
export const version = '2.0.0';
export const socketPath = path.join(home, 'control.sock');
export const manifest = path.join(home, 'plugin/manifest.json');
export const port = Number(process.env.FIGMACODE_PORT || 39487);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Use an unprivileged TCP port');
export function setup() {
  if (process.platform === 'win32') throw Error('The local bridge currently requires macOS or Linux');
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  if (fs.lstatSync(home).isSymbolicLink() || fs.statSync(home).uid !== process.getuid())
    throw Error('Use a private data directory');
  if (fs.statSync(home).mode & 0o077)
    throw Error('The FigmaCode data directory must be private (mode 0700)');
  fs.mkdirSync(path.dirname(manifest), { recursive: true, mode: 0o700 });
  if (fs.lstatSync(path.dirname(manifest)).isSymbolicLink())
    throw Error('Unexpected symlink in plugin directory');
  const file = path.join(home, 'key');
  if (!fs.existsSync(file))
    fs.writeFileSync(file, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
  if (fs.lstatSync(file).isSymbolicLink() || fs.statSync(file).mode & 0o077)
    throw Error('Expected private key file');
  const key = fs.readFileSync(file, 'utf8');
  if (!/^[a-f0-9]{64}$/.test(key)) throw Error('Invalid local key');
  for (const name of ['main.js', 'ui.html', 'manifest.json']) {
    const file = path.join(path.dirname(manifest), name);
    const data = fs
      .readFileSync(path.join(root, 'plugin', name), 'utf8')
      .replace('__LOCAL_KEY__', key)
      .replaceAll('http://localhost:39487', 'http://localhost:' + port);
    if (fs.existsSync(file) && fs.lstatSync(file).isSymbolicLink())
      throw Error('Unexpected symlink in plugin directory');
    if (!fs.existsSync(file) || data !== fs.readFileSync(file, 'utf8'))
      fs.writeFileSync(file, data, { mode: 0o600 });
  }
  return key;
}
export function local(route, body = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ socketPath, path: route, method: 'POST', agent: false }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => (data += chunk));
      res.on('aborted', () =>
        reject(Error('Bridge disconnected. Inspect the document before retrying.')),
      );
      res.on('end', () => {
        try {
          const answer = JSON.parse(data);
          if (answer.ok) resolve(answer.value);
          else reject(Error(answer.error));
        } catch (e) {
          reject(e);
        }
      });
    });
    req.setTimeout(195000, () => req.destroy(Error('Timed out. Check the document before retrying.')));
    req.on('error', reject);
    req.end(JSON.stringify(body));
  });
}
export async function status() {
  try {
    return await local('/status');
  } catch (e) {
    if (['ENOENT', 'ECONNREFUSED'].includes(e.code)) return { running: false, sessions: [] };
    throw e;
  }
}
export async function start() {
  const current = await status();
  if (current.running) {
    if (current.version !== version || current.port !== port)
      throw Error('Different bridge version or port. Stop it and start again.');
    return current;
  }
  setup();
  const child = spawn(process.execPath, [path.join(root, 'bridge.mjs')], {
    detached: true,
    stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
  });
  return new Promise((resolve, reject) => {
    let error = '';
    child.stderr.on('data', (data) => (error += data));
    child.once('error', reject);
    child.once('exit', async () => {
      // Concurrent clients can race to start the same per-user bridge.
      await wait(120);
      const existing = await status().catch(() => null);
      if (existing?.running && existing.version === version && existing.port === port)
        resolve(existing);
      else reject(Error(error.trim() || 'Bridge did not start'));
    });
    child.once('message', (result) => {
      child.disconnect();
      child.stderr.destroy();
      child.unref();
      resolve(result);
    });
  });
}
export async function run(command, session = process.env.FIGMA_SESSION) {
  const { validate } = await import('./src/catalog.mjs');
  const { op, ...args } = command;
  command = { op, ...validate(op, args) };
  if (op === 'validate') return { valid: true, steps: args.steps.length, liveChecks: false };
  return local('/run', { session, command }).catch((err) => {
    if (['ENOENT', 'ECONNREFUSED'].includes(err.code))
      throw Error('Run figmacode start, then open FigmaCode in a design.');
    throw err;
  });
}
export function designURL(value) {
  const u = new URL(value);
  const match = u.pathname.match(/^\/(?:file|design)\/([A-Za-z0-9]+)(?:\/[^/]*)?\/?$/);
  if (
    !['www.figma.com', 'figma.com'].includes(u.hostname) ||
    u.protocol !== 'https:' ||
    u.port ||
    u.username ||
    u.password ||
    !match
  )
    throw Error('Expected an HTTPS Figma design link');
  // Figma Linux 0.11.5 handles /file/ links in its single-instance URL listener.
  const link = new URL('https://www.figma.com/file/' + match[1] + '/');
  const node = u.searchParams.get('node-id');
  if (node && /^[0-9]+[-:][0-9]+$/.test(node)) link.searchParams.set('node-id', node);
  return link.href;
}
