"""A small web server for this folder. It answers only this computer, and sends nothing anywhere."""
import functools, http.server, os, re, sys, urllib.parse, webbrowser
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.json': 'application/json'}
    def send_head(self):
        # other names for this computer are refused, so a web page cannot reach the studio through its own address
        if not re.fullmatch(r'(localhost|127\.0\.0\.1)(:\d+)?', self.headers.get('Host', ''), re.I): return self.send_error(403)
        path = urllib.parse.unquote(self.path.split('?')[0].split('#')[0])
        if '\0' in path or any(p.startswith('.') for p in path.replace('\\', '/').split('/')): return self.send_error(404)
        return super().send_head()
    def list_directory(self, path): return self.send_error(404)
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache'); self.send_header('X-Content-Type-Options', 'nosniff'); self.send_header('X-Frame-Options', 'DENY'); super().end_headers()
    def log_message(self, *a): pass
for port in range(8420, 8430):
    try: srv = http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(H, directory=root)); break
    except OSError: srv = None
if srv is None: sys.exit('Ports 8420 to 8429 are all in use. Close another copy of the studio and try again.')
url = f'http://localhost:{port}/'
print(f'The studio is running at {url}\nPress Ctrl+C to stop.', flush=True)
if '--no-browser' not in sys.argv: webbrowser.open(url)
try: srv.serve_forever()
except KeyboardInterrupt: pass
