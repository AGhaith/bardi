import { AGENTS, GRILL, LOOKS, STILL, blocks, models, picked, plain, questions, reader, where, STARTED } from './agents.js';
import { startBackup } from './backup.js';
import { LARGEST, MOST, prepare, tell, used, fromPaths } from './attach.js';
import { PEN, dropChat, keepChat, nameFor, newest, readChats, startList } from './chats.js';
import { entryOf, listAll, swap, titled, titleIn } from './list.js';
import { startOpened } from './opened.js';
import { startShare } from './share.js';
import { startManage } from './manage.js';
import { mute, muted, play } from './sound.js';
import { startStore } from './store.js';
import { startUpdate } from './update.js';
import { newDeck } from './newdeck.js';
import { lookPage, swatch } from './lookmaker.js';
import { decode, fromChat, same, toChat } from './looks.js';
import { startLooks } from './lookspage.js';
import { fine, looking, pictures, sees, show as seen, touched } from './look.js';
import { slidesOf, waiting } from './waiting.js';
import { welcome } from './welcome.js';

const { invoke, Channel } = window.__TAURI__.core, { listen } = window.__TAURI__.event;
const $ = id => document.getElementById(id);
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
document.documentElement.classList.toggle('mac', navigator.platform.startsWith('Mac'));

// ---------- the deck on screen ----------
let deck = $('deck'), coming = null, going = false; // `coming`: the same page, loading behind it. `going`: a mirage was clicked and is not there yet
const home = await invoke('server_url'), origin = new URL(home).origin;
const say = word => deck.contentWindow.postMessage(word, origin);
let at = { path: '/', slide: 1, picked: [] }, title = 'Bardi', showing = null; // the open panel
let store = null, file = null, looksPage = null; // three pages that can lie over the deck
const bardi = invoke('plugin:app|version');
const calm = matchMedia('(prefers-reduced-motion: reduce)'), EASE = 'cubic-bezier(.32, .72, 0, 1)';
const head = () => {
  const name = looksPage?.open ? 'Your looks' : store?.open ? 'Mirage store' : file?.open ? 'Mirage file' : title;
  if (name !== $('title').textContent) { $('title').textContent = name; $('title').animate([{ opacity: 0 }, {}], { duration: 220, easing: 'ease' }); }
  $('share-tab').hidden = !!looksPage?.open || !!store?.open || !!file?.open || !at.path.startsWith('/decks/');
};
// what "this" means in a message
const about = () => {
  const [one, ...more] = at.picked;
  $('about').lastElementChild.textContent = `Slide ${at.slide}${more.length ? `, ${at.picked.length} things selected` : one ? `, ${one.words ? `“${one.words}”` : 'one thing'} selected` : ''}`;
};
// the app around a deck wears the accent of its slide, checked there (kit.js) to be readable. The menu and the store stay sand
var accents = null; // `var`: as `sea`
const byHand = new Set(); // decks the person edited during the answer at work
function tint() {
  const on = at.path.startsWith('/decks/') && !deck.hidden ? accents : null;
  for (const [name, key] of [['--accent', 'accent'], ['--fill', 'fill'], ['--on-fill', 'ink']]) {
    if (/^\d{1,3} \d{1,3} \d{1,3}$/.test(on?.[key])) document.documentElement.style.setProperty(name, `rgb(${on[key]})`);
    else document.documentElement.style.removeProperty(name);
  }
}
addEventListener('message', e => {
  if (e.origin !== origin) return;
  if (leaving && e.source === leaving.contentWindow && /^decks\/[^/]+\.html$/.test(e.data?.going)) return visit(home + e.data.going); // clicked in the very moment the newer menu took over
  if (e.data?.looks === 'list') return void manage.looks.all().then(looks => e.source.postMessage({ looks }, origin), () => {}); // also asked by a newer version that is not on screen yet
  if (e.source !== deck.contentWindow) return;
  if (e.data?.updates && at.path === '/') return updates();
  if (e.data?.manage && at.path === '/') return void manage.heard(e.data).catch(() => {});
  if (e.data?.looks && at.path.startsWith('/decks/')) return void manage.look(e.data).catch(() => {});
  if (e.data?.picked) { const was = at.slide; at.slide = Math.max(1, parseInt(e.data.slide, 10) || 1); at.picked = picked(e.data.picked); if (sea && (at.picked.length || at.slide !== was && at.slide !== sea.edit)) sea.free = true; if (sea) sea.see?.(at.path === '/' + sea.file && sea.edit !== at.slide ? sea.edit : 0); return about(); }
  if (typeof e.data?.saved === 'string') return void (busy && byHand.add(decodeURIComponent(e.data.saved).slice(1)));
  if (e.data?.here) return void leave(leaving, e.data.gone);
  if (e.data?.again) return say('reload');
  if (e.data?.going) { going = true; coming?.remove(); coming = still = null; return; } // a mirage was clicked: a newer menu must not come in its place
  if (e.data?.renew) return going || renew(e.data.version);
  if (e.data && 'still' in Object(e.data)) return still?.(e.data.still);
  if (e.data?.page === true) return say('send');
  if (typeof e.data?.page === 'string') { // Export web page: the app asks where it goes
    return void invoke('save_deck', new TextEncoder().encode(e.data.page), { headers: { name: encodeURIComponent(e.data.name) } }).then(name => say({ filed: name || '' }), why => say({ filed: '', wrong: why?.message || String(why) }));
  }
  if (e.data?.accents) { accents = e.data.accents; return tint(); }
  if (typeof e.data?.bardi !== 'string') return;
  going = false;
  requestAnimationFrame(() => stir(true)); // a deck that was loaded again shows its water again
  const url = new URL(e.data.bardi, origin);
  const was = at.path.startsWith('/decks/'), before = at.path;
  at = { path: decodeURIComponent(url.pathname).replace(/^\/index\.html$/, '/'), slide: parseInt(url.hash.slice(1), 10) || 1, picked: at.path === decodeURIComponent(url.pathname) ? at.picked : [] };
  const inDeck = at.path.startsWith('/decks/');
  if (at.path === '/') bardi.then(version => { if (at.path === '/') say({ version }); });
  title = inDeck ? e.data.title : 'Your mirages';
  $('about').hidden = !inDeck;
  if (was !== inDeck && log.querySelector('.hello')) hello();
  if (at.path !== before) { const stays = along === at.path; if (inDeck) follow(at.path); settle(stays); }
  offer();
  head();
  if (showing === 'share') { if (inDeck) share.show(at.path.slice(1)); else show('share'); }
  about();
  tint();
  document.documentElement.dataset.theme = e.data.theme === 'light' ? 'light' : 'dark';
});
let lost = false; // the chats could not be read: then their files must stay
let kept = await readChats().catch(() => { lost = true; return []; }); // before the deck loads: from then on nothing below may wait
for (const own of kept) if (own.cut) { own.turns.push(own.cut); delete own.cut; keepChat(own).catch(() => {}); } // the app closed during an answer
const LIST = 'decks/list.js', source = async path => new TextDecoder().decode(new Uint8Array(await invoke('read_file', { path }))), readList = () => source(LIST);
await listAll(invoke).catch(() => {}); // the menu itself says when the list cannot be read
let names = await readList().catch(() => ''); // decks/list.js as it was last read
// goes to another page
const visit = url => { going = false; coming?.remove(); coming = null; deck.src = url; };
let leaving = null; // the menu before a change, on top until the new one looks the same
const leave = async (old, gone = []) => {
  if (!old || leaving !== old) return;
  leaving = null;
  if (gone.length) { old.contentWindow.postMessage({ leave: gone }, origin); await new Promise(done => setTimeout(done, 180)); }
  old.remove();
  say('glide');
};
// shows the new version of the page on screen: it loads behind this one, which leaves when the new one is drawn
let still = null; // hears from the page on screen, just before it leaves
const renew = (version, again = 0) => {
  coming?.remove();
  still = null;
  const next = coming = make('iframe', { title: deck.title, allow: deck.allow, className: 'deck', hidden: deck.hidden }), path = at.path;
  next.src = home + path.slice(1) + (at.slide > 1 ? `#${at.slide}` : '');
  const swap = () => {
    if (coming !== next) return;
    coming = still = null;
    if (at.path !== path) return next.remove(); // the person went somewhere else
    const old = deck, focused = document.activeElement === old;
    old.removeAttribute('id');
    old.classList.add('was');
    next.id = 'deck';
    next.hidden = old.hidden;
    deck = next;
    deck.addEventListener('load', rest);
    if (focused) deck.focus({ preventScroll: true });
    say('where');
    if (path === '/') { leaving = old; say('shown'); return void setTimeout(() => leave(old), 1500); } // its cards glide (index.html)
    setTimeout(() => { old.classList.add('gone'); setTimeout(() => old.remove(), 260); }, 450); // the water needs a moment to be there too
  };
  // what was changed on the old page meanwhile is saved first, and is not in the new one yet: then it loads once more
  next.addEventListener('load', () => {
    if (coming !== next) return;
    still = now => now === version || again > 2 ? swap() : renew(now, again + 1);
    say('still');
    setTimeout(swap, 3000); // no answer
  }, { once: true });
  deck.before(next);
};
deck.src = home;
const shown = new Promise(done => deck.addEventListener('load', () => done(invoke('show_window')), { once: true }));
$('home').onclick = () => { shop(false); visit(home); deck.focus(); };
// the page hears its keys (/ to search, D for light or dark) without a click first
const rest = () => { if (document.activeElement === document.body) deck.focus({ preventScroll: true }); };
deck.addEventListener('load', rest);
$('folder').onclick = () => invoke('open_folder');
$('theme').onclick = () => { play('tap'); say(deck.hidden ? 'theme-hidden' : 'theme'); }; // the page on screen keeps the choice and answers with it (theme.js)
const drawSound = () => $('sound').setAttribute('aria-pressed', !muted());
$('sound').onclick = () => { mute(!muted()); drawSound(); play('change', 2); };
drawSound();
let along = ''; // a deck that is opened by the chat on screen, which then stays
const openDeck = (path, mine = false) => { shop(false); if (at.path !== '/' + path) along = mine ? '/' + path : ''; visit(home + path); };
const lay = open => { // the page with the looks. The mirages are under it, never one of them: a message from here is about looks
  if (open === looksPage.open) return;
  if (open) {
    shop(false);
    if (file.open) file.close();
    if (at.path !== '/') visit(home);
    if (showing === 'share') show('share');
    looksPage.show();
    if (chat.turns.length && !ofLooks(chat)) { chat = newest(kept).find(ofLooks) || blank(); chat.unread = false; notice(''); remember(); }
  } else looksPage.hide();
  deck.hidden = open;
  tint();
  $('looks-tab').setAttribute('aria-expanded', open);
  head();
  if (!$('chats').hidden) flip(false, false);
  draw();
};
const shop = open => {
  if (looksPage?.open) lay(false);
  if (open === !!store?.open && !file?.open) return;
  if (file?.open) file.close();
  if (open) { if (showing === 'share') show('share'); store.show(); } else store?.hide();
  deck.hidden = open;
  tint();
  $('store-tab').setAttribute('aria-expanded', open);
  head();
};
$('looks-tab').onclick = () => { play('tap'); lay(!looksPage.open); };
$('store-tab').onclick = () => { play('tap'); shop(!store.open); };

