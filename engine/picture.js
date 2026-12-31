// Turns the first slide of a deck shown in a frame into one small picture, so the menu does not have to keep the deck running.
// The browser draws an SVG that holds a copy of the slide with its styles, fonts and pictures inside it. What it cannot
// copy faithfully is an error, and that deck stays a live preview.
const W = 720, H = 405; // a card is 350 wide, and twice that on a sharp screen

// a worker's timer: the ones of a page run seconds late once its window has been out of sight for a while
let clock = null;
export const wait = ms => new Promise(done => {
  try { clock ||= new Worker(URL.createObjectURL(new Blob(['onmessage = e => setTimeout(() => e.ports[0].postMessage(0), e.data)'], { type: 'text/javascript' }))); }
  catch { return void setTimeout(done, ms); }
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); done(); };
  clock.postMessage(ms, [port2]);
});

const files = new Map(); // address: its content as a data: address, shared by all decks
const inline = url => {
  if (!files.has(url)) files.set(url, fetch(url).then(r => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.blob(); }).then(blob => new Promise((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result);
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  })));
  return files.get(url);
};

const URLS = /url\((["']?)(?!data:|#)([^"')]+)\1\)/g;
const inlineAll = async (css, base) => {
  const found = [...new Set([...css.matchAll(URLS)].map(m => m[2]))];
  const data = new Map(await Promise.all(found.map(async u => [u, await inline(new URL(u, base).href)])));
  return css.replace(URLS, (_, q, u) => `url("${data.get(u)}")`);
};

// the styles as they were written: what a browser gives back from a parsed sheet is not always the same
const styles = async doc => {
  const bare = v => (v || '').replace(/["'\s]/g, '').toLowerCase().replace(/([+-])0+(?=[\da-f])/g, '$1'); // U+0000-00FF is also written U+0-FF
  const fonts = [...doc.fonts].filter(f => f.status === 'loaded').map(f => `${bare(f.family)}|${f.style}|${bare(f.unicodeRange)}`);
  const own = (block, name) => bare(block.match(new RegExp(`[{;\\s]${name}\\s*:([^;}]*)`))?.[1]);
  const sheets = await Promise.all([...doc.querySelectorAll('link[rel="stylesheet"], style')].map(async e => {
    const text = (e.href ? await fetch(e.href).then(r => { if (!r.ok) throw new Error(`${e.href}: ${r.status}`); return r.text(); }) : e.textContent).replace(/\/\*[\s\S]*?\*\//g, '');
    // only the fonts this slide uses
    return inlineAll(text.replace(/@font-face\s*\{[^}]*\}/g, face => fonts.includes(`${own(face, 'font-family')}|${own(face, 'font-style') || 'normal'}|${own(face, 'unicode-range') || 'u+0-10ffff'}`) ? face : ''), e.href || doc.baseURI);
  }));
  return sheets.join('\n').replace(/(^|[\s,>+~(}])(canvas|video)(?=[\s,>+~:.[#){])/g, '$1:is($2, $2-copy)')
    .replace(/:root\b/g, ':is(html, .root)'); // in the picture the root is the SVG; this weighs the same
};

/** A copy of the page as it is at this moment. `also` gets it while every element still has its place. */
export const copy = (doc, also) => {
  const page = doc.documentElement.cloneNode(true), live = doc.querySelector('.stage > .slide.is-active'), slide = page.querySelector('.stage > .slide.is-active');
  also?.(page);
  const drawn = live.querySelectorAll('canvas, video');
  // a copied canvas is empty: put its picture in a stand-in that the deck's `canvas` styles also reach. The same for a video
  slide.querySelectorAll('canvas, video').forEach((c, k) => {
    let from = drawn[k];
    const look = doc.defaultView.getComputedStyle(from), stand = doc.createElement(`${c.localName}-copy`), img = doc.createElement('img');
    for (const a of c.attributes) if (a.name !== 'src') stand.setAttribute(a.name, a.value);
    Object.assign(stand.style, { width: look.width, height: look.height });
    if (look.display === 'inline') stand.style.display = 'inline-block';
    if (c.localName === 'video') {
      const still = Object.assign(doc.createElement('canvas'), { width: from.videoWidth, height: from.videoHeight });
      if (from.readyState > 1) still.getContext('2d').drawImage(from, 0, 0); else stand.style.background = '#777';
      from = still;
    }
    if (from.width && from.height) img.setAttribute('src', from.toDataURL());
    img.setAttribute('style', `display:block;width:100%;height:100%;max-width:none;object-fit:${look.objectFit}`);
    stand.append(img);
    c.replaceWith(stand);
  });
  return page;
};

export const picture = async frame => {
  const doc = frame.contentDocument;
  if (doc.querySelector('.stage > .is-active :is(iframe, object, embed)')) throw new Error('it shows another page');
  for (let k = 0; doc.defaultView.scenesReady && !doc.defaultView.scenesReady(); k++) {
    if (k > 40) throw new Error('its 3D never finished');
    await new Promise(r => setTimeout(r, 200));
  }
  await doc.fonts.ready;
  const img = await image(copy(doc), doc), canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  canvas.getContext('2d').drawImage(img, 0, 0, W, H); // WebKit starts to load a photo behind the slide only now, and says nothing when it is there
  await wait(600);
  return settled(canvas, g => { g.clearRect(0, 0, W, H); g.drawImage(img, 0, 0, W, H); }, 'image/jpeg', .8); // WebKit writes no WebP: it would be a PNG of four times the size
};

/** The copy as a picture of 1920 by 1080, the size a slide is laid out in: smaller, its lines would break in other places. */
export const image = async (page, doc, more = '') => {
  page.querySelectorAll('script, link, style, meta, title, noscript, iframe, video, audio, .notes, .stage > .slide:not(.is-active)').forEach(e => e.remove());
  await Promise.all([...page.querySelectorAll('img[src]')].map(async img => {
    const src = img.getAttribute('src');
    img.removeAttribute('srcset'); img.removeAttribute('loading');
    if (!src.startsWith('data:')) img.setAttribute('src', await inline(new URL(src, doc.baseURI).href));
  }));
  await Promise.all([...page.querySelectorAll('svg image')].map(async i => {
    const src = i.getAttribute('href') || i.getAttribute('xlink:href');
    if (src && !src.startsWith('data:')) i.setAttribute('href', await inline(new URL(src, doc.baseURI).href));
  }));
  await Promise.all([...page.querySelectorAll('[style*="url("]')].map(async e => e.setAttribute('style', await inlineAll(e.getAttribute('style'), doc.baseURI))));
  const css = doc.createElement('style');
  css.textContent = await styles(doc) + `\n${more}\nhtml, body { width: 1920px; height: 1080px; margin: 0; overflow: hidden; }`;
  page.querySelector('head').append(css);
  page.querySelector('.stage').style.setProperty('--stage-k', 1);
  page.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(page)}</foreignObject></svg>`;
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode();
  return img;
};

/** Draws until nothing changes any more, and gives the file. */
export const settled = async (canvas, draw, type, quality = .9) => {
  const g = canvas.getContext('2d');
  // WebKit reports the picture ready before its fonts and pictures are: draw until two in a row are the same
  let before = '';
  for (let k = 0; k < 12; k++) {
    await wait(150);
    draw(g);
    const now = canvas.toDataURL(type, quality);
    if (now === before && k > 1) return new Promise(done => canvas.toBlob(done, type, quality));
    before = now;
  }
  throw new Error('the picture never settled');
};

// Pictures live in the browser's own storage, under the version of the deck and of the engine.
// shortcut: a file in decks/img replaced under the same name is not noticed until the deck itself changes
const PLACE = 'bardi-pictures', THEMES = ['dark', 'light'];
const version = async url => {
  const r = await fetch(url, { method: 'HEAD', cache: 'no-cache' });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.headers.get('ETag') || `${r.headers.get('Last-Modified')} ${r.headers.get('Content-Length')}`;
};
const engine = Promise.all(['theme.css', 'kit.css', 'scene.js', 'picture.js'].map(f => version(new URL(f, import.meta.url)))).then(v => v.join());
engine.catch(() => {});
const address = (file, theme) => new URL(`picture/${theme}/${encodeURIComponent(file)}`, import.meta.url).href;
const key = async file => encodeURIComponent(`${await version(file)} ${await engine}`);

/** { dark, light } as blobs, also of an older version of the deck, or null if there are none. */
export const saved = async file => {
  const place = await caches.open(PLACE), found = await Promise.all(THEMES.map(t => place.match(address(file, t), { ignoreSearch: true })));
  return found.every(Boolean) ? Object.fromEntries(await Promise.all(found.map(async (r, i) => [THEMES[i], await r.blob()]))) : null;
};
/** Whether they show the deck as it is now. */
export const fresh = async file => {
  const [place, k] = await Promise.all([caches.open(PLACE), key(file)]);
  return (await Promise.all(THEMES.map(t => place.match(`${address(file, t)}?${k}`)))).every(Boolean);
};

/** Takes both pictures of the deck running in `frame`. `first` is called with the one in the theme on screen. */
export const take = async (file, frame, first) => {
  const k = await key(file), now = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark', out = {};
  for (const theme of [now, ...THEMES.filter(t => t !== now)]) {
    frame.contentDocument.documentElement.dataset.theme = theme;
    await new Promise(r => setTimeout(r, 300));
    out[theme] = await picture(frame);
    if (theme === now) first(out[theme], theme);
  }
  if (await key(file) !== k) throw new Error('it changed meanwhile');
  const place = await caches.open(PLACE);
  for (const theme of THEMES) {
    await place.delete(address(file, theme), { ignoreSearch: true });
    await place.put(`${address(file, theme)}?${k}`, new Response(out[theme]));
  }
  return out;
};

/** Forget the pictures of decks that are no longer in the menu. */
export const tidy = async files => {
  const place = await caches.open(PLACE), keep = new Set(files.flatMap(f => THEMES.map(t => address(f, t))));
  for (const r of await place.keys()) if (!keep.has(r.url.split('?')[0])) await place.delete(r);
};
