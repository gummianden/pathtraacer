"""Reads the visitor counter, adds the new visits to visits.csv and draws the charts in this folder.
The counter is a GitHub release called "visits": count.js on the website fetches one-byte files from it, and GitHub counts the downloads.
Runs by itself from .github/workflows/visits.yml."""
import csv, datetime as dt, html, json, os, time, urllib.error, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); CSV = os.path.join(HERE, 'visits.csv')
HEAD = ['date', 'type', 'name', 'visits']; INK, SOFT, GRID, BAR = '#1f1a17', '#6b625c', '#e7e1dc', '#c2410c'
FONT = 'font-family="Segoe UI,Helvetica,Arial,sans-serif"'

REPO = os.environ.get('GITHUB_REPOSITORY', 'gummianden/pathtraacer'); API = 'https://api.github.com/repos/' + REPO; STATE = os.path.join(HERE, 'counters.json')
SOURCES = {'google': 'Google', 'bing': 'Bing', 'duckduckgo': 'DuckDuckGo', 'chatgpt': 'ChatGPT', 'perplexity': 'Perplexity', 'claude': 'Claude', 'gemini': 'Gemini', 'copilot': 'Copilot', 'github': 'GitHub', 'reddit': 'Reddit', 'youtube': 'YouTube', 'facebook': 'Facebook', 'instagram': 'Instagram', 'linkedin': 'LinkedIn', 'x': 'X', 'hackernews': 'Hacker News', 'discord': 'Discord', 'printables': 'Printables', 'makerworld': 'MakerWorld', 'thingiverse': 'Thingiverse', 'alternativeto': 'AlternativeTo', 'direct': 'Direct or unknown', 'other': 'Other sites'}
PAGES = {'home': 'Front page', 'studio': 'Studio (the program)', 'guides': 'Guides', 'guides-render-stl-3mf-product-photos': 'Guide: STL and 3MF', 'guides-free-keyshot-alternative': 'Guide: KeyShot alternative', 'guides-product-lighting-setups': 'Guide: lighting setups', 'guides-path-tracing-in-the-browser': 'Guide: path tracing', 'da': 'Front page, Danish', 'da-guides': 'Guides, Danish', 'da-guides-lav-stl-3mf-til-produktbillede': 'Guide: STL and 3MF, Danish', 'da-guides-gratis-alternativ-til-keyshot': 'Guide: KeyShot, Danish', 'da-guides-lysopsaetninger-til-produktfoto': 'Guide: lighting, Danish', 'da-guides-path-tracing-i-browseren': 'Guide: path tracing, Danish'}
COUNTRIES = {**json.load(open(os.path.join(HERE, 'countries.json'), encoding='utf8')), 'unknown': 'Unknown'}
NAMES = {'visit': ('total', 'all pages'), **{'country-' + k: ('country', v) for k, v in COUNTRIES.items()}, **{'source-' + k: ('source', v) for k, v in SOURCES.items()}, **{'page-' + k: ('page', v) for k, v in PAGES.items()}}
NOTE = 'These tiny files are the visitor counter for the website. Each visit fetches a few of them, and GitHub counts how often each one is fetched. There is nothing here to download. The results are in the stats folder.'

def api(url, data=None, kind='application/json', method=None):
    r = urllib.request.Request(url, data, {'Authorization': 'Bearer ' + os.environ['GITHUB_TOKEN'], 'Accept': 'application/vnd.github+json', 'Content-Type': kind}, method=method)
    with urllib.request.urlopen(r, timeout=30) as f: return json.load(f)

def counters():
    """Reads all counters. The first run creates the release and the files."""
    try: rel = api(API + '/releases/tags/visits')
    except urllib.error.HTTPError as e:
        if e.code != 404: raise
        rel = api(API + '/releases', json.dumps({'tag_name': 'visits', 'name': 'Visitor counter', 'body': NOTE, 'prerelease': True, 'make_latest': 'false'}).encode())
    have, page = {}, 1
    while True:
        a = api(f"{API}/releases/{rel['id']}/assets?per_page=100&page={page}"); have.update({x['name'][:-4]: x['download_count'] for x in a}); page += 1
        if len(a) < 100: break
    for n in NAMES:
        if n not in have: api(f"https://uploads.github.com/repos/{REPO}/releases/{rel['id']}/assets?name={n}.txt", b'.', 'text/plain'); have[n] = 0; time.sleep(.8)
    return have

