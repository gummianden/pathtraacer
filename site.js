{
const $ = s => document.querySelector(s), root = document.documentElement, still = { get matches() { return root.classList.contains('calm'); } };
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const fill = i => i.style.setProperty('--v', (i.value - i.min) / (i.max - i.min) * 100 + '%');
const dyn = document.documentElement.classList.contains('dyn');
const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
const lin = hex => [1, 3, 5].map(k => { const c = parseInt(hex.slice(k, k + 2), 16) / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });

// ---- smooth scroll: a mouse wheel moves in steps of 120, so the page glides after it. Trackpads, touch, keys and the scroll bar stay native
const glideTo = (() => {
  let to = 0, at = 0, raf = 0, last = 0;
  const end = () => document.documentElement.scrollHeight - innerHeight, stop = () => { cancelAnimationFrame(raf); raf = 0; };
  const step = now => { if (Math.abs(scrollY - at) > 3) { raf = 0; return; } const d = to - at; at = Math.abs(d) < .6 ? to : at + d * (1 - Math.exp(-Math.min(100, Math.max(0, now - last)) / 115)); last = now; scrollTo({ top: at, behavior: 'instant' }); raf = at === to ? 0 : requestAnimationFrame(step); };
  const go = y => { if (!raf) { at = scrollY; last = performance.now(); } to = Math.min(end(), Math.max(0, y)); if (!raf && to !== at) raf = requestAnimationFrame(step); };
  addEventListener('wheel', e => {
    if (e.defaultPrevented || document.querySelector('dialog[open]') || e.ctrlKey || e.shiftKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !e.cancelable) return;
    const w = e.wheelDeltaY; if (!w || w % 120 || (!e.deltaMode && Math.abs(e.deltaY) < 40)) { stop(); return; }
    e.preventDefault(); go((raf ? to : scrollY) + e.deltaY * [1, 34, innerHeight * .9][e.deltaMode]);
  }, { passive: false });
  for (const k of ['keydown', 'pointerdown', 'mousedown', 'touchstart']) addEventListener(k, stop, { passive: true, capture: true });
  return go;
})();

// ---- pictures as light: each layer is stored as the square root of linear light, divided by its own maximum
const TONE = `
vec3 tone(vec3 x){ x=max(x,0.); float m=max(max(x.r,x.g),x.b),k=.72; float r=m>k?(k+(1.-k)*(1.-exp(-(m-k)/(1.-k)/1.6)))/m:1.; vec3 y=x*r; float w=clamp((m-1.)/6.,0.,.6); return mix(y,vec3(max(max(y.r,y.g),y.b)),w); }
vec3 srgb(vec3 y){ return mix(y*12.92,1.055*pow(max(y,1e-5),vec3(1./2.4))-.055,step(.0031308,y)); }
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }`;
function glView(canvas, frag, images) {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true }); if (!gl) return null;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o)); return o; };
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }')); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, 'precision highp float; uniform vec2 res;' + TONE + frag)); gl.linkProgram(p); gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p); gl.useProgram(p); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  images.forEach((im, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im); gl.uniform1i(gl.getUniformLocation(p, 't' + i), i); });
  return u => { gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform2f(gl.getUniformLocation(p, 'res'), canvas.width, canvas.height); for (const k in u) { const l = gl.getUniformLocation(p, k), v = u[k]; Array.isArray(v) ? gl['uniform' + v.length + 'f'](l, ...v) : gl.uniform1f(l, v); } gl.drawArrays(gl.TRIANGLES, 0, 3); };
}
const fallback = (canvas, src) => load(src).then(i => { canvas.width = i.width; canvas.height = i.height; canvas.getContext('2d')?.drawImage(i, 0, 0); });

