// The page where somebody makes a look of their own: choices on the left, real slides wearing them on the right.
// It is drawn into a page of desert.js: on its own from the editor (lookPage), or as a step of a new mirage.
import { desert } from './desert.js';
import { LAND } from './starter.js';
import { fromChat, BUILT_IN, FONTS, NAMES, decode, derive, encode, freshId, hard, isDark, letters, mended, origin } from './looks.js';

const MAIN = [['bg', 'Background'], ['fg', 'Text'], ['accent', 'Accent']], WORDS = ['Background', 'Text', 'Accent text', 'Accent area', 'Text on accent', 'Second colour', 'Warning'];
const SLIDES = ['Title', 'Cards', 'Sentence', 'Numbers'];

/** Puts a look on a drawn slide: the word of one somebody made, or the name of one that comes with Bardi. */
export const wear = (el, word, side = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark') => {
  const mine = decode(word), c = mine?.[side];
  el.dataset.wear = mine ? 'mine' : word;
  [['--b', 0], ['--f', 1], ['--s', 3]].forEach(([part, k]) => c ? el.style.setProperty(part, c[k]) : el.style.removeProperty(part));
  const title = el.querySelector('b');
  if (title) Object.assign(title.style, mine ? letters(mine) : { fontFamily: '', fontWeight: '', fontStretch: '', letterSpacing: '' });
};
/** A small drawn slide that wears a look. */
export const swatch = ({ make, look, title = 'A day in the desert' }) => {
  const leaf = make('div', { className: 'leaf front', ariaHidden: 'true' });
  leaf.innerHTML = `<i class="disc"></i><svg class="hills" viewBox="0 0 2040 620" preserveAspectRatio="none">${LAND}</svg>`;
  leaf.append(make('b', { textContent: title }));
  wear(leaf, look);
  return leaf;
};

/** Real slides that wear a look, with a choice of slide and of dark or light. `word` gives the look; `turned` hears that somebody chose the other side. */
export function tryOn({ make, play, home, title, word, turned = () => {} }) {
  let at = 0, side = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark', due = 0;
  const frame = make('iframe', { src: `${home}engine/sample.html`, title, tabIndex: -1 }), sides = make('div', { className: 'seg' }), dots = make('div', { className: 'seg' });
  const root = make('div', { className: 'try-on' }, make('div', { className: 'screen' }, frame), make('div', { className: 'under' }, dots, sides));
  let soft = false; // the colours glide, but not while somebody drags
  const dress = (glide = false) => { soft ||= glide; due ||= requestAnimationFrame(() => { due = 0; frame.contentWindow?.postMessage({ dress: word(), theme: side, at, soft }, new URL(home).origin); soft = false; }); };
  frame.onload = () => { dress(); root.classList.add('ready'); };
  const drawSides = () => segment({ make, play }, sides, 'Light or dark', [['dark', 'Dark'], ['light', 'Light']], side, v => { turn(v); turned(); });
  const drawDots = () => segment({ make, play }, dots, 'Slide', SLIDES.map((s, k) => [k, s]), at, v => { at = v; drawDots(); dress(); });
  const turn = v => { side = v; drawSides(); dress(true); };
  drawSides();
  drawDots();
  return { root, dress, turn, get side() { return side; } };
}
/** A row of buttons of which one is on. */
export const segment = ({ make, play }, box, label, all, now, choose) => {
  const on = [...box.children].indexOf(document.activeElement);
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', label);
  box.replaceChildren(...all.map(([value, words]) => { const b = make('button', { type: 'button', textContent: words, onclick: () => { play('tap'); choose(value); } }); b.setAttribute('aria-pressed', value === now); return b; }));
  box.children[on]?.focus({ preventScroll: true });
};

// hue, strength and light, as people think of a colour
const parts = hex => {
  const [r, g, b] = [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16) / 255), top = Math.max(r, g, b), span = top - Math.min(r, g, b);
  return [span ? ((top === r ? (g - b) / span : top === g ? (b - r) / span + 2 : (r - g) / span + 4) * 60 + 360) % 360 : 0, top ? span / top * 100 : 0, top * 100];
};
const whole = ([h, s, v]) => '#' + [5, 3, 1].map(n => { const k = (n + h / 60) % 6, c = v / 100 * (1 - s / 100 * Math.max(0, Math.min(k, 4 - k, 1))); return Math.round(c * 255).toString(16).padStart(2, '0'); }).join('');

