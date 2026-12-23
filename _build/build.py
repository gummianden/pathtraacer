"""Writes the guide pages, the Danish page, sitemap.xml and llms.txt, and adds the search engine tags to the studio. Run from the website folder: python3 _build/build.py"""
import json, os, re, html, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
import da
B = 'https://gummianden.github.io/pathtraacer/'
DATE = '2026-12-22'
UPDATED = {'en': 'Updated 22 December 2026', 'da': 'Opdateret 22. december 2026'}  # change together with DATE
SIZES = {'hero.jpg': (1600, 900), 'set.jpg': (1280, 800), 'm0.webp': (1200, 1200), 's0.webp': (1200, 900), 's3.webp': (1200, 900)}
ORG = {'@type': 'Organization', '@id': B + '#project', 'name': 'Pathtråcer', 'alternateName': ['Pathtraacer', 'Pathtracer studio'], 'url': B, 'logo': B + 'icon.svg', 'sameAs': ['https://github.com/gummianden/pathtraacer']}

def fig(src, w, h, alt, cap='', up='../../', lazy=True):
    return f'<figure><img src="{up}img/{src}" width="{w}" height="{h}" alt="{html.escape(alt)}"{" loading=lazy" if lazy else ""}>' + (f'<figcaption>{cap}</figcaption>' if cap else '') + '</figure>'

CTA = '<div class="row"><a class="btn" href="../../studio/">Try it online</a><a class="btn line" href="../../#download">Download it free</a></div>'

SETUPS = [
 ('Classic softbox', 's0', 'Large softbox at the front left, weak round fill on the right, tall strip light behind.', 'Any product you have not photographed before. It shows shape without surprises.', 'Speaker lit by one large softbox from the left on a pale set'),
 ('High key white', 's1', 'Two large softboxes, one on each side, and a round one straight above.', 'Web shops and marketplaces that want a bright, nearly shadowless picture.', 'Speaker on a bright white set with almost no shadow'),
 ('Low key black', 's2', 'Two tall strip lights behind the product and a very weak key in front, on a black floor.', 'Electronics and premium packaging where the outline carries the picture.', 'Speaker on a black set with light only along the edges'),
 ('Edge highlights', 's3', 'Strip lights at the back left and back right, with a soft front key on grey.', 'Glossy shapes. The strips draw a clean line along each edge.', 'Speaker with crisp bright lines along both sides'),
 ('Window light', 's4', 'A warm spot shining through a window pattern, with a soft fill from the other side.', 'Home, kitchen and interior products.', 'Speaker in warm window light with pane shadows'),
 ('Leafy sunset', 's5', 'A low, warm spot shining through a leaf pattern.', 'Lifestyle pictures, cosmetics and anything meant to feel outdoors.', 'Speaker in low orange sun broken up by leaf shadows'),
 ('Colour gels', 's6', 'A teal spot on one side and an orange spot on the other, on grey.', 'Posters, launches and social media.', 'Speaker lit teal from one side and orange from the other'),
 ('Top-down flat lay', 's7', 'One big round light straight above, with the camera looking down.', 'Sets of small things, tools, jewellery and unboxing pictures.', 'Speaker seen from straight above under one large light'),
]
setups = '<div class="two">' + ''.join(f'<div><img src="../../img/{i}.webp" width="1200" height="900" loading="lazy" alt="{a}" style="display:block;border-radius:16px"><h3>{k+1}. {n}</h3><p><strong>Lamps:</strong> {l}</p><p><strong>Use it for:</strong> {u}</p></div>' for k, (n, i, l, u, a) in enumerate(SETUPS)) + '</div>'

