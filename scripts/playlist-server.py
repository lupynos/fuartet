"""Local shared playlist server. Python standard library only; no pip or Node.js."""

import argparse
import copy
import errno
import getpass
import hashlib
import hmac
import json
import os
import secrets
import threading
import time
from datetime import datetime, timezone
from http.cookies import SimpleCookie, CookieError
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DIRECTORY = ROOT / '.playlist-local'
DEFAULT_REPERTOIRE = ROOT / 'playlist' / 'default-repertoire.json'
CSP = ("default-src 'self'; script-src 'self'; style-src 'self'; "
       "img-src 'self'; connect-src 'self'; frame-ancestors 'none'; "
       "base-uri 'none'; form-action 'self'")


def password_hash(password, salt):
    # Node's original scryptSync(password, salt, 64) uses these same parameters.
    # The hex salt is passed as UTF-8 text in both implementations.
    return hashlib.scrypt(password.encode('utf-8'), salt=salt.encode('utf-8'),
                          n=16384, r=8, p=1, dklen=64).hex()


def valid_state(data):
    def text(value, maximum):
        return isinstance(value, str) and len(value) <= maximum

    def song(value):
        if not isinstance(value, dict):
            return False
        bpm = value.get('bpm')
        return (text(value.get('id'), 100) and bool(value['id'])
                and text(value.get('name'), 200) and bool(value['name'].strip())
                and text(value.get('note'), 1000)
                and (bpm == '' or type(bpm) is int and 20 <= bpm <= 400))

    if not isinstance(data, dict) or type(data.get('revision')) is not int:
        return False
    if not text(data.get('title'), 200) or not data['title'].strip():
        return False
    for key, limit in [('repertoire', 1000), ('songs', 300)]:
        items = data.get(key)
        if not isinstance(items, list) or len(items) > limit or not all(map(song, items)):
            return False
        if len({item['id'] for item in items}) != len(items):
            return False
        for item in items:
            kind = item.get('type', 'song')
            if kind not in ('song', 'break', 'encore'):
                return False
            if kind != 'song' and (key == 'repertoire' or item['bpm'] != ''):
                return False
    if sum(item.get('type') == 'encore' for item in data['songs']) > 1:
        return False
    return True


def merge_default_repertoire(state, defaults):
    """Import each stable default ID once, preserving edits, deletions and setlist."""
    result = copy.deepcopy(state)
    imported = list(result.get('defaultRepertoireIds', []))
    known = set(imported)
    ids = {song['id'] for song in result['repertoire']}
    names = {' '.join(song['name'].split()).lower() for song in result['repertoire']}
    for song in defaults:
        if song['id'] in known:
            continue
        name = ' '.join(song['name'].split()).lower()
        if song['id'] not in ids and name not in names:
            result['repertoire'].append(copy.deepcopy(song))
            ids.add(song['id'])
            names.add(name)
        imported.append(song['id'])
        known.add(song['id'])
    result['defaultRepertoireIds'] = imported
    return result


def write_state(filename, state):
    temporary = filename.with_suffix('.json.tmp')
    with temporary.open('w', encoding='utf-8') as output:
        json.dump(state, output, ensure_ascii=False, indent=2, allow_nan=False)
        output.flush()
        os.fsync(output.fileno())
    os.replace(temporary, filename)


