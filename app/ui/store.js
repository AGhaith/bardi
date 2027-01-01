// The store: look through mirages, dunes and looks other people made, add them to your own, or offer yours.
import { arrange, heaps, pictures, scripts, toText, forOthers } from './bundle.js';
import { pack, unpack } from './pack.js';
import { aboutIn, duneIn, titleIn } from './list.js';
import { sand } from './sand.js';
import { listMissing } from './sync.js';
import { decode, same } from './looks.js';
import { segment, swatch, tryOn } from './lookmaker.js';

const LIST = 'decks/list.js', text = new TextDecoder(), COVER = `<script>if(location.hash==='#cover')document.documentElement.classList.add('kit-embed')</script>`;
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** `render` makes the page of a mirage, `server` is the address of the engine, `looks` are the person's own (manage.js). */
export function startStore({ edited, account, make, root, dot, copy, invoke, play, opened, reference, own, render: pageOf, server, looks, toLooks, signIn }) {
  const desert = sand(root.previousElementSibling, root);
  let decks = null, mine = null, owner = null, failed = '', chosen = null, find = '', only = 'all', busy = '', worn = [];
  const p = (textContent, className = '') => make('p', { textContent, className });
  const button = (textContent, onclick, className = '') => make('button', { textContent, onclick, className, disabled: !!busy });
  const plain = why => why instanceof TypeError ? 'The store cannot be reached. Check your connection.' : why?.message || String(why);
  const problem = message => { const line = p(message, 'error'); line.setAttribute('role', 'alert'); return line; };
  const post = (path, body) => account.api(path, { method: 'POST', ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  const all = n => count(n, 'mirage');
  const read = async path => new Uint8Array(await invoke('read_file', { path }));
  const write = (path, bytes) => invoke('write_file', bytes, { headers: { path: encodeURIComponent(path) } });

  const loadMine = async fresh => {
    const user = account.user();
    if (!user) { mine = owner = null; }
    else if (fresh || !mine || owner !== user.id) { 
      const { looks, ...said } = await (await account.api('/store/mine')).json();
      mine = { ...said, own: [...said.own, ...(looks?.own || [])], waiting: [...said.waiting, ...(looks?.waiting || [])] };
      owner = user.id;
    }
    dot.hidden = !mine?.waiting.length && !mine?.reports?.length; // something for the keeper to look at
  };
  const withdraw = async path => {
    await post(`/store/withdraw?path=${encodeURIComponent(path)}`);
    mine = null;
  };
  const load = async () => {
    const said = () => JSON.stringify([decks, mine, failed]), before = said();
    failed = '';
    const get = path => account.open(path).then(r => r.json());
    try {
      const [mirages, others] = await Promise.all([get('/store'), get('/store/looks').catch(why => { if (why.status === 404) return []; throw why; }), loadMine(true).catch(() => {}), looks.all().then(all => { worn = all; }, () => {})]);
      decks = [...mirages, ...others].sort((a, b) => b.at.localeCompare(a.at));
    }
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
  const picture = (deck, className = 'cover') => {
    const cover = make('div', { className });
    cover.src = `${deck.view}/deck#cover`;
    near.observe(cover);
    return cover;
  };
  const dressed = look => { const cover = make('div', { className: 'cover wearing' }, swatch({ make, look })); cover.look = look; return cover; };
  new MutationObserver(() => root.querySelectorAll('.wearing').forEach(c => c.replaceChildren(swatch({ make, look: c.look })))).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  const card = deck => {
    const cover = deck.look ? dressed(deck.look) : deck.decks ? make('div', { className: 'cover many' }, ...[0, 1, 2, 3].map(k => deck.decks[k] ? picture(deck.decks[k], 'part') : make('i'))) : picture(deck);
    return make('li', {}, make('button', { className: 'card', onclick: () => { play('tap'); choose(deck, cover); } }, cover, make('b', { textContent: deck.title, dir: 'auto' }), make('span', { textContent: `${by(deck)} · ${(deck.reports ? count(deck.reports.length, 'report') : deck.look ? 'look' : deck.decks ? all(deck.decks.length) : count(deck.slides, 'slide')).replace(' ', '\u00a0')}${deck.update ? ' · new version' : ''}` })));
  };

  // ---------- from the list to a deck and back: its picture grows into the stage ----------
  let under = [], stale = false; // the pages below this one wait, hidden, so their pictures need not load again: { list, at, from, was }
  const swap = (change, before, after, home) => {
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return change();
    const name = (el, word) => { if (el) el.style.viewTransitionName = word; };
    document.documentElement.classList.toggle('homeward', !!home);
    name(before(), 'cover');
    const move = document.startViewTransition(() => { name(before(), ''); change(); name(after(), 'cover'); });
    move.ready.catch(() => {}); // a quick second click ends the first move early
    move.finished.then(() => name(after(), ''));
  };
  const stage = () => root.querySelector('.stage');
  const single = at => !!at && !at.decks && !at.offer && !at.gift && !at.desk;
  const choose = (deck, cover) => swap(() => {
    near.disconnect();
    grid.classList.remove('fresh');
    if (!under.length) stale = false;
    const list = [...root.children].filter(el => !el.hidden);
    under.push({ list, at: root.scrollTop, from: cover, was: chosen });
    list.forEach(el => { el.hidden = true; });
    chosen = deck;
    failed = '';
    draw();
    root.scrollTop = 0;
  }, () => single(deck) ? cover : null, stage);
  const keep = () => [...root.children].forEach(el => { if (!under.some(u => u.list.includes(el))) el.remove(); });
  const back = () => {
    const last = under.at(-1);
    swap(() => {
      under.pop();
      failed = '';
      chosen = last?.was || null;
      if (stale || !last) { // something changed since: the dune as it is now, or the list
        if (chosen?.decks) chosen = heaps([...(mine?.waiting || []), ...(decks || [])]).find(d => d.id === chosen.id) || null;
        return draw();
      }
      keep();
      root.classList.toggle('one', single(chosen));
      last.list.forEach(el => { el.hidden = false; el.parentNode || root.append(el); });
      root.scrollTop = last.at;
      root.querySelectorAll(':scope > :not([hidden]) .cover:not(.many, .wearing), :scope > :not([hidden]) .part').forEach(el => near.observe(el));
      last.from?.parentNode?.focus({ preventScroll: true });
    }, stage, () => last?.from?.isConnected && !last.from.classList.contains('many') ? last.from : null, true);
  };

  // after the keeper decided: the page with what is left, or the store
  const onwards = () => {
    let to = null;
    while (under.length && !to?.desk) to = under.pop().was;
    chosen = to;
    mine = null;
    return load();
  };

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
  const say = word => { busy = word; const line = root.querySelector(':scope > :not([hidden]) .get .wait'); if (line) line.textContent = word; };
  // everything is here before the first file is written, so a connection that breaks leaves nothing half done
  const add = (deck, after) => act(deck.decks ? 'Getting the dune' : 'Adding it to your mirages', async () => {
    const group = deck.decks || [deck], taken = new Set(await invoke('taken_names')), files = [], entries = [], got = new Map();
    const here = path => got.has(path) ? got.get(path) : read(path);
    const listed = text.decode(await read(LIST)), used = new Set((await invoke('list_files')).map(f => duneIn(listed, f.path)));
    let dune = deck.decks && deck.title;
    for (let n = 2; dune && used.has(dune); n++) dune = `${deck.title} ${n}`;
    for (const [k, one] of group.entries()) {
      if (deck.decks) say(`Getting ${k + 1} of ${group.length}: ${one.title}`);
      const source = await fetchSource(() => account.open(`/store/source?id=${encodeURIComponent(one.id)}`)), made = await arrange(source, one.title, taken, here);
      for (const f of made.files) { taken.add(f.path); got.set(f.path, f.bytes); }
      files.push(...made.files);
      entries.push({ path: made.path, title: one.title, about: one.about, slides: one.slides, date: new Date().toISOString().slice(0, 10), ...(dune && { dune }) });
    }
    for (const file of files) await write(file.path, file.bytes);
    edited(now => listMissing(now, entries));
    await write(LIST, new TextEncoder().encode(listMissing(text.decode(await read(LIST)), entries)));
    play('done');
    chosen = null;
    if (dune) own(dune); else after(entries[0].path);
  });
  const judge = (deck, approve, why) => act(approve ? 'Approving' : 'Sending your answer', async () => {
    for (const one of deck.decks || [deck]) await post('/store/decide', { object: one.object, approve, why: why?.value });
    await onwards();
  });
  // the file may be gone from this computer, and with it the Share panel that can do this
  const leaving = (paths, words = 'Take it out of the store', yes = 'Take it out', what = 'Nobody can find or download it after that. Copies people already have stay.') => {
    const box = make('div', { className: 'leave' }), first = make('button', { className: 'link', textContent: words, onclick: () => {
      const no = button('Keep it', () => { box.replaceChildren(first); first.focus(); }, 'again');
      box.replaceChildren(p(what), make('div', { className: 'row' }, button(yes, act('Taking it out', async () => { for (const path of [paths].flat()) await withdraw(path); chosen = null; await load(); }), 'again'), no));
      no.focus();
    } });
    box.append(first);
    return box;
  };
  const keeping = deck => {
    const group = deck.decks || [deck], wait = group.some(waits), why = make('input', { placeholder: 'Reason. The author reads this.', ariaLabel: 'Reason', maxLength: 300 });
    const reading = one => {
    const code = make('div', { className: 'code-list' }, p('Reading the code', 'wait'));
    fetchSource(() => post('/store/read', { object: one.object })).then(source => {
      const found = scripts(source.html), odd = Object.keys(source.images).filter(k => !pictures(source.html).includes(k));
      code.replaceChildren(...(deck.decks ? [make('b', { textContent: one.title, dir: 'auto' })] : []), p(found.length ? `The download has ${count(found.length, 'piece')} of code. The preview cannot show you a trick hidden here, so read it.` : 'The download has no code of its own.'), ...(odd.length ? [p(`Files it never uses: ${odd.join(', ')}`)] : []),
        ...found.map(s => make('pre', { textContent: s, tabIndex: 0 })));
    }, error => code.replaceChildren(problem(plain(error))));
    return code;
    };
    return make('div', { className: 'keeper' }, make('h3', { textContent: wait ? 'Waiting for your approval' : 'You keep this store' }), ...(wait && !deck.look ? group.map(reading) : []), why,
      make('div', { className: 'row' }, ...(wait ? [button(deck.decks ? `Approve all ${group.length}` : 'Approve', judge(deck, true), 'main')] : []), button(wait ? 'Decline' : 'Take it down', () => judge(deck, false, why)(), 'again')));
  };
  const settle = (deck, down, why) => act(down ? 'Taking it down' : 'Dismissing', async () => { await post('/store/settle', { id: deck.id, down, why: why.value }); await onwards(); });
  /** What the keeper reads about a mirage that was reported. */
  const reportPage = (deck, view) => {
    const point = (r, row) => { // on the slide itself
      view.contentWindow.postMessage({ marks: r.marks, go: r.marks[0]?.slide, locked: true }, '*');
      row.parentNode.querySelectorAll('li').forEach(li => li.classList.toggle('on', li === row));
    };
    const rows = deck.reports.map(r => {
      const row = make('li', {}, make('p', { textContent: r.why, dir: 'auto' }), ...(r.marks?.length ? [make('button', { className: 'link', textContent: `Show on slide ${[...new Set(r.marks.map(m => m.slide))].join(', ')}`, onclick: () => point(r, row) })] : []), make('time', { dateTime: r.at, textContent: new Date(r.at).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' }) }));
      return row;
    }), k = Math.max(0, deck.reports.findIndex(r => r.marks?.length));
    const ready = e => { if (!view.isConnected) return removeEventListener('message', ready); if (e.source === view.contentWindow) { removeEventListener('message', ready); point(deck.reports[k], rows[k]); } };
    addEventListener('message', ready);
    const why = make('input', { placeholder: 'Reason. The author reads this.', ariaLabel: 'Reason', maxLength: 300, hidden: deck.link }); // a link has no place to show one
    return [make('div', { className: 'keeper' }, make('h3', { textContent: count(deck.reports.length, 'report') }),
      make('ul', { className: 'said' }, ...rows),
      ...(busy ? [p(busy, 'wait')] : [why, make('div', { className: 'row' }, button('Take it down', () => settle(deck, true, why)(), 'main'), button('Dismiss', () => settle(deck, false, why)(), 'again'))]), ...(failed ? [problem(failed)] : []))];
  };
  /** A look has no page of its own to mark things on, so a few words are enough. */
  const reportingLook = deck => {
    const box = make('div', { className: 'leave' });
    const first = make('button', { className: 'link', textContent: 'Report this look', onclick: () => {
      play('tap');
      const why = make('textarea', { rows: 3, maxLength: 1000, required: true, placeholder: 'What is wrong with it?', ariaLabel: 'What is wrong with it?' }), wrong = make('div'), send = make('button', { className: 'again', textContent: 'Send' });
      box.replaceChildren(make('form', { onsubmit: async e => {
        e.preventDefault();
        send.disabled = true;
        wrong.replaceChildren();
        try {
          await account.open('/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ object: deck.object, why: why.value }) });
          play('done');
          const thanks = p('Thank you. Your report was sent.');
          thanks.setAttribute('role', 'status');
          box.replaceChildren(thanks);
        } catch (error) { send.disabled = false; wrong.replaceChildren(problem(plain(error))); play('fail'); }
      } }, why, wrong, make('div', { className: 'row' }, send, make('button', { type: 'button', className: 'again', textContent: 'Cancel', onclick: () => { box.replaceChildren(first); first.focus(); } }))));
      why.focus({ preventScroll: true });
      box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } });
    box.append(first);
    return box;
  };
  /** For everybody else: the keeper gets it, nobody has to sign in. The screen comes from the address that shows the mirage (service/report.js). */
  const reporting = deck => {
    const box = make('div', { className: 'leave' });
    const first = make('button', { className: 'link', textContent: 'Report this mirage', onclick: () => {
      const at = first.getBoundingClientRect(), screen = make('iframe', { src: `${deck.view}/report`, title: 'Report this mirage' }), pop = make('dialog', { className: 'report', ariaLabel: 'Report this mirage' });
      let sent = false;
      const hear = e => {
        if (e.source !== screen.contentWindow) return;
        if (e.data?.report === 'sent') { sent = true; play('done'); }
        if (e.data?.report === 'close') pop.close();
      };
      addEventListener('message', hear);
      screen.onload = () => screen.focus();
      pop.onclose = () => {
        removeEventListener('message', hear);
        pop.remove();
        if (!sent) return first.focus();
        const thanks = p('Thank you. Your report was sent.');
        thanks.setAttribute('role', 'status');
        box.replaceChildren(thanks);
      };
      // under the screen, so that there is a way out when it does not load
      pop.append(p('Opening', 'wait'), button('Close', () => pop.close(), 'again'), screen);
      document.documentElement.style.setProperty('--from', `${at.x + at.width / 2}px ${at.y + at.height / 2}px`);
      document.body.append(pop);
      play('tap');
      pop.showModal();
    } });
    box.append(first);
    return box;
  };
  const waits = deck => !!mine?.waiting.some(d => d.object === deck.object);
  const FREE = 'Free to use and change. You do not have to credit anyone.', loads = n => n ? ` · ${count(n, 'download')}` : '';
  // a dune: what is in it, to take all of it or to look at one
  const upward = () => { const up = under.at(-1)?.was; return button(`← ${up?.decks ? up.title : up?.desk ? DESKS[up.desk].title : 'Store'}`, back, 'back'); };
  const dunePage = dune => {
    const wait = dune.decks.some(waits), own = mine?.own.filter(d => dune.decks.some(o => o.id === d.id)) || [];
    return [upward(),
      make('div', { className: 'facts dune' },
        make('div', {}, make('h2', { textContent: dune.title, dir: 'auto' }), p(`A dune made by ${by(dune)} · ${all(dune.decks.length)}${loads(dune.downloads)}`), ...(dune.about ? [make('p', { textContent: dune.about, className: 'about', dir: 'auto' })] : [])),
        make('div', { className: 'get' }, ...(busy ? [p(busy, 'wait')] : wait ? [] : [button('Get the whole dune', add(dune), 'main'), p(FREE)]), ...(failed ? [problem(failed)] : []),
          ...(!wait && !busy && own.length ? [leaving(own.map(d => d.path), 'Take the dune out of the store')] : []))),
      make('ul', { className: 'grid' }, ...dune.decks.map(card)),
      ...(mine?.keeper && !busy ? [keeping(dune)] : [])];
  };
  const lookPage = deck => {
    if (!decode(deck.look)) return [upward(), problem('This look needs a newer Bardi.')];
    const wait = waits(deck), own = mine?.own.find(d => d.id === deck.id);
    const slides = tryOn({ make, play, home: server, title: `${deck.title} on real slides`, word: () => deck.look });
    const screen = slides.root.firstChild;
    screen.classList.add('stage');
    const first = make('div', { className: 'get' });
    const offerIt = (word = '', wrong = '') => { // only this part changes, so the slides stay as they are
      const have = worn.some(l => same(l.look, deck.look));
      first.replaceChildren(...(word ? [p(word, 'wait')] : have ? [p('It is in your looks.'), button('See your looks', toLooks, 'again')] : [button('Add to my looks', add, 'main'), p(FREE)]), ...(wrong ? [problem(wrong)] : []));
    };
    const add = async () => {
      offerIt('Adding it to your looks');
      try {
        await looks.add(await (await account.open(`/store/source?id=${encodeURIComponent(deck.id)}`)).json());
        worn = await looks.all();
        play('done');
        offerIt();
      } catch (why) { offerIt('', plain(why)); play('fail'); }
      first.querySelector('button').focus({ preventScroll: true });
    };
    offerIt();
    return [upward(), slides.root,
      make('div', { className: 'facts' },
        make('div', {}, make('h2', { textContent: deck.title, dir: 'auto' }), p(`A look made by ${by(deck)}${loads(deck.downloads)}`), ...(deck.about ? [make('p', { textContent: deck.about, className: 'about', dir: 'auto' })] : [])),
        ...(deck.reports ? [] : [make('div', { className: 'get' }, ...(busy ? [p(busy, 'wait')] : wait ? [] : [first]),
          ...(failed ? [problem(failed)] : []),
          ...(wait || busy ? [] : own ? [leaving(own.path, undefined, undefined, 'Nobody can find or add it after that. People who have it keep it.')] : [reportingLook(deck)]))])),
      ...(deck.reports ? reportPage(deck, screen.firstChild) : mine?.keeper && !busy ? [keeping(deck)] : [])];
  };
  const page = deck => {
    if (deck.desk) return deskPage(deck.desk);
    if (deck.offer) return offerPage(deck.offer);
    if (deck.gift) return giftPage(deck.gift);
    if (deck.decks) return dunePage(deck);
    if (deck.look) return lookPage(deck);
    const wait = waits(deck), own = mine?.own.find(d => d.id === deck.id);
    const stage = make('div', { className: 'stage' }, frame(`${deck.view}/${deck.reports ? 'marks' : 'deck'}`, deck.title));
    stage.firstChild.onload = e => e.target.focus({ preventScroll: true });
    return [upward(), stage,
      make('div', { className: 'facts' },
        make('div', {}, make('h2', { textContent: deck.title, dir: 'auto' }), p(`Made by ${by(deck)} · ${deck.link ? 'shared with a link' : count(deck.slides, 'slide')}${loads(deck.downloads)}`), ...(deck.about ? [make('p', { textContent: deck.about, className: 'about', dir: 'auto' })] : [])),
        ...(deck.reports ? [] : [make('div', { className: 'get' }, ...(busy ? [p(busy, 'wait')] : wait ? [] : [button('Add to my mirages', add(deck, opened), 'main'), button('Use as a reference', add(deck, reference), 'again'), p(FREE)]),
          ...(failed ? [problem(failed)] : []),
          ...(wait || busy ? [] : own ? [leaving(own.path)] : [reporting(deck)]))])),
      ...(deck.reports ? reportPage(deck, stage.firstChild) : mine?.keeper && !busy ? [keeping(deck)] : [])];
  };

  // ---------- the keeper's two pages ----------
  const DESKS = {
    approvals: { title: 'Approvals', about: 'Mirages, dunes and looks that people sent. Nobody else sees them until you approve them.', none: 'Nothing is waiting for you.', list: () => heaps(mine?.waiting || []) },
    reports: { title: 'Reports', about: 'What somebody reported, in the store or behind a link. They stay up until you decide.', none: 'Nobody reported anything.', list: () => mine?.reports || [] },
  };
  const deskPage = name => {
    const { title, about, none, list } = DESKS[name], cards = list().map(card);
    return [button('← Store', back, 'back'), make('div', { className: 'top desk' }, make('div', {}, make('h1', { textContent: title }), p(about))), cards.length ? make('ul', { className: 'grid' }, ...cards) : p(none, 'nothing')];
  };
  const desks = () => make('div', { className: 'desks' }, ...Object.entries(DESKS).map(([desk, { title, list }]) => {
    const n = list().length;
    return make('button', { className: 'again', ariaLabel: `${title}, ${n}`, onclick: () => { play('tap'); choose({ desk }); } }, title, ...(n ? [make('i', { textContent: n })] : []));
  }));

  // Your decks that nobody can see yet. The Share panel says the same, but it needs the deck's file, which may be gone.
  const unseen = () => {
    const own = mine?.own.filter(d => !d.live && !mine.waiting.some(w => w.id === d.id)) || []; // the keeper's own are in the list to approve
    return own.length ? [make('h3', { textContent: 'Yours, not in the store yet' }), busy ? p(busy, 'wait') : make('ul', { className: 'unseen' }, ...heaps(own).map(h => ({ ...h, ...(h.decks && { path: h.decks.map(o => o.path), declined: h.decks.find(o => o.declined)?.declined }) })).map(d => make('li', {},
      make('div', {}, make('b', { textContent: d.title || d.path.slice(6, -5), dir: 'auto' }), p(`${d.decks ? `${all(d.decks.length)} · ` : ''}${d.declined ? `Not accepted: ${d.declined}` : 'Waiting for approval'}`)),
      leaving(d.path, d.declined ? 'Take it off this list' : 'Withdraw it', d.declined ? 'Take it off' : 'Withdraw', d.look ? 'To offer it again, go to your looks.' : 'To offer it again, open the mirage and press Share.'))))] : [];
  };

  // ---------- all decks ----------
  const grid = make('ul', { className: 'grid' }), kinds = make('div', { className: 'seg kinds' });
  const KINDS = [['all', 'All'], ['mirages', 'Mirages'], ['dunes', 'Dunes'], ['looks', 'Looks']], kind = d => d.look ? 'looks' : d.decks ? 'dunes' : 'mirages';
  const drawKinds = () => segment({ make, play }, kinds, 'What to show', KINDS, only, v => { only = v; grid.classList.remove('fresh'); drawKinds(); sift(); });
  const sift = () => { // cards that do not match are hidden, so the others keep their pictures
    const simple = s => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase(); // as in the deck menu (index.html)
    const words = simple(find).split(/\s+/).filter(Boolean);
    heaps(decks).forEach((d, k) => { grid.children[k].hidden = only !== 'all' && only !== kind(d) || !words.every(w => simple([d, ...(d.decks || [])].map(o => `${o.title} ${o.about} ${o.author}`).join(' ')).includes(w)); });
    grid.querySelector('.none:not(.first)')?.remove();
    if (decks.length && [...grid.children].every(el => el.hidden)) grid.append(make('li', { className: 'none' }, p(find.trim() ? `Nothing matches “${find.trim()}”.` : `No ${only} here yet.`)));
  };
  const fill = () => {
    grid.replaceChildren(...(decks.length ? heaps(decks).map((d, k) => { const el = card(d); el.style.setProperty('--k', Math.min(k, 12)); return el; }) : [make('li', { className: 'none first' },
      make('h2', { textContent: 'Be the first' }), p('Open one of your mirages, press Share, and put it in the store for others to use.'), make('button', { className: 'main', textContent: 'Choose a mirage', onclick: () => { play('tap'); own(); } }))]));
    sift();
  };
  function draw() {
    if (root.hidden) return;
    near.disconnect();
    root.classList.toggle('one', single(chosen));
    if (chosen) { keep(); return root.append(...page(chosen)); }
    under = [];
    stale = false;
    grid.hidden = false;
    const head = make('div', { className: 'top' }, make('div', {}, make('h1', { textContent: 'Mirage store' }), p('Mirages, dunes and looks other people made. Add them to yours.')));
    if (failed) return root.replaceChildren(head, problem(failed), button('Try again', load, 'again'));
    if (!decks) return root.replaceChildren(head, p('Loading the store', 'wait'));
    const search = make('input', { type: 'search', placeholder: 'Search', ariaLabel: 'Search the store', value: find, oninput: e => { find = e.target.value; grid.classList.remove('fresh'); sift(); } });
    drawKinds();
    if (decks.length) head.append(make('div', { className: 'sift' }, kinds, search));
    grid.classList.add('fresh');
    fill();
    if (mine?.keeper) head.firstChild.append(desks());
    const above = unseen();
    root.replaceChildren(head, ...above, ...(above.length ? [make('h3', { textContent: 'In the store' })] : []), grid);
  }

  // ---------- what goes to the store: the page people watch and, behind it, the deck they download ----------
  const wrap = async (path, html) => {
    const source = forOthers(text.decode(await read(path))), images = {}, here = new Set((await invoke('list_files')).map(f => f.path));
    for (const picture of pictures(source.html)) if (here.has(picture)) images[picture] = toText(await read(picture));
    const zip = value => pack('deck.html', new TextEncoder().encode(value));
    const view = await zip(html.replace('<head>', '<head>' + COVER)), whole = await zip(JSON.stringify({ html: source.html, images })), body = new Uint8Array(view.length + whole.length);
    body.set(view);
    body.set(whole, view.length);
    return { body, split: view.length, slides: source.slides };
  };
  const put = async (path, { body, split }, about) => {
    if (body.length > 20 * 1024 * 1024) throw new Error(`“${about.title}” is larger than 20 MB. Use smaller pictures or shorter videos, then try again.`);
    await account.api(`/store?path=${encodeURIComponent(path)}`, { method: 'PUT', body, headers: { 'X-Split': String(split), 'X-About': encodeURIComponent(JSON.stringify(about)) } });
  };
  const PROMISE = (what, them = 'them') => make('label', { className: 'agree' }, make('input', { type: 'checkbox', required: true }), make('span', { textContent: `${what} mine to give. Anyone may use and change ${them}, without crediting me. I cannot take that back for copies people already have.` }));
  const label = (name, el) => make('label', {}, name, el);
  const SIGNED = () => account.user()?.me?.username ? `Everyone sees “Made by @${account.user().me.username}”. ` : '';
  const ALONG = () => make('p', { className: 'quiet', textContent: `${SIGNED()}Hidden slides go along, still hidden. Your notes do not.` });

  // ---------- offering a whole dune: a page of its own ----------
  const offerPage = name => {
    const box = make('div', { className: 'giving' });
    let kept = null, again = false; // what was typed, while something goes wrong; and whether a dune that was sent is to be sent again
    const render = async () => {
      const listed = text.decode(await read(LIST)), files = (await invoke('list_files')).map(f => f.path).filter(f => duneIn(listed, f) === name).sort((a, b) => listed.indexOf(a) - listed.indexOf(b));
      const there = (mine?.own || []).filter(d => d.dune?.name === name), live = there.some(d => d.live), wait = there.some(d => d.waiting), no = there.find(d => d.declined)?.declined;
      const row = files.map(f => make('li', {}, make('span', { textContent: titleIn(listed, f) || f.slice(6, -5), dir: 'auto' }), make('small')));
      const head = [make('h1', { textContent: live || wait ? 'Your dune in the store' : 'Share a dune in the store' }), p(wait ? `“${name}” is waiting for approval. ${live ? 'People see the version before until then.' : 'Nobody else sees it yet.'}` : live ? `Everyone can find “${name}” in the store.` : no ? `“${name}” was not accepted: ${no}` : 'It gets one card. People can take all of it, or only one mirage. It appears after approval.')];
      const inside = make('ul', { className: 'inside' }, ...row);
      if (!account.user()) return box.replaceChildren(...head, inside, make('div', { className: 'row' }, button('Sign in first', signIn, 'main'), button('Try again', render, 'again')));
      const about = make('textarea', { rows: 3, maxLength: 240, value: kept?.about ?? there[0]?.dune.about ?? '', placeholder: 'What these mirages have in common' });
      const send = make('button', { className: 'main', textContent: there.length ? 'Send it again' : 'Send for approval' }), wrong = make('div');
      const form = make('form', { onsubmit: async e => {
        e.preventDefault();
        kept = { about: about.value };
        busy = 'Sending';
        [...form.elements].forEach(el => { el.disabled = true; });
        box.classList.add('sending');
        wrong.replaceChildren();
        const packed = [];
        const step = (k, word, done) => { row[k].lastChild.textContent = word; row[k].className = done ? 'done' : 'now'; row[k].scrollIntoView({ block: 'nearest' }); };
        try {
          for (const [k, path] of files.entries()) { step(k, 'Preparing'); packed.push(await wrap(path, (await pageOf(path)).html)); step(k, 'Ready'); }
          for (const [k, path] of files.entries()) { step(k, 'Sending'); await put(path, packed[k], { title: titleIn(listed, path) || path.slice(6, -5), about: aboutIn(listed, path), slides: packed[k].slides, dune: { name, about: kept.about, at: k } }); step(k, 'Sent', true); }
          for (const d of there) if (!files.includes(d.path)) await withdraw(d.path); // left the dune since
          play('done');
          kept = null;
          again = false;
        } catch (why) { wrong.replaceChildren(problem(plain(why))); play('fail'); }
        busy = '';
        mine = null;
        await loadMine().catch(() => {});
        stale = true;
        if (!kept) return render();
        box.classList.remove('sending');
        [...form.elements].forEach(el => { el.disabled = false; });
      } }, label('About the dune', about), ALONG(), PROMISE('These mirages and their pictures and videos are'), wrong, make('div', { className: 'row' }, send));
      box.classList.remove('sending');
      box.replaceChildren(...head, inside, ...(files.length < 2 ? [p('A dune in the store needs at least two mirages. Put another one in it first.')] : files.length > 40 ? [p('The store takes up to 40 mirages from one person.')] : there.length && !no && !again ? [make('div', { className: 'row' }, button('Send a new version', () => { again = true; render(); }, 'again'))] : [form]), ...(there.length ? [leaving(there.map(d => d.path), live ? 'Take the dune out of the store' : 'Withdraw it', live ? 'Take it out' : 'Withdraw')] : []));
    };
    box.append(p('Looking at the dune', 'wait'));
    loadMine(true).catch(() => {}).then(render).catch(why => box.replaceChildren(problem(plain(why))));
    return [button('← Your mirages', () => own(name), 'back'), box];
  };

  // ---------- offering a look: a page of its own ----------
  const giftPage = l => {
    const box = make('div', { className: 'giving' }), path = `looks/${decode(l.look).id}`, sample = dressed(l.look);
    const render = () => {
      const now = mine?.own.find(d => d.path === path), newer = now && now.look !== l.look;
      const head = [make('h1', { textContent: now?.live || now?.waiting ? 'Your look in the store' : 'Share a look in the store' }), p(now?.waiting ? `“${now.title}” is waiting for approval. ${now.live ? 'People see the version before until then.' : 'Nobody else sees it yet.'}` : now?.declined ? `“${now.title}” was not accepted: ${now.declined}` : now?.live ? `Everyone can find “${now.title}” in the store.${newer ? ' You changed it since.' : ''}` : 'People see it on sample slides and can add it to their own looks. It appears after approval.'), sample];
      if (!account.user()) return box.replaceChildren(...head, make('div', { className: 'row' }, button('Sign in first', signIn, 'main'), button('Try again', render, 'again')));
      const title = make('input', { required: true, maxLength: 40, value: now?.title || l.name, dir: 'auto' }), about = make('textarea', { rows: 2, maxLength: 240, value: now?.about || '', placeholder: 'What it suits, or where it comes from' }), wrong = make('div');
      const form = make('form', { onsubmit: async e => {
        e.preventDefault();
        const parts = [...form.elements];
        parts.forEach(el => { el.disabled = true; });
        box.classList.add('sending');
        wrong.replaceChildren();
        try {
          await account.api('/store/look', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ look: l.look, title: title.value, about: about.value }) });
          play('done');
          mine = null;
          await loadMine().catch(() => {});
          stale = true;
          box.classList.remove('sending');
          return render();
        } catch (why) { wrong.replaceChildren(problem(plain(why))); play('fail'); }
        box.classList.remove('sending');
        parts.forEach(el => { el.disabled = false; });
      } }, label('Name', title), label('About the look', about), ...(SIGNED() ? [make('p', { className: 'quiet', textContent: SIGNED().trim() })] : []), PROMISE('This look is', 'it'), wrong, make('div', { className: 'row' }, make('button', { className: 'main', textContent: now?.live ? 'Send the new version' : now ? 'Send it again' : 'Send for approval' })));
      const same = now && !now.declined && !newer; // nothing to send
      box.replaceChildren(...head, ...(same ? [] : [form]), ...(now ? [leaving(path, now.live ? 'Take it out of the store' : 'Withdraw it', now.live ? 'Take it out' : 'Withdraw', now.live ? 'Nobody can find or add it after that. People who have it keep it.' : 'It stays in your looks.')] : []));
    };
    box.append(p('Looking at the store', 'wait'));
    loadMine(true).catch(() => {}).then(render);
    return [button('← Your looks', toLooks, 'back'), box];
  };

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
      const packed = await wrap(path, (await copy(path)).html), about = { title: fields.title.value, about: fields.about.value, slides: packed.slides };
      await put(path, packed, about);
      play('done');
    });
    const ask = async () => {
      const now = mine?.own.find(d => d.path === path);
      const fields = {
        title: make('input', { required: true, maxLength: 80, value: now?.title || new DOMParser().parseFromString(text.decode(await read(path)), 'text/html').title }),
        about: make('textarea', { rows: 3, maxLength: 240, value: now?.about || '', placeholder: 'What it is about, or what is worth copying' }),
      };
      form = make('form', { onsubmit: e => { e.preventDefault(); send(fields)(); } }, label('Title', fields.title), label('About', fields.about),
        ALONG(), PROMISE('This mirage and its pictures and videos are'),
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
    show() { root.hidden = false; desert(true); chosen = null; under = []; draw(); load(); },
    /** The page to offer a dune ({ offer: its name }) or a look ({ gift: it }), opened from a menu. */
    give(what) { chosen = what; under = []; draw(); root.scrollTop = 0; },
    hide() { root.hidden = true; desert(false); near.disconnect(); setTimeout(() => { if (root.hidden) { under = []; root.replaceChildren(); } }, 300); },
    get open() { return !root.hidden; },
    /** One step back, if there is one inside the store; also true while it is working. */
    back() { const inside = !!(chosen || busy); if (chosen && !busy) { if (chosen.offer) own(chosen.offer); else if (chosen.gift) toLooks(); else back(); } return inside; },
  };
}