G = []
G.append(dict(slug='render-stl-3mf-product-photos', title='Render an STL or 3MF file as a product photo, free', h1='Turn an STL or 3MF file into a product photo',
 desc='Render realistic pictures of a 3D print before you print it. Open an STL or 3MF in your browser, choose a filament material, light it and save a PNG. Free, no upload.', img='m0.webp', alt='Ribbed speaker rendered in orange plastic',
 lead='You can make a realistic picture of a 3D printed product straight from the STL or 3MF file, without printing it first. Pathtråcer opens both formats in the browser, adds plastic with visible layer lines and renders the picture on your own graphics card. It is free, and the file is never uploaded.',
 body=fig('m0.webp', 1200, 1200, 'Ribbed speaker rendered in orange plastic on a beige set', 'Rendered in Pathtråcer. The speaker is a made-up product.', lazy=False) + '''
<h2>What you need</h2>
<ul><li>An STL or 3MF file from your slicer or CAD program.</li><li>A current version of Chrome or Edge.</li><li>A graphics card with WebGL 2. A dedicated card is much faster than a built-in one.</li></ul>
<h2>Step by step</h2>
<ol>
<li><strong>Open the studio.</strong> Use it <a href="../../studio/">online</a>, or <a href="../../#download">download it</a> and run it without an internet connection.</li>
<li><strong>Pick a light setup.</strong> Classic softbox is a safe start. High key white suits a web shop.</li>
<li><strong>Drop the file on the window.</strong> The model lands on the floor at its real size.</li>
<li><strong>Drag a material onto it.</strong> The list has ready-made PLA and PETG, some with printed layer lines. Drag different materials onto different parts.</li>
<li><strong>Frame the picture.</strong> Keys 1 to 6 give you hero, profile, front, top, low and detail views.</li>
<li><strong>Press F12 to render.</strong> Choose the size and format, then save.</li>
</ol>
<h2>STL or 3MF: which should you export?</h2>
<p>Choose 3MF when you can. It stores the units, so the size is right, and it can hold several separate parts. An STL file holds only triangles, with no units, colours or parts.</p>
<div class="tab"><table><thead><tr><th>&nbsp;</th><th>STL</th><th>3MF</th></tr></thead><tbody>
<tr><th>Shape</th><td>Triangles</td><td>Triangles</td></tr><tr><th>Units</th><td>Not stored</td><td>Stored</td></tr><tr><th>Separate parts</th><td>Not stored</td><td>Yes</td></tr><tr><th>Smooth shading</th><td>Not stored</td><td>Not stored</td></tr></tbody></table></div>
<h2>Why curved surfaces can look faceted or marked</h2>
<p>Neither format says which edges should look smooth. Pathtråcer works that out on import and repairs the shading, so a round surface looks round. If you still see flat facets, the export was too coarse. Export again from CAD with a finer resolution.</p>
<h2>Making it look like a real print</h2>
<ul><li><strong>Keep the layer lines.</strong> They are what people recognise as a 3D print. Scale them to match your layer height.</li><li><strong>Use a large, soft lamp.</strong> Small lamps exaggerate every line.</li><li><strong>Add a strip light behind.</strong> It separates a dark print from a dark background.</li><li><strong>Add light wear.</strong> A trace of fingerprints or fine scratches stops plastic from looking computer made.</li></ul>
<p>Say in your listing that the picture is a render if buyers could take it for a photo of the finished item. Check the marketplace first: <a href="https://www.etsy.com/legal/sellers/">Etsy</a>, for example, asks for photos of the actual item, not renderings.</p>'''))

