// Bakes a material's texture layers on the GPU: one shader pass per layer, ping-ponging between two
// three-attachment render targets (colour, roughness, normal). A 2K stack of several layers takes a few
// milliseconds, so the result can follow a slider live.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { kindOf, loadImage, patCanvas } from './layers.js';

const BLEND_ID = {
	'source-over': 0, multiply: 1, screen: 2, overlay: 3, 'soft-light': 4, 'hard-light': 5, darken: 6, lighten: 7,
	'color-dodge': 8, 'color-burn': 9, difference: 10, lighter: 11, hue: 12, saturation: 13, color: 14, luminosity: 15,
};

const VERT = 'out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const LAYER_FRAG = /* glsl */`
precision highp float;
in vec2 vUv;
layout(location = 0) out vec4 oC;
layout(location = 1) out vec4 oR;
layout(location = 2) out vec4 oN;
uniform sampler2D tPC, tPR, tPN;          // previous colour (sRGB values), roughness, normal xy
uniform sampler2D tA, tB, tC;             // colour or mask, normal, roughness of this layer
uniform int uKind;                         // 0 surface, 1 wear, 2 pattern
uniform float uF; uniform vec2 uOff; uniform int uRot; uniform float uTexel;
uniform int uBlend; uniform float uOpacity;
uniform vec3 uTint; uniform float uTintAmt; uniform int uTintMode; uniform float uMean;
uniform float uRoughAmt, uRoughMul;
uniform bool uColorOn, uRoughOn, uInvert; uniform vec3 uColor; uniform float uRough, uBump, uLevel, uContrast, uBumpK;

vec2 rot(vec2 p, int r) { return r == 1 ? vec2(p.y, -p.x) : r == 2 ? -p : r == 3 ? vec2(-p.y, p.x) : p; }
vec2 unrot(vec2 v, int r) { return r == 1 ? vec2(-v.y, v.x) : r == 2 ? -v : r == 3 ? vec2(v.y, -v.x) : v; }
vec2 lc(vec2 uv) { return rot(uv / uF, uRot) + uOff; }

float lum(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
vec3 clipColor(vec3 c) { float l = lum(c), n = min(min(c.r, c.g), c.b), x = max(max(c.r, c.g), c.b);
	if (n < 0.0) c = l + (c - l) * l / max(l - n, 1e-5); if (x > 1.0) c = l + (c - l) * (1.0 - l) / max(x - l, 1e-5); return c; }
vec3 setLum(vec3 c, float l) { return clipColor(c + (l - lum(c))); }
float sat(vec3 c) { return max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b); }
vec3 setSat(vec3 c, float s) { float mx = max(max(c.r, c.g), c.b), mn = min(min(c.r, c.g), c.b);
	return mx > mn ? (c - mn) * s / (mx - mn) : vec3(0.0); }
float softL(float b, float s) { float d = b <= 0.25 ? ((16.0 * b - 12.0) * b + 4.0) * b : sqrt(b);
	return s <= 0.5 ? b - (1.0 - 2.0 * s) * b * (1.0 - b) : b + (2.0 * s - 1.0) * (d - b); }
