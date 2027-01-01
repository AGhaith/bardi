// Shared present/edit toolkit. Loaded by every deck after its own script.
// The slides in the page are the document: every edit changes them directly, and a snapshot of
// all slides is what gets autosaved, undone, redone, and written back by "Save to file".
//
// Edit mode: click to select (Shift adds), drag on empty space to box-select, drag to move (snaps to
// alignment and equal spacing, Ctrl = free), corner handles scale, side handles set width,
// double-click edits text, T adds a text box, Ctrl+D duplicates, Delete removes, Ctrl+Z / Ctrl+Shift+Z,
// Ctrl+C / Ctrl+X / Ctrl+V also between slides and decks.
// D switches between light and dark. Notes for each slide are typed under it; S opens the presenter view.
// While presenting: L laser pointer, H spotlight, I pen (ink), B black screen. present.js has all five.
// O opens the slide overview: click to jump; in edit mode drag to reorder, duplicate or delete slides.
(() => {
  // thumbnail inside the menu: no tools, and the slide shows finished instead of mid-animation
  // (the desktop app also shows decks in a frame, but from another origin, where frameElement is null)
  // WebKit forgets a motion path inside a drawing once the drawing is zoomed. A small picture of a slide stands still, so what rides on a path is put where it stops
  const park = el => {
    const c = getComputedStyle(el), d = /^path\("(.+)"\)$/.exec(c.offsetPath)?.[1];
    if (!d) return;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    line.setAttribute('d', d);
    const long = line.getTotalLength(), far = parseFloat(c.offsetDistance), at = Math.min(long, Math.max(0, c.offsetDistance.endsWith('%') ? long * far / 100 : far));
    const p = line.getPointAtLength(at), a = line.getPointAtLength(Math.max(0, at - 1)), b = line.getPointAtLength(Math.min(long, at + 1));
    const turn = (/auto|reverse/.test(c.offsetRotate) ? Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI + (c.offsetRotate.includes('reverse') ? 180 : 0) : 0) + (parseFloat(c.offsetRotate.replace(/[a-z]+ /, '')) || 0);
    Object.assign(el.style, { offsetPath: 'none', transform: `translate(${p.x}px, ${p.y}px) rotate(${turn}deg) ${c.transform === 'none' ? '' : c.transform}` });
  };
  // Lines must break where they do on the slide. In a zoomed page WebKit gives big words the wider shapes for small print, and "pretty" breaks too early.
  const apple = navigator.vendor.startsWith('Apple');
  const still = root => {
    if (rides) root.querySelectorAll('svg *').forEach(park);
    if (apple) [...root.querySelectorAll('*')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())).map(e => [e, getComputedStyle(e)])
      .map(([e, c]) => [e, `${c.fontVariationSettings === 'normal' ? '' : c.fontVariationSettings + ', '}"opsz" ${parseFloat(c.fontSize)}`, c.textWrapStyle === 'pretty'])
      .forEach(([e, v, early]) => Object.assign(e.style, { fontOpticalSizing: 'none', fontVariationSettings: v, ...(early && { textWrap: 'wrap' }) }));
  };
  const rides = !!document.querySelector('[style*="offset-path"]') || [...document.querySelectorAll('style')].some(s => s.textContent.includes('offset-path'));
  if (window.frameElement) {
    document.documentElement.classList.add('kit-embed');
    if (innerWidth !== 1920) still(document.querySelector('.stage')); // at full size nothing is zoomed, and the assistant looks at the movement there (look.js)
    return;
  }

  // the second window of the presenter view: no editor, and nothing in it ever saves
  if (new URLSearchParams(location.search).has('presenter')) return void import('./present.js').then(m => m.presenterView());

  // the browser's Back button always leads to the menu. Opened from the menu, plain history already
  // does that. Opened any other way, a guard entry sits under the deck, added once (not on reloads,
  // or quick Back/Forward lands on stale guard entries before this script runs)
  const menu = new URL('../', location.href).pathname;
  const fromMenu = document.referrer && new URL(document.referrer).pathname.replace(/index\.html$/, '') === menu;
  if (!fromMenu && !history.state?.kit) {
    history.replaceState({ kit: 'guard' }, '', location.href);
    history.pushState({ kit: 'deck' }, '', location.href);
  }
  addEventListener('popstate', e => { if (e.state?.kit === 'guard') location.replace('../index.html'); });

  const LOOKS = ['', 'broadsheet', 'blueprint', 'glacier', 'fig']; // their colours are in theme.css
  const SEL = 'h1,h2,h3,p,li,.big,.term,.pr,.table-wrap,.graph,.trend,.steps>div,.terms>div,.why>div,.rules>div,.vs>div:not(.vs-mid),.recap li,.kit-text,.piece';
  const SNAP = 6; // px
  const version = document.querySelector('meta[name="deck-version"]')?.content || '1';
  // a saved snapshot is tied to the deck version; bump deck-version when a deck's source changes
  const KEY = `deck-doc:${location.pathname}:v${version}`;
  const body = document.body;
  const slidesNow = () => [...document.querySelectorAll('.slide:not(.kit-thumb-slide)')];
  const cur = () => slidesNow().findIndex(s => s.classList.contains('is-active'));
  const go = n => window.show?.(n);
  let extra = null; // present.js, once loaded
  let typing = null; // the text with the cursor in it
  const noteOf = s => s.querySelector(':scope > aside.notes');
  // a box that hugs its words (kit.css) would move them if they are centred, and clip them if they are placed freely
  const keepsWidth = el => { const c = getComputedStyle(el); return /center|right|end/.test(c.textAlign) || /flex|grid/.test(c.display) || [...el.children].some(n => getComputedStyle(n).position === 'absolute'); };
  const mark = () => slidesNow().flatMap(s => [...s.querySelectorAll(SEL)]).map(el => [el, keepsWidth(el) ? 'wide' : '']).forEach(([el, how]) => el.setAttribute('data-kit', how));

  // ---------- document state: snapshot, load, history ----------
  const clean = root => {
    [root, ...root.querySelectorAll('*')].forEach(n => {
      n.classList?.remove('is-active', 'is-past', 'kit-sel');
      if (n === root) n.removeAttribute('aria-hidden'); // set by show(); inside a slide it is the author's
      n.removeAttribute('data-kit');
      if (n.hasAttribute('contenteditable')) { inFlow(n); n.removeAttribute('contenteditable'); } // saved while it is typed
      if (n.tagName === 'PRE') n.style.removeProperty('font-size'); // set at runtime by the deck's fitCode()
      if (n.getAttribute('class') === '') n.removeAttribute('class');
      if (n.getAttribute('style') === '') n.removeAttribute('style');
    });
    return root;
  };
  const htmlOf = s => clean(s.cloneNode(true)).outerHTML;
  // "Slide 3: ..." is what a screen reader says. The number follows the slide's place, and alone it does not make a slide a changed one.
  const LABEL = /^(<section\b[^>]*?\saria-label="Slide )(\d+)/;
  const unnumbered = html => html.replace(LABEL, '$1');
  const number = () => slidesNow().forEach((s, k) => {
    const was = s.getAttribute('aria-label'), now = was?.replace(/^Slide \d+/, `Slide ${k + 1}`);
    if (now !== was) s.setAttribute('aria-label', now);
  });
  // the look and the hidden slide counter belong to the deck, so they are part of every snapshot: undo, saving and the presenter view all get them
  const LOOK = /^<!--look:([\w-]*)(,uncounted)?-->/;
  const lookText = (look, uncounted) => look || uncounted ? `<!--look:${look || ''}${uncounted ? ',uncounted' : ''}-->` : '';
  const snapshot = (slides = slidesNow().map(htmlOf)) => lookText(document.documentElement.dataset.look, 'uncounted' in document.documentElement.dataset) + slides.join('\n');
  const wear = (look, uncounted = 'uncounted' in document.documentElement.dataset) => {
    if (look) document.documentElement.dataset.look = look; else document.documentElement.removeAttribute('data-look');
    document.documentElement.toggleAttribute('data-uncounted', uncounted);
  };
  // a slide that is the same stays as it is, with its 3D scene. Gives the slides before and after
  let swapping = false; // the slide on screen may be a new one after it: that is no edit
  const load = (html, at, texts = slidesNow().map(htmlOf)) => {
    const old = slidesNow(), had = texts.map(unnumbered), tpl = document.createElement('template');
    const [, look, uncounted] = html.match(LOOK) || [];
    wear(look, !!uncounted);
    tpl.innerHTML = html.replace(LOOK, '');
    const now = [...tpl.content.children].map(s => {
      const k = had.indexOf(unnumbered(s.outerHTML));
      if (k < 0) return s;
      had[k] = null;
      return old[k];
    });
    const seen = now[Math.min(at, now.length - 1)];
    if (!old.includes(seen)) seen.classList.add('is-active'); // on screen from its first moment: a new version of a slide does not fade in
    let place = document.createComment('');
    const start = place;
    old[0].before(start);
    old.forEach(s => now.includes(s) || s.remove());
    for (const s of now) { if (place.nextElementSibling !== s) place.after(s); place = s; }
    start.remove();
    number();
    mark();
    swapping = true;
    go(Math.min(at, now.length - 1));
    swapping = false;
    window.fitCode?.();
    return [old, now];
  };

  const orig = snapshot();
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch {}
  if (saved && saved !== orig) load(saved, cur());
  mark();

  let last = snapshot();
  const past = [], future = [];
  let onCommit = () => {}, onPersist = () => {};
  const persist = () => {
    try { last === orig ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, last); } catch {}
    onPersist();
    extra?.send();
    steps();
  };
  // call after any change to the slides
  const commit = (now = snapshot()) => {
    if (now === last) return;
    past.push(last);
    while (past.length > 200 || past.length > 1 && past.reduce((n, s) => n + s.length, 0) > 3e7) past.shift(); // a big deck keeps fewer steps
    future.length = 0;
    last = now;
    persist();
    onCommit();
  };
  const step = (from, to, word) => {
    if (!from.length) return toast(`Nothing to ${word}`);
    stopTyping();
    select([]);
    to.push(last);
    last = from.pop();
    const at = cur(), [was, now] = load(last, at);
    // show the slide that changed, or the change happens out of sight
    const k = now.findIndex((s, n) => s !== was[n]);
    if (k > -1 && (now[at] === was[at] || now.length !== was.length)) go(word === 'undo' && now.length < was.length ? k - 1 : k); // an added slide is gone: back to the one it came after
    persist();
    build();
  };
  const undo = () => step(past, future, 'undo');
  const redo = () => step(future, past, 'redo');

  // ---------- small helpers ----------
  const getT = el => {
    const m = (el.style.translate || '').match(/^(-?[\d.]+)(px|vw)(?:\s+(-?[\d.]+)(px|vh))?$/);
    return m ? [parseFloat(m[1]) * (m[2] === 'vw' ? 19.2 : 1), (parseFloat(m[3]) || 0) * (m[4] === 'vh' ? 10.8 : 1)] : [0, 0];
  };
  const place = (el, x, y) => { el.style.translate = `${x.toFixed(2)}px ${y.toFixed(2)}px`; };
  // dx/dy in screen pixels
  const nudgePx = (el, dx, dy) => { const [x, y] = getT(el), k = K(); place(el, x + dx / k, y + dy / k); };
  const hidden = el => el.style.visibility === 'hidden';
  // the editor's own labels: the keys written as Ctrl are ⌘ on a Mac
  const MAC = /Mac/.test(navigator.platform);
  const keys = text => MAC ? text.replace(/Ctrl[+ ]/g, '⌘') : text;
  const visibleItems = () => [...(slidesNow()[cur()]?.querySelectorAll('[data-kit]') || [])].filter(el => !hidden(el));
  // what was clicked; a drawing laid over the whole slide does not hide the words under it
  const itemAt = e => {
    const slide = e.target.closest('.slide.is-active'), item = '.slide.is-active [data-kit]';
    return slide && (e.target.closest(item) || document.elementsFromPoint(e.clientX, e.clientY).map(el => el.closest(item)).find(el => el && !hidden(el)));
  };
  // when a group and its children are both picked, keep only the group so nothing moves twice
  const outermost = els => els.filter(el => !els.some(o => o !== el && o.contains(el)));
  const touches = (q, l, t, r, b) => q.width && !(q.right < l || q.left > r || q.bottom < t || q.top > b);
  const icon = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const I = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    present: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
    text: '<path d="M4 7V4h16v3M9 20h6M12 4v16"/>',
    bold: '<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    unseen: '<path d="M9.9 5.2A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-2.2 3.2M6.6 6.7C3.7 8.6 2 12 2 12s3.5 7 10 7a10 10 0 0 0 5.3-1.6M10 10a3 3 0 0 0 4.1 4.2M3 3l18 18"/>',
    count: '<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>',
    dot: '<circle cx="12" cy="12" r="4" fill="currentColor" stroke="none"/>',
    spin: '<path d="M21 12a9 9 0 1 1-6.2-8.56"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    warn: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',
    play: '<path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5Z"/>',
    add: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 9v6M9 12h6"/>',
    slides: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
    export: '<path d="M12 3v12m-5-5 5 5 5-5M5 16v5h14v-5"/>',
    screens: '<rect x="2" y="3" width="14" height="10" rx="2"/><path d="M20 8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-2M6 17h2"/>',
    theme: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor"/>',
    save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
  };

  // ---------- chrome ----------
  // present mode: a small pill that hides itself; edit mode: a sidebar beside a shrunken slide
  const SIDE = 252, STRIP = 150, NOTES = 68; // px kept free for the sidebar, the slide strip and the notes in edit mode
  const bar = document.createElement('div');
  bar.className = 'kit-bar';
  bar.innerHTML = `
    <a href="../index.html" title="All mirages (M)" aria-label="All mirages">${icon(I.grid)}</a>
    <button data-act="slides" title="All slides (O)" aria-label="All slides">${icon(I.slides)}</button>
    <button data-act="presenter" title="Presenter view (S)" aria-label="Open presenter view">${icon(I.screens)}</button>
    <button data-act="theme" title="Light or dark (D)" aria-label="Switch between light and dark">${icon(I.theme)}</button>
    <button data-act="edit" title="Edit (E)" aria-label="Edit">${icon(I.edit)}</button>
    <button data-act="export" title="Export a web page · one file, works offline" aria-label="Export a web page">${icon(I.export)}</button>
    <button data-act="full" title="Full screen (F)" aria-label="Full screen">${icon(I.present)}</button>`;
  const key = k => `<kbd>${keys(k)}</kbd>`;
  const side = document.createElement('aside');
  side.className = parent !== window && !frameElement ? 'kit-side kit-in-app' : 'kit-side'; // the app's top bar has the way back and light or dark
  side.innerHTML = `
    <a class="kit-back" href="../index.html">${icon(I.grid)}Mirages</a>
    <div class="kit-seg">
      <button data-mode="present" title="Present full screen (P)">${icon(I.present)}Present</button>
      <button data-mode="edit" title="Edit (E)">${icon(I.edit)}Edit</button>
    </div>
    <button class="kit-row" data-act="slides">${icon(I.slides)}<span>All slides</span>${key('O')}</button>
    <button class="kit-row" data-act="presenter" title="A second window with your notes, the next slide and a timer">${icon(I.screens)}<span>Presenter view</span>${key('S')}</button>
    <button class="kit-row" data-act="play">${icon(I.play)}<span>Play animations</span>${key('A')}</button>
    <button class="kit-row" data-act="theme">${icon(I.theme)}<span>Light or dark</span>${key('D')}</button>
    <button class="kit-row" data-act="export" title="One file to share · works offline">${icon(I.export)}<span>Export web page</span></button>
    <h4>Look</h4>
    <div class="kit-looks" role="group" aria-label="Look">${LOOKS.map(l => `<button data-look-name="${l}" aria-pressed="false" title="${l ? l[0].toUpperCase() + l.slice(1) : 'Papyrus'}" aria-label="${l ? l[0].toUpperCase() + l.slice(1) : 'Papyrus'}"></button>`).join('')}</div>
    <button class="kit-row kit-own" data-own="make">${icon(I.add)}<span>Make a look</span></button>
    <div class="kit-pair kit-own" hidden><button class="kit-row" data-own="change">${icon(I.edit)}<span>Change</span></button><button class="kit-row" data-own="remove">${icon(I.trash)}<span>Delete</span></button></div>
    <button class="kit-row kit-switch" role="switch" data-act="counter" title="The number in the corner of every slide">${icon(I.count)}<span>Slide counter</span></button>
    <h4>History</h4>
    <div class="kit-pair">
      <button class="kit-row" data-act="undo">${icon(I.undo)}<span>Undo</span></button>
      <button class="kit-row" data-act="redo">${icon(I.redo)}<span>Redo</span></button>
    </div>
    <h4>Insert</h4>
    <button class="kit-row" data-act="add">${icon(I.add)}<span>New slide</span>${key('N')}</button>
    <button class="kit-row" data-act="text">${icon(I.text)}<span>Text box</span>${key('T')}</button>
    <h4>Selection</h4>
    <p class="kit-sel-info">Nothing selected</p>
    <span class="kit-said" role="status"></span>
    <div class="kit-style" role="group" aria-label="Text style">
      <button class="kit-row" data-act="bold" title="${keys('Bold (Ctrl+B)')}" aria-pressed="false" disabled>${icon(I.bold)}<span>Bold</span></button>
      ${[['fg', 'Text colour'], ['muted', 'Quiet colour'], ['accent', 'Accent colour']].map(([c, name]) => `<button data-color="${c}" title="${name}" aria-label="${name}" aria-pressed="false" disabled></button>`).join('')}
    </div>
    <button class="kit-row" data-act="dup" disabled>${icon(I.copy)}<span>Duplicate</span>${key('Ctrl D')}</button>
    <button class="kit-row" data-act="delete" disabled>${icon(I.trash)}<span>Delete</span>${key('Del')}</button>
    <div class="kit-status" role="status" aria-live="polite"></div>
    <button class="kit-save" data-act="save">${icon(I.save)}<span>Save to file</span> ${key('Ctrl S')}</button>`;
  const steps = () => [['undo', past], ['redo', future]].forEach(([act, list]) => side.querySelector(`[data-act="${act}"]`).setAttribute('aria-disabled', !list.length));
  steps();
  const drawLooks = () => {
    side.querySelectorAll('[data-look-name]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lookName === (document.documentElement.dataset.look || '')));
    side.querySelector('.kit-pair.kit-own').hidden = !side.querySelector('[data-mine][aria-pressed="true"]');
    side.querySelector('[data-act="counter"]').setAttribute('aria-checked', !('uncounted' in document.documentElement.dataset));
  };
  drawLooks();
  // the first dot stands for the colours a deck brings along itself, if it has any
  const ownRule = [...document.styleSheets].filter(s => !s.href).flatMap(s => [...s.cssRules]).find(r => /^(:root|\[data-look="[\w-]+"\])$/.test(r.selectorText) && r.style.getPropertyValue('--bg'));
  if (ownRule) {
    const [dot, ...others] = side.querySelectorAll('[data-look-name]'), colour = name => ownRule.style.getPropertyValue(name), worn = document.documentElement.dataset.look || '';
    others.forEach(b => { b.dataset.lookName += '-colours'; }); // only its colours: see theme.css
    dot.dataset.lookName = /"([\w-]+)"/.exec(ownRule.selectorText)?.[1] || (worn.endsWith('-colours') ? '' : worn);
    dot.title = 'This mirage’s own colours';
    dot.setAttribute('aria-label', dot.title);
    dot.style.cssText = `--a: ${colour('--bg')}; --b: ${colour('--accent-fill') || colour('--accent')}`;
    drawLooks();
  }
  // looks somebody made (app/ui/looks.js): the app keeps them and tells this page which there are. A mirage from someone else can wear one that is not among them
  const drawOwn = all => {
    const box = side.querySelector('.kit-looks'), end = ownRule ? '-colours' : '', worn = document.documentElement.dataset.look || '';
    box.querySelectorAll('[data-look-name^="mine-"]').forEach(b => b.remove());
    if (worn.startsWith('mine-') && !all.some(l => l.look + end === worn)) all = [...all, { name: 'The look of this mirage', look: worn.replace(/-colours$/, ''), guest: true }];
    for (const { name, look, guest } of all) {
      const [, dark] = /^mine-[a-z0-9]{6}-([0-9a-f]{42})-/.exec(look) || [];
      if (!dark) continue;
      const b = Object.assign(document.createElement('button'), { title: name, ariaLabel: name });
      b.dataset.lookName = look + end;
      if (!guest) b.dataset.mine = '';
      b.setAttribute('aria-label', name);
      b.style.cssText = `--a: #${dark.slice(0, 6)}; --b: #${dark.slice(18, 24)}`;
      box.append(b);
    }
    drawLooks();
  };
  drawOwn([]);
  addEventListener('message', e => {
    if (e.source !== window.parent || !APP.includes(e.origin) || !Array.isArray(e.data?.looks)) return;
    const { looks, dress } = e.data, now = looks.some(l => l.look === dress);
    if (now) { stopTyping(); wear(dress + (ownRule ? '-colours' : '')); }
    drawOwn(looks);
    if (now) commit();
  });
  if (parent !== window && !frameElement) parent.postMessage({ looks: 'list' }, '*');
  const needsSel = [...side.querySelectorAll('[data-act="dup"], [data-act="delete"]')];
  const selInfo = side.querySelector('.kit-sel-info'), said = side.querySelector('.kit-said');
  // screen pixels map to stage pixels through the deck's single scale
  const K = () => parseFloat(document.querySelector('.stage').style.getPropertyValue('--stage-k')) || 1;
  const marquee = document.createElement('div');
  marquee.className = 'kit-marquee';
  const guideX = document.createElement('div'), guideY = document.createElement('div');
  guideX.className = 'kit-guide kit-guide-x';
  guideY.className = 'kit-guide kit-guide-y';
  const gaps = ['up', 'down', 'left', 'right'].map(() => {
    const g = document.createElement('div');
    g.className = 'kit-gap';
    g.innerHTML = '<span></span>';
    return g;
  });
  const box = document.createElement('div');
  box.className = 'kit-box';
  box.innerHTML = ['nw', 'ne', 'sw', 'se', 'w', 'e'].map(h => `<i data-h="${h}"></i>`).join('');
  const ov = document.createElement('div');
  ov.className = 'kit-overview';
  ov.hidden = true;
  const notes = document.createElement('label');
  notes.className = 'kit-notes';
  notes.innerHTML = '<span>Notes</span><textarea placeholder="What to say on this slide. Only you see this."></textarea>';
  const field = notes.querySelector('textarea');
  body.append(bar, side, marquee, guideX, guideY, ...gaps, box, ov, notes);
  // the field follows the slide on screen; what is typed goes straight into the slide, as one undo step on leaving
  let noteSlide = null;
  const syncNote = () => {
    const s = slidesNow()[cur()];
    if (!s || (s === noteSlide && document.activeElement === field)) return;
    noteSlide = s;
    field.value = noteOf(s)?.textContent || '';
  };
  field.addEventListener('input', () => {
    let el = noteOf(noteSlide);
    if (!field.value.trim()) return el?.remove();
    if (!el) {
      el = Object.assign(document.createElement('aside'), { className: 'notes', hidden: true });
      noteSlide.append(el);
    }
    el.textContent = field.value;
  });
  field.addEventListener('focusout', () => commit());
  // words are saved at every pause, not only on leaving the box
  let pause;
  body.addEventListener('input', e => {
    if (e.target !== field && e.target !== typing?.el) return;
    clearTimeout(pause);
    pause = setTimeout(commit, 1200);
  });

  const toast = (msg, ms = 2400) => {
    body.querySelector('.kit-toast')?.remove(); // two at once would sit on top of each other
    const t = document.createElement('div');
    t.className = 'kit-toast';
    t.setAttribute('role', 'status');
    t.textContent = msg;
    t.style.animationDuration = ms + 'ms';
    body.append(t);
    setTimeout(() => t.remove(), ms);
  };

  // ---------- selection ----------
  let mode = 'edit', idle;
  const sel = new Set();
  const positionBox = () => {
    const one = sel.size === 1 && mode === 'edit' && !typing && ov.hidden ? [...sel][0] : null;
    if (!one || !one.isConnected) { box.style.display = 'none'; return; }
    const q = one.getBoundingClientRect();
    Object.assign(box.style, { display: 'block', left: q.left - 4 + 'px', top: q.top - 4 + 'px', width: q.width + 8 + 'px', height: q.height + 8 + 'px' });
  };
  const select = (els, add = false) => {
    if (!add) { sel.forEach(el => el.classList.remove('kit-sel')); sel.clear(); }
    for (const el of els) { sel.add(el); el.classList.add('kit-sel'); }
    needsSel.forEach(b => { b.disabled = !sel.size; });
    drawStyle();
    selInfo.textContent = sel.size ? `${sel.size} ${sel.size === 1 ? 'item' : 'items'} selected` : 'Nothing selected';
    positionBox();
    report();
  };
  // bold and the deck's own three text colours, so a deck keeps its look when the look or theme changes
  const texts = () => [...new Set([...sel].flatMap(el => [el, ...el.querySelectorAll('[data-kit]')]))].filter(el => el.innerText?.trim() && (!el.querySelector('[data-kit]') || [...el.childNodes].some(n => n.nodeType === 3 && n.data.trim())));
  const isBold = el => getComputedStyle(el).fontWeight >= 600, hue = b => getComputedStyle(b).color; // a swatch wears its own colour
  function drawStyle() {
    const els = texts(), bold = side.querySelector('[data-act="bold"]');
    bold.disabled = !els.length;
    bold.setAttribute('aria-pressed', els.length > 0 && els.every(isBold));
    side.querySelectorAll('[data-color]').forEach(b => {
      b.disabled = !els.length;
      b.setAttribute('aria-pressed', els.length > 0 && els.every(el => getComputedStyle(el).color === hue(b)));
    });
  }
  // the item's own style wins when it already looks as asked, so nothing is written that is not needed
  const style = (name, value, fits) => {
    const els = texts();
    if (!els.length) return;
    for (const el of els) {
      el.style[name] = '';
      if (!fits(el)) el.style[name] = value;
      if (!el.getAttribute('style')) el.removeAttribute('style');
    }
    commit();
    positionBox();
    drawStyle();
  };
  const toggleBold = () => { const on = !texts().every(isBold); style('fontWeight', on ? 700 : 400, el => isBold(el) === on); };
  const paint = b => style('color', `var(--${b.dataset.color})`, el => getComputedStyle(el).color === hue(b));
  // the desktop app shows this above a message and sends it along (app/ui/app.js)
  const looking = () => ({ slide: cur() + 1, picked: [...sel].slice(0, 6).map(el => ({ tag: el.localName, words: (el.innerText || el.textContent || el.getAttribute('aria-label') || el.alt || '').trim().slice(0, 200) })) });
  const report = () => { if (parent !== window && !frameElement) parent.postMessage(looking(), '*'); };
  const unselect = el => { el.classList.remove('kit-sel'); sel.delete(el); select([...sel]); };

  const wake = () => {
    bar.classList.remove('is-hidden');
    body.classList.remove('kit-idle');
    clearTimeout(idle);
    if (mode === 'present' && ov.hidden) idle = setTimeout(() => { bar.classList.add('is-hidden'); body.classList.add('kit-idle'); }, 2500);
  };
  const setMode = m => {
    mode = m;
    body.classList.toggle('kit-edit', m === 'edit');
    window.stageArea = m === 'edit'
      ? () => [SIDE, 12, Math.max(1, innerWidth - SIDE - 12), Math.max(1, innerHeight - STRIP - NOTES - 12)]
      : null;
    window.fitStage?.();
    document.querySelectorAll('.kit-bar [data-mode], .kit-side [data-mode]').forEach(b => b.classList.toggle('is-on', b.dataset.mode === m));
    if (m === 'present') { stopTyping(); select([]); field.blur(); }
    else extra?.leave();
    if (m === 'present' && slidesNow()[cur()]?.hasAttribute('data-skip')) { const at = cur(), on = window.nearSlide(at, 1); go(on === at ? window.nearSlide(at, -1) : on); }
    window.countSlides?.();
    window.playMedia?.();
    extra?.send(); // the presenter window shows whether the deck is presenting
    syncNote();
    build();
    wake();
  };
  const present = async () => {
    closeOverview();
    if (document.fullscreenElement) return;
    try {
      await document.documentElement.requestFullscreen();
    } catch (err) {
      console.error('Could not enter full screen:', err);
      toast('Could not enter full screen. Click Present to try again.');
    }
  };
  const editDeck = async () => {
    closeOverview();
    if (!document.fullscreenElement) return setMode('edit');
    try {
      await document.exitFullscreen();
    } catch (err) {
      console.error('Could not leave full screen:', err);
      toast('Could not leave full screen. Press Esc to edit.');
    }
  };
  const toggleFullscreen = () => document.fullscreenElement ? editDeck() : present();
  document.addEventListener('fullscreenchange', () => {
    closeOverview();
    setMode(document.fullscreenElement ? 'present' : 'edit');
  });

  // ---------- replay the current slide's animations once, then freeze again ----------
  let playTimer;
  const play = () => {
    stopTyping();
    select([]);
    clearTimeout(playTimer);
    body.classList.add('kit-play');
    requestAnimationFrame(() => {
      const anims = slidesNow()[cur()].getAnimations({ subtree: true });
      anims.forEach(a => { a.cancel(); a.play(); });
      // looping effects stop wherever they are when the replay ends
      const end = Math.max(0, ...anims.map(a => a.effect.getComputedTiming().endTime).filter(Number.isFinite));
      playTimer = setTimeout(() => body.classList.remove('kit-play'), Math.min(end, 16000) + 200);
    });
  };

  // ---------- add, duplicate, delete items ----------
  const addText = () => {
    const t = document.createElement('p');
    t.className = 'kit-text';
    t.textContent = 'New text';
    Object.assign(t.style, { left: '800px', top: '475px' });
    slidesNow()[cur()].append(t);
    mark();
    commit();
    select([t]);
    startTyping(t, true);
  };
  const duplicate = () => {
    if (!sel.size) return;
    const copies = outermost([...sel]).map(el => {
      const c = el.cloneNode(true);
      c.classList.remove('kit-sel');
      el.after(c);
      if (getComputedStyle(el).position === 'absolute') nudgePx(c, 24, 24);
      return c;
    });
    mark();
    commit();
    select(copies);
  };
  const ROW = 'li, .steps > div, .terms > div, .why > div, .rules > div';
  const remove = word => {
    if (!sel.size) return;
    const n = sel.size;
    // flowing items stay in place, invisible, so nothing else jumps; free text boxes really go, and so do rows of a list while it has others
    for (const el of sel) {
      const list = el.matches(ROW) ? el.parentElement : null, rescale = list && fitBars(list);
      if (list && list.children.length > 1 || el.classList.contains('kit-text')) el.remove(); else el.style.visibility = 'hidden';
      rescale?.();
    }
    select([]);
    commit();
    toast(keys(`${word || 'Deleted'} ${n} ${n === 1 ? 'item' : 'items'}. Ctrl+Z brings it back.`));
  };

  // ---------- copy, cut, paste ----------
  // The clipboard gets the words only. The items stay in this browser, so a website cannot put markup into a deck.
  const CLIP = 'bardi-clip', wordy = el => !el.querySelector('svg, canvas, img, video, table, div, ul, ol');
  const editing = e => mode === 'edit' && ov.hidden && !typing && e.target !== field;
  const free = (el, stage) => { // the same words in a text box: same size and weight anywhere, with the colours and fonts of the deck they land in
    if (el.classList.contains('kit-text')) return clean(el.cloneNode(true)).outerHTML;
    const t = document.createElement('p'), cs = getComputedStyle(el), k = K(), q = el.getBoundingClientRect(), at = stage.getBoundingClientRect();
    const probe = document.createElement('i'), size = parseFloat(el.style.scale) || 1;
    stage.append(probe);
    const same = (name, tokens) => {
      const hit = tokens.find(v => { probe.style[name] = `var(${v})`; return cs.getPropertyValue(v) && getComputedStyle(probe)[name] === cs[name]; });
      return hit ? `var(${hit})` : cs[name];
    };
    const color = same('color', ['--fg', '--muted', '--accent']), fontFamily = same('fontFamily', cs.fontWeight > 600 ? ['--display', '--body', '--mono'] : ['--body', '--display', '--mono']);
    probe.remove();
    t.className = 'kit-text';
    t.innerHTML = clean(el.cloneNode(true)).innerHTML;
    for (const name of ['fontSize', 'fontWeight', 'fontStretch', 'fontStyle', 'letterSpacing', 'lineHeight', 'textAlign', 'textTransform']) t.style[name] = cs[name];
    const range = document.createRange();
    range.selectNodeContents(el);
    const lines = new Set([...range.getClientRects()].map(r => Math.round(r.bottom / 8))).size; // one line stays one line in a wider font
    const wide = lines < 2 ? 'max-content' : Math.ceil(q.width / k / size) + 1 + 'px';
    Object.assign(t.style, { color, fontFamily, left: Math.round((q.left - at.left) / k) + 'px', top: Math.round((q.top - at.top) / k) + 'px', width: wide, maxWidth: 'none', scale: el.style.scale });
    return t.outerHTML;
  };
  const copy = e => {
    if (!editing(e) || !sel.size) return false;
    const els = outermost([...sel]).filter(wordy);
    if (!els.length) return toast('Only text can be copied. To repeat a drawing, duplicate it or its slide.', 4000), false;
    const stage = document.querySelector('.stage'), text = els.map(el => el.innerText.trim()).join('\n') || ' ';
    try { localStorage.setItem(CLIP, JSON.stringify({ text, items: els.map(el => free(el, stage)) })); } catch { /* the words still travel */ }
    e.clipboardData.setData('text/plain', text);
    e.preventDefault();
    return els.length === outermost([...sel]).length || (select(els), true);
  };
  document.addEventListener('copy', e => { if (copy(e)) toast(`Copied ${sel.size} ${sel.size === 1 ? 'item' : 'items'}`); });
  document.addEventListener('cut', e => { if (copy(e)) remove('Cut'); });
  document.addEventListener('paste', e => {
    if (!editing(e)) return;
    const text = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n');
    if (!text.trim()) return;
    e.preventDefault();
    let clip = null;
    try { clip = JSON.parse(localStorage.getItem(CLIP)); } catch { /* words from somewhere else */ }
    const slide = slidesNow()[cur()], tpl = document.createElement('template');
    if (clip?.text.trim() === text.trim()) tpl.innerHTML = clip.items.join('');
    else {
      const t = document.createElement('p');
      t.className = 'kit-text';
      t.textContent = text.trim();
      Object.assign(t.style, { left: '480px', top: '400px', width: '960px', maxWidth: 'none', whiteSpace: 'pre-line' });
      tpl.content.append(t);
    }
    const fresh = [...tpl.content.children], taken = new Set([...slide.querySelectorAll('[data-kit]')].filter(el => !hidden(el)).map(el => { const q = el.getBoundingClientRect(); return `${Math.round(q.left)},${Math.round(q.top)}`; }));
    const note = noteOf(slide);
    fresh.forEach(el => { el.removeAttribute('id'); el.querySelectorAll('[id]').forEach(n => n.removeAttribute('id')); if (note) note.before(el); else slide.append(el); });
    // never exactly on top of what is there
    const busy = () => fresh.some(el => { const q = el.getBoundingClientRect(); return [0, 1, -1].some(a => [0, 1, -1].some(b => taken.has(`${Math.round(q.left) + a},${Math.round(q.top) + b}`))); });
    for (let n = 0; n < 40 && busy(); n++) fresh.forEach(el => { const [x, y] = getT(el); place(el, x + 24, y + 24); });
    mark();
    commit();
    select(fresh);
  });
  // Safari's engine offers these commands without a text selection only when asked to
  for (const name of ['beforecopy', 'beforecut']) document.addEventListener(name, e => { if (editing(e) && sel.size) e.preventDefault(); });
  document.addEventListener('beforepaste', e => { if (editing(e)) e.preventDefault(); });

  // ---------- text editing ----------
  const startTyping = (el, selectAll) => {
    stopTyping();
    typing = { el, html: el.innerHTML, chart: chartOf(el), keeps: /pre|break/.test(getComputedStyle(el).whiteSpace) };
    if (!typing.keeps) tidy(el);
    typing.tidy = el.innerHTML;
    el.setAttribute('contenteditable', 'plaintext-only');
    el.focus();
    if (selectAll) getSelection().selectAllChildren(el);
    positionBox();
  };
  const textIn = el => { const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), all = []; while (walk.nextNode()) all.push(walk.currentNode); return all; };
  // Chromium shows every newline and space of the file while plain text is typed: take out those that are not seen otherwise
  const tidy = el => textIn(el).forEach((t, k, all) => {
    let words = t.data.replace(/[ \t\r\n]+/g, ' ');
    if (!k || t.previousSibling?.nodeName === 'BR') words = words.replace(/^ /, '');
    if (k === all.length - 1 || t.nextSibling?.nodeName === 'BR') words = words.replace(/ $/, '');
    if (words !== t.data) t.data = words;
  });
  // what typing leaves, as line breaks: newlines in Chromium, and <div>s for pasted lines in WebKit. A <div> in a <p> would tear the text apart when the file is read
  const inFlow = el => {
    if (!typing || typing.keeps) return;
    textIn(el).filter(t => t.data.includes('\n')).forEach(t => t.replaceWith(...t.data.split('\n').flatMap((words, k) => k ? [document.createElement('br'), words] : [words])));
    if (!typing.html.includes('<div')) flat(el);
  };
  const flat = el => [...el.querySelectorAll('div')].map(d => [d, d.previousSibling && d.previousSibling.nodeName !== 'BR', d.nextSibling && d.nextSibling.nodeName !== 'DIV']).forEach(([d, before, after]) => {
    if (before) d.before(document.createElement('br'));
    if (after) d.after(document.createElement('br'));
    if (d.innerHTML === '<br>') d.remove(); else d.replaceWith(...d.childNodes);
  });
  function stopTyping() {
    if (!typing) return;
    const { el } = typing;
    if (el.innerHTML !== typing.tidy) inFlow(el);
    else if (typing.tidy !== typing.html) el.innerHTML = typing.html;
    typing = null;
    el.removeAttribute('contenteditable');
    if (el.contains(getSelection().anchorNode)) getSelection().removeAllRanges(); // or the words stay highlighted
    if (el.matches('.kit-text') && !el.textContent.trim()) { unselect(el); el.remove(); } // without words nobody could find it again
    commit();
    positionBox();
  }
  document.addEventListener('dblclick', e => {
    if (mode !== 'edit') return;
    const el = itemAt(e);
    if (!el) return;
    select([el]);
    const row = el.closest('.bars li'), cell = row && (e.target.closest('.bars b, .bars span') || row.querySelector('b'));
    startTyping(cell || el, cell?.localName === 'b');
    if (cell?.localName === 'b') return;
    // the cursor goes where the click was
    const at = document.caretPositionFromPoint?.(e.clientX, e.clientY), range = at ? new Range() : document.caretRangeFromPoint?.(e.clientX, e.clientY);
    if (at) range.setStart(at.offsetNode, at.offset);
    if (range && typing.el.contains(range.startContainer)) getSelection().setBaseAndExtent(range.startContainer, range.startOffset, range.startContainer, range.startOffset);
  });
  // a number typed into a bar chart moves its bar
  const amount = words => { // "1,200 km" is 1200 and "1,5" is 1.5
    const n = words.replace(/[٠-٩۰-۹]/g, d => d.charCodeAt(0) & 15).replace('٫', '.').match(/\d[\d.,٬\s]*/)?.[0];
    return n ? parseFloat(n.replace(/[,٬\s](?=\d{3}(?!\d))/g, '').replace(',', '.')) : NaN;
  };
  const value = row => parseFloat(row.style.getPropertyValue('--v'));
  // called before a change; what it returns, called after, sets the longest bar as the scale again. Room the author left above the bars stays
  const fitBars = chart => {
    const longest = () => Math.max(...[...chart.children].map(value)), most = longest(), max = parseFloat(chart.style.getPropertyValue('--max'));
    return () => { if (max > 0) chart.style.setProperty('--max', max > most ? Math.max(max, longest()) : longest() || 1); };
  };
  const chartOf = cell => {
    const row = cell.closest('.bars li');
    if (cell.localName !== 'b' || !row || !(value(row) >= 0)) return;
    const was = amount(cell.textContent), scale = was && value(row) ? value(row) / was : 1, rescale = fitBars(row.parentElement);
    return () => {
      const now = amount(cell.textContent);
      if (!(now >= 0)) return;
      row.style.setProperty('--v', +(now * (Math.abs(scale - 1) < .05 ? 1 : scale)).toFixed(4)); // "3.0" on a bar of 3.03 is only rounded; "1.2M" on 1200000 is a scale
      rescale();
    };
  };
  document.addEventListener('input', () => typing?.chart?.());
  document.addEventListener('focusout', e => { if (typing && e.target === typing.el) stopTyping(); });

  const track = (onMove, onUp) => {
    const end = () => {
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      onUp();
    };
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  };

  // ---------- box select ----------
  const boxSelect = e => {
    const sx = e.clientX, sy = e.clientY, base = e.shiftKey ? [...sel] : [];
    const pool = visibleItems();
    select(base);
    track(ev => {
      const l = Math.min(sx, ev.clientX), t = Math.min(sy, ev.clientY), r = Math.max(sx, ev.clientX), b = Math.max(sy, ev.clientY);
      Object.assign(marquee.style, { display: 'block', left: l + 'px', top: t + 'px', width: r - l + 'px', height: b - t + 'px' });
      // whole groups when fully covered, otherwise the innermost items the box touches
      const hit = pool.filter(el => {
        const q = el.getBoundingClientRect();
        if (!touches(q, l, t, r, b)) return false;
        const covered = q.left >= l && q.right <= r && q.top >= t && q.bottom <= b;
        return covered || !pool.some(c => c !== el && el.contains(c) && touches(c.getBoundingClientRect(), l, t, r, b));
      });
      select(outermost([...base, ...hit]));
    }, () => { marquee.style.display = 'none'; });
  };

  // ---------- guides: alignment and spacing ----------
  const overlap = (a1, a2, b1, b2) => a1 < b2 - 1 && b1 < a2 - 1;
  // nearest item above, below, left and right of a box
  const near = (b, rects) => {
    let up, down, left, right;
    for (const q of rects) {
      if (overlap(b.l, b.r, q.left, q.right)) {
        if (q.bottom <= b.t + 1 && (!up || q.bottom > up.bottom)) up = q;
        if (q.top >= b.b - 1 && (!down || q.top < down.top)) down = q;
      }
      if (overlap(b.t, b.b, q.top, q.bottom)) {
        if (q.right <= b.l + 1 && (!left || q.right > left.right)) left = q;
        if (q.left >= b.r - 1 && (!right || q.left < right.left)) right = q;
      }
    }
    return { up, down, left, right };
  };
  const closest = (shifts) => shifts.filter(s => Math.abs(s.d) <= SNAP).sort((p, q) => Math.abs(p.d) - Math.abs(q.d))[0];
  const showGuide = (g, at, prop) => {
    g.style.display = at == null ? 'none' : 'block';
    if (at != null) g.style[prop] = at + 'px';
  };
  const showGaps = (b, rects, equal) => {
    const n = near(b, rects);
    const spec = [
      n.up && { x: (Math.max(b.l, n.up.left) + Math.min(b.r, n.up.right)) / 2, y: n.up.bottom, len: b.t - n.up.bottom, v: true, eq: equal.y },
      n.down && { x: (Math.max(b.l, n.down.left) + Math.min(b.r, n.down.right)) / 2, y: b.b, len: n.down.top - b.b, v: true, eq: equal.y },
      n.left && { x: n.left.right, y: (Math.max(b.t, n.left.top) + Math.min(b.b, n.left.bottom)) / 2, len: b.l - n.left.right, v: false, eq: equal.x },
      n.right && { x: b.r, y: (Math.max(b.t, n.right.top) + Math.min(b.b, n.right.bottom)) / 2, len: n.right.left - b.r, v: false, eq: equal.x },
    ];
    gaps.forEach((g, k) => {
      const s = spec[k];
      if (!s || s.len < 2 || s.len > 400) { g.style.display = 'none'; return; }
      g.className = `kit-gap ${s.v ? 'is-v' : 'is-h'}${s.eq ? ' is-equal' : ''}`;
      Object.assign(g.style, s.v
        ? { display: 'block', left: s.x + 'px', top: s.y + 'px', width: '1px', height: s.len + 'px' }
        : { display: 'block', left: s.x + 'px', top: s.y + 'px', width: s.len + 'px', height: '1px' });
      g.firstChild.textContent = Math.round(s.len / K());
    });
  };
  const hideGuides = () => {
    showGuide(guideX, null);
    showGuide(guideY, null);
    gaps.forEach(g => { g.style.display = 'none'; });
  };

  // ---------- move ----------
  const drag = e => {
    const sx = e.clientX, sy = e.clientY;
    const els = outermost([...sel]);
    const start = els.map(el => getT(el));
    const qs = els.map(el => el.getBoundingClientRect());
    const b0 = { l: Math.min(...qs.map(q => q.left)), r: Math.max(...qs.map(q => q.right)), t: Math.min(...qs.map(q => q.top)), b: Math.max(...qs.map(q => q.bottom)) };
    const rects = visibleItems()
      .filter(el => !els.some(m => m === el || m.contains(el) || el.contains(m)))
      .map(el => el.getBoundingClientRect()).filter(q => q.width);
    const wrap = slidesNow()[cur()].querySelector('.wrap')?.getBoundingClientRect();
    const stage = document.querySelector('.stage').getBoundingClientRect();
    const xs = [stage.left + stage.width / 2, ...(wrap ? [wrap.left, wrap.right] : [])], ys = [stage.top + stage.height / 2];
    rects.forEach(q => { xs.push(q.left, q.left + q.width / 2, q.right); ys.push(q.top, q.top + q.height / 2, q.bottom); });
    // gaps already used between other items, for equal-spacing snaps
    const gapV = [], gapH = [];
    rects.forEach(q => {
      const n = near({ l: q.left, r: q.right, t: q.top, b: q.bottom }, rects.filter(o => o !== q));
      if (n.down) gapV.push(n.down.top - q.bottom);
      if (n.right) gapH.push(n.right.left - q.right);
    });
    let moved = false;
    body.classList.add('kit-dragging');
    box.style.display = 'none';
    track(ev => {
      let dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 4) return; // a click with an unsteady hand
      let gx = null, gy = null;
      const equal = { x: false, y: false };
      if (!ev.ctrlKey && !ev.metaKey) {
        const b = { l: b0.l + dx, r: b0.r + dx, t: b0.t + dy, b: b0.b + dy };
        const ax = closest(xs.flatMap(t => [b.l, (b.l + b.r) / 2, b.r].map(e => ({ d: t - e, at: t }))));
        const ay = closest(ys.flatMap(t => [b.t, (b.t + b.b) / 2, b.b].map(e => ({ d: t - e, at: t }))));
        if (ax) { dx += ax.d; gx = ax.at; }
        if (ay) { dy += ay.d; gy = ay.at; }
        const n = near(b, rects);
        if (!ay) {
          const opts = [
            ...(n.up ? gapV.map(g => ({ d: n.up.bottom + g - b.t })) : []),
            ...(n.down ? gapV.map(g => ({ d: n.down.top - g - b.b })) : []),
            ...(n.up && n.down ? [{ d: (n.up.bottom + n.down.top - (b.b - b.t)) / 2 - b.t }] : []),
          ];
          const s = closest(opts);
          if (s) { dy += s.d; equal.y = true; }
        }
        if (!ax) {
          const opts = [
            ...(n.left ? gapH.map(g => ({ d: n.left.right + g - b.l })) : []),
            ...(n.right ? gapH.map(g => ({ d: n.right.left - g - b.r })) : []),
            ...(n.left && n.right ? [{ d: (n.left.right + n.right.left - (b.r - b.l)) / 2 - b.l }] : []),
          ];
          const s = closest(opts);
          if (s) { dx += s.d; equal.x = true; }
        }
      }
      showGuide(guideX, gx, 'left');
      showGuide(guideY, gy, 'top');
      showGaps({ l: b0.l + dx, r: b0.r + dx, t: b0.t + dy, b: b0.b + dy }, rects, equal);
      moved = true;
      const k0 = K();
      els.forEach((el, k) => place(el, start[k][0] + dx / k0, start[k][1] + dy / k0));
    }, () => {
      body.classList.remove('kit-dragging');
      hideGuides();
      if (moved) commit();
      positionBox();
    });
  };

  // ---------- resize ----------
  // re-anchor scaling at a corner without the element visibly jumping
  const setOrigin = (el, o) => {
    const before = el.getBoundingClientRect();
    el.style.transformOrigin = o;
    const after = el.getBoundingClientRect();
    nudgePx(el, before.left - after.left, before.top - after.top);
  };
  box.addEventListener('pointerdown', e => {
    const h = e.target.dataset?.h;
    const el = [...sel][0];
    if (!h || !el) return;
    e.preventDefault();
    e.stopPropagation();
    body.classList.add('kit-dragging');
    const sx = e.clientX;
    if (h.length === 2) {
      // corners: scale, the opposite corner stays put
      setOrigin(el, `${h.includes('w') ? 'right' : 'left'} ${h.includes('n') ? 'bottom' : 'top'}`);
      const q = el.getBoundingClientRect(), s0 = parseFloat(el.style.scale) || 1;
      const ax = h.includes('w') ? q.right : q.left, ay = h.includes('n') ? q.bottom : q.top;
      const ux = h.includes('w') ? -q.width : q.width, uy = h.includes('n') ? -q.height : q.height;
      track(ev => {
        const f = ((ev.clientX - ax) * ux + (ev.clientY - ay) * uy) / (ux * ux + uy * uy);
        el.style.scale = Math.max(.15, s0 * f).toFixed(3);
        positionBox();
      }, done);
    } else {
      // sides: width, text re-wraps; the opposite side stays put
      setOrigin(el, 'left top');
      const s = parseFloat(el.style.scale) || 1, k0 = K(), q = el.getBoundingClientRect(), w0 = q.width / s / k0, still = h === 'w' ? 'right' : 'left';
      track(ev => {
        const d = (ev.clientX - sx) / s / k0;
        const w = Math.max(40, h === 'e' ? w0 + d : w0 - d);
        el.style.maxWidth = 'none';
        el.style.width = w.toFixed(2) + 'px';
        nudgePx(el, q[still] - el.getBoundingClientRect()[still], 0); // centred or right-to-left text does not grow to the right
        positionBox();
      }, done);
    }
    function done() { body.classList.remove('kit-dragging'); commit(); positionBox(); }
  });

  // ---------- pointer on the slide ----------
  document.addEventListener('pointerdown', e => {
    if (mode !== 'edit' || e.button !== 0 || e.target.closest('.kit-bar, .kit-side, .kit-box, .kit-overview, .kit-strip, .kit-notes')) return;
    field.blur(); // preventDefault below would leave it focused
    let el = itemAt(e);
    if (el?.isContentEditable) return; // let the caret move
    stopTyping();
    e.preventDefault();
    if (!el) return boxSelect(e);
    if (e.altKey) while (el.parentElement.closest('[data-kit]')) el = el.parentElement.closest('[data-kit]');
    if (e.shiftKey) return sel.has(el) ? unselect(el) : select(outermost([...sel, el]));
    if (!sel.has(el)) select([el]);
    drag(e);
  });
  addEventListener('resize', () => { positionBox(); strip.querySelector('.is-current')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });

  // ---------- slide thumbnails: overview (O) and the strip along the bottom in edit mode ----------
  const tileFor = (s, edit) => {
    const tile = document.createElement('div');
    const skip = s.hasAttribute('data-skip');
    tile.className = skip ? 'kit-tile is-skipped' : 'kit-tile';
    tile.tabIndex = 0;
    tile.draggable = edit;
    tile.innerHTML = `<div class="kit-thumb stage"><div class="kit-stage"></div></div>
      <div class="kit-tile-foot"><span></span>
      ${edit ? `<button data-ov="skip" title="${skip ? 'Show this slide again' : 'Hide while presenting'}" aria-label="Hide while presenting" aria-pressed="${skip}">${icon(skip ? I.unseen : I.eye)}</button><button data-ov="dup" title="Duplicate slide" aria-label="Duplicate slide">${icon(I.copy)}</button><button data-ov="del" title="Delete slide" aria-label="Delete slide">${icon(I.trash)}</button>` : ''}</div>`;
    const stage = tile.querySelector('.kit-stage');
    Object.assign(stage.style, { width: '1920px', height: '1080px', background: 'var(--bg)' });
    const cs = getComputedStyle(s);
    const c = clean(s.cloneNode(true));
    c.classList.add('is-active', 'kit-thumb-slide'); // still .slide: a deck may style its parts as .slide > h2
    c.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
    c.querySelectorAll('[autoplay]').forEach(n => n.removeAttribute('autoplay'));
    Object.assign(c.style, { display: cs.display, alignContent: cs.alignContent, padding: cs.padding });
    // fixed 16:9 stage, with the deck's background decor (glows, logo) behind the slide
    const decor = [...document.querySelectorAll('body > [aria-hidden="true"]:not(.slide, .kit-water), .stage:not(.kit-thumb) > [aria-hidden="true"]:not(.slide)')].map(n => {
      const d = n.cloneNode(true);
      d.removeAttribute('id');
      return d;
    });
    stage.append(...decor, c);
    copyCanvases(s, tile);
    return tile;
  };
  // a cloned canvas is empty
  const copyCanvases = (s, tile) => {
    const from = s.querySelectorAll('canvas[data-scene]');
    tile.querySelectorAll('canvas[data-scene]').forEach((c, k) => {
      if (!from[k]) return;
      if (c.width === from[k].width) { c.style.width = c.width + 'px'; c.width /= 2; c.height /= 2; } // a quarter of the memory, and still sharp in a thumbnail
      c.getContext('2d').drawImage(from[k], 0, 0, c.width, c.height);
    });
  };
  window.refreshThumb = s => {
    const k = slidesNow().indexOf(s);
    document.querySelectorAll(`.kit-tile[data-i="${k}"]`).forEach(tile => copyCanvases(s, tile));
  };
  // the slides the assistant is changing or checking say so (theme.js)
  let worked = [], doing = 'Editing';
  const label = (tile, k) => {
    const on = worked.includes(k + 1), sign = tile.querySelector('.kit-work');
    tile.setAttribute('aria-label', `Slide ${k + 1}${tile.classList.contains('is-skipped') ? ', hidden while presenting' : ''}${on ? `, ${doing.toLowerCase()}` : ''}`);
    if (on && !sign) tile.firstElementChild.insertAdjacentHTML('beforeend', '<div class="kit-work" aria-hidden="true"><i></i><i></i><b>Editing</b></div>');
    if (!on) return sign?.remove();
    tile.querySelector('.kit-work b').textContent = doing;
  };
  // `next` is the place of a slide that is being written: it is held free in the strip until the slide is there
  let next = 0, led = '';
  const holdPlace = () => {
    const there = strip.querySelector('.kit-next');
    if (!next || mode !== 'edit') return there?.remove();
    const number = String(next).padStart(2, '0');
    if (there?.dataset.n === number) return;
    there?.remove();
    const place = Object.assign(document.createElement('div'), { className: 'kit-next', ariaHidden: 'true', innerHTML: `<div><div class="kit-work"><i></i><i></i><b>Writing</b></div></div><span>${number}</span>` });
    place.dataset.n = number;
    strip.insertBefore(place, strip.children[next - 1] || null);
  };
  window.markSlide = (list, word, coming = 0) => {
    worked = list;
    next = coming;
    doing = word === 'Checking' ? word : 'Editing';
    document.querySelectorAll('.kit-tile').forEach(t => label(t, Number(t.dataset.i)));
    holdPlace();
    // the strip goes along with the work, and back to the slide on screen after it. The slide on screen stays, and so does a strip somebody is using
    const lead = coming ? `next ${coming}` : list.length && doing === 'Editing' ? `slide ${list[0]}` : list.length ? led : '';
    if (lead === led) return;
    led = lead;
    if (strip.matches(':hover, :focus-within')) return;
    (coming ? strip.querySelector('.kit-next') : strip.querySelector(list.length ? `.kit-tile[data-i="${list[0] - 1}"]` : '.is-current'))?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const fitThumbs = grid => {
    if (!grid.clientWidth) return; // not on screen: measured again when it is
    const all = [...grid.querySelectorAll('.kit-thumb')], wide = all.map(t => t.clientWidth / 1920);
    all.filter(t => !t.still).forEach(t => { t.still = true; still(t); });
    all.forEach((t, k) => { t.firstElementChild.style.zoom = wide[k]; });
  };
  const fill = (grid, edit) => {
    const old = [...grid.children], at = cur(), held = old.findIndex(t => t.className === 'kit-next');
    // a slide that did not change keeps its thumbnail; building one copies the whole slide
    const now = slidesNow().map(s => {
      const html = unnumbered(htmlOf(s)), hit = old.findIndex(t => t.html === html);
      return hit > -1 ? old.splice(hit, 1)[0] : Object.assign(tileFor(s, edit), { html });
    });
    old.forEach(t => t.remove()); // first: with one still there, all behind it would be taken out and put back
    now.forEach((tile, k) => {
      tile.dataset.i = k;
      label(tile, k);
      tile.classList.toggle('is-current', k === at);
      tile.querySelector('.kit-tile-foot span').textContent = String(k + 1).padStart(2, '0');
      const fresh = !tile.isConnected;
      if (grid.children[k] !== tile) grid.insertBefore(tile, grid.children[k] || null);
      if (k === held && fresh) tile.querySelector('.kit-stage').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450, easing: 'ease-out' }); // into the place that was held for it
    });
    requestAnimationFrame(() => fitThumbs(grid));
  };
  const buildOverview = () => {
    const edit = mode === 'edit';
    ov.innerHTML = `
      <div class="kit-ov-head">
        <h2>Slides</h2><span>${slidesNow().length} slides</span>
        <p>${edit ? keys('Drag to reorder · Ctrl+D duplicates · Delete removes · Enter opens') : 'Click a slide to jump to it'}</p>
        ${edit ? '<button data-ov="reset">Reset all edits</button>' : ''}
        <button data-ov="close">Close <kbd>Esc</kbd></button>
      </div>
      <div class="kit-ov-grid"></div>`;
    fill(ov.querySelector('.kit-ov-grid'), edit);
  };
  const strip = document.createElement('div');
  strip.className = 'kit-strip';
  strip.setAttribute('aria-label', 'Slides');
  body.append(strip);
  const sized = new ResizeObserver(all => all.forEach(e => fitThumbs(e.target)));
  sized.observe(strip);
  sized.observe(ov);
  const buildStrip = () => {
    if (mode !== 'edit') return;
    const keep = strip.scrollLeft, first = !strip.childElementCount, place = strip.querySelector('.kit-next'), many = strip.querySelectorAll('.kit-tile').length;
    fill(strip, true);
    if (place && slidesNow().length <= many) strip.insertBefore(place, strip.children[next - 1] || null); // something else changed: its slide is still being written
    if (first) return strip.querySelector('.is-current')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (strip.scrollLeft !== keep) strip.scrollLeft = keep; // setting it at all would stop a scroll on its way
  };
  // rebuild whatever slide lists are showing
  function build() {
    drawLooks();
    if (!ov.hidden) buildOverview();
    buildStrip();
  }
  let stripQueued = 0;
  onCommit = () => {
    drawLooks();
    clearTimeout(stripQueued); // a new thumbnail costs a frame or two: once the hand rests, not at every step
    stripQueued = setTimeout(buildStrip, slidesNow().length === strip.children.length ? 200 : 60); // a frame between the slide and its thumbnail
  };
  // the tools, and the desktop app around them, take the accent of the slide on screen
  const dot = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const rgb = colour => { dot.clearRect(0, 0, 1, 1); dot.fillStyle = '#888'; dot.fillStyle = colour; dot.fillRect(0, 0, 1, 1); return [...dot.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const bright = c => { const [r, g, b] = c.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  const contrast = (a, b) => { const [x, y] = [bright(a), bright(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  // what the icon of a .bardi file is painted with: background, text and accent of the first slide, as it looks now
  const iconColours = () => { const own = getComputedStyle(slidesNow()[0] || document.documentElement); return ['--bg', '--fg', '--accent'].map(name => rgb(own.getPropertyValue(name).trim())); };
  const tools = 'adoptedStyleSheets' in document ? new CSSStyleSheet() : null; // not an attribute: that would be saved
  if (tools) document.adoptedStyleSheets = [...document.adoptedStyleSheets, tools];
  let worn = '', wornIn = '';
  const wearAccent = () => {
    const own = getComputedStyle(slidesNow()[cur()] || document.documentElement), kit = getComputedStyle(document.documentElement);
    const token = name => own.getPropertyValue(name).trim();
    if (!tools || !token('--accent')) return;
    const panel = rgb(kit.getPropertyValue('--kit-solid')), end = rgb(kit.getPropertyValue('--kit-fg'));
    const readable = (c, least) => { for (let k = 0; k < 10 && contrast(c, panel) < least; k++) c = c.map((v, i) => v + (end[i] - v) * .15); return c.map(Math.round); };
    const accent = readable(rgb(token('--accent')), 4.8), dark = bright(panel) < .2, given = rgb(token('--accent-fill') || token('--accent')), fill = dark ? readable(given, 3) : given;
    const ink = [rgb(token('--on-accent') || '#191917'), [25, 25, 23], [255, 255, 255]].find(c => contrast(c, fill) >= 4.5) || [0, 0, 0];
    const css = { accent, fill, ink }, text = Object.entries(css).map(([k, c]) => `--kit-${k}: rgb(${c.join(' ')});`).join(' ');
    const { theme } = document.documentElement.dataset; // light and dark fade as one picture (theme.js): a second fade restyles every thumbnail in every frame
    if (text !== worn) tools.replaceSync(`:root:root { ${text} ${worn && wornIn === theme && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'transition: --kit-accent .5s ease, --kit-fill .5s ease, --kit-ink .5s ease;' : ''} }`);
    worn = text;
    wornIn = theme;
    if (parent !== window && !frameElement) parent.postMessage({ accents: Object.fromEntries(Object.entries(css).map(([k, c]) => [k, c.join(' ')])) }, '*');
  };
  new MutationObserver(wearAccent).observe(document.documentElement, { attributeFilter: ['data-theme', 'data-look'] });
  wearAccent();
  // keep the highlighted thumbnail in step with the slide on screen
  const deckShow = window.show;
  window.show = n => {
    const from = cur();
    deckShow?.(n);
    const at = cur();
    if (at !== from) { if (mode === 'edit' && !swapping) commit(); extra?.clear(); report(); wearAccent(); }
    if (extra?.active() === 'black') extra.leave(); // the next slide is there to be seen
    syncNote();
    extra?.send();
    document.querySelectorAll('.kit-strip .kit-tile, .kit-overview .kit-tile').forEach(t => t.classList.toggle('is-current', Number(t.dataset.i) === at));
    if (at !== from) strip.querySelector('.is-current')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); // the same slide again: the strip may be where the work is
  };
  // a browser leaves a slide that is half in sight where it is
  strip.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) e.target.closest('.kit-tile')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
  strip.addEventListener('wheel', e => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { strip.scrollLeft += e.deltaY; e.preventDefault(); }
  }, { passive: false });

  const tiles = (root = ov) => [...root.querySelectorAll('.kit-tile')];
  const focusTile = (k, root = ov) => tiles(root)[Math.max(0, Math.min(tiles(root).length - 1, k))]?.focus();
  const openOverview = () => {
    stopTyping();
    select([]);
    extra?.leave();
    ov.hidden = false;
    buildOverview();
    body.classList.add('kit-ov-open');
    wake();
    focusTile(cur());
  };
  function closeOverview() {
    if (ov.hidden) return;
    ov.hidden = true;
    body.classList.remove('kit-ov-open');
    wake();
  }
  const keepActive = fn => {
    const active = slidesNow()[cur()];
    const result = fn();
    number();
    const n = slidesNow().indexOf(active);
    go(n > -1 ? n : Math.min(result ?? 0, slidesNow().length - 1));
    commit();
    build();
  };
  const moveSlide = (from, to, root) => {
    if (from === to) return;
    const list = slidesNow(), node = list[from];
    keepActive(() => (from < to ? list[to].after(node) : list[to].before(node)));
    focusTile(to, root);
  };
  const dupSlide = (k, root) => {
    keepActive(() => { const c = clean(slidesNow()[k].cloneNode(true)); slidesNow()[k].after(c); mark(); });
    focusTile(k + 1, root);
  };
  const addSlide = () => {
    stopTyping();
    const k = cur() + 1, s = document.createElement('section');
    s.className = 'slide';
    s.setAttribute('aria-label', `Slide ${k + 1}: New slide`);
    s.innerHTML = '\n  <div class="wrap">\n    <h2 data-a>New slide</h2>\n    <p class="lead" data-a style="--i:2">Write what it is about.</p>\n  </div>\n';
    keepActive(() => { slidesNow()[cur()].after(s); mark(); });
    go(k);
    const title = s.querySelector('h2');
    select([title]);
    startTyping(title, true);
  };
  const delSlide = (k, root) => {
    if (slidesNow().length === 1) return toast('A mirage needs at least one slide');
    keepActive(() => { slidesNow()[k].remove(); return k; });
    focusTile(k, root);
    toast(keys('Slide deleted. Ctrl+Z brings it back.'));
  };
  const skipSlide = (k, root) => {
    const s = slidesNow()[k], off = !s.hasAttribute('data-skip');
    if (off && slidesNow().filter(n => !n.hasAttribute('data-skip')).length === 1) return toast('One slide has to stay visible');
    keepActive(() => s.toggleAttribute('data-skip', off));
    tiles(root)[k]?.querySelector('[data-ov="skip"]').focus();
    toast(off ? 'Hidden while presenting. The slide stays in your mirage.' : 'The slide is back in your talk.');
  };
  const resetAll = () => {
    if (last === orig) return toast('No edits to reset');
    past.push(last);
    future.length = 0;
    last = orig;
    load(orig, cur());
    persist();
    build();
    toast(keys('All edits reset. Ctrl+Z brings them back.'));
  };

  let dragFrom = null;
  for (const root of [ov, strip]) {
    root.addEventListener('click', e => {
      const b = e.target.closest('button'), tile = e.target.closest('.kit-tile');
      if (b?.dataset.ov === 'close') return closeOverview();
      if (b?.dataset.ov === 'reset') return resetAll();
      if (!tile) return;
      const k = Number(tile.dataset.i);
      if (b?.dataset.ov === 'skip') return skipSlide(k, root);
      if (b?.dataset.ov === 'dup') return dupSlide(k, root);
      if (b?.dataset.ov === 'del') return delSlide(k, root);
      stopTyping();
      select([]);
      go(k);
      closeOverview();
    });
    root.addEventListener('dragstart', e => {
      const tile = e.target.closest('.kit-tile');
      if (!tile) return;
      dragFrom = Number(tile.dataset.i);
      e.dataTransfer.effectAllowed = 'move';
      tile.classList.add('is-lifted');
    });
    root.addEventListener('dragover', e => {
      const tile = e.target.closest('.kit-tile');
      if (dragFrom == null || !tile) return;
      e.preventDefault();
      tiles(root).forEach(t => t.classList.toggle('is-target', t === tile && Number(t.dataset.i) !== dragFrom));
    });
    root.addEventListener('drop', e => {
      const tile = e.target.closest('.kit-tile');
      e.preventDefault();
      if (tile && dragFrom != null) moveSlide(dragFrom, Number(tile.dataset.i), root);
    });
    root.addEventListener('dragend', () => {
      dragFrom = null;
      tiles(root).forEach(t => t.classList.remove('is-target', 'is-lifted'));
    });
  }
  const overviewKeys = e => {
    const t = document.activeElement?.closest?.('.kit-tile'), k = t ? Number(t.dataset.i) : cur();
    const cols = tiles().filter(x => x.offsetTop === tiles()[0].offsetTop).length || 1;
    const key = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey, edit = mode === 'edit';
    if (e.key === 'Tab') return;
    if (key === 'escape' || (key === 'o' && !mod)) closeOverview();
    else if (e.key === 'ArrowRight') focusTile(k + 1);
    else if (e.key === 'ArrowLeft') focusTile(k - 1);
    else if (e.key === 'ArrowDown') focusTile(k + cols);
    else if (e.key === 'ArrowUp') focusTile(k - cols);
    else if (e.key === 'Enter' && t) { go(k); closeOverview(); }
    else if (edit && (e.key === 'Delete' || e.key === 'Backspace') && t) delSlide(k);
    else if (edit && mod && key === 'd' && t) dupSlide(k);
    else if (edit && mod && (key === 'z' || key === 'y')) (key === 'y' || e.shiftKey ? redo : undo)();
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  // the next item for Tab; past the last one the browser takes over, so the buttons are always within reach
  const walk = by => {
    const all = visibleItems(), at = all.findLastIndex(el => sel.has(el)), next = all[at + by];
    select(next ? [next] : []);
    said.textContent = next ? next.getAttribute('aria-label') || next.innerText?.trim().replace(/\s+/g, ' ').slice(0, 120) || 'Drawing' : '';
    return !!next;
  };
  const enter = el => {
    const first = el.localName === 'div' && !el.matches('.kit-text') && el.querySelector('[data-kit]');
    if (first) return select([first]);
    if (el.innerText === undefined) return; // a drawing has no words
    const number = el.matches('.bars li') && el.querySelector('b');
    startTyping(number || el, !!number);
    if (!number) { getSelection().selectAllChildren(el); getSelection().collapseToEnd(); }
  };

  // ---------- keys: run before the deck's own navigation ----------
  addEventListener('keydown', e => {
    if (e.target.isContentEditable || e.target === field) {
      if (e.key === 'Escape') { e.target.blur(); e.preventDefault(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b' && typing) { e.preventDefault(); toggleBold(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && typing && typing.el.innerHTML === typing.tidy) { e.preventDefault(); undo(); } // no words to take back: a slide just added goes
      e.stopImmediatePropagation();
      return;
    }
    const key = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey, edit = mode === 'edit';
    const done = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (!mod && !e.altKey) {
      if (e.key === 'Escape' && extra?.active()) return done(), extra.leave();
      if (key === 's') return done(), openPresenter();
      if (e.key === 'Escape' && document.fullscreenElement) return done(), editDeck();
      if (key === 'e') return done(), editDeck();
      if (key === 'p') return done(), present();
      if (key === 'f') return done(), toggleFullscreen();
    }
    if (!ov.hidden) return overviewKeys(e);
    if (!edit && !mod && !e.altKey && TOOLS[key]) return done(), e.repeat || useTool(...TOOLS[key]);
    if (mod && key === 's') return done(), save();
    if (mod && key === 'z' && extra?.active() === 'pen') return done(), extra.undo();
    if (edit && mod && (key === 'z' || key === 'y')) return done(), (key === 'y' || e.shiftKey ? redo : undo)();
    if (edit && mod && key === 'b') return done(), toggleBold();
    if (edit && mod && key === 'd' && !strip.contains(document.activeElement)) return done(), duplicate();
    // a focused thumbnail in the strip: keys act on that slide
    const st = document.activeElement?.closest?.('.kit-strip .kit-tile');
    if (edit && st) {
      const k = Number(st.dataset.i);
      if (e.key === 'Enter' && st === document.activeElement) return done(), go(k);
      if (e.key === 'Delete' || e.key === 'Backspace') return done(), delSlide(k, strip);
      if (mod && key === 'd') return done(), dupSlide(k, strip);
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const n = Math.max(0, Math.min(tiles(strip).length - 1, k + (e.key === 'ArrowLeft' ? -1 : 1)));
        return done(), go(n), focusTile(n, strip);
      }
    }
    if (mod || e.altKey) return;
    // without a mouse: Tab walks the items, Enter types in one, F6 goes to the sidebar and back
    const free = !document.activeElement || document.activeElement === body;
    if (edit && e.key === 'Tab' && free && walk(e.shiftKey ? -1 : 1)) return done();
    if (edit && e.key === 'Enter' && free && sel.size === 1) return done(), e.repeat || enter([...sel][0]);
    if (edit && e.key === 'F6') return done(), free ? (side.querySelector('[data-act="bold"]:enabled') || side.querySelector('a, button')).focus() : document.activeElement.blur();
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (edit && sel.size && arrows[e.key]) {
      const n = e.shiftKey ? 32 : 4, [dx, dy] = arrows[e.key];
      outermost([...sel]).forEach(el => { const [x, y] = getT(el); place(el, x + dx * n, y + dy * n); });
      commit();
      positionBox();
    } else if (edit && sel.size && (e.key === 'Delete' || e.key === 'Backspace')) remove();
    else if (e.key === 'Escape' && sel.size) select([]);
    else if (key === 'o') openOverview();
    else if (edit && key === 't') addText();
    else if (edit && key === 'n' && !mod && !e.altKey) addSlide();
    else if (edit && key === 'a') play();
    else if (key === 'd' && !mod) toggleTheme();
    else if (key === 'm') location.href = '../index.html';
    else { if (sel.size && e.key.startsWith('Arrow')) select([]); return; }
    done();
  }, true);

  const onTool = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (e.detail) b.blur(); // after a mouse click Space and Enter turn the slides again
    const a = b.dataset.act, look = b.dataset.lookName;
    if (look !== undefined) { stopTyping(); wear(look); drawLooks(); commit(); }
    else if (b.dataset.own) parent.postMessage({ looks: b.dataset.own, look: (document.documentElement.dataset.look || '').replace(/-colours$/, '') }, '*');
    else if (b.dataset.mode === 'present') present();
    else if (b.dataset.mode === 'edit') editDeck();
    else if (a === 'slides') ov.hidden ? openOverview() : closeOverview();
    else if (a === 'edit') editDeck();
    else if (a === 'full') toggleFullscreen();
    else if (a === 'counter') { stopTyping(); document.documentElement.toggleAttribute('data-uncounted'); drawLooks(); commit(); }
    else if (a === 'theme') toggleTheme();
    else if (a === 'presenter') openPresenter();
    else if (a === 'play') play();
    else if (a === 'undo') undo();
    else if (a === 'redo') redo();
    else if (a === 'text') { closeOverview(); addText(); }
    else if (a === 'add') { closeOverview(); addSlide(); }
    else if (a === 'bold') toggleBold();
    else if (b.dataset.color) paint(b);
    else if (a === 'dup') duplicate();
    else if (a === 'delete') remove();
    else if (a === 'save') save();
    else if (a === 'export') exportHTML();
  };
  bar.addEventListener('click', onTool);
  side.addEventListener('click', onTool);

  // ---------- save into the .html, then keep it saved ----------
  const serialize = () => {
    const doc = document.documentElement.cloneNode(true);
    // everything the toolkit added at runtime goes; the deck's own decor (aria-hidden layers) stays
    doc.querySelectorAll('body > [class^="kit-"], body > [class*=" kit-"]').forEach(n => n.remove());
    doc.querySelectorAll('.slide').forEach(clean);
    const b = doc.querySelector('body');
    b.classList.remove('kit-edit', 'kit-idle', 'kit-dragging', 'kit-ov-open', 'kit-play');
    if (!b.classList.length) b.removeAttribute('class');
    doc.removeAttribute('style');
    doc.querySelector('#own-look')?.remove(); // theme.js makes it from the word on <html>
    const stage = doc.querySelector('.stage');
    for (const n of 'kxy') stage.style.removeProperty(`--stage-${n}`); // set by fitStage()
    if (!stage.getAttribute('style')) stage.removeAttribute('style');
    doc.removeAttribute('data-theme'); // the viewer's choice, not part of the deck
    doc.querySelectorAll('#aurora, #bar').forEach(n => n.removeAttribute('style'));
    return '<!doctype html>\n' + doc.outerHTML;
  };
  // The deck as its author wrote it. A save puts the slides that changed into this text and leaves the rest
  // alone, so formatting and comments survive and a diff shows only the edit.
  let source = null;
  const NOTE = /<aside class="notes"[^>]*>[\s\S]*?<\/aside>/;
  const noteless = h => h.replace(NOTE, '').replace(/\s*<\/section>$/, '</section>');
  // the author's text of a slide whose only change is its note, with the new note put in
  const withNote = h => {
    const written = source.bare.get(unnumbered(noteless(h)));
    if (written === undefined) return h;
    const note = h.match(NOTE)?.[0].replace(' hidden=""', ' hidden');
    return note ? written.replace(/\s*<\/section>$/, end => `\n  ${note}${end}`) : written;
  };
  let read = new Map(); // the slides of the last file: in a big deck, reading all of them again for one changed slide is a visible stop
  const slidesIn = text => {
    const at = [], tag = /<section\b|<\/section>/g;
    let depth = 0, start = 0;
    for (let m; (m = tag.exec(text));) {
      if (m[0] === '<section') { if (!depth++) start = m.index; }
      else if (!--depth) at.push([start, tag.lastIndex]);
    }
    const written = at.map(([a, b]) => text.slice(a, b));
    const html = written.map(w => {
      if (read.has(w)) return read.get(w);
      const tpl = document.createElement('template');
      tpl.innerHTML = w;
      return tpl.content.firstElementChild && clean(tpl.content.firstElementChild).outerHTML;
    });
    read = new Map(written.map((w, k) => [w, html[k]]));
    const root = /<html\b[^>]*>/.exec(text)?.[0] ?? '', look = /\sdata-look="([\w-]*)"/.exec(root)?.[1];
    return { at, written, html, snapshot: lookText(look, /\sdata-uncounted\b/.test(root)) + html.join('\n') };
  };
  const readSource = (text, newer = false) => {
    const { at, written, html, snapshot } = slidesIn(text);
    if (!at.length || !newer && ![orig, saved].some(s => s?.replace(LOOK, '') === html.join('\n'))) return; // slides built some other way: save the page itself
    inFile = snapshot;
    filed = html;
    source = {
      slides: new Map(html.map((h, k) => [unnumbered(h), written[k]])),
      bare: new Map(html.map((h, k) => [unnumbered(noteless(h)), written[k].replace(/\s*<aside class="notes"[^>]*>[\s\S]*?<\/aside>/, '')])),
      gaps: at.slice(1).map(([a], k) => text.slice(at[k][1], a)),
      head: text.slice(0, at[0][0]),
      tail: text.slice(at.at(-1)[1]),
      count: at.length,
    };
  };
  // Somebody else (the assistant) wrote the file while slides were changed here. Both sides changed `base`: gives the slides
  // with both changes, and `missed` if one slide was changed twice, where theirs stays. Nothing if both added or removed slides
  const blend = (base, mine, theirs) => {
    const same = (a, b) => a !== undefined && unnumbered(a) === unnumbered(b), few = mine.length === base.length;
    if (!few && theirs.length !== base.length) return null;
    const [edits, into] = few ? [mine, theirs] : [theirs, mine], slides = [...into], used = new Set();
    let missed = false;
    for (const [k, was] of base.entries()) {
      if (same(edits[k], was) || same(into[k], edits[k])) continue;
      const at = same(into[k], was) && !used.has(k) ? k : into.findIndex((h, n) => same(h, was) && !used.has(n));
      if (at < 0 && !few) return null;
      if (at < 0) { missed = true; continue; }
      used.add(at);
      slides[at] = edits[k];
    }
    return { slides, missed };
  };
  let restyled = false; // their version has other styles or scripts, which only a reload brings. The app reloads by itself
  const join = (text, tag) => {
    if (!source) return false;
    const mine = slidesNow().map(htmlOf);
    commit(snapshot(mine)); // what is being typed right now
    const look = last.match(LOOK)?.[0] ?? '', theirs = slidesIn(text), both = blend(filed, mine, theirs.html);
    if (!both) return false;
    const newLook = look === (inFile.match(LOOK)?.[0] ?? '') ? theirs.snapshot.match(LOOK)?.[0] ?? '' : look;
    const was = source.head + source.tail, at = slidesNow()[cur()];
    readSource(text, true);
    restyled ||= was !== source.head + source.tail;
    load(newLook + both.slides.join('\n'), cur(), mine);
    if (!at.isConnected) select([]);
    last = snapshot();
    past.length = future.length = 0; // a step back would take their change out too
    steps();
    known = tag;
    dateDraft(); // first: a page that loads now must not take the draft for one of an unknown version
    try { localStorage.setItem(KEY, last); } catch {}
    onCommit();
    if (both.missed) miss();
    return true;
  };
  // The app says that the assistant saved this deck. Its slides, words and styles come into this page as it is: nothing loads, nothing
  // flashes, and the person stays on their slide. false if only a new page can show it, because a script is part of what changed
  const PARTS = /(<meta name="deck-version" content=")[^"]*|(<title>)[^<]*|(id="tot">)\d+|(<html\b[^>]*?)(?:\s+data-(?:look="[^"]*"|uncounted(?:="")?))+/g, STYLE = /<style\b[^>]*>([\s\S]*?)<\/style>/g;
  const take = async () => {
    const res = await fetch(location.pathname, { cache: 'no-store' }), tag = res.headers.get('ETag'), text = await res.text();
    if (!res.ok || !source || conflict) return known;
    if (tag === known) return taken = true, known;
    const now = slidesIn(text), was = new Set(filed.map(unnumbered)), old = source.head + source.tail;
    if (!now.at.length) return known;
    const next = text.slice(0, now.at[0][0]) + text.slice(now.at.at(-1)[1]), bare = s => s.replace(PARTS, '$1$2$3$4').replace(STYLE, '').replace(/\s+/g, '');
    if (bare(old) !== bare(next) || now.html.some(h => /<script\b/.test(h) && !was.has(unnumbered(h)))) return known;
    const styles = s => [...s.matchAll(STYLE)].map(m => m[1]), before = styles(old), after = styles(next);
    const own = before.map(css => [...document.querySelectorAll('style')].find(s => s.textContent === css));
    if (own.includes(undefined) || !own.length && after.length) return known;
    const slide = slidesNow()[cur()];
    if (!join(text, tag)) return known;
    after.forEach((css, k) => { if (own[k]) { if (css !== before[k]) own[k].textContent = css; } else { const s = Object.assign(document.createElement('style'), { textContent: css }); own.at(-1).after(s); own.push(s); } });
    own.slice(after.length).forEach(s => s.remove());
    restyled = false;
    document.title = new DOMParser().parseFromString(text, 'text/html').title;
    if (slide.isConnected && slidesNow().indexOf(slide) !== cur()) go(slidesNow().indexOf(slide)); // slides may have come in before it
    else extra?.send();
    if (last !== inFile) onPersist(); // what the person changed meanwhile goes into the new file
    taken = true;
    return tag;
  };
  let taken = false;
  window.takeNew = async () => { // in line with the saves: each needs the version the one before it left
    if (!served || !window.settle) return false;
    await window.settle();
    taken = false;
    await (opened = opened.then(v => take().then(t => t ?? v, () => v)));
    return taken;
  };
  const deckText = () => {
    if (!source) return serialize();
    const now = slidesNow().map(htmlOf);
    const tail = now.length === source.count ? source.tail : source.tail.replace(/(id="tot">)\d+/, (_, id) => id + String(now.length).padStart(2, '0'));
    const look = document.documentElement.dataset.look;
    const head = source.head.replace(/<html\b[^>]*>/, tag => tag.replace(/\s+data-(look|uncounted)(="[^"]*")?/g, '').replace(/>$/, `${look ? ` data-look="${look}"` : ''}${'uncounted' in document.documentElement.dataset ? ' data-uncounted' : ''}>`));
    return head + now.map((h, k) => (k ? source.gaps[k - 1] ?? '\n\n' : '') + (source.slides.get(unnumbered(h)) ?? withNote(h)).replace(LABEL, (_, words) => words + h.match(LABEL)[2])).join('') + tail;
  };
  const fileName = decodeURIComponent(location.pathname.split('/').pop()) || 'deck.html';
  const toFile = window.parent === window ? `to ${fileName}` : ''; // the app speaks of mirages, not of files

  // ---------- single-file copy for presenting without the editor ----------
  const assetDataURL = blob => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  const fetchAsset = async url => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not load ${url}: ${response.status}`);
    return response;
  };
  // a file that cannot be loaded keeps its address and is named at the end, so one lost picture does not stop the export
  const embeddedURL = (ref, base, assets) => packedURL(ref, base, assets).catch(err => {
    console.warn('Left out of the export:', ref, err);
    let name = ref.split(/[?#]/)[0].split('/').pop() || ref;
    try { name = decodeURI(name); } catch {} // 100%.png
    assets.lost.add(name);
    return ref;
  });
  const packedURL = async (ref, base, assets) => {
    if (ref.startsWith('#') || ref.startsWith('data:')) return ref;
    const url = new URL(ref, base).href;
    if (!assets.has(url)) assets.set(url, (async () => {
      const response = await fetchAsset(url);
      const blob = new URL(url).pathname.endsWith('.css')
        ? new Blob([await inlineCSS(await response.text(), url, assets)], { type: 'text/css' })
        : await response.blob();
      return assetDataURL(blob);
    })());
    return assets.get(url);
  };
  const inlineCSS = async (css, base, assets) => {
    // fonts this deck does not use stay out of the file
    const used = new Set([...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/['"]/g, '')));
    css = css.replace(/@font-face\s*{[^}]*?font-family:\s*['"]?([^'";]+)['"]?;[^}]*}/g, (face, family) => used.has(family) ? face : '');
    const pattern = /url\(\s*(['"]?)(.*?)\1\s*\)/gi;
    const urls = await Promise.all([...css.matchAll(pattern)].map(async match => {
      const ref = match[2].trim(), url = await embeddedURL(ref, base, assets);
      return url === ref ? match[0] : `url("${url}")`; // one that stays keeps its quotes: a drawing inside it has its own
    }));
    let index = 0;
    return css.replace(pattern, () => urls[index++]);
  };
  const inlineStyles = async (doc, assets) => {
    for (const style of doc.querySelectorAll('style')) {
      style.textContent = await inlineCSS(style.textContent, document.baseURI, assets);
    }
    for (const node of doc.querySelectorAll('[style]')) {
      node.setAttribute('style', await inlineCSS(node.getAttribute('style'), document.baseURI, assets));
    }
    const links = [...doc.querySelectorAll('link[rel="stylesheet"]')], urlOf = link => new URL(link.getAttribute('href'), document.baseURI).href, linked = new Set(links.map(urlOf));
    for (const link of links) {
      const url = urlOf(link), css = await (await fetchAsset(url)).text();
      const style = doc.createElement('style');
      // the fonts are linked and imported: once is enough
      style.textContent = await inlineCSS(css.replace(/@import url\((['"])(.*?)\1\);/g, (all, _, ref) => linked.has(new URL(ref, url).href) ? '' : all), url, assets);
      link.replaceWith(style);
    }
  };
  const inlineScripts = async doc => {
    for (const script of doc.querySelectorAll('script[src]')) {
      const url = new URL(script.getAttribute('src'), document.baseURI);
      if (/\/(kit|theme)\.js$/.test(url.pathname)) { script.remove(); continue; }
      script.textContent = (await (await fetchAsset(url)).text()).replace(/<\/script/gi, '<\\/script');
      script.removeAttribute('src');
      script.removeAttribute('defer');
    }
  };
  const fullscreenKeys = e => {
    if (e.ctrlKey || e.metaKey || e.altKey || !['f', 'p'].includes(e.key.toLowerCase())) return;
    e.preventDefault();
    const request = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    request.catch(err => console.warn('Full screen unavailable:', err.message));
  };
  const portableHTML = async (lost = new Set()) => {
    const doc = new DOMParser().parseFromString(deckText(), 'text/html');
    doc.documentElement.dataset.theme = document.documentElement.dataset.theme; // export looks the way it does now
    const assets = Object.assign(new Map(), { lost });
    await document.fonts.ready;
    doc.querySelectorAll('aside.notes').forEach(n => n.remove()); // the file goes to the audience
    if (doc.querySelector('.stage > .slide:not([data-skip])')) doc.querySelectorAll('.stage > .slide[data-skip]').forEach(n => n.remove());
    doc.querySelectorAll('.stage > .slide[aria-label]').forEach((s, k) => s.setAttribute('aria-label', s.getAttribute('aria-label').replace(/^Slide \d+/, `Slide ${k + 1}`)));
    await inlineStyles(doc, assets);
    await inlineScripts(doc);
    const own = document.querySelector('#own-look'); // the copy has no theme.js to make it. First, so the mirage's own styles win as they do here
    if (own) doc.head.prepend(own.cloneNode(true));
    for (const [tag, name] of [['img, video, audio, source', 'src'], ['video', 'poster'], ['image', 'href']]) {
      for (const el of doc.querySelectorAll(tag)) if (el.hasAttribute(name)) el.setAttribute(name, await embeddedURL(el.getAttribute(name), document.baseURI, assets));
    }
    doc.querySelectorAll('img[srcset]').forEach(n => n.removeAttribute('srcset')); // the browser would prefer it to the packed picture
    const fullscreen = doc.createElement('script');
    fullscreen.textContent = `document.addEventListener('keydown', ${fullscreenKeys});`;
    doc.body.append(fullscreen);
    doc.querySelector('#cur').textContent = '01';
    doc.querySelector('#tot').textContent = String(doc.querySelectorAll('.stage > .slide').length).padStart(2, '0');
    return '<!doctype html>\n' + doc.documentElement.outerHTML;
  };
  const APP = ['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost']; // a website that puts this page in a frame gets nothing
  const askApp = message => new Promise(done => {
    const hear = e => {
      if (e.source !== window.parent || !APP.includes(e.origin)) return;
      if (e.data === 'send') window.parent.postMessage(message, '*'); // it is the app that asks
      if ('filed' in Object(e.data)) { removeEventListener('message', hear); done(e.data); }
    };
    addEventListener('message', hear);
    window.parent.postMessage({ page: true }, '*');
  });
  async function exportHTML() {
    const buttons = [...document.querySelectorAll('[data-act="export"]')];
    buttons.forEach(b => { b.disabled = true; b.setAttribute('aria-busy', 'true'); });
    const label = side.querySelector('[data-act="export"] span');
    label.textContent = 'Exporting…';
    stopTyping();
    toast('Preparing HTML…');
    try {
      // a browser opens its save window only right after the click, so it asks first. Where there is none, the file goes where downloads go
      const name = fileName.replace(/\.html$/i, '') + '-deck', inApp = window.parent !== window;
      const to = !inApp && window.showSaveFilePicker && await showSaveFilePicker({ suggestedName: name + '.html', types: [{ description: 'Web page', accept: { 'text/html': ['.html'] } }] });
      const lost = new Set(), html = await portableHTML(lost);
      if (inApp) {
        const { filed, wrong } = await askApp({ page: html, name });
        if (wrong) return toast(`Not saved. ${wrong}`, 7000);
        if (!filed) return body.querySelector('.kit-toast')?.remove(); // closed the save window
      } else if (to) {
        const out = await to.createWritable();
        await out.write(html);
        await out.close();
      } else {
        const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
        Object.assign(document.createElement('a'), { href: url, download: name + '.html' }).click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
      if (lost.size) toast(`HTML exported, but these files could not be loaded and are missing: ${[...lost].join(', ')}`, 9000);
      else toast('HTML exported. Send the file.');
    } catch (err) {
      if (err.name === 'AbortError') return body.querySelector('.kit-toast')?.remove(); // closed the save window
      console.error('HTML export failed:', err);
      toast(window.parent === window ? 'Export failed. Open the mirage through serve.py and try again.' : 'Export failed. Try again in a moment.');
    } finally {
      buttons.forEach(b => { b.disabled = false; b.removeAttribute('aria-busy'); });
      label.textContent = 'Export web page';
    }
  }

  // the linked file is remembered per deck (IndexedDB can store file handles; localStorage cannot)
  const handles = (mode, fn) => new Promise((resolve, reject) => {
    const open = indexedDB.open('deck-kit', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('handles');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('handles', mode);
      const req = fn(tx.objectStore('handles'));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
    };
  });
  let file = null, saveTimer = null, conflict = false, leaving = false;
  const status = side.querySelector('.kit-status');
  const saveLabel = side.querySelector('.kit-save span');
  const STATES = {
    local: [I.dot, 'Saved in this browser', 'Run serve.py to save straight into the file.'],
    saving: [I.spin, 'Saving…', ''],
    saved: [I.check, 'All changes saved', ''],
    paused: [I.dot, 'Auto-save paused', 'Click Save to file to resume.'],
    error: [I.warn, 'Could not save', ''],
    conflict: [I.warn, 'Changed outside this tab', 'Saving is off to protect that version. Reloading drops what you changed here since the last save.'],
  };
  const setSave = (state, note = '') => {
    const [ic, label, help] = STATES[state];
    status.dataset.state = state;
    status.innerHTML = `${icon(ic)}<span><b>${label}</b>${note || help ? `<small>${note || help}</small>` : ''}</span>`;
    saveLabel.textContent = conflict ? 'Reload mirage' : served || file ? 'Save now' : 'Save to file';
  };
  // opened through serve.py: the server writes this very file, no dialog needed
  const web = location.protocol.startsWith('http');
  const served = web && ['127.0.0.1', 'localhost'].includes(location.hostname);
  const forgetDraft = () => { try { for (const key of [KEY, BASE, SENT]) localStorage.removeItem(key); } catch {} };
  // which version of the file a draft was made from. An older draft must not replace what somebody wrote since
  const BASE = `${KEY}:of`;
  // what a page was still sending when it was left: that version of the file is this tab's own, and the draft already holds it
  const SENT = `${KEY}:sent`;
  let sending = null;
  const wasSent = slides => { try { return slides === localStorage.getItem(SENT); } catch { return false; } };
  let known = null, inFile = null, filed = []; // the slides in the file, at the version this tab knows
  // said now, and again by the page that the app loads in a moment
  const MISSED = 'The same slide was just changed by somebody else. Your last change to it was not kept.';
  const miss = () => { toast(MISSED, 7000); if (window.parent !== window) try { sessionStorage.setItem('bardi-missed', location.pathname); } catch {} };
  try { if (served && sessionStorage.getItem('bardi-missed') === location.pathname) { sessionStorage.removeItem('bardi-missed'); toast(MISSED, 7000); } } catch {}
  const dateDraft = () => { try { localStorage.setItem(BASE, known || ''); } catch {} };
  // the version of the file this tab has open; the server refuses a save made from any other
  let opened = served ? fetch(location.pathname).then(async res => {
    const text = await res.text();
    readSource(text);
    known = res.headers.get('ETag');
    // these slides are not the file's: a save landed while the page was loading. Load it again, once for each version, as a deck may
    // also build its slides itself. The mark is this window's own: the app has two pages of a deck open while it changes them
    const mark = location.pathname + known;
    if (!source && window.name === mark) sessionStorage.setItem('bardi-built', mark);
    else if (!source && sessionStorage.getItem('bardi-built') !== mark) {
      window.name = mark;
      known = 'older'; // what was changed here meanwhile is not from this version, and must not be written over it
      commit();
      dateDraft();
      // it is joined with the newer slides first, for the page that loads next. A draft from before this page has an unknown start
      const both = last !== orig && (!saved || saved === orig) && blend(slidesIn(orig).html, slidesNow().map(htmlOf), slidesIn(text).html);
      if (both && !both.missed) try {
        const looks = [orig, last, slidesIn(text).snapshot].map(s => s.match(LOOK)?.[0] ?? '');
        localStorage.setItem(KEY, (looks[1] === looks[0] ? looks[2] : looks[1]) + both.slides.join('\n'));
        localStorage.setItem(BASE, res.headers.get('ETag'));
      } catch {}
      location.reload();
      await new Promise(() => {}); // nothing is saved from here
    }
    return known;
  }).catch(() => null) : null;
  const put = async version => {
    if (conflict) return version;
    if (status.dataset.state !== 'error') setSave('saving'); // no blinking while it tries again
    const sent = last, body = deckText(), slides = slidesNow().map(htmlOf);
    sending = sent;
    try {
      const res = await fetch(location.pathname, { method: 'PUT', headers: { 'Content-Type': 'text/html', 'If-Match': version || '' }, body, keepalive: leaving && body.length < 20000 });
      sending = null; // not after an error: the file may have it all the same
      const newer = res.status === 412 && await fetch(location.pathname).then(async r => ({ text: await r.text(), tag: r.headers.get('ETag') })).catch(() => null);
      const now = newer && slidesIn(newer.text).snapshot === sent && newer.tag; // this very edit, saved while the page was loading
      if (newer && !now && wasSent(slidesIn(newer.text).snapshot)) return put(newer.tag);
      if (newer && !now && !leaving && join(newer.text, newer.tag)) return put(newer.tag);
      if (res.status === 412 && !now) {
        conflict = true;
        forgetDraft(); // or a reload would bring this tab's older copy back
        setSave('conflict');
        toast('This mirage was changed outside this tab. Saving is off here.');
        if (window.parent !== window) try { sessionStorage.setItem('bardi-missed', location.pathname); } catch {}
        return version;
      }
      if (res.status === 423) throw new Error('The mirage is open in another program or read-only');
      if (res.status === 507) throw new Error('Your disk is full. Make some room, and it saves by itself');
      if (!res.ok && !now) throw new Error(`${res.status} ${res.statusText}`);
      known = now || res.headers.get('ETag');
      inFile = sent;
      filed = slides;
      if (last === sent && !leaving) forgetDraft(); else dateDraft(); // the file has it now. The next page may have loaded before that, and needs the draft
      setSave('saved', toFile);
      if (parent !== window && !frameElement) parent.postMessage({ saved: location.pathname }, '*'); // the app: undoing an answer takes this too
      if (restyled && last === sent && !typing && window.parent === window) location.reload();
      return known;
    } catch (err) {
      setSave('error', err instanceof TypeError && window.parent !== window ? 'Trying again in a moment. Your changes are kept here until then.' : `${err.message}.${err instanceof TypeError ? ' Is serve.py still running?' : ''}`); // no answer at all is a TypeError
      if (!leaving && !saveTimer) saveTimer = setTimeout(write, 4000); // the file has to get it, also when nothing more is changed
      return version;
    }
  };
  const write = async () => {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (served) return opened = opened.then(put); // one at a time: each save needs the version the one before it made
    if (!file) return setSave('local');
    try {
      if (await file.queryPermission({ mode: 'readwrite' }) !== 'granted'
        && await file.requestPermission({ mode: 'readwrite' }) !== 'granted') return setSave('paused');
      setSave('saving');
      const w = await file.createWritable();
      await w.write(deckText());
      await w.close();
      setSave('saved', `to ${file.name}`);
    } catch (err) {
      // no user gesture to grant permission yet: wait for the next click on Save
      if (err.name === 'SecurityError' || err.name === 'NotAllowedError') setSave('paused');
      else setSave('error', err.message);
    }
  };
  onPersist = () => {
    if (conflict) return forgetDraft();
    if (!served && !file) return setSave('local');
    if (served) dateDraft();
    setSave('saving');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(write, 800);
  };
  // Save button: link a file the first time, then save straight into it
  async function save() {
    if (conflict) return location.reload();
    stopTyping();
    commit(); // a note still being typed
    if (!served && !file) {
      if (!window.showSaveFilePicker) {
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([deckText()], { type: 'text/html' })), download: fileName });
        a.click();
        return toast('Downloaded. Replace the original file with it.');
      }
      try {
        file = await showSaveFilePicker({ suggestedName: fileName, types: [{ description: 'Mirage', accept: { 'text/html': ['.html'] } }] });
      } catch (err) {
        if (err.name !== 'AbortError') setSave('error', err.message);
        return;
      }
      try { await handles('readwrite', st => st.put(file, location.pathname)); } catch {}
      toast(`Auto-save is on: changes go straight into ${file.name}`);
    }
    await write();
  }
  if (served) {
    // edits made earlier that only reached the browser get written now
    setSave('saved', toFile);
    if (last !== orig) {
      let base = null;
      try { base = localStorage.getItem(BASE); } catch {}
      opened.then(version => {
        if (last === inFile) return forgetDraft(); // saved after this page was loaded
        if (!base || !version || base === version || wasSent(inFile)) return write();
        load(orig, cur());
        last = orig;
        past.length = 0;
        forgetDraft();
        onCommit();
        toast('This mirage was changed since you left it. A last edit that was never saved is not in it.', 7000);
      });
    }
    // leaving right after an edit: do not wait for the timer
    addEventListener('pagehide', () => { leaving = true; stopTyping(); commit(); if (sending) try { localStorage.setItem(SENT, sending); } catch {} if (saveTimer) write(); });
    addEventListener('pageshow', () => { leaving = false; });
    window.settle = () => { stopTyping(); commit(); return saveTimer ? write() : opened; }; // before the app loads this deck again (theme.js)
  } else {
    setSave('local');
    handles('readonly', st => st.get(location.pathname))
      .then(h => { if (h) { file = h; setSave(last === orig ? 'saved' : 'paused', last === orig ? `to ${h.name}` : ''); } })
      .catch(() => {});
  }

  // ---------- presenting tools: present.js loads the first time one is needed ----------
  const TOOLS = { l: ['laser', 'Laser pointer'], h: ['spot', 'Spotlight. Scroll to resize'], i: ['pen', 'Pen'], b: ['black'], '.': ['black'] };
  let id = Math.random().toString(36).slice(2, 8); // names this tab to its presenter window, across reloads
  try { id = sessionStorage.getItem('bardi-tab') || id; sessionStorage.setItem('bardi-tab', id); sessionStorage.setItem('bardi-left', location.href.split('#')[0]); } catch {} // the second for the menu (index.html)
  let dirty = false;
  const state = () => ({ i: cur(), html: (dirty ||= last !== orig) ? last : null });
  let loading = null;
  const withExtra = fn => (loading ||= import('./present.js').then(m => (extra = m.setup({ id, state, go, presenting: () => mode === 'present' }))))
    .then(fn)
    .catch(err => {
      loading = null;
      console.error('Presenting tools failed:', err);
      toast('That needs the mirage to be opened through serve.py.', 5000);
    });
  function openPresenter() {
    withExtra(x => {
      // a new window ends full screen, and with it presenting
      if (document.fullscreenElement) document.addEventListener('fullscreenchange', () => setTimeout(toast, 0, 'The presenter view is open. Click Present to go on.', 7000), { once: true, signal: AbortSignal.timeout(3000) });
      if (!x.open()) toast('Pop-up blocked. Allow pop-ups for this page, then press S again.', 7000);
    });
  }
  function useTool(name, label) {
    withExtra(x => { if (mode === 'present' && x.toggle(name) && label) toast(`${label}. Esc to stop.`); });
  }
  // a presenter window that is already open finds this tab again after a reload
  const greet = ({ data, source }) => {
    if (data?.type === 'hello' && !loading && (!data.to || data.to === id)) withExtra(x => x.send(source));
  };
  if (web) {
    new BroadcastChannel('bardi:' + location.pathname).addEventListener('message', greet);
    addEventListener('message', e => { if (e.origin === location.origin) greet(e); });
  }

  // the desktop app asks for the single-file copy when a deck is shared. A website that puts this page in a frame gets no answer
  addEventListener('message', async e => {
    if (e.data !== 'portable' || !APP.includes(e.origin)) return;
    stopTyping();
    const portable = decodeURIComponent(location.pathname);
    try { e.source.postMessage({ portable, title: document.title, source: deckText(), html: await portableHTML(), colours: iconColours() }, '*'); }
    catch (err) { e.source.postMessage({ portable, why: `The mirage could not be prepared. ${err.message}` }, '*'); }
  });

  addEventListener('pointermove', wake);
  bar.addEventListener('focusin', wake); // the Tab key finds it as the mouse does
  const online = web && !served; // on a website people come to watch, not to edit
  setMode(document.fullscreenElement || online ? 'present' : 'edit');
  if (online) toast(matchMedia('(pointer: coarse)').matches ? innerHeight > innerWidth ? 'Tap or swipe. Turn sideways for a bigger picture.' : 'Tap or swipe for the next slide.' : 'Press → for the next slide, E to edit, F for full screen.', 6000);
})();