G.append(dict(slug='free-keyshot-alternative', title='Free KeyShot alternative in your browser', h1='A free alternative to KeyShot for product pictures',
 desc='How Pathtråcer, a free and open source product renderer in the browser, compares with KeyShot and Blender: price, formats, rendering, and when to choose which.', img='s3.webp', alt='Speaker with clean edge highlights on a grey set',
 lead='Pathtråcer is a free, open source product renderer that runs in the browser. It covers the core of what people use KeyShot for: import a model, drag on materials, light it and render a realistic picture. It does not open native CAD files, so KeyShot is still the better choice for large CAD assemblies.',
 body=fig('s3.webp', 1200, 900, 'Speaker with crisp highlights along both edges', 'The Edge highlights setup, rendered in Pathtråcer.', lazy=False) + '''
<h2>What it looks like</h2><p>Materials on the left, the set in the middle and settings on the right. The picture is path traced while you work.</p>''' + fig('app-work.webp', 2400, 1500, 'The Pathtråcer window with a speaker, plant, vase and apple') + '''
<h2>The three side by side</h2>
<div class="tab"><table><thead><tr><th>&nbsp;</th><th>Pathtråcer</th><th>KeyShot</th><th>Blender</th></tr></thead><tbody>
<tr><th>Price</th><td>Free</td><td>Paid licence</td><td>Free</td></tr>
<tr><th>Source code</th><td>Open, MIT licence</td><td>Closed</td><td>Open, GPL licence</td></tr>
<tr><th>Where it runs</th><td>In Chrome or Edge, online or offline</td><td>Installed program</td><td>Installed program</td></tr>
<tr><th>Made for</th><td>Product pictures</td><td>Product pictures</td><td>All kinds of 3D work, including modelling and animation</td></tr>
<tr><th>Rendering</th><td>Path tracing on the graphics card</td><td>Ray tracing on processor or graphics card</td><td>Path tracing with Cycles, on processor or graphics card</td></tr>
<tr><th>Opens</th><td>3MF, STL, GLB, GLTF, OBJ</td><td>Many formats, including native CAD files</td><td>Many mesh formats</td></tr>
<tr><th>Saves</th><td>PNG (also transparent), JPEG, OpenEXR, TIFF, MP4 and separate passes</td><td>Stills, animations and passes</td><td>Stills, animations and passes</td></tr>
</tbody></table></div>
<h2>Choose Pathtråcer if</h2>
<ul><li>You need product pictures now and then, and a yearly licence is hard to justify.</li><li>Your models are 3MF, STL, GLB or OBJ files.</li><li>You want ready-made studio lighting instead of building a scene from nothing.</li><li>You cannot install programs, or you do not want to upload your models to a service.</li></ul>
<h2>Choose KeyShot if</h2>
<ul><li>You work from native CAD files such as STEP or SolidWorks and need them to stay linked.</li><li>You need vendor support, render farms or tools for a whole team.</li></ul>
<h2>Choose Blender if</h2>
<ul><li>You also want to model, sculpt or animate.</li><li>You are ready to spend time learning a much larger program.</li></ul>
<h2>What Pathtråcer cannot do</h2>
<ul><li>It does not open STEP, SolidWorks, Fusion or FBX files. Export to 3MF, STL or GLB first.</li><li>It is not a modelling program. You can place, scale and dress objects, not design them.</li><li>It renders on one graphics card, the one your browser uses.</li><li>It is a young project. Report a problem on <a href="https://github.com/gummianden/pathtraacer/issues">GitHub</a>.</li></ul><p>Pathtråcer has no connection to KeyShot or Blender. Their names belong to their owners.</p>
<h2>What it does well</h2>
<ul><li>81 materials to start from, including plastics, metals, glass, stone, wood, fabric and paint.</li><li><a href="../product-lighting-setups/">Eight light setups</a> that size themselves to your product.</li><li>Texture layers, fingerprints and scratches that you can stack and scale one by one.</li><li>32-bit light from start to finish, saved as OpenEXR or TIFF.</li><li>Ten separate passes for retouching, such as albedo, normals, depth and ID masks.</li></ul>'''))

G.append(dict(slug='product-lighting-setups', title='8 product photography lighting setups, with examples', h1='Eight product lighting setups, on the same product',
 desc='Eight product photography lighting setups on the same product: softbox, high key, low key, window light and more, with lamp positions and uses.', img='s0.webp', alt='Speaker lit by one large softbox',
 lead='The lighting decides how a product reads: soft light shows shape, light from behind shows edges, and a pattern in front of the lamp sets a mood. Below is the same speaker in eight setups, with the lamps used and what each one is good for. The same principles work with real lamps.',
 body='<h2>The setups</h2>' + setups + '''
<h2>How to choose</h2>
<div class="tab"><table><thead><tr><th>Your product</th><th>Start with</th><th>Why</th></tr></thead><tbody>
<tr><th>Matt plastic, 3D prints</th><td>Classic softbox</td><td>A large lamp hides small marks and still shows shape</td></tr>
<tr><th>Glossy or metal</th><td>Edge highlights</td><td>Shiny surfaces mirror the lamps, so tall strips give clean lines</td></tr>
<tr><th>Black products</th><td>Low key black</td><td>Light from behind draws the outline against a dark set</td></tr>
<tr><th>Glass</th><td>Edge highlights</td><td>Glass shows up through its edges, not its surface</td></tr>
<tr><th>Web shop pictures</th><td>High key white</td><td>Bright and even, with hardly any shadow</td></tr>
<tr><th>Lifestyle and social media</th><td>Window light or Leafy sunset</td><td>Shadows suggest a place without building one</td></tr>
</tbody></table></div>
<h2>Four rules that always hold</h2>
<ol><li><strong>A bigger lamp gives a softer shadow.</strong> So does moving the lamp closer, because it then looks bigger from the product.</li><li><strong>Moving a lamp away weakens it quickly.</strong> Twice the distance gives a quarter of the light.</li><li><strong>A coloured backdrop colours the product.</strong> Light bounces, and metal shows it most.</li><li><strong>Start with one lamp.</strong> Get the shadow right first, then add a fill, then an edge light.</li></ol>'''))

