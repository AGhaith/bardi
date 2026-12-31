// Turns a PowerPoint file into a deck: its words, pictures, tables and speaker notes on their own background, laid out by Bardi. What a slide loses is listed, never dropped in silence.
import { attr, parts, plainText, safeName, unzip } from './attach.js';
import { freeName, toText } from './bundle.js';
import { backgrounds } from './pptx-back.js';
import { language, page, RTL, safe, size } from './starter.js';

const GAP = 88, PICTURE = /\.(png|jpe?g|gif|webp)$/i;
const SIZES = [40, 36, 32, 28, 25, 22]; // of the text, the largest that fits
const LOST = { chart: ['a chart', 'charts'], diagram: ['a SmartArt drawing', 'SmartArt drawings'], object: ['an embedded object', 'embedded objects'], video: ['a video', 'videos'], sound: ['a sound', 'sounds'], equation: ['an equation', 'equations'],
  picture: ['a picture Bardi cannot show', 'pictures Bardi cannot show'], shape: ['a drawn shape', 'drawn shapes'], background: ['a part of the background'], animation: ['animations'], link: ['links'] };

const STYLE = `  .text { display: grid; gap: .5em; align-content: start; font-size: var(--size); line-height: 1.35; overflow-wrap: anywhere; }
  .text p { max-width: none; color: var(--fg); }
  .text h3 { font-size: 1.15em; margin: 0; }
  .text :is(ul, ol) { padding-inline-start: 1.2em; }
  .text li + li, .text li > :is(ul, ol) { margin-top: .4em; }
  .text li li { color: var(--muted); }
  .text li::marker { color: var(--accent); }
  .main { display: grid; gap: 36px; align-content: start; min-width: 0; }
  .brought .cols { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 40px ${GAP}px; }
  .brought .cols:has(.pics) { align-items: center; }
  .brought table { font-family: var(--body); font-size: min(var(--size), 28px); }
  .brought :is(th, td) { white-space: normal; overflow-wrap: anywhere; vertical-align: top; }
  .pics { display: grid; grid-template-columns: repeat(var(--across), minmax(0, 1fr)); gap: 24px; place-items: center; }
  .pics img { display: block; max-width: 100%; object-fit: contain; }
  .crop { position: relative; overflow: hidden; }
  .crop img { position: absolute; max-width: none; object-fit: fill; }
  .back { color: var(--fg); }
  .back .wrap { max-width: none; }
  .back.photo .wrap { text-shadow: 0 0 .15em var(--bg), 0 0 .6em var(--bg); }
  .back.top { align-content: start; } /* title and words start where the template has them */
  .back.top h2 { display: grid; align-content: center; min-height: var(--top); margin-bottom: 0; }
  .back :is(h1, h2) { overflow-wrap: break-word; }
  .back.veil .wrap { padding: 40px 48px; margin: -40px -48px; width: auto; border-radius: 24px; background: color-mix(in srgb, var(--bg) 84%, transparent); }`;

