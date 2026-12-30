// The deck store: look through decks other people made, add one to your own, or offer one of yours.
import { arrange, pictures, scripts, toText, withoutNotes } from './bundle.js';
import { pack, unpack } from './pack.js';
import { sand } from './sand.js';
import { listMissing } from './sync.js';

const LIST = 'decks/list.js', text = new TextDecoder(), COVER = `<script>if(location.hash==='#cover')document.documentElement.classList.add('kit-embed')</script>`;
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function startStore({ account, make, root, dot, copy, invoke, play, opened, reference, own }) {
  const desert = sand(root.previousElementSibling, root);
  let decks = null, mine = null, owner = null, failed = '', chosen = null, find = '', busy = '';
  const p = (textContent, className = '') => make('p', { textContent, className });
  const button = (textContent, onclick, className = '') => make('button', { textContent, onclick, className, disabled: !!busy });
  const plain = why => why instanceof TypeError ? 'The store cannot be reached. Check your connection.' : why?.message || String(why);
  const problem = message => { const line = p(message, 'error'); line.setAttribute('role', 'alert'); return line; };
  const post = (path, body) => account.api(path, { method: 'POST', ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  const read = async path => new Uint8Array(await invoke('read_file', { path }));
  const write = (path, bytes) => invoke('write_file', bytes, { headers: { path: encodeURIComponent(path) } });

  const loadMine = async fresh => {
    const user = account.user();
    if (!user) { mine = owner = null; }
    else if (fresh || !mine || owner !== user.id) { mine = await (await account.api('/store/mine')).json(); owner = user.id; }
    dot.hidden = !mine?.waiting.length; // something for the keeper to look at
  };
  const withdraw = async path => {
    await post(`/store/withdraw?path=${encodeURIComponent(path)}`);
    mine = null;
  };
  const load = async () => {
    const said = () => JSON.stringify([decks, mine, failed]), before = said();
    failed = '';
    try { [decks] = await Promise.all([account.open('/store').then(r => r.json()), loadMine(true).catch(() => {})]); }
    catch (why) { failed = plain(why); }
    if (decks && said() === before) return; // nothing new, so nothing on the page moves
    stale = true;
    draw();
  };

  // ---------- pictures of decks: the real first slide, standing still, and only while it is on screen ----------
  const frame = (src, title, still) => {
    const el = make('iframe', { src, title, tabIndex: still ? -1 : 0 });
    el.addEventListener('load', () => el.classList.add('loaded')); // an empty frame is white
    el.setAttribute('sandbox', 'allow-scripts');
    if (still) el.setAttribute('aria-hidden', 'true');
    return el;
  };
  const near = new IntersectionObserver(seen => seen.forEach(({ target, isIntersecting }) => { if (isIntersecting !== !!target.firstChild) target.replaceChildren(...(isIntersecting ? [frame(target.src, '', true)] : [])); }), { root, rootMargin: '300px' });
  const by = deck => `\u2068${deck.author}\u2069`; // marks that keep an Arabic name from pulling the numbers beside it along
  const card = deck => {
    const cover = make('div', { className: 'cover' });
    cover.src = `${deck.view}/deck#cover`;
    near.observe(cover);
    return make('li', {}, make('button', { className: 'card', onclick: () => { play('tap'); choose(deck, cover); } }, cover, make('b', { textContent: deck.title, dir: 'auto' }), make('span', { textContent: `${by(deck)} · ${count(deck.slides, 'slide').replace(' ', '\u00a0')}${deck.update ? ' · new version' : ''}` })));
  };

  // ---------- from the list to a deck and back: its picture grows into the stage ----------
  let list = [], at = 0, from = null, stale = false; // the list waits, hidden, so its pictures need not load again
  const swap = (change, before, after) => {
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return change();
    const name = (el, word) => { if (el) el.style.viewTransitionName = word; };
    document.documentElement.classList.toggle('homeward', !!chosen);
    name(before(), 'cover');
    const move = document.startViewTransition(() => { name(before(), ''); change(); name(after(), 'cover'); });
    move.ready.catch(() => {}); // a quick second click ends the first move early
    move.finished.then(() => name(after(), ''));
  };
  const stage = () => root.querySelector('.stage');
  const choose = (deck, cover) => swap(() => {
    near.disconnect();
    grid.classList.remove('fresh');
    [list, at, from, stale] = [[...root.children], root.scrollTop, cover, false];
    list.forEach(el => { el.hidden = true; });
    chosen = deck;
    failed = '';
    draw();
    root.scrollTop = 0;
  }, () => cover, stage);
  const back = () => swap(() => {
    chosen = null;
    failed = '';
    if (stale || !list.length) return draw();
    root.classList.remove('one');
    [...root.children].forEach(el => { if (!list.includes(el)) el.remove(); });
    list.forEach(el => { el.hidden = false; });
    root.scrollTop = at;
    root.querySelectorAll('.cover').forEach(el => near.observe(el));
    from.parentNode.focus({ preventScroll: true });
  }, stage, () => from?.isConnected ? from : null);

  // ---------- one deck ----------
  const act = (word, work) => async () => {
    busy = word;
    failed = '';
    draw();
    try { await work(); } catch (why) { failed = plain(why); play('fail'); }
    busy = '';
    draw();
  };
  const fetchSource = async (path, init) => JSON.parse(text.decode(await unpack('deck.html', new Uint8Array(await (await path(init)).arrayBuffer()))));
  const add = (deck, after) => act('Adding it to your mirages', async () => {
    const source = await fetchSource(() => account.open(`/store/source?id=${encodeURIComponent(deck.id)}`));
    const { path, files } = await arrange(source, deck.title, new Set(await invoke('taken_names')), read);
    for (const file of files) await write(file.path, file.bytes);
    await write(LIST, new TextEncoder().encode(listMissing(text.decode(await read(LIST)), [{ path, title: deck.title, about: deck.about, slides: deck.slides, date: new Date().toISOString().slice(0, 10) }])));
    play('done');
    chosen = null;
    after(path);
  });
  const judge = (deck, approve, why) => act(approve ? 'Approving' : 'Sending your answer', async () => {
    await post('/store/decide', { object: deck.object, approve, why: why?.value });
    chosen = mine = null;
    await load();
  });
  // the file may be gone from this computer, and with it the Share panel that can do this
  const leaving = (path, words = 'Take it out of the store', yes = 'Take it out', what = 'Nobody can find or download it after that. Copies people already have stay.') => {
    const box = make('div', { className: 'leave' }), first = make('button', { className: 'link', textContent: words, onclick: () => {
      const no = button('Keep it', () => { box.replaceChildren(first); first.focus(); }, 'again');
      box.replaceChildren(p(what), make('div', { className: 'row' }, button(yes, act('Taking it out', async () => { await withdraw(path); chosen = null; await load(); }), 'again'), no));
      no.focus();
    } });
    box.append(first);
    return box;
  };
  const keeping = deck => {
    const wait = mine.waiting.some(d => d.object === deck.object), why = make('input', { placeholder: 'Reason. The author reads this.', ariaLabel: 'Reason', maxLength: 300 });
    const code = make('div', { className: 'code-list' }, p('Reading the code', 'wait'));
    if (wait) fetchSource(() => post('/store/read', { object: deck.object })).then(source => {
      const found = scripts(source.html), odd = Object.keys(source.images).filter(k => !pictures(source.html).includes(k));
      code.replaceChildren(p(found.length ? `The download has ${count(found.length, 'piece')} of code. The preview cannot show you a trick hidden here, so read it.` : 'The download has no code of its own.'), ...(odd.length ? [p(`Files it never uses: ${odd.join(', ')}`)] : []),
        ...found.map(s => make('pre', { textContent: s, tabIndex: 0 })));
    }, error => code.replaceChildren(problem(plain(error))));
    return make('div', { className: 'keeper' }, make('h3', { textContent: wait ? 'Waiting for your approval' : 'You keep this store' }), ...(wait ? [code] : []), why,
      make('div', { className: 'row' }, ...(wait ? [button('Approve', judge(deck, true), 'main')] : []), button(wait ? 'Decline' : 'Take it down', () => judge(deck, false, why)(), 'again')));
  };
  const page = deck => {
    const stage = make('div', { className: 'stage' }, frame(`${deck.view}/deck`, deck.title)), waits = mine?.waiting.some(d => d.object === deck.object), own = mine?.own.find(d => d.id === deck.id);
    stage.firstChild.onload = e => e.target.focus({ preventScroll: true });
    return [button('← All mirages', back, 'back'), stage,
      make('div', { className: 'facts' },
        make('div', {}, make('h2', { textContent: deck.title, dir: 'auto' }), p(`By ${by(deck)} · ${count(deck.slides, 'slide')}${deck.downloads ? ` · ${count(deck.downloads, 'download')}` : ''}`), ...(deck.about ? [make('p', { textContent: deck.about, className: 'about', dir: 'auto' })] : [])),
        make('div', { className: 'get' }, ...(busy ? [p(busy, 'wait')] : waits ? [] : [button('Add to my mirages', add(deck, opened), 'main'), button('Use as a reference', add(deck, reference), 'again'), p('Free to use and change. You do not have to credit anyone.')]),
          ...(failed ? [problem(failed)] : []),
          ...(waits || busy ? [] : own ? [leaving(own.path)] : [make('button', { className: 'link', textContent: 'Report this mirage', onclick: () => invoke('open_page', { url: `https://github.com/AGhaith/bardi/issues/new?title=${encodeURIComponent(`Report a store deck: ${deck.id}`)}&body=${encodeURIComponent('What is wrong with it? This page is public, so do not include anything private.')}` }) })]))),
      ...(mine?.keeper && !busy ? [keeping(deck)] : [])];
  };

  // Your decks that nobody can see yet. The Share panel says the same, but it needs the deck's file, which may be gone.
  const unseen = () => {
    const own = mine?.own.filter(d => !d.live && !mine.waiting.some(w => w.id === d.id)) || []; // the keeper's own are in the list to approve
    return own.length ? [make('h3', { textContent: 'Yours, not in the store yet' }), busy ? p(busy, 'wait') : make('ul', { className: 'unseen' }, ...own.map(d => make('li', {},
      make('div', {}, make('b', { textContent: d.title || d.path.slice(6, -5), dir: 'auto' }), p(d.declined ? `Not accepted: ${d.declined}` : 'Waiting for approval')),
      leaving(d.path, d.declined ? 'Take it off this list' : 'Withdraw it', d.declined ? 'Take it off' : 'Withdraw', 'To offer it again, open the mirage and press Share.'))))] : [];
  };

  // ---------- all decks ----------
  const grid = make('ul', { className: 'grid' });
  const sift = () => { // cards that do not match are hidden, so the others keep their pictures
    const simple = s => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase(); // as in the deck menu (index.html)
    const words = simple(find).split(/\s+/).filter(Boolean);
    decks.forEach((d, k) => { grid.children[k].hidden = !words.every(w => simple(`${d.title} ${d.about} ${d.author}`).includes(w)); });
    grid.querySelector('.none:not(.first)')?.remove();
    if (decks.length && [...grid.children].every(el => el.hidden)) grid.append(make('li', { className: 'none' }, p(`No mirage matches “${find}”.`)));
  };
  const fill = () => {
    grid.replaceChildren(...(decks.length ? decks.map((d, k) => { const el = card(d); el.style.setProperty('--k', Math.min(k, 12)); return el; }) : [make('li', { className: 'none first' },
      make('h2', { textContent: 'Be the first' }), p('Open one of your mirages, press Share, and put it in the store for others to use.'), make('button', { className: 'main', textContent: 'Choose a mirage', onclick: () => { play('tap'); own(); } }))]));
    sift();
  };
  function draw() {
    if (root.hidden) return;
    near.disconnect();
    root.classList.toggle('one', !!chosen);
    if (chosen) { [...root.children].forEach(el => { if (!list.includes(el)) el.remove(); }); return root.append(...page(chosen)); }
    list = [];
    grid.hidden = false;
    const head = make('div', { className: 'top' }, make('div', {}, make('h1', { textContent: 'Mirage store' }), p('Mirages other people made. Add one to yours, or use it as a reference.')));
    if (failed) return root.replaceChildren(head, problem(failed), button('Try again', load, 'again'));
    if (!decks) return root.replaceChildren(head, p('Loading the store', 'wait'));
    const search = make('input', { type: 'search', placeholder: 'Search', ariaLabel: 'Search the store', value: find, oninput: e => { find = e.target.value; grid.classList.remove('fresh'); sift(); } });
    if (decks.length) head.append(search);
    grid.classList.add('fresh');
    fill();
    const above = [...(mine?.waiting.length ? [make('h3', { textContent: 'Waiting for your approval' }), make('ul', { className: 'grid' }, ...mine.waiting.map(card))] : []), ...unseen()];
    root.replaceChildren(head, ...above, ...(above.length ? [make('h3', { textContent: 'In the store' })] : []), grid);
  }

  // ---------- offering a deck, shown at the end of the Share panel ----------
  const offer = path => {
    const box = make('div', { className: 'offer' });
    let word = '', wrong = '', form = null;
    const run = (what, work) => async () => {
      word = what;
      wrong = '';
      render();
      try { await work(); mine = null; await loadMine(); form = null; } catch (why) { wrong = plain(why); }
      word = '';
      render();
    };
    const send = fields => run('Preparing your mirage', async () => {
      const { html } = await copy(path), source = withoutNotes(text.decode(await read(path))), images = {}, here = new Set((await invoke('list_files')).map(f => f.path));
      for (const picture of pictures(source.html)) if (here.has(picture)) images[picture] = toText(await read(picture));
      const zip = value => pack('deck.html', new TextEncoder().encode(value));
      const view = await zip(html.replace('<head>', '<head>' + COVER)), whole = await zip(JSON.stringify({ html: source.html, images }));
      const body = new Uint8Array(view.length + whole.length);
      body.set(view);
      body.set(whole, view.length);
      if (body.length > 20 * 1024 * 1024) throw new Error('This mirage is larger than 20 MB. Use smaller pictures or shorter videos, then try again.');
      const about = { title: fields.title.value, about: fields.about.value, author: fields.author.value, slides: source.slides };
      localStorage.setItem('author', about.author);
      await account.api(`/store?path=${encodeURIComponent(path)}`, { method: 'PUT', body, headers: { 'X-Split': String(view.length), 'X-About': encodeURIComponent(JSON.stringify(about)) } });
      play('done');
    });
    const ask = async () => {
      const now = mine?.own.find(d => d.path === path), label = (name, el) => make('label', {}, name, el);
      const fields = {
        title: make('input', { required: true, maxLength: 80, value: now?.title || new DOMParser().parseFromString(text.decode(await read(path)), 'text/html').title }),
        about: make('textarea', { rows: 3, maxLength: 240, value: now?.about || '', placeholder: 'What it is about, or what is worth copying' }),
        author: make('input', { required: true, maxLength: 40, value: now?.author || localStorage.getItem('author') || '' }),
      };
      form = make('form', { onsubmit: e => { e.preventDefault(); send(fields)(); } }, label('Title', fields.title), label('About', fields.about), label('Your name, shown to everyone', fields.author),
        make('label', { className: 'agree' }, make('input', { type: 'checkbox', required: true }), make('span', { textContent: 'This mirage and its pictures and videos are mine to give. Anyone may use and change them, without crediting me. I cannot take that back for copies people already have.' })),
        make('div', { className: 'row' }, make('button', { className: 'main', textContent: 'Send for approval' }), make('button', { type: 'button', textContent: 'Cancel', onclick: () => { form = null; wrong = ''; render(); } })));
      render();
      fields.title.focus();
    };
    const render = () => {
      const now = mine?.own.find(d => d.path === path), out = make('button', { className: 'link', textContent: now?.live ? 'Take it out of the store' : 'Withdraw it', onclick: run('Taking it out', () => withdraw(path)) });
      const go = name => make('button', { className: 'again', textContent: name, onclick: () => ask().catch(why => { wrong = plain(why); render(); }) });
      box.replaceChildren(make('h3', { textContent: 'Mirage store' }), ...(word ? [p(word, 'wait')] : form ? [form] : [
        ...(now?.declined ? [p(`${now.live ? 'The new version was' : 'It was'} not accepted: ${now.declined}`)] : []),
        ...(now?.waiting ? [p(now.live ? 'Your new version is waiting for approval. People see the old one until then.' : 'Waiting for approval. Nobody else sees it yet.'), out]
          : now?.live ? [p('Everyone can find this mirage in the store.'), go('Send a new version'), out]
          : [...(now?.declined ? [] : [p('Let everyone browse, download and reuse this mirage.')]), go(now ? 'Send it again' : 'Put it in the store'), ...(now ? [out] : [])]),
      ]), ...(wrong ? [problem(wrong)] : []));
    };
    // an answer can arrive while the app is open, so this runs each time the panel is shown; a form being filled in stays as it is
    box.refresh = () => loadMine(true).then(() => { if (!form && !word) render(); }, why => { if (!form && !word) { wrong = plain(why); render(); } });
    render();
    box.refresh();
    return box;
  };

  loadMine().catch(() => {});
  return {
    offer,
    /** Whether a deck is in the store, or waiting to be. */
    async offered(path) { await loadMine(); return !!mine?.own.some(d => d.path === path && (d.live || d.waiting)); },
    withdraw,
    show() { root.hidden = false; desert(true); chosen = null; list = []; draw(); load(); },
    hide() { root.hidden = true; desert(false); near.disconnect(); setTimeout(() => { if (root.hidden) { list = []; root.replaceChildren(); } }, 300); },
    get open() { return !root.hidden; },
    /** One step back, if there is one inside the store; also true while it is working. */
    back() { const inside = !!(chosen || busy); if (chosen && !busy) back(); return inside; },
  };
}
