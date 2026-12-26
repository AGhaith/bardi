// The first launch: three short screens, then sign in or go on as a guest.
const G = '<svg class="g" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285f4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h12.4a10.6 10.6 0 0 1-4.6 7v5.8h7.5c4.4-4 6.8-10 6.8-16.8z"/><path fill="#34a853" d="M24 47c6.2 0 11.4-2 15.3-5.6l-7.5-5.8a14 14 0 0 1-20.8-7.3H3.3v6A23 23 0 0 0 24 47z"/><path fill="#fbbc05" d="M11 28.300a13.800 13.800 0 0 1 0-8.700v-6H3.300a23 23 0 0 0 0 20.700z"/><path fill="#ea4335" d="M24 10.200c3.400 0 6.400 1.200 8.800 3.400l6.600-6.600A23 23 0 0 0 3.300 13.600l7.700 6A13.700 13.700 0 0 1 24 10.200z"/></svg>';

// one flat picture; the dot stays and everything around it changes with the step
const PICTURE = `<svg viewBox="0 0 640 520" aria-hidden="true">
  <circle class="halo" cx="330" cy="260" r="236"/>
  <g class="card"><rect class="paper" x="110" y="90" width="430" height="269" rx="16"/></g>
  <g class="scene s0">
    <rect class="ink bar" x="148" y="130" width="150" height="38" rx="8"/><rect class="ink bar" x="148" y="180" width="106" height="38" rx="8"/>
    <rect class="col c1" x="330" y="240" width="38" height="80" rx="6"/><rect class="col c2" x="380" y="200" width="38" height="120" rx="6"/><rect class="col c3" x="430" y="156" width="38" height="164" rx="6"/>
    <path class="floor" d="M148 321H502"/>
  </g>
  <g class="scene s1">
    <g class="cat"><path class="tail" d="M404 300c58 0 62-62 30-72"/><path class="fur" d="M262 316c-6-62 22-104 66-104s86 40 86 104z"/><path class="fur" d="M264 214l-6-62 34 22a62 62 0 0 1 44 0l34-22-6 62a50 46 0 0 1-100 0z"/><path class="line" d="M288 216q8 8 16 0M324 216q8 8 16 0M308 232q6 6 12 0"/></g>
    <path class="purr" d="M206 246q-14-20 0-40M182 256q-20-30 0-60M462 176q14 20 0 40"/>
    <g class="say"><path d="M44 372h330a16 16 0 0 1 16 16v44a16 16 0 0 1-16 16H92l-26 24v-24H44a16 16 0 0 1-16-16v-44a16 16 0 0 1 16-16z"/><text x="52" y="417">A deck about why cats purr</text></g>
  </g>
  <g class="scene s2">
    <path class="guide" d="M325 70V380M90 224H560"/>
    <g class="drag"><rect class="ink" x="225" y="204" width="168" height="40" rx="8"/><rect class="pick" x="213" y="192" width="224" height="64" rx="4"/><path class="grip" d="M208 187h10v10h-10zM432 187h10v10h-10zM208 251h10v10h-10zM432 251h10v10h-10z"/><path class="hand" d="M420 238l12 46 11-16 20-3z"/></g>
  </g>
  <g class="scene s3">
    <path class="base" d="M62 366h526l-22 34a14 14 0 0 1-12 6H96a14 14 0 0 1-12-6z"/>
    <g class="deck d1"><rect x="146" y="150" width="120" height="75" rx="8"/><path d="M160 172h54M160 188h34"/></g><g class="deck d2"><rect x="265" y="212" width="120" height="75" rx="8"/><path d="M279 234h54M279 250h34"/></g><g class="deck d3"><rect x="384" y="150" width="120" height="75" rx="8"/><path d="M398 172h54M398 188h34"/></g>
  </g>
  <g class="spot"><circle class="hop" r="19"/></g>
</svg>`;
const STEPS = [
  ['Welcome to Bardi.', 'Make slides that move. They open on your computer, with or without the internet.'],
  ['Say what you want.', 'Open the chat and describe your talk. Bardi works with the assistant you already use: Claude, Codex or Antigravity.'],
  ['Change it by hand.', 'Click any text or picture to move it, resize it or rewrite it. Press P to present.'],
];

