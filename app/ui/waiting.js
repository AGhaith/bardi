// What a person sees while the assistant works: the slides of the deck it has in hand, with their own titles, and what it does to them. It reads
// them, tries where things could go, writes on the one it is changing, and a slide is drawn again once it is saved. Everything shown comes from
// the assistant's steps and the deck's file. Where neither says which slide, nothing claims to know.
const plain = s => s.replace(/<[^>]*>/g, ' ').replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, n) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' })[n]).replace(/\s+/g, ' ').trim();
/** The slides in a deck's file: { title, lines, picture, source, line }. `line` is where it starts. */
export const slidesOf = html => [...html.matchAll(/<section\b([^>]*\bclass="[^"]*\bslide\b[^>]*)>([\s\S]*?)<\/section>/g)].map(m => {
  const label = /aria-label="(?:Slide \d+: )?([^"]*)"/.exec(m[1])?.[1], body = m[2].replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '');
  return { title: plain(label || /<h[12]\b[^>]*>([\s\S]*?)<\/h[12]>/.exec(body)?.[1] || ''), lines: Math.min(3, (body.match(/<(p|li)\b/g) || []).length), picture: /<(img|svg|video|canvas)\b/.test(body), source: m[0], line: html.slice(0, m.index).split('\n').length };
});
/** Which slide a step is about: the one with the words it replaces, or with the first line it reads. -1 if that cannot be told. */
export const slideAt = (slides, { text, line } = {}) => {
  if (text) { const found = slides.flatMap((s, k) => s.source.includes(text) ? [k] : []); return found.length === 1 ? found[0] : -1; }
  return line ? slides.findLastIndex(s => s.line <= line) : -1;
};
/** The slides that are new or not as they were. One that only moved is neither. */
export const changed = (old, now) => { const was = new Set(old.map(s => s.source)); return now.flatMap((s, k) => was.has(s.source) ? [] : [k]); };

const PENCIL = '<svg class="pencil" viewBox="0 0 40 40"><path class="wood" d="M4 36l3-11 8 8z"/><path class="lead" d="M4 36l1.2-4.4 3.2 3.2z"/><path class="body" d="M7 25 27 5l8 8-20 20z"/><path class="end" d="M27 5l2.5-2.5a4 4 0 0 1 5.6 0l2.4 2.4a4 4 0 0 1 0 5.6L35 13z"/></svg>';
const DRAFTS = [[[10, 12, 74, 14], [10, 34, 50, 38], [68, 34, 70, 38]], [[10, 12, 60, 60], [78, 16, 60, 14], [78, 38, 60, 30]], [[28, 14, 92, 18], [10, 42, 38, 30], [55, 42, 38, 30], [100, 42, 38, 30]]];

/** `load(path)` gives a deck's file, `name(path)` its title, `path` and `slide` are what is open. Gives { el, step, saved, say, end }. */
export function waiting({ make, load, name, path = '', slide = 0 }) {
  const track = make('div', { className: 'track' }), board = make('div', { className: 'board', ariaHidden: 'true' }, track);
  const now = make('span', { textContent: 'Thinking' }), past = make('p', { className: 'past' }), el = make('div', { className: 'wait busy-w' }, board, make('div', { className: 'doing' }, now), past);
  let slides = [], open = '', active = 0, over = false, queue = Promise.resolve();
  const swap = (node, text) => { if (node.textContent === text) return; node.textContent = text; node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, easing: 'ease-out' }); };
  const card = (s, k) => {
    const c = make('div', { className: 'card-w' }, make('small', { textContent: s ? k + 1 : '' }), make('b', { textContent: s?.title || '' }));
    const rest = make('div', { className: s?.picture ? 'rest pic' : 'rest' }, make('div', {}, ...Array.from({ length: s?.lines || 0 }, () => make('i'))));
    if (s) c.append(rest);
    return c;
  };
  const go = k => {
    active = Math.max(0, Math.min(k, track.children.length - 1));
    track.style.setProperty('--at', active);
    [...track.children].forEach((c, n) => { c.classList.toggle('on', n === active); if (n !== active) c.querySelector('.tools-w')?.remove(); });
    const c = track.children[active];
    if (c && !c.querySelector('.tools-w')) {
      const t = make('div', { className: 'tools-w' });
      t.innerHTML = `<svg class="drafts" viewBox="0 0 148 83">${DRAFTS.map((d, n) => `<g style="--n:${n}">${d.map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3"/>`).join('')}</g>`).join('')}</svg><span class="ruler"></span>${PENCIL}`;
      c.append(t);
    }
  };
  const mode = m => { board.dataset.mode = m; };
  const show = async (file, k = 0) => {
    const html = file ? await load(file).catch(() => '') : '';
    slides = slidesOf(html);
    open = file;
    track.replaceChildren(...(slides.length ? slides.map(card) : [card()]));
    go(k);
  };
  const later = act => { queue = queue.then(() => over || act()).catch(() => {}); return queue; }; // one after another: a step may need the file of the step before
  const called = file => `“${name(file)}”`, count = n => `${n} ${n === 1 ? 'slide' : 'slides'}`;
  mode('think');
  later(async () => { await show(path, slide); swap(past, slides.length ? `${count(slides.length)} in ${called(path)}` : ''); });
  return {
    el,
    /** A step of the assistant: { kind: 'read' | 'change' | 'think' | 'other', file, text, line } and words to fall back on. */
    step: ({ kind, file, ...where }, words) => later(async () => {
      if (kind === 'think') { mode('think'); return swap(now, 'Thinking'); }
      if (!file || kind === 'other') { mode(kind === 'read' ? 'read' : 'think'); return swap(now, words); }
      if (file !== open) await show(file);
      const k = slideAt(slides, where);
      if (k >= 0) go(k);
      mode(kind !== 'change' ? 'read' : k >= 0 || !slides.length ? 'write' : 'think'); // Antigravity does not say which slide it changes; the saved file does
      if (kind === 'change') swap(now, !slides.length ? 'Writing the new deck' : k >= 0 ? `Changing slide ${k + 1}` : `Changing ${called(file)}`);
      else swap(now, k > 0 ? `Reading ${called(file)} from slide ${k + 1}` : `Reading ${called(file)}`);
    }),
    /** A deck's file was changed. */
    saved: file => later(async () => {
      const old = file === open ? slides : [];
      await show(file, active);
      const news = changed(old, slides);
      if (news.length) go(news[0]);
      news.forEach((k, n) => { const c = track.children[k]; c.classList.add('fresh'); c.style.setProperty('--n', Math.min(n, 8)); });
      swap(past, !old.length ? `The deck has ${count(slides.length)} now` : !news.length ? `${called(file)} saved` : news.length > 3 ? `${count(news.length)} saved` : `Slide ${news.map(k => k + 1).join(', ')} saved`);
    }),
    say: words => later(() => { mode('say'); swap(now, words); }),
    end() {
      over = true;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches || !el.isConnected) return el.remove();
      el.style.overflow = 'hidden'; // closes instead of vanishing, so the answer does not jump
      el.animate([{ height: `${el.offsetHeight}px`, opacity: 1 }, { height: 0, opacity: 0 }], { duration: 260, easing: 'cubic-bezier(.23, 1, .32, 1)' }).finished.finally(() => el.remove());
    },
  };
}
