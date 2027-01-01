// Looks people make themselves. A look is one word made of letters, digits and dashes, the value of data-look on <html>:
//   mine-<id>-<seven dark colours>-<seven light ones>-<title font>-<weight>-<width>-<spacing>
// So a mirage carries its own copy, and a look can never hold code. engine/theme.js turns the word into colours and letters.
export const NAMES = ['bg', 'fg', 'accent', 'accent-fill', 'on-accent', 'accent-2', 'warn']; // in this order, as in theme.js
export const FONTS = { bricolage: ['Bricolage', '"Bricolage Grotesque", sans-serif', [200, 800]], archivo: ['Archivo', '"Archivo", sans-serif', [100, 900]], newsreader: ['Newsreader', '"Newsreader", serif', [200, 800]], mono: ['JetBrains', '"JetBrains Mono", monospace', [400, 500]] };
export const WORD = /^mine-([a-z0-9]{6})-([0-9a-f]{42})-([0-9a-f]{42})-(bricolage|archivo|newsreader|mono)-(\d{3})-(\d{2,3})-(\d{1,2})$/;
const TIGHT = 60; // the spacing is kept as thousandths of an em, counted from -60: a word has no minus

// ---------- colours, in OKLCH: equal steps look equal ----------
const line = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, curve = v => v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055;
const channels = hex => [1, 3, 5].map(k => line(parseInt(hex.slice(k, k + 2), 16) / 255));
const lab = hex => {
  const [r, g, b] = channels(hex);
  const [l, m, s] = [.4122214708 * r + .5363325363 * g + .0514459929 * b, .2119034982 * r + .6806995451 * g + .1073969566 * b, .0883024619 * r + .2817188376 * g + .6299787005 * b].map(Math.cbrt);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
};
const rgb = ([L, a, b]) => {
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s];
};
const hexOf = v => '#' + v.map(c => Math.round(Math.min(1, Math.max(0, curve(Math.max(0, c)))) * 255).toString(16).padStart(2, '0')).join('');
const lch = hex => { const [L, a, b] = lab(hex); return [L, Math.hypot(a, b), Math.atan2(b, a) * 180 / Math.PI]; };
/** The nearest colour a screen has: less strength, the same light and tone. */
const colour = (L, C, h) => {
  const at = c => rgb([L, c * Math.cos(h * Math.PI / 180), c * Math.sin(h * Math.PI / 180)]);
  while (C > 0 && at(C).some(v => v < -.0005 || v > 1.0005)) C -= .004;
  return hexOf(at(Math.max(0, C)));
};
export const mix = (a, b, part) => { const x = lab(a), y = lab(b); return hexOf(rgb(x.map((v, k) => v + (y[k] - v) * part))); };
const light = hex => { const [r, g, b] = channels(hex); return .2126 * r + .7152 * g + .0722 * b; };
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
/** The colour itself if it can be read on `ground`, else the nearest lighter or darker one that can. */
export const readable = (hex, ground, least = 4.5) => {
  const [L, C, h] = lch(hex), up = contrast('#ffffff', ground) > contrast('#000000', ground);
  for (let k = L, now = hex; ; k += up ? .01 : -.01) {
    if (contrast(now, ground) >= least) return now;
    if (k <= 0 || k >= 1) return up ? '#ffffff' : '#000000';
    now = colour(k, C, h);
  }
};
export const isDark = hex => contrast('#ffffff', hex) > contrast('#000000', hex);

