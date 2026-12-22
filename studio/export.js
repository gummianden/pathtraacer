// File writers for renders: 32-bit EXR (through three.js), 16-bit PNG and a plain ZIP, all in the browser.
import * as THREE from 'three';
import { EXRExporter } from 'three/addons/exporters/EXRExporter.js';

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(bytes, crc = 0xffffffff) { for (let i = 0; i < bytes.length; i++) crc = CRC[(crc ^ bytes[i]) & 255] ^ (crc >>> 8); return crc; }

async function deflate(bytes) {
	const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
	return new Uint8Array(await new Response(s).arrayBuffer());
}
function chunk(type, data) {
	const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
	dv.setUint32(0, data.length);
	for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
	out.set(data, 8);
	dv.setUint32(8 + data.length, (crc32(out.subarray(4, 8 + data.length)) ^ 0xffffffff) >>> 0);
	return out;
}
// pixels: Float32Array RGBA, bottom row first (as WebGL reads), values 0..1 already in display space
export async function png16(pixels, w, h, alpha = true) {
	const ch = alpha ? 4 : 3, row = 1 + w * ch * 2, raw = new Uint8Array(row * h);
	for (let y = 0; y < h; y++) {
		const src = (h - 1 - y) * w * 4, o = y * row; raw[o] = 0;
		for (let x = 0; x < w; x++) for (let c = 0; c < ch; c++) {
			// the pixels are premultiplied; PNG stores colour and opacity apart
			const a = alpha && c < 3 ? pixels[src + x * 4 + 3] : 1;
			const v = Math.round(Math.min(1, Math.max(0, a > 0 ? pixels[src + x * 4 + c] / a : 0)) * 65535), p = o + 1 + (x * ch + c) * 2;
			raw[p] = v >> 8; raw[p + 1] = v & 255;
		}
	}
	const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
	dv.setUint32(0, w); dv.setUint32(4, h); ihdr[8] = 16; ihdr[9] = alpha ? 6 : 2;
	const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('sRGB', new Uint8Array([0])), chunk('IDAT', await deflate(raw)), chunk('IEND', new Uint8Array())];
	return new Blob(parts, { type: 'image/png' });
}
// 8-bit PNG from RGBA bytes, bottom row first
export function png8(bytes, w, h, opaque = false) {
	if (opaque) for (let i = 3; i < bytes.length; i += 4) bytes[i] = 255;
	const c = document.createElement('canvas'); c.width = w; c.height = h;
	const g = c.getContext('2d'), im = g.createImageData(w, h);
	for (let y = 0; y < h; y++) im.data.set(bytes.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
	g.putImageData(im, 0, 0);
	return new Promise(r => c.toBlob(r, 'image/png'));
}
// scene-linear float pixels (bottom row first) to an uncompressed 32-bit float RGBA TIFF, alpha premultiplied like EXR.
// Photoshop, Affinity, GIMP, Nuke, Resolve and Blender read it as linear HDR data.
export function tiff32(pixels, w, h) {
	const n = 12, ifd = 8, extra = ifd + 2 + n * 12 + 4, data = extra + 16, bytes = w * h * 16;
	const head = new DataView(new ArrayBuffer(data));
	head.setUint16(0, 0x4949, true); head.setUint16(2, 42, true); head.setUint32(4, ifd, true);
	head.setUint16(ifd, n, true);
	const tags = [[256, 4, 1, w], [257, 4, 1, h], [258, 3, 4, extra], [259, 3, 1, 1], [262, 3, 1, 2], [273, 4, 1, data],
		[277, 3, 1, 4], [278, 4, 1, h], [279, 4, 1, bytes], [284, 3, 1, 1], [338, 3, 1, 1], [339, 3, 4, extra + 8]];
	tags.forEach(([tag, type, count, v], i) => {
		const o = ifd + 2 + i * 12;
		head.setUint16(o, tag, true); head.setUint16(o + 2, type, true); head.setUint32(o + 4, count, true);
		if (type === 3 && count === 1) head.setUint16(o + 8, v, true); else head.setUint32(o + 8, v, true);
	});
	head.setUint32(ifd + 2 + n * 12, 0, true);
	for (let i = 0; i < 4; i++) { head.setUint16(extra + i * 2, 32, true); head.setUint16(extra + 8 + i * 2, 3, true); }
	const body = new Float32Array(w * h * 4), row = w * 4;
	for (let y = 0; y < h; y++) body.set(pixels.subarray((h - 1 - y) * row, (h - y) * row), y * row);
	return new Blob([head.buffer, body.buffer], { type: 'image/tiff' });
}
// scene-linear float pixels (bottom row first) to a 32-bit OpenEXR file
export async function exr(pixels, w, h, half = false) {
	const t = new THREE.DataTexture(pixels, w, h, THREE.RGBAFormat, THREE.FloatType);
	const data = await new EXRExporter().parse(t, { type: half ? THREE.HalfFloatType : THREE.FloatType });
	return new Blob([data], { type: 'image/x-exr' });
}

// an uncompressed ZIP (images are compressed already)
export async function zip(files) {
	const enc = new TextEncoder(), parts = [], central = [];
	let offset = 0;
	const now = new Date(), dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
	for (const f of files) {
		const name = enc.encode(f.name), data = new Uint8Array(await f.blob.arrayBuffer()), crc = (crc32(data) ^ 0xffffffff) >>> 0;
		const h = new Uint8Array(30 + name.length), dv = new DataView(h.buffer);
		dv.setUint32(0, 0x04034b50, true); dv.setUint16(4, 20, true); dv.setUint16(6, 0x0800, true); dv.setUint16(8, 0, true);
		dv.setUint16(10, dosTime, true); dv.setUint16(12, dosDate, true); dv.setUint32(14, crc, true);
		dv.setUint32(18, data.length, true); dv.setUint32(22, data.length, true); dv.setUint16(26, name.length, true); h.set(name, 30);
		const c = new Uint8Array(46 + name.length), cv = new DataView(c.buffer);
		cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
		cv.setUint16(12, dosTime, true); cv.setUint16(14, dosDate, true); cv.setUint32(16, crc, true);
		cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, name.length, true);
		cv.setUint32(42, offset, true); c.set(name, 46);
		parts.push(h, data); central.push(c);
		offset += h.length + data.length;
	}
	const size = central.reduce((a, c) => a + c.length, 0);
	const end = new Uint8Array(22), ev = new DataView(end.buffer);
	ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
	ev.setUint32(12, size, true); ev.setUint32(16, offset, true);
	return new Blob([...parts, ...central, end], { type: 'application/zip' });
}

export const PASSES = [
	['linear', 'Linear beauty (EXR 32-bit)', 'The path-traced image in scene-linear light before the view transform and look, for grading in Nuke, Resolve or Photoshop'],
	['noisy', 'Noisy beauty (EXR)', 'The raw path-traced image without denoising'],
	['denoised', 'Denoised (EXR)', 'The denoiser result in scene-linear light'],
	['albedo', 'Albedo (PNG)', 'Surface colours without light and shadow'],
	['normal', 'Normals (PNG)', 'Surface direction in camera space, as colours'],
	['depth', 'Depth (EXR)', 'Distance from the camera in millimetres'],
	['ao', 'Ambient occlusion (PNG)', 'Contact shadows from the AO pass'],
	['mask', 'Object mask (PNG)', 'White where objects are, black for floor and background'],
	['objectid', 'Object ID (PNG)', 'A flat colour per object, for selecting in an image editor'],
	['matid', 'Material ID (PNG)', 'A flat colour per material'],
];
