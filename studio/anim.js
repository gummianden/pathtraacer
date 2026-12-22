// Camera animation: keyframes, smooth interpolation between them, ready-made camera moves and video encoding.
// A key is { t: seconds, pos: [x, y, z], target: [x, y, z], focal: mm }.

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Keys are blended in orbit coordinates around the look-at point: an arc between two keys stays an arc at the
// same distance instead of cutting the corner, and distance and focal length blend on a log scale so zooms feel even.
function toOrbit(k) {
	const [px, py, pz] = k.pos, [tx, ty, tz] = k.target;
	const dx = px - tx, dy = py - ty, dz = pz - tz;
	const r = Math.max(1e-3, Math.hypot(dx, dy, dz));
	return [tx, ty, tz, Math.log(r), Math.atan2(dx, dz), Math.asin(clamp(dy / r, -1, 1)), Math.log(k.focal || 50)];
}
function fromOrbit(v) {
	const [tx, ty, tz, lr, az, el, lf] = v, r = Math.exp(lr), c = Math.cos(el);
	return { target: [tx, ty, tz], pos: [tx + Math.sin(az) * c * r, ty + Math.sin(el) * r, tz + Math.cos(az) * c * r], focal: Math.exp(lf) };
}
// each key turns the shortest way from the one before; a key may carry the turn it was made with (orbit moves),
// which only picks the direction and the number of laps, so a key that is edited later still ends where it was stored
function tracks(keys) {
	const v = keys.map(toOrbit);
	for (let i = 1; i < v.length; i++) {
		const want = keys[i].turn != null ? keys[i].turn * Math.PI / 180 : 0;
		let d = v[i][4] - v[i - 1][4]; d -= Math.round((d - want) / TAU) * TAU; v[i][4] = v[i - 1][4] + d;
	}
	return v;
}
const same = (a, b) => Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1], a.pos[2] - b.pos[2]) < 0.5 && Math.hypot(a.target[0] - b.target[0], a.target[1] - b.target[1], a.target[2] - b.target[2]) < 0.5 && Math.abs((a.focal || 50) - (b.focal || 50)) < 0.05;
// a path whose last key returns to the first one loops without a bump
export function isClosed(keys) { return keys.length >= 3 && same(keys[0], keys[keys.length - 1]); }

export function sortKeys(keys) { keys.sort((a, b) => a.t - b.t); return keys; }

// Hermite spline through the keys with tangents from the neighbouring keys and their spacing in time.
// ease: the camera starts and stops gently. cyclic: the tangents at both ends match so the loop is seamless.
export function sampleKeys(keys, t, { ease = true, cyclic = false } = {}) {
	const n = keys.length;
	if (!n) return null;
	if (n === 1) return { pos: keys[0].pos.slice(), target: keys[0].target.slice(), focal: keys[0].focal };
	const v = tracks(keys), T = keys.map(k => k.t), D = v[0].length;
	if (t <= T[0]) return fromOrbit(v[0]);
	if (t >= T[n - 1]) return fromOrbit(v[n - 1]);
	let i = 0; while (i < n - 2 && t > T[i + 1]) i++;
	const span = T[n - 1] - T[0], off = v[n - 1].map((x, j) => x - v[0][j]);
	const tangent = k => {
		const m = new Array(D);
		if (k > 0 && k < n - 1) { for (let j = 0; j < D; j++) m[j] = (v[k + 1][j] - v[k - 1][j]) / Math.max(1e-6, T[k + 1] - T[k - 1]); return m; }
		if (cyclic && n >= 3) {
			// the neighbours across the loop seam, shifted by one full lap
			const prev = v[n - 2].map((x, j) => x - off[j]), next = v[1].map((x, j) => x + off[j]);
			const tp = T[n - 2] - span, tn = T[1] + span;
			for (let j = 0; j < D; j++) m[j] = ((k === 0 ? v[1][j] : next[j]) - (k === 0 ? prev[j] : v[n - 2][j])) / Math.max(1e-6, k === 0 ? T[1] - tp : tn - T[n - 2]);
			return m;
		}
		if (ease) return m.fill(0);
		const a = k === 0 ? 0 : n - 2;
		for (let j = 0; j < D; j++) m[j] = (v[a + 1][j] - v[a][j]) / Math.max(1e-6, T[a + 1] - T[a]);
		return m;
	};
	const h = Math.max(1e-6, T[i + 1] - T[i]), s = clamp((t - T[i]) / h, 0, 1);
	const m0 = tangent(i), m1 = tangent(i + 1);
	const s2 = s * s, s3 = s2 * s;
	const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
	const o = new Array(D);
	for (let j = 0; j < D; j++) o[j] = h00 * v[i][j] + h10 * h * m0[j] + h01 * v[i + 1][j] + h11 * h * m1[j];
	return fromOrbit(o);
}

