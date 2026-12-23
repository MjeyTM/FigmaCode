import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
const result = await build({
  stdin: {
    contents:
      "import {hmac} from '@noble/hashes/hmac.js'; import {sha256} from '@noble/hashes/sha2.js'; export const signBytes=(key,bytes)=>hmac(sha256,key,bytes);",
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'browser',
  target: 'chrome100',
  globalName: 'FigAuth',
  minify: true,
  write: false,
});
const license = readFileSync('node_modules/@noble/hashes/LICENSE', 'utf8');
const lib = '/* @noble/hashes\n' + license + '\n*/\n' + result.outputFiles[0].text.trim();
const html = readFileSync('plugin/ui.template.html', 'utf8').replace(
  '/*__SIGNING_LIBRARY__*/',
  () => lib,
);
writeFileSync('plugin/ui.html', html);
