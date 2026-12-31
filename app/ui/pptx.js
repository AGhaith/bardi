// Turns a PowerPoint file into a deck: every text, picture, shape and table stays where it was, on its own background. What a slide loses is listed, never dropped in silence.
import { parts, plainText, safeName, unzip } from './attach.js';
import { freeName, toText } from './bundle.js';
import { backgrounds } from './pptx-back.js';
import { at, colour, css, every, FILL, fill, filter, holder, ink, inked, mean, num, off, on, outline, placed, r2, reader, spread, stroke, styled, times, tree } from './pptx-draw.js';
import { language, page, RTL, safe } from './starter.js';

const LOST = { chart: ['a chart', 'charts'], diagram: ['a SmartArt drawing', 'SmartArt drawings'], object: ['an embedded object', 'embedded objects'], video: ['a video', 'videos'], sound: ['a sound', 'sounds'], equation: ['an equation', 'equations'],
  picture: ['a picture Bardi cannot show', 'pictures Bardi cannot show'], shape: ['a drawn shape', 'drawn shapes'], background: ['a part of the background'], animation: ['animations'], link: ['links'] };

// .sheet is the slide of PowerPoint, .piece a drawing or picture on it, .in the inside of a text box and .kit-text its words
const STYLE = `  @font-face { font-family: 'Like Calibri'; src: local('Arial'), local('ArialMT'), local('Liberation Sans'); size-adjust: 91%; }
  @font-face { font-family: 'Like Calibri'; font-weight: 700; src: local('Arial Bold'), local('Arial-BoldMT'), local('Liberation Sans Bold'); size-adjust: 92%; }
  @font-face { font-family: 'Like Aptos'; src: local('Arial'), local('ArialMT'), local('Liberation Sans'); size-adjust: 96%; }
  @font-face { font-family: 'Like Aptos'; font-weight: 700; src: local('Arial Bold'), local('Arial-BoldMT'), local('Liberation Sans Bold'); size-adjust: 96%; }
  .slide.brought { display: block; padding: 0; overflow: hidden; }
  .sheet { position: absolute; overflow: hidden; }
  .sheet :is(.piece, .in) { position: absolute; }
  .piece > svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
  .piece .crop { position: absolute; inset: 0; overflow: hidden; }
  .piece img { position: absolute; max-width: none; object-fit: fill; }
  .in { display: flex; flex-direction: column; box-sizing: border-box; pointer-events: none; }
  .in > * { pointer-events: auto; }
  .sheet .kit-text { position: static; z-index: auto; width: auto; max-width: none; margin: 0; padding: 0; white-space: pre-wrap; overflow-wrap: break-word; text-wrap: wrap; letter-spacing: 0; font-variant-ligatures: normal; font-optical-sizing: none; }
  .sheet :is(h1, h2) { font-family: inherit; font-size: inherit; font-weight: inherit; letter-spacing: inherit; }
  .sheet [data-b]::before { content: attr(data-b); display: inline-block; box-sizing: border-box; min-width: var(--hang); margin-inline-start: calc(-1 * var(--hang)); font-weight: 400; font-style: normal; text-decoration: none; text-indent: 0; color: var(--dot, inherit); font-size: var(--dot-size, inherit); font-family: var(--dot-font, inherit); }
  .sheet :is(sup, sub) { line-height: 0; }
  .sheet table { width: 100%; height: 100%; border-collapse: collapse; table-layout: fixed; font: inherit; }
  .sheet :is(td, th) { white-space: pre-wrap; overflow-wrap: break-word; text-align: start; background: none; border: 0; color: inherit; font-weight: inherit; }`;

