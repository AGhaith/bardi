import { startBackup } from './backup.js';

const { invoke, Channel } = window.__TAURI__.core;
const $ = id => document.getElementById(id);
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
document.documentElement.classList.toggle('mac', navigator.platform.startsWith('Mac'));

// ---------- the deck on screen ----------
const deck = $('deck'), home = await invoke('server_url'), origin = new URL(home).origin;
const say = word => deck.contentWindow.postMessage(word, origin);
let at = { path: '/', slide: 1 };
addEventListener('message', e => {
  if (e.origin !== origin || e.source !== deck.contentWindow || typeof e.data?.bardi !== 'string') return;
  const url = new URL(e.data.bardi, origin);
  at = { path: decodeURIComponent(url.pathname), slide: parseInt(url.hash.slice(1), 10) || 1 };
  const inDeck = at.path.startsWith('/decks/');
  $('title').textContent = inDeck ? e.data.title : 'Your decks';
  $('about').textContent = inDeck ? `About ${at.path.slice(7)}` : '';
  document.documentElement.dataset.theme = e.data.theme === 'light' ? 'light' : 'dark';
});
deck.src = home;
deck.addEventListener('load', () => invoke('show_window'), { once: true });
$('home').onclick = () => { deck.src = home; };
$('folder').onclick = () => invoke('open_folder');
const openDeck = path => { deck.src = home + path; };

// ---------- the panel ----------
const panel = $('panel');
let showing = null;
const show = name => {
  showing = showing === name ? null : name;
  if (showing) { $('chat').hidden = showing !== 'chat'; $('backup').hidden = showing !== 'backup'; }
  document.body.classList.toggle('open', !!showing);
  panel.inert = !showing;
  for (const tab of ['chat', 'backup']) $(`${tab}-tab`).setAttribute('aria-expanded', showing === tab);
  if (showing === 'chat') { $('text').focus({ preventScroll: true }); checkClaude(); }
};
$('chat-tab').onclick = () => show('chat');
$('backup-tab').onclick = () => show('backup');

// ---------- chat ----------
const log = $('log'), text = $('text'), send = $('send');
let session = null, busy = false;
const pinned = () => log.scrollHeight - log.scrollTop - log.clientHeight < 60;
const add = el => { const stay = pinned(); log.querySelector('.hello')?.remove(); log.append(el); if (stay) log.scrollTop = log.scrollHeight; return el; };

const hello = () => log.replaceChildren(make('div', { className: 'hello' },
  make('h2', { textContent: 'What should your next deck be about?' }),
  make('p', { textContent: 'Claude builds and edits the decks on this computer. Open a deck to ask about it.' }),
  ...['Make a 10-slide deck about how coffee is made, for people who have only had instant', 'Make the opening slide fill the whole screen'].map(t =>
    make('button', { textContent: t, onclick: () => { text.value = t; grow(); text.focus(); } }))));
hello();

// **bold** and `code` only, built as elements so nothing Claude writes can become markup
const write = (el, raw) => el.replaceChildren(...raw.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/).map(part =>
  /^\*\*.+\*\*$/.test(part) ? make('strong', { textContent: part.slice(2, -2) }) : /^`.+`$/.test(part) ? make('code', { textContent: part.slice(1, -1) }) : part));

const notice = (words, label, act) => {
  $('notice').hidden = !words;
  if (!words) return;
  $('notice').querySelector('p').textContent = words;
  Object.assign($('notice').querySelector('button'), { textContent: label, onclick: act, disabled: false });
};
async function checkClaude() {
  const status = await invoke('claude_status');
  if (status === 'missing') notice('The chat uses Claude Code, which is not installed on this computer. Install it from claude.com/claude-code, then check again.', 'Check again', checkClaude);
  else if (status === 'signed-out') notice('Sign in to Claude Code to start. Your browser opens on Anthropic’s own page, and Bardi never sees your password.', 'Sign in', async e => {
    e.target.disabled = true;
    e.target.textContent = 'Waiting for your browser';
    await invoke('claude_login').catch(why => add(make('div', { className: 'error', textContent: why })));
    checkClaude();
  });
  else notice('');
  return status === 'ready';
}

