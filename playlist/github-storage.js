// GitHub credentials stay in this tab. The public website contains no token.
window.createGitHubPlaylist = function (config = {}) {
  const key = 'fuartet-github-session';
  const conflict = 'Někdo mezitím uložil novější verzi. Vaše úpravy zůstaly na obrazovce. Před načtením nové verze si je poznamenejte.';
  let credentials, sha, loadedRevision, importedIds, pinned;
  try { credentials = JSON.parse(sessionStorage.getItem(key)); } catch {}
  function forget(reset = false) { credentials = null; if (reset) { sha = undefined; loadedRevision = undefined; pinned = undefined; } try { sessionStorage.removeItem(key); } catch {} }
  function target(value) {
    const repository = String(value.repository || '').trim();
    const branch = String(value.branch || '').trim();
    const path = String(value.path || '').trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repository) || !branch || !path.endsWith('.json') || path.split('/').some(part => !part || part === '.' || part === '..')) throw new Error('Vyplňte repozitář vlastník/název, větev a cestu k JSON souboru.');
    const token = String(value.token || '').trim();
    if (!token || /\s/.test(token)) throw new Error('Zadejte platný GitHub token.');
    return { repository, branch, path, token };
  }
  async function request(method, body) {
    const c = target(credentials || {});
    const url = `https://api.github.com/repos/${c.repository.split('/').map(encodeURIComponent).join('/')}/contents/${c.path.split('/').map(encodeURIComponent).join('/')}`;
    let response;
    try { response = await fetch(url + (method === 'GET' ? `?ref=${encodeURIComponent(c.branch)}` : ''), {
      method, cache: 'no-store', credentials: 'omit', redirect: 'error',
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${c.token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify({ ...body, branch: c.branch }) } : {}),
    }); } catch { throw new Error('GitHub není dostupný. Zkontrolujte připojení. Neuložené úpravy zůstaly na obrazovce.'); }
    if (!response.ok) {
      if (response.status === 401) { forget(); const error = new Error('GitHub token vypršel nebo není platný. Přihlaste se znovu.'); error.status = 401; throw error; }
      if (response.status === 409 || method === 'PUT' && response.status === 422) throw new Error(conflict + ' Pokud se verze nezměnila, zkontrolujte pravidla větve a oprávnění k zápisu.');
      if (response.status === 404) throw new Error('JSON soubor nebyl nalezen nebo k němu token nemá přístup. Zkontrolujte repozitář, větev, cestu a oprávnění tokenu. Nové úložiště nejprve připravte podle návodu.');
      if (response.status === 403 || response.status === 429) throw new Error('GitHub odmítl přístup. Zkontrolujte oprávnění tokenu, pravidla větve nebo zkuste požadavek později kvůli limitu API.');
      throw new Error(`GitHub požadavek se nezdařil (${response.status}). Neuložené úpravy zůstaly na obrazovce.`);
    }
    try { return await response.json(); } catch { throw new Error('GitHub vrátil neplatnou odpověď. Načtěte změny a ověřte stav uložení.'); }
  }
  function validState(data) {
    const text = (value, max) => typeof value === 'string' && value.length <= max;
    const song = value => value && text(value.id, 100) && value.id.length && text(value.name, 200) && value.name.trim() && text(value.note, 1000) && (value.bpm === '' || Number.isInteger(value.bpm) && value.bpm >= 20 && value.bpm <= 400);
    const track = value => song(value) && (value.type === undefined || value.type === 'song');
    const item = value => track(value) || song(value) && ['break', 'encore'].includes(value.type) && value.bpm === '';
    return data && Number.isSafeInteger(data.revision) && data.revision >= 0 && text(data.title, 200) && data.title.trim() && ['repertoire', 'songs'].every(key => Array.isArray(data[key]) && data[key].length <= (key === 'songs' ? 300 : 1000) && data[key].every(key === 'songs' ? item : track) && new Set(data[key].map(s => s.id)).size === data[key].length) && data.songs.filter(s => s.type === 'encore').length <= 1 && (data.defaultRepertoireIds === undefined || Array.isArray(data.defaultRepertoireIds) && data.defaultRepertoireIds.every(id => text(id, 100)));
  }
  async function read() {
    const file = await request('GET');
    let state;
    try {
      if (file.type !== 'file' || file.encoding !== 'base64' || !file.sha) throw new Error();
      state = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(file.content.replace(/\s/g, '')), c => c.charCodeAt(0))));
      if (!validState(state)) throw new Error();
    } catch { throw new Error('Soubor neobsahuje platný playlist nebo je příliš velký. Jeho obsah nebyl změněn.'); }
    // Merge newly published defaults without restoring deleted or edited songs.
    const response = await fetch('/playlist/default-repertoire.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('Výchozí repertoár nelze načíst. Zkuste načtení znovu.');
    const defaults = await response.json();
    const ids = new Set(state.defaultRepertoireIds || []);
    const normalize = name => name.trim().replace(/\s+/g, ' ').toLowerCase();
    for (const song of defaults.songs) {
      if (ids.has(song.id)) continue;
      if (!state.repertoire.some(item => item.id === song.id || normalize(item.name) === normalize(song.name))) state.repertoire.push({ ...song });
      ids.add(song.id);
    }
    state.defaultRepertoireIds = [...ids];
    if (!validState(state)) throw new Error('Playlist po doplnění repertoáru překračuje povolené limity.');
    pinned = { repository: credentials.repository, branch: credentials.branch, path: credentials.path }; sha = file.sha; loadedRevision = state.revision; importedIds = state.defaultRepertoireIds;
    return state;
  }
  return {
    settings() { try { const { token, ...settings } = target(credentials || {}); return settings; } catch { return config; } },
    async api(route, method = 'GET', body) {
      if (route === 'session') {
        try { if (credentials) target(credentials); } catch { forget(); }
        return { authenticated: !!credentials };
      }
      if (route === 'logout') { forget(true); return {}; }
      if (route === 'login') {
        const next = target(body);
        // A renewed token must not redirect unsaved edits to another file.
        if (sha && pinned && ['repository', 'branch', 'path'].some(key => next[key] !== pinned[key])) throw new Error('Pro změnu úložiště se nejprve odhlaste.');
        credentials = next;
        try { await request('GET'); } catch (error) { forget(); throw error; }
        try { sessionStorage.setItem(key, JSON.stringify(credentials)); } catch {}
        return { authenticated: true };
      }
      if (route === 'playlist' && method === 'GET') return read();
      if (route === 'playlist' && method === 'PUT') {
        if (!sha || body.revision !== loadedRevision) throw new Error(conflict);
        if (!validState(body) || !Number.isSafeInteger(body.revision + 1)) throw new Error('Zkontrolujte název koncertu, názvy skladeb, BPM (20–400) a délku poznámek. Playlist nebyl uložen.');
        const state = { revision: body.revision + 1, title: body.title.trim(), repertoire: body.repertoire, songs: body.songs, defaultRepertoireIds: importedIds, updatedAt: new Date().toISOString() };
        const bytes = new TextEncoder().encode(JSON.stringify(state, null, 2) + '\n');
        if (bytes.length > 950000) throw new Error('Playlist je příliš velký pro načtení přes GitHub API. Zkraťte poznámky.');
        const content = btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
        const result = await request('PUT', { message: 'Aktualizace playlistu fuARTet', content, sha });
        if (!result.content?.sha) throw new Error('GitHub nepotvrdil verzi souboru. Načtěte změny a ověřte stav uložení.');
        sha = result.content.sha; loadedRevision = state.revision;
        return state;
      }
      throw new Error('Neznámý požadavek playlistu.');
    },
  };
};
