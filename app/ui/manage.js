// Make, rename, copy and delete decks. The menu page only asks for these windows (index.html); everything that changes a file
// is clicked here, in the app's own page, so a deck's code can never do it.
import { freeName } from './bundle.js';
import { find, listAll, putBack, putFirst, retitle, takeOut } from './list.js';
import { starter, STARTER_SLIDES } from './starter.js';

const LIST = 'decks/list.js', EMPTY = '// Every deck in this folder. The menu (../index.html) reads this list; add an entry per new deck.\nwindow.DECKS = [\n];\n', DECK = /^decks\/[^/\\]+\.html$/;

export function startManage({ make, invoke, play, openDeck, refresh, askChat, newPage, frame, online }) {
  const text = new TextDecoder(), bytes = s => new TextEncoder().encode(s);
  const read = async path => new Uint8Array(await invoke('read_file', { path }));
  const write = (path, body) => invoke('write_file', body, { headers: { path: encodeURIComponent(path) } });
  const list = async change => { const now = text.decode(await read(LIST)), next = change(now); if (next !== now) await write(LIST, bytes(next)); };
  const taken = async () => new Set(await invoke('taken_names'));
  const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'); };
  const button = (textContent, onclick, className = '') => make('button', { type: 'button', textContent, onclick, className });

  // ---------- a small window with a question ----------
  function ask({ title, words, field, yes, danger, other, act }) {
    const box = make('dialog', { className: 'photo asking' }), wrong = make('p', { className: 'error' }), input = field && make('input', { value: field.value, required: true, maxLength: 120, autocomplete: 'off' });
    let busy = false;
    wrong.setAttribute('role', 'alert');
    const work = async (does, sound) => {
      if (busy || input && !input.reportValidity()) return;
      const all = [...box.querySelectorAll('button')];
      busy = true;
      all.forEach(b => { b.disabled = true; });
      wrong.textContent = '';
      try { await does(input?.value.trim()); play(sound); box.close(); }
      catch (why) { wrong.textContent = why?.message || String(why); play('fail'); }
      busy = false;
      all.forEach(b => { b.disabled = false; });
    };
    const ok = make('button', { textContent: yes, className: danger ? 'danger' : 'main' });
    const heading = make('h2', { id: 'asking-title', textContent: title }), no = button('Cancel', () => box.close());
    box.append(make('form', { onsubmit: e => { e.preventDefault(); work(act, danger ? 'stop' : 'done'); } }, heading, ...(words ? [make('p', { textContent: words })] : []),
      ...(input ? [make('label', {}, field.label, input)] : []), wrong, make('div', { className: 'row' }, ok, ...(other ? [button(other.words, () => work(other.act, 'tap'))] : []), no)));
    input?.addEventListener('input', () => input.setCustomValidity(input.value.trim() ? '' : 'Type a title first.'));
    box.setAttribute('aria-labelledby', 'asking-title');
    box.oncancel = e => { if (busy) e.preventDefault(); };
    box.onpointerdown = e => { if (e.target !== box || busy) return; const b = box.getBoundingClientRect(); if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) box.close(); };
    box.onclose = () => { box.remove(); frame().focus(); };
    document.body.append(box);
    box.showModal();
    if (input) input.select(); else (danger ? no : ok).focus();
  }

  // ---------- what can be done ----------
  const create = () => newPage({
    create: async (title, look, alone) => {
      const path = freeName(title, await taken());
      await write(path, bytes(starter(title, look, alone)));
      await list(now => putFirst(now, { path, title, slides: alone ? 1 : STARTER_SLIDES, date: today() }));
      const there = new Promise(done => { frame().addEventListener('load', done, { once: true }); setTimeout(done, 4000); });
      openDeck(path);
      return { there };
    },
    chat: askChat });

  const rename = ({ file, title }) => ask({ title: 'Rename mirage', field: { label: 'Title', value: title }, yes: 'Rename', act: async name => {
    if (name === title) return;
    await list(now => retitle(now, file, name));
    const page = text.decode(await read(file)), safe = name.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    await write(file, bytes(page.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${safe}</title>`)));
    refresh();
  } });

  const copy = async ({ file, title }) => {
    const name = `${title} copy`, body = await read(file), path = freeName(name, await taken());
    const slides = new DOMParser().parseFromString(text.decode(body), 'text/html').querySelectorAll('.stage > .slide').length;
    await write(path, body);
    await list(now => putFirst(now, { path, title: name, slides, date: today() }));
    play('done');
    refresh();
    toast(`Copied as “${name}”.`);
  };

  const remove = async ({ file, title, there }) => {
    // an answer that takes long, or never comes, does not hold up the question
    const late = new Promise(done => setTimeout(done, 800)), found = await Promise.all(there.map(place => Promise.race([place.has, late])));
    const places = there.filter((_, i) => found[i]), stays = places.map(place => place.stays).join(' and ');
    const away = () => takeAway(file, title);
    ask({ title: `Delete “${title}”?`, words: `It leaves your mirages. The file is kept in the folder “deleted”, next to your mirages folder.${stays && ` Online, ${stays} unless you delete that too.`}`, yes: 'Delete mirage', danger: true, act: away,
      other: stays && { words: 'Delete online too', act: async () => { for (const place of places) await place.end(file); await away(); } } }); // online first: if that fails, the deck is still here to try again
  };
  const takeAway = async (file, title) => {
    const body = await read(file).catch(() => null); // the file may be gone already, and only its card is left
    let gone = '', was = '', left = '';
    if (body) await invoke('delete_deck', { path: file });
    await list(now => { const cut = takeOut(now, file); gone = cut.text; was = now; left = cut.list; return left; });
    refresh();
    toast(`“${title}” was deleted.`, body && ['Undo', async () => {
      if ((await invoke('list_files')).some(f => f.path === file)) throw new Error('A new mirage has that file name now. The old one is in the folder “deleted”.');
      await write(file, body);
      if (gone) await list(now => now === left ? was : putBack(now, gone)); // back in its place; at the top if the list changed since
      refresh();
    }]);
  };

  // The menu says when it could read the list, and that text is kept. With a mistake in the list, it comes back.
  const good = async () => localStorage.setItem('list', text.decode(await read(LIST)));
  const repair = async () => {
    const now = await read(LIST).then(b => text.decode(b), () => ''), last = localStorage.getItem('list');
    await invoke('keep_version'); // the list with the mistake stays in .history
    await write(LIST, bytes(last && last !== now ? last : EMPTY)); // the kept text did not help either: start again from the files
    await listAll(invoke);
    play('done');
    refresh();
  };

  // ---------- one line at the bottom, for a moment ----------
  let line = null, clock = 0;
  function toast(words, undo) {
    clearTimeout(clock);
    line?.remove();
    line = make('div', { className: 'told' }, make('span', { textContent: words }));
    line.setAttribute('role', 'status');
    if (undo) line.append(button(undo[0], async e => {
      e.target.disabled = true;
      try { await undo[1](); play('change', 3); line.remove(); } catch (why) { toast(why?.message || String(why)); }
    }));
    const own = line, leave = () => { clock = setTimeout(() => own.remove(), undo ? 10000 : 4000); };
    own.onpointerenter = () => clearTimeout(clock);
    own.onpointerleave = leave;
    document.body.append(own);
    leave();
  }

  // ---------- the menu of one deck ----------
  let menu = null;
  const shut = back => {
    if (!menu) return;
    const old = menu;
    menu = null;
    old.inert = true;
    old.classList.add('away');
    setTimeout(() => old.remove(), 180);
    if (back) frame().focus();
  };
  function open(deck, x, y) {
    shut();
    const item = (words, act, className) => { const b = button(words, async () => { shut(true); play('tap'); try { await act(deck); } catch (why) { play('fail'); toast(why?.message || String(why)); } }, className); b.setAttribute('role', 'menuitem'); return b; };
    menu = make('div', { className: 'deck-menu' }, item('Rename', rename), item('Duplicate', copy), item('Delete', remove, 'warn'));
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', deck.title);
    menu.onkeydown = e => {
      const all = [...menu.children], step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (step) { e.preventDefault(); all[(all.indexOf(document.activeElement) + step + all.length) % all.length].focus(); }
      if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); shut(true); }
    };
    document.body.append(menu);
    const at = frame().getBoundingClientRect(), number = v => Number.isFinite(v) ? v : 0;
    menu.style.left = Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, at.left + number(x) - menu.offsetWidth)) + 'px';
    menu.style.top = Math.max(8, Math.min(innerHeight - menu.offsetHeight - 8, at.top + number(y) + 6)) + 'px';
    menu.firstChild.focus();
  }
  addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target)) shut(); });
  addEventListener('blur', () => { if (menu && document.activeElement === frame()) shut(); }); // a click in the decks

  return {
    /** A message from the page with the decks. It can open a window or have a broken list repaired; what it says is checked against the list. */
    async heard({ manage, file, x, y }) {
      if (manage === 'good') return good();
      if (document.querySelector('dialog[open], #welcome')) return;
      if (manage === 'repair') return repair().catch(why => { play('fail'); toast(why?.message || String(why)); });
      if (manage === 'new') return create();
      if (manage !== 'deck' || typeof file !== 'string' || !DECK.test(file)) return;
      const now = text.decode(await read(LIST)), at = find(now, file);
      if (!at) return toast('This mirage’s entry in decks/list.js could not be read.');
      let title = file.slice(6, -5);
      if (at.title) { const raw = now.slice(...at.title); title = raw.slice(1, -1).replace(/\\u([\da-f]{4})|\\(.)/gi, (_, hex, c) => hex ? String.fromCharCode(parseInt(hex, 16)) : c === 'n' ? ' ' : c); }
      open({ file, title, there: online.map(place => ({ ...place, has: place.has(file).catch(() => false) })) }, x, y);
    },
  };
}
