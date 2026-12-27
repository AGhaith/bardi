import assert from 'node:assert/strict';
import { arrange, freeName, pictures, toBytes, toText } from '../ui/bundle.js';

assert.deepEqual(pictures(`<img src="img/a.png"><i style="background:url(img/b%20c.webp)"> 'img/a.png' myimg/x.png ../img/y.png img/z.exe`).map(p => p.path), ['decks/img/a.png', 'decks/img/b c.webp']);
assert.equal(freeName('It’s only a dot!', new Set()), 'decks/it-s-only-a-dot.html');
assert.equal(freeName('../../Évil', new Set(['decks/evil.html'])), 'decks/evil-2.html');
assert.equal(freeName('Über Österreich', new Set()), 'decks/uber-osterreich.html');
assert.equal(freeName('أشياء مهمة', new Set()), 'decks/أشياء-مهمة.html');
assert.equal(freeName('قهوة', new Set()), 'decks/قهوة.html');
assert.equal(freeName('***', new Set(['decks/deck.html'])), 'decks/deck-2.html');
const big = Uint8Array.from({ length: 70000 }, (_, k) => k % 256);
assert.deepEqual(toBytes(toText(big)), big);

const html = '<img src="img/a.png"><img src="img/b.png"><img src="img/c.png">', images = { 'decks/img/a.png': toText(new Uint8Array([1])), 'decks/img/b.png': toText(new Uint8Array([2])), 'decks/img/c.png': toText(new Uint8Array([3])), 'decks/kit.js': toText(new Uint8Array([4])), 'decks/img/../kit.js': '' };
const mine = { 'decks/img/a.png': new Uint8Array([1]), 'decks/img/b.png': new Uint8Array([9]) };
const { path, files } = await arrange({ html, images }, 'My Deck', new Set([...Object.keys(mine), 'decks/my-deck.html']), async p => mine[p]);
assert.equal(path, 'decks/my-deck-2.html');
assert.deepEqual(files.map(f => f.path), ['decks/img/my-deck-b.png', 'decks/img/c.png', path], 'nothing that is here is written over');
assert.equal(new TextDecoder().decode(files.at(-1).bytes), '<img src="img/a.png"><img src="img/my-deck-b.png"><img src="img/c.png">');
await assert.rejects(arrange({ html: 1 }, 'x', new Set()), /damaged/);
console.log('bundle ok');
