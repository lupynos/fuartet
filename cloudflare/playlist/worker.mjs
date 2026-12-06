import defaults from '../../playlist/default-repertoire.json' with { type: 'json' };

const ORIGINS = new Set(['https://fuartet.cz', 'https://www.fuartet.cz']);
const encoder = new TextEncoder();
const SESSION_SECONDS = 43200;
const conflict = 'Někdo mezitím uložil novější verzi. Vaše úpravy zůstaly na obrazovce. Před načtením nové verze si je poznamenejte.';
const emptyState = () => ({ revision: 0, title: 'Náš příští koncert', repertoire: [], songs: [], defaultRepertoireIds: [], updatedAt: null });

export function validState(data) {
  const text = (value, max) => typeof value === 'string' && value.length <= max;
  const song = value => value && text(value.id, 100) && value.id.length && text(value.name, 200) && value.name.trim() && text(value.note, 1000) && (value.bpm === '' || Number.isInteger(value.bpm) && value.bpm >= 20 && value.bpm <= 400);
  const track = value => song(value) && (value.type === undefined || value.type === 'song');
  const item = value => track(value) || song(value) && ['break', 'encore'].includes(value.type) && value.bpm === '';
  return data && Number.isSafeInteger(data.revision) && data.revision >= 0 && text(data.title, 200) && data.title.trim() && ['repertoire', 'songs'].every(key => Array.isArray(data[key]) && data[key].length <= (key === 'songs' ? 300 : 1000) && data[key].every(key === 'songs' ? item : track) && new Set(data[key].map(s => s.id)).size === data[key].length) && data.songs.filter(s => s.type === 'encore').length <= 1;
}

function mergeDefaults(state) {
  const result = structuredClone(state);
  const imported = new Set(result.defaultRepertoireIds || []);
  const normalize = name => name.trim().replace(/\s+/g, ' ').toLowerCase();
  const ids = new Set(result.repertoire.map(song => song.id));
  const names = new Set(result.repertoire.map(song => normalize(song.name)));
  for (const song of defaults.songs) {
    if (imported.has(song.id)) continue;
    if (!ids.has(song.id) && !names.has(normalize(song.name))) {
      result.repertoire.push(structuredClone(song)); ids.add(song.id); names.add(normalize(song.name));
    }
    imported.add(song.id);
  }
  result.defaultRepertoireIds = [...imported];
  return result;
}

export async function initialize(db) {
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS playlist_state (id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL, data TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS playlist_sessions (token_hash TEXT PRIMARY KEY, expires INTEGER NOT NULL, auth_key TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS playlist_attempts (ip_hash TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL)'),
    db.prepare('INSERT OR IGNORE INTO playlist_state (id, revision, data) VALUES (1, 0, ?)').bind(JSON.stringify(emptyState())),
  ]);
}

async function readState(db) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await db.prepare('SELECT revision, data FROM playlist_state WHERE id = 1').first();
    const state = JSON.parse(row.data);
    state.revision = row.revision;
    const merged = mergeDefaults(state);
    if (JSON.stringify(state) === JSON.stringify(merged)) return state;
    merged.revision++; merged.updatedAt = new Date().toISOString();
    const result = await db.prepare('UPDATE playlist_state SET revision = ?, data = ? WHERE id = 1 AND revision = ?').bind(merged.revision, JSON.stringify(merged), state.revision).run();
    if (result.meta.changes === 1) return merged;
  }
  throw new Error('Concurrent default import');
}

