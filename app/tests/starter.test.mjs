import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { starter, STARTER_SLIDES } from '../ui/starter.js';

const plain = starter('Why cats <sleep>'), dressed = starter('Rain', 'glacier');
assert.match(plain, /<html lang="en">/);
assert.ok(plain.includes('<title>Why cats &lt;sleep&gt;</title>') && !plain.includes('<sleep>'), 'a title is text, never HTML');
assert.match(dressed, /<html lang="en" data-look="glacier">/);
assert.match(starter('كيف تُصنع القهوة', 'fig'), /<html lang="ar" dir="rtl" data-look="fig">/);
assert.equal(plain.match(/<section class="slide/g).length, STARTER_SLIDES);

// the page that asks for a look offers the ones the editor has, in the same colours
const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const [page, kit, css, theme] = await Promise.all(['../ui/newdeck.js', '../../engine/kit.js', '../ui/app.css', '../../engine/theme.css'].map(read));
const names = text => [...text.matchAll(/'([a-z]*)'/g)].map(m => m[1]);
const looks = names(/const LOOKS = \[([^\]]+)\]; \/\/ their/.exec(kit)[1]);
assert.deepEqual([.../const LOOKS = (.+?); \/\//.exec(page)[1].matchAll(/\['([a-z]*)'/g)].map(m => m[1]), looks);
for (const look of looks.filter(Boolean)) {
  const [, bg, fg, sun] = new RegExp(`\\[data-look="${look}"\\] \\{ --bg: (#\\w+); --fg: (#\\w+);.*?--accent-fill: (#\\w+)`).exec(theme);
  assert.ok(css.includes(`[data-wear="${look}"] { --b: ${bg}; --f: ${fg}; --s: ${sun}; }`), `${look} has the colours of the theme`);
}
console.log('starter ok');