/** Both themes from three colours. The theme they belong to keeps them as they were picked. */
export function derive({ bg, fg, accent }) {
  const theme = (ground, words, dark) => {
    const [, C, h] = lch(accent), strong = Math.max(C, .09), fill = dark ? accent : readable(accent, words, 4.6);
    const red = Math.abs((h - 35 + 540) % 360 - 180) < 28 ? 85 : 35; // the warning colour keeps away from the accent
    return [ground, words, readable(accent, ground), fill, readable(['#141210', '#ffffff'].sort((a, b) => contrast(b, fill) - contrast(a, fill))[0], fill),
      readable(colour(dark ? .82 : .46, Math.min(strong, .12), h + 165), ground), readable(colour(dark ? .82 : .48, .13, red), ground)];
  };
  const dark = isDark(bg), [, C, h] = lch(bg), [, D, g] = lch(fg);
  const other = dark ? [colour(.975, Math.min(C * .3, .014), h), colour(.24, Math.min(C, .07), h)] : [colour(.2, Math.min(Math.max(C, D), .05), D > C ? g : h), colour(.975, Math.min(C, .012), h)];
  const home = theme(bg, fg, dark), away = theme(...other, !dark);
  return dark ? { dark: home, light: away } : { dark: away, light: home };
}

/** What is hard to read in one theme, as words for a person. */
export const hard = c => [['Text', c[1], c[0]], ['Quiet text', mix(c[1], c[0], .22), c[0]], ['Accent text', c[2], c[0]], ['Text on the accent', c[4], c[3]], ['The second colour', c[5], c[0]], ['The warning colour', c[6], c[0]]].filter(([, a, b]) => contrast(a, b) < 4.5).map(([name]) => name);
/** The same colours, each moved just far enough to be read. */
export const mended = c => {
  let words = c[1];
  for (let least = 4.5; contrast(mix(words, c[0], .22), c[0]) < 4.5 && least < 21; least += .5) words = readable(c[1], c[0], least);
  return [c[0], words, readable(c[2], c[0]), c[3], readable(c[4], c[3]), readable(c[5], c[0]), readable(c[6], c[0])];
};

/** The three colours a look was made from: those of one theme. What differs from what they give was tuned by hand. */
export const origin = look => ['dark', 'light'].map(theme => {
  const [bg, fg, , accent] = look[theme], made = derive({ bg, fg, accent }), tuned = { dark: {}, light: {} };
  for (const t of ['dark', 'light']) look[t].forEach((c, k) => { if (c !== made[t][k]) tuned[t][k] = c; });
  return { pick: { bg, fg, accent }, tuned, many: Object.keys(tuned.dark).length + Object.keys(tuned.light).length };
}).sort((a, b) => a.many - b.many)[0];

// ---------- a look in the chat: a small object, which the assistant writes and never as a word ----------
/** What the assistant wrote, made readable and checked: { name, look }, or null. `old` is the look it changes, whose tuned colours stay if the three are the same. */
export const fromChat = (said, old) => {
  const hex = v => /^#?([0-9a-f]{6})$/i.exec(typeof v === 'string' ? v.trim() : '')?.[1].toLowerCase(), [bg, fg, accent] = [said?.bg, said?.fg, said?.accent].map(v => hex(v) && '#' + hex(v));
  const name = typeof said?.name === 'string' ? said.name.trim().slice(0, 40) : '';
  if (!name || !bg || !fg || !accent) return null;
  const font = Object.keys(FONTS).find(f => `${said.font}`.toLowerCase().includes(f) || `${said.font}`.startsWith(FONTS[f][0])) || 'bricolage', [low, high] = FONTS[font][2];
  const number = (v, least, most, usual) => Number.isFinite(+v) && v !== null && v !== '' ? Math.round(Math.min(most, Math.max(least, +v))) : usual;
  const was = old && origin(old).pick, same = was && was.bg === bg && was.fg === fg && was.accent === accent, made = same ? old : derive({ bg, fg, accent });
  return { name, look: encode({ id: old?.id || freshId(), dark: same ? old.dark : mended(made.dark), light: same ? old.light : mended(made.light), font, weight: number(said.weight, low, high, Math.min(high, 800)), width: font === 'archivo' ? number(said.width, 62, 125, 100) : 100, spacing: number(said.spacing, -60, 30, -20) }) };
};
export const toChat = ({ name, look }) => { const l = decode(look); return JSON.stringify({ name, ...origin(l).pick, font: l.font, weight: l.weight, width: l.width, spacing: l.spacing }); };
/** The same look, whoever saved it. */
export const same = (a, b) => a.slice(11) === b.slice(11);

