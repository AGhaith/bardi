// Presenter view, laser pointer, spotlight, pen and black screen. kit.js imports this on first use, so decks carry no extra
// script tag. Nothing here goes into a slide, so nothing here can be saved.
const INK = '#ff3b26'; // laser and pen: has to stand out on any slide, light or dark
const CHANNEL = 'bardi:' + location.pathname;

// ---------- the deck's side: answer the presenter window, and draw over the slide ----------
export function setup({ id, state, go, presenting }) {
  const channel = new BroadcastChannel(CHANNEL);
  let popup = null;
  // the channel reaches every tab in a browser. In the desktop app the deck is in a frame, where the channel
  // does not reach other windows, so the two windows also write to each other directly
  const send = to => {
    popup = to || popup;
    const now = { type: 'state', from: id, black: tool === 'black', full: presenting(), ...state() };
    channel.postMessage(now);
    if (popup && !popup.closed) popup.postMessage(now, location.origin);
  };
  const hear = data => {
    if (data.to && data.to !== id) return; // meant for another tab of this deck
    if (data.type === 'go') go(data.n);
    if (data.type === 'black' && presenting() && data.on !== (tool === 'black')) toggle('black'); // it can arrive twice, once by each way
    if (['go', 'black', 'hello'].includes(data.type)) send();
  };
  channel.onmessage = e => hear(e.data);
  addEventListener('message', e => {
    if (e.origin !== location.origin || !['go', 'black', 'hello'].includes(e.data?.type)) return;
    popup = e.source; // also finds the window again after this page was reloaded
    hear(e.data);
  });

  const open = () => {
    if (popup && !popup.closed) popup.focus();
    else popup = window.open(`${location.pathname}?presenter=${id}#${state().i + 1}`, 'bardi-presenter-' + id, 'popup,width=1280,height=720');
    return !!popup;
  };

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let tool = null, canvas = null, frame = 0, radius = 240, strokes = [], trail = [];
  let at = [innerWidth / 2, innerHeight / 2];
  const stageBox = () => document.querySelector('.stage').getBoundingClientRect();
  const queue = () => { if (canvas && !frame) frame = requestAnimationFrame(draw); };

  function draw() {
    frame = 0;
    const d = devicePixelRatio, w = Math.round(innerWidth * d), h = Math.round(innerHeight * d);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const g = canvas.getContext('2d'), box = stageBox(), k = box.width / 1920;
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ebbe70';
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, innerWidth, innerHeight);
    g.lineCap = g.lineJoin = 'round';
    g.strokeStyle = g.fillStyle = tool === 'spot' ? accent : INK;
    const [x, y] = at;
    const disc = r => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };

    if (tool === 'black') {
      g.fillStyle = '#000';
      g.fillRect(0, 0, innerWidth, innerHeight);
    } else if (tool === 'spot') {
      const r = radius * k;
      g.fillStyle = '#000c';
      g.fillRect(0, 0, innerWidth, innerHeight);
      const hole = g.createRadialGradient(x, y, r * .9, x, y, r);
      hole.addColorStop(0, '#000');
      hole.addColorStop(1, '#0000');
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = hole;
      disc(r);
      g.globalCompositeOperation = 'source-over';
      g.lineWidth = 2;
      g.globalAlpha = .6;
      g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
      g.globalAlpha = 1;
    } else if (tool === 'laser') {
      const size = 5 + 7 * k, now = performance.now();
      trail = trail.filter(p => now - p.t < 140);
      for (let n = 1; n < trail.length; n++) {
        const left = 1 - (now - trail[n].t) / 140;
        g.globalAlpha = left * .6;
        g.lineWidth = size * 1.3 * left;
        g.beginPath(); g.moveTo(trail[n - 1].x, trail[n - 1].y); g.lineTo(trail[n].x, trail[n].y); g.stroke();
      }
      g.globalAlpha = .18; disc(size * 2.6);
      g.globalAlpha = .35; disc(size * 1.6);
      g.globalAlpha = 1;
      g.shadowColor = INK; g.shadowBlur = size * 2 * d;
      disc(size);
      g.shadowBlur = 0;
      g.fillStyle = '#fffdf6'; disc(size * .42);
      if (trail.length) queue(); // keep drawing until the tail has faded
    } else {
      // strokes are kept in stage pixels, so they stay on their spot and sharp at any size
      g.setTransform(d * k, 0, 0, d * k, d * box.left, d * box.top);
      g.lineWidth = 7;
      for (const s of strokes) {
        g.beginPath();
        g.moveTo(...s[0]);
        for (let n = 1; n < s.length - 1; n++) g.quadraticCurveTo(...s[n], (s[n][0] + s[n + 1][0]) / 2, (s[n][1] + s[n + 1][1]) / 2);
        g.lineTo(...s.at(-1));
        g.stroke();
      }
    }
  }

  let drawing = null;
  const point = e => { const b = stageBox(), k = b.width / 1920; return [(e.clientX - b.left) / k, (e.clientY - b.top) / k]; };
  addEventListener('pointermove', e => {
    at = [e.clientX, e.clientY];
    if (tool === 'laser' && !calm.matches) trail.push({ x: e.clientX, y: e.clientY, t: performance.now() });
    if (drawing) {
      const all = e.getCoalescedEvents?.() || [];
      drawing.push(...(all.length ? all : [e]).map(point));
    }
    queue();
  });
  addEventListener('pointerup', () => { drawing = null; });
  addEventListener('pointercancel', () => { drawing = null; });
  addEventListener('resize', queue);

  const clear = () => { strokes = []; drawing = null; queue(); };
  const undo = () => { strokes.pop(); drawing = null; queue(); };
  const leave = () => {
    if (!tool) return;
    tool = null;
    clear();
    cancelAnimationFrame(frame);
    frame = 0;
    canvas.remove();
    canvas = null;
    trail = [];
    navigator.keyboard?.unlock?.();
    send();
  };
  const toggle = name => {
    const was = tool;
    leave();
    if (was === name) return null;
    tool = name;
    canvas = document.createElement('canvas');
    canvas.className = 'kit-fx';
    canvas.dataset.tool = name;
    canvas.setAttribute('aria-hidden', 'true');
    document.body.append(canvas);
    canvas.addEventListener('wheel', e => {
      if (tool !== 'spot') return;
      e.preventDefault();
      radius = Math.min(900, Math.max(80, radius * Math.exp(-e.deltaY * .0015)));
      queue();
    }, { passive: false });
    canvas.addEventListener('pointerdown', e => {
      if (tool !== 'pen' || e.button !== 0) return;
      e.preventDefault();
      drawing = [point(e), point(e)];
      strokes.push(drawing);
      queue();
    });
    // in full screen, a short press of Esc then reaches the page instead of leaving full screen
    if (document.fullscreenElement) navigator.keyboard?.lock?.(['Escape']).catch(() => {});
    queue();
    send();
    return name;
  };

  return { send, open, toggle, leave, clear, undo, active: () => tool };
}

