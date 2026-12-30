// Fit the fixed slide stage into the window, or the area reserved by the editor.
function fitStage() {
  const [x, y, w, h] = window.stageArea?.() || [0, 0, innerWidth, innerHeight];
  const wide = w / 1920, high = h / 1080;
  // almost 16:9, such as 1366x768 or a preview in the menu: fill it, or a thin dark line stays at the edge
  const k = !window.stageArea && Math.abs(wide / high - 1) < .01 ? Math.max(wide, high) : Math.min(wide, high);
  const { style } = document.querySelector('.stage');
  style.setProperty('--stage-k', k);
  style.setProperty('--stage-x', x + (w - 1920 * k) / 2 + 'px');
  style.setProperty('--stage-y', y + (h - 1080 * k) / 2 + 'px');
}
window.fitStage = fitStage;
fitStage();
addEventListener('resize', fitStage);

// Slide navigation shared by every deck. Expects #cur, #tot, #bar and #aurora in the page.
// slides are looked up on every call: the edit toolkit can add, reorder and delete them
const all = () => [...document.querySelectorAll('.slide:not(.kit-thumb-slide)')];
const cur = document.getElementById('cur');
const bar = document.getElementById('bar');
const aurora = document.getElementById('aurora');
const pad = n => String(n).padStart(2, '0');
let i = 0;

// A slide with data-skip stays in the deck and in the editor, and is left out while presenting.
const shown = () => { const slides = all(), left = slides.filter(s => !s.hasAttribute('data-skip')); return left.length && !document.body.classList.contains('kit-edit') ? left : slides; };
// the slide at n, or the nearest one behind it (d = 1) or before it (d = -1) that is not left out
const near = (n, d) => {
  const slides = all(), left = shown();
  while (slides[n] && !left.includes(slides[n])) n += d;
  return slides[n] ? n : i;
};
window.nearSlide = near;
function count() {
  const left = shown(), at = left.filter(s => s === all()[i] || s.classList.contains('is-past')).length;
  cur.textContent = pad(Math.max(1, at));
  document.getElementById('tot').textContent = pad(left.length);
  bar.style.width = at / left.length * 100 + '%';
}
window.countSlides = count;

// Two things with the same data-morph name on the old and the new slide become one that moves, grows and recolours.
// Only Web Animations are used, so nothing is left in the page for the editor to save.
const still = matchMedia('(prefers-reduced-motion: reduce)');
function takeMorph(from, to) {
  if (!from || from === to || !from.classList.contains('is-active') || still.matches) return;
  if (document.body.classList.contains('kit-edit') || document.documentElement.classList.contains('kit-embed')) return;
  const look = el => {
    const { fontSize, textAlign, color, backgroundColor, borderRadius } = getComputedStyle(el);
    return { el, box: el.getBoundingClientRect(), size: parseFloat(fontSize), textAlign, color, backgroundColor, radius: parseFloat(borderRadius) || 0, round: borderRadius.includes('%') };
  };
  const old = new Map([...from.querySelectorAll('[data-morph]')].map(el => [el.dataset.morph, look(el)]));
  const pairs = [...to.querySelectorAll('[data-morph]')].filter(el => old.has(el.dataset.morph)).map(el => [old.get(el.dataset.morph), el]);
  if (!pairs.length) return;
  return () => {
    const k = parseFloat(document.querySelector('.stage').style.getPropertyValue('--stage-k')) || 1;
    const time = { duration: 850, easing: 'cubic-bezier(.6, 0, .1, 1)' };
    // the new slide is there at once; what is new on it fades in around the moving things
    to.animate({ opacity: [1, 1], transform: ['none', 'none'] }, 900);
    const arrive = box => [...box.children].forEach(el => {
      if (pairs.some(([, m]) => m === el)) return;
      if (el.querySelector('[data-morph]')) return arrive(el);
      if (getComputedStyle(el).animationName === 'none') el.animate({ opacity: [0, 1] }, { duration: 450, delay: 350, fill: 'backwards' });
    });
    arrive(to);
    for (const [a, el] of pairs) {
      a.el.animate({ opacity: [0, 0] }, 900);
      // its own entrance would fight with the move
      for (const own of el.getAnimations()) if (own.effect.getComputedTiming().endTime !== Infinity) own.finish();
    }
    // all are measured before one moves: each measure after a change lays the whole page out again
    const moves = pairs.map(([a, el]) => {
      const b = look(el), style = getComputedStyle(el), own = style.transform === 'none' ? '' : style.transform;
      const text = el.textContent.trim() !== '', s = a.size / b.size;
      const sx = text ? s : a.box.width / b.box.width, sy = text ? s : a.box.height / b.box.height;
      const start = (x, y) => `translate(${x}px, ${y}px) scale(${sx}, ${sy}) ${own}`;
      // text keeps its proportions and stays on its own edge; anything else stretches from its centre
      const side = !text || b.textAlign === 'center' ? .5 : ['right', 'end'].includes(b.textAlign) ? 1 : 0;
      return { a, el, b, style, text, sx, sy, start, side };
    });
    const probes = moves.map(({ el, start }) => el.animate({ transform: [start(0, 0), start(0, 0)] }, 1000));
    moves.forEach(m => { m.p = m.el.getBoundingClientRect(); m.scale = parseFloat(m.style.scale) || 1; });
    probes.forEach(probe => probe.cancel());
    for (const { a, el, b, text, sx, sy, start, side, p, scale } of moves) {
      const unit = k * scale;
      const x = (a.box.left + a.box.width * side - p.left - p.width * side) / unit, y = (a.box.top + a.box.height / 2 - p.top - p.height / 2) / unit;
      const frames = [{ transform: start(x, y), color: a.color, backgroundColor: a.backgroundColor, opacity: 1 }, { transform: start(0, 0).replace(/scale\([^)]*\)/, 'scale(1, 1)'), color: b.color, backgroundColor: b.backgroundColor, opacity: 1 }];
      // corners are stretched with the shape, so they start at the radius that looks right after stretching
      const corner = look => look.round ? Math.min(look.box.width, look.box.height) / k / 2 : look.radius;
      if (!text && corner(a) + corner(b)) { frames[0].borderRadius = `${corner(a) / sx}px / ${corner(a) / sy}px`; frames[1].borderRadius = `${corner(b)}px`; }
      el.animate(frames, time);
    }
  };
}

