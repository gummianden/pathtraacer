// The Look: a small compositor in the spirit of Blender's compositing nodes. Everything runs in the final
// display pass, so it costs a few texture reads per pixel, and applies to the viewport and to final renders.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// three's Neutral view transform subtracts a quadratic amount in the dark tones, which turns everything below about 1%
// light into solid black. A gentler toe keeps the contrast but leaves those tones apart. All views share this chunk.
{
	const k = 'tonemapping_pars_fragment', from = 'float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;';
	if (THREE.ShaderChunk[k].includes(from)) THREE.ShaderChunk[k] = THREE.ShaderChunk[k].replace(from, 'float offset = 0.012 * x / (max(x, 0.0) + 0.012);');
	else console.warn('Neutral view transform: the toe could not be softened');
}

export const LOOK_DEF = {
	on: true,
	temp: 6500, tint: 0,                              // white balance
	high: 0, shad: 0,                                 // highlights and shadows, -1 to 1
	lift: 0, gamma: 1, gain: 1,                       // colour balance in scene-linear light
	shadowTint: '#808080', highTint: '#808080', split: 0, // split toning
	bloom: 0, bloomThr: 1.5, bloomRad: 0.6, bloomTint: '#ffffff', // glare (fog glow)
	dirt: 0,                                          // lens dirt, lit by the glare
	ca: 0,                                            // chromatic aberration (lateral dispersion)
	distort: 0,                                       // lens distortion, barrel (+) or pincushion (-)
	vig: 0, vigSize: 0.75, vigSoft: 0.6,              // vignette
	grain: 0, grainSize: 1.2, grainColor: 0.2,        // film grain
	sharpen: 0,
};

export const LOOK_PRESETS = [
	['clean', 'Clean product', 'Neutral and crisp, for catalogue and web shops', { sharpen: 0.25 }],
	['bright', 'Bright e-commerce', 'Lifted shadows and a touch of glow on white', { lift: 0.02, shad: 0.25, gain: 1.05, bloom: 0.1, bloomThr: 1.8, sharpen: 0.3 }],
	['editorial', 'Warm editorial', 'Warm light, soft highlights and a gentle vignette', { temp: 7400, high: -0.2, split: 0.25, highTint: '#ffcf9a', shadowTint: '#6f7f99', bloom: 0.2, bloomThr: 1.5, vig: 0.25, grain: 0.04 }],
	['cinema', 'Cinematic', 'Teal shadows, warm highlights, glow, dirt and a wide vignette', { split: 0.45, shadowTint: '#3f8a99', highTint: '#ffb877', gamma: 0.95, bloom: 0.3, bloomThr: 1.3, dirt: 0.35, ca: 0.25, vig: 0.4, grain: 0.06 }],
	['moody', 'Moody dark', 'Deep blacks, cool tone and heavy vignette', { temp: 5800, lift: -0.02, gamma: 0.9, high: -0.15, gain: 0.95, vig: 0.6, vigSize: 0.6, bloom: 0.2, bloomThr: 1.2, grain: 0.05 }],
	['film', 'Film', 'Soft contrast, faded blacks, grain and a little halation', { lift: 0.04, gamma: 1.05, high: -0.35, split: 0.2, highTint: '#ffd9b0', shadowTint: '#7d8fa3', bloom: 0.25, bloomThr: 1.2, bloomTint: '#ffb29a', grain: 0.12, grainSize: 1.6, vig: 0.2, ca: 0.15 }],
	['lens', 'Vintage lens', 'Strong glow, dirt, colour fringes and barrel distortion', { bloom: 0.45, bloomThr: 1.2, bloomRad: 0.8, dirt: 0.6, ca: 0.7, distort: 0.08, vig: 0.45, grain: 0.08 }],
];