// ---------- the panel ----------
const panel = $('panel');
const show = (name, focus = true) => {
  showing = showing === name ? null : name;
  if (showing) for (const name of ['chat', 'backup', 'share', 'update']) $(name).hidden = showing !== name;
  document.body.classList.toggle('open', !!showing);
  panel.inert = !showing;
  for (const tab of ['chat', 'backup', 'share', 'update']) $(`${tab}-tab`).setAttribute('aria-expanded', showing === tab);
  if (showing === 'chat') { if (focus) $('text').focus({ preventScroll: true }); ready().then(yes => yes && loadModels()); }
};
$('chat-tab').onclick = () => { play('tap'); show('chat'); };
$('backup-tab').onclick = () => { play('tap'); show('backup'); };
$('share-tab').onclick = () => { play('tap'); show('share'); if (showing) share.show(at.path.slice(1)); };

$('update-tab').onclick = () => { play('tap'); show('update'); };
// Escape goes one step back: out of the panel, from a store deck to the store, from the store to the decks. A form keeps its own Escape.
addEventListener('keydown', e => {
  const on = e.target, inPanel = panel.contains(on);
  if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || document.querySelector('dialog[open]') || on.closest?.('form:not(#ask)') || on.type === 'search' && on.value) return;
  if (showing && !panel.inert && (inPanel || !store.open && !file.open && !looksPage.open)) { const tab = $(`${showing}-tab`); show(showing); tab.focus(); }
  else if (looksPage.open) { lay(false); $('looks-tab').focus(); }
  else if (store.open && !store.back()) { shop(false); $('store-tab').focus(); }
});

// ---------- pages that draw themselves again ----------
// the pressed button is gone after that: the keyboard goes on from its successor, or from the page itself, and a screen reader hears what is going on
let held = null; // { el, words }: what had the keyboard last
addEventListener('focusin', e => { held = { el: e.target, words: e.target.textContent }; });
addEventListener('pointerdown', () => { held = null; }, true);
for (const id of ['share', 'backup', 'update', 'store', 'opened']) {
  const page = $(id);
  page.tabIndex = -1;
  new MutationObserver(changes => {
    const words = changes.flatMap(c => [...c.addedNodes]).flatMap(n => n.nodeType !== 1 ? [] : n.matches('.wait') ? [n] : [...n.querySelectorAll('.wait')]).at(-1)?.textContent;
    if (words) $('said').textContent = words;
    if (!held || held.el.isConnected || page.hidden || document.activeElement !== document.body || !changes.some(c => [...c.removedNodes].some(n => n.contains(held.el)))) return;
    (held.words && [...page.querySelectorAll('button:not(:disabled)')].find(b => b.textContent === held.words) || page).focus({ preventScroll: true });
  }).observe(page, { childList: true, subtree: true });
}

// ---------- chat ----------
const log = $('log'), text = $('text'), send = $('send');
// one conversation, whoever answers: `sessions` holds each agent's own thread and how many turns it has seen
let decided = !!localStorage.getItem('chat'); // until then the chat takes an assistant that is installed
const blank = () => ({ id: crypto.randomUUID(), title: '', deck: '', at: Date.now(), turns: [], sessions: {} });
const use = { agent: 'claude', model: {} }; // for every chat
let old = {}, busy = null; // the chat that is being answered
try { old = JSON.parse(localStorage.getItem('chat')) || {}; use.agent = AGENTS[old.agent] ? old.agent : use.agent; use.model = old.model || {}; } catch { /* start fresh */ }
let chat = kept.find(c => c.id === old.now) || blank();
const remember = (own = chat) => {
  try { localStorage.setItem('chat', JSON.stringify({ ...use, now: chat.id })); } catch { /* full: the chat still works */ }
  if (!own.turns.length || own.gone) return Promise.resolve();
  if (!kept.includes(own)) kept.push(own);
  return keepChat(own).catch(() => {}); // it is still here until the app closes
};
if (old.turns?.length) { // up to 1.0.1 there was one chat, kept with the choice of assistant
  Object.assign(chat, { title: nameFor(old.turns[0].text), turns: old.turns, sessions: old.sessions || {} });
  kept.push(chat);
  keepChat(chat).then(() => remember(), () => {});
}
const pinned = () => log.scrollHeight - log.scrollTop - log.clientHeight < 60;
let atEnd = true; // the log gets shorter when a message waits or the box grows: the newest words stay in sight
log.addEventListener('scroll', () => { atEnd = pinned(); }, { passive: true });
new ResizeObserver(() => { if (atEnd) log.scrollTop = log.scrollHeight; }).observe(log);
const add = el => { const stay = pinned(); log.querySelector('.hello')?.remove(); log.append(el); if (stay) log.scrollTop = log.scrollHeight; return el; };