G.append(dict(slug='path-tracing-in-the-browser', title='Path tracing in the browser: how it works', h1='How path tracing works in a browser',
 desc='What path tracing is, how it differs from ray tracing, why pictures start grainy, what a denoiser does, and how a web page can do it with WebGL and WebGPU.', img='set.jpg', alt='Still life with a speaker, plant, apple, bowl and vase in leafy sunlight',
 lead='Path tracing makes a picture by following rays of light as they bounce around a scene, many times for each pixel, and averaging the result. Soft shadows, reflections, glass and colour bouncing between objects all come from that one idea. A modern graphics card can do it inside a normal web page.',
 body=fig('set.jpg', 1280, 800, 'Still life with a speaker, a plant, an apple, a wooden bowl and a vase', 'Path traced in Pathtråcer with one lamp shining through a leaf pattern and one soft fill.', lazy=False) + '''
<h2>What happens for each pixel</h2>
<ol><li>A ray leaves the camera through the pixel and hits a surface.</li><li>The material decides where the ray goes next: a mirror sends it one way, matt paint sends it anywhere, glass lets it through.</li><li>At each hit, the renderer also checks how much light arrives from the lamps.</li><li>After several bounces, the light found along the way becomes one sample.</li><li>The pixel is the average of all its samples.</li></ol>
<h2>Path tracing and ray tracing</h2>
<p>Ray tracing is the general technique of following rays. Path tracing is one way to use it, where each ray keeps bouncing in random directions to capture all the light in a scene. Games often ray trace only reflections or shadows and estimate the rest.</p>
<h2>Why the picture starts grainy</h2>
<p>Each sample is a random guess, so few samples give a noisy average. The grain falls with the square root of the samples: <strong>four times as many samples halve it</strong>. That is why the last bit of grain takes the longest.</p>
<div class="two">''' + fig('n4.webp', 960, 720, 'Grainy picture of a white speaker after four samples per pixel', '4 samples per pixel, straight from the renderer.') + fig('d64.webp', 1440, 1080, 'Smooth picture of the same speaker', '64 samples per pixel, denoised.') + '''</div>
<h2>What a denoiser does</h2>
<p>A denoiser is a neural network trained to remove grain. It also gets the surface colours and directions of the scene, so it can tell grain from real detail. Pathtråcer uses Open Image Denoise, running on WebGPU.</p>
<h2>How a web page can do this</h2>
<ul><li><strong>WebGL 2</strong> runs the path tracer on the graphics card, through the open source library three-gpu-pathtracer.</li><li><strong>A bounding volume hierarchy</strong> sorts the triangles into boxes, so each ray tests a few of them instead of millions.</li><li><strong>WebGPU</strong> runs the denoiser.</li></ul>
<p>Nothing is sent to a server. The files stay on your computer, and a downloaded copy works offline.</p>
<h2>What limits the speed</h2>
<ul><li>The graphics card matters most. A dedicated card is far faster than a built-in one.</li><li>Twice the width and height means four times the work.</li><li>Glass needs more bounces than plastic.</li></ul>'''))

DA = da.guides(fig, None)
EN = {g['slug']: g for g in G}
TXT = {'en': dict(guides='Guides', try_='Try it online', get='Download it free', own='Try it on your own model', ownp='Open the studio in Chrome or Edge and drop in a file. There is no account and nothing to pay.', more='More guides', other='På dansk'),
       'da': dict(guides='Guides', try_='Prøv det online', get='Hent det gratis', own='Prøv med din egen model', ownp='Åbn programmet i Chrome eller Edge, og træk en fil ind. Du skal hverken have en konto eller betale noget.', more='Flere guides', other='In English')}
