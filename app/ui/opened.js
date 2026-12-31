// A deck in one .bardi file: the slides, their pictures and videos and the notes, zipped. It is made here, and shown in a locked frame before it is added.
// A PowerPoint file goes the same way, once pptx.js has made a deck of it.
import { arrange, pictures, readdress, scripts, toText } from './bundle.js';
import { pack } from './pack.js';
import { fromPowerPoint, isOffice } from './pptx.js';
import { listMissing } from './sync.js';

const LIST = 'decks/list.js', LARGEST = 300 * 1024 * 1024, ROOM = 100 * 1024 * 1024, KIND = /\.(\w+)$/, text = new TextDecoder();
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg' };

/** Unzips, but stops early: a small file can unpack into something that fills the memory. */
async function unzip(bytes) {
  const parts = [], reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  for (let size = 0; ;) {
    const { done, value } = await reader.read();
    if (done) return new Uint8Array(await new Blob(parts).arrayBuffer());
    if ((size += value.length) > LARGEST) { reader.cancel(); throw new Error('too large'); }
    parts.push(value);
  }
}

/** `by` is the username of whoever saved the file. Nothing proves it: anyone can change a file. */
export const zip = (html, images, by) => pack('deck.html', new TextEncoder().encode(JSON.stringify({ bardi: 1, by, html, images })));
/** Writes three colours in front of the packed deck, in a field that unzipping skips. The file's icon is painted with them (app/shell/src/tint.rs). */
export function dye(bytes, colours) {
  if (colours?.length !== 3 || bytes[3]) return bytes; // no colours, or a gzip header that already holds something
  const file = new Uint8Array(bytes.length + 15);
  file.set(bytes.subarray(0, 10));
  file[3] = 4;
  file.set([13, 0, 66, 68, 9, 0, ...colours.flat()], 10);
  file.set(bytes.subarray(10), 25);
  return file;
}
export async function unzipDeck(bytes) {
  let file;
  try { file = JSON.parse(text.decode(await unzip(bytes))); } catch { throw new Error('This file is damaged, or it is not a Bardi mirage.'); }
  if (file?.bardi > 1) throw new Error('A newer Bardi made this file. Update the app, then open it again.');
  if (file?.bardi !== 1 || typeof file.html !== 'string' || !file.images || typeof file.images !== 'object') throw new Error('This file is damaged, or it is not a Bardi mirage.');
  return { html: file.html, images: file.images, by: /^[a-z0-9_]{3,20}$/.test(file.by) ? file.by : '' };
}

/** The deck as a page that needs nothing from the library but the engine. */
function preview({ html, images }) {
  const inside = path => typeof images[path] === 'string' ? `data:${MIME[KIND.exec(path)[1].toLowerCase()]};base64,${images[path].replace(/[^\w+/=]/g, '')}` : null;
  const doc = new DOMParser().parseFromString(readdress(html, inside), 'text/html');
  doc.querySelectorAll('script[src$="/kit.js"], script[src$="/theme.js"], aside.notes').forEach(el => el.remove()); // the editor, which has nothing to save here
  doc.documentElement.dataset.theme = document.documentElement.dataset.theme;
  return new TextEncoder().encode('<!doctype html>\n' + doc.documentElement.outerHTML);
}

