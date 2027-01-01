// Make, rename, copy and delete decks. The menu page only asks for these windows (index.html); everything that changes a file
// is clicked here, in the app's own page, so a deck's code can never do it.
import { freeName } from './bundle.js';
import { duneIn, find, listAll, putBack, putFirst, putIn, retitle, takeOut, titleIn, titled } from './list.js';
import { starter, STARTER_SLIDES } from './starter.js';
import { BUILT_IN, FILE as LOOKS, WORD, decode, encode, freshId, fromChat, parse, redress, same } from './looks.js';

const LIST = 'decks/list.js', EMPTY = '// Every deck in this folder. The menu (../index.html) reads this list; add an entry per new deck.\nwindow.DECKS = [\n];\n', DECK = /^decks\/[^/\\]+\.html$/;

export function startManage({ edited, renamed, make, invoke, play, openDeck, refresh, askChat, newPage, lookPage, tell, looksChanged, offerDune, offerLook, pickFile, openFile, frame, online, working, halt }) {
  const text = new TextDecoder(), bytes = s => new TextEncoder().encode(s);
  const read = async path => new Uint8Array(await invoke('read_file', { path }));
  const write = (path, body) => invoke('write_file', body, { headers: { path: encodeURIComponent(path) } });
  const list = async change => { edited(change); const now = text.decode(await read(LIST)), next = change(now); if (next !== now) await write(LIST, bytes(next)); };
  const taken = async () => new Set(await invoke('taken_names'));
  const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'); };
  const button = (textContent, onclick, className = '') => make('button', { type: 'button', textContent, onclick, className });

  // ---------- a small window with a question ----------
  // choices: things to press instead, each { words, act }. picks: things to tick, each { value, words, more, on }; `act` gets the ticked ones
  function ask({ title, words, field, yes, danger, other, choices, picks, act, closed }) {
    const box = make('dialog', { className: 'photo asking' }), wrong = make('p', { className: 'error' }), input = field && make('input', { value: field.value, required: true, maxLength: field.most || 120, autocomplete: 'off' });
    let busy = false;
    wrong.setAttribute('role', 'alert');
    const work = async (does, sound) => {
      if (busy || does === act && input && !input.reportValidity()) return;
      const all = [...box.querySelectorAll('button')];
      busy = true;
      all.forEach(b => { b.disabled = true; });
      wrong.textContent = '';
      try { await does(input?.value.trim(), [...box.querySelectorAll('.picks input:checked')].map(i => i.value)); play(sound); box.close(); }
      catch (why) { wrong.textContent = why?.message || String(why); play('fail'); }
      busy = false;
      all.forEach(b => { b.disabled = false; });
    };
    const ok = make('button', { textContent: yes, className: danger ? 'danger' : 'main' });
    const heading = make('h2', { id: 'asking-title', textContent: title }), no = button('Cancel', () => box.close());
    box.append(make('form', { onsubmit: e => { e.preventDefault(); work(act, danger ? 'stop' : 'done'); } }, heading, ...(words ? [make('p', { textContent: words })] : []),
      ...(choices?.length ? [make('div', { className: 'choices' }, ...choices.map(c => button(c.words, () => work(c.act, 'done'))))] : []),
      ...(input ? [make('label', {}, field.label, input)] : []),
      ...(picks ? [make('div', { className: 'picks' }, ...picks.map(k => make('label', {}, make('input', { type: 'checkbox', value: k.value, checked: !!k.on }), make('span', { textContent: k.words, dir: 'auto' }), ...(k.more ? [make('small', { textContent: k.more, dir: 'auto' })] : []))))] : []), wrong, make('div', { className: 'row' }, ok, ...(other ? [button(other.words, () => work(other.act, 'tap'))] : []), no)));
    input?.addEventListener('input', () => input.setCustomValidity(input.value.trim() ? '' : 'Type a name first.'));
    box.setAttribute('aria-labelledby', 'asking-title');
    box.oncancel = e => { if (busy) e.preventDefault(); };
    box.onpointerdown = e => { if (e.target !== box || busy) return; const b = box.getBoundingClientRect(); if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) box.close(); };
    box.onclose = () => { box.remove(); frame().focus(); closed?.(); };
    document.body.append(box);
    box.showModal();
    if (choices?.length) box.querySelector('.choices button').focus(); else if (input) input.select(); else (danger ? no : ok).focus();
  }

  // ---------- looks of one's own ----------
  const looks = {
    all: async () => (await invoke('list_files')).some(f => f.path === LOOKS) ? parse(text.decode(await read(LOOKS))) : [],
    save: async (made, open = '') => { // open: the mirage it was changed from, which gets it anyway
      const now = await looks.all(), { id } = decode(made.look), k = now.findIndex(l => decode(l.look).id === id), before = now[k];
      if (now.some((l, i) => i !== k && l.name.toLowerCase() === made.name.toLowerCase())) throw new Error('You already have a look with this name.');
      if (k < 0) now.push(made); else now[k] = made;
      await write(LOOKS, bytes(JSON.stringify(now, null, 2) + '\n'));
      looksChanged(now);
      if (before && before.look !== made.look) await offerNew(made, open).catch(() => {});
    },
    /** Keeps a look from the chat. `earlier`: what the chat wrote before. One it did not write itself is never replaced here: the card in the chat has a button for that. */
    take: async (said, earlier) => {
      const now = await looks.all(), old = now.find(l => l.name.toLowerCase() === `${said?.name}`.trim().toLowerCase()), made = fromChat(said, old && decode(old.look));
      if (made && (!old || !same(made.look, old.look) && earlier.some(e => { const was = fromChat(e); return was && same(was.look, old.look); }))) await looks.save(made);
    },
    /** Adds a look from the store as one's own: with a new id, so that it never takes the place of another look. */
    add: async ({ name, look }) => {
      const now = await looks.all(), from = decode(look), used = new Set(now.map(l => l.name.toLowerCase()));
      if (!from) throw new Error('This look needs a newer Bardi.');
      if (now.some(l => same(l.look, look))) return;
      let called = name.slice(0, 40);
      for (let n = 2; used.has(called.toLowerCase()); n++) called = `${name.slice(0, 36)} ${n}`;
      await looks.save({ name: called, look: encode({ ...from, id: freshId() }) });
    },
    remove: async (one, gone) => ask({ title: `Delete the look “${one.name}”?`, words: 'Mirages that wear it keep it. If it is in the store, it stays there until you take it out.', yes: 'Delete look', danger: true, act: async () => {
      await write(LOOKS, bytes(JSON.stringify((await looks.all()).filter(l => l.look !== one.look), null, 2) + '\n'));
      looksChanged(await looks.all());
      await gone?.();
    } }),
  };
  // a mirage carries its own copy of a look, so nothing changes in it unless the person says so
  const offerNew = async (made, open) => {
    const old = [];
    for (const { path } of (await invoke('list_files')).filter(f => DECK.test(f.path) && f.path !== open)) { const html = text.decode(await read(path)); if (redress(html, made.look) !== html) old.push(path); }
    if (!old.length) return;
    const many = old.length > 1;
    ask({ title: `Update ${many ? `${old.length} mirages` : 'one mirage'}?`, words: `${many ? 'They wear' : 'It wears'} “${made.name}” as it was before. ${many ? 'They stay' : 'It stays'} like that unless you update ${many ? 'them' : 'it'}.`, yes: 'Update', act: async () => {
      if (old.some(working)) throw new Error('The chat is changing one of them. Wait for it, then try again.');
      for (const path of old) await write(path, bytes(redress(text.decode(await read(path)), made.look)));
      refresh();
    } });
  };

  // the page with the looks (lookspage.js)
  const design = how => looks.all().then(others => lookPage({ others, ...how, keep: made => looks.save(made) }));
  const lookDoes = {
    make: () => design({}),
    change: l => design({ start: l.look, was: l.look, name: l.name }),
    copy: l => design({ start: l.look, name: l.value === undefined ? `${l.name} copy`.slice(0, 40) : '' }),
    wear: l => create(undefined, l.value ?? l.look),
    menu: (l, x, y) => open(l.name, [['New mirage with it', () => lookDoes.wear(l)], ...(l.value === undefined ? [['Change', () => lookDoes.change(l)]] : []), [l.value === undefined ? 'Copy' : 'Make your own from it', () => lookDoes.copy(l)], ...(l.value === undefined ? [['Put it in the store', () => offerLook(l)], ['Delete', () => looks.remove(l), 'warn']] : [])], x, y),
  };
  // the Look row of the editor. A mirage's own code could send this too: it can only open the page or a question
  const look = async ({ looks: what, look: word }) => {
    const now = await looks.all(), mine = now.find(l => l.look === word), send = async dress => tell({ looks: await looks.all(), dress });
    if (what === 'remove') return mine && looks.remove(mine, send);
    if (document.querySelector('#welcome, dialog[open]') || !['make', 'change'].includes(what)) return;
    const path = decodeURIComponent(new URL(frame().src).pathname).slice(1), change = what === 'change' && mine;
    lookPage({ others: now, start: WORD.test(word) ? word : BUILT_IN.find(b => b.value === word)?.look, ...(change && { was: mine.look, name: mine.name }), keep: async made => { await looks.save(made, path); await send(made.look); } });
  };

  // ---------- what can be done ----------
  let made = ''; // the last new deck
  const create = (dune, look) => newPage({
    looks,
    look,
    create: async (title, look, alone) => {
      const path = freeName(title, await taken());
      await write(path, bytes(starter(title, look, alone)));
      await list(now => putFirst(now, { path, title, dune, slides: alone ? 1 : STARTER_SLIDES, date: today() }));
      const there = new Promise(done => { frame().addEventListener('load', done, { once: true }); setTimeout(done, 4000); });
      openDeck(made = path);
      return { there };
    },
    chat: words => askChat(words, made) });

  // a window of the app's own, because only a press in this page may open the file picker everywhere
  const fromPowerPoint = () => ask({ title: 'Open a PowerPoint file', words: 'Bardi makes a mirage of it, with your words, pictures, shapes and tables where you put them. You see it first, with a list of what could not come along, such as charts and animations.', yes: 'Choose a file', act: pickFile });

  const rename = ({ file, title }) => ask({ title: 'Rename mirage', field: { label: 'Title', value: title }, yes: 'Rename', act: async name => {
    if (name === title) return;
    await list(now => retitle(now, file, name));
    await write(file, bytes(titled(text.decode(await read(file)), name)));
    renamed(file, name);
    refresh();
  } });

  const copy = async ({ file, title }) => {
    const name = `${title} copy`, body = await read(file), path = freeName(name, await taken());
    const slides = new DOMParser().parseFromString(text.decode(body), 'text/html').querySelectorAll('.stage > .slide').length;
    await write(path, bytes(titled(text.decode(body), name)));
    await list(now => putFirst(now, { path, title: name, dune: duneIn(now, file), slides, date: today() }));
    play('done');
    refresh();
    toast(`Copied as “${name}”.`);
  };

  // ---------- dunes: a name that mirages share, kept in their entries, so no file ever moves ----------
  const all = async () => {
    const now = text.decode(await read(LIST));
    return (await invoke('list_files')).filter(f => DECK.test(f.path) && find(now, f.path)).map(f => ({ file: f.path, title: titleIn(now, f.path) || f.path.slice(6, -5), dune: duneIn(now, f.path) }));
  };
  const { compare } = new Intl.Collator(undefined, { numeric: true }); // Lesson 2 before Lesson 10
  const dunesOf = decks => [...new Set(decks.map(d => d.dune).filter(Boolean))].sort(compare);
  const put = (files, dune) => list(now => files.reduce((text, file) => putIn(text, file, dune), now));
  const nameFree = async name => { if (dunesOf(await all()).includes(name)) throw new Error('You have a dune with this name already.'); };
  const NAME = { label: 'Name of the dune', most: 60 };

  const place = async ({ file, title }) => {
    const decks = await all(), now = decks.find(d => d.file === file)?.dune, to = dune => async () => { await put([file], dune); refresh(); toast(dune ? `“${title}” is in the dune “${dune}”.` : `“${title}” is out of the dune.`); };
    const others = dunesOf(decks).filter(d => d !== now);
    ask({ title: `Move “${title}”`, choices: [...others.map(d => ({ words: d, act: to(d) })), ...(now ? [{ words: `Out of “${now}”`, act: to('') }] : [])],
      field: { ...NAME, label: others.length || now ? 'Or into a new dune' : NAME.label, value: '' }, yes: 'Make the dune', act: async name => { await nameFree(name); await to(name)(); } });
  };
  const gather = async dune => {
    const decks = (await all()).sort((a, b) => (dune && (b.dune === dune) - (a.dune === dune)) || compare(a.title, b.title)); // its own first
    ask({ title: dune ? `Mirages in “${dune}”` : 'New dune', words: dune ? '' : 'A dune keeps mirages together, for example those of one course or one client.', field: dune ? null : { ...NAME, value: '' }, yes: dune ? 'Save' : 'Make the dune',
      picks: decks.map(d => ({ value: d.file, words: d.title, more: d.dune && d.dune !== dune ? `in ${d.dune}` : '', on: dune && d.dune === dune })),
      act: async (name, picked) => {
        if (!dune && !picked.length) throw new Error('Pick at least one mirage. You can add more later.');
        if (!dune) await nameFree(name);
        await list(now => decks.reduce((text, d) => picked.includes(d.file) ? putIn(text, d.file, dune || name) : d.dune === dune && dune ? putIn(text, d.file, '') : text, now));
        refresh();
      } });
  };
  // a mirage was dropped on another one, or on a dune. Without an answer the cards go back
  const drop = async ({ file, onto, dune, out }) => {
    const back = () => frame().contentWindow.postMessage({ undrop: true }, '*'), decks = await all(), known = dunesOf(decks), [one, other] = [file, onto].map(f => decks.find(d => d.file === f));
    if (!one || !(out ? one.dune : dune ? known.includes(dune) : other && other !== one) || document.querySelector('dialog[open], #welcome')) return back();
    const undo = (files, to = '') => ['Undo', async () => { await put(files, to); refresh(); }];
    if (dune || out) {
      try { await put([file], out ? '' : dune); } catch (why) { back(); throw why; }
      play('done');
      refresh();
      return out ? toast(`“${one.title}” is out of the dune “${one.dune}”.`, undo([file], one.dune)) : toast(`“${one.title}” is in the dune “${dune}”.`, undo([file]));
    }
    let name = 'New dune', made = false;
    for (let k = 2; known.includes(name); k++) name = `New dune ${k}`;
    ask({ title: 'Name the dune', words: `“${other.title}” and “${one.title}” go in together.`, field: { ...NAME, label: 'Name', value: name }, yes: 'Make the dune', act: async name => {
      await nameFree(name);
      await put([file, onto], name);
      made = true;
      refresh();
      toast(`The dune “${name}” is there.`, undo([file, onto]));
    }, closed: () => made || back() });
  };
  const members = async dune => (await all()).filter(d => d.dune === dune).map(d => d.file);
  const renameDune = dune => ask({ title: 'Rename dune', field: { ...NAME, value: dune }, yes: 'Rename', act: async name => {
    if (name === dune) return;
    await nameFree(name);
    await put(await members(dune), name);
    refresh();
  } });
  const flatten = async dune => {
    const files = await members(dune);
    await put(files, '');
    play('done');
    refresh();
    toast(`The dune “${dune}” is gone. Its mirages are still here.`, ['Undo', async () => { await put(files, dune); refresh(); }]);
  };

  const remove = async ({ file, title, there }) => {
    // an answer that takes long, or never comes, does not hold up the question
    const late = new Promise(done => setTimeout(done, 800)), found = await Promise.all(there.map(place => Promise.race([place.has, late])));
    const places = there.filter((_, i) => found[i]), stays = places.map(place => place.stays).join(' and ');
    const away = async () => { await halt(file); await takeAway(file, title); };
    ask({ title: `Delete “${title}”?`, words: `It leaves your mirages. The file is kept in the folder “deleted”, next to your mirages folder.${working(file) ? ' The chat that is changing it will stop.' : ''}${stays && ` Online, ${stays} unless you delete that too.`}`, yes: 'Delete mirage', danger: true, act: away,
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
    const own = line;
    if (undo) line.append(button(undo[0], async e => {
      e.target.disabled = true;
      try { await undo[1](); play('change', 3); own.remove(); } catch (why) { toast(why?.message || String(why)); }
    }));
    const leave = () => { clearTimeout(clock); clock = setTimeout(() => own.remove(), undo ? 10000 : 4000); };
    own.onpointerenter = () => clearTimeout(clock);
    own.onpointerleave = () => { if (!own.contains(document.activeElement)) leave(); };
    own.addEventListener('focusin', own.onpointerenter); // somebody with a keyboard needs the time too
    own.addEventListener('focusout', () => { if (line === own && !own.matches(':hover')) leave(); });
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
  function open(label, items, x, y) {
    shut();
    const item = ([words, act, className]) => { const b = button(words, async () => { shut(true); play('tap'); try { await act(); } catch (why) { play('fail'); toast(why?.message || String(why)); } }, className); b.setAttribute('role', 'menuitem'); return b; };
    menu = make('div', { className: 'deck-menu' }, ...items.map(item));
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', label);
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
    look,
    looks,
    lookDoes,
    /** A message from the page with the decks. It can open a window or have a broken list repaired; what it says is checked against the list. */
    async heard({ manage, file, onto, dune, out, given, x, y }) {
      if (manage === 'good') return good();
      if (manage === 'drop') return drop({ file, onto, dune, out }).catch(why => { play('fail'); toast(why?.message || String(why)); });
      if (document.querySelector('dialog[open], #welcome')) return;
      if (manage === 'repair') return repair().catch(why => { play('fail'); toast(why?.message || String(why)); });
      if (dune !== undefined && (typeof dune !== 'string' || !dunesOf(await all()).includes(dune))) return;
      if (manage === 'new') { // its page opens out of the button that was pressed
        const q = frame().getBoundingClientRect(), known = Number.isFinite(x) && Number.isFinite(y);
        document.documentElement.style.setProperty('--from', known ? `${q.x + x}px ${q.y + y}px` : '50% 50%');
        return create(dune);
      }
      if (manage === 'powerpoint') return fromPowerPoint();
      if (manage === 'file') return given instanceof File ? openFile(given) : undefined;
      if (manage === 'gather') return gather();
      if (manage === 'dune' && dune) return open(dune, [['Rename', () => renameDune(dune)], ['Choose mirages', () => gather(dune)], ['Put it in the store', () => offerDune(dune)], ['Take apart', () => flatten(dune)]], x, y);
      if (manage !== 'deck' || typeof file !== 'string' || !DECK.test(file)) return;
      const now = text.decode(await read(LIST)), at = find(now, file);
      if (!at) return toast('Bardi could not read this mirage in your list.');
      const one = { file, title: titleIn(now, file) || file.slice(6, -5), there: online.map(place => ({ ...place, has: place.has(file).catch(() => false) })) };
      open(one.title, [['Rename', () => rename(one)], ['Duplicate', () => copy(one)], [duneIn(now, file) ? 'Move' : 'Put in a dune', () => place(one)], ['Delete', () => remove(one), 'warn']], x, y);
    },
  };
}
