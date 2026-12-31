import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { dye, unzipDeck, zip } from '../ui/opened.js';

const deck = { html: '<title>قهوة</title>', images: { 'decks/img/a.png': 'AQI=' } };
const bytes = await zip(deck.html, deck.images, 'ann');
assert.deepEqual([...bytes.slice(0, 2)], [0x1f, 0x8b]);
const dyed = dye(bytes, [[11, 42, 91], [242, 247, 255], [255, 217, 94]]);
assert.deepEqual([...dyed.slice(10, 25)], [13, 0, 66, 68, 9, 0, 11, 42, 91, 242, 247, 255, 255, 217, 94]);
assert.deepEqual(await unzipDeck(dyed), { ...deck, by: 'ann' }, 'colours for the icon do not get in the way');
assert.equal(dye(bytes, undefined), bytes);
assert.deepEqual(await unzipDeck(bytes), { ...deck, by: 'ann' }, 'what goes in comes out');
assert.equal((await unzipDeck(await zip(deck.html, deck.images, 'Ann <b>'))).by, '', 'only a username');
for (const bad of ['', 'hello', 'null', '{"html":"x","images":{}}', '{"bardi":1,"html":1,"images":{}}', '{"bardi":1,"html":"x"}']) await assert.rejects(unzipDeck(gzipSync(bad)), /damaged/, bad);
await assert.rejects(unzipDeck(new Uint8Array([1, 2, 3])), /damaged/);
await assert.rejects(unzipDeck(gzipSync('{"bardi":2}')), /newer Bardi/);
await assert.rejects(unzipDeck(gzipSync(Buffer.alloc(301 * 1024 * 1024))), /damaged/, 'a small file must not fill the memory');
console.log('opened ok');
