import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { aboutIn, duneIn, entryOf, find, putBack, putFirst, putIn, retitle, swap, takeOut, titled, titleIn } from '../ui/list.js';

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

// an answer in the chat is undone, and brought back, after the list changed
const made = putFirst(real, { path: 'decks/tea.html', title: 'Tea', slides: 5, date: '2026-12-27' }), tea = entryOf(made, 'decks/tea.html'), later = retitle(putFirst(made, { path: 'decks/a.html', title: 'A', slides: 1, date: '2026-12-27' }), 'decks/dot.html', 'Mine');
const undone = swap(later, 'decks/tea.html', '');
assert.deepEqual(names(undone), ['decks/a.html', ...names(real)]);
assert.equal(run(undone).find(d => d.file === 'decks/dot.html').title, 'Mine');
assert.deepEqual(run(swap(undone, 'decks/tea.html', tea))[0], run(made)[0]);
assert.equal(swap(later, 'decks/dot.html', entryOf(real, 'decks/dot.html')), later.replace('"Mine"', real.slice(...find(real, 'decks/dot.html').title)));
assert.equal(swap(real, 'decks/none.html', ''), real);

// a dune is a name in the entries of its decks
for (const text of [real, odd]) for (const file of names(text)) {
  const inside = putIn(text, file, 'Term "1" \\ é');
  assert.equal(run(inside).find(d => d.file === file).dune, 'Term "1" \\ é');
  assert.equal(duneIn(inside, file), 'Term "1" \\ é');
  assert.equal(names(inside).length, names(text).length);
  assert.equal(run(putIn(inside, file, 'B')).find(d => d.file === file).dune, 'B');
  assert.equal(duneIn(putIn(inside, file, ''), file), '');
}
assert.equal(putIn(real, 'decks/dot.html', ''), real);
assert.equal(aboutIn(real, 'decks/dot.html'), run(real)[1].about);
assert.equal(run(putFirst(real, { path: 'decks/a.html', title: 'A', dune: 'Tea', slides: 5, date: '2026-12-27' }))[0].dune, 'Tea');
// a title may hold what HTML and replace() would read as something else
assert.equal(titled('<title>Old\nname</title><h1>Old</h1>', 'Tom & <$&>'), '<title>Tom &amp; &lt;$&amp;&gt;</title><h1>Old</h1>');
assert.equal(titleIn(retitle(real, 'decks/dot.html', 'A\r\n\tB'), 'decks/dot.html'), 'A   B');
// New dune looks at every mirage: this took 27 seconds with 200 of them
const many = Array.from({ length: 200 }, (_, k) => ({ path: `decks/d${k}.html`, title: `Title ${k}`, about: 'Some words about it. '.repeat(5), slides: 4, date: '2026-12-31' })).reduceRight(putFirst, 'window.DECKS = [\n];\n'), began = performance.now();
for (let k = 0; k < 200; k++) assert.equal(titleIn(many, `decks/d${k}.html`), `Title ${k}`);
assert.ok(performance.now() - began < 2000, 'a large library stays fast');
console.log('list ok');