export function startOpened({ account, make, root, home, copy, invoke, listen, play, show, openDeck }) {
  let deck = null, failed = '', busy = false, visit = 0, turn = 0;
  const p = (textContent, className = '') => make('p', { textContent, className });
  const problem = message => { const line = p(message, 'error'); line.setAttribute('role', 'alert'); return line; };
  const plain = why => why?.message || String(why);
  const read = async path => new Uint8Array(await invoke('read_file', { path }));
  const write = (path, bytes) => invoke('write_file', bytes, { headers: { path: encodeURIComponent(path) } });

  async function add() {
    busy = true;
    failed = '';
    draw();
    const { title, slides } = deck;
    try {
      const { path, files } = await arrange(deck, title, new Set(await invoke('taken_names')), read);
      for (const file of files) await write(file.path, file.bytes);
      await write(LIST, new TextEncoder().encode(listMissing(text.decode(await read(LIST)), [{ path, title, about: '', slides, date: new Date().toISOString().slice(0, 10) }])));
      busy = false;
      play('done');
      openDeck(path);
    } catch (why) { busy = false; failed = plain(why); play('fail'); draw(); }
  }

  /** What a PowerPoint file lost on its way, by slide: [[number, words]]. */
  const lost = ({ missing = [], full = [] }) => {
    const all = new Map(missing.map(m => [m.slide, [...m.what]]));
    for (const k of full) all.set(k, [...(all.get(k) || []), 'more text than fits, so shorten it or split the slide']);
    return [...all].sort((a, b) => a[0] - b[0]).map(([k, what]) => [k, what.join(', ')]);
  };

  function draw() {
    const back = make('button', { className: 'back', textContent: '← Your mirages', onclick: () => openDeck('') });
    if (!deck) return root.replaceChildren(back, make('h1', { textContent: failed ? 'This file did not open' : 'Opening the mirage' }), ...(failed ? [problem(failed)] : []));
    if (!root.querySelector('.stage')) {
      const frame = make('iframe', { src: `${home}opened/deck?${++visit}`, title: deck.title });
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.onload = () => frame.focus({ preventScroll: true });
      root.replaceChildren(back, make('div', { className: 'stage' }, frame), make('div', { className: 'facts' }));
    }
    const n = deck.code.length, less = lost(deck);
    root.lastChild.replaceChildren(
      make('div', {}, make('h2', { textContent: deck.title }), p(`${deck.by ? `Made by @${deck.by}` : `From a ${deck.missing ? 'PowerPoint ' : ''}file`} · ${deck.slides} slide${deck.slides === 1 ? '' : 's'}`),
        ...(n ? [p('This mirage contains code. It is locked in while you watch it here. Once you add it, that code can read and change your other mirages, so only add it if you trust the person who sent it.', 'about'),
          make('details', {}, make('summary', { textContent: `Show the code (${n} piece${n === 1 ? '' : 's'})` }), make('div', { className: 'code-list' }, ...deck.code.map(s => make('pre', { textContent: s, tabIndex: 0 }))))] : []),
        ...(less.length ? [p('Not everything could come along. The PowerPoint file still has it.', 'about'), make('ul', { className: 'lost', ariaLabel: 'What is missing' }, ...less.map(([k, what]) => make('li', {}, make('b', { textContent: `Slide ${k}` }), make('span', { textContent: what }))))] : [])),
      make('div', { className: 'get' }, busy ? p('Adding it to your mirages', 'wait') : make('button', { className: 'main', textContent: 'Add to my mirages', onclick: add }), p('You get your own copy to present and change. The file stays as it is.'), ...(failed ? [problem(failed)] : [])));
  }

  /** Shows the file that `get` reads. */
  async function look(get) {
    if (busy) return;
    const mine = ++turn; // a file opened after this one wins
    try {
      const bytes = await get();
      if (!bytes.length || mine !== turn) return;
      deck = null; failed = '';
      root.replaceChildren();
      show();
      draw();
      const file = await (isOffice(bytes) ? fromPowerPoint(bytes) : unzipDeck(bytes)), doc = new DOMParser().parseFromString(file.html, 'text/html'), slides = doc.querySelectorAll('.stage > .slide').length;
      if (!slides) throw new Error('This file has no slides in it.');
      if (mine !== turn) return;
      await invoke('preview_deck', preview(file));
      if (mine !== turn) return;
      deck = { ...file, slides, title: doc.title.trim().slice(0, 80) || 'Untitled mirage', code: scripts(file.html) };
    } catch (why) { if (mine !== turn) return; deck = null; failed = plain(why); show(); }
    draw();
  }

  const native = () => look(async () => new Uint8Array(await invoke('opened_file')));
  /** A file that was picked or dropped. */
  const take = file => look(async () => {
    if (file.size > ROOM) throw new Error('This file is larger than 100 MB, which is more than Bardi opens.');
    const bytes = new Uint8Array(await file.arrayBuffer().catch(() => { throw new Error('This file could not be read. A folder cannot be opened here.'); }));
    if (!bytes.length) throw new Error('This file is empty.');
    return bytes;
  });

  /** Saving a deck as a file, at the end of the Share panel. */
  const fileBox = path => {
    const box = make('div', { className: 'offer' });
    const render = (note = '', wrong = '', wait = false) => box.replaceChildren(make('h3', { textContent: 'Bardi file' }),
      p('One file with every slide, also hidden ones, and your pictures, videos and notes. Anyone with the Bardi app can open, present and change it.'),
      wait ? p('Preparing the file', 'wait') : make('button', { className: 'again', textContent: 'Save as a file', onclick: save }), ...(note ? [p(note)] : []), ...(wrong ? [problem(wrong)] : []));
    async function save() {
      render('', '', true);
      try {
        const { source, title, colours } = await copy(path), images = {}, here = new Map((await invoke('list_files')).map(f => [f.path, f.size])), parts = pictures(source).filter(f => here.has(f));
        const tooLarge = new Error('This mirage is larger than 100 MB, which is more than Bardi opens. Use shorter videos or smaller pictures, then try again.');
        if (parts.reduce((sum, f) => sum + here.get(f), 0) > ROOM) throw tooLarge; // before any of it is read
        for (const part of parts) images[part] = toText(await read(part));
        const file = dye(await zip(source, images, account.user()?.me?.username), colours);
        if (file.length > ROOM) throw tooLarge;
        const name = await invoke('save_deck', file, { headers: { name: encodeURIComponent(title) } });
        if (!name) return render(); // closed the save window
        play('done');
        render(`Saved as ${name}.`);
      } catch (why) { render('', plain(why)); }
    }
    render();
    return box;
  };

  listen('opened', native);
  native(); // the file that started the app
  return { fileBox, take, get open() { return !root.hidden; }, get title() { return deck?.title || 'Mirage file'; }, close() { turn++; root.hidden = true; root.replaceChildren(); deck = null; } };
}
