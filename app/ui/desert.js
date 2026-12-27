// A full page in front of the app: words on the left, a picture on the right, and one desert behind them that goes from dawn to night.
// The first launch (welcome.js) and a new deck (newdeck.js) are made of it. Only one can be open.
const TIMES = ['dawn', 'day', 'dusk', 'night'];

/** `art` is the picture, `done` runs when the page starts to leave. */
export function desert({ make, art, done }) {
  const text = make('div', { className: 'words' }), root = make('section', { id: 'welcome', role: 'dialog', ariaModal: 'true' });
  root.setAttribute('aria-labelledby', 'welcome-title');
  const bar = make('div', { className: 'grab' });
  bar.setAttribute('data-tauri-drag-region', '');
  const layers = kind => TIMES.map(time => make('i', { className: `${kind} ${time}` }));
  const orb = name => make('i', { className: `orb ${name}` }, make('i')); // sideways and up are moved apart, so it travels in an arc
  const wind = make('canvas'), view = make('div', { className: 'view', ariaHidden: 'true' }, ...layers('sky'), orb('sun'), orb('moon'), ...layers('land'), wind);
  view.querySelector('.sky.night').append(make('i', { style: `box-shadow:${Array.from({ length: 70 }, () => `${Math.random() * 100}vw ${Math.random() ** 1.4 * 52}vh 0 ${(Math.random() * .5 - .1).toFixed(2)}px rgb(255 240 214 / ${(.2 + Math.random() * .7).toFixed(2)})`)}` }));
  root.append(view, bar, text, art);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- grains on the wind ----------
  let gust = 1; // a new screen stirs up the sand
  if (!still) {
    const grains = Array.from({ length: 150 }, () => ({ x: Math.random(), y: Math.random(), far: Math.random(), turn: Math.random() * 7 })), ink = wind.getContext('2d');
    let last = 0;
    const blow = now => {
      if (!root.isConnected) return;
      requestAnimationFrame(blow);
      const w = innerWidth, high = innerHeight, step = Math.min(50, now - last) / 1000, ground = Math.max(w, high * 1.6) * .2;
      last = now;
      if (wind.width !== w || wind.height !== high) { wind.width = w; wind.height = high; }
      ink.clearRect(0, 0, w, high);
      const night = root.classList.contains('calm');
      ink.fillStyle = night ? '#d8b98e' : '#fff4df';
      gust += (.2 - gust) * step;
      for (const g of grains) {
        g.x -= step * (.03 + g.far * .09) * (.6 + gust * 2.2);
        if (g.x < -.02) { g.x = 1.02; g.y = Math.random(); }
        const size = .5 + g.far * .6, lift = Math.sin(now / 900 + g.turn) * 7 * (1 + gust);
        ink.globalAlpha = (.06 + .5 * gust) * (night ? .4 : 1) * (.35 + .65 * Math.abs(Math.sin(now / 1300 + g.turn)));
        ink.fillRect(g.x * w, high - ground * (1.04 - g.y * (.5 + g.far * .5)) + lift, size * (4 + gust * 16), size);
      }
    };
    requestAnimationFrame(blow);
  }

  const button = (label, onclick, className = '') => make('button', { textContent: label, onclick, className });
  const h = label => { // each word rises on its own; a screen reader still hears one heading
    const words = `${label}`.split(' ').flatMap((w, k) => [...(k ? [' '] : []), make('span', {}, make('i', { textContent: w, style: `--k:${k}` }))]);
    return make('h1', { id: 'welcome-title', tabIndex: -1 }, ...words);
  };
  const p = (label, className = '') => make('p', { textContent: label, className });
  const say = words => { const line = p(words, 'say-it'); line.ariaLive = 'polite'; return line; };
  /** The next words, and the time of day: `step` 0, 1 and 2 are dawn, day and dusk; `calm` is night. */
  const paint = (step, calm, ...kids) => {
    gust = 1;
    root.dataset.step = step;
    root.classList.toggle('calm', calm);
    const old = text.lastChild; // the last screen's words fade out under the new ones
    text.replaceChildren(...(old ? [old] : []), make('div', { className: 'page' }, ...kids));
    if (old) { old.inert = true; old.ariaHidden = 'true'; old.classList.add('gone'); setTimeout(() => old.remove(), still ? 0 : 260); }
    text.lastChild.querySelector('h1').focus({ preventScroll: true });
  };
  const close = () => {
    root.classList.add('leaving');
    setTimeout(() => root.remove(), still ? 0 : 650);
    done();
  };
  const show = shown => {
    document.body.append(root);
    const ready = TIMES.map(time => { const still = new Image(); still.src = `img/${time}.webp`; return still.decode().catch(() => {}); }); // so no step waits for a picture
    return Promise.all([shown, document.fonts.load('700 40px "Bricolage Grotesque"'), ...ready]);
  };
  return { root, text, still, show, paint, close, button, h, p, say };
}