// ---------- the presenter window ----------
const CSS = `
  * { box-sizing: border-box; margin: 0; }
  html, body { height: 100%; }
  body { direction: ltr; overflow: hidden; background: var(--kit-page); color: var(--kit-fg); font: 500 15px/1.4 var(--kit-font); -webkit-font-smoothing: antialiased; }
  ::selection { background: var(--kit-fill); color: var(--kit-ink); }
  .pv { display: grid; height: 100%; padding: clamp(14px, 2vw, 28px); gap: clamp(12px, 1.6vw, 24px);
    grid-template: auto minmax(0, 1fr) / minmax(0, 1.7fr) minmax(0, 1fr); }
  .pv-top { grid-column: 1 / -1; display: flex; align-items: center; gap: 12px; }
  .pv-time { font-size: clamp(34px, 3.6vw, 52px); font-weight: 700; line-height: 1; letter-spacing: -.02em; font-variant-numeric: tabular-nums; min-width: 2.6em; }
  .pv-time.is-paused { color: var(--kit-muted); }
  .pv button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 40px; padding: 0 16px; border: 1px solid var(--kit-line); border-radius: 10px; background: var(--kit-solid); color: var(--kit-fg); font: inherit; cursor: pointer; }
  .pv button:hover:not(:disabled) { background: var(--kit-raise); }
  .pv button[aria-pressed="true"], .pv button[aria-pressed="true"]:hover:not(:disabled) { background: var(--kit-fill); border-color: var(--kit-fill); color: var(--kit-ink); }
  .pv button:disabled { opacity: .4; cursor: default; }
  .pv :focus-visible { outline: 2px solid var(--kit-accent); outline-offset: 2px; }
  .pv svg { width: 18px; height: 18px; }
  .pv-now { margin-left: auto; text-align: right; font-variant-numeric: tabular-nums; }
  .pv-clock { font-size: clamp(20px, 2vw, 28px); font-weight: 600; line-height: 1.1; }
  .pv-count { color: var(--kit-muted); }
  .pv-count b { color: var(--kit-accent); font-weight: 700; }
  .pv-col { display: flex; flex-direction: column; gap: 12px; min-height: 0; }
  .pv-slot { flex: 1; min-height: 0; container-type: size; display: grid; place-items: center; }
  .pv-now-slot { place-items: start center; }
  .pv-next-slot { flex: none; aspect-ratio: 16 / 9; max-height: 44%; width: 100%; }
  .pv-frame { position: relative; overflow: hidden; width: min(100cqw, 100cqh * 16 / 9); aspect-ratio: 16 / 9; border-radius: 12px; border: 1px solid var(--kit-line); box-shadow: 0 24px 48px -24px var(--kit-shadow); background: var(--kit-solid); }
  .pv-frame iframe { position: absolute; top: 0; left: 0; width: 100%; height: 100%; border: 0; pointer-events: none; } /* the deck fits itself: shrinking a full-size slide costs far more memory */
  .pv-end { position: absolute; inset: 0; display: grid; place-items: center; background: var(--kit-solid); color: var(--kit-muted); }
  .pv-end[hidden] { display: none; }
  .pv h2 { font: 600 14px/1 var(--kit-font); color: var(--kit-muted); }
  .pv-nav { display: flex; gap: 10px; }
  .pv-nav button { min-height: 48px; }
  .pv-nav button:last-child { flex: 1; background: var(--kit-fill); border-color: var(--kit-fill); color: var(--kit-ink); font-weight: 700; }
  .pv-nav button:last-child:hover:not(:disabled) { background: var(--kit-fill); filter: brightness(1.08); }
  .pv-nav button:first-child { min-width: 32%; }
  .pv-notes { flex: 1; min-height: 0; overflow-y: auto; padding: clamp(14px, 1.6vw, 22px); border: 1px solid var(--kit-line); border-radius: 12px; background: var(--kit-solid); font-size: clamp(20px, 1.9vw, 30px); font-weight: 400; line-height: 1.45; unicode-bidi: plaintext; white-space: pre-line; overflow-wrap: anywhere; scrollbar-width: thin; scrollbar-color: var(--kit-line) transparent; }
  .pv-notes.is-empty { color: var(--kit-muted); font-size: 16px; }
  .pv-lost { color: var(--kit-warn); margin-left: 8px; }
`;
const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const PAUSE = svg('<path d="M9 5v14M15 5v14"/>'), RESUME = svg('<path d="M7 4.5v15l12-7.5Z"/>');

