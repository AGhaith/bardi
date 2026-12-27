import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { changed, slideAt, slidesOf } from '../ui/waiting.js';
const deck = '<html>\n<section class="slide cover" aria-label="Slide 1: Tea &amp; milk">\n<h1>x</h1></section>\n<section class="slide">\n<h2>Two <em>cups</em></h2><p>a</p><p>b</p><img src="a.png">\n</section>';
const slides = slidesOf(deck);
assert.deepEqual(slides.map(({ title, lines, picture, line }) => [title, lines, picture, line]), [['Tea & milk', 0, false, 2], ['Two cups', 2, true, 4]]);
assert.equal(slideAt(slides, { text: '<p>a</p>' }), 1);
assert.equal(slideAt(slides, { text: '<' }), -1, 'in both, so it cannot be told');
assert.equal(slideAt(slides, { line: 3 }), 0);
assert.equal(slideAt(slides, { line: 1 }), -1);
assert.equal(slideAt(slides), -1);
assert.deepEqual(changed(slides, slidesOf(deck.replace('<p>a</p>', '<p>c</p>'))), [1]);
assert.deepEqual(changed(slides, [slides[1], slides[0]]), [], 'only moved');
for (const [name, count] of [['dot', 8], ['lock', 0], ['blocks', 0], ['welcome', 0]]) { const n = slidesOf(readFileSync(new URL(`../../decks/${name}.html`, import.meta.url), 'utf8')); assert.ok(count ? n.length === count : n.length > 3, name); assert.ok(n.every(s => s.title), name); }
console.log('waiting ok');
