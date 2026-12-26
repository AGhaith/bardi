// node app/tests/pack.test.mjs
import assert from 'node:assert/strict';
import { mark, pack, unpack } from '../ui/pack.js';

const page = new TextEncoder().encode('<p>Größe</p>\n'.repeat(2000)), small = await pack('decks/a.html', page);
assert.ok(small.length < page.length / 20);
assert.deepEqual(await unpack('decks/a.html', small), page);
assert.deepEqual(await unpack('decks/a.html', page), page, 'backed up before files were compressed');
assert.equal(await pack('decks/img/a.png', page), page, 'a small picture stays as it is');
const broken = new Uint8Array(400 * 1024);
assert.equal(await pack('decks/img/a.png', broken), broken, 'a picture that cannot be read stays as it is');
assert.match(mark(page), /^[0-9a-f]{24}$/);
assert.notEqual(mark(page), mark(page.with(5, 1)));
console.log('pack ok');
