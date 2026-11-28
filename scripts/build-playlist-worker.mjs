// Produce a single module for Cloudflare's dashboard; no npm installation/build tool.
import { readFile, mkdir, writeFile } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
let source = await readFile(new URL('cloudflare/playlist/worker.mjs', root), 'utf8');
const defaults = JSON.parse(await readFile(new URL('playlist/default-repertoire.json', root), 'utf8'));
source = source.replace(/^import defaults from .*?;\r?\n/, `const defaults = ${JSON.stringify(defaults)};\n`);
source = source.replace(/^export (async )?function /gm, '$1function ');
await mkdir(new URL('dist-cloudflare/', root), { recursive: true });
await writeFile(new URL('dist-cloudflare/worker.js', root), source);
console.log('Prepared dist-cloudflare/worker.js for Cloudflare dashboard.');
