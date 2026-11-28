const $ = id => document.getElementById(id);
const apiBase = window.FUARTET_PLAYLIST_API || '';
let sessionToken = '';
try { sessionToken = sessionStorage.getItem('fuartet-session') || ''; } catch {}
function rememberSession(token = '') { sessionToken = token; try { if (token) sessionStorage.setItem('fuartet-session', token); else sessionStorage.removeItem('fuartet-session'); } catch {} }
let data, mode = 'concert', dirty = false, busy = false, wakeLock;
const pref = (key, fallback) => { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } };
const store = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
let fontSize = Number(pref('fuartet-font', '30'));
if (!Number.isFinite(fontSize)) fontSize = 30;
fontSize = Math.max(22, Math.min(48, fontSize));
document.documentElement.style.setProperty('--font', `${fontSize}px`);
function setTheme(dark) { document.body.classList.toggle('dark', dark); $('theme').textContent = dark ? 'Světlý režim' : 'Tmavý režim'; store('fuartet-theme', dark ? 'dark' : 'light'); }
setTheme(pref('fuartet-theme', 'light') === 'dark');
function message(text = '') { $('message').textContent = text; $('message').hidden = !text; }
async function api(url, method = 'GET', body) {
  let response;
  try { response = await fetch(`${apiBase}/api/${url}`, { method, headers: { ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), ...(apiBase && sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new Error('Server není dostupný. Zkontrolujte připojení a spuštění místního serveru. Neuložené úpravy zůstaly na obrazovce.'); }
  let value;
  try { value = await response.json(); } catch { throw new Error('Server aplikace není dostupný. Spusťte python scripts/playlist-server.py a otevřete adresu, kterou vypíše.'); }
  if (!response.ok) {
    if (response.status === 401 && url !== 'login') { rememberSession(); showLogin(); }
    throw new Error(value.error || 'Požadavek se nezdařil.');
  }
  if (url === 'login' && value.token) rememberSession(value.token);
  if (url === 'logout') rememberSession();
  return value;
}
function stage(active) { document.body.classList.toggle('stage-mode', active); $('exit-stage').hidden = !active; }
function showLogin() { stage(false); $('app').hidden = true; $('login').hidden = false; $('boot').hidden = true; releaseWake(); }
function status() {
  document.body.classList.toggle('dirty', dirty);
  $('save').disabled = !dirty || busy;
  $('save').textContent = busy ? 'Ukládání…' : 'Uložit';
  $('status').textContent = dirty ? '● Neuložené změny' : data?.updatedAt ? `Uloženo ${new Date(data.updatedAt).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}` : 'Připraveno pro první playlist';
}
function changed() { dirty = true; status(); }
function element(tag, className, text) { const el = document.createElement(tag); if (className) el.className = className; if (text !== undefined) el.textContent = text; return el; }
function button(text, action, label) { const el = element('button', '', text); el.type = 'button'; if (label) el.setAttribute('aria-label', label); el.onclick = action; return el; }
function fitTitle(input) { input.style.height = 'auto'; input.style.height = `${Math.max(52, input.scrollHeight + 2)}px`; }
function field(label, value, onInput, { number = false, wide = false, multiline = false, title = false } = {}) {
  const wrapper = element('label', `${wide ? 'wide ' : ''}${title ? 'song-title-field' : ''}`, label);
  const input = document.createElement(multiline || title ? 'textarea' : 'input');
  if (number) { input.type = 'number'; input.min = 20; input.max = 400; input.inputMode = 'numeric'; }
  else input.maxLength = multiline && !title ? 1000 : 200;
  if (label === 'Název skladby') input.required = true;
  input.value = value; if (multiline) input.rows = 2;
  if (title) { input.className = 'song-title-input'; input.rows = 1; input.spellcheck = false; requestAnimationFrame(() => fitTitle(input)); }
  input.oninput = () => { if (title) fitTitle(input); onInput(number ? input.value === '' ? '' : Number(input.value) : input.value); changed(); };
  wrapper.append(input); return wrapper;
}
function editor(song) {
  const fields = element('div', 'edit-fields');
  fields.append(field('Název skladby', song.name, value => { song.name = value; }, { title: true }), field('BPM', song.bpm, value => { song.bpm = value; }, { number: true }), field('Poznámka', song.note, value => { song.note = value; }, { wide: true, multiline: true }));
  return fields;
}
function renderSongs() {
  $('songs').replaceChildren();
  data.songs.forEach((song, index) => {
    const row = element('li', `song${mode === 'edit' ? ' editing' : ''}`);
    const content = element('div', 'editor');
    if (mode === 'edit') {
      content.append(editor(song));
      const actions = element('div', 'row-actions');
      const move = offset => { [data.songs[index], data.songs[index + offset]] = [data.songs[index + offset], data.songs[index]]; changed(); renderSongs(); const moved = $('songs').children[index + offset]; moved.querySelectorAll('.row-actions button')[offset < 0 ? 0 : 1].focus(); };
      const up = button('↑ Výš', () => move(-1), `Posunout ${song.name} výš`); up.disabled = index === 0;
      const down = button('↓ Níž', () => move(1), `Posunout ${song.name} níž`); down.disabled = index === data.songs.length - 1;
      actions.append(up, down, button('Odebrat', () => { data.songs.splice(index, 1); changed(); render(); }, `Odebrat ${song.name} z playlistu`)); content.append(actions); row.append(content);
    } else {
      content.append(element('div', 'song-name', song.name));
      if (song.note) content.append(element('div', 'song-note', song.note));
      row.append(content);
      if (song.bpm !== '') { const bpm = element('div', 'tempo', String(song.bpm)); bpm.append(element('small', '', 'BPM')); row.append(bpm); }
    }
    $('songs').append(row);
  });
  $('empty').hidden = data.songs.length > 0;
  const count = data.songs.length;
  $('song-count').textContent = `${count} ${count === 1 ? 'skladba' : count >= 2 && count <= 4 ? 'skladby' : 'skladeb'}`;
}
function renderLibrary() {
  $('repertoire-list').replaceChildren();
  if (!data.repertoire.length) $('repertoire-list').append(element('p', 'muted', 'Repertoár je zatím prázdný. Začněte vlastní první skladbou.'));
  data.repertoire.forEach(song => {
    const row = element('article', 'library-item'); row.append(editor(song));
    const actions = element('div', 'row-actions');
    actions.append(button('＋ Do playlistu', () => { addSong(song); message(`Skladba „${song.name}“ přidána do playlistu. Nezapomeňte uložit.`); }), button('Smazat z repertoáru', () => {
      if (!confirm(`Smazat „${song.name}“ z repertoáru? V playlistu zůstane.`)) return;
      data.repertoire = data.repertoire.filter(item => item.id !== song.id); changed(); render();
    })); row.append(actions); $('repertoire-list').append(row);
  });
}
function render() {
  $('event-title').textContent = data.title;
  $('title').value = data.title;
  $('event-title').hidden = mode === 'edit'; $('title-label').hidden = mode !== 'edit';
  $('playlist-view').hidden = mode === 'library'; $('library-view').hidden = mode !== 'library';
  $('add-panel').hidden = mode !== 'edit';
  for (const name of ['concert', 'edit', 'library']) $(name).setAttribute('aria-pressed', String(name === mode));
  document.body.classList.toggle('concert-mode', mode === 'concert');
  $('stage').hidden = mode !== 'concert';
  $('song-select').replaceChildren();
  for (const song of data.repertoire) { const option = element('option', '', song.name); option.value = song.id; $('song-select').append(option); }
  if (!data.repertoire.length) $('song-select').append(element('option', '', 'Nejprve přidejte skladby do repertoáru'));
  $('add-song').disabled = !data.repertoire.length;
  renderSongs(); renderLibrary(); status(); updateWake();
}
function id() { return Array.from(crypto.getRandomValues(new Uint8Array(16)), v => v.toString(16).padStart(2, '0')).join(''); }
function addSong(song) { if (data.songs.length >= 300) return message('Playlist může mít nejvýše 300 skladeb.'); data.songs.push({ ...song, id: id(), sourceId: song.id }); changed(); render(); }
async function load() {
  $('app').inert = true;
  try { const next = await api('playlist'); data = next; dirty = false; $('login').hidden = true; $('app').hidden = false; $('boot').hidden = true; message(); render(); }
  finally { $('app').inert = false; }
}
async function releaseWake() { if (wakeLock) { await wakeLock.release().catch(() => {}); wakeLock = null; } }
async function updateWake() {
  if (mode !== 'concert' || document.hidden || $('app').hidden) { await releaseWake(); $('wake-status').textContent = ''; return; }
  if (!('wakeLock' in navigator)) { $('wake-status').textContent = 'Pro koncert si v zařízení nastavte delší dobu do zhasnutí displeje.'; return; }
  try { if (!wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; $('wake-status').textContent = 'Displej se může zhasnout podle nastavení zařízení.'; }); } $('wake-status').textContent = 'Koncertní režim · displej zůstává rozsvícený'; }
  catch { $('wake-status').textContent = 'Udržení displeje není dostupné. Upravte dobu zhasnutí v zařízení.'; }
}
$('login-form').onsubmit = async event => { event.preventDefault(); const submit = event.submitter; submit.disabled = true; $('login-error').textContent = ''; try { await api('login', 'POST', { password: $('password').value }); $('password').value = ''; if (data && dirty) { $('login').hidden = true; $('app').hidden = false; render(); message('Přihlášení obnoveno. Vaše neuložené úpravy zůstaly zachovány.'); } else await load(); } catch (error) { $('login-error').textContent = error.message; } finally { submit.disabled = false; } };
for (const name of ['concert', 'edit', 'library']) $(name).onclick = () => { mode = name; message(); render(); };
$('start-library').onclick = () => { mode = 'library'; render(); $('new-name').focus(); };
$('title').oninput = () => { data.title = $('title').value; changed(); };
$('add-song').onclick = () => { const song = data.repertoire.find(s => s.id === $('song-select').value); if (song) addSong(song); };
$('repertoire-form').onsubmit = event => {
  event.preventDefault(); const name = $('new-name').value.trim(); if (!name) return;
  if (data.repertoire.length >= 1000) return message('Repertoár může mít nejvýše 1000 skladeb.');
  data.repertoire.push({ id: id(), name, bpm: $('new-bpm').value === '' ? '' : Number($('new-bpm').value), note: $('new-note').value.trim() });
  event.target.reset(); changed(); render(); $('new-name').focus();
};
$('save').onclick = async () => {
  if (busy) return;
  busy = true; status(); message();
  // Inputs stay available, but a late response must never overwrite newer local edits.
  const snapshot = JSON.stringify(data);
  try {
    const saved = await api('playlist', 'PUT', JSON.parse(snapshot));
    if (JSON.stringify(data) === snapshot) { data = saved; dirty = false; }
    else { data.revision = saved.revision; data.updatedAt = saved.updatedAt; }
    status();
  } catch (error) { message(error.message); }
  finally { busy = false; status(); }
};
$('reload').onclick = async () => { if (busy) return; if (dirty && !confirm('Zahodit neuložené úpravy a načíst společnou uloženou verzi?')) return; try { await load(); } catch (error) { message(error.message); } };
$('logout').onclick = async () => { if (busy) return; if (dirty && !confirm('Odhlásit se a zahodit neuložené úpravy?')) return; try { await api('logout', 'POST', {}); data = null; dirty = false; showLogin(); } catch (error) { message(error.message); } };
$('theme').onclick = () => setTheme(!document.body.classList.contains('dark'));
$('stage').onclick = () => { stage(true); window.scrollTo({ top: 0 }); };
$('exit-stage').onclick = () => stage(false);
document.addEventListener('keydown', event => { if (event.key === 'Escape') stage(false); });
for (const [name, delta] of [['smaller', -2], ['larger', 2]]) $(name).onclick = () => { fontSize = Math.max(22, Math.min(48, fontSize + delta)); document.documentElement.style.setProperty('--font', `${fontSize}px`); store('fuartet-font', String(fontSize)); };
window.addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
document.addEventListener('visibilitychange', updateWake);
window.addEventListener('resize', () => document.querySelectorAll('.song-title-input').forEach(fitTitle));
(async () => { try { const session = await api('session'); if (session.authenticated) await load(); else showLogin(); } catch (error) { $('boot').textContent = error.message; } })();
