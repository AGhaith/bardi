// Pictures of slides for the assistant, so that it sees what it made. The desktop app opens look.html out of sight and asks for slides.
// One picture shows the finished slide and, under it, six moments of its animation. The slide does not play for this: its
// animations are held and set to each moment, so a slow computer gets the same picture.
// shortcut: what a deck's own script moves by itself, and SMIL (<animate>), is not seen moving. Web Animations and CSS are.
import { copy, image, settled, wait } from './picture.js';

const MOMENTS = [.03, .12, .25, .42, .62, .82];
const HOLD = '*, *::before, *::after { animation: none !important; transition: none !important; }';

// what the held animations make of each element, written into the copy, where nothing runs
const freeze = (doc, moves) => page => {
  const all = [...doc.querySelectorAll('*')], copies = [page, ...page.querySelectorAll('*')], rules = [];
  for (const { target, pseudo, names } of moves) {
    const k = all.indexOf(target), look = doc.defaultView.getComputedStyle(target, pseudo);
    if (k < 0) continue;
    if (pseudo) { copies[k].setAttribute('data-look', k); rules.push(`[data-look="${k}"]${pseudo} { ${names.map(n => `${n}: ${look.getPropertyValue(n)} !important;`).join(' ')} }`); }
    else for (const n of names) copies[k].style.setProperty(n, look.getPropertyValue(n), 'important');
  }
  page.querySelectorAll('animate, animateTransform, animateMotion, set').forEach(e => e.remove());
  return rules.join('\n');
};
const css = name => name.startsWith('--') ? name : name.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);
const notes = new Set(['offset', 'computedOffset', 'easing', 'composite']);

const take = async (win, n) => {
  const doc = win.document, slide = doc.querySelectorAll('.stage > .slide')[n - 1];
  if (!slide) throw new Error('there is no such slide');
  slide.classList.remove('is-active'); // so that it opens again, from its first moment
  slide.getBoundingClientRect();
  win.show(n - 1);
  const held = slide.getAnimations({ subtree: true });
  held.forEach(a => a.pause());
  const moves = held.map(a => ({ target: a.effect.target, pseudo: a.effect.pseudoElement, names: [...new Set(a.effect.getKeyframes().flatMap(Object.keys))].filter(p => !notes.has(p)).map(css) }));
  await doc.fonts.ready;
  for (let k = 0; k < 15 && [...slide.querySelectorAll('video')].some(v => v.readyState < 2 && !v.error); k++) await wait(200);
  for (let k = 0; win.scenesAt && !win.scenesAt(0).ready; k++) { if (k > 40) throw new Error('its 3D never finished'); await wait(200); }
  // from here to the last copy nothing may wait: a scene would go back to its still picture
  const ends = held.map(a => { const { endTime, delay, duration } = a.effect.getComputedTiming(); return endTime === Infinity ? delay + Math.min(duration, 6000) : endTime; });
  const end = Math.min(20000, Math.max(0, ...ends, (win.scenesAt?.(0).end || 0) * 1000));
  const times = end > 50 ? [...MOMENTS.map(m => m * end), end] : [end];
  const copies = times.map(t => {
    held.forEach(a => { a.currentTime = t; });
    win.scenesAt?.(t / 1000);
    let rules = '';
    const page = copy(doc, p => { rules = freeze(doc, moves)(p); });
    return { page, rules };
  });
  const pictures = await Promise.all(copies.map(({ page, rules }) => image(page, doc, false, `${HOLD}\n${rules}`)));
  const seconds = t => `${(t / 1000).toFixed(1)} s`, last = pictures.length - 1;
  const sheet = Object.assign(document.createElement('canvas'), { width: 960, height: last ? 1004 : 568 });
  return settled(sheet, g => {
    g.fillStyle = '#777';
    g.fillRect(0, 0, sheet.width, sheet.height);
    g.font = '600 16px sans-serif';
    const put = (img, x, y, w, words) => { g.fillStyle = '#fff'; g.fillText(words, x + 6, y + 19); g.drawImage(img, x, y + 28, w, w * 9 / 16); };
    put(pictures[last], 0, 0, 960, last ? `Slide ${n}, finished, ${seconds(end)} after it opens` : `Slide ${n}. Nothing on it moves`);
    pictures.slice(0, last).forEach((img, k) => put(img, k % 3 * 322, 568 + Math.floor(k / 3) * 218, 316, seconds(times[k])));
  }, 'image/jpeg');
};

const APP = ['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost'];
addEventListener('message', async e => {
  if (e.source !== parent || !APP.includes(e.origin) || !e.data?.look) return;
  const { look, slides, theme } = e.data, tell = (said, move = []) => parent.postMessage({ looked: look, ...said }, e.origin, move);
  const frame = document.createElement('iframe');
  try {
    // inside another page of its own kind a deck has no editor and never saves (kit.js)
    await new Promise((done, fail) => { frame.onload = done; frame.onerror = fail; frame.src = `../${look}`; document.body.append(frame); });
    const win = frame.contentWindow, root = win.document.documentElement;
    root.classList.add('kit-look');
    root.dataset.theme = theme;
    await wait(100);
    for (const n of slides) {
      try { const picture = await (await take(win, n)).arrayBuffer(); tell({ slide: n, picture }, [picture]); }
      catch (err) { console.info(`No picture of slide ${n}: ${err.message}`); }
    }
  } catch (err) { console.info(`No pictures of ${look}: ${err.message}`); }
  frame.remove();
  tell({ done: true });
});
if (parent !== window) parent.postMessage({ looked: true }, '*');
