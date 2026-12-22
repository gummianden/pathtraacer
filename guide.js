// Help for new users: the start screen, the guided tour, the checklist for the first picture and one-time tips.
// The host app passes in what each part should do; this file draws them and remembers what has been seen.

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const button = (text, cls, on) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', on); return b; };
const visible = e => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };

// puts a bubble next to a target: below, above, right or left, wherever it fits, and always inside the window
function place(box, r) {
	const m = 12, W = innerWidth, H = innerHeight, w = box.offsetWidth, h = box.offsetHeight;
	const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
	const spots = [[cx - w / 2, r.bottom + m, H - r.bottom - m >= h + 8], [r.right + m, cy - h / 2, W - r.right - m >= w + 8], [r.left - w - m, cy - h / 2, r.left - m >= w + 8], [cx - w / 2, r.top - h - m, r.top - m >= h + 8]];
	const s = spots.find(x => x[2]) || [cx - w / 2, cy - h / 2];
	box.style.left = Math.max(8, Math.min(W - w - 8, s[0])) + 'px';
	box.style.top = Math.max(8, Math.min(H - h - 8, s[1])) + 'px';
}
const trap = (box, e) => {
	if (e.key !== 'Tab') return;
	const f = [...box.querySelectorAll('button')].filter(b => !b.disabled && b.offsetParent), a = f[0], z = f[f.length - 1];
	if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
	else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
};

// ---- start screen
export function makeStart({ setups, onPick, onImport, onTour, onClose }) {
	const back = el('div', 'pal'); back.id = 'start'; back.hidden = true;
	const box = el('div', 'palbox startbox'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'startT');
	box.tabIndex = -1; box.style.outline = 'none';
	const h = el('h2', null, 'What are you shooting?'); h.id = 'startT';
	const grid = el('div', 'startgrid');
	const close = why => { if (back.hidden) return; back.hidden = true; onClose(why); };
	for (const s of setups) {
		const b = button('', 'startcard', () => { close('pick'); onPick(s); });
		const im = el('img'); im.dataset.src = s.img; im.alt = ''; im.width = 240; im.height = 150;
		b.append(im, el('b', null, s.title), el('span', null, s.text)); grid.append(b);
	}
	const foot = el('div', 'startfoot'), keep = button('Keep this scene', 'btn', () => close('keep'));
	foot.append(button('Take the tour', 'btn', () => { close('tour'); onTour(); }), keep, button('Import your model', 'btn primary', () => { close('import'); onImport(); }));
	box.append(h, el('p', 'note', 'Pick a light setup to start from. It changes the lights and the backdrop, never your models.'), grid, foot);
	back.append(box); document.body.append(back);
	back.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') close('keep'); trap(box, e); });
	back.addEventListener('pointerdown', e => { if (e.target === back) close('keep'); });
	return {
		open() { grid.querySelectorAll('img[data-src]').forEach(i => { i.src = i.dataset.src; delete i.dataset.src; }); back.hidden = false; grid.scrollTop = 0; box.focus({ preventScroll: true }); },
		close, get isOpen() { return !back.hidden; },
	};
}