float hardL(float b, float s) { return s <= 0.5 ? b * 2.0 * s : 1.0 - (1.0 - b) * (1.0 - (2.0 * s - 1.0)); }
vec3 blend(vec3 b, vec3 s, int m) {
	if (m == 1) return b * s;
	if (m == 2) return b + s - b * s;
	if (m == 3) return vec3(hardL(s.r, b.r), hardL(s.g, b.g), hardL(s.b, b.b));
	if (m == 4) return vec3(softL(b.r, s.r), softL(b.g, s.g), softL(b.b, s.b));
	if (m == 5) return vec3(hardL(b.r, s.r), hardL(b.g, s.g), hardL(b.b, s.b));
	if (m == 6) return min(b, s);
	if (m == 7) return max(b, s);
	if (m == 8) return min(vec3(1.0), b / max(1.0 - s, vec3(1e-4)));
	if (m == 9) return 1.0 - min(vec3(1.0), (1.0 - b) / max(s, vec3(1e-4)));
	if (m == 10) return abs(b - s);
	if (m == 12) return setLum(setSat(s, sat(b)), lum(b));
	if (m == 13) return setLum(setSat(b, sat(s)), lum(b));
	if (m == 14) return setLum(s, lum(b));
	if (m == 15) return setLum(b, lum(s));
	return s;
}
float maskAt(vec2 uv) {
	float v = texture(tA, lc(uv)).r;
	if (uInvert) v = 1.0 - v;
	return clamp(0.5 + (v - uLevel) * uContrast, 0.0, 1.0);
}
void main() {
	vec3 c = texture(tPC, vUv).rgb; float r = texture(tPR, vUv).r; vec2 n = texture(tPN, vUv).xy;
	vec2 q = lc(vUv);
	float o = uOpacity;
	if (uKind == 0) {
		vec3 s = texture(tA, q).rgb;
		if (uTintAmt > 0.0) {
			vec3 t = uTintMode == 1 ? s * uTint : uTint * (dot(s, vec3(0.2126, 0.7152, 0.0722)) / uMean);
			s = mix(s, clamp(t, 0.0, 1.0), uTintAmt);
		}
		c = uBlend == 11 ? min(c + s * o, 1.0) : mix(c, blend(c, s, uBlend), o);
		if (uRoughAmt > 0.0) r = mix(r, clamp(texture(tC, q).r * uRoughMul, 0.0, 1.0), o * uRoughAmt);
		vec2 sn = unrot(texture(tB, q).xy * 2.0 - 1.0, uRot);
		n = mix(n, sn * uBump, o);
	} else {
		float m = maskAt(vUv);
		if (uColorOn) { float a = m * o; c = uBlend == 11 ? min(c + uColor * a, 1.0) : mix(c, blend(c, uColor, uBlend), a); }
		if (uRoughOn) r = mix(r, uRough, m * o);
		if (uBump != 0.0) {
			if (uKind == 1) n += unrot(texture(tB, q).xy * 2.0 - 1.0, uRot) * uBump * o;
			else {
				float dx = maskAt(vUv + vec2(uTexel, 0.0)) - maskAt(vUv - vec2(uTexel, 0.0));
				float dy = maskAt(vUv + vec2(0.0, uTexel)) - maskAt(vUv - vec2(0.0, uTexel));
				n -= vec2(dx, dy) * uBumpK;
			}
		}
	}
	oC = vec4(c, 1.0); oR = vec4(r, r, r, 1.0); oN = vec4(n, 0.0, 1.0);
}`;

const OUT_FRAG = /* glsl */`
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D tC, tR, tN; uniform int uWhich;
vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
void main() {
	if (uWhich == 0) o = vec4(toLinear(texture(tC, vUv).rgb), 1.0);       // written to an sRGB target
	else if (uWhich == 1) { float r = texture(tR, vUv).r; o = vec4(r, r, r, 1.0); }
	else { vec2 n = texture(tN, vUv).xy; vec3 v = normalize(vec3(n, 1.0)); o = vec4(v * 0.5 + 0.5, 1.0); }
}`;
// copies a finished map as 8-bit values; sampling an sRGB target gives linear light, so colour is encoded again
const COPY_FRAG = /* glsl */`
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D t; uniform bool uSRGB;
void main() {
	vec3 c = texture(t, vUv).rgb;
	if (uSRGB) c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
	o = vec4(c, 1.0);
}`;

const INIT_FRAG = /* glsl */`
precision highp float;
layout(location = 0) out vec4 oC; layout(location = 1) out vec4 oR; layout(location = 2) out vec4 oN;
uniform vec3 uC; uniform float uR;
void main() { oC = vec4(uC, 1.0); oR = vec4(uR, uR, uR, 1.0); oN = vec4(0.0, 0.0, 0.0, 1.0); }`;

function shader(frag, uniforms) {
	return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'in vec3 position; in vec2 uv;\n' + VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
}
const layerMat = shader(LAYER_FRAG, {
	tPC: { value: null }, tPR: { value: null }, tPN: { value: null }, tA: { value: null }, tB: { value: null }, tC: { value: null },
	uKind: { value: 0 }, uF: { value: 1 }, uOff: { value: new THREE.Vector2() }, uRot: { value: 0 }, uTexel: { value: 1 / 2048 },
	uBlend: { value: 0 }, uOpacity: { value: 1 }, uTint: { value: new THREE.Color() }, uTintAmt: { value: 0 }, uTintMode: { value: 0 }, uMean: { value: 0.5 },
	uRoughAmt: { value: 1 }, uRoughMul: { value: 1 }, uColorOn: { value: true }, uRoughOn: { value: true }, uInvert: { value: false },
	uColor: { value: new THREE.Color() }, uRough: { value: 0.5 }, uBump: { value: 1 }, uLevel: { value: 0.5 }, uContrast: { value: 1 }, uBumpK: { value: 1 },
});
const initMat = shader(INIT_FRAG, { uC: { value: new THREE.Color() }, uR: { value: 0.5 } });
const outMat = shader(OUT_FRAG, { tC: { value: null }, tR: { value: null }, tN: { value: null }, uWhich: { value: 0 } });
const copyMat = shader(COPY_FRAG, { t: { value: null }, uSRGB: { value: false } });
const quad = new FullScreenQuad(layerMat);

// ping-pong targets, shared by every material and kept per size
const POOL = new Map();
function pingPong(N) {
	if (!POOL.has(N)) {
		const mk = () => { const t = new THREE.WebGLRenderTarget(N, N, { count: 3, type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: false });
			for (const x of t.textures) { x.wrapS = x.wrapT = THREE.RepeatWrapping; } return t; };
		POOL.set(N, [mk(), mk()]);
	}
	return POOL.get(N);
}

// textures of the sources, uploaded once
const TEX = new Map(), MEAN = new Map();
function texOf(key, img) {
	if (!TEX.has(key)) {
		const t = img instanceof HTMLCanvasElement ? new THREE.CanvasTexture(img) : new THREE.Texture(img);
		t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
		t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
		TEX.set(key, t);
	}
	return TEX.get(key);
}
function meanLum(key, img) {
	if (!MEAN.has(key)) {
		const c = document.createElement('canvas'); c.width = c.height = 32;
		const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 32, 32);
		const d = g.getImageData(0, 0, 32, 32).data; let s = 0;
		for (let i = 0; i < d.length; i += 4) s += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
		MEAN.set(key, Math.max(0.03, s / 1024));
	}
	return MEAN.get(key);
}
const blank = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); blank.needsUpdate = true;

export async function loadSources(layers, N) {
	const out = [];
	for (const L of layers) {
		const [k, id] = L.src.split(':');
		try {
			if (k === 'tex') {
				const [d, n, r] = await Promise.all(['diff', 'nor', 'rough'].map(m => loadImage(`tex/${id}/${m}.jpg`)));
				out.push({ A: texOf(`tex/${id}/diff`, d), B: texOf(`tex/${id}/nor`, n), C: texOf(`tex/${id}/rough`, r), mean: meanLum(`tex/${id}/diff`, d) });
			} else if (k === 'wear') {
				const [m, n] = await Promise.all(['mask', 'nor'].map(x => loadImage(`wear/${id}/${x}.jpg`)));
				out.push({ A: texOf(`wear/${id}/mask`, m), B: texOf(`wear/${id}/nor`, n), C: blank, mean: 0.5 });
			} else {
				out.push({ A: texOf(`pat/${id}`, patCanvas(id, 2048)), B: blank, C: blank, mean: 0.5 });
			}
		} catch (e) { out.push(null); }
	}
	return out;
}

// targets that hold the finished maps for one material
export function makeTargets(N) {
	const mk = srgb => {
		const t = new THREE.WebGLRenderTarget(N, N, { depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace, anisotropy: 8 });
		t.texture.wrapS = t.texture.wrapT = THREE.RepeatWrapping; t.texture.anisotropy = 8;
		return t;
	};
	return { color: mk(true), rough: mk(false), normal: mk(false), size: N };
}

// run the stack: layers must already have their _f (share of the canvas per repeat) set
export function bakeGPU(renderer, p, sources, out) {
	const N = out.size, [A, B] = pingPong(N);
	const prevT = renderer.getRenderTarget(), prevAC = renderer.autoClear;
	renderer.autoClear = false;
	initMat.uniforms.uC.value.set(p.color).convertLinearToSRGB(); initMat.uniforms.uR.value = Math.min(1, Math.max(0, p.roughness));
	// Color.set() turns a hex string into linear values; the bake works on sRGB values like an image editor
	quad.material = initMat; renderer.setRenderTarget(A); quad.render(renderer);
	let src = A, dst = B;
	const layers = p.layers.filter(L => L.on);
	const U = layerMat.uniforms;
	layers.forEach((L, i) => {
		const s = sources[p.layers.indexOf(L)];
		if (!s) return;
		const kind = kindOf(L.src);
		U.tPC.value = src.textures[0]; U.tPR.value = src.textures[1]; U.tPN.value = src.textures[2];
		U.tA.value = s.A; U.tB.value = s.B; U.tC.value = s.C;
		U.uKind.value = kind === 'tex' ? 0 : kind === 'wear' ? 1 : 2;
		U.uF.value = L._f || 1 / (L.tiles || 1); U.uOff.value.set(L.offX, L.offY); U.uRot.value = ((L.rot / 90) | 0) % 4; U.uTexel.value = 1 / N;
		U.uBlend.value = BLEND_ID[L.blend] ?? 0; U.uOpacity.value = L.opacity;
		U.uTint.value.set(L.tint).convertLinearToSRGB(); U.uTintAmt.value = L.tintAmt; U.uTintMode.value = L.tintMode === 'multiply' ? 1 : 0; U.uMean.value = s.mean;
		U.uRoughAmt.value = L.roughAmt; U.uRoughMul.value = L.roughMul;
		U.uColorOn.value = !!L.colorOn; U.uRoughOn.value = !!L.roughOn; U.uInvert.value = !!L.invert;
		U.uColor.value.set(L.color).convertLinearToSRGB(); U.uRough.value = L.rough; U.uBump.value = L.bump; U.uLevel.value = L.level; U.uContrast.value = L.contrast;
		U.uBumpK.value = L.bump * L.opacity * N / 512 * 0.75;
		quad.material = layerMat; renderer.setRenderTarget(dst); quad.render(renderer);
		[src, dst] = [dst, src];
	});
	const O = outMat.uniforms;
	O.tC.value = src.textures[0]; O.tR.value = src.textures[1]; O.tN.value = src.textures[2];
	quad.material = outMat;
	for (const [w, t] of [[0, out.color], [1, out.rough], [2, out.normal]]) { O.uWhich.value = w; renderer.setRenderTarget(t); quad.render(renderer); }
	out.done = true;
	renderer.setRenderTarget(prevT); renderer.autoClear = prevAC;
	return out;
}

// small previews of the three maps for the panel and the swatch
// copies of the baked maps as plain canvases: 72 px for the material swatches, larger for the second viewport,
// which has its own WebGL context and cannot sample this renderer's render targets
const READ = new Map();
function readOut(renderer, out, n) {
	if (!READ.has(n)) READ.set(n, new THREE.WebGLRenderTarget(n, n, { depthBuffer: false }));
	const T = READ.get(n), prevT = renderer.getRenderTarget(), U = copyMat.uniforms;
	// read the material's own finished maps: the ping-pong targets are shared and hold whichever material baked last
	quad.material = copyMat;
	const res = {}, px = new Uint8Array(n * n * 4), row = n * 4;
	for (const k of ['color', 'rough', 'normal']) {
		U.t.value = out[k].texture; U.uSRGB.value = k === 'color'; renderer.setRenderTarget(T); quad.render(renderer);
		renderer.readRenderTargetPixels(T, 0, 0, n, n, px);
		const c = document.createElement('canvas'); c.width = c.height = n;
		const g = c.getContext('2d'), im = g.createImageData(n, n);
		for (let y = 0; y < n; y++) im.data.set(px.subarray((n - 1 - y) * row, (n - y) * row), y * row);
		g.putImageData(im, 0, 0); res[k] = c;
	}
	renderer.setRenderTarget(prevT);
	return res;
}
export function previews(renderer, out) { return readOut(renderer, out, 72); }
export function proxies(renderer, out, n = 512) { return readOut(renderer, out, Math.min(n, out.size)); }
