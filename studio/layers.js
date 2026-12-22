// Material layers: a stack of tileable PBR surfaces, wear masks and procedural patterns,
// baked into one colour, roughness and normal map per material (the path tracer uses those maps directly).
//
// Every source tiles seamlessly. A layer can only repeat a whole number of times inside the material's
// tile, turn in 90° steps and shift by a fraction of its own repeat, so the baked result tiles too.

export const SURFACES = [
	// Poly Haven (CC0)
	{ id: 'concrete_floor_02', name: 'Concrete floor', group: 'Stone' },
	{ id: 'painted_concrete', name: 'Painted concrete', group: 'Stone' },
	{ id: 'grey_plaster', name: 'Grey plaster', group: 'Stone' },
	{ id: 'terrazzo_tiles', name: 'Terrazzo', group: 'Stone' },
	{ id: 'marble_01', name: 'Marble', group: 'Stone' },
	{ id: 'oak_veneer_01', name: 'Oak veneer', group: 'Wood' },
	{ id: 'american_walnut_veneer', name: 'Walnut veneer', group: 'Wood' },
	{ id: 'brown_leather', name: 'Brown leather', group: 'Fabric & leather' },
	{ id: 'leather_white', name: 'White leather', group: 'Fabric & leather' },
	{ id: 'denim_fabric', name: 'Denim', group: 'Fabric & leather' },
	{ id: 'hessian_230', name: 'Hessian / linen', group: 'Fabric & leather' },
	{ id: 'knitted_fleece', name: 'Knitted wool', group: 'Fabric & leather' },
	{ id: 'rubber_tiles', name: 'Rubber mat', group: 'Plastic & rubber' },
	// ambientCG (CC0)
	{ id: 'Plastic006', name: 'Grained plastic', group: 'Plastic & rubber' },
	{ id: 'Plastic010', name: 'Matte plastic', group: 'Plastic & rubber' },
	{ id: 'Plastic013A', name: 'Smooth plastic', group: 'Plastic & rubber' },
	{ id: 'Rubber004', name: 'Rubber', group: 'Plastic & rubber' },
	{ id: 'Fabric004', name: 'Carbon fibre', group: 'Plastic & rubber' },
	{ id: 'Metal009', name: 'Brushed metal', group: 'Metal' },
	{ id: 'Metal027', name: 'Powder coat', group: 'Metal' },
];

// ambientCG (CC0) wear: a mask of where the wear is, plus its own normal map
export const WEAR = [
	{ id: 'Fingerprints005', name: 'Fingerprints, light', d: { rough: 0.55, colorOn: false, bump: 0.3, opacity: 0.8 } },
	{ id: 'Fingerprints001', name: 'Fingerprints, smudgy', d: { rough: 0.6, colorOn: false, bump: 0.3, opacity: 0.6 } },
	{ id: 'Fingerprints002', name: 'Fingerprints, many', d: { rough: 0.6, colorOn: false, bump: 0.3, opacity: 0.6 } },
	{ id: 'Scratches001', name: 'Scratches, brushed lines', d: { rough: 0.45, colorOn: true, color: '#d9d9d9', blend: 'screen', bump: 1, opacity: 0.7 } },
	{ id: 'Scratches002', name: 'Scratches, swirls', d: { rough: 0.45, colorOn: true, color: '#d9d9d9', blend: 'screen', bump: 1, opacity: 0.7 } },
	{ id: 'Scratches003', name: 'Scratches, random', d: { rough: 0.45, colorOn: true, color: '#d9d9d9', blend: 'screen', bump: 1, opacity: 0.7 } },
	{ id: 'Scratches005', name: 'Scratches, fine', d: { rough: 0.4, colorOn: true, color: '#d9d9d9', blend: 'screen', bump: 1, opacity: 0.7 } },
	{ id: 'Smear002', name: 'Smears, wiped', d: { rough: 0.6, colorOn: false, bump: 0.4, opacity: 0.7 } },
	{ id: 'Smear004', name: 'Smears, streaky', d: { rough: 0.6, colorOn: false, bump: 0.4, opacity: 0.7 } },
	{ id: 'SurfaceImperfections014', name: 'Dust', d: { rough: 0.9, colorOn: true, color: '#c9c3b8', bump: 0.3, opacity: 0.5 } },
	{ id: 'SurfaceImperfections003', name: 'Streaks and stains', d: { rough: 0.7, colorOn: true, color: '#6b6258', blend: 'multiply', bump: 0.2, opacity: 0.35 } },
	{ id: 'SurfaceImperfections008', name: 'Cloudy grime', d: { rough: 0.75, colorOn: true, color: '#7a7268', blend: 'multiply', bump: 0.2, opacity: 0.3 } },
];

