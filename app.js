import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';
import { unzipSync } from 'three/addons/libs/fflate.module.js';
import { text, colour, plain, like, material, MAX_UNPACKED } from './safe.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { toCreasedNormals, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import { WebGLPathTracer, PhysicalCamera, PhysicalSpotLight, ShapedAreaLight } from 'three-gpu-pathtracer';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { HDRIS, BASE_MAT, CATALOG, MAT_UI, AMBIENCE, PRIMS } from './data.js';
import { SURFACES, WEAR, PATTERNS, BLENDS, blendName, infoOf, kindOf, newLayer, preload } from './layers.js';
import { loadSources, makeTargets, bakeGPU, previews, proxies as mapCopies } from './bakegpu.js';
import { sampleKeys, sortKeys, isClosed, MOVES, makeMove, videoWriter } from './anim.js';
import { png16, png8, exr, tiff32, zip, PASSES } from './export.js';
import { LOOK_DEF, LOOK_PRESETS, whiteBalance, makeDirt, renderBloom, bloomLevels, COMPOSE_FRAG } from './look.js';
import { GOBOS, paintGobo, goboThumb } from './gobos.js';
import { makePalette, makeShortcuts, modal } from './palette.js';
import { drawThumb, THUMB } from './matthumb.js';
import { makeStart, makeTour, makeChecklist, makeTips } from './guide.js';

RectAreaLightUniformsLib.init();
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

const $ = s => document.querySelector(s);
const deg = THREE.MathUtils.degToRad;
// Browsers slow timers to one a second (later one a minute) in a tab you are not looking at, and stop animation frames
// completely. Messages are not slowed down, so waiting on those keeps a render going at full speed in the background.
const _chan = new MessageChannel(), _waiting = [];
_chan.port1.onmessage = () => _waiting.shift()?.();
const yieldNow = () => new Promise(r => { _waiting.push(r); _chan.port2.postMessage(0); });
const nextFrame = () => new Promise(r => {
	if (document.hidden) { yieldNow().then(r); return; }
	const go = () => { cancelAnimationFrame(id); document.removeEventListener('visibilitychange', go); r(); };
	const id = requestAnimationFrame(go);
	document.addEventListener('visibilitychange', go);
});
// The viewports are drawn only when something can have changed. wake() asks for drawing for the next few milliseconds.
let wakeUntil = 0;
function wake(ms = 250) { wakeUntil = Math.max(wakeUntil, performance.now() + ms); }
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
let uidN = Date.now() % 1e6;
const uid = p => p + (uidN++).toString(36);

// ================================================================ settings

const DEF = {
	hdri: 'studio_small_09', envRot: 40, envInt: 1,
	bg: 'cyc', bgColor: '#202124', bgBlur: 0.25, bgInt: 1,
	floorOn: true, floorMat: '', previewShadow: 1, sweepR: 1400,
	focal: 85, dof: false, fstop: 5.6, autofocus: true, focus: 600, blades: 0, bladeRot: 0, anamorph: 1,
	turntable: false, ttSpeed: 1,
	denoise: true, dnStart: 16, dnMix: 0.8, dnLarge: false,
	pt: true, spp: 64, bounces: 3, scale: 1, tone: 'neutral', ev: 0.5, contrast: 1, sat: 1,
	aoOn: true, aoStr: 0.6, aoRad: 25, aoPT: true, aoPTStr: 0.3,
	resX: 1920, resY: 1080, resPct: 100, passe: 0.6, frameLine: true,
	views: [], split: false, cam2: null, focal2: 35,
	anim: { keys: [], dur: 6, fps: 30, ease: true, loop: true, vfmt: 'mp4', vspp: 64 },
	gizmo: 'translate', space: 'world', scaleLock: true, snap: false, snapMove: 10, snapRot: 15, showLights: true, ovAll: true, ov: { box: true, gizmo: true, lights: true, frame: true, hud: true, cam2: true, path: true, grid: false, toolbars: true },
	editMat: '', matCol: true, tab: 'scene',
	intro: { start: 0, hidden: false, done: {}, tips: {} },
};
const KEY = 'studio-v2', LKEY = 'studio-v2-lib';
const S = (() => {
	let saved = {};
	try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { /* storage unavailable */ }
	const o = Object.assign(structuredClone(DEF), saved);
	o.look = Object.assign(structuredClone(LOOK_DEF), saved.look || {});
	o.anim = Object.assign(structuredClone(DEF.anim), saved.anim || {});
	o.intro = Object.assign(structuredClone(DEF.intro), saved.intro || {});
	return o;
})();
let saveT = 0;
function save() {
	clearTimeout(saveT);
	saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } }, 300);
	autosave();
}

// ================================================================ renderer

const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x000000, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const world = new THREE.Group(); world.name = 'World';
scene.add(world);
const overlay = new THREE.Scene();

const camera = new PhysicalCamera(30, 1, 5, 60000);
camera.filmGauge = 36;
camera.position.set(250, 220, 450);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.09;
controls.screenSpacePanning = true;
controls.minDistance = 20;
controls.maxDistance = 12000;
controls.zoomSpeed = 0.8;

const pt = new WebGLPathTracer(renderer);
pt.tiles.set(2, 2);
pt.renderDelay = 140;
pt.minSamples = 1;
pt.fadeDuration = 0;
pt.filterGlossyFactor = 0.4;
pt.transmissiveBounces = 10;
// ---- device profile: phones and integrated graphics get lighter settings, big GPUs full quality
const DEVICE = (() => {
	const gl = renderer.getContext();
	let gpu = '';
	try { const x = gl.getExtension('WEBGL_debug_renderer_info'); gpu = x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch (e) { gpu = ''; }
	const ua = navigator.userAgent;
	const phone = /iPhone|iPod|Android.+Mobile/i.test(ua) || (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600);
	const tablet = !phone && (/iPad|Android/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua)));
	const discrete = /NVIDIA|GeForce|RTX|GTX|Quadro|Radeon(?!.*Vega 8)|\bAMD\b|Arc\b|Apple M\d (Pro|Max|Ultra)/i.test(gpu);
	const appleM = /Apple M\d/i.test(gpu);
	const kind = phone ? 'phone' : tablet ? 'tablet' : discrete ? 'discrete' : appleM ? 'apple' : 'integrated';
	const auto = kind === 'phone' ? 'low' : kind === 'tablet' || kind === 'integrated' ? 'balanced' : 'high';
	return { gpu: gpu.replace(/ANGLE \(|\)$|, or similar|Direct3D11 vs_5_0 ps_5_0, D3D11/g, '').trim(), kind, auto, floatBlend: !!gl.getExtension('EXT_float_blend'), maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE) };
})();
const PERF_PROFILES = {
	low: { name: 'Phone / low power', scale: 0.5, dpr: 1, tex: 1024, aoLive: false, tip: 'Half-resolution path tracing, 1K textures in the path tracer and no live AO. For phones and older laptops.' },
	balanced: { name: 'Balanced', scale: 0.75, dpr: 1.5, tex: 2048, aoLive: true, tip: 'Three-quarter resolution while you work. For laptops with built-in graphics, Apple M chips and tablets.' },
	high: { name: 'Full quality', scale: 1, dpr: 2, tex: 2048, aoLive: true, tip: 'Full resolution and sharp 2K textures. For dedicated graphics cards.' },
};
let PERF = PERF_PROFILES[(S.perf && S.perf !== 'auto') ? S.perf : DEVICE.auto] || PERF_PROFILES.high;
function applyPerf(first) {
	PERF = PERF_PROFILES[(S.perf && S.perf !== 'auto') ? S.perf : DEVICE.auto] || PERF_PROFILES.high;
	if (!first || S.scale == null || S.perfApplied !== (S.perf || 'auto')) { S.scale = PERF.scale; S.perfApplied = S.perf || 'auto'; }
	pt.renderScale = S.scale;
	pt.textureSize.set(PERF.tex, PERF.tex);
	if (!first) { layout(); markScene(); save(); }
}
pt.textureSize.set(PERF.tex, PERF.tex);
pt.renderToCanvas = false;
pt.enablePathTracing = false;
let ptReady = false;

// ================================================================ procedural textures

function makeLayerTex() {
	const W = 64, H = 2, d = new Uint8Array(W * H * 4);
	for (let x = 0; x < W; x++) {
		const t = 2 * (x + 0.5) / W - 1;
		const slope = clamp(-t / Math.sqrt(Math.max(1e-3, 1 - t * t)), -3, 3);
		for (let y = 0; y < H; y++) {
			const k = y === 0 ? 0 : 0.32;
			let nx = -k * slope, nz = 1;
			const l = Math.hypot(nx, nz); nx /= l; nz /= l;
			const i = (y * W + x) * 4;
			d[i] = Math.round((nx * 0.5 + 0.5) * 255); d[i + 1] = 128; d[i + 2] = Math.round((nz * 0.5 + 0.5) * 255); d[i + 3] = 255;
		}
	}
	const tex = new THREE.DataTexture(d, W, H, THREE.RGBAFormat);
	tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
	tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
	tex.generateMipmaps = true; tex.needsUpdate = true;
	return tex;
}
const layerTex = makeLayerTex();

function makeFadeTex() {
	const c = document.createElement('canvas'); c.width = c.height = 256;
	const g = c.getContext('2d');
	const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
	gr.addColorStop(0, '#fff'); gr.addColorStop(0.45, '#fff'); gr.addColorStop(1, '#000');
	g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
	return new THREE.CanvasTexture(c);
}

const texLoader = new THREE.TextureLoader();
function loadTex(url, srgb) {
	const t = texLoader.load(url, () => { t.needsUpdate = true; ptMaterials(true); requestAnimationFrame(() => updateSwatches()); });
	t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
	t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
	return t;
}

// ================================================================ baked soft floor shadow (live preview)

const SH = {
	rt: new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, depthBuffer: false }),
	k: 0, total: 480, per: 12, center: new THREE.Vector3(), size: 500, radius: 120, table: null,
};
const dummyTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); dummyTex.needsUpdate = true;
const shU = {
	uShadow: { value: SH.rt.texture },
	uShRect: { value: new THREE.Vector3(0, 0, 500) },
	uShNorm: { value: 0 },
	uShOn: { value: 1 },
};
const bakeScene = new THREE.Scene();
const bakeLight = new THREE.DirectionalLight(0xffffff, 1);
bakeLight.castShadow = true;
bakeLight.shadow.mapSize.set(2048, 2048);
bakeLight.shadow.bias = -0.0006;
bakeScene.add(bakeLight, bakeLight.target);
const catcher = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({
	color: 0xffffff, opacity: 1, transparent: true, depthTest: false, depthWrite: false,
	blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor,
	blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
}));
catcher.receiveShadow = true;
bakeScene.add(catcher);
const bakeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 20000);
const proxyMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
let proxies = [];

function buildLightTable(d) {
	const W = 256, H = 128, src = d.data, sw = d.width, sh = d.height;
	const half = d.type === THREE.HalfFloatType;
	let lut = null;
	if (half) { lut = new Float32Array(65536); for (let i = 0; i < 65536; i++) lut[i] = THREE.DataUtils.fromHalfFloat(i); }
	const cell = new Float32Array(W * H);
	for (let y = 0; y < sh; y++) {
		const j = Math.min(H - 1, (y * H / sh) | 0), row = j * W;
		for (let x = 0; x < sw; x++) {
			const k = (y * sw + x) * 4;
			const r = half ? lut[src[k]] : src[k], g = half ? lut[src[k + 1]] : src[k + 1], b = half ? lut[src[k + 2]] : src[k + 2];
			cell[row + Math.min(W - 1, (x * W / sw) | 0)] += 0.2126 * r + 0.7152 * g + 0.0722 * b;
		}
	}
	const cdf = new Float32Array(W * H);
	let tot = 0;
	for (let j = 0; j < H; j++) {
		const el = (0.5 - (j + 0.5) / H) * Math.PI;
		const up = Math.sin(el);
		for (let i = 0; i < W; i++) {
			const x = up > 0.04 ? cell[j * W + i] * up * Math.cos(el) : 0;
			tot += x; cdf[j * W + i] = tot;
		}
	}
	return { W, H, cdf, tot };
}
function sampleDir(t, out) {
	const r = Math.random() * t.tot;
	let lo = 0, hi = t.cdf.length - 1;
	while (lo < hi) { const m = (lo + hi) >> 1; if (t.cdf[m] < r) lo = m + 1; else hi = m; }
	const i = lo % t.W, j = (lo / t.W) | 0;
	const u = (i + Math.random()) / t.W, v = 1 - (j + Math.random()) / t.H;
	const el = Math.max(deg(2.5), (v - 0.5) * Math.PI), ph = (u - 0.5) * Math.PI * 2;
	const x = Math.cos(ph) * Math.cos(el), z = Math.sin(ph) * Math.cos(el), y = Math.sin(el);
	const a = deg(S.envRot), ca = Math.cos(a), sa = Math.sin(a);
	return out.set(x * ca + z * sa, y, -x * sa + z * ca);
}
function restartBake() { SH.k = 0; shU.uShNorm.value = 0; }
const _dir = new THREE.Vector3();
function bakeStep() {
	if (!SH.table || SH.k >= SH.total || !proxies.length) return;
	const prevTarget = renderer.getRenderTarget(), prevAuto = renderer.autoClear;
	renderer.setRenderTarget(SH.rt);
	if (SH.k === 0) { renderer.setClearColor(0x000000, 0); renderer.clear(); }
	renderer.autoClear = false;
	const R = SH.radius, sc = bakeLight.shadow.camera;
	sc.left = sc.bottom = -R; sc.right = sc.top = R; sc.near = 1; sc.far = R * 4; sc.updateProjectionMatrix();
	for (let n = 0; n < SH.per && SH.k < SH.total; n++, SH.k++) {
		sampleDir(SH.table, _dir);
		bakeLight.position.copy(SH.center).addScaledVector(_dir, R * 2);
		bakeLight.target.position.copy(SH.center);
		bakeLight.target.updateMatrixWorld();
		renderer.render(bakeScene, bakeCam);
	}
	renderer.autoClear = prevAuto;
	renderer.setRenderTarget(prevTarget);
	shU.uShNorm.value = 1 / SH.k;
}
let bakeT = 0;
function queueBake() { clearTimeout(bakeT); bakeT = setTimeout(setupBake, 60); }
function setupBake() {
	const box = sceneBox(true);
	for (const p of proxies) bakeScene.remove(p);
	proxies = [];
	if (box.isEmpty()) { restartBake(); return; }
	const size = box.getSize(new THREE.Vector3());
	box.getCenter(SH.center);
	SH.radius = size.length() * 0.5 * 1.05 + 2;
	const S2 = clamp(Math.max(size.x, size.z) * 1.6 + size.y * 3.2, 260, 2400);
	SH.size = S2;
	shU.uShRect.value.set(SH.center.x, SH.center.z, S2);
	catcher.position.set(SH.center.x, 0.05, SH.center.z);
	catcher.scale.set(S2, 1, S2);
	bakeCam.left = -S2 / 2; bakeCam.right = S2 / 2; bakeCam.top = S2 / 2; bakeCam.bottom = -S2 / 2;
	bakeCam.position.set(SH.center.x, 5000, SH.center.z);
	bakeCam.up.set(0, 0, -1);
	bakeCam.lookAt(SH.center.x, 0, SH.center.z);
	bakeCam.updateProjectionMatrix(); bakeCam.updateMatrixWorld();
	for (const m of casters()) {
		m.updateMatrixWorld(true);
		const p = new THREE.Mesh(m.geometry, proxyMat);
		p.matrixAutoUpdate = false; p.matrix.copy(m.matrixWorld); p.matrixWorld.copy(m.matrixWorld);
		p.castShadow = true; p.frustumCulled = false;
		bakeScene.add(p); proxies.push(p);
	}
	restartBake();
}

function patchShadow(mat) {
	mat.onBeforeCompile = sh => {
		Object.assign(sh.uniforms, shU);
		sh.vertexShader = sh.vertexShader
			.replace('#include <common>', '#include <common>\nuniform vec3 uShRect;\nvarying vec2 vShUv;')
			.replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 wpS = modelMatrix * vec4( transformed, 1.0 ); vShUv = vec2( ( wpS.x - uShRect.x ) / uShRect.z + 0.5, -( wpS.z - uShRect.y ) / uShRect.z + 0.5 ); }');
		sh.fragmentShader = sh.fragmentShader
			.replace('#include <common>', '#include <common>\nuniform sampler2D uShadow;\nuniform float uShNorm;\nuniform float uShOn;\nvarying vec2 vShUv;')
			.replace('#include <aomap_fragment>', `#include <aomap_fragment>
			{
				float shv = 1.0;
				if ( uShOn > 0.0 && vShUv.x > 0.0 && vShUv.x < 1.0 && vShUv.y > 0.0 && vShUv.y < 1.0 ) {
					vec2 e = min( vShUv, 1.0 - vShUv );
					float edge = smoothstep( 0.0, 0.04, min( e.x, e.y ) );
					shv = 1.0 - clamp( texture2D( uShadow, vShUv ).r * uShNorm, 0.0, 1.0 ) * edge;
				}
				shv = mix( 1.0, shv, uShOn );
				reflectedLight.indirectDiffuse *= shv;
				reflectedLight.indirectSpecular *= mix( 1.0, shv, 0.8 );
			}`);
	};
	mat.customProgramCacheKey = () => 'shadowFloor';
}

// ================================================================ material library

// LIB: id -> { id, name, p, file, fileMaps, mat, insts:Set, tx }
const LIB = new Map();
const libList = () => [...LIB.values()];

function newPhysMat() { return new THREE.MeshPhysicalMaterial(); }
// old single texture sets and catalog layer specs become real layers
// Two ways to bake the layers:
// 'area': once across the objects that use the material, so every layer keeps exactly its own size;
// 'tile': a repeating tile as big as the largest layer, the others repeating a whole number of times
//         inside it. Used for the floor, which is too big for one bake to stay sharp.
const AREA_MAX = 2500;
function uvBounds(g) {
	if (g.userData.uvb) return g.userData.uvb;
	const uv = g.attributes.uv; let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
	if (uv) for (let i = 0; i < uv.count; i++) { const x = uv.getX(i), y = uv.getY(i); if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; }
	return (g.userData.uvb = [a, b, c, d]);
}
function bakeArea(e) {
	let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
	for (const m of libUsers(e.id)) {
		const v = GEO.get(m); const g = (v && v.box) || m.geometry;
		const [x0, y0, x1, y1] = uvBounds(g);
		a = Math.min(a, x0); b = Math.min(b, y0); c = Math.max(c, x1); d = Math.max(d, y1);
	}
	if (!Number.isFinite(a)) return { u0: -150, v0: -150, A: 300 };
	// room for the whole-material rotation, which turns the bake around its centre
	const r = deg(e.p.texRot || 0), turn = Math.abs(Math.cos(r)) + Math.abs(Math.sin(r));
	const A = Math.max(c - a, d - b) * turn * 1.04 + 2, cu = (a + c) / 2, cv = (b + d) / 2;
	return { u0: Math.round((cu - A / 2) * 10) / 10, v0: Math.round((cv - A / 2) * 10) / 10, A: Math.round(A * 10) / 10 };
}
function prepBake(e) {
	const p = e.p;
	const ar = floorLib === e ? null : bakeArea(e);
	if (ar && ar.A <= AREA_MAX) {
		e.layout = { mode: 'area', ...ar };
		p.texScale = Math.max(...p.layers.map(L => L.size));
		for (const L of p.layers) { L.tiles = 1; L._f = L.size / ar.A; }
	} else {
		syncTiles(p);
		for (const L of p.layers) L._f = 1 / L.tiles;
		e.layout = { mode: 'tile', u0: 0, v0: 0, A: p.texScale };
	}
	return e.layout;
}
function syncTiles(p) {
	const on = p.layers.filter(L => L.on);
	const T = Math.max(...(on.length ? on : p.layers).map(L => L.size || p.texScale));
	if (Number.isFinite(T) && T > 0) p.texScale = T;
	for (const L of p.layers) L.tiles = Math.max(1, Math.round(p.texScale / (L.size || p.texScale)));
}
function migrateP(p) {
	if (p.tex) { p.layers = [newLayer('tex:' + p.tex)]; p.tex = ''; }
	if (Array.isArray(p.layers) && p.layers.some(l => Array.isArray(l))) p.layers = p.layers.map(l => Array.isArray(l) ? Object.assign(newLayer(l[0]), l[1] || {}) : l);
	if (!Array.isArray(p.layers)) p.layers = [];
	for (const L of p.layers) if (!L.size) L.size = p.texScale / (L.tiles || 1);
	if (p.layers.length) syncTiles(p);
	return p;
}
function libAdd(name, p, opts = {}) {
	const id = opts.id || uid('m');
	const pp = migrateP(Object.assign(structuredClone(BASE_MAT), structuredClone(p)));
	for (const L of pp.layers) L.id = 'l' + uid('');
	const e = { id, name: uniqueMatName(name, id), p: pp, file: !!opts.file, fileMaps: opts.fileMaps || null, mat: null, insts: new Set(), tx: null, src: opts.src || '' };
	e.mat = newPhysMat(); e.mat.name = e.name; e.insts.add(e.mat);
	LIB.set(id, e);
	applyLib(e, true);
	if (!opts.quiet) saveLib();
	return e;
}
function uniqueMatName(name, id) {
	const names = new Set(libList().filter(e => e.id !== id).map(e => e.name));
	if (!names.has(name)) return name;
	const base = name.replace(/ \d+$/, '');
	let i = 2; while (names.has(base + ' ' + i)) i++;
	return base + ' ' + i;
}
function libDup(e) {
	const d = libAdd(e.name.replace(/ copy( \d+)?$/, '') + ' copy', e.p, { file: e.file, fileMaps: e.fileMaps });
	return d;
}
function libOf(mesh) { return LIB.get(mesh.userData.mat) || null; }
function libUsers(id) {
	const out = [];
	world.traverse(o => { if (o.isMesh && o.userData.mat === id) out.push(o); });
	return out;
}

const hasLayers = e => !!(e && e.p.layers && e.p.layers.length);
// only bake what is on screen or being edited; the rest bakes when it is first used
const bakeWanted = e => S.editMat === e.id || floorLib === e || libUsers(e.id).length > 0;
function ensureBaked(e) { if (hasLayers(e) && e.bakedKey !== bakeKey(e)) { e.bakedKey = bakeKey(e); scheduleBake(e); } }
const bakeKey = e => { if (hasLayers(e)) prepBake(e); return JSON.stringify([e.layout, e.p.layers.map(L => [L.src, L.on, L.blend, L.opacity, +(L._f || 0).toFixed(5), L.rot, L.offX, L.offY, L.tint, L.tintAmt, L.tintMode, L.roughAmt, L.roughMul, L.colorOn, L.color, L.roughOn, L.rough, L.bump, L.invert, L.level, L.contrast]), e.p.color, e.p.roughness, e.p.texRes]); };
// bake the layer stack into colour, roughness and normal maps; quick bakes run at a lower size while dragging
function scheduleBake(e) {
	if (e.bakeQueued) return;
	e.bakeQueued = true;
	requestAnimationFrame(() => { e.bakeQueued = false; bakeMat(e, e.p.texRes); });
}
// bake on the GPU: sources load once, then every change is a few shader passes
// baked maps live in render targets of the main WebGL context; the second view gets canvas copies of them
const PROXY = new Map();
function makeProxy(e) {
	if (!e.bt?.done) return;
	const c = mapCopies(renderer, e.bt, 512);
	for (const [k, rt] of [['color', e.bt.color], ['rough', e.bt.rough], ['normal', e.bt.normal]]) {
		let t = PROXY.get(rt.texture);
		if (!t) {
			t = new THREE.CanvasTexture(c[k]); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
			t.colorSpace = k === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
			PROXY.set(rt.texture, t);
		} else { t.image = c[k]; t.needsUpdate = true; }
	}
}
const MAPKEYS = ['map', 'roughnessMap', 'normalMap', 'metalnessMap', 'bumpMap'];
function swapProxies() {
	const out = [];
	scene.traverseVisible(o => {
		if (!o.isMesh) return;
		for (const m of Array.isArray(o.material) ? o.material : [o.material]) for (const k of MAPKEYS) {
			const t = m[k]; if (!t || !t.isRenderTargetTexture) continue;
			const px = PROXY.get(t); if (!px) continue;
			px.offset.copy(t.offset); px.repeat.copy(t.repeat); px.center.copy(t.center); px.rotation = t.rotation;
			out.push([m, k, t]); m[k] = px;
		}
	});
	return out;
}
async function bakeMat(e, N) {
	const tok = (e.bakeTok = (e.bakeTok || 0) + 1);
	prepBake(e);
	const layout = { ...e.layout };
	const needLoad = e.p.layers.some(L => !e.srcCache?.has(L.src));
	if (needLoad) { e.baking = true; paintBakeState(e); }
	let sources;
	try { sources = await loadSources(e.p.layers, N); }
	catch (err) { console.error(err); toast('Could not load a texture: ' + err.message); }
	if (tok !== e.bakeTok) return;
	e.srcCache = new Set(e.p.layers.map(L => L.src));
	e.baking = false;
	if (!sources) { paintBakeState(e); return; }
	let fresh = false;
	if (!e.bt || e.bt.size !== N) {
		const old = e.bt;
		e.bt = makeTargets(N); fresh = true;
		if (old) setTimeout(() => { for (const t of [old.color, old.rough, old.normal]) { PROXY.get(t.texture)?.dispose(); PROXY.delete(t.texture); t.dispose(); } }, 2000);
		e.bt.map = e.bt.color.texture; e.bt.roughnessMap = e.bt.rough.texture; e.bt.normalMap = e.bt.normal.texture;
	}
	const t0 = performance.now();
	bakeGPU(renderer, e.p, sources, e.bt); wake();
	e.bakeMs = performance.now() - t0;
	e.bakedLayout = layout;
	applyLib(e, fresh);
	ptMaterials(true);
	clearTimeout(e.prevT);
	e.prevT = setTimeout(() => {
		if (!e.bt?.done) return;
		e.bt.canvases = previews(renderer, e.bt);
		if (renderer2) makeProxy(e);
		updateSwatches(); paintResult(e); wake();
	}, 120);
	paintBakeState(e);
}

function applyMat(m, e, structural, floor) {
	const p = e.p;
	m.color.set(p.color); m.metalness = p.metalness; m.roughness = p.roughness; m.ior = p.ior;
	m.specularIntensity = p.specularIntensity; m.specularColor.set(p.specularColor);
	m.transmission = p.transmission; m.thickness = p.thickness; m.attenuationColor.set(p.attenuationColor); m.attenuationDistance = p.attenuationDistance;
	m.clearcoat = p.clearcoat; m.clearcoatRoughness = p.clearcoatRoughness;
	m.sheen = p.sheen; m.sheenRoughness = p.sheenRoughness; m.sheenColor.set(p.sheenColor);
	m.iridescence = p.iridescence; m.iridescenceIOR = p.iridescenceIOR; m.iridescenceThicknessRange = [100, p.filmThickness];
	m.emissive.set(p.emissive); m.emissiveIntensity = p.emissiveIntensity;
	m.opacity = p.opacity;
	let map = null, nmap = null, rmap = null, mmap = null, emap = null, amap = null, nx = 1, ny = 1, side = THREE.FrontSide, alphaTest = 0, transp = p.opacity < 1;
	const fm = e.fileMaps;
	if (hasLayers(e)) {
		const key = bakeKey(e);
		if (e.bakedKey !== key && bakeWanted(e)) { e.bakedKey = key; scheduleBake(e); }
		const t = e.bt;
		if (t) {
			map = t.map; nmap = t.normalMap; rmap = t.roughnessMap;
			for (const k of ['map', 'normalMap', 'roughnessMap']) {
				const x = t[k], lay = e.bakedLayout || e.layout || { mode: 'tile', u0: 0, v0: 0, A: p.texScale };
				x.repeat.set(1 / lay.A, 1 / lay.A); x.rotation = deg(p.texRot);
				if (lay.mode === 'area') {
					// three.js turns around the centre in the input (millimetre) space: map the bake's middle to 0.5
					const cu = lay.u0 + lay.A / 2, cv = lay.v0 + lay.A / 2;
					x.center.set(cu, cv); x.offset.set(0.5 - cu, 0.5 - cv);
				} else { x.center.set(0, 0); x.offset.set(0, 0); }
				x.updateMatrix();
			}
			m.color.set('#ffffff'); m.roughness = 1;
		}
		nx = ny = p.normalScale;
		side = THREE.FrontSide;
	} else if (fm) {
		map = fm.map || null; nmap = fm.normalMap || null; rmap = fm.roughnessMap || null; mmap = fm.metalnessMap || null;
		emap = fm.emissiveMap || null; amap = fm.alphaMap || null;
		nx = (fm.nx ?? 1) * p.normalScale; ny = (fm.ny ?? 1) * p.normalScale;
		side = fm.side ?? THREE.FrontSide; alphaTest = fm.alphaTest || 0; transp = transp || !!fm.transparent;
	} else if (p.layerOn && !floor) {
		if (!e.layer) e.layer = layerTex.clone();
		nmap = e.layer; nmap.repeat.set(1 / p.layerH, 1); nmap.updateMatrix();
		nx = ny = p.layerStrength;
	}
	if (floor) side = THREE.DoubleSide;
	// the sweep shows on its inside only, so a camera further back than the paper looks past it instead of at its rear
	if (floor === 'cyc') side = THREE.FrontSide;
	if (floor === 'fade') { amap = fadeTex; transp = true; }
	if (m.map !== map || m.normalMap !== nmap || m.roughnessMap !== rmap || m.metalnessMap !== mmap || m.emissiveMap !== emap || m.alphaMap !== amap || m.transparent !== transp || m.side !== side || m.alphaTest !== alphaTest) structural = true;
	m.map = map; m.normalMap = nmap; m.roughnessMap = rmap; m.metalnessMap = mmap; m.emissiveMap = emap; m.alphaMap = amap;
	m.normalScale.set(nx, ny);
	m.side = side; m.alphaTest = alphaTest;
	m.transparent = transp; m.depthWrite = (!transp || alphaTest > 0) && floor !== 'fade';
	if (structural) m.needsUpdate = true;
}
function applyLib(e, structural) {
	for (const m of e.insts) applyMat(m, e, structural, m.userData.floor);
}
function matChanged(e, end) {
	if (hasLayers(e)) { e.bakedKey = bakeKey(e); scheduleBake(e, !end); }
	applyLib(e, end);
	ptMaterials(end);
	if (end) { saveLib(); updateSwatches(); }
}

function saveLib() {
	try {
		const out = libList().filter(e => !e.file).map(e => ({ id: e.id, name: e.name, p: e.p }));
		localStorage.setItem(LKEY, JSON.stringify(out));
	} catch (e) { /* ignore */ }
	autosave();
}
function loadLib() {
	let arr = null;
	try { arr = JSON.parse(localStorage.getItem(LKEY) || 'null'); } catch (e) { arr = null; }
	if (Array.isArray(arr) && arr.length) {
		for (const m of arr) libAdd(m.name, m.p, { id: m.id, quiet: true });
	} else {
		for (const n of ['Studio white', 'PETG orange', 'PETG black', 'PLA white', 'Aluminium brushed', 'Glass', 'Concrete floor', 'Oak veneer', 'Marble polished']) {
			const c = CATALOG.find(x => x.name === n);
			libAdd(c.name, c.p, { quiet: true });
		}
		saveLib();
	}
}
function libByName(name) { return libList().find(e => e.name === name); }
function ensureLib(name) {
	const e = libByName(name);
	if (e) return e;
	const c = CATALOG.find(x => x.name === name);
	return libAdd(name, c ? c.p : {});
}

function assignMat(mesh, id) {
	const e = LIB.get(id); if (!e) return;
	mesh.userData.mat = id;
	mesh.material = e.mat;
	syncGeo(mesh);
	ensureBaked(e);
}

// ================================================================ geometry variants

// GEO: mesh -> { layer, box, native }  (layer: print-direction UVs, box: millimetre box projection)
const GEO = new WeakMap();

function prepLayer(g, axis) {
	g = g.clone();
	for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
	let ng = toCreasedNormals(g.index ? g : g, deg(38));
	const pos = ng.attributes.position, nor = ng.attributes.normal, n = pos.count;
	const uv = new Float32Array(n * 2), tan = new Float32Array(n * 4);
	const zUp = axis === 'z';
	for (let i = 0; i < n; i++) {
		const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
		const nu = zUp ? nz : ny;
		const h = Math.sqrt(Math.max(0, 1 - nu * nu));
		uv[i * 2] = zUp ? pos.getZ(i) : pos.getY(i);
		uv[i * 2 + 1] = 0.25 + 0.5 * clamp((h - 0.15) / 0.45, 0, 1);
		// tangent: the up axis projected on the surface
		let tx = (zUp ? 0 : 0) - nx * nu, ty = (zUp ? 0 : 1) - ny * nu, tz = (zUp ? 1 : 0) - nz * nu;
		let l = Math.hypot(tx, ty, tz);
		if (l < 1e-4) { tx = 1 - nx * nx; ty = -nx * ny; tz = -nx * nz; l = Math.hypot(tx, ty, tz) || 1; }
		tan[i * 4] = tx / l; tan[i * 4 + 1] = ty / l; tan[i * 4 + 2] = tz / l; tan[i * 4 + 3] = 1;
	}
	ng.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
	ng.setAttribute('tangent', new THREE.BufferAttribute(tan, 4));
	ng = mergeVertices(ng, 1e-4);
	ng.computeBoundingBox(); ng.computeBoundingSphere();
	ng.computeBoundsTree();
	return ng;
}
// Box projection for parts without UVs. Each triangle is projected from one of six sides. On slanted
// and curved areas neighbouring triangles would flip between two sides and leave saw-tooth seams, so the
// side choice is smoothed over neighbouring triangles: the seams then run along clean edges.
const AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
function boxUV(src) {
	let g = src.index ? src.toNonIndexed() : src.clone();
	for (const k of ['uv', 'tangent', 'uv1', 'uv2']) if (g.attributes[k]) g.deleteAttribute(k);
	if (!g.attributes.normal) g.computeVertexNormals();
	const pos = g.attributes.position, n = pos.count, T = n / 3, P = pos.array;
	// face normals and the best side for each triangle
	const FN = new Float32Array(T * 3), cls = new Uint8Array(T);
	for (let t = 0; t < T; t++) {
		const i = t * 9;
		const ux = P[i + 3] - P[i], uy = P[i + 4] - P[i + 1], uz = P[i + 5] - P[i + 2];
		const vx = P[i + 6] - P[i], vy = P[i + 7] - P[i + 1], vz = P[i + 8] - P[i + 2];
		let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
		const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
		FN[t * 3] = x; FN[t * 3 + 1] = y; FN[t * 3 + 2] = z;
		const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
		cls[t] = ax >= ay && ax >= az ? (x > 0 ? 0 : 1) : ay >= az ? (y > 0 ? 2 : 3) : (z > 0 ? 4 : 5);
	}
	// triangle neighbours through shared edges, matched by position
	const q = i => Math.round(P[i] * 1000) + ',' + Math.round(P[i + 1] * 1000) + ',' + Math.round(P[i + 2] * 1000);
	const edges = new Map(), nb = new Int32Array(T * 3).fill(-1);
	for (let t = 0; t < T; t++) {
		const k = [q(t * 9), q(t * 9 + 3), q(t * 9 + 6)];
		for (let e = 0; e < 3; e++) {
			const a = k[e], b = k[(e + 1) % 3], key = a < b ? a + '|' + b : b + '|' + a;
			const o = edges.get(key);
			if (o === undefined) edges.set(key, t * 3 + e);
			else { const ot = (o / 3) | 0; nb[t * 3 + e] = ot; nb[o] = t; }
		}
	}
	const score = (t, c) => FN[t * 3] * AXES[c][0] + FN[t * 3 + 1] * AXES[c][1] + FN[t * 3 + 2] * AXES[c][2];
	for (let it = 0; it < 8; it++) {
		let changed = 0;
		for (let t = 0; t < T; t++) {
			const c0 = cls[t], cnt = [0, 0, 0, 0, 0, 0];
			for (let e = 0; e < 3; e++) { const o = nb[t * 3 + e]; if (o >= 0) cnt[cls[o]]++; }
			let best = c0, bc = cnt[c0];
			for (let c = 0; c < 6; c++) if (cnt[c] > bc) { best = c; bc = cnt[c]; }
			// follow the neighbours when most of them agree and the side still faces this triangle well
			if (best !== c0 && bc >= 2 && score(t, best) > 0.42) { cls[t] = best; changed++; }
		}
		if (!changed) break;
	}
	const uv = new Float32Array(n * 2);
	for (let t = 0; t < T; t++) for (let k = 0; k < 3; k++) {
		const i = t * 9 + k * 3, x = P[i], y = P[i + 1], z = P[i + 2];
		let u, w;
		switch (cls[t]) {
			case 0: u = -z; w = y; break; case 1: u = z; w = y; break;
			case 2: u = x; w = -z; break; case 3: u = x; w = z; break;
			case 4: u = x; w = y; break; default: u = -x; w = y;
		}
		uv[(t * 3 + k) * 2] = u; uv[(t * 3 + k) * 2 + 1] = w;
	}
	g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
	g = mergeVertices(g, 1e-4);
	try { g.computeTangents(); } catch (e) { /* no tangents */ }
	g.computeBoundingBox(); g.computeBoundingSphere();
	g.computeBoundsTree();
	return g;
}
function syncGeo(mesh) {
	const v = GEO.get(mesh); if (!v) return;
	const e = libOf(mesh);
	let want = v.layer || v.native;
	if (hasLayers(e)) { if (!v.box) v.box = boxUV(v.layer || v.native); want = v.box; }
	else if (e && e.fileMaps && v.native) want = v.native;
	if (mesh.geometry !== want) mesh.geometry = want;
}

// ================================================================ floor / backdrop

// SEG: steps around the floor and the paper. Both need the same corners, or light leaks in through the gaps between them.
const SWEEP = { R: 1400, SEG: 160 };
function floorGeo(R) {
	const g = new THREE.CircleGeometry(R, SWEEP.SEG).rotateX(-Math.PI / 2);
	const p = g.attributes.position, uv = g.attributes.uv;
	// the rim gets exactly the corners that the lathe in cycGeo makes; its first corner is a quarter turn further on
	for (let i = 0; i <= SWEEP.SEG; i++) { const a = (i + SWEEP.SEG / 4) % SWEEP.SEG / SWEEP.SEG * Math.PI * 2; p.setXYZ(i + 1, R * Math.sin(a), 0, R * Math.cos(a)); }
	for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), -p.getZ(i));
	g.computeTangents?.();
	return g;
}
function cycGeo(R0) {
	const RC = R0 * 0.55, HTOP = Math.max(3000, R0 * 2.6);
	const pts = [];
	for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI / 2; pts.push(new THREE.Vector2(R0 + RC * Math.sin(a), RC - RC * Math.cos(a))); }
	pts.push(new THREE.Vector2(R0 + RC, HTOP));
	const g = new THREE.LatheGeometry(pts, SWEEP.SEG);
	const p = g.attributes.position, uv = g.attributes.uv;
	for (let i = 0; i < p.count; i++) {
		const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
		const r = Math.hypot(x, z), ang = Math.atan2(z, x);
		const along = r < R0 + RC - 0.5 ? (r - R0) + y * 0.5 : RC * Math.PI / 2 + (y - RC);
		uv.setXY(i, ang * (R0 + RC), R0 + along);
	}
	// the lathe faces outwards; turn it round so the front is the inside of the paper
	const ix = g.index, nr = g.attributes.normal;
	for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 2)); ix.setX(i + 2, a); }
	for (let i = 0; i < nr.count; i++) nr.setXYZ(i, -nr.getX(i), -nr.getY(i), -nr.getZ(i));
	return g;
}
const floorCyc = new THREE.Mesh(floorGeo(SWEEP.R));
const cyc = new THREE.Mesh(cycGeo(SWEEP.R));
const floorFade = new THREE.Mesh(floorGeo(SWEEP.R * 2.5));
// the normal and depth passes draw everything two-sided, but the paper must stay see-through from behind there too
cyc.onBeforeRender = (r, s, c, g, m) => { if (m === nrmMat || m === depthMat) m.side = THREE.FrontSide; };
cyc.onAfterRender = (r, s, c, g, m) => { if (m === nrmMat || m === depthMat) m.side = THREE.DoubleSide; };
function setSweep(R, rebuild) {
	SWEEP.R = R;
	for (const [m, g] of [[floorCyc, floorGeo(R)], [cyc, cycGeo(R)], [floorFade, floorGeo(R * 2.5)]]) { const old = m.geometry; m.geometry = g; old.dispose(); }
	fitFade();
	syncCamera();
	if (rebuild) markScene();
}
const fadeTex = makeFadeTex();
// the floor's UVs are in millimetres (so textures tile at their real size); map the fade mask once across the whole disc
function fitFade() {
	const D = SWEEP.R * 2.5 * 2;
	fadeTex.wrapS = fadeTex.wrapT = THREE.ClampToEdgeWrapping;
	fadeTex.repeat.set(1 / D, 1 / D); fadeTex.offset.set(0.5, 0.5); fadeTex.updateMatrix();
	fadeTex.matrixAutoUpdate = false;
	fadeTex.needsUpdate = true;
	if (ptReady) ptMaterials();
}
fitFade();
for (const m of [floorCyc, cyc, floorFade]) { m.receiveShadow = true; m.castShadow = false; m.userData.backdrop = true; m.name = 'Floor'; }
let floorLib = null;
function setFloorMat(id) {
	const e = LIB.get(id) || ensureLib('Studio white');
	if (floorLib) for (const m of [...floorLib.insts]) if (m.userData.floor) floorLib.insts.delete(m);
	floorLib = e; S.floorMat = e.id;
	const fm = newPhysMat(); fm.userData.floor = 'floor'; patchShadow(fm);
	const ff = newPhysMat(); ff.userData.floor = 'fade'; patchShadow(ff);
	const cm = newPhysMat(); cm.userData.floor = 'cyc';
	for (const m of [fm, ff, cm]) e.insts.add(m);
	cm.castShadow = false; // path tracer: the sweep never blocks the HDRI
	applyLib(e, true);
	floorCyc.material = fm; floorFade.material = ff; cyc.material = cm;
}

// ================================================================ objects

// OBJS: records { id, name, kind: 'prim'|'model'|'amb'|'light', root, prim, amb, asset, L }
const OBJS = [];
const ASSETS = new Map(); // key -> [{ name, bytes }]
let sel = null; // { kind: 'node', node } | { kind: 'floor' }

function recOf(node) { while (node && !node.userData.rec) node = node.parent; return node ? node.userData.rec : null; }
function meshesOf(node) { const out = []; node.traverse(o => { if (o.isMesh) out.push(o); }); return out; }
function casters() {
	const out = [];
	world.traverseVisible(o => { if (o.isMesh && !o.userData.backdrop) out.push(o); });
	return out;
}
function sceneBox(includeHidden) {
	const box = new THREE.Box3();
	world.updateMatrixWorld(true);
	for (const r of OBJS) if (r.kind !== 'light' && r.root.parent && (includeHidden || r.root.visible) && r.root.visible) box.expandByObject(r.root);
	return box;
}

function addRec(rec, opts = {}) {
	rec.id = rec.id || uid('o');
	rec.root.userData.rec = rec;
	rec.root.name = rec.name;
	if (!OBJS.includes(rec)) OBJS.push(rec);
	world.add(rec.root);
	rec.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
	if (!opts.silent) { markScene(); queueBake(); buildOutliner(); autosave(); }
	return rec;
}
function removeRec(rec, silent) {
	if (rec.root.parent) rec.root.parent.remove(rec.root);
	const i = OBJS.indexOf(rec); if (i >= 0) OBJS.splice(i, 1);
	if (rec.kind === 'light') removeLightHelper(rec);
	if (sel && sel.node && recOf(sel.node) === rec) select(null);
	if (!silent) { markScene(); queueBake(); buildOutliner(); autosave(); }
}

function dropToFloor(node) {
	node.updateMatrixWorld(true);
	const b = new THREE.Box3().setFromObject(node);
	if (b.isEmpty()) return;
	node.position.y -= b.min.y;
	node.updateMatrixWorld(true);
}
function placeBeside(root) {
	const others = sceneBox(false);
	root.updateMatrixWorld(true);
	const b = new THREE.Box3().setFromObject(root);
	const c = b.getCenter(new THREE.Vector3());
	root.position.x -= c.x; root.position.z -= c.z;
	if (!others.isEmpty()) root.position.x += others.max.x + 30 + (b.max.x - b.min.x) / 2;
	dropToFloor(root);
}

// ----- primitives
function primGeometry(kind) {
	switch (kind) {
		case 'cube': return new RoundedBoxGeometry(80, 80, 80, 6, 5).translate(0, 40, 0);
		case 'cylinder': return new THREE.CylinderGeometry(40, 40, 90, 128, 1).translate(0, 45, 0);
		case 'torus': return new THREE.TorusGeometry(36, 14, 64, 160).translate(0, 50, 0);
		case 'podium': return new THREE.CylinderGeometry(130, 130, 40, 160, 1).translate(0, 20, 0);
		case 'block': return new RoundedBoxGeometry(220, 60, 220, 4, 2).translate(0, 30, 0);
		case 'arch': {
			const s = new THREE.Shape(); const w = 180, h = 320, t = 40;
			s.moveTo(-w / 2, 0); s.lineTo(-w / 2, h - w / 2); s.absarc(0, h - w / 2, w / 2, Math.PI, 0, true); s.lineTo(w / 2, 0); s.closePath();
			return new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelSize: 2, bevelThickness: 2, bevelSegments: 3, curveSegments: 48 }).translate(0, 0, -t / 2);
		}
		case 'panel': return new RoundedBoxGeometry(600, 400, 12, 3, 3).translate(0, 200, 0);
		default: return new THREE.SphereGeometry(40, 160, 96).translate(0, 40, 0);
	}
}
function makePrim(kind, matId) {
	const g = primGeometry(kind);
	const native = g; native.computeBoundsTree();
	const layer = prepLayer(g, 'y');
	const mesh = new THREE.Mesh(layer);
	GEO.set(mesh, { layer, native, box: null });
	mesh.name = PRIMS.find(p => p[0] === kind)?.[1] || 'Sphere';
	const root = new THREE.Group();
	root.add(mesh);
	assignMat(mesh, matId || (libByName('PETG orange') || libList()[0]).id);
	return { kind: 'prim', prim: kind, name: mesh.name, root };
}

// ----- model import
const gltfLoader = new GLTFLoader();
try {
	const draco = new DRACOLoader(); draco.setDecoderPath('./vendor/three/draco/');
	gltfLoader.setDRACOLoader(draco);
} catch (e) { /* draco unavailable */ }
gltfLoader.setMeshoptDecoder(MeshoptDecoder);
// decode embedded images through <img>, which the page's security policy allows for blob: URLs
gltfLoader.register(parser => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager); return { name: 'studio_img_textures' }; });

const MODEL_RE = /\.(glb|gltf|obj|stl|3mf)$/i;

function fileMatParams(m) {
	const p = { color: '#' + (m.color ? m.color.getHexString(THREE.SRGBColorSpace) : 'cccccc') };
	if (m.isMeshStandardMaterial) {
		Object.assign(p, { metalness: m.metalness, roughness: m.roughness });
		if (m.isMeshPhysicalMaterial) Object.assign(p, {
			ior: m.ior, transmission: m.transmission, thickness: m.thickness, attenuationDistance: Number.isFinite(m.attenuationDistance) ? Math.min(500, m.attenuationDistance * 1000) : 50,
			attenuationColor: '#' + m.attenuationColor.getHexString(THREE.SRGBColorSpace), clearcoat: m.clearcoat, clearcoatRoughness: m.clearcoatRoughness,
			sheen: m.sheen, sheenRoughness: m.sheenRoughness, sheenColor: '#' + m.sheenColor.getHexString(THREE.SRGBColorSpace),
			iridescence: m.iridescence, specularIntensity: m.specularIntensity,
		});
		p.emissive = '#' + m.emissive.getHexString(THREE.SRGBColorSpace); p.emissiveIntensity = m.emissiveIntensity;
	} else if (m.isMeshPhongMaterial || m.isMeshLambertMaterial) {
		p.roughness = m.shininess != null ? clamp(Math.sqrt(2 / (m.shininess + 2)), 0.05, 1) : 0.7;
		p.metalness = 0;
	}
	p.opacity = m.transparent ? m.opacity : 1;
	return p;
}
function fileMaps(m) {
	const fm = {
		map: m.map || null, normalMap: m.normalMap || null, roughnessMap: m.roughnessMap || null, metalnessMap: m.metalnessMap || null,
		emissiveMap: m.emissiveMap || null, alphaMap: m.alphaMap || null,
		nx: m.normalScale ? m.normalScale.x : 1, ny: m.normalScale ? m.normalScale.y : 1,
		side: m.side, alphaTest: m.alphaTest || 0, transparent: m.transparent && m.opacity < 1,
	};
	if (!m.normalMap && m.bumpMap) fm.normalMap = null;
	return Object.values(fm).some(v => v && v.isTexture) || fm.side !== THREE.FrontSide || fm.alphaTest ? fm : null;
}

// Compressed files store positions, normals and UVs as small whole numbers, and some files weave them together in one
// array. Whole numbers overflow once they are scaled to millimetres, so everything is unpacked to plain floats first.
function plainFloats(g) {
	for (const [name, a] of Object.entries(g.attributes)) {
		if (!a.isInterleavedBufferAttribute && !a.normalized && a.array instanceof Float32Array) continue;
		const n = a.itemSize, f = new Float32Array(a.count * n);
		for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) f[i * n + k] = a.getComponent(i, k);
		g.setAttribute(name, new THREE.BufferAttribute(f, n));
	}
	return g;
}

// turn any loaded object tree into a flat group of meshes with baked transforms
function flatten(obj, unit, opts) {
	obj.updateMatrixWorld(true);
	const root = new THREE.Group();
	const matMap = new Map();
	let k = 0;
	const S1 = new THREE.Matrix4().makeScale(unit, unit, unit);
	obj.traverse(o => {
		if (!o.isMesh || !o.geometry?.attributes?.position) return;
		const mats = Array.isArray(o.material) ? o.material : [o.material];
		const groups = Array.isArray(o.material) && o.geometry.groups.length ? o.geometry.groups : [{ start: 0, count: Infinity, materialIndex: 0 }];
		for (const gr of groups) {
			let g = plainFloats(o.geometry.clone());
			if (groups.length > 1) {
				if (g.index) { const idx = g.index.array.slice(gr.start, gr.start + gr.count); g.setIndex(new THREE.BufferAttribute(idx, 1)); }
				else g = subNonIndexed(g, gr.start, gr.count);
				g.clearGroups();
			} else g.clearGroups();
			g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(S1, o.matrixWorld));
			for (const name of Object.keys(g.morphAttributes)) delete g.morphAttributes[name];
			const srcMat = mats[gr.materialIndex] || mats[0];
			let libId;
			if (opts.zUp || !srcMat || opts.plain) {
				const col = srcMat?.color ? '#' + srcMat.color.getHexString(THREE.SRGBColorSpace) : null;
				const key = 'col:' + (col || 'none');
				if (!matMap.has(key)) {
					const base = CATALOG.find(c => c.name === 'PETG black').p;
					const e = opts.plainLib || (col && col !== '#ffffff' && col !== '#cccccc' ? libAdd(opts.label + ' colour', Object.assign({}, base, { color: col })) : ensureLib('PETG orange'));
					matMap.set(key, e.id);
				}
				libId = matMap.get(key);
			} else {
				if (!matMap.has(srcMat)) {
					const e = libAdd(opts.label + ' · ' + (srcMat.name || 'material ' + (matMap.size + 1)), fileMatParams(srcMat), { file: true, fileMaps: fileMaps(srcMat), id: opts.recId + '/' + matMap.size, quiet: true });
					matMap.set(srcMat, e.id);
				}
				libId = matMap.get(srcMat);
			}
			let native = g, layer = null;
			if (opts.zUp) {
				layer = prepLayer(g, 'z');
				layer.rotateX(-Math.PI / 2); layer.computeBoundingBox(); layer.computeBoundingSphere(); layer.computeBoundsTree();
				native = null;
			} else {
				if (!native.attributes.normal) native.computeVertexNormals();
				if (native.attributes.uv && !native.attributes.tangent && native.index) { try { native.computeTangents(); } catch (e) { /* ignore */ } }
				native.computeBoundingBox(); native.computeBoundingSphere(); native.computeBoundsTree();
			}
			const mesh = new THREE.Mesh(layer || native);
			GEO.set(mesh, { layer, native, box: null });
			mesh.name = o.name || opts.label + ' part ' + (++k);
			assignMat(mesh, libId);
			root.add(mesh);
		}
	});
	return root;
}
function subNonIndexed(g, start, count) {
	const out = new THREE.BufferGeometry();
	for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, new THREE.BufferAttribute(a.array.slice(start * a.itemSize, (start + count) * a.itemSize), a.itemSize, a.normalized));
	return out;
}

async function parseModel(files, recId) {
	const main = files.find(f => MODEL_RE.test(f.name));
	const label = main.name.replace(/\.[^.]+$/, '');
	const ext = main.name.split('.').pop().toLowerCase();
	const urls = new Map();
	for (const f of files) urls.set(f.name.split('/').pop().toLowerCase(), URL.createObjectURL(new Blob([f.bytes])));
	const manager = new THREE.LoadingManager();
	// a model may only use the files that came with it. An address to anywhere else is never opened
	const missing = new Set();
	manager.setURLModifier(u => {
		if (/^(data|blob):/i.test(u)) return u;
		let n = u.split(/[\\/]/).pop(); try { n = decodeURIComponent(n); } catch (e) { /* not encoded */ }
		const own = urls.get(n.toLowerCase()); if (!own) missing.add(text(n.split(/[?#]/)[0], 60));
		return own || 'data:,';
	});
	let obj, unit = 1, zUp = false, note = '';
	try {
		if (ext === 'glb' || ext === 'gltf') {
			const loader = new GLTFLoader(manager);
			loader.setDRACOLoader(gltfLoader.dracoLoader); loader.setMeshoptDecoder(MeshoptDecoder);
			loader.register(parser => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager); return { name: 'studio_img_textures' }; });
			const data = ext === 'glb' ? main.bytes : new TextDecoder().decode(main.bytes);
			const g = await loader.parseAsync(data, '');
			obj = g.scene; unit = 1000; note = 'glTF is in metres, scaled to millimetres';
			const s = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3());
			// the format says metres, but many CAD exports keep their millimetres; nobody shoots a product of more than 30 m
			if (Math.max(s.x, s.y, s.z) > 30) { unit = 1; note = 'glTF looked like millimetres, kept its size'; }
		} else if (ext === 'obj') {
			const ol = new OBJLoader(manager);
			const mtl = files.find(f => /\.mtl$/i.test(f.name));
			if (mtl) { const mats = new MTLLoader(manager).parse(new TextDecoder().decode(mtl.bytes), ''); mats.preload(); ol.setMaterials(mats); }
			obj = ol.parse(new TextDecoder().decode(main.bytes));
			const b = new THREE.Box3().setFromObject(obj), s = b.getSize(new THREE.Vector3());
			const md = Math.max(s.x, s.y, s.z);
			if (md < 10) { unit = 1000; note = 'OBJ looked like metres, scaled to millimetres'; }
		} else if (ext === 'stl') {
			const g = new STLLoader().parse(main.bytes);
			obj = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xcccccc }));
			zUp = true;
		} else {
			let size = 0; unzipSync(new Uint8Array(main.bytes), { filter: f => { size += f.originalSize || 0; return false; } });
			if (size > MAX_UNPACKED) throw new Error(`it unpacks to ${Math.round(size / 1048576)} MB, and the limit is ${MAX_UNPACKED / 1048576} MB`);
			obj = new ThreeMFLoader().parse(main.bytes);
			// the loader reads the file's unit but does not apply it
			const parts = unzipSync(new Uint8Array(main.bytes), { filter: f => /\.model$/i.test(f.name) }), root3 = Object.keys(parts).find(n => /3dmodel\.model$/i.test(n)) || Object.keys(parts)[0];
			const u = root3 && new TextDecoder().decode(parts[root3].subarray(0, 4096)).match(/<model\b[^>]*?\bunit\s*=\s*["'](\w+)["']/i)?.[1].toLowerCase();
			unit = { micron: 0.001, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 }[u] || 1; if (unit !== 1) note = `3MF is in ${u}s, scaled to millimetres`;
			zUp = true;
		}
	} catch (e) {
		if (missing.size && ext === 'gltf') throw new Error(`it needs ${[...missing][0]}. Drop the files in together.`);
		throw e;
	} finally {
		setTimeout(() => { for (const u of urls.values()) URL.revokeObjectURL(u); }, 60000);
	}
	const root = flatten(obj, unit, { zUp, label, recId, plain: ext === 'obj' && !files.some(f => /\.mtl$/i.test(f.name)) });
	if (!root.children.length) throw new Error('No meshes found in ' + main.name);
	if (missing.size) note = `Not included, so left out: ${[...missing].slice(0, 3).join(', ')}${missing.size > 3 ? ' and more' : ''}. Drop those files in together with the model.`;
	return { root, label, note };
}

async function importFiles(fileList) {
	const files = [];
	for (const f of fileList) files.push({ name: f.name, bytes: await f.arrayBuffer() });
	const mains = files.filter(f => MODEL_RE.test(f.name));
	if (!mains.length) { toast('No 3D model in the dropped files. Use .glb, .gltf, .obj, .stl or .3mf'); return; }
	showLoading('Importing ' + mains.map(f => f.name).join(', '));
	const before = undoMark();
	let last = null;
	for (const m of mains) {
		try {
			const aux = files.filter(f => !MODEL_RE.test(f.name) || f === m);
			const rec = { kind: 'model', id: uid('o') };
			const { root, label, note } = await parseModel(aux, rec.id);
			const key = uid('a'); ASSETS.set(key, aux);
			Object.assign(rec, { name: label, root, asset: key });
			placeBeside(root);
			addRec(rec, { silent: true });
			last = rec;
			if (note) toast(note);
		} catch (e) { console.error(e); toast('Could not read ' + m.name + ': ' + (e.message || e)); }
	}
	hideLoading();
	if (last) {
		markScene(); queueBake(); buildOutliner(); buildMatCol(); autosave();
		select(last.root);
		frameView('hero', false, true);
		pushUndo('Import', before);
		didStep('model');
	}
}

// ----- ambience
const ambCache = new Map();
async function loadAmbience(id) {
	if (!ambCache.has(id)) ambCache.set(id, (async () => {
		const j = await (await fetch(`amb/${id}/model.json`)).json();
		const bin = b64(j._bin); delete j._bin;
		j.buffers[0] = { byteLength: bin.byteLength };
		const glb = makeGLB(j, bin);
		const loader = new GLTFLoader();
		loader.register(parser => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager); return { name: 'studio_img_textures' }; });
		return loader.parseAsync(glb, `amb/${id}/`);
	})());
	const g = await ambCache.get(id);
	return g.scene;
}
function makeGLB(json, bin) {
	const enc = new TextEncoder().encode(JSON.stringify(json));
	const jl = Math.ceil(enc.length / 4) * 4, bl = Math.ceil(bin.byteLength / 4) * 4;
	const out = new ArrayBuffer(12 + 8 + jl + 8 + bl), dv = new DataView(out), u8 = new Uint8Array(out);
	dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.byteLength, true);
	dv.setUint32(12, jl, true); dv.setUint32(16, 0x4E4F534A, true); u8.set(enc, 20); for (let i = enc.length; i < jl; i++) u8[20 + i] = 0x20;
	const o = 20 + jl; dv.setUint32(o, bl, true); dv.setUint32(o + 4, 0x004E4942, true); u8.set(new Uint8Array(bin), o + 8);
	return out;
}
async function addAmbience(id, opts = {}) {
	const def = AMBIENCE.find(a => a.id === id);
	const rec = { kind: 'amb', amb: id, id: opts.recId || uid('o'), name: def.name };
	const src = await loadAmbience(id);
	rec.root = flatten(src, 1000, { label: def.name, recId: rec.id });
	const [x, z, r] = def.slot;
	rec.root.rotation.y = deg(r);
	rec.root.position.set(x, 0, z);
	dropToFloor(rec.root);
	addRec(rec, opts);
	if (!opts.silent) buildMatCol();
	return rec;
}
function ambRec(id) { return OBJS.find(r => r.kind === 'amb' && r.amb === id); }

// ================================================================ spot lights

const LIGHT_DEF = { type: 'spot', width: 600, height: 400, round: false, camVis: false, power: 120, color: '#ffffff', useTemp: true, temp: 4500, size: 40, blend: 0.3, radius: 25, falloff: 'square', shadows: true, gobo: 'none', goboRot: 0, goboScale: 1, goboSoft: 0, goboInv: false, cone: 300 };

function kelvin(K) {
	// Tanner Helland fit, sRGB
	const t = K / 100;
	let r, g, b;
	if (t <= 66) { r = 255; g = 99.4708025861 * Math.log(t) - 161.1195681661; b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307; }
	else { r = 329.698727446 * (t - 60) ** -0.1332047592; g = 288.1221695283 * (t - 60) ** -0.0755148492; b = 255; }
	return new THREE.Color().setRGB(clamp(r, 0, 255) / 255, clamp(g, 0, 255) / 255, clamp(b, 0, 255) / 255, THREE.SRGBColorSpace);
}

function makeLight(L, pos) {
	if (L && L.type === 'area') return makeArea(L, pos);
	const root = new THREE.Group();
	const light = new PhysicalSpotLight(0xffffff, 1);
	light.castShadow = true;
	light.shadow.mapSize.set(2048, 2048);
	light.shadow.camera.near = 10; light.shadow.camera.far = 20000;
	light.shadow.bias = -0.0002; light.shadow.normalBias = 0.6;
	light.target.position.set(0, 0, 1000);
	root.add(light, light.target);
	const rec = { kind: 'light', name: 'Spot light', root, light, L: Object.assign(structuredClone(LIGHT_DEF), L || {}), goboCanvas: document.createElement('canvas'), goboTex: null };
	rec.goboCanvas.width = rec.goboCanvas.height = 1024;
	rec.goboTex = new THREE.CanvasTexture(rec.goboCanvas); rec.goboTex.colorSpace = THREE.NoColorSpace;
	if (pos) { root.position.copy(pos); }
	applyLight(rec, true);
	return rec;
}
// softboxes: rectangular or round area lights, which also show up as clean reflections on glossy products
function makeArea(L, pos) {
	const root = new THREE.Group();
	const light = new ShapedAreaLight(0xffffff, 1, 600, 400);
	light.rotation.y = Math.PI; // lights shine along their own -Z; the root's +Z points at the subject
	root.add(light);
	const rec = { kind: 'light', name: 'Softbox', root, light, L: Object.assign(structuredClone(LIGHT_DEF), { power: 25, temp: 5600 }, L || {}) };
	rec.L.type = 'area';
	if (pos) root.position.copy(pos);
	applyLight(rec, true);
	return rec;
}
function applyLight(rec, structural) {
	const L = rec.L, l = rec.light;
	if (L.type === 'area') {
		l.color.copy(L.useTemp ? kelvin(L.temp) : new THREE.Color(L.color));
		l.width = L.width; l.height = L.round ? L.width : L.height; l.isCircular = !!L.round;
		// watts to radiance for a flat emitter, as in Blender: L = P / (pi * area)
		const area = l.width * l.height * 1e-6 * (L.round ? Math.PI / 4 : 1);
		l.intensity = L.power / (Math.PI * Math.max(area, 1e-6));
		l.visibleToCameraRays = !!L.camVis;
		syncLightHelper(rec);
		if (ptReady) ptLights();
		return;
	}
	l.color.copy(L.useTemp ? kelvin(L.temp) : new THREE.Color(L.color));
	const k = L.falloff === 'square' ? 1e6 : L.falloff === 'linear' ? 1e3 : 1;
	l.decay = L.falloff === 'square' ? 2 : L.falloff === 'linear' ? 1 : 0;
	l.intensity = L.power / (4 * Math.PI) * k;
	l.angle = deg(clamp(L.size, 1, 179) / 2);
	l.penumbra = L.blend;
	l.radius = L.radius;
	l.distance = 0;
	l.shadow.intensity = L.shadows ? 1 : 0;
	l.shadow.radius = 1 + L.radius / 8;
	l.userData.noShadow = !L.shadows;
	const hasGobo = L.gobo && L.gobo !== 'none';
	if (hasGobo) {
		paintGobo(rec.goboCanvas, L.gobo, { rot: L.goboRot, scale: L.goboScale, soft: L.goboSoft, invert: L.goboInv });
		rec.goboTex.needsUpdate = true;
	}
	const want = hasGobo ? rec.goboTex : null;
	if (l.map !== want) { l.map = want; structural = true; }
	l.iesMap = want;
	l.shadow.focus = 1;
	l.shadow.needsUpdate = true;
	syncLightHelper(rec);
	if (ptReady) ptLights();
}
let lightT = 0;
function ptLights() { wake(); clearTimeout(lightT); lightT = setTimeout(() => { if (ptReady) pt.updateLights(); }, 60); }

const helperGeo = new THREE.SphereGeometry(10, 16, 12);
function lightHelper(rec) {
	if (rec.helper) return rec.helper;
	const g = new THREE.Group();
	const ball = new THREE.Mesh(helperGeo, new THREE.MeshBasicMaterial({ color: 0xffd27a, depthTest: false, toneMapped: false }));
	ball.renderOrder = 10; ball.userData.lightRec = rec;
	const N = 24, pts = [];
	for (let i = 0; i < N; i++) {
		const a = i / N * Math.PI * 2, b = (i + 1) / N * Math.PI * 2;
		pts.push(Math.cos(a), Math.sin(a), 1, Math.cos(b), Math.sin(b), 1);
		if (i % 6 === 0) pts.push(0, 0, 0, Math.cos(a), Math.sin(a), 1);
	}
	pts.push(0, 0, 0, 0, 0, 1);
	const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
	// softbox outline: a unit square (or circle) facing +Z, with a short arrow
	const rp = [], M = 48;
	for (let i = 0; i < M; i++) { const a = i / M * Math.PI * 2, b = (i + 1) / M * Math.PI * 2; rp.push(Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0, Math.cos(b) * 0.5, Math.sin(b) * 0.5, 0); }
	const sq = [-.5, -.5, 0, .5, -.5, 0, .5, -.5, 0, .5, .5, 0, .5, .5, 0, -.5, .5, 0, -.5, .5, 0, -.5, -.5, 0, -.5, -.5, 0, .5, .5, 0, .5, -.5, 0, -.5, .5, 0];
	const mkL = arr => { const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); return new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.8, depthTest: false, toneMapped: false })); };
	const rect = mkL(sq), disk = mkL(rp), arrow = mkL([0, 0, 0, 0, 0, 1]);
	for (const x of [rect, disk, arrow]) x.renderOrder = 9;
	g.add(rect, disk, arrow);
	g.userData.rect = rect; g.userData.disk = disk; g.userData.arrow = arrow;
	const cone = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.7, depthTest: false, toneMapped: false }));
	cone.renderOrder = 9;
	g.add(ball, cone);
	g.userData.cone = cone; g.userData.ball = ball;
	overlay.add(g);
	rec.helper = g;
	return g;
}
function removeLightHelper(rec) { if (rec.helper) { overlay.remove(rec.helper); rec.helper = null; } }
function syncLightHelper(rec) {
	const h = lightHelper(rec);
	const L = rec.L, area = L.type === 'area', len = L.cone, r = Math.tan(deg(clamp(L.size, 1, 179) / 2)) * len;
	h.userData.cone.visible = !area;
	h.userData.rect.visible = area && !L.round; h.userData.disk.visible = area && !!L.round;
	h.userData.arrow.visible = area;
	if (area) {
		h.userData.rect.scale.set(L.width, L.height, 1); h.userData.disk.scale.set(L.width, L.width, 1);
		h.userData.arrow.scale.set(1, 1, Math.max(120, Math.min(L.width, 400)));
	} else h.userData.cone.scale.set(r, r, len);
	const c = rec.light.color.clone();
	h.userData.ball.material.color.copy(c).lerp(new THREE.Color(1, 0.85, 0.5), 0.3);
	for (const k of ['cone', 'rect', 'disk', 'arrow']) h.userData[k].material.color.copy(c);
}
function syncHelpers() {
	for (const r of OBJS) if (r.kind === 'light') {
		const h = lightHelper(r);
		h.visible = ovOn('lights') && r.root.visible && !!r.root.parent;
		r.root.updateMatrixWorld(true);
		h.matrixAutoUpdate = false;
		h.matrix.copy(r.root.matrixWorld);
		const s = new THREE.Vector3(); h.matrix.decompose(new THREE.Vector3(), new THREE.Quaternion(), s);
		h.matrix.multiply(new THREE.Matrix4().makeScale(1 / s.x, 1 / s.y, 1 / s.z));
		h.matrixWorld.copy(h.matrix);
		h.children.forEach(c => c.updateMatrixWorld(true));
		const on = sel && sel.node === r.root;
		h.userData.cone.material.opacity = on ? 1 : 0.45;
	}
}
function addSpotLight(type = 'spot') {
	const b = sceneBox(false), c = b.isEmpty() ? new THREE.Vector3(0, 40, 0) : b.getCenter(new THREE.Vector3());
	const n = OBJS.filter(r => r.kind === 'light').length;
	const a = deg(-40 + n * 70);
	const d = type === 'area' ? 500 : 600;
	const pos = new THREE.Vector3(c.x + Math.sin(a) * d, c.y + (type === 'area' ? 380 : 520), c.z + Math.cos(a) * d);
	const rec = makeLight({ type }, pos);
	rec.name = (type === 'area' ? 'Softbox ' : 'Spot light ') + (OBJS.filter(r => r.kind === 'light' && r.L.type === type).length + 1);
	rec.root.lookAt(c);
	const before = undoMark();
	addRec(rec);
	select(rec.root);
	pushUndo('Add light', before);
	return rec;
}
function aimLight(rec, point) { rec.root.lookAt(point); rec.root.updateMatrixWorld(true); ptLights(); }

// ================================================================ environment & background

let envTex = null;
const envCache = {};
const hdrLoader = new HDRLoader();

async function fetchBuf(url, onp) {
	const r = await fetch(url);
	if (!r.ok) throw new Error(url + ': ' + r.status);
	const total = +r.headers.get('content-length') || 0;
	if (!r.body || !total) return r.arrayBuffer();
	const reader = r.body.getReader(), chunks = [];
	let got = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		chunks.push(value); got += value.length; onp?.(got / total, got);
	}
	const out = new Uint8Array(got); let o = 0;
	for (const c of chunks) { out.set(c, o); o += c.length; }
	return out.buffer;
}
async function rgbePngToTexture(buf) {
	const bmp = await createImageBitmap(new Blob([buf], { type: 'image/png' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
	const W = bmp.width, H = bmp.height / 2;
	const c = document.createElement('canvas'); c.width = W; c.height = H * 2;
	const g = c.getContext('2d', { willReadFrequently: true });
	g.drawImage(bmp, 0, 0); bmp.close?.();
	const D = g.getImageData(0, 0, W, H * 2).data;
	const out = new Uint16Array(W * H * 4), off = W * H * 4;
	const pw = new Float32Array(256);
	for (let e = 1; e < 256; e++) pw[e] = 2 ** (e - 136);
	const toH = THREE.DataUtils.toHalfFloat, one = toH(1);
	for (let k = 0; k < off; k += 4) {
		const s = pw[D[off + k]];
		out[k] = s ? toH((D[k] + 0.5) * s) : 0;
		out[k + 1] = s ? toH((D[k + 1] + 0.5) * s) : 0;
		out[k + 2] = s ? toH((D[k + 2] + 0.5) * s) : 0;
		out[k + 3] = one;
	}
	return envFromData({ data: out, width: W, height: H, type: THREE.HalfFloatType });
}
function hdrToTexture(buf) { return envFromData(hdrLoader.parse(buf)); }
function envFromData(d) {
	const t = new THREE.DataTexture(d.data, d.width, d.height, THREE.RGBAFormat, d.type);
	t.flipY = true; t.colorSpace = THREE.LinearSRGBColorSpace;
	t.mapping = THREE.EquirectangularReflectionMapping;
	t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
	t.needsUpdate = true;
	t.userData.table = buildLightTable(d);
	return t;
}
async function setHDRI(id, onp) {
	let t = envCache[id];
	if (!t) {
		status('Loading light ' + (HDRIS.find(h => h.id === id)?.name || id), 'busy');
		const buf = await fetchBuf(`hdri/${id}.rgbe.png`, onp || (f => bar(f)));
		t = envCache[id] = await rgbePngToTexture(buf);
	}
	if (id !== 'own') { S.hdri = id; save(); }
	envTex = t;
	SH.table = t.userData.table;
	scene.environment = t; wake(500);
	syncEnv();
	restartBake();
	document.querySelectorAll('.hdri').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === id));
}
function syncEnv() {
	const r = deg(S.envRot);
	scene.environmentRotation.set(0, r, 0);
	scene.backgroundRotation.set(0, r, 0);
	scene.environmentIntensity = S.envInt;
	syncBackdrop(false);
	if (ptReady) pt.updateEnvironment();
}
function syncBackdrop(rebuild) {
	const want = new Set();
	if (S.floorOn) { if (S.bg === 'cyc') { want.add(floorCyc); want.add(cyc); } else want.add(floorFade); }
	let changed = false;
	for (const m of [floorCyc, cyc, floorFade]) {
		const has = !!m.parent;
		if (want.has(m) && !has) { world.add(m); changed = true; }
		if (!want.has(m) && has) { world.remove(m); changed = true; }
	}
	shU.uShOn.value = S.previewShadow;
	const fc = floorLib ? new THREE.Color(floorLib.p.color) : new THREE.Color('#f2f1ee');
	if (S.bg === 'hdri') { scene.background = envTex; scene.backgroundBlurriness = S.bgBlur; scene.backgroundIntensity = S.bgInt; }
	else if (S.bg === 'color') { scene.background = new THREE.Color(S.bgColor); scene.backgroundBlurriness = 0; scene.backgroundIntensity = 1; }
	else if (S.bg === 'cyc') { scene.background = fc.multiplyScalar(0.85); scene.backgroundBlurriness = 0; scene.backgroundIntensity = 1; }
	else scene.background = null;
	controls.maxPolarAngle = S.floorOn ? Math.PI / 2 - 0.02 : Math.PI;
	if (changed && rebuild !== false) markScene();
	else if (rebuild !== false && ptReady) { pt.updateMaterials(); pt.updateEnvironment(); }
	return changed;
}

// ================================================================ path tracer scene

let ptTimer = 0;
function markScene() {
	wake();
	ptReady = false;
	pt.enablePathTracing = false;
	clearTimeout(ptTimer);
	if (S.pt) ptTimer = setTimeout(rebuildPT, 250);
}
async function rebuildPT() {
	if (!envTex) return;
	if (dragging) { ptTimer = setTimeout(rebuildPT, 200); return; }
	status('Preparing path tracer', 'busy');
	await nextFrame(); await nextFrame();
	const t0 = performance.now();
	try {
		pt.setScene(scene, camera);
	} catch (e) { console.error(e); status('Path tracer failed: ' + e.message, ''); return; }
	ptReady = true; resetTiles();
	pt.enablePathTracing = S.pt;
	pt.bounces = S.bounces;
	pt.renderScale = S.scale;
	syncCamera();
	lastHud = '';
	console.log('path tracer scene built in', Math.round(performance.now() - t0), 'ms');
}
let matT = 0, matPending = false;
function ptMaterials(full) {
	wake();
	if (!ptReady) return;
	if (matT) { matPending = true; return; }
	pt.updateMaterials();
	matT = setTimeout(() => { matT = 0; if (matPending) { matPending = false; ptMaterials(); } }, 120);
	void full;
}

// ================================================================ camera

let viewAspect = 1;
function frameGeom(aspect) {
	const A = S.resX / S.resY, av = aspect || viewAspect;
	const th = 18 / Math.max(A, 1) / S.focal, tw = th * A, m = 1 / 0.9;
	const tv = Math.max(th * m, tw * m / av);
	return { A, th, tw, tv, fw: tw / (tv * av), fh: th / tv };
}
function setAperture() {
	if (S.dof) camera.bokehSize = 1000 * S.focal / S.fstop; else camera.fStop = 1e9;
}
function fitClip() {
	const d = camera.position.distanceTo(controls.target);
	camera.near = clamp(d * 0.02, 0.5, 100);
	camera.far = Math.max(d * 6, d + SWEEP.R * 8, 4000);
}
function syncCamera() {
	wake(150);
	const g = frameGeom();
	fitClip();
	camera.aspect = viewAspect;
	camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(g.tv));
	camera.updateProjectionMatrix();
	placeFrame(g);
	if (S.autofocus) S.focus = camera.position.distanceTo(controls.target);
	camera.focusDistance = S.focus;
	setAperture();
	camera.apertureBlades = S.blades;
	camera.apertureRotation = deg(S.bladeRot);
	camera.anamorphicRatio = S.anamorph;
	camera.updateProjectionMatrix();
	if (ptReady) pt.updateCamera();
	aoDirty = true;
	$('#hudCam').textContent = `${Math.round(S.focal)} mm · ${S.dof ? 'f/' + fmtF(S.fstop) : 'no DOF'} · focus ${Math.round(S.focus)} mm`;
	if (ui.focus) ui.focus.set(S.focus, true);
}
const fmtF = f => f < 10 ? f.toFixed(1).replace(/\.0$/, '') : Math.round(f) + '';
controls.addEventListener('change', () => { syncCamera(); camMoved(); });
let camSaveT = 0;
function camMoved() { clearTimeout(camSaveT); camSaveT = setTimeout(autosave, 800); }

const VIEWS = { hero: [32, 24], profile: [0, 6], front: [90, 8], top: [0, 88], low: [-35, 4], detail: [55, 18, 0.55] };
let anim = null;
function viewPose(name, selOnly, fixedBox) {
	const v = VIEWS[name] || VIEWS.hero;
	let box = fixedBox ? fixedBox.clone() : null;
	if (!box && selOnly !== false && sel?.node && recOf(sel.node)?.kind !== 'light') { box = new THREE.Box3().setFromObject(sel.node); }
	if (!box || box.isEmpty()) box = sceneBox(false);
	if (box.isEmpty()) box = new THREE.Box3(new THREE.Vector3(-50, 0, -50), new THREE.Vector3(50, 80, 50));
	const sphere = box.getBoundingSphere(new THREE.Sphere());
	const target = sphere.center.clone();
	const g = frameGeom();
	const az = deg(v[0]), el = deg(v[1]);
	// the closest distance at which every corner of the box is inside the frame, with some air around it
	const back = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
	const right = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)), up = new THREE.Vector3().crossVectors(back, right), c = new THREE.Vector3();
	let dist = 0;
	for (let i = 0; i < 8; i++) {
		c.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(target);
		dist = Math.max(dist, c.dot(back) + Math.max(Math.abs(c.dot(right)) / g.tw, Math.abs(c.dot(up)) / g.th) * 1.15);
	}
	dist = Math.max(dist, sphere.radius * 1.2) * (v[2] || 1);
	const pos = target.clone().add(new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(dist));
	return { pos, target };
}
function frameView(name, instant, selOnly, fixedBox) { const p = viewPose(name, selOnly, fixedBox); flyTo(p.pos, p.target, instant); }
function flyTo(pos, target, instant) {
	if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) { anim = null; camera.position.copy(pos); controls.target.copy(target); controls.update(); syncCamera(); return; }
	anim = { t: 0, p0: camera.position.clone(), t0: controls.target.clone(), p1: pos, t1: target };
}
function stepAnim(dt) {
	if (!anim) return;
	anim.t = Math.min(1, anim.t + dt / 0.7);
	const e = anim.t < 0.5 ? 4 * anim.t ** 3 : 1 - (-2 * anim.t + 2) ** 3 / 2;
	camera.position.lerpVectors(anim.p0, anim.p1, e);
	controls.target.lerpVectors(anim.t0, anim.t1, e);
	controls.update(); syncCamera();
	if (anim.t >= 1) anim = null;
}

// ----- camera animation: keys on a timeline, played back in the viewport and path traced to video
const ANIM = { t: 0, playing: false };
const animOpts = () => ({ ease: S.anim.ease, cyclic: S.anim.loop && isClosed(S.anim.keys) });
const frameT = () => 1 / S.anim.fps;
const snapT = t => clamp(Math.round(t * S.anim.fps) / S.anim.fps, 0, S.anim.dur);
function poseAt(t) {
	const p = sampleKeys(S.anim.keys, t, animOpts());
	if (!p) return;
	camera.position.fromArray(p.pos); controls.target.fromArray(p.target); S.focal = p.focal;
	controls.update(); syncCamera();
}
function curPose(t) { return { t: +t.toFixed(3), pos: camera.position.toArray(), target: controls.target.toArray(), focal: S.focal }; }
function keyAt(t) { return S.anim.keys.findIndex(k => Math.abs(k.t - t) < frameT() / 2); }
function stepPlay(dt) {
	if (!ANIM.playing) return;
	const A = S.anim;
	if (A.keys.length < 2) { setPlay(false); return; }
	ANIM.t += dt;
	if (ANIM.t >= A.dur) { if (A.loop) ANIM.t %= A.dur; else { ANIM.t = A.dur; setPlay(false); } }
	poseAt(ANIM.t); paintHead();
}
function setPlay(on) {
	if (on && S.anim.keys.length < 2) { toast('Add at least two camera keys first (I)'); on = false; }
	if (on && ANIM.t >= S.anim.dur - 1e-3) ANIM.t = 0;
	ANIM.playing = on;
	if (on) anim = null;
	if (ui.play) { ui.play.innerHTML = on ? ICON_PAUSE : ICON_PLAY; const t = on ? 'Pause (Space)' : 'Play the camera move (Space)'; ui.play.dataset.tip = t; ui.play.setAttribute('aria-label', t); }
}
controls.addEventListener('start', () => { if (ANIM.playing) setPlay(false); });
function animChanged() { save(); paintPath(); paintTL(); if (ui.dockLen) ui.dockLen.value = S.anim.dur; }
function addKey() {
	if (!S.dock) setDock(true);
	const A = S.anim, before = undoMark(), i = keyAt(ANIM.t);
	if (i >= 0) { A.keys[i] = curPose(A.keys[i].t); pushUndo('Update camera key', before); animChanged(); toast(`Key at ${A.keys[i].t.toFixed(2)} s updated`); return; }
	const t = snapT(ANIM.t);
	A.keys.push(curPose(t)); sortKeys(A.keys);
	pushUndo('Add camera key', before);
	// after a new last key the playhead moves on, so the next step is just: move the camera, add a key
	if (A.keys[A.keys.length - 1].t === +t.toFixed(3)) {
		const nt = +(t + 2).toFixed(3);
		if (nt > A.dur) A.dur = Math.min(60, nt);
		ANIM.t = Math.min(A.dur, nt);
		toast(`Key ${A.keys.length} at ${t.toFixed(1)} s. Move the camera and add the next key at ${ANIM.t.toFixed(1)} s.`);
	} else toast(`Key added at ${t.toFixed(2)} s`);
	animChanged(); if (ui.dockLen) ui.dockLen.value = A.dur;
}
function deleteKey() {
	const i = keyAt(ANIM.t); if (i < 0) return;
	const before = undoMark(); S.anim.keys.splice(i, 1); pushUndo('Delete camera key', before); animChanged();
}
function clearKeys() {
	if (!S.anim.keys.length) return;
	const before = undoMark(); S.anim.keys = []; setPlay(false); ANIM.t = 0; pushUndo('Clear camera keys', before); animChanged();
}
function applyMove(kind) {
	const before = undoMark();
	setPlay(false);
	S.anim.keys = makeMove(kind, curPose(0), S.anim.dur);
	if (kind === 'orbit') S.anim.loop = true;
	pushUndo('Camera move', before);
	ANIM.t = 0; poseAt(0); animChanged();
	if (S.dock) buildDock(); else setDock(true);
	setPlay(true);
}
function setDur(v) {
	const A = S.anim, k = v / A.dur;
	for (const key of A.keys) key.t = +(key.t * k).toFixed(3);
	ANIM.t *= k; A.dur = v; animChanged();
}
function jumpKey(d) {
	const K = S.anim.keys; if (!K.length) return;
	setPlay(false);
	const e = frameT() / 2;
	const k = d > 0 ? K.find(x => x.t > ANIM.t + e) : [...K].reverse().find(x => x.t < ANIM.t - e);
	ANIM.t = k ? k.t : (d > 0 ? S.anim.dur : 0);
	poseAt(ANIM.t); paintHead();
}
// timeline: a track with second ticks, draggable key diamonds and a playhead that scrubs the camera
function paintTL() {
	const tl = ui.tl; if (!tl?.isConnected) return;
	tl.textContent = '';
	const A = S.anim, dur = A.dur;
	const step = dur > 30 ? 5 : dur > 12 ? 2 : dur > 5 ? 1 : 0.5;
	for (let s = 0; s <= dur + 1e-6; s += step) { const tk = el('i', s + step > dur + 1e-6 && s > 0 ? 'tick end' : 'tick'); tk.style.left = tlX(s / dur); tk.dataset.s = (Math.round(s * 10) / 10) + ''; tl.append(tk); }
	if (A.keys.length > 1) { const r = el('i', 'tlrange'); r.style.left = tlX(A.keys[0].t / dur); r.style.width = `calc(${(A.keys[A.keys.length - 1].t - A.keys[0].t) / dur} * (100% - 16px))`; tl.append(r); }
	A.keys.forEach((k, i) => {
		const d = el('button', 'tlkey'); d.type = 'button'; d.tabIndex = -1;
		d.style.left = tlX(k.t / dur);
		d.dataset.tip = `Key ${i + 1} at ${k.t.toFixed(2)} s, ${Math.round(k.focal)} mm. Click to go there, drag to change its time.`;
		d.setAttribute('aria-label', `Camera key ${i + 1} at ${k.t.toFixed(2)} seconds`);
		d.addEventListener('pointerdown', e => keyDrag(e, k, d));
		tl.append(d);
	});
	ui.tlHead = el('i', 'tlhead'); tl.append(ui.tlHead);
	tl.setAttribute('aria-valuemax', dur.toFixed(2));
	paintHead();
}
function paintHead() {
	if (!ui.tlHead?.isConnected) return;
	const A = S.anim;
	ui.tlHead.style.left = tlX(clamp(ANIM.t / A.dur, 0, 1));
	ui.tlTime.textContent = `${ANIM.t.toFixed(2)} s · frame ${Math.round(ANIM.t * A.fps)} of ${Math.round(A.dur * A.fps)}`;
	const on = keyAt(ANIM.t);
	ui.keyBtn.textContent = on >= 0 ? 'Update key' : 'Add key';
	ui.keyBtn.dataset.tip = on >= 0 ? 'Store the current camera in this key (I)' : 'Store the current camera position, target and lens at the playhead (I)';
	ui.delBtn.disabled = on < 0;
	ui.tl.querySelectorAll('.tlkey').forEach((d, i) => d.classList.toggle('on', i === on));
	ui.tl.setAttribute('aria-valuenow', ANIM.t.toFixed(2)); ui.tl.setAttribute('aria-valuetext', ANIM.t.toFixed(2) + ' seconds');
}
// the track keeps 8 px free at both ends so the first and last key are whole
const tlX = f => `calc(8px + ${f} * (100% - 16px))`;
function tlTime(e) { const r = ui.tl.getBoundingClientRect(); return snapT((e.clientX - r.left - 8) / Math.max(1, r.width - 16) * S.anim.dur); }
function keyDrag(e, k, d) {
	e.preventDefault(); e.stopPropagation(); setPlay(false);
	const before = undoMark(), x0 = e.clientX; let moved = false;
	d.setPointerCapture(e.pointerId);
	const move = ev => {
		if (!moved && Math.abs(ev.clientX - x0) < 4) return;
		moved = true; k.t = tlTime(ev); d.style.left = tlX(k.t / S.anim.dur);
		ANIM.t = k.t; paintHead();
	};
	const up = () => {
		d.removeEventListener('pointermove', move); d.removeEventListener('pointerup', up);
		if (moved) { sortKeys(S.anim.keys); pushUndo('Move camera key', before); animChanged(); }
		ANIM.t = k.t; poseAt(k.t); paintHead();
	};
	d.addEventListener('pointermove', move); d.addEventListener('pointerup', up);
}
// the animation timeline lives in a dock under the viewport, between the materials column and the settings panel
function setDock(on) {
	S.dock = on; save();
	$('#dock').hidden = !on;
	if (on) firstTip('dock');
	$('#btnAnim').setAttribute('aria-pressed', on);
	if (on) buildDock(); else setPlay(false);
	if (currentTab() === 'cam') buildCamUI();
}
function buildDock() {
	const D = $('#dock'); D.textContent = '';
	if (D.hidden) return;
	const A = S.anim;
	const r1 = el('div', 'dkrow');
	ui.play = iconBtn(ICON_PLAY, 'Play the camera move (Space)', () => setPlay(!ANIM.playing));
	r1.append(iconBtn(ICON_PREVKEY, 'Previous key', () => jumpKey(-1)), ui.play, iconBtn(ICON_NEXTKEY, 'Next key', () => jumpKey(1)));
	ui.tlTime = el('span', 'tltime'); r1.append(ui.tlTime);
	ui.keyBtn = btn('Add key', '', addKey, 'chip');
	ui.delBtn = btn('Delete key', 'Remove the key at the playhead', deleteKey, 'chip');
	const r2 = el('div', 'dkrow');
	r2.append(ui.keyBtn, ui.delBtn, btn('Clear all', 'Remove every camera key', clearKeys, 'chip'), el('i', 'sep'));
	const mv = document.createElement('select'); mv.setAttribute('aria-label', 'Ready-made camera move'); mv.dataset.tip = 'A ready-made move that starts from the current view. It replaces the keys.';
	mv.append(new Option('Ready-made move…', ''));
	for (const [k, t] of MOVES) mv.append(new Option(t, k));
	mv.addEventListener('change', () => { if (mv.value) applyMove(mv.value); mv.value = ''; });
	r2.append(mv, el('i', 'sep'));
	const len = document.createElement('input'); len.type = 'number'; len.min = 1; len.max = 60; len.step = 0.5; len.value = A.dur; len.setAttribute('aria-label', 'Length in seconds');
	len.dataset.tip = 'Length of the video in seconds. Keys keep their place relative to the whole move.';
	len.addEventListener('change', () => { const v = clamp(+len.value || A.dur, 1, 60); const before = undoMark(); setDur(v); pushUndo('Animation length', before); len.value = v; });
	ui.dockLen = len;
	const fps = document.createElement('select'); fps.setAttribute('aria-label', 'Frame rate'); fps.dataset.tip = 'Frames per second. 24 looks like film, 30 and 60 like video.';
	for (const f of [24, 25, 30, 60]) fps.append(new Option(f + ' fps', f));
	fps.value = A.fps; fps.addEventListener('change', () => { A.fps = +fps.value; save(); paintHead(); });
	const chipT = (label, tip, get, set) => { const b = btn(label, tip, () => { set(!get()); b.setAttribute('aria-pressed', get()); animChanged(); }, 'chip'); b.setAttribute('aria-pressed', get()); return b; };
	r2.append(el('span', 'dklabel', 'Length'), len, el('span', 'dklabel', 's'), fps,
		chipT('Ease', 'The camera starts and stops gently. Off keeps the speed even at the ends.', () => A.ease, v => { A.ease = v; }),
		chipT('Loop', 'Play again from the start. A path that ends where it starts loops without a bump.', () => A.loop, v => { A.loop = v; }),
	);
	r1.append(el('i', 'grow'),
		btn('Render video…', 'Path trace every frame and save an MP4 or an image sequence', () => openDlg('anim'), 'chip'),
		iconBtn('<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>', 'Hide the timeline', () => setDock(false)));
	const tl = el('div', 'tl'); tl.tabIndex = 0;
	tl.setAttribute('role', 'slider'); tl.setAttribute('aria-label', 'Timeline'); tl.setAttribute('aria-valuemin', '0');
	tl.dataset.tip = 'Click or drag to scrub. Arrow keys step one frame, Shift+arrow one second.';
	tl.addEventListener('pointerdown', e => {
		if (e.target.closest('.tlkey')) return;
		e.preventDefault(); setPlay(false); tl.setPointerCapture(e.pointerId); tl.focus();
		const go = ev => { ANIM.t = tlTime(ev); poseAt(ANIM.t); paintHead(); };
		go(e);
		const up = () => { tl.removeEventListener('pointermove', go); tl.removeEventListener('pointerup', up); };
		tl.addEventListener('pointermove', go); tl.addEventListener('pointerup', up); tl.addEventListener('pointercancel', up, { once: true });
	});
	tl.addEventListener('keydown', e => {
		const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
		if (d) { e.preventDefault(); e.stopPropagation(); setPlay(false); ANIM.t = snapT(ANIM.t + d * (e.shiftKey ? 1 : frameT())); poseAt(ANIM.t); paintHead(); }
		else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); setPlay(false); ANIM.t = e.key === 'Home' ? 0 : A.dur; poseAt(ANIM.t); paintHead(); }
	});
	ui.tl = tl;
	D.append(r1, r2, tl);
	setPlay(ANIM.playing);
	paintTL();
}
// the Camera tab only points to the dock
function buildAnimUI(pane) {
	const g = section(pane, 'Camera animation', true, 'Keyframe a camera move and render it as a video');
	toggle(g, { label: 'Show the timeline', tip: 'The timeline opens under the viewport. The button with the film strip in the top bar does the same.', get: () => !!S.dock, set: v => setDock(v), undo: false });
	g.append(el('p', 'note', S.anim.keys.length > 1
		? `${S.anim.keys.length} keys, ${S.anim.dur.toFixed(1)} s. Space plays the move, I adds a key at the playhead.`
		: 'Move the camera and press I to add a key, then move the camera again and add the next key. Space plays. The split view (V) shows the path from the side.'));
}
const ICON_PREVKEY = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="2.5" y="3" width="2" height="10" rx="1"/><path d="M13 3.3v9.4a.6.6 0 0 1-.9.5L5.6 8.5a.6.6 0 0 1 0-1l6.5-4.7a.6.6 0 0 1 .9.5z"/></svg>';
const ICON_NEXTKEY = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="11.5" y="3" width="2" height="10" rx="1"/><path d="M3 3.3v9.4a.6.6 0 0 0 .9.5l6.5-4.7a.6.6 0 0 0 0-1L3.9 2.8a.6.6 0 0 0-.9.5z"/></svg>';
// the path drawn in the split view: a line through the whole move and a dot per key
const camPath = new THREE.Group(); camPath.visible = false; overlay.add(camPath);
const pathLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xff8a57, depthTest: false, transparent: true, toneMapped: false }));
const pathDots = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xffffff, size: 8, sizeAttenuation: false, depthTest: false, transparent: true, toneMapped: false }));
pathLine.renderOrder = 9; pathDots.renderOrder = 10; pathLine.frustumCulled = pathDots.frustumCulled = false;
camPath.add(pathLine, pathDots);
function paintPath() {
	const K = S.anim.keys; if (K.length < 2) return;
	const n = 240, pts = new Float32Array(n * 3), o = animOpts(), t0 = K[0].t, t1 = K[K.length - 1].t;
	for (let i = 0; i < n; i++) pts.set(sampleKeys(K, t0 + (t1 - t0) * i / (n - 1), o).pos, i * 3);
	pathLine.geometry.dispose(); pathLine.geometry = new THREE.BufferGeometry(); pathLine.geometry.setAttribute('position', new THREE.BufferAttribute(pts, 3));
	pathDots.geometry.dispose(); pathDots.geometry = new THREE.BufferGeometry(); pathDots.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(K.flatMap(k => k.pos)), 3));
	const acc = getComputedStyle(document.documentElement).getPropertyValue('--acc').trim();
	if (acc) pathLine.material.color.set(acc);
}

// ----- second view (split screen)
const canvas2 = $('#c2');
let renderer2 = null, camera2 = null, controls2 = null;
function ensureView2() {
	if (renderer2) return;
	renderer2 = new THREE.WebGLRenderer({ canvas: canvas2, antialias: true, alpha: true, powerPreference: 'high-performance' });
	renderer2.setPixelRatio(Math.min(devicePixelRatio, 2));
	renderer2.shadowMap.enabled = true; renderer2.shadowMap.type = THREE.PCFShadowMap;
	camera2 = new THREE.PerspectiveCamera(40, 1, 5, 60000);
	controls2 = new OrbitControls(camera2, canvas2);
	controls2.enableDamping = true; controls2.screenSpacePanning = true;
	if (S.cam2) { camera2.position.fromArray(S.cam2.pos); controls2.target.fromArray(S.cam2.target); }
	else { camera2.position.set(-500, 700, 700); controls2.target.set(0, 40, 0); }
	controls2.addEventListener('change', () => { wake(150); S.cam2 = { pos: camera2.position.toArray(), target: controls2.target.toArray() }; save(); });
	controls2.update();
	tc2 = makeTC(camera2, canvas2, controls2);
	for (const e of libList()) makeProxy(e);
	canvas2.addEventListener('pointerdown', e => { down2 = { x: e.clientX, y: e.clientY, t: performance.now(), gizmo: tc2.enabled && tc2.axis !== null }; });
	canvas2.addEventListener('pointerup', e => {
		if (!down2 || down2.gizmo) { down2 = null; return; }
		if (Math.hypot(e.clientX - down2.x, e.clientY - down2.y) < 5) pickSelect(e, canvas2, camera2);
		down2 = null;
	});
}
let down2 = null, tc2 = null;
function setLens2() { if (!camera2) return; camera2.fov = THREE.MathUtils.radToDeg(2 * Math.atan(12 / S.focal2)); camera2.updateProjectionMatrix(); }
function renderView2() {
	if (!S.split || !renderer2) return;
	const r = canvas2.getBoundingClientRect();
	const w = Math.max(1, Math.floor(r.width)), h = Math.max(1, Math.floor(r.height));
	const sz = renderer2.getSize(new THREE.Vector2());
	if (sz.x !== w || sz.y !== h) { renderer2.setSize(w, h, false); camera2.aspect = w / h; setLens2(); }
	renderer2.toneMapping = TONES[S.tone]; renderer2.toneMappingExposure = 2 ** S.ev;
	const prev = shU.uShadow.value; shU.uShadow.value = dummyTex;
	const on = shU.uShOn.value; shU.uShOn.value = 0;
	renderer2.autoClear = true;
	const swapped = swapProxies();
	renderer2.render(scene, camera2);
	for (const [m, k, t] of swapped) m[k] = t;
	renderer2.autoClear = false;
	// the outline shows the shot itself (output aspect and lens), not the main viewport, which is taller in split view
	camProxy.position.copy(camera.position); camProxy.quaternion.copy(camera.quaternion); camProxy.aspect = S.resX / S.resY; camProxy.fov = THREE.MathUtils.radToDeg(2 * Math.atan(frameGeom().th));
	camProxy.near = 5; camProxy.far = camera.position.distanceTo(controls.target) * 1.15; camProxy.updateProjectionMatrix(); camProxy.updateMatrixWorld();
	camHelper.visible = ovOn('cam2'); camHelper.update();
	camPath.visible = ovOn('path') && S.anim.keys.length > 1;
	gizmoFor(tc2);
	renderer2.render(overlay, camera2);
	camPath.visible = false;
	camHelper.visible = false;
	shU.uShadow.value = prev; shU.uShOn.value = on;
}
const camProxy = new THREE.PerspectiveCamera();
const camHelper = new THREE.CameraHelper(camProxy);
camHelper.visible = false;
overlay.add(camHelper);

// ================================================================ layout

const stage = $('#stage'), frameEl = $('#frame');
function layout() {
	wake();
	stage.classList.toggle('split', !!S.split);
	const r = frameEl.getBoundingClientRect();
	const w = Math.max(1, Math.floor(r.width)), h = Math.max(1, Math.floor(r.height));
	renderer.setPixelRatio(Math.min(devicePixelRatio, PERF.dpr));
	renderer.setSize(w, h, false);
	viewAspect = w / h;
	const dw = renderer.domElement.width, dh = renderer.domElement.height;
	hdrRT.setSize(dw, dh);
	gtaoSize(dw, dh);
	syncCamera();
}
const gcd = (a, b) => b ? gcd(b, a % b) : a;
function ratioText(x, y) {
	const g = gcd(x, y), a = x / g, b = y / g;
	return a <= 32 && b <= 32 ? `${a}:${b}` : (x / y).toFixed(2) + ':1';
}
const outSize = () => [Math.max(16, Math.round(S.resX * S.resPct / 100)), Math.max(16, Math.round(S.resY * S.resPct / 100))];
function placeFrame(g) {
	const cf = $('#camframe'), pp = $('#passe');
	pp.style.setProperty('--pp', S.passe);
	pp.classList.toggle('noborder', !S.frameLine);
	cf.style.width = (g.fw * 100) + '%'; cf.style.height = (g.fh * 100) + '%';
	cf.style.left = ((1 - g.fw) * 50) + '%'; cf.style.top = ((1 - g.fh) * 50) + '%';
	const [w, h] = outSize();
	$('#camlabel').textContent = `${w} × ${h} · ${ratioText(S.resX, S.resY)} · ${Math.round(S.focal)} mm`;
}
new ResizeObserver(() => { if (!rendering) layout(); }).observe(frameEl);

// ================================================================ status, hud, toast, loading

const statusEl = $('#status');
function status(text, kind) { $('#statusText').textContent = text; statusEl.className = kind || ''; }
function bar(f) { $('#bar').style.width = (clamp(f, 0, 1) * 100).toFixed(1) + '%'; }
let toastT = 0;
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 2200); }
function setLoad(f, text) { if (f != null) $('#loadBar').style.width = (f * 100) + '%'; if (text) $('#loadText').textContent = text; }
function showLoading(text) { $('#loading').style.display = 'grid'; $('#loading b').textContent = 'Working'; setLoad(0.5, text); }
function hideLoading() {wake();  $('#loading').style.display = 'none'; }

// ================================================================ compositing: AO, denoise blend, contrast, tone mapping

const hdrRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
const compMat = new THREE.ShaderMaterial({
	uniforms: {
		tA: { value: null }, tB: { value: null }, uMix: { value: 0 }, tAO: { value: null }, uAO: { value: 0 },
		uHigh: { value: 0 }, uShad: { value: 0 }, uEV: { value: 1 }, uDither: { value: 0 },
		uContrast: { value: 1 }, uSat: { value: 1 }, uOpacity: { value: 1 },
		uLook: { value: false }, uTexel: { value: new THREE.Vector2() }, uFrame: { value: new THREE.Vector2(1, 1) }, uFA: { value: 1 },
		uWB: { value: new THREE.Vector3(1, 1, 1) }, uLift: { value: 0 }, uGamma: { value: 1 }, uGain: { value: 1 },
		uShadowT: { value: new THREE.Color() }, uHighT: { value: new THREE.Color() }, uSplit: { value: 0 },
		tBloom: { value: null }, uBloom: { value: 0 }, tDirt: { value: null }, uDirt: { value: 0 },
		uCA: { value: 0 }, uDistort: { value: 0 }, uVig: { value: 0 }, uVigSize: { value: 0.75 }, uVigSoft: { value: 0.6 },
		uGrain: { value: 0 }, uGrainSize: { value: 1 }, uGrainColor: { value: 0.2 }, uSeed: { value: 0 }, uSharpen: { value: 0 },
	},
	vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
	fragmentShader: COMPOSE_FRAG,
	transparent: true, depthTest: false, depthWrite: false,
});
let dirtTex = null;
let lookBypass = false;
const compQuad = new FullScreenQuad(compMat);

let gtao = null, aoDirty = true;
function gtaoSize(w, h) { if (gtao) gtao.setSize(Math.max(1, w), Math.max(1, h)); }
function ensureGTAO() {
	if (gtao) return gtao;
	const sz = renderer.getDrawingBufferSize(new THREE.Vector2());
	gtao = new GTAOPass(scene, camera, Math.max(1, sz.x), Math.max(1, sz.y));
	// 32-bit float depth: the default 24-bit buffer gives a regular dotted pattern on large flat floors
	const dt = new THREE.DepthTexture(); dt.format = THREE.DepthFormat; dt.type = THREE.FloatType;
	gtao.normalRenderTarget.dispose();
	gtao.normalRenderTarget = new THREE.WebGLRenderTarget(Math.max(1, sz.x), Math.max(1, sz.y), { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.HalfFloatType, depthTexture: dt });
	gtao.setGBuffer();
	gtao.output = GTAOPass.OUTPUT.Off;
	return gtao;
}
function renderAO() {
	const g = ensureGTAO();
	g.updateGtaoMaterial({ radius: S.aoRad, distanceExponent: 1.5, thickness: S.aoRad, scale: 1, samples: 16, distanceFallOff: 1 });
	g.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
	const bg = scene.background; scene.background = null;
	const hidden = [];
	world.traverse(o => { if (o.isMesh && o.material && o.material.transmission > 0.5 && o.visible) { o.visible = false; hidden.push(o); } });
	g.render(renderer, null, null);
	renderer.setRenderTarget(null);
	for (const o of hidden) o.visible = true;
	scene.background = bg;
	aoDirty = false;
	return g.pdRenderTarget.texture;
}

function compose(tex, dn, ao, aoStr, opacity, final) {
	const U = compMat.uniforms, L = S.look, on = L.on && !lookBypass;
	const sz = renderer.getDrawingBufferSize(new THREE.Vector2());
	U.uLook.value = on;
	U.uTexel.value.set(1 / sz.x, 1 / sz.y);
	// the viewport shows more than the shot: vignette, fringes and distortion follow the camera frame
	if (final) U.uFrame.value.set(1, 1); else { const g = frameGeom(); U.uFrame.value.set(g.fw, g.fh); }
	U.uFA.value = S.resX / S.resY;
	if (on) {
		U.uWB.value.copy(whiteBalance(L));
		U.uHigh.value = L.high || 0; U.uShad.value = L.shad || 0;
		U.uLift.value = L.lift; U.uGamma.value = L.gamma; U.uGain.value = L.gain;
		U.uShadowT.value.set(L.shadowTint).convertLinearToSRGB(); U.uHighT.value.set(L.highTint).convertLinearToSRGB(); U.uSplit.value = L.split;
		U.uCA.value = L.ca; U.uDistort.value = L.distort; U.uVig.value = L.vig; U.uVigSize.value = L.vigSize; U.uVigSoft.value = L.vigSoft;
		U.uGrain.value = L.grain; U.uGrainColor.value = L.grainColor ?? 0.2; U.uGrainSize.value = L.grainSize * (final ? Math.max(1, sz.y / 1080) : 1); U.uSharpen.value = L.sharpen;
		// each blur level adds its light once: divide by their number so Size does not change the brightness
		U.uBloom.value = L.bloom * 1.5 / bloomLevels(L); U.uDirt.value = L.dirt;
		if (L.bloom > 0) {
			U.tBloom.value = renderBloom(renderer, tex, dn, dn ? S.dnMix : 0, L, 2 ** S.ev, sz.x, sz.y);
			if (L.dirt > 0 && !dirtTex) dirtTex = makeDirt();
			U.tDirt.value = dirtTex;
		}
	}
	U.uEV.value = 2 ** S.ev;
	U.uDither.value = renderer.getRenderTarget() ? 0 : 1 / 255;
	compMat.uniforms.tA.value = tex;
	compMat.uniforms.tB.value = dn;
	compMat.uniforms.uMix.value = dn ? S.dnMix : 0;
	compMat.uniforms.tAO.value = ao;
	compMat.uniforms.uAO.value = ao ? aoStr : 0;
	compMat.uniforms.uContrast.value = S.contrast;
	compMat.uniforms.uSat.value = S.sat;
	compMat.uniforms.uOpacity.value = opacity;
	compMat.blending = opacity < 1 ? THREE.NormalBlending : THREE.NoBlending;
	compQuad.render(renderer);
}
function rasterTo(rt) {
	renderer.setRenderTarget(rt);
	renderer.setClearColor(0x000000, 0);
	renderer.clear();
	renderer.render(scene, camera);
	renderer.setRenderTarget(null);
}
let ptFade = 0, ptAO = null;
// floor grid: an overlay, depth-tested against the scene so objects hide it, also over the path-traced image
const grid = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
	transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
	uniforms: { uCell: { value: 10 }, uMajor: { value: 100 }, uFade: { value: 2000 } },
	vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
	fragmentShader: `
		uniform float uCell; uniform float uMajor; uniform float uFade; varying vec3 vW;
		float line(float s) { vec2 c = vW.xz / s; vec2 g = abs(fract(c - 0.5) - 0.5) / fwidth(c); return 1.0 - min(min(g.x, g.y), 1.0); }
		void main() {
			float minor = line(uCell) * 0.35, major = line(uMajor) * 0.8;
			float a = max(minor, major) * (1.0 - smoothstep(uFade * 0.5, uFade, length(vW.xz - cameraPosition.xz)));
			if (a < 0.01) discard;
			gl_FragColor = vec4(vec3(0.24, 0.25, 0.28), a * 0.85);
			#include <colorspace_fragment>
		}`,
}));
grid.scale.set(12000, 1, 12000); grid.position.y = 0.3; grid.renderOrder = -1; grid.frustumCulled = false;
overlay.add(grid);
const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false });
function present(withOverlay, dt = 0) {
	grid.visible = !!withOverlay && ovOn('grid');
	const usePT = S.pt && ptReady && pt.enablePathTracing && pt.samples >= 1 && !dragging && !ptStale();
	if (usePT) ptFade = Math.min(1, ptFade + dt / 0.3); else ptFade = 0;
	renderer.setRenderTarget(null);
	renderer.setClearColor(0x000000, 0);
	renderer.autoClear = false;
	renderer.clear();
	if (!usePT || ptFade < 1) {
		rasterTo(hdrRT);
		const ao = S.aoOn ? renderAO() : null;
		compose(hdrRT.texture, null, ao, S.aoStr, 1);
		if (usePT) aoDirty = true;
	}
	if (usePT) {
		if (S.aoOn && S.aoPT && (aoDirty || !ptAO)) ptAO = renderAO();
		const dn = S.denoise && DN.valid && DN.show ? dnTex : null;
		compose(pt.target.texture, dn, S.aoOn && S.aoPT ? ptAO : null, S.aoPTStr, ptFade);
	}
	if (withOverlay) {
		const tm = renderer.toneMapping;
		renderer.toneMapping = THREE.NoToneMapping;
		gizmoFor(tc);
		if (grid.visible) {
			// fill the depth buffer with the scene first so the grid goes behind objects
			const bg = scene.background; scene.background = null; scene.overrideMaterial = depthOnly;
			renderer.render(scene, camera);
			scene.overrideMaterial = null; scene.background = bg;
		}
		renderer.render(overlay, camera);
		renderer.toneMapping = tm;
	}
	renderer.autoClear = true;
}

// ================================================================ OIDN denoiser

const DN = { ok: !!navigator.gpu, nets: {}, busy: false, abort: null, valid: false, lastSpp: 0, show: true, error: '', ms: 0 };
let resetStamp = 0;
{
	const base = pt.reset.bind(pt);
	pt.reset = () => { resetStamp++; DN.valid = false; DN.lastSpp = 0; aoDirty = true; if (DN.abort) { DN.abort(); DN.abort = null; DN.busy = false; } base(); };
}
const b64 = s => (Uint8Array.fromBase64 ? Uint8Array.fromBase64(s) : Uint8Array.from(atob(s), ch => ch.charCodeAt(0))).buffer;
const toB64 = buf => {
	const u8 = new Uint8Array(buf);
	if (u8.toBase64) return u8.toBase64();
	let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
	return btoa(s);
};
async function loadNet(large) {
	const key = large ? 'large' : 'std';
	if (!DN.nets[key]) DN.nets[key] = (async () => {
		const oidn = await import('oidn-web');
		const r = await fetch(`oidn/${large ? 'rt_hdr_calb_cnrm_large' : 'rt_hdr_calb_cnrm'}.json`);
		if (!r.ok) throw Object.assign(new Error('denoiser network missing'), { fatal: true });
		const j = await r.json();
		return oidn.initUNetFromBuffer(b64(j.data), undefined, { aux: true, hdr: true });
	})().catch(e => { e.fatal = true; throw e; });
	return DN.nets[key];
}

const auxRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
// running average in two float targets: no blending into float buffers, which many GPUs (and phones) lack
let accRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.FloatType, depthBuffer: false });
let accRT2 = accRT.clone();
const accQuad = new FullScreenQuad(new THREE.ShaderMaterial({
	uniforms: { tPrev: { value: null }, tNew: { value: null }, uK: { value: 1 } },
	vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
	fragmentShader: 'uniform sampler2D tPrev, tNew; uniform float uK; varying vec2 vUv; void main(){ gl_FragColor = mix(texture2D(tPrev, vUv), texture2D(tNew, vUv), uK); }',
	depthTest: false, depthWrite: false, blending: THREE.NoBlending,
}));
const nrmMat = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
const jcam = new THREE.PerspectiveCamera();
const _r = new THREE.Vector3(), _u = new THREE.Vector3();

async function readFloat(rt, w, h) {
	const f = new Float32Array(w * h * 4);
	try { await renderer.readRenderTargetPixelsAsync(rt, 0, 0, w, h, f); }
	catch (e) { renderer.readRenderTargetPixels(rt, 0, 0, w, h, f); }
	return f;
}
const SRGB_LUT = new Uint8Array(256).map((_, i) => { const c = i / 255; return Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) * 255); });
function toSRGB8(u) { for (let i = 0; i < u.length; i++) if ((i & 3) !== 3) u[i] = SRGB_LUT[u[i]]; return u; }
function freeAux() { auxRT.setSize(1, 1); accRT.setSize(1, 1); accRT2.setSize(1, 1); }

// the composited image at 32-bit float precision. 'screen': look and view transform, sRGB values, for 16-bit PNG.
// 'screenlin': the same picture as linear light. 'graded': the look in scene-linear light without the view transform,
// so highlights above white are still there.
async function composeFloat(w, h, kind = 'screen') {
	const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, depthBuffer: false });
	// three applies the view transform and sRGB only on screen and on XR targets
	if (kind !== 'graded') { rt.texture.colorSpace = kind === 'screen' ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace; rt.isXRRenderTarget = true; }
	renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear();
	compose(pt.target.texture, S.denoise && DN.valid ? dnTex : null, S.aoOn && S.aoPT ? ptAO : null, S.aoPTStr, 1, true);
	renderer.setRenderTarget(null);
	const f = await readFloat(rt, w, h);
	rt.dispose();
	return f;
}
// distance from the camera in millimetres
const depthMat = new THREE.ShaderMaterial({
	vertexShader: 'varying vec3 vP; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); vP = p.xyz; gl_Position = projectionMatrix * p; }',
	fragmentShader: 'varying vec3 vP; void main(){ float d = length(vP); gl_FragColor = vec4(d, d, d, 1.0); }',
	side: THREE.DoubleSide,
});
async function renderDepth(w, h) {
	const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType });
	const bg = scene.background; scene.background = null; scene.overrideMaterial = depthMat;
	renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, camera);
	scene.overrideMaterial = null; scene.background = bg; renderer.setRenderTarget(null);
	const f = await readFloat(rt, w, h); rt.dispose();
	return f;
}
const grayQuad = new FullScreenQuad(new THREE.ShaderMaterial({
	uniforms: { t: { value: null } },
	vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
	fragmentShader: 'uniform sampler2D t; varying vec2 vUv; void main(){ float v = clamp(texture2D(t, vUv).r, 0.0, 1.0); gl_FragColor = vec4(v, v, v, 1.0); }',
	depthTest: false, depthWrite: false,
}));
async function readBytes(rt, w, h) {
	const u = new Uint8Array(w * h * 4);
	try { await renderer.readRenderTargetPixelsAsync(rt, 0, 0, w, h, u); } catch (e) { renderer.readRenderTargetPixels(rt, 0, 0, w, h, u); }
	return u;
}
async function renderAOPass(w, h) {
	ensureGTAO();
	const tex = renderAO();
	const rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false });
	grayQuad.material.uniforms.t.value = tex;
	renderer.setRenderTarget(rt); grayQuad.render(renderer); renderer.setRenderTarget(null);
	const u = await readBytes(rt, w, h); rt.dispose();
	return u;
}
function idColor(key) {
	let x = 2166136261; for (const ch of String(key)) { x ^= ch.charCodeAt(0); x = Math.imul(x, 16777619); }
	return new THREE.Color().setHSL(((x >>> 0) % 360) / 360, 0.75, 0.55);
}
// flat-coloured passes: object mask, object ID and material ID (no anti-aliasing for IDs, so colours stay exact)
async function renderIdPass(kind, w, h) {
	const rt = new THREE.WebGLRenderTarget(w, h, { samples: kind === 'mask' ? 4 : 0 });
	const swaps = [], hidden = [];
	const bg = scene.background; scene.background = null;
	world.traverse(o => {
		if (!o.isMesh) return;
		if (o.userData.backdrop) { if (o.visible) { o.visible = false; hidden.push(o); } return; }
		const rec = recOf(o);
		const c = kind === 'mask' ? new THREE.Color(1, 1, 1) : kind === 'objectid' ? idColor(rec?.id || o.uuid) : idColor(o.userData.mat || 'none');
		const m = new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, toneMapped: false, alphaTest: o.material.alphaTest || 0, alphaMap: o.material.alphaMap || null });
		swaps.push([o, o.material]); o.material = m;
	});
	renderer.setRenderTarget(rt); renderer.setClearColor(0, 1); renderer.clear(); renderer.render(scene, camera);
	renderer.setRenderTarget(null); renderer.setClearColor(0, 0);
	for (const [o, m] of swaps) { o.material.dispose(); o.material = m; }
	for (const o of hidden) o.visible = true;
	scene.background = bg;
	const u = await readBytes(rt, w, h); rt.dispose();
	return u;
}
async function renderAux(kind, w, h, passes) {
	const swaps = [];
	const bg = scene.background, ov = scene.overrideMaterial;
	if (kind !== 'normal') scene.traverse(o => {
		if (!o.isMesh) return;
		const m = o.material, tr = (m.transmission || 0) > 0.5;
		swaps.push([o, m, new THREE.MeshBasicMaterial({ color: tr ? 0xffffff : m.color, map: m.map || null, alphaMap: m.alphaMap || null, alphaTest: m.alphaTest || 0, transparent: m.transparent, opacity: m.opacity, side: m.side, toneMapped: false })]);
	});
	// the pass materials are on the scene only while this function draws: before every pause the scene gets its own
	// materials back, or the second view would draw the normal or albedo colours in between
	const passOn = () => { scene.background = null; if (kind === 'normal') scene.overrideMaterial = nrmMat; for (const [o, , a] of swaps) o.material = a; };
	const passOff = () => { scene.background = bg; scene.overrideMaterial = ov; for (const [o, m] of swaps) o.material = m; };
	passOn();
	const clear = kind === 'normal' ? new THREE.Color(0.5, 0.5, 0.5) : (bg && bg.isColor ? bg.clone() : new THREE.Color(1, 1, 1));
	auxRT.setSize(w, h); accRT.setSize(w, h); accRT2.setSize(w, h);
	const prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
	renderer.setRenderTarget(accRT); renderer.setClearColor(0x000000, 0); renderer.clear();
	camera.updateMatrixWorld();
	_r.setFromMatrixColumn(camera.matrixWorld, 0); _u.setFromMatrixColumn(camera.matrixWorld, 1);
	const near = camera.near, F = Math.max(camera.focusDistance, near * 2);
	const top0 = near * Math.tan(deg(camera.fov) / 2) / camera.zoom, h0 = 2 * top0, w0 = camera.aspect * h0;
	const apR = S.dof ? 0.5 * S.focal / S.fstop : 0;
	for (let i = 0; i < passes; i++) {
		const rr = Math.sqrt((i + Math.random()) / passes) * apR, th = Math.random() * Math.PI * 2;
		const dx = rr * Math.cos(th), dy = rr * Math.sin(th) * S.anamorph;
		jcam.position.copy(camera.position).addScaledVector(_r, dx).addScaledVector(_u, dy);
		jcam.quaternion.copy(camera.quaternion); jcam.updateMatrixWorld();
		const sx = (Math.random() - 0.5) * w0 / w, sy = (Math.random() - 0.5) * h0 / h;
		const left = -w0 / 2 + sx - dx * near / F, top = top0 + sy - dy * near / F;
		jcam.projectionMatrix.makePerspective(left, left + w0, top, top - h0, near, camera.far);
		jcam.projectionMatrixInverse.copy(jcam.projectionMatrix).invert();
		renderer.setRenderTarget(auxRT); renderer.setClearColor(clear, 1); renderer.clear();
		renderer.render(scene, jcam);
		const U = accQuad.material.uniforms;
		U.tPrev.value = accRT.texture; U.tNew.value = auxRT.texture; U.uK.value = 1 / (i + 1);
		renderer.setRenderTarget(accRT2); accQuad.render(renderer);
		[accRT, accRT2] = [accRT2, accRT];
		if (w * h > 1.5e6 && i % 4 === 3 && i < passes - 1) {
			renderer.setRenderTarget(null); renderer.setClearColor(prevClear, prevAlpha); passOff();
			await gpuIdle();
			passOn();
		}
	}
	renderer.setRenderTarget(null); renderer.setClearColor(prevClear, prevAlpha);
	passOff();
	for (const [, , a] of swaps) a.dispose();
	const f = await readFloat(accRT, w, h);
	const u8 = new Uint8ClampedArray(w * h * 4);
	for (let k = 0; k < u8.length; k++) u8[k] = f[k] * 255 + 0.5;
	return u8;
}

const dnTex = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType);
async function denoise(large) {
	const net = await loadNet(large);
	const stamp = resetStamp, spp = Math.floor(pt.samples);
	const t0 = performance.now();
	const tgt = pt.target, w = tgt.width, h = tgt.height;
	const color = await readFloat(tgt, w, h);
	if (stamp !== resetStamp) return false;
	for (let k = 0; k < color.length; k++) { const v = color[k]; color[k] = v >= 0 ? (v < 2e4 ? v : 2e4) : 0; }
	const passes = S.dof && S.fstop < 16 ? (w * h > 4e6 ? 24 : 48) : 12;
	const albedo = await renderAux('albedo', w, h, passes);
	if (stamp !== resetStamp) return false;
	const normal = await renderAux('normal', w, h, passes);
	if (w * h > 1.5e6) freeAux();
	const out = await new Promise((res, rej) => {
		DN.abort = net.tileExecute({
			color: { data: color, width: w, height: h },
			albedo: { data: albedo, width: w, height: h },
			normal: { data: normal, width: w, height: h },
			done: d => res(d), error: e => rej(e),
		});
	});
	DN.abort = null;
	if (stamp !== resetStamp) return false;
	const data = out.data || out;
	for (let k = 3; k < data.length; k += 4) data[k] = color[k];
	if (dnTex.image.width !== w || dnTex.image.height !== h) { dnTex.dispose(); dnTex.image = { data, width: w, height: h }; }
	else dnTex.image.data = data;
	dnTex.needsUpdate = true; wake(100);
	DN.valid = true; DN.lastSpp = spp; DN.ms = performance.now() - t0;
	return true;
}
function maybeDenoise() {
	if (BENCH || !S.denoise || !DN.ok || DN.busy || !ptReady || pt.isCompiling) return;
	const s = Math.floor(pt.samples);
	const next = DN.lastSpp ? Math.min(S.spp, DN.lastSpp * 4) : Math.min(S.dnStart, S.spp);
	if (s < next || (DN.lastSpp >= S.spp)) return;
	DN.busy = true;
	denoise(S.dnLarge).catch(e => {
		console.error(e); DN.error = String(e.message || e);
		if (e.fatal || /adapter|gpu/i.test(DN.error)) { DN.ok = false; toast('Denoiser unavailable here: ' + DN.error); if (currentTab() === 'out') buildOutUI(); }
	})
		.finally(() => { DN.busy = false; });
}

let lastHud = '';
function hud() {
	let txt, kind, f = 0;
	if (!S.pt) { txt = 'Live preview · path tracing paused'; kind = ''; }
	else if (dragging) { txt = 'Live preview · moving'; kind = ''; }
	else if (!ptReady) { txt = 'Preparing path tracer'; kind = 'busy'; }
	else if (pt.isCompiling) { txt = 'Compiling path tracer shaders'; kind = 'busy'; }
	else if (pt.samples < 1) { txt = 'Live preview · path tracing starts when you stop'; kind = ''; }
	else {
		const s = Math.min(S.spp, Math.floor(pt.samples));
		f = s / S.spp;
		txt = s >= S.spp ? `Path traced · ${S.spp} samples · done` : `Path tracing · ${s} / ${S.spp} samples`;
		if (S.denoise && DN.valid && DN.show) txt += ` · denoised at ${DN.lastSpp}`;
		else if (S.denoise && DN.busy) txt += ' · denoising';
		kind = s >= S.spp ? 'done' : 'pt';
	}
	if (txt !== lastHud) { lastHud = txt; status(txt, kind); $('#hudMode').textContent = txt.split(' · ')[0]; }
	bar(f);
}

// ================================================================ GPU pacing
// Path-tracing work is sent one tile at a time, and the next tile only once the GPU has finished the
// last. Without this, work piles up faster than the card can do it: the page stops responding, and a
// tile that runs for seconds can make the graphics driver reset the page.
const glc = renderer.getContext();
// GPU pacing. Path tracing keeps several tiles waiting on the graphics card, each followed by a fence. The browser only
// learns that a tile is finished some milliseconds late, so with one tile at a time a fast card spends most of its time idle.
const fence = () => { const f = glc.fenceSync(glc.SYNC_GPU_COMMANDS_COMPLETE, 0); glc.flush(); return f; };
const fenceDone = f => glc.clientWaitSync(f, 0, 0) !== glc.TIMEOUT_EXPIRED;
const GQ = { list: [], last: 0, recent: [], est: 0 };
function gqPush(tiles) { GQ.list.push({ f: fence(), at: performance.now(), tiles }); }
// takes finished tiles off the queue and works out what one costs: the time since the previous finish, shared between them
function gqPoll() {
	const L = GQ.list; let n = 0;
	while (n < L.length && fenceDone(L[n].f)) glc.deleteSync(L[n++].f);
	if (!n) return;
	const now = performance.now(), done = L.splice(0, n), ms = (now - Math.max(GQ.last, done[0].at)) / n;
	GQ.last = now;
	if (done[n - 1].tiles === pt.tiles.x) {
		GQ.recent.push(ms); if (GQ.recent.length > 5) GQ.recent.shift();
		GQ.est = [...GQ.recent].sort((x, y) => x - y)[GQ.recent.length >> 1];      // the median ignores a single hitch
	}
	for (const d of done) noteTile(ms, d.tiles);
}
// Room for one more tile when everything waiting stays within `budget` milliseconds of work. Until the first tile has been
// measured only one is sent: sixteen unknown tiles could lock up a slow card. After that two are always waiting unless they
// are very slow, because with one the measured time includes the browser's delay and the queue would never grow.
const gqRoom = (budget, two = 100) => { const n = GQ.list.length; return !n || (GQ.est > 0 && n < 16 && ((n < 2 && GQ.est < two) || (n + 1) * GQ.est <= budget)); };
const gqReset = () => { GQ.recent.length = 0; GQ.est = 0; };
const tick = () => document.hidden ? yieldNow() : new Promise(r => setTimeout(r, 2));     // timers are throttled in hidden tabs
// waits until everything sent to the graphics card so far is finished
async function gpuIdle(maxWait = 20000) {
	const f = fence(), t0 = performance.now();
	await tick();
	while (!fenceDone(f) && performance.now() - t0 < maxWait) await tick();
	glc.deleteSync(f);
}
// Keep each tile near the target time: more tiles on a slow GPU, fewer on a fast one. Work follows the area, so the
// number per side follows the square root. The size changes only between whole samples, on the average of at least one
// sample. Every tile also has a fixed cost; when smaller tiles are not clearly quicker, splitting only slows it down.
const TILE = { sum: 0, n: 0, cap: 24, was: null, skip: 1 };
function resetTiles() { TILE.sum = TILE.n = 0; TILE.skip = 1; TILE.cap = 24; TILE.was = null; gqReset(); }
function noteTile(ms, tiles) {
	if (TILE.skip) { TILE.skip = 0; return; }      // the first tile includes preparing the shaders
	if (tiles === pt.tiles.x) { TILE.sum += Math.min(ms, GQ.est * 3 || ms); TILE.n++; }
}
function adaptTiles(target) {
	const t = pt.tiles.x, was = TILE.was;
	if (TILE.n < Math.max(4, t * t) || !Number.isInteger(pt.samples)) return;
	const avg = TILE.sum / TILE.n;
	TILE.sum = TILE.n = 0;
	// larger tiles are known to cost more; smaller ones are assumed to cost the same until they are measured
	const set = n => { const e = GQ.est * Math.max(1, (t / n) ** 2); pt.tiles.set(n, n); gqReset(); GQ.est = e; };
	if (was && t > was.t && avg > was.ms * ((was.t / t) ** 2 + 1) / 2) { TILE.cap = was.t; TILE.was = null; set(was.t); return; }
	TILE.was = { t, ms: avg };
	if (avg < target * 2 && (avg > target / 3 || t === 1)) return;
	const n = clamp(Math.round(t * clamp(Math.sqrt(avg / target), 0.5, 2)), 1, TILE.cap);
	if (n !== t) set(n);
}
// Live path tracing keeps about two frames of work waiting, so the card never runs dry between two screen refreshes.
const PT_AHEAD = 48, PT_TILE = 18;
let BENCH = false;      // the speed test lets the live view run on without a sample limit
let pumpT = 0, ptFresh = false, ptDrawn = 0;
// a reset is only carried out by the next renderSample(), so until then the old image no longer matches the camera
const ptStale = () => pt._queueReset;
const ptRunning = () => S.pt && ptReady && !dragging && !rendering && (BENCH || pt.samples < S.spp || ptStale());
function ptStep() {
	const before = pt.samples, t = pt.tiles.x;
	pt.renderSample();
	if (pt.samples === before) return false;      // still waiting for the camera to rest, or compiling
	gqPush(t); ptFresh = true;
	return true;
}
function ptPump() {
	clearTimeout(pumpT); pumpT = 0;
	gqPoll();
	if (!ptRunning()) return;
	adaptTiles(PT_TILE);
	// while someone is clicking or dragging the queue is kept short, so the interface gets its turn on the graphics card
	const quiet = performance.now() > wakeUntil;
	while ((quiet ? gqRoom(PT_AHEAD, 40) : gqRoom(16, 8)) && ptRunning() && ptStep()) { /* fill the queue */ }
	if (GQ.list.length) pumpT = setTimeout(ptPump, 4);
}

// ================================================================ main loop

let rendering = false, dragging = false;
const timer = new THREE.Timer();
const TONES = { agx: THREE.AgXToneMapping, aces: THREE.ACESFilmicToneMapping, neutral: THREE.NeutralToneMapping, cineon: THREE.CineonToneMapping, linear: THREE.LinearToneMapping };
const selBox = new THREE.Box3Helper(new THREE.Box3(), 0xff8a57);
selBox.material.depthTest = false; selBox.material.transparent = true; selBox.material.opacity = 0.8; selBox.renderOrder = 8;
selBox.visible = false;
overlay.add(selBox);
const HEARTBEAT = 1000;     // a still scene is redrawn once a second, in case something changed without calling wake()
let drawnAt = 0;
const DRAWS = { main: 0, second: 0 };
function loop() {
	requestAnimationFrame(loop);
	if (rendering || !booted) return;      // nothing is visible behind the loading screen
	const now = performance.now();
	timer.update(); const dt = Math.min(0.1, timer.getDelta());
	stepAnim(dt);
	stepPlay(dt);
	controls.autoRotate = S.turntable && !ANIM.playing;
	controls.autoRotateSpeed = S.ttSpeed * 2;
	controls.update(dt);
	if (S.split) controls2?.update();
	const baking = SH.table && SH.k < SH.total && proxies.length > 0;
	bakeStep();
	if (S.pt && ptReady && !dragging) {
		pt.enablePathTracing = true;
		pt.pausePathTracing = !BENCH && pt.samples >= S.spp;
		ptPump();
		if (!ptStale()) maybeDenoise();
	}
	const moving = !!anim || ANIM.playing || S.turntable || dragging || (baking && (SH.k % 48 === 0 || SH.k >= SH.total)) || now < wakeUntil || now - drawnAt > HEARTBEAT;
	const usePT = S.pt && ptReady && pt.samples >= 1 && !dragging && !ptStale();
	// a finished tile is shown when it completes a sample, or four times a second when samples are slow
	const fresh = ptFresh && (Number.isInteger(pt.samples) || now - ptDrawn > 250);
	if (moving || fresh || (usePT && ptFade < 1) || (!usePT && ptFade > 0)) {
		if (fresh) { ptFresh = false; ptDrawn = now; }
		syncHelpers();
		if (sel?.node && sel.node.parent && recOf(sel.node)?.kind !== 'light') { selBox.box.setFromObject(sel.node); selBox.visible = ovOn('box') && !selBox.box.isEmpty(); }
		else selBox.visible = false;
		renderer.toneMapping = TONES[S.tone];
		renderer.toneMappingExposure = 2 ** S.ev;
		present(true, dt); DRAWS.main++;
		if (moving) { drawnAt = now; if (S.split) { renderView2(); DRAWS.second++; } }
	}
	hud();
}
// anything a person does can change the picture, and so can files that finish loading
for (const t of ['pointerdown', 'pointerup', 'click', 'dblclick', 'wheel', 'keydown', 'keyup', 'input', 'change', 'drop', 'dragover', 'dragleave', 'resize']) addEventListener(t, () => wake(700), { capture: true, passive: true });
addEventListener('pointermove', e => { if (e.buttons || stage.contains(e.target)) wake(150); }, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => wake(500));
THREE.DefaultLoadingManager.onLoad = () => wake(500);
THREE.DefaultLoadingManager.onProgress = () => wake(200);

// ================================================================ picking & selection

const ray = new THREE.Raycaster();
function rayFrom(e, cv, cam) {
	const r = cv.getBoundingClientRect();
	ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), cam);
}
function pickMesh(e, cv = canvas, cam = camera) {
	rayFrom(e, cv, cam);
	ray.firstHitOnly = false;
	const list = [];
	world.traverseVisible(o => { if (o.isMesh) list.push(o); });
	return ray.intersectObjects(list, false)[0] || null;
}
function pickLight(e, cv, cam) {
	rayFrom(e, cv, cam);
	const balls = OBJS.filter(r => r.kind === 'light' && r.helper?.visible).map(r => r.helper.userData.ball);
	const h = ray.intersectObjects(balls, false)[0];
	return h ? h.object.userData.lightRec : null;
}
function pickSelect(e, cv = canvas, cam = camera) {
	const lr = pickLight(e, cv, cam);
	if (lr) { select(lr.root); return; }
	const h = pickMesh(e, cv, cam);
	if (!h) { select(null); return; }
	if (h.object.userData.backdrop) { select('floor'); return; }
	const rec = recOf(h.object);
	if (!rec) { select(null); return; }
	if (e.altKey || (sel?.node === rec.root && rec.root.children.length > 1 && !e.shiftKey)) select(h.object);
	else select(rec.root);
}

// one gizmo per viewport, each sized for its own camera; both follow the same selection and settings
const TCS = [];
let tcBefore = null;
function makeTC(cam, dom, orbit) {
	const t = new TransformControls(cam, dom);
	t.setSpace(S.space);
	t.addEventListener('dragging-changed', e => {
		orbit.enabled = !e.value;
		dragging = e.value;
		if (e.value) { tcBefore = undoMark(); pt.enablePathTracing = false; if (t.object) t._s0 = t.object.scale.clone(); }
		else {
			const n = t.object;
			if (n && recOf(n)?.kind === 'light') { ptLights(); } else { markScene(); queueBake(); }
			if (tcBefore) pushUndo('Transform', tcBefore);
			tcBefore = null;
			refreshProps();
			autosave();
		}
	});
	t.addEventListener('objectChange', () => {
		const o = t.object, s0 = t._s0;
		if (S.scaleLock && t.mode === 'scale' && o && s0) {
			// follow the axis that moved most, as a ratio, and apply it to all three
			const r = [o.scale.x / s0.x, o.scale.y / s0.y, o.scale.z / s0.z];
			const k = r.reduce((a, v) => Math.abs(Math.log(Math.abs(v) || 1e-6)) > Math.abs(Math.log(Math.abs(a) || 1e-6)) ? v : a, 1);
			o.scale.copy(s0).multiplyScalar(k);
		}
		refreshTransformFields(); if (recOf(t.object)?.kind === 'light') ptLights(); });
	const h = t.getHelper(); h.userData.tc = t;
	overlay.add(h);
	TCS.push(t);
	syncTC(t);
	return t;
}
function syncTC(t) {
	const on = S.gizmo !== 'none' && ovOn('gizmo');
	if (on) t.setMode(S.gizmo);
	t.enabled = on;
	t.setSpace(S.space);
	t.setTranslationSnap(S.snap ? S.snapMove : null);
	t.setRotationSnap(S.snap ? deg(S.snapRot) : null);
	t.setScaleSnap(S.snap ? 0.1 : null);
	if (sel?.node && on) t.attach(sel.node); else t.detach();
}
const tc = makeTC(camera, canvas, controls);
function applySnap() { TCS.forEach(syncTC); }
// show only the gizmo that belongs to the view being drawn
function gizmoFor(t) { for (const x of TCS) x.getHelper().visible = x === t && x.enabled && !!x.object; }
function setGizmo(mode) {
	S.gizmo = S.gizmo === mode ? 'none' : mode;
	TCS.forEach(syncTC); save();
	document.querySelectorAll('[data-gz]').forEach(b => b.setAttribute('aria-pressed', b.dataset.gz === S.gizmo));
	if (S.gizmo === 'none') toast('Transform tool off: click to select only');
}

function select(x) {
	wake();
	if (x === 'floor') sel = { kind: 'floor' };
	else if (x) sel = { kind: 'node', node: x };
	else sel = null;
	TCS.forEach(syncTC);
	const lib = selLib();
	if (lib) { S.editMat = lib.id; }
	buildOutliner(); buildProps(); buildMatCol();
	if (sel?.node && recOf(sel.node)?.kind === 'light' && currentTab() === 'light') buildLightUI();
	if (sel?.node) firstTip('select');
}
// tips exist once the whole app has loaded; settings restored before that must not trigger them
function firstTip(id) { if (window.__studio) TIPS.show(id); }
function selMeshes() {
	if (!sel) return [];
	if (sel.kind === 'floor') return [];
	return meshesOf(sel.node);
}
function selLib() {
	if (sel?.kind === 'floor') return floorLib;
	const ms = selMeshes();
	return ms.length ? libOf(ms[0]) : null;
}

let down = null;
canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now(), gizmo: tc.enabled && tc.axis !== null }; anim = null; });
canvas.addEventListener('pointerup', e => {
	if (!down) return;
	const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
	if (moved < 5 && performance.now() - down.t < 400 && !down.gizmo && e.button === 0) {
		if (focusPicking) {
			const h = pickMesh(e);
			if (h) { focusAt(e, h); setFocusPick(false); }
		} else pickSelect(e);
	}
	down = null;
});
canvas.addEventListener('dblclick', e => { const h = pickMesh(e); if (h) focusAt(e, h); });

let focusPicking = false;
function setFocusPick(on) {
	focusPicking = on;
	canvas.style.cursor = on ? 'crosshair' : '';
	document.querySelectorAll('[data-focuspick]').forEach(b => b.setAttribute('aria-pressed', on));
	if (on) toast('Click the spot that should be sharp');
}
function focusAt(e, h) {
	S.autofocus = false;
	S.focus = h.point.distanceTo(camera.position);
	if (!S.dof) { S.dof = true; if (currentTab() === 'cam') buildCamUI(); }
	ui.autofocus?.set(false);
	syncCamera(); save();
	const r = frameEl.getBoundingClientRect(), fm = $('#focusMark');
	fm.style.left = (e.clientX - r.left) + 'px'; fm.style.top = (e.clientY - r.top) + 'px';
	fm.classList.add('on'); setTimeout(() => fm.classList.remove('on'), 700);
	toast(`Focus set to ${Math.round(S.focus)} mm`);
}

// ================================================================ undo / redo (snapshots of the scene description)

const UNDO = [], REDO = [];
function undoMark() { return snapshot(); }
function pushUndo(label, before) {
	const after = snapshot();
	if (JSON.stringify(before.d) === JSON.stringify(after.d)) return;
	UNDO.push({ label, before, after }); if (UNDO.length > 80) UNDO.shift();
	REDO.length = 0; paintUndo();
}
async function undo() { const u = UNDO.pop(); if (!u) return; REDO.push(u); await restoreSnap(u.before); toast('Undo ' + u.label.toLowerCase()); paintUndo(); }
async function redo() { const u = REDO.pop(); if (!u) return; UNDO.push(u); await restoreSnap(u.after); toast('Redo ' + u.label.toLowerCase()); paintUndo(); }
function paintUndo() {
	const a = $('#btnUndo'), b = $('#btnRedo');
	if (a) { a.disabled = !UNDO.length; a.dataset.tip = UNDO.length ? `Undo ${UNDO[UNDO.length - 1].label.toLowerCase()} (Ctrl+Z)` : 'Nothing to undo'; }
	if (b) { b.disabled = !REDO.length; b.dataset.tip = REDO.length ? `Redo ${REDO[REDO.length - 1].label.toLowerCase()} (Ctrl+Shift+Z)` : 'Nothing to redo'; }
}
// a snapshot keeps live objects (so deleted things come back with their geometry) plus a plain description
function snapshot() {
	return {
		recs: OBJS.slice(),
		d: {
			objs: OBJS.map(r => ({ id: r.id, name: r.name, m: r.root.matrix.toArray(), vis: r.root.visible, L: r.L ? structuredClone(r.L) : null, parts: meshesOf(r.root).map(m => [m.name, m.userData.mat, m.matrix.toArray(), m.visible]) })),
			lib: libList().map(e => ({ id: e.id, name: e.name, p: structuredClone(e.p) })),
			floor: S.floorMat,
			env: { hdri: S.hdri, envInt: S.envInt, envRot: S.envRot, bg: S.bg, ev: S.ev, floorOn: S.floorOn, look: structuredClone(S.look) },
			anim: structuredClone(S.anim.keys), dur: S.anim.dur,
		},
		libs: new Map(LIB),
	};
}
async function restoreSnap(s) {
	for (const r of OBJS.slice()) if (!s.recs.includes(r)) removeRec(r, true);
	for (const r of s.recs) if (!OBJS.includes(r)) addRec(r, { silent: true });
	for (const [id, e] of s.libs) if (!LIB.has(id)) LIB.set(id, e);
	for (const id of [...LIB.keys()]) if (!s.libs.has(id)) LIB.delete(id);
	for (const m of s.d.lib) { const e = LIB.get(m.id); if (e) { e.name = m.name; Object.assign(e.p, structuredClone(m.p)); applyLib(e, true); } }
	OBJS.sort((a, b) => s.recs.indexOf(a) - s.recs.indexOf(b));
	for (const o of s.d.objs) {
		const r = OBJS.find(x => x.id === o.id); if (!r) continue;
		r.name = o.name; r.root.name = o.name;
		r.root.matrix.fromArray(o.m); r.root.matrix.decompose(r.root.position, r.root.quaternion, r.root.scale);
		r.root.visible = o.vis;
		if (o.L) { Object.assign(r.L, structuredClone(o.L)); applyLight(r); }
		const ms = meshesOf(r.root);
		o.parts.forEach(([name, mat, mm, vis], i) => {
			const m = ms[i]; if (!m) return;
			m.name = name; m.visible = vis;
			m.matrix.fromArray(mm); m.matrix.decompose(m.position, m.quaternion, m.scale);
			if (m.userData.mat !== mat) assignMat(m, mat);
		});
	}
	if (s.d.floor !== S.floorMat) setFloorMat(s.d.floor);
	if (s.d.env) {
		const v = s.d.env;
		Object.assign(S, { envInt: v.envInt, envRot: v.envRot, bg: v.bg, ev: v.ev, floorOn: v.floorOn }); Object.assign(S.look, v.look);
		if (v.hdri !== S.hdri) setHDRI(v.hdri).catch(() => {}); else syncEnv();
	}
	if (s.d.anim) { S.anim.keys = structuredClone(s.d.anim); S.anim.dur = s.d.dur || S.anim.dur; animChanged(); }
	if (sel?.node && !recOf(sel.node)?.root.parent) select(null);
	saveLib(); markScene(); queueBake(); syncBackdrop(false);
	buildOutliner(); buildProps(); buildMatCol(); refreshTab();
}

// ================================================================ scene save / open / autosave (IndexedDB)

// settings that change the picture and so belong in a scene file; the interface keeps its own
const SCENE_KEYS = ['hdri', 'envInt', 'envRot', 'bg', 'bgColor', 'bgBlur', 'bgInt', 'floorOn', 'tone', 'ev', 'contrast', 'sat', 'look', 'aoOn', 'aoStr', 'aoRad', 'aoPT', 'aoPTStr', 'dof', 'fstop', 'anamorph', 'resX', 'resY', 'resPct', 'views', 'bounces'].filter(k => k in DEF || k === 'look');
function describe(withBytes) {
	const used = new Set(OBJS.filter(r => r.asset).map(r => r.asset));
	const assets = {};
	for (const k of used) assets[k] = (ASSETS.get(k) || []).map(f => ({ name: f.name, bytes: withBytes === 'b64' ? toB64(f.bytes) : f.bytes }));
	return {
		app: 'product-studio', v: 2,
		objs: OBJS.map(r => ({
			id: r.id, kind: r.kind, name: r.name, prim: r.prim, amb: r.amb, asset: r.asset,
			m: r.root.matrix.toArray(), vis: r.root.visible, L: r.L || null,
			parts: meshesOf(r.root).map(m => [m.name, m.userData.mat, m.matrix.toArray(), m.visible]),
		})),
		lib: libList().map(e => ({ id: e.id, name: e.name, p: e.p, file: e.file })),
		floorMat: S.floorMat,
		cam: { pos: camera.position.toArray(), target: controls.target.toArray(), focal: S.focal },
		anim: S.anim,
		set: Object.fromEntries(SCENE_KEYS.map(k => [k, structuredClone(S[k])])),
		assets,
	};
}
const clampN = (v, a, b, other) => typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : other;
async function loadDescription(d, fromFile) {
	showLoading('Opening scene');
	try {
		// scenes can come from other people, so everything is checked before it is used
		const list = a => Array.isArray(a) ? a : [];
		d = { ...d, lib: list(d.lib).filter(m => m && typeof m === 'object').map(m => ({ id: text(m.id, 40), name: text(m.name), file: !!m.file, p: material(m.p) })), objs: list(d.objs).filter(o => o && typeof o === 'object').map(o => ({ ...o, id: text(o.id, 40), name: text(o.name), L: o.L ? plain(o.L) : null })), anim: d.anim ? plain(d.anim) : null, set: d.set ? plain(d.set) : null };
		if (d.anim) { d.anim.fps = clampN(d.anim.fps, 1, 120, 30); d.anim.dur = clampN(d.anim.dur, 0.1, 600, 6); if (!Array.isArray(d.anim.keys)) d.anim.keys = []; }
		if (d.set) for (const k of ['resX', 'resY']) if (k in d.set) d.set[k] = Math.round(clampN(d.set[k], 16, 16384, DEF[k]));
		for (const r of OBJS.slice()) removeRec(r, true);
		select(null);
		for (const [k, files] of Object.entries(d.assets || {})) ASSETS.set(k, files.map(f => ({ name: f.name, bytes: typeof f.bytes === 'string' ? b64(f.bytes) : f.bytes })));
		for (const m of d.lib || []) {
			if (m.file) continue;
			const e = LIB.get(m.id);
			if (e) { e.name = m.name; Object.assign(e.p, structuredClone(BASE_MAT), m.p); applyLib(e, true); }
			else libAdd(m.name, m.p, { id: m.id, quiet: true });
		}
		for (const o of d.objs || []) {
			let rec = null;
			try {
				if (o.kind === 'prim') { rec = makePrim(o.prim); rec.id = o.id; }
				else if (o.kind === 'amb') rec = await addAmbience(o.amb, { silent: true, recId: o.id });
				else if (o.kind === 'model') {
					const files = ASSETS.get(o.asset);
					if (!files) continue;
					rec = { kind: 'model', id: o.id, asset: o.asset };
					const res = await parseModel(files, o.id);
					rec.root = res.root;
				} else if (o.kind === 'light') { rec = makeLight(o.L); rec.id = o.id; }
			} catch (e) { console.error(e); continue; }
			if (!rec) continue;
			rec.name = o.name;
			if (!OBJS.includes(rec)) addRec(rec, { silent: true });
			rec.root.matrix.fromArray(o.m); rec.root.matrix.decompose(rec.root.position, rec.root.quaternion, rec.root.scale);
			rec.root.visible = o.vis !== false;
			const ms = meshesOf(rec.root);
			(o.parts || []).forEach(([name, mat, mm, vis], i) => {
				const m = ms[i]; if (!m) return;
				m.name = name; m.visible = vis !== false;
				m.matrix.fromArray(mm); m.matrix.decompose(m.position, m.quaternion, m.scale);
				const fm = (d.lib || []).find(x => x.id === mat);
				if (fm && fm.file && LIB.get(mat)) { const e = LIB.get(mat); Object.assign(e.p, fm.p); e.name = fm.name; applyLib(e, true); }
				if (LIB.has(mat)) assignMat(m, mat);
			});
			if (rec.kind === 'light') applyLight(rec);
		}
		if (d.floorMat && LIB.has(d.floorMat)) setFloorMat(d.floorMat);
		if (d.cam) { camera.position.fromArray(d.cam.pos); controls.target.fromArray(d.cam.target); if (d.cam.focal) S.focal = d.cam.focal; controls.update(); }
		S.anim = Object.assign(structuredClone(DEF.anim), { vfmt: S.anim.vfmt, vspp: S.anim.vspp }, d.anim ? structuredClone(d.anim) : {}); ANIM.t = 0; animChanged();
		if (fromFile && d.set) {
			const { look, hdri, ...v } = d.set;
			for (const k of SCENE_KEYS) if (k in v && typeof v[k] === typeof DEF[k]) S[k] = structuredClone(v[k]);
			if (look) Object.assign(S.look, structuredClone(LOOK_DEF), like(LOOK_DEF, look));
			if (HDRIS.some(h => h.id === hdri)) try { await setHDRI(hdri); } catch (e) { syncEnv(); }
			save();
		}
	} finally { hideLoading(); }
	UNDO.length = 0; REDO.length = 0; paintUndo();
	saveLib(); markScene(); queueBake(); syncBackdrop(false);
	buildOutliner(); buildProps(); buildMatCol(); refreshTab(); syncCamera();
	if (fromFile) toast('Scene opened');
}

const IDB = { db: null };
function idb() {
	if (IDB.db) return IDB.db;
	IDB.db = new Promise((res, rej) => {
		try {
			const r = indexedDB.open('product-studio', 1);
			r.onupgradeneeded = () => r.result.createObjectStore('kv');
			r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
		} catch (e) { rej(e); }
	});
	return IDB.db;
}
addEventListener('pagehide', () => { if (booted && autoT) { clearTimeout(autoT); autoT = 0; idbPut('scene', describe('raw')).catch(() => {}); } });
async function idbPut(k, v) { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
async function idbGet(k) { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction('kv'); const q = t.objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
let autoT = 0, booted = false;
function autosave() {
	if (!booted) return;
	clearTimeout(autoT);
	autoT = setTimeout(() => { autoT = 0; idbPut('scene', describe('raw')).catch(() => { /* storage unavailable */ }); }, 800);
}

async function saveScene() {
	const d = describe('b64');
	const blob = new Blob([JSON.stringify(d)], { type: 'application/json' });
	await saveBlob(blob, `studio-scene-${stamp()}.studio.json`);
}
function openScene() {
	pickFile('.json', async f => {
		try { const d = JSON.parse(await f.text()); if (d.app !== 'product-studio') throw new Error('not a studio scene'); await loadDescription(d, true); }
		catch (e) { console.error(e); toast('Could not open ' + f.name + ': ' + e.message); }
	});
}
async function newScene() {
	const before = undoMark();
	for (const r of OBJS.slice()) removeRec(r, true);
	select(null);
	await startScene();
	pushUndo('New scene', before);
	buildOutliner(); buildMatCol(); refreshTab();
}
// the scene a first visit opens with: the speaker from the website, a plant, soft studio light
async function startScene() {
	S.anim = Object.assign(structuredClone(DEF.anim), { vfmt: S.anim.vfmt, vspp: S.anim.vspp }); ANIM.t = 0; animChanged();
	let hero = null;
	try {
		const files = [{ name: 'Speaker.glb', bytes: await (await fetch('start/speaker.glb')).arrayBuffer() }], rec = { kind: 'model', id: uid('o') }, { root } = await parseModel(files, rec.id), key = uid('a');
		ASSETS.set(key, files); Object.assign(rec, { name: 'Speaker', root, asset: key }); dropToFloor(root); addRec(rec, { silent: true }); hero = root;
	} catch (e) { console.warn('start model', e); const p = makePrim('sphere', ensureLib('PETG orange').id); addRec(p, { silent: true }); hero = p.root; }
	try { const plant = await addAmbience('potted_plant_04', { silent: true }); plant.root.position.set(-150, 0, -120); plant.root.rotation.y = 0.4; plant.root.scale.setScalar(0.62); dropToFloor(plant.root); } catch (e) { /* the plant is optional */ }
	await applyStudio(STUDIOS[0], { quiet: true, noUndo: true });
	Object.assign(S.look, structuredClone(LOOK_DEF), structuredClone(LOOK_PRESETS[0][3]));
	S.focal = 70;
	select(null);
	frameView('hero', true, false, new THREE.Box3().setFromObject(hero).expandByScalar(18));
	markScene(); queueBake();
}

// ================================================================ studio lighting presets
// Lights are placed around the product: az is degrees around it (0 = in front of the camera's hero view),
// el is degrees up, d is distance in millimetres for an 80 mm product (scaled with the product's size).
const STUDIOS = [
	{ name: 'Classic softbox', tip: 'Large key softbox, soft fill and a strip light for edge highlights. A safe start for any product.', hdri: 'studio_small_09', envInt: 0.25, bg: 'cyc', floor: 'Studio white', ev: 0,
		lights: [{ type: 'area', name: 'Key softbox', width: 700, height: 500, e: 0.6, temp: 5600, az: -40, el: 35, d: 550 }, { type: 'area', name: 'Fill octabox', round: true, width: 900, e: 0.15, temp: 5600, az: 65, el: 15, d: 900 }, { type: 'area', name: 'Rim strip', width: 250, height: 1200, e: 0.8, temp: 5600, az: 160, el: 25, d: 600 }] },
	{ name: 'High key white', tip: 'Bright, nearly shadowless white for web shops and catalogues.', hdri: 'studio_small_09', envInt: 0.6, bg: 'cyc', floor: 'Studio white', ev: 0.3,
		lights: [{ type: 'area', name: 'Left softbox', width: 1200, height: 1200, e: 0.45, az: -70, el: 20, d: 700 }, { type: 'area', name: 'Right softbox', width: 1200, height: 1200, e: 0.45, az: 70, el: 20, d: 700 }, { type: 'area', name: 'Top octabox', round: true, width: 1000, e: 0.35, az: 0, el: 85, d: 700 }] },
	{ name: 'Low key black', tip: 'Black set with two strip lights tracing the edges, for premium and tech products.', hdri: 'studio_small_09', envInt: 0.03, bg: 'cyc', floor: 'Studio black', ev: 0,
		lights: [{ type: 'area', name: 'Left strip', width: 200, height: 1400, e: 1.0, az: -125, el: 15, d: 450 }, { type: 'area', name: 'Right strip', width: 200, height: 1400, e: 1.0, az: 125, el: 15, d: 450 }, { type: 'area', name: 'Soft key', round: true, width: 400, e: 0.15, az: -30, el: 45, d: 650 }] },
	{ name: 'Edge highlights', tip: 'Strip lights behind the product draw clean lines along glossy edges, with a soft front key.', hdri: 'studio_small_09', envInt: 0.12, bg: 'cyc', floor: 'Studio grey', ev: 0,
		lights: [{ type: 'area', name: 'Left strip', width: 220, height: 1300, e: 0.8, az: -140, el: 10, d: 500 }, { type: 'area', name: 'Right strip', width: 220, height: 1300, e: 0.8, az: 140, el: 10, d: 500 }, { type: 'area', name: 'Front key', width: 600, height: 600, e: 0.3, az: 0, el: 30, d: 700 }] },
	{ name: 'Window light', tip: 'Warm afternoon light through a window, with a soft fill from the other side.', hdri: 'photo_studio_loft_hall', envInt: 0.3, bg: 'cyc', floor: 'Studio white', ev: 0,
		lights: [{ type: 'spot', name: 'Window', e: 1.5, temp: 3800, size: 35, blend: 0.2, radius: 15, gobo: 'window', az: -60, el: 25, d: 1400 }, { type: 'area', name: 'Fill', width: 1000, height: 1000, e: 0.1, temp: 6500, az: 90, el: 10, d: 900 }] },
	{ name: 'Leafy sunset', tip: 'Low, warm sun breaking through leaves, for lifestyle shots.', hdri: 'venice_sunset', envInt: 0.4, bg: 'cyc', floor: 'Studio white', ev: 0, look: 2,
		lights: [{ type: 'spot', name: 'Sun through leaves', e: 1.8, temp: 2700, size: 45, blend: 0.3, radius: 20, gobo: 'leaves', az: -80, el: 12, d: 1600 }] },
	{ name: 'Colour gels', tip: 'Teal and orange spot lights from both sides on a dark set.', hdri: 'studio_small_09', envInt: 0.06, bg: 'cyc', floor: 'Studio grey', ev: 0, look: 3,
		lights: [{ type: 'spot', name: 'Teal gel', useTemp: false, color: '#21c7c7', e: 0.8, size: 50, blend: 0.4, radius: 30, az: -70, el: 20, d: 900 }, { type: 'spot', name: 'Orange gel', useTemp: false, color: '#ff7a2b', e: 0.8, size: 50, blend: 0.4, radius: 30, az: 70, el: 20, d: 900 }] },
	{ name: 'Top-down flat lay', tip: 'One big octabox straight above, for flat lays seen from the top.', hdri: 'studio_small_09', envInt: 0.3, bg: 'cyc', floor: 'Studio white', ev: 0, view: 'top',
		lights: [{ type: 'area', name: 'Overhead octabox', round: true, width: 1400, e: 0.7, az: 0, el: 88, d: 900 }] },
];
async function applyStudio(p, opts = {}) {
	const before = opts.noUndo ? null : undoMark();
	for (const r of OBJS.filter(r => r.kind === 'light')) removeRec(r, true);
	const box = sceneBox(false), c = box.isEmpty() ? new THREE.Vector3(0, 40, 0) : box.getCenter(new THREE.Vector3());
	const size = box.isEmpty() ? 80 : Math.max(...box.getSize(new THREE.Vector3()).toArray());
	const k = clamp(size / 80, 0.6, 6);
	// "front" is the side the camera looks from
	const camAz = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
	for (const l of p.lights) {
		const { az, el, d, name, ...L } = l;
		const a = camAz + deg(az), e = deg(el), dist = d * k;
		const pos = new THREE.Vector3(c.x + Math.sin(a) * Math.cos(e) * dist, c.y + Math.sin(e) * dist, c.z + Math.cos(a) * Math.cos(e) * dist);
		// watts from the wanted brightness: an HDRI of strength 1 gives an irradiance of pi; an area light gives
		// about P / (pi d^2), a spot P / (4 pi d^2), with d in metres
		const dm = dist / 1000, power = l.type === 'area' ? L.e * Math.PI * Math.PI * dm * dm : L.e * Math.PI * 4 * Math.PI * dm * dm;
		const rec = makeLight(Object.assign({ useTemp: true, temp: 5600 }, L, { power }, l.type === 'area' ? { width: (L.width || 600) * Math.sqrt(k), height: (L.height || 400) * Math.sqrt(k) } : {}), pos);
		delete rec.L.e;
		rec.name = name;
		rec.root.lookAt(c);
		addRec(rec, { silent: true });
	}
	S.envInt = p.envInt; S.bg = p.bg; S.ev = p.ev; S.floorOn = true;
	setFloorMat(ensureLib(p.floor).id);
	if (p.look != null) Object.assign(S.look, structuredClone(LOOK_DEF), structuredClone(LOOK_PRESETS[p.look][3]));
	try { await setHDRI(p.hdri); } catch (e) { syncEnv(); }
	syncBackdrop(false);
	markScene(); queueBake();
	if (p.view) frameView(p.view, false, false);
	if (before) pushUndo('Studio preset', before);
	save(); autosave();
	buildOutliner(); buildMatCol();
	if (!opts.quiet) { didStep('light'); refreshTab(); toast(p.name); }
}

// ================================================================ tooltips (1 s hover, faster on buttons that only have an icon)

const tipEl = $('#tip');
let tipT = 0, tipFor = null;
function hideTip() { clearTimeout(tipT); tipEl.classList.remove('on'); tipFor = null; }
document.addEventListener('pointerover', e => {
	const t = e.target.closest?.('[data-tip]');
	if (t === tipFor) return;
	hideTip();
	if (!t || e.pointerType === 'touch') return;
	tipFor = t;
	tipT = setTimeout(() => {
		if (!t.isConnected) return;
		tipEl.textContent = t.dataset.tip;
		tipEl.classList.add('on');
		const r = t.getBoundingClientRect(), w = tipEl.offsetWidth, h = tipEl.offsetHeight;
		let x = r.left + Math.min(r.width / 2, 120) - w / 2, y = r.bottom + 8;
		if (y + h > innerHeight - 8) y = r.top - h - 8;
		x = clamp(x, 8, innerWidth - w - 8);
		tipEl.style.left = x + 'px'; tipEl.style.top = y + 'px';
	}, t.matches('.icon,.iconbtn') ? 350 : 1000);
});
document.addEventListener('pointerdown', hideTip, true);
document.addEventListener('scroll', hideTip, true);
document.addEventListener('keydown', hideTip, true);

// ================================================================ UI helpers

const ui = {};
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function btn(text, tip, on, cls = 'btn') { const b = el('button', cls, text); b.type = 'button'; if (tip) b.dataset.tip = tip; if (on) b.addEventListener('click', on); return b; }
function section(pane, title, open = true, tip) {
	const d = el('details'); d.open = open;
	const s = el('summary', null, title); if (tip) s.dataset.tip = tip;
	d.append(s);
	const g = el('div', 'grp'); d.append(g);
	pane.append(d);
	return g;
}
let fid = 0;
// every control records an undo step when a change ends
function undoable(o, label) {
	let start = null;
	return {
		begin() { if (start === null) start = structuredClone(o.get()); },
		end(v) {
			if (o.undo === false || start === null) { start = null; return; }
			const a = start, b = structuredClone(v); start = null;
			if (JSON.stringify(a) === JSON.stringify(b)) return;
			UNDO.push({ label: label || o.label, fn: true, a, b, o }); if (UNDO.length > 80) UNDO.shift();
			REDO.length = 0; paintUndo();
		},
	};
}
// The starting value of a setting: read the control once with the default settings in place. Controls that belong to
// an object or a material do not change with them, and have no default.
function defaultOf(o) {
	const s0 = { ...S }, l0 = { ...S.look };
	try {
		for (const k in DEF) if (typeof DEF[k] === 'number') S[k] = NaN;
		for (const k in LOOK_DEF) if (typeof LOOK_DEF[k] === 'number') S.look[k] = NaN;
		if (!Number.isNaN(o.get())) return undefined;
		for (const k in DEF) if (typeof DEF[k] === 'number') S[k] = DEF[k];
		for (const k in LOOK_DEF) if (typeof LOOK_DEF[k] === 'number') S.look[k] = LOOK_DEF[k];
		const v = o.get(); return Number.isFinite(v) ? v : undefined;
	} catch (e) { return undefined; }
	finally { Object.assign(S, s0); Object.assign(S.look, l0); }
}
function slider(grp, o) {
	const id = 'f' + (++fid);
	const row = el('div', 'row'); if (o.tip) row.dataset.tip = o.tip;
	const lab = el('label', null, o.label); lab.htmlFor = id;
	const rng = document.createElement('input'); rng.type = 'range'; rng.id = id;
	const num = document.createElement('input'); num.className = 'num'; num.inputMode = 'decimal'; num.setAttribute('aria-label', o.label);
	const lg = !!o.log;
	if (lg) { rng.min = 0; rng.max = 1000; rng.step = 1; } else { rng.min = o.min; rng.max = o.max; rng.step = o.step; }
	const toR = v => lg ? Math.log(v / o.min) / Math.log(o.max / o.min) * 1000 : v;
	const fromR = r => lg ? o.min * (o.max / o.min) ** (r / 1000) : +r;
	const dec = o.dec ?? (o.step >= 1 ? 0 : o.step >= 0.1 ? 1 : o.step >= 0.01 ? 2 : 3);
	const fmt = o.fmt || (v => (+v).toFixed(dec));
	const frac = v => clamp((toR(v) - rng.min) / (rng.max - rng.min), 0, 1) * 100;
	const zero = !lg && o.min < 0 && o.max > 0 ? frac(0) : 0;
	const paint = v => { const p = frac(v); rng.style.setProperty('--a', Math.min(zero, p) + '%'); rng.style.setProperty('--p', Math.max(zero, p) + '%'); };
	const set = (v, silent) => { rng.value = toR(v); num.value = fmt(v); paint(v); if (!silent) o.set(v, false); };
	const u = undoable(o);
	rng.addEventListener('pointerdown', () => u.begin());
	rng.addEventListener('keydown', () => u.begin());
	rng.addEventListener('input', () => { u.begin(); let v = fromR(rng.value); if (lg) v = +v.toPrecision(3); num.value = fmt(v); paint(v); o.set(v, false); });
	rng.addEventListener('change', () => { const v = fromR(rng.value); o.set(v, true); u.end(v); save(); });
	num.addEventListener('focus', () => u.begin());
	num.addEventListener('change', () => { const v = parseFloat(num.value.replace(',', '.').replace(/[^\d.\-e]/g, '')); if (isFinite(v)) { const c = clamp(v, o.min, o.max); set(c, true); o.set(c, true); u.end(c); save(); } else num.value = fmt(o.get()); });
	const reset = defaultOf(o);
	if (reset !== undefined) {
		lab.classList.add('resets'); row.dataset.tip = (o.tip ? o.tip + ' ' : '') + `Double-click the name to reset it to ${fmt(reset)}.`;
		lab.addEventListener('dblclick', e => { e.preventDefault(); u.begin(); set(reset, true); o.set(reset, true); u.end(reset); save(); });
	}
	row.append(lab, rng, num);
	grp.append(row);
	set(o.get(), true);
	return { set, row };
}
function colorRow(grp, o) {
	const id = 'f' + (++fid);
	const row = el('div', 'crow'); if (o.tip) row.dataset.tip = o.tip;
	const lab = el('label', null, o.label); lab.htmlFor = id;
	const inp = document.createElement('input'); inp.type = 'color'; inp.id = id; inp.value = o.get();
	const u = undoable(o);
	inp.addEventListener('input', () => { u.begin(); o.set(inp.value, false); });
	inp.addEventListener('change', () => { u.begin(); o.set(inp.value, true); u.end(inp.value); save(); });
	row.append(lab, inp); grp.append(row);
	return { set: v => { inp.value = v; }, row };
}
function toggle(grp, o) {
	const lab = el('label', 'tog'); if (o.tip) lab.dataset.tip = o.tip;
	lab.append(el('span', null, o.label));
	const inp = document.createElement('input'); inp.type = 'checkbox'; inp.checked = o.get(); inp.setAttribute('role', 'switch');
	const u = undoable(o);
	inp.addEventListener('change', () => { u.begin(); o.set(inp.checked); u.end(inp.checked); save(); });
	lab.append(inp); grp.append(lab);
	return { set: v => { inp.checked = v; }, row: lab };
}
function seg(grp, o) {
	const wrap = el('div', 'seg');
	const u = undoable(o);
	const btns = o.items.map(([v, t, tip]) => {
		const b = el('button', 'chip', t); b.type = 'button'; if (tip) b.dataset.tip = tip;
		b.setAttribute('aria-pressed', o.get() === v);
		b.addEventListener('click', () => { u.begin(); o.set(v); u.end(v); btns.forEach(x => x.setAttribute('aria-pressed', x === b)); save(); });
		wrap.append(b); return b;
	});
	if (o.label) { const r = el('div', 'grp'); r.style.padding = '0'; r.style.gap = '6px'; const n = el('span', 'note', o.label); if (o.tip) n.dataset.tip = o.tip; r.append(n, wrap); grp.append(r); } else grp.append(wrap);
	return { set: v => btns.forEach((b, i) => b.setAttribute('aria-pressed', o.items[i][0] === v)) };
}
function selectRow(grp, o) {
	const id = 'f' + (++fid);
	const row = el('div', 'crow'); if (o.tip) row.dataset.tip = o.tip;
	const lab = el('label', null, o.label); lab.htmlFor = id;
	const s = document.createElement('select'); s.id = id;
	for (const it of o.items) {
		if (it.group) { const og = document.createElement('optgroup'); og.label = it.group; for (const [v, t] of it.items) { const op = el('option', null, t); op.value = v; og.append(op); } s.append(og); }
		else { const [v, t] = it; const op = el('option', null, t); op.value = v; s.append(op); }
	}
	s.value = o.get();
	const u = undoable(o);
	s.addEventListener('focus', () => u.begin());
	s.addEventListener('change', () => { u.begin(); o.set(s.value); u.end(s.value); save(); });
	row.append(lab, s); grp.append(row);
	return { set: v => { s.value = v; }, row, s };
}
// undo for control changes
const _undo = undo, _redo = redo;
async function undoAny() {
	const u = UNDO[UNDO.length - 1]; if (!u) return;
	if (u.fn) { UNDO.pop(); REDO.push(u); u.o.set(structuredClone(u.a), true); refreshAll(); toast('Undo ' + String(u.label).toLowerCase()); paintUndo(); save(); }
	else await _undo();
}
async function redoAny() {
	const u = REDO[REDO.length - 1]; if (!u) return;
	if (u.fn) { REDO.pop(); UNDO.push(u); u.o.set(structuredClone(u.b), true); refreshAll(); toast('Redo ' + String(u.label).toLowerCase()); paintUndo(); save(); }
	else await _redo();
}
function refreshAll() { buildMatCol(); buildProps(); refreshTab(); buildOutliner(); }

// tabs
const tabs = [...document.querySelectorAll('.tab')];
function currentTab() { return S.tab; }
function selectTab(t, focus) {
	S.tab = t.dataset.t; save();
	tabs.forEach(x => { x.setAttribute('aria-selected', x === t); x.tabIndex = x === t ? 0 : -1; });
	document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.id === 'p-' + t.dataset.t));
	refreshTab();
	if (S.tab === 'look') firstTip('look');
	if (focus) t.focus();
}
function refreshTab() {
	const t = S.tab;
	if (t === 'scene') { buildOutliner(); buildProps(); buildAmbUI(); }
	else if (t === 'light') buildLightUI();
	else if (t === 'cam') buildCamUI();
	else if (t === 'look') buildLookUI();
	else buildOutUI();
}
tabs.forEach((t, i) => {
	t.addEventListener('click', () => selectTab(t));
	t.addEventListener('keydown', e => {
		const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
		if (d) { e.preventDefault(); selectTab(tabs[(i + d + tabs.length) % tabs.length], true); }
	});
});

// ================================================================ material column

// Every material is shown as a ball drawn with the real material. The catalog's pictures come ready-made in one file;
// your own and imported materials are drawn here, one at a time, whenever they change.
const CAT_COLS = 9, CAT_ROWS = Math.ceil(CATALOG.length / CAT_COLS);
const thumbKey = p => { const { texRes, ...q } = p; return JSON.stringify({ ...q, layers: (q.layers || []).map(({ id, _f, ...L }) => L) }); };
const CAT_KEYS = new Map(CATALOG.map((c, i) => [thumbKey(migrateP(Object.assign(structuredClone(BASE_MAT), structuredClone(c.p)))), i]));
const catThumb = i => `${(i % CAT_COLS) / (CAT_COLS - 1) * 100}% ${Math.floor(i / CAT_COLS) / (CAT_ROWS - 1) * 100}% / ${CAT_COLS * 100}% ${CAT_ROWS * 100}% url(matthumbs.jpg)`;
const TH = { url: new Map(), queue: new Set(), busy: false, t: 0 };
const thumbId = e => (e.fileMaps ? e.id : '') + thumbKey(e.p);
function swatch(p, e) {
	if (!e) { const i = CATALOG.findIndex(c => c.p === p); return i < 0 ? colour(p.color) : catThumb(i); }
	const k = thumbId(e), i = e.fileMaps ? undefined : CAT_KEYS.get(k);
	if (i !== undefined) return catThumb(i);
	const u = TH.url.get(k);
	if (u) { e.thumbUrl = u; return `center/cover url(${u})`; }
	TH.queue.add(e); clearTimeout(TH.t); TH.t = setTimeout(thumbPump, 160);
	return e.thumbUrl ? `center/cover url(${e.thumbUrl})` : colour(p.color);      // the last picture stays until the new one is ready
}
const thumbApply = e => (m, p, bt) => applyMat(m, { p: bt ? { ...p, layers: [] } : p, fileMaps: bt ? null : e?.fileMaps, layer: layerTex }, false, null);
async function thumbPump() {
	if (TH.busy) return;
	if (rendering || dragging) { TH.t = setTimeout(thumbPump, 400); return; }
	const e = TH.queue.values().next().value; if (!e) return;
	TH.queue.delete(e);
	const k = thumbId(e);
	if (LIB.get(e.id) === e && !TH.url.has(k)) {
		TH.busy = true;
		try {
			const c = await matThumb(e.p, e, () => rendering || thumbId(e) !== k);
			if (c) {
				if (TH.url.size > 400) TH.url.delete(TH.url.keys().next().value);
				TH.url.set(k, c.toDataURL('image/jpeg', 0.88)); updateSwatches();
			} else TH.queue.add(e);
		} catch (err) { console.error(err); TH.url.set(k, ''); }
		TH.busy = false;
	}
	if (TH.queue.size) { clearTimeout(TH.t); TH.t = setTimeout(thumbPump, rendering ? 400 : 30); }
}
const thumbLines = layerTex.clone();
function matThumb(p, e, stale) {
	const q = structuredClone(p);
	if (q.layers.length) { syncTiles(q); for (const L of q.layers) L._f = 1 / L.tiles; }
	return drawThumb(renderer, q, e?.fileMaps, (m, pp, bt) => {
		thumbApply(e)(m, pp, bt);
		if (bt) { m.color.set('#ffffff'); m.roughness = 1; m.map = bt.map; m.roughnessMap = bt.roughnessMap; m.normalMap = bt.normalMap; m.normalScale.setScalar(pp.normalScale); }
	}, thumbLines, stale);
}
function updateSwatches() {
	document.querySelectorAll('[data-sw]').forEach(i => { const e = LIB.get(i.dataset.sw); if (e) i.style.background = swatch(e.p, e); });
}
let catalogOpen = false, matFilter = '';
function buildMatCol() {
	const host = $('#matlist'); if (!host) return;
	host.textContent = '';
	const usedBy = new Map();
	world.traverse(o => { if (o.isMesh && o.userData.mat) usedBy.set(o.userData.mat, (usedBy.get(o.userData.mat) || 0) + 1); });
	if (floorLib && S.floorOn) usedBy.set(floorLib.id, (usedBy.get(floorLib.id) || 0) + 1);
	const selected = new Set(selMeshes().map(m => m.userData.mat));
	if (sel?.kind === 'floor' && floorLib) selected.add(floorLib.id);
	const assignBtn = $('#btnAssign');
	const target = sel?.kind === 'floor' ? 'the floor' : selMeshes().length ? `“${sel.node.name}”` : '';
	assignBtn.disabled = !target || !LIB.get(S.editMat);
	assignBtn.textContent = target ? 'Apply to selection' : 'Select or drag onto an object';
	assignBtn.dataset.tip = target ? `Give ${target} the material being edited below. Every part that shares a material changes together when you edit it.` : 'Click an object in the viewport or the scene list first.';

	if (catalogOpen) {
		const top = el('div', 'catbar');
		top.append(el('b', null, 'Material catalog'), btn('Done', 'Back to your materials', () => { catalogOpen = false; buildMatCol(); }, 'chip'));
		host.append(top);
		host.append(el('p', 'note', 'Click to add a copy to your materials. Shift-click also applies it to the selection. IOR and metal colours follow published optical data.'));
		const groups = [...new Set(CATALOG.map(c => c.group))];
		for (const gname of groups) {
			host.append(el('h3', 'mgh', gname));
			const grid = el('div', 'catgrid');
			for (const c of CATALOG.filter(x => x.group === gname)) {
				const b = el('button', 'cat'); b.type = 'button';
				b.draggable = true;
				b.addEventListener('dragstart', ev => { ev.dataTransfer.setData('text/x-cat', String(CATALOG.indexOf(c))); ev.dataTransfer.effectAllowed = 'copy'; });
				const i = el('i'); i.style.background = swatch(c.p);
				b.append(i, el('span', null, c.name));
				const ior = c.p.metalness >= 1 ? 'metal' : 'IOR ' + (c.p.ior ?? 1.5);
				b.dataset.tip = `${c.name} · ${ior}${c.p.tex || c.p.layers ? ' · scanned PBR layers' : ''}. Click to add to your materials.`;
				b.addEventListener('click', ev => {
					const before = undoMark();
					const e = libAdd(c.name, c.p);
					S.editMat = e.id;
					if (ev.shiftKey) assignToSel(e.id, true);
					pushUndo('Add material', before);
					catalogOpen = false; buildMatCol(); toast(e.name + ' added');
				});
				grid.append(b);
			}
			host.append(grid);
		}
		$('#matedit').textContent = '';
		return;
	}

	const list = el('div', 'mlist'); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Materials');
	const all = libList().filter(e => !matFilter || e.name.toLowerCase().includes(matFilter));
	const mine = all.filter(e => !e.file), file = all.filter(e => e.file && usedBy.has(e.id));
	const row = e => {
		const r = el('div', 'mrow'); r.setAttribute('role', 'option'); r.tabIndex = 0;
		r.setAttribute('aria-selected', e.id === S.editMat);
		if (selected.has(e.id)) r.classList.add('used-sel');
		r.draggable = true;
		r.addEventListener('dragstart', ev => { ev.dataTransfer.setData('text/x-mat', e.id); ev.dataTransfer.effectAllowed = 'copy'; });
		const i = el('i'); i.dataset.sw = e.id; i.style.background = swatch(e.p, e);
		const name = el('span', 'mname', e.name);
		const n = usedBy.get(e.id) || 0;
		const cnt = el('small', null, n ? String(n) : ''); cnt.dataset.tip = n ? `Used by ${n} part${n > 1 ? 's' : ''}` : '';
		const acts = el('span', 'macts');
		acts.append(
			iconBtn(ICON.copy, 'Duplicate this material', () => { const before = undoMark(); const d = libDup(e); S.editMat = d.id; pushUndo('Duplicate material', before); buildMatCol(); renameMat(d); }),
			iconBtn(ICON.rename, 'Rename', () => renameMat(e)),
			iconBtn(ICON.trash, n ? 'Delete. Parts using it switch to another material.' : 'Delete this material', () => deleteMat(e)),
		);
		r.append(i, name, cnt, acts);
		r.dataset.tip = `${e.name}${e.file ? ' · from an imported model' : ''}. Click to edit, double-click to rename, drag onto the model to apply.`;
		r.addEventListener('click', ev => { if (ev.target.closest('.macts')) return; S.editMat = e.id; save(); buildMatCol(); });
		r.addEventListener('dblclick', ev => { if (!ev.target.closest('.macts')) renameMat(e); });
		r.addEventListener('keydown', ev => {
			if (ev.key === 'Enter') { S.editMat = e.id; buildMatCol(); }
			else if (ev.key === 'F2') renameMat(e);
			else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); const sib = ev.key === 'ArrowDown' ? r.nextElementSibling : r.previousElementSibling; sib?.focus(); }
		});
		return r;
	};
	for (const e of mine) list.append(row(e));
	host.append(list);
	if (file.length) {
		host.append(el('h3', 'mgh', 'From imported models'));
		const l2 = el('div', 'mlist'); for (const e of file) l2.append(row(e)); host.append(l2);
	}
	buildMatEditor();
}
function iconBtn(svg, tip, on) { const b = el('button', 'iconbtn'); b.type = 'button'; b.innerHTML = svg; b.dataset.tip = tip; b.setAttribute('aria-label', tip); b.addEventListener('click', e => { e.stopPropagation(); on(e); }); return b; }
function renameMat(e) {
	const r = [...document.querySelectorAll('.mrow')].find(x => x.querySelector(`[data-sw="${CSS.escape(e.id)}"]`));
	if (!r) return;
	const name = r.querySelector('.mname');
	const inp = document.createElement('input'); inp.className = 'rename'; inp.value = e.name; inp.setAttribute('aria-label', 'Material name');
	name.replaceWith(inp); inp.focus(); inp.select();
	let done = false;
	const fin = ok => {
		if (done) return; done = true;
		const v = inp.value.trim();
		if (ok && v && v !== e.name) {
			const before = undoMark();
			e.name = uniqueMatName(v, e.id); e.mat.name = e.name; saveLib(); pushUndo('Rename material', before);
		}
		buildMatCol(); buildProps();
	};
	inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') fin(true); else if (ev.key === 'Escape') fin(false); ev.stopPropagation(); });
	inp.addEventListener('blur', () => fin(true));
}
function deleteMat(e) {
	const mine = libList().filter(x => !x.file);
	if (mine.length <= 1 && !e.file) { toast('Keep at least one material'); return; }
	const before = undoMark();
	const fallback = mine.find(x => x !== e) || libList().find(x => x !== e);
	for (const m of libUsers(e.id)) assignMat(m, fallback.id);
	if (floorLib === e) setFloorMat(fallback.id);
	LIB.delete(e.id);
	if (S.editMat === e.id) S.editMat = fallback.id;
	saveLib(); markScene(); pushUndo('Delete material', before);
	buildMatCol(); buildProps();
	toast(`${e.name} deleted`);
}
function assignToSel(id, quiet) {
	const before = undoMark();
	if (sel?.kind === 'floor') { setFloorMat(id); syncBackdrop(false); }
	else for (const m of selMeshes()) assignMat(m, id);
	markScene(); pushUndo('Apply material', before);
	buildMatCol(); buildProps(); autosave();
	didStep('material');
	if (!quiet) toast(`${LIB.get(id).name} applied`);
}
function buildMatEditor() {
	const pane = $('#matedit'); pane.textContent = '';
	const e = LIB.get(S.editMat);
	if (!e) { pane.append(el('p', 'note pad', 'Pick a material above to edit it.')); return; }
	const P = e.p;
	ensureBaked(e);
	const n = libUsers(e.id).length + (floorLib === e ? 1 : 0);
	const head = el('div', 'mhead');
	const i = el('i'); i.dataset.sw = e.id; i.style.background = swatch(P, e);
	const t = el('div'); t.append(el('b', null, e.name), el('small', null, n ? `Used by ${n} part${n > 1 ? 's' : ''}. Edits change all of them.` : 'Not used in the scene.'));
	head.append(i, t);
	pane.append(head);
	const apply = end => matChanged(e, end);
	for (const [title, fields, open, onlyIf] of MAT_UI) {
		const isOpen = !!open || (title === '3D-print surface' && P.layerOn) || (title === 'Transmission' && P.transmission > 0) || (title === 'Coat' && P.clearcoat > 0) || (title === 'Sheen' && P.sheen > 0);
		const g = section(pane, title, isOpen);
		for (const f of fields) {
			const [key, label, a, b, step, tip] = f;
			const o = { label, get: () => P[key], set: (v, end) => { P[key] = v; apply(end); if (key === 'tex') { for (const m of libUsers(e.id)) syncGeo(m); markScene(); buildMatEditor(); } } };
			if (a === 'color') colorRow(g, Object.assign(o, { tip: b }));
			else if (a === 'toggle') toggle(g, Object.assign(o, { tip: b, set: v => { P[key] = v; apply(true); } }));
			else slider(g, Object.assign(o, { min: a, max: b, step, tip }));
		}
		if (title === 'Surface') buildLayersUI(pane, e);
		if (title === '3D-print surface' && hasLayers(e)) g.append(el('p', 'note', 'Layer lines are left out while the material has texture layers.'));
	}
	const gs = section(pane, 'Library', false, 'Save and share materials');
	const row = el('div', 'seg');
	row.append(
		btn('Export library', 'Save all your materials to a .json file you can back up or move to another computer', exportLib, 'chip'),
		btn('Import library', 'Add materials from an exported .json file', importLib, 'chip'),
	);
	gs.append(row, el('p', 'note', 'Your materials are kept in this browser between visits.'));
}

// ================================================================ texture layers panel

const GRIP = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="6" cy="4" r="1.1"/><circle cx="10" cy="4" r="1.1"/><circle cx="6" cy="8" r="1.1"/><circle cx="10" cy="8" r="1.1"/><circle cx="6" cy="12" r="1.1"/><circle cx="10" cy="12" r="1.1"/></svg>';
const UP = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10l4-4 4 4"/></svg>';
const DOWN = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>';
let pickerOpen = false, pickerTab = 'tex', pickerQ = '';
function layersChanged(e, label, before) {
	for (const m of libUsers(e.id)) syncGeo(m);
	e.bakedKey = bakeKey(e);
	if (hasLayers(e)) scheduleBake(e);
	applyLib(e, true);
	markScene();
	if (before) pushUndo(label, before);
	saveLib(); updateSwatches();
	buildMatEditor();
}
function paintBakeState(e) {
	const st = document.getElementById('bakeState');
	if (!st || S.editMat !== e.id) return;
	const lay = e.bakedLayout;
	st.textContent = e.baking ? 'Building textures…' : e.bt && lay ? (lay.mode === 'area' ? `${e.bt.size} px across ${Math.round(lay.A)} mm` : `${e.bt.size} px, repeats every ${Math.round(lay.A)} mm`) + ' · baked on the GPU' : '';
}
function paintResult(e) {
	if (S.editMat !== e.id || !e.bt) return;
	const c = e.bt.canvases; if (!c) return;
	document.querySelectorAll('#lres canvas').forEach(cv => { const src = c[cv.dataset.k]; if (src) cv.getContext('2d').drawImage(src, 0, 0, cv.width, cv.height); });
}
function buildLayersUI(pane, e) {
	const P = e.p;
	const g = section(pane, P.layers.length ? `Texture layers (${P.layers.length})` : 'Texture layers', true, 'Stack scanned surfaces, wear such as scratches and fingerprints, and patterns. They are baked into one tileable texture set.');
	const head = el('div', 'lhead');
	head.append(btn(pickerOpen ? 'Close' : '+ Add layer', 'Add a surface, wear or pattern layer on top of the stack', () => { pickerOpen = !pickerOpen; buildMatEditor(); }, pickerOpen ? 'chip' : 'chip primary'));
	const st = el('small', 'bstate'); st.id = 'bakeState'; head.append(st);
	g.append(head);
	if (pickerOpen) g.append(layerPicker(e));
	if (!P.layers.length) {
		g.append(el('p', 'note', e.fileMaps ? 'Uses the textures from its model file. Adding a layer replaces them with box-mapped textures.' : 'No layers yet: the material uses the plain settings above. Add a scanned surface, then wear like fingerprints and scratches on top.'));
		return;
	}
	if (!P.layers.some(L => L.id === e.selLayer)) e.selLayer = P.layers[P.layers.length - 1].id;
	// the stack, top layer first
	const list = el('div', 'lstack'); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Texture layers, top first');
	const rows = [];
	for (let i = P.layers.length - 1; i >= 0; i--) {
		const L = P.layers[i], info = infoOf(L.src);
		const r = el('div', 'lrow'); r.setAttribute('role', 'option'); r.tabIndex = L.id === e.selLayer ? 0 : -1; r.setAttribute('aria-selected', L.id === e.selLayer);
		r.draggable = true; r.dataset.i = i;
		if (!L.on) r.classList.add('off');
		const grip = el('span', 'lgrip'); grip.innerHTML = GRIP; grip.dataset.tip = 'Drag to change the order. Alt+arrow keys also move it.';
		const eye = iconBtn(L.on ? ICON.eye : ICON.eyeOff, L.on ? 'Hide this layer' : 'Show this layer', () => { const b = undoMark(); L.on = !L.on; layersChanged(e, L.on ? 'Show layer' : 'Hide layer', b); });
		const th = el('img', 'lthumb'); th.src = info.thumb; th.alt = '';
		const txt = el('span', 'ltxt');
		const nm = el('span', 'lname', info.name);
		const meta = el('small', 'lmeta', `${blendName(L.blend)} · ${Math.round(L.opacity * 100)}%`);
		txt.append(nm, meta);
		const acts = el('span', 'lacts');
		acts.append(
			iconBtn(UP, 'Move up', () => moveLayer(e, i, i + 1)),
			iconBtn(DOWN, 'Move down', () => moveLayer(e, i, i - 1)),
			iconBtn(ICON.copy, 'Duplicate layer', () => { const b = undoMark(); const c = structuredClone(L); c.id = 'l' + uid(''); P.layers.splice(i + 1, 0, c); e.selLayer = c.id; layersChanged(e, 'Duplicate layer', b); }),
			iconBtn(ICON.trash, 'Delete layer', () => { const b = undoMark(); P.layers.splice(i, 1); layersChanged(e, 'Delete layer', b); }),
		);
		r.append(grip, eye, th, txt, acts);
		r.dataset.tip = `${info.name}. Click to edit it below.`;
		r.addEventListener('click', ev => { if (ev.target.closest('.iconbtn')) return; e.selLayer = L.id; buildMatEditor(); });
		r.addEventListener('keydown', ev => {
			if (ev.altKey && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')) { ev.preventDefault(); moveLayer(e, i, i + (ev.key === 'ArrowUp' ? 1 : -1)); return; }
			if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') { ev.preventDefault(); const k = rows.indexOf(r) + (ev.key === 'ArrowDown' ? 1 : -1); rows[k]?.click(); requestAnimationFrame(() => document.querySelector('.lrow[aria-selected=true]')?.focus()); }
			if (ev.key === 'Delete') { const b = undoMark(); P.layers.splice(i, 1); layersChanged(e, 'Delete layer', b); }
		});
		r.addEventListener('dragstart', ev => { ev.dataTransfer.setData('text/x-layer', String(i)); ev.dataTransfer.effectAllowed = 'move'; r.classList.add('dragging'); });
		r.addEventListener('dragend', () => r.classList.remove('dragging'));
		r.addEventListener('dragover', ev => { if ([...ev.dataTransfer.types].includes('text/x-layer')) { ev.preventDefault(); r.classList.add('dropto'); } });
		r.addEventListener('dragleave', () => r.classList.remove('dropto'));
		r.addEventListener('drop', ev => { ev.preventDefault(); r.classList.remove('dropto'); const from = +ev.dataTransfer.getData('text/x-layer'); if (Number.isFinite(from) && from !== i) moveLayer(e, from, i); });
		list.append(r); rows.push(r);
	}
	const base = el('div', 'lrow base');
	const bs = el('i', 'lthumb'); bs.style.background = colour(P.color);
	const bt = el('span', 'ltxt'); bt.append(el('span', 'lname', 'Base'), el('small', 'lmeta', `Roughness ${P.roughness.toFixed(2)}`));
	base.append(el('span', 'lgrip'), el('span'), bs, bt);
	base.dataset.tip = 'The base colour and roughness from Surface, under all layers. It shows where layers are transparent or masked.';
	list.append(base);
	g.append(list);
	// the baked result
	const res = el('div', 'lres'); res.id = 'lres';
	for (const [k, t] of [['color', 'Colour'], ['rough', 'Roughness'], ['normal', 'Normal']]) {
		const f = el('figure'); const cv = document.createElement('canvas'); cv.width = cv.height = 72; cv.dataset.k = k;
		f.append(cv, el('figcaption', null, t)); res.append(f);
	}
	res.dataset.tip = 'The baked maps the renderer uses. They tile seamlessly.';
	g.append(res);
	requestAnimationFrame(() => { paintResult(e); paintBakeState(e); });
	// the selected layer
	const L = P.layers.find(x => x.id === e.selLayer);
	if (L) layerProps(g, e, L);
	// material-wide placement
	const gm = el('div', 'lsub'); gm.append(el('h4', null, 'Whole material'));
	const largest = () => Math.max(...P.layers.map(L => L.size));
	slider(gm, { label: 'Scale all', tip: 'Makes every layer bigger or smaller together, keeping their sizes relative to each other. Shows the size of the largest layer.', min: 5, max: 5000, log: true, step: 1, fmt: v => Math.round(v) + ' mm', get: largest, set: (v, end) => {
		const k = v / largest(); for (const L of P.layers) L.size *= k;
		matChanged(e, end); if (end) { paintBakeState(e); buildMatEditor(); }
	} });
	slider(gm, { label: 'Rotation', tip: 'Turns all layers on the surface.', min: 0, max: 180, step: 1, fmt: v => Math.round(v) + '°', get: () => P.texRot, set: (v, end) => { P.texRot = v; matChanged(e, end); } });
	slider(gm, { label: 'Bump strength', tip: 'Overall strength of all normal detail.', min: 0, max: 3, step: 0.05, get: () => P.normalScale, set: (v, end) => { P.normalScale = v; applyLib(e, false); ptMaterials(end); if (end) saveLib(); } });
	seg(gm, { label: 'Texture resolution', tip: '2K keeps fine scratches and fibres sharp in close-ups. 1K builds faster.', items: [[1024, '1K'], [2048, '2K']], get: () => P.texRes, set: v => { P.texRes = v; matChanged(e, true); } });
	g.append(gm);
}
function moveLayer(e, from, to) {
	const P = e.p;
	if (to < 0 || to >= P.layers.length) return;
	const b = undoMark();
	const [L] = P.layers.splice(from, 1); P.layers.splice(to, 0, L);
	e.selLayer = L.id;
	layersChanged(e, 'Move layer', b);
	requestAnimationFrame(() => document.querySelector('.lrow[aria-selected=true]')?.focus());
}
function layerPicker(e) {
	const box = el('div', 'lpick');
	const tabs2 = el('div', 'seg');
	for (const [k, t, tip] of [['tex', 'Surfaces', 'Scanned PBR surfaces with colour, roughness and normal maps'], ['wear', 'Wear', 'Fingerprints, scratches, smears and dust, as masks with their own normals'], ['pat', 'Patterns', 'Procedural patterns like knurling, ribs and grain']]) {
		const b = btn(t, tip, () => { pickerTab = k; buildMatEditor(); }, 'chip'); b.setAttribute('aria-pressed', pickerTab === k); tabs2.append(b);
	}
	box.append(tabs2);
	const items = pickerTab === 'tex' ? SURFACES.map(x => ['tex:' + x.id, x.name, x.group]) : pickerTab === 'wear' ? WEAR.map(x => ['wear:' + x.id, x.name, '']) : PATTERNS.map(x => ['pat:' + x.id, x.name, '']);
	let group = null, grid = null;
	for (const [src, name, grp] of items) {
		if (grp !== group || !grid) { group = grp; if (grp) box.append(el('h5', null, grp)); grid = el('div', 'lgrid'); box.append(grid); }
		const b = el('button', 'lcard'); b.type = 'button';
		const im = el('img'); im.src = infoOf(src).thumb; im.alt = ''; im.loading = 'lazy';
		b.append(im, el('span', null, name));
		b.dataset.tip = `Add “${name}” as a new layer on top`;
		b.addEventListener('click', () => {
			const before = undoMark();
			const L = newLayer(src);
			L.id = 'l' + uid('');
			L.size = e.p.layers.length ? Math.min(e.p.texScale, src.startsWith('tex:') ? e.p.texScale : 150) : 300;
			if (!e.p.layers.length && src.startsWith('tex:') && e.p.roughness < 0.5) e.p.roughness = 0.5;
			e.p.layers.push(L);
			e.selLayer = L.id; pickerOpen = false;
			preload([L]);
			layersChanged(e, 'Add layer', before);
		});
		grid.append(b);
	}
	box.append(el('p', 'note', 'Surfaces from Poly Haven and ambientCG, wear from ambientCG, all CC0 and seamless.'));
	return box;
}
function layerProps(g, e, L) {
	const kind = kindOf(L.src), info = infoOf(L.src);
	const box = el('div', 'lsub');
	box.append(el('h4', null, info.name));
	const ch = end => { matChanged(e, end); if (end) { const r = document.querySelector('.lrow[aria-selected=true] .lmeta'); if (r) r.textContent = `${blendName(L.blend)} · ${Math.round(L.opacity * 100)}%`; } };
	const set = k => (v, end) => { L[k] = v; ch(end !== false); };
	const setLive = k => (v, end) => { L[k] = v; ch(end); };
	selectRow(box, { label: 'Blend', tip: 'How this layer\u2019s colour mixes with the layers below, as in Photoshop.', items: BLENDS, get: () => L.blend, set: set('blend') });
	slider(box, { label: 'Opacity', tip: 'How strongly this layer shows: colour, roughness and bump all fade together.', min: 0, max: 1, step: 0.01, fmt: v => Math.round(v * 100) + '%', get: () => L.opacity, set: setLive('opacity') });
	if (kind === 'tex') {
		box.append(el('h5', null, 'Colour'));
		colorRow(box, { label: 'Tint', tip: 'Your colour for this texture.', get: () => L.tint, set: setLive('tint') });
		seg(box, { label: 'Tint mode', tip: 'Colorize keeps the texture\u2019s light and dark detail but uses your colour. Multiply darkens the original colours with yours.', items: [['colorize', 'Colorize', 'Use your colour, keep the detail'], ['multiply', 'Multiply', 'Darken the original colours with your colour']], get: () => L.tintMode, set: set('tintMode') });
		slider(box, { label: 'Tint amount', tip: '0 keeps the original colour of the scan, 1 uses your tint fully.', min: 0, max: 1, step: 0.01, fmt: v => Math.round(v * 100) + '%', get: () => L.tintAmt, set: setLive('tintAmt') });
		box.append(el('h5', null, 'Surface'));
		slider(box, { label: 'Roughness use', tip: 'How much of the scan\u2019s roughness map replaces the roughness below.', min: 0, max: 1, step: 0.01, fmt: v => Math.round(v * 100) + '%', get: () => L.roughAmt, set: setLive('roughAmt') });
		slider(box, { label: 'Roughness scale', tip: 'Below 1 makes the scan glossier, above 1 more matte.', min: 0, max: 2, step: 0.01, get: () => L.roughMul, set: setLive('roughMul') });
		slider(box, { label: 'Bump', tip: 'Strength of the scan\u2019s normal map. Negative turns bumps into dents.', min: -3, max: 3, step: 0.05, get: () => L.bump, set: setLive('bump') });
	} else {
		box.append(el('h5', null, 'What it changes'));
		toggle(box, { label: 'Paint colour', tip: 'Paint a colour where the mask is, using the blend mode above.', get: () => L.colorOn, set: v => { L.colorOn = v; ch(true); buildMatEditor(); } });
		if (L.colorOn) colorRow(box, { label: 'Colour', tip: 'Colour painted where the mask is.', get: () => L.color, set: setLive('color') });
		toggle(box, { label: 'Change roughness', tip: 'Fingerprints and smears make gloss duller, polish makes matte areas shinier.', get: () => L.roughOn, set: v => { L.roughOn = v; ch(true); buildMatEditor(); } });
		if (L.roughOn) slider(box, { label: 'Roughness', tip: 'Roughness where the mask is.', min: 0, max: 1, step: 0.01, get: () => L.rough, set: setLive('rough') });
		slider(box, { label: 'Bump', tip: kind === 'wear' ? 'Strength of the wear\u2019s own relief.' : 'Height of the pattern. Negative engraves it.', min: -3, max: 3, step: 0.05, get: () => L.bump, set: setLive('bump') });
		box.append(el('h5', null, 'Mask'));
		toggle(box, { label: 'Invert mask', tip: 'Swap where the layer is and is not.', get: () => L.invert, set: v => { L.invert = v; ch(true); } });
		slider(box, { label: 'Threshold', tip: 'Higher shows less of the mask, lower shows more.', min: 0, max: 1, step: 0.01, get: () => L.level, set: setLive('level') });
		slider(box, { label: 'Contrast', tip: 'Sharpens or softens the mask edges.', min: 0.2, max: 10, log: true, step: 0.01, get: () => L.contrast, set: setLive('contrast') });
	}
	box.append(el('h5', null, 'Placement'));
	const sizeNote = el('p', 'note');
	const paintSize = () => {
		const lay = prepBake(e);
		const px = e.p.texRes * L._f;
		if (lay.mode === 'area') sizeNote.textContent = `Exact size: one repeat is ${L.size < 100 ? L.size.toFixed(1) : Math.round(L.size)} mm. Changing it leaves the other layers alone.` + (px < 120 ? ` Only ${Math.round(px)} px per repeat, so it may look soft.` : '');
		else { const real = lay.A / L.tiles; sizeNote.textContent = `One repeat is ${real < 100 ? real.toFixed(1) : Math.round(real)} mm. The floor uses a repeating tile, so sizes snap to fit inside the largest layer.` + (px < 120 ? ` Only ${Math.round(px)} px per repeat, so it may look soft.` : ''); }
	};
	slider(box, { label: 'Size', tip: 'Size of one repeat of this layer on the model, in millimetres. Each layer has its own size.', min: 5, max: 5000, log: true, step: 0.1, fmt: v => v < 100 ? v.toFixed(1) + ' mm' : Math.round(v) + ' mm', get: () => L.size, set: (v, end) => {
		L.size = v;
		paintSize();
		ch(end);
		if (end) paintBakeState(e);
	} });
	box.append(sizeNote); paintSize();
	seg(box, { label: 'Rotation', tip: 'Turns this layer in 90° steps, which keeps it seamless.', items: [[0, '0°'], [90, '90°'], [180, '180°'], [270, '270°']], get: () => L.rot, set: set('rot') });
	slider(box, { label: 'Offset X', tip: 'Shifts this layer sideways, as a share of its repeat.', min: 0, max: 1, step: 0.01, get: () => L.offX, set: setLive('offX') });
	slider(box, { label: 'Offset Y', tip: 'Shifts this layer up or down, as a share of its repeat.', min: 0, max: 1, step: 0.01, get: () => L.offY, set: setLive('offY') });
	g.append(box);
}

function exportLib() {
	const d = { app: 'product-studio-materials', v: 1, mats: libList().filter(e => !e.file).map(e => ({ name: e.name, p: e.p })) };
	saveBlob(new Blob([JSON.stringify(d, null, 1)], { type: 'application/json' }), `materials-${stamp()}.json`);
}
function importLib() {
	pickFile('.json', async f => {
		try {
			const d = JSON.parse(await f.text());
			const arr = Array.isArray(d.mats) ? d.mats.slice(0, 1000) : [];
			for (const m of arr) libAdd(text(m.name), material(m.p), { quiet: true });
			saveLib(); buildMatCol(); toast(`${arr.length} materials imported`);
		} catch (e) { toast('Could not read ' + f.name); }
	});
}

// ================================================================ scene pane: outliner + properties

const ICON = {
	eye: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/></svg>',
	eyeOff: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M2 2l12 12M6.6 3.7A6.6 6.6 0 0 1 8 3.5C12.1 3.5 14.5 8 14.5 8a12 12 0 0 1-1.9 2.5M10.8 11.6A6 6 0 0 1 8 12.5C3.9 12.5 1.5 8 1.5 8a12 12 0 0 1 2.6-3"/></svg>',
	trash: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4"/></svg>',
	copy: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="5" y="5" width="8.5" height="8.5" rx="1.5"/><path d="M11 5V3.5A1 1 0 0 0 10 2.5H3.5a1 1 0 0 0-1 1V10a1 1 0 0 0 1 1H5"/></svg>',
	rename: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.5 2.5l3 3L6 13H3v-3z"/></svg>',
	lock: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="7" width="9" height="7" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>',
	unlock: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="7" width="9" height="7" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 4.9-.7"/></svg>',
	caret: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M6 4l4 4-4 4z"/></svg>',
	model: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M8 1.8l5.5 3.1v6.2L8 14.2l-5.5-3.1V4.9z"/><path d="M2.5 4.9L8 8l5.5-3.1M8 8v6.2"/></svg>',
	mesh: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M2.5 13.5l5.5-11 5.5 11z"/></svg>',
	light: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M5.5 2.5h5l2.5 6h-10z"/><path d="M5 11l-1 2.5M8 11v3M11 11l1 2.5"/></svg>',
	floor: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M1.5 11.5L5 6h10l-3.5 5.5z"/></svg>',
	plant: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M5 10h6l-.8 4H5.8zM8 10V6M8 6c0-2 1.5-3.5 4-3.5C12 5 10.5 6 8 6zM8 7.5C8 5.8 6.8 4.5 4.5 4.5 4.5 6.5 5.8 7.5 8 7.5z"/></svg>',
};
let openRecs = new Set();
function buildOutliner() {
	const host = $('#outliner'); if (!host) return;
	host.textContent = '';
	const tree = el('div', 'tree'); tree.setAttribute('role', 'tree'); tree.setAttribute('aria-label', 'Scene');
	const rows = [];
	const item = (label, icon, opts) => {
		const r = el('div', 'trow'); r.setAttribute('role', 'treeitem'); r.tabIndex = -1;
		if (opts.drop) {
			r.addEventListener('dragover', ev => { if (isMatDrag(ev)) { ev.preventDefault(); ev.dataTransfer.dropEffect = 'copy'; r.classList.add('dropto'); } });
			r.addEventListener('dragleave', () => r.classList.remove('dropto'));
			r.addEventListener('drop', ev => { if (!isMatDrag(ev)) return; ev.preventDefault(); r.classList.remove('dropto'); const before = undoMark(); const m = matFromDrop(ev); if (m) applyMatTo(m, opts.drop(), before); });
		}
		r.style.setProperty('--d', opts.depth || 0);
		if (opts.selected) { r.classList.add('on'); r.setAttribute('aria-selected', 'true'); }
		const car = el('button', 'tcaret'); car.type = 'button';
		if (opts.expandable) { car.innerHTML = ICON.caret; car.setAttribute('aria-label', opts.open ? 'Collapse' : 'Expand'); car.dataset.tip = opts.open ? 'Hide the parts' : 'Show the parts'; car.classList.toggle('open', !!opts.open); car.addEventListener('click', ev => { ev.stopPropagation(); opts.onToggle(); }); r.setAttribute('aria-expanded', !!opts.open); }
		else car.tabIndex = -1;
		const ic = el('span', 'tic'); ic.innerHTML = icon;
		const nm = el('span', 'tname', label);
		r.append(car, ic, nm);
		if (opts.sub) r.append(el('small', 'tsub', opts.sub));
		if (opts.visible !== undefined) {
			const v = iconBtn(opts.visible ? ICON.eye : ICON.eyeOff, opts.visible ? 'Hide (H)' : 'Show', () => opts.onVis());
			v.classList.add('tvis'); if (!opts.visible) r.classList.add('hidden');
			r.append(v);
		}
		if (opts.onDelete) { const d = iconBtn(ICON.trash, 'Delete (Delete key). Undo brings it back.', () => opts.onDelete()); d.classList.add('tdel'); r.append(d); }
		else r.append(el('i', 'tgap'));
		r.addEventListener('click', ev => { if (ev.target.closest('.iconbtn,.tcaret')) return; opts.onSelect(); });
		if (opts.onRename) r.addEventListener('dblclick', ev => { if (!ev.target.closest('.iconbtn,.tcaret')) startRename(nm, opts.onRename); });
		r.dataset.tip = opts.tip || '';
		tree.append(r); rows.push(r);
		return r;
	};
	item('Floor and backdrop', ICON.floor, { drop: () => ({ kind: 'floor', label: 'the floor' }), selected: sel?.kind === 'floor', sub: floorLib?.name, tip: 'The studio floor. Select it to give it a material.', onSelect: () => select('floor'), visible: S.floorOn, onVis: () => { S.floorOn = !S.floorOn; save(); syncBackdrop(); buildOutliner(); } });
	for (const r of OBJS) {
		const ms = meshesOf(r.root);
		const isSel = sel?.node === r.root;
		const open = openRecs.has(r.id);
		const icon = r.kind === 'light' ? ICON.light : r.kind === 'amb' ? ICON.plant : ICON.model;
		const sub = r.kind === 'light' ? `${Math.round(r.L.power)} W` : ms.length > 1 ? `${ms.length} parts` : libOf(ms[0])?.name || '';
		item(r.name, icon, {
			drop: r.kind === 'light' ? null : () => ({ kind: 'object', meshes: meshesOf(r.root), node: r.root, label: r.name }),
			selected: isSel, sub, expandable: r.kind !== 'light' && ms.length > 1, open,
			onToggle: () => { if (open) openRecs.delete(r.id); else openRecs.add(r.id); buildOutliner(); },
			tip: r.kind === 'light' ? 'Spot light. Drag its gizmo to move it, rotate to aim.' : 'Click to select. Double-click to rename.',
			onSelect: () => select(r.root),
			onRename: v => { const before = undoMark(); r.name = v; r.root.name = v; pushUndo('Rename', before); buildProps(); autosave(); },
			visible: r.root.visible, onVis: () => toggleVis(r.root),
			onDelete: () => deleteNode(r.root),
		});
		if (open && ms.length > 1) for (const m of ms) {
			item(m.name, ICON.mesh, {
				drop: () => ({ kind: 'mesh', meshes: [m], node: m, label: m.name }),
				depth: 1, selected: sel?.node === m, sub: libOf(m)?.name, tip: 'A part of this model. Select it to move it or give it its own material.',
				onSelect: () => select(m),
				onRename: v => { const before = undoMark(); m.name = v; pushUndo('Rename', before); buildProps(); },
				visible: m.visible, onVis: () => toggleVis(m),
			});
		}
	}
	host.append(tree);
	tree.addEventListener('keydown', e => {
		const i = rows.indexOf(document.activeElement);
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); rows[clamp(i + (e.key === 'ArrowDown' ? 1 : -1), 0, rows.length - 1)]?.focus(); }
		else if (e.key === 'Enter' && i >= 0) rows[i].click();
	});
	const focusRow = rows.find(r => r.classList.contains('on')) || rows[0];
	if (focusRow) focusRow.tabIndex = 0;
}
function startRename(span, done) {
	const inp = document.createElement('input'); inp.className = 'rename'; inp.value = span.textContent; inp.setAttribute('aria-label', 'Name');
	span.replaceWith(inp); inp.focus(); inp.select();
	let fin = false;
	const end = ok => { if (fin) return; fin = true; const v = inp.value.trim(); if (ok && v) done(v); buildOutliner(); };
	inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') end(true); else if (e.key === 'Escape') end(false); });
	inp.addEventListener('blur', () => end(true));
}
function toggleVis(node) {
	const before = undoMark();
	node.visible = !node.visible;
	pushUndo(node.visible ? 'Show' : 'Hide', before);
	markScene(); queueBake(); buildOutliner(); autosave();
	if (!node.visible && sel?.node === node) select(null);
}
function deleteNode(node) {
	const before = undoMark();
	const rec = recOf(node);
	if (rec && rec.root === node) removeRec(rec);
	else if (node.parent) { node.parent.remove(node); markScene(); queueBake(); buildOutliner(); }
	if (sel?.node === node) select(null);
	pushUndo('Delete', before);
	buildMatCol(); refreshTab(); autosave();
	toast(`${node.name || 'Object'} deleted · Ctrl+Z to undo`);
}
function duplicateSel() {
	const n = sel?.node; if (!n) return;
	const rec = recOf(n); if (!rec || rec.root !== n) { toast('Select a whole object to duplicate it'); return; }
	const before = undoMark();
	let copy;
	if (rec.kind === 'light') { copy = makeLight(rec.L); copy.name = rec.name + ' copy'; copy.root.matrix.copy(rec.root.matrix); copy.root.matrix.decompose(copy.root.position, copy.root.quaternion, copy.root.scale); }
	else {
		const root = new THREE.Group();
		for (const m of meshesOf(rec.root)) {
			const c = new THREE.Mesh(m.geometry, m.material);
			c.name = m.name; c.userData.mat = m.userData.mat; c.position.copy(m.position); c.quaternion.copy(m.quaternion); c.scale.copy(m.scale); c.visible = m.visible;
			GEO.set(c, GEO.get(m));
			root.add(c);
		}
		root.position.copy(rec.root.position); root.quaternion.copy(rec.root.quaternion); root.scale.copy(rec.root.scale);
		const b = new THREE.Box3().setFromObject(rec.root);
		root.position.x += (b.max.x - b.min.x) + 20;
		copy = { kind: rec.kind, prim: rec.prim, amb: rec.amb, asset: rec.asset, name: rec.name + ' copy', root };
	}
	addRec(copy);
	select(copy.root);
	pushUndo('Duplicate', before);
	toast('Duplicated');
}

const tf = {};
function setScaleLock(v) {
	S.scaleLock = v; save();
	document.querySelectorAll('[data-lock]').forEach(b => { b.setAttribute('aria-pressed', v); b.innerHTML = v ? ICON.lock : ICON.unlock; });
	if (S.tab === 'scene') buildProps();
	toast(v ? 'Scale locked: all axes together' : 'Scale unlocked: axes separately');
}
function vec3Row(grp, label, tip, get, set, step, fmt) {
	const row = el('div', 'v3'); row.dataset.tip = tip;
	row.append(el('label', null, label));
	const inputs = ['X', 'Y', 'Z'].map((ax, i) => {
		const inp = document.createElement('input'); inp.className = 'num ax' + ax; inp.inputMode = 'decimal'; inp.setAttribute('aria-label', `${label} ${ax}`);
		let before = null;
		inp.addEventListener('focus', () => { before = undoMark(); inp.select(); });
		inp.addEventListener('change', () => {
			const v = parseFloat(inp.value.replace(',', '.'));
			if (!isFinite(v)) { paint(); return; }
			const cur = get(); cur[i] = v; set(cur);
			afterTransform();
			if (before) pushUndo('Transform', before);
			before = undoMark();
		});
		inp.addEventListener('keydown', e => {
			if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
				e.preventDefault(); const cur = get(); cur[i] += (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1); set(cur); paint(); afterTransform();
			}
		});
		row.append(inp); return inp;
	});
	const paint = () => { const v = get(); inputs.forEach((inp, i) => { if (document.activeElement !== inp) inp.value = fmt(v[i]); }); };
	paint();
	grp.append(row);
	return { paint, row };
}
function afterTransform() {
	const n = sel?.node; if (!n) return;
	n.updateMatrixWorld(true);
	if (recOf(n)?.kind === 'light') ptLights(); else { markScene(); queueBake(); }
	autosave();
}
function refreshTransformFields() { for (const k of Object.keys(tf)) tf[k]?.paint(); }
function refreshProps() { refreshTransformFields(); }

function buildProps() {
	const host = $('#props'); if (!host) return;
	host.textContent = '';
	for (const k of Object.keys(tf)) delete tf[k];
	if (!sel) {
		host.append(el('p', 'note pad', 'Click an object in the viewport or in the list above to move it, change its material or delete it. Alt-click picks a single part.'));
		return;
	}
	if (sel.kind === 'floor') {
		const g = section(host, 'Floor');
		materialPicker(g, 'Material', floorLib?.id, id => { const before = undoMark(); setFloorMat(id); syncBackdrop(false); markScene(); pushUndo('Floor material', before); buildMatCol(); buildOutliner(); }, 'Material of the floor and paper sweep. Textured materials tile in millimetres.');
		toggle(g, { label: 'Show floor', tip: 'Hide the floor to float the product over the background.', get: () => S.floorOn, set: v => { S.floorOn = v; syncBackdrop(); buildOutliner(); } });
		slider(g, { label: 'Sweep size', tip: 'Radius of the flat part of the floor before the paper curves up, in millimetres. The curve and the height grow with it.', min: 300, max: 8000, log: true, step: 10, fmt: v => (v >= 1000 ? (v / 1000).toFixed(2) + ' m' : Math.round(v) + ' mm'), get: () => S.sweepR, set: (v, end) => { S.sweepR = v; setSweep(v, end); if (end) queueBake(); } });
		g.append(el('p', 'note', 'The backdrop shape (paper sweep or open floor) is set under Light, Background.'));
		return;
	}
	const n = sel.node, rec = recOf(n);
	if (rec?.kind === 'light') { buildLightProps(host, rec); return; }
	const g = section(host, n === rec?.root ? rec.name : n.name + ' (part)');
	tf.pos = vec3Row(g, 'Location mm', 'Position in millimetres. Arrow keys nudge by 1 mm, Shift by 10 mm. Or press G and drag the gizmo.', () => n.position.toArray(), v => n.position.fromArray(v), 1, v => (+v).toFixed(1));
	tf.rot = vec3Row(g, 'Rotation °', 'Rotation in degrees. Or press R and drag the gizmo rings.', () => [n.rotation.x, n.rotation.y, n.rotation.z].map(THREE.MathUtils.radToDeg), v => n.rotation.set(deg(v[0]), deg(v[1]), deg(v[2])), 5, v => (+v).toFixed(1));
	let sclPrev = n.scale.toArray();
	tf.scl = vec3Row(g, 'Scale', 'Scale per axis. 1 is the original size. With the lock on, all three axes change together. Or press S and drag the gizmo.', () => n.scale.toArray(), v => {
		v = v.map(x => x || 1e-3);
		if (S.scaleLock) { const i = v.findIndex((x, j) => x !== sclPrev[j]); if (i >= 0) { const k = v[i] / (sclPrev[i] || 1e-3); v = sclPrev.map(x => x * k); } }
		n.scale.fromArray(v); sclPrev = n.scale.toArray();
	}, 0.05, v => (+v).toFixed(3));
	const lk = iconBtn(S.scaleLock ? ICON.lock : ICON.unlock, S.scaleLock ? 'Scale locked: all axes scale together. Click to scale axes separately.' : 'Scale unlocked: axes scale separately. Click to lock them together.', () => setScaleLock(!S.scaleLock));
	lk.classList.add('lockbtn'); lk.setAttribute('aria-pressed', S.scaleLock);
	tf.scl.row.append(lk);
	const us = el('div', 'seg');
	us.append(
		btn('Drop to floor', 'Move it down until it rests on the floor', () => { const b = undoMark(); dropToFloor(n); afterTransform(); refreshTransformFields(); pushUndo('Drop to floor', b); }, 'chip'),
		btn('Centre', 'Move it to the middle of the floor', () => { const b = undoMark(); const bx = new THREE.Box3().setFromObject(n), c = bx.getCenter(new THREE.Vector3()); n.position.x -= c.x; n.position.z -= c.z; afterTransform(); refreshTransformFields(); pushUndo('Centre', b); }, 'chip'),
		btn('Reset rotation', 'Set rotation back to 0', () => { const b = undoMark(); n.rotation.set(0, 0, 0); dropToFloor(n); afterTransform(); refreshTransformFields(); pushUndo('Reset rotation', b); }, 'chip'),
		btn('Size ×2', 'Double the size', () => { const b = undoMark(); n.scale.multiplyScalar(2); dropToFloor(n); afterTransform(); refreshTransformFields(); pushUndo('Scale', b); }, 'chip'),
		btn('Size ÷2', 'Halve the size', () => { const b = undoMark(); n.scale.multiplyScalar(0.5); dropToFloor(n); afterTransform(); refreshTransformFields(); pushUndo('Scale', b); }, 'chip'),
	);
	g.append(us);
	const bx = new THREE.Box3().setFromObject(n), sz = bx.getSize(new THREE.Vector3());
	g.append(el('p', 'note', `Size ${sz.x.toFixed(1)} × ${sz.y.toFixed(1)} × ${sz.z.toFixed(1)} mm (width × height × depth).`));
	const acts = el('div', 'seg');
	acts.append(
		btn('Frame', 'Point the camera at it (F)', () => frameView('hero'), 'chip'),
		btn('Duplicate', 'Make a copy beside it (Shift+D)', duplicateSel, 'chip'),
		btn(n.visible ? 'Hide' : 'Show', 'Hide it from the view and the render (H)', () => { toggleVis(n); buildProps(); }, 'chip'),
		btn('Delete', 'Remove it from the scene (Delete). Ctrl+Z brings it back.', () => deleteNode(n), 'chip danger'),
	);
	g.append(acts);
	const ms = meshesOf(n);
	const gm = section(host, ms.length > 1 ? `Materials (${ms.length} parts)` : 'Material');
	if (ms.length > 1) materialPicker(gm, 'All parts', '', id => { const b = undoMark(); for (const m of ms) assignMat(m, id); markScene(); pushUndo('Apply material', b); buildProps(); buildMatCol(); buildOutliner(); }, 'Give every part the same material');
	for (const m of ms.slice(0, 40)) {
		materialPicker(gm, ms.length > 1 ? m.name : 'Material', m.userData.mat, id => { const b = undoMark(); assignMat(m, id); markScene(); pushUndo('Apply material', b); buildProps(); buildMatCol(); buildOutliner(); }, 'Pick from your materials. Edit it in the Materials column on the left.', () => { S.editMat = m.userData.mat; buildMatCol(); });
	}
	if (ms.length > 40) gm.append(el('p', 'note', `${ms.length - 40} more parts. Expand the model in the list to pick them one by one.`));
}
function materialPicker(grp, label, cur, on, tip, onEdit) {
	const items = [];
	const mine = libList().filter(e => !e.file).map(e => [e.id, e.name]);
	const file = libList().filter(e => e.file).map(e => [e.id, e.name]);
	if (!cur) items.push(['', 'Choose…']);
	items.push({ group: 'My materials', items: mine });
	if (file.length) items.push({ group: 'From models', items: file });
	const r = selectRow(grp, { label, tip, items, get: () => cur || '', set: v => { if (v) on(v); }, undo: false });
	r.row.classList.add('mpick');
	if (cur) {
		const sw = el('i', 'mini'); sw.dataset.sw = cur; const e = LIB.get(cur); if (e) sw.style.background = swatch(e.p, e);
		r.row.prepend(sw);
		if (onEdit) { const b = iconBtn(ICON.rename, 'Edit this material in the Materials column', onEdit); r.row.append(b); }
	}
	return r;
}

function buildAmbUI() {
	const host = $('#amb'); if (!host) return;
	host.textContent = '';
	const g = section(host, 'Ambience props', true, 'Scanned, textured props from Poly Haven (CC0) to dress the set');
	const grid = el('div', 'ambgrid');
	for (const a of AMBIENCE) {
		const on = !!ambRec(a.id);
		const b = el('button', 'ambcard'); b.type = 'button'; b.setAttribute('aria-pressed', on);
		const im = el('img'); im.src = `amb/${a.id}/thumb.jpg`; im.alt = ''; im.loading = 'lazy';
		const label = el('span', null, a.name);
		b.append(im, label);
		b.dataset.tip = on ? `Remove the ${a.name.toLowerCase()}` : `Add a ${a.name.toLowerCase()} near the product. Move it with the gizmo afterwards.`;
		b.addEventListener('click', async () => {
			const before = undoMark();
			const r = ambRec(a.id);
			if (r) { removeRec(r); pushUndo('Remove prop', before); buildAmbUI(); buildMatCol(); return; }
			b.disabled = true; label.textContent = 'Loading…';
			try { const rec = await addAmbience(a.id); pushUndo('Add prop', before); select(rec.root); }
			catch (e) { console.error(e); toast('Could not load ' + a.name); }
			buildAmbUI();
		});
		grid.append(b);
	}
	g.append(grid);
	g.append(el('p', 'note', 'Real-world sizes. Plants and books cast real shadows and reflections in the path tracer.'));
	const g2 = section(host, 'Scene file', false, 'Save the whole scene, including imported models, to one file');
	const row = el('div', 'seg');
	row.append(
		btn('Save scene', 'Save objects, materials, lights and camera to a .studio.json file (Ctrl+S)', saveScene, 'chip'),
		btn('Open scene', 'Open a .studio.json file', openScene, 'chip'),
		btn('New scene', 'Start over with a single sphere. Undo is possible.', newScene, 'chip'),
	);
	g2.append(row, el('p', 'note', 'The scene is also kept in this browser, so a reload brings it back.'));
}

// ================================================================ light pane

function buildLightUI() {
	const pane = $('#p-light'); pane.textContent = '';
	const g1 = section(pane, 'Environment (HDRI)', true, 'Image-based light that surrounds the scene');
	const grid = el('div', 'hdris');
	for (const h of HDRIS) {
		const b = el('button', 'hdri'); b.type = 'button'; b.dataset.id = h.id; b.setAttribute('aria-pressed', S.hdri === h.id);
		b.dataset.tip = `${h.name} HDRI from Poly Haven`;
		const img = document.createElement('img'); img.src = `hdri/${h.id}.jpg`; img.alt = ''; img.loading = 'lazy';
		b.append(img, el('span', null, h.name));
		b.addEventListener('click', async () => { try { await setHDRI(h.id); } catch (e) { toast('Could not load ' + h.name); console.error(e); } });
		grid.append(b);
	}
	g1.append(grid);
	slider(g1, { label: 'Strength', tip: 'Brightness of the HDRI light. 0 turns it off so only spot lights remain.', min: 0, max: 4, step: 0.01, get: () => S.envInt, set: v => { S.envInt = v; syncEnv(); } });
	slider(g1, { label: 'Rotation', tip: 'Turns the HDRI around the scene, moving where the main light comes from.', min: 0, max: 360, step: 1, fmt: v => Math.round(v) + '°', get: () => S.envRot, set: v => { S.envRot = v; syncEnv(); restartBake(); } });
	g1.append(btn('Load your own .hdr', 'Use any equirectangular .hdr file as the environment', () => pickFile('.hdr', async f => {
		const t = hdrToTexture(await f.arrayBuffer());
		envCache.own = t; await setHDRI('own'); toast(f.name + ' loaded');
	})));

	const gp = section(pane, 'Studio presets', true, 'Ready lighting set-ups with softboxes, spots and gobos. They replace the lights and are placed around your product.');
	const pg = el('div', 'presetgrid');
	for (const p of STUDIOS) pg.append(btn(p.name, p.tip, () => applyStudio(p), 'chip'));
	gp.append(pg);
	const gl = section(pane, 'Lights', true, 'Softboxes and spot lights with gobos');
	const addRow = el('div', 'seg');
	addRow.append(btn('Add softbox', 'Add a rectangular softbox aimed at the product. Softboxes give soft light and clean reflections.', () => { addSpotLight('area'); buildLightUI(); }, 'chip'), btn('Add spot light', 'Add a spot light aimed at the product. Spots can project gobos.', () => { addSpotLight(); buildLightUI(); }, 'chip'));
	gl.append(addRow);
	const lights = OBJS.filter(r => r.kind === 'light');
	if (lights.length) {
		const row = el('div', 'seg');
		for (const r of lights) {
			const b = el('button', 'chip', r.name); b.type = 'button'; b.setAttribute('aria-pressed', sel?.node === r.root);
			b.dataset.tip = 'Select this light to edit it';
			b.addEventListener('click', () => { select(r.root); buildLightUI(); });
			row.append(b);
		}
		gl.append(row);
	} else gl.append(el('p', 'note', 'No spot lights yet. The HDRI lights the scene on its own.'));
	toggle(gl, { label: 'Show light icons in the viewport', tip: 'Light icons and cones are never rendered. This only hides them while you work.', get: () => S.ov.lights, set: v => { S.ov.lights = v; paintOverlays(); } });
	const cur = sel?.node && recOf(sel.node)?.kind === 'light' ? recOf(sel.node) : null;
	if (cur) buildLightProps(pane, cur);

	const g2 = section(pane, 'Background', true, 'What is seen behind the product');
	seg(g2, { items: [['cyc', 'Studio sweep', 'A seamless curved paper backdrop'], ['hdri', 'HDRI', 'Show the HDRI photo behind the product'], ['color', 'Colour', 'A plain colour behind the product'], ['transparent', 'Transparent', 'Transparent PNG output']], get: () => S.bg, set: v => { S.bg = v; syncBackdrop(); buildLightUI(); } });
	if (S.bg === 'hdri') {
		slider(g2, { label: 'Blur', tip: 'Softens the background photo like a shallow depth of field.', min: 0, max: 1, step: 0.01, get: () => S.bgBlur, set: v => { S.bgBlur = v; syncBackdrop(); } });
		slider(g2, { label: 'Brightness', tip: 'Brightness of the background only. Lighting is unchanged.', min: 0, max: 3, step: 0.01, get: () => S.bgInt, set: v => { S.bgInt = v; syncBackdrop(); } });
	}
	if (S.bg === 'color') colorRow(g2, { label: 'Colour', tip: 'Background colour', get: () => S.bgColor, set: v => { S.bgColor = v; syncBackdrop(); } });
	if (S.bg === 'transparent') g2.append(el('p', 'note', 'Saved PNGs keep an alpha channel. Hide the floor in the scene list for a cut-out.'));

	const g3 = section(pane, 'Floor', true, 'The surface the product stands on');
	toggle(g3, { label: 'Show floor', tip: 'Hide the floor to float the product.', get: () => S.floorOn, set: v => { S.floorOn = v; syncBackdrop(); buildOutliner(); } });
	slider(g3, { label: 'Sweep size', tip: 'Radius of the flat part of the floor before the paper curves up, in millimetres. The curve and the height grow with it.', min: 300, max: 8000, log: true, step: 10, fmt: v => (v >= 1000 ? (v / 1000).toFixed(2) + ' m' : Math.round(v) + ' mm'), get: () => S.sweepR, set: (v, end) => { S.sweepR = v; setSweep(v, end); if (end) queueBake(); } });
	materialPicker(g3, 'Material', floorLib?.id, id => { const before = undoMark(); setFloorMat(id); syncBackdrop(false); markScene(); pushUndo('Floor material', before); buildMatCol(); buildLightUI(); }, 'Any material from your library, including textured ones like concrete or oak.', () => { select('floor'); });
	slider(g3, { label: 'Preview shadow', tip: 'Soft shadow baked from the HDRI for the live view only. The path tracer computes real shadows.', min: 0, max: 1, step: 0.01, get: () => S.previewShadow, set: v => { S.previewShadow = v; shU.uShOn.value = v; } });
}

function buildLightProps(host, rec) {
	const L = rec.L;
	const ap = end => { applyLight(rec); if (end) { autosave(); buildOutliner(); } };
	if (L.type === 'area') { buildAreaProps(host, rec, ap); return; }
	const g = section(host, rec.name, true, 'Settings of the selected spot light, modelled on Blender');
	slider(g, { label: 'Power', tip: 'Light power in watts, as in Blender. With inverse-square falloff, 100 W at 1 m is a bright key light next to a studio HDRI.', min: 1, max: 20000, log: true, step: 1, fmt: v => Math.round(v) + ' W', get: () => L.power, set: (v, e) => { L.power = v; ap(e); } });
	toggle(g, { label: 'Use colour temperature', tip: 'Set the colour in kelvin, like a real lamp.', get: () => L.useTemp, set: v => { L.useTemp = v; ap(true); buildLightUI(); buildProps(); } });
	if (L.useTemp) slider(g, { label: 'Temperature', tip: '2700 K is a warm bulb, 5600 K daylight, 6500 K cool.', min: 1500, max: 12000, step: 50, fmt: v => Math.round(v) + ' K', get: () => L.temp, set: (v, e) => { L.temp = v; ap(e); } });
	else colorRow(g, { label: 'Colour', tip: 'Light colour', get: () => L.color, set: (v, e) => { L.color = v; ap(e); } });
	slider(g, { label: 'Spot size', tip: 'Full cone angle in degrees, like Blender’s Spot Size.', min: 1, max: 179, step: 1, fmt: v => Math.round(v) + '°', get: () => L.size, set: (v, e) => { L.size = v; ap(e); } });
	slider(g, { label: 'Blend', tip: 'Softness of the cone edge. 0 is a hard edge, 1 fades from the centre.', min: 0, max: 1, step: 0.01, get: () => L.blend, set: (v, e) => { L.blend = v; ap(e); } });
	slider(g, { label: 'Radius', tip: 'Size of the light source in millimetres. Bigger gives softer shadows and highlights in the path tracer.', min: 0, max: 300, step: 1, fmt: v => Math.round(v) + ' mm', get: () => L.radius, set: (v, e) => { L.radius = v; ap(e); } });
	selectRow(g, { label: 'Falloff', tip: 'How light fades with distance. Inverse square is physically correct. The others keep the brightness at 1 m the same.', items: [['square', 'Inverse square (physical)'], ['linear', 'Linear'], ['const', 'Constant (no falloff)']], get: () => L.falloff, set: v => { L.falloff = v; ap(true); } });
	toggle(g, { label: 'Cast shadows', tip: 'Off lets the light pass through objects, as in Blender’s light settings.', get: () => L.shadows, set: v => { L.shadows = v; ap(true); } });
	const gg = section(host, 'Gobo', true, 'A cut-out in front of the light that projects a pattern');
	const gi = selectRow(gg, { label: 'Pattern', tip: 'Projected pattern. Works in the live view and the path tracer.', items: GOBOS.map(x => [x.id, x.name]), get: () => L.gobo, set: v => { L.gobo = v; ap(true); buildLightUI(); buildProps(); } });
	if (L.gobo !== 'none') {
		const prev = el('img', 'gobop'); prev.alt = ''; prev.src = goboThumb(L.gobo); gi.row.append(prev);
		slider(gg, { label: 'Rotation', tip: 'Turns the pattern.', min: 0, max: 360, step: 1, fmt: v => Math.round(v) + '°', get: () => L.goboRot, set: (v, e) => { L.goboRot = v; ap(e); } });
		slider(gg, { label: 'Scale', tip: 'Size of the pattern inside the cone. Below 1 the pattern shrinks and the rest of the cone is blocked.', min: 0.3, max: 4, step: 0.01, get: () => L.goboScale, set: (v, e) => { L.goboScale = v; ap(e); } });
		slider(gg, { label: 'Focus blur', tip: 'Softens the pattern edges, like defocusing a projector.', min: 0, max: 1, step: 0.01, get: () => L.goboSoft, set: (v, e) => { L.goboSoft = v; ap(e); } });
		toggle(gg, { label: 'Invert', tip: 'Swap light and shadow in the pattern.', get: () => L.goboInv, set: v => { L.goboInv = v; ap(true); } });
	}
	const ga = section(host, 'Position', true);
	const row = el('div', 'seg');
	row.append(
		btn('Aim at product', 'Point the light at the middle of the scene', () => { const b = undoMark(); const bx = sceneBox(false); aimLight(rec, bx.isEmpty() ? new THREE.Vector3(0, 40, 0) : bx.getCenter(new THREE.Vector3())); pushUndo('Aim light', b); autosave(); }, 'chip'),
		btn('Aim at selection', 'Click an object afterwards. The light points at it', () => { aimNext = rec; toast('Click the spot the light should point at'); }, 'chip'),
		btn('Light from camera', 'Move the light to the camera and aim it at the orbit centre', () => { const b = undoMark(); rec.root.position.copy(camera.position); aimLight(rec, controls.target); pushUndo('Move light', b); autosave(); }, 'chip'),
	);
	ga.append(row);
	slider(ga, { label: 'Cone length', tip: 'Length of the cone drawn in the viewport. It does not change the light.', min: 50, max: 3000, log: true, step: 1, fmt: v => Math.round(v) + ' mm', get: () => L.cone, set: (v, e) => { L.cone = v; ap(e); }, undo: false });
	const acts = el('div', 'seg');
	acts.append(btn('Duplicate', 'Copy this light (Shift+D)', () => { select(rec.root); duplicateSel(); }, 'chip'), btn('Delete', 'Remove this light (Delete)', () => deleteNode(rec.root), 'chip danger'));
	ga.append(acts);
}
function buildAreaProps(host, rec, ap) {
	const L = rec.L;
	const g = section(host, rec.name, true, 'A softbox: an area light like Blender’s. Big softboxes give soft shadows and long, clean reflections on glossy products.');
	slider(g, { label: 'Power', tip: 'Light power in watts, as in Blender’s area light. 10 to 50 W suits a softbox about half a metre from a small product.', min: 1, max: 20000, log: true, step: 1, fmt: v => Math.round(v) + ' W', get: () => L.power, set: (v, e) => { L.power = v; ap(e); } });
	toggle(g, { label: 'Use colour temperature', tip: 'Set the colour in kelvin. 5600 K is a daylight-balanced studio flash.', get: () => L.useTemp, set: v => { L.useTemp = v; ap(true); refreshTab(); buildProps(); } });
	if (L.useTemp) slider(g, { label: 'Temperature', tip: '2700 K is a warm bulb, 5600 K studio flash, 6500 K cool.', min: 1500, max: 12000, step: 50, fmt: v => Math.round(v) + ' K', get: () => L.temp, set: (v, e) => { L.temp = v; ap(e); } });
	else colorRow(g, { label: 'Colour', tip: 'Light colour, like a gel in front of the softbox.', get: () => L.color, set: (v, e) => { L.color = v; ap(e); } });
	seg(g, { label: 'Shape', tip: 'Rectangular softbox or strip, or a round octabox.', items: [[false, 'Rectangle'], [true, 'Round']], get: () => !!L.round, set: v => { L.round = v; ap(true); refreshTab(); buildProps(); } });
	slider(g, { label: L.round ? 'Diameter' : 'Width', tip: 'Size of the light in millimetres. Bigger is softer.', min: 20, max: 4000, log: true, step: 1, fmt: v => Math.round(v) + ' mm', get: () => L.width, set: (v, e) => { L.width = v; ap(e); } });
	if (!L.round) slider(g, { label: 'Height', tip: 'A long, narrow softbox is a strip light: it draws a clean line along the edges of a product.', min: 20, max: 4000, log: true, step: 1, fmt: v => Math.round(v) + ' mm', get: () => L.height, set: (v, e) => { L.height = v; ap(e); } });
	toggle(g, { label: 'Visible to the camera', tip: 'Show the softbox itself when the camera looks at it. Reflections of it always show.', get: () => !!L.camVis, set: v => { L.camVis = v; ap(true); } });
	g.append(el('p', 'note', 'The live preview shows softboxes without shadows. The path tracer computes them fully.'));
	const ga = section(host, 'Position', true);
	const row = el('div', 'seg');
	row.append(
		btn('Aim at product', 'Turn the softbox to face the middle of the scene', () => { const b = undoMark(); const bx = sceneBox(false); aimLight(rec, bx.isEmpty() ? new THREE.Vector3(0, 40, 0) : bx.getCenter(new THREE.Vector3())); pushUndo('Aim light', b); autosave(); }, 'chip'),
		btn('Aim at selection', 'Click an object afterwards. The softbox turns to face it', () => { aimNext = rec; toast('Click the spot the light should face'); }, 'chip'),
		btn('Light from camera', 'Put the softbox at the camera, facing the orbit centre', () => { const b = undoMark(); rec.root.position.copy(camera.position); aimLight(rec, controls.target); pushUndo('Move light', b); autosave(); }, 'chip'),
	);
	ga.append(row);
	const acts = el('div', 'seg');
	acts.append(btn('Duplicate', 'Copy this light (Shift+D)', () => { select(rec.root); duplicateSel(); }, 'chip'), btn('Delete', 'Remove this light (Delete)', () => deleteNode(rec.root), 'chip danger'));
	ga.append(acts);
}
let aimNext = null;
canvas.addEventListener('pointerup', e => {
	if (!aimNext) return;
	const h = pickMesh(e);
	if (h) { const b = undoMark(); aimLight(aimNext, h.point); pushUndo('Aim light', b); toast('Light aimed'); }
	aimNext = null; down = null;
}, true);

// ================================================================ camera pane

function buildCamUI() {
	const pane = $('#p-cam'); pane.textContent = '';
	const g1 = section(pane, 'Lens');
	slider(g1, { label: 'Focal length', tip: 'Lens focal length on a full-frame sensor. 85–135 mm flatters products, 24–35 mm shows more set.', min: 14, max: 300, log: true, step: 1, fmt: v => Math.round(v) + ' mm', get: () => S.focal, set: v => {
		const d0 = camera.position.distanceTo(controls.target), f0 = S.focal;
		S.focal = v;
		if (ui.dollyOn) { const dir = camera.position.clone().sub(controls.target).normalize(); camera.position.copy(controls.target).addScaledVector(dir, d0 * v / f0); controls.update(); }
		syncCamera();
	} });
	ui.dolly = toggle(g1, { label: 'Keep framing when zooming', tip: 'Dolly zoom: the camera moves so the product keeps its size while perspective changes.', get: () => !!ui.dollyOn, set: v => { ui.dollyOn = v; }, undo: false });
	g1.append(el('p', 'note', 'Scroll in the viewport moves the camera. This changes the lens.'));

	const g2 = section(pane, 'Depth of field');
	toggle(g2, { label: 'Depth of field', tip: 'Blur in front of and behind the focus point, rendered by the path tracer.', get: () => S.dof, set: v => { S.dof = v; syncCamera(); } });
	slider(g2, { label: 'F-stop', tip: 'Aperture. Lower numbers give more blur.', min: 0.95, max: 32, log: true, step: 0.1, fmt: v => 'f/' + fmtF(v), get: () => S.fstop, set: v => { S.fstop = v; syncCamera(); } });
	const fp = btn('Pick focus point on the model', 'Then click the spot that should be sharp. Double-click in the viewport also focuses.', () => setFocusPick(!focusPicking)); fp.dataset.focuspick = ''; fp.setAttribute('aria-pressed', focusPicking);
	g2.append(fp);
	ui.autofocus = toggle(g2, { label: 'Focus on orbit centre', tip: 'Keep the focus at the point the camera orbits around.', get: () => S.autofocus, set: v => { S.autofocus = v; syncCamera(); } });
	ui.focus = slider(g2, { label: 'Focus distance', tip: 'Distance from the lens to the sharp plane.', min: 30, max: 6000, log: true, step: 1, fmt: v => Math.round(v) + ' mm', get: () => S.focus, set: v => { S.focus = v; S.autofocus = false; ui.autofocus.set(false); syncCamera(); } });
	slider(g2, { label: 'Aperture blades', tip: 'Shape of out-of-focus highlights. Below 3 is perfectly round.', min: 0, max: 12, step: 1, fmt: v => v < 3 ? 'round' : Math.round(v) + '', get: () => S.blades, set: v => { S.blades = v < 3 ? 0 : Math.round(v); syncCamera(); } });
	slider(g2, { label: 'Blade rotation', tip: 'Rotates the bokeh shape.', min: 0, max: 180, step: 1, fmt: v => Math.round(v) + '°', get: () => S.bladeRot, set: v => { S.bladeRot = v; syncCamera(); } });
	slider(g2, { label: 'Bokeh squeeze', tip: 'Stretches bokeh like an anamorphic lens.', min: 0.5, max: 2, step: 0.01, get: () => S.anamorph, set: v => { S.anamorph = v; syncCamera(); } });

	const g3 = section(pane, 'Views');
	const vw = el('div', 'seg');
	for (const [k, t, key] of [['hero', 'Hero', '1'], ['profile', 'Profile', '2'], ['front', 'Front', '3'], ['top', 'Top', '4'], ['low', 'Low angle', '5'], ['detail', 'Detail', '6']]) {
		vw.append(btn(t, `Frame the selection, or the whole scene, from this angle (${key})`, () => frameView(k), 'chip'));
	}
	g3.append(vw);
	const saved = el('div', 'seg');
	S.views.forEach((v, i) => {
		const b = btn(v.name, 'Go to this stored view. Right-click to delete it.', () => { S.focal = v.focal; flyTo(new THREE.Vector3(...v.pos), new THREE.Vector3(...v.target)); buildCamUI(); }, 'chip');
		b.addEventListener('contextmenu', e => { e.preventDefault(); S.views.splice(i, 1); save(); buildCamUI(); });
		saved.append(b);
	});
	g3.append(saved);
	g3.append(btn('Store current view', 'Remember this camera position and lens', () => { S.views.push({ name: 'View ' + (S.views.length + 1), pos: camera.position.toArray(), target: controls.target.toArray(), focal: S.focal }); save(); buildCamUI(); toast('View stored'); }));

	buildAnimUI(pane);

	const g5 = section(pane, 'Split view', true, 'A second viewport with its own camera');
	toggle(g5, { label: 'Show second view', tip: 'Splits the viewport. The right view has its own camera for working while the main camera keeps your shot (V).', get: () => S.split, set: v => setSplit(v) });
	if (S.split) {
		slider(g5, { label: 'Second lens', tip: 'Focal length of the second view.', min: 14, max: 200, log: true, step: 1, fmt: v => Math.round(v) + ' mm', get: () => S.focal2, set: v => { S.focal2 = v; setLens2(); } });
		const r = el('div', 'seg');
		r.append(
			btn('Main camera to this view', 'Move the render camera to where the second view looks from', () => { flyTo(camera2.position.clone(), controls2.target.clone()); }, 'chip'),
			btn('This view to main camera', 'Copy the render camera into the second view', () => { camera2.position.copy(camera.position); controls2.target.copy(controls.target); controls2.update(); }, 'chip'),
		);
		g5.append(r, el('p', 'note', 'The second view is a fast preview. It also shows the render camera as an outline.'));
	}

	const g4 = section(pane, 'Turntable', false);
	toggle(g4, { label: 'Spin the camera', tip: 'Orbit around the product automatically (T).', get: () => S.turntable, set: v => { S.turntable = v; } });
	slider(g4, { label: 'Speed', tip: 'Turntable speed', min: 0.1, max: 4, step: 0.1, get: () => S.ttSpeed, set: v => { S.ttSpeed = v; } });
}
function setSplit(v) {
	S.split = v; save();
	if (v) { ensureView2(); firstTip('split'); }
	stage.classList.toggle('split', v);
	$('#splitBtn')?.setAttribute('aria-pressed', v);
	requestAnimationFrame(() => { layout(); setLens2(); });
	if (currentTab() === 'cam') buildCamUI();
}

// ================================================================ render pane

const RES_PRESETS = [
	['custom', 'Custom'], ['1920x1080', 'HD 1920 × 1080 (16:9)'], ['3840x2160', '4K UHD 3840 × 2160 (16:9)'],
	['2048x2048', 'Square 2048 × 2048 (1:1)'], ['1080x1350', 'Portrait 1080 × 1350 (4:5)'], ['1080x1920', 'Story 1080 × 1920 (9:16)'],
	['3000x2000', 'Photo 3000 × 2000 (3:2)'], ['2400x1800', 'Classic 2400 × 1800 (4:3)'], ['3000x1000', 'Banner 3000 × 1000 (3:1)'],
];
function outChanged(rebuild) { syncCamera(); save(); if (rebuild) buildOutUI(); else updOutInfo(); }
function updOutInfo() {
	const i = $('#outInfo'); if (!i) return;
	const [w, h] = outSize();
	i.textContent = `Final image ${w} × ${h} px · ${ratioText(S.resX, S.resY)}. The dimmed area is outside the shot.`;
}
function buildOutUI() {
	const pane = $('#p-out'); pane.textContent = '';
	const go = section(pane, 'Output');
	const cur = `${S.resX}x${S.resY}`;
	selectRow(go, { label: 'Preset', tip: 'Common image sizes and aspect ratios', items: RES_PRESETS, get: () => RES_PRESETS.some(p => p[0] === cur) ? cur : 'custom', set: v => { if (v === 'custom') return; [S.resX, S.resY] = v.split('x').map(Number); outChanged(true); } });
	const row = el('div', 'resrow'); row.dataset.tip = 'Image width and height in pixels. The frame in the viewport follows the ratio.';
	const lab = el('label', null, 'Resolution'); lab.htmlFor = 'resX';
	const mk = (id, key, name) => {
		const i = document.createElement('input'); i.id = id; i.className = 'num'; i.inputMode = 'numeric'; i.value = S[key]; i.setAttribute('aria-label', name);
		i.addEventListener('change', () => { const v = parseInt(i.value, 10); if (isFinite(v)) { S[key] = clamp(v, 16, 16384); outChanged(true); } else i.value = S[key]; });
		return i;
	};
	const sw = iconBtn('<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h9M10.5 2.5 13 5l-2.5 2.5M12 11H3M5.5 8.5 3 11l2.5 2.5"/></svg>', 'Swap width and height', () => { [S.resX, S.resY] = [S.resY, S.resX]; outChanged(true); });
	row.append(lab, mk('resX', 'resX', 'Width in pixels'), el('span', 'x', '×'), mk('resY', 'resY', 'Height in pixels'), sw);
	go.append(row);
	slider(go, { label: 'Scale', tip: 'Renders at a percentage of the resolution, for quick tests.', min: 10, max: 200, step: 5, fmt: v => Math.round(v) + '%', get: () => S.resPct, set: v => { S.resPct = Math.round(v); outChanged(false); } });
	const info = el('p', 'note'); info.id = 'outInfo'; go.append(info); updOutInfo();
	slider(go, { label: 'Passepartout', tip: 'How much the area outside the shot is dimmed.', min: 0, max: 1, step: 0.01, fmt: v => Math.round(v * 100) + '%', get: () => S.passe, set: v => { S.passe = v; placeFrame(frameGeom()); } });
	toggle(go, { label: 'Frame line and size label', tip: 'Draw the outline of the shot and its size.', get: () => S.frameLine, set: v => { S.frameLine = v; placeFrame(frameGeom()); } });

	const gdv = section(pane, 'Device and performance', true, 'Settings matched to this computer or phone');
	selectRow(gdv, { label: 'Profile', tip: 'Auto picks a profile for this device. Final renders always use full resolution.', items: [['auto', `Auto (${PERF_PROFILES[DEVICE.auto].name})`], ...Object.entries(PERF_PROFILES).map(([k, v]) => [k, v.name])], get: () => S.perf || 'auto', set: v => { S.perf = v; applyPerf(); buildOutUI(); } });
	gdv.append(el('p', 'note', `${PERF.tip} Graphics: ${DEVICE.gpu || 'unknown'}${DEVICE.kind === 'phone' ? ' (phone)' : ''}. Denoiser: ${DN.ok ? 'available (WebGPU)' : 'not available in this browser'}.`));
	const g1 = section(pane, 'Engine');
	toggle(g1, { label: 'Path tracing (Cycles-style)', tip: 'Physically based light transport. Pause it to navigate on the fast preview (P).', get: () => S.pt, set: v => setPT(v) });
	selectRow(g1, { label: 'Max samples', tip: 'Samples per pixel in the viewport. More is cleaner and slower. Final renders choose their own count.', items: [16, 32, 64, 128, 256, 512, 1024, 2048, 4096].map(n => [n, n + '']), get: () => S.spp, set: v => { S.spp = +v; } });
	slider(g1, { label: 'Bounces', tip: 'How many times light may bounce. 3 is fast and fine for most products. Raise it for glass and interiors.', min: 1, max: 20, step: 1, get: () => S.bounces, set: v => { S.bounces = Math.round(v); pt.bounces = S.bounces; if (ptReady) pt.reset(); } });
	seg(g1, { label: 'Viewport resolution', tip: 'Path trace the viewport at lower resolution for speed.', items: [[0.5, '50%'], [0.75, '75%'], [1, '100%']], get: () => S.scale, set: v => { S.scale = v; pt.renderScale = v; if (ptReady) pt.reset(); } });

	const gd = section(pane, 'Denoising');
	if (DN.ok) {
		toggle(gd, { label: 'Open Image Denoise (OIDN)', tip: 'Intel’s denoiser, the one Blender uses, on your GPU through WebGPU.', get: () => S.denoise, set: v => { S.denoise = v; DN.lastSpp = 0; DN.valid = false; } });
		slider(gd, { label: 'Strength', tip: 'Blends the denoised image with the raw one. Lower keeps more texture, print lines and grain.', min: 0, max: 1, step: 0.01, fmt: v => Math.round(v * 100) + '%', get: () => S.dnMix, set: v => { S.dnMix = v; } });
		selectRow(gd, { label: 'First pass at', tip: 'Samples before the first denoise. Later passes run at 4× and at the end.', items: [4, 8, 16, 32, 64].map(n => [n, n + ' samples']), get: () => S.dnStart, set: v => { S.dnStart = +v; DN.lastSpp = 0; DN.valid = false; } });
		toggle(gd, { label: 'High-quality network in viewport', tip: 'The large network keeps finer detail but is slower. Final renders always use it.', get: () => S.dnLarge, set: v => { S.dnLarge = v; DN.lastSpp = 0; DN.valid = false; } });
		gd.append(el('p', 'note', 'Hold D to compare with the noisy image.'));
	} else gd.append(el('p', 'note', 'Denoising needs WebGPU, which this browser does not offer. Try a current Chrome or Edge.'));

	const ga = section(pane, 'Ambient occlusion');
	toggle(ga, { label: 'Ambient occlusion', tip: 'Darkens creases, contact points and corners, like Blender’s AO pass.', get: () => S.aoOn, set: v => { S.aoOn = v; aoDirty = true; } });
	slider(ga, { label: 'Distance', tip: 'How far the occlusion reaches, in millimetres. Like Blender’s AO distance.', min: 2, max: 200, log: true, step: 1, fmt: v => Math.round(v) + ' mm', get: () => S.aoRad, set: v => { S.aoRad = v; aoDirty = true; } });
	slider(ga, { label: 'Preview strength', tip: 'AO strength in the live preview.', min: 0, max: 1.5, step: 0.01, get: () => S.aoStr, set: v => { S.aoStr = v; } });
	toggle(ga, { label: 'Add to path-traced image', tip: 'Multiplies AO over the path-traced image for crisper contact shadows. The path tracer already has physical occlusion, so keep this subtle.', get: () => S.aoPT, set: v => { S.aoPT = v; aoDirty = true; } });
	slider(ga, { label: 'Path-traced strength', tip: 'AO strength on the path-traced image and final renders.', min: 0, max: 1.5, step: 0.01, get: () => S.aoPTStr, set: v => { S.aoPTStr = v; } });

	const g2 = section(pane, 'Colour management');
	selectRow(g2, { label: 'View transform', tip: 'How scene light becomes screen colour. Khronos Neutral keeps product colours true; AgX matches Blender.', items: [['neutral', 'Khronos Neutral (product)'], ['agx', 'AgX (Blender default)'], ['aces', 'ACES Filmic'], ['cineon', 'Cineon'], ['linear', 'Standard']], get: () => S.tone, set: v => { S.tone = v; } });
	slider(g2, { label: 'Exposure', tip: 'Overall brightness in stops.', min: -4, max: 4, step: 0.05, fmt: v => (v > 0 ? '+' : '') + v.toFixed(2) + ' EV', get: () => S.ev, set: v => { S.ev = v; } });
	g2.append(el('p', 'note', 'Contrast, saturation, white balance, glare and lens effects are on the Look tab.'));

	const g4 = section(pane, 'Reset', false);
	g4.append(btn('Reset all settings', 'Restore default settings. Your materials and scene are kept.', () => { try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } location.reload(); }));
}

// ================================================================ look tab

function buildLookUI() {
	const pane = $('#p-look'); pane.textContent = '';
	const L = S.look;
	const g0 = section(pane, 'Look', true, 'A compositor after the render, like Blender’s compositing nodes. It applies to the viewport and to final renders.');
	toggle(g0, { label: 'Use the look', tip: 'Switch every effect on this tab on or off. Hold L in the viewport to compare quickly.', get: () => L.on, set: v => { L.on = v; } });
	const pr = el('div', 'lookgrid');
	for (const [id, name, tip, vals] of LOOK_PRESETS) {
		pr.append(btn(name, tip + '. Replaces the settings below.', () => {
			const keep = { on: true };
			UNDO.push({ label: 'Look preset', fn: true, a: structuredClone(L), b: null, o: { get: () => structuredClone(S.look), set: v => { Object.assign(S.look, v); } } });
			Object.assign(L, structuredClone(LOOK_DEF), structuredClone(vals), keep);
			UNDO[UNDO.length - 1].b = structuredClone(L); REDO.length = 0; paintUndo();
			save(); buildLookUI(); toast(name);
		}, 'chip'));
	}
	pr.append(btn('Reset', 'Turn every effect off', () => { Object.assign(L, structuredClone(LOOK_DEF)); save(); buildLookUI(); }, 'chip'));
	g0.append(pr);

	const gc = section(pane, 'Colour', true, 'White balance, contrast and colour balance');
	slider(gc, { label: 'White balance', tip: 'The colour temperature treated as white, in kelvin. Lower makes the image cooler, higher warmer, like a camera’s white balance.', min: 2500, max: 12000, step: 50, fmt: v => Math.round(v) + ' K', get: () => L.temp, set: v => { L.temp = v; } });
	slider(gc, { label: 'Tint', tip: 'Green to magenta balance.', min: -1, max: 1, step: 0.01, get: () => L.tint, set: v => { L.tint = v; } });
	slider(gc, { label: 'Contrast', tip: 'Contrast around middle grey, before the view transform. 1 is neutral.', min: 0.5, max: 2, step: 0.01, get: () => S.contrast, set: v => { S.contrast = v; } });
	slider(gc, { label: 'Saturation', tip: 'Colour intensity. 1 is neutral, 0 is black and white.', min: 0, max: 2, step: 0.01, get: () => S.sat, set: v => { S.sat = v; } });
	slider(gc, { label: 'Highlights', tip: 'Brings back detail in bright areas (left) or makes them brighter (right). It works on the full light in the render, so reflections above white still have detail to recover.', min: -1, max: 1, step: 0.01, get: () => L.high || 0, set: v => { L.high = v; } });
	slider(gc, { label: 'Shadows', tip: 'Opens up dark areas (right) or makes them darker (left) without cutting them to black.', min: -1, max: 1, step: 0.01, get: () => L.shad || 0, set: v => { L.shad = v; } });
	slider(gc, { label: 'Lift', tip: 'Fades the blacks (right) or deepens them with a soft toe (left).', min: -0.2, max: 0.2, step: 0.005, get: () => L.lift, set: v => { L.lift = v; } });
	slider(gc, { label: 'Gamma', tip: 'Brightens or darkens the mid-tones.', min: 0.5, max: 1.8, step: 0.01, get: () => L.gamma, set: v => { L.gamma = v; } });
	slider(gc, { label: 'Gain', tip: 'Scales all light, most visible in the bright parts.', min: 0.5, max: 1.5, step: 0.01, get: () => L.gain, set: v => { L.gain = v; } });
	const gs = section(pane, 'Split toning', false, 'A colour for the shadows and one for the highlights');
	slider(gs, { label: 'Amount', tip: 'How strongly the two tints show.', min: 0, max: 1, step: 0.01, get: () => L.split, set: v => { L.split = v; } });
	colorRow(gs, { label: 'Shadows', tip: 'Tint of the dark parts. Grey is neutral.', get: () => L.shadowTint, set: v => { L.shadowTint = v; } });
	colorRow(gs, { label: 'Highlights', tip: 'Tint of the bright parts. Grey is neutral.', get: () => L.highTint, set: v => { L.highTint = v; } });

	const gg = section(pane, 'Glare and lens dirt', true, 'Glow around bright light, like Blender’s Glare node (Fog Glow)');
	slider(gg, { label: 'Glare', tip: 'Strength of the glow around bright parts.', min: 0, max: 1, step: 0.01, get: () => L.bloom, set: v => { L.bloom = v; } });
	slider(gg, { label: 'Threshold', tip: 'How bright something must be to glow. 1 is about the brightness of white paper in good light.', min: 0, max: 4, step: 0.01, get: () => L.bloomThr, set: v => { L.bloomThr = v; } });
	slider(gg, { label: 'Size', tip: 'How far the glow spreads.', min: 0, max: 1, step: 0.01, get: () => L.bloomRad, set: v => { L.bloomRad = v; } });
	colorRow(gg, { label: 'Glow colour', tip: 'Tints the glow. Warm red-orange imitates film halation.', get: () => L.bloomTint, set: v => { L.bloomTint = v; } });
	slider(gg, { label: 'Lens dirt', tip: 'Smudges and dust on the lens, lit by the glare. Needs some glare to show.', min: 0, max: 1, step: 0.01, get: () => L.dirt, set: v => { L.dirt = v; } });

	const gl2 = section(pane, 'Lens', true, 'Imperfections of a real lens');
	slider(gl2, { label: 'Chromatic aberration', tip: 'Colour fringes towards the edges of the frame, like Blender’s Lens Distortion dispersion.', min: 0, max: 1, step: 0.01, get: () => L.ca, set: v => { L.ca = v; } });
	slider(gl2, { label: 'Distortion', tip: 'Barrel (positive) or pincushion (negative) distortion.', min: -0.3, max: 0.3, step: 0.005, get: () => L.distort, set: v => { L.distort = v; } });
	slider(gl2, { label: 'Vignette', tip: 'Darkens the corners of the shot.', min: 0, max: 1, step: 0.01, get: () => L.vig, set: v => { L.vig = v; } });
	slider(gl2, { label: 'Vignette size', tip: 'Where the darkening starts.', min: 0.2, max: 1.4, step: 0.01, get: () => L.vigSize, set: v => { L.vigSize = v; } });
	slider(gl2, { label: 'Vignette softness', tip: 'How gradual the vignette is.', min: 0.05, max: 1.5, step: 0.01, get: () => L.vigSoft, set: v => { L.vigSoft = v; } });

	const gf = section(pane, 'Finish', true, 'Grain and sharpening');
	slider(gf, { label: 'Film grain', tip: 'Fine noise like film. It varies the exposure, so deep blacks stay clean.', min: 0, max: 0.5, step: 0.005, get: () => L.grain, set: v => { L.grain = v; } });
	slider(gf, { label: 'Grain size', tip: 'Size of the grain in pixels (at 1080 px height for renders).', min: 1, max: 4, step: 0.1, get: () => L.grainSize, set: v => { L.grainSize = v; } });
	slider(gf, { label: 'Colour grain', tip: 'How much the grain differs between red, green and blue. 0 is black-and-white grain, like most modern film stocks show it.', min: 0, max: 1, step: 0.01, fmt: v => Math.round(v * 100) + '%', get: () => L.grainColor ?? 0.2, set: v => { L.grainColor = v; } });
	slider(gf, { label: 'Sharpen', tip: 'Crisper detail, useful after denoising.', min: 0, max: 1, step: 0.01, get: () => L.sharpen, set: v => { L.sharpen = v; } });
}

// ================================================================ viewport buttons

const ICON_PAUSE = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="3.5" y="3" width="3" height="10" rx="1"/><rect x="9.5" y="3" width="3" height="10" rx="1"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4.5 2.8v10.4a.6.6 0 0 0 .9.5l8-5.2a.6.6 0 0 0 0-1L5.4 2.3a.6.6 0 0 0-.9.5z"/></svg>';
const GZ = {
	translate: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 1.5v13M1.5 8h13M8 1.5 6 3.5M8 1.5l2 2M8 14.5l-2-2M8 14.5l2-2M1.5 8l2-2M1.5 8l2 2M14.5 8l-2-2M14.5 8l-2 2"/></svg>',
	rotate: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.5-3.6"/><path d="M12 1.8v2.9H9.1"/></svg>',
	scale: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="7" width="7" height="7" rx="1"/><path d="M8 2h6v6M14 2 9.5 6.5"/></svg>',
};
const ICO = d => `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const TB = {
	focus: ICO('<circle cx="8" cy="8" r="4.5"/><path d="M8 1v3M8 12v3M1 8h3M12 8h3"/>'),
	world: ICO('<circle cx="8" cy="8" r="6"/><path d="M2 8h12M8 2c2.2 2 2.2 10 0 12M8 2c-2.2 2-2.2 10 0 12"/>'),
	local: ICO('<path d="M8 2l5.2 3v6L8 14l-5.2-3V5zM8 8l5.2-3M8 8v6M8 8L2.8 5"/>'),
	snap: ICO('<path d="M3 2.5v5.5a5 5 0 0 0 10 0V2.5h-3V8a2 2 0 0 1-4 0V2.5zM3 5.5h3M10 5.5h3"/>'),
	split: ICO('<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M8 3v10"/>'),
	overlays: ICO('<path d="M8 2.5l6 3.2-6 3.2-6-3.2zM2 8.4l6 3.2 6-3.2M2 11l6 3.2L14 11"/>'),
};
function buildViewButtons() {
	const host = $('#viewbtns'); host.textContent = '';
	const vg = el('div', 'ovgrp'); vg.setAttribute('role', 'group'); vg.setAttribute('aria-label', 'Camera angle');
	for (const [k, t, n] of [['hero', 'Hero', 1], ['profile', 'Profile', 2], ['front', 'Front', 3], ['top', 'Top', 4]]) vg.append(btn(t, `Frame from the ${t.toLowerCase()} angle (${n})`, () => frameView(k), 'ov'));
	host.append(vg);
	const tools = $('#lefttools'); tools.textContent = '';
	const icon = (svg, label, tip, on, pressed) => {
		const b = el('button', 'ov icon'); b.type = 'button'; b.innerHTML = svg; b.setAttribute('aria-label', label); b.dataset.tip = tip;
		if (pressed !== undefined) b.setAttribute('aria-pressed', pressed);
		b.addEventListener('click', () => on(b)); return b;
	};
	const group = (label, ...kids) => { const g = el('div', 'ovgrp'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', label); g.append(...kids); return g; };
	const gz = [['translate', 'Move', 'G'], ['rotate', 'Rotate', 'R'], ['scale', 'Scale', 'S']].map(([m, t, k]) => {
		const b = icon(GZ[m], t, `${t} tool (${k}). Select an object, then drag the coloured handles: red is X, green Y, blue Z. Click again to switch the tool off and only select.`, () => setGizmo(m), S.gizmo === m);
		b.dataset.gz = m; return b;
	});
	const f = icon(TB.focus, 'Pick focus point', 'Focus: click, then click a point on the model to make it sharp. Double-click also focuses.', () => setFocusPick(!focusPicking), false);
	f.id = 'focusBtn'; f.dataset.focuspick = '';
	const lk = icon(S.scaleLock ? ICON.lock : ICON.unlock, 'Lock scale', 'Lock scale: all three axes scale together, from the gizmo and the number fields. Click to scale axes separately.', () => setScaleLock(!S.scaleLock), S.scaleLock);
	lk.dataset.lock = '';
	const sp = icon('', '', '', () => { S.space = S.space === 'world' ? 'local' : 'world'; applySnap(); paintSpace(); save(); toast(S.space === 'world' ? 'Gizmo follows the floor (global)' : 'Gizmo follows the object (local)'); });
	const paintSpace = () => { const w = S.space === 'world'; sp.innerHTML = w ? TB.world : TB.local; sp.setAttribute('aria-label', w ? 'Gizmo axes: global' : 'Gizmo axes: local'); sp.dataset.tip = w ? 'Gizmo axes follow the floor (global). Click to follow the object.' : 'Gizmo axes follow the object (local). Click to follow the floor.'; };
	paintSpace();
	const sn = icon(TB.snap, 'Snap', `Snap moves to ${S.snapMove} mm and rotations to ${S.snapRot}° steps. Hold Ctrl while dragging for the opposite.`, b => { S.snap = !S.snap; applySnap(); b.setAttribute('aria-pressed', S.snap); save(); }, S.snap);
	const spl = icon(TB.split, 'Split view', 'Show a second viewport with its own camera (V)', () => setSplit(!S.split), !!S.split);
	spl.id = 'splitBtn';
	tools.append(group('Transform tool', ...gz), group('Transform options', lk, sp, sn), group('Viewport', f, spl), overlayMenu());
	paintPT();
}
function paintPT() {
	const p = $('#ptBtn'); if (!p) return;
	p.innerHTML = S.pt ? ICON_PAUSE + '<span>Pause</span>' : ICON_PLAY + '<span>Resume</span>';
	p.setAttribute('aria-label', S.pt ? 'Pause path tracing' : 'Resume path tracing');
	p.dataset.tip = S.pt ? 'Pause path tracing to navigate on the fast live preview (P)' : 'Resume path tracing (P)';
}
function setPT(v) {
	S.pt = v;
	pt.enablePathTracing = v && ptReady;
	if (v) { if (ptReady) pt.reset(); else markScene(); }
	save(); paintPT(); if (currentTab() === 'out') buildOutUI();
	toast(v ? 'Path tracing resumed' : 'Path tracing paused: live preview');
}

// ================================================================ interface theme

const ACCENTS = ['#f0642a', '#e5484d', '#d6409f', '#8e4ec6', '#3e63dd', '#0090ff', '#12a594', '#30a46c', '#e5a000', '#6f6e77'];
function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function rgbHex(c) { return '#' + c.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join(''); }
function relLum(c) { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); }
function applyTheme() {
	const root = document.documentElement;
	const light = S.theme === 'light' || (S.theme === 'system' && matchMedia('(prefers-color-scheme: light)').matches);
	root.classList.toggle('light', light);
	const acc = hexRgb(S.accent || '#f0642a');
	// buttons fill with a darker shade that keeps white text readable (4.5:1); outlines and marks use a lighter one
	let d = acc.slice(); for (let i = 0; i < 40 && (1.05 / (relLum(d) + 0.05)) < 4.5; i++) d = d.map(v => v * 0.93);
	const mixW = (c, k) => c.map(v => v + (255 - v) * k);
	root.style.setProperty('--acc', rgbHex(acc));
	root.style.setProperty('--acc2', rgbHex(light ? acc.map(v => v * 0.8) : mixW(acc, 0.25)));
	root.style.setProperty('--accd', rgbHex(d));
	root.style.setProperty('--accdh', rgbHex(d.map(v => v * 0.86)));
	selBox.material.color.set(S.accent || '#f0642a');
}
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => { if (S.theme === 'system') applyTheme(); });
function buildSettings() {
	const pop = $('#setPop'); pop.textContent = '';
	pop.append(el('h3', null, 'Interface'));
	seg(pop, { label: 'Theme', tip: 'Light or dark panels. System follows your computer.', items: [['dark', 'Dark'], ['light', 'Light'], ['system', 'System']], get: () => S.theme || 'dark', set: v => { S.theme = v; applyTheme(); }, undo: false });
	const w = el('div', 'grp'); w.style.padding = '0'; w.style.gap = '6px';
	w.append(el('span', 'note', 'Accent colour'));
	const row = el('div', 'swrow');
	for (const c of ACCENTS) {
		const b = el('button'); b.type = 'button'; b.style.background = c; b.setAttribute('aria-label', 'Accent ' + c); b.setAttribute('aria-pressed', (S.accent || '#f0642a') === c);
		b.addEventListener('click', () => { S.accent = c; save(); applyTheme(); buildSettings(); });
		row.append(b);
	}
	w.append(row);
	pop.append(w);
	colorRow(pop, { label: 'Custom', tip: 'Pick any accent colour. Buttons get a darker shade so their text stays readable.', get: () => S.accent || '#f0642a', set: v => { S.accent = v; applyTheme(); }, undo: false });
	pop.append(btn('Reset to default', 'Dark theme with the orange accent', () => { S.theme = 'dark'; S.accent = '#f0642a'; save(); applyTheme(); buildSettings(); }, 'chip'));
}
{
	const b = $('#btnSettings'), pop = $('#setPop');
	b.addEventListener('click', ev => { ev.stopPropagation(); if (pop.hidden) buildSettings(); pop.hidden = !pop.hidden; b.setAttribute('aria-expanded', String(!pop.hidden)); });
	document.addEventListener('pointerdown', ev => { if (!b.parentElement.contains(ev.target)) { pop.hidden = true; b.setAttribute('aria-expanded', 'false'); } });
	pop.addEventListener('keydown', ev => { if (ev.key === 'Escape') { pop.hidden = true; b.focus(); } });
}

// ================================================================ viewport overlays

const OVERLAYS = [
	['box', 'Selection box', 'The orange box around the selected object'],
	['gizmo', 'Transform gizmo', 'The move, rotate and scale handles. Hidden also means they cannot be dragged.'],
	['lights', 'Light icons and cones', 'Spot light markers and their cones'],
	['frame', 'Camera frame', 'The dimmed area outside the shot and the size label'],
	['hud', 'Info labels', 'Render mode and lens info in the corner'],
	['toolbars', 'Viewport buttons', 'The buttons over the viewport, apart from this menu'],
	['cam2', 'Camera in second view', 'Outline of the render camera in the split view'],
	['path', 'Camera path', 'The animation path and its keys, shown in the split view'],
	['grid', 'Floor grid', 'Floor grid with 1 cm and 10 cm lines. Never rendered.'],
];
const P1 = 0.381966;
const GUIDES = [
	['none', 'Off'],
	['thirds', 'Rule of thirds', 'M33.33 0V100M66.67 0V100M0 33.33H100M0 66.67H100'],
	['center', 'Centre cross', 'M50 0V100M0 50H100'],
	['golden', 'Golden ratio', `M${P1 * 100} 0V100M${100 - P1 * 100} 0V100M0 ${P1 * 100}H100M0 ${100 - P1 * 100}H100`],
	['diagonal', 'Diagonals', 'M0 0L100 100M100 0L0 100'],
	['safe', 'Safe area 80 / 90%', 'M5 5H95V95H5ZM10 10H90V90H10Z'],
];
function paintGuides() {
	const g = GUIDES.find(x => x[0] === S.guide), svg = $('#guides');
	svg.innerHTML = g?.[2] ? `<path d="${g[2]}"/>` : '';
}
function ovOn(k) { return S.ovAll && S.ov[k] !== false; }
function paintOverlays() {
	wake();
	S.showLights = S.ov.lights;
	$('#passe').style.display = ovOn('frame') ? '' : 'none';
	$('#hud').style.display = ovOn('hud') ? '' : 'none';
	$('#viewbtns').style.visibility = ovOn('toolbars') ? '' : 'hidden';
	document.querySelectorAll('#lefttools > :not(.ovwrap)').forEach(n => { n.style.visibility = ovOn('toolbars') ? '' : 'hidden'; });
	$('#v2label') && ($('#v2label').style.display = ovOn('hud') ? '' : 'none');
	paintGuides();
	TCS.forEach(syncTC);
	const b = $('#ovBtn'); if (b) { b.setAttribute('aria-pressed', S.ovAll); }
	document.querySelectorAll('[data-ov]').forEach(i => { i.checked = !!S.ov[i.dataset.ov]; i.disabled = !S.ovAll; });
	const all = $('#ovAll'); if (all) all.checked = S.ovAll;
}
function overlayMenu() {
	const wrap = el('div', 'ovwrap');
	const b = el('button', 'ov icon'); b.id = 'ovBtn'; b.type = 'button'; b.innerHTML = TB.overlays; b.setAttribute('aria-label', 'Overlays'); b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false');
	b.dataset.tip = 'Show or hide the helpers drawn over the viewports. O hides or shows them all.';
	const pop = el('div', 'ovpop'); pop.hidden = true;
	const all = el('label', 'tog'); all.append(el('span', null, 'Show overlays (O)'));
	const ai = document.createElement('input'); ai.type = 'checkbox'; ai.id = 'ovAll'; ai.setAttribute('role', 'switch');
	ai.addEventListener('change', () => { S.ovAll = ai.checked; save(); paintOverlays(); });
	all.append(ai); pop.append(all, el('hr'));
	for (const [k, t, tip] of OVERLAYS) {
		const l = el('label', 'ovrow'); l.dataset.tip = tip;
		const i = document.createElement('input'); i.type = 'checkbox'; i.dataset.ov = k;
		i.addEventListener('change', () => { S.ov[k] = i.checked; save(); paintOverlays(); });
		l.append(i, el('span', null, t)); pop.append(l);
	}
	pop.append(el('hr'));
	selectRow(pop, { label: 'Guides', tip: 'Composition lines inside the shot. They are never rendered.', items: GUIDES.map(g => [g[0], g[1]]), get: () => S.guide || 'none', set: v => { S.guide = v; paintGuides(); }, undo: false });
	const close = () => { pop.hidden = true; b.setAttribute('aria-expanded', 'false'); };
	b.addEventListener('click', ev => { ev.stopPropagation(); pop.hidden = !pop.hidden; b.setAttribute('aria-expanded', String(!pop.hidden)); });
	document.addEventListener('pointerdown', ev => { if (!wrap.contains(ev.target)) close(); });
	pop.addEventListener('keydown', ev => { if (ev.key === 'Escape') { close(); b.focus(); } });
	wrap.append(b, pop);
	requestAnimationFrame(paintOverlays);
	return wrap;
}

// ================================================================ files & drag and drop

function pickFile(accept, cb, multiple) {
	const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = !!multiple;
	// kept in the page until a choice is made: the browser may clean up a loose input while its window is open
	document.querySelectorAll('input.picker').forEach(x => x.remove());
	i.className = 'picker'; i.hidden = true; document.body.append(i);
	i.addEventListener('change', () => { i.remove(); if (i.files.length) cb(multiple ? [...i.files] : i.files[0]); });
	i.addEventListener('cancel', () => i.remove());
	i.click();
}
function importDialog() { pickFile('.glb,.gltf,.obj,.mtl,.stl,.3mf,.bin,.png,.jpg,.jpeg,.webp', fs => importFiles(fs), true); }
// ---- drag a material (from the list or the catalog) onto a part, an object or the floor
const dropBox = new THREE.Box3Helper(new THREE.Box3(), 0x30a46c);
dropBox.material.depthTest = false; dropBox.material.transparent = true; dropBox.renderOrder = 8; dropBox.visible = false;
overlay.add(dropBox);
const isMatDrag = e => { const t = [...e.dataTransfer.types]; return t.includes('text/x-mat') || t.includes('text/x-cat'); };
function matFromDrop(e) {
	const id = e.dataTransfer.getData('text/x-mat');
	if (id && LIB.has(id)) return id;
	const ci = e.dataTransfer.getData('text/x-cat');
	if (ci !== '') { const c = CATALOG[+ci]; if (c) { const x = libByName(c.name) || libAdd(c.name, c.p); return x.id; } }
	return null;
}
function applyMatTo(mat, target, before) {
	if (target.kind === 'floor') { setFloorMat(mat); syncBackdrop(false); }
	else for (const m of target.meshes) assignMat(m, mat);
	markScene(); pushUndo('Apply material', before); buildMatCol(); buildProps(); buildOutliner(); autosave();
	didStep('material');
	toast(`${LIB.get(mat).name} applied to ${target.label}`);
}
function dropTarget(e, cv, cam) {
	const h = pickMesh(e, cv, cam);
	if (!h) return null;
	if (h.object.userData.backdrop) return { kind: 'floor', label: 'the floor' };
	const rec = recOf(h.object);
	if (e.shiftKey && rec) return { kind: 'object', meshes: meshesOf(rec.root), node: rec.root, label: rec.name };
	return { kind: 'mesh', meshes: [h.object], node: h.object, label: rec && meshesOf(rec.root).length > 1 ? h.object.name : (rec?.name || h.object.name) };
}
let dragPickT = 0;
stage.addEventListener('dragover', e => {
	e.preventDefault();
	e.dataTransfer.dropEffect = 'copy';
	if (!isMatDrag(e)) { stage.classList.add('drag'); return; }
	const now = performance.now(); if (now - dragPickT < 40) return; dragPickT = now;
	const cv = e.target === canvas2 ? canvas2 : canvas, cam = cv === canvas2 ? camera2 : camera;
	const t = dropTarget(e, cv, cam);
	const tip = $('#dropTip');
	if (t && t.node) { dropBox.box.setFromObject(t.node); dropBox.visible = true; } else dropBox.visible = false;
	tip.textContent = t ? `Apply to ${t.label}` + (t.kind === 'mesh' ? ' · Shift for the whole object' : '') : 'Drop on a part or the floor';
	const r = stage.getBoundingClientRect();
	tip.style.left = (e.clientX - r.left + 14) + 'px'; tip.style.top = (e.clientY - r.top + 14) + 'px'; tip.classList.add('on');
});
const endMatDrag = () => { dropBox.visible = false; $('#dropTip').classList.remove('on'); };
document.addEventListener('dragend', endMatDrag);
stage.addEventListener('dragleave', e => { if (e.target === stage || e.target.id === 'drop') stage.classList.remove('drag'); if (!stage.contains(e.relatedTarget)) endMatDrag(); });
stage.addEventListener('drop', e => {
	e.preventDefault(); stage.classList.remove('drag');
	if (isMatDrag(e)) {
		endMatDrag();
		const cv = e.target === canvas2 ? canvas2 : canvas, cam = cv === canvas2 ? camera2 : camera;
		const t = dropTarget(e, cv, cam);
		if (!t) return;
		const before = undoMark();
		const mat = matFromDrop(e);
		if (mat) applyMatTo(mat, t, before);
		return;
	}
	const fs = [...e.dataTransfer.files];
	if (!fs.length) return;
	const hdr = fs.find(f => /\.hdr$/i.test(f.name));
	if (hdr) { hdr.arrayBuffer().then(b => { envCache.own = hdrToTexture(b); return setHDRI('own'); }).then(() => toast(hdr.name + ' loaded')); return; }
	const sc = fs.find(f => /\.studio\.json$/i.test(f.name));
	if (sc) { sc.text().then(t => loadDescription(JSON.parse(t), true)); return; }
	importFiles(fs);
});

// ================================================================ saving images

let downloads = null;
(async () => { try { downloads = await window.claude?.use?.('downloads'); } catch (e) { downloads = null; } })();
// file types the Claude host will save; anything else (OpenEXR) goes in a .zip so it can still be saved
const SAVE_OK = /\.(gif|png|jpe?g|webp|mp4|webm|mov|txt|json|md|docx|pptx|epub|csv|ttf|html|svg|pdf|xlsx|zip|fig|ics|mp3|m4a|tiff?|otf|woff2|psd|ai|sketch|step|stp|stl)$/i;
async function saveBlob(blob, name) {
	if (downloads) {
		const wrap = async () => { blob = await zip([{ name, blob }]); name = name.replace(/\.[^.]+$/, '') + '.zip'; };
		if (!SAVE_OK.test(name)) await wrap();
		for (let tryN = 0; tryN < 2; tryN++) {
			try { await downloads.save({ filename: name, data: blob }); toast('Saved ' + name); return true; }
			catch (e) {
				const c = e?.code;
				if ((c === 'rejected_extension' || c === 'extension_not_enabled') && !/\.zip$/i.test(name)) { await wrap(); continue; }
				if (c === 'declined') { toast('Not saved'); return false; }
				if (c === 'rate_limited') { toast('Another save is still waiting for your answer'); return false; }
				if (c === 'host_unavailable') { toast('This app cannot save files. Open the studio in a browser on a computer to save.'); return false; }
				console.error(e); toast('Could not save the file: ' + (e?.message || c || 'unknown error')); return false;
			}
		}
		return false;
	}
	try {
		const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
		document.body.append(a); a.click(); a.remove();
		setTimeout(() => URL.revokeObjectURL(a.href), 10000);
		toast('Saved ' + name); return true;
	} catch (e) { toast('Saving is blocked here: right-click the preview to save'); return false; }
}
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };
$('#ptBtn').addEventListener('click', () => setPT(!S.pt));
$('#btnUndo').addEventListener('click', undoAny);
$('#btnAnim').addEventListener('click', () => setDock(!S.dock));
$('#btnRedo').addEventListener('click', redoAny);
$('#btnImport').addEventListener('click', importDialog);
$('#btnAssign').addEventListener('click', () => { if (LIB.get(S.editMat)) assignToSel(S.editMat); });
$('#btnNewMat').addEventListener('click', () => { const before = undoMark(); const e = libAdd('New material', { color: '#b0b3b8', roughness: 0.4 }); S.editMat = e.id; pushUndo('New material', before); buildMatCol(); renameMat(e); });
$('#btnCatalog').addEventListener('click', () => { catalogOpen = !catalogOpen; buildMatCol(); });
$('#matSearch').addEventListener('input', e => { matFilter = e.target.value.trim().toLowerCase(); buildMatCol(); });
// on narrow screens the materials lie over the panel, so touching the panel puts them away
$('#app>aside').addEventListener('pointerdown', () => { if (S.matCol && innerWidth <= 1000 && !tour.isOpen) { S.matCol = false; save(); paintMatCol(); } });
$('#btnMatCol').addEventListener('click', () => { S.matCol = !S.matCol; save(); paintMatCol(); });
stage.addEventListener('pointerdown', () => { if (S.matCol && innerWidth <= 1000) { S.matCol = false; paintMatCol(); } }, true);
function paintMatCol() { $('#app').classList.toggle('nomat', !S.matCol); $('#btnMatCol').setAttribute('aria-pressed', S.matCol); requestAnimationFrame(layout); }
$('#btnQuick').addEventListener('click', () => {
	present(false);
	const g = frameGeom(), W = canvas.width, H = canvas.height;
	const cw = Math.round(W * g.fw), ch = Math.round(H * g.fh);
	const c2 = document.createElement('canvas'); c2.width = cw; c2.height = ch;
	c2.getContext('2d').drawImage(canvas, Math.round((W - cw) / 2), Math.round((H - ch) / 2), cw, ch, 0, 0, cw, ch);
	c2.toBlob(b => b && saveBlob(b, `product-${stamp()}.png`), 'image/png');
});
const addSel = $('#addMenu');
addSel.addEventListener('change', () => {
	const v = addSel.value; addSel.value = '';
	if (!v) return;
	if (v === 'light') { addSpotLight(); return; }
	if (v === 'area') { addSpotLight('area'); return; }
	if (v === 'import') { importDialog(); return; }
	const before = undoMark();
	const rec = makePrim(v, S.editMat && LIB.get(S.editMat) ? S.editMat : undefined);
	placeBeside(rec.root);
	addRec(rec);
	select(rec.root);
	pushUndo('Add ' + rec.name.toLowerCase(), before);
});

// ================================================================ render dialog

const dlg = $('#dlg');
function previewImg() {
	return $('#preview');
}
// the finished image, with the one before it kept for comparing
let shot = null, shotBefore = null;
function showShot(blob, w, h) {
	const img = previewImg();
	if (shotBefore) URL.revokeObjectURL(shotBefore.url);
	shotBefore = shot; shot = { url: URL.createObjectURL(blob), w, h };
	img.src = shot.url; img.classList.add('on'); $('#cmp').classList.add('on');
	const can = shotBefore && Math.abs(shotBefore.w / shotBefore.h - w / h) < 0.01;
	$('#cmpBtn').hidden = !can; setCompare(false);
	if (can) $('#before').src = shotBefore.url;
}
function setCompare(on) {
	$('#cmp').classList.toggle('both', on); $('#cmpBtn').setAttribute('aria-pressed', on);
	if (on) { $('#cmpRange').value = 50; $('#cmp').style.setProperty('--x', '50%'); }
}
$('#cmpBtn').addEventListener('click', () => setCompare(!$('#cmp').classList.contains('both')));
$('#cmpRange').addEventListener('input', e => $('#cmp').style.setProperty('--x', e.target.value + '%'));
function hidePreview() { previewImg().classList.remove('on'); $('#cmp').classList.remove('on', 'both'); $('#cmpBtn').hidden = true; $('#pvVid')?.remove(); $('#sheet').textContent = ''; }
// the camera angles a batch can render: the shot as it is now, the standard angles and the stored views
function viewList() {
	return [{ id: 'now', name: 'Current view' },
		...[['hero', 'Hero'], ['profile', 'Profile'], ['front', 'Front'], ['top', 'Top'], ['low', 'Low angle'], ['detail', 'Detail']].map(([id, name]) => ({ id, name })),
		...S.views.map((v, i) => ({ id: 'v' + i, name: v.name, v }))];
}
function pickedViews() { const w = new Set(S.batch || ['now', 'hero', 'profile', 'front', 'top']); return viewList().filter(v => w.has(v.id)); }
function buildViewPicker() {
	const host = $('#rViews'); host.textContent = '';
	for (const v of viewList()) {
		const b = btn(v.name, v.v ? 'A view you stored under Camera' : v.id === 'now' ? 'The camera exactly where it is' : 'The whole scene framed from this angle', () => {
			const w = new Set(pickedViews().map(x => x.id)); if (w.has(v.id)) w.delete(v.id); else w.add(v.id);
			S.batch = [...w]; save(); b.setAttribute('aria-pressed', w.has(v.id)); viewNote();
		}, 'chip');
		b.setAttribute('aria-pressed', pickedViews().some(x => x.id === v.id)); host.append(b);
	}
	viewNote();
}
function viewNote() {
	const n = pickedViews().length;
	$('#rVNote').textContent = n ? `${n} image${n > 1 ? 's' : ''}, one after the other, saved together as one .zip. Views you store under Camera show up here too.` : 'Pick at least one angle.';
	if (!rendering && dlgMode === 'views') $('#rGo').disabled = !n;
}
let lastBlob = null, lastSave = null, cancelRender = false;
let dlgMode = 'still';
function setDlgMode(m) {
	dlgMode = m;
	dlg.dataset.mode = m;
	$('#rMode').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m));
	$('#dlgT').textContent = { still: 'Render image', anim: 'Render animation', views: 'Render several angles' }[m];
	const spp = $('#rSpp'); spp.textContent = '';
	const list = m === 'anim' ? [16, 32, 64, 128, 256, 512] : [128, 256, 512, 1024, 2048, 4096];
	for (const n of list) { const o = el('option', null, n + (m === 'anim' ? ' a frame' : '')); o.value = n; spp.append(o); }
	spp.value = String(m === 'anim' ? (S.anim.vspp || 64) : Math.max(128, Math.min(4096, S.spp * 4)));
	if (!spp.value) spp.value = m === 'anim' ? '64' : '512';
	$('#rSave').textContent = { still: 'Save image', anim: 'Save video', views: 'Save images' }[m];
	animNote();
	$('#rGo').disabled = m === 'anim' && S.anim.keys.length < 2;
	if (m === 'views') buildViewPicker();
}
function animNote() {
	const A = S.anim, N = Math.round(A.dur * A.fps);
	$('#rANote').textContent = A.keys.length < 2
		? 'Add at least two camera keys under Camera, Camera animation, or pick a ready-made move there.'
		: `${N} frames: ${A.dur.toFixed(1)} s at ${A.fps} fps, each path traced with the samples above. 64 samples with denoising gives a calm video. Long videos can take hours; you can stop at any time and keep the frames done so far.`;
	if ($('#rVFmt').value === 'mp4' && typeof VideoEncoder === 'undefined') $('#rANote').textContent += ' This browser cannot encode MP4, so frames are saved as images.';
}
function openDlg(mode) {
	if (typeof mode !== 'string') mode = dlgMode;
	const sel2 = $('#rSize'); sel2.textContent = '';
	const [ow, oh] = outSize();
	[[1, 'output size'], [0.5, 'half size, quick test'], [2, 'double size']].forEach(([k, t], i) => {
		const w = Math.round(ow * k), h = Math.round(oh * k);
		const o = el('option', null, `${w} × ${h} (${t})`); o.value = w + 'x' + h; if (i === 0) o.selected = true; sel2.append(o);
	});
	$('#rVFmt').value = S.anim.vfmt || 'mp4';
	$('#rDnRow').style.display = DN.ok && S.denoise ? '' : 'none';
	$('#rStat').textContent = 'Ready'; $('#rBar').style.width = '0';
	$('#rFmt').value = S.rFmt || 'png16'; $('#rLin').value = S.rLin || 'graded';
	const ph = $('#rPasses'); ph.textContent = '';
	const sel3 = new Set(S.passes || []);
	for (const [id, name, tip] of PASSES) {
		if ((id === 'denoised') && !(DN.ok && S.denoise)) continue;
		const l = el('label', 'ovrow'); l.dataset.tip = tip;
		const i = document.createElement('input'); i.type = 'checkbox'; i.dataset.pass = id; i.checked = sel3.has(id);
		i.addEventListener('change', () => { S.passes = [...ph.querySelectorAll('input:checked')].map(x => x.dataset.pass); save(); passNote(); });
		l.append(i, el('span', null, name)); ph.append(l);
	}
	passNote();
	hidePreview(); $('#rSave').disabled = true; $('#rGo').disabled = false; $('#rGo').textContent = 'Start render';
	setDlgMode(mode); linNote();
	dlg.classList.add('on');
	$('#rGo').focus();
}
$('#btnRender').addEventListener('click', openDlg);
dlg.addEventListener('keydown', e => {
	if (e.key !== 'Tab') return;
	const f = [...dlg.querySelectorAll('button:not([disabled]),select,input,[tabindex="0"]')].filter(x => x.offsetParent);
	if (!f.length) return;
	const first = f[0], last = f[f.length - 1];
	if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
	else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
function closeDlg() { dlg.classList.remove('on'); $('#btnRender').focus(); }
$('#rClose').addEventListener('click', () => { if (rendering) { cancelRender = true; return; } closeDlg(); });
function passNote() {
	const n = (S.passes || []).length;
	$('#rPassSum').textContent = n ? `Extra passes (${n}) · saved together as one .zip` : 'Extra passes';
}
function linNote() {
	const f = $('#rFmt').value, on = dlgMode !== 'anim' && (f === 'exr' || f === 'tif'), k = $('#rLin').value;
	$('#rLinRow').style.display = on ? '' : 'none'; $('#rLinNote').style.display = on ? '' : 'none';
	$('#rLinNote').textContent = { graded: 'Everything on the Look tab is in the file, and light above white is kept, so you can still pull highlights down in Photoshop. It looks more contrasty than the viewport until you tone map it.',
		screenlin: 'Opens in Photoshop looking like the viewport. Light above white is already compressed by the view transform.',
		raw: 'The render before the Look tab, exposure and view transform.' }[k];
}
$('#rFmt').addEventListener('change', () => { S.rFmt = $('#rFmt').value; save(); linNote(); });
$('#rLin').addEventListener('change', () => { S.rLin = $('#rLin').value; save(); linNote(); });
$('#rVFmt').addEventListener('change', () => { S.anim.vfmt = $('#rVFmt').value; save(); animNote(); });
$('#rSpp').addEventListener('change', () => { if (dlgMode === 'anim') { S.anim.vspp = +$('#rSpp').value; save(); } });
$('#rMode').addEventListener('click', e => { const b = e.target.closest('button'); if (b && !rendering) { setDlgMode(b.dataset.m); linNote(); } });
$('#rSave').addEventListener('click', () => { if (lastSave) saveBlob(lastSave.blob, lastSave.name); });
$('#rGo').addEventListener('click', async () => {
	if (rendering) { cancelRender = true; return; }
	const [w, h] = $('#rSize').value.split('x').map(Number);
	const spp = +$('#rSpp').value;
	$('#rGo').textContent = 'Stop';
	$('#rClose').textContent = 'Cancel';
	hidePreview();
	$('#rStat').textContent = 'Starting'; $('#rBar').style.width = '0';
	$('#rMode').querySelectorAll('button').forEach(b => { b.disabled = true; });
	try {
		if (dlgMode === 'anim') {
			const out = await renderAnim(w, h, spp, $('#rVFmt').value);
			lastSave = out; lastBlob = null;
			if (out?.video) {
				hidePreview();
				const v = document.createElement('video'); v.id = 'pvVid'; v.controls = true; v.loop = true; v.muted = true; v.autoplay = true; v.playsInline = true;
				v.src = URL.createObjectURL(out.blob); $('#pvHost').append(v);
			}
			$('#rSave').disabled = !out;
		} else if (dlgMode === 'views') {
			lastSave = await renderViews(w, h, spp, $('#rFmt').value, pickedViews()); lastBlob = null;
			$('#rSave').disabled = !lastSave;
		} else {
		const res = await renderStill(w, h, spp, $('#rFmt').value, S.passes || []);
		lastBlob = res?.preview || null; lastSave = res?.save || null;
		if (lastBlob && !cancelRender) didStep('render');
		if (lastBlob) {
			showShot(lastBlob, w, h);
			$('#rSave').disabled = false;
		}
		}
	} catch (e) { console.error(e); $('#rStat').textContent = 'Render failed: ' + e.message; }
	$('#rMode').querySelectorAll('button').forEach(b => { b.disabled = false; });
	$('#rGo').textContent = 'Render again'; $('#rClose').textContent = 'Close';
});

// ----- final renders share these steps: set up full-size buffers, aim, accumulate samples, denoise and compose, restore
let awake = null;
async function finalBegin(w, h) {
	if (!ptReady) await rebuildPT();
	const maxTex = glc.getParameter(glc.MAX_TEXTURE_SIZE), maxRB = glc.getParameter(glc.MAX_RENDERBUFFER_SIZE), maxVP = glc.getParameter(glc.MAX_VIEWPORT_DIMS);
	const lim = Math.min(maxTex, maxRB, maxVP[0], maxVP[1]);
	if (w > lim || h > lim) throw new Error(`this graphics card handles at most ${lim} px per side`);
	rendering = true; cancelRender = false; resetTiles();
	try { navigator.wakeLock?.request('screen').then(l => { if (rendering) awake = l; else l.release(); }).catch(() => {}); } catch (e) { /* not allowed here */ }
	TCS.forEach(t => { t.getHelper().visible = false; });
	const st = { delay: pt.renderDelay, min: pt.minSamples, scale: pt.renderScale, tiles: pt.tiles.clone(), enable: pt.enablePathTracing, aspect: camera.aspect };
	renderer.setPixelRatio(1);
	renderer.setSize(w, h, false);
	// the live-preview buffers are not needed for a final render; AO is smooth, so half size is enough
	if (gtao) gtao.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
	renderer.toneMapping = TONES[S.tone]; renderer.toneMappingExposure = 2 ** S.ev;
	const t = clamp(Math.ceil(Math.sqrt(w * h / 400000)), 1, 24);
	pt.tiles.set(t, t);
	pt.renderDelay = 0; pt.minSamples = 0; pt.renderScale = 1;
	pt.enablePathTracing = true; pt.pausePathTracing = false;
	return st;
}
function finalCamera(w, h) {
	const fg = frameGeom();
	camera.aspect = w / h; camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(fg.th)); camera.updateProjectionMatrix(); setAperture();
	pt.updateCamera();
	DN.valid = false;
}
// larger tiles and a longer queue than the live view: nothing else needs the graphics card now
const FINAL_TILE = 60, FINAL_AHEAD = 150;
async function finalSamples(spp, report, ahead = FINAL_AHEAD) {
	let tf = performance.now();
	while (pt.samples < spp && !cancelRender) {
		gqPoll(); adaptTiles(FINAL_TILE);
		while (gqRoom(ahead) && pt.samples < spp) {
			const before = pt.samples, t = pt.tiles.x;
			pt.renderSample();
			if (pt.samples === before) break;      // shaders are still compiling
			gqPush(t);
			if (pt.samples === Math.floor(pt.samples) && TILE.n >= Math.max(4, t * t)) break;     // a good moment to change the tile size
		}
		if (performance.now() - tf > 150) { tf = performance.now(); report(pt.samples); }
		await tick();
	}
	await gpuIdle(); gqPoll();
}
async function finalCompose(useDn) {
	let note = '';
	if (useDn && S.denoise && DN.ok) {
		try { if (await denoise(true)) note = `, denoised in ${(DN.ms / 1000).toFixed(1)} s at ${Math.round(S.dnMix * 100)}%`; }
		catch (e) { console.error(e); note = ', denoiser failed'; }
	}
	aoDirty = true; ptAO = null;
	ptFade = 1;
	const wasDn = DN.show; DN.show = true;
	if (ptReady) {
		renderer.setRenderTarget(null); renderer.setClearColor(0, 0); renderer.clear();
		if (S.aoOn && S.aoPT) ptAO = renderAO();
		compose(pt.target.texture, S.denoise && DN.valid ? dnTex : null, S.aoOn && S.aoPT ? ptAO : null, S.aoPTStr, 1, true);
	}
	DN.show = wasDn;
	return note;
}
function finalEnd(st) {
	pt.renderDelay = st.delay; pt.minSamples = st.min; pt.renderScale = st.scale;
	pt.tiles.copy(st.tiles); pt.enablePathTracing = st.enable;
	camera.aspect = st.aspect;
	rendering = false; resetTiles(); awake?.release?.().catch?.(() => {}); awake = null;
	DN.valid = false; aoDirty = true;
	freeAux();
	layout();
}
const fmtSecs = s => s < 90 ? `${Math.round(s)} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`;

function mixDenoised(n) {
	if (!(S.denoise && DN.valid)) return n;
	const d = dnTex.image.data, m = S.dnMix, o = new Float32Array(n.length);
	for (let i = 0; i < n.length; i++) o[i] = n[i] + (d[i] - n[i]) * m;
	return o;
}
// the finished picture in the chosen file format
async function beautyFile(fmt, w, h, preview, getNoisy, name = 'beauty') {
	const pw = pt.target.width, ph = pt.target.height;
	if (fmt === 'png16') return { name: name + '.png', blob: await png16(await composeFloat(w, h), w, h, S.bg === 'transparent') };
	if (fmt === 'exr' || fmt === 'tif') {
		const kind = S.rLin || 'graded', raw = kind === 'raw';
		const px = raw ? mixDenoised(await getNoisy()) : await composeFloat(w, h, kind), fw = raw ? pw : w, fh = raw ? ph : h;
		const n = name + { graded: '-look-linear', screenlin: '-screen-linear', raw: '-linear' }[kind];
		return fmt === 'exr' ? { name: n + '.exr', blob: await exr(px, fw, fh) } : { name: n + '.tif', blob: tiff32(px, fw, fh) };
	}
	return { name: name + '.' + fmt, blob: preview };
}
// several camera angles in one go, for a full set of product pictures
async function renderViews(w, h, spp, fmt, list) {
	const keep = { pos: camera.position.clone(), target: controls.target.clone(), focal: S.focal };
	const poses = list.map(v => v.id === 'now' ? keep : v.v ? { pos: new THREE.Vector3(...v.v.pos), target: new THREE.Vector3(...v.v.target), focal: v.v.focal } : { ...viewPose(v.id, false), focal: keep.focal });
	const useDn = S.denoise && DN.ok && $('#rDn').checked, base = `product-${stamp()}`, files = [], used = new Set();
	const st = await finalBegin(w, h), t0 = performance.now(), N = list.length;
	try {
		for (let i = 0; i < N && !cancelRender; i++) {
			const p = poses[i];
			camera.position.copy(p.pos); controls.target.copy(p.target); S.focal = p.focal; controls.update(); syncCamera();
			finalCamera(w, h);
			await finalSamples(spp, s => {
				const f = i + s / spp, el2 = (performance.now() - t0) / 1000, eta = f > 0.05 ? el2 / f * (N - f) : 0;
				$('#rBar').style.width = (f / N * 100).toFixed(1) + '%';
				$('#rStat').textContent = pt.isCompiling ? 'Compiling shaders' : `${list[i].name}, ${i + 1} of ${N} · ${Math.floor(s)} / ${spp} samples · ${fmtSecs(el2)} · about ${fmtSecs(eta)} left`;
			});
			if (cancelRender) break;
			await finalCompose(useDn);
			const preview = await new Promise(r => canvas.toBlob(r, fmt === 'jpg' ? 'image/jpeg' : 'image/png', 0.95));
			let name = list[i].name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'view';
			while (used.has(name)) name += '-2'; used.add(name);
			files.push(await beautyFile(fmt, w, h, preview, () => readFloat(pt.target, pt.target.width, pt.target.height), name));
			const fig = el('figure'), im = el('img'); im.alt = list[i].name; im.src = URL.createObjectURL(preview); im.onload = () => URL.revokeObjectURL(im.src);
			fig.append(im, el('figcaption', null, list[i].name)); $('#sheet').append(fig);
		}
	} finally {
		finalEnd(st);
		camera.position.copy(keep.pos); controls.target.copy(keep.target); S.focal = keep.focal; controls.update(); syncCamera();
	}
	$('#rStat').textContent = `${cancelRender ? 'Stopped after' : 'Done:'} ${files.length} of ${N} images, ${w} × ${h}, ${spp} samples each, ${fmtSecs((performance.now() - t0) / 1000)}`;
	$('#rBar').style.width = '100%';
	return files.length ? { blob: await zip(files.map(f => ({ name: base + '/' + f.name, blob: f.blob }))), name: base + '-angles.zip' } : null;
}

// Speed test: the same scene drawn in three ways, compared with the most this graphics card can do with a long queue
async function speedTest(say) {
	const secs = 3000, wait = ms => new Promise(r => setTimeout(r, ms)), res = {}, was = S.pt;
	const measure = async (run, px) => { await gpuIdle(); const a = pt.samples, t = performance.now(); await run(); await gpuIdle(); return (pt.samples - a) * px / (performance.now() - t) / 1000; };
	const queued = ahead => async () => { cancelRender = false; const id = setTimeout(() => { cancelRender = true; }, secs); await finalSamples(1e9, () => {}, ahead); clearTimeout(id); };
	const single = async () => { const t = performance.now(); while (performance.now() - t < secs) { pt.renderSample(); const f = fence(); while (!fenceDone(f)) await wait(2); glc.deleteSync(f); } };
	const W = 1280, H = 720;
	const st = await finalBegin(W, H);
	try {
		finalCamera(W, H);
		say('Preparing'); await queued(FINAL_AHEAD)();
		say('Measuring the most your card can do'); res.max = await measure(queued(400), W * H);
		say('Measuring final renders'); res.final = await measure(queued(FINAL_AHEAD), W * H);
		say('Measuring one tile at a time'); res.single = await measure(single, W * H);
	} finally { finalEnd(st); cancelRender = false; }
	say('Measuring the live view');
	BENCH = true; S.pt = true;
	try {
		pt.updateCamera(); wakeUntil = 0;
		const t0 = performance.now(); while ((ptStale() || pt.samples < 2) && performance.now() - t0 < 15000) await wait(100);
		await wait(1200);
		const a = pt.samples, t = performance.now(); await wait(secs);
		res.live = (pt.samples - a) * pt.target.width * pt.target.height / (performance.now() - t) / 1000;
	} finally { BENCH = false; S.pt = was; pt.updateCamera(); wake(500); }
	return res;
}
const speed = (() => {
	const M = modal('speedtest', 'Speed test'), head = el('div', 'dlghead'), body = el('div', 'grp'); let busy = false, text = '';
	const go = btn('Run again', 'Measure once more', () => run(), 'btn'), copy = btn('Copy result', 'Copy the numbers as text', async () => { try { await navigator.clipboard.writeText(text); toast('Result copied'); } catch (e) { toast('Copying is not allowed here'); } }, 'btn');
	const x = btn('Close', '', () => { if (!busy) M.close(); }, 'btn');
	head.append(el('h2', null, 'Speed test')); const acts = el('div', 'acts'); acts.style.cssText = 'display:flex;gap:8px;justify-content:flex-end'; acts.append(copy, go, x); M.box.style.cssText = 'display:block;padding:20px;overflow-y:auto'; body.style.margin = '14px 0'; M.box.append(head, body, acts);
	M.back.addEventListener('pointerdown', e => { if (busy) e.stopImmediatePropagation(); }, true);
	M.back.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape' && !busy) M.close(); });
	async function run() {
		if (busy || rendering || !ptReady) { if (!busy) toast('Wait until the current work is finished'); return; }
		busy = true; for (const b of [go, copy, x]) b.disabled = true;
		const say = t => { body.textContent = ''; const n = el('p', 'note', t + '…'); n.setAttribute('role', 'status'); body.append(n); };
		M.open();
		try {
			const r = await speedTest(say), top = Math.max(r.max, r.final, r.live, r.single, 1e-9), f = v => `${v >= 10 ? v.toFixed(0) : v.toFixed(2)} million paths/s · ${Math.round(v / top * 100)}%`;
			const rows = [['Graphics card', DEVICE.gpu || 'not reported'], ['Most it can do', f(r.max)], ['Final render', f(r.final)], ['Live view', f(r.live)], ['One tile at a time', f(r.single)]];
			text = rows.map(q => q.join(': ')).join('\n');
			body.textContent = '';
			for (const [k, v] of rows) { const d = el('div', 'crow'); d.append(el('span', null, k), el('span', null, v)); body.append(d); }
			if (DEVICE.kind === 'integrated') body.append(el('p', 'note', 'If this computer also has a separate graphics card, the browser is not using it. In Windows: Settings, System, Display, Graphics, choose the browser and set High performance.'));
			body.append(el('p', 'note', `The live view stops at ${S.spp} samples, and the card rests after that. Raise Max samples in the Render tab to let it go on.`));
		} catch (e) { console.error(e); body.textContent = ''; body.append(el('p', 'note', 'The test failed: ' + (e.message || e))); }
		busy = false; for (const b of [go, copy, x]) b.disabled = false; x.focus();
	}
	return { run };
})();

async function renderStill(w, h, spp, fmt, passes = []) {
	const st = await finalBegin(w, h);
	finalCamera(w, h);
	const t0 = performance.now();
	await finalSamples(spp, s => {
		const el2 = (performance.now() - t0) / 1000, eta = s > 1 ? el2 / s * (spp - s) : 0;
		$('#rBar').style.width = (s / spp * 100).toFixed(1) + '%';
		$('#rStat').textContent = pt.isCompiling ? 'Compiling shaders' : `${Math.floor(s)} / ${spp} samples · ${el2.toFixed(0)} s · about ${eta.toFixed(0)} s left · ${pt.tiles.x * pt.tiles.y} tiles`;
	});
	const useDn = S.denoise && DN.ok && $('#rDn').checked;
	if (useDn) { $('#rStat').textContent = 'Denoising with Open Image Denoise (large network)'; await nextFrame(); }
	const dnNote = await finalCompose(useDn);
	const preview = await new Promise(r => canvas.toBlob(r, fmt === 'jpg' ? 'image/jpeg' : 'image/png', 0.95));
	const files = [];
	const base = `product-${stamp()}`;
	try {
		$('#rStat').textContent = 'Writing files';
		await nextFrame();
		let noisy = null;
		const getNoisy = async () => noisy || (noisy = await readFloat(pt.target, pt.target.width, pt.target.height));
		const linear = async () => mixDenoised(await getNoisy());
		const pw = pt.target.width, ph = pt.target.height;
		files.push(await beautyFile(fmt, w, h, preview, getNoisy));
		const want = new Set(passes);
		if (want.has('linear') && fmt !== 'exr' && fmt !== 'tif') files.push({ name: 'linear.exr', blob: await exr(await linear(), pw, ph) });
		if (want.has('noisy')) files.push({ name: 'noisy.exr', blob: await exr(await getNoisy(), pw, ph) });
		if (want.has('denoised') && DN.valid) files.push({ name: 'denoised.exr', blob: await exr(Float32Array.from(dnTex.image.data), pw, ph) });
		if (want.has('albedo')) files.push({ name: 'albedo.png', blob: await png8(toSRGB8(await renderAux('albedo', w, h, 16)), w, h, true) });
		if (want.has('normal')) files.push({ name: 'normal.png', blob: await png8(await renderAux('normal', w, h, 16), w, h, true) });
		if (want.has('depth')) files.push({ name: 'depth.exr', blob: await exr(await renderDepth(w, h), w, h) });
		if (want.has('ao')) files.push({ name: 'ao.png', blob: await png8(await renderAOPass(w, h), w, h, true) });
		for (const k of ['mask', 'objectid', 'matid']) if (want.has(k)) files.push({ name: k + '.png', blob: await png8(await renderIdPass(k, w, h), w, h, true) });
		freeAux();
	} catch (e) { console.error(e); toast('A pass could not be written: ' + e.message); }
	const save = files.length > 1 ? { blob: await zip(files.map(f => ({ name: base + '/' + f.name, blob: f.blob }))), name: base + '.zip' }
		: { blob: files[0]?.blob || preview, name: base + '.' + (fmt === 'png16' ? 'png' : fmt) };
	const secs = ((performance.now() - t0) / 1000).toFixed(1);
	$('#rStat').textContent = `${cancelRender ? 'Stopped at' : 'Done:'} ${Math.floor(pt.samples)} samples, ${w} × ${h}, ${secs} s${dnNote}`;
	$('#rBar').style.width = '100%';
	finalEnd(st);
	return { preview, save };
}

// Path traces every frame of the camera move. MP4 frames go straight to the encoder, so memory stays flat however long the video is.
async function renderAnim(w, h, spp, fmt) {
	const A = S.anim;
	if (A.keys.length < 2) throw new Error('add at least two camera keys under Camera, Camera animation');
	w -= w % 2; h -= h % 2;
	const N = Math.max(1, Math.round(A.dur * A.fps));
	const base = `product-${stamp()}`;
	let writer = null;
	const frames = [];
	if (fmt === 'mp4') {
		$('#rStat').textContent = 'Starting the video encoder';
		try { writer = await videoWriter(w, h, A.fps); } catch (e) { console.error(e); }
		if (!writer) { toast('This browser cannot encode video, so the frames are saved as PNG images in a .zip'); fmt = 'png'; }
	}
	setPlay(false);
	const keep = { pos: camera.position.clone(), target: controls.target.clone(), focal: S.focal };
	const st = await finalBegin(w, h);
	let dnOn = S.denoise && DN.ok && $('#rDn').checked;
	const t0 = performance.now();
	let done = 0, last = 0;
	const report = (i, s) => {
		const now = performance.now(); if (now - last < 150) return; last = now;
		const f = i + s / spp, el2 = (now - t0) / 1000, eta = f > 0.05 ? el2 / f * (N - f) : 0;
		$('#rBar').style.width = (f / N * 100).toFixed(1) + '%';
		$('#rStat').textContent = pt.isCompiling ? 'Compiling shaders' : `Frame ${i + 1} of ${N} · ${Math.floor(s)} / ${spp} samples · ${fmtSecs(el2)} · about ${fmtSecs(eta)} left`;
	};
	try {
		for (let i = 0; i < N && !cancelRender; i++) {
			poseAt(i / A.fps);
			finalCamera(w, h);
			await finalSamples(spp, s => report(i, s));
			if (cancelRender) break;
			compMat.uniforms.uSeed.value = (i * 0.618034) % 1 * 97;   // grain moves from frame to frame, like film
			if ((await finalCompose(dnOn)).includes('failed')) { dnOn = false; toast('The denoiser failed, so the remaining frames are not denoised'); }
			if (writer) await writer.add(canvas, i);
			else frames.push({ name: `frame_${String(i + 1).padStart(4, '0')}.${fmt}`, blob: await new Promise(r => canvas.toBlob(r, fmt === 'jpg' ? 'image/jpeg' : 'image/png', 0.92)) });
			if (i % 12 === 0 || i === N - 1) {
				const b = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.8));
				const img = previewImg(); if (img.src && img.src !== shot?.url) URL.revokeObjectURL(img.src); img.src = URL.createObjectURL(b); img.classList.add('on'); $('#cmp').classList.add('on');
			}
			done = i + 1;
		}
	} finally {
		compMat.uniforms.uSeed.value = 0;
		finalEnd(st);
		camera.position.copy(keep.pos); controls.target.copy(keep.target); S.focal = keep.focal; controls.update(); syncCamera();
	}
	let out = null;
	if (done) {
		$('#rStat').textContent = 'Finishing the file';
		await nextFrame();
		if (writer) out = { blob: await writer.finish(), name: base + '.mp4', video: true };
		else out = { blob: await zip(frames.map(f => ({ name: base + '/' + f.name, blob: f.blob }))), name: base + '.zip' };
	} else writer?.abort();
	const secs = (performance.now() - t0) / 1000;
	$('#rStat').textContent = `${cancelRender ? 'Stopped after' : 'Done:'} ${done} of ${N} frames, ${w} × ${h} at ${A.fps} fps, ${spp} samples a frame, ${fmtSecs(secs)}${writer ? ` · ${writer.codec} in MP4` : ''}${out ? ` · ${(out.blob.size / 1048576).toFixed(1)} MB` : ''}`;
	$('#rBar').style.width = '100%';
	return out;
}

// ================================================================ search and shortcuts

function harvestSettings() {
	// every setting on every tab: build the tabs that are not showing, then read the names from them
	const out = [];
	const T = { light: buildLightUI, cam: buildCamUI, look: buildLookUI, out: buildOutUI };
	for (const [t, build] of Object.entries(T)) if (t !== S.tab) build();
	for (const [t, name] of [['light', 'Light'], ['cam', 'Camera'], ['look', 'Look'], ['out', 'Render']]) {
		$('#p-' + t).querySelectorAll('details').forEach(d => {
			const sec = d.querySelector('summary').textContent;
			out.push({ t, text: sec, group: name });
			d.querySelectorAll('.row > label, .crow > label, .tog > span').forEach(l => out.push({ t, text: l.textContent, sec, group: `${name} · ${sec}` }));
		});
	}
	return out;
}
function gotoSetting(s) {
	selectTab(tabs.find(x => x.dataset.t === s.t));
	const pane = $('#p-' + s.t);
	const d = [...pane.querySelectorAll('details')].find(x => x.querySelector('summary').textContent === (s.sec || s.text)); if (!d) return;
	d.open = true;
	const l = s.sec ? [...d.querySelectorAll('.row > label, .crow > label, .tog > span')].find(x => x.textContent === s.text) : d.querySelector('summary');
	const row = s.sec ? l?.parentElement : l; if (!row) return;
	row.scrollIntoView({ block: 'center' });
	(row.querySelector('input,select') || row).focus({ preventScroll: true });
	row.classList.add('found'); setTimeout(() => row.classList.remove('found'), 1600);
}
function paletteEntries() {
	const E = [], add = (name, group, run, o = {}) => E.push({ key: group + '/' + name, name, group, run, ...o });
	const top = { top: true };
	add('Render image', 'Render', () => openDlg('still'), { keys: 'F12', ...top });
	add('Speed test', 'Help', () => speed.run());
	add('Start screen', 'Help', () => startScreen.open());
	add('Take the tour', 'Help', () => tour.open());
	add('Show the first-picture checklist', 'Help', () => { S.intro.hidden = false; save(); checklist.paint(); openTab('scene'); });
	add('Render several angles', 'Render', () => openDlg('views'), top);
	add('Render animation', 'Render', () => openDlg('anim'), top);
	add('Save view', 'Render', () => $('#btnQuick').click());
	add(S.pt ? 'Pause path tracing' : 'Resume path tracing', 'Viewport', () => setPT(!S.pt), { keys: 'P', ...top });
	add('Import model', 'Scene', importDialog, top);
	add('Save scene', 'Scene', saveScene, { keys: 'Ctrl+S' });
	add('Open scene', 'Scene', openScene, { keys: 'Ctrl+O' });
	add('Split view', 'Viewport', () => setSplit(!S.split), { keys: 'V', ...top });
	add('Animation timeline', 'Viewport', () => setDock(!S.dock), top);
	add('Show or hide overlays', 'Viewport', () => { S.ovAll = !S.ovAll; save(); paintOverlays(); }, { keys: 'O' });
	add('Materials column', 'Viewport', () => $('#btnMatCol').click());
	for (const [k, n] of GUIDES) if (k !== 'none') add(`Guides: ${n.toLowerCase()}`, 'Viewport', () => { S.guide = S.guide === k ? 'none' : k; save(); paintGuides(); const s = $('#ovBtn')?.parentElement.querySelector('select'); if (s) s.value = S.guide; });
	add('Light or dark theme', 'Interface', () => { S.theme = document.documentElement.classList.contains('light') ? 'dark' : 'light'; save(); applyTheme(); });
	add('Keyboard shortcuts', 'Interface', () => shortcuts.open(), { keys: '?', ...top });
	if (sel?.node) {
		add('Drop to floor', 'Selection', () => { const n = sel.node, b = undoMark(); dropToFloor(n); afterTransform(); refreshTransformFields(); pushUndo('Drop to floor', b); });
		add('Duplicate', 'Selection', duplicateSel, { keys: 'Ctrl+D' });
		add('Delete', 'Selection', () => deleteNode(sel.node), { keys: 'Del' });
	}
	['hero', 'profile', 'front', 'top', 'low', 'detail'].forEach((k, i) => add('View: ' + (k === 'low' ? 'low angle' : k), 'Camera', () => frameView(k), { keys: String(i + 1) }));
	S.views.forEach(v => add('View: ' + v.name, 'Stored view', () => { S.focal = v.focal; flyTo(new THREE.Vector3(...v.pos), new THREE.Vector3(...v.target)); }));
	for (const p of STUDIOS) add(p.name, 'Studio preset', () => applyStudio(p));
	for (const [i, p] of LOOK_PRESETS.entries()) add(p[1], 'Look preset', () => { selectTab(tabs.find(x => x.dataset.t === 'look')); $('#p-look .lookgrid').children[i].click(); });
	for (const [k, t] of PRIMS) add('Add ' + t.toLowerCase(), 'Object', () => { $('#addMenu').value = k; $('#addMenu').dispatchEvent(new Event('change')); });
	add('Add softbox', 'Light', () => addSpotLight('area')); add('Add spot light', 'Light', () => addSpotLight());
	for (const x of AMBIENCE) if (!ambRec(x.id)) add('Add ' + x.name.toLowerCase(), 'Prop', async () => {
		const before = undoMark(); toast('Loading ' + x.name.toLowerCase());
		try { const rec = await addAmbience(x.id); pushUndo('Add prop', before); select(rec.root); if (S.tab === 'scene') buildAmbUI(); } catch (e) { console.error(e); toast('Could not load ' + x.name); }
	});
	for (const r of OBJS) add(r.name, 'Select object', () => select(r.root), { key: 'obj' + r.id });
	for (const e of libList()) add(e.name, sel ? 'Material · apply to selection' : 'Material · edit', () => { S.editMat = e.id; if (sel) assignToSel(e.id); else { buildMatCol(); } }, { swatch: swatch(e.p, e), key: 'mat' + e.id });
	for (const c of CATALOG) add(c.name, 'Catalog · ' + c.group, () => { const before = undoMark(), e = libAdd(c.name, c.p); S.editMat = e.id; pushUndo('Add material', before); if (sel) assignToSel(e.id); else { buildMatCol(); toast(e.name + ' added'); } }, { swatch: swatch(c.p), key: 'cat' + c.name });
	for (const s of harvestSettings()) add(s.text, s.sec ? s.group : s.group + ' tab', () => gotoSetting(s));
	return E;
}
const palette = makePalette(paletteEntries, () => S.recent || [], k => { S.recent = [k, ...(S.recent || []).filter(x => x !== k)].slice(0, 5); save(); });
const shortcuts = makeShortcuts([
	['Find and undo', [['Ctrl+K', 'Search tools, settings, materials and props'], ['?', 'This list'], ['Ctrl+Z', 'Undo'], ['Ctrl+Shift+Z', 'Redo'], ['Ctrl+S', 'Save the scene'], ['Ctrl+O', 'Open a scene']]],
	['Objects', [['G', 'Move'], ['R', 'Rotate'], ['S', 'Scale'], ['F', 'Frame the selection'], ['Shift+D', 'Duplicate'], ['H', 'Hide or show'], ['Alt+H', 'Show everything'], ['Delete', 'Remove'], ['Esc', 'Deselect']]],
	['Camera', [['1–6', 'Hero, profile, front, top, low, detail'], ['Home', 'Frame the whole scene'], ['T', 'Turntable'], ['I', 'Add a camera key'], ['Space', 'Play the animation']]],
	['View and render', [['F12', 'Render'], ['P', 'Pause or resume path tracing'], ['V', 'Split view'], ['O', 'Overlays'], ['L', 'Hold to see it without the look'], ['D', 'Hold to see it before denoising']]],
]);
$('#btnSearch').addEventListener('click', () => palette.open());
$('#btnKeys').addEventListener('click', () => shortcuts.open());

// ---- help for new users
const openTab = k => selectTab(tabs.find(x => x.dataset.t === k));
const showMaterials = on => { if (S.matCol !== on) { S.matCol = on; paintMatCol(); layout(); } };
const TIPS = makeTips({
	select: ['#lefttools .ovgrp', 'Something is selected. Drag its coloured handles to move it, or press G to move, R to rotate and S to scale.'],
	look: ['#t-look', 'Hold L while the pointer is over the picture to compare with and without the look.'],
	split: ['#lefttools .ovgrp:last-child', 'You now have two views. The new one is free to look around in while the other stays the camera. Drag the bar between them to resize.'],
	dock: ['#dock', 'To animate the camera, frame the first shot and press Add key. Move the playhead, frame the next shot and add another.'],
}, S.intro.tips, () => !S.intro.quiet && booted && !startScreen.isOpen && !tour.isOpen && !rendering, save);
const tour = makeTour([
	{ at: ['#frame', '#stage'], pad: 0, title: 'This is your shot', text: 'Drag to look around and scroll to zoom. Everything inside the frame ends up in the picture. Click an object to select it.' },
	{ at: ['#btnImport'], before: () => openTab('scene'), title: 'Bring in your model', text: 'Import .glb, .gltf, .obj, .stl or .3mf, or drop the file on the picture. Shapes and podiums are under Add.' },
	{ at: ['#btnMatCol'], title: 'Materials live here', text: 'This button opens and closes the materials column.' },
	{ at: ['#matcol'], pad: 0, before: () => showMaterials(true), title: 'Give it a material', text: 'Select an object, click a material and press Apply to selection, or drag the material onto the object. Catalog has ready-made metals, plastics, glass and wood.' },
	{ at: ['#t-light'], wide: ['#app>aside'], pad: 0, before: () => { if (innerWidth <= 1000) showMaterials(false); openTab('light'); }, title: 'Set the light', text: 'Start from a studio preset, then move or adjust single lights. Backdrop and floor are here too.' },
	{ at: ['#t-cam'], wide: ['#app>aside'], pad: 0, before: () => openTab('cam'), title: 'Choose lens and angle', text: 'Focal length, depth of field and saved views.' },
	{ at: ['#t-look'], wide: ['#app>aside'], pad: 0, before: () => openTab('look'), title: 'Finish the look', text: 'Highlights, shadows, colour, glow and grain. Every step works on the full light in the render, so detail is kept.' },
	{ at: ['#ptBtn'], title: 'Live or path traced', text: 'Path tracing gives real light and gets cleaner by the second. Pause it for a quick preview while you build.' },
	{ at: ['#btnRender'], title: 'Make the picture', text: 'Renders in full size and quality: one image, a set of angles or an animation.' },
	{ at: ['#btnSearch'], title: 'Find anything', text: 'Search every tool, setting and material by name (Ctrl+K). The logo brings back the start screen, and the tour is at the bottom of the panel.' },
], done => { S.intro.start = 1; save(); openTab('scene'); if (done) toast('That was the tour'); });
const startScreen = makeStart({
	setups: [['Classic softbox', 'A safe start for any product'], ['High key white', 'Bright and nearly shadowless'], ['Low key black', 'Black set, glowing edges'], ['Edge highlights', 'Crisp lines on glossy shapes'], ['Window light', 'Warm afternoon sun'], ['Leafy sunset', 'Lifestyle mood through leaves'], ['Colour gels', 'Teal and orange from the sides'], ['Top-down flat lay', 'Straight from above']]
		.map(([title, text], i) => ({ title, text, i, img: `setups/${i}.jpg` })),
	onPick: async s => { showLoading('Setting up the light'); try { await applyStudio(STUDIOS[s.i]); } finally { hideLoading(); } },
	onImport: importDialog,
	onTour: () => tour.open(),
	onClose: () => { S.intro.start = 1; save(); },
});
$('#logo').addEventListener('click', () => { TIPS.hide(); startScreen.open(); });
$('#btnTour').addEventListener('click', () => { TIPS.hide(); tour.open(); });
const checklist = makeChecklist($('#p-scene'), [
	{ id: 'model', name: 'Import a model', run: importDialog },
	{ id: 'material', name: 'Give it a material', run: () => { showMaterials(true); if (!sel) toast('Click an object first, then a material'); } },
	{ id: 'light', name: 'Pick a light setup', run: () => openTab('light') },
	{ id: 'render', name: 'Render the picture', run: () => openDlg('still') },
], S.intro, save);
function didStep(id) { if (booted && checklist.tick(id)) save(); }

// ================================================================ keys

addEventListener('keydown', e => {
	const k = e.key.toLowerCase();
	if ((e.ctrlKey || e.metaKey) && k === 'k') { e.preventDefault(); if (!dlg.classList.contains('on')) palette.open(); return; }
	if (e.target.closest?.('input,select,textarea') && !(e.key === 'Escape' && dlg.classList.contains('on'))) return;
	if (dlg.classList.contains('on') && e.key !== 'Escape') return;      // the scene behind the dialog keeps still
	if (e.key === '?') { e.preventDefault(); shortcuts.open(); return; }
	if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); if (e.shiftKey) redoAny(); else undoAny(); return; }
	if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redoAny(); return; }
	if ((e.ctrlKey || e.metaKey) && k === 's') { e.preventDefault(); saveScene(); return; }
	if ((e.ctrlKey || e.metaKey) && k === 'o') { e.preventDefault(); openScene(); return; }
	if ((e.ctrlKey || e.metaKey) && k === 'd') { e.preventDefault(); duplicateSel(); return; }
	if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); openDlg(); return; }
	if (e.ctrlKey || e.metaKey) return;
	if (e.key === 'Escape') {
		if (dlg.classList.contains('on') && !rendering) { closeDlg(); return; }
		if (focusPicking) { setFocusPick(false); return; }
		if (aimNext) { aimNext = null; return; }
		select(null); return;
	}
	if (e.key === 'F12') { e.preventDefault(); openDlg(); return; }
	if (e.key === 'Delete' || (k === 'x' && sel?.node)) { if (sel?.node) deleteNode(sel.node); return; }
	if (k === 'd' && e.shiftKey) { duplicateSel(); return; }
	if (k === 'g') setGizmo('translate');
	else if (k === 'r') setGizmo('rotate');
	else if (k === 's') setGizmo('scale');
	else if (k === 'f') frameView('hero');
	else if (e.key === 'Home') frameView('hero', false, false);
	else if (k === 't') { S.turntable = !S.turntable; if (currentTab() === 'cam') buildCamUI(); toast(S.turntable ? 'Turntable on' : 'Turntable off'); }
	else if (k === 'p') setPT(!S.pt);
	else if (k === 'i' && !e.repeat) addKey();
	// Space plays; a button keeps Space only when it was reached with the keyboard (focus-visible), not after a mouse click
	else if (e.key === ' ' && !(e.target.closest?.('button,summary,a') && e.target.matches?.(':focus-visible')) && !dlg.classList.contains('on')) { e.preventDefault(); spaceTaken = true; setPlay(!ANIM.playing); }
	else if (k === 'v') setSplit(!S.split);
	else if (k === 'o') { S.ovAll = !S.ovAll; save(); paintOverlays(); toast(S.ovAll ? 'Overlays on' : 'Overlays hidden (O to show)'); }
	else if (k === 'h') { if (e.altKey) { for (const r of OBJS) r.root.visible = true; markScene(); buildOutliner(); } else if (sel?.node) toggleVis(sel.node); }
	else if ('123456'.includes(k) && k) frameView(['hero', 'profile', 'front', 'top', 'low', 'detail'][+k - 1]);
	else if (k === 'd' && !e.repeat) { DN.show = false; }
	else if (k === 'l' && !e.repeat) { lookBypass = true; toast('Look off while you hold L'); }
});
let spaceTaken = false;
// a button clicked with the mouse lets go of focus, so Space plays the animation instead of clicking it again
document.addEventListener('click', e => { if (e.detail > 0) { const b = e.target.closest?.('button'); if (b && !b.closest('#dlg')) b.blur(); } }, true);
addEventListener('keyup', e => { if (e.key === ' ' && spaceTaken) { e.preventDefault(); spaceTaken = false; } const k = e.key.toLowerCase(); if (k === 'd') DN.show = true; if (k === 'l') lookBypass = false; });
canvas.addEventListener('webglcontextlost', e => {
	e.preventDefault();
	status('The graphics card reset the page', '');
	const L = $('#loading'); L.style.display = 'grid';
	L.querySelector('b').textContent = 'The graphics card stopped the page';
	$('#loadText').textContent = 'This happens when a render needs more memory or time than the graphics card allows. Your scene is saved. Reload to continue, and try a smaller size or fewer samples for the render.';
	if (!L.querySelector('.reload')) { const b = btn('Reload', 'Reload the studio', () => location.reload(), 'btn primary reload'); b.style.marginTop = '14px'; L.querySelector('div').append(b); }
});

// ================================================================ resizable panels

function applyPanelSizes() {
	const r = document.documentElement.style;
	r.setProperty('--matw', clamp(S.matW || 292, 220, 560) + 'px');
	r.setProperty('--asidew', clamp(S.asideW || 360, 280, 640) + 'px');
	r.setProperty('--split', clamp(S.splitF ?? 0.5, 0.15, 0.85) * 100 + '%');
}
function setupGutters() {
	const make = (host, cls, label, tip, onDrag, onReset, keyStep) => {
		const g = el('div', 'gutter ' + cls); g.setAttribute('role', 'separator'); g.setAttribute('aria-label', label); g.tabIndex = 0; g.dataset.tip = tip;
		g.addEventListener('pointerdown', ev => {
			ev.preventDefault(); g.setPointerCapture(ev.pointerId); g.classList.add('on'); document.body.classList.add('resizing');
			const move = e2 => { onDrag(e2.clientX); applyPanelSizes(); };
			const up = () => { g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); g.classList.remove('on'); document.body.classList.remove('resizing'); save(); layout(); };
			g.addEventListener('pointermove', move); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up, { once: true });
		});
		g.addEventListener('dblclick', () => { onReset(); applyPanelSizes(); save(); layout(); });
		g.addEventListener('keydown', ev => { const d = ev.key === 'ArrowLeft' ? -1 : ev.key === 'ArrowRight' ? 1 : 0; if (!d) return; ev.preventDefault(); keyStep(d); applyPanelSizes(); save(); layout(); });
		host.append(g);
		return g;
	};
	const app = $('#app');
	make($('#matcol'), 'gr-mat', 'Resize the materials column', 'Drag to resize the materials column. Double-click to reset.',
		x => { S.matW = clamp(x - app.getBoundingClientRect().left, 220, 560); }, () => { S.matW = 292; }, d => { S.matW = clamp((S.matW || 292) + d * 16, 220, 560); });
	make($('#app > aside'), 'gr-aside', 'Resize the settings panel', 'Drag to resize the settings panel. Double-click to reset.',
		x => { S.asideW = clamp(app.getBoundingClientRect().right - x, 280, 640); }, () => { S.asideW = 360; }, d => { S.asideW = clamp((S.asideW || 360) - d * 16, 280, 640); });
	make(stage, 'gr-split', 'Resize the two views', 'Drag to give one view more room. Double-click to split evenly.',
		x => { const r = stage.getBoundingClientRect(); S.splitF = clamp((x - r.left) / r.width, 0.15, 0.85); }, () => { S.splitF = 0.5; }, d => { S.splitF = clamp((S.splitF ?? 0.5) + d * 0.02, 0.15, 0.85); });
}

// ================================================================ boot

async function boot() {
	try {
		loadLib();
		if (!LIB.get(S.floorMat)) S.floorMat = (libByName('Studio white') || ensureLib('Studio white')).id;
		setFloorMat(S.floorMat);
		setSweep(S.sweepR || DEF.sweepR);
		if (!LIB.get(S.editMat)) S.editMat = libList()[0]?.id || '';
		const tab = tabs.find(t => t.dataset.t === S.tab) || tabs[0];
		tabs.forEach(x => { x.setAttribute('aria-selected', x === tab); x.tabIndex = x === tab ? 0 : -1; });
		document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.id === 'p-' + tab.dataset.t));
		if (innerWidth < 1000) S.matCol = false;
		applyPanelSizes(); setupGutters(); applyTheme(); applyPerf(true);
		$('#dock').hidden = !S.dock; $('#btnAnim').setAttribute('aria-pressed', !!S.dock);
		if (!PERF.aoLive && S.perfAo !== true) S.aoOn = false;
		buildViewButtons(); paintMatCol(); paintUndo();
		if (S.split) { ensureView2(); stage.classList.add('split'); }
		layout();
		requestAnimationFrame(loop);
		const hdriId = HDRIS.some(h => h.id === S.hdri) ? S.hdri : DEF.hdri;
		setLoad(0.1, 'Loading light');
		await setHDRI(hdriId, f => setLoad(0.1 + 0.6 * f));
		setLoad(0.75, 'Restoring your scene');
		let restored = false;
		try {
			const d = await idbGet('scene');
			if (d && d.objs && d.objs.length) { await loadDescription(d); restored = true; }
		} catch (e) { console.warn('no saved scene', e); }
		if (!restored) {
			await startScene();
		}
		booted = true;
		syncBackdrop(false);
		markScene(); queueBake();
		buildMatCol(); refreshTab(); buildOutliner(); buildProps(); if (S.dock) buildDock();
		setLoad(1, 'Ready');
		await nextFrame();
		hideLoading();
		$('#loading b').textContent = 'Working';
		if (!S.intro.start) startScreen.open();
	} catch (e) {
		console.error(e);
		$('#loadText').textContent = 'Could not start: ' + e.message;
	}
}
boot();

// handle for automated checks in the browser console
window.__studio = { speed, matThumb, matChanged, CATALOG, migrateP, BASE_MAT, THUMB, TH, applyStudio, STUDIOS, renderStill, startScreen, tour,  DRAWS, setDock, setSplit, S0: DEF, wake, finalSamples, gpuIdle, renderAux, grid, renderer, depthOnly, libUsers, tcs: TCS, cam2: () => camera2, ctl2: () => controls2, camHelper, S, OBJS, LIB, select, addSpotLight, applyLight, addAmbience, makePrim, addRec, assignMat, ensureLib, setFloorMat, placeBeside, markScene, setPT, aimLight, camera, controls, world, scene, frameView, undoAny, redoAny, pt, get sel() { return sel; }, get ptReady() { return ptReady; }, meshesOf, libOf };
