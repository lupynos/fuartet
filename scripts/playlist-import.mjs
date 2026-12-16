import { readFileSync } from 'node:fs';
import { validState } from '../cloudflare/playlist/worker.mjs';

// Generate one conditional update locally. No credentials or network access.
const [, , file, expected] = process.argv;
const revision = Number(expected);
if (!file || !/^\d+$/.test(expected) || !Number.isSafeInteger(revision + 1)) {
  throw new Error('Použití: node scripts/playlist-import.mjs soubor.json aktuální_revize_D1');
}
const state = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
if (!validState(state) || !Array.isArray(state.defaultRepertoireIds)
    || !state.defaultRepertoireIds.every(id => typeof id === 'string' && id.length <= 100)) {
  throw new Error('Neplatný playlist nebo chybějící seznam již importovaných skladeb.');
}
state.revision = revision + 1;
const data = JSON.stringify(state).replaceAll("'", "''");
console.log(`UPDATE playlist_state SET revision = ${state.revision}, data = '${data}' WHERE id = 1 AND revision = ${revision} RETURNING revision;`);
