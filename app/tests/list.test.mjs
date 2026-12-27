import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { find, putBack, putFirst, retitle, takeOut } from '../ui/list.js';

const run = text => new Function('window', `${text}; return window.DECKS;`)({});
const real = await readFile(new URL('../../decks/list.js', import.meta.url), 'utf8');
const names = text => run(text).map(d => d.file);

let list = retitle(real, 'decks/dot.html', 'It’s "quoted" \\ and\nnew');
assert.equal(run(list)[1].title, 'It’s "quoted" \\ and\nnew');
assert.deepEqual(run(list).toSpliced(1, 1), run(real).toSpliced(1, 1), 'the others stay as they are');

const out = takeOut(real, 'decks/dot.html');
assert.deepEqual(names(out.list), names(real).filter(f => f !== 'decks/dot.html'));
assert.deepEqual(names(putBack(out.list, out.text)), ['decks/dot.html', ...names(out.list)]);
assert.deepEqual(names(names(real).reduce((text, file) => takeOut(text, file).list, real)), [], 'every deck can go');
assert.deepEqual(names(putFirst(real, { path: 'decks/a.html', title: 'A', slides: 5, date: '2026-12-27' })), ['decks/a.html', ...names(real)]);

// written by somebody else: other quotes, one line, comments, braces in words, no comma at the end
const odd = `// file: 'decks/b.html'\nwindow.DECKS = [{ "file": "decks/a.html", "title": "A } { 'x'", tags: { title: 'no' } }, /* { file: 'decks/b.html' } */\n  { title: 'It\\'s B', file: 'decks/b.html' }]`;
assert.equal(run(retitle(odd, 'decks/b.html', 'New'))[1].title, 'New');
assert.equal(run(retitle(odd, 'decks/a.html', 'New'))[0].title, 'New');
assert.equal(run(retitle(odd, 'decks/a.html', 'New'))[0].tags.title, 'no');
assert.deepEqual(names(takeOut(odd, 'decks/b.html').list), ['decks/a.html']);
assert.deepEqual(names(putBack(takeOut(odd, 'decks/b.html').list, takeOut(odd, 'decks/b.html').text)), ['decks/b.html', 'decks/a.html']);
assert.equal(find(odd, 'decks/c.html'), null);
assert.equal(takeOut(odd, 'decks/c.html').list, odd);
assert.throws(() => retitle(odd, 'decks/c.html', 'x'), /nothing was changed/);
assert.throws(() => putFirst('window.', { path: 'decks/a.html', title: 'A' }), /mistake/);
console.log('list ok');
