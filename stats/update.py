"""Fetches visits from GoatCounter into visits.csv and draws the charts in this folder.
Runs once a day from .github/workflows/visits.yml. Needs the environment variables GOATCOUNTER_CODE and GOATCOUNTER_TOKEN."""
import csv, datetime as dt, html, json, os, sys, time, urllib.parse, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); CSV = os.path.join(HERE, 'visits.csv')
HEAD = ['date', 'type', 'name', 'visits']; INK, SOFT, GRID, BAR = '#1f1a17', '#6b625c', '#e7e1dc', '#c2410c'
FONT = 'font-family="Segoe UI,Helvetica,Arial,sans-serif"'

def get(path, **q):
    r = urllib.request.Request(f"https://{os.environ['GOATCOUNTER_CODE']}.goatcounter.com/api/v0/{path}?{urllib.parse.urlencode(q)}", headers={'Authorization': 'Bearer ' + os.environ['GOATCOUNTER_TOKEN'], 'Content-Type': 'application/json'})
    time.sleep(.4)   # at most four requests a second
    with urllib.request.urlopen(r, timeout=30) as f: return json.load(f)

def day(d):
    q = dict(start=f'{d}T00:00:00Z', end=f'{d}T23:59:59Z'); out = [(str(d), 'total', 'all pages', get('stats/total', **q).get('total') or 0)]
    if out[0][3]:
        for kind, page in (('country', 'locations'), ('source', 'toprefs')):
            for s in get(f'stats/{page}', limit=100, **q).get('stats') or []: out.append((str(d), kind, s.get('name') or ('Direct or unknown' if kind == 'source' else 'Unknown'), s['count']))
        for h in get('stats/hits', limit=100, daily='true', **q).get('hits') or []: out.append((str(d), 'page', h['path'], h['count']))
    return [r for r in out if r[3] or r[1] == 'total']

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
    out = {'days.svg': columns(days, vals), 'countries.svg': bars('Countries', 'Visits in the last 30 days', rank('country')), 'sources.svg': bars('Where visitors come from', 'Visits in the last 30 days, by the page that linked here', rank('source')), 'pages.svg': bars('Pages', 'Visits in the last 30 days', rank('page'))}
    for f, s in out.items(): open(os.path.join(HERE, f), 'w', encoding='utf8').write(s)
    month = {}
    for d, v in tot.items(): month[d[:7]] = month.get(d[:7], 0) + v
    line = lambda n, v: f'| {n} | {v:,} |\n'
    md = f'''# Visits to the website

Counted without cookies, once a day. Last updated {today}. All the numbers are in [visits.csv](visits.csv).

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
Copies of the program that people have downloaded are not counted. Visitors who block counters are missing too, so the real numbers are somewhat higher.
'''
    open(os.path.join(HERE, 'README.md'), 'w', encoding='utf8').write(md)

def load(): return [tuple(r) for r in csv.reader(open(CSV, encoding='utf8'))][1:] if os.path.exists(CSV) else []

if __name__ == '__main__':
    today = dt.datetime.now(dt.timezone.utc).date(); rows = load()
    if not os.environ.get('GOATCOUNTER_TOKEN') or not os.environ.get('GOATCOUNTER_CODE'): sys.exit('GOATCOUNTER_CODE or GOATCOUNTER_TOKEN is not set, so there is nothing to fetch yet.')
    # fetch again from two days before the newest day, because the last ones were not finished
    first = dt.date.fromisoformat(max(r[0] for r in rows)) - dt.timedelta(2) if rows else today - dt.timedelta(1); d = first; new = []
    while d <= today: new += day(d); d += dt.timedelta(1)
    rows = sorted([r for r in rows if r[0] < str(first)] + new, key=lambda r: (r[0], {'total': 0, 'country': 1, 'source': 2, 'page': 3}[r[1]], -int(r[3]), r[2]))
    with open(CSV, 'w', newline='', encoding='utf8') as f: csv.writer(f, lineterminator='\n').writerows([HEAD, *rows])
    draw(rows, today); print(len(rows), 'rows')