class PlaylistServer(ThreadingHTTPServer):
    daemon_threads = True

    def server_bind(self):
        host, start_port = self.server_address
        # Windows may reserve a range of ports (10013), even if none is in use.
        ports = list(range(start_port, min(start_port + 11, 65536))) + [0] if start_port else [0]
        for port in ports:
            self.server_address = (host, port)
            try:
                return super().server_bind()
            except OSError as error:
                retryable = error.errno in (errno.EADDRINUSE, errno.EACCES, errno.EPERM)
                retryable = retryable or getattr(error, 'winerror', None) in (10048, 10013)
                if not retryable or port == 0:
                    raise

    def __init__(self, address, directory=DEFAULT_DIRECTORY, password=None):
        self.directory = Path(directory)
        self.directory.mkdir(parents=True, exist_ok=True)
        credential_file = self.directory / 'credentials.json'
        if not credential_file.exists():
            if not password or len(password) < 8:
                raise ValueError('První heslo musí mít alespoň 8 znaků.')
            salt = secrets.token_hex(32)
            account = {'salt': salt, 'hash': password_hash(password, salt)}
            with credential_file.open('x', encoding='utf-8') as output:
                json.dump(account, output)
        self.account = json.loads(credential_file.read_text(encoding='utf-8'))
        self.data_file = self.directory / 'playlist.json'
        self.state = (json.loads(self.data_file.read_text(encoding='utf-8'))
                      if self.data_file.exists() else {
                          'revision': 0, 'title': 'Náš příští koncert',
                          'repertoire': [], 'songs': [], 'updatedAt': None})
        defaults = json.loads(DEFAULT_REPERTOIRE.read_text(encoding='utf-8'))['songs']
        if not valid_state({'revision': 0, 'title': 'Repertoár', 'repertoire': defaults, 'songs': []}):
            raise ValueError('Výchozí repertoár obsahuje neplatné skladby.')
        merged = merge_default_repertoire(self.state, defaults)
        if merged != self.state:
            if self.data_file.exists():
                merged['revision'] += 1
                merged['updatedAt'] = datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
            write_state(self.data_file, merged)
            self.state = merged
        self.sessions = {}
        self.attempts = {}
        self.lock = threading.Lock()
        super().__init__(address, PlaylistHandler)


