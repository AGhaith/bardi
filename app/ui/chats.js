// The chats on this computer: { id, title, deck, at, turns, sessions }. They are kept in the web view's own database, out of the
// folder the assistants work in, so one chat cannot read or change another. The list itself is drawn here too.
const base = () => new Promise((done, stop) => {
  const ask = indexedDB.open('bardi', 1);
  ask.onupgradeneeded = () => ask.result.createObjectStore('chats', { keyPath: 'id' });
  ask.onsuccess = () => done(ask.result);
  ask.onerror = () => stop(ask.error);
});
let opened = null;
const work = async (mode, act) => {
  const db = await (opened ||= base());
  return new Promise((done, stop) => { const deal = db.transaction('chats', mode), ask = act(deal.objectStore('chats')); deal.oncomplete = () => done(ask.result); deal.onerror = deal.onabort = () => stop(deal.error); });
};
export const readChats = () => work('readonly', all => all.getAll());
// `cut`: the answer at work, as it is if the app closes now
export const keepChat = ({ id, title, deck, at, turns, sessions, cut }) => work('readwrite', all => all.put({ id, title, deck, at, turns, sessions, ...(cut && { cut }) }));
export const dropChat = id => work('readwrite', all => all.delete(id));

/** A chat is called after its first message. */
export const nameFor = message => {
  const line = message.trim().split('\n')[0].replace(/\s+/g, ' ');
  return line.length <= 60 ? line : `${line.slice(0, 60).replace(/\s+\S*$/, '')}…`;
};
export const newest = chats => [...chats].sort((a, b) => b.at - a.at);
const simple = s => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase(); // as in the deck menu (index.html)
/** The chats with all of these words in their name, their deck's name or a message. */
export const search = (chats, words, deckName) => {
  const all = simple(words).split(/\s+/).filter(Boolean);
  return chats.filter(c => { const text = simple([c.title, deckName(c.deck), ...c.turns.map(t => t.text)].join('\n')); return all.every(w => text.includes(w)); });
};
export const when = (at, now = new Date()) => {
  const then = new Date(at), days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5);
  if (days <= 0) return then.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return days === 1 ? 'Yesterday' : then.toLocaleDateString([], { day: 'numeric', month: 'short', ...(then.getFullYear() !== now.getFullYear() && { year: 'numeric' }) });
};

export const PEN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 .9-4L16 4.9a2 2 0 0 1 2.8 0l.3.3a2 2 0 0 1 0 2.8L8 19.1z"/></svg>', BIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/></svg>';
/** Draws the list into `root`. `chats` gives them all, `deckName` a deck's title from its path. */
export function startList({ make, root, chats, current, answering, deckName, open, rename, remove }) {
  const field = make('input', { type: 'search', placeholder: 'Search chats', ariaLabel: 'Search chats', autocomplete: 'off' }), list = make('ul'), none = make('p', { className: 'quiet' });
  root.append(field, none, list);
  const button = (words, onclick, className = '') => make('button', { type: 'button', textContent: words, onclick, className });
  const row = chat => {
    const li = make('li', { className: chat === current() ? 'now' : '' });
    const back = where => { li.replaceWith(row(chat)); [...list.querySelectorAll(where)].find(b => b.dataset.id === chat.id)?.focus(); };
    const tool = (icon, name, className, onclick) => { const b = make('button', { type: 'button', className, title: name, ariaLabel: `${name} “${chat.title}”`, onclick }); b.innerHTML = icon; b.dataset.id = chat.id; return b; };
    const go = make('button', { type: 'button', className: 'go', onclick: () => open(chat) }, make('b', { textContent: chat.title }), make('small', {}, make('span', { textContent: deckName(chat.deck) || 'No mirage' }), make('time', { textContent: chat === answering() ? 'Answering' : chat.unread ? 'New answer' : when(chat.at) })));
    if (chat === current()) go.setAttribute('aria-current', 'true');
    if (chat === answering() || chat.unread) go.classList.add('new');
    li.append(go, tool(PEN, 'Rename', 'pen', () => {
      const name = make('input', { value: chat.title, maxLength: 120, ariaLabel: 'Name of the chat', autocomplete: 'off' });
      name.onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); back('.pen'); } };
      li.replaceChildren(make('form', { onsubmit: e => { e.preventDefault(); if (name.value.trim()) rename(chat, name.value.trim()); back('.pen'); } }, name, button('Save', null, 'main')));
      li.querySelector('.main').type = 'submit';
      name.select();
    }), tool(BIN, 'Delete', 'bin', () => {
      const no = button('Keep', () => back('.bin'));
      li.replaceChildren(make('form', { className: 'sure', onkeydown: e => { if (e.key === 'Escape') { e.preventDefault(); back('.bin'); } } }, make('span', { textContent: 'Delete this chat? Its mirages stay.' }), button('Delete', () => { remove(chat); draw(); field.focus(); }, 'danger'), no));
      no.focus();
    }));
    return li;
  };
  const draw = () => {
    const all = newest(chats()), found = field.value.trim() ? search(all, field.value, deckName) : all;
    field.hidden = !all.length;
    none.hidden = !!found.length;
    none.textContent = all.length ? 'No chat has these words.' : 'Your chats appear here.';
    list.replaceChildren(...found.map(row));
  };
  field.oninput = draw;
  return { draw, focus: () => (list.querySelector('.now .go') || list.querySelector('.go') || root).focus(), clear: () => { field.value = ''; } };
}