const hash = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))), byte => byte.toString(16).padStart(2, '0')).join('');
const sameHash = (a, b) => { let difference = a.length ^ b.length; for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i); return difference === 0; };
async function readBody(request) {
  if (Number(request.headers.get('Content-Length')) > 2_000_000) throw Object.assign(new Error('Příliš velký playlist.'), { status: 413 });
  const reader = request.body?.getReader();
  if (!reader) throw Object.assign(new Error('Neplatná data.'), { status: 400 });
  const chunks = []; let size = 0;
  while (true) {
    const { value, done } = await reader.read(); if (done) break;
    size += value.byteLength;
    if (size > 2_000_000) { await reader.cancel(); throw Object.assign(new Error('Příliš velký playlist.'), { status: 413 }); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { const body = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes)); if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error(); return body; }
  catch { throw Object.assign(new Error('Neplatná data.'), { status: 400 }); }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const allowed = !origin || ORIGINS.has(origin) || origin === url.origin;
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Vary': 'Origin' };
    if (origin && allowed) headers['Access-Control-Allow-Origin'] = origin;
    const reply = (status, value) => new Response(JSON.stringify(value), { status, headers });
    const error = (status, text) => reply(status, { error: text });
    if (!allowed) return error(403, 'Neplatný původ požadavku.');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '600' } });
    if (!['/api/session', '/api/login', '/api/logout', '/api/playlist'].includes(url.pathname)) return error(404, 'Nenalezeno.');
    if (!env.DB) return error(503, 'Sdílené úložiště playlistu zatím není připojené.');
    if (!env.PLAYLIST_PASSWORD) return error(503, 'Přihlášení zatím nemá nastavené heslo.');
    if (env.PLAYLIST_PASSWORD.length < 12) return error(503, 'Nastavené heslo pro přihlášení musí mít alespoň 12 znaků.');
    if (!['GET', 'POST', 'PUT'].includes(request.method)) return error(405, 'Nepodporovaná metoda.');
    if (request.method !== 'GET' && request.headers.get('Content-Type') !== 'application/json') return error(415, 'Vyžadován JSON.');
    try {
      await initialize(env.DB);
      const now = Math.floor(Date.now() / 1000);
      const authKey = await hash(env.PLAYLIST_PASSWORD);
      const token = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('Authorization') || '')?.[1];
      const tokenHash = token ? await hash(token) : null;
      const session = tokenHash ? await env.DB.prepare('SELECT expires, auth_key FROM playlist_sessions WHERE token_hash = ?').bind(tokenHash).first() : null;
      const authenticated = Boolean(session && session.expires > now && session.auth_key === authKey);
      if (url.pathname === '/api/session' && request.method === 'GET') return reply(200, { authenticated });
      if (url.pathname !== '/api/login' && !authenticated) return error(401, 'Přihlaste se společným heslem.');
      const body = request.method === 'GET' ? {} : await readBody(request);
      if (url.pathname === '/api/login' && request.method === 'POST') {
        const password = body.password;
        if (typeof password !== 'string' || password.length > 1024) return error(400, 'Neplatné heslo.');
        const ipHash = await hash(authKey + ':' + (request.headers.get('CF-Connecting-IP') || 'unknown'));
        const attempt = await env.DB.prepare('INSERT INTO playlist_attempts (ip_hash, count, expires) VALUES (?, 1, ?) ON CONFLICT(ip_hash) DO UPDATE SET count = CASE WHEN expires <= ? THEN 1 ELSE count + 1 END, expires = CASE WHEN expires <= ? THEN excluded.expires ELSE expires END RETURNING count').bind(ipHash, now + 600, now, now).first();
        if (attempt.count > 10) return error(429, 'Příliš mnoho pokusů. Zkuste to za 10 minut.');
        // The password itself is an encrypted Cloudflare secret, never a public hash.
        if (!sameHash(await hash(password), authKey)) return error(401, 'Heslo nesouhlasí.');
        const newToken = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
        await env.DB.batch([
          env.DB.prepare('DELETE FROM playlist_attempts WHERE ip_hash = ? OR expires <= ?').bind(ipHash, now),
          env.DB.prepare('DELETE FROM playlist_sessions WHERE expires <= ?').bind(now),
          env.DB.prepare('INSERT INTO playlist_sessions (token_hash, expires, auth_key) VALUES (?, ?, ?)').bind(await hash(newToken), now + SESSION_SECONDS, authKey),
        ]);
        return reply(200, { authenticated: true, token: newToken });
      }
      if (url.pathname === '/api/logout' && request.method === 'POST') {
        await env.DB.prepare('DELETE FROM playlist_sessions WHERE token_hash = ?').bind(tokenHash).run();
        return reply(200, {});
      }
      if (url.pathname === '/api/playlist' && request.method === 'GET') return reply(200, await readState(env.DB));
      if (url.pathname === '/api/playlist' && request.method === 'PUT') {
        if (!validState(body)) return error(400, 'Zkontrolujte názvy skladeb a tempo (20–400 BPM nebo prázdné).');
        const current = await readState(env.DB);
        if (body.revision !== current.revision) return error(409, conflict);
        const clean = song => ({ id: song.id, name: song.name.trim(), note: song.note, bpm: song.bpm, ...(song.type ? { type: song.type } : {}), ...(typeof song.sourceId === 'string' ? { sourceId: song.sourceId.slice(0, 100) } : {}) });
        const next = { revision: current.revision + 1, title: body.title.trim(), repertoire: body.repertoire.map(clean), songs: body.songs.map(clean), defaultRepertoireIds: current.defaultRepertoireIds, updatedAt: new Date().toISOString() };
        const result = await env.DB.prepare('UPDATE playlist_state SET revision = ?, data = ? WHERE id = 1 AND revision = ?').bind(next.revision, JSON.stringify(next), current.revision).run();
        return result.meta.changes === 1 ? reply(200, next) : error(409, conflict);
      }
      return error(405, 'Nepodporovaná metoda.');
    } catch (failure) {
      if (failure.status) return error(failure.status, failure.message);
      console.error('Playlist request failed:', failure.message);
      return error(500, 'Požadavek se nezdařil. Úpravy zůstaly na obrazovce; zkuste to znovu.');
    }
  },
};