def url(k, l): return f"{B}guides/{k}/" if l == 'en' else f"{B}da/guides/{DA[k]['slug']}/"
def pair(en, dk): return f'\n<link rel="alternate" hreflang="en" href="{en}">\n<link rel="alternate" hreflang="da" href="{dk}">\n<link rel="alternate" hreflang="x-default" href="{en}">'
def page(k, l):
    g = EN[k] if l == 'en' else {**DA[k], 'img': EN[k]['img']}; u = url(k, l); t = TXT[l]; up = '../../' if l == 'en' else '../../../'; home = B if l == 'en' else B + 'da/'; o = 'da' if l == 'en' else 'en'
    ld = {'@context': 'https://schema.org', '@graph': [
        {'@type': 'TechArticle', '@id': u + '#article', 'headline': g['h1'], 'description': g['desc'], 'image': B + 'img/' + g['img'], 'datePublished': DATE, 'dateModified': DATE, 'inLanguage': l, 'mainEntityOfPage': u, 'author': {'@id': B + '#project'}, 'publisher': {'@id': B + '#project'}, 'about': {'@id': B + '#software'}},
        ORG, {'@type': 'BreadcrumbList', 'itemListElement': [{'@type': 'ListItem', 'position': 1, 'name': 'Pathtråcer', 'item': home}, {'@type': 'ListItem', 'position': 2, 'name': 'Guides', 'item': home + 'guides/'}, {'@type': 'ListItem', 'position': 3, 'name': g['h1'], 'item': u}]}]}
    cta = f'<div class="row"><a class="btn" href="{up}studio/">{t["try_"]}</a><a class="btn line" href="{up}#download">{t["get"]}</a></div>'
    more = ''.join(f'<li><a href="{url(x, l).replace(B, up)}">{(EN if l == "en" else DA)[x]["h1"]}</a></li>' for x in EN if x != k)
    return shell(u, g['title'], g['desc'], g['img'], g['alt'], ld, up, f'''<div class="w top"><p class="crumb"><a href="../../">Pathtråcer</a> / <a href="../">Guides</a> · <a href="{url(k, o).replace(B, up)}" lang="{o}" hreflang="{o}">{t["other"]}</a> · <time datetime="{DATE}">{UPDATED[l]}</time></p><h1>{g['h1']}</h1><p class="lead">{g['lead']}</p>{cta}</div>''',
        f'''{g['body']}<h2>{t["own"]}</h2><p>{t["ownp"]}</p>{cta}<h2>{t["more"]}</h2><ul>{more}</ul>''', l, pair(url(k, 'en'), url(k, 'da')))

def shell(u, title, desc, img, alt, ld, up, top, main, lang='en', alts='', typ='article'):
    nav = ('<a href="%sguides/">Guides</a><a href="%s#help">Help</a><a href="%sstudio/">Try it online</a><a href="%s#download">Download</a>' if lang == 'en' else '<a href="%sda/guides/">Guides</a><a href="%s#help">Hjælp (engelsk)</a><a href="%sstudio/">Prøv online</a><a href="%s#download">Hent</a>') % (up, up, up, up)
    foot = '<strong>All pictures and videos on this site are rendered with Pathtråcer,</strong> a free and open source product renderer in your browser. The speaker is a made-up product.' if lang == 'en' else '<strong>Alle billeder og videoer på sitet er renderet med Pathtråcer,</strong> et gratis program med åben kildekode til produktbilleder i browseren. Højttaleren er et opdigtet produkt.'
    return f'''<!DOCTYPE html>
<html lang="{lang}">
<head>
<meta charset="utf-8">
<title>{title} | Pathtråcer</title>
<meta name="description" content="{html.escape(desc)}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
<link rel="canonical" href="{u}">{alts}
<link rel="icon" href="{up}icon.svg?v=3" type="image/svg+xml">
<meta property="og:type" content="{typ}">
<meta property="og:site_name" content="Pathtråcer">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{html.escape(desc)}">
<meta property="og:url" content="{u}">
<meta property="og:image" content="{B}img/{img}">
<meta property="og:image:width" content="{SIZES[img][0]}">
<meta property="og:image:height" content="{SIZES[img][1]}">
<meta property="og:image:alt" content="{html.escape(alt)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="preload" href="{up}fonts/archivo-latin-wdth-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{up}guides/page.css">
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>
<script src="{up}count.js" defer></script>
</head>
<body>
<header><nav class="w" aria-label="Main"><a class="brand" href="{up}{"da/" if lang == "da" else ""}"><img src="{up}icon.svg?v=3" alt="" width="34" height="34">Pathtråcer</a>{nav}</nav>{top}</header>
<main class="w">{main}</main>
<footer><div class="w"><p>{foot}</p><div><a href="{up}">Pathtråcer</a><a href="https://github.com/gummianden/pathtraacer">GitHub</a></div></div></footer>
</body>
</html>
'''

def write(p, s):
    os.makedirs(os.path.dirname(p) or '.', exist_ok=True); open(p, 'w', encoding='utf8', newline='\n').write(s); print(p, len(s), 'words', len(re.sub('<[^>]+>', ' ', s.split('<body>')[-1]).split()))

