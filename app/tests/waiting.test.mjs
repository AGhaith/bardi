import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { about, changed, clock, left, planned, slideAt, slidesOf, filled, writingAt } from '../ui/waiting.js';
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
const tall = 'head\n\n' + ['a', 'b', 'c'].map(n => `<section class="slide">\n<h2>${n}</h2>\n</section>`).join('\n\n');
assert.deepEqual(slidesOf(tall).map(s => s.line), [3, 7, 11], 'the line each slide starts on');
const row = names => slidesOf(names.map((n, k) => `<section class="slide" aria-label="Slide ${k + 1}: ${n}"><h2>${n}</h2></section>`).join('\n'));
assert.deepEqual(changed(row(['a', 'b', 'c']), row(['a', 'new', 'b', 'c'])), [1], 'the ones after it only have another number');
assert.deepEqual(changed(row(['a', 'b', 'c']), row(['a', 'c'])), [], 'one was deleted');
for (const [name, count] of [['dot', 8], ['lock', 0], ['blocks', 0], ['welcome', 0]]) { const n = slidesOf(readFileSync(new URL(`../../decks/${name}.html`, import.meta.url), 'utf8')); assert.ok(count ? n.length === count : n.length > 3, name); assert.ok(n.every(s => s.title), name); }
assert.deepEqual([0, 9.9, 75, 3601].map(clock), ['0:00', '0:09', '1:15', '60:01']);
const three = '<section class="slide">a</section><section class="slide">b</section><section class="slide">c</section><p>end</p>';
assert.deepEqual([{ text: '>b</section>', count: 1 }, { text: '<section class="slide">b', count: 1 }, { text: '<p>end', count: 2 }, { text: '</section>', count: 1 }, { count: 2 }, { text: '>b<' }].map(w => writingAt(three, w)), [3, 2, 5, 0, 2, 0]);
assert.deepEqual(['Make a deck about tea', 'a 12-slide deck', 'I planned 8 slides, no, 10 slides.', 'change slide 3', '1 slide'].map(planned), [0, 12, 10, 0, 0]);
const pace = [[1, 10], [2, 20], [3, 30]];
assert.equal(left(pace, 8, 30), 60); assert.equal(left(pace, 8, 35), 55); assert.equal(left(pace, 8, 500), 1);
assert.equal(left(pace.slice(0, 2), 8, 30), null, 'two slides are no pace yet'); assert.equal(left(pace, 3, 30), null); assert.equal(left(pace, 0, 30), null); assert.equal(left([], 8, 5), null);
assert.deepEqual([null, 5, 40, 130].map(about), ['', 'A few seconds left to write', 'Under a minute left to write', 'About 2 min left to write']);
for (let s = 1, was = 0; s < 1200; was = filled(s), s++) assert.ok(filled(s) >= was && filled(s) < 1); assert.ok(filled(5, 1) < 1); // only forward, never full
console.log('waiting ok');
