// Pictures of materials: a ball in a small photo studio, drawn with the real material and its real maps.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadSources, makeTargets, bakeGPU } from './bakegpu.js';

export const THUMB = 160;
const R = 1;

// soft boxes in a dark room: bright shapes next to dark ones are what makes metal, gloss and glass readable
function studioEnv(renderer) {
	const s = new THREE.Scene();
	const room = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({
		side: THREE.BackSide, vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
		fragmentShader: 'varying vec3 d;void main(){float y=normalize(d).y;vec3 up=mix(vec3(.05,.052,.057),vec3(.50,.51,.53),smoothstep(.0,.75,y));vec3 dn=mix(vec3(.10,.098,.095),vec3(.72,.71,.69),smoothstep(-.95,-.12,y));gl_FragColor=vec4(mix(dn,up,smoothstep(-.10,-.03,y)),1.);}',
	}));
	s.add(room);
	const box = (w, h, x, y, z, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
	box(7, 7, -7, 7, 6, 7.5);        // key, upper left
	box(2.2, 10, 9, 2, 2, 5);      // strip, right
	box(10, 3, 0, 9, -5, 4);       // top, behind
	const g = new THREE.PMREMGenerator(renderer), t = g.fromScene(s, 0.012, 0.1, 100);
	s.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); g.dispose();
	return t.texture;
}
function ball() {
	const g = new THREE.SphereGeometry(R, 96, 64);
	// print lines follow the height, with the tangent pointing up, as on imported models
	const lines = mergeVertices(g.clone().deleteAttribute('uv')), p = lines.attributes.position, n = p.count, uv = new Float32Array(n * 2), tan = new Float32Array(n * 4);
	for (let i = 0; i < n; i++) {
		const x = p.getX(i), y = p.getY(i), z = p.getZ(i), h = Math.hypot(x, z);
		uv[i * 2] = y; uv[i * 2 + 1] = 0.25 + 0.5 * Math.min(1, Math.max(0, (h - 0.15) / 0.45));
		if (h > 1e-4) { tan[i * 4] = -x * y / h; tan[i * 4 + 1] = h; tan[i * 4 + 2] = -z * y / h; } else tan[i * 4] = 1;
		tan[i * 4 + 3] = 1;
	}
	lines.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); lines.setAttribute('tangent', new THREE.BufferAttribute(tan, 4));
	// textures are projected from the front, so a weave or a grain runs straight across the ball
	const flat = g.clone(), q = flat.attributes.position, fu = flat.attributes.uv;
	for (let i = 0; i < q.count; i++) fu.setXY(i, q.getX(i) / 2 + 0.5, q.getY(i) / 2 + 0.5);
	return { lines, flat, wrap: g };
}
let ST = null;
function stage(renderer) {
	if (ST) return ST;
	const scene = new THREE.Scene(); scene.environment = studioEnv(renderer);
	const cam = new THREE.PerspectiveCamera(20, 1, 0.1, 50); cam.position.set(0, 0.75, 6.5); cam.lookAt(0, -0.03, 0);
	// backdrop with a soft contact shadow; the lines behind the ball show how clear glass bends light
	const back = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
		depthWrite: false, depthTest: false, uniforms: { uLines: { value: 0 } },
		vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,1.,1.);}',
		fragmentShader: `varying vec2 u;uniform float uLines;void main(){
			vec3 c=mix(vec3(.115,.117,.123),vec3(.20,.204,.212),smoothstep(0.,1.,u.y));
			vec2 q=fract(u*5.)-.5;float k=step(0.,q.x*q.y);
			c=mix(c,mix(vec3(.10),vec3(.50),k),uLines);
			float s=length((u-vec2(.5,.085))/vec2(.36,.075));c*=mix(.28,1.,smoothstep(0.,1.,s));
			gl_FragColor=vec4(c,1.);}`,
	}));
	back.frustumCulled = false; back.renderOrder = -10;
	const g = ball(), mat = new THREE.MeshPhysicalMaterial(), mesh = new THREE.Mesh(g.wrap, mat);
	const key = new THREE.DirectionalLight(0xffffff, 1.1); key.position.set(-3, 4, 4);      // shows relief that soft light hides
	scene.add(back, mesh, key);
	const rt = new THREE.WebGLRenderTarget(THUMB * 2, THUMB * 2, { type: THREE.HalfFloatType, samples: 4 });
	return (ST = { scene, cam, back, mesh, mat, g, rt, maps: null });
}
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const srgb = v => v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
// soft shoulder above 0.7, so highlights keep a shape; colours below it are shown as they are. Mostly applied to the
// brightest channel, so a strong colour gets brighter without changing hue
const roll = v => v < 0.7 ? v : 0.7 + 0.3 * (1 - Math.exp(-(v - 0.7) / 0.7));

