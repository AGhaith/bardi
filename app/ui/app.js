import { AGENTS, STILL, blocks, models, picked, plain, reader, where, STARTED } from './agents.js';
import { startBackup } from './backup.js';
import { LARGEST, MOST, prepare, tell, used, fromPaths } from './attach.js';
import { PEN, dropChat, keepChat, nameFor, newest, readChats, startList } from './chats.js';
import { entryOf, listAll, swap, titleIn } from './list.js';
import { startOpened } from './opened.js';
import { startShare } from './share.js';
import { startManage } from './manage.js';
import { mute, muted, play } from './sound.js';
import { startStore } from './store.js';
import { startUpdate } from './update.js';
import { newDeck } from './newdeck.js';
import { fine, looking, pictures, show as seen, touched } from './look.js';
import { slidesOf, waiting } from './waiting.js';
import { welcome } from './welcome.js';

const { invoke, Channel } = window.__TAURI__.core, { listen } = window.__TAURI__.event;
const $ = id => document.getElementById(id);
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
document.documentElement.classList.toggle('mac', navigator.platform.startsWith('Mac'));

// ---------- the deck on screen ----------
const deck = $('deck'), home = await invoke('server_url'), origin = new URL(home).origin;
const say = word => deck.contentWindow.postMessage(word, origin);
let at = { path: '/', slide: 1, picked: [] }, title = 'Bardi', showing = null; // the open panel
let store = null, file = null; // two pages that can lie over the deck
const calm = matchMedia('(prefers-reduced-motion: reduce)'), EASE = 'cubic-bezier(.32, .72, 0, 1)';
const head = () => {
  const name = store?.open ? 'Deck store' : file?.open ? 'Deck file' : title;
  if (name !== $('title').textContent) { $('title').textContent = name; $('title').animate([{ opacity: 0 }, {}], { duration: 220, easing: 'ease' }); }
  $('share-tab').hidden = !!store?.open || !!file?.open || !at.path.startsWith('/decks/');
};
// what "this" means in a message
const about = () => {
  const [one, ...more] = at.picked;
  $('about').lastElementChild.textContent = `${at.path.slice(7)}, slide ${at.slide}${more.length ? `, ${at.picked.length} things selected` : one ? `, ${one.words ? `“${one.words}”` : 'one thing'} selected` : ''}`;
};
// the app around a deck wears the accent of its slide, checked there (kit.js) to be readable. The menu and the store stay sand
var accents = null; // `var`: as `sea`
function tint() {
  const on = at.path.startsWith('/decks/') && !deck.hidden ? accents : null;
  for (const [name, key] of [['--accent', 'accent'], ['--fill', 'fill'], ['--on-fill', 'ink']]) {
    if (/^\d{1,3} \d{1,3} \d{1,3}$/.test(on?.[key])) document.documentElement.style.setProperty(name, `rgb(${on[key]})`);
    else document.documentElement.style.removeProperty(name);
  }
}
addEventListener('message', e => {
  if (e.origin !== origin || e.source !== deck.contentWindow) return;
  if (e.data?.manage && at.path === '/') return void manage.heard(e.data).catch(() => {});
  if (e.data?.picked) { const was = at.slide; at.slide = Math.max(1, parseInt(e.data.slide, 10) || 1); at.picked = picked(e.data.picked); if (sea && (at.picked.length || at.slide !== was && at.slide !== sea.edit)) sea.free = true; return about(); }
  if (e.data?.accents) { accents = e.data.accents; return tint(); }
  if (typeof e.data?.bardi !== 'string') return;
  requestAnimationFrame(() => stir(true)); // a deck that was loaded again shows its water again
  const url = new URL(e.data.bardi, origin);
  const was = at.path.startsWith('/decks/'), before = at.path;
  at = { path: decodeURIComponent(url.pathname).replace(/^\/index\.html$/, '/'), slide: parseInt(url.hash.slice(1), 10) || 1, picked: at.path === decodeURIComponent(url.pathname) ? at.picked : [] };
  const inDeck = at.path.startsWith('/decks/');
  title = inDeck ? e.data.title : 'Your decks';
  $('about').hidden = !inDeck;
  if (was !== inDeck && log.querySelector('.hello')) hello();
  if (inDeck && at.path !== before) follow(at.path);
  offer();
  head();
  if (showing === 'share') { if (inDeck) share.show(at.path.slice(1)); else show('share'); }
  about();
  tint();
  document.documentElement.dataset.theme = e.data.theme === 'light' ? 'light' : 'dark';
});
let lost = false; // the chats could not be read: then their files must stay
let kept = await readChats().catch(() => { lost = true; return []; }); // before the deck loads: from then on nothing below may wait
await listAll(invoke).catch(() => {}); // the menu itself says when the list cannot be read
deck.src = home;
const shown = new Promise(done => deck.addEventListener('load', () => done(invoke('show_window')), { once: true }));
$('home').onclick = () => { shop(false); deck.src = home; deck.focus(); };
// the page hears its keys (/ to search, D for light or dark) without a click first
const rest = () => { if (document.activeElement === document.body) deck.focus({ preventScroll: true }); };
deck.addEventListener('load', rest);
$('folder').onclick = () => invoke('open_folder');
$('theme').onclick = () => { play('tap'); say(deck.hidden ? 'theme-hidden' : 'theme'); }; // the page on screen keeps the choice and answers with it (theme.js)
const drawSound = () => $('sound').setAttribute('aria-pressed', !muted());
$('sound').onclick = () => { mute(!muted()); drawSound(); play('change', 2); };
drawSound();
let along = ''; // a deck that is opened by the chat on screen, which then stays
const openDeck = (path, mine = false) => { shop(false); if (at.path !== '/' + path) along = mine ? '/' + path : ''; deck.src = home + path; };
const shop = open => {
  if (open === !!store?.open && !file?.open) return;
  if (file?.open) file.close();
  if (open) { if (showing === 'share') show('share'); store.show(); } else store?.hide();
  deck.hidden = open;
  tint();
  $('store-tab').setAttribute('aria-expanded', open);
  head();
};
$('store-tab').onclick = () => { play('tap'); shop(!store.open); };

