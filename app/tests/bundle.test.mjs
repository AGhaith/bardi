import assert from 'node:assert/strict';
import { arrange, heaps, freeName, pictures, readdress, toBytes, toText } from '../ui/bundle.js';

assert.deepEqual(pictures(`<img src="img/a.png"><i style="background:url(img/b%20c.webp)"> 'img/a.png' myimg/x.png ../img/y.png img/z.exe <video src="./img/clip.mp4" poster="./img/a.png">`), ['decks/img/a.png', 'decks/img/b c.webp', 'decks/img/clip.mp4']);
assert.equal(readdress(`"img/a.png" "./img/a.png" "img/a.png.webp" "img/b.mp4"`, p => p === 'decks/img/a.png' ? 'X' : null), `"X" "X" "img/a.png.webp" "img/b.mp4"`);
assert.equal(freeName('It’s only a dot!', new Set()), 'decks/it-s-only-a-dot.html');
assert.equal(freeName('../../Évil', new Set(['decks/evil.html'])), 'decks/evil-2.html');
assert.equal(freeName('Über Österreich', new Set()), 'decks/uber-osterreich.html');
assert.equal(freeName('أشياء مهمة', new Set()), 'decks/أشياء-مهمة.html');
assert.equal(freeName('قهوة', new Set()), 'decks/قهوة.html');
assert.equal(freeName('***', new Set(['decks/deck.html'])), 'decks/deck-2.html');
const big = Uint8Array.from({ length: 70000 }, (_, k) => k % 256);
assert.deepEqual(toBytes(toText(big)), big);

const html = '<img src="img/a.png"><img src="img/b.png"><img src="img/c.png"><i style="background:url(./img/b.png)">', images = { 'decks/img/a.png': toText(new Uint8Array([1])), 'decks/img/b.png': toText(new Uint8Array([2])), 'decks/img/c.png': toText(new Uint8Array([3])), 'decks/kit.js': toText(new Uint8Array([4])), 'decks/img/../kit.js': '' };
const mine = { 'decks/img/a.png': new Uint8Array([1]), 'decks/img/b.png': new Uint8Array([9]) };
const { path, files } = await arrange({ html, images }, 'My Deck', new Set([...Object.keys(mine), 'decks/my-deck.html']), async p => mine[p]);
assert.equal(path, 'decks/my-deck-2.html');
assert.deepEqual(files.map(f => f.path), ['decks/img/my-deck-b.png', 'decks/img/c.png', path], 'nothing that is here is written over');
assert.equal(new TextDecoder().decode(files.at(-1).bytes), '<img src="img/a.png"><img src="img/my-deck-b.png"><img src="img/c.png"><i style="background:url(img/my-deck-b.png)">');
await assert.rejects(arrange({ html: 1 }, 'x', new Set()), /damaged/);

// names a person gives: spaces, brackets, an apostrophe, &. A list of pictures stays a list
const named = `<img src="img/photo (1).png"><img src="img/photo%20(2).png?x"><img src='img/my cat.jpg'><img src="img/Tom's.png"><img src="img/a&amp;b.png"><i style="background:url(&quot;img/c (3).png&quot;)"></i><style>i{background:url('img/d (4).png')}</style><img srcset="img/e.png 1x, img/f.png 2x"><img srcset="img/e.png, img/g.png 2x">`;
assert.deepEqual(pictures(named), ['photo (1).png', 'photo (2).png', 'my cat.jpg', "Tom's.png", 'a&b.png', 'c (3).png', 'd (4).png', 'e.png', 'f.png', 'g.png'].map(n => 'decks/img/' + n));
assert.equal(readdress(`<img src="img/photo (1).png"><img src='img/a.png'>`, p => p.endsWith('(1).png') ? 'img/x.png' : null), `<img src="img/x.png"><img src='img/a.png'>`);

// names that Windows does not take, and a letter of two halves at the cut
assert.equal(freeName('Aux', new Set()), 'decks/aux-deck.html');
assert.equal(freeName('Con air', new Set()), 'decks/con-air.html');
assert.equal(freeName('x'.repeat(59) + '\u{10428}\u{10428}', new Set()), `decks/${'x'.repeat(59)}\u{10428}.html`);
const odd = ['a:b.png', 'NUL.png', 'a*b|c.png', 'fine.v2.png', 'con-air.png'], given = await arrange({ html: odd.map(n => `<img src="img/${n}">`).join(''), images: Object.fromEntries(odd.map(n => ['decks/img/' + n, toText(new Uint8Array([1]))])) }, 'T', new Set(), async () => null);
assert.deepEqual(given.files.map(f => f.path.split('/').pop()), ['t-a-b.png', 't-nul.png', 't-a-b-c.png', 'fine.v2.png', 'con-air.png', 't.html']);
assert.equal(new TextDecoder().decode(given.files.at(-1).bytes), '<img src="img/t-a-b.png"><img src="img/t-nul.png"><img src="img/t-a-b-c.png"><img src="img/fine.v2.png"><img src="img/con-air.png">');

// Photo.png and photo.png are one file on Mac and Windows: nothing of their own is written over
assert.equal(freeName('Coffee', new Set(['decks/Coffee.html'])), 'decks/coffee-2.html');
const other = await arrange({ html: '<img src="img/photo.png"><img src="img/PHOTO.png"><img src="img/e\u0301.png">', images: { 'decks/img/photo.png': toText(new Uint8Array([1])), 'decks/img/PHOTO.png': toText(new Uint8Array([2])), 'decks/img/e\u0301.png': toText(new Uint8Array([3])) } }, 'Coffee', new Set(['decks/img/Photo.png', 'decks/img/\u00e9.png']), async () => new Uint8Array([1]));
assert.deepEqual(other.files.slice(0, 3).map(f => f.path), ['decks/img/coffee-photo.png', 'decks/img/coffee-photo-2.png', 'decks/img/coffee-e.png']);
console.log('bundle ok');

// decks of one dune are one card, in their own order; one that is alone in its dune stays a deck
{
  const d = (id, dune, at) => ({ id, title: id, author: 'A', downloads: at, ...(dune && { dune: { id: dune, name: dune.toUpperCase(), about: '', at } }) });
  const got = heaps([d('a'), d('b', 'x', 1), d('c', 'y', 0), d('e', 'x', 0)]);
  assert.deepEqual(got.map(g => [g.id, g.decks?.map(o => o.id)]), [['a', undefined], ['x', ['e', 'b']], ['c', undefined]]);
  assert.deepEqual([got[1].title, got[1].downloads], ['X', 1]);
}