const fileOf = input => { const m = /(?:^|[\\/])decks[\\/]([^\\/]+\.html)$/.exec(input?.file_path || ''); return m && `decks/${m[1]}`; };
async function ask(message) {
  busy = true;
  send.textContent = 'Stop';
  send.className = 'stop';
  const nearEnd = add(make('div', { className: 'you', textContent: message }));
  nearEnd.scrollIntoView({ block: 'end' });
  const step = add(make('div', { className: 'step' }, make('i', { className: 'dot busy' }), 'Thinking'));
  const status = words => { step.lastChild.textContent = words; };
  const changed = new Set(), waiting = new Map();
  let words = '', bubble = null, queued = false, failed = '';
  const paint = () => {
    queued = false;
    const stay = pinned();
    if (!bubble) { bubble = make('div', { className: 'claude' }); step.before(bubble); }
    write(bubble, words);
    if (stay) log.scrollTop = log.scrollHeight;
  };
  const events = new Channel();
  events.onmessage = line => {
    let e;
    try { e = JSON.parse(line); } catch { return; }
    if (e.session_id) session = e.session_id;
    if (e.parent_tool_use_id) return; // a helper's inner steps
    if (e.type === 'stream_event') {
      const { type, delta, content_block: block } = e.event;
      if (type === 'content_block_start' && block?.type === 'text') { words = ''; bubble = null; status('Writing'); }
      if (type === 'content_block_delta' && delta.type === 'text_delta') { words += delta.text; if (!queued) { queued = true; requestAnimationFrame(paint); } }
    } else if (e.type === 'assistant') {
      for (const part of e.message.content) if (part.type === 'tool_use') {
        const file = fileOf(part.input), edits = ['Edit', 'Write', 'MultiEdit'].includes(part.name);
        status(edits ? `Changing ${file?.slice(6) || 'a file'}` : part.name === 'Read' ? `Reading ${part.input.file_path?.split(/[\\/]/).pop() || 'a file'}` : 'Looking through the decks');
        if (edits && file) waiting.set(part.id, file);
      }
    } else if (e.type === 'user' && Array.isArray(e.message.content)) {
      for (const part of e.message.content) {
        const file = part.type === 'tool_result' && waiting.get(part.tool_use_id);
        if (!file || part.is_error) continue;
        changed.add(file);
        if (at.path === '/' + file) say('reload'); // the change appears as soon as it is written
      }
      status('Thinking');
    } else if (e.type === 'result' && e.is_error) failed = e.result || 'Claude could not finish.';
  };
  let where = '';
  if (at.path.startsWith('/decks/')) {
    say('where');
    await new Promise(r => setTimeout(r, 60));
    where = `[The user has ${at.path.slice(1)} open on slide ${at.slide}.]\n\n`;
  }
  await invoke('chat', { prompt: where + message, session, events }).catch(why => { failed = failed || String(why); });
  if (queued) paint();
  step.remove();
  if (failed) add(make('div', { className: 'error', textContent: failed }));
  for (const file of changed) if (at.path !== '/' + file) {
    add(make('div', { className: 'step' }, `Changed ${file.slice(6)}`, make('button', { textContent: 'Open', onclick: () => openDeck(file) })));
  }
  if (at.path === '/' && changed.size) say('reload');
  busy = false;
  send.textContent = 'Send';
  send.className = 'main';
}

const grow = () => { text.style.height = 'auto'; text.style.height = text.scrollHeight + 'px'; };
text.addEventListener('input', grow);
text.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!busy) $('ask').requestSubmit(); } });
$('ask').addEventListener('submit', async e => {
  e.preventDefault();
  if (busy) return invoke('chat_stop');
  const message = text.value.trim();
  if (!message || !await checkClaude() || busy) return;
  text.value = '';
  grow();
  ask(message);
});
$('fresh').onclick = () => { if (busy) return; session = null; hello(); text.focus(); };

startBackup({ invoke, make, root: $('backup'), dot: $('backup-dot'), onPulled: () => say('reload') });