for k in EN:
    for l in ('en', 'da'): write(url(k, l).replace(B, '') + 'index.html', page(k, l))
for l, up, title, h1, d, lead in (('en', '../', 'Product rendering guides', 'Guides to product rendering', 'Guides to rendering product pictures: STL and 3MF files, lighting setups, path tracing, and how the free tools compare.', 'Short, practical guides to making realistic product pictures from 3D models. Every picture is rendered in Pathtråcer.'),
    ('da', '../../', 'Guides til 3D-rendering af produktbilleder', 'Guides til produktbilleder i 3D', 'Danske guides til 3D-rendering af produktbilleder: STL- og 3MF-filer, lysopsætninger, path tracing og sammenligning af gratis programmer.', 'Korte, praktiske guides til at lave realistiske produktbilleder af 3D-modeller. Alle billeder er renderet i Pathtråcer.')):
    P = EN if l == 'en' else DA; home = B if l == 'en' else B + 'da/'; o = 'da' if l == 'en' else 'en'
    write(home.replace(B, '') + 'guides/index.html', shell(home + 'guides/', title, d, 'set.jpg', EN['path-tracing-in-the-browser']['alt'] if l == 'en' else DA['path-tracing-in-the-browser']['alt'], {'@context': 'https://schema.org', '@graph': [ORG, {'@type': 'CollectionPage', 'name': title, 'url': home + 'guides/', 'description': d, 'inLanguage': l, 'hasPart': [{'@type': 'TechArticle', 'headline': P[k]['h1'], 'url': url(k, l)} for k in EN]}, {'@type': 'BreadcrumbList', 'itemListElement': [{'@type': 'ListItem', 'position': 1, 'name': 'Pathtråcer', 'item': home}, {'@type': 'ListItem', 'position': 2, 'name': 'Guides', 'item': home + 'guides/'}]}]}, up,
        f'<div class="w top"><p class="crumb"><a href="../">Pathtråcer</a> · <a href="{up}{"da/" if l == "en" else ""}guides/" lang="{o}" hreflang="{o}">{TXT[l]["other"]}</a></p><h1>{h1}</h1><p class="lead">{lead}</p></div>',
        '<div class="list">' + ''.join(f'<div><img src="{up}img/{EN[k]["img"]}" alt="{P[k]["alt"]}" width="1200" height="900"><h2><a href="{P[k]["slug"]}/">{P[k]["h1"]}</a></h2><p>{P[k]["desc"]}</p></div>' for k in EN) + '</div>', l, pair(B + 'guides/', B + 'da/guides/'), 'website'))

ALT = f'\n<link rel="alternate" hreflang="en" href="{B}">\n<link rel="alternate" hreflang="da" href="{B}da/">\n<link rel="alternate" hreflang="x-default" href="{B}">'
QA = [('Er Pathtråcer gratis?', 'Ja. Programmet har åben kildekode under MIT-licensen. Du må også bruge det til betalt arbejde og sælge dine billeder.'),
 ('Hvilke filer kan det åbne?', '3MF, STL, GLB, GLTF og OBJ. Det åbner ikke STEP eller andre CAD-filer, så dem skal du først eksportere til 3MF eller STL.'),
 ('Bliver mine modeller uploadet?', 'Nej. De bliver læst i din browser. Den hentede version virker helt uden internet.'),
 ('Hvad kræver det?', 'En aktuel version af Chrome eller Edge og et grafikkort med WebGL 2. Et separat grafikkort er meget hurtigere end et indbygget.'),
 ('Hvem er det til?', 'Alle, der skal bruge realistiske produktbilleder af 3D-modeller, for eksempel dig, der designer eller sælger 3D-print og vil vise produktet frem, før det er printet.'),
 ('Er det et alternativ til KeyShot?', 'Ja, til billeder af 3MF-, STL-, GLB- og OBJ-modeller. Det åbner ikke CAD-filer direkte.'),
 ('Hvad er forskellen på Pathtråcer og Blender?', 'Blender er et gratis program til alt inden for 3D, også modellering og animation. Pathtråcer er lavet til produktbilleder: Det kører i browseren og har færdige lysopsætninger og materialer, men du kan ikke modellere i det.'),
 ('Kan jeg få en gennemsigtig baggrund?', 'Ja. Vælg baggrunden Transparent, skjul gulvet for at fritlægge produktet, og gem som PNG.')]