// procedural height patterns on the unit square; all periodic in u and v
const fr = x => x - Math.floor(x);
const tri = x => 1 - Math.abs(2 * fr(x) - 1);
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function lattice(n, seed) { let s = seed; const a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) { s = (s * 16807) % 2147483647; a[i] = s / 2147483647; } return a; }
// value noise with nx by ny cells over the unit square, wrapping so it tiles
function vnoise(L, nx, ny, u, v) {
	const x = u * nx, y = v * ny, xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
	const g = (i, j) => L[(((j % ny + ny) % ny) * nx + ((i % nx + nx) % nx)) % L.length];
	const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
	const a = g(xi, yi) + (g(xi + 1, yi) - g(xi, yi)) * sx, b = g(xi, yi + 1) + (g(xi + 1, yi + 1) - g(xi, yi + 1)) * sx;
	return a + (b - a) * sy;
}
function cells(n, seed) { const L = lattice(n * 2, seed); return (u, v) => {
	const x = u * n, y = v * n, xi = Math.floor(x), yi = Math.floor(y); let d1 = 9, d2 = 9;
	for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
		const ci = ((xi + i) % n + n) % n, cj = ((yi + j) % n + n) % n;
		const px = xi + i + L[(cj * n + ci) * 2 % L.length], py = yi + j + L[(cj * n + ci) * 2 % L.length + 1] ;
		const d = Math.hypot(px - x, py - y);
		if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
	}
	return [d1, d2];
}; }
const LN = lattice(64, 7), LG = lattice(256, 3), LB = lattice(512, 11);
const CV = cells(8, 5), CH = cells(14, 9);
export const PATTERNS = [
	{ id: 'knurl', name: 'Diamond knurl', f: (u, v) => Math.min(tri(12 * (u + v)), tri(12 * (u - v))), d: { colorOn: false, bump: 1.5 } },
	{ id: 'ribs', name: 'Fine ribs', f: (u, v) => 0.5 + 0.5 * Math.sin(2 * Math.PI * 24 * u), d: { colorOn: false, bump: 1 } },
	{ id: 'brushed', name: 'Brushed grain', f: (u, v) => 0.6 * vnoise(LB, 512, 8, u, v) + 0.4 * vnoise(LB, 256, 4, u + 0.37, v), d: { colorOn: false, bump: 0.4, rough: 0.35, roughOn: true, opacity: 0.6 } },
	{ id: 'grain', name: 'Fine grain', f: (u, v) => 0.6 * vnoise(LG, 256, 256, u, v) + 0.4 * vnoise(LG, 128, 128, u + 0.3, v + 0.7), d: { colorOn: false, bump: 0.5 } },
	{ id: 'noise', name: 'Soft noise', f: (u, v) => 0.5 * vnoise(LN, 8, 8, u, v) + 0.3 * vnoise(LN, 16, 16, u, v) + 0.2 * vnoise(LN, 32, 32, u, v), d: { colorOn: true, color: '#000000', blend: 'soft-light', opacity: 0.4, bump: 0.3 } },
	{ id: 'hammered', name: 'Hammered', f: (u, v) => { const [d] = CV(u, v); return Math.min(1, d * 1.4); }, d: { colorOn: false, bump: 1.2 } },
	{ id: 'cells', name: 'Cells', f: (u, v) => { const [a, b] = CH(u, v); return sstep(0.02, 0.09, b - a); }, d: { colorOn: true, color: '#202020', blend: 'multiply', opacity: 0.6, bump: 0.6 } },
	{ id: 'stripes', name: 'Stripes', f: (u, v) => sstep(0.46, 0.54, tri(8 * u)), d: { colorOn: true, color: '#ffffff', bump: 0 } },
	{ id: 'pinstripe', name: 'Pinstripes', f: (u, v) => sstep(0.9, 0.96, tri(16 * u)), d: { colorOn: true, color: '#ffffff', bump: 0.2 } },
	{ id: 'checker', name: 'Checker', f: (u, v) => ((Math.floor(8 * u) + Math.floor(8 * v)) % 2), d: { colorOn: true, color: '#000000', blend: 'multiply', opacity: 0.5, bump: 0 } },
	{ id: 'grid', name: 'Grid lines', f: (u, v) => Math.max(sstep(0.93, 0.97, tri(8 * u)), sstep(0.93, 0.97, tri(8 * v))), d: { colorOn: true, color: '#000000', bump: -0.6, opacity: 0.6 } },
	{ id: 'dots', name: 'Dots', f: (u, v) => 1 - sstep(0.26, 0.3, Math.hypot(fr(8 * u) - 0.5, fr(8 * v) - 0.5)), d: { colorOn: true, color: '#000000', bump: 0.6 } },
	{ id: 'perforated', name: 'Perforated', f: (u, v) => sstep(0.2, 0.23, Math.hypot(fr(10 * u) - 0.5, fr(10 * v) - 0.5)), d: { colorOn: true, color: '#000000', blend: 'multiply', invert: true, bump: 1.5 } },
	{ id: 'waves', name: 'Waves', f: (u, v) => 0.5 + 0.5 * Math.sin(2 * Math.PI * (6 * v + 0.35 * Math.sin(2 * Math.PI * 2 * u))), d: { colorOn: false, bump: 0.8 } },
	{ id: 'bricks', name: 'Tiles', f: (u, v) => { const row = Math.floor(8 * v); const x = fr(4 * u + (row % 2) * 0.5); return Math.min(sstep(0, 0.04, Math.min(x, 1 - x)), sstep(0, 0.08, Math.min(fr(8 * v), 1 - fr(8 * v)))); }, d: { colorOn: true, color: '#000000', blend: 'multiply', invert: true, opacity: 0.5, bump: 1 } },
];

