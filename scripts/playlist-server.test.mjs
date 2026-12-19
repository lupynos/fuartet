import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createPlaylistServer, mergeDefaultRepertoire } from './playlist-server.mjs';

test('Přihlášení, sdílení, konflikty, ochrana dat a trvalé uložení', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'fuartet-playlist-'));
  let server;
  const start = async () => { server = createPlaylistServer({ directory, password: 'test-only-password' }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); return `http://127.0.0.1:${server.address().port}`; };
  const stop = async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); };
  try {
    let base = await start();
    const request = (route, method = 'GET', body, cookie) => fetch(base + route, { method, headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    assert.equal((await request('/api/playlist')).status, 401);
    assert.equal((await request('/.playlist-local/playlist.json')).status, 404);
    assert.equal((await request('/scripts/playlist-server.mjs')).status, 404);
    assert.equal((await request('/playlist/')).status, 200);
    assert.equal((await request('/playlist/text-editor.js')).status, 200);
    assert.equal((await request('/api/login', 'POST', { password: 'wrong' })).status, 401);
    const login = await request('/api/login', 'POST', { password: 'test-only-password' });
    assert.equal(login.status, 200);
    assert.match(login.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const secondLogin = await request('/api/login', 'POST', { password: 'test-only-password' });
    const secondCookie = secondLogin.headers.get('set-cookie').split(';')[0];
    const initial = await (await request('/api/playlist', 'GET', undefined, cookie)).json();
    assert.equal(initial.repertoire.length, 11);
    assert(initial.repertoire.some(song => song.name === "Who's Waiting"));
    const track = { id: 'track-1', name: 'Zkušební skladba <script>', note: 'Sólo basa', bpm: 112 };
    const payload = { ...initial, title: 'Koncert ve dvoře', repertoire: [track], songs: [{ ...track, id: 'item-1', sourceId: track.id, bpm: 116 }] };
    payload.songs.push({ id: 'pause', type: 'break', name: 'Pauza', note: '15 minut', bpm: '' }, { id: 'encore', type: 'encore', name: 'Přídavek', note: '', bpm: '' }, { ...track, id: 'encore-song' });
    const save = await request('/api/playlist', 'PUT', payload, cookie);
    assert.equal(save.status, 200);
    const saved = await save.json(); assert.equal(saved.revision, 1);
    assert.deepEqual(saved.songs, payload.songs);
    assert.equal(saved.repertoire[0].bpm, 112); assert.equal(saved.songs[0].bpm, 116);
    assert.deepEqual(await (await request('/api/playlist', 'GET', undefined, secondCookie)).json(), saved);
    assert.equal((await request('/api/playlist', 'PUT', payload, secondCookie)).status, 409);
    assert.equal((await request('/api/playlist', 'PUT', { ...saved, songs: [{ ...track, bpm: 999 }] }, cookie)).status, 400);
    for (const invalid of [{ ...saved, repertoire: [payload.songs[1]] }, { ...saved, songs: [{ ...payload.songs[1], bpm: 120 }] }, { ...saved, songs: [{ ...track, type: 'unknown' }] }, { ...saved, songs: [payload.songs[2], { ...payload.songs[2], id: 'duplicate-encore' }] }]) {
      assert.equal((await request('/api/playlist', 'PUT', invalid, cookie)).status, 400);
    }
    const forged = await fetch(base + '/api/playlist', { method: 'PUT', headers: { Cookie: cookie, 'Content-Type': 'application/json', Origin: 'https://foreign.example' }, body: JSON.stringify(saved) });
    assert.equal(forged.status, 403);
    await request('/api/logout', 'POST', {}, cookie);
    assert.equal((await request('/api/playlist', 'GET', undefined, cookie)).status, 401);
    await stop(); base = await start();
    const relogin = await request('/api/login', 'POST', { password: 'test-only-password' });
    const newCookie = relogin.headers.get('set-cookie').split(';')[0];
    assert.deepEqual(await (await request('/api/playlist', 'GET', undefined, newCookie)).json(), saved);
  } finally { if (server?.listening) await stop(); rmSync(directory, { recursive: true, force: true }); }
});

test('Výchozí repertoár zachová úpravy, smazání a doplní budoucí skladby', () => {
  const defaults = [{ id: 'default-1', name: 'First Song', note: '', bpm: '' }, { id: 'default-2', name: 'Second Song', note: '', bpm: '' }];
  const existing = { revision: 3, title: 'Koncert', repertoire: [{ id: 'local-id', name: 'first song', note: 'Vlastní poznámka', bpm: 123 }], songs: [{ id: 'concert-song', name: 'Koncertní skladba', note: '', bpm: '' }] };
  const merged = mergeDefaultRepertoire(existing, defaults);
  assert.equal(merged.repertoire.length, 2);
  assert.deepEqual(merged.repertoire[0], existing.repertoire[0]);
  assert.deepEqual(merged.songs, existing.songs);
  assert.equal(existing.repertoire.length, 1);
  merged.repertoire.pop();
  const edited = { ...merged.repertoire[0], bpm: 140 }; merged.repertoire[0] = edited;
  assert.deepEqual(mergeDefaultRepertoire(merged, defaults), merged);
  const added = { id: 'future-3', name: 'Future Song', note: '', bpm: '' };
  const future = mergeDefaultRepertoire(merged, [...defaults, added]);
  assert.deepEqual(future.repertoire, [edited, added]);
  assert.deepEqual(mergeDefaultRepertoire(future, [...defaults, added]), future);
});