def svg(w, h, title, sub, body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-label="{html.escape(title)}"><rect width="{w}" height="{h}" rx="12" fill="#fff"/><text x="24" y="36" {FONT} font-size="17" font-weight="600" fill="{INK}">{html.escape(title)}</text><text x="24" y="58" {FONT} font-size="13" fill="{SOFT}">{html.escape(sub)}</text>{body}</svg>\n'

def tx(x, y, s, a='start', c=SOFT, z=12): return f'<text x="{x:.1f}" y="{y:.1f}" text-anchor="{a}" {FONT} font-size="{z}" fill="{c}">{html.escape(str(s))}</text>'

def top(n):
    for m in (4, 8, 12, 20, 40, 80, 100, 200, 400, 800, 1000):
        if n <= m: return m
    k = 10 ** (len(str(n)) - 1); return next(k * f for f in (2, 4, 8, 10, 20) if n <= k * f)

def columns(days, vals):
    W, H, L, T, BOT = 860, 300, 56, 82, 262; m = top(max(vals or [0])); step = (W - L - 24) / max(1, len(days)); bw = min(24, step - 2); b = ''
    for i in range(5): y = BOT - (BOT - T) * i / 4; b += f'<path d="M{L} {y}H{W - 24}" stroke="{GRID}"/>' + tx(L - 10, y + 4, f'{m * i // 4:,}', 'end')
    peak = max(range(len(vals)), key=vals.__getitem__) if any(vals) else -1
    for i, (d, v) in enumerate(zip(days, vals)):
        x = L + step * i + (step - bw) / 2; h = (BOT - T) * v / m; r = min(4, h, bw / 2)
        if v: b += f'<path d="M{x:.1f} {BOT}V{BOT - h + r:.1f}q0 -{r} {r} -{r}H{x + bw - r:.1f}q{r} 0 {r} {r}V{BOT}Z" fill="{BAR}"><title>{d}: {v}</title></path>'
        if i == peak: b += tx(x + bw / 2, BOT - h - 7, f'{v:,}', 'middle', INK)
        if (len(days) - 1 - i) % 7 == 0: b += tx(x + bw / 2, BOT + 20, f'{d.day} {d:%b}', 'middle')
    return svg(W, H, 'Visits per day', f'Last {len(days)} days, {sum(vals):,} visits in all', b)

def bars(title, sub, rows):
    W, T, R = 860, 80, 30; rows = rows[:10]; H = T + R * max(1, len(rows)) + 16; m = max([v for _, v in rows] or [1]); b = '' if rows else tx(24, T + 16, 'Nothing counted yet', z=13)
    for i, (n, v) in enumerate(rows):
        y = T + R * i; w = max(4, 480 * v / m); b += tx(270, y + 15, n if len(n) < 38 else n[:36] + '…', 'end', INK, 13) + f'<path d="M282 {y + 2}h{w - 4:.1f}q4 0 4 4v10q0 4 -4 4h-{w - 4:.1f}z" fill="{BAR}"/>' + tx(282 + w + 8, y + 15, f'{v:,}', c=INK, z=13)
    return svg(W, H, title, sub, b)

def draw(rows, today):
    days = [today - dt.timedelta(i) for i in range(29, -1, -1)]; tot = {r[0]: int(r[3]) for r in rows if r[1] == 'total'}; vals = [tot.get(str(d), 0) for d in days]
    def rank(kind):
        s = {}
        for d, k, n, v in rows:
            if k == kind and d >= str(days[0]): s[n] = s.get(n, 0) + int(v)
        return sorted(s.items(), key=lambda x: (-x[1], x[0]))
    out = {'days.svg': columns(days, vals), 'countries.svg': bars('Countries', 'Visits in the last 30 days', rank('country')), 'sources.svg': bars('Where visitors come from', 'Visits in the last 30 days, by the kind of site that linked here', rank('source')), 'pages.svg': bars('Pages', 'Page views in the last 30 days', rank('page'))}
    for f, s in out.items(): open(os.path.join(HERE, f), 'w', encoding='utf8').write(s)
    month = {}
    for d, v in tot.items(): month[d[:7]] = month.get(d[:7], 0) + v
    line = lambda n, v: f'| {n} | {v:,} |\n'
    md = f'''# Visits to the website

Counted without cookies. GitHub reports a visit after some minutes, and this page is updated about once an hour. [See them live](https://gummianden.github.io/pathtraacer/stats/). This page was last updated {today}, and all the numbers are in [visits.csv](visits.csv).

| | Visits |
| --- | ---: |
''' + line('Yesterday', tot.get(str(today - dt.timedelta(1)), 0)) + line('Last 7 days', sum(vals[-7:])) + line('Last 30 days', sum(vals)) + line('Since counting began', sum(tot.values())) + '''
![Visits per day](days.svg)

![Countries](countries.svg)

![Sources](sources.svg)

![Pages](pages.svg)

## By month

| Month | Visits |
| --- | ---: |
''' + ''.join(line(k, month[k]) for k in sorted(month, reverse=True)) + '''
One visit is one browser tab, however many pages are opened in it. The country comes from the time zone of the visitor's clock, so it is a good guess, not a fact. Copies of the program that people have downloaded are not counted, and neither are visitors who ask not to be tracked.

To leave out your own visits, open https://gummianden.github.io/pathtraacer/#ignore-me once in each browser you use.
'''
    open(os.path.join(HERE, 'README.md'), 'w', encoding='utf8').write(md)

def load(): return [tuple(r) for r in csv.reader(open(CSV, encoding='utf8'))][1:] if os.path.exists(CSV) else []

def merge(rows, old, now, today):
    """Adds what has been counted since last time to today's rows."""
    add = {(str(today), *NAMES[n]): max(0, now[n] - old.get(n, 0)) for n in NAMES if n in now}; out = {(d, k, n): int(v) for d, k, n, v in rows}
    for key, v in add.items():
        if v or key[1] == 'total': out[key] = out.get(key, 0) + v
    return sorted(((*k, v) for k, v in out.items()), key=lambda r: (r[0], {'total': 0, 'country': 1, 'source': 2, 'page': 3}[r[1]], -r[3], r[2]))

if __name__ == '__main__':
    today = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=1)).date(); now = counters(); old = json.load(open(STATE)) if os.path.exists(STATE) else dict(now)
    rows = merge(load(), old, now, today)
    with open(CSV, 'w', newline='', encoding='utf8') as f: csv.writer(f, lineterminator='\n').writerows([HEAD, *rows])
    json.dump({k: v for k, v in sorted(now.items()) if v}, open(STATE, 'w'), indent=0); draw(rows, today); print(len(rows), 'rows,', len(now), 'counters')