// colour of a black body, as a multiplier that leaves 6500 K neutral
function kelvinRGB(K) {
	const t = K / 100; let r, g, b;
	if (t <= 66) { r = 255; g = 99.47 * Math.log(t) - 161.12; b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04; }
	else { r = 329.7 * (t - 60) ** -0.1332; g = 288.12 * (t - 60) ** -0.0755; b = 255; }
	return [r, g, b].map(v => Math.min(255, Math.max(0, v)) / 255);
}
const W65 = kelvinRGB(6500);
export function whiteBalance(L) {
	// the light of the chosen temperature is treated as white: divide by it, relative to 6500 K
	const k = kelvinRGB(L.temp).map((v, i) => W65[i] / Math.max(0.05, v));
	const g = 1 - L.tint * 0.25;
	const m = [k[0], k[1] * g, k[2]], l = 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2];
	return new THREE.Vector3(m[0] / l, m[1] / l, m[2] / l);
}

// procedural lens dirt: soft smudges, fingerprints of grease and fine dust
export function makeDirt() {
	const N = 1024, c = document.createElement('canvas'); c.width = c.height = N;
	const g = c.getContext('2d');
	g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
	let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
	g.globalCompositeOperation = 'lighter';
	for (let i = 0; i < 60; i++) {
		const x = r() * N, y = r() * N, R = N * (0.03 + r() * 0.12);
		const gr = g.createRadialGradient(x, y, 0, x, y, R);
		const a = 0.04 + r() * 0.1;
		gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.7, `rgba(255,255,255,${a * 0.6})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
		g.fillStyle = gr; g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2); g.fill();
	}
	for (let i = 0; i < 18; i++) {
		const x = r() * N, y = r() * N, R = N * (0.04 + r() * 0.06);
		g.strokeStyle = `rgba(255,255,255,${0.05 + r() * 0.06})`; g.lineWidth = N * 0.003;
		for (let k = 0; k < 12; k++) { g.beginPath(); g.ellipse(x, y, R * (1 - k * 0.07), R * 0.75 * (1 - k * 0.07), r() * 3, 0, Math.PI * 2); g.stroke(); }
	}
	for (let i = 0; i < 900; i++) {
		const x = r() * N, y = r() * N, R = 0.5 + r() * r() * 4;
		g.fillStyle = `rgba(255,255,255,${0.15 + r() * 0.5})`; g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2); g.fill();
	}
	g.globalCompositeOperation = 'source-over';
	g.filter = 'blur(1.5px)'; g.drawImage(c, 0, 0); g.filter = 'none';
	const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace;
	return t;
}

// glare: bright parts, blurred through a mip chain (dual filtering) and added back
const V = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const prefilter = new THREE.ShaderMaterial({
	uniforms: { tA: { value: null }, tB: { value: null }, uMix: { value: 0 }, uThr: { value: 1 }, uExp: { value: 1 }, uTint: { value: new THREE.Color(1, 1, 1) } },
	vertexShader: V,
	fragmentShader: `uniform sampler2D tA, tB; uniform float uMix, uThr, uExp; uniform vec3 uTint; varying vec2 vUv;
		void main() { vec3 c = texture2D(tA, vUv).rgb; if (uMix > 0.0) c = mix(c, texture2D(tB, vUv).rgb, uMix);
			c = max(c, 0.0) * uExp; float b = max(c.r, max(c.g, c.b)); float k = max(b - uThr, 0.0); k = k * k / (k + 0.25 * uThr + 1e-4);
			gl_FragColor = vec4(min(c * k / max(b, 1e-4), vec3(64.0)) * uTint, 1.0); }`,
	depthTest: false, depthWrite: false, blending: THREE.NoBlending,
});
const down = new THREE.ShaderMaterial({
	uniforms: { t: { value: null }, uTexel: { value: new THREE.Vector2() } },
	vertexShader: V,
	fragmentShader: `uniform sampler2D t; uniform vec2 uTexel; varying vec2 vUv;
		void main() { vec2 o = uTexel; vec3 c = texture2D(t, vUv).rgb * 4.0
			+ texture2D(t, vUv + vec2(-o.x, -o.y)).rgb + texture2D(t, vUv + vec2(o.x, -o.y)).rgb
			+ texture2D(t, vUv + vec2(-o.x, o.y)).rgb + texture2D(t, vUv + vec2(o.x, o.y)).rgb;
			gl_FragColor = vec4(c / 8.0, 1.0); }`,
	depthTest: false, depthWrite: false, blending: THREE.NoBlending,
});
const up = new THREE.ShaderMaterial({
	uniforms: { t: { value: null }, uTexel: { value: new THREE.Vector2() }, uW: { value: 1 } },
	vertexShader: V,
	fragmentShader: `uniform sampler2D t; uniform vec2 uTexel; uniform float uW; varying vec2 vUv;
		void main() { vec2 o = uTexel * 2.0; vec3 c = vec3(0.0);
			c += texture2D(t, vUv + vec2(-o.x, 0.0)).rgb + texture2D(t, vUv + vec2(o.x, 0.0)).rgb + texture2D(t, vUv + vec2(0.0, -o.y)).rgb + texture2D(t, vUv + vec2(0.0, o.y)).rgb;
			c += (texture2D(t, vUv + vec2(-o.x, -o.y) * 0.5).rgb + texture2D(t, vUv + vec2(o.x, -o.y) * 0.5).rgb + texture2D(t, vUv + vec2(-o.x, o.y) * 0.5).rgb + texture2D(t, vUv + vec2(o.x, o.y) * 0.5).rgb) * 2.0;
			gl_FragColor = vec4(c / 12.0 * uW, 1.0); }`,
	depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, transparent: true,
});
const fsq = new FullScreenQuad(prefilter);
const LEVELS = 6;
let chain = [], chainKey = '';
function ensureChain(w, h) {
	const key = w + 'x' + h;
	if (key === chainKey) return;
	for (const t of chain) t.dispose();
	chain = []; chainKey = key;
	let cw = Math.max(1, w >> 1), ch = Math.max(1, h >> 1);
	for (let i = 0; i < LEVELS; i++) {
		chain.push(new THREE.WebGLRenderTarget(cw, ch, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }));
		cw = Math.max(1, cw >> 1); ch = Math.max(1, ch >> 1);
	}
}
// returns the glare texture (half the output size)
export const bloomLevels = L => Math.max(2, Math.min(LEVELS, Math.round(2 + L.bloomRad * (LEVELS - 2))));
export function renderBloom(renderer, src, dn, mix, L, exposure, w, h) {
	ensureChain(w, h);
	const prevT = renderer.getRenderTarget(), prevAC = renderer.autoClear;
	renderer.autoClear = false;
	prefilter.uniforms.tA.value = src; prefilter.uniforms.tB.value = dn; prefilter.uniforms.uMix.value = dn ? mix : 0;
	prefilter.uniforms.uThr.value = L.bloomThr; prefilter.uniforms.uExp.value = exposure; prefilter.uniforms.uTint.value.set(L.bloomTint);
	fsq.material = prefilter; renderer.setRenderTarget(chain[0]); fsq.render(renderer);
	// radius: how many levels of the chain take part; more levels spread the glow wider
	const n = bloomLevels(L);
	fsq.material = down;
	for (let i = 1; i < n; i++) {
		down.uniforms.t.value = chain[i - 1].texture; down.uniforms.uTexel.value.set(1 / chain[i - 1].width, 1 / chain[i - 1].height);
		renderer.setRenderTarget(chain[i]); fsq.render(renderer);
	}
	fsq.material = up;
	for (let i = n - 1; i > 0; i--) {
		up.uniforms.t.value = chain[i].texture; up.uniforms.uTexel.value.set(1 / chain[i].width, 1 / chain[i].height);
		up.uniforms.uW.value = 1;
		renderer.setRenderTarget(chain[i - 1]); fsq.render(renderer);
	}
	renderer.setRenderTarget(prevT); renderer.autoClear = prevAC;
	return chain[0].texture;
}

export const COMPOSE_FRAG = /* glsl */`
	uniform sampler2D tA; uniform sampler2D tB; uniform float uMix;
	uniform sampler2D tAO; uniform float uAO;
	uniform float uContrast; uniform float uSat; uniform float uOpacity;
	uniform bool uLook; uniform vec2 uTexel; uniform vec2 uFrame; uniform float uFA;
	uniform vec3 uWB; uniform float uLift, uGamma, uGain, uHigh, uShad, uEV, uDither;
	uniform vec3 uShadowT, uHighT; uniform float uSplit;
	uniform sampler2D tBloom; uniform float uBloom; uniform sampler2D tDirt; uniform float uDirt;
	uniform float uCA, uDistort, uVig, uVigSize, uVigSoft, uGrain, uGrainSize, uGrainColor, uSeed, uSharpen;
	varying vec2 vUv;
	float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
	vec4 src(vec2 uv) {
		vec4 c = texture2D(tA, uv);
		if (uMix > 0.0) { vec4 d = texture2D(tB, uv); c.rgb = mix(c.rgb, d.rgb, uMix); }
		if (uAO > 0.0) { float ao = texture2D(tAO, uv).r; c.rgb *= mix(1.0, clamp(ao, 0.0, 1.0), uAO); }
		return c;
	}
	// Film grain. An integer hash (PCG 3D, Jarzynski and Olano 2020) gives three independent, well-mixed random values
	// per point with no repeating pattern. Three layers of smooth noise on lattices rotated and scaled against each
	// other hide any grid direction and add up to a near-Gaussian spread, like clumps of silver crystals; a share of
	// per-pixel noise keeps the grain crisp.
	uvec3 pcg3d(uvec3 v) {
		v = v * 1664525u + 1013904223u;
		v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
		v ^= v >> 16u;
		v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
		return v;
	}
	vec3 rnd3(ivec2 p, uint s) { return vec3(pcg3d(uvec3(uvec2(p + 65536), s))) * (1.0 / 4294967295.0); }
	vec3 vnoise(vec2 x, uint s) {
		vec2 i = floor(x), f = x - i, u = f * f * (3.0 - 2.0 * f);
		ivec2 c = ivec2(i);
		vec3 a = rnd3(c, s), b = rnd3(c + ivec2(1, 0), s), e = rnd3(c + ivec2(0, 1), s), d = rnd3(c + ivec2(1, 1), s);
		return mix(mix(a, b, u.x), mix(e, d, u.x), u.y) - 0.5;
	}
	vec3 filmGrain(vec2 px, float size, uint s) {
		vec2 p = px / size;
		vec3 n = vnoise(mat2(0.8, 0.6, -0.6, 0.8) * p + 13.1, s)
		       + vnoise(mat2(-0.28, 0.96, -0.96, -0.28) * p * 1.31 + 71.7, s + 7919u)
		       + vnoise(mat2(0.53, -0.85, 0.85, 0.53) * p * 0.77 + 5.3, s + 104729u);
		vec3 w = rnd3(ivec2(px), s + 1299709u) - 0.5;
		return (n * (0.85 / 0.371) + w * (0.53 / 0.289)) * 0.41;    // unit spread per channel, scaled to the old strength
	}
	void main() {
		vec2 uv = vUv;
		// q: position inside the shot (the camera frame), -0.5 to 0.5; d: the same with the frame's aspect
		vec2 q = (uv - 0.5) / uFrame, d = q * vec2(uFA, 1.0);
		if (uLook && uDistort != 0.0) { d *= 1.0 + uDistort * dot(d, d) * 4.0 / (1.0 + uFA * uFA); uv = 0.5 + d / vec2(uFA, 1.0) * uFrame; }
		vec4 c;
		if (uLook && uCA > 0.0) {
			vec2 off = (uv - 0.5) * uCA * 0.012;
			c = src(uv); c.r = src(uv - off).r; c.b = src(uv + off).b;
		} else c = src(uv);
		if (uLook && uSharpen > 0.0) {
			vec3 b = (src(uv + vec2(uTexel.x, 0.0)).rgb + src(uv - vec2(uTexel.x, 0.0)).rgb + src(uv + vec2(0.0, uTexel.y)).rgb + src(uv - vec2(0.0, uTexel.y)).rgb) * 0.25;
			// as a ratio in stops, limited to half a stop either way: subtracting the blur would cut noisy or dark pixels to black
			float e = log2((lum(max(c.rgb, 0.0)) + 0.004) / (lum(max(b, 0.0)) + 0.004)) * uSharpen * 1.5;
			c.rgb *= exp2(0.5 * e / (0.5 + abs(e)));
		}
		// Everything from here to the view transform works on scene-linear float light with no upper limit, and no step
		// subtracts a fixed amount: shadows can get darker but never clip to black, and highlights keep their detail.
		c.rgb = max(c.rgb, vec3(0.0));
		if (uLook) c.rgb *= uWB;
		c.rgb *= uEV;
		if (uLook) {
			if (uBloom > 0.0) {
				vec3 g = texture2D(tBloom, uv).rgb;
				c.rgb += g * uBloom;
				if (uDirt > 0.0) c.rgb += g * texture2D(tDirt, 0.5 + d / max(uFA, 1.0)).r * uDirt * 4.0;
			}
			if (uVig > 0.0) c.rgb *= 1.0 - uVig * smoothstep(uVigSize - uVigSoft * 0.5, uVigSize + uVigSoft * 0.5, length(q * 2.0));
		}
		float L = lum(c.rgb);
		if (L > 1e-7 && uContrast != 1.0) c.rgb *= pow(L / 0.18, uContrast - 1.0);
		if (uLook) {
			// highlights and shadows: up to two stops, blended in over four stops above and below middle grey
			if (uHigh != 0.0 || uShad != 0.0) {
				float x = log2(max(lum(c.rgb), 1e-7) / 0.18);
				c.rgb *= exp2(2.0 * (uHigh * smoothstep(0.0, 4.0, x) + uShad * (1.0 - smoothstep(-4.0, 0.0, x))));
			}
			c.rgb *= uGain;
			// lift up adds a veil of light like flare in a lens; lift down is a soft toe that ends in black without a cut
			if (uLift > 0.0) c.rgb += uLift * 0.6;
			else if (uLift < 0.0) { float a = -uLift * 0.8; c.rgb *= (1.0 + a) * lum(c.rgb) / (lum(c.rgb) + a) + 1e-4; }
			if (uGamma != 1.0) c.rgb = pow(c.rgb, vec3(1.0 / max(uGamma, 0.05)));
			if (uSplit > 0.0) {
				// tints multiply and are brought to equal brightness, so no channel is pushed below zero
				vec3 ts = uShadowT / max(lum(uShadowT), 0.02), th = uHighT / max(lum(uHighT), 0.02);
				vec3 t = mix(ts, th, smoothstep(-1.5, 2.3, log2(max(lum(c.rgb), 1e-7) / 0.18)));
				c.rgb *= mix(vec3(1.0), t, uSplit);
			}
		}
		c.rgb = max(mix(vec3(lum(c.rgb)), c.rgb, uSat), vec3(0.0));
		if (uLook && uGrain > 0.0) {
			vec3 g = filmGrain(gl_FragCoord.xy, uGrainSize, uint(uSeed * 7919.0) + 17u);
			g = mix(vec3(g.x), g, uGrainColor);                        // mostly luminance grain, some colour grain
			// film density: grain varies the exposure up and down by a share of it, so nothing is cut to black or white.
			// The share is largest in the shadows and small in bright areas, as on film.
			float s = uGrain * 0.32 / (lum(c.rgb) + 0.1);
			c.rgb *= exp2(g * s - 0.058 * s * s);                      // the last term keeps the average brightness
		}
		gl_FragColor = vec4(c.rgb, c.a * uOpacity);
		// on screen and in display files: the view transform. Three multiplies by the exposure there, so take it out first.
		// Linear files skip this and keep the graded light as it is.
		#ifdef TONE_MAPPING
			gl_FragColor.rgb /= uEV;
		#endif
		#include <tonemapping_fragment>
		#include <colorspace_fragment>
		// half a step of noise hides banding where the picture ends on an 8-bit screen or in an 8-bit file
		if (uDither > 0.0) gl_FragColor.rgb += (rnd3(ivec2(gl_FragCoord.xy), 5u) - 0.5) * uDither;
	}`;