// ---- hero: four lamps
const LAMPS = [['key', 'Softbox', 0, '#ffffff'], ['rim', 'Strip light', .35, '#ffffff'], ['window', 'Window', .64, '#ffe2bd'], ['env', 'Room light', .1, '#ffffff']];
const lamps = LAMPS.map(([id, name, v, color]) => ({ id, name, v, color, home: v }));
const host = $('#lamps'); host.append(el('p', { className: 'tip', textContent: 'Drag to dim a light. Click a circle to change its colour.' })); let drawMix = () => {}, seqId = 0, touched = false; host.addEventListener('pointerdown', () => { touched = true; });
for (const l of lamps) {
  const c = el('input', { type: 'color', value: l.color, id: 'c-' + l.id }), r = el('input', { type: 'range', min: 0, max: 100, value: l.v * 100, id: 'l-' + l.id });
  c.title = 'Change the colour of the ' + l.name.toLowerCase(); c.setAttribute('aria-label', l.name + ' colour');
  l.show = () => { r.value = l.v * 100; fill(r); };
  r.addEventListener('input', () => { stopSeq(); l.v = r.value / 100; fill(r); drawMix(); }); c.addEventListener('input', () => { l.color = c.value; drawMix(); });
  fill(r); const d = el('div', { className: 'lamp' }, c, el('label', { htmlFor: r.id, textContent: l.name }), r); host.append(d);
}
const seqBtn = el('button', { type: 'button', className: 'btn play', textContent: 'Play the light' }); host.append(seqBtn);
const stopSeq = () => { cancelAnimationFrame(seqId); seqId = 0; seqBtn.textContent = 'Play the light'; seqBtn.classList.remove('line'); };
// one lamp after another comes up, the way a set is lit
function playSeq() {
  if (seqId) { stopSeq(); return; }
  const t0 = performance.now(), from = lamps.map(l => l.v), ease = x => 1 - (1 - Math.min(1, Math.max(0, x))) ** 4; seqBtn.textContent = 'Stop'; seqBtn.classList.add('line');
  const order = [2, 1, 3, 0], solo = [.75, .9, 0, 0];
  const step = now => { const t = (now - t0) / 1000;
    lamps.forEach((l, i) => { const k = order.indexOf(i), out = ease(t / .7), up = ease((t - .8 - k * 1.25) / 1.5); const peak = i === 2 ? Math.max(0, 1 - Math.abs(t - 1.7) / 1.6) * .45 : 0; l.v = Math.min(1, from[i] * (1 - out) * (t < .8 ? 1 : 0) + l.home * up + peak * up); if (i === 3) l.v = Math.max(l.v, .1); l.show(); });
    drawMix(); if (t < 6.6) seqId = requestAnimationFrame(step); else { lamps.forEach(l => { l.v = l.home; l.show(); }); drawMix(); stopSeq(); } };
  seqId = requestAnimationFrame(step);
}
seqBtn.addEventListener('click', playSeq);
fetch('img/scale.json').then(r => r.json()).then(async scale => {
  const mix = $('#mix');
  try {
    const imgs = await Promise.all(lamps.map(l => load(`img/hero-${l.id}.webp`)));
    // fills the box, never crops top or bottom on wide screens, keeps the speaker in view and adds the page colour to the left side. Opaque, because browsers disagree on see-through canvases
    const draw = glView(mix, `uniform sampler2D t0,t1,t2,t3; uniform vec3 c0,c1,c2,c3; uniform float wide,edge,text;
      void main(){ vec2 uv=gl_FragCoord.xy/res; float a=res.x/res.y, ia=16./9.; vec2 s=a>ia?(wide>.5?vec2(a/ia,1.):vec2(1.,ia/a)):vec2(a/ia,1.); vec2 o=wide>.5?vec2(max(1.-s.x,.933-edge*s.x),(1.-s.y)*.5):vec2(clamp(.735-s.x*.5,0.,1.-s.x),(1.-s.y)*.4); vec2 q=o+uv*s; if(wide>.5&&q.x<0.) q.y=min(q.y-q.x*.307,1.); float e1=o.x+s.x,d1=e1-.94; if(wide>.5&&e1>1.&&q.x>.94){ q.x=.94+.06*(1.-pow(1.-min((q.x-.94)/d1,1.),d1/.06)); }
      vec3 e=texture2D(t0,q).rgb,f=texture2D(t1,q).rgb,g=texture2D(t2,q).rgb,h=texture2D(t3,q).rgb; vec3 x=e*e*c0+f*f*c1+g*g*c2+h*h*c3;
      vec3 y=srgb(tone(x))+(hash(gl_FragCoord.xy)-.5)/255.; float m=wide>.5?smoothstep(.2,.56,a>ia?q.x:uv.x)*smoothstep(.01,.2,1.-uv.y)*mix(1.,smoothstep(text-.03,text+.11,uv.x),smoothstep(1.5,1.75,a)):smoothstep(0.,.16,1.-uv.y); vec3 bg=vec3(231.,154.,148.)/255.; gl_FragColor=vec4(wide>.5?min(bg*(1.-m)+y,1.):mix(bg,y,m),1.); }`, imgs);
    if (!draw) return fallback(mix, 'img/hero.jpg');
    let raf = 0; drawMix = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; const u = { wide: innerWidth > 900 ? 1 : 0, edge: $('nav .w').getBoundingClientRect().right / mix.clientWidth, text: $('.pitch').getBoundingClientRect().right / mix.clientWidth }; lamps.forEach((l, i) => { const g = l.v ** 2 * 2.6 * scale['hero-' + l.id]; u['c' + i] = lin(l.color).map(c => c * g); }); draw(u); }); };
    const fit = () => { const d = Math.min(2, devicePixelRatio || 1), w = Math.min(2400, Math.round(mix.clientWidth * d)), h = Math.round(w * mix.clientHeight / mix.clientWidth); if (mix.width !== w || mix.height !== h) { mix.width = w; mix.height = h; } drawMix(); };
    const ro = new ResizeObserver(fit); ro.observe(mix); fit();
    // the lamps come up by themselves on every visit, as soon as the picture is on screen
    const io = new IntersectionObserver(es => { if (!es.at(-1).isIntersecting) return; io.disconnect(); setTimeout(() => { if (!seqId && !touched) playSeq(); }, 500); }, { threshold: .3 }); io.observe(mix);
  } catch (e) { fallback(mix, 'img/hero.jpg'); }

  // ---- grade
  const G = [['ev', 'Exposure', -2, 2, 0], ['hi', 'Highlights', -100, 100, 0], ['warm', 'Warmth', -100, 100, 0], ['grain', 'Film grain', 0, 100, 0]], g = {}; let drawG = () => {};
  for (const [id, name, min, max, v] of G) { g[id] = v; const r = el('input', { type: 'range', id: 'g-' + id, min, max, step: 'any', value: v }); r.value = v; fill(r); r.addEventListener('input', () => { g[id] = +r.value; fill(r); drawG(); }); r.addEventListener('dblclick', () => { r.value = g[id] = v; fill(r); drawG(); }); $('#gctl').append(el('div', {}, el('label', { htmlFor: r.id, textContent: name }), r)); }
  const near = new IntersectionObserver(async es => { if (!es.some(e => e.isIntersecting)) return; near.disconnect(); const c = $('#gr');
    try { const im = await load('img/set.webp'), draw = glView(c, `uniform sampler2D t0; uniform float s,ev,hi,warm,grain;
      void main(){ vec2 uv=gl_FragCoord.xy/res; vec3 x=texture2D(t0,uv).rgb; x*=x*s; x*=vec3(exp(warm*.28),1.,exp(-warm*.38))*exp2(ev); float l=dot(x,vec3(.2126,.7152,.0722)); x*=exp2(hi*1.5*smoothstep(.25,1.1,l));
      vec3 y=srgb(tone(x)); vec2 p=gl_FragCoord.xy; float n=(hash(p)+hash(p+71.3)+hash(p*1.7+13.1)-1.5)*.7+(hash(floor(p*.5)+5.)-.5)*.4; float ly=dot(y,vec3(.3,.6,.1)); y+=n*grain*.16*(1.-abs(ly*2.-1.)*.6); gl_FragColor=vec4(y,1.); }`, [im]);
      if (!draw) return fallback(c, 'img/set.jpg'); let raf = 0; drawG = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw({ s: scale.set, ev: g.ev, hi: g.hi / 100, warm: g.warm / 100, grain: g.grain / 100 }); }); }; drawG();
    } catch (e) { fallback(c, 'img/set.jpg'); } }, { rootMargin: '900px' }); near.observe($('#gr'));
}).catch(() => fallback($('#mix'), 'img/hero.jpg'));