// a video or sound marked autoplay starts when its slide opens, and stops when it closes. In the editor and in previews all of them stay still
function playMedia() {
  const quiet = window.frameElement || document.body.classList.contains('kit-edit');
  document.querySelectorAll('.stage > .slide :is(video, audio)').forEach(m => {
    if (quiet || !m.closest('.is-active')) return m.pause();
    if (!m.autoplay || !m.paused || still.matches && m.loop) return;
    m.currentTime = 0;
    m.play().catch(() => {}); // sound before the first click: the browser says no
  });
}
window.playMedia = playMedia;

function show(n) {
  const slides = all(), morph = takeMorph(slides[i], slides[Math.max(0, Math.min(slides.length - 1, n))]);
  i = Math.max(0, Math.min(slides.length - 1, n));
  slides.forEach((s, k) => {
    s.classList.toggle('is-active', k === i);
    s.classList.toggle('is-past', k < i);
    s.setAttribute('aria-hidden', k !== i);
    s.querySelectorAll('svg').forEach(g => k === i ? g.unpauseAnimations() : g.pauseAnimations()); // SMIL packets only run on the shown slide
  });
  slides[i].scrollTop = 0;
  playMedia();
  morph?.();
  count();
  aurora.style.transform = `translate(${-i * 3}vw, ${i % 2 ? 4 : -4}vh) rotate(${i * 6}deg)`;
  address();
}

let retry;
function address() {
  clearTimeout(retry);
  if (location.hash === '#' + (i + 1)) return;
  try { history.replaceState(history.state, '', '#' + (i + 1)); } // keep the toolkit's Back-to-menu marker
  catch { retry = setTimeout(address, 1000); } // Safari allows 100 in 10 seconds, and a key held down makes more
}

document.addEventListener('keydown', e => {
  if ([' ', 'Enter'].includes(e.key) && e.target.closest?.('button, a[href], summary')) return; // these press what has the focus
  if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) show(near(i + 1, 1));
  else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) show(near(i - 1, -1));
  else if (e.key === 'Home') show(near(0, 1));
  else if (e.key === 'End') show(near(all().length - 1, -1));
  else return;
  e.preventDefault();
});

// phones and tablets have no arrow keys: swipe, or tap to go on and tap the left quarter to go back
let down = null;
addEventListener('pointerdown', e => { down = e; });
addEventListener('pointerup', e => {
  if (e.pointerType !== 'touch' || !down || document.body.classList.contains('kit-edit')) return;
  const x = e.clientX - down.clientX, y = e.clientY - down.clientY;
  if (Math.abs(x) > 40 && Math.abs(x) > 2 * Math.abs(y)) return x < 0 ? show(near(i + 1, 1)) : show(near(i - 1, -1));
  if (Math.hypot(x, y) > 12 || e.target.closest?.('a, button, .kit-bar, .kit-overview')) return;
  if (e.clientX < innerWidth / 4) show(near(i - 1, -1)); else show(near(i + 1, 1));
});

show((parseInt(location.hash.slice(1), 10) || 1) - 1);

// long code lines shrink to fit their panel instead of being cut off
function fitCode() {
  document.querySelectorAll('.stage > .slide pre').forEach(p => {
    p.style.fontSize = '';
    if (p.scrollWidth > p.clientWidth + 1) {
      const size = parseFloat(getComputedStyle(p).fontSize);
      p.style.fontSize = Math.max(10, size * p.clientWidth / p.scrollWidth * 0.98).toFixed(1) + 'px';
    }
  });
}
document.fonts.ready.then(fitCode); // once: a slide is as wide in every window
