import http from 'node:http';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';

const root = fileURLToPath(new URL('../', import.meta.url));
export function mergeDefaultRepertoire(state, defaults) {
  const result = structuredClone(state);
  const imported = new Set(result.defaultRepertoireIds || []);
  const ids = new Set(result.repertoire.map(song => song.id));
  const normalize = name => name.trim().replace(/\s+/g, ' ').toLowerCase();
  const names = new Set(result.repertoire.map(song => normalize(song.name)));
  for (const song of defaults) {
    if (imported.has(song.id)) continue;
    if (!ids.has(song.id) && !names.has(normalize(song.name))) {
      result.repertoire.push(structuredClone(song));
      ids.add(song.id); names.add(normalize(song.name));
    }
    imported.add(song.id);
  }
  result.defaultRepertoireIds = [...imported];
  return result;
}
function writeState(file, state) {
  writeFileSync(file + '.tmp', JSON.stringify(state, null, 2), { mode: 0o600 });
  renameSync(file + '.tmp', file);
}
export function createPlaylistServer({ directory = path.join(root, '.playlist-local'), password } = {}) {
  mkdirSync(directory, { recursive: true });
  const credentials = path.join(directory, 'credentials.json');
  if (!existsSync(credentials)) {
    if (!password || password.length < 8) throw new Error('První heslo musí mít alespoň 8 znaků. Nastavte FUARTET_PLAYLIST_PASSWORD.');
    const salt = randomBytes(32).toString('hex');
    writeFileSync(credentials, JSON.stringify({ salt, hash: scryptSync(password, salt, 64).toString('hex') }), { mode: 0o600 });
  }
  const account = JSON.parse(readFileSync(credentials, 'utf8'));
  const dataFile = path.join(directory, 'playlist.json');
  let state = existsSync(dataFile) ? JSON.parse(readFileSync(dataFile, 'utf8')) : { revision: 0, title: 'Náš příští koncert', repertoire: [], songs: [], updatedAt: null };
  const sessions = new Map(), attempts = new Map();
  function valid(data) {
    const str = (v, max) => typeof v === 'string' && v.length <= max;
    const song = s => s && str(s.id, 100) && s.id.length && str(s.name, 200) && s.name.trim() && str(s.note, 1000) && (s.bpm === '' || Number.isInteger(s.bpm) && s.bpm >= 20 && s.bpm <= 400);
    const track = s => song(s) && (s.type === undefined || s.type === 'song');
    const item = s => track(s) || song(s) && ['break', 'encore'].includes(s.type) && s.bpm === '';
    return data && Number.isInteger(data.revision) && str(data.title, 200) && data.title.trim() && Array.isArray(data.repertoire) && data.repertoire.length <= 1000 && data.repertoire.every(track) && new Set(data.repertoire.map(s => s.id)).size === data.repertoire.length && Array.isArray(data.songs) && data.songs.length <= 300 && data.songs.every(item) && data.songs.filter(s => s.type === 'encore').length <= 1 && new Set(data.songs.map(s => s.id)).size === data.songs.length;
  }
  const defaults = JSON.parse(readFileSync(path.join(root, 'playlist/default-repertoire.json'), 'utf8')).songs;
  if (!valid({ revision: 0, title: 'Repertoár', repertoire: defaults, songs: [] })) throw new Error('Výchozí repertoár obsahuje neplatné skladby.');
  const merged = mergeDefaultRepertoire(state, defaults);
  if (JSON.stringify(merged) !== JSON.stringify(state)) {
    if (existsSync(dataFile)) { merged.revision++; merged.updatedAt = new Date().toISOString(); }
    writeState(dataFile, merged); state = merged;
  }
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    const json = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(value)); };
    try {
      if (url.pathname.startsWith('/api/')) {
        if (!['GET', 'POST', 'PUT'].includes(req.method)) return json(405, { error: 'Nepodporovaná metoda.' });
        if (req.method !== 'GET') {
          if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return json(403, { error: 'Neplatný původ požadavku.' });
          if (req.headers['content-type'] !== 'application/json') return json(415, { error: 'Vyžadován JSON.' });
        }
        const now = Date.now();
        for (const [key, expiry] of sessions) if (expiry <= now) sessions.delete(key);
        for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key);
        const token = /(?:^|;\s*)fuartet_session=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1];
        const authenticated = sessions.has(token);
        if (url.pathname === '/api/session' && req.method === 'GET') return json(200, { authenticated });
        if (url.pathname !== '/api/login' && !authenticated) return json(401, { error: 'Přihlaste se společným heslem.' });
        let body = {};
        if (req.method !== 'GET') {
          let raw = ''; let size = 0;
          for await (const chunk of req) { size += chunk.length; if (size > 2_000_000) { json(413, { error: 'Příliš velký playlist.' }); return; } raw += chunk; }
          try { body = JSON.parse(raw); } catch { return json(400, { error: 'Neplatná data.' }); }
        }
        if (url.pathname === '/api/login' && req.method === 'POST') {
          const ip = req.socket.remoteAddress;
          const attempt = attempts.get(ip) || { count: 0, until: now + 600_000 };
          if (attempt.count >= 10) return json(429, { error: 'Příliš mnoho pokusů. Zkuste to za 10 minut.' });
          if (typeof body.password !== 'string' || body.password.length > 1024) return json(400, { error: 'Neplatné heslo.' });
          if (!timingSafeEqual(scryptSync(body.password, account.salt, 64), Buffer.from(account.hash, 'hex'))) {
            attempt.count++; attempts.set(ip, attempt); return json(401, { error: 'Heslo nesouhlasí.' });
          }
          attempts.delete(ip);
          const session = randomBytes(32).toString('hex'); sessions.set(session, now + 12 * 3600_000);
          res.setHeader('Set-Cookie', `fuartet_session=${session}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200`);
          return json(200, { authenticated: true });
        }
        if (url.pathname === '/api/logout' && req.method === 'POST') {
          sessions.delete(token); res.setHeader('Set-Cookie', 'fuartet_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'); return json(200, {});
        }
        if (url.pathname === '/api/playlist' && req.method === 'GET') return json(200, state);
        if (url.pathname === '/api/playlist' && req.method === 'PUT') {
          if (!valid(body)) return json(400, { error: 'Zkontrolujte názvy skladeb a tempo (20–400 BPM nebo prázdné).' });
          if (body.revision !== state.revision) return json(409, { error: 'Někdo mezitím uložil novější verzi. Vaše úpravy zůstaly na obrazovce. Před načtením nové verze si je poznamenejte.' });
          const next = { revision: state.revision + 1, title: body.title.trim(), repertoire: body.repertoire, songs: body.songs, defaultRepertoireIds: state.defaultRepertoireIds, updatedAt: new Date().toISOString() };
          writeState(dataFile, next); state = next; return json(200, state);
        }
        return json(404, { error: 'Nenalezeno.' });
      }
      if (url.pathname === '/' || url.pathname === '/playlist') { res.writeHead(302, { Location: '/playlist/' }); return res.end(); }
      const assets = { '/playlist/github-storage.js': ['github-storage.js', 'text/javascript'], '/playlist/': ['index.html', 'text/html'], '/playlist/config.js': ['config.js', 'text/javascript'], '/playlist/app.css': ['app.css', 'text/css'], '/playlist/app.js': ['app.js', 'text/javascript'] };
      const asset = assets[url.pathname];
      if (!asset || req.method !== 'GET') { res.writeHead(404); return res.end('Nenalezeno'); }
      res.writeHead(200, { 'Content-Type': asset[1] + '; charset=utf-8' }); res.end(readFileSync(path.join(root, 'playlist', asset[0])));
    } catch (error) { console.error(error.message); if (!res.headersSent) json(500, { error: 'Uložení se nezdařilo. Úpravy zůstaly na obrazovce; zkuste to znovu.' }); else res.end(); }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    let password = process.env.FUARTET_PLAYLIST_PASSWORD;
    if (!existsSync(path.join(root, '.playlist-local/credentials.json')) && !password) {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      password = await rl.question('Zvolte společné testovací heslo (min. 8 znaků, vstup je viditelný): '); rl.close();
    }
    const server = createPlaylistServer({ password });
    const port = Number(process.env.PORT || 8090), host = process.env.HOST || '127.0.0.1';
    server.listen(port, host, () => console.log(`Playlist: http://${host}:${port}/playlist/\nUkončení: Ctrl+C. Data: .playlist-local (nepublikovat).`));
    server.on('error', error => { console.error(error.message); process.exitCode = 1; });
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
