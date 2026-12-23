// Checks everything that comes out of a file someone else may have made: scenes, material libraries and models.
import { BASE_MAT } from './data.js';
import { newLayer } from './layers.js';

const HEX = /^#[0-9a-f]{3,8}$/i, WORD = /^[#\w .:+-]{0,80}$/, BAD = new Set(['__proto__', 'constructor', 'prototype']);
export const text = (s, n = 120) => String(s ?? '').slice(0, n);
export const colour = (c, other = '#888888') => typeof c === 'string' && HEX.test(c) ? c : other;

// plain numbers, switches, short words and colours. Anything else, such as a web address, is left out
export function plain(v, depth = 0) {
	if (v === null || typeof v === 'boolean') return v;
	if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
	if (typeof v === 'string') return WORD.test(v) ? v : undefined;
	if (typeof v !== 'object' || depth > 6) return undefined;
	if (Array.isArray(v)) return v.slice(0, 5000).map(x => plain(x, depth + 1)).filter(x => x !== undefined);
	const o = {};
	for (const [k, x] of Object.entries(v)) { if (BAD.has(k)) continue; const y = k === 'name' ? text(x) : plain(x, depth + 1); if (y !== undefined) o[k] = y; }
	return o;
}
// the same, and every known setting keeps the kind of value it is supposed to have
export function like(model, v) {
	const o = plain(v && typeof v === 'object' && !Array.isArray(v) ? v : {});
	for (const [k, d] of Object.entries(model)) if (k in o && (typeof o[k] !== typeof d || Array.isArray(o[k]) !== Array.isArray(d) || typeof d === 'string' && HEX.test(d) && !HEX.test(o[k]))) delete o[k];
	return o;
}
export function material(p) {
	const o = like(BASE_MAT, p), L = [];
	for (const l of Array.isArray(p?.layers) ? p.layers.slice(0, 40) : []) {
		const src = Array.isArray(l) ? l[0] : l?.src; if (typeof src !== 'string' || !/^(tex|wear|pat):[\w-]+$/.test(src)) continue;
		const base = newLayer(src); L.push(Object.assign(base, like(base, Array.isArray(l) ? l[1] : l), { src }));
	}
	o.layers = L; if (typeof o.tex === 'string' && !/^[\w-]*$/.test(o.tex)) o.tex = '';
	return o;
}

// how much a zip based file may hold once it is unpacked
export const MAX_UNPACKED = 600 * 1024 * 1024;