// ready-made moves, built around the current camera so the framing the user chose stays the centre of the move
export const MOVES = [
	['orbit', 'Orbit 360°', 'A full circle around the product. Loops seamlessly.'],
	['half', 'Half orbit', 'Half a circle, from one side to the other'],
	['push', 'Push in', 'Slowly moves closer while turning a little'],
	['pull', 'Pull back', 'Starts close on a detail and reveals the whole product'],
	['rise', 'Crane up', 'Rises from a low angle to look down on the product'],
	['arc', 'Hero arc', 'A short sideways arc that settles on the current view'],
];
export function makeMove(kind, cur, dur) {
	const o = toOrbit(cur);
	const at = (t, daz = 0, del = 0, dr = 1, df = 1, turn) => {
		const v = o.slice(); v[4] += daz * Math.PI / 180; v[5] = clamp(v[5] + del * Math.PI / 180, -1.45, 1.52); v[3] += Math.log(dr); v[6] += Math.log(df);
		const k = { t: +(t * dur).toFixed(3), ...fromOrbit(v) };
		if (turn != null) k.turn = turn;
		return k;
	};
	switch (kind) {
		case 'orbit': return [0, 1, 2, 3, 4].map(i => at(i / 4, i * 90, 0, 1, 1, i ? 90 : undefined));
		case 'half': return [0, 1, 2].map(i => at(i / 2, -90 + i * 90, 0, 1, 1, i ? 90 : undefined));
		case 'push': return [at(0, -12, 2, 1.45), at(1, 6, -2, 0.85)];
		case 'pull': return [at(0, 10, -4, 0.45), at(1, 0, 0, 1)];
		case 'rise': return [at(0, -20, -Math.min(20, o[5] * 180 / Math.PI - 2), 1.05), at(1, 10, 30, 1)];
		case 'arc': return [at(0, -45, 8, 1.15), at(0.6, -8, 1, 1.02), at(1, 0, 0, 1)];
	}
	return [];
}

// ---------------------------------------------------------------- video

const MUXER = './vendor/mp4-muxer.js';

// H.264 levels by picture size, so the file plays on phones and in QuickTime
function avcLevel(w, h) {
	const mb = Math.ceil(w / 16) * Math.ceil(h / 16);
	if (mb <= 3600) return '1f';
	if (mb <= 8192) return '28';
	if (mb <= 22080) return '32';
	if (mb <= 36864) return '33';
	return '3c';
}
// Encodes three blank frames. Some encoders say yes to a setup and then fail on the first real picture, which would cost
// the whole render, so each candidate has to prove itself first.
async function encodes(cfg) {
	let err = null, n = 0;
	const enc = new VideoEncoder({ output: () => n++, error: e => { err = e; } });
	try {
		enc.configure(cfg);
		const c = new OffscreenCanvas(cfg.width, cfg.height), x = c.getContext('2d');
		for (let i = 0; i < 3; i++) {
			x.fillStyle = ['#222', '#888', '#ddd'][i]; x.fillRect(0, 0, cfg.width, cfg.height);
			const f = new VideoFrame(c, { timestamp: i * 40000, duration: 40000, alpha: 'discard' });
			enc.encode(f, { keyFrame: i === 0 }); f.close();
		}
		await enc.flush();
	} catch (e) { err = e; }
	try { enc.close(); } catch (e) { /* already closed */ }
	return !err && n > 0;
}
// Opens an MP4 writer that encodes on the graphics card where the browser can. Returns null without WebCodecs.
export async function videoWriter(w, h, fps, quality = 1) {
	if (typeof VideoEncoder === 'undefined') return null;
	// at least 2 Mbit/s, but never more than one bit per pixel: a tiny clip asking for more than that makes some encoders fail
	const px = w * h * fps, bitrate = Math.round(clamp(px * 0.14 * quality, Math.min(2e6, px), 120e6));
	const L = avcLevel(w, h);
	const tries = [
		['avc', 'avc1.6400' + L, 'H.264'], ['avc', 'avc1.4d00' + L, 'H.264'], ['avc', 'avc1.4200' + L, 'H.264'],
		['hevc', 'hvc1.1.6.L150.B0', 'H.265'], ['vp9', 'vp09.00.51.08', 'VP9'], ['av1', 'av01.0.12M.08', 'AV1'],
	];
	let pick = null;
	for (const [mux, codec, name] of tries) {
		const cfg = { codec, width: w, height: h, bitrate, framerate: fps, latencyMode: 'quality' };
		if (mux === 'avc') cfg.avc = { format: 'avc' };
		try { const r = await VideoEncoder.isConfigSupported(cfg); if (r.supported && await encodes(r.config)) { pick = { mux, cfg: r.config, name }; break; } } catch (e) { /* try the next codec */ }
	}
	if (!pick) return null;
	const { Muxer, ArrayBufferTarget } = await import(MUXER);
	const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: pick.mux, width: w, height: h, frameRate: fps }, fastStart: 'in-memory', firstTimestampBehavior: 'offset' });
	let err = null;
	const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: e => { err = e; } });
	enc.configure(pick.cfg);
	const us = 1e6 / fps;
	return {
		codec: pick.name, bitrate,
		// adds one frame from a canvas; waits while the encoder is busy so frames never pile up in memory
		async add(source, i) {
			if (err) throw err;
			while (enc.encodeQueueSize > 2) await new Promise(r => setTimeout(r, 5));
			const f = new VideoFrame(source, { timestamp: Math.round(i * us), duration: Math.round(us), alpha: 'discard' });
			enc.encode(f, { keyFrame: i % Math.max(1, Math.round(fps * 2)) === 0 });
			f.close();
		},
		async finish() {
			await enc.flush(); if (err) throw err;
			enc.close(); muxer.finalize();
			return new Blob([muxer.target.buffer], { type: 'video/mp4' });
		},
		abort() { try { enc.close(); } catch (e) { /* already closed */ } },
	};
}