// built as elements, so nothing an agent writes can become markup
const inline = raw => raw.split(/(\*\*[^*\n]+\*\*|\*[^\s*][^*\n]*\*|`[^`\n]+`|\[[^\]\n]+\]\([^)\s]+\))/).map(part =>
  /^\*\*.+\*\*$/.test(part) ? make('strong', { textContent: part.slice(2, -2) }) : /^\*.+\*$/.test(part) ? make('em', { textContent: part.slice(1, -1) }) : /^`.+`$/.test(part) ? make('code', { textContent: part.slice(1, -1) })
    : /^\[.+\]\(.+\)$/.test(part) ? part.slice(1, part.indexOf('](')) : part);
const write = (el, raw) => blocks(raw).forEach((block, k) => {
  const now = JSON.stringify(block), old = el.children[k];
  if (old?.source === now) return; // only the end of a growing answer changes
  const fresh = block.tag === 'pre' ? make('pre', {}, make('code', { textContent: block.text }))
    : block.rows ? make('div', { className: 'rows', tabIndex: 0 }, make('table', {}, ...block.rows.map((row, n) => make('tr', {}, ...row.map(cell => make(n ? 'td' : 'th', { dir: 'auto' }, ...inline(cell)))))))
    : block.items ? make(block.tag, block.start ? { start: block.start } : {}, ...block.items.map(i => make('li', {}, ...inline(i)))) : make({ h: 'h3', quote: 'blockquote' }[block.tag] || 'p', {}, ...inline(block.text));
  fresh.source = now;
  if (old) old.replaceWith(fresh); else el.append(fresh);
});
const called = path => titleIn(names, path) || path.slice(6, -5); // nobody has to know the files
const fileRow = file => make('button', { className: 'file', title: `Open “${called(file)}”`, onclick: () => openDeck(file, true) }, make('span', { textContent: called(file), dir: 'auto' }), make('em', { textContent: 'Open' }));
const FOLDER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 18.5v-13h6l2 2.5h9v10.5z"/></svg>', FILE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7l5 5v12H7zM14 3.5v5h5"/></svg>', CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg>';
const chip = given => {
  const el = make('li', { className: given.kind === 'video' ? 'chip video' : 'chip', title: given.away ? `${given.name} is on the computer where you attached it` : given.name }), face = make('i');
  if (given.thumb) face.style.backgroundImage = `url("${given.thumb}")`; else face.innerHTML = given.kind === 'folder' ? FOLDER : FILE;
  el.append(face, make('span', { textContent: given.name }));
  return el;
};
const you = turn => {
  const el = make('div', { className: 'you' });
  if (turn.given?.length) el.append(make('ul', { className: 'given', ariaLabel: 'Attached files' }, ...turn.given.map(chip)));
  if (turn.text) el.append(make('p', { textContent: turn.text }));
  return el;
};
const answer = turn => {
  const body = make('div', { className: 'body' });
  write(body, questions(turn.text).text);
  return make('div', { className: 'answer' }, make('div', { className: 'by', textContent: 'Bardi', title: `With ${AGENTS[turn.who]?.name || turn.who}` }), body);
};
const undoRow = turn => {
  const row = make('div', { className: 'undo' });
  // a whole version goes back, so what was changed after this answer goes with it: that takes a second click
  const since = async () => { const now = await stamps(); return Object.entries(turn.stamps || {}).some(([f, stamp]) => now.get(f) !== stamp); };
  const fill = () => row.replaceChildren(...(turn.undone ? [make('span', { textContent: 'Changes undone.' })] : []), make('button', { textContent: turn.undone ? 'Bring them back' : 'Undo changes', onclick: async e => {
    if (busy) return;
    e.target.disabled = true;
    const mixed = turn.mixed && !turn.undone;
    if (mixed || await since().catch(() => false)) {
      row.replaceChildren(make('span', { textContent: mixed ? 'Your edits are undone too.' : 'Later changes are undone too.' }), make('button', { textContent: turn.undone ? 'Bring back anyway' : 'Undo all', onclick: go }), make('button', { textContent: 'Keep them', onclick: () => { fill(); row.querySelector('button').focus(); } }));
      row.querySelector('button').focus();
    } else go(e);
  } }));
  const go = async e => {
    if (busy) return;
    e.target.disabled = true;
    try {
      // the menu may have changed since: then only the entries this answer changed go back. Answers saved by 1.0.1 have no `menu`
      const list = await readList(), whole = turn.listed && (!turn.menu || turn.list === (await stamps()).get(LIST)), paths = Object.keys(turn.menu || {});
      const next = whole ? list : paths.reduce((text, path) => swap(text, path, turn.menu[path]), list);
      const pages = new Map(await Promise.all(turn.files.filter(f => f !== LIST).map(async f => [f, await source(f).catch(() => '')])));
      turn.version = await invoke('restore_version', { version: turn.version, files: [...turn.files, ...(whole ? [LIST] : [])] });
      if (next !== list) await invoke('write_file', new TextEncoder().encode(next), { headers: { path: encodeURIComponent(LIST) } });
      await listAll(invoke);
      names = await readList();
      for (const [f, page] of pages) { const name = titleIn(names, f); if (page && name && titled(page, name) === page) await retitle(f, name).catch(() => {}); } // renamed since: the page keeps the name the menu has
      if (turn.menu) { turn.menu = Object.fromEntries(paths.map(path => [path, entryOf(list, path)])); if (whole) turn.list = (await stamps()).get(LIST); }
      turn.undone = !turn.undone;
      if (turn.stamps) { const now = await stamps(); turn.stamps = Object.fromEntries(Object.keys(turn.stamps).map(f => [f, now.get(f)])); }
      play(turn.undone ? 'stop' : 'change', 3);
      remember();
      fill();
      if (turn.files.includes(at.path.slice(1)) && !(await stamps()).has(at.path.slice(1))) visit(home); // the open deck is gone
      else if (at.path === '/' || turn.files.includes(at.path.slice(1))) say('reload');
    } catch (why) { row.replaceChildren(make('span', { className: 'error', textContent: String(why) })); }
  };
  fill();
  return row;
};
// the questions of an answer, one after another: pick with A to D, the arrows, or own words. What was picked is sent as a message
const card = asks => {
  const el = make('div', { className: 'card', role: 'group', ariaLabel: 'Questions from Bardi' }), given = [];
  let k = 0;
  el.asks = asks;
  const pick = words => {
    if (el.sent) return;
    given[k] = words;
    play('tap');
    if (++k < asks.length) return fill(true);
    el.sent = true;
    submit(asks.map((q, n) => `${q.ask}\n${given[n]}`).join('\n\n'), true).then(yes => { if (!yes) { el.sent = false; k--; } });
  };
  const fill = focus => {
    const { ask, options, best } = asks[k], own = make('input', { placeholder: 'Or write your own answer', ariaLabel: 'Your own answer', autocomplete: 'off', value: options.includes(given[k]) || given[k] === 'You decide' ? '' : given[k] || '' });
    const go = make('button', { type: 'submit', title: 'Answer', ariaLabel: 'Answer' });
    go.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
    el.replaceChildren(make('p', { className: 'ask' }, ...(asks.length > 1 ? [make('small', { textContent: `${k + 1} of ${asks.length}` })] : []), make('b', { textContent: ask })),
      ...options.map((words, n) => make('button', { type: 'button', className: 'choice', onclick: () => pick(words) }, make('kbd', { textContent: 'ABCD'[n] }), make('span', {}, words, ...(n === best ? [' ', make('small', { textContent: 'Recommended' })] : [])))),
      make('form', { onsubmit: e => { e.preventDefault(); if (own.value.trim()) pick(own.value.trim()); } }, own, go),
      make('div', { className: 'foot' }, ...(k ? [make('button', { type: 'button', textContent: 'Back', onclick: () => { k--; play('tap'); fill(true); } })] : []), make('button', { type: 'button', textContent: 'You decide', onclick: () => pick('You decide') })));
    [...el.querySelectorAll('.choice')].forEach((b, n) => b.setAttribute('aria-pressed', given[k] === options[n]));
    if (!calm.matches && focus) el.animate([{ opacity: .2, transform: 'translateX(10px)' }, {}], { duration: 200, easing: EASE });
    if (focus) el.focusFirst();
  };
  el.focusFirst = () => (el.querySelector('[aria-pressed="true"]') || el.querySelectorAll('.choice')[asks[k].best] || el.querySelector('.choice, input')).focus({ preventScroll: true }); // Enter takes what was chosen before, or what is recommended
  el.onkeydown = e => {
    if (e.target.tagName === 'INPUT' && !['ArrowUp', 'ArrowDown'].includes(e.key) || e.metaKey || e.ctrlKey || e.altKey) return;
    const all = [...el.querySelectorAll('.choice, input')], n = 'abcd'.indexOf(e.key.toLowerCase()), step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) { e.preventDefault(); all[(all.indexOf(e.target) + step + all.length) % all.length].focus(); }
    else if (n >= 0 && all[n]?.matches('.choice')) { e.preventDefault(); all[n].click(); }
  };
  fill(false);
  return el;
};
// a look the chat made: how it looks, and what can be done with it now
const ofLooks = own => !own.deck && !!(own.looks || own.turns.some(t => t.who !== 'you' && questions(t.text).looks.length));
let maker = null; // the page where a look is made, while it has the chat in it
const talk = (host, its) => {
  const box = $('chat'), was = { chat, words: text.value, adding, typed, hidden: box.hidden };
  maker = its;
  text.value = '';
  adding = [];
  typed = null;
  chat = its.was && newest(kept).find(c => ofLooks(c) && c.turns.some(t => t.who !== 'you' && questions(t.text).looks.some(l => l?.name === its.was))) || blank(); // a changed look goes on in the chat that made it
  chat.unread = false;
  notice('');
  box.hidden = false;
  host.append(box);
  flip(false, false);
  drawAdding();
  draw();
  ready().then(yes => yes && loadModels());
  return () => {
    if (maker !== its) return;
    maker = null;
    panel.prepend(box);
    box.hidden = was.hidden;
    chat = was.chat.gone ? blank() : was.chat;
    ({ adding, typed } = was);
    text.value = was.words;
    notice('');
    drawAdding();
    draw();
  };
};
const lookCard = (said, made) => {
  const row = make('div', { className: 'row' }), el = make('div', { className: 'made-look', role: 'group', ariaLabel: `The look “${made.name}”` }, make('div', { className: 'cover' }, swatch({ make, look: made.look })), make('b', { textContent: made.name, dir: 'auto' }), row);
  const does = (words, act) => make('button', { type: 'button', textContent: words, onclick: async () => { play('tap'); row.querySelector('.error')?.remove(); try { await act(); } catch (why) { row.append(make('span', { className: 'error', textContent: why?.message || String(why) })); } } });
  el.fill = all => {
    const old = all.find(l => l.name.toLowerCase() === made.name.toLowerCase()), now = old && fromChat(said, decode(old.look)), saved = all.find(l => same(l.look, now?.look || made.look));
    el.querySelector('.leaf').replaceWith(swatch({ make, look: (now || made).look }));
    if (maker) return row.replaceChildren(does('Use this one', () => maker?.wear(said)));
    row.replaceChildren(...(saved ? [make('span', { className: 'quiet', textContent: 'In your looks' }), ...(at.path.startsWith('/decks/') && !deck.hidden ? [does('Put it on this mirage', () => say({ looks: all, dress: saved.look }))] : []), ...(looksPage.open ? [] : [does('Your looks', () => lay(true))])]
      : [does(old ? 'Use this version' : 'Save look', () => manage.looks.save(now || made))]));
  };
  manage.looks.all().then(el.fill, () => {});
  return el;
};
const asked = asks => make('ul', { className: 'asked' }, ...asks.map(q => make('li', { textContent: q.ask })));
const finish = (el, turn, last = true, next = '') => { // `next`: what was said after it
  const { asks, looks } = questions(turn.text), open = last && !turn.failed && !turn.stopped;
  for (const said of looks) { const made = fromChat(said); if (made) el.append(lookCard(said, made)); }
  if (asks.length && (open || !next.startsWith(asks[0].ask))) el.append(open ? card(asks) : asked(asks));
  if (turn.files?.length) el.append(make('div', { className: 'files' }, ...turn.files.map(fileRow)), ...(turn.version ? [undoRow(turn)] : []));
  if (turn.mended) el.append(make('p', { className: 'quiet', textContent: 'A change to Bardi itself was undone. Chat can only change your mirages.' }));
  if (turn.failed) el.append(make('p', { className: 'error', textContent: plain(turn.who, turn.failed), title: turn.failed }));
  if (turn.stopped) el.append(make('p', { className: 'quiet', textContent: 'Stopped.' }));
};
const draw = () => {
  mark();
  if (chat.turns.length) {
    log.replaceChildren(...chat.turns.map((turn, k, all) => { if (turn.who === 'you') return you(turn); const el = answer(turn); finish(el, turn, k === all.length - 1 && !chat.live, all[k + 1]?.text); return el; }), ...(chat.live ? [chat.live] : []));
    log.scrollTop = log.scrollHeight;
  } else hello();
};
// what depends on which chat is open and which one is being answered
const mark = () => {
  const mine = !!busy && busy === chat;
  $('fresh').hidden = !chat.turns.length;
  $('chats-tab').children[1].textContent = $('chats').hidden ? chat.title || 'New chat' : 'All chats';
  $('chats-dot').hidden = !kept.some(c => c.unread);
  document.body.classList.toggle('busy', mine);
  Object.assign(send, { title: mine ? 'Stop' : 'Send' }).setAttribute('aria-label', send.title);
  text.placeholder = mine ? 'Add a message for after this one' : maker || looksPage?.open ? 'Describe a look' : 'Ask for a mirage or a change';
  drawQueue();
  offer();
};
// a deck opens with its latest chat, or a new one
function follow(path) {
  const stays = along === path, file = path.slice(1);
  along = '';
  if (stays) return;
  const last = chat.deck === file && chat.turns.length ? chat : newest(kept).find(c => c.deck === file);
  if (last !== chat && (last || chat.turns.length || line.some(m => m.own === chat))) {
    chat = last || blank();
    chat.unread = false;
    notice('');
    remember();
    draw();
    if (!$('chats').hidden) flip(false, false);
  }
  if (last && !showing) show('chat', false); // the keys stay with the deck
}
// the deck on screen has another chat than this one
function offer() {
  const path = at.path.startsWith('/decks/') && at.path.slice(1), last = path && chat.deck !== path && newest(kept).find(c => c.deck === path && c !== chat);
  $('resume').hidden = !last || busy === chat;
  if (last) { $('resume').replaceChildren(make('span', { textContent: 'This mirage’s last chat' }), make('b', { textContent: last.title })); $('resume').onclick = () => openChat(last); }
}

// ---------- all chats ----------
// what the sync between computers may do with the chats here (chatsync.js)
const synced = {
  ready: () => !lost,
  all: () => kept,
  skip: own => own === busy || line.some(m => m.own === own),
  put: (next, old) => {
    if (old) Object.assign(old, next); else kept.push(old = next);
    keepChat(old).catch(() => {});
    redraw(old);
  },
  drop: own => {
    own.gone = true;
    kept = kept.filter(c => c !== own);
    dropChat(own.id).then(tidy).catch(() => {});
    if (own === chat) { chat = blank(); remember(); }
    redraw(own === chat || !chat.turns.length ? chat : own);
  },
  deleted: { // ids, kept until the server knows
    ids: () => { try { return JSON.parse(localStorage.getItem('chats-deleted')) || []; } catch { return []; } },
    set: ids => { try { if (ids.length) localStorage.setItem('chats-deleted', JSON.stringify(ids)); else localStorage.removeItem('chats-deleted'); } catch { /* full */ } },
    has(id) { return this.ids().includes(id); },
    add(id) { if (account.user()?.chats) this.set([...this.ids(), id]); },
    delete(id) { this.set(this.ids().filter(i => i !== id)); },
    [Symbol.iterator]() { return this.ids()[Symbol.iterator](); },
  },
};
// a chat changed from outside; what somebody is typing or reading stays where it is
const redraw = own => {
  if (own === chat) { const from = log.scrollTop, end = pinned(); draw(); if (!end) log.scrollTop = from; } else mark();
  if (!$('chats').hidden && !$('chats').contains(document.activeElement)) chats.draw();
};
const chats = startList({ make, root: $('chats'), chats: () => kept, current: () => chat, answering: () => busy, deckName: path => path && called(path), open: own => openChat(own),
  rename: (own, title) => { own.title = title; remember(own); mark(); },
  remove: own => {
    own.gone = true;
    line = line.filter(m => m.own !== own);
    if (busy === own) { stopped = true; invoke('chat_stop'); }
    kept = kept.filter(c => c !== own);
    synced.deleted.add(own.id);
    dropChat(own.id).then(tidy).catch(() => {});
    play('stop');
    if (own === chat) { chat = blank(); remember(); draw(); } else mark();
  } });
const flip = async (open, focus = true) => {
  if (open) names = await readList().catch(() => '');
  $('chats').hidden = !open;
  $('chat').classList.toggle('listing', open);
  $('chats-tab').setAttribute('aria-expanded', open);
  mark();
  if (open) { chats.clear(); chats.draw(); chats.focus(); } else if (focus) text.focus({ preventScroll: true });
};
$('chats-tab').onclick = () => { play('tap'); flip($('chats').hidden); };
$('chats').addEventListener('keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented && !(e.target.type === 'search' && e.target.value)) { e.preventDefault(); flip(false); $('chats-tab').focus(); } });
async function openChat(own) {
  play('tap');
  chat = own;
  own.unread = false;
  notice('');
  remember();
  draw();
  flip(false);
  ready().then(yes => yes && loadModels());
  if (ofLooks(own)) return lay(true);
  if (!own.deck || at.path === '/' + own.deck && !store?.open && !file?.open) return;
  if ((await stamps()).has(own.deck)) { if (own === chat) openDeck(own.deck, true); }
  else if (own === chat) add(make('p', { className: 'quiet', textContent: 'The mirage of this chat is no longer in your mirages.' }));
}
// an empty chat asks about what is open: all decks, or one
function hello() {
  const [ask, how, ...ideas] = maker || looksPage?.open
    ? ['What should your look feel like?', `Name a place, a mood, a brand or a picture. ${maker ? 'You see it on the slides.' : 'It lands on this page, ready for any mirage.'}`, 'A look like a rainy night in Tokyo, with neon on wet streets', 'A calm look like an old library in the morning']
    : at.path.startsWith('/decks/')
    ? ['What should this mirage say?', 'Ask for slides, other words or another look. You see every edit as it happens.', 'Add a slide that compares two things side by side', 'Make the opening slide fill the whole screen']
    : ['What should your next mirage be about?', 'Describe it, or open a mirage and ask for a change. You see every edit as it happens.', 'Make a 10-slide mirage about how coffee is made, for people who have only had instant', 'Make a 5-slide mirage that explains gravity to children'];
  log.replaceChildren(make('div', { className: 'hello' }, make('h2', { textContent: ask }), make('p', { textContent: how }),
    ...ideas.map(t => make('button', { textContent: t, onclick: () => { text.value = t; grow(); text.focus(); } }))));
}

// ---------- which agent, which model ----------
const menu = $('menu'), pick = $('pick'), lists = {}, states = {};
const label = () => {
  const id = use.model[use.agent] || '', m = (lists[use.agent] || models(use.agent, '')).find(m => m.id === id);
  pick.children[0].textContent = AGENTS[use.agent].name;
  pick.children[1].textContent = m?.now || m?.name || id;
  pick.setAttribute('aria-label', `Agent and model: ${pick.children[0].textContent}, ${pick.children[1].textContent}`);
};
const option = (on, props, ...kids) => { const el = make('button', { type: 'button', tabIndex: on ? 0 : -1, ...props }, ...kids); return el; };
const drawMenu = () => {
  $('agents').replaceChildren(...Object.entries(AGENTS).map(([id, a]) => {
    const on = id === use.agent, el = option(on, { onclick: e => { play('tap'); decided = true; use.agent = id; remember(); label(); drawMenu(); $('agents').querySelector('[aria-checked="true"]').focus(); ready(); loadModels(); if (e.detail && ['missing', 'signed-out'].includes(states[id])) closeMenu(); } }, // the notice under the menu says what to do; arrow keys keep going
      make('b', { textContent: a.name }), make('small', { textContent: { missing: 'Not installed', 'signed-out': 'Not signed in' }[states[id]] || a.maker }));
    el.setAttribute('role', 'radio');
    el.setAttribute('aria-checked', on);
    return el;
  }));
  const list = lists[use.agent] || models(use.agent, ''), chosen = use.model[use.agent] || '';
  $('models').replaceChildren(...list.map(m => {
    const on = m.id === chosen, el = option(on, { onclick: () => { play('tap'); use.model[use.agent] = m.id; remember(); label(); closeMenu(); } }, make('span', { textContent: m.name }), make('small', { textContent: m.context ? `${Math.round(m.context / 1000)}K context` : '' }), make('small', { className: 'for', textContent: m.id ? m.about || '' : `${AGENTS[use.agent].name} chooses${m.now ? `. Now ${m.now}` : ''}` }));
    if (m.id) el.title = m.id;
    el.setAttribute('role', 'option');
    el.setAttribute('aria-selected', on);
    return el;
  }));
  if (!$('models').querySelector('[tabindex="0"]')) $('models').firstChild.tabIndex = 0;
  $('models').querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
};
const loadModels = async () => {
  const agent = use.agent;
  if (lists[agent]) return;
  $('models').ariaBusy = 'true';
  const raw = await invoke('agent_models', { agent }).catch(() => '');
  if (raw) lists[agent] = models(agent, raw); // else asked again next time
  if (agent !== use.agent) return;
  $('models').ariaBusy = 'false';
  label();
  if (!menu.hidden) { const inside = ['agents', 'models'].find(id => $(id).contains(document.activeElement)); drawMenu(); if (inside) $(inside).querySelector('[tabindex="0"]').focus(); }
};
const closeMenu = (focus = true) => { menu.hidden = true; pick.setAttribute('aria-expanded', 'false'); if (focus) text.focus(); };
pick.onclick = () => {
  if (!menu.hidden) return closeMenu();
  menu.style.setProperty('--room', `${$('ask').getBoundingClientRect().top - $('panel').getBoundingClientRect().top - 88}px`); // above a long message, without the agents and the edges
  menu.hidden = false;
  pick.setAttribute('aria-expanded', 'true');
  drawMenu();
  loadModels();
  $('models').querySelector('[tabindex="0"]').focus();
  for (const id of Object.keys(AGENTS)) check(id).then(() => { if (!menu.hidden) $('agents').querySelectorAll('small').forEach((el, k) => { const a = Object.keys(AGENTS)[k]; el.textContent = { missing: 'Not installed', 'signed-out': 'Not signed in' }[states[a]] || AGENTS[a].maker; }); });
};
menu.addEventListener('keydown', e => {
  if (e.key === 'Escape') { e.stopPropagation(); return closeMenu(); }
  const group = e.target.closest('#agents, #models'), step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  if (!group || !step) return;
  e.preventDefault();
  const all = [...group.children], next = all[(all.indexOf(e.target) + step + all.length) % all.length];
  if (group.id === 'agents') next.click(); else next.focus();
});
addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && !pick.contains(e.target)) closeMenu(false); });
addEventListener('blur', () => { if (!menu.hidden && document.activeElement === deck) closeMenu(false); }); // a click in the deck

const check = async agent => (states[agent] = await invoke('agent_status', { agent }));
const notice = (words, ...actions) => {
  $('notice').hidden = !words;
  if (!words) return;
  $('notice').querySelector('p').textContent = words;
  $('notice').lastElementChild.replaceChildren(...actions.map(([textContent, onclick], k) => make('button', { textContent, onclick, className: k ? 'again' : 'main' })));
};
addEventListener('focus', async () => { // back from installing one; drawn again only if something changed, or a click on the way in is lost
  if ($('notice').hidden || states[use.agent] !== 'missing') return;
  const before = JSON.stringify(states);
  await Promise.all(Object.keys(AGENTS).map(check));
  if (JSON.stringify(states) !== before) { fetched = false; ready(); }
  else if (fetched) $('notice').querySelector('p').textContent = STILL; // the buttons stay as they are
});
let fetched = false; // went to download one
async function ready() {
  const agent = use.agent, { name, maker, app, get } = AGENTS[agent], state = await check(agent);
  if (agent !== use.agent) return false; // switched while we were asking
  if (state === 'missing' && !decided) {
    const ids = Object.keys(AGENTS), all = await Promise.all(ids.map(check)), other = ids.find((_, k) => all[k] === 'ready') || ids.find((_, k) => all[k] === 'signed-out');
    if (decided) return ready(); // picked while we were asking
    if (other) { use.agent = other; label(); return ready(); }
    notice('The chat needs an assistant on this computer: Claude Code, Codex or the Antigravity CLI. None is installed yet. You can make a mirage by hand without one.', ['New mirage', () => manage.heard({ manage: 'new' })], ['Choose an assistant', () => pick.click()]);
  } else if (state === 'missing') notice(`${name === app ? name : `${name} answers through ${app}, which`} is not installed on this computer. Install it from ${get}, then come back here.`, [`Get ${app}`, () => { fetched = true; invoke('open_page', { url: `https://${get}` }); }], ['Check again', ready]);
  else if (state === 'signed-out') notice(`Sign in to ${app} to start. Your browser opens ${maker}’s own page, and Bardi never sees your password.`, ['Sign in', async e => {
    e.target.disabled = true;
    e.target.textContent = 'Waiting for your browser';
    const problem = await invoke('agent_login', { agent }).then(() => '', String);
    if (await ready()) loadModels();
    else if (problem && agent === use.agent) $('notice').querySelector('p').textContent = `${problem} Try again, or run “${agent} ${agent === 'claude' ? 'auth login' : 'login'}” in a terminal.`;
  }]);
  else notice('');
  return state === 'ready';
}