let last = Promise.resolve();      // there is one stage, so pictures are drawn one after the other
export function drawThumb(...args) { const run = last.then(() => draw(...args)); last = run.catch(() => {}); return run; }
// p: material settings, files: maps from an imported model, apply(mat, p, bt): the app's own way to set up a material
async function draw(renderer, p, files, apply, layerTex, stale = () => false) {
	const s = stage(renderer), layered = p.layers?.some(L => L.on);
	let sources = null;
	if (layered) { sources = await loadSources(p.layers, 512); if (stale()) return null; }
	let bt = null;
	if (layered) {
		if (!s.maps) { const t = (s.maps = makeTargets(512)); t.map = t.color.texture; t.roughnessMap = t.rough.texture; t.normalMap = t.normal.texture; }
		bt = s.maps;
	}
	const setup = () => {
		if (bt) bakeGPU(renderer, p, sources, bt);
		apply(s.mat, p, bt);
		const m = s.mat; let zoom = 1;
		if (bt) {
			zoom = Math.min(1, Math.max(0.35, 260 / (p.texScale || 260)));      // a big pattern is shown closer, a fine one whole
			for (const t of [bt.map, bt.roughnessMap, bt.normalMap]) { t.repeat.set(zoom, zoom); t.offset.set(0, 0); t.center.set(0, 0); t.rotation = 0; t.updateMatrix(); }
			s.mesh.geometry = s.g.flat;
		} else if (files) s.mesh.geometry = s.g.wrap;
		else if (p.layerOn && layerTex) {
			// real print lines are too fine to see here: about sixteen across the ball
			layerTex.repeat.set(8 * Math.sqrt(0.2 / Math.max(0.03, p.layerH)), 1); layerTex.updateMatrix();
			m.normalMap = layerTex; m.normalScale.setScalar(p.layerStrength * 0.8); s.mesh.geometry = s.g.lines;
		} else s.mesh.geometry = s.g.wrap;
		m.thickness = p.transmission > 0 ? 1.6 : 0;
		m.attenuationDistance = p.attenuationDistance / 25;       // the ball stands for something about 5 cm wide
		s.back.material.uniforms.uLines.value = p.transmission > 0.5 ? 1 : 0;
		m.needsUpdate = true;
	};
	setup();
	await renderer.compileAsync(s.scene, s.cam);
	if (stale()) return null;
	if (bt) setup();
	const prev = renderer.getRenderTarget(), ac = renderer.autoClear, tm = renderer.toneMapping, n = THUMB * 2;
	renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = true;
	renderer.setRenderTarget(s.rt); renderer.render(s.scene, s.cam);
	renderer.setRenderTarget(prev); renderer.autoClear = ac; renderer.toneMapping = tm;
	const px = new Uint16Array(n * n * 4);
	await renderer.readRenderTargetPixelsAsync(s.rt, 0, 0, n, n, px);
	if (stale()) return null;
	const c = document.createElement('canvas'); c.width = c.height = THUMB;
	const g = c.getContext('2d'), im = g.createImageData(THUMB, THUMB), h = THREE.DataUtils.fromHalfFloat;
	for (let y = 0; y < THUMB; y++) for (let x = 0; x < THUMB; x++) {
		const o = (y * THUMB + x) * 4, a = ((n - 1 - y * 2) * n + x * 2) * 4, b = a - n * 4;
		let R0 = 0, G0 = 0, B0 = 0;
		for (const q of [a, a + 4, b, b + 4]) {
			const r = h(px[q]), g1 = h(px[q + 1]), b1 = h(px[q + 2]), m = Math.max(r, g1, b1, 1e-6), f = roll(m) / m * 0.75;
			R0 += r * f + roll(r) * 0.25; G0 += g1 * f + roll(g1) * 0.25; B0 += b1 * f + roll(b1) * 0.25;
		}
		im.data[o] = 255 * srgb(clamp01(R0 / 4)) + 0.5; im.data[o + 1] = 255 * srgb(clamp01(G0 / 4)) + 0.5; im.data[o + 2] = 255 * srgb(clamp01(B0 / 4)) + 0.5;
		im.data[o + 3] = 255;
	}
	g.putImageData(im, 0, 0);
	return c;
}
