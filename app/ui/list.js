// Changes one entry of decks/list.js and leaves the rest of the text as it is. People and agents write that file by hand,
// so it is read as text: running it would run whatever is in it.
import { entry } from './sync.js';

/** Where a deck's entry is: { from, to, title: [from, to] of the quoted title }. Null if the deck is not in the list. */
export function find(list, path) {
  const open = [];
  for (let k = 0; k < list.length; k++) {
    const c = list[k];
    if (c === '/' && list[k + 1] === '/') { k = list.indexOf('\n', k); if (k < 0) return null; }
    else if (c === '/' && list[k + 1] === '*') { k = list.indexOf('*/', k) + 1; if (k < 1) return null; }
    else if (c === '{') open.push({ from: k });
    else if (c === '}') { const own = open.pop(); if (own?.hit) return { from: own.from, to: k + 1, title: own.title }; }
    else if (c === '"' || c === "'" || c === '`') {
      const from = k;
      for (k++; k < list.length && list[k] !== c; k++) if (list[k] === '\\') k++;
      const own = open.at(-1), name = list.slice(0, from).match(/(\w+)['"]?\s*:\s*$/)?.[1];
      if (own && name === 'file' && list.slice(from + 1, k).replace(/\\(.)/g, '$1') === path) own.hit = true;
      if (own && name === 'title') own.title = [from, k + 1];
    }
  }
  return null;
}

export function retitle(list, path, title) {
  const at = find(list, path);
  if (!at?.title) throw new Error('This deck’s entry in decks/list.js could not be read, so nothing was changed.');
  return list.slice(0, at.title[0]) + JSON.stringify(title) + list.slice(at.title[1]);
}

/** Without the deck, and the text that was taken out, for `putBack`. */
export function takeOut(list, path) {
  const at = find(list, path);
  if (!at) return { list, text: '' };
  const from = list.slice(0, at.from).replace(/[ \t]+$/, '').length, to = at.to + list.slice(at.to).match(/^\s*,?[ \t]*\r?\n?/)[0].length;
  return { list: list.slice(0, from) + list.slice(to), text: list.slice(from, to) };
}

const top = (list, text) => {
  const at = list.match(/DECKS\s*=\s*\[[ \t]*\r?\n?/);
  if (!at) throw new Error('decks/list.js has a mistake, so the deck could not be added to it.');
  const k = at.index + at[0].length;
  return list.slice(0, k) + (at[0].endsWith('\n') ? '' : '\n') + text + list.slice(k);
};
export const putBack = (list, text) => top(list, /,\s*$/.test(text) ? text : `${text.trimEnd()},\n`);
export const putFirst = (list, deck) => top(list, entry(deck));
