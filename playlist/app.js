const $ = id => document.getElementById(id);
const apiBase = window.FUARTET_PLAYLIST_API || '';
const github = window.FUARTET_PLAYLIST_GITHUB ? window.createGitHubPlaylist(window.FUARTET_PLAYLIST_GITHUB) : null;
if (github) {
  $('github-settings').hidden = false;
  $('password-label').textContent = 'GitHub token';
  $('password').autocomplete = 'off';
  $('login-description').textContent = 'Otevřete společný playlist tokenem pro datový repozitář.';
  const settings = github.settings();
  for (const key of ['repository', 'branch', 'path']) $('github-' + key).value = settings[key] || '';
  $('github-help').hidden = false;
} else {
  $('login-help').textContent = 'Přihlaste se heslem kapely';
}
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
  if (github) {
    try { return await github.api(url, method, body); }
    catch (error) { if (error.status === 401) showLogin(); throw error; }
  }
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
function showLogin() { $('print-dialog').close(); $('print-view').replaceChildren(); stage(false); $('app').hidden = true; $('login').hidden = false; $('boot').hidden = true; releaseWake(); }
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
function isMarker(item) { return item.type === 'break' || item.type === 'encore'; }
function itemEditor(item) {
  if (!isMarker(item)) return editor(item);
  const fields = element('div', 'edit-fields');
  fields.append(element('strong', 'wide song-name', item.type === 'break' ? 'Pauza' : 'Přídavek'));
  fields.append(field('Poznámka', item.note, value => { item.note = value; }, { wide: true, multiline: true }));
  return fields;
}
function displayItem(item) {
  const row = element('li', `song${isMarker(item) ? ` playlist-marker marker-${item.type}` : ''}`);
  const content = element('div', 'editor');
  content.append(element('div', 'song-name', item.name));
  if (item.note) content.append(element('div', 'song-note', item.note));
  row.append(content);
  if (!isMarker(item) && item.bpm !== '') {
    const bpm = element('div', 'tempo', String(item.bpm));
    bpm.append(element('small', '', 'BPM')); row.append(bpm);
  }
  return row;
}
function renderSongs() {
  $('songs').replaceChildren();
  data.songs.forEach((song, index) => {
    const row = mode === 'edit' ? element('li', `song editing${isMarker(song) ? ` playlist-marker marker-${song.type}` : ''}`) : displayItem(song);
    const content = element('div', 'editor');
    if (mode === 'edit') {
      content.append(itemEditor(song));
      const actions = element('div', 'row-actions');
      const move = offset => { [data.songs[index], data.songs[index + offset]] = [data.songs[index + offset], data.songs[index]]; changed(); renderSongs(); const moved = $('songs').children[index + offset]; moved.querySelectorAll('.row-actions button')[offset < 0 ? 0 : 1].focus(); };
      const up = button('↑ Výš', () => move(-1), `Posunout ${song.name} výš`); up.disabled = index === 0;
      const down = button('↓ Níž', () => move(1), `Posunout ${song.name} níž`); down.disabled = index === data.songs.length - 1;
      actions.append(up, down);
      if (!isMarker(song)) actions.append(button('＋ Pauza za skladbou', () => addMarker('break', index + 1)));
      actions.append(button('Odebrat', () => { data.songs.splice(index, 1); changed(); render(); }, `Odebrat ${song.name} z playlistu`)); content.append(actions); row.append(content);
    }
    $('songs').append(row);
  });
  $('empty').hidden = data.songs.length > 0;
  const count = data.songs.filter(item => !isMarker(item)).length;
  $('song-count').textContent = `${count} ${count === 1 ? 'skladba' : count >= 2 && count <= 4 ? 'skladby' : 'skladeb'}`;
}
function preparePrint() {
  const view = $('print-view');
  view.replaceChildren();
  if (!data || $('app').hidden) return;
  const content = element('div', 'print-content');
  content.append(element('p', 'eyebrow', 'fuARTet / SETLIST'), element('h1', '', data.title || 'Playlist'));
  const songs = element('ol', 'setlist');
  for (const song of data.songs) songs.append(displayItem({ ...song, note: $('print-notes').checked ? song.note : '', bpm: $('print-bpm').checked ? song.bpm : '' }));
  content.append(songs);
  if (!data.songs.length) content.append(element('p', 'print-empty', 'Playlist zatím neobsahuje žádné skladby.'));
  view.append(content);
  view.classList.toggle('no-numbers', !$('print-numbers').checked);
  view.style.setProperty('--print-margin', `${Number($('print-margin').value) || 12}mm`);
  view.style.setProperty('--print-gap', { compact: '.18em', normal: '.32em', airy: '.5em' }[$('print-spacing').value] || '.32em');
  // Measure at physical A4 dimensions, independently of the scaled screen preview.
  const dialog = $('print-dialog');
  const measuring = !dialog.open;
  if (measuring) dialog.classList.add('print-measuring');
  try {
    const available = view.clientHeight - parseFloat(getComputedStyle(view).paddingTop) - parseFloat(getComputedStyle(view).paddingBottom) - 2;
    const fits = () => content.scrollHeight <= available && content.scrollWidth <= content.clientWidth;
    const maximum = Number($('print-font').value) || 24;
    let low = .25, high = maximum;
    content.style.fontSize = `${high}pt`;
    if (!fits()) {
      // Font size, notes, headings and spacing shrink together; no items are removed.
      for (let step = 0; step < 14; step++) {
        const middle = (low + high) / 2;
        content.style.fontSize = `${middle}pt`;
        if (fits()) low = middle; else high = middle;
      }
      content.style.fontSize = `${low}pt`;
    } else low = maximum;
    const fitted = fits();
    $('print-confirm').disabled = !fitted;
    $('print-fit-status').textContent = !fitted ? 'Obsahu je příliš mnoho i pro nejmenší písmo. Vypněte poznámky nebo zkraťte playlist.' : `1 × A4 · názvy ${low.toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} b.${low < 9 ? ' Písmo je velmi malé. Pro lepší čitelnost vypněte poznámky nebo zmenšete okraje.' : ''}`;
    scalePrintPreview();
  } finally {
    if (measuring) dialog.classList.remove('print-measuring');
  }
}
function scalePrintPreview() {
  const view = $('print-view');
  if (view.offsetWidth) view.style.setProperty('--preview-scale', Math.min(1, $('print-preview-frame').clientWidth / view.offsetWidth));
}
function openPrintPreview() {
  if (!data || $('app').hidden) return;
  if (!$('print-dialog').open) $('print-dialog').showModal();
  preparePrint();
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
  const hasEncore = data.songs.some(item => item.type === 'encore');
  $('add-encore').disabled = hasEncore;
  $('destination-label').hidden = !hasEncore;
  if (!hasEncore) $('destination').value = 'main';
  renderSongs(); renderLibrary(); status(); updateWake();
}
function id() { return Array.from(crypto.getRandomValues(new Uint8Array(16)), v => v.toString(16).padStart(2, '0')).join(''); }
function insertionIndex() { const encore = data.songs.findIndex(item => item.type === 'encore'); return encore < 0 || $('destination').value === 'encore' ? data.songs.length : encore; }
function addSong(song) { if (data.songs.length >= 300) return message('Playlist může mít nejvýše 300 položek včetně pauz a přídavku.'); data.songs.splice(insertionIndex(), 0, { ...song, id: id(), sourceId: song.id }); changed(); render(); }
function addMarker(type, index = insertionIndex()) {
  if (data.songs.length >= 300) return message('Playlist může mít nejvýše 300 položek včetně pauz a přídavku.');
  if (type === 'encore' && data.songs.some(item => item.type === 'encore')) return;
  data.songs.splice(type === 'encore' ? data.songs.length : index, 0, { id: id(), type, name: type === 'break' ? 'Pauza' : 'Přídavek', note: '', bpm: '' });
  if (type === 'encore') $('destination').value = 'encore';
  changed(); render();
}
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
$('login-form').onsubmit = async event => { event.preventDefault(); const submit = event.submitter; submit.disabled = true; $('login-error').textContent = ''; try { await api('login', 'POST', github ? { token: $('password').value, repository: $('github-repository').value, branch: $('github-branch').value, path: $('github-path').value } : { password: $('password').value }); $('password').value = ''; if (data && dirty) { $('login').hidden = true; $('app').hidden = false; render(); message('Přihlášení obnoveno. Vaše neuložené úpravy zůstaly zachovány.'); } else await load(); } catch (error) { $('login-error').textContent = error.message; } finally { submit.disabled = false; } };
for (const name of ['concert', 'edit', 'library']) $(name).onclick = () => { mode = name; message(); render(); };
$('start-library').onclick = () => { mode = 'library'; render(); $('new-name').focus(); };
$('title').oninput = () => { data.title = $('title').value; changed(); };
$('add-song').onclick = () => { const song = data.repertoire.find(s => s.id === $('song-select').value); if (song) addSong(song); };
$('add-break').onclick = () => addMarker('break');
$('add-encore').onclick = () => addMarker('encore');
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
$('print').onclick = openPrintPreview;
$('print-close').onclick = () => $('print-dialog').close();
$('print-confirm').onclick = () => { preparePrint(); if (!$('print-confirm').disabled) window.print(); };
for (const name of ['font', 'margin', 'spacing', 'notes', 'bpm', 'numbers']) $(`print-${name}`).onchange = preparePrint;
window.addEventListener('beforeprint', preparePrint);
window.addEventListener('afterprint', () => { if (!$('print-dialog').open) $('print-view').replaceChildren(); });
if ('ResizeObserver' in window) new ResizeObserver(scalePrintPreview).observe($('print-preview-frame'));
$('stage').onclick = () => { stage(true); window.scrollTo({ top: 0 }); };
$('exit-stage').onclick = () => stage(false);
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'p' && data && !$('app').hidden) { event.preventDefault(); openPrintPreview(); }
  if (event.key === 'Escape') stage(false);
});
for (const [name, delta] of [['smaller', -2], ['larger', 2]]) $(name).onclick = () => { fontSize = Math.max(22, Math.min(48, fontSize + delta)); document.documentElement.style.setProperty('--font', `${fontSize}px`); store('fuartet-font', String(fontSize)); };
window.addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
document.addEventListener('visibilitychange', updateWake);
window.addEventListener('resize', () => { document.querySelectorAll('.song-title-input').forEach(fitTitle); scalePrintPreview(); });
(async () => { try { const session = await api('session'); if (session.authenticated) await load(); else showLogin(); } catch (error) { showLogin(); $('login-error').textContent = error.message; } })();