export const BLENDS = [
	['source-over', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'], ['soft-light', 'Soft light'],
	['hard-light', 'Hard light'], ['darken', 'Darken'], ['lighten', 'Lighten'], ['color-dodge', 'Colour dodge'], ['color-burn', 'Colour burn'],
	['difference', 'Difference'], ['lighter', 'Add'], ['hue', 'Hue'], ['saturation', 'Saturation'], ['color', 'Colour'], ['luminosity', 'Luminosity'],
];
export const blendName = b => (BLENDS.find(x => x[0] === b) || BLENDS[0])[1];

export function kindOf(src) { return src.split(':')[0]; }
export function infoOf(src) {
	const [k, id] = src.split(':');
	if (k === 'tex') { const s = SURFACES.find(x => x.id === id); return { kind: 'surf', name: s ? s.name : id, thumb: `tex/${id}/thumb.jpg` }; }
	if (k === 'wear') { const s = WEAR.find(x => x.id === id); return { kind: 'wear', name: s ? s.name : id, thumb: `wear/${id}/thumb.jpg` }; }
	const s = PATTERNS.find(x => x.id === id); return { kind: 'pat', name: s ? s.name : id, thumb: patThumb(id) };
}

let lid = Date.now() % 1e6;
export function newLayer(src) {
	const k = kindOf(src), id = src.split(':')[1];
	const L = {
		id: 'l' + (lid++).toString(36), src, on: true, blend: 'source-over', opacity: 1,
		tiles: 1, rot: 0, offX: 0, offY: 0,
		tint: '#ffffff', tintAmt: 0, tintMode: 'colorize', roughAmt: 1, roughMul: 1,
		colorOn: true, color: '#ffffff', roughOn: true, rough: 0.5, bump: 1,
		invert: false, level: 0.5, contrast: 1,
	};
	if (k === 'wear') Object.assign(L, { tiles: 1 }, WEAR.find(x => x.id === id)?.d);
	if (k === 'pat') Object.assign(L, { roughOn: false }, PATTERNS.find(x => x.id === id)?.d);
	return L;
}

// ------------------------------------------------------------------ sources

const IMG = new Map();
export function loadImage(url) {
	if (!IMG.has(url)) IMG.set(url, new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = () => { IMG.delete(url); rej(new Error('Could not load ' + url)); }; i.src = url; }));
	return IMG.get(url);
}
const PAT = new Map();
export function patCanvas(id, size = 1024) {
	const key = id + size;
	if (PAT.has(key)) return PAT.get(key);
	const def = PATTERNS.find(x => x.id === id) || PATTERNS[0];
	const c = document.createElement('canvas'); c.width = c.height = size;
	const g = c.getContext('2d'), im = g.createImageData(size, size), d = im.data;
	for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
		const h = Math.max(0, Math.min(1, def.f((x + 0.5) / size, (y + 0.5) / size)));
		const i = (y * size + x) * 4; d[i] = d[i + 1] = d[i + 2] = h * 255; d[i + 3] = 255;
	}
	g.putImageData(im, 0, 0);
	PAT.set(key, c);
	return c;
}
const THUMB = new Map();
export function patThumb(id) {
	if (!THUMB.has(id)) {
		const c = document.createElement('canvas'); c.width = c.height = 96;
		c.getContext('2d').drawImage(patCanvas(id, 256), 0, 0, 96, 96);
		THUMB.set(id, c.toDataURL());
	}
	return THUMB.get(id);
}
async function sourceMaps(src, N) {
	const [k, id] = src.split(':');
	if (k === 'tex') { const [diff, nor, rough] = await Promise.all(['diff', 'nor', 'rough'].map(m => loadImage(`tex/${id}/${m}.jpg`))); return { diff, nor, rough }; }
	if (k === 'wear') { const [mask, nor] = await Promise.all(['mask', 'nor'].map(m => loadImage(`wear/${id}/${m}.jpg`))); return { mask, nor }; }
	return { mask: patCanvas(id, Math.min(2048, N)), height: true };
}
export function preload(layers) { for (const L of layers || []) sourceMaps(L.src, 1024).catch(() => {}); }