// ---- noise
const cmp = $('#cmp'), cut = $('#cut'), setCut = v => { cut.value = v; fill(cut); cmp.style.setProperty('--x', v + '%'); };
cut.addEventListener('input', () => setCut(cut.value));
const dragCut = e => { const r = cmp.getBoundingClientRect(); setCut(Math.min(100, Math.max(0, (e.clientX - r.left) / r.width * 100))); };
cmp.addEventListener('dragstart', e => e.preventDefault()); cmp.addEventListener('pointerdown', e => { cmp.setPointerCapture(e.pointerId); dragCut(e); }); cmp.addEventListener('pointermove', e => { if (cmp.hasPointerCapture(e.pointerId)) dragCut(e); });
for (const n of [1, 4, 16, 64]) { const b = el('button', { type: 'button', textContent: n }); b.setAttribute('aria-pressed', n === 4); b.setAttribute('aria-label', n === 1 ? '1 sample' : n + ' samples'); b.addEventListener('click', async () => { await Promise.all([load(`img/n${n}.webp`), load(`img/d${n}.webp`)]); $('#noisy').src = `img/n${n}.webp`; $('#clean').src = `img/d${n}.webp`; $('#nl').textContent = n === 1 ? '1 sample' : n + ' samples'; for (const o of $('#seg').children) o.setAttribute('aria-pressed', o === b); }); $('#seg').append(b); }
setCut(50);

