#!/usr/bin/env python3
"""Static preview server for the COG-AI app with no-store caching.

The workspace preview (and the user's browser) caches aggressively with
python3 -m http.server (Last-Modified only), which made the app appear
"unchanged" after edits. This variant sends explicit no-store headers so
every load is fresh. Bound to 0.0.0.0:8200 for the sandbox preview.

Also serves /api/state — a tiny server-side snapshot store used as the LAST
persistence tier when the browser/iframe blocks localStorage entirely
(e.g. the sandboxed embedded preview). The app writes a JSON backup payload
(PUT) and re-reads it (GET) on boot, so settings and corpus survive page
closes even with zero browser storage. Not a secret vault — it stores only
the same data already visible in the UI, in this workspace.

And /api/gh — an OPT-IN store for the user's GitHub token, used only when
they tick "Remember token on this machine" in the Skill Engine panel.
Kept in a SEPARATE file (.cog-gh.json), never inside the corpus snapshot
or any backup export. The user pays the disk-secret price knowingly.
"""
import json, os, re, tempfile
import http.server, socketserver

PORT = 8200
DIRECTORY = '/home/user'
STATE_FILE = os.path.join(DIRECTORY, '.cog-state.json')
GH_FILE = os.path.join(DIRECTORY, '.cog-gh.json')
GH_TOKEN_RE = re.compile(r'^[A-Za-z0-9_\-]{10,400}$')
MAX_BYTES = 1_500_000  # 1.5 MB — a full backup export is typically < 300 KB

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

    # ---------- /api/state (server-side persistence tier) ----------
    def _cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, PUT, DELETE, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')

    def _send_json(self, code, obj):
        body = json.dumps(obj).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self._cors()
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        if self.path.split('?', 1)[0] in ('/api/state', '/api/gh'):
            self.send_response(204)
            self._cors()
            self.end_headers()
        else:
            self.send_response(404)
            self.end_headers()

    def do_GET(self):
        p = self.path.split('?', 1)[0]
        if p == '/api/gh':
            try:
                with open(GH_FILE, 'r', encoding='utf-8') as f:
                    token = json.load(f).get('token', '')
            except (OSError, ValueError):
                return self._send_json(404, {'ok': False, 'error': 'no saved token'})
            return self._send_json(200, {'ok': True, 'token': token})
        if p == '/api/state':
            try:
                with open(STATE_FILE, 'rb') as f:
                    data = f.read()
            except OSError:
                return self._send_json(404, {'ok': False, 'error': 'no snapshot yet'})
            self.send_response(200)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(data)))
            self._cors()
            self.end_headers()
            self.wfile.write(data)
            return
        return super().do_GET()

    def do_PUT(self):
        p = self.path.split('?', 1)[0]
        try:
            length = int(self.headers.get('Content-Length') or 0)
        except ValueError:
            length = 0
        if p == '/api/gh':
            if length <= 0 or length > 4096:
                return self._send_json(413, {'ok': False, 'error': 'bad Content-Length'})
            try:
                payload = json.loads(self.rfile.read(length))
                token = str((payload or {}).get('token', '')).strip()
                if not GH_TOKEN_RE.match(token):
                    raise ValueError('token must be 10-400 chars of [A-Za-z0-9_-]')
            except Exception as e:
                return self._send_json(400, {'ok': False, 'error': 'invalid token: ' + str(e)[:100]})
            tmp = GH_FILE + '.tmp'
            with open(tmp, 'w', encoding='utf-8') as f:
                json.dump({'token': token}, f)
            os.chmod(tmp, 0o600)
            os.replace(tmp, GH_FILE)
            return self._send_json(200, {'ok': True})
        if p != '/api/state':
            return self._send_json(404, {'ok': False, 'error': 'unknown route'})
        try:
            length = int(self.headers.get('Content-Length') or 0)
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_BYTES:
            return self._send_json(413, {'ok': False, 'error': 'bad Content-Length'})
        try:
            raw = self.rfile.read(length)
            payload = json.loads(raw)
            if not isinstance(payload, dict) or 'state' not in payload or 'v' not in payload:
                raise ValueError('expected a backup payload with v and state')
        except Exception as e:
            return self._send_json(400, {'ok': False, 'error': 'invalid payload: ' + str(e)[:120]})
        tmp = STATE_FILE + '.tmp'
        with open(tmp, 'wb') as f:
            f.write(raw)
        os.replace(tmp, STATE_FILE)   # atomic — never a half-written snapshot
        return self._send_json(200, {'ok': True, 'bytes': len(raw), 'saved': os.path.basename(STATE_FILE)})

    def do_DELETE(self):
        p = self.path.split('?', 1)[0]
        if p != '/api/gh':
            return self._send_json(404, {'ok': False, 'error': 'unknown route'})
        try:
            os.remove(GH_FILE)
        except OSError:
            pass
        return self._send_json(200, {'ok': True})

class Server(socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True

if __name__ == '__main__':
    with Server(('0.0.0.0', PORT), Handler) as httpd:
        print(f'COG-AI preview serving /home/user on 0.0.0.0:{PORT} (no-store, /api/state + /api/gh enabled)', flush=True)
        httpd.serve_forever()