export function welcome({ make, google, email, turnOn, privacy, tick, done }) {
  const text = make('div', { className: 'words' }), root = make('section', { id: 'welcome', role: 'dialog', ariaModal: 'true' });
  root.setAttribute('aria-labelledby', 'welcome-title');
  const art = make('div', { className: 'art' });
  art.innerHTML = PICTURE;
  const bar = make('div', { className: 'grab' });
  bar.setAttribute('data-tauri-drag-region', '');
  root.append(bar, text, art);
  const button = (label, onclick, className = '') => make('button', { textContent: label, onclick, className });
  const h = label => make('h1', { id: 'welcome-title', textContent: label, tabIndex: -1 }), p = (label, className = '') => make('p', { textContent: label, className });
  const paint = (step, ...kids) => {
    root.dataset.step = step;
    text.replaceChildren(make('div', { className: 'page' }, ...kids));
    text.querySelector('h1').focus({ preventScroll: true });
  };
  const close = () => { root.classList.add('leaving'); setTimeout(() => root.remove(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 420); done(); };

  const page = step => {
    if (step === STEPS.length) return enter();
    const [title, words] = STEPS[step];
    const where = make('div', { className: 'steps' }, ...[0, 1, 2, 3].map(k => make('i', { className: k === step ? 'on' : '' })));
    where.setAttribute('role', 'img');
    where.setAttribute('aria-label', `Step ${step + 1} of 4`);
    paint(step, h(title), p(words), make('div', { className: 'row' }, button('Next', () => { tick(); page(step + 1); }, 'main'), ...(step ? [button('Back', () => { tick(); page(step - 1); })] : [button('Skip', () => { tick(); enter(); })])), where);
  };
  const enter = () => {
    const problem = p('', 'error');
    problem.setAttribute('role', 'alert');
    const go = make('button', { className: 'google', onclick: async () => {
      problem.textContent = '';
      go.disabled = true;
      go.lastChild.textContent = 'Waiting for your browser';
      cancel.hidden = false;
      try { signedIn(await google()); }
      catch (why) { if (why) problem.textContent = why.message || String(why); }
      go.disabled = false;
      go.lastChild.textContent = 'Continue with Google';
      cancel.hidden = true;
    } });
    go.innerHTML = G;
    go.append(make('span', { textContent: 'Continue with Google' }));
    const cancel = make('button', { textContent: 'Cancel', hidden: true, onclick: () => google.stop() });
    const guest = button('Continue as a guest', () => { google.stop(); tick(); close(); }, 'guest');
    paint(3, h('Your decks are yours.'), p('We do not need your data. Bardi has no ads and no tracking, and we never sell your data or train AI with it.'),
      make('ul', {},
        make('li', {}, make('b', { textContent: 'As a guest' }), ' everything Bardi saves stays on this computer. Nothing is sent to us.'),
        make('li', {}, make('b', { textContent: 'If you sign in' }), ' we keep your name, email and Google picture link so you can log in. Decks are copied to our server only if you turn backup on. You can delete it all at any time.'),
        make('li', {}, make('b', { textContent: 'If you chat' }), ' your messages go to the assistant you chose, under its own terms.')),
      make('div', { className: 'stack' }, go, cancel, guest), problem,
      make('div', { className: 'small' }, button('Use an email instead', () => { google.stop(); close(); email(); }), button('Read the privacy notes', privacy)));
  };
  const signedIn = user => paint(3, h('You are signed in.'), p(user.email), p('Do you want Bardi to keep a copy of your decks? You can restore them, or open them on another computer. You can change this later under Account.'),
    make('div', { className: 'row' }, button('Turn backup on', () => { turnOn(); close(); }, 'main'), button('Not now', () => { tick(); close(); })));
  document.body.append(root);
  page(0);
}