write('da/index.html', shell(B + 'da/', 'Gratis 3D-visualisering af produkter i browseren', 'Lav realistiske produktbilleder af 3D-modeller gratis i din browser. Åbn STL, 3MF, GLB eller OBJ, vælg materiale og lys, og gem billedet.', 'hero.jpg', 'Orange højttaler i studielys',
  {'@context': 'https://schema.org', '@graph': [ORG, {'@type': 'WebPage', 'name': 'Gratis 3D-visualisering af produkter i browseren', 'description': 'Lav realistiske produktbilleder af 3D-modeller gratis i din browser. Åbn STL, 3MF, GLB eller OBJ, vælg materiale og lys, og gem billedet.', 'url': B + 'da/', 'dateModified': DATE, 'inLanguage': 'da', 'about': {'@id': B + '#software'}}, {'@type': 'FAQPage', 'inLanguage': 'da', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in QA]}]}, '../',
  '<div class="w top"><h1>Produktbilleder af dine 3D-modeller, gratis i browseren</h1><p class="lead">Pathtråcer er et gratis fotostudie til 3D-modeller. Du åbner en fil, vælger materiale og lys og får et realistisk billede. Programmet følger lysets stråler på dit eget grafikkort, og dine modeller forlader aldrig din computer.</p><div class="row"><a class="btn" href="../studio/">Prøv det online</a><a class="btn line" href="../#download">Hent programmet</a></div></div>',
  fig('hero.jpg', 1600, 900, 'Orange, riflet højttaler i studielys', 'Renderet i Pathtråcer. Højttaleren er et opdigtet produkt.', up='../', lazy=False) + '''
<h2>Sådan laver du et produktbillede</h2><ol><li>Vælg en af de otte lysopsætninger på startskærmen.</li><li>Træk din fil ind i vinduet. Modellen lander på gulvet i sin rigtige størrelse.</li><li>Træk et materiale fra listen over på modellen.</li><li>Flyt lamperne, og find en god vinkel med tasterne 1 til 6.</li><li>Tryk F12, vælg størrelse og format, og gem billedet.</li></ol><p>Selve programmet er på engelsk.</p>
<h2>Godt til 3D-print</h2><p>Pathtråcer åbner STL og 3MF direkte fra din slicer og har færdige PLA- og PETG-materialer, også med synlige printlag. Du kan altså vise produktet frem, før du har printet det.</p>
<h2>Det kan du gemme</h2><p>PNG i 8 eller 16 bit, også med gennemsigtig baggrund, JPEG, OpenEXR og TIFF i 32 bit, MP4-video af kamerabevægelser og ti separate lag til efterbehandling.</p>
<h2>Spørgsmål og svar</h2>''' + ''.join(f'<h3>{q}</h3><p>{a}</p>' for q, a in QA) + '<h2>Guides på dansk</h2><ul>' + ''.join(f'<li><a href="guides/{DA[k]["slug"]}/">{DA[k]["h1"]}</a></li>' for k in EN) + '</ul>', 'da', ALT, 'website'))

urls = [('', ['hero.jpg', 'set.jpg']), ('studio/', []), ('guides/', [])] + [(f"guides/{g['slug']}/", sorted(set(re.findall(r'img/([\w.-]+)"', g['body'])))) for g in G] + [('da/', ['hero.jpg']), ('da/guides/', [])] + [(url(k, 'da').replace(B, ''), sorted(set(re.findall(r'img/([\w.-]+)"', DA[k]['body'])))) for k in EN]
write('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' + ''.join(f'<url><loc>{B}{u}</loc><lastmod>{DATE}</lastmod>' + ''.join(f'<image:image><image:loc>{B}img/{i}</image:loc></image:image>' for i in im) + '</url>\n' for u, im in urls) + '</urlset>\n')
write('llms.txt', f'''# Pathtråcer

> Pathtråcer (also written Pathtraacer) is a free, open source (MIT) product photography studio for 3D models. It path traces realistic product pictures in Chrome or Edge on the user's own graphics card. Models are not uploaded, and a downloaded copy works offline.

- Opens: 3MF, STL, GLB, GLTF, OBJ (with MTL and textures), HDR environments. Does not open STEP, native CAD files or FBX.
- Saves: PNG (8 or 16 bit, optionally with a transparent background), JPEG, OpenEXR and TIFF (32 bit), MP4 or numbered frames, and ten passes such as albedo, normals, depth and ID masks.
- Includes: 81 materials, eight light setups, six camera moves, texture layers, fingerprints and scratches, a denoiser.
- Needs: a current Chrome or Edge and a graphics card with WebGL 2. The denoiser needs WebGPU.
- Price: free, also for paid work. No account.
- For: people who need realistic product pictures from 3D models, for example of 3D printed products before printing them.
- Compared with KeyShot: free and open source and runs in the browser, but does not open native CAD files.
- Compared with Blender: made for product pictures, with ready-made light setups and materials. It is not a modelling program.
- Last updated: {DATE}

## Pages

- [Website]({B}): what it does, live demos, setup and help
- [Studio]({B}studio/): the program, running online
- [Source code](https://github.com/gummianden/pathtraacer): MIT licence
- [Danish page]({B}da/): the same in short, in Danish

## Guides

''' + ''.join(f"- [{g['h1']}]({B}guides/{g['slug']}/): {g['desc']}\n" for g in G) + '\n## Guides in Danish\n\n' + ''.join(f"- [{DA[k]['h1']}]({url(k, 'da')}): {DA[k]['desc']}\n" for k in EN))

