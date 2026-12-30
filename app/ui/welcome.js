// The first launch: three short screens, then sign in or go on as a guest, and last the assistant that answers in the chat.
import { desert } from './desert.js';

// One flat picture that tells one story: ask for a deck, get it, fix it by hand, keep it. The dot is every full stop.
// Behind it one desert goes from dawn to night: img/*.webp are stills of the dunes in decks/welcome.html, one per screen.
const CAT = '<path class="tail" d="M404 300c58 0 62-62 30-72"/><path class="fur" d="M262 316c-6-62 22-104 66-104s86 40 86 104z"/><path class="fur" d="M264 214l-6-62 34 22a62 62 0 0 1 44 0l34-22-6 62a50 46 0 0 1-100 0z"/><path class="line" d="M288 216q8 8 16 0M324 216q8 8 16 0M308 232q6 6 12 0"/>';
const PICTURE = `<svg viewBox="0 0 640 520">
  <rect class="paper" x="30" y="50" width="580" height="363" rx="20"/>
  <g class="scene s0" aria-hidden="true"><text class="hello" x="72" y="180">Hello</text>
    <rect class="col c1" x="330" y="296" width="58" height="76" rx="7"/><rect class="col c2" x="404" y="236" width="58" height="136" rx="7"/><rect class="col c3" x="478" y="150" width="58" height="222" rx="7"/><path class="floor" d="M72 373H568"/></g>
  <g class="scene s1 s2 s6" aria-hidden="true"><g transform="translate(-12 96)"><g class="cat">${CAT}</g><path class="purr" d="M206 246q-14-20 0-40M182 256q-20-30 0-60M484 236q14-20 0-40M508 246q20-30 0-60"/></g></g>
  <g class="scene s2" aria-hidden="true"><path class="guide gx" d="M320 30V433"/><path class="guide gy" d="M10 116H630"/></g>
  <g class="scene s1 s2 s6"><g class="drag"><rect class="pick" y="82" height="64" rx="5"/><text class="name" y="132">Why cats purr</text><path class="hand" d="M0 0l12 46 11-16 20-3z"/></g></g>
  <g class="scene s1 s6" aria-hidden="true"><g class="say"><path d="M30 440h404a18 18 0 0 1 18 18v36a18 18 0 0 1-18 18H30a18 18 0 0 1-18-18v-36a18 18 0 0 1 18-18z"/><text x="36" y="485">Make a mirage about why cats purr</text></g></g>
  <g class="scene s3 s4" aria-hidden="true"><path class="base" d="M14 424h612l-20 30a16 16 0 0 1-13 7H47a16 16 0 0 1-13-7z"/>
    <path class="room" d="M65 254h142a10 10 0 0 1 10 10v82a10 10 0 0 1-10 10H65a10 10 0 0 1-10-10v-82a10 10 0 0 1 10-10zM249 254h142a10 10 0 0 1 10 10v82a10 10 0 0 1-10 10H249a10 10 0 0 1-10-10v-82a10 10 0 0 1 10-10zM433 254h142a10 10 0 0 1 10 10v82a10 10 0 0 1-10 10H433a10 10 0 0 1-10-10v-82a10 10 0 0 1 10-10z"/>
    <g class="deck d1"><rect x="55" y="126" width="162" height="102" rx="10"/><path d="M76 156h78M76 180h48"/></g>
    <g class="deck d2"><rect x="239" y="126" width="162" height="102" rx="10"/><g transform="translate(186 92) scale(.43)">${CAT}</g></g>
    <g class="deck d3"><rect x="423" y="126" width="162" height="102" rx="10"/><path d="M446 208v-24M472 208v-42M498 208v-60"/></g></g>
  <g class="scene s5" aria-hidden="true"><rect class="face" x="62" y="82" width="190" height="299" rx="14"/><g transform="translate(-62 161) scale(.62)">${CAT}</g><text class="full" x="286" y="226"></text><text class="at" x="286" y="272"></text><path class="floor" d="M286 338H560"/></g>
  <g class="spot" aria-hidden="true"><circle class="hop" r="15"/></g>
</svg>`;
const STEPS = [
  ['Welcome to Bardi', 'Make slides that move. They open on your computer, with or without the internet.'],
  ['Say what you want', 'Describe your talk in the chat. Bardi works with the assistant you already use: Claude, Codex or Antigravity. You can also make mirages by hand, without one.'],
  ['Change it by hand', 'Everything on a slide can be moved, resized and rewritten. Try it: drag the title to the middle.'],
];