// ---------- the panel ----------
const panel = $('panel');
const show = (name, focus = true) => {
  showing = showing === name ? null : name;
  if (showing) for (const name of ['chat', 'backup', 'share', 'update']) $(name).hidden = showing !== name;
  const before = deck.offsetWidth;
  document.body.classList.toggle('open', !!showing);
  // the deck gets its new width at once; this lets the slide glide there from the size and place it had
  const after = deck.offsetWidth, tall = deck.offsetHeight / 1080, size = wide => Math.min(wide / 1920, tall);
  if (after && before !== after && at.path.startsWith('/decks/') && !calm.matches) deck.animate([{ transform: `translateX(${(before - after) / 2}px) scale(${size(before) / size(after)})` }, { transform: 'none' }], { duration: 320, easing: EASE });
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
  if (showing && !panel.inert && (inPanel || !store.open && !file.open)) { const tab = $(`${showing}-tab`); show(showing); tab.focus(); }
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
const add = el => { const stay = pinned(); log.querySelector('.hello')?.remove(); log.append(el); if (stay) log.scrollTop = log.scrollHeight; return el; };

// built as elements, so nothing an agent writes can become markup
const inline = raw => raw.split(/(\*\*[^*\n]+\*\*|\*[^\s*][^*\n]*\*|`[^`\n]+`|\[[^\]\n]+\]\([^)\s]+\))/).map(part =>
  /^\*\*.+\*\*$/.test(part) ? make('strong', { textContent: part.slice(2, -2) }) : /^\*.+\*$/.test(part) ? make('em', { textContent: part.slice(1, -1) }) : /^`.+`$/.test(part) ? make('code', { textContent: part.slice(1, -1) })
    : /^\[.+\]\(.+\)$/.test(part) ? part.slice(1, part.indexOf('](')) : part);
const write = (el, raw) => blocks(raw).forEach((block, k) => {
  const now = JSON.stringify(block), old = el.children[k];
  if (old?.source === now) return; // only the end of a growing answer changes
  const fresh = block.tag === 'pre' ? make('pre', {}, make('code', { textContent: block.text })) : block.items ? make(block.tag, {}, ...block.items.map(i => make('li', {}, ...inline(i)))) : make(block.tag === 'h' ? 'h3' : 'p', {}, ...inline(block.text));
  fresh.source = now;
  if (old) old.replaceWith(fresh); else el.append(fresh);
});
const fileRow = file => make('button', { className: 'file', title: `Open ${file.slice(6)}`, onclick: () => openDeck(file, true) }, make('span', { textContent: file.slice(6) }), make('em', { textContent: 'Open' }));
const FOLDER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 18.5v-13h6l2 2.5h9v10.5z"/></svg>', FILE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7l5 5v12H7zM14 3.5v5h5"/></svg>', CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg>';
const chip = given => {
  const el = make('li', { className: given.kind === 'video' ? 'chip video' : 'chip', title: given.name }), face = make('i');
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
  write(body, turn.text);
  return make('div', { className: 'answer' }, make('div', { className: 'by', textContent: 'Bardi', title: `With ${AGENTS[turn.who]?.name || turn.who}` }), body);
};
const LIST = 'decks/list.js', readList = async () => new TextDecoder().decode(new Uint8Array(await invoke('read_file', { path: LIST })));
const undoRow = turn => {
  const row = make('div', { className: 'undo' });
  const fill = () => row.replaceChildren(...(turn.undone ? [make('span', { textContent: 'Changes undone.' })] : []), make('button', { textContent: turn.undone ? 'Bring them back' : 'Undo changes', onclick: async e => {
    if (busy) return;
    e.target.disabled = true;
    try {
      // the menu may have changed since: then only the entries this answer changed go back. Answers saved by 1.0.1 have no `menu`
      const list = await readList(), whole = turn.listed && (!turn.menu || turn.list === (await stamps()).get(LIST)), paths = Object.keys(turn.menu || {});
      const next = whole ? list : paths.reduce((text, path) => swap(text, path, turn.menu[path]), list);
      turn.version = await invoke('restore_version', { version: turn.version, files: [...turn.files, ...(whole ? [LIST] : [])] });
      if (next !== list) await invoke('write_file', new TextEncoder().encode(next), { headers: { path: encodeURIComponent(LIST) } });
      await listAll(invoke);
      if (turn.menu) { turn.menu = Object.fromEntries(paths.map(path => [path, entryOf(list, path)])); if (whole) turn.list = (await stamps()).get(LIST); }
      turn.undone = !turn.undone;
      play(turn.undone ? 'stop' : 'change', 3);
      remember();
      fill();
      if (turn.files.includes(at.path.slice(1)) && !(await stamps()).has(at.path.slice(1))) deck.src = home; // the open deck is gone
      else if (at.path === '/' || turn.files.includes(at.path.slice(1))) say('reload');
    } catch (why) { row.replaceChildren(make('span', { className: 'error', textContent: String(why) })); }
  } }));
  fill();
  return row;
};
const finish = (el, turn) => {
  if (turn.files?.length) el.append(make('div', { className: 'files' }, ...turn.files.map(fileRow)), ...(turn.version ? [undoRow(turn)] : []));
  if (turn.mended) el.append(make('p', { className: 'quiet', textContent: 'A change to Bardi itself was undone. Chat can only change your decks.' }));
  if (turn.failed) el.append(make('p', { className: 'error', textContent: plain(turn.who, turn.failed), title: turn.failed }));
  if (turn.stopped) el.append(make('p', { className: 'quiet', textContent: 'Stopped.' }));
};
const draw = () => {
  mark();
  if (chat.turns.length) {
    log.replaceChildren(...chat.turns.map(turn => { if (turn.who === 'you') return you(turn); const el = answer(turn); finish(el, turn); return el; }), ...(chat.live ? [chat.live] : []));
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
  text.placeholder = mine ? 'Add a message for after this one' : 'Ask for a deck or a change';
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
  if (last) { $('resume').replaceChildren(make('span', { textContent: 'This deck’s last chat' }), make('b', { textContent: last.title })); $('resume').onclick = () => openChat(last); }
}

// ---------- all chats ----------
let names = ''; // decks/list.js as it was last read
readList().then(list => { names ||= list; }, () => {});
const chats = startList({ make, root: $('chats'), chats: () => kept, current: () => chat, answering: () => busy, deckName: path => path && (titleIn(names, path) || path.slice(6, -5)), open: own => openChat(own),
  rename: (own, title) => { own.title = title; remember(own); mark(); },
  remove: own => {
    own.gone = true;
    line = line.filter(m => m.own !== own);
    if (busy === own) { stopped = true; invoke('chat_stop'); }
    kept = kept.filter(c => c !== own);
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
  if (!own.deck || at.path === '/' + own.deck && !store?.open && !file?.open) return;
  if ((await stamps()).has(own.deck)) { if (own === chat) openDeck(own.deck, true); }
  else if (own === chat) add(make('p', { className: 'quiet', textContent: 'The deck of this chat is no longer in your decks.' }));
}
// an empty chat asks about what is open: all decks, or one
function hello() {
  const [ask, how, ...ideas] = at.path.startsWith('/decks/')
    ? ['What should this deck say?', 'Ask for slides, other words or another look. You see every edit as it happens.', 'Add a slide that compares two things side by side', 'Make the opening slide fill the whole screen']
    : ['What should your next deck be about?', 'Describe it, or open a deck and ask for a change. You see every edit as it happens.', 'Make a 10-slide deck about how coffee is made, for people who have only had instant', 'Make a 5-slide deck that explains gravity to children'];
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
    notice('The chat needs an assistant on this computer: Claude Code, Codex or the Antigravity CLI. None is installed yet. You can make a deck by hand without one.', ['New deck', () => manage.heard({ manage: 'new' })], ['Choose an assistant', () => pick.click()]);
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
// `sea` is there while a message is answered: { file, mode, edit, free }. `edit` is the slide being changed: only that one is under water, and marked in the strip.
// The deck goes to it until the person goes to a slide themself (`free`)
var sea = null; // `var`: the deck may speak before this line is reached
function stir(loaded = false) {
  if (!sea?.file || at.path !== '/' + sea.file) return;
  const { mode, edit } = sea;
  say({ work: { slide: edit, mark: !!edit && mode !== 'say', wet: !!edit && mode === 'change', from: loaded && !!sea.fresh, go: !!edit && !sea.free } });
  if (loaded) sea.fresh = false;
}
const works = ({ file, slide = 0, mode }) => {
  if (!sea) return;
  if (file !== sea.file || mode === 'end') sea.edit = 0;
  Object.assign(sea, { file, mode });
  if (mode === 'change') sea.edit = slide; // 0 if the assistant does not say which
  if (mode === 'saved') { sea.edit = slide || sea.edit; sea.fresh = true; } else stir();
};
localStorage.removeItem('took'); // earlier versions guessed the time left from it

// ---------- one message ----------
const idle = () => at.path === '/' && !store?.open && !file?.open; // the page with all decks
const stamps = async () => new Map((await invoke('list_files')).map(f => [f.path, f.stamp]));
let glances = ''; // where the pictures are that the assistant looks at
let stopped = false;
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
  remember();
  mark();
  play('send');
  if (here()) { add(you({ text: message, given })); log.scrollTop = log.scrollHeight; }
  const el = answer(turn), body = el.querySelector('.body'), open = spot.deck, source = async path => new TextDecoder().decode(new Uint8Array(await invoke('read_file', { path })));
  sea = { edit: 0 };
  const wait = waiting({ make, load: source, name: path => titleIn(names, path) || path.slice(6, -5), path: open, asked: message, tell: works });
  el.append(wait.el);
  own.live = el;
  if (here()) add(el);
  const answered = new Map(), named = new Set(), olds = new Map(); // olds: decks as they were when the assistant last saw them
  let parts = answered;
  const recall = path => { if (!olds.has(path)) olds.set(path, source(path).catch(() => '')); };
  if (open) recall(open);
  const version = await invoke('keep_version').catch(() => null), first = await stamps(), listed = names = await readList().catch(() => '');
  let edits = 0, queued = false, before = first, session = thread?.id, checking = Promise.resolve();
  const paint = () => { queued = false; const stay = here() && pinned(); write(body, turn.text = [...answered.values()].join('\n\n')); if (stay) log.scrollTop = log.scrollHeight; };
  // an agent names a deck when it reads one too, so only a changed file counts
  const compare = () => checking = checking.then(async () => {
    const now = await stamps();
    for (const file of named) if (now.has(file) && now.get(file) !== before.get(file)) {
      if (!turn.files.includes(file)) turn.files.push(file);
      own.deck ||= file;
      play('change', edits++);
      const files = own.turns.flatMap(t => t.given || []);
      if (files.length) for (const [from, to] of used(files, await source(file))) await invoke('place_attached', { from, to }).catch(() => {});
      await wait.saved(file);
      if (at.path === '/' + file) say('reload'); // the change appears as soon as it is written
      else if (file !== LIST && !first.has(file) && here() && (idle() || !sea?.free && at.path === '/' + open)) openDeck(file, true); // and so does a new deck, unless the person went somewhere else
    }
    before = now;
  }).catch(() => {});
  const hear = line => {
    for (const e of read(line)) {
      if (e.session) session = e.session;
      if (e.text) { parts.set(e.key, e.full ? e.text : (parts.get(e.key) || '') + e.text); wait.say('Writing'); wait.heard([...parts.values()].join('\n')); if (!queued) { queued = true; requestAnimationFrame(paint); } }
      if (e.doing) e.on ? wait.step(e.on, e.doing) : wait.say(e.doing);
      if (e.used?.length) { e.used.forEach(f => { named.add(f); recall(f); }); compare(); }
      if (e.failed) turn.failed = e.failed;
    }
  };
  let place = '';
  if (open) {
    place = where(open, spot.slide, spot.picked);
    if (slidesOf(await olds.get(open) || '').length === 1) place += STARTED;
  }
  const pass = (earlier, prompt = place + aside + tell(given) + (message || 'Look at what I attached.'), shown = given.flatMap(g => g.parts.filter(p => /\.(png|jpe?g|gif|webp)$/i.test(p)).map(p => `${g.id}/${p}`)).slice(0, 20)) => {
    const events = Object.assign(new Channel(), { onmessage: hear }); // a channel serves one call only
    const told = earlier.length ? `[Earlier in this chat:\n${earlier.map(t => `${t.who === 'you' ? 'User' : 'Bardi'}: ${tell(t.given)}${t.text}`).join('\n').slice(-8000)}]\n\n` : '';
    return invoke('chat', { agent, model: use.model[agent] || null, session: session || null, prompt: told + prompt, pictures: shown, events }).catch(why => { turn.failed ||= String(why); });
  };
  const glance = async files => {
    const id = crypto.randomUUID().slice(0, 8), shots = [], jobs = [];
    for (const file of files) {
      const now = await source(file).catch(() => ''), slides = touched(await olds.get(file) || '', now, file === at.path.slice(1) ? at.slide : 0);
      olds.set(file, now);
      jobs.push([file, slides.slice(0, 12 - jobs.reduce((n, [, s]) => n + s.length, 0))]);
    }
    const all = jobs.flatMap(([, slides]) => slides);
    if (all.length) wait.say(looking(all));
    glances = id;
    for (const [file, slides] of jobs) if (slides.length) for (const { slide, picture } of await pictures({ make, home, file, slides, theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark', stopped: () => stopped })) {
      const path = `${id}/${shots.length + 1}-slide-${slide}.jpg`;
      if (await invoke('attach_file', new Uint8Array(picture), { headers: { path: encodeURIComponent(path) } }).then(() => true, () => false)) shots.push({ file, slide, path });
    }
    return shots;
  };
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
  const found = await listAll(invoke).catch(() => false); // it may have stopped before the new deck was in the menu
  await compare();
  if (turn.files.length) {
    if (!turn.files.includes(own.deck)) own.deck = turn.files[0]; // it made another deck
    turn.version = version;
    turn.listed = before.get(LIST) !== first.get(LIST); // a new deck also changed the menu
    if (turn.listed) {
      const list = await readList().catch(() => listed);
      turn.list = before.get(LIST);
      turn.menu = Object.fromEntries(turn.files.filter(f => entryOf(list, f) !== entryOf(listed, f)).map(f => [f, entryOf(listed, f)]));
    }
  }
  paint();
  wait.end();
  sea = null;
  if (glances) { glances = ''; if (!lost) tidy(); } // the pictures were only for the assistant
  if (cut) { turn.stopped = true; delete turn.failed; }
  else if (!turn.text && !turn.failed) turn.failed = `${name} stopped without an answer.`;
  play(turn.stopped ? 'stop' : turn.failed ? 'fail' : 'done');
  const stay = here() && pinned();
  finish(el, turn);
  if (turn.failed && !turn.files.length) el.append(make('button', { className: 'again', textContent: 'Try again', onclick: () => { if (busy) return; own.turns.splice(-2); draw(); text.value = message; adding = given.map(g => ({ given: g })); drawAdding(); submit(message); } })); // the message waits in its box if the agent is not ready
  if (stay) log.scrollTop = log.scrollHeight;
  own.turns.push(turn);
  if (session) own.sessions[agent] = { id: session, seen: own.turns.length };
  own.at = Date.now();
  delete own.live;
  busy = null;
  own.unread = !here();
  remember(own);
  if (turn.failed) ready(); // signed out meanwhile: the way back appears
  if (at.path === '/' && (turn.files.length || found)) say('reload');
  mark();
  own.paused = !own.gone && !!(turn.stopped || turn.failed); // what waits may depend on this answer
  drawQueue();
  next();
  if (!$('chats').hidden && !$('chats').querySelector('form')) { const on = $('chats').contains(document.activeElement); chats.draw(); if (on && document.activeElement === document.body) chats.focus(); }
}

const grow = () => { text.style.height = 'auto'; text.style.height = text.scrollHeight + 'px'; document.body.classList.toggle('typed', !!text.value.trim() || !!adding.length); };
// ---------- files for the next message ----------
let adding = []; // { given, busy }: what `prepare` gives, once it is done
const tidy = () => invoke('keep_attached', { ids: [...kept.flatMap(c => c.turns).flatMap(t => t.given || []), ...adding.map(a => a.given), ...line.flatMap(m => m.given)].map(g => g.id).concat(glances || []) }).catch(() => {});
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
    a.busy = prepare(file, id, (name, body) => invoke('attach_file', body, { headers: { path: encodeURIComponent(`${id}/${name}`) } }))
      .then(given => { a.given = given; a.busy = null; drawAdding(); }, () => { adding = adding.filter(b => b !== a); drawAdding(`“${file.name}” could not be read. Try again, or use another file.`); });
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
const hint = () => { const v = text.value.toLowerCase(); $('command').hidden = !(v && '/btw'.startsWith(v) || /^\/btw\s/.test(v)); };
const complete = () => { if (!/^\/btw\s/i.test(text.value)) text.value = '/btw '; grow(); hint(); text.focus(); };
$('command').onclick = complete;

const look = async () => { // what is on screen
  if (!at.path.startsWith('/decks/')) return { deck: '' };
  say('where');
  await new Promise(r => setTimeout(r, 60));
  return { deck: at.path.startsWith('/decks/') ? at.path.slice(1) : '', slide: at.slide, picked: at.picked };
};
let sending = false; // while files are read
const submit = async message => {
  const own = chat, side = /^\/btw(?:\s+([^]*))?$/i.exec(message);
  if (sending || !message && !adding.length || side && !side[1] || !await ready() || sending) return;
  if (side) { text.value = ''; hint(); grow(); return btw(side[1]); }
  sending = true;
  const spot = await look();
  const slow = setTimeout(() => { $('given-note').textContent = 'Reading what you named'; }, 400);
  await Promise.all(adding.map(a => a.busy));
  const save = (path, body) => invoke('attach_file', body, { headers: { path: encodeURIComponent(path) } });
  const found = await fromPaths(message, { take: (id, words) => invoke('attach_path', { id, words }), read: async path => new Uint8Array(await invoke('read_attached', { path })), save }).catch(() => ({ given: [], aside: '[A path in this message could not be read.]\n\n' }));
  clearTimeout(slow);
  sending = false;
  if (own.gone || !message && !adding.length) return;
  const given = [...adding.map(a => a.given), ...found.given];
  adding = [];
  text.value = '';
  drawAdding();
  hint();
  own.paused = false;
  const m = { own, message, given, aside: found.aside, spot };
  if (!busy) return ask(m);
  line.push(m);
  own.title ||= nameFor(message || given[0].name);
  own.deck ||= spot.deck;
  if (!kept.includes(own)) kept.push(own);
  play('tap');
  mark();
};
text.addEventListener('input', () => { grow(); hint(); });
text.addEventListener('keydown', e => {
  if (['Enter', 'Tab'].includes(e.key) && !e.shiftKey && !e.isComposing && !$('command').hidden && !/^\/btw\s/i.test(text.value)) { e.preventDefault(); return complete(); }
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
draw();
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
const account = startBackup({ show: (...ask) => cover({ ask }), play, updates, invoke, listen, port: Number(new URL(home).port), make, privacy, root: $('backup'), dot: $('backup-dot'), onPulled: () => say('reload') });

// ---------- sharing ----------
// the deck makes its own single-file copy (portableHTML in kit.js), because only its page knows what it uses
const copy = path => new Promise((done, stop) => {
  const late = setTimeout(() => { removeEventListener('message', hear); stop(new Error('The deck did not answer. Open it again, then try once more.')); }, 30000);
  const hear = e => {
    if (e.origin !== origin || e.source !== deck.contentWindow || e.data?.portable !== '/' + path) return;
    clearTimeout(late);
    removeEventListener('message', hear);
    if (e.data.html) done(e.data); else stop(new Error(e.data.why));
  };
  addEventListener('message', hear);
  say('portable');
});
// the chat opens with a request, and the part to fill in or check is selected
const suggest = (words, from, to) => {
  if (showing !== 'chat') show('chat');
  text.value = words;
  grow();
  text.focus();
  text.setSelectionRange(from, to);
};
const online = [ // where a deck can still be after it is deleted here
  { stays: 'its share link keeps working', has: path => share.linked(path), end: path => share.unshare(path) },
  { stays: 'it stays in the deck store', has: path => store.offered(path), end: path => store.withdraw(path) },
];
const manage = startManage({ make, invoke, play, openDeck, frame: deck, online, refresh: () => say('reload'), newPage: props => cover(props, () => { if (showing === 'chat' && text.value) text.focus(); }, newDeck), askChat: words => suggest(words, words.length, words.length) });
store = startStore({ account, make, root: $('store'), dot: $('store-dot'), copy, invoke, play, opened: openDeck, own: () => $('home').click(),
  reference: path => {
    openDeck(path);
    suggest(`Make a new deck about YOUR TOPIC. Use ${path} as the reference for its look and animation, and leave that file as it is.`, 22, 32);
  } });
file = startOpened({ make, root: $('opened'), home, copy, invoke, listen, play, openDeck, show: () => {
  shop(false);
  if (showing === 'share') show('share');
  $('opened').hidden = false;
  deck.hidden = true;
  head();
} });
const share = startShare({ account, make, root: $('share'), copy, invoke, play, offer: store.offer, fileBox: file.fileBox });

// ---------- the first launch ----------
if (!localStorage.getItem('welcomed')) {
  const helpers = {
    all: AGENTS,
    still: STILL,
    look: () => Promise.all(Object.keys(AGENTS).map(id => check(id).catch(() => { states[id] = 'missing'; }))).then(() => ({ ...states })),
    choose: id => { decided = true; use.agent = id; remember(); label(); },
    get: page => invoke('open_page', { url: `https://${page}` }),
  };
  cover({ google: account.google, turnOn: account.turnOn, helpers }, () => { localStorage.setItem('welcomed', '1'); play('done'); });
}