// ---------- where the assistant works, shown in the deck ----------
// `sea` is there while a message is answered: { file, mode, edit, slides, free, told }. `edit` is the slide being changed, `next` the place of one that is being written and not there yet. `slides` are changed or checked now: they are under water and marked in the strip until others are, or the answer is there.
// The deck stays where the person is; `see` in the progress takes them to the slide being changed. `free`: they went to a slide themself
var sea = null; // `var`: the deck may speak before this line is reached
function stir(loaded = false, go = false) {
  if (!sea?.file || at.path !== '/' + sea.file) return;
  const { mode, edit, slides, next = 0 } = sea;
  sea.see?.(edit !== at.slide ? edit : 0);
  const work = { slide: edit, slides, next, word: mode === 'check' ? 'Checking' : 'Editing', wet: !!slides.length, from: loaded && !!sea.fresh, go }, told = JSON.stringify(work);
  if (told === sea.told && !loaded && !go) return; // an answer comes in many small parts, and most change nothing here
  sea.told = told;
  say({ work });
  if (loaded) sea.fresh = false;
}
const works = ({ file, slide = 0, born = false, slides = slide && !born ? [slide] : [], mode }) => {
  if (!sea) return;
  if (file !== sea.file || mode === 'end') Object.assign(sea, { edit: 0, slides: [], next: 0 });
  if (['think', 'say'].includes(mode) && sea.mode === 'check') mode = 'check'; // it thinks about what it sees
  Object.assign(sea, { file, mode });
  if (mode === 'check' && slides.length) sea.slides = slides;
  if (mode === 'change') Object.assign(sea, { edit: born ? 0 : slide, next: born ? slide : 0, slides: slides.length || born ? slides : sea.slides }); // 0 if the assistant does not say which
  if (mode === 'saved') { sea.next = 0; sea.edit = slide || sea.edit; if (slides.length) sea.slides = slides; sea.fresh = true; } else stir();
};
localStorage.removeItem('took'); // earlier versions guessed the time left from it

