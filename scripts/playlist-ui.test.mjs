import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

// Small DOM surface for exercising the actual UI handlers without browser dependencies.
class Element {
  constructor(tag = 'div') { this.tagName = tag; this.children = []; this.value = ''; this.className = ''; this.hidden = false; this.open = false; this.checked = true; this.clientHeight = 1122; this.clientWidth = 794; this.offsetWidth = 794; this.scrollHeight = 500; this.scrollWidth = 794; this.style = { setProperty() {} }; this.classList = { toggle() {}, add() {}, remove() {}, contains() { return false; } }; }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = items; }
  setAttribute() {}
  focus() {}
  showModal() { this.open = true; }
  close() { this.open = false; }
  querySelectorAll() { return this.children.flatMap(child => child.className === 'row-actions' ? child.children : child.querySelectorAll()); }
}

for (const scenario of ['TXT editor', 'Pauzy a přídavek'])
for (const backend of ['local', 'cloud']) test(`${scenario} (${backend})`, async () => {
  const html = readFileSync(new URL('../playlist/index.html', import.meta.url), 'utf8');
  const nodes = Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(([, id]) => [id, new Element()]));
  nodes.destination.value = 'main';
  nodes.app.hidden = true;
  const events = {};
  let printCalls = 0, conflict = false;
  const track = { id: 'source', name: 'Skladba', bpm: 120, note: 'Sólo' };
  let saved = { revision: 0, title: 'Koncert', repertoire: [track], songs: [{ ...track, id: 'first' }] };
  const context = vm.createContext({
    document: { getElementById: id => nodes[id], createElement: tag => new Element(tag), documentElement: new Element(), body: new Element(), addEventListener() {} },
    window: { FUARTET_PLAYLIST_API: backend === 'cloud' ? 'https://worker.example' : '', addEventListener: (name, callback) => { events[name] = callback; }, print() { printCalls++; }, scrollTo() {} },
    localStorage: { getItem() {}, setItem() {} }, sessionStorage: { getItem(key) { if (key === 'fuartet-session') return 'session'; }, setItem() {}, removeItem() {} },
    TextEncoder, TextDecoder, Uint8Array, atob, btoa,
    navigator: {}, crypto: webcrypto, requestAnimationFrame() {}, confirm: () => true,
    getComputedStyle: () => ({ paddingTop: '45', paddingBottom: '45' }),
    fetch: async (url, options) => {
      if (backend === 'cloud') {
        assert.ok(url.startsWith('https://worker.example/api/'));
        if (url.endsWith('/login')) {
          assert.deepEqual(JSON.parse(options.body), { password: 'shared-password' });
          return { ok: true, json: async () => ({ token: 'session' }) };
        }
        assert.equal(options.headers.Authorization, 'Bearer session');
      }
      if (url.endsWith('/session')) return { ok: true, json: async () => ({ authenticated: true }) };
      if (options.method === 'PUT' && conflict) return {ok:false,status:409,json:async () => ({error:'Novější verze'})};
      if (options.method === 'PUT') saved = { ...JSON.parse(options.body), revision: saved.revision + 1 };
      return { ok: true, json: async () => structuredClone(saved) };
    },
  });
  vm.runInContext(readFileSync(new URL('../playlist/app.js', import.meta.url), 'utf8'), context);
  vm.runInContext(readFileSync(new URL('../playlist/text-editor.js', import.meta.url), 'utf8'), context);
  await new Promise(resolve => setImmediate(resolve));
  const state = () => JSON.parse(vm.runInContext('JSON.stringify(data)', context));
  if (scenario === 'TXT editor') {
    const txt = name => nodes['txt-' + name];
    const type = value => { txt('input').value = value; txt('input').oninput(); };
    txt('open').onclick();
    assert.match(txt('input').value, /# PLAYLIST\nSkladba/);
    type('Skladb\n+\n+\nSkladba | 401');
    assert.ok(txt('review').disabled);
    assert.equal(txt('errors').children.length, 3);
    assert.equal(txt('errors').children[0].children[2].textContent, 'Použít Skladba');
    txt('library').onclick();
    type('Skladba\n skladba ');
    assert.ok(txt('review').disabled);
    type('Nová | 90');
    txt('review').onclick();
    assert.ok(txt('save').disabled);
    txt('delete').checked = true;
    txt('delete').onchange();
    assert.equal(txt('save').disabled, false);
    txt('back').onclick();
    txt('all').onclick();
    const draft = '# KONCERT\nJazz\n# PLAYLIST\nskladba | sólo\n- 15 minut\n+\nSkladba | 140 | ~\n+ Nová\n# REPERTOÁR\nSkladba | 100 | původní';
    type(draft);
    nodes.txt.onkeydown({ctrlKey:true,key:'s',preventDefault() {}});
    assert.equal(txt('preview').hidden, false);
    assert.equal(txt('save').disabled, false);
    assert.match(txt('diff').textContent, /Jazz/);
    assert.equal(saved.revision, 0);
    conflict = true;
    await txt('save').onclick();
    assert.equal(txt('input').value, draft);
    assert.equal(txt('info').textContent, 'Novější verze');
    assert.equal(state().title, 'Koncert');
    conflict = false;
    await txt('save').onclick();
    assert.equal(saved.title, 'Jazz');
    assert.equal(nodes.txt.open, true);
    assert.equal(txt('edit').hidden, false);
    assert.equal(txt('review').hidden, false);
    assert.match(txt('info').textContent, /uložené/);
    assert.match(txt('input').value, /# REPERTOÁR/);
    txt('review').onclick();
    assert.equal(txt('save').disabled, true);
    assert.deepEqual(saved.songs.map(s => s.bpm), [100,'','',140,'']);
    assert.deepEqual(saved.songs.map(s => s.note), ['sólo','15 minut','','','']);
    assert.equal(saved.repertoire.length, 2);
    assert.equal(saved.songs[0].id,'first');
    const format = vm.runInContext('txtFormat',context);
    const defaults = JSON.parse(readFileSync(new URL('../playlist/default-repertoire.json', import.meta.url))).songs;
    const concert = {title:'Test', repertoire:defaults, songs:defaults.map((s,i) => ({...s,id:String(i),sourceId:s.id}))};
    for (const mode of ['playlist','library','all']) {
      const restored = format.parse(format.format(concert,mode,mode === 'all'),mode,concert);
      assert.equal(restored.errors.length,0);
      assert.deepEqual(JSON.parse(JSON.stringify(restored.next)),concert);
    }
    const special = structuredClone(saved);
    special.songs[0].name = 'A | B';
    special.songs[0].note = 'dva\nřádky | "text"';
    special.repertoire[0].name = '= skladba';
    const result = format.parse(format.format(special,'all',true),'all',special);
    assert.equal(result.errors.length, 0);
    assert.deepEqual(JSON.parse(JSON.stringify(result.next)), special);
    return;
  }
  nodes.edit.onclick();
  // Insert after the first track using its row action.
  nodes.songs.children[0].querySelectorAll()[2].onclick();
  assert.deepEqual(state().songs.map(item => item.type || 'song'), ['song', 'break']);
  const pause = nodes.songs.children[1].children[0].children[0].children[1].children[0];
  pause.value = '15 minut'; pause.oninput();
  assert.equal(state().songs[1].note, '15 minut');
  nodes.songs.children[1].querySelectorAll()[0].onclick();
  assert.equal(state().songs[0].type, 'break');
  nodes.addEncore = nodes['add-encore'];
  nodes.addEncore.onclick();
  assert.equal(nodes.destination.value, 'encore');
  assert.equal(nodes.addEncore.disabled, true);
  assert.equal(nodes['destination-label'].hidden, false);
  nodes['song-select'].value = track.id;
  nodes['add-song'].onclick();
  assert.deepEqual(state().songs.map(item => item.type || 'song'), ['break', 'song', 'encore', 'song']);
  nodes.destination.value = 'main'; nodes['add-song'].onclick();
  assert.equal(state().songs[2].name, track.name);
  assert.equal(state().songs[3].type, 'encore');
  nodes.destination.value = 'encore';
  nodes.library.onclick();
  nodes['repertoire-list'].children[0].children[1].children[0].onclick();
  assert.equal(state().songs.at(-1).name, track.name);
  assert.equal(nodes['song-count'].textContent, '4 skladby');
  for (const mode of ['edit', 'concert', 'library']) {
    nodes[mode].onclick(); events.beforeprint();
    const printed = nodes['print-view'].children[0].children[2].children;
    assert.equal(printed.length, 6);
    assert.equal(printed.filter(row => row.className.includes('playlist-marker')).length, 2);
    assert.equal(printed[0].children[0].children[1].textContent, '15 minut');
  }
  // The first click opens the app preview; its options never edit playlist data.
  const beforePreview = state();
  nodes.print.onclick();
  assert.equal(nodes['print-dialog'].open, true);
  assert.equal(printCalls, 0);
  nodes['print-notes'].checked = false;
  nodes['print-bpm'].checked = false;
  nodes['print-notes'].onchange();
  const rowsWithoutDetails = nodes['print-view'].children[0].children[2].children;
  assert.ok(rowsWithoutDetails.every(row => row.children.length === 1 && row.children[0].children.length === 1));
  assert.deepEqual(state(), beforePreview);
  nodes['print-confirm'].onclick();
  assert.equal(printCalls, 1);
  events.afterprint();
  assert.ok(nodes['print-view'].children.length, 'Preview stays visible after cancelling or completing printing');
  nodes['print-close'].onclick();
  assert.equal(nodes['print-dialog'].open, false);
  events.afterprint();
  assert.equal(nodes['print-view'].children.length, 0);
  await nodes.save.onclick();
  assert.deepEqual(saved.songs, state().songs);
  await nodes.reload.onclick();
  assert.equal(state().songs[3].type, 'encore');
  nodes.edit.onclick();
  // Removing the divider keeps all encore tracks in the playlist.
  nodes.songs.children[3].querySelectorAll().at(-1).onclick();
  assert.equal(state().songs.length, 5);
  assert.equal(nodes['destination-label'].hidden, true);
  assert.equal(nodes.destination.value, 'main');
  assert.equal(nodes.addEncore.disabled, false);
  vm.runInContext("data.songs = Array.from({ length: 300 }, (_, i) => ({ id: String(i), name: 'Song', note: '', bpm: '' }))", context);
  nodes['add-break'].onclick(); nodes.addEncore.onclick(); nodes['add-song'].onclick();
  assert.equal(state().songs.length, 300);
  assert.match(nodes.message.textContent, /300 položek/);
  if (backend === 'cloud') {
    await nodes.logout.onclick();
    assert.equal(nodes.login.hidden, false);
    nodes.password.value = 'shared-password';
    const submitter = {};
    await nodes['login-form'].onsubmit({ preventDefault() {}, submitter });
    assert.equal(submitter.disabled, false);
    assert.equal(nodes.password.value, '');
    assert.equal(nodes.login.hidden, true);
    assert.equal(nodes.app.hidden, false);
    assert.deepEqual(state().songs, saved.songs);
  }
});