export async function presenterView() {
  // the deck's own scripts finish starting up first; scene.js needs the stage at that moment
  if (document.readyState !== 'complete') await new Promise(r => addEventListener('load', r, { once: true }));
  const id = new URLSearchParams(location.search).get('presenter');
  let i = (parseInt(location.hash.slice(1), 10) || 1) - 1, html = null, heard = 0, asked = 0;
  document.title = 'Presenter: ' + document.title;
  document.querySelectorAll('style, link[rel="stylesheet"]:not([href$="fonts.css"]):not([href$="kit.css"])').forEach(n => n.remove());
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  document.body.removeAttribute('class');
  removeEventListener('resize', window.fitStage); // the stage is about to go
  const src = location.pathname;
  document.body.innerHTML = `
    <main class="pv">
      <header class="pv-top">
        <span class="pv-time" role="timer" aria-label="Time elapsed">0:00</span>
        <button data-act="pause" aria-label="Pause the timer" title="Pause the timer">${PAUSE}</button>
        <button data-act="reset">Reset</button>
        <button data-act="black" aria-pressed="false" title="Black screen for the audience (B)" disabled>Black screen</button>
        <span class="pv-lost" role="status"></span>
        <div class="pv-now"><div class="pv-clock" aria-label="Time now"></div><div class="pv-count">Slide <b></b> of <span></span></div></div>
      </header>
      <section class="pv-col" aria-label="Current slide">
        <h2>Now</h2>
        <div class="pv-slot pv-now-slot"><div class="pv-frame"><iframe src="${src}" tabindex="-1" title="Current slide"></iframe></div></div>
        <nav class="pv-nav"><button data-act="prev">${svg('<path d="m15 18-6-6 6-6"/>')}Previous</button><button data-act="next">Next${svg('<path d="m9 18 6-6-6-6"/>')}</button></nav>
      </section>
      <aside class="pv-col">
        <h2>Next</h2>
        <div class="pv-slot pv-next-slot"><div class="pv-frame"><iframe src="${src}" tabindex="-1" title="Next slide"></iframe><div class="pv-end" hidden>This is the last slide</div></div></div>
        <h2>Notes</h2>
        <div class="pv-notes" tabindex="0" aria-label="Notes for this slide" aria-live="polite"></div>
      </aside>
    </main>`;
  const $ = s => document.querySelector(s);
  const frames = [...document.querySelectorAll('iframe')];

  const slidesIn = f => [...(f.contentDocument?.querySelectorAll('.stage > .slide') || [])];
  // edits not yet in the file the frame loaded: put the deck tab's slides into the frame
  const sync = f => {
    const w = f.contentWindow, old = slidesIn(f);
    if (!html || !old.length || w.applied === html) return;
    const tpl = w.document.createElement('template');
    const look = html.match(/^<!--look:([\w-]*)(,uncounted)?-->/);
    if (look?.[1]) w.document.documentElement.dataset.look = look[1];
    else w.document.documentElement.removeAttribute('data-look');
    w.document.documentElement.toggleAttribute('data-uncounted', !!look?.[2]);
    tpl.innerHTML = html.slice(look ? look[0].length : 0);
    old[0].before(tpl.content);
    old.forEach(s => s.remove());
    w.applied = html;
    w.document.fonts.ready.then(() => w.fitCode?.());
  };
  let shown = '';
  // slides marked data-skip are left out of the talk, as in deck.js
  const near = (n, d) => { const all = slidesIn(frames[0]); while (all[n]?.hasAttribute('data-skip')) n += d; return all[n] ? n : i; };
  const render = () => {
    frames.forEach(sync);
    const all = slidesIn(frames[0]), total = all.length;
    if (!total || !frames[0].contentWindow.show) return;
    i = Math.max(0, Math.min(total - 1, i));
    const next = near(i + 1, 1), left = all.filter(s => !s.hasAttribute('data-skip'));
    frames.forEach((f, n) => {
      const slides = slidesIn(f), k = n ? next : i;
      if (slides[k] && !slides[k].classList.contains('is-active')) f.contentWindow.show?.(k); // a frame still loading comes here again when it is done
    });
    $('.pv-end').hidden = next !== i;
    $('.pv-count b').textContent = left.includes(all[i]) ? left.indexOf(all[i]) + 1 : '–';
    $('.pv-count span').textContent = left.length || total;
    $('[data-act="prev"]').disabled = near(i - 1, -1) === i;
    $('[data-act="next"]').disabled = next === i;
    const note = slidesIn(frames[0])[i].querySelector(':scope > aside.notes')?.textContent.trim() || '';
    const notes = $('.pv-notes'), text = note || 'No notes for this slide. Add them in the editor, under the slide.';
    notes.classList.toggle('is-empty', !note);
    if (notes.textContent !== text) notes.textContent = text;
    if (shown !== i) { notes.scrollTop = 0; shown = i; }
  };
  frames.forEach(f => f.addEventListener('load', render));

  const channel = new BroadcastChannel(CHANNEL);
  const post = data => {
    channel.postMessage({ to: id, ...data });
    window.opener?.postMessage({ to: id, ...data }, location.origin);
  };
  const hear = data => {
    if (data?.type !== 'state' || (id && data.from !== id)) return;
    heard = Date.now();
    if (data.i === i) asked = 0;
    if (Date.now() - asked > 3000) i = data.i; // until then it answers an earlier press, and would take the talk back
    html = data.html || html;
    $('[data-act="black"]').disabled = !data.full; // the deck has to be presenting
    $('[data-act="black"]').setAttribute('aria-pressed', data.black);
    render();
  };
  channel.onmessage = e => hear(e.data);
  addEventListener('message', e => { if (e.origin === location.origin) hear(e.data); });
  const go = n => { i = n; asked = Date.now(); render(); post({ type: 'go', n: i }); };

  let since = Date.now(), banked = 0;
  const tick = () => {
    const s = Math.floor((banked + (since ? Date.now() - since : 0)) / 1000), two = n => String(n).padStart(2, '0');
    $('.pv-time').textContent = (s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}` : Math.floor(s / 60)) + ':' + two(s % 60);
    $('.pv-clock').textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  };
  const acts = {
    prev: () => go(near(i - 1, -1)),
    next: () => go(near(i + 1, 1)),
    black: () => { const b = $('[data-act="black"]'); if (!b.disabled) post({ type: 'black', on: b.getAttribute('aria-pressed') !== 'true' }); },
    reset: () => { banked = 0; if (since) since = Date.now(); tick(); },
    pause: b => {
      if (since) { banked += Date.now() - since; since = 0; }
      else since = Date.now();
      const label = since ? 'Pause the timer' : 'Resume the timer';
      b.innerHTML = since ? PAUSE : RESUME;
      b.title = label;
      b.setAttribute('aria-label', label);
      $('.pv-time').classList.toggle('is-paused', !since);
    },
  };
  document.body.addEventListener('click', e => { const b = e.target.closest('button'); if (b) acts[b.dataset.act](b); });
  // capture, so the deck's own arrow keys never run on the slides that are gone
  addEventListener('keydown', e => {
    e.stopImmediatePropagation();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.key === ' ' || e.key === 'Enter') && e.target.closest?.('button')) return;
    const on = near(i + 1, 1), back = near(i - 1, -1), to = { ArrowRight: on, ArrowDown: on, PageDown: on, ' ': on, Enter: on, ArrowLeft: back, ArrowUp: back, PageUp: back, Backspace: back, Home: near(0, 1), End: near(slidesIn(frames[0]).length - 1, -1) }[e.key];
    if (to !== undefined) { e.preventDefault(); go(to); }
    else if (e.key.toLowerCase() === 'd') window.toggleTheme();
    else if (['b', '.'].includes(e.key.toLowerCase()) && !e.repeat) acts.black();
  }, true);

  const started = Date.now();
  const beat = () => {
    post({ type: 'hello' });
    $('.pv-lost').textContent = Date.now() - (heard || started) > 5000 ? 'The slides are not connected. Keep the mirage tab open.' : '';
  };
  beat();
  tick();
  setInterval(beat, 2000);
  setInterval(tick, 250);
}