class PlaylistHandler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(15)

    def reply(self, code, body, content_type='application/json', headers=None):
        if content_type == 'application/json':
            body = json.dumps(body, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', content_type + '; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'same-origin')
        self.send_header('Content-Security-Policy', CSP)
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def error(self, code, text):
        self.reply(code, {'error': text})

    def dispatch(self):
        try:
            route = urlsplit(self.path).path
            if route.startswith('/api/'):
                if self.command not in ('GET', 'POST', 'PUT'):
                    return self.error(405, 'Nepodporovaná metoda.')
                body = {}
                if self.command != 'GET':
                    try:
                        length = int(self.headers.get('Content-Length', '-1'))
                    except ValueError:
                        return self.error(400, 'Neplatná délka požadavku.')
                    if self.headers.get('Transfer-Encoding') or length < 0:
                        return self.error(400, 'Neplatná délka požadavku.')
                    if length > 2_000_000:
                        return self.error(413, 'Příliš velký playlist.')
                    # Consume the bounded body before rejecting it. Closing with unread
                    # request bytes can reset the socket on Windows and lose the reply.
                    raw = self.rfile.read(length)
                    origin = self.headers.get('Origin')
                    if origin and origin != 'http://' + self.headers.get('Host', ''):
                        return self.error(403, 'Neplatný původ požadavku.')
                    if self.headers.get('Content-Type') != 'application/json':
                        return self.error(415, 'Vyžadován JSON.')
                    try:
                        body = json.loads(raw.decode('utf-8'))
                        if not isinstance(body, dict):
                            return self.error(400, 'Neplatná data.')
                    except (ValueError, UnicodeError):
                        return self.error(400, 'Neplatná data.')
                # Revision check and atomic file replacement form one operation.
                # Auth/session state is protected by the same lock across threads.
                with self.server.lock:
                    return self.api(route, body)
            if route in ('/', '/playlist') and self.command == 'GET':
                return self.reply(302, b'', 'text/plain', {'Location': '/playlist/'})
            assets = {'/playlist/': ('index.html', 'text/html'),
                      '/playlist/config.js': ('config.js', 'text/javascript'),
                      '/playlist/github-storage.js': ('github-storage.js', 'text/javascript'),
                      '/playlist/app.css': ('app.css', 'text/css'),
                      '/playlist/app.js': ('app.js', 'text/javascript')}
            if self.command != 'GET' or route not in assets:
                return self.error(404, 'Nenalezeno.')
            filename, content_type = assets[route]
            self.reply(200, (ROOT / 'playlist' / filename).read_bytes(), content_type)
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            pass
        except Exception as error:
            self.log_error('%s', error)
            self.error(500, 'Uložení se nezdařilo. Úpravy zůstaly na obrazovce; zkuste to znovu.')

    def api(self, route, body):
        server = self.server
        now = time.monotonic()
        server.sessions = {key: expiry for key, expiry in server.sessions.items() if expiry > now}
        server.attempts = {key: value for key, value in server.attempts.items() if value['until'] > now}
        cookies = SimpleCookie()
        try:
            cookies.load(self.headers.get('Cookie', ''))
        except CookieError:
            pass
        token = cookies['fuartet_session'].value if 'fuartet_session' in cookies else ''
        authenticated = token in server.sessions
        if route == '/api/session' and self.command == 'GET':
            return self.reply(200, {'authenticated': authenticated})
        if route != '/api/login' and not authenticated:
            return self.error(401, 'Přihlaste se společným heslem.')
        if route == '/api/login' and self.command == 'POST':
            ip = self.client_address[0]
            attempt = server.attempts.get(ip, {'count': 0, 'until': now + 600})
            if attempt['count'] >= 10:
                return self.error(429, 'Příliš mnoho pokusů. Zkuste to za 10 minut.')
            password = body.get('password')
            if not isinstance(password, str) or len(password) > 1024:
                return self.error(400, 'Neplatné heslo.')
            if not hmac.compare_digest(password_hash(password, server.account['salt']), server.account['hash']):
                attempt['count'] += 1
                server.attempts[ip] = attempt
                return self.error(401, 'Heslo nesouhlasí.')
            server.attempts.pop(ip, None)
            token = secrets.token_hex(32)
            server.sessions[token] = now + 43200
            cookie = 'fuartet_session={}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200'.format(token)
            return self.reply(200, {'authenticated': True}, headers={'Set-Cookie': cookie})
        if route == '/api/logout' and self.command == 'POST':
            server.sessions.pop(token, None)
            return self.reply(200, {}, headers={'Set-Cookie': 'fuartet_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'})
        if route == '/api/playlist' and self.command == 'GET':
            return self.reply(200, server.state)
        if route == '/api/playlist' and self.command == 'PUT':
            if not valid_state(body):
                return self.error(400, 'Zkontrolujte názvy skladeb a tempo (20–400 BPM nebo prázdné).')
            if body['revision'] != server.state['revision']:
                return self.error(409, 'Někdo mezitím uložil novější verzi. Vaše úpravy zůstaly na obrazovce. Před načtením nové verze si je poznamenejte.')
            next_state = {key: body[key] for key in ('title', 'repertoire', 'songs')}
            # The client cannot reset import history and resurrect deleted defaults.
            next_state['defaultRepertoireIds'] = server.state['defaultRepertoireIds']
            next_state['title'] = next_state['title'].strip()
            next_state['revision'] = server.state['revision'] + 1
            next_state['updatedAt'] = datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
            write_state(server.data_file, next_state)
            server.state = next_state
            return self.reply(200, server.state)
        self.error(404, 'Nenalezeno.')

    do_GET = dispatch
    do_POST = dispatch
    do_PUT = dispatch
    do_DELETE = dispatch
    do_PATCH = dispatch
    do_OPTIONS = dispatch


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--host', default=os.environ.get('HOST', '127.0.0.1'))
    parser.add_argument('--port', type=int, default=os.environ.get('PORT', '8090'))
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error('Port musí být mezi 1 a 65535.')
    try:
        password = os.environ.get('FUARTET_PLAYLIST_PASSWORD')
        if not (DEFAULT_DIRECTORY / 'credentials.json').exists() and not password:
            password = getpass.getpass('Zvolte společné testovací heslo (min. 8 znaků): ')
        server = PlaylistServer((args.host, args.port), password=password)
    except (OSError, ValueError) as error:
        parser.exit(1, 'Server nelze spustit: {}\n'.format(error))
    if server.server_port != args.port:
        print('Port {} není dostupný; používám {}.'.format(args.port, server.server_port), flush=True)
    print('Playlist: http://127.0.0.1:{}/playlist/'.format(server.server_port), flush=True)
    if args.host == '0.0.0.0':
        print('Pro telefon použijte místní IPv4 adresu tohoto počítače (ipconfig).', flush=True)
    print('Ukončení: Ctrl+C. Data: .playlist-local (nepublikovat).', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
