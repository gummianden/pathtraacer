# Pathtråcer

A free, open source 3D product renderer and photo studio for 3D models, and a KeyShot alternative for product pictures. It path traces realistic product pictures in your browser, from STL, 3MF, GLB, GLTF and OBJ files. Import a model, light it, choose materials and save a picture or a video. Everything happens on your own computer: no account, no uploads, and no internet connection once this folder is unpacked.

**[Website](https://gummianden.github.io/pathtraacer/)** · **[Try it online](https://gummianden.github.io/pathtraacer/studio/)**

![Ribbed orange speaker lit by a softbox, a strip light and a window](docs/hero.jpg)

![The Pathtråcer window: materials on the left, a still life in the middle, objects and props on the right](docs/app.jpg)

## Get it

Press **Code**, then **Download ZIP** on this page ([direct link](https://github.com/gummianden/pathtraacer/archive/refs/heads/main.zip)), or clone it:

    git clone https://github.com/gummianden/pathtraacer.git

## Start it

**Windows**

1. Unzip the whole folder. Do not start it from inside the zip.
2. Double-click `Open studio.cmd`. If Windows shows a blue warning, choose More info, then Run anyway. It is a short text file that you can read in Notepad first.
3. The studio opens in your browser. Keep the black window open while you work.

**Mac and Linux**

You need Node.js or Python 3. Open a terminal in this folder and run:

    sh open-studio.sh

**Any other web server** works too, for example `python3 -m http.server --bind 127.0.0.1`. Keep the `--bind` part: without it, everyone on your network can open the folder.

Opening `index.html` directly does not work, because browsers block scripts and data for pages opened from disk.

## What you need

- A current Chrome or Edge. Denoising uses WebGPU; without it the rest of the studio still works.
- A graphics card with WebGL 2. A dedicated card renders much faster than a built-in one.
- About 130 MB of disk space.

![Still life with a speaker, a plant, an apple and a vase](docs/set.jpg)

## Files it opens and saves

- Opens: 3MF, STL, GLB, GLTF, OBJ (with MTL and textures), HDR environments.
- Saves: PNG (8 or 16 bit), JPEG, OpenEXR and TIFF (32 bit), MP4 or PNG frames, and separate passes such as albedo, normals, depth and ID masks.

## If something goes wrong

- **Nothing opens:** go to http://localhost:8420 yourself.
- **"Ports are in use":** another copy is still running. Close its window.
- **The picture stays grainy:** give it more samples, or switch on Denoise in Chrome or Edge.
- **Rendering is slow:** press Ctrl+K and run Speed test. On a laptop, set the browser to the high-performance graphics card in Windows Settings, Display, Graphics.
- **Your scene is gone:** scenes are kept in the browser for each address. Save with Ctrl+S to keep a file.

## Guides

- [Turn an STL or 3MF file into a product photo](https://gummianden.github.io/pathtraacer/guides/render-stl-3mf-product-photos/)
- [Eight product lighting setups](https://gummianden.github.io/pathtraacer/guides/product-lighting-setups/)
- [A free alternative to KeyShot](https://gummianden.github.io/pathtraacer/guides/free-keyshot-alternative/)
- [How path tracing works in a browser](https://gummianden.github.io/pathtraacer/guides/path-tracing-in-the-browser/)

## Host it for others

The folder holds only static files. There is no server code, database or login, and no keys to protect.

- Upload everything except `.git`, `.github`, `server` and `stats`.
- Use HTTPS. Browsers switch off the denoiser on plain HTTP addresses.
- `index.html` carries a security policy that lets the page load only its own files. If you change a script inside `index.html`, run `python3 server/update-csp.py` afterwards. If you add a service from another address, add that address to the policy.
- If your host lets you set headers, add `X-Content-Type-Options: nosniff` and `Content-Security-Policy: frame-ancestors 'self'`.
- Give it an address of its own if you can. Pages that share an address also share stored scenes.

Found a security problem? See [SECURITY.md](SECURITY.md).

## Change it

There is no build step. Edit a file and reload the page.

| File | What it does |
| --- | --- |
| `index.html` | Layout and styles |
| `app.js` | The scene, tools, rendering and saving |
| `look.js` | Colour and film look |
| `layers.js`, `bakegpu.js` | Texture layers |
| `anim.js` | Camera moves and video |
| `export.js` | File formats and passes |
| `data.js` | Materials, environments and props |
| `vendor/` | Libraries, all bundled |
| `server/` | The small local web server |
| `examples/site-pictures/` | Scripts that render the pictures on the website. With Node.js: `node examples/site-pictures/render.js . A0-3` |

## Licence

MIT, see `LICENSE`. Libraries and scanned data have their own licences, listed in `THIRD-PARTY.md`.
