// Procedural gobos: white lets light through, black blocks it, colours tint it.
// Each is drawn on a square canvas that spans the full cone of the spot light.

const rnd = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function windowPanes(g, W, cols, rows, bar, arch) {
	g.fillStyle = '#000'; g.fillRect(0, 0, W, W);
	const m = W * 0.16, w = W - 2 * m, h = W - 2 * m;
	g.save();
	g.beginPath();
	if (arch) { g.moveTo(m, W - m); g.lineTo(m, m + w / 2); g.arc(W / 2, m + w / 2, w / 2, Math.PI, 0); g.lineTo(W - m, W - m); g.closePath(); }
	else g.rect(m, m, w, h);
	g.clip();
	g.fillStyle = '#fff'; g.fillRect(m, m, w, h);
	g.fillStyle = '#000';
	for (let i = 1; i < cols; i++) g.fillRect(m + w * i / cols - bar / 2, 0, bar, W);
	for (let j = 1; j < rows; j++) g.fillRect(0, m + h * j / rows - bar / 2, W, bar);
	g.restore();
}

export const GOBOS = [
	{ id: 'none', name: 'None (open beam)' },
	{ id: 'window', name: 'Window, four panes', draw: (g, W) => windowPanes(g, W, 2, 2, W * 0.035) },
	{ id: 'window6', name: 'Window, six panes', draw: (g, W) => windowPanes(g, W, 2, 3, W * 0.025) },
	{ id: 'arch', name: 'Arched window', draw: (g, W) => windowPanes(g, W, 3, 3, W * 0.02, true) },
	{ id: 'blinds', name: 'Venetian blinds', draw: (g, W) => {
		g.fillStyle = '#000'; g.fillRect(0, 0, W, W);
		g.fillStyle = '#fff';
		const n = 14, p = W / n;
		for (let i = 0; i < n; i++) g.fillRect(0, i * p + p * 0.18, W, p * 0.42);
	} },
	{ id: 'leaves', name: 'Leaves breakup', draw: (g, W) => {
		g.fillStyle = '#fff'; g.fillRect(0, 0, W, W);
		const r = rnd(11);
		g.fillStyle = '#000';
		for (let i = 0; i < 120; i++) {
			const x = r() * W, y = r() * W, L = W * (0.05 + r() * 0.09), a = r() * Math.PI * 2;
			g.save(); g.translate(x, y); g.rotate(a);
			g.beginPath(); g.moveTo(-L, 0);
			g.quadraticCurveTo(0, -L * 0.45, L, 0); g.quadraticCurveTo(0, L * 0.45, -L, 0); g.fill();
			g.restore();
		}
		g.strokeStyle = '#000'; g.lineWidth = W * 0.008;
		for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(r() * W, r() * W); g.bezierCurveTo(r() * W, r() * W, r() * W, r() * W, r() * W, r() * W); g.stroke(); }
	} },
	{ id: 'palm', name: 'Palm fronds', draw: (g, W) => {
		g.fillStyle = '#fff'; g.fillRect(0, 0, W, W);
		const r = rnd(5);
		g.fillStyle = '#000'; g.strokeStyle = '#000';
		for (let f = 0; f < 4; f++) {
			const x0 = r() * W, y0 = r() * W * 0.3 - W * 0.1, ang = Math.PI * (0.35 + r() * 0.3), len = W * (0.7 + r() * 0.4);
			g.lineWidth = W * 0.01; g.beginPath(); g.moveTo(x0, y0);
			const ex = x0 + Math.cos(ang) * len, ey = y0 + Math.sin(ang) * len;
			g.quadraticCurveTo((x0 + ex) / 2 + W * 0.1, (y0 + ey) / 2, ex, ey); g.stroke();
			for (let k = 0.08; k < 1; k += 0.045) {
				const px = x0 + (ex - x0) * k, py = y0 + (ey - y0) * k, ll = W * 0.16 * Math.sin(Math.PI * k) + W * 0.03;
				for (const s of [-1, 1]) {
					const a2 = ang + s * (Math.PI * 0.32);
					g.save(); g.translate(px, py); g.rotate(a2);
					g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(ll * 0.5, -ll * 0.07, ll, 0); g.quadraticCurveTo(ll * 0.5, ll * 0.07, 0, 0); g.fill();
					g.restore();
				}
			}
		}
	} },
	{ id: 'dots', name: 'Dot breakup', draw: (g, W) => {
		g.fillStyle = '#000'; g.fillRect(0, 0, W, W);
		const r = rnd(3); g.fillStyle = '#fff';
		for (let i = 0; i < 70; i++) { g.beginPath(); g.arc(r() * W, r() * W, W * (0.015 + r() * 0.06), 0, Math.PI * 2); g.fill(); }
	} },
	{ id: 'stripes', name: 'Diagonal stripes', draw: (g, W) => {
		g.fillStyle = '#000'; g.fillRect(0, 0, W, W);
		g.save(); g.translate(W / 2, W / 2); g.rotate(Math.PI / 4); g.fillStyle = '#fff';
		const p = W / 9;
		for (let x = -W; x < W; x += p) g.fillRect(x, -W, p * 0.5, 2 * W);
		g.restore();
	} },
	{ id: 'slit', name: 'Strip light slit', draw: (g, W) => {
		g.fillStyle = '#000'; g.fillRect(0, 0, W, W);
		const gr = g.createLinearGradient(0, W * 0.44, 0, W * 0.56);
		gr.addColorStop(0, '#000'); gr.addColorStop(0.3, '#fff'); gr.addColorStop(0.7, '#fff'); gr.addColorStop(1, '#000');
		g.fillStyle = gr; g.fillRect(W * 0.04, W * 0.44, W * 0.92, W * 0.12);
	} },
	{ id: 'lattice', name: 'Diamond lattice', draw: (g, W) => {
		g.fillStyle = '#fff'; g.fillRect(0, 0, W, W);
		g.strokeStyle = '#000'; g.lineWidth = W * 0.022;
		const p = W / 6;
		for (let k = -W; k < 2 * W; k += p) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + W, W); g.stroke(); g.beginPath(); g.moveTo(k, W); g.lineTo(k + W, 0); g.stroke(); }
	} },
	{ id: 'honeycomb', name: 'Honeycomb', draw: (g, W) => {
		g.fillStyle = '#000'; g.fillRect(0, 0, W, W);
		g.fillStyle = '#fff';
		const s = W / 11, h = s * Math.sqrt(3);
		for (let row = -1; row < W / h + 1; row++) for (let col = -1; col < W / (s * 1.5) + 1; col++) {
			const cx = col * s * 1.5, cy = row * h + (col % 2 ? h / 2 : 0);
			g.beginPath();
			for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i; g.lineTo(cx + Math.cos(a) * s * 0.86, cy + Math.sin(a) * s * 0.86); }
			g.fill();
		}
	} },
	{ id: 'rays', name: 'Sun rays', draw: (g, W) => {
		g.fillStyle = '#000'; g.fillRect(0, 0, W, W);
		g.fillStyle = '#fff'; const n = 18;
		for (let i = 0; i < n; i++) {
			const a = i / n * Math.PI * 2;
			g.beginPath(); g.moveTo(W / 2, W / 2);
			g.arc(W / 2, W / 2, W, a, a + Math.PI / n * 0.8); g.fill();
		}
	} },
	{ id: 'caustics', name: 'Water caustics', draw: (g, W) => {
		const im = g.createImageData(W, W), d = im.data, r = rnd(9);
		const pts = Array.from({ length: 40 }, () => [r() * W, r() * W]);
		for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
			let a = 1e9, b = 1e9;
			for (const [px, py] of pts) {
				for (const ox of [-W, 0, W]) for (const oy of [-W, 0, W]) {
					const q = (x - px - ox) ** 2 + (y - py - oy) ** 2;
					if (q < a) { b = a; a = q; } else if (q < b) b = q;
				}
			}
			const e = Math.sqrt(b) - Math.sqrt(a);
			const v = Math.max(0, 1 - e / (W * 0.02)) ** 1.6 * 255;
			const i = (y * W + x) * 4; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
		}
		g.putImageData(im, 0, 0);
	}, small: true },
	{ id: 'stained', name: 'Stained glass', draw: (g, W) => {
		windowPanes(g, W, 1, 1, 0, true);
		g.save(); g.globalCompositeOperation = 'multiply';
		const cols = ['#ff5a3c', '#ffd23f', '#3fa7ff', '#5ad37a', '#c46bff', '#ffffff'];
		const r = rnd(21);
		for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) { g.fillStyle = cols[(r() * cols.length) | 0]; g.fillRect(i * W / 9, j * W / 9, W / 9, W / 9); }
		g.restore();
		g.strokeStyle = '#000'; g.lineWidth = W * 0.012;
		for (let i = 1; i < 9; i++) { g.beginPath(); g.moveTo(i * W / 9, 0); g.lineTo(i * W / 9, W); g.stroke(); g.beginPath(); g.moveTo(0, i * W / 9); g.lineTo(W, i * W / 9); g.stroke(); }
	} },
	{ id: 'ring', name: 'Ring', draw: (g, W) => {
		g.fillStyle = '#000'; g.fillRect(0, 0, W, W);
		g.strokeStyle = '#fff'; g.lineWidth = W * 0.07; g.beginPath(); g.arc(W / 2, W / 2, W * 0.3, 0, Math.PI * 2); g.stroke();
	} },
];