/** One colour: a field for its strength (sideways) and light (up), a strip for its tone, and its code. */
function picker({ make, changed }) {
  let at = [0, 0, 0];
  const code = make('input', { maxLength: 7, spellcheck: false, autocomplete: 'off', ariaLabel: 'Colour code' });
  const set = (k, v) => { at[k] = Math.min(k ? 100 : 359, Math.max(0, v)); draw(); changed(whole(at)); };
  const [tone, strength, light] = ['Colour', 'Strength', 'Light'].map((name, k) => make('input', { type: 'range', min: 0, max: k ? 100 : 359, step: 1, ariaLabel: name, oninput: e => set(k, +e.target.value) }));
  // the field is for a pointer; the two sliders in it are for the keyboard and a screen reader, and up and down work in both
  const field = make('div', { className: 'field' }, make('i'), strength, light);
  strength.onkeydown = e => { const step = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (step) { e.preventDefault(); set(2, at[2] + step * (e.shiftKey ? 10 : 1)); } };
  const drag = e => {
    const { left, top, width, height } = field.getBoundingClientRect(), part = v => Math.round(Math.min(1, Math.max(0, v)) * 100);
    at = [at[0], part((e.clientX - left) / width), 100 - part((e.clientY - top) / height)];
    draw();
    changed(whole(at));
  };
  field.onpointerdown = e => { if (e.button) return; e.preventDefault(); field.setPointerCapture(e.pointerId); strength.focus({ preventScroll: true }); field.onpointermove = drag; drag(e); };
  field.onpointerup = field.onpointercancel = () => { field.onpointermove = null; };
  const draw = (keep = false) => {
    const [h, s, v] = at, full = whole([h, 100, 100]);
    [tone, strength, light].forEach((t, k) => { t.value = at[k]; });
    for (const [name, value] of [['--tone', full], ['--now', whole(at)], ['--x', `${s}%`], ['--y', `${100 - v}%`]]) root.style.setProperty(name, value);
    if (!keep) code.value = whole(at);
  };
  code.oninput = () => {
    const hex = /^#?([0-9a-f]{6})$/i.exec(code.value.trim())?.[1];
    if (hex) { at = parts('#' + hex.toLowerCase()); draw(true); changed('#' + hex.toLowerCase()); }
  };
  code.onblur = () => draw();
  const root = make('div', { className: 'paint' }, field, make('div', { className: 'tone' }, tone, code));
  return { root, set: hex => { const now = parts(hex); if (whole(at) !== hex) at = [now[1] ? now[0] : at[0], now[1], now[2]]; draw(); } }; // a grey keeps the tone it had
}

/** `start` is a look as a word, `was` the look that is being changed. `keep` saves { name, look }; `back` leaves without saving.
    `talk` lends this page the chat: it puts it in a box and gives what takes it back. */
