import assert from 'node:assert/strict';
import { nameFor, newest, search, when } from '../ui/chats.js';
import { titleIn } from '../ui/list.js';

assert.equal(nameFor('  Make a deck\nabout tea '), 'Make a deck');
assert.equal(nameFor('word '.repeat(30)), `${'word '.repeat(12).trim()}…`);
const chats = [{ title: 'Café', deck: 'a', at: 1, turns: [{ text: 'Move the title' }] }, { title: 'Two', deck: 'b', at: 9, turns: [{ text: 'قهوة' }] }], name = d => ({ a: 'Tea', b: 'Moon' })[d];
assert.deepEqual(newest(chats).map(c => c.title), ['Two', 'Café']);
const find = words => search(chats, words, name).map(c => c.title);
assert.deepEqual([find('cafe tea'), find('MOVE'), find('moon'), find('قهوة'), find('cafe moon')], [['Café'], ['Café'], ['Two'], ['Two'], []]);
const now = new Date(2026, 11, 28, 0, 30);
assert.equal(when(new Date(2026, 11, 27, 23, 50), now), 'Yesterday');
assert.match(when(new Date(2026, 11, 28, 0, 10), now), /\d/);
assert.match(when(new Date(2025, 0, 2), now), /2025/);
assert.equal(titleIn(`window.DECKS = [{ file: 'decks/a.html', title: 'It\\'s' }]`, 'decks/a.html'), "It's");
assert.equal(titleIn('window.DECKS = []', 'decks/a.html'), '');
console.log('chats ok');