// ---------- fonts, and how wide words are in them ----------
const KNOWN = { 'arial mt': 'Arial', arialmt: 'Arial', 'helvetica lt': 'Helvetica', 'helvetica ce': 'Helvetica', 'calibri light': 'Calibri', 'aptos display': 'Aptos' };
const faces = new Map();
const face = (name, fonts) => {
  const own = (/^\+mj/.test(name) ? fonts.mj : /^\+mn/.test(name) ? fonts.mn : name) || 'Arial', key = own.toLowerCase();
  if (!faces.has(key)) {
    const n = own.replace(/["'\\<>;{}]/g, ''), known = KNOWN[key], list = [n, known];
    if (/calibri|carlito/.test(key)) list.push('Carlito', 'Like Calibri');
    else if (/^aptos/.test(key)) list.push('Like Aptos');
    else if (/math/.test(key)) list.push('Cambria', 'STIX Two Math', 'STIX Two Text');
    if (/consol|courier|mono|menlo|code/.test(key)) list.push('Menlo', 'Consolas', 'monospace');
    else if (/times|cambria|georgia|garamond|serif(?!.*sans)|roman|book|palatino|century|baskerville|didot|bodoni|constantia/.test(key) && !/gothic|sans/.test(key)) list.push('Times New Roman', 'serif');
    else list.push('Arial', 'sans-serif');
    faces.set(key, [...new Set(list.filter(Boolean))].map(f => /^[a-z-]+$/.test(f) ? f : `'${f}'`).join(', '));
  }
  return faces.get(key);
};
let pen = null; // shortcut: without a browser, as in the tests, a letter is half as wide as it is high
const wide = (words, s) => {
  pen ??= globalThis.document?.createElement('canvas').getContext('2d') || false;
  if (pen) pen.font = `${s['font-style']} ${s['font-weight']} ${s['font-size']} ${s['font-family']}`;
  return (pen ? pen.measureText(words).width : words.length * parseFloat(s['font-size']) * .5) + [...words].length * (parseFloat(s['letter-spacing']) || 0);
};

// ---------- words ----------
const SYMBOLS = { wingdings: { '§': '▪', 'ü': '✓', 'Ø': '➢', q: '❑', v: '❖', 'à': '→', l: '●', n: '■', o: '□', u: '◆', w: '⬥', '¡': '○', 'Ÿ': '•', 'è': '➔', 'û': '✗', 'þ': '☑' }, symbol: { '·': '•', '-': '−', 'Þ': '⇒', '®': '→' } };
const sign = (c, font = '') => { const from = Object.entries(SYMBOLS).find(([k]) => font.toLowerCase().startsWith(k))?.[1], plain = c.replace(/[\uf000-\uf0ff]/g, x => String.fromCharCode(x.charCodeAt(0) - 0xf000)); return from ? from[plain] || '•' : plain; };
const letters = n => n > 26 ? letters(Math.floor((n - 1) / 26)) + letters((n - 1) % 26 + 1) : String.fromCharCode(96 + n);
const roman = n => [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']].reduce((out, [v, s]) => { while (n >= v) { out += s; n -= v; } return out; }, '');
const counted = (n, how = '') => { n = Math.min(Math.max(1, n), 3000); const s = /^alpha/.test(how) ? letters(n) : /^roman/.test(how) ? roman(n) : `${n}`, t = /Uc/.test(how) ? s.toUpperCase() : s; return /ParenBoth$/.test(how) ? `(${t})` : /ParenR$/.test(how) ? `${t})` : /Plain$/.test(how) ? t : `${t}.`; };

const differs = (style, base) => Object.entries(style).filter(([k, v]) => v !== base[k]).map(([k, v]) => `${k}:${v}`).join(';');
const styled1 = (tag, style, inside, more = '') => `<${tag}${more}${style ? ` style="${safe(style)}"` : ''}>${inside}</${tag}>`;
const BULLET = /^a:bu(None|Char|AutoNum|Blip)$/;

/**
 * The words of a text body: { html, base, plain, size, align, wide }. `styles` has the lists of paragraph styles that count for it, the weakest first; `k` is pixels per unit of PowerPoint;
 * `room` how wide the box is inside, and `whole` keeps everything in one element, for a heading.
 */
function written(body, { styles, look, k, room, high = 0, whole = false, before = {}, shrink = 1, tight = 0 }) {
  const paras = (body?.kids || []).filter(n => n.name === 'a:p'), count = {}, out = [];
  const style = (list, extra = {}) => { // of a run, from what says something about it
    const last = name => list.findLast(n => n.set[name] !== undefined)?.set[name], child = name => list.findLast(n => at(n, name)), c = list.findLast(n => n.kids.some(f => FILL.test(f.name))), link = list.at(-1) && at(list.at(-1), 'a:hlinkClick');
    const f = c && fill(c, look), ink = link ? look.colours.hlink : f?.flat || f?.stops && f.stops[0].colour || look.tones?.get(c) || look.colours[look.map.tx1], symbol = child('a:latin'), spaced = (parseFloat(last('spc')) || 0) * 127 * k, marker = child('a:highlight'), under = last('u'), struck = last('strike');
    return { 'font-family': face(at(symbol, 'a:latin')?.set.typeface || '+mn-lt', look.fonts), 'font-size': `${r2((parseFloat(last('sz')) || 1800) * 127 * k * shrink)}px`, 'font-weight': on(last('b')) ? '700' : '400', 'font-style': on(last('i')) ? 'italic' : 'normal', color: css(ink),
      'letter-spacing': `${r2(spaced)}px`, 'text-decoration': [under && under !== 'none' || link ? 'underline' : '', /^(sng|dbl)Strike$/.test(struck) ? 'line-through' : ''].filter(Boolean).join(' ') || 'none', 'text-transform': last('cap') === 'all' ? 'uppercase' : 'none', 'background-color': marker ? css(colour(at(marker, 'a:highlight'), look) || [0, 0, 0, 0]) : 'transparent', ...before, ...extra };
  };
  for (const p of paras) {
    const own = at(p, 'a:pPr'), level = Math.min(8, num(own, 'lvl')), sets = [...styles.map(s => at(s, `a:lvl${level + 1}pPr`) || at(s, 'a:defPPr')).filter(Boolean), ...(own ? [own] : [])], runs = sets.map(s => at(s, 'a:defRPr')).filter(Boolean);
    const last = name => sets.findLast(s => s.set[name] !== undefined)?.set[name], child = name => at(sets.findLast(s => at(s, name)), name), length = name => (parseFloat(last(name)) || 0) * k;
    const pieces = p.kids.filter(r => /^a:(r|br|fld)$/.test(r.name)).filter(r => r.name !== 'a:fld' || r.set.type !== 'slidenum').map(r => ({ words: r.name === 'a:br' ? '\n' : at(r, 'a:t')?.words || '', style: style([...runs, ...(at(r, 'a:rPr') ? [at(r, 'a:rPr')] : [])]), high: num(at(r, 'a:rPr'), 'baseline') / 1e5 })).filter(r => r.words);
    for (const r of pieces) if (r.high) Object.assign(r.style, { 'font-size': `${r2(parseFloat(r.style['font-size']) * .66)}px`, 'vertical-align': `${r2(r.high / .66)}em` });
    const joined = [], gap = r => parseFloat(r.style['letter-spacing']), alike = (a, b) => a.high === b.high && a.words !== '\n' && b.words !== '\n' && Math.abs(gap(a) - gap(b)) < 60 * 127 * k && !differs({ ...b.style, 'letter-spacing': 0 }, { ...a.style, 'letter-spacing': 0 });
    for (const r of pieces) { // neighbours that look the same are one piece, as wide as they were; so is the space between two words
      const b = joined.at(-1), n = b?.words.length, blank = b && b.words !== '\n' && /^ +$/.test(r.words) && r.style['font-size'] === b.style['font-size'] && r.style['background-color'] === b.style['background-color'];
      if (b && (alike(b, r) || blank)) Object.assign(b, { words: b.words + r.words, style: { ...b.style, 'letter-spacing': `${(gap(b) * n + gap(r) * r.words.length) / (n + r.words.length)}px` } }); else joined.push({ ...r });
    }
    for (const r of joined) r.style['letter-spacing'] = Math.abs(gap(r)) < .1 ? '0' : `${r2(gap(r))}px`;
    const words = pieces.map(r => r.words).join(''), base = joined.filter(r => r.words !== '\n').sort((a, b) => b.words.length - a.words.length)[0]?.style || style([...runs, ...(at(p, 'a:endParaRPr') ? [at(p, 'a:endParaRPr')] : [])]), px = Math.max(...joined.map(r => parseFloat(r.style['font-size'])), joined.length ? 0 : parseFloat(base['font-size']));
    const space = (name, unit) => { const s = child(name), pts = at(s, 'a:spcPts'), pct = at(s, 'a:spcPct'); return pts ? num(pts, 'val') * 127 * k : pct ? num(pct, 'val') / 1e5 * unit : 0; }, single = 1.17;
    const exact = at(child('a:lnSpc'), 'a:spcPts'), pct = at(child('a:lnSpc'), 'a:spcPct'), line = exact ? `${r2(num(exact, 'val') * 127 * k)}px` : `${r2(single * Math.max(.5, (pct ? num(pct, 'val', 1e5) / 1e5 : 1) - tight))}`;
    const left = length('marL'), indent = length('indent'), dot = sets.findLast(s => s.kids.some(n => BULLET.test(n.name)))?.kids.find(n => BULLET.test(n.name)), rtl = on(last('rtl')) || RTL.test(words) && last('rtl') === undefined, align = { ctr: 'center', r: 'right', just: 'justify', dist: 'justify' }[last('algn')] || (rtl && !last('algn') ? 'right' : 'left');
    let bullet = '';
    if (words.trim() && dot && dot.name !== 'a:buNone') {
      if (dot.name === 'a:buAutoNum') { const how = dot.set.type; if (count[level]?.how !== how) count[level] = { how, n: num(dot, 'startAt', 1) }; bullet = counted(count[level].n++, how); } else bullet = dot.name === 'a:buChar' ? sign(dot.set.char || '•', child('a:buFont')?.set.typeface) : '•';
    }
    if (words.trim()) for (const l of Object.keys(count)) if (+l > level || +l === level && dot?.name !== 'a:buAutoNum') delete count[l];
    const hang = bullet ? Math.max(0, -indent) : 0, dotColour = bullet && colour(child('a:buClr'), look), dotSize = bullet && num(child('a:buSzPct'), 'val', 1e5) / 1e5;

    // a tab goes to the next stop: it gets the width that this takes
    const stops = (child('a:tabLst')?.kids || []).map(s => ({ at: num(s, 'pos') * k, algn: s.set.algn })).sort((a, b) => a.at - b.at), usual = (parseFloat(last('defTabSz')) || 914400) * k;
    let x = left + (bullet ? 0 : indent), html = '', longest = 0;
    joined.forEach((r, n) => {
      const parts = r.words.split(/(\t|\n)/).filter(Boolean).map((w, i, all) => {
        if (w === '\n' || w === '\v') { longest = Math.max(longest, x); x = left; return '<br>'; }
        if (w !== '\t') { x += wide(w, r.style); return safe(w); }
        const rest = [all.slice(i + 1).join(''), ...joined.slice(n + 1).map(q => q.words)].join('').split(/[\t\n]/)[0], stop = stops.find(s => s.at > x + 1), to = stop ? stop.at - (stop.algn === 'r' ? wide(rest, r.style) : stop.algn === 'ctr' ? wide(rest, r.style) / 2 : 0) : (Math.floor(x / usual + .01) + 1) * usual, gap = Math.max(2, to - x);
        x += gap;
        return `<span style="display:inline-block;width:${r2(gap)}px">\t</span>`;
      }).join('');
      const tag = r.high > 0 ? 'sup' : r.high < 0 ? 'sub' : 'span', how = differs(r.style, base);
      html += how || r.high ? styled1(tag, how, parts) : parts;
    });
    longest = Math.max(longest, x);
    out.push({ html, words, base, longest: longest + length('marR'), align, bullet, px, line: exact ? num(exact, 'val') * 127 * k : +line * px,
      set: { 'line-height': line, 'text-align': align, 'margin-top': out.length ? `${r2(space('a:spcBef', px * 1.2))}px` : '0px', 'margin-bottom': `${r2(space('a:spcAft', px * 1.2))}px`, 'padding-inline-start': `${r2(Math.max(0, left))}px`, 'padding-inline-end': `${r2(Math.max(0, length('marR')))}px`, 'text-indent': bullet || !indent ? '0' : `${r2(Math.max(indent, -left))}px`, direction: rtl ? 'rtl' : 'ltr' },
      more: bullet ? `--hang:${r2(hang)}px${dotColour ? `;--dot:${css(dotColour)}` : ''}${dotSize !== 1 ? `;--dot-size:${dotSize}em` : ''}` : '' });
  }
  const plain = out.map(p => p.words).join('\n').replace(/[\v\t]/g, ' ').trim();
  if (!plain) return null;
  while (out.length && !out.at(-1).words.trim() && whole) out.pop();
  const main = [...out].sort((a, b) => b.words.length - a.words.length)[0], base = { ...main.base, ...main.set, ...(whole ? {} : { 'padding-inline-start': '0px', 'padding-inline-end': '0px' }), 'margin-top': '0px', 'margin-bottom': '0px' }, deep = out.reduce((n, p) => n + p.line, 0);
  // letters that are a little wider here than in PowerPoint must not start a new line: the height of the box says that it had none
  const stays = p => p.longest > room && (!high || high < deep + p.line * .8) && p.longest < room * (/\S[ \t]+\S/.test(p.words) ? 1.2 : 1.8);
  const html = out.map((p, n) => {
    const how = [differs({ ...p.base, ...p.set }, base), p.more, stays(p) ? 'white-space:pre' : ''].filter(Boolean).join(';'), inside = p.html || '<br>';
    return whole ? `${n ? '<br>' : ''}${differs(p.base, base) ? styled1('span', differs(p.base, base), p.html) : p.html}` : styled1('div', how, inside, p.bullet ? ` data-b="${safe(p.bullet)}"` : '');
  }).join('');
  return { html, base: Object.entries(base).filter(([, v]) => !/^(none|transparent|normal|ltr|0|0px)$/.test(v)).map(([a, b]) => `${a}:${b}`).join(';') + (whole && stays(main) ? ';white-space:pre' : ''), plain, size: main.px, align: main.align };
}

const fontRef = (ref, look) => ref && { kids: Array.from({ length: 9 }, (_, n) => ({ name: `a:lvl${n + 1}pPr`, set: {}, kids: [{ name: 'a:defRPr', set: {}, kids: [...(colour(ref, look) ? [{ name: 'a:solidFill', set: {}, kids: ref.kids }] : []), ...(ref.set.idx && ref.set.idx !== 'none' ? [{ name: 'a:latin', set: { typeface: ref.set.idx === 'major' ? '+mj-lt' : '+mn-lt' }, kids: [] }] : [])] }] })) };

// ---------- tables ----------
const span = (n, most) => Math.min(most, Math.max(1, parseInt(n, 10) || 1)); // a damaged file can ask for billions of columns
const SIDES = [['L', 'left', 'V'], ['R', 'right', 'V'], ['T', 'top', 'H'], ['B', 'bottom', 'H']];
/** The style of a table that is not in the file, because PowerPoint has it built in: the usual one, one with a grid, or none. */
const BUILT = id => { const c = v => ({ name: 'a:schemeClr', set: { val: v }, kids: [] }), tint = n => ({ ...c('accent1'), kids: [{ name: 'a:tint', set: { val: n }, kids: [] }] }), f = kid => ({ name: 'a:fill', set: {}, kids: [{ name: 'a:solidFill', set: {}, kids: [kid] }] }), line = (side, v) => ({ name: `a:${side}`, set: {}, kids: [{ name: 'a:ln', set: { w: '12700' }, kids: [{ name: 'a:solidFill', set: {}, kids: [c(v)] }] }] });
  const part = (name, kids, words = []) => ({ name, set: {}, kids: [{ name: 'a:tcTxStyle', set: words[0] ? { b: 'on' } : {}, kids: words[1] ? [c(words[1])] : [] }, { name: 'a:tcStyle', set: {}, kids }] }), all = v => ({ name: 'a:tcBdr', set: {}, kids: ['left', 'right', 'top', 'bottom', 'insideH', 'insideV'].map(s => line(s, v)) });
  return { kids: /^\{5C22544A/i.test(id) ? [part('a:wholeTbl', [all('lt1'), f(tint('20000'))]), part('a:band1H', [f(tint('40000'))]), ...['a:firstCol', 'a:lastCol', 'a:lastRow', 'a:firstRow'].map(n => part(n, [f(c('accent1'))], [true, 'lt1']))] : /^\{5940675A/i.test(id) ? [part('a:wholeTbl', [all('tx1')])] : [] }; };

/** A table with the widths, heights, colours and lines of its cells, or nothing. */
function table(tbl, own, { styles, look, k, h }) {
  const about = at(tbl, 'a:tblPr'), cols = (at(tbl, 'a:tblGrid')?.kids || []).filter(c => c.name === 'a:gridCol').map(c => Math.max(1, num(c, 'w') * k)), rows = tbl.kids.filter(r => r.name === 'a:tr'), id = at(about, 'a:tableStyleId')?.words.trim() || '', named = own.list.find(s => s.set.styleId === id) || BUILT(id);
  if (!rows.length) return null;
  const wideness = Math.max(1, cols.length, ...rows.map(r => r.kids.filter(c => c.name === 'a:tc').length));
  const said = [], sum = rows.reduce((n, r) => n + num(r, 'h') * k, 0) || h, html = rows.map((r, y) => {
    let x = -1;
    return `<tr style="height:${r2(num(r, 'h') * k || h / rows.length)}px">${r.kids.filter(c => c.name === 'a:tc').map(c => {
      x++;
      if (on(c.set.hMerge) || on(c.set.vMerge)) return '';
      const across = span(c.set.gridSpan, wideness), down = span(c.set.rowSpan, rows.length), pr = at(c, 'a:tcPr'), flags = about?.set || {}, head = on(flags.firstRow), first = on(flags.firstCol), lastRow = y + down >= rows.length, lastCol = x + across >= wideness;
      const looks = ['a:wholeTbl', on(flags.bandRow) && (y - head) % 2 === 0 && 'a:band1H', on(flags.bandRow) && (y - head) % 2 && 'a:band2H', on(flags.bandCol) && (x - first) % 2 === 0 && 'a:band1V', on(flags.lastCol) && lastCol && 'a:lastCol', first && !x && 'a:firstCol', on(flags.lastRow) && lastRow && 'a:lastRow', head && !y && 'a:firstRow'].filter(Boolean).map(n => at(named, n)).filter(Boolean);
      const f = pr?.kids.some(n => FILL.test(n.name)) ? fill(pr, look) : looks.map(s => fill(at(s, 'a:tcStyle', 'a:fill'), look)).findLast(Boolean), words = looks.map(s => at(s, 'a:tcTxStyle')).filter(Boolean), tone = words.map(w => colour(w, look)).findLast(Boolean), bold = words.findLast(w => w.set.b)?.set.b === 'on';
      const lines = SIDES.map(([a, side, way]) => {
        const e = at(pr, `a:ln${a}`), outer = { left: !x, right: lastCol, top: !y, bottom: lastRow }[side], from = e ? { kids: [{ ...e, name: 'a:ln' }] } : looks.map(s => at(s, 'a:tcStyle', 'a:tcBdr', `a:${outer ? side : `inside${way}`}`) || at(s, 'a:tcStyle', 'a:tcBdr', `a:${side}`)).findLast(Boolean), line = from && stroke(from, null, look);
        return line && line.wide ? `border-${side}:${r2(Math.max(1, line.wide * k))}px ${line.dash ? 'dashed' : 'solid'} ${css(line.colour)}` : '';
      });
      const pad = ['marT', 'marR', 'marB', 'marL'].map((n, i) => r2(num(pr, n, i % 2 ? 91440 : 45720) * k)), room = cols.slice(x, x + across).reduce((a, b) => a + b, 0) - pad[1] - pad[3];
      const text = written(at(c, 'a:txBody'), { styles: [...styles, fontRef({ set: {}, kids: tone ? words.findLast(w => colour(w, look)).kids : [] }, look), ...(bold ? [{ kids: Array.from({ length: 9 }, (_, n) => ({ name: `a:lvl${n + 1}pPr`, set: {}, kids: [{ name: 'a:defRPr', set: { b: '1' }, kids: [] }] })) }] : [])], look, k, room });
      if (text) said.push(text.plain);
      return styled1(head && !y ? 'th' : 'td', [text?.base.replace(/(^|;)(background-color|vertical-align):[^;]*/g, ''), `padding:${pad.map(n => `${n}px`).join(' ')}`, `vertical-align:${{ ctr: 'middle', b: 'bottom' }[pr?.set.anchor] || 'top'}`, f ? `background-color:${css(f.flat || f.stops?.[0].colour || [0, 0, 0, 0])}` : '', ...lines].filter(Boolean).join(';'), text?.html || '', `${across > 1 ? ` colspan="${across}"` : ''}${down > 1 ? ` rowspan="${down}"` : ''}`);
    }).join('')}</tr>`;
  });
  const all = cols.reduce((a, b) => a + b, 0) || 1;
  return { html: `<table><colgroup>${cols.map(c => `<col style="width:${r2(c / all * 100)}%">`).join('')}</colgroup>${html.join('')}</table>`, plain: said.join(' '), high: sum };
}

/** Whether these bytes are an Office file, also an old or locked one, so that it gets an answer that helps. */
export const isOffice = bytes => bytes[0] === 0x50 && bytes[1] === 0x4b || isOld(bytes);
const isOld = bytes => bytes[0] === 0xd0 && bytes[1] === 0xcf;

/**
 * The deck in a .pptx file: { html, images, missing }. `images` is as in a .bardi file, and `missing` lists what each slide lost as { slide, what: ['a chart'] }.
 */
export async function fromPowerPoint(bytes) {
  if (isOld(bytes)) throw new Error('This file has a password, or it is an old PowerPoint file (.ppt). Open it in PowerPoint, remove the password or save it as .pptx, then try again.');
  try { return await convert(await unzip(bytes)); } catch (why) {
    if (why?.known) throw why;
    throw new Error(why?.message === 'Too large' ? 'This file is too large once it is unpacked. Use smaller pictures or take out videos, then try again.' : 'This file is damaged, or it is not a PowerPoint file.');
  }
}
const known = message => Object.assign(new Error(message), { known: true });

// what a slide without a template stands on: where its title and words go, in parts of the slide, and how large they are
const HOLDERS = { title: [.069, .053, .8625, .193], body: [.069, .266, .8625, .6345] }, level = (n, set, sz, kids = []) => ({ name: `a:lvl${n + 1}pPr`, set, kids: [...kids, { name: 'a:defRPr', set: { sz }, kids: [] }] });
const USUAL = { title: { kids: [level(0, {}, '4400')] }, body: { kids: Array.from({ length: 9 }, (_, n) => level(n, { marL: `${228600 + n * 457200}`, indent: '-228600' }, `${[2800, 2400, 2000][n] || 1800}`, [{ name: 'a:buChar', set: { char: '•' }, kids: [] }])) } };
const INSET = { ellipse: [.146, .146, .146, .146], flowChartConnector: [.146, .146, .146, .146], diamond: [.25, .25, .25, .25], flowChartDecision: [.25, .25, .25, .25], triangle: [.25, .5, .25, 0] }; // how far the words stay from the sides of the shape
const px = n => `${r2(n)}px`, frame = (x, y, w, h) => `left:${px(x)};top:${px(y)};width:${px(w)};height:${px(h)}`;

async function convert(zip) {
  const { xml, links } = parts(zip), main = 'ppt/presentation.xml', source = await xml(main), to = await links(main);
  if (!source) throw known('This is not a PowerPoint file.');
  const about = tree(source), paths = [...every(about, 'p:sldId')].map(s => to.get(s.set['r:id'])).filter(Boolean);
  if (!paths.length) throw known('This file has no slides in it.');
  const big = [...every(about, 'p:sldSz')][0], size = [num(big, 'cx', 12192000) || 12192000, num(big, 'cy', 6858000) || 6858000], k = Math.min(1920 / size[0], 1080 / size[1]), [wideness, height] = size.map(n => n * k), sheet = [(1920 - wideness) / 2, (1080 - height) / 2];
  const usual = [...every(about, 'p:defaultTextStyle')][0], tables = { list: [], id: '' }, listed = tree(await xml('ppt/tableStyles.xml')).kids.find(n => n.name === 'a:tblStyleLst');
  if (listed) Object.assign(tables, { list: listed.kids, id: listed.set.def || '' });
  const shown = new Map(), drawings = new Map(), looks = new Map(), slides = [], missing = []; // shown: picture in the zip -> its place in the text; drawings: SVG -> its place; looks: CSS -> the class that has it
  const mark = from => { if (!shown.has(from)) shown.set(from, `picture:${shown.size}:`); return shown.get(from); };
  const file = reader({ zip, xml, links }), { behind, seen } = backgrounds({ ...file, size, flat: [k, 0, 0, k, ...sheet], mark, draw: svg => { if (!drawings.has(svg)) drawings.set(svg, `drawing:${drawings.size}:`); return drawings.get(svg); } });
  let ids = 0;

  for (const path of paths) {
    const chain = await file.chain(path), { slide, layout, master } = chain, look = chain.looks[2][1], lost = {}, lose = what => { lost[what] = (lost[what] || 0) + 1; }, out = [], one = { title: '', loud: null };
    const back = await behind(chain).catch(why => { if (why.message === 'Too large') throw why; lose('background'); return null; }); // the words come along whatever is behind them
    let rule = '';
    if (back) {
      rule = `${back.css}\n${back.vars}`;
      if (!looks.has(rule)) looks.set(rule, `back-${looks.size + 1}`);
      if (back.lost) lose('background');
    }
    const tones = new Map(); // letters that a picture fills get its usual colour
    for (const [part, own] of chain.looks) for (const kind of ['a:defRPr', 'a:rPr']) for (const run of every(part.root, kind)) if (at(run, 'a:blipFill')) { const { picture } = fill(run, own) || {}, far = picture && await seen(picture); if (far) tones.set(run, mean(far).slice(0, 3)); }
    if (tones.size) for (const [, own] of chain.looks) own.tones = tones;
    const holders = part => (at(part.root, 'p:cSld', 'p:spTree')?.kids || []).filter(n => /^p:(sp|pic)$/.test(n.name) && holder(n)), same = (part, p) => { const all = holders(part), idx = all.filter(n => p.idx && holder(n).idx === p.idx && (holder(n).type === p.type || !/^(dt|ftr|sldNum)$/.test(holder(n).type))); return idx.find(n => holder(n).type === p.type) || idx[0] || all.find(n => holder(n).type === p.type); };

    /** A shape or picture: { box, html }, or { box, ink } when it is only a drawing, which can share one SVG with its neighbours. */
    const part = (node, m, look, group, flipped) => {
      const p = holder(node), from = [node, ...(p ? [same(layout, p), same(master, p)] : [])].filter(Boolean), first = get => from.map(get).find(Boolean), sprs = from.map(n => at(n, 'p:spPr')).filter(Boolean), x = first(n => at(n, 'p:spPr', 'a:xfrm'));
      const own = x ? placed(x) : p || at(node, 'p:txBody') ? (([a, b, c, d]) => ({ m: [1, 0, 0, 1, a * size[0], b * size[1]], w: c * size[0], h: d * size[1] }))(HOLDERS[p?.type] || HOLDERS.body) : null;
      if (!own) return null;
      const s = spread(times(m, own.m), own.w, own.h, flipped !== on(x?.set.flipH)), pad = Math.min(s.w, s.h) < 8 ? 6 : 0, box = [s.x - s.w / 2 - pad, s.y - s.h / 2 - pad, s.w + pad * 2, s.h + pad * 2], where = `translate(${r2(s.x)} ${r2(s.y)})${s.turn ? ` rotate(${s.turn})` : ''}${s.fx * s.fy < 0 ? ` scale(${s.fx} ${s.fy})` : ''} translate(${r2(-s.w / 2)} ${r2(-s.h / 2)})`;
      const isPicture = node.name === 'p:pic', filled = sprs.find(n => n.kids.some(f => FILL.test(f.name) || f.name === 'a:grpFill')), geometry = sprs.find(n => at(n, 'a:prstGeom') || at(n, 'a:custGeom')), path = outline(geometry, s.w, s.h);
      let f = isPicture ? fill(node, look) : at(filled, 'a:grpFill') ? group : filled ? fill(filled, look) : styled(at(node, 'p:style', 'a:fillRef'), look);
      const line = stroke(sprs.find(n => at(n, 'a:ln')), at(node, 'p:style', 'a:lnRef'), look), pen = line && { ...line, wide: line.wide * k };
      if (f?.lost || isPicture && !f) { lose('picture'); f = null; }
      if (!path && (f || pen)) lose('shape');
      const layers = [], round = path && (at(geometry, 'a:custGeom') || !/^(rect|textNoShape)$/.test(at(geometry, 'a:prstGeom')?.set.prst || 'rect'));
      if (f?.picture && path) {
        const [l, t, r, b] = f.crop || [0, 0, 0, 0], w = 1 - l - r, h = 1 - t - b, per = n => `${r2(n * 100)}%`, tint = filter(f, `t${++ids}`), turn = [s.turn && `rotate(${s.turn}deg)`, s.fx * s.fy < 0 && `scale(${s.fx},${s.fy})`].filter(Boolean).join(' ');
        layers.push(`${tint && `<svg aria-hidden="true">${tint}</svg>`}<div class="crop" style="${[turn && `transform:${turn}`, round && `clip-path:path('${path.d}')`, f.solid < 1 && `opacity:${f.solid}`].filter(Boolean).join(';')}"><img src="${mark(f.picture)}" alt="${safe(at(node.kids.find(n => /^p:nv/.test(n.name)), 'p:cNvPr')?.set.descr || '')}" style="width:${per(1 / w)};height:${per(1 / h)};left:${per(-l / w)};top:${per(-t / h)}${tint && `;filter:url(#t${ids})`}"></div>`);
      }
      let drawn = '';
      if (path) {
        const [def, use] = f && !f.picture && !path.line ? ink(f, `f${++ids}`) : ['', 'none'];
        if (use !== 'none' || pen) drawn = def + inked(path, use, pen, where);
      }
      const shadow = first(n => at(n, 'p:spPr', 'a:effectLst', 'a:outerShdw')), tone = shadow && colour(shadow, look), way = num(shadow, 'dir') / 6e4 * Math.PI / 180, far = num(shadow, 'dist') * k, soft = tone ? `;filter:drop-shadow(${px(Math.cos(way) * far)} ${px(Math.sin(way) * far)} ${px(num(shadow, 'blurRad') * k / 2)} ${css(tone)})` : '';

      // the words
      const body = at(node, 'p:txBody'), set = Object.assign({}, ...from.toReversed().map(n => at(n, 'p:txBody', 'a:bodyPr')?.set || {})), fit = first(n => { const b = at(n, 'p:txBody', 'a:bodyPr'); return ['a:normAutofit', 'a:noAutofit', 'a:spAutoFit'].map(a => at(b, a)).find(Boolean); }), side = /^(vert270|vert|eaVert|wordArtVert)$/.test(set.vert) ? set.vert === 'vert270' ? -90 : 90 : 0;
      if ([...every(body, 'm:oMath')].length) lose('equation');
      let words = '', text = null;
      if (body && [...every(body, 'a:t')].some(t => t.words.trim())) {
        const other = at(node, 'p:txXfrm'), o = other ? placed(other) : own, ts = other ? spread(times(m, o.m), o.w, o.h, false) : s, [w, h] = side ? [ts.h, ts.w] : [ts.w, ts.h], inset = INSET[at(geometry, 'a:prstGeom')?.set.prst] || [0, 0, 0, 0], ins = [['lIns', 91440, w], ['tIns', 45720, h], ['rIns', 91440, w], ['bIns', 45720, h]].map(([n, usual, side], i) => (Number.isFinite(parseFloat(set[n])) ? parseFloat(set[n]) : usual) * k + inset[i] * side);
        const kind = p && p.said !== 'subTitle' && p.type, sheets = [usual, ...(p ? [at(master.root, 'p:txStyles', { title: 'p:titleStyle', body: 'p:bodyStyle' }[p.type] || 'p:otherStyle') || USUAL[kind]] : []), fontRef(at(node, 'p:style', 'a:fontRef'), look), ...from.toReversed().map(n => at(n, 'p:txBody', 'a:lstStyle'))].filter(Boolean);
        const heading = p?.type === 'title' && !one.title;
        text = written(body, { styles: sheets, look, k, room: w - ins[0] - ins[2], high: h - ins[1] - ins[3], whole: heading, shrink: num(fit, 'fontScale', 1e5) / 1e5, tight: num(fit, 'lnSpcReduction') / 1e5 });
        if (text) {
          const tag = heading ? p.said === 'ctrTitle' ? 'h1' : 'h2' : 'div', turn = ts.turn + side + (s.fy < 0 ? 180 : 0), free = set.wrap === 'none', anchor = { ctr: 'center', b: 'flex-end' }[set.anchor];
          if (heading) one.title = text.plain.replace(/\s+/g, ' ');
          if (!one.loud || text.size > one.loud.size) one.loud = text;
          words = at => `<div class="in" style="${frame(ts.x - w / 2 - at[0], ts.y - h / 2 - at[1], w, h)};padding:${[1, 2, 3, 0].map(i => px(ins[i])).join(' ')}${anchor ? `;justify-content:${anchor}` : ''}${free ? `;align-items:${{ center: 'center', right: 'flex-end' }[text.align] || 'flex-start'}` : ''}${turn % 360 ? `;transform:rotate(${r2(turn)}deg)` : ''}"><${tag} class="kit-text" style="${safe(text.base)}${free ? ';white-space:pre' : ''}">${text.html}</${tag}></div>`;
        }
      }
      if (!layers.length && !drawn) return words ? { box, html: words([0, 0]) } : null;
      if (!layers.length && !words && !soft) return { box, ink: drawn };
      const svg = drawn && `<svg viewBox="${box.map(r2).join(' ')}" aria-hidden="true">${drawn}</svg>`;
      return { box, html: `<div class="piece" style="${frame(...box)}${soft}">${layers.join('')}${svg}${words ? words(box) : ''}</div>` };
    };
    const put = found => { if (!found) return; const b = out.at(-1); if (found.ink && b?.ink && b.group === found.group && found.group) { const [x, y] = [Math.min(b.box[0], found.box[0]), Math.min(b.box[1], found.box[1])]; b.box = [x, y, Math.max(b.box[0] + b.box[2], found.box[0] + found.box[2]) - x, Math.max(b.box[1] + b.box[3], found.box[1] + found.box[3]) - y]; b.ink += found.ink; } else out.push(found); };
    const walk = async (node, m, look, group = null, flipped = false, inGroup = null) => {
      for (const n of node?.kids || []) {
        if (/^mc:/.test(n.name)) { await walk(n, m, look, group, flipped, inGroup); continue; }
        const nv = n.kids.find(i => /^p:nv/.test(i.name)), p = holder(n);
        if (on(at(nv, 'p:cNvPr')?.set.hidden) || p?.type === 'sldNum') continue; // Bardi counts the slides itself
        if (n.name === 'p:grpSp') { const g = at(n, 'p:grpSpPr'), x = at(g, 'a:xfrm'); await walk(n, x ? times(m, placed(x, true).m) : m, look, at(g, 'a:grpFill') ? group : fill(g, look), flipped !== on(x?.set.flipH), inGroup || n); }
        else if (n.name === 'p:contentPart') lose('shape');
        else if (/^p:(sp|cxnSp|pic)$/.test(n.name)) {
          const media = at(nv, 'p:nvPr')?.kids.map(i => i.name).join(' ') || '';
          if (/a:(audioFile|wavAudioFile|audioCd)/.test(media)) { lose('sound'); continue; }
          if (/a:(videoFile|quickTimeFile)/.test(media)) lose('video'); // its still picture stays
          const found = part(n, m, look, group, flipped);
          put(found && { ...found, group: inGroup });
        } else if (n.name === 'p:graphicFrame') {
          const data = at(n, 'a:graphic', 'a:graphicData'), what = data?.set.uri || '', own = placed(at(n, 'p:xfrm')), s = spread(times(m, own.m), own.w, own.h);
          if (/\/table$/.test(what)) {
            const made = at(data, 'a:tbl') && table(at(data, 'a:tbl'), tables, { styles: [usual].filter(Boolean), look, k, h: s.h });
            if (made) { if (!s.w) Object.assign(s, { w: wideness * .8, x: wideness / 2, y: height * .3 }); put({ box: [], html: `<div class="piece" style="${frame(s.x - s.w / 2, s.y - s.h / 2, s.w, made.high || s.h)}">${made.html}</div>` }); one.said = `${one.said || ''} ${made.plain}`; }
          } else if (/diagram/.test(what)) {
            const from = look.links.get(at(data, 'dgm:relIds')?.set['r:dm']), drawing = from && look.links.get(/\srelId="([^"]+)"/.exec(await xml(from))?.[1]), root = drawing && tree((await xml(drawing)).replace(/<(\/?)dsp:/g, '<$1p:'));
            if (!root?.kids[0]) { lose('diagram'); continue; }
            await walk(at(root.kids.find(i => i.kids.length), 'p:spTree'), times(m, [1, 0, 0, 1, num(at(n, 'p:xfrm', 'a:off'), 'x'), num(at(n, 'p:xfrm', 'a:off'), 'y')]), { ...look, links: await links(drawing) }, null, false, n);
          } else {
            const still = [...every(data, 'p:pic')][0], seen = still && fill(still, look)?.picture;
            if (seen) put(part(still, m, look, null, false)); else lose(/chart/.test(what) ? 'chart' : 'object');
          }
        }
      }
    };
    const flat = [k, 0, 0, k, 0, 0];
    for (const [node, m, from] of back?.said || []) { // the words of the template; its shapes are in the background
      const only = { ...node, kids: node.kids.map(n => n.name === 'p:spPr' ? { ...n, kids: [...n.kids.filter(i => !FILL.test(i.name) && !/^a:(ln|effectLst)$/.test(i.name)), { name: 'a:noFill', set: {}, kids: [] }, { name: 'a:ln', set: {}, kids: [{ name: 'a:noFill', set: {}, kids: [] }] }] } : n) };
      put(part(only, [m[0], m[1], m[2], m[3], m[4] - sheet[0], m[5] - sheet[1]], from, null, false));
    }
    one.loud = null; // the template's words are no title
    await walk(at(slide.root, 'p:cSld', 'p:spTree'), flat, look);
    if ([...every(slide.root, 'p:cTn')].some(n => n.set.presetClass)) lose('animation');
    if ([...every(slide.root, 'a:hlinkClick')].some(n => n.set['r:id'])) lose('link');
    const said = [...slide.links.values()].find(p => /notesSlide/.test(p)), notes = said ? (at((await file.read(said)).root, 'p:cSld', 'p:spTree') || (await file.read(said)).root)?.kids.filter(n => n.name === 'p:sp' && holder(n)?.said === 'body').flatMap(n => at(n, 'p:txBody')?.kids.filter(p => p.name === 'a:p') || []).map(p => p.kids.map(r => r.name === 'a:br' ? '\n' : at(r, 'a:t')?.words || '').join('').trim()).filter(Boolean).join('\n') : '';
    slides.push({ ...one, notes, look: looks.get(rule), hidden: off(slide.root?.set.show), html: out.map(o => o.html || `<div class="piece" style="${frame(...o.box)}"><svg viewBox="${o.box.map(r2).join(' ')}" aria-hidden="true">${o.ink}</svg></div>`).join('\n    ') });
    const what = Object.entries(lost).map(([n, times]) => times > 1 && LOST[n][1] ? `${times} ${LOST[n][1]}` : LOST[n][0]);
    if (what.length) missing.push({ slide: slides.length, what });
  }
  const title = (slides[0].title || slides[0].loud?.plain.replace(/\s+/g, ' ') || slides.find(s => s.title)?.title || plainText(/<dc:title>([^<]*)</.exec(await xml('docProps/core.xml'))?.[1] || '').trim() || 'PowerPoint slides').slice(0, 80);
  const images = {}, names = new Set(), places = new Map();
  const store = (mark, end, bytes) => { const name = freeName(title, names, 'decks/img/', end); names.add(name); images[name] = toText(bytes); places.set(mark, encodeURI(name.slice(6))); };
  for (const [from, mark] of shown) store(mark, `-${safeName(from.split('/').pop())}`, await zip.read(from));
  for (const [svg, mark] of drawings) store(mark, '-background.svg', new TextEncoder().encode(svg));
  const settle = text => text.replace(/(?:picture|drawing):\d+:/g, m => places.get(m) || m);
  // the stage has the background too: from a slide to one like it, nothing behind the words moves
  const own = [...looks].map(([rule, name]) => { const [css, vars] = rule.split('\n'); return `  .${name}, .stage:has(> .${name}.is-active) { background: ${settle(css)}; }\n  .${name}, .stage:has(> .${name}.is-active) > :is(.counter, .progress) { ${vars} }`; });
  const words = slides.map(s => plainText(s.html.replace(/<[^>]*>/g, ' '))).join(' '), count = letters => (words.match(letters) || []).length;
  const letter = count(/[\u0590-\u08ff\ufb1d-\ufefc]/g) > count(/\p{L}/gu) / 2 ? [...words].find(c => RTL.test(c)) : 'a';
  const made = slides.map((s, n) => `<section class="slide brought${s.look ? ` ${s.look}` : ''}" aria-label="Slide ${n + 1}${s.title ? `: ${safe(s.title)}` : ''}"${s.hidden ? ' data-skip' : ''}>
  <div class="sheet" style="${frame(...sheet, wideness, height)}">
    ${settle(s.html)}
  </div>${s.notes ? `\n  <aside class="notes" hidden>${safe(s.notes)}</aside>` : ''}
</section>`);
  return { html: page(title, language(letter), [STYLE, ...own].join('\n'), made.join('\n\n'), slides.length), images, missing };
}
