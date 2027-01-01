import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BUILT_IN, NAMES, WORD, contrast, decode, derive, encode, fromChat, hard, mended, parse, redress, same, toChat, together } from '../ui/looks.js';
const read = path => readFile(new URL(path, import.meta.url), 'utf8');

// whatever three colours somebody picks, the theme Bardi works out for them can be read
const hex = () => '#' + Array.from({ length: 3 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, '0')).join('');
for (let k = 0; k < 400; k++) {
  const pick = { bg: hex(), fg: hex(), accent: hex() }, made = derive(pick), all = [...made.dark, ...made.light];
  assert.ok(all.every(c => /^#[0-9a-f]{6}$/.test(c)), JSON.stringify(pick));
  const away = made.dark[0] === pick.bg ? made.light : made.dark;
  assert.deepEqual(hard(away), [], JSON.stringify(pick));
  // and "Fix it" leaves nothing to say in the other one, wherever a colour that can be read exists
  for (const theme of ['dark', 'light']) assert.deepEqual(hard(mended(made[theme])).filter(w => w !== 'Quiet text'), [], JSON.stringify([pick, theme]));
}
assert.equal(Math.round(contrast('#000000', '#ffffff')), 21);

// a look is a word, and nothing else passes for one
const look = { id: 'abc123', ...derive({ bg: '#1d0f33', fg: '#fdfcf9', accent: '#ff5fa2' }), font: 'archivo', weight: 700, width: 118, spacing: -25 }, word = encode(look);
assert.match(word, WORD);
assert.deepEqual(decode(word), look);
for (const bad of ['', 'fig', word + '-x', word.toUpperCase(), word.replace('archivo', 'comic'), word + '"><script>']) assert.equal(decode(bad), null, bad);
assert.deepEqual(parse(JSON.stringify([{ name: 'A', look: word, more: 1 }, { name: 'B', look: 'fig' }, null, 3])), [{ name: 'A', look: word }]);
assert.deepEqual(parse('{'), []);

// the chat writes three colours and letters; whatever it writes, what comes out can be read and is a look
const said = { name: ' Tokyo rain ', bg: '#0c1220', fg: 'E8F0FF', accent: '#ff3d81', font: 'Archivo', weight: 742, width: 300, spacing: -25 }, tokyo = fromChat(said), held = decode(tokyo.look);
assert.equal(tokyo.name, 'Tokyo rain');
assert.deepEqual([held.dark[0], held.font, held.weight, held.width, held.spacing], ['#0c1220', 'archivo', 742, 125, -25]);
for (let k = 0; k < 100; k++) { const l = decode(fromChat({ name: 'x', bg: hex(), fg: hex(), accent: hex() }).look); for (const theme of ['dark', 'light']) assert.deepEqual(hard(l[theme]).filter(w => w !== 'Quiet text'), []); }
for (const bad of [null, {}, { ...said, name: '' }, { ...said, bg: 'red' }, { ...said, fg: '#fff" onload="' }, { ...said, accent: 3 }]) assert.equal(fromChat(bad), null, JSON.stringify(bad));
assert.match(fromChat({ ...said, font: 'Comic Sans', weight: 'x', spacing: null }).look, WORD);
const again = fromChat(JSON.parse(toChat(tokyo)), held);
assert.equal(again.look, tokyo.look, 'there and back');
assert.ok(same(fromChat(said).look, tokyo.look) && !same(fromChat({ ...said, weight: 400 }).look, tokyo.look));
const tuned = { ...held, light: held.light.with(1, '#101010') }; // tuned by hand
assert.equal(decode(fromChat({ ...said, weight: 300 }, tuned).look).light[1], '#101010', 'other letters leave the colours');

// a changed look goes only into the mirages that wear it
const next = encode({ ...look, weight: 400 }), page = l => `<!doctype html>\n<html lang="en" data-look="${l}" data-uncounted>\n<body>data-look="${word}"</body>`;
assert.equal(redress(page(word), next), page(next));
assert.equal(redress(page(word + '-colours'), next), page(next + '-colours'));
for (const other of ['fig', encode({ ...look, id: 'zzz999' })]) assert.equal(redress(page(other), next), page(other));

// two computers: nothing is lost, one's own version wins, and no two looks share a name
{
  const at = (id, look = BUILT_IN[1].look) => look.replace('bardi0', id), a = { name: 'Rain', look: at('aaaaaa') }, b = { name: 'rain', look: at('bbbbbb', BUILT_IN[2].look) };
  assert.deepEqual(together([a], [{ name: 'Rain', look: at('aaaaaa', BUILT_IN[3].look) }, { name: 'Copy', look: at('cccccc') }, b]), [a, { ...b, name: 'rain 2' }]);
  assert.deepEqual(together([], [a]), [a]);
}

// the looks that come with Bardi are those of the theme, and theme.js knows the same names in the same order
const [theme, script] = await Promise.all([read('../../engine/theme.css'), read('../../engine/theme.js')]);
for (const { value, look: word } of BUILT_IN.slice(1)) {
  const { dark, light } = decode(word), rule = new RegExp(`\\[data-look="${value}"\\] \\{ (--bg:[^}]+)\\}`).exec(theme)[1], day = new RegExp(`\\[data-look="${value}"\\]\\[data-theme="light"\\][^{]*\\{ (--bg:[^}]+)\\}`).exec(theme)[1];
  NAMES.forEach((name, k) => {
    const of = text => new RegExp(`--${name}: (#\\w{6})`).exec(text)?.[1];
    assert.equal(dark[k], of(rule), `${value} ${name}`);
    assert.equal(light[k], of(day) ?? of(rule), `${value} ${name} in light`);
  });
}
assert.ok(script.includes(`[${NAMES.map(n => `'${n}'`).join(', ')}]`));
console.log('looks ok');
