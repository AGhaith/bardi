import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { about, changed, clock, left, slideAt, slidesOf, filled, writingAt } from '../ui/waiting.js';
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
assert.equal(left(undefined, 5), null);
assert.equal(left([], 5), null);
assert.equal(left([40, 60, 50], 0), 50);
assert.equal(left([40, 60, 50], 45), 15, 'only those that took longer count');
assert.equal(left([40, 60, 50], 70), 0);
assert.deepEqual([null, 0, 9, 44, 200].map(about), ['', 'Longer than usual', 'A few seconds left', 'About 40 s left', 'About 3 min left']);
assert.deepEqual([0, 9.9, 75, 3601].map(clock), ['0:00', '0:09', '1:15', '60:01']);
for (const more of [null, 20]) for (let s = 1, was = 0; s < 1200; was = filled(s, more), s++) assert.ok(filled(s, more) >= was && filled(s, more) < 1); // only forward, never full
const three = '<section class="slide">a</section><section class="slide">b</section><section class="slide">c</section><p>end</p>';
assert.deepEqual([{ text: '>b</section>', count: 1 }, { text: '<section class="slide">b', count: 1 }, { text: '<p>end', count: 2 }, { text: '</section>', count: 1 }, { count: 2 }, { text: '>b<' }].map(w => writingAt(three, w)), [3, 2, 5, 0, 2, 0]);
console.log('waiting ok');