// ---- materials
const MATS = ['Orange plastic', 'Satin metal', 'Polished brass', 'Tinted glass', 'Soft grey', 'Blue lacquer'];
const wide = matchMedia('(min-width:901px) and (min-height:600px)'), matPin = () => dyn && wide.matches;
MATS.forEach((name, i) => {
  const im = el('img', { src: `img/m${i}.webp`, alt: `Ribbed speaker in ${name.toLowerCase()}`, width: 800, height: 800, className: i === 3 ? 'on' : '' }); if (i !== 3) im.setAttribute('aria-hidden', 'true'); $('#matbig').append(im);
  const b = el('button', { type: 'button' }, el('img', { src: `img/m${i}s.webp`, alt: '', width: 240, height: 240 }), name); b.setAttribute('aria-pressed', i === 3);
  b.addEventListener('click', () => { if (matPin()) { const r = $('#materials .pin'), st = r.firstElementChild, t = r.getBoundingClientRect().top + scrollY - (innerHeight - st.offsetHeight) / 2; glideTo(t + (r.offsetHeight - st.offsetHeight) * i / 5); return; } [...$('#matbig').children].forEach((c, k) => { c.classList.toggle('on', k === i); k === i ? c.removeAttribute('aria-hidden') : c.setAttribute('aria-hidden', 'true'); }); [...$('#mats').children].forEach(c => c.setAttribute('aria-pressed', c === b)); }); $('#mats').append(b);
});

// ---- camera move: one video, and the scroll position decides where in it we are. It is packed so that any picture can be shown at once
const turn = $('#turn'), grain = $('#grain'), tplay = $('#tplay'); let turnTo = 0, turnOn = false, running = false, mid = false, glideBack = false;
const shake = () => { grain.style.backgroundPosition = `${Math.random() * 256 | 0}px ${Math.random() * 256 | 0}px`; };
const seekT = () => { if (!turnOn || running || turn.seeking) return; let t = turnTo * (turn.duration - .04); const d = t - turn.currentTime; if (Math.abs(d) < .012) { glideBack = false; return; } if (glideBack && Math.abs(d) > .1) t = turn.currentTime + d * .14; turn.currentTime = t; shake(); };
// the button plays it from the start; scrolling takes over again, gently, when it has stopped
const runT = on => { if (on === running) return; running = on; tplay.textContent = on ? 'Pause' : 'Play'; if (!on) { turn.pause(); glideBack = true; return; } if (!mid) turn.currentTime = 0; mid = true; turn.play().catch(() => runT(false)); const f = () => { if (running) { shake(); setTimeout(f, 42); } }; f(); };
tplay.addEventListener('click', () => { if (turnOn) runT(!running); }); turn.addEventListener('ended', () => { mid = false; runT(false); });
new IntersectionObserver(es => { if (!es.at(-1).isIntersecting) { runT(false); mid = false; } }, { threshold: .1 }).observe(turn);
turn.addEventListener('seeked', seekT);
{ const c = el('canvas', { width: 256, height: 256 }), x = c.getContext('2d'), d = x.createImageData(256, 256); for (let i = 0; i < d.data.length; i += 4) { const v = 128 + (Math.random() + Math.random() + Math.random() - 1.5) * 150; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); grain.style.backgroundImage = `url(${c.toDataURL()})`; }
// fetched whole a little ahead, so no jump has to wait for the network
const ahead = new IntersectionObserver(async es => { if (!es.at(-1).isIntersecting) return; ahead.disconnect(); const src = innerWidth < 700 ? 'img/film-small.mp4?v=2' : 'img/film.mp4?v=2'; try { turn.src = URL.createObjectURL(await (await fetch(src)).blob()); } catch { turn.src = src; } turn.addEventListener('loadeddata', () => { turnOn = true; tplay.hidden = false; seekT(); }, { once: true }); turn.load(); }, { rootMargin: '2500px' }); ahead.observe(turn);