const first = (xml, tag) => new RegExp(`<${tag}(?:\\s[^>]*)?/?>`).exec(xml)?.[0] || '';
const inside = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}(?:\\s[^>]*[^/])?>([\\s\\S]*?)</${tag}>`, 'g'))].map(m => ({ tag: m[0].slice(0, m[0].indexOf('>') + 1), xml: m[1] }));

/** The paragraphs of a text: { words, html, level, list, from }. `bullets`: they have some unless they say otherwise. */
const paragraphs = (xml, bullets) => inside(xml, 'a:p').map(({ xml: p }) => {
  const set = first(p, 'a:pPr'), own = inside(p, 'a:pPr')[0]?.xml || '', number = first(own, 'a:buAutoNum');
  let words = '', html = '';
  for (const [run, kind] of p.matchAll(/<a:(r|br|fld)(?:\s[^>]*)?(?:\/>|>[\s\S]*?<\/a:\1>)/g)) {
    if (kind === 'br') { words += '\n'; html += '<br>'; continue; }
    if (kind === 'fld' && attr(first(run, 'a:fld'), 'type') === 'slidenum') continue;
    const said = plainText(/<a:t(?:\s[^>]*)?>([^<]*)<\/a:t>/.exec(run)?.[1] || ''), look = first(run, 'a:rPr'), high = parseInt(attr(look, 'baseline'), 10) || 0;
    let piece = safe(said);
    if (said.trim()) for (const tag of [high > 0 && 'sup', high < 0 && 'sub', /^(1|true)$/.test(attr(look, 'i')) && 'em', /^(1|true)$/.test(attr(look, 'b')) && 'b']) if (tag) piece = `<${tag}>${piece}</${tag}>`;
    words += said;
    html += piece;
  }
  html = html.replace(/<\/b><b>|<\/em><em>/g, '').replace(/^(?:\s|<br>)+|(?:\s|<br>)+$/g, '');
  return { words: words.trim(), html, level: parseInt(attr(set, 'lvl'), 10) || 0, list: number ? 'ol' : /<a:bu(Char|Blip)\b/.test(own) || bullets && !/<a:buNone\b/.test(own) ? 'ul' : '', from: parseInt(attr(number, 'startAt'), 10) || 1 };
}).filter(p => p.words);

/** Bullets with their levels, as lists in lists. */
function nested(items) {
  const out = [], base = items[0].level;
  for (let k = 0; k < items.length;) {
    const { list, from } = items[k], rows = [];
    while (k < items.length && items[k].list === list) {
      const row = items[k++], under = [];
      while (k < items.length && items[k].level > base) under.push(items[k++]);
      rows.push(`<li>${row.html}${under.length ? nested(under) : ''}</li>`);
    }
    out.push(`<${list}${list === 'ol' && from > 1 ? ` start="${from}"` : ''}>${rows.join('')}</${list}>`);
  }
  return out.join('');
}
function written({ heading, rows }) {
  const out = heading ? [`<h3>${heading.html}</h3>`] : [];
  if (rows.length === 1 && rows[0].list === 'ul') return [...out, `<p>${rows[0].html}</p>`].join(''); // one bullet is a sentence
  for (let k = 0; k < rows.length;) {
    if (!rows[k].list) { out.push(`<p>${rows[k++].html}</p>`); continue; }
    const items = [];
    while (rows[k]?.list) items.push(rows[k++]);
    out.push(nested(items));
  }
  return out.join('');
}

const span = (tag, name) => Math.min(1000, Math.max(1, parseInt(attr(tag, name), 10) || 1)); // a damaged file can ask for billions of columns
const table = xml => {
  const head = /^(1|true)$/.test(attr(first(xml, 'a:tblPr'), 'firstRow'));
  const rows = inside(xml, 'a:tr').map(r => inside(r.xml, 'a:tc').filter(c => !attr(c.tag, 'hMerge') && !attr(c.tag, 'vMerge')).map(c => {
    const all = paragraphs(c.xml, false);
    return { words: all.map(p => p.words).join('\n'), html: all.map(p => p.html).join('<br>'), wide: span(c.tag, 'gridSpan'), high: span(c.tag, 'rowSpan') };
  }));
  return { head, rows, across: Math.max(1, ...rows.map(r => r.reduce((n, c) => n + c.wide, 0))) };
};
const drawn = ({ head, rows }) => {
  const row = (cells, tag, k) => `<tr${tag === 'td' ? ` style="--i:${k}"` : ''}>${cells.map(c => `<${tag}${c.wide > 1 ? ` colspan="${c.wide}"` : ''}${c.high > 1 ? ` rowspan="${c.high}"` : ''}>${c.html}</${tag}>`).join('')}</tr>`;
  return `<div class="table-wrap" data-a style="--i:2"><table>${head ? `<thead>${row(rows[0], 'th')}</thead>` : ''}<tbody>${rows.slice(head ? 1 : 0).map((r, k) => row(r, 'td', k + 1)).join('')}</tbody></table></div>`;
};

// ---------- what fits: an estimate, because nothing is on screen yet ----------
const long = (line, px) => [...line].reduce((w, c) => w + (/[\u1100-\u11ff\u2e80-\ua4cf\uac00-\ud7af\uff00-\uff60]/.test(c) ? 1 : .49), 0) * px;
const lines = (words, px, wide) => words.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(long(line, px) / wide)), 0);
const textHigh = ({ heading, rows }, px, wide) => [...(heading ? [heading] : []), ...rows].reduce((n, r) => n + lines(r.words, px, Math.max(200, wide - (r.list ? (r.level + 1) * 1.2 * px : 0))) * px * 1.35 + px * .5, 0);
const tableHigh = ({ rows, across }, px, wide) => {
  const columns = Array(across).fill(0);
  for (const r of rows) r.reduce((k, c) => { if (c.wide === 1) columns[k] = Math.max(columns[k], ...c.words.split('\n').map(line => long(line, px))); return k + c.wide; }, 0);
  const roomy = columns.reduce((sum, w) => sum + w + 40, 0) <= wide; // then the browser gives each column the width it needs
  return rows.reduce((n, r) => n + Math.max(1, ...r.map(c => lines(c.words, px, roomy && c.wide === 1 ? wide : wide / across * c.wide - 40))) * px * 1.4 + 25, 0);
};
const headSize = title => title.length > 110 ? 48 : title.length > 55 ? 64 : 84;

/** Pictures in a grid, each as large as its place allows. A small one, such as an icon, keeps its size. */
function gallery(pics, wide, high, most) {
  const across = Math.min(pics.length, pics.length === 4 ? 2 : most), w = (wide - (across - 1) * 24) / across, down = Math.ceil(pics.length / across), h = (high - (down - 1) * 24) / down;
  const px = n => `${Math.round(n)}px`, part = n => `${Math.round(n * 1e4) / 100}%`;
  return `<div class="pics" data-a style="--i:3;--across:${across}">${pics.map(p => {
    const img = style => `<img src="${p.src}" alt="${safe(p.alt)}" style="${style}">`;
    if (!p.w || !p.h) return img(`max-height:${px(h)}`);
    const k = Math.min(w / p.w, h / p.h, p.w * p.h > 1920 * 1080 * .06 ? Infinity : 1), box = `width:${px(p.w * k)};height:${px(p.h * k)}`;
    if (!p.crop) return img(box);
    const [l, t, r, b] = p.crop, x = 1 - l - r, y = 1 - t - b;
    return `<div class="crop" style="${box}">${img(`width:${part(1 / x)};height:${part(1 / y)};left:${part(-l / x)};top:${part(-t / y)}`)}</div>`;
  }).join('')}</div>`;
}

/** One slide from what was read of it: { html, full }. */
function slide({ title, big, lead, texts, tables, pics, notes, hidden, back }, n) {
  const [l, t, r, b] = back?.room || [], WIDE = back ? r - l : 1580, HIGH = back ? b - t : 920; // the space inside a slide: see .slide and .wrap in theme.css
  const some = texts.length + tables.length + pics.length, top = title && some && !big && back?.top || 0, px = Math.round((big ? size(title) : some ? headSize(title) : title.length > 60 ? 84 : 112) * Math.min(1, WIDE / 1580));
  const head = [...(title ? [`<h${big ? 1 : 2} dir="auto" data-a style="font-size:${px}px">${safe(title)}</h${big ? 1 : 2}>`] : []), ...(lead ? [`<p class="lead" dir="auto" data-a style="--i:1${big ? ';margin-top:36px' : some ? ';margin-bottom:36px' : ''}">${lead.html}</p>`] : [])];
  const high = HIGH - (title ? Math.max(top, lines(title, px, WIDE) * px * (/^[\u0000-\u024f\u2000-\u206f]*$/.test(title) ? 1.02 : 1.45) + (top ? 0 : 48)) : 0) - (lead ? lines(lead.words, 34, WIDE * .7) * 53 + 36 : 0);
  const main = texts.length + tables.length, split = main && pics.length, wide = split ? (WIDE - GAP) / 2 : WIDE, side = !split && !tables.length && texts.length > 1;
  const tall = s => {
    if (side) { let sum = 0; for (let k = 0; k < texts.length; k += 2) sum += Math.max(...texts.slice(k, k + 2).map(t => textHigh(t, s, (WIDE - GAP) / 2))) + (k ? 40 : 0); return sum; }
    return texts.reduce((sum, t) => sum + textHigh(t, s, wide), 0) + tables.reduce((sum, t) => sum + tableHigh(t, Math.min(s, 28), wide), 0) + (main - 1) * 36;
  };
  const fits = SIZES.find(s => tall(s) <= high), text = texts.map((t, k) => `<div class="text" dir="auto" data-a style="--i:${k + 1}">${written(t)}</div>`);
  const left = side ? `<div class="cols">${text.join('\n      ')}</div>` : `<div class="main">${[...text, ...tables.map(drawn)].join('\n      ')}</div>`;
  const body = !main ? pics.length ? gallery(pics, WIDE, Math.max(200, high), 3) : '' : split ? `<div class="cols">${left}\n      ${gallery(pics, wide, Math.max(200, high), pics.length > 2 ? 2 : 1)}</div>` : left;
  return { full: !!main && !fits, html: `<section class="slide brought${back ? ` back ${back.name}${back.photo ? ' photo' : ''}${back.veil ? ' veil' : ''}${top ? ' top' : ''}` : ''}" aria-label="Slide ${n}${title ? `: ${safe(title)}` : ''}"${back ? ` style="padding:${t}px ${1920 - r}px ${1080 - b}px ${l}px${top ? `;--top:${top}px` : ''}"` : ''}${hidden ? ' data-skip' : ''}>
  <div class="wrap" style="--size:${fits || SIZES.at(-1)}px">
    ${[...head, ...(body ? [body] : [])].join('\n    ')}
  </div>${notes ? `\n  <aside class="notes" hidden>${safe(notes)}</aside>` : ''}