// ---------- the word ----------
export const freshId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), n => (n % 36).toString(36)).join('');
export const encode = ({ id, dark, light: day, font, weight, width, spacing }) => ['mine', id, ...[dark, day].map(c => c.map(v => v.slice(1)).join('')), font, weight, width, spacing + TIGHT].join('-');
export const decode = word => {
  const [, id, dark, day, font, weight, width, spacing] = WORD.exec(word) || [];
  if (!id) return null;
  const list = v => v.match(/.{6}/g).map(x => '#' + x);
  return { id, dark: list(dark), light: list(day), font, weight: +weight, width: +width, spacing: spacing - TIGHT };
};
export const letters = l => ({ fontFamily: FONTS[l.font][1], fontWeight: l.weight, fontStretch: `${l.width}%`, letterSpacing: `${l.spacing / 1000}em` });

// ---------- the file ----------
export const FILE = 'decks/looks.json';
export const parse = text => { try { const all = JSON.parse(text); return Array.isArray(all) ? all.filter(l => WORD.test(l?.look) && typeof l.name === 'string').map(({ name, look }) => ({ name: name.slice(0, 40), look })) : []; } catch { return []; } };
/** The looks of two computers in one list: all of `mine`, and those of `theirs` that are not among them. */
export const together = (mine, theirs) => {
  const all = [...mine];
  for (const l of theirs) {
    if (all.some(m => decode(m.look).id === decode(l.look).id || same(m.look, l.look))) continue;
    let name = l.name;
    for (let n = 2; all.some(m => m.name.toLowerCase() === name.toLowerCase()); n++) name = `${l.name.slice(0, 36)} ${n}`;
    all.push({ name, look: l.look });
  }
  return all;
};
/** Puts a new version of a look into a mirage that wears it. Gives the text back as it is if it does not. */
export const redress = (html, look) => html.replace(/<html\b[^>]*>/, tag => tag.replace(new RegExp(`(\\sdata-look=")mine-${decode(look).id}-[\\w-]*?(-colours)?"`), (_, a, end = '') => `${a}${look}${end}"`));

// ---------- the looks that come with Bardi ----------
// as in engine/theme.css, which app/tests/looks.test.mjs compares
export const BUILT_IN = [
  ['', 'Papyrus', '151513fdfcf9ebbe70ebbe701919178fd0c3ffa08c', 'fdfcf919191780560febbe7019191717645aa8341c', 'bricolage', 800, 100, -20],
  ['broadsheet', 'Broadsheet', '141312f8f6f1ff7d6eff7d6e1a0d0ba9c4e6ffb35c', 'f8f7f3161412a81d14ffc2b81a0d0b24507e8a4b00', 'newsreader', 600, 100, -28],
  ['blueprint', 'Blueprint', '0b2a5bf2f7ffffd95effd95e0b21478fd6ffffb4a0', 'edf3fb0b2a5b0a55b8ffd95e0b2147006a72a3341c', 'archivo', 650, 118, -25],
  ['glacier', 'Glacier', '0b1a1ff1fafb7fe3e87fe3e806262ac3b8ffffb09c', 'f1f8f90c232900656f8fe4e806262a5143a8a3341c', 'bricolage', 800, 100, -20],
  ['fig', 'Fig', '24101ffff4efff9d78ff9d782b0f16c7d98affd166', 'fdf4f030112aa5264cffb3942b0f164b60118a4b00', 'archivo', 850, 70, -10],
].map(([value, name, dark, light, font, weight, width, spacing]) => ({ value, name, look: encode({ id: 'bardi0', dark: dark.match(/.{6}/g).map(c => '#' + c), light: light.match(/.{6}/g).map(c => '#' + c), font, weight, width, spacing }) }));
