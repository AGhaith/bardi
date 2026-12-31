// Reporting a mirage: a screen of its own, the same in the app and on a shared page. People mark what is wrong on the slide itself, then say why.
// Two pages: /<id>/report is ours and talks to the service. /<id>/marks is the mirage with a layer on top for marking; it stays locked in like /<id>/deck.

/** Runs on top of a mirage that somebody else made, so what it says is checked by whoever listens. A mark is a place on a slide, as parts of its width and height. */
const LAYER = String.raw`(() => {
  const all = () => [...document.querySelectorAll('.stage > .slide')], at = () => Math.max(0, all().findIndex(s => s.classList.contains('is-active'))), area = () => document.querySelector('.stage').getBoundingClientRect();
  const host = document.createElement('div'), root = host.attachShadow({ mode: 'closed' }), MOST = 8, SVG = 'http://www.w3.org/2000/svg';
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;touch-action:none;user-select:none;-webkit-user-select:none;cursor:crosshair';
  root.innerHTML = '<style>svg.dim{position:absolute;inset:0;width:100%;height:100%;transition:opacity .28s}svg.none{opacity:0}.dim g rect{transition:opacity .2s}@starting-style{.dim g rect{opacity:0}}section div,.near{position:absolute;box-sizing:border-box;border-radius:10px;pointer-events:none}'
    + '.near{border:2px solid #ffd58a;box-shadow:0 0 0 1.5px #191917b3,inset 0 0 0 1.5px #191917b3;background:#ffd58a24;opacity:0;transition:left .14s cubic-bezier(.23,1,.32,1),top .14s cubic-bezier(.23,1,.32,1),width .14s cubic-bezier(.23,1,.32,1),height .14s cubic-bezier(.23,1,.32,1),opacity .14s}.near.on{opacity:1}.near.drag{transition:opacity .14s;background:none;border-width:3px}'
    + '.mark{border:3px solid #ffcb70;box-shadow:0 0 0 2px #191917cc,0 0 34px #ffcb7059;transition:opacity .16s,transform .16s cubic-bezier(.23,1,.32,1),box-shadow .2s}.mark.sel{box-shadow:0 0 0 2px #191917cc,0 0 0 5px #ffcb7066,0 0 44px #ffcb7080}.mark.gone{opacity:0;transform:scale(.97)}.new{animation:in .26s cubic-bezier(.23,1,.32,1)}.seen{animation:seen .7s cubic-bezier(.23,1,.32,1)}'
    + '.mark i{position:absolute;width:13px;height:13px;box-sizing:border-box;border-radius:50%;background:#fff6e4;border:3px solid #ffcb70;box-shadow:0 0 0 2px #191917cc;opacity:0;transform:scale(.6);transition:opacity .14s,transform .14s cubic-bezier(.23,1,.32,1)}.sel i{opacity:1;transform:none}.mark i:nth-of-type(1){right:-8px;top:-8px}.mark i:nth-of-type(2){right:-8px;bottom:-8px}.mark i:nth-of-type(3){left:-8px;bottom:-8px}'
    + '.mark b{position:absolute;left:-13px;top:-14px;height:28px;display:flex;border-radius:14px;overflow:hidden;background:#ffcb70;color:#191917;font:700 14px/28px system-ui,sans-serif;box-shadow:0 0 0 2px #191917cc}b span{min-width:28px;text-align:center}b svg{width:0;height:28px;opacity:0;stroke:#191917;stroke-width:2;stroke-linecap:round;transition:width .18s cubic-bezier(.23,1,.32,1),opacity .14s}.sel b svg,.over b svg{width:28px;opacity:1}b.off svg{background:#ffe3b0}'
    + '@keyframes in{from{opacity:0;transform:scale(1.05)}}@keyframes seen{35%{transform:scale(1.04);box-shadow:0 0 0 2px #191917cc,0 0 0 9px #ffcb7080,0 0 60px #ffcb70}}@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}</style>'
    + '<svg class="dim none"><mask id="m"><rect width="100%" height="100%" fill="#fff"/><g></g></mask><rect width="100%" height="100%" fill="#0b0a08" opacity=".62" mask="url(#m)"/></svg><section></section><div class="near"></div>';
  const [dim, list, near] = ['.dim', 'section', '.near'].map(s => root.querySelector(s)), holes = dim.querySelector('g'), parts = new Map(); // mark -> what shows it
  let marks = [], locked = false, held = null, said = '', chosen = null, under = null, past = [], draft = null;
  const box = m => { const s = area(); return { left: s.left + m.x * s.width, top: s.top + m.y * s.height, width: m.w * s.width, height: m.h * s.height }; };
  const put = (el, r) => { for (const k in r) el.style[k] = r[k] + 'px'; return el; };
  const cut = (hole, r) => { for (const [k, v] of [['x', r.left], ['y', r.top], ['width', r.width], ['height', r.height], ['rx', 10], ['fill', '#000']]) hole.setAttribute(k, v); return hole; };
  const leave = (m, at) => { const p = parts.get(m); parts.delete(m); p.hole.style.opacity = 0; p.el.classList.add('gone'); setTimeout(() => { p.hole.remove(); p.el.remove(); }, at ? 0 : 200); };
  const make = m => {
    const el = document.createElement('div'), hole = document.createElementNS(SVG, 'rect');
    el.className = 'mark new'; el.innerHTML = '<i></i><i></i><i></i><b><span></span><svg viewBox="0 0 28 28"><path d="M9 9.5l9 9M18 9.5l-9 9"/></svg></b>';
    el.onanimationend = () => el.classList.remove('new', 'seen');
    list.append(el); holes.append(hole); parts.set(m, { el, hole, tag: el.querySelector('b') });
  };
  const draw = () => {
    const slide = at() + 1, here = marks.filter(m => m.slide === slide);
    for (const m of [...parts.keys()]) if (!here.includes(m)) leave(m, m.slide !== slide);
    dim.classList.toggle('none', !here.length && !draft);
    for (const m of here) {
      if (!parts.has(m)) make(m);
      const { el, hole, tag } = parts.get(m), r = box(m);
      put(el, r); cut(hole, r);
      tag.firstChild.textContent = marks.indexOf(m) + 1;
      tag.style.left = Math.max(-13, -r.left) + 'px'; tag.style.top = Math.max(-14, -r.top) + 'px';
      el.classList.toggle('sel', m === chosen); el.classList.toggle('over', m === under?.m); tag.classList.toggle('off', m === under?.m && under.kind === 'off');
    }
  };
  const bare = m => ({ slide: m.slide, x: m.x, y: m.y, w: m.w, h: m.h }), same = (a, b) => ['slide', 'x', 'y', 'w', 'h'].every(k => a[k] === b[k]);
  const tell = () => { const now = JSON.stringify({ slide: at() + 1, slides: all().length, marks: marks.map(bare), undo: past.length > 0 }); if (now !== said) parent.postMessage(JSON.parse(said = now), '*'); };
  const keep = () => past.push(marks.map(bare)), take = next => { marks = next.map(n => marks.find(m => same(m, n)) || bare(n)); if (!marks.includes(chosen)) chosen = null; under = null; };
  const drop = m => { keep(); marks = marks.filter(o => o !== m); if (chosen === m) chosen = null; under = null; draw(); tell(); };
  const as = (r, air = 6) => { // inside the slide, with some air around it
    const s = area(), l = Math.min(s.right - 12, Math.max(s.left, r.left - air)), t = Math.min(s.bottom - 12, Math.max(s.top, r.top - air)), w = Math.min(s.right, r.right + air) - l, h = Math.min(s.bottom, r.bottom + air) - t, part = n => Math.min(1, Math.max(0, n));
    return { slide: at() + 1, x: part((l - s.left) / s.width), y: part((t - s.top) / s.height), w: part(Math.max(.01, w / s.width)), h: part(Math.max(.01, h / s.height)) };
  };
  const words = el => { // a line of text is as wide as its words, not as the place it has
    const look = getComputedStyle(el);
    if (!el.textContent.trim() || el.querySelector('img,svg,video,canvas,table') || look.backgroundImage !== 'none' || !/^(rgba\(.*, 0\)|transparent)$/.test(look.backgroundColor) || parseFloat(look.borderTopWidth) + parseFloat(look.borderLeftWidth)) return null;
    const range = document.createRange(); range.selectNodeContents(el); return range.getBoundingClientRect();
  };
  const thing = (x, y) => { // what somebody means with a click there: a whole line, picture or panel, not one word in it and not the background
    const slide = all()[at()], s = area(), size = r => r.width * r.height / (s.width * s.height);
    for (let el of document.elementsFromPoint(x, y)) {
      if (el === host || el === slide || !slide?.contains(el)) continue;
      const drawing = el.closest('svg');
      if (drawing && size(drawing.getBoundingClientRect()) < .6) el = drawing;
      else while (!drawing && getComputedStyle(el).display.startsWith('inline') && !/^(IMG|VIDEO|CANVAS)$/.test(el.tagName) && el.parentElement !== slide) el = el.parentElement;
      const r = !drawing && words(el) || el.getBoundingClientRect();
      if (size(r) > 0 && size(r) < .6 && x > r.left - 12 && x < r.right + 12 && y > r.top - 12 && y < r.bottom + 12) return as(r);
    }
    return as({ left: x - 60, right: x + 60, top: y - 40, bottom: y + 40 });
  };
  /** What is there of the marks: { m, kind } with 'off' for the cross, 'size' for an edge (dx and dy say which) and 'move' for the inside. */
  const hit = e => {
    const touch = e.pointerType === 'touch', x = e.clientX, y = e.clientY, near = touch ? 18 : 8, here = marks.filter(m => m.slide === at() + 1).sort((a, b) => (b === chosen) - (a === chosen) || a.w * a.h - b.w * b.h);
    for (const m of here) if (m === chosen || m === under?.m) { const r = parts.get(m)?.tag.firstChild.getBoundingClientRect(), more = touch ? 9 : 2; if (r && x > r.right && x < r.right + 28 + more && y > r.top - more && y < r.bottom + more) return { m, kind: 'off' }; }
    for (const m of here) {
      const r = box(m), right = r.left + r.width, bottom = r.top + r.height, p = parts.get(m)?.tag.getBoundingClientRect();
      if (p && x > p.left && x < p.right && y > p.top && y < p.bottom) return { m, kind: 'move' };
      if (x < r.left - near || x > right + near || y < r.top - near || y > bottom + near) continue;
      const [ix, iy] = [r.width, r.height].map(n => Math.min(near, n / 4)), dx = x > right - ix ? 1 : x < r.left + ix ? -1 : 0, dy = y > bottom - iy ? 1 : y < r.top + iy ? -1 : 0;
      if ((dx || dy) && (!touch || m === chosen)) return { m, kind: 'size', dx, dy };
      if (x >= r.left && x <= right && y >= r.top && y <= bottom) return { m, kind: 'move' };
    }
    return null;
  };
  const shape = t => !t ? marks.length < MOST ? 'crosshair' : 'default' : t.kind === 'off' ? 'pointer' : t.kind === 'move' ? held ? 'grabbing' : 'grab' : !t.dx ? 'ns-resize' : !t.dy ? 'ew-resize' : t.dx === t.dy ? 'nwse-resize' : 'nesw-resize';
  const drawn = e => as({ left: Math.min(held.x, e.clientX), right: Math.max(held.x, e.clientX), top: Math.min(held.y, e.clientY), bottom: Math.max(held.y, e.clientY) }, 0);
  const plan = d => { if (d) { if (!draft) holes.append(draft = document.createElementNS(SVG, 'rect')); cut(draft, box(d)); } else { draft?.remove(); draft = null; } dim.classList.toggle('none', !d && !marks.some(m => m.slide === at() + 1)); };
  const rest = () => { held = null; plan(null); near.classList.remove('on', 'drag'); };
  const cancel = () => { if (held?.moved && held.t && held.t.kind !== 'off') { Object.assign(held.t.m, held.was); past.pop(); } rest(); draw(); tell(); };
  const change = e => { // moves or sizes the held mark
    const s = area(), { t, was } = held, dx = (e.clientX - held.x) / s.width, dy = (e.clientY - held.y) / s.height, clamp = (n, a, b) => Math.max(a, Math.min(b, n)), [sw, sh] = [Math.min(was.w, 18 / s.width), Math.min(was.h, 18 / s.height)];
    if (t.kind === 'move') Object.assign(t.m, { x: clamp(was.x + dx, 0, 1 - was.w), y: clamp(was.y + dy, 0, 1 - was.h) });
    else {
      const [l, r] = [t.dx < 0 ? clamp(was.x + dx, 0, was.x + was.w - sw) : was.x, t.dx > 0 ? clamp(was.x + was.w + dx, was.x + sw, 1) : was.x + was.w], [a, b] = [t.dy < 0 ? clamp(was.y + dy, 0, was.y + was.h - sh) : was.y, t.dy > 0 ? clamp(was.y + was.h + dy, was.y + sh, 1) : was.y + was.h];
      Object.assign(t.m, { x: l, y: a, w: Math.min(1, r - l), h: Math.min(1, b - a) });
    }
  };
  const hear = (name, work) => host.addEventListener(name, e => { e.stopPropagation(); if (!locked) work(e); });
  hear('pointerdown', e => {
    if (e.button || held) return;
    const t = hit(e);
    held = { id: e.pointerId, x: e.clientX, y: e.clientY, t, was: t && bare(t.m), moved: false };
    if (t && t.kind !== 'off') { chosen = t.m; near.classList.remove('on'); draw(); }
    host.setPointerCapture(e.pointerId); host.style.cursor = shape(t);
  });
  hear('pointermove', e => {
    if (held) {
      if (e.pointerId !== held.id || held.t?.kind === 'off') return;
      if (!held.moved) { if (Math.hypot(e.clientX - held.x, e.clientY - held.y) <= (held.t ? 3 : 10)) return; held.moved = true; if (held.t) keep(); }
      if (held.t) { change(e); return draw(); }
      if (marks.length >= MOST) return;
      const d = drawn(e); near.classList.add('on', 'drag'); put(near, box(d)); return plan(d);
    }
    if (e.pointerType === 'touch') return;
    const t = hit(e), open = !t && marks.length < MOST;
    if (t?.m !== under?.m || t?.kind !== under?.kind) { under = t; draw(); }
    host.style.cursor = shape(t);
    if (open) { const r = box(thing(e.clientX, e.clientY)); if (!near.classList.contains('on')) { near.style.transition = 'none'; put(near, r); near.offsetWidth; near.style.transition = ''; } else put(near, r); }
    near.classList.toggle('on', open);
  });
  hear('pointerup', e => {
    if (!held || e.pointerId !== held.id) return;
    const { t, moved } = held, m = t || marks.length >= MOST ? null : moved ? drawn(e) : thing(e.clientX, e.clientY);
    rest();
    if (t?.kind === 'off') { if (hit(e)?.kind === 'off') return drop(t.m); }
    else if (m) { keep(); marks = [...marks, m]; chosen = m; }
    else if (!t) chosen = null;
    under = e.pointerType === 'touch' ? null : hit(e); host.style.cursor = shape(under);
    draw(); tell();
  });
  hear('pointercancel', cancel);
  hear('pointerleave', () => { if (!held) { near.classList.remove('on'); under = null; draw(); } });
  for (const name of ['click', 'dblclick', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'contextmenu', 'wheel']) host.addEventListener(name, e => e.stopPropagation());
  const key = (name, meta) => { // whether it did something
    if (locked) return false;
    if (name === 'Escape' && (held || chosen)) { if (held) cancel(); chosen = null; draw(); return true; }
    if (/^(Delete|Backspace)$/.test(name) && chosen && !held) { drop(chosen); return true; }
    if (meta && name.toLowerCase() === 'z') { if (past.length && !held) { take(past.pop()); draw(); tell(); } return true; }
    return false;
  };
  addEventListener('message', e => {
    if (e.source !== parent || !e.data) return;
    if ('locked' in e.data) { locked = e.data.locked; if (held) cancel(); chosen = under = null; host.style.cursor = locked ? 'default' : 'crosshair'; near.classList.remove('on'); }
    if (e.data.marks) { if (!locked || marks.length) keep(); take(e.data.marks); }
    if (e.data.go) window.show?.(Math.min(all().length, Math.max(1, e.data.go)) - 1);
    if (e.data.key && key(e.data.key, true)) return;
    draw(); tell();
    parts.get(marks[e.data.seen])?.el.classList.add('seen');
  });
  addEventListener('keydown', e => { if (key(e.key, e.metaKey || e.ctrlKey)) { e.preventDefault(); e.stopImmediatePropagation(); } else if (e.key === 'Escape') { e.stopImmediatePropagation(); parent.postMessage({ close: true }, '*'); } }, true);
  addEventListener('resize', draw);
  new MutationObserver(() => { if (JSON.parse(said || '{}').slide !== at() + 1) { near.classList.remove('on'); chosen = under = null; draw(); tell(); } }).observe(document.querySelector('.stage'), { subtree: true, attributes: true, attributeFilter: ['class'] });
  document.documentElement.append(host);
  draw(); tell();
})()`;