</section>` };
}

/** Whether these bytes are an Office file, also an old or locked one, so that it gets an answer that helps. */
export const isOffice = bytes => bytes[0] === 0x50 && bytes[1] === 0x4b || isOld(bytes);
const isOld = bytes => bytes[0] === 0xd0 && bytes[1] === 0xcf;

/**
 * The deck in a .pptx file: { html, images, missing, full }. `images` is as in a .bardi file, `missing` lists what each slide lost as
 * { slide, what: ['a chart'] }, and `full` has the numbers of slides with more text than fits.
 */
export async function fromPowerPoint(bytes) {
  if (isOld(bytes)) throw new Error('This file has a password, or it is an old PowerPoint file (.ppt). Open it in PowerPoint, remove the password or save it as .pptx, then try again.');
  try { return await convert(await unzip(bytes)); } catch (why) {
    if (why?.known) throw why;
    throw new Error(why?.message === 'Too large' ? 'This file is too large once it is unpacked. Use smaller pictures or take out videos, then try again.' : 'This file is damaged, or it is not a PowerPoint file.');
  }
}
const known = message => Object.assign(new Error(message), { known: true });

async function convert(zip) {
  const { xml, links } = parts(zip), main = 'ppt/presentation.xml', about = await xml(main), to = await links(main);
  if (!about) throw known('This is not a PowerPoint file.');
  const paths = [...about.matchAll(/<p:sldId\s[^>]*>/g)].map(([t]) => to.get(attr(t, 'r:id'))).filter(Boolean);
  if (!paths.length) throw known('This file has no slides in it.');
  const [across, down] = [['cx', 12192000], ['cy', 6858000]].map(([side, usual]) => parseInt(attr(first(about, 'p:sldSz'), side), 10) || usual), scale = 1920 / across, slides = [], missing = [], shown = new Map(); // shown: picture in the zip -> its place in the text
  const mark = from => { if (!shown.has(from)) shown.set(from, `picture:${shown.size}:`); return shown.get(from); };
  const drawings = new Map(), looks = new Map(); // SVG -> its place in the text, and CSS -> the class that has it
  const behind = backgrounds({ zip, xml, links, size: [across, down], mark, draw: svg => { if (!drawings.has(svg)) drawings.set(svg, `drawing:${drawings.size}:`); return drawings.get(svg); } });
  for (const path of paths) {
    const all = (await xml(path)).replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, ''), has = await links(path), lost = {}, lose = what => { lost[what] = (lost[what] || 0) + 1; };
    const one = { title: '', big: false, lead: null, texts: [], tables: [], pics: [], notes: '', hidden: /^(0|false)$/.test(attr(first(all, 'p:sld'), 'show')) };
    const back = one.back = await behind(path).catch(why => { if (why.message === 'Too large') throw why; lose('background'); return null; }); // the words come along whatever is behind them
    if (back) {
      const rule = `${back.css}\n${back.vars}`;
      if (!looks.has(rule)) looks.set(rule, `back-${looks.size + 1}`);
      back.name = looks.get(rule);
    }
    let heading = null; // the small title above a column, until its column comes
    const settle = () => { if (heading) one.texts.push({ rows: [heading] }); heading = null; };
    const picture = xml => {
      const from = has.get(attr(first(xml, 'a:blip'), 'r:embed'));
      if (!from || !PICTURE.test(from) || !zip.names.includes(from)) return lose('picture');
      const ext = first(first(xml, 'a:xfrm') && inside(xml, 'a:xfrm')[0]?.xml || '', 'a:ext'), cut = first(xml, 'a:srcRect'), crop = ['l', 't', 'r', 'b'].map(side => Math.max(0, (parseInt(attr(cut, side), 10) || 0) / 1e5));
      one.pics.push({ src: mark(from), alt: attr(first(xml, 'p:cNvPr'), 'descr'), w: attr(ext, 'cx') * scale, h: attr(ext, 'cy') * scale, crop: crop.some(Boolean) && crop[0] + crop[2] < .99 && crop[1] + crop[3] < .99 ? crop : null });
    };
    for (const [whole, kind, body] of all.matchAll(/<p:(sp|pic|graphicFrame|cxnSp|contentPart)(?:\s[^>]*[^/])?>([\s\S]*?)<\/p:\1>/g)) { // groups only hold these
      if (/^(1|true)$/.test(attr(first(body, 'p:cNvPr'), 'hidden')) || back?.taken.has(attr(first(body, 'p:cNvPr'), 'id'))) continue;
      const place = first(body, 'p:ph'), type = place && (attr(place, 'type') || 'content');
      if (/^(sldNum|dt|ftr|hdr)$/.test(type)) continue;
      if (kind === 'cxnSp' || kind === 'contentPart') { lose('shape'); continue; }
      if (kind === 'pic') {
        if (/<a:(audioFile|wavAudioFile|audioCd)\b/.test(body)) { lose('sound'); continue; }
        if (/<a:(videoFile|quickTimeFile)\b/.test(body)) lose('video'); // its still picture stays
        settle();
        picture(whole);
        continue;
      }
      if (kind === 'graphicFrame') {
        const what = attr(first(body, 'a:graphicData'), 'uri');
        if (/\/table$/.test(what)) { settle(); one.tables.push(table(body)); } else lose(/chart/.test(what) ? 'chart' : /diagram/.test(what) ? 'diagram' : 'object');
        continue;
      }
      if (/<m:oMath\b/.test(body)) lose('equation');
      if (/<a:blip\b/.test(inside(body, 'p:spPr')[0]?.xml || '')) { settle(); picture(whole); }
      const rows = paragraphs(inside(body, 'p:txBody')[0]?.xml || '', /^(content|body|obj)$/.test(type));
      if (!rows.length) { if (!type && /<a:(prst|cust)Geom\b/.test(body) && !/<a:blip\b/.test(body)) lose('shape'); continue; }
      const whole1 = { words: rows.map(r => r.words).join('\n'), html: rows.map(r => r.html).join('<br>') };
      if (/^(ctrTitle|title)$/.test(type) && !one.title) { one.title = whole1.words.replace(/\s+/g, ' '); one.big = type === 'ctrTitle'; } else if (type === 'subTitle' && !one.lead) one.lead = whole1;
      else if (type === 'body' && rows.length === 1 && rows[0].words.length < 80) { settle(); heading = rows[0]; } else {
        one.texts.push({ heading: type === 'content' ? heading : null, rows });
        if (type === 'content') heading = null;
      }
    }
    settle();
    if (back ? back.lost : /<a:blip\b/.test(inside(all, 'p:bg')[0]?.xml || '')) lose('background');
    if (/\spresetClass="/.test(all)) lose('animation');
    if (/<a:hlinkClick\s[^>]*r:id="[^"]/.test(all)) lose('link');
    const said = [...has.values()].find(p => /notesSlide/.test(p));
    if (said) one.notes = [...(await xml(said)).matchAll(/<p:sp(?:\s[^>]*)?>[\s\S]*?<\/p:sp>/g)].filter(([s]) => attr(first(s, 'p:ph'), 'type') === 'body').flatMap(([s]) => paragraphs(s, false).map(p => p.words)).join('\n');
    slides.push(one);
    const what = Object.entries(lost).map(([k, n]) => n > 1 && LOST[k][1] ? `${n} ${LOST[k][1]}` : LOST[k][0]);
    if (what.length) missing.push({ slide: slides.length, what });
  }
  const title = (slides.find(s => s.title)?.title || plainText(/<dc:title>([^<]*)</.exec(await xml('docProps/core.xml'))?.[1] || '').trim() || 'PowerPoint slides').slice(0, 80);
  const images = {}, names = new Set(), places = new Map();
  for (const [from, mark] of shown) {
    const name = freeName(title, names, 'decks/img/', `-${safeName(from.split('/').pop())}`);
    names.add(name);
    images[name] = toText(await zip.read(from));
    places.set(mark, encodeURI(name.slice(6)));
  }
  for (const [svg, mark] of drawings) {
    const name = freeName(title, names, 'decks/img/', '-background.svg');
    names.add(name);
    images[name] = toText(new TextEncoder().encode(svg));
    places.set(mark, encodeURI(name.slice(6)));
  }
  for (const s of slides) for (const p of s.pics) p.src = places.get(p.src);
  // the stage has the background too: from a slide to one like it, nothing behind the words moves
  const own = [...looks].map(([rule, name]) => { const [css, vars] = rule.split('\n'); return `  .${name}, .stage:has(> .${name}.is-active) { background: ${css.replace(/(?:picture|drawing):\d+:/g, m => places.get(m))}; }\n  .${name}, .stage:has(> .${name}.is-active) > :is(.counter, .progress) { ${vars} }`; });
  const words = slides.map(s => [s.title, s.lead?.words, ...s.texts.flatMap(t => t.rows.map(r => r.words))].join(' ')).join(' '), count = letters => (words.match(letters) || []).length;
  const letter = count(/[\u0590-\u08ff\ufb1d-\ufefc]/g) > count(/\p{L}/gu) / 2 ? [...words].find(c => RTL.test(c)) : 'a';
  const made = slides.map((s, k) => slide(s, k + 1));
  return { html: page(title, language(letter), [STYLE, ...own].join('\n'), made.map(m => m.html).join('\n\n'), slides.length), images, missing, full: made.flatMap((m, k) => m.full ? [k + 1] : []) };
}
