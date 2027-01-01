// The page with all looks: the ones somebody made, by hand or with the chat, and the ones that come with Bardi.
import { BUILT_IN } from './looks.js';
import { swatch } from './lookmaker.js';

const DOTS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg>';

/** `does` has what can be done with a look (manage.js); `chat` opens the chat. */
export function startLooks({ root, make, play, all, does, chat }) {
  let seen = null; // the looks that were on the page: a new one comes in with a move
  const named = title => ({ title, ariaLabel: title });
  const card = (l, k) => {
    const mine = l.value === undefined, more = make('button', { type: 'button', className: 'more', ...named(`More for “${l.name}”`), onclick: () => { const q = more.getBoundingClientRect(); play('tap'); does.menu(l, q.x + q.width / 2, q.bottom); } });
    more.innerHTML = DOTS;
    return make('li', { className: seen && mine && !seen.includes(l.look) ? 'new' : '', style: `--k:${k}` },
      make('button', { type: 'button', className: 'wears', ...named(mine ? `Change “${l.name}”` : `Make your own from “${l.name}”`), onclick: () => { play('tap'); does[mine ? 'change' : 'copy'](l); } }, make('div', { className: 'cover' }, swatch({ make, look: l.look })), make('span', { textContent: l.name, dir: 'auto' })), more);
  };
  const grid = (list, name) => { const ul = make('ul', { className: 'grid' }, ...list.map(card)); ul.setAttribute('aria-label', name); return ul; };
  const draw = mine => {
    const on = root.contains(document.activeElement) && document.activeElement.title, at = root.scrollTop;
    root.replaceChildren(
      make('div', { className: 'top' }, make('div', {}, make('h1', { textContent: 'Your looks' }), make('p', { textContent: 'Colours and titles that any mirage can wear.' })),
        make('div', { className: 'row' }, make('button', { type: 'button', textContent: 'Ask the chat', onclick: () => { play('tap'); chat(); } }), make('button', { type: 'button', className: 'main', textContent: 'Make a look', onclick: () => { play('tap'); does.make(); } }))),
      mine.length ? grid([...mine].reverse(), 'Your looks') : make('p', { className: 'none', textContent: 'None of your own yet. Describe one to the chat, such as “a rainy night in Tokyo”, or make one by hand.' }),
      make('h3', { textContent: 'Come with Bardi' }), grid(BUILT_IN, 'Looks that come with Bardi'));
    root.scrollTop = at;
    if (on) [...root.querySelectorAll('button')].find(b => b.title === on)?.focus({ preventScroll: true });
    seen = mine.map(l => l.look);
  };
  const load = async () => draw(await all().catch(() => []));
  new MutationObserver(() => { if (!root.hidden) load(); }).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  return {
    draw: mine => { if (!root.hidden) draw(mine); },
    show() { root.hidden = false; seen = null; root.scrollTop = 0; load(); },
    hide() { root.hidden = true; },
    get open() { return !root.hidden; },
  };
}
