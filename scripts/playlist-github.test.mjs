import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../playlist/github-storage.js', import.meta.url), 'utf8');
const defaults = JSON.parse(readFileSync(new URL('../playlist/default-repertoire.json', import.meta.url), 'utf8'));
const initial = () => ({ revision: 4, title: 'Žluťoučký koncert 🎷', repertoire: defaults.songs, songs: [{ id: 'pause', type: 'break', name: 'Pauza', note: '15 minut', bpm: '' }, { id: 'encore', type: 'encore', name: 'Přídavek', note: '', bpm: '' }], defaultRepertoireIds: defaults.songs.map(s => s.id), updatedAt: null });
const settings = { repository: 'band/private-data', branch: 'data/live', path: 'sets/playlist.json', token: 'test-token' };
const copy = value => JSON.parse(JSON.stringify(value));
function fixture() {
  let state = initial(), sha = 'sha-1', failure, writes = 0;
  const calls = [];
  const fetch = async (url, options) => {
    if (url === '/playlist/default-repertoire.json') return { ok: true, json: async () => copy(defaults) };
    calls.push({ url, options });
    if (failure === 'network') throw new Error('offline');
    if (failure) return { ok: false, status: failure };
    if (options.method === 'PUT') {
      const body = JSON.parse(options.body);
      if (body.sha !== sha) return { ok: false, status: 409 };
      assert.equal(body.branch, settings.branch);
      state = JSON.parse(Buffer.from(body.content, 'base64').toString('utf8'));
      sha = `sha-${++writes + 1}`;
      return { ok: true, json: async () => ({ content: { sha } }) };
    }
    return { ok: true, json: async () => ({ type: 'file', encoding: 'base64', content: Buffer.from(JSON.stringify(state)).toString('base64'), sha }) };
  };
  function client() {
    const stored = new Map();
    const context = vm.createContext({ window: {}, fetch, TextEncoder, TextDecoder, Uint8Array, atob, btoa, sessionStorage: { getItem: k => stored.get(k), setItem: (k, v) => stored.set(k, v), removeItem: k => stored.delete(k) } });
    vm.runInContext(source, context);
    return { adapter: context.window.createGitHubPlaylist(settings), stored };
  }
  return { client, calls, state: () => copy(state), setState: next => { state = next; }, fail: status => { failure = status; }, writes: () => writes };
}

test('GitHub: dva hráči, SHA konflikt, Unicode, pauza, přídavek a další uložení', async () => {
  const f = fixture();
  const a = f.client(), b = f.client();
  for (const c of [a, b]) await c.adapter.api('login', 'POST', settings);
  const first = await a.adapter.api('playlist'), stale = await b.adapter.api('playlist');
  first.title = 'Příští koncert 🎸';
  const saved = await a.adapter.api('playlist', 'PUT', first);
  assert.equal(saved.revision, 5);
  assert.equal(f.state().title, first.title);
  assert.deepEqual(f.state().songs, initial().songs);
  await assert.rejects(b.adapter.api('playlist', 'PUT', stale), /novější verzi/);
  assert.equal(stale.revision, 4);
  const fresh = await b.adapter.api('playlist');
  await b.adapter.api('playlist', 'PUT', fresh);
  assert.equal(f.state().revision, 6);
  assert.ok(f.calls[0].url.endsWith('?ref=data%2Flive'));
  assert.equal(f.calls[0].options.cache, 'no-store');
  assert.equal(f.calls[0].options.headers.Authorization, 'Bearer test-token');
  await a.adapter.api('logout');
  assert.equal(a.stored.size, 0);
  assert.equal((await a.adapter.api('session')).authenticated, false);
});

test('GitHub: smazané a upravené výchozí skladby se neobnoví; nové se doplní', async () => {
  const f = fixture();
  const state = initial();
  state.repertoire = [{ ...defaults.songs[0], name: 'Vlastní název', bpm: 122 }];
  state.defaultRepertoireIds = defaults.songs.slice(0, -1).map(s => s.id);
  f.setState(state);
  const { adapter } = f.client();
  await adapter.api('login', 'POST', settings);
  const loaded = await adapter.api('playlist');
  assert.equal(loaded.repertoire.length, 2);
  assert.equal(loaded.repertoire[0].name, 'Vlastní název');
  assert.equal(loaded.repertoire[1].id, defaults.songs.at(-1).id);
  await adapter.api('playlist', 'PUT', loaded);
  assert.equal(f.state().defaultRepertoireIds.length, defaults.songs.length);
});

test('GitHub: chyby přístupu a sítě nevytvoří prázdná data ani neprovedou zápis', async () => {
  for (const failure of [401, 403, 404, 429, 'network']) {
    const f = fixture(), { adapter } = f.client();
    f.fail(failure);
    await assert.rejects(adapter.api('login', 'POST', settings));
    assert.equal((await adapter.api('session')).authenticated, false);
    assert.equal(f.writes(), 0);
  }
  const f = fixture(), { adapter } = f.client();
  await adapter.api('login', 'POST', settings);
  f.setState({ title: 'Poškozená data' });
  await assert.rejects(adapter.api('playlist'), /platný playlist/);
  assert.equal(f.writes(), 0);
});

test('GitHub: odmítnutá validace a obnova přihlášení zachovají původní SHA', async () => {
  const f = fixture(), { adapter, stored } = f.client();
  await adapter.api('login', 'POST', settings);
  const state = await adapter.api('playlist');
  state.songs[0].bpm = 500;
  await assert.rejects(adapter.api('playlist', 'PUT', state), /Zkontrolujte/);
  state.songs[0].bpm = '';
  f.fail(401);
  await assert.rejects(adapter.api('playlist', 'PUT', state), /token/);
  assert.equal(stored.size, 0);
  f.fail(null);
  await assert.rejects(adapter.api('login', 'POST', { ...settings, path: 'different.json' }), /nejprve odhlaste/);
  await adapter.api('login', 'POST', { ...settings, token: 'renewed-token' });
  await adapter.api('playlist', 'PUT', state);
  assert.equal(f.writes(), 1);
});