export function lookMaker({ desk, art, make, play, home, start = BUILT_IN[0].look, was, name = '', others = [], keep, back, talk, stays = false }) {
  let pick, seed, own, fixed, type, tab = was ? 'colours' : 'chat', every = false, called = false, chosen = 0, busy = false, title = name, from = start;
  const begin = word => {
    const look = decode(word);
    from = word;
    // the three colours it was made from are those of one theme. What differs from what they give was tuned by hand, and stays when one of them changes
    const made = look.id !== decode(BUILT_IN[0].look).id, from3 = made && origin(look);
    seed = made ? null : { dark: look.dark, light: look.light };
    pick = made ? from3.pick : { bg: look.dark[0], fg: look.dark[1], accent: look.dark[3] };
    own = made ? from3.tuned : { dark: {}, light: {} };
    fixed = { dark: {}, light: {} };
    type = { font: look.font, weight: look.weight, width: look.width, spacing: look.spacing };
  };
  begin(start);
  const away = () => { lend(); if (!stays) view.replaceWith(art); }; // on its own page the slides leave with the page
  const id = was ? decode(was).id : freshId();
  const all = theme => (seed || derive(pick))[theme].map((c, k) => own[theme][k] || fixed[theme][k] || c);
  // every step can be taken back. What changes in one go, such as a drag, is one step
  const past = [], snap = () => structuredClone({ pick, seed, own, fixed, type, from });
  let last = snap(), going = 0;
  const step = (whole = true) => {
    if (whole || !going) past.push(last);
    clearTimeout(going);
    going = whole ? 0 : setTimeout(() => { going = 0; }, 600);
    last = snap();
    undo.disabled = false;
  };
  const word = () => encode({ id, dark: all('dark'), light: all('light'), ...type });

  // ---------- the slides ----------
  const slides = tryOn({ make, play, home, title: 'Your look on real slides', word, turned: () => { chosen = Math.min(chosen, shown().length - 1); paint(); } }), view = slides.root;

  // ---------- the choices ----------
  const field = make('input', { value: title, maxLength: 40, autocomplete: 'off', placeholder: 'My look', dir: 'auto', oninput: () => { title = field.value.trim(); called = false; wrong.textContent = ''; } });
  const wrong = make('p', { className: 'error' }), warn = make('p', { className: 'warns' }), tabs = make('div', { className: 'seg tabs' }), body = make('div', { className: 'knobs' }), starts = make('div', { className: 'starts' });
  wrong.setAttribute('role', 'alert');
  warn.setAttribute('role', 'status');
  const swatches = make('div', { className: 'swatches' }), which = make('span', { ariaLive: 'polite' });
  const more = make('button', { type: 'button', onclick: () => { play('tap'); every = !every; chosen = 0; drawTab(); } }), about = make('div', { className: 'which' }, which, more);
  const ground = () => isDark(pick.bg) ? 'dark' : 'light'; // the slides where the three picked colours are seen as they are
  const wheel = picker({ make, changed: hex => {
    if (!every) {
      pick[MAIN[chosen][0]] = hex;
      seed = null;
      fixed = { dark: {}, light: {} };
      if (slides.side !== ground()) slides.turn(ground());
    } else { own[slides.side][chosen] = hex; delete fixed[slides.side][chosen]; }
    step(false);
    paint(false);
  } });
  const shown = () => !every ? MAIN.map(([key, label]) => [pick[key], label]) : all(slides.side).map((c, k) => [c, WORDS[k]]);
  const paint = (move = true) => {
    const list = shown();
    if (swatches.childElementCount !== list.length || move) swatches.replaceChildren(...list.map(([, label], k) => {
      const b = make('button', { type: 'button', onclick: () => { chosen = k; play('tap'); paint(); swatches.children[k].focus(); } }, make('span', { textContent: label }));
      b.title = label;
      b.setAttribute('aria-pressed', k === chosen);
      return b;
    }));
    swatches.classList.toggle('all', every);
    const other = { dark: 'light', light: 'dark' }[ground()], says = every ? `${WORDS[chosen]}, on ${slides.side} slides` : slides.side === ground() ? `Bardi makes the ${other} slides to match.` : `Bardi made these ${other} slides.`;
    if (which.textContent !== says) which.textContent = says;
    list.forEach(([c], k) => { swatches.children[k].style.cssText = `--c: ${c}; --i: ${isDark(c) ? '#ffffff' : '#141210'}`; });
    for (const b of starts.children) wear(b.firstChild, b.value, slides.side);
    if (move && tab !== 'letters') wheel.set(list[chosen][0]);
    const bad = ['dark', 'light'].map(theme => [theme, hard(all(theme))]).filter(([, what]) => what.length);
    warn.classList.toggle('bad', !!bad.length);
    warn.replaceChildren(...(bad.length ? [make('span', { textContent: `Hard to read${bad.length === 1 ? ` in ${bad[0][0]}` : ''}: ${[...new Set(bad.flatMap(([, what]) => what))].map((w, k) => k ? w.toLowerCase() : w).join(', ')}.` }), make('button', { type: 'button', textContent: 'Fix it', onclick: mend })] : [make('span', { textContent: 'Easy to read in dark and light.' })]));
    slides.dress(move);
  };
  const mend = () => {
    for (const theme of ['dark', 'light']) { const now = all(theme); mended(now).forEach((c, k) => { if (c !== now[k]) { fixed[theme][k] = c; delete own[theme][k]; } }); }
    step();
    play('change', 2);
    paint();
    save.focus();
  };
  const slider = (label, key, min, max, words) => {
    const out = make('output', { textContent: words(type[key]) }), input = make('input', { type: 'range', min, max, step: key === 'weight' ? 50 : 1, value: type[key], oninput: () => { type[key] = +input.value; out.textContent = words(type[key]); step(false); drawFonts(); slides.dress(); } });
    input.disabled = min === max;
    return make('label', {}, make('span', { textContent: label }), input, out);
  };
  const fonts = make('div', { className: 'fonts' });
  const drawFonts = () => [...fonts.children].forEach(l => { const font = l.querySelector('input').value, [low, high] = FONTS[font][2]; Object.assign(l.querySelector('b').style, letters({ ...type, font, weight: Math.min(high, Math.max(low, type.weight)), width: font === 'archivo' ? type.width : 100 })); });
  const drawTab = () => {
    host.hidden = tab !== 'chat';
    body.hidden = tab === 'chat';
    segment({ make, play }, tabs, 'What to change', [['chat', 'Chat'], ['colours', 'Colours'], ['letters', 'Titles']], tab, v => { tab = v; chosen = 0; drawTab(); });
    if (tab === 'chat') return paint();
    if (tab === 'colours') {
      if (!every && slides.side !== ground()) slides.turn(ground());
      more.textContent = every ? 'Back to three colours' : 'Fine-tune every colour';
      if (body.firstChild !== starts && body.firstChild !== swatches) body.replaceChildren(...(was ? [] : [starts]), swatches, about, wheel.root); // the field stays, so nothing flickers
      return paint();
    }
    fonts.setAttribute('role', 'radiogroup');
    fonts.setAttribute('aria-label', 'Font');
    fonts.replaceChildren(...Object.entries(FONTS).map(([font, [label, , [low, high]]]) => make('label', {}, make('input', { type: 'radio', name: 'font', value: font, checked: font === type.font, onclick: e => e.target.focus(), onchange: () => {
      type = { ...type, font, weight: Math.min(high, Math.max(low, type.weight)), width: font === 'archivo' ? type.width : 100 };
      step();
      play('change');
      drawTab();
      slides.dress(true);
      fonts.querySelector(':checked').focus();
    } }), make('b', { textContent: 'A day' }), make('span', { textContent: label }))));
    const [low, high] = FONTS[type.font][2];
    body.replaceChildren(fonts, make('div', { className: 'picker' }, slider('Weight', 'weight', low, high, v => v), ...(type.font === 'archivo' ? [slider('Width', 'width', 62, 125, v => `${v}%`)] : []), slider('Spacing', 'spacing', -60, 30, v => v > 0 ? `+${v}` : v)));
    drawFonts();
    paint();
  };
  const drawStarts = () => {
    starts.setAttribute('role', 'group');
    starts.setAttribute('aria-label', 'Start from');
    starts.replaceChildren(...[...BUILT_IN, ...others].map(l => {
      const b = make('button', { type: 'button', title: `Start from ${l.name}`, value: l.look, onclick: () => { begin(l.look); step(); play('change'); chosen = 0; drawStarts(); slides.turn(ground()); drawTab(); starts.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true }); } }, swatch({ make, look: l.look, title: 'Aa' }), make('span', { textContent: l.name, dir: 'auto' }));
      b.setAttribute('aria-pressed', l.look === from);
      return b;
    }));
  };

  const save = make('button', { className: 'main', textContent: was ? 'Save changes' : 'Save look' });
  const cancel = make('button', { type: 'button', textContent: 'Cancel', onclick: () => { if (busy) return; play('tap'); away(); back(); } });
  const undo = make('button', { type: 'button', className: 'undo-look', textContent: 'Undo', disabled: true, onclick: () => {
    if (busy || !past.length) return;
    last = past.pop();
    ({ pick, seed, own, fixed, type, from } = structuredClone(last));
    clearTimeout(going);
    going = 0;
    chosen = 0;
    play('tap');
    drawStarts();
    slides.turn(every ? slides.side : ground());
    drawTab();
    if (!past.length) { undo.disabled = true; save.focus(); }
  } });
  const host = make('div', { className: 'talk' });
  const form = make('form', { className: 'look-maker', onsubmit: async e => {
    if (e.target !== form) return; // a message in the chat
    e.preventDefault();
    if (busy) return;
    if (!title) { wrong.textContent = 'Give your look a name first.'; play('fail'); return field.focus(); }
    busy = save.disabled = true;
    try { await keep({ name: title, look: word() }); play('done'); away(); }
    catch (why) { wrong.textContent = why?.message || String(why); play('fail'); }
    busy = save.disabled = false;
  } }, tabs, host, body, warn, wrong, make('label', { className: 'title' }, 'Name', field), make('div', { className: 'row' }, save, cancel, undo));
  art.replaceWith(view);
  desk.paint('look-maker', true, desk.h(was ? 'Change your look' : 'Make your own look'), form);
  drawStarts();
  const lend = talk(host, {
    was: was && name,
    now: () => ({ name: title, look: word() }),
    /** Puts on what the chat wrote. A name somebody typed stays. */
    wear: said => {
      const made = fromChat(said, decode(word()));
      if (!made) return;
      begin(made.look);
      step();
      if (!title || called) { title = field.value = made.name; called = true; wrong.textContent = ''; }
      slides.turn(ground());
      chosen = 0;
      drawStarts();
      drawTab();
    },
  });
  drawTab();
  if (tab === 'chat') host.querySelector('textarea').focus({ preventScroll: true }); else field.focus({ preventScroll: true });
  return away;
}

/** The same as a page of its own, opened from the editor. */
export function lookPage({ make, play, shown, done, home, start, was, name, others, keep, talk }) {
  let away;
  const art = make('div'), desk = desert({ make, art, done: () => { removeEventListener('keydown', keys, true); away?.(); done(); } });
  const keys = e => { if (e.key === 'Escape' && !e.target.closest?.('#chat')) { e.preventDefault(); e.stopPropagation(); desk.close(); } };
  addEventListener('keydown', keys, true);
  desk.root.classList.add('new-deck', 'calm');
  desk.show(shown).finally(() => { away = lookMaker({ desk, art, make, play, home, start, was, name, others, talk, stays: true, back: desk.close, keep: async look => { await keep(look); desk.close(); } }); });
}