// ---- guided tour: dims everything but one part of the screen and explains it
export function makeTour(steps, onEnd) {
	const back = el('div'); back.id = 'tour'; back.hidden = true;
	const hole = el('div', 'tourhole'), box = el('div', 'tourbox'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'tourT'); box.setAttribute('aria-describedby', 'tourP');
	const t = el('b'), p = el('p'), n = el('small'), foot = el('div', 'tourfoot'); t.id = 'tourT'; p.id = 'tourP';
	const prev = button('Back', 'btn', () => go(at - 1, -1)), next = button('Next', 'btn primary', () => go(at + 1, 1)), skip = button('Skip', 'btn', () => end());
	foot.append(n, skip, prev, next); box.append(t, p, foot); back.append(hole, box); document.body.append(back);
	let at = 0, from = null, timer = 0;
	const target = () => (innerWidth > 860 && steps[at].wide || steps[at].at).map(s => document.querySelector(s)).find(visible);
	const put = () => {
		if (back.hidden) return;
		const e = target(); if (!e) return;
		const q = e.getBoundingClientRect(), g = steps[at].pad ?? 6;
		const r = { left: Math.max(2, q.left - g), top: Math.max(2, q.top - g), right: Math.min(innerWidth - 2, q.right + g), bottom: Math.min(innerHeight - 2, q.bottom + g) };
		r.width = r.right - r.left; r.height = r.bottom - r.top;
		Object.assign(hole.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
		place(box, r);
	};
	function go(i, dir) {
		if (i >= steps.length) return end(true);
		if (i < 0) return;
		at = i; const s = steps[at];
		s.before?.();
		const e = target(); if (!e) return go(at + dir, dir);     // a part that this window size hides is left out
		if (innerWidth <= 860) e.scrollIntoView({ block: 'nearest' });
		t.textContent = s.title; p.textContent = s.text; n.textContent = `${at + 1} of ${steps.length}`;
		prev.disabled = at === 0; next.textContent = at === steps.length - 1 ? 'Done' : 'Next';
		put(); next.focus({ preventScroll: true });
	}
	function end(done) { if (back.hidden) return; back.hidden = true; clearInterval(timer); removeEventListener('resize', put); from?.focus?.({ preventScroll: true }); onEnd(!!done); }
	back.addEventListener('keydown', e => {
		e.stopPropagation(); trap(box, e);
		if (e.key === 'Escape') end(); else if (e.key === 'ArrowRight') go(at + 1, 1); else if (e.key === 'ArrowLeft') go(at - 1, -1);
	});
	return {
		open() { from = document.activeElement; back.hidden = false; addEventListener('resize', put); timer = setInterval(put, 250); go(0, 1); },
		end, get isOpen() { return !back.hidden; },
	};
}

// ---- checklist for the first picture
export function makeChecklist(host, items, state, onHide) {
	const box = el('section', 'firstlist'); box.setAttribute('aria-label', 'Your first picture');
	const paint = () => {
		box.textContent = '';
		const n = items.filter(i => state.done[i.id]).length;
		box.hidden = !!state.hidden; if (box.hidden) return;
		const head = el('div', 'firsthead'); head.append(el('b', null, n === items.length ? 'Your first picture is done' : 'Your first picture'), el('small', null, `${n} of ${items.length}`), button('Hide', 'chip', () => { state.hidden = true; onHide(); paint(); }));
		box.append(head);
		for (const i of items) {
			const on = !!state.done[i.id], b = button('', 'firstrow' + (on ? ' on' : ''), i.run);
			const c = el('i'); c.setAttribute('aria-hidden', 'true'); c.textContent = on ? '✓' : '';
			b.append(c, el('span', null, i.name)); b.setAttribute('aria-label', i.name + (on ? ', done' : '')); box.append(b);
		}
	};
	host.prepend(box); paint();
	return { paint, tick(id) { if (state.done[id]) return false; state.done[id] = 1; paint(); return true; } };
}

// ---- one-time tips next to a control
export function makeTips(texts, seen, mayShow, onSeen) {
	const box = el('div', 'firsttip'); box.setAttribute('role', 'status'); box.hidden = true;
	const p = el('p'); box.append(p, button('Got it', 'chip', () => hide())); document.body.append(box);
	let timer = 0;
	const hide = () => { box.hidden = true; clearTimeout(timer); };
	addEventListener('pointerdown', e => { if (!box.hidden && !box.contains(e.target)) hide(); }, true);
	return {
		hide,
		show(id) {
			if (seen[id] || !box.hidden || !mayShow()) return;
			setTimeout(() => {
				const [sel, text] = texts[id], e = document.querySelector(sel);
				if (seen[id] || !box.hidden || !mayShow() || !visible(e)) return;
				seen[id] = 1; onSeen(); p.textContent = text; box.hidden = false; place(box, e.getBoundingClientRect());
				timer = setTimeout(hide, 14000);
			}, 350);
		},
	};
}
