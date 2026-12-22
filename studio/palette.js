// Search across the whole studio (Ctrl+K) and the list of keyboard shortcuts (?).
// The host app passes the entries in; this file only draws and filters them.

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// every word of the query must start a word, or at least occur, in the entry; earlier and whole-word hits rank higher
export function score(q, name, group) {
	const n = norm(name), g = norm(group || '');
	let s = 0;
	for (const w of norm(q).split(/\s+/).filter(Boolean)) {
		const i = n.indexOf(w);
		if (i === 0) s += 10;
		else if (i > 0 && /[\s·(,/-]/.test(n[i - 1])) s += 7;
		else if (i > 0) s += 3;
		else if (g.includes(w)) s += 1;
		else return 0;
	}
	return s + 1 / (1 + n.length);
}

export function modal(id, label) {
	const back = el('div', 'pal'); back.id = id; back.hidden = true;
	const box = el('div', 'palbox'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', label);
	back.append(box); document.body.append(back);
	let from = null;
	const close = () => { if (back.hidden) return; document.activeElement?.blur(); back.hidden = true; if (from !== document.body) from?.focus?.({ preventScroll: true }); };
	const open = () => { from = document.activeElement; back.hidden = false; };
	back.addEventListener('pointerdown', e => { if (e.target === back) { e.preventDefault(); close(); } });
	return { back, box, open, close, get isOpen() { return !back.hidden; } };
}

export function makePalette(getEntries, getRecent, setRecent) {
	const M = modal('palette', 'Search the studio');
	const inp = el('input'); inp.type = 'text'; inp.placeholder = 'Search tools, settings, materials and props'; inp.setAttribute('role', 'combobox');
	inp.setAttribute('aria-expanded', 'true'); inp.setAttribute('aria-controls', 'pallist'); inp.setAttribute('aria-label', 'Search the studio'); inp.autocomplete = 'off'; inp.spellcheck = false;
	const list = el('div'); list.id = 'pallist'; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Results');
	M.box.append(inp, list);
	let all = [], shown = [], at = 0;
	const mark = () => {
		[...list.querySelectorAll('.palrow')].forEach((r, i) => { r.setAttribute('aria-selected', i === at); if (i === at) { r.scrollIntoView({ block: 'nearest' }); inp.setAttribute('aria-activedescendant', r.id); } });
	};
	const run = i => { const e = shown[i]; if (!e) return; M.close(); setRecent(e.key); e.run(); };
	const paint = () => {
		const q = inp.value.trim();
		if (q) shown = all.map(e => [score(q, e.name, e.group), e]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 40).map(x => x[1]);
		else {
			const rec = getRecent().map(k => all.find(e => e.key === k)).filter(Boolean);
			shown = [...rec, ...all.filter(e => e.top && !rec.includes(e))].slice(0, 14);
		}
		at = 0; list.textContent = '';
		if (!shown.length) { list.append(el('p', 'note', `Nothing matches “${q}”. Try a material, a prop or the name of a setting.`)); inp.removeAttribute('aria-activedescendant'); return; }
		shown.forEach((e, i) => {
			const r = el('div', 'palrow'); r.id = 'pal' + i; r.setAttribute('role', 'option');
			const sw = el('i'); if (e.swatch) sw.style.background = e.swatch; else sw.className = 'none';
			r.append(sw, el('span', 'palname', e.name), el('small', null, e.group || ''));
			if (e.keys) r.append(el('kbd', null, e.keys));
			r.addEventListener('pointermove', () => { if (at !== i) { at = i; mark(); } });
			r.addEventListener('click', () => run(i));
			list.append(r);
		});
		mark();
	};
	inp.addEventListener('input', paint);
	inp.addEventListener('keydown', e => {
		e.stopPropagation();
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % Math.max(1, shown.length); mark(); }
		else if (e.key === 'Enter') { e.preventDefault(); run(at); }
		else if (e.key === 'Escape' || (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); M.close(); }
		else if (e.key === 'Tab') e.preventDefault();
	});
	return { open() { all = getEntries(); inp.value = ''; M.open(); paint(); inp.focus(); }, close: M.close, get isOpen() { return M.isOpen; } };
}

export function makeShortcuts(groups) {
	const M = modal('shortcuts', 'Keyboard shortcuts');
	const head = el('div', 'dlghead'); head.append(el('h2', null, 'Keyboard shortcuts'));
	const x = el('button', 'btn', 'Close'); x.type = 'button'; x.addEventListener('click', M.close); head.append(x);
	const cols = el('div', 'keycols');
	for (const [title, rows] of groups) {
		const s = el('section'); s.append(el('h3', null, title));
		const dl = el('dl');
		for (const [keys, what] of rows) { const d = el('div'), dt = el('dt'); for (const k of keys.split(' ')) dt.append(el('kbd', null, k)); d.append(dt, el('dd', null, what)); dl.append(d); }
		s.append(dl); cols.append(s);
	}
	M.box.classList.add('wide'); M.box.append(head, cols);
	M.back.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); M.close(); } else if (e.key === 'Tab') { e.preventDefault(); x.focus(); } });
	return { open() { M.open(); x.focus(); }, close: M.close, get isOpen() { return M.isOpen; } };
}
