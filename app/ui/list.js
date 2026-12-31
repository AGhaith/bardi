// Changes one entry of decks/list.js and leaves the rest of the text as it is. People and agents write that file by hand,
// so it is read as text: running it would run whatever is in it.
import { entry, listMissing } from './sync.js';

const LIST = 'decks/list.js';

/** Where a deck's entry is: { from, to, title, dune and about: [from, to] of the quoted words }. Null if the deck is not in the list. */
export function find(list, path) {
  const open = [];
  for (let k = 0; k < list.length; k++) {
    const c = list[k];
    if (c === '/' && list[k + 1] === '/') { k = list.indexOf('\n', k); if (k < 0) return null; }
    else if (c === '/' && list[k + 1] === '*') { k = list.indexOf('*/', k) + 1; if (k < 1) return null; }
    else if (c === '{') open.push({ from: k });
    else if (c === '}') { const own = open.pop(); if (own?.hit) return { from: own.from, to: k + 1, title: own.title, dune: own.dune, about: own.about }; }
    else if (c === '"' || c === "'" || c === '`') {
      const from = k;
      for (k++; k < list.length && list[k] !== c; k++) if (list[k] === '\\') k++;
      const own = open.at(-1), name = list.slice(Math.max(0, from - 99), from).match(/(\w+)['"]?\s*:\s*$/)?.[1];
      if (own && name === 'file' && list.slice(from + 1, k).replace(/\\(.)/g, '$1') === path) own.hit = true;
      if (own && ['title', 'dune', 'about'].includes(name)) own[name] = [from, k + 1];
    }
  }
  return null;
}

const said = (list, at) => at ? list.slice(at[0] + 1, at[1] - 1).replace(/\\u([\da-f]{4})|\\(.)/gi, (_, hex, c) => hex ? String.fromCharCode(parseInt(hex, 16)) : 'nrt'.includes(c) ? ' ' : c) : '';
/** A deck's title as the menu shows it, or ''. */
export const titleIn = (list, path) => said(list, find(list, path)?.title);
/** The dune a deck is in, or ''. A dune is a name that decks share; without decks there is none. */
export const duneIn = (list, path) => said(list, find(list, path)?.dune);

/** What the menu says about a deck, or ''. */
export const aboutIn = (list, path) => said(list, find(list, path)?.about);

/** Puts a deck in a dune; '' takes it out. */
export function putIn(list, path, dune) {
  const at = find(list, path);
  if (!at) throw new Error('Bardi could not read this mirage in your list, so nothing was changed.');
  if (at.dune) return list.slice(0, at.dune[0]) + JSON.stringify(dune) + list.slice(at.dune[1]);
  if (!dune) return list;
  const lines = list.slice(at.from, at.to).match(/^\{(\r?\n[ \t]+)/)?.[1] || ' '; // on a line of its own, if the others are
  return `${list.slice(0, at.from + 1)}${lines}dune: ${JSON.stringify(dune)},${list.slice(at.from + 1)}`;
}

export function retitle(list, path, title) {
  const at = find(list, path);
  if (!at?.title) throw new Error('Bardi could not read this mirage in your list, so nothing was changed.');
  return list.slice(0, at.title[0]) + JSON.stringify(title) + list.slice(at.title[1]);
}

/** A deck's page with this title. */
export const titled = (page, title) => page.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${title.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</title>`);

/** Without the deck, and the text that was taken out, for `putBack`. */
export function takeOut(list, path) {
  const at = find(list, path);
  if (!at) return { list, text: '' };
  const from = list.slice(0, at.from).replace(/[ \t]+$/, '').length, to = at.to + list.slice(at.to).match(/^\s*,?[ \t]*\r?\n?/)[0].length;
  return { list: list.slice(0, from) + list.slice(to), text: list.slice(from, to) };
}

const top = (list, text) => {
  const at = list.match(/DECKS\s*=\s*\[[ \t]*\r?\n?/);
  if (!at) throw new Error('The list of your mirages has a mistake, so this one could not be added to it.');
  const k = at.index + at[0].length;
  return list.slice(0, k) + (at[0].endsWith('\n') ? '' : '\n') + text + list.slice(k);
};
export const putBack = (list, text) => top(list, /,\s*$/.test(text) ? text : `${text.trimEnd()},\n`);
/** The text of a deck's entry, or '' without one. */
export const entryOf = (list, path) => { const at = find(list, path); return at ? list.slice(at.from, at.to) : ''; };
/** Puts `text` where the deck's entry is; '' takes the entry out. */
export function swap(list, path, text) {
  const at = find(list, path);
  if (!at) return text ? putBack(list, `  ${text}`) : list;
  return text ? list.slice(0, at.from) + text + list.slice(at.to) : takeOut(list, path).list;
}
export const putFirst = (list, deck) => top(list, entry(deck));

/** Gives every deck that the menu would not show an entry, for example one an agent wrote but never listed. Says whether there were any. */
export async function listAll(invoke) {
  const text = new TextDecoder(), read = async path => text.decode(new Uint8Array(await invoke('read_file', { path })));
  const [files, list] = await Promise.all([invoke('list_files'), read(LIST)]);
  const decks = await Promise.all(files.filter(f => f.path.endsWith('.html') && !list.includes(f.path)).map(async f => {
    const page = new DOMParser().parseFromString(await read(f.path), 'text/html');
    return { path: f.path, title: page.title || f.path.slice(6, -5), slides: page.querySelectorAll('.stage > section').length, date: new Date().toISOString().slice(0, 10) };
  }));
  const next = listMissing(list, decks);
  if (next === list) return false;
  await invoke('write_file', new TextEncoder().encode(next), { headers: { path: encodeURIComponent(LIST) } });
  return true;
}
