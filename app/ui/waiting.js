// What a person sees while the assistant works: what it does, how long it has been at it, and about how much is left, on water that rises to the
// right. The deck itself shows where it works (engine/water.js); `tell` says so. Everything comes from the assistant's steps and the deck's file.
// Time left is only shown while a deck of a known number of slides is written: how long a change takes cannot be told in advance.
import { touched } from './look.js';
const plain = s => s.replace(/<[^>]*>/g, ' ').replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, n) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' })[n]).replace(/\s+/g, ' ').trim();
/** The slides in a deck's file: { title, lines, picture, source, line }. `line` is where it starts. */
export const slidesOf = (html, line = 1, from = 0) => [...html.matchAll(/<section\b([^>]*\bclass="[^"]*\bslide\b[^>]*)>([\s\S]*?)<\/section>/g)].map(m => {
  for (let n; (n = html.indexOf('\n', from)) >= 0 && n < m.index; from = n + 1) line++; // on from the slide before, not from the top again
  const label = /aria-label="(?:Slide \d+: )?([^"]*)"/.exec(m[1])?.[1], body = m[2].replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '');
  return { title: plain(label || /<h[12]\b[^>]*>([\s\S]*?)<\/h[12]>/.exec(body)?.[1] || ''), lines: Math.min(3, (body.match(/<(p|li)\b/g) || []).length), picture: /<(img|svg|video|canvas)\b/.test(body), source: m[0], line };
});
/** Which slide a step is about: the one with the words it replaces, or with the first line it reads. -1 if that cannot be told. */
export const slideAt = (slides, { text, line } = {}) => {
  if (text) { const found = slides.flatMap((s, k) => s.source.includes(text) ? [k] : []); return found.length === 1 ? found[0] : -1; }
  return line ? slides.findLastIndex(s => s.line <= line) : -1;
};
/** The number of the slide being written, when `count` slides are begun in what goes in the place of `text`, or in the whole file. 0 if that cannot be told. */
export const writingAt = (html, { text, count } = {}) => {
  if (!count || !text) return count || 0;
  const at = html.indexOf(text);
  return at < 0 || html.indexOf(text, at + 1) >= 0 ? 0 : (html.slice(0, at).match(/<section\b/g) || []).length + count;
};
/** The slides that are new or not as they were. One that only moved is neither, also when its label has another number now. */
export const changed = (old, now) => { const bare = s => s.source.replace(/^(<section\b[^>]*?\saria-label="Slide )\d+/, '$1'), was = new Set(old.map(bare)); return now.flatMap((s, k) => was.has(bare(s)) ? [] : [k]); };

/** How many slides a new deck will have, if someone said so ("12 slides", "a 12-slide deck"). The last one said counts; 0 if nobody did. */
export const planned = words => { const n = Number([...words.matchAll(/\b(\d{1,2})[ -]slides?\b/gi)].at(-1)?.[1] || 0); return n > 1 ? n : 0; };
/** Seconds until a deck of `total` slides is written, from the pace of the slides so far: `begun` is [[slide, second it was begun]]. null until three show a pace, or once the last one is begun. */
export const left = (begun, total, now) => {
  const [n, at] = begun.at(-1) || [0, 0], [n0, at0] = begun[0] || [0, 0];
  if (begun.length < 3 || n >= total) return null;
  return Math.max(1, (at - at0) / (n - n0) * (total - n + 1) - (now - at));
};
/** How far the bar is after `s` seconds: by the slides written if their number is known. Otherwise it only slows down as it fills. It is never full before the answer is there. */
export const filled = (s, done = 0) => done ? Math.min(.94, done) : .9 * (1 - Math.exp(-s / 70));
export const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const about = s => s === null ? '' : s < 15 ? 'A few seconds left to write' : s < 55 ? 'Under a minute left to write' : `About ${Math.round(s / 60)} min left to write`;

const wave = size => { // a sheet of water whose right edge is a wave; twice as high as its box, so it can roll by half of itself
  let edge = '';
  for (let y = 0; y <= 160; y += 4) edge += ` L${(388 + size * Math.sin(y / 80 * Math.PI * 2)).toFixed(1)} ${y}`;
  return `<svg viewBox="0 0 400 160" preserveAspectRatio="none"><path d="M0 0${edge} L0 160 Z"/></svg>`;
};

/** `load(path)` gives a deck's file, `name(path)` its title, `path` is the deck that is open, `asked` the person's message. `tell({ file, slide, mode })` hears where the work is, `go()` takes the person there. Gives { el, step, saved, say, heard, see, end }. */
export function waiting({ make, load, name, path = '', asked = '', tell = () => {}, go }) {
  const sea = make('div', { className: 'sea' }), now = make('p', { className: 'doing' }), past = make('span'), time = make('span', { textContent: '0:00' }), rest = make('span'), there = make('button', { type: 'button', className: 'see', hidden: true, onclick: () => go?.() });
  sea.innerHTML = `<div>${wave(6)}</div>`;
  time.setAttribute('role', 'timer'); // not read out every second
  rest.setAttribute('aria-live', 'off');
  const el = make('div', { className: 'busy-w' }, sea, make('div', {}, now, there, time), make('div', { className: 'past' }, past, rest));
  const start = Date.now();
  let html = '', slides = [], open = '', over = false, queue = Promise.resolve(), full = 0, total = planned(asked), begun = [], making = false, writes = false;
  const swap = (node, text) => {
    if (node.dataset.now === text) return;
    node.dataset.now = text;
    if (text === 'Thinking') { // its letters ride the water
      const letters = make('span', { className: 'float', ariaHidden: 'true' }, ...[...text].map((c, k) => { const i = make('i', { textContent: c }); i.style.setProperty('--n', k); return i; }));
      node.replaceChildren(make('span', { className: 'heard', textContent: text }), letters);
    } else node.textContent = text;
    node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, easing: 'ease-out' });
  };
  const tick = () => {
    const s = (Date.now() - start) / 1000, more = making && writes ? left(begun, total, s) : null, n = begun.at(-1)?.[0] || 0;
    time.textContent = clock(s);
    rest.textContent = about(more);
    sea.style.setProperty('--p', full = Math.max(full, filled(s, making && total && n ? (n - (writes ? .5 : 0)) / total : 0))); // never back
  };
  const later = act => { queue = queue.then(() => over || act()).catch(() => {}); return queue; }; // one after another: a step may need the file of the step before
  const show = async file => { if (file !== open) begun = []; slides = slidesOf(html = file ? await load(file).catch(() => '') : ''); open = file; };
  const called = file => `“${name(file)}”`, count = n => `${n} ${n === 1 ? 'slide' : 'slides'}`;
  swap(now, 'Thinking');
  tick();
  const beat = setInterval(tick, 1000);
  later(async () => { tell({ file: path, mode: 'think' }); await show(path); });
  return {
    el,
    /** A step of the assistant: { kind: 'read' | 'change' | 'think' | 'other', file, text, line, count } and words to fall back on. */
    step: ({ kind, file, ...where }, words) => later(async () => {
      writes = false;
      if (kind === 'think') { tell({ file: open, mode: 'think' }); return swap(now, 'Thinking'); }
      if (!file || kind === 'other') return swap(now, words);
      if (file !== open) await show(file);
      const k = slideAt(slides, where), writing = writingAt(html, where);
      if (kind === 'change' && !begun.length) making = slides.length < 2; // a new deck, or one with only its first slide
      if (kind === 'change' && writing) {
        writes = true;
        if (writing > (begun.at(-1)?.[0] || 0)) begun.push([writing, (Date.now() - start) / 1000]);
        if (writing > total) total = 0; // it became longer than was said
      }
      const born = !!writing && (where.text ? !/<section\b/.test(where.text) : writing > slides.length); // not there yet
      tell({ file, slide: writing || k + 1, born, mode: kind }); // Antigravity does not say which slide it changes: then it is 0
      if (kind === 'change') swap(now, writing ? `Writing slide ${writing}${making && total ? ` of ${total}` : ''}` : !slides.length ? 'Writing the new mirage' : k >= 0 ? `Changing slide ${k + 1}` : `Changing ${called(file)}`);
      else swap(now, k > 0 ? `Reading ${called(file)} from slide ${k + 1}` : `Reading ${called(file)}`);
    }),
    /** A deck's file was changed. */
    saved: file => later(async () => {
      writes = false;
      const old = file === open ? slides : [], was = html;
      await show(file);
      const news = old.length ? touched(was, html).map(n => n - 1) : []; // a changed style counts for the slides that use it
      tell({ file, slide: news.length ? news[0] + 1 : 0, slides: news.map(k => k + 1), mode: 'saved' });
      swap(past, !old.length ? `The mirage has ${count(slides.length)} now` : !news.length ? past.dataset.now || `${called(file)} saved` : news.length > 3 ? `${count(news.length)} saved` : `${news.length > 1 ? 'Slides' : 'Slide'} ${news.map(k => k + 1).join(', ').replace(/, (\d+)$/, ' and $1')} saved`);
    }),
    /** What the assistant has written to the person so far: it may say how many slides it plans. */
    heard: words => later(() => { if (!begun.length) total = planned(words) || total; }),
    /** It looks at these slides now. */
    check: (file, slides, words) => later(() => { tell({ file, slides, mode: 'check' }); swap(now, words); }),
    /** The slide being changed, when another one is on screen. 0 if there is none. */
    see: slide => { there.hidden = !slide || slide > slides.length; if (slide) there.textContent = `Show slide ${slide}`; },
    say: words => later(() => { tell({ file: open, mode: 'say' }); swap(now, words); }),
    end() {
      over = true;
      clearInterval(beat);
      tell({ file: open, mode: 'end' });
      if (matchMedia('(prefers-reduced-motion: reduce)').matches || !el.isConnected) return el.remove();
      sea.style.setProperty('--p', 1);
      el.style.overflow = 'hidden'; // closes instead of vanishing, so the answer does not jump
      el.animate([{ height: `${el.offsetHeight}px`, opacity: 1 }, { height: 0, opacity: 0 }], { duration: 260, easing: 'cubic-bezier(.23, 1, .32, 1)' }).finished.finally(() => el.remove());
    },
  };
}