// ---------- one message ----------
const idle = () => at.path === '/' && !looksPage?.open && !store?.open && !file?.open; // the page with all decks
const stamps = async () => new Map((await invoke('list_files')).map(f => [f.path, f.stamp]));
/** The slide on screen as { sight, slide }, taken by the deck itself. null if it has none in two seconds: the message does not wait longer. */
const sight = path => new Promise(done => {
  if (at.path !== '/' + path) return done(null);
  const end = shot => { clearTimeout(late); removeEventListener('message', hear); done(shot); }, late = setTimeout(end, 2000, null);
  const hear = e => { if (e.origin === origin && e.source === deck.contentWindow && e.data && 'sight' in Object(e.data)) end(e.data.sight instanceof ArrayBuffer ? e.data : null); };
  addEventListener('message', hear);
  say('sight');
});
let glances = ''; // where the pictures are that the assistant looks at
let stopped = false;
let listed = '', moved = false; // the menu before the answer at work. What the person changes meanwhile goes in too, so undoing the answer leaves it alone
const renames = new Map(); // decks the person renamed during the answer at work, which may write its older copy over them
const renamed = (file, name) => { if (busy) renames.set(file, name); };
const retitle = async (file, name) => { const page = await source(file), next = titled(page, name); if (next !== page) await invoke('write_file', new TextEncoder().encode(next), { headers: { path: encodeURIComponent(file) } }); };
const edited = change => { if (!busy) return; moved = true; try { listed = change(listed); } catch {} };
async function ask({ own, message, given, aside, spot }) { // `spot`: what was on screen when it was sent
  const here = () => own === chat; // another chat may be opened meanwhile
  const agent = use.agent, thread = own.sessions[agent], read = reader(agent), { name } = AGENTS[agent];
  busy = own;
  stopped = false;
  own.title ||= nameFor(message || given[0].name);
  own.at = Date.now();
  if (spot.deck) own.deck = spot.deck;
  const missed = own.turns.slice(thread?.seen || 0); // said to another agent
  const turn = { who: agent, text: '', files: [] };
  own.turns.push({ who: 'you', text: message, ...(given.length && { given }) });
  own.cut = { who: agent, text: '', files: [], stopped: true };
  remember();
  mark();
  play('send');
  if (here()) { log.querySelectorAll('.card').forEach(c => { if (message.startsWith(c.asks[0].ask)) c.remove(); else c.replaceWith(asked(c.asks)); }); add(you({ text: message, given })); log.scrollTop = log.scrollHeight; }
  const el = answer(turn), body = el.querySelector('.body'), open = spot.deck;
  sea = { edit: 0, slides: [] };
  const wait = waiting({ make, load: source, name: called, path: open, asked: message, tell: works, go: () => stir(false, true) });
  sea.see = wait.see;
  el.append(wait.el);
  own.live = el;
  if (here()) add(el);
  const answered = new Map(), named = new Set(), olds = new Map(); // olds: decks as they were when the assistant last saw them
  let parts = answered;
  const recall = path => { if (!olds.has(path)) olds.set(path, source(path).catch(() => '')); };
  if (open) recall(open);
  const version = await invoke('keep_version').catch(() => null), first = await stamps();
  listed = names = await readList().catch(() => '');
  moved = false;
  renames.clear();
  byHand.clear();
  let edits = 0, queued = false, before = first, session = thread?.id, checking = Promise.resolve();
  let noted = 0; // what is said so far is kept once a second: the app may close during the answer
  const paint = () => { queued = false; const stay = here() && pinned(); write(body, questions(turn.text = [...answered.values()].join('\n\n')).text); if (stay) log.scrollTop = log.scrollHeight; if (own.cut) { own.cut.text = turn.text; noted ||= setTimeout(() => { noted = 0; if (own.cut) remember(own); }, 1000); } };
  // an agent names a deck when it reads one too, so only a changed file counts
  // what undoing the answer needs
  const undoable = async turn => {
    turn.version = version;
    turn.stamps = Object.fromEntries(turn.files.map(f => [f, before.get(f)]));
    if (turn.files.some(f => byHand.has(f))) turn.mixed = true;
    turn.listed = before.get(LIST) !== first.get(LIST); // a new deck also changed the menu
    if (turn.listed) {
      const list = names = await readList().catch(() => listed);
      turn.list = moved ? null : before.get(LIST); // null: never the whole menu
      turn.menu = Object.fromEntries(turn.files.filter(f => entryOf(list, f) !== entryOf(listed, f)).map(f => [f, entryOf(listed, f)]));
    }
  };
  const compare = () => checking = checking.then(async () => {
    let more = false;
    const now = await stamps();
    for (const file of named) if (now.has(file) && now.get(file) !== before.get(file)) {
      if (!turn.files.includes(file)) turn.files.push(file);
      own.deck ||= file;
      more = true;
      play('change', edits++);
      const files = own.turns.flatMap(t => t.given || []).filter(g => !g.away);
      if (files.length) for (const [from, to] of used(files, await source(file))) await invoke('place_attached', { from, to }).catch(() => {});
      await wait.saved(file);
      if (at.path === '/' + file) say('reload'); // the change appears as soon as it is written
      else if (file !== LIST && !first.has(file) && here() && (idle() || !sea?.free && at.path === '/' + open)) openDeck(file, true); // and so does a new deck, unless the person went somewhere else
    }
    before = now;
    if (more && own.cut) { own.cut.files = [...turn.files]; await undoable(own.cut); remember(own); }
  }).catch(() => {});
  const hear = line => {
    for (const e of read(line)) {
      if (e.session) session = e.session;
      if (e.text) { parts.set(e.key, e.full ? e.text : (parts.get(e.key) || '') + e.text); wait.say('Writing'); wait.heard(questions([...parts.values()].join('\n')).text); if (!queued) { queued = true; requestAnimationFrame(paint); } }
      if (e.doing) e.on ? wait.step(e.on, e.doing) : wait.say(e.doing);
      if (e.used?.length) { e.used.forEach(f => { named.add(f); recall(f); }); compare(); }
      if (e.failed) turn.failed = e.failed;
    }
  };
  let place = '';
  if (spot.looks) { own.looks = true; place = LOOKS((await manage.looks.all().catch(() => [])).map(toChat), spot.maker && toChat(spot.maker.now())); }
  if (open) {
    place = where(open, spot.slide, spot.picked);
    if (slidesOf(await olds.get(open) || '').length === 1) place += STARTED;
  }
  const pass = (earlier, prompt = place + aside + tell(given) + (message || 'Look at what I attached.'), shown = given.flatMap(g => g.parts.filter(p => /\.(png|jpe?g|gif|webp)$/i.test(p)).map(p => `${g.id}/${p}`)).concat(seeing).slice(0, 20)) => {
    const events = Object.assign(new Channel(), { onmessage: hear }); // a channel serves one call only
    const told = earlier.length ? `[Earlier in this chat:\n${earlier.map(t => `${t.who === 'you' ? 'User' : 'Bardi'}: ${tell(t.given)}${t.text}`).join('\n').slice(-8000)}]\n\n` : '';
    return invoke('chat', { agent, model: use.model[agent] || null, session: session || null, prompt: told + prompt, pictures: shown, events }).catch(why => { turn.failed ||= String(why); });
  };
  const glance = async files => {
    const id = crypto.randomUUID().slice(0, 8), shots = [], jobs = [];
    for (const file of files) {
      const now = await source(file).catch(() => ''), slides = touched(await olds.get(file) || '', now, file === at.path.slice(1) ? at.slide : 0);
      olds.set(file, now);
      jobs.push([file, slides.slice(0, 24 - jobs.reduce((n, [, s]) => n + s.length, 0))]);
    }
    const all = jobs.flatMap(([, slides]) => slides);
    const [file, slides] = jobs.find(([f, s]) => s.length && '/' + f === at.path) || jobs.find(([, s]) => s.length) || [];
    if (all.length) wait.check(file, slides, looking(all));
    glances = id;
    for (const [file, slides] of jobs) if (slides.length) for (const { slide, picture } of await pictures({ make, home, file, slides, theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark', stopped: () => stopped })) {
      const path = `${id}/${shots.length + 1}-slide-${slide}.jpg`;
      if (await invoke('attach_file', new Uint8Array(picture), { headers: { path: encodeURIComponent(path) } }).then(() => true, () => false)) shots.push({ file, slide, path });
    }
    return shots;
  };
  // it sees the slide the person sees, so it can answer "how does this look?"
  let seeing = [];
  if (open && !stopped) {
    glances = crypto.randomUUID().slice(0, 8);
    const shot = await sight(open), path = `${glances}/open-slide-${spot.slide}.jpg`;
    if (shot?.slide === spot.slide && await invoke('attach_file', new Uint8Array(shot.sight), { headers: { path: encodeURIComponent(path) } }).then(() => true, () => false)) { seeing = [path]; place += sees(spot.slide, path); }
  }
  let mended = await pass(missed);
  // agents delete old conversations: start a new one and tell it what was said
  if (thread && !stopped && !parts.size && /\bno (conversation|session|thread|rollout) found\b|\b(conversation|session|thread) not found\b/i.test(turn.failed)) {
    delete turn.failed;
    session = null;
    mended = await pass(own.turns.slice(0, -1));
  }
  await compare();
  const cut = stopped;
  // it gets to see the slides it changed, twice at most: once to correct them, once to check that
  for (let round = 1; round < 3 && session && !stopped && !turn.failed; round++) {
    const shots = await glance(turn.files.filter(f => f !== LIST));
    if (!shots.length || stopped) break;
    parts = new Map();
    const more = await pass([], seen(shots), shots.map(s => s.path));
    if (more?.length) mended = more;
    await compare();
    const said = [...parts.values()].join('\n\n'), missed = turn.failed;
    parts = answered;
    delete turn.failed; // the answer itself is complete
    if (missed) break;
    if (!fine(said)) { answered.set(`look ${round}`, said); paint(); }
  }
  if (mended?.length) { turn.mended = true; say('reload'); }
  await compare();
  for (const [file, name] of renames) if (turn.files.includes(file)) await retitle(file, name).catch(() => {});
  const found = await listAll(invoke).catch(() => false); // it may have stopped before the new deck was in the menu
  await compare();
  if (turn.files.length) {
    if (!turn.files.includes(own.deck)) own.deck = turn.files[0]; // it made another deck
    await undoable(turn);
  }
  paint();
  wait.end();
  sea = null;
  if (turn.files.includes(at.path.slice(1))) say('fresh');
  if (glances) { glances = ''; if (!lost) tidy(); } // the pictures were only for the assistant
  if (cut) { turn.stopped = true; delete turn.failed; }
  else if (!turn.text && !turn.failed) turn.failed = `${name} stopped without an answer.`;
  const wrote = own.turns.filter(t => t.who !== 'you').flatMap(t => questions(t.text).looks);
  if (spot.maker) { const [made] = questions(turn.text).looks; if (made && !turn.stopped && spot.maker === maker) maker.wear(made); } // a page that is gone saves nothing: the card in the chat still can
  else if (!turn.stopped) for (const made of questions(turn.text).looks) { await manage.looks.take(made, wrote).catch(() => {}); wrote.push(made); }
  play(turn.stopped ? 'stop' : turn.failed ? 'fail' : 'done');
  const stay = here() && pinned();
  finish(el, turn);
  if (turn.failed) el.append(make('button', { className: 'again', textContent: 'Try again', onclick: () => { if (busy) return; const k = own.turns.indexOf(turn); if (k > 0 && !turn.files.length) own.turns.splice(k - 1, 2); /* what it did change stays, with its undo */ draw(); text.value = message; adding = given.map(g => ({ given: g })); drawAdding(); submit(message); } })); // the message waits in its box if the agent is not ready
  if (stay) log.scrollTop = log.scrollHeight;
  own.turns.push(turn);
  if (session) own.sessions[agent] = { id: session, seen: own.turns.length };
  own.at = Date.now();
  delete own.live;
  delete own.cut;
  busy = null;
  own.unread = !here();
  remember(own);
  if (turn.failed) ready(); // signed out meanwhile: the way back appears
  if (at.path === '/' && (turn.files.length || found)) say('reload');
  mark();
  const asks = questions(turn.text).asks.length;
  own.paused = !own.gone && !!(turn.stopped || turn.failed || asks); // what waits may depend on this answer
  if (asks && here() && showing === 'chat' && !text.value && [text, document.body].includes(document.activeElement)) log.querySelector('.card')?.focusFirst();
  drawQueue();
  next();
  if (!$('chats').hidden && !$('chats').querySelector('form')) { const on = $('chats').contains(document.activeElement); chats.draw(); if (on && document.activeElement === document.body) chats.focus(); }
}

const grow = () => { text.style.height = 'auto'; text.style.height = text.scrollHeight + 'px'; document.body.classList.toggle('typed', !!text.value.trim() || !!adding.length); };
// ---------- files for the next message ----------
let adding = []; // { given, busy }: what `prepare` gives, once it is done
// What is typed in a deck waits there while another one is open, or it would be sent about the wrong one. What is typed in the menu,
// or put in the box by the app, comes along
const drafts = new Map(); // path: { words, adding }
let typed = null; // { path, chat }: where the message in the box was begun
const begin = () => { if (!text.value.trim() && !adding.length) typed = null; else typed ||= { path: at.path, chat }; };
const settle = stays => { // `stays`: the chat on screen opened this deck itself
  if (sending) return;
  const full = text.value.trim() || adding.length;
  if (!full) typed = null;
  if (full && !typed?.path.startsWith('/decks/')) return;
  if (full && stays && typed.chat === chat) return void (typed.path = at.path);
  if (full) drafts.set(typed.path, { words: text.value, adding });
  const { words = '', adding: files = [] } = drafts.get(at.path) || {};
  if (!full && !words && !files.length) return;
  drafts.delete(at.path);
  text.value = words;
  adding = files;
  typed = null;
  begin();
  drawAdding();
  hint();
  grow();
};
const tidy = () => invoke('keep_attached', { ids: [...kept.flatMap(c => c.turns).flatMap(t => t.given || []), ...[adding, ...[...drafts.values()].map(d => d.adding)].flat().map(a => a.given), ...line.flatMap(m => m.given)].filter(g => !g.away).map(g => g.id).concat(glances || []) }).catch(() => {});
const drawAdding = (problem = '') => {
  $('given').hidden = !adding.length;
  $('given').replaceChildren(...adding.map(a => {
    const el = chip(a.given), off = make('button', { type: 'button', title: 'Remove', ariaLabel: `Remove ${a.given.name}`, onclick: () => { play('stop'); adding = adding.filter(b => b !== a); drawAdding(); tidy(); text.focus(); } });
    off.innerHTML = CROSS;
    el.classList.toggle('reading', !!a.busy);
    el.classList.toggle('new', !a.drawn);
    a.drawn = true;
    el.append(off);
    return el;
  }));
  const reading = adding.find(a => a.busy)?.given;
  $('given-note').textContent = problem || (reading ? `Reading ${reading.name}` : [...new Set(adding.map(a => a.given.note).filter(Boolean))].join(' '));
  $('given-note').classList.toggle('error', !!problem);
  grow();
};
const attach = files => {
  let problem = '';
  for (const file of files) {
    if (adding.length >= MOST) { problem = `A message can hold ${MOST} files. The rest was left out.`; break; }
    if (!file.size) { problem = `“${file.name}” is empty, or a folder. For a folder, write its path in the message${/Mac/.test(navigator.platform) ? '. Option-Command-C copies it in Finder' : ''}.`; continue; }
    if (file.size > LARGEST) { problem = `“${file.name}” is larger than 100 MB. Use a smaller file.`; continue; }
    const id = crypto.randomUUID().slice(0, 8), a = { given: { id, name: file.name, kind: '' } };
    adding.push(a);
    begin();
    a.busy = prepare(file, id, (name, body) => invoke('attach_file', body, { headers: { path: encodeURIComponent(`${id}/${name}`) } }))
      .then(given => { a.given = given; a.busy = null; drawAdding(); }, () => { for (const d of [...drafts.values()]) d.adding = d.adding.filter(b => b !== a); adding = adding.filter(b => b !== a); drawAdding(`“${file.name}” could not be read. Try again, or use another file.`); });
  }
  if (files.length) { play('tap'); drawAdding(problem); text.focus({ preventScroll: true }); }
};
$('add').onclick = () => $('browse').click();
$('browse').onchange = () => { attach([...$('browse').files]); $('browse').value = ''; };
text.addEventListener('paste', e => {
  const files = [...e.clipboardData.files];
  if (!files.length || e.clipboardData.getData('text/plain')) return; // text copied from Word comes with a picture of itself
  e.preventDefault();
  attach(files.map(f => /^image\.\w+$/.test(f.name) ? new File([f], f.name.replace('image', 'Pasted picture'), { type: f.type }) : f));
});
let left = 0;
const over = on => { clearTimeout(left); document.body.classList.toggle('over', on); if (on) left = setTimeout(over, 600, false); }; // dragover comes again and again while a file is held here; nothing says for sure that it went into the deck's frame
const hasFiles = e => [...e.dataTransfer?.types || []].includes('Files');
addEventListener('dragover', e => { if (!hasFiles(e)) return; e.preventDefault(); const here = $('chat').contains(e.target); e.dataTransfer.dropEffect = here ? 'copy' : 'none'; over(here); });
addEventListener('dragleave', e => { if (e.relatedTarget && !$('chat').contains(e.relatedTarget)) over(false); });
addEventListener('drop', e => { if (!hasFiles(e)) return; e.preventDefault(); over(false); if ($('chat').contains(e.target)) { if (!$('chats').hidden) flip(false); attach([...e.dataTransfer.files]); } });

// ---------- messages that wait for the answer before them ----------
var line = []; // what `ask` takes, and `changing` while one is edited. `var`: as `sea`
const keepLine = () => { try { localStorage.setItem('line', JSON.stringify(line.map(({ own: { id, title, deck }, message, given, aside, spot }) => ({ id, title, deck, message, given, aside, spot })))); } catch { /* full: they wait until the app closes */ } };
// what still waited when the app closed. It goes out when the person says so, not by itself
try {
  for (const { id, title, deck, ...m } of JSON.parse(localStorage.getItem('line')) || []) {
    let own = [chat, ...kept].find(c => c.id === id);
    if (!own) kept.push(own = Object.assign(blank(), { id, title, deck })); // a chat is stored with its first answer
    own.paused = true;
    line.push({ ...m, own });
  }
} catch { /* unreadable: nothing waits */ }
const next = () => {
  const m = !busy && line.find(m => !m.own.paused && !line.find(o => o.own === m.own).changing);
  if (!m) return;
  line = line.filter(o => o !== m);
  ask(m);
};
const drop = m => {
  line = line.filter(o => o !== m);
  if (!m.own.turns.length && !line.some(o => o.own === m.own)) { kept = kept.filter(c => c !== m.own); m.own.title = ''; } // it had nothing else
  tidy();
  mark();
};
function drawQueue() {
  keepLine();
  const mine = line.filter(m => m.own === chat), root = $('queue');
  root.hidden = !mine.length;
  if (!mine.length) return root.lastChild.replaceChildren();
  if (root.querySelector('form') && mine.some(m => m.changing)) return;
  root.firstChild.replaceChildren(...(chat.paused && !busy ? ['Waiting', make('button', { type: 'button', textContent: 'Send now', onclick: () => { chat.paused = false; next(); } })] : [busy && busy !== chat ? `Sent when “${busy.title}” is answered` : 'Up next']));
  root.lastChild.replaceChildren(...mine.map(m => {
    const words = m.message || m.given.map(g => g.name).join(', '), li = make('li', {}, make('span', { textContent: words, title: words }));
    const tool = (icon, name, onclick) => { const b = make('button', { type: 'button', title: name, ariaLabel: `${name} “${words.slice(0, 60)}”`, onclick }); b.innerHTML = icon; return b; };
    li.append(tool(PEN, 'Change', () => {
      m.changing = true;
      const field = make('textarea', { value: m.message, rows: 2, ariaLabel: 'Waiting message' });
      const done = keep => { m.changing = false; if (keep && (field.value.trim() || m.given.length)) m.message = field.value.trim(); li.replaceChildren(); drawQueue(); text.focus(); next(); };
      field.onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); done(false); } if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); done(true); } };
      li.replaceChildren(make('form', { onsubmit: e => { e.preventDefault(); done(true); } }, field, make('button', { className: 'main', textContent: 'Save' })));
      field.focus();
    }), tool(CROSS, 'Remove', () => { play('stop'); drop(m); text.focus(); }));
    return li;
  }));
}