// ------------------------------------------------------------------ baking

function canvas(N) { const c = document.createElement('canvas'); c.width = c.height = N; return c; }
// draw a tileable image across N px at the layer's own size, turned and shifted
function tiled(img, L, N) {
	const c = canvas(N), g = c.getContext('2d');
	// _f: share of the canvas one repeat covers (set by the app); whole repeats when the bake itself tiles
	const iw = img.width || img.naturalWidth, P = L._f ? N * L._f : N / L.tiles;
	const pat = g.createPattern(img, 'repeat');
	pat.setTransform(new DOMMatrix().translate(L.offX * P, L.offY * P).rotate(L.rot).scale(P / iw));
	g.fillStyle = pat; g.fillRect(0, 0, N, N);
	return g.getImageData(0, 0, N, N);
}
const hex = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function maskValues(id, L) {
	const d = id.data, n = d.length / 4, m = new Float32Array(n);
	for (let i = 0; i < n; i++) {
		let v = d[i * 4] / 255;
		if (L.invert) v = 1 - v;
		m[i] = Math.min(1, Math.max(0, 0.5 + (v - L.level) * L.contrast));
	}
	return m;
}

// bake p.layers over the base colour and roughness into three square canvases
export async function bakeLayers(p, N, isStale) {
	const layers = (p.layers || []).filter(L => L.on);
	const maps = await Promise.all(layers.map(L => sourceMaps(L.src, N).catch(() => null)));
	if (isStale()) return null;
	const C = canvas(N), cg = C.getContext('2d');
	cg.fillStyle = p.color; cg.fillRect(0, 0, N, N);
	const R = canvas(N), rg = R.getContext('2d');
	const r0 = Math.round(Math.min(1, Math.max(0, p.roughness)) * 255);
	rg.fillStyle = `rgb(${r0},${r0},${r0})`; rg.fillRect(0, 0, N, N);
	const NX = new Float32Array(N * N), NY = new Float32Array(N * N);
	const T = canvas(N), tg = T.getContext('2d');
	for (let li = 0; li < layers.length; li++) {
		const L = layers[li], M = maps[li];
		if (!M) continue;
		const kind = kindOf(L.src), o = L.opacity;
		const rad = L.rot * Math.PI / 180, cr = Math.round(Math.cos(rad)), sr = Math.round(Math.sin(rad));
		if (kind === 'tex') {
			// colour, with optional tint
			const D = tiled(M.diff, L, N), d = D.data;
			if (L.tintAmt > 0) {
				const [tr, tgc, tb] = hex(L.tint), a = L.tintAmt;
				let mean = 0; for (let i = 0; i < d.length; i += 64) mean += lum(d[i], d[i + 1], d[i + 2]); mean = Math.max(8, mean / (d.length / 64));
				for (let i = 0; i < d.length; i += 4) {
					let r, g, b;
					if (L.tintMode === 'multiply') { r = d[i] * tr / 255; g = d[i + 1] * tgc / 255; b = d[i + 2] * tb / 255; }
					else { const k = lum(d[i], d[i + 1], d[i + 2]) / mean; r = tr * k; g = tgc * k; b = tb * k; }
					d[i] += (r - d[i]) * a; d[i + 1] += (g - d[i + 1]) * a; d[i + 2] += (b - d[i + 2]) * a;
				}
			}
			tg.putImageData(D, 0, 0);
			cg.globalCompositeOperation = L.blend; cg.globalAlpha = o; cg.drawImage(T, 0, 0);
			cg.globalCompositeOperation = 'source-over'; cg.globalAlpha = 1;
			// roughness from the texture, scaled
			if (L.roughAmt > 0) {
				const RD = tiled(M.rough, L, N), rd = RD.data;
				if (L.roughMul !== 1) for (let i = 0; i < rd.length; i += 4) rd[i] = rd[i + 1] = rd[i + 2] = Math.min(255, rd[i] * L.roughMul);
				tg.putImageData(RD, 0, 0);
				rg.globalAlpha = o * L.roughAmt; rg.drawImage(T, 0, 0); rg.globalAlpha = 1;
			}
			// normals replace what is below, in proportion to opacity
			const ND = tiled(M.nor, L, N).data, w = L.bump;
			for (let i = 0, j = 0; j < NX.length; i += 4, j++) {
				let x = ND[i] / 127.5 - 1, y = ND[i + 1] / 127.5 - 1;
				const xr = x * cr + y * sr, yr = -x * sr + y * cr;
				NX[j] = NX[j] * (1 - o) + xr * w * o; NY[j] = NY[j] * (1 - o) + yr * w * o;
			}
		} else {
			const mv = maskValues(tiled(M.mask, L, N), L);
			if (L.colorOn) {
				const [fr2, fg2, fb2] = hex(L.color), F = tg.createImageData(N, N), f = F.data;
				for (let j = 0, i = 0; j < mv.length; j++, i += 4) { f[i] = fr2; f[i + 1] = fg2; f[i + 2] = fb2; f[i + 3] = mv[j] * 255; }
				tg.putImageData(F, 0, 0);
				cg.globalCompositeOperation = L.blend; cg.globalAlpha = o; cg.drawImage(T, 0, 0);
				cg.globalCompositeOperation = 'source-over'; cg.globalAlpha = 1;
			}
			if (L.roughOn) {
				const v = Math.round(Math.min(1, Math.max(0, L.rough)) * 255), F = tg.createImageData(N, N), f = F.data;
				for (let j = 0, i = 0; j < mv.length; j++, i += 4) { f[i] = f[i + 1] = f[i + 2] = v; f[i + 3] = mv[j] * 255; }
				tg.putImageData(F, 0, 0);
				rg.globalAlpha = o; rg.drawImage(T, 0, 0); rg.globalAlpha = 1;
			}
			if (L.bump) {
				if (kind === 'wear') {
					// the wear's own normal map adds detail on top
					const ND = tiled(M.nor, L, N).data, w = L.bump * o;
					for (let i = 0, j = 0; j < NX.length; i += 4, j++) {
						const x = ND[i] / 127.5 - 1, y = ND[i + 1] / 127.5 - 1;
						NX[j] += (x * cr + y * sr) * w; NY[j] += (-x * sr + y * cr) * w;
					}
				} else {
					// patterns: slope of the masked height, wrapping at the edges so it tiles
					const k = L.bump * o * N / 512 * 1.5;
					for (let y = 0; y < N; y++) {
						const yu = ((y - 1 + N) % N) * N, yd = ((y + 1) % N) * N, row = y * N;
						for (let x = 0; x < N; x++) {
							const xl = (x - 1 + N) % N, xr = (x + 1) % N;
							NX[row + x] -= (mv[row + xr] - mv[row + xl]) * k;
							NY[row + x] += (mv[yd + x] - mv[yu + x]) * k;
						}
					}
				}
			}
		}
		if (isStale()) return null;
		if (li % 2 === 1) await new Promise(r => setTimeout(r));
	}
	const Nc = canvas(N), ng = Nc.getContext('2d'), NI = ng.createImageData(N, N), nd = NI.data;
	for (let j = 0, i = 0; j < NX.length; j++, i += 4) {
		const x = NX[j], y = NY[j], l = Math.hypot(x, y, 1);
		nd[i] = (x / l * 0.5 + 0.5) * 255; nd[i + 1] = (y / l * 0.5 + 0.5) * 255; nd[i + 2] = (1 / l * 0.5 + 0.5) * 255; nd[i + 3] = 255;
	}
	ng.putImageData(NI, 0, 0);
	return { color: C, rough: R, normal: Nc };
}