/** With `ask`, a title and a form, it shows only that page. Returns how to close it. */
export function welcome({ make, google, turnOn, syncOn, privacy, play, shown, done, ask, helpers }) {
  const art = make('div', { className: 'art' });
  art.innerHTML = PICTURE;
  const { root, text, show, paint: turn, close: leave, button, h, p, say } = desert({ make, art, done });
  const svg = art.firstChild;

  // ---------- the title you can drag ----------
  const title = svg.querySelector('.drag'), LEFT = 72; // how far it sits from the left before anyone moves it
  let x = 0, y = 0, wide = 0, hits = '';
  const place = () => {
    svg.style.setProperty('--x', `${x}px`);
    svg.style.setProperty('--y', `${y}px`);
    const now = `${x === 0 ? 'x' : ''}${y === 0 ? 'y' : ''}`;
    if (now.length > hits.length) play('change', now === 'xy' ? 5 : 2);
    svg.classList.toggle('on-x', now.includes('x'));
    svg.classList.toggle('on-y', now.includes('y'));
    svg.classList.toggle('right', now === 'xy');
    if (now === 'xy' && root.dataset.step === '2') text.querySelector('.page:last-child .say-it').textContent = 'That is all it takes. Every mirage works like this, and Bardi saves as you go.';
    hits = now;
  };
  const move = (nx, ny) => { // zero is the middle of the slide; close to it, the title snaps like it does in the editor
    const near = v => Math.abs(v) < 11 ? 0 : v, most = 290 - wide / 2 - 14;
    x = near(Math.max(-most, Math.min(most, nx)));
    y = near(Math.max(-40, Math.min(270, ny)));
    place();
  };
  const measure = () => { // the fonts decide how wide the words are, and so where each full stop goes
    // counted by hand: the Mac's web view leaves the letter spacing (-.04em) out of getComputedTextLength
    const pen = document.createElement('canvas').getContext('2d'), long = (words, size) => { pen.font = `700 ${size}px "Bricolage Grotesque"`; return pen.measureText(words).width - words.length * .04 * size; };
    wide = long('Why cats purr', 52);
    title.querySelector('.name').setAttribute('x', 320 - wide / 2);
    title.querySelector('.pick').setAttribute('x', 304 - wide / 2);
    title.querySelector('.pick').setAttribute('width', wide + 50);
    title.querySelector('.hand').setAttribute('transform', `translate(${326 + wide / 2} 128)`);
    svg.style.setProperty('--stop', `${332 + wide / 2}px`);
    svg.style.setProperty('--hello', `${96 + long('Hello', 118)}px`);
  };
  title.addEventListener('pointerdown', e => {
    if (root.dataset.step !== '2') return;
    const scale = svg.getScreenCTM().a, from = [e.clientX - x * scale, e.clientY - y * scale];
    title.setPointerCapture(e.pointerId);
    svg.classList.add('held');
    const go = m => move((m.clientX - from[0]) / scale, (m.clientY - from[1]) / scale);
    const drop = () => { title.removeEventListener('pointermove', go); svg.classList.remove('held'); };
    title.addEventListener('pointermove', go);
    title.addEventListener('lostpointercapture', drop, { once: true });
  });
  title.addEventListener('keydown', e => {
    const step = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    // from a snapped place, one press has to get clear of the snap
    move(x + step[0], y + step[1]);
  });
  const paint = (step, ...kids) => {
    if (step === 1 || step === 6) { hits = 'xy'; x = LEFT + wide / 2 - 320; y = 0; place(); } // the assistant put it on the left
    title.toggleAttribute('tabindex', false);
    if (step === 2) { title.setAttribute('tabindex', '0'); title.setAttribute('role', 'application'); title.setAttribute('aria-label', 'Title on a sample slide. Drag it, or move it with the arrow keys.'); }
    turn(step, step > 2, ...kids);
  };
  const close = () => { removeEventListener('keydown', keys); removeEventListener('focus', again); leave(); };
  let at = 0;
  const go = step => { play('tap'); page(step); };
  const keys = e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (at > 2 && (e.key !== 'ArrowLeft' || root.dataset.step !== '3' || root.querySelector('.google')?.disabled)) return; // past the tour, or waiting for the browser
    if (e.key === 'ArrowRight') go(at + 1);
    if (e.key === 'ArrowLeft' && at) go(at - 1);
  };
  addEventListener('keydown', keys);

  const page = step => {
    at = step;
    if (step === STEPS.length) return enter();
    const [title, words] = STEPS[step];
    const where = make('div', { className: 'steps' }, ...[0, 1, 2, 3].map(k => make('i', { className: k === step ? 'on' : '' })));
    where.setAttribute('role', 'img');
    where.setAttribute('aria-label', `Step ${step + 1} of 4`);
    paint(step, h(title), say(words), make('div', { className: 'row' }, button('Next', () => go(step + 1), 'next'), step ? button('Back', () => go(step - 1)) : button('Skip', () => go(3)), where));
  };
  const enter = () => {
    at = 3;
    const problem = p('', 'error');
    problem.setAttribute('role', 'alert');
    const go = make('button', { className: 'google', textContent: 'Continue with Google', onclick: async () => {
      problem.textContent = '';
      go.disabled = true;
      go.textContent = 'Waiting for your browser';
      cancel.hidden = false;
      try { signedIn(await google(question)); }
      catch (why) { if (root.dataset.step === '5') return enter(); if (why) problem.textContent = why.message || String(why); }
      go.disabled = false;
      go.textContent = 'Continue with Google';
      cancel.hidden = true;
    } });
    const cancel = make('button', { textContent: 'Cancel', hidden: true, onclick: () => google.stop() });
    const guest = button('Continue as a guest', () => { google.stop(); play('tap'); assistant(); }, 'guest');
    const row = (name, ...words) => make('div', {}, make('dt', { textContent: name }), make('dd', {}, ...words));
    paint(3, h('Your mirages are yours'), p('You can use Bardi without giving us anything. No ads, no tracking. We never sell your data or train AI with it.', 'say-it'),
      make('dl', {},
        row('As a guest', 'Everything Bardi saves stays on this computer. Nothing is sent to us.'),
        row('Signed in', 'We keep your name, username, date of birth, email, Google picture link and any picture you add. Mirages and chats are copied to our server only if you turn that on. You can delete it all at any time.'),
        row('In the chat', 'Your messages go to the assistant you chose, under its own terms.')),
      make('div', { className: 'stack' }, go, cancel, guest), problem,
      make('div', { className: 'small' }, button('Read the privacy notes', privacy)));
  };
  const question = (title, form) => {
    const pen = document.createElement('canvas').getContext('2d'), write = (kind, words, blank, most) => {
      const line = svg.querySelector(kind);
      pen.font = '700 100px "Bricolage Grotesque"';
      line.textContent = words || blank;
      line.style.fontSize = `${Math.min(most, 27400 / pen.measureText(line.textContent).width)}px`;
      line.classList.toggle('blank', !words);
    };
    const card = () => { write('.full', form.elements.name.value.trim(), 'Your name', 46); write('.at', form.elements.username.value && `@${form.elements.username.value.toLowerCase()}`, '@username', 28); };
    form.addEventListener('input', card);
    card();
    paint(5, h(title), form);
    [...form.elements].find(e => e.required && !e.value)?.focus({ preventScroll: true });
    return ask ? close : () => {};
  };
  const signedIn = user => paint(4, h('You are signed in'), p(user.email, 'who'), p('Should Bardi keep a copy of your mirages? You can then restore them, or open them on another computer. Change this at any time under Account.', 'say-it'),
    make('div', { className: 'row' }, button('Turn backup on', () => { turnOn(); talks(); }, 'main big'), button('Not now', () => { play('tap'); talks(); })));
  const talks = () => paint(4, h('Your chats on every computer?'), p('Bardi can also keep your chats in sync, so you can go on with them on another computer. We then keep your messages on our server. Attached files stay here. Change this at any time under Account.', 'say-it'),
    make('div', { className: 'row' }, button('Sync my chats', () => { syncOn(); assistant(); }, 'main big'), button('Not now', () => { play('tap'); assistant(); })));

  // ---------- who answers in the chat ----------
  let states = null, scan = null, picked = '', went = false; // went: to download one
  const look = () => scan = helpers.look().then(found => { states = found; });
  const again = async () => { // back from installing or signing in to one
    if (root.dataset.step !== '6' || !states) return;
    const before = JSON.stringify(states);
    await look();
    if (JSON.stringify(states) !== before) { went = false; assistant(); }
    else if (went) text.querySelector('.page:last-child .still').textContent = helpers.still;
  };
  const assistant = async () => {
    if (!states) {
      paint(6, h('Looking for your assistant'), say('Bardi checks if Claude, Codex or Antigravity is on this computer.'), make('div', { className: 'row' }, button('Skip', close)));
      await scan;
      if (!root.isConnected || root.classList.contains('leaving')) return;
    }
    const all = Object.entries(helpers.all), here = all.filter(([id]) => states[id] !== 'missing'), some = here.length > 1;
    if (here.length && !here.some(([id]) => id === picked)) helpers.choose(picked = (here.find(([id]) => states[id] === 'ready') || here[0])[0]);
    const card = ([id, { name, maker, app, plan, get }]) => {
      const missing = states[id] === 'missing', words = make('span', {}, make('b', { textContent: name }), make('small', { textContent: missing ? `Works with your ${plan}` : app === name ? maker : `${app}, ${maker}` }));
      if (missing) return make('div', {}, words, make('button', { type: 'button', textContent: 'Download', ariaLabel: `Download ${app}`, onclick: () => { play('tap'); went = true; helpers.get(get); } }));
      const state = make('em', { textContent: states[id] === 'ready' ? 'Signed in' : 'Sign in from the chat' });
      return some ? make('label', {}, make('input', { type: 'radio', name: 'helper', checked: id === picked, onchange: () => { play('tap'); helpers.choose(picked = id); } }), words, state) : make('div', { className: 'only' }, words, state);
    };
    const list = make('div', { className: 'helpers' }, ...all.sort(([a], [b]) => (states[a] === 'missing') - (states[b] === 'missing')).map(card));
    if (some) { list.setAttribute('role', 'radiogroup'); list.setAttribute('aria-labelledby', 'welcome-title'); }
    const more = here.length < all.length ? ' A plan alone is not enough: its assistant must be installed too.' : '';
    const [title, words] = !here.length ? ['No assistant here yet', 'Do you pay for Claude, ChatGPT or Google AI? Download its assistant, and the chat can use your plan. You can also make mirages by hand.']
      : some ? ['Who should answer you?', `You can change this at any time in the chat.${more}`]
      : [`${helpers.all[picked].name} will answer you`, `It is the only assistant on this computer. You can change this at any time in the chat.${more}`];
    const still = p('', 'still');
    still.setAttribute('role', 'status');
    paint(6, h(title), say(words), list, still, make('div', { className: 'row' }, button(here.length ? 'Start' : 'Start without one', close, 'main big')));
  };
  if (ask) { at = 3; root.className = 'calm'; root.dataset.step = 5; } else { look(); addEventListener('focus', again); }
  show(shown).finally(() => { measure(); if (ask) question(...ask); else page(0); });
  return close;
}