// ---------- /btw: a question next to the work ----------
// a second run that may only read (agents.rs), with its answer in a small window. It is not part of the chat
let side = null; // { over, off, done }
const quit = () => { if (side && !side.over && !side.off) { side.off = true; invoke('chat_stop', { aside: true }); } };
const closeSide = () => { quit(); $('btw').hidden = true; };
$('btw').querySelector('button').onclick = () => { play('tap'); closeSide(); text.focus(); };
async function btw(question) {
  quit();
  const before = side, own = chat, agent = use.agent, read = reader(agent), parts = new Map(), mine = side = {}, root = $('btw'), [head, state, body] = root.children;
  head.firstChild.textContent = question;
  state.textContent = 'Thinking';
  body.replaceChildren();
  root.hidden = false;
  play('send');
  mine.done = (async () => {
    await before?.done;
    if (mine.off) return;
    const spot = await look(), now = own.live?.querySelector('.body').textContent;
    const said = own.turns.map(t => `${t.who === 'you' ? 'User' : 'Bardi'}: ${t.text}`).concat(now ? `Bardi, still working: ${now}` : []).join('\n').slice(-6000);
    const prompt = `[A side question${busy === own ? ' while you work on the last message' : ''}. Only answer it, in a few sentences. You can read the decks but not change anything now. If it asks for a change, say to send it as a normal message.]\n\n${said ? `[The chat so far:\n${said}]\n\n` : ''}${spot.deck ? where(spot.deck, spot.slide, spot.picked) : ''}${question}`;
    let failed = '';
    if (mine.off) return;
    const events = Object.assign(new Channel(), { onmessage: raw => {
      if (mine.off) return;
      for (const e of read(raw)) {
        if (e.text) { parts.set(e.key, e.full ? e.text : (parts.get(e.key) || '') + e.text); state.textContent = ''; write(body, [...parts.values()].join('\n\n')); }
        if (e.doing && !parts.size) state.textContent = e.doing;
        if (e.failed) failed = e.failed;
      }
    } });
    await invoke('chat', { agent, model: use.model[agent] || null, session: null, prompt, pictures: [], aside: true, events }).catch(why => { failed ||= String(why); });
    if (mine.off) return;
    state.textContent = failed ? plain(agent, failed) : parts.size ? '' : `${AGENTS[agent].name} stopped without an answer.`;
    if (!failed) play('done');
  })().finally(() => { mine.over = true; });
}
// ---------- commands ----------
const COMMANDS = { '/btw': 'Ask something while Bardi works. Nothing is changed', '/grill-me': 'Bardi asks you questions until the plan is clear, then builds' };
const complete = name => { text.value = `${name} `; grow(); hint(); text.focus(); };
const hint = () => {
  const v = text.value.toLowerCase(), fit = v[0] === '/' ? Object.keys(COMMANDS).filter(c => c.startsWith(v)) : [];
  $('command').hidden = !fit.length;
  $('command').replaceChildren(...fit.map((c, k) => make('button', { type: 'button', className: k ? '' : 'on', onclick: () => complete(c) }, make('b', { textContent: c }), make('span', { textContent: COMMANDS[c] }))));
};