const baseCache = {};
function base(id) {
	if (baseCache[id]) return baseCache[id];
	const def = GOBOS.find(x => x.id === id);
	const W = def.small ? 384 : 1024;
	const c = document.createElement('canvas'); c.width = c.height = W;
	def.draw(c.getContext('2d'), W);
	return (baseCache[id] = c);
}

// draw a gobo with rotation, scale, blur and invert into the given 512 canvas
export function paintGobo(target, id, { rot = 0, scale = 1, soft = 0, invert = false } = {}) {
	const W = target.width, g = target.getContext('2d');
	g.save();
	g.fillStyle = '#000'; g.fillRect(0, 0, W, W);
	if (id && id !== 'none') {
		g.filter = soft > 0 ? `blur(${(soft * W * 0.03).toFixed(1)}px)` : 'none';
		g.translate(W / 2, W / 2); g.rotate(rot * Math.PI / 180); g.scale(scale, scale);
		const b = base(id);
		g.drawImage(b, -W / 2, -W / 2, W, W);
	} else { g.fillStyle = '#fff'; g.fillRect(0, 0, W, W); }
	g.restore();
	if (invert) { g.save(); g.globalCompositeOperation = 'difference'; g.fillStyle = '#fff'; g.fillRect(0, 0, W, W); g.restore(); }
}

export function goboThumb(id) {
	const c = document.createElement('canvas'); c.width = c.height = 64;
	paintGobo(c, id);
	return c.toDataURL();
}
