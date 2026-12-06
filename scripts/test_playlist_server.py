"""Run: python -m unittest discover -s scripts -p test_playlist_server.py"""

import http.client
import errno
import json
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

from importlib.util import module_from_spec, spec_from_file_location

spec = spec_from_file_location('playlist_server', Path(__file__).with_name('playlist-server.py'))
app = module_from_spec(spec)
spec.loader.exec_module(app)


class PortSelectionTests(unittest.TestCase):
    def test_reserved_range_falls_back_to_os_selected_port(self):
        server = object.__new__(app.PlaylistServer)
        server.server_address = ('127.0.0.1', 8090)
        denied = OSError(errno.EACCES, 'Reserved port')
        denied.winerror = 10013
        attempted = []
        def bind():
            attempted.append(server.server_address[1])
            if server.server_address[1]:
                raise denied
        with patch.object(app.ThreadingHTTPServer, 'server_bind', side_effect=bind):
            server.server_bind()
        self.assertEqual(attempted, list(range(8090, 8101)) + [0])

    def test_other_errors_are_not_retried(self):
        server = object.__new__(app.PlaylistServer)
        server.server_address = ('127.0.0.1', 8090)
        with patch.object(app.ThreadingHTTPServer, 'server_bind', side_effect=OSError(errno.EADDRNOTAVAIL, 'Invalid host')) as bind:
            with self.assertRaises(OSError):
                server.server_bind()
        self.assertEqual(bind.call_count, 1)

    def test_ephemeral_port_failure_is_not_retried(self):
        server = object.__new__(app.PlaylistServer)
        server.server_address = ('127.0.0.1', 0)
        with patch.object(app.ThreadingHTTPServer, 'server_bind', side_effect=OSError(errno.EACCES, 'Denied')) as bind:
            with self.assertRaises(OSError):
                server.server_bind()
        self.assertEqual(bind.call_count, 1)


class PlaylistTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='fuartet-playlist-')
        self.directory = Path(self.temporary.name)
        # Fixture produced by the original Node.js server; no Node needed to test.
        account = {'salt': 'a' * 64, 'hash': (
            '82ff1b32a0f989bb1a50823b65aa95ed122df1ae3e9f6883a7d9f5e4f6c6a4303'
            '686c9c27a0f38d8bde642d58062e25d0be49de54f49e4135a8ffcb0b0cc1359')}
        (self.directory / 'credentials.json').write_text(json.dumps(account), encoding='utf-8')
        self.start()

    def start(self):
        self.server = app.PlaylistServer(('127.0.0.1', 0), self.directory)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def stop(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def tearDown(self):
        self.stop()
        self.temporary.cleanup()

    def request(self, route, method='GET', body=None, cookie=None, extra_headers=None):
        connection = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=5)
        headers = {}
        raw = None
        if body is not None:
            raw = json.dumps(body).encode('utf-8')
            headers['Content-Type'] = 'application/json'
        if cookie:
            headers['Cookie'] = cookie
        headers.update(extra_headers or {})
        try:
            connection.request(method, route, raw, headers)
            response = connection.getresponse()
            data = response.read()
            return response.status, dict(response.getheaders()), json.loads(data) if 'application/json' in response.getheader('Content-Type', '') else data
        finally:
            connection.close()

    def login(self):
        status, headers, _ = self.request('/api/login', 'POST', {'password': 'test-only-password'})
        self.assertEqual(status, 200)
        self.assertIn('HttpOnly; SameSite=Strict', headers['Set-Cookie'])
        return headers['Set-Cookie'].split(';')[0]

    def test_shared_state_conflict_restart_and_legacy_credentials(self):
        first, second = self.login(), self.login()
        initial = self.request('/api/playlist', cookie=first)[2]
        self.assertEqual(len(initial['repertoire']), 11)
        self.assertIn("Who's Waiting", [song['name'] for song in initial['repertoire']])
        self.assertTrue(all(song['bpm'] == '' and song['note'] == '' for song in initial['repertoire']))
        track = {'id': 'track-1', 'name': 'Žluťoučká skladba <script>', 'note': 'Začíná basa', 'bpm': 112}
        payload = dict(initial, title='Koncert ve dvoře', repertoire=[track], songs=[dict(track, id='item-1', bpm=116)])
        payload['songs'].extend([
            {'id': 'pause', 'type': 'break', 'name': 'Pauza', 'note': '15 minut', 'bpm': ''},
            {'id': 'encore', 'type': 'encore', 'name': 'Přídavek', 'note': '', 'bpm': ''},
            dict(track, id='encore-song')])
        # Two real request threads must never both save the same revision.
        with ThreadPoolExecutor(max_workers=2) as executor:
            results = list(executor.map(lambda cookie: self.request('/api/playlist', 'PUT', payload, cookie), [first, second]))
        self.assertEqual(sorted(result[0] for result in results), [200, 409])
        saved = next(result[2] for result in results if result[0] == 200)
        self.assertEqual(saved['songs'], payload['songs'])
        self.assertEqual(saved['repertoire'][0]['bpm'], 112)
        self.assertEqual(saved['songs'][0]['bpm'], 116)
        self.assertEqual(self.request('/api/playlist', cookie=second)[2], saved)
        with patch.object(app.os, 'replace', side_effect=OSError('Test disk failure')):
            self.assertEqual(self.request('/api/playlist', 'PUT', saved, first)[0], 500)
        self.assertEqual(self.request('/api/playlist', cookie=first)[2], saved)
        self.stop()
        self.start()
        self.assertEqual(self.request('/api/playlist', cookie=first)[0], 401)
        self.assertEqual(self.request('/api/playlist', cookie=self.login())[2], saved)

    def test_default_migration_preserves_local_edits_and_deletions(self):
        self.stop()
        defaults = json.loads(app.DEFAULT_REPERTOIRE.read_text(encoding='utf-8'))['songs']
        local = {'id': 'local-song', 'name': 'Externet implorer', 'note': 'Přídavek', 'bpm': ''}
        duplicate = dict(defaults[0], id='old-id', name=defaults[0]['name'].lower(), bpm=123, note='Vlastní poznámka')
        legacy = {'revision': 7, 'title': 'Můj koncert', 'repertoire': [duplicate, local], 'songs': [dict(local, id='concert-item')], 'updatedAt': None}
        self.server.data_file.write_text(json.dumps(legacy), encoding='utf-8')
        self.start()
        migrated = self.request('/api/playlist', cookie=self.login())[2]
        self.assertEqual(migrated['revision'], 8)
        self.assertEqual(len(migrated['repertoire']), 12)
        self.assertEqual(migrated['repertoire'][:2], [duplicate, local])
        self.assertEqual(migrated['songs'], legacy['songs'])
        self.assertEqual(migrated['title'], legacy['title'])
        removed_id = defaults[1]['id']
        migrated['repertoire'] = [song for song in migrated['repertoire'] if song['id'] != removed_id]
        migrated['repertoire'][2]['note'] = 'Moje úprava výchozí skladby'
        migrated['defaultRepertoireIds'] = []  # Client cannot clear import history.
        response = self.request('/api/playlist', 'PUT', migrated, self.login())
        self.assertEqual(response[0], 200)
        saved = response[2]
        self.stop()
        self.start()
        self.assertEqual(self.request('/api/playlist', cookie=self.login())[2], saved)
        added = {'id': 'future-default', 'name': 'Další vydaná skladba', 'note': '', 'bpm': ''}
        future = app.merge_default_repertoire(saved, defaults + [added])
        self.assertNotIn(removed_id, [song['id'] for song in future['repertoire']])
        self.assertEqual(future['repertoire'][:-1], saved['repertoire'])
        self.assertEqual(future['repertoire'][-1], added)
        self.assertEqual(app.merge_default_repertoire(future, defaults + [added]), future)

    def test_access_validation_and_logout(self):
        self.assertEqual(self.request('/api/playlist')[0], 401)
        for route in ['/.playlist-local/credentials.json', '/.playlist-local/playlist.json', '/scripts/playlist-server.py', '/playlist/../.playlist-local/credentials.json']:
            self.assertEqual(self.request(route)[0], 404)
        self.assertEqual(self.request('/playlist/')[0], 200)
        self.assertEqual(self.request('/api/login', 'POST', {'password': 'wrong'})[0], 401)
        cookie = self.login()
        initial = self.request('/api/playlist', cookie=cookie)[2]
        self.assertEqual(self.request('/api/playlist', 'PUT', initial, cookie, {'Origin': 'https://foreign.example'})[0], 403)
        self.assertEqual(self.request('/api/playlist', 'PUT', initial, cookie, {'Content-Type': 'text/plain'})[0], 415)
        self.assertEqual(self.request('/api/playlist', 'PUT', dict(initial, title='  '), cookie)[0], 400)
        for bpm in [True, 999, 20.5, None]:
            invalid = dict(initial, songs=[{'id': 'a', 'name': 'Song', 'note': '', 'bpm': bpm}])
            self.assertEqual(self.request('/api/playlist', 'PUT', invalid, cookie)[0], 400)
        marker = {'id': 'pause', 'type': 'break', 'name': 'Pauza', 'note': '', 'bpm': ''}
        for invalid in [dict(initial, repertoire=[marker]),
                        dict(initial, songs=[dict(marker, bpm=120)]),
                        dict(initial, songs=[dict(marker, type='unknown')]),
                        dict(initial, songs=[dict(marker, type='encore'), dict(marker, id='second', type='encore')])]:
            self.assertEqual(self.request('/api/playlist', 'PUT', invalid, cookie)[0], 400)
        self.assertEqual(self.request('/api/logout', 'POST', {}, cookie)[0], 200)
        self.assertEqual(self.request('/api/playlist', cookie=cookie)[0], 401)

    def test_failed_login_limit_and_new_password(self):
        for _ in range(10):
            self.assertEqual(self.request('/api/login', 'POST', {'password': 'wrong'})[0], 401)
        self.assertEqual(self.request('/api/login', 'POST', {'password': 'test-only-password'})[0], 429)
        with tempfile.TemporaryDirectory(prefix='fuartet-new-') as directory:
            with self.assertRaises(ValueError):
                app.PlaylistServer(('127.0.0.1', 0), directory, 'short')
            server = app.PlaylistServer(('127.0.0.1', 0), directory, 'new-password')
            try:
                self.assertEqual(app.password_hash('new-password', server.account['salt']), server.account['hash'])
            finally:
                server.server_close()


if __name__ == '__main__':
    unittest.main()