const inScript = value => JSON.stringify(value).replaceAll('<', '\\u003c');

/** The mirage with the layer. It is fetched and written into this page, so that nothing has to be unpacked here. */
export const marksPage = id => `<!doctype html><meta charset="utf-8"><style>html{background:#151513}</style><script>fetch('/${id}/deck').then(r=>{if(!r.ok)throw 0;return r.text()}).then(t=>{document.open();document.write(t+'<script>'+${inScript(LAYER)}+'<\\/script>');document.close()}).catch(()=>parent.postMessage({failed:true},'*'))</script>`;

/** The screen around it. `title` is already safe to put into a page. */
export const reportPage = ({ id, title, service, nonce }) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Report ${title}</title><style>
@font-face{font-family:Bricolage;src:url(/bricolage-grotesque-latin.woff2) format("woff2");font-weight:200 800;font-display:swap}
*{box-sizing:border-box;margin:0}[hidden]{display:none!important}html,body{height:100%;overflow:hidden}
body{--ease:cubic-bezier(.32,.72,0,1);--w:min(100vw - 64px,(100dvh - 212px)*16/9);background:radial-gradient(120% 90% at 50% 112%,#4a3520 0,#241c15 42%,#171411 78%);color:#fbf3e6;font:400 16px/1.45 Bricolage,system-ui,sans-serif;-webkit-text-size-adjust:100%}
h1{font-size:clamp(24px,2.6vw,36px);line-height:1.05;letter-spacing:-.025em;font-weight:600;text-wrap:balance}h1:focus{outline:0}p{color:#d6c8b4;text-wrap:pretty}
button{font:600 15px/1 Bricolage,system-ui,sans-serif;color:inherit;background:none;border:0;height:46px;padding:0 22px;border-radius:23px;cursor:pointer;white-space:nowrap;transition:background .18s,transform .16s cubic-bezier(.23,1,.32,1),opacity .18s}button:active{transform:scale(.97)}button:disabled{opacity:.35;cursor:default}
:focus-visible{outline:2px solid #ebbe70;outline-offset:3px}.main{background:#ebbe70;color:#191917}.line{border:1px solid #ffe8c840}
@media(hover:hover){.main:hover:not(:disabled){background:#f3d194}.line:hover:not(:disabled),.round:hover:not(:disabled){background:#ffecd01f}}
.round{width:46px;padding:0;display:grid;place-items:center;flex:none}.round svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
header{position:fixed;inset:0 0 auto;height:104px;padding:0 84px;display:grid;align-content:center;justify-items:center;gap:6px;text-align:center}#close{position:fixed;right:20px;top:20px;z-index:3}
#stage{position:fixed;left:50%;top:104px;width:var(--w);aspect-ratio:16/9;margin-left:calc(var(--w)/-2);border-radius:16px;overflow:hidden;background:#151513;box-shadow:0 0 0 1px #ffe8c82e,0 40px 90px -30px #000c;transform-origin:0 0;transition:transform .62s var(--ease)}
#stage iframe{width:100%;height:100%;border:0;display:block;opacity:0;transition:opacity .5s}#stage.here iframe{opacity:1}#stage .wait{position:absolute;inset:0;display:grid;place-content:center}.here .wait{display:none!important}
nav{position:fixed;inset:auto 0 0;height:108px;padding:0 32px;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:16px}nav div{display:flex;align-items:center;gap:6px}#at{min-width:64px;text-align:center;font-variant-numeric:tabular-nums}#next{grid-column:3;justify-self:end}nav div{grid-column:2}#undo{justify-self:start}
header,nav{transition:opacity .3s,transform .5s var(--ease)}
form{position:fixed;right:0;top:0;bottom:0;width:min(420px,40vw);padding:84px 40px 40px 8px;display:grid;align-content:safe center;gap:18px;overflow-y:auto;scrollbar-width:none;opacity:0;visibility:hidden;transform:translateX(48px);transition:opacity .3s,transform .5s var(--ease),visibility 0s .5s}
.say header,.say nav{opacity:0;visibility:hidden;transition:opacity .2s,visibility 0s .2s}.say form{opacity:1;visibility:visible;transform:none;transition:opacity .4s .16s,transform .62s var(--ease)}
.say #stage{transform:translate(var(--dx),var(--dy)) scale(var(--s))}
textarea{width:100%;height:168px;padding:14px 16px;border:1px solid #ffe8c859;border-radius:16px;background:#ffecd014;color:inherit;font:inherit;resize:none}textarea::placeholder{color:#c3b49e}textarea:focus{outline:2px solid #ebbe70;outline-offset:-1px}
ul{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:8px}li{display:flex;align-items:center;border-radius:18px;background:#ffecd01c}li button{height:36px;font-size:14px}li button:first-child{padding:0 4px 0 6px;display:flex;align-items:center;gap:8px}li b{min-width:24px;padding:0 6px;border-radius:12px;background:#ffcb70;color:#191917;font-size:13px;line-height:24px}li button:last-child{width:36px;padding:0 4px 2px 0;font-size:20px;font-weight:400}
.row{display:flex;gap:8px}#error{color:#ffb5a0}#error:empty{display:none}small{font-size:14px;line-height:1.4;color:#c3b49e}
.tick{width:64px;height:64px;fill:none;stroke:#ebbe70;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}.tick circle{opacity:.35}.tick path{stroke-dasharray:32;animation:tick .6s .2s cubic-bezier(.23,1,.32,1) backwards}@keyframes tick{from{stroke-dashoffset:32}}
@media(max-width:760px),(max-aspect-ratio:1/1){body{--w:100vw}header{height:128px;padding:16px 64px 0 20px;justify-items:start;text-align:left}#close{right:10px;top:12px}#stage{top:136px;border-radius:0}nav{height:auto;padding:0 16px max(20px,env(safe-area-inset-bottom));grid-template-columns:auto 1fr}nav div{grid-column:1}#next{grid-column:2}#undo{position:absolute;right:16px;bottom:calc(100% + 12px)}
form{left:0;top:calc(136px + 56.25vw);width:auto;padding:22px 20px max(20px,env(safe-area-inset-bottom));align-content:start}.say #stage{transform:translateY(-68px)}.say form{transform:translateY(-68px);bottom:-68px}textarea{height:112px}}
@media(max-width:360px){nav{padding-inline:8px 12px;gap:4px}#at{min-width:52px}#next{padding:0 16px}}
@media(max-height:480px) and (min-aspect-ratio:1/1){body{--w:min(100vw - 64px,(100dvh - 140px)*16/9)}header{height:68px;gap:2px}header h1{font-size:22px}header p{font-size:14px}#close{top:10px}#stage{top:72px}nav{height:68px}form{padding:20px 72px 20px 8px;gap:12px}form h1{font-size:22px}textarea{height:84px}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition-duration:.01s!important;transition-delay:0s!important}}
</style><body>
<header><h1 id="ask" tabindex="-1">Show us what is wrong</h1><p id="how" role="status">Click anything on the slide, or draw a box around it.</p></header>
<button id="close" class="round" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
<div id="stage"><p class="wait" role="status">Opening the mirage</p><iframe src="/${id}/marks" title="${title}" sandbox="allow-scripts"></iframe></div>
<nav aria-label="Slides"><button id="undo" class="line" hidden>Undo</button><div><button id="prev" class="round" aria-label="Slide before" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><span id="at" aria-live="polite"></span><button id="forth" class="round" aria-label="Next slide" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></div><button id="next" class="line">Skip marking</button></nav>
<form><h1 id="why" tabindex="-1">What is wrong with it?</h1><ul id="marks" aria-label="What you marked"></ul><textarea maxlength="1000" required aria-labelledby="why" placeholder="It uses my photo without asking"></textarea><p id="error" role="alert"></p><div class="row"><button class="main" id="send">Send report</button><button type="button" class="line" id="again">Back</button></div><small>Only the people who run Bardi read this. We do not keep who you are.</small></form>
<script nonce="${nonce}">
const $=s=>document.querySelector(s),frame=$('iframe'),stage=$('#stage'),text=$('textarea'),form=$('form'),part=n=>typeof n==='number'&&n>=0&&n<=1,whole=n=>Number.isInteger(n)&&n>0&&n<1000;
let marks=[],slide=1,slides=1,undo=false,done=false;
const tell=data=>frame.contentWindow.postMessage(data,'*'),close=()=>parent===window?location.assign('/${id}'):parent.postMessage({report:'close'},'*');
const place=()=>{const w=stage.offsetWidth,h=stage.offsetHeight,room=innerWidth-Math.min(420,innerWidth*.4)-72,s=Math.min(1,room/w);for(const[k,v]of Object.entries({'--s':s,'--dx':32+(room-w*s)/2-stage.offsetLeft+'px','--dy':(innerHeight-h*s)/2-stage.offsetTop+'px'}))document.body.style.setProperty(k,v)};
const draw=()=>{$('#at').textContent=stage.classList.contains('here')?slide+' / '+slides:'';$('#prev').disabled=slide<2;$('#forth').disabled=slide>=slides;$('#undo').hidden=!undo;const how=marks.length>7?'Eight marks is the most. Remove one to add another.':marks.some(m=>m.slide===slide)?'Drag a mark to move it, or its edge to resize it.':'Click anything on the slide, or draw a box around it.';if($('#how').textContent!==how)$('#how').textContent=how;const n=$('#next');n.textContent=marks.length?'Continue':'Skip marking';n.className=marks.length?'main':'line';
$('#marks').hidden=!marks.length;$('#marks').replaceChildren(...marks.map((m,k)=>{const li=document.createElement('li'),go=document.createElement('button'),b=document.createElement('b'),off=document.createElement('button');go.type=off.type='button';b.textContent=k+1;go.append(b,'Slide '+m.slide);go.onclick=()=>tell({go:m.slide,seen:k});off.textContent='\\u00d7';off.setAttribute('aria-label','Remove mark '+(k+1));off.onclick=()=>{tell({marks:marks.filter(o=>o!==m)});text.focus()};li.append(go,off);return li}))};
const say=on=>{place();document.body.classList.toggle('say',on);tell({locked:on});setTimeout(()=>(on?text:$('#ask')).focus({preventScroll:true}),on?320:0)};
addEventListener('message',e=>{if(e.source!==frame.contentWindow||!e.data)return;const d=e.data;if(d.close)return close();if(d.failed){$('.wait').textContent='The mirage could not be opened. You can still write to us.';return}
if(!whole(d.slide)||!whole(d.slides)||!Array.isArray(d.marks))return;const first=!stage.classList.contains('here');stage.classList.add('here');({slide,slides}=d);undo=d.undo===true;marks=d.marks.filter(m=>m&&whole(m.slide)&&[m.x,m.y,m.w,m.h].every(part)).slice(0,8).map(({slide,x,y,w,h})=>({slide,x,y,w,h}));draw();if(first&&document.body.classList.contains('say'))tell({locked:true})});
$('#prev').onclick=()=>tell({go:slide-1});$('#forth').onclick=()=>tell({go:slide+1});$('#undo').onclick=()=>tell({key:'z'});$('#next').onclick=()=>say(true);$('#again').onclick=()=>say(false);$('#close').onclick=close;addEventListener('resize',place);
addEventListener('keydown',e=>{const say=document.body.classList.contains('say');if(e.key==='Escape')close();else if(!say&&(/^(Delete|Backspace)$/.test(e.key)||(e.metaKey||e.ctrlKey)&&e.key==='z')){e.preventDefault();tell({key:e.key})}else if(!say&&/^Arrow(Left|Right)$/.test(e.key))tell({go:slide+(e.key==='ArrowLeft'?-1:1)})});
form.onsubmit=async e=>{e.preventDefault();if(done)return close();const send=$('#send');send.disabled=true;send.textContent='Sending';$('#error').textContent='';
try{const r=await fetch('${service}/report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({object:'${id}',why:text.value,marks})});if(!r.ok)throw new Error((await r.json()).message);
done=true;parent.postMessage({report:'sent'},'*');form.innerHTML='<svg class="tick" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5"/><path d="M7 12.5l3.4 3.4L17 9"/></svg><h1 tabindex="-1">Thank you</h1><p role="status">Your report was sent. We will look at it.</p><div class="row"><button class="main">Close</button></div>';form.querySelector('.main').focus()}
catch(x){send.disabled=false;send.textContent='Send report';$('#error').textContent=x instanceof TypeError?'The report could not be sent. Check your connection.':x.message}};
draw();place();
</script></body></html>`;