// ---- setups
const SETUPS = [['Classic softbox', 'A safe start for any product'], ['High key white', 'Bright and nearly shadowless, for web shops'], ['Low key black', 'Dark set, light along the edges'], ['Edge highlights', 'Crisp lines on glossy shapes'], ['Window light', 'Warm afternoon sun through a window'], ['Leafy sunset', 'Low sun breaking through leaves'], ['Colour gels', 'Teal and orange from the sides'], ['Top-down flat lay', 'Straight from above']];
const film = $('#film'); let glide = false, pace = 1; SETUPS.forEach(([n, t], i) => film.append(el('figure', {}, el('img', { src: `img/s${i}.webp`, alt: `The speaker in the ${n} setup`, width: 640, height: 480, loading: 'lazy' }), el('figcaption', {}, el('b', { textContent: n }), t))));
const slide = d => glide ? glideTo(scrollY + d * (film.firstChild.offsetWidth + 16) * pace) : film.scrollBy({ left: d * (film.firstChild.offsetWidth + 16) * 2, behavior: still.matches ? 'auto' : 'smooth' }); const ends = () => { const m = film.scrollWidth - film.clientWidth; $('#prev').disabled = film.scrollLeft < 4; $('#next').disabled = film.scrollLeft > m - 4; }; film.addEventListener('scroll', ends, { passive: true }); requestAnimationFrame(ends); $('#prev').addEventListener('click', () => slide(-1)); $('#next').addEventListener('click', () => slide(1)); film.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); slide(d / 2); } });

// ---- scroll: one loop eases every scroll-driven part towards where the page is
if (dyn) {
  const clamp = x => Math.min(1, Math.max(0, x)), soft = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  const through = p => { const st = p.firstElementChild, r = p.getBoundingClientRect(); return clamp((innerHeight - st.offsetHeight) / 2 / (r.height - st.offsetHeight) - r.top / (r.height - st.offsetHeight)); };  // 0 when the stage sticks, 1 when it lets go
  const pass = e => { const r = e.getBoundingClientRect(); return clamp((innerHeight - r.top) / (innerHeight + r.height)); };  // 0 when it enters below, 1 when it has left above
  const matP = $('#materials .pin'), setP = $('#setups .pin'), wrap = $('#gwrap'), mix = $('#mix'), imgs = [...$('#matbig').children], mbtn = [...$('#mats').children], figs = [...film.children];
  let touched = false; cmp.addEventListener('pointerdown', () => { touched = true; }); cut.addEventListener('input', () => { touched = true; });
  const parts = [
    [() => clamp(scrollY / $('#top').offsetHeight), v => { mix.style.transform = wide.matches && !still.matches ? `translateY(${v * 22}%) scale(${1 + v * .16})` : ''; }],
    [() => pass(cmp), v => { if (!touched) setCut(88 - 76 * soft((v - .18) / .55)); cmp.style.transform = wide.matches && !still.matches ? `translateY(${(.5 - v) * 90}px)` : ''; }],
    [() => through(matP), v => { if (!wide.matches) { imgs.forEach(m => { m.style.clipPath = ''; }); return; } const x = v * 5, on = Math.round(x); imgs.forEach((m, k) => { const f = k ? soft((x - k + 1 - .22) / .56) : 1; m.style.clipPath = `inset(0 0 ${(1 - f) * 100}%)`; k === on ? m.removeAttribute('aria-hidden') : m.setAttribute('aria-hidden', 'true'); }); mbtn.forEach((b, k) => b.setAttribute('aria-pressed', k === on)); }],
    [() => { const r = turn.getBoundingClientRect(); return clamp((.95 - (r.top + r.height / 2) / innerHeight) / .9); }, v => { turnTo = v; if (!running) mid = false; seekT(); }],
    [() => through(setP), v => { if (!glide) return; film.scrollLeft = v * (film.scrollWidth - film.clientWidth); figs.forEach(f => { const r = f.getBoundingClientRect(); f.style.setProperty('--ox', ((r.left + r.width / 2) / innerWidth - .5) * 60 + '%'); }); }],
    [() => pass(wrap), v => { const o = still.matches ? 0 : 1 - soft(v / .42); wrap.style.setProperty('--gi', o * wrap.offsetWidth * .16 + 'px'); wrap.style.setProperty('--gr', o * 28 + 'px'); }],
  ].map(([read, draw]) => ({ read, draw, at: null }));
  let raf = 0; const tick = () => { raf = 0; let busy = false; for (const p of parts) { const to = p.read(); if (p.at === null) p.at = to; else { const d = to - p.at; if (!d) continue; p.at = still.matches || Math.abs(d) < .0004 ? to : p.at + d * .16; busy ||= p.at !== to; } p.draw(p.at); } if (busy) raf = requestAnimationFrame(tick); };
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };
  const fit = () => { glide = wide.matches; pace = Math.min(.6, innerHeight * .9 / Math.max(1, film.scrollWidth - film.clientWidth)); for (const [p, travel] of [[matP, innerHeight * 1.5], [setP, (film.scrollWidth - film.clientWidth) * pace]]) { const st = p.firstElementChild; p.style.height = glide ? st.offsetHeight + travel + 'px' : ''; st.style.top = glide ? (innerHeight - st.offsetHeight) / 2 + 'px' : ''; } parts.forEach(p => { p.at = null; }); kick(); };
  addEventListener('scroll', kick, { passive: true }); addEventListener('resize', fit); document.fonts?.ready.then(fit); fit();
}