const look = async () => { // what is on screen
  if (maker || looksPage.open) return { deck: '', looks: true, maker };
  if (!at.path.startsWith('/decks/')) return { deck: '' };
  say('where');
  await new Promise(r => setTimeout(r, 60));
  return { deck: at.path.startsWith('/decks/') ? at.path.slice(1) : '', slide: at.slide, picked: at.picked };
};
let sending = false; // while files are read
const submit = async (message, picked = false) => { // `picked`: from a card, so what is typed stays. Gives true once it is sent
  if (picked && sending) return false;
  const own = chat, went = picked ? [] : [...adding], side = /^\/btw(?:\s+([^]*))?$/i.exec(message);
  if (sending || !message && !adding.length && !picked || side && !side[1] || !await ready() || sending) return;
  if (side) { text.value = ''; hint(); grow(); return btw(side[1]); }
  sending = true;
  const spot = await look();
  const slow = setTimeout(() => { $('given-note').textContent = 'Reading what you named'; }, 400);
  await Promise.all(went.map(a => a.busy));
  const save = (path, body) => invoke('attach_file', body, { headers: { path: encodeURIComponent(path) } });
  const found = await fromPaths(message, { take: (id, words) => invoke('attach_path', { id, words }), read: async path => new Uint8Array(await invoke('read_attached', { path })), save }).catch(() => ({ given: [], aside: '[A path in this message could not be read.]\n\n' }));
  clearTimeout(slow);
  sending = false;
  const files = adding.filter(a => went.includes(a));
  if (own.gone || !message && !files.length) return;
  const given = [...files.map(a => a.given), ...found.given];
  if (!picked) { // what came in meanwhile stays, for the next message
    const now = text.value.trimStart();
    adding = adding.filter(a => !files.includes(a));
    text.value = now.startsWith(message) ? now.slice(message.length).trimStart() : now;
    hint();
  }
  drawAdding();
  own.paused = false;
  const m = { own, message, given, aside: (/^\/grill-me(\s|$)/i.test(message) ? GRILL : '') + found.aside, spot };
  if (!busy) { ask(m); return true; }
  line.push(m);
  own.title ||= nameFor(message || given[0].name);
  own.deck ||= spot.deck;
  if (!kept.includes(own)) kept.push(own);
  play('tap');
  mark();
  return true;
};
text.addEventListener('input', () => { begin(); grow(); hint(); });
text.addEventListener('keydown', e => {
  const all = $('command').hidden || e.isComposing ? [] : [...$('command').children], now = all.findIndex(b => b.className);
  if (all.length && ['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); all[now].className = ''; return void (all[(now + 1) % all.length].className = 'on'); }
  if (all.length && !e.shiftKey && ['Enter', 'Tab'].includes(e.key) && text.value.toLowerCase() !== '/grill-me') { e.preventDefault(); return all[now].click(); }
  if (all.length && e.key === 'Escape') { e.preventDefault(); return void ($('command').hidden = true); }
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(text.value.trim()); }
  if (e.key === 'Escape' && !$('btw').hidden) { e.preventDefault(); return closeSide(); }
  if (e.key === 'Escape' && busy === chat) { e.preventDefault(); stopped = true; invoke('chat_stop'); }
});
$('ask').addEventListener('submit', e => {
  e.preventDefault();
  if (busy === chat) { stopped = true; invoke('chat_stop'); }
  else submit(text.value.trim());
});
if (!lost) tidy();
$('fresh').onclick = () => { play('tap'); chat = blank(); notice(''); remember(); draw(); flip(false); };
label();

const privacy = () => invoke('open_page', { url: 'https://github.com/AGhaith/bardi/blob/main/docs/PRIVACY.md' });
const update = startUpdate({ make, root: $('update'), tab: $('update-tab'), write, invoke, Channel, isBusy: () => !!busy, play });
const updates = () => { play('tap'); show('update'); update.look(); };
// the desert covers the app; nothing behind it can be reached until it is gone
const cover = (props, done = () => {}, page = welcome) => {
  const behind = [document.querySelector('header'), document.querySelector('main')], was = document.activeElement;
  behind.forEach(el => { el.inert = true; });
  return page({ make, privacy, play, shown, ...props, done: () => { behind.forEach(el => { el.inert = false; }); if (was?.isConnected) was.focus(); rest(); done(); } });
};
const account = startBackup({ show: (...ask) => cover({ ask }), play, updates, invoke, listen, port: Number(new URL(home).port), make, privacy, root: $('backup'), dot: $('backup-dot'), onPulled: () => { say('reload'); manage.looks.all().then(all => looksPage.draw(all), () => {}); }, chats: synced });

// ---------- sharing ----------
// the deck makes its own single-file copy (portableHTML in kit.js), because only its page knows what it uses
const copy = (path, page = deck) => new Promise((done, stop) => {
  const late = setTimeout(() => { removeEventListener('message', hear); stop(new Error('The mirage did not answer. Open it again, then try once more.')); }, 30000);
  const hear = e => {
    if (e.origin !== origin || e.source !== page.contentWindow || e.data?.portable !== '/' + path) return;
    clearTimeout(late);
    removeEventListener('message', hear);
    if (e.data.html) done(e.data); else stop(new Error(e.data.why));
  };
  addEventListener('message', hear);
  page.contentWindow.postMessage('portable', origin);
});
// the same for a deck that is not on screen: its page is opened out of sight, for as long as that takes
const copyUnseen = async path => {
  const page = make('iframe', { className: 'unseen-page', src: home + path, tabIndex: -1, ariaHidden: 'true' });
  document.body.append(page);
  try { await new Promise(done => { page.onload = done; }); return await copy(path, page); } finally { page.remove(); }
};
// the chat opens with a request, and the part to fill in or check is selected
const suggest = (words, from, to) => {
  if (showing !== 'chat') show('chat');
  text.value = words;
  typed = null;
  grow();
  text.focus();
  text.setSelectionRange(from, to);
};
const online = [ // where a deck can still be after it is deleted here
  { stays: 'its share link keeps working', has: path => share.linked(path), end: path => share.unshare(path) },
  { stays: 'it stays in the mirage store', has: path => store.offered(path), end: path => store.withdraw(path) },
];
// a chat that is still at work would write a deleted deck again
const halt = async file => {
  for (const m of line) if (m.spot.deck === file) m.own.paused = true; // what waits for this deck does not go out by itself
  if (busy?.deck !== file) return;
  const own = busy;
  stopped = true;
  invoke('chat_stop');
  for (let k = 0; busy === own && k < 80; k++) await new Promise(done => setTimeout(done, 100));
  if (busy === own) throw new Error('The chat is still changing this mirage. Wait for it, then delete the mirage.');
};
const manage = startManage({ edited, renamed, make, invoke, play, openDeck, frame: () => deck, online, working: file => busy?.deck === file, halt, refresh: () => say('reload'), offerDune: dune => { shop(true); store.give({ offer: dune }); }, offerLook: look => { shop(true); store.give({ gift: look }); }, pickFile: () => $('powerpoint').click(), openFile: given => file.take(given), lookPage: props => cover({ ...props, home, talk }, undefined, lookPage), tell: say, newPage: props => cover({ ...props, home, talk }, () => { if (showing === 'chat' && text.value) text.focus(); }, newDeck), looksChanged: all => { looksPage.draw(all); if (at.path.startsWith('/decks/')) say({ looks: all }); log.querySelectorAll('.made-look').forEach(c => c.fill(all)); }, askChat: (words, path) => { suggest(words, words.length, words.length); typed = { path: '/' + path, chat }; } });
looksPage = startLooks({ root: $('looks'), make, play, all: manage.looks.all, does: manage.lookDoes });
store = startStore({ server: home, looks: manage.looks, toLooks: () => lay(true), edited, account, make, root: $('store'), dot: $('store-dot'), copy, invoke, play, opened: openDeck, render: copyUnseen, signIn: () => { if (showing !== 'backup') show('backup'); },
  own: dune => { shop(false); visit(home + (dune ? `#dune=${encodeURIComponent(dune)}` : '')); deck.focus(); },
  reference: path => {
    openDeck(path);
    suggest(`Make a new deck about YOUR TOPIC. Use ${path} as the reference for its look and animation, and leave that file as it is.`, 22, 32);
  } });
file = startOpened({ account, make, root: $('opened'), home, copy, invoke, listen, play, openDeck, show: () => {
  shop(false);
  if (showing === 'share') show('share');
  $('opened').hidden = false;
  deck.hidden = true;
  head();
} });
$('powerpoint').onchange = () => { const [given] = $('powerpoint').files; $('powerpoint').value = ''; if (given) file.take(given); };
const share = startShare({ called, account, make, root: $('share'), copy, invoke, play, offer: store.offer, fileBox: file.fileBox });
draw(); // only now: a chat with a look in it needs `manage` and the page with the looks

// ---------- the first launch ----------
if (!localStorage.getItem('welcomed')) {
  const helpers = {
    all: AGENTS,
    still: STILL,
    look: () => Promise.all(Object.keys(AGENTS).map(id => check(id).catch(() => { states[id] = 'missing'; }))).then(() => ({ ...states })),
    choose: id => { decided = true; use.agent = id; remember(); label(); },
    get: page => invoke('open_page', { url: `https://${page}` }),
  };
  cover({ google: account.google, turnOn: account.turnOn, syncOn: account.syncOn, helpers }, () => { localStorage.setItem('welcomed', '1'); play('done'); });
}
