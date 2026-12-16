import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from './worker.mjs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { initialize } from './worker.mjs';

test('Import JSON do D1 zachová repertoár a nelze jej opakovat se starou revizí', async () => {
  const db = database();
  try {
    await initialize(db);
    const path = name => fileURLToPath(new URL('../../' + name, import.meta.url));
    const sql = execFileSync(process.execPath, [path('scripts/playlist-import.mjs'), path('docs/playlist-state.example.json'), '0'], { encoding: 'utf8' });
    assert.equal((await db.prepare(sql).first()).revision, 1);
    assert.equal(await db.prepare(sql).first(), null);
    await initialize(db);
    const row = await db.prepare('SELECT data FROM playlist_state WHERE id = 1').first();
    const state = JSON.parse(row.data);
    assert.equal(state.revision, 1);
    assert.ok(state.repertoire.some(song => song.name === "Who's Waiting"));
  } finally { db.close(); }
});

// Run the actual SQL against SQLite rather than mirror the storage implementation.
function database() {
  const sqlite = new DatabaseSync(':memory:');
  const prepare = (query, args = []) => ({
    bind(...values) { return prepare(query, values); },
    async first() { return sqlite.prepare(query).get(...args) || null; },
    async run() { return { meta: { changes: Number(sqlite.prepare(query).run(...args).changes) } }; },
  });
  return { prepare, async batch(statements) {
    sqlite.exec('BEGIN');
    try { const results = []; for (const statement of statements) results.push(await statement.run()); sqlite.exec('COMMIT'); return results; }
    catch (error) { sqlite.exec('ROLLBACK'); throw error; }
  }, close: () => sqlite.close() };
}

test('Cloud API: CORS, password, sessions, shared data, conflicts and default history', async () => {
  const db = database();
  const env = { DB: db, PLAYLIST_PASSWORD: 'test-only-production-password' };
  const call = async (path, { method = 'GET', body, token, origin = 'https://fuartet.cz', passwordEnv = env.PLAYLIST_PASSWORD } = {}) => {
    const response = await worker.fetch(new Request('https://api.example/api/' + path, { method, headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.1', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), { ...env, PLAYLIST_PASSWORD: passwordEnv });
    return { status: response.status, headers: response.headers, body: response.status === 204 ? null : await response.json() };
  };
  try {
    assert.equal((await call('session', { passwordEnv: '' })).status, 503);
    const shortPassword = await call('session', { passwordEnv: 'short' });
    assert.equal(shortPassword.status, 503);
    assert.match(shortPassword.body.error, /12 znaků/);
    const missingDatabase = await worker.fetch(new Request('https://api.example/api/session'), { PLAYLIST_PASSWORD: env.PLAYLIST_PASSWORD });
    assert.equal(missingDatabase.status, 503);
    assert.match((await missingDatabase.json()).error, /úložiště/);
    assert.equal((await call('playlist')).status, 401);
    assert.equal((await call('login', { origin: 'https://foreign.example', method: 'POST', body: { password: env.PLAYLIST_PASSWORD } })).status, 403);
    const options = await call('playlist', { method: 'OPTIONS' });
    assert.equal(options.status, 204); assert.equal(options.headers.get('Access-Control-Allow-Origin'), 'https://fuartet.cz');
    assert.equal((await call('login', { method: 'POST', body: { password: 'wrong' } })).status, 401);
    const login = await call('login', { method: 'POST', body: { password: env.PLAYLIST_PASSWORD } });
    assert.equal(login.status, 200); assert.match(login.body.token, /^[a-f0-9]{64}$/);
    const token = login.body.token;
    assert.equal((await call('session', { token })).body.authenticated, true);
    const initial = (await call('playlist', { token })).body;
    assert.equal(initial.repertoire.length, 11);
    assert(initial.repertoire.some(song => song.name === "Who's Waiting"));
    const modified = { ...initial, title: 'Koncert na webu', songs: [{ ...initial.repertoire[0], id: 'concert-1', note: 'Sólo basa', bpm: 112 }], repertoire: initial.repertoire.slice(1), defaultRepertoireIds: [] };
    modified.songs.push({ id: 'pause', type: 'break', name: 'Pauza', note: '15 minut', bpm: '' }, { id: 'encore', type: 'encore', name: 'Přídavek', note: '', bpm: '' }, { ...initial.repertoire[0], id: 'encore-song' });
    const saved = await call('playlist', { method: 'PUT', token, body: modified });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.body.songs, modified.songs);
    assert.equal(saved.body.defaultRepertoireIds.length, 11);
    assert.equal((await call('playlist', { method: 'PUT', token, body: modified })).status, 409);
    assert.equal((await call('playlist', { method: 'PUT', token, body: { ...saved.body, songs: [{ ...modified.songs[0], bpm: 999 }] } })).status, 400);
    for (const invalid of [{ ...saved.body, repertoire: [modified.songs[1]] }, { ...saved.body, songs: [{ ...modified.songs[1], bpm: 120 }] }, { ...saved.body, songs: [{ ...modified.songs[0], type: 'unknown' }] }, { ...saved.body, songs: [modified.songs[2], { ...modified.songs[2], id: 'duplicate-encore' }] }]) {
      assert.equal((await call('playlist', { method: 'PUT', token, body: invalid })).status, 400);
    }
    assert.deepEqual((await call('playlist', { token })).body, saved.body);
    const another = (await call('login', { method: 'POST', body: { password: env.PLAYLIST_PASSWORD } })).body.token;
    assert.deepEqual((await call('playlist', { token: another })).body, saved.body);
    assert.equal((await call('session', { token, passwordEnv: 'rotated-password-secret' })).body.authenticated, false);
    await call('logout', { method: 'POST', token, body: {} });
    assert.equal((await call('playlist', { token })).status, 401);
    await db.prepare('UPDATE playlist_sessions SET expires = 0').run();
    assert.equal((await call('playlist', { token: another })).status, 401);
    for (let i = 0; i < 10; i++) assert.equal((await call('login', { method: 'POST', body: { password: 'wrong' } })).status, 401);
    assert.equal((await call('login', { method: 'POST', body: { password: env.PLAYLIST_PASSWORD } })).status, 429);
  } finally { db.close(); }
});