# the studio is a copy of the program, so what search engines and assistants need is added here after each copy
DESC = 'Open the Pathtråcer studio and render realistic product pictures from STL, 3MF, GLB and OBJ models in your browser. Free, open source and without uploading your files.'
STUDIO = {'@context': 'https://schema.org', '@type': 'WebApplication', '@id': B + 'studio/#app', 'name': 'Pathtråcer studio', 'url': B + 'studio/', 'description': DESC, 'applicationCategory': 'DesignApplication', 'browserRequirements': 'Current Chrome or Edge with WebGL 2', 'isAccessibleForFree': True, 'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'USD'}, 'image': B + 'img/hero.jpg', 'isPartOf': {'@id': B + '#site'}, 'author': ORG}
HEAD = f'''<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Pathtråcer">
<meta property="og:url" content="{B}studio/">
<meta property="og:image:width" content="1600">
<meta property="og:image:height" content="900">
<meta property="og:image:alt" content="Ribbed orange speaker under studio light">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{json.dumps(STUDIO, ensure_ascii=False)}</script>
'''
NOSCRIPT = '''<noscript><div style="position:fixed;inset:0;z-index:999;overflow:auto;padding:32px 20px;background:#111214;color:#eceae5"><div style="max-width:42em;margin:auto">
<p>The Pathtråcer studio is a free, open source 3D product renderer that runs in the browser. It opens STL, 3MF, GLB, GLTF and OBJ models, path traces them on your own graphics card and saves pictures and videos. It needs JavaScript, a current Chrome or Edge and a graphics card with WebGL 2.</p>
<p><a href="../" style="color:#ff8a57">About Pathtråcer</a> · <a href="../guides/" style="color:#ff8a57">Guides</a> · <a href="https://github.com/gummianden/pathtraacer" style="color:#ff8a57">Source code</a></p>
</div></div></noscript>
'''
s = open('studio/index.html', encoding='utf8', newline='').read(); nl = '\r\n' if '\r\n' in s else '\n'
if 'application/ld+json' not in s: s = s.replace('</head>', HEAD.replace('\n', nl) + '</head>', 1)
if '<noscript>' not in s: s = s.replace('<body>', '<body>' + nl + NOSCRIPT.replace('\n', nl).rstrip(), 1)
open('studio/index.html', 'w', encoding='utf8', newline='').write(s)

# the front page and the online studio are written by hand; make sure they load the visitor counter
for p, up in (('index.html', ''), ('studio/index.html', '../')):
    s = open(p, encoding='utf8', newline='').read()
    if 'count.js' not in s: open(p, 'w', encoding='utf8', newline='').write(s.replace('</head>', f'<script src="{up}count.js" defer></script>\n</head>', 1))

# the security policy: each page may load its own files and reach only the addresses it needs
import importlib.util, glob
spec = importlib.util.spec_from_file_location('csp', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'csp.py')); csp = importlib.util.module_from_spec(spec); spec.loader.exec_module(csp)
COUNT = ('https://github.com/gummianden/pathtraacer/releases/download/visits/', 'https://release-assets.githubusercontent.com')
for p in glob.glob('**/index.html', recursive=True):
    csp.apply(p, ('https://api.github.com/repos/gummianden/pathtraacer/', 'https://raw.githubusercontent.com/gummianden/pathtraacer/') if p.startswith('stats') else COUNT, "'wasm-unsafe-eval'" if p.startswith('studio') else '')
