"""A small web server for this folder. It answers only this computer, and sends nothing anywhere."""
import functools, http.server, os, sys, webbrowser
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.json': 'application/json'}
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache'); super().end_headers()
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
