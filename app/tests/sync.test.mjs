// node app/tests/sync.test.mjs
import assert from 'node:assert/strict';
import { copyName, listMissing, plan } from '../ui/sync.js';

const step = (local, remote, known) => plan(local ? [{ path: 'a', stamp: local }] : [], remote ? [{ path: 'a', rev: remote }] : [], known ? { a: known } : {})[0]?.do;
const k = { stamp: 's1', rev: 1 };
assert.equal(step('s1', 1, k), undefined, 'nothing changed');
assert.equal(step('s2', 1, k), 'send');
assert.equal(step('s1', 2, k), 'fetch');
assert.equal(step('s2', 2, k), 'both', 'never pick a side silently');
assert.equal(step('s1', 1, null), 'both', 'first run with the same name on both sides');
assert.equal(step('s1', null, null), 'add');
assert.equal(step(null, 1, null), 'fetch', 'new computer');
assert.equal(step(null, 1, k), 'only-in-backup', 'deleted here');

assert.equal(copyName('decks/a.html', new Set(['decks/a-other-version.html'])), 'decks/a-other-version-2.html');

const list = "window.DECKS = [\n  { file: 'decks/a.html' }\n];\n", window = {};
new Function('window', listMissing(list, [{ path: 'decks/a.html' }, { path: 'decks/b.html', title: 'It\'s "B"', slides: 3, date: '2026-12-26' }]))(window);
assert.deepEqual(window.DECKS.map(d => d.file), ['decks/a.html', 'decks/b.html']);
assert.equal(window.DECKS[1].title, 'It\'s "B"');
assert.equal(listMissing(list, [{ path: 'decks/a.html' }]), list);
console.log('sync ok');