// ---- shortcuts
const KEYS = { 'Find and undo': 'Ctrl+K|Search everything;?|Show this list;Ctrl+Z|Undo;Ctrl+Shift+Z|Redo;Ctrl+S|Save the scene;Ctrl+O|Open a scene', 'Objects': 'G|Move;R|Rotate;S|Scale;F|Frame the selection;Shift+D|Duplicate;H|Hide or show;Alt+H|Show everything;Delete|Remove;Esc|Deselect', 'Camera': '1 to 6|Ready-made views;Home|Frame the whole scene;T|Turntable;I|Add a camera key;Space|Play the animation', 'View and render': 'F12|Render;P|Pause path tracing;V|Split view;O|Overlays;L|Hold to see it without the look;D|Hold to see it before denoising' };
for (const [h, s] of Object.entries(KEYS)) $('#keys').append(el('div', {}, el('h3', { textContent: h }), ...s.split(';').map(x => { const [k, t] = x.split('|'); return el('p', {}, el('span', { textContent: t }), el('kbd', { textContent: k })); })));

// ---- screenshots open on top of the page; on a phone they are shown large and can be moved sideways
{ const box = $('#zoom'), im = box.querySelector('img'), pan = box.querySelector('div'), links = [...document.querySelectorAll('#app a')]; let at = 0;
  const big = (on, x = .5, y = .5) => { box.classList.toggle('big', on); pan.scrollLeft = (pan.scrollWidth - pan.clientWidth) * x; pan.scrollTop = (pan.scrollHeight - pan.clientHeight) * y; };
  const show = k => { at = (k + links.length) % links.length; const a = links[at]; im.src = a.getAttribute('href'); im.alt = a.querySelector('img').alt; box.querySelector('p').textContent = `${a.dataset.name}, ${at + 1} of ${links.length}`; im.decode().catch(() => {}).then(() => big(false, innerWidth > 720 ? .5 : [.45, 0, .5, 1][at], 0)); };
  links.forEach((a, k) => a.addEventListener('click', e => { if (e.ctrlKey || e.metaKey || e.shiftKey || !box.showModal) return; e.preventDefault(); box.showModal(); show(k); }));
  $('#zprev').addEventListener('click', () => show(at - 1)); $('#znext').addEventListener('click', () => show(at + 1));
  box.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); show(at + d); } });
  im.addEventListener('click', e => { const r = im.getBoundingClientRect(); big(!box.classList.contains('big'), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); });
  box.addEventListener('click', e => { if (e.target === box || e.target === pan) box.close(); }); }
{ const m = $('#menu'); m.addEventListener('click', e => { if (e.target.closest('a')) m.open = false; }); addEventListener('pointerdown', e => { if (m.open && !m.contains(e.target)) m.open = false; }); addEventListener('keydown', e => { if (e.key === 'Escape') m.open = false; }); }
}
