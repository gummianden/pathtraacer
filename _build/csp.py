"""Writes the security policy into index.html. Run it after changing a script that sits inside that file: python3 server/update-csp.py
The policy lets the page load only its own files, so a mistake elsewhere cannot send anything out or bring foreign code in."""
import base64, hashlib, os, re, sys
def policy(html, connect=(), extra=''):
    own = [m[1] for m in re.finditer(r'<script(?![^>]*\ssrc=)(?![^>]*ld\+json)[^>]*>(.*?)</script>', html, re.S)]
    hashes = ' '.join("'sha256-" + base64.b64encode(hashlib.sha256(s.encode()).digest()).decode() + "'" for s in own)
    return f"default-src 'self'; script-src 'self' {hashes + ' ' if hashes else ''}{extra}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' data: blob:{''.join(' ' + c for c in connect)}; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'".replace(' ;', ';')
def apply(path, connect=(), extra=''):
    s = open(path, encoding='utf8', newline='').read(); s = re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>\r?\n', '', s)
    s, n = re.subn(r'(<meta charset="utf-8">\r?\n)', lambda m: m[1] + f'<meta http-equiv="Content-Security-Policy" content="{policy(s, connect, extra)}">\n', s, count=1); assert n == 1, path
    open(path, 'w', encoding='utf8', newline='').write(s)
if __name__ == '__main__': apply(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'index.html'), extra="'wasm-unsafe-eval'")
