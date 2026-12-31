// What a PowerPoint slide has behind its words: the fill of the slide, its layout or its theme, and the pictures and shapes that the template draws on it.
// It becomes CSS for the slide, with one SVG for what CSS cannot draw, and colours for the words that can be read on it.
import { plainText } from './attach.js';
import { toText } from './bundle.js';

const W = 1920, H = 1080, ACROSS = 32, DOWN = 18, PICTURE = /\.(png|jpe?g|gif|webp)$/i;

// ---------- XML as a tree ----------
function tree(xml) {
  const root = { name: '', set: {}, kids: [] }, open = [root];
  for (const [, end, name, set, alone] of xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '').matchAll(/<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g)) {
    if (end) { if (open.length > 1) open.pop(); continue; }
    const node = { name, set: Object.fromEntries([...set.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(m => [m[1], plainText(m[2] ?? m[3])])), kids: [] };
    open.at(-1).kids.push(node);
    if (!alone) open.push(node);
  }
  return root;
}
const at = (node, ...path) => path.reduce((n, name) => n?.kids.find(k => k.name === name), node);
const every = function* (node, name) { for (const k of node?.kids || []) { if (k.name === name) yield k; yield* every(k, name); } };
const num = (node, name, other = 0) => { const n = parseFloat(node?.set[name]); return Number.isFinite(n) ? n : other; };
const on = v => /^(1|true)$/.test(v), off = v => /^(0|false)$/.test(v);

// ---------- colours: [red, green, blue, how solid], each from 0 to 1 ----------
const NAMED = { black: '000000', white: 'ffffff', red: 'ff0000', green: '008000', blue: '0000ff', yellow: 'ffff00', gray: '808080', orange: 'ffa500' };
const clamp = n => Math.min(1, Math.max(0, n)), hex = s => [0, 2, 4].map(k => parseInt(s.slice(k, k + 2), 16) / 255 || 0);
const linear = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4, curved = c => c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055;
function hsl([r, g, b]) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  return d ? [(max === r ? (g - b) / d + 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) % 6, d / (1 - Math.abs(2 * l - 1)), l] : [0, 0, l];
}
const rgb = (h, s, l) => [0, 8, 4].map(n => { const k = (n + h * 2) % 12; return clamp(l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))); });
const isColour = n => /^a:(srgb|scheme|sys|prst|scrgb|hsl)Clr$/.test(n.name);
function colour(node, look) {
  const c = node?.kids.find(isColour);
  if (!c) return null;
  const v = c.set.val || '';
  let out = c.name === 'a:schemeClr' ? v === 'phClr' ? look.own : look.colours[look.map[v] || v] : c.name === 'a:sysClr' ? hex(c.set.lastClr || (/window$/i.test(v) ? 'ffffff' : '000000'))
    : c.name === 'a:scrgbClr' ? ['r', 'g', 'b'].map(k => curved(clamp(num(c, k) / 1e5))) : c.name === 'a:hslClr' ? rgb(num(c, 'hue') / 36e5, num(c, 'sat') / 1e5, num(c, 'lum') / 1e5) : hex(c.name === 'a:prstClr' ? NAMED[v] || '808080' : v);
  if (!out) return null;
  let solid = out[3] ?? 1;
  out = out.slice(0, 3);
  for (const change of c.kids) {
    const n = num(change, 'val') / 1e5, by = fn => { const [h, s, l] = hsl(out); out = rgb(...fn(h, s, l)); };
    switch (change.name) {
      case 'a:alpha': solid = clamp(n); break;
      case 'a:lumMod': by((h, s, l) => [h, s, clamp(l * n)]); break;
      case 'a:lumOff': by((h, s, l) => [h, s, clamp(l + n)]); break;
      case 'a:satMod': by((h, s, l) => [h, clamp(s * n), l]); break;
      case 'a:hueMod': by((h, s, l) => [h * n % 6, s, l]); break;
      case 'a:shade': out = out.map(x => curved(linear(x) * n)); break;
      case 'a:tint': out = out.map(x => curved(linear(x) * n + 1 - n)); break;
    }
  }
  return [...out, solid];
}
const css = ([r, g, b, a = 1]) => `${a < 1 ? 'rgb(' : '#'}${[r, g, b].map(c => Math.round(clamp(c) * 255)).map(c => a < 1 ? c : c.toString(16).padStart(2, '0')).join(a < 1 ? ' ' : '')}${a < 1 ? ` / ${Math.round(a * 1000) / 1000})` : ''}`;
const light = c => .2126 * linear(c[0]) + .7152 * linear(c[1]) + .0722 * linear(c[2]);
const contrast = (a, b) => { const [x, y] = [light(a), light(b)]; return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const over = (top, under) => { const a = top[3] ?? 1; return under ? top.slice(0, 3).map((c, k) => c * a + under[k] * (1 - a)) : a > .5 ? top.slice(0, 3) : null; };
const mean = all => [0, 1, 2, 3].map(k => all.reduce((n, c) => n + (c[k] ?? 1), 0) / all.length);

// ---------- fills: { flat } | { stops, angle | centre } | { picture, ... } ----------
const FILL = /^a:(solid|grad|blip|patt|no)Fill$|^p:blipFill$/;
function fill(node, look) {
  const f = node?.kids.find(k => FILL.test(k.name));
  if (!f || f.name === 'a:noFill') return null;
  if (f.name === 'a:solidFill') { const c = colour(f, look); return c && { flat: c }; }
  if (f.name === 'a:pattFill') { const [a, b] = ['a:fgClr', 'a:bgClr'].map(k => colour(at(f, k), look)); return a && b ? { flat: mean([a, b, b]) } : null; } // from a distance
  if (f.name === 'a:gradFill') {
    const stops = (at(f, 'a:gsLst')?.kids || []).map(s => ({ at: clamp(num(s, 'pos') / 1e5), colour: colour(s, look) })).filter(s => s.colour).sort((a, b) => a.at - b.at), path = at(f, 'a:path'), to = at(path, 'a:fillToRect');
    if (stops.length < 2) return stops[0] ? { flat: stops[0].colour } : null;
    return path ? { stops, centre: [(num(to, 'l') + 1e5 - num(to, 'r')) / 2e5, (num(to, 't') + 1e5 - num(to, 'b')) / 2e5].map(clamp) } : { stops, angle: num(at(f, 'a:lin'), 'ang') / 6e4 };
  }
  const blip = at(f, 'a:blip'), picture = look.links.get(blip?.set['r:embed']), cut = at(f, 'a:srcRect'), two = at(blip, 'a:duotone')?.kids.filter(isColour).map(c => colour({ kids: [c] }, look));
  if (!picture || !PICTURE.test(picture) || !look.names.has(picture)) return blip ? { lost: true } : null;
  const crop = ['l', 't', 'r', 'b'].map(side => clamp(num(cut, side) / 1e5));
  return { picture, crop: crop.some(Boolean) && crop[0] + crop[2] < .99 && crop[1] + crop[3] < .99 ? crop : null, solid: num(at(blip, 'a:alphaModFix'), 'amt', 1e5) / 1e5, two: two?.length === 2 && two.every(Boolean) ? two : null, tile: !!at(f, 'a:tile') };
}
/** A fill of the theme, by its number, in the colour that the shape or background gives it. */
const styled = (ref, look) => {
  const n = num(ref, 'idx'), list = n > 1000 ? 'a:bgFillStyleLst' : 'a:fillStyleLst', f = n % 1000 && look.styles?.kids.find(k => k.name === list)?.kids[n % 1000 - 1];
  return f ? fill({ kids: [f] }, { ...look, own: colour(ref, look), links: look.themeLinks }) : null;
};

// ---------- places: a matrix [a b c d e f], as in SVG ----------
const times = ([a, b, c, d, e, f], [g, h, i, j, k, l]) => [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
const point = ([a, b, c, d, e, f], x, y) => [a * x + c * y + e, b * x + d * y + f];
function placed(xfrm, group) {
  const o = at(xfrm, 'a:off'), s = at(xfrm, 'a:ext'), w = num(s, 'cx'), h = num(s, 'cy'), turn = num(xfrm, 'rot') / 6e4 * Math.PI / 180, [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  let m = times([1, 0, 0, 1, num(o, 'x') + w / 2, num(o, 'y') + h / 2], times([cos, sin, -sin, cos, 0, 0], [on(xfrm?.set.flipH) ? -1 : 1, 0, 0, on(xfrm?.set.flipV) ? -1 : 1, 0, 0]));
  m = times(m, [1, 0, 0, 1, -w / 2, -h / 2]);
  if (group) { const from = at(xfrm, 'a:chOff'), size = at(xfrm, 'a:chExt'), [kx, ky] = [w / (num(size, 'cx') || w || 1) || 1, h / (num(size, 'cy') || h || 1) || 1]; m = times(m, [kx, 0, 0, ky, -num(from, 'x') * kx, -num(from, 'y') * ky]); }
  return { m, w, h };
}
const r2 = n => Math.round(n * 100) / 100, r5 = n => Math.round(n * 1e5) / 1e5, r7 = n => +n.toPrecision(7); // r7 for a matrix from PowerPoint's units, 6350 to a pixel

/** The outline of a shape in its own box: { d, points }, or nothing for one that is not known. */
function outline(shape, w, h) {
  const kind = at(shape, 'a:prstGeom')?.set.prst, custom = at(shape, 'a:custGeom', 'a:pathLst'), poly = (...p) => ({ d: `M${p.map(([x, y]) => `${r2(x)} ${r2(y)}`).join('L')}Z`, points: p });
  if (custom) {
    let d = '', points = [];
    for (const path of custom.kids) {
      if (path.set.fill === 'none') continue;
      const kx = w / (num(path, 'w') || w || 1), ky = h / (num(path, 'h') || h || 1);
      let now = [0, 0];
      for (const step of path.kids) {
        const p = step.kids.filter(k => k.name === 'a:pt').map(k => [num(k, 'x') * kx, num(k, 'y') * ky]), letter = { 'a:moveTo': 'M', 'a:lnTo': 'L', 'a:cubicBezTo': 'C', 'a:quadBezTo': 'Q' }[step.name];
        if (letter && p.length) { d += letter + p.map(([x, y]) => `${r2(x)} ${r2(y)}`).join(' '); now = p.at(-1); points.push(now); }
        else if (step.name === 'a:arcTo') {
          const [rx, ry, from, sweep] = [num(step, 'wR') * kx, num(step, 'hR') * ky, num(step, 'stAng') / 6e4 * Math.PI / 180, Math.min(359.9, Math.max(-359.9, num(step, 'swAng') / 6e4)) * Math.PI / 180], to = [now[0] + rx * (Math.cos(from + sweep) - Math.cos(from)), now[1] + ry * (Math.sin(from + sweep) - Math.sin(from))];
          d += `A${r2(rx)} ${r2(ry)} 0 ${Math.abs(sweep) > Math.PI ? 1 : 0} ${sweep > 0 ? 1 : 0} ${r2(to[0])} ${r2(to[1])}`;
          points.push(now = to);
        } else if (step.name === 'a:close') d += 'Z';
      }
    }
    return d ? { d, points } : null;
  }
  switch (kind) {
    case undefined: case 'rect': case 'snip1Rect': case 'round1Rect': case 'round2SameRect': return poly([0, 0], [w, 0], [w, h], [0, h]);
    case 'roundRect': { const r = Math.min(w, h) * (parseFloat(at(shape, 'a:prstGeom', 'a:avLst', 'a:gd')?.set.fmla?.slice(4)) || 16667) / 1e5; return { d: `M${r2(r)} 0H${r2(w - r)}A${r2(r)} ${r2(r)} 0 0 1 ${r2(w)} ${r2(r)}V${r2(h - r)}A${r2(r)} ${r2(r)} 0 0 1 ${r2(w - r)} ${r2(h)}H${r2(r)}A${r2(r)} ${r2(r)} 0 0 1 0 ${r2(h - r)}V${r2(r)}A${r2(r)} ${r2(r)} 0 0 1 ${r2(r)} 0Z`, points: [[0, 0], [w, 0], [w, h], [0, h]] }; }
    case 'ellipse': return { d: `M0 ${r2(h / 2)}A${r2(w / 2)} ${r2(h / 2)} 0 0 1 ${r2(w)} ${r2(h / 2)}A${r2(w / 2)} ${r2(h / 2)} 0 0 1 0 ${r2(h / 2)}Z`, points: Array.from({ length: 16 }, (_, k) => [w / 2 * (1 + Math.cos(k * Math.PI / 8)), h / 2 * (1 + Math.sin(k * Math.PI / 8))]) };
    case 'triangle': return poly([w / 2, 0], [w, h], [0, h]);
    case 'rtTriangle': return poly([0, 0], [w, h], [0, h]);
    case 'diamond': return poly([w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]);
    case 'line': case 'straightConnector1': return { d: `M0 0L${r2(w)} ${r2(h)}`, points: [], line: true };
  }
  return null;
}
const inPolygon = (points, x, y) => { let is = false; for (let k = 0, j = points.length - 1; k < points.length; j = k++) { const [[a, b], [c, d]] = [points[k], points[j]]; if (b > y !== d > y && x < (c - a) * (y - b) / (d - b) + a) is = !is; } return is; };

/**
 * For one file: `behind(path)` gives { css, vars, photo, veil, room, top, taken, lost } for the slide there. `css` is its background, in which `mark(path)`
 * stands for a picture of the file and `draw(svg)` for a drawing. `room` is where PowerPoint puts the words, `top` how much of it the title has when it is at the top, and `taken` has the ids of
 * what was on the slide itself and is now part of its background.
 */
export function backgrounds({ zip, xml, links, size, mark, draw }) {
  const names = new Set(zip.names), kept = new Map(), once = (key, make) => { if (!kept.has(key)) kept.set(key, make()); return kept.get(key); };
  const read = (path = '') => once(path, async () => ({ root: path ? tree(await xml(path)).kids[0] : undefined, links: path ? await links(path) : new Map() }));
  const bytes = path => once(`bytes ${path}`, () => zip.read(path)), next = (has, kind) => [...has.values()].find(p => p.includes(`/${kind}/`));
  const flat = [W / size[0], 0, 0, H / size[1], 0, 0];
  /** What a picture looks like from far away: ACROSS x DOWN colours. Nothing where there is no browser. */
  const seen = path => once(`seen ${path}`, async () => {
    if (!globalThis.document || !globalThis.createImageBitmap) return null;
    try {
      const bitmap = await createImageBitmap(new Blob([await bytes(path)])), canvas = document.createElement('canvas'), pen = Object.assign(canvas, { width: ACROSS, height: DOWN }).getContext('2d');
      pen.drawImage(bitmap, 0, 0, ACROSS, DOWN);
      bitmap.close();
      const { data } = pen.getImageData(0, 0, ACROSS, DOWN);
      return Array.from({ length: ACROSS * DOWN }, (_, k) => [...data.subarray(k * 4, k * 4 + 4)].map(c => c / 255));
    } catch { return null; }
  });

  return async function behind(path) {
    const slide = await read(path), layout = await read(next(slide.links, 'slideLayouts')), master = await read(next(layout.links, 'slideMasters')), theme = await read(next(master.links, 'theme'));
    if (!master.root || !theme.root) return null; // nothing says what it looked like
    const parts = at(theme.root, 'a:themeElements'), bare = { map: {}, colours: {} }, map = (node, before) => { const m = at(node, 'p:clrMapOvr', 'a:overrideClrMapping'); return m ? m.set : before; };
    const colours = Object.fromEntries((at(parts, 'a:clrScheme')?.kids || []).map(k => [k.name.slice(2), colour(k, bare)]));
    const first = at(master.root, 'p:clrMap')?.set || {}, second = map(layout.root, first), third = map(slide.root, second);
    const look = (part, m) => ({ colours, map: m, links: part.links, themeLinks: theme.links, names, styles: at(parts, 'a:fmtScheme') }), looks = [[master, look(master, first)], [layout, look(layout, second)], [slide, look(slide, third)]];

    const layers = [], cells = Array(ACROSS * DOWN).fill(null), taken = new Set(); // layers from the bottom up: { css } or { svg }
    let lost = false, defs = 0;
    const paint = (points, what) => {
      for (let k = 0; k < cells.length; k++) {
        const x = (k % ACROSS + .5) * W / ACROSS, y = (Math.floor(k / ACROSS) + .5) * H / DOWN;
        if (points && !inPolygon(points, x, y)) continue;
        const c = typeof what === 'function' ? what(x, y) : what;
        cells[k] = c && over(c, cells[k]);
      }
    };
    const between = (stops, t) => { const b = stops.findIndex(s => s.at >= t); if (b < 1) return stops.at(b).colour; const [p, q] = [stops[b - 1], stops[b]], n = (t - p.at) / (q.at - p.at || 1); return p.colour.map((c, k) => c + (q.colour[k] - c) * n); };
    const shade = f => f.flat ? f.flat : f.centre ? mean(f.stops.map(s => s.colour)) : null;
    /** The definition of a gradient for a shape, and the way to use it. */
    const ink = f => {
      if (f.flat) return ['', css(f.flat)];
      const id = `g${++defs}`, stops = f.stops.map(s => `<stop offset="${r5(s.at)}" stop-color="${css(s.colour.slice(0, 3))}" stop-opacity="${r5(s.colour[3])}"/>`).join('');
      if (f.centre) { const [x, y] = f.centre; return [`<radialGradient id="${id}" cx="${r5(x)}" cy="${r5(y)}" r="${r5(Math.hypot(Math.max(x, 1 - x), Math.max(y, 1 - y)))}">${stops}</radialGradient>`, `url(#${id})`]; }
      const a = f.angle * Math.PI / 180, [dx, dy] = [Math.cos(a), Math.sin(a)], half = (Math.abs(dx) + Math.abs(dy)) / 2;
      return [`<linearGradient id="${id}" x1="${r5(.5 - dx * half)}" y1="${r5(.5 - dy * half)}" x2="${r5(.5 + dx * half)}" y2="${r5(.5 + dy * half)}">${stops}</linearGradient>`, `url(#${id})`];
    };
    const picture = async (f, m, w, h, d = '', cut) => { // `cut`: the shape that shows a piece of it, as { m, points }
      const corners = [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => point(m, x, y)), far = await seen(f.picture), [x, y] = corners[0], [x2, y2] = corners[2], straight = !m[1] && !m[2] && x2 > x && y2 > y, [l, t, r, b] = f.crop || [0, 0, 0, 0];
      const tinted = c => { if (!f.two) return [...c.slice(0, 3), c[3] * f.solid]; const n = .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; return [...f.two[0].slice(0, 3).map((v, k) => v + (f.two[1][k] - v) * n), c[3] * f.solid]; };
      const inside = straight ? (px, py) => { const u = l + (px - x) / (x2 - x) * (1 - l - r), v = t + (py - y) / (y2 - y) * (1 - t - b); return tinted(far[Math.min(DOWN - 1, Math.floor(v * DOWN)) * ACROSS + Math.min(ACROSS - 1, Math.floor(u * ACROSS))]); } : far && tinted(mean(far));
      paint(cut?.points || corners, far ? inside : f.two && f.solid === 1 ? mean(f.two) : null);
      if (straight && !f.two && f.solid === 1 && !d && (!f.crop || x <= 1 && y <= 1 && x2 >= W - 1 && y2 >= H - 1)) { // CSS can: the picture stays one file, however many slides use it
        const [wide, high] = [(x2 - x) / (1 - l - r), (y2 - y) / (1 - t - b)];
        return layers.push({ css: `url("${mark(f.picture)}") ${r2(x - l * wide)}px ${r2(y - t * high)}px / ${r2(wide)}px ${r2(high)}px no-repeat` });
      }
      const id = ++defs, u = flat[0], [wide, high] = [w * u / (1 - l - r), h * u / (1 - t - b)], clip = times([u, 0, 0, u, 0, 0], cut?.m || [1, 0, 0, 1, 0, 0]), // in pixels: a browser cuts off a filter over millions of units
         type = { jpg: 'jpeg' }[f.picture.split('.').pop().toLowerCase()] || f.picture.split('.').pop().toLowerCase();
      layers.push({ svg: `<clipPath id="c${id}"><path transform="matrix(${clip.map(r7).join(' ')})" d="${d || `M0 0H${r2(w)}V${r2(h)}H0Z`}"/></clipPath>${f.two ? `<filter id="f${id}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feComponentTransfer>${['R', 'G', 'B'].map((c, k) => `<feFunc${c} type="table" tableValues="${r5(f.two[0][k])} ${r5(f.two[1][k])}"/>`).join('')}</feComponentTransfer></filter>` : ''}`
        + `<g transform="matrix(${times(m, [1 / u, 0, 0, 1 / u, 0, 0]).map(r5).join(' ')})"${f.solid < 1 ? ` opacity="${r5(f.solid)}"` : ''}><g clip-path="url(#c${id})"><image href="data:image/${type};base64,${toText(await bytes(f.picture))}" x="${r2(-l * wide)}" y="${r2(-t * high)}" width="${r2(wide)}" height="${r2(high)}" preserveAspectRatio="none"${f.two ? ` filter="url(#f${id})"` : ''}/></g></g>` });
    };
    const drawn = async (node, m, look, group) => {
      const shape = at(node, 'p:spPr'), own = placed(at(shape, 'a:xfrm')), { w, h } = own, spot = times(m, own.m);
      if (!at(shape, 'a:xfrm')) return;
      if (node.name === 'p:pic') { const f = fill(node, look); if (f?.picture) await picture(f, spot, w, h); else lost = true; return; }
      const f = at(shape, 'a:grpFill') ? group : shape.kids.some(k => FILL.test(k.name)) ? fill(shape, look) : styled(at(node, 'p:style', 'a:fillRef'), look);
      const edge = at(shape, 'a:ln'), ref = at(node, 'p:style', 'a:lnRef'), stroke = edge?.kids.some(k => FILL.test(k.name)) ? fill(edge, look) : num(ref, 'idx') ? { flat: colour(ref, look) } : null, pen = stroke && (stroke.flat || stroke.stops && mean(stroke.stops.map(s => s.colour)));
      if (f?.lost) lost = true;
      const path = outline(shape, w, h);
      if (!path) { if (f || pen) lost = true; return; }
      if (on(node.set.useBgFill) && !path.line) { // a window on the background, over what was drawn before
        const cut = { m: spot.map((n, k) => n / flat[k % 2 ? 3 : 0]), points: path.points.map(([x, y]) => point(spot, x, y)) };
        if (base?.picture) await picture(base, flat, ...size, path.d, cut);
        else {
          const [def, use] = ink(base?.stops ? base : { flat: ground }), id = ++defs;
          paint(cut.points, base?.stops ? mean(base.stops.map(s => s.colour)) : ground);
          layers.push({ svg: `${def}<clipPath id="c${id}"><path transform="matrix(${spot.map(r7).join(' ')})" d="${path.d}"/></clipPath><path clip-path="url(#c${id})" d="M0 0H${W}V${H}H0Z" fill="${use}"/>` });
        }
      } else if (f?.picture) await picture(f, spot, w, h, path.d);
      const [def, use] = f && !f.picture && !f.lost && !path.line && !on(node.set.useBgFill) ? ink(f) : ['', 'none'];
      if (use === 'none' && !pen) return;
      if (use !== 'none') { const c = shade(f) || mean(f.stops.map(s => s.colour)); paint(path.points.map(([x, y]) => point(spot, x, y)), c); }
      layers.push({ svg: `${def}<path transform="matrix(${spot.map(r7).join(' ')})" d="${path.d}" fill="${use}"${pen ? ` stroke="${css(pen)}" stroke-width="${r2(num(edge, 'w', 9525))}"` : ''}/>` });
    };
    const walk = async (node, m, look, group) => {
      for (const k of node?.kids || []) {
        const about = k.kids.find(n => /^p:nv/.test(n.name));
        if (at(about, 'p:nvPr', 'p:ph') || on(at(about, 'p:cNvPr')?.set.hidden)) continue; // the slide brings the words that belong there
        if (k.name === 'p:grpSp') { const g = at(k, 'p:grpSpPr'); await walk(k, times(m, placed(at(g, 'a:xfrm'), true).m), look, at(g, 'a:grpFill') ? group : fill(g, look)); }
        else if (/^p:(sp|pic|cxnSp)$/.test(k.name)) { await drawn(k, m, look, group); if ([...every(at(k, 'p:txBody'), 'a:t')].length) lost = true; }
        else if (k.name === 'p:graphicFrame') lost = true;
      }
    };

    // the fill: of the slide, or else of its layout, or else of the master
    const from = [...looks].reverse().find(([part]) => at(part.root, 'p:cSld', 'p:bg')), bg = from && at(from[0].root, 'p:cSld', 'p:bg'), base = bg && (at(bg, 'p:bgPr') ? fill(at(bg, 'p:bgPr'), from[1]) : styled(at(bg, 'p:bgRef'), from[1]));
    let ground = [1, 1, 1]; // what PowerPoint shows when nothing is said
    paint(null, ground);
    if (base?.lost) lost = true;
    if (base?.flat) { ground = over(base.flat, ground); paint(null, ground); } else if (base?.stops) {
      const { stops, centre, angle } = base, list = stops.map(s => `${css(s.colour)} ${r2(s.at * 100)}%`).join(', '), a = angle * Math.PI / 180, [dx, dy] = [Math.cos(a), Math.sin(a)], long = Math.abs(dx) * W + Math.abs(dy) * H;
      layers.push({ css: centre ? `radial-gradient(farthest-corner at ${r2(centre[0] * 100)}% ${r2(centre[1] * 100)}%, ${list})` : `linear-gradient(${r2(angle + 90)}deg, ${list})` });
      paint(null, centre ? (x, y) => between(stops, Math.min(1, Math.hypot(x / W - centre[0], y / H - centre[1]) / Math.hypot(...centre.map(c => Math.max(c, 1 - c))))) : (x, y) => between(stops, ((x - W / 2) * dx + (y - H / 2) * dy) / long + .5));
    } else if (base?.tile && !base.two) {
      const b = await bytes(base.picture), wide = b[0] === 0x89 ? new DataView(b.buffer, b.byteOffset).getUint32(16) : 0; // shortcut: a tile counts as 96 dots per inch, and only a PNG says its size here
      layers.push({ css: `url("${mark(base.picture)}") 0 0${wide ? ` / ${r2(wide * 9525 * W / size[0])}px auto` : ''}` });
      const far = await seen(base.picture);
      paint(null, far && mean(far));
    } else if (base?.picture) await picture(base, flat, ...size);

    // what the template draws on it
    const hides = part => off(part.root?.set.showMasterSp);
    if (!hides(slide) && !hides(layout)) await walk(at(master.root, 'p:cSld', 'p:spTree'), flat, looks[0][1]);
    if (!hides(slide)) await walk(at(layout.root, 'p:cSld', 'p:spTree'), flat, looks[1][1]);

    // a picture or shape that covers the slide, behind words, is a background too
    const shown = (at(slide.root, 'p:cSld', 'p:spTree')?.kids || []).filter(k => /^p:(sp|pic|grpSp|graphicFrame|cxnSp)$/.test(k.name)), words = k => [...every(at(k, 'p:txBody'), 'a:t')].length > 0;
    if (shown.some(words)) for (const k of shown) {
      const x = at(k, 'p:spPr', 'a:xfrm'), [o, s] = [at(x, 'a:off'), at(x, 'a:ext')], wide = Math.min(size[0], num(o, 'x') + num(s, 'cx')) - Math.max(0, num(o, 'x')), high = Math.min(size[1], num(o, 'y') + num(s, 'cy')) - Math.max(0, num(o, 'y'));
      if (!/^p:(sp|pic)$/.test(k.name) || words(k) || !x || wide < size[0] * .95 || high < size[1] * .95 || [...every(k, 'a:videoFile')].length) break;
      await drawn(k, flat, looks[2][1]);
      taken.add(at(k.kids[0], 'p:cNvPr')?.set.id);
    }

    // where the words go, and the colour they have
    const type = k => { const ph = at(k.kids.find(n => /^p:nv/.test(n.name)), 'p:nvPr', 'p:ph'); return ph && { type: (ph.set.type || 'body').replace('ctrTitle', 'title').replace(/^(obj|subTitle)$/, 'body'), idx: ph.set.idx }; };
    const holders = part => (at(part.root, 'p:cSld', 'p:spTree')?.kids || []).filter(k => k.name === 'p:sp' && type(k)), same = (part, p) => holders(part).find(k => p.idx && type(k).idx === p.idx) || holders(part).find(k => type(k).type === p.type);
    let room = null, wanted = null, head = null, under = H;
    for (const k of shown) {
      const p = type(k), id = at(k.kids[0], 'p:cNvPr')?.set.id;
      if (taken.has(id) || /^(sldNum|dt|ftr|hdr)$/.test(p?.type)) continue;
      const chain = [k, ...(p ? [same(layout, p), same(master, p)] : [])].filter(Boolean), x = chain.map(c => at(c, 'p:spPr', 'a:xfrm') || at(c, 'p:grpSpPr', 'a:xfrm') || at(c, 'p:xfrm')).find(Boolean), [o, s] = [at(x, 'a:off'), at(x, 'a:ext')];
      if (x) { const box = [num(o, 'x') * flat[0], num(o, 'y') * flat[3], (num(o, 'x') + num(s, 'cx')) * flat[0], (num(o, 'y') + num(s, 'cy')) * flat[3]]; if (p?.type === 'title' && !head) head = box; else under = Math.min(under, box[1]); room = room ? [Math.min(room[0], box[0]), Math.min(room[1], box[1]), Math.max(room[2], box[2]), Math.max(room[3], box[3])] : box; }
      if (wanted || !words(k)) continue;
      const run = [...every(at(k, 'p:txBody'), 'a:rPr')].find(r => at(r, 'a:solidFill')), style = at(master.root, 'p:txStyles', { title: 'p:titleStyle', body: 'p:bodyStyle' }[p?.type] || 'p:otherStyle', 'a:lvl1pPr', 'a:defRPr');
      wanted = colour(at(run, 'a:solidFill'), looks[2][1]) || (p && [layout, master].map((part, n) => colour(at(same(part, p), 'p:txBody', 'a:lstStyle', 'a:lvl1pPr', 'a:defRPr', 'a:solidFill'), looks[1 - n][1])).find(Boolean)) || colour(at(style, 'a:solidFill'), looks[2][1]);
    }
    room = (room || [150, 64, W - 150, H - 96]).map((n, k) => Math.round(k < 2 ? Math.max(k ? 48 : 72, n) : Math.min(k === 2 ? W - 72 : H - 72, n)));
    if (room[2] - room[0] < 900) { room[0] = Math.min(room[0], W - 972); room[2] = Math.max(room[2], room[0] + 900); }
    if (room[3] - room[1] < 640) { room[1] = Math.min(room[1], 160); room[3] = Math.max(room[3], room[1] + 640); }

    // the words start below the title's place, where a template often has a bar or a line
    const top = head && head[1] < H * .25 && head[3] - head[1] < H * .35 && under > head[1] + 80 && under < H * .6 ? Math.round(under - room[1]) : 0;

    const near = cells.filter((c, k) => { const x = (k % ACROSS + .5) * W / ACROSS, y = (Math.floor(k / ACROSS) + .5) * H / DOWN; return c && x > room[0] && x < room[2] && y > room[1] && y < room[3]; });
    const reads = c => { const all = near.map(n => contrast(c, n)).sort((a, b) => a - b); return all.length ? all[Math.floor(all.length / 12)] : 21; }, black = [.07, .07, .06], white = [1, 1, 1];
    const plain = (wanted || colours[third.tx1 || 'dk1'] || black).slice(0, 3), AA = 3, best = [black, white].sort((a, b) => reads(b) - reads(a))[0]; // 3 to 1 is enough for letters as large as on a slide
    const fg = reads(plain) >= AA ? plain : reads(best) >= 4.5 ? best : [black, white].sort((a, b) => contrast(b, plain) - contrast(a, plain))[1], veil = reads(fg) < AA;
    const mixed = (a, b, n) => a.map((c, k) => c + (b[k] - c) * n), far = light(fg) > .3 ? black : white;
    // the panel behind words on a busy picture: the colour of the background, only deeper or paler
    const middle = !near.length ? far : veil ? [0, .2, .4, .6, .8, 1].map(n => mixed(mean(near).slice(0, 3), far, n)).find(c => contrast(c, fg) >= 7) || far : mean(near).slice(0, 3);
    const readable = c => (veil || reads(c) >= AA) && contrast(c, middle) >= 4.5, accent = ['accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'].map(k => colours[k]?.slice(0, 3)).find(c => c && readable(c)) || fg, muted = [.2, .1].map(n => mixed(fg, middle, n)).find(readable) || fg;

    // neighbouring drawings share one SVG
    const out = [];
    for (const l of layers) if (l.svg && out.at(-1)?.svg) out.at(-1).svg += l.svg; else out.push({ ...l });
    const urls = out.map(l => l.css || `url("${draw(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${l.svg}</svg>`)}") 0 0 / 100% 100% no-repeat`).reverse();
    return {
      photo: taken.size > 0 || !!base?.picture, css: [...urls, css(ground)].join(', ').replace(/, (#\w+)$/, urls.length ? ' $1' : '$1'), veil, room, top, taken, lost,
      vars: `--bg: ${css(middle)}; --fg: ${css(fg)}; --muted: ${css(muted)}; --accent: ${css(accent)}; --accent-fill: ${css(accent)}; --accent-2: ${css(accent)}; --on-accent: ${css([black, white].sort((a, b) => contrast(b, accent) - contrast(a, accent))[0])}; --bg-2: ${css(mixed(middle, fg, .07))}; --panel: ${css(mixed(middle, fg, .04))}; --line: ${css(mixed(middle, fg, .2))}; --panel-line: ${css(mixed(middle, fg, .2))};`,
    };
  };
}
