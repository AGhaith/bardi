// What the PowerPoint import shares: the XML of a slide as a tree, its colours and fills, the places of its shapes, and the outlines of the shapes that PowerPoint knows by name.
import { plainText } from './attach.js';

export const PICTURE = /\.(png|jpe?g|gif|webp)$/i;

// ---------- XML as a tree ----------
export function tree(xml) {
  const root = { name: '', set: {}, kids: [] }, open = [root];
  // an equation is a picture in the second version that a file has for older programs, and only that one can be drawn here
  const plain = xml.replace(/<mc:AlternateContent\b[\s\S]*?<\/mc:AlternateContent>/g, all => { const old = /<mc:Fallback>([\s\S]*?)<\/mc:Fallback>/.exec(all)?.[1] || ''; return /<m:oMath\b/.test(all) && /<a:blip\b/.test(old) ? old : all.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, ''); });
  for (const [, end, name, set, alone, words] of plain.matchAll(/<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>([^<]*)/g)) {
    if (end) { if (open.length > 1) open.pop(); continue; }
    const node = { name, set: Object.fromEntries([...set.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(m => [m[1], plainText(m[2] ?? m[3])])), kids: [], words: /^a:(t|tableStyleId)$/.test(name) ? plainText(words) : '' };
    open.at(-1).kids.push(node);
    if (!alone) open.push(node);
  }
  return root;
}
export const at = (node, ...path) => path.reduce((n, name) => n?.kids.find(k => k.name === name), node);
export const every = function* (node, name) { for (const k of node?.kids || []) { if (k.name === name) yield k; yield* every(k, name); } };
export const num = (node, name, other = 0) => { const n = parseFloat(node?.set[name]); return Number.isFinite(n) ? n : other; };
export const on = v => /^(1|true)$/.test(v), off = v => /^(0|false)$/.test(v);

// ---------- colours: [red, green, blue, how solid], each from 0 to 1 ----------
export const NAMED = { black: '000000', white: 'ffffff', red: 'ff0000', green: '008000', blue: '0000ff', yellow: 'ffff00', gray: '808080', orange: 'ffa500' };
export const clamp = n => Math.min(1, Math.max(0, n)), hex = s => [0, 2, 4].map(k => parseInt(s.slice(k, k + 2), 16) / 255 || 0);
export const linear = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4, curved = c => c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055;
export function hsl([r, g, b]) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  return d ? [(max === r ? (g - b) / d + 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) % 6, d / (1 - Math.abs(2 * l - 1)), l] : [0, 0, l];
}
export const rgb = (h, s, l) => [0, 8, 4].map(n => { const k = (n + h * 2) % 12; return clamp(l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))); });
export const isColour = n => /^a:(srgb|scheme|sys|prst|scrgb|hsl)Clr$/.test(n.name);
export function colour(node, look) {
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
export const css = ([r, g, b, a = 1]) => `${a < 1 ? 'rgb(' : '#'}${[r, g, b].map(c => Math.round(clamp(c) * 255)).map(c => a < 1 ? c : c.toString(16).padStart(2, '0')).join(a < 1 ? ' ' : '')}${a < 1 ? ` / ${Math.round(a * 1000) / 1000})` : ''}`;
export const light = c => .2126 * linear(c[0]) + .7152 * linear(c[1]) + .0722 * linear(c[2]);
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)]; return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
export const over = (top, under) => { const a = top[3] ?? 1; return under ? top.slice(0, 3).map((c, k) => c * a + under[k] * (1 - a)) : a > .5 ? top.slice(0, 3) : null; };
export const mean = all => [0, 1, 2, 3].map(k => all.reduce((n, c) => n + (c[k] ?? 1), 0) / all.length);

// ---------- fills: { flat } | { stops, angle | centre } | { picture, ... } ----------
export const FILL = /^a:(solid|grad|blip|patt|no)Fill$|^p:blipFill$/;
export function fill(node, look) {
  const f = node?.kids.find(k => FILL.test(k.name));
  if (!f || f.name === 'a:noFill') return null;
  if (f.name === 'a:solidFill') { const c = colour(f, look); return c && { flat: c }; }
  if (f.name === 'a:pattFill') { const [a, b] = ['a:fgClr', 'a:bgClr'].map(k => colour(at(f, k), look)); return a && b ? { flat: mean([a, b, b]) } : null; } // from a distance
  if (f.name === 'a:gradFill') {
    const stops = (at(f, 'a:gsLst')?.kids || []).map(s => ({ at: clamp(num(s, 'pos') / 1e5), colour: colour(s, look) })).filter(s => s.colour).sort((a, b) => a.at - b.at), path = at(f, 'a:path'), to = at(path, 'a:fillToRect');
    if (stops.length < 2) return stops[0] ? { flat: stops[0].colour } : null;
    return path ? { stops, centre: [(num(to, 'l') + 1e5 - num(to, 'r')) / 2e5, (num(to, 't') + 1e5 - num(to, 'b')) / 2e5].map(clamp) } : { stops, angle: num(at(f, 'a:lin'), 'ang') / 6e4 };
  }
  const blip = at(f, 'a:blip'), picture = look.links.get(blip?.set['r:embed']), cut = at(f, 'a:srcRect'), wide = at(f, 'a:stretch', 'a:fillRect'), two = at(blip, 'a:duotone')?.kids.filter(isColour).map(c => colour({ kids: [c] }, look));
  if (!picture || !PICTURE.test(picture) || !look.names.has(picture)) return blip ? { lost: true } : null;
  const [l, t, r, b] = ['l', 't', 'r', 'b'].map(side => num(wide, side) / 1e5), [x, y] = [Math.max(.01, 1 - l - r), Math.max(.01, 1 - t - b)]; // the picture can be larger or smaller than its shape
  const crop = ['l', 't', 'r', 'b'].map((side, k) => num(cut, side) / 1e5 - [l / x, t / y, r / x, b / y][k]);
  return { picture, crop: crop.some(Boolean) && crop[0] + crop[2] < .99 && crop[1] + crop[3] < .99 ? crop : null, solid: num(at(blip, 'a:alphaModFix'), 'amt', 1e5) / 1e5, two: two?.length === 2 && two.every(Boolean) ? two : null, tile: !!at(f, 'a:tile'), lum: at(blip, 'a:lum') ? [num(at(blip, 'a:lum'), 'bright') / 1e5, num(at(blip, 'a:lum'), 'contrast') / 1e5] : null };
}
/** A fill of the theme, by its number, in the colour that the shape or background gives it. */
export const styled = (ref, look) => {
  const n = num(ref, 'idx'), list = n > 1000 ? 'a:bgFillStyleLst' : 'a:fillStyleLst', f = n % 1000 && look.styles?.kids.find(k => k.name === list)?.kids[n % 1000 - 1];
  return f ? fill({ kids: [f] }, { ...look, own: colour(ref, look), links: look.themeLinks }) : null;
};

// ---------- places: a matrix [a b c d e f], as in SVG ----------
export const times = ([a, b, c, d, e, f], [g, h, i, j, k, l]) => [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
export const point = ([a, b, c, d, e, f], x, y) => [a * x + c * y + e, b * x + d * y + f];
export function placed(xfrm, group) {
  const o = at(xfrm, 'a:off'), s = at(xfrm, 'a:ext'), w = num(s, 'cx'), h = num(s, 'cy'), turn = num(xfrm, 'rot') / 6e4 * Math.PI / 180, [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  let m = times([1, 0, 0, 1, num(o, 'x') + w / 2, num(o, 'y') + h / 2], times([cos, sin, -sin, cos, 0, 0], [on(xfrm?.set.flipH) ? -1 : 1, 0, 0, on(xfrm?.set.flipV) ? -1 : 1, 0, 0]));
  m = times(m, [1, 0, 0, 1, -w / 2, -h / 2]);
  if (group) { const from = at(xfrm, 'a:chOff'), size = at(xfrm, 'a:chExt'), [kx, ky] = [w / (num(size, 'cx') || w || 1) || 1, h / (num(size, 'cy') || h || 1) || 1]; m = times(m, [kx, 0, 0, ky, -num(from, 'x') * kx, -num(from, 'y') * ky]); }
  return { m, w, h };
}
export const r2 = n => Math.round(n * 100) / 100, r5 = n => Math.round(n * 1e5) / 1e5;
/** What a matrix does to a box of w by h: { x, y } of its middle, its size, how far it is turned in degrees, and whether it is mirrored. */
export const spread = (m, w, h, flipped) => {
  const [a, b, c, d] = m, sx = Math.hypot(a, b), sy = Math.hypot(c, d), mirror = a * d - b * c < 0, across = mirror && flipped, [x, y] = point(m, w / 2, h / 2);
  return { x, y, w: w * sx, h: h * sy, turn: r2(Math.atan2(across ? -b : b, across ? -a : a) * 180 / Math.PI), fx: across ? -1 : 1, fy: mirror && !across ? -1 : 1 };
};

// ---------- outlines ----------
const spots = pts => pts.map(([x, y]) => `${r2(x)} ${r2(y)}`).join('L');
const poly = (...p) => ({ d: `M${spots(p)}Z`, points: p }), open = (...p) => ({ d: `M${spots(p)}`, points: p, line: true });
const round = (cx, cy, rx, ry, from, sweep) => { // a piece of an ellipse, in degrees, as SVG commands after its first point
  const at = a => [cx + rx * Math.cos(a * Math.PI / 180), cy + ry * Math.sin(a * Math.PI / 180)], half = from + sweep / 2, arc = (a, b) => `A${r2(rx)} ${r2(ry)} 0 0 ${b > a ? 1 : 0} ${at(b).map(r2).join(' ')}`;
  return { first: at(from), last: at(from + sweep), d: arc(from, half) + arc(half, from + sweep), points: Array.from({ length: 13 }, (_, k) => at(from + sweep * k / 12)) };
};
/** A box whose corners, from the top left one on, are round or cut off by these sizes. */
const corners = (w, h, sizes, cut) => {
  const [a, b, c, e] = sizes.map(r => Math.min(r, w / 2, h / 2)), turn = (r, x, y) => cut || !r ? `L${r2(x)} ${r2(y)}` : `A${r2(r)} ${r2(r)} 0 0 1 ${r2(x)} ${r2(y)}`;
  return { d: `M${r2(a)} 0H${r2(w - b)}${turn(b, w, b)}V${r2(h - c)}${turn(c, w - c, h)}H${r2(e)}${turn(e, 0, h - e)}V${r2(a)}${turn(a, a, 0)}Z`, points: [[0, 0], [w, 0], [w, h], [0, h]] };
};
const star = (n, w, h, inner) => poly(...Array.from({ length: n * 2 }, (_, k) => { const a = k * Math.PI / n - Math.PI / 2, r = k % 2 ? inner : 1; return [w / 2 * (1 + r * Math.cos(a)), h / 2 * (1 + r * Math.sin(a))]; }));
const regular = (n, w, h, from) => poly(...Array.from({ length: n }, (_, k) => { const a = (from + k * 360 / n) * Math.PI / 180; return [w / 2 * (1 + Math.cos(a)), h / 2 * (1 + Math.sin(a))]; }));
/** An arrow to the right in a box of w by h: how thick, and how long its head is. */
const arrow = (w, h, thick, head) => [[0, h / 2 * (1 - thick)], [w - head, h / 2 * (1 - thick)], [w - head, 0], [w, h / 2], [w - head, h], [w - head, h / 2 * (1 + thick)], [0, h / 2 * (1 + thick)]];

/** The outline of a shape in its own box: { d, points, line, more, holes }. `line`: it has no inside; `more`: lines on top of it. Nothing for a shape that is not known. */
export function outline(shape, w, h) {
  const custom = at(shape, 'a:custGeom', 'a:pathLst'), kind = at(shape, 'a:prstGeom')?.set.prst || 'rect', least = Math.min(w, h);
  if (custom) {
    let d = '', more = '', points = [], closed = false;
    for (const path of custom.kids) {
      const kx = w / (num(path, 'w') || w || 1), ky = h / (num(path, 'h') || h || 1), put = text => { if (path.set.fill === 'none') more += text; else d += text; };
      let now = [0, 0];
      for (const step of path.kids) {
        const p = step.kids.filter(k => k.name === 'a:pt').map(k => [num(k, 'x') * kx, num(k, 'y') * ky]), letter = { 'a:moveTo': 'M', 'a:lnTo': 'L', 'a:cubicBezTo': 'C', 'a:quadBezTo': 'Q' }[step.name];
        if (letter && p.length) { put(letter + p.map(([x, y]) => `${r2(x)} ${r2(y)}`).join(' ')); now = p.at(-1); points.push(...p); }
        else if (step.name === 'a:arcTo') {
          const [rx, ry, from, sweep] = [num(step, 'wR') * kx, num(step, 'hR') * ky, num(step, 'stAng') / 6e4, Math.min(359.9, Math.max(-359.9, num(step, 'swAng') / 6e4))], a = from * Math.PI / 180, arc = round(now[0] - rx * Math.cos(a), now[1] - ry * Math.sin(a), rx, ry, from, sweep);
          put(arc.d);
          points.push(now = arc.last);
        } else if (step.name === 'a:close') { put('Z'); closed = true; }
      }
    }
    return d || more ? { d: d || more, more: d && more, points, line: !d, open: !closed, holes: true } : null;
  }
  const set = new Map((at(shape, 'a:prstGeom', 'a:avLst')?.kids || []).map(g => [g.set.name, parseFloat(g.set.fmla?.slice(4))])), adj = (n, usual) => { const v = set.get(`adj${n || ''}`) ?? (n === 1 ? set.get('adj') : undefined); return (Number.isFinite(v) ? v : usual) / 1e5; };
  const flip = (p, how) => p.map(([x, y]) => how === 'left' ? [w - x, y] : how === 'down' ? [y, x] : how === 'up' ? [y, h - x] : [x, y]);
  switch (kind) {
    case 'rect': case 'flowChartProcess': case 'bevel': case 'plaque': case 'textNoShape': return poly([0, 0], [w, 0], [w, h], [0, h]);
    case 'flowChartPredefinedProcess': return { ...poly([0, 0], [w, 0], [w, h], [0, h]), more: `M${r2(w / 8)} 0V${r2(h)}M${r2(w * 7 / 8)} 0V${r2(h)}` };
    case 'roundRect': case 'flowChartAlternateProcess': return corners(w, h, Array(4).fill(least * adj(1, 16667)));
    case 'flowChartTerminator': return corners(w, h, Array(4).fill(least / 2));
    case 'round1Rect': case 'snip1Rect': return corners(w, h, [0, least * adj(1, 16667), 0, 0], kind[0] === 's');
    case 'round2SameRect': case 'snip2SameRect': { const [a, b] = [adj(1, 16667) * least, adj(2, 0) * least]; return corners(w, h, [a, a, b, b], kind[0] === 's'); }
    case 'round2DiagRect': { const [a, b] = [adj(1, 16667) * least, adj(2, 0) * least]; return corners(w, h, [a, b, a, b]); }
    case 'snip2DiagRect': { const [a, b] = [adj(1, 0) * least, adj(2, 16667) * least]; return corners(w, h, [a, b, a, b], true); }
    case 'foldedCorner': { const f = least * adj(1, 16667); return { ...poly([0, 0], [w, 0], [w, h - f], [w - f, h], [0, h]), more: `M${spots([[w - f, h], [w - f * .8, h - f * .8], [w, h - f]])}` }; }
    case 'ellipse': case 'flowChartConnector': { const r = round(w / 2, h / 2, w / 2, h / 2, 180, 359.99); return { d: `M0 ${r2(h / 2)}${r.d}Z`, points: r.points }; }
    case 'triangle': case 'flowChartExtract': return poly([w * adj(1, 50000), 0], [w, h], [0, h]);
    case 'flowChartMerge': return poly([0, 0], [w, 0], [w / 2, h]);
    case 'rtTriangle': return poly([0, 0], [w, h], [0, h]);
    case 'diamond': case 'flowChartDecision': return poly([w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]);
    case 'parallelogram': case 'flowChartInputOutput': { const x = kind[0] === 'f' ? w / 5 : least * adj(1, 25000); return poly([x, 0], [w, 0], [w - x, h], [0, h]); }
    case 'trapezoid': { const x = least * adj(1, 25000); return poly([x, 0], [w - x, 0], [w, h], [0, h]); }
    case 'flowChartManualOperation': return poly([0, 0], [w, 0], [w * .8, h], [w / 5, h]);
    case 'pentagon': return poly([w / 2, 0], [w, h * .382], [w * .81, h], [w * .19, h], [0, h * .382]);
    case 'hexagon': case 'flowChartPreparation': { const x = kind[0] === 'f' ? w / 5 : least * adj(1, 25000); return poly([x, 0], [w - x, 0], [w, h / 2], [w - x, h], [x, h], [0, h / 2]); }
    case 'octagon': return corners(w, h, Array(4).fill(least * adj(1, 29289)), true);
    case 'heptagon': return regular(7, w, h, -90);
    case 'decagon': return regular(10, w, h, 0);
    case 'dodecagon': return regular(12, w, h, 15);
    case 'homePlate': { const x = w - least * adj(1, 50000); return poly([0, 0], [x, 0], [w, h / 2], [x, h], [0, h]); }
    case 'chevron': { const x = least * adj(1, 50000); return poly([0, 0], [w - x, 0], [w, h / 2], [w - x, h], [0, h], [x, h / 2]); }
    case 'rightArrow': case 'leftArrow': return poly(...flip(arrow(w, h, adj(1, 50000), least * adj(2, 50000)), kind.slice(0, -5)));
    case 'downArrow': case 'upArrow': return poly(...flip(arrow(h, w, adj(1, 50000), least * adj(2, 50000)), kind.slice(0, -5)));
    case 'leftRightArrow': case 'upDownArrow': {
      const [l, s] = kind === 'leftRightArrow' ? [w, h] : [h, w], half = arrow(l / 2, s, adj(1, 50000), least * adj(2, 50000)).slice(1, 6), all = [...half.map(([x, y]) => [x + l / 2, y]), ...half.map(([x, y]) => [l / 2 - x, s - y])];
      return poly(...(l === w && kind === 'leftRightArrow' ? all : all.map(([x, y]) => [y, x])));
    }
    case 'plus': case 'flowChartSummingJunction': { if (kind !== 'plus') return { ...outline({ kids: [{ name: 'a:prstGeom', set: { prst: 'ellipse' }, kids: [] }] }, w, h), more: `M${spots([[w * .146, h * .146], [w * .854, h * .854]])}M${spots([[w * .854, h * .146], [w * .146, h * .854]])}` }; const x = least * adj(1, 25000); return poly([x, 0], [w - x, 0], [w - x, x], [w, x], [w, h - x], [w - x, h - x], [w - x, h], [x, h], [x, h - x], [0, h - x], [0, x], [x, x]); }
    case 'mathPlus': { const t = least * adj(1, 23520) / 2, [x, y, l] = [w / 2, h / 2, .367]; return poly([x - t, h * (.5 - l)], [x + t, h * (.5 - l)], [x + t, y - t], [w * (.5 + l), y - t], [w * (.5 + l), y + t], [x + t, y + t], [x + t, h * (.5 + l)], [x - t, h * (.5 + l)], [x - t, y + t], [w * (.5 - l), y + t], [w * (.5 - l), y - t], [x - t, y - t]); }
    case 'mathMinus': { const t = h * adj(1, 23520) / 2; return poly([w * .133, h / 2 - t], [w * .867, h / 2 - t], [w * .867, h / 2 + t], [w * .133, h / 2 + t]); }
    case 'mathEqual': { const t = h * adj(1, 23520), g = h * adj(2, 11760) / 2, bar = y => `M${spots([[w * .133, y], [w * .867, y], [w * .867, y + t], [w * .133, y + t]])}Z`; return { d: bar(h / 2 - g - t) + bar(h / 2 + g), points: [[w * .133, h / 2 - g - t], [w * .867, h / 2 - g - t], [w * .867, h / 2 + g + t], [w * .133, h / 2 + g + t]] }; }
    case 'star4': return star(4, w, h, adj(1, 12500) * 2);
    case 'star5': return star(5, w, h, adj(1, 19098) * 2);
    case 'star6': return star(6, w, h, adj(1, 28868) * 2);
    case 'star8': case 'star10': case 'star12': case 'star16': case 'star24': case 'star32': return star(+kind.slice(4), w, h, adj(1, 37500) * 2);
    case 'donut': case 'frame': {
      const t = least * adj(1, kind === 'donut' ? 25000 : 12500), name = kind === 'donut' ? 'ellipse' : 'rect', of = (a, b) => outline({ kids: [{ name: 'a:prstGeom', set: { prst: name }, kids: [] }] }, a, b);
      const hole = name === 'rect' ? `M${spots([[t, t], [w - t, t], [w - t, h - t], [t, h - t]])}Z` : `M${r2(t)} ${r2(h / 2)}${round(w / 2, h / 2, w / 2 - t, h / 2 - t, 180, 359.99).d}Z`;
      return { d: of(w, h).d + hole, points: of(w, h).points, holes: true };
    }
    case 'arc': case 'pie': case 'chord': {
      const usual = { arc: [162e5, 0], pie: [0, 162e5], chord: [27e5, 162e5] }[kind], [from, to] = [1, 2].map((n, k) => adj(n, usual[k]) * 1e5 / 6e4), r = round(w / 2, h / 2, w / 2, h / 2, from, ((to - from) % 360 + 360) % 360 || 359.99), start = `M${spots([r.first])}${r.d}`;
      return kind === 'arc' ? { d: start, points: r.points, line: true } : { d: `${start}${kind === 'pie' ? `L${spots([[w / 2, h / 2]])}` : ''}Z`, points: kind === 'pie' ? [...r.points, [w / 2, h / 2]] : r.points };
    }
    case 'can': case 'flowChartMagneticDisk': { const y = kind === 'can' ? least * adj(1, 25000) / 2 : h / 6; return { d: `M0 ${r2(y)}A${r2(w / 2)} ${r2(y)} 0 0 1 ${r2(w)} ${r2(y)}V${r2(h - y)}A${r2(w / 2)} ${r2(y)} 0 0 1 0 ${r2(h - y)}Z`, more: `M0 ${r2(y)}A${r2(w / 2)} ${r2(y)} 0 0 0 ${r2(w)} ${r2(y)}`, points: [[0, 0], [w, 0], [w, h], [0, h]] }; }
    case 'cube': { const y = least * adj(1, 25000); return { ...poly([0, y], [y, 0], [w, 0], [w, h - y], [w - y, h], [0, h]), more: `M${spots([[0, y], [w - y, y], [w, 0]])}M${spots([[w - y, y], [w - y, h]])}` }; }
    case 'flowChartDocument': return { d: `M0 0H${r2(w)}V${r2(h * .8)}C${r2(w / 2)} ${r2(h * .8)} ${r2(w / 2)} ${r2(h * 1.12)} 0 ${r2(h * .93)}Z`, points: [[0, 0], [w, 0], [w, h * .8], [0, h * .93]] };
    case 'heart': return { d: `M${r2(w / 2)} ${r2(h / 4)}C${r2(w * .71)} ${r2(-h / 3)} ${r2(w * 1.53)} ${r2(h / 4)} ${r2(w / 2)} ${r2(h)}C${r2(-w * .53)} ${r2(h / 4)} ${r2(w * .29)} ${r2(-h / 3)} ${r2(w / 2)} ${r2(h / 4)}Z`, points: [[w / 2, h / 4], [w, h / 4], [w / 2, h], [0, h / 4]] };
    case 'cloud': case 'cloudCallout': { const p = [[.09, .34], [.33, .1], [.52, .08], [.68, .05], [.88, .13], [.97, .36], [.97, .66], [.86, .8], [.66, .88], [.4, .93], [.12, .84], [.03, .62]].map(([x, y]) => [x * w, y * h]); return { d: `M${spots([p[0]])}${[...p.slice(1), p[0]].map(([x, y], k) => { const b = p[k]; return `A${r2(Math.hypot(x - b[0], y - b[1]) * .58)} ${r2(Math.hypot(x - b[0], y - b[1]) * .5)} 0 0 1 ${r2(x)} ${r2(y)}`; }).join('')}Z`, points: p }; }
    case 'lightningBolt': return poly(...[[.39, 0], [.6, .28], [.52, .32], [.76, .55], [.68, .59], [1, 1], [.46, .69], [.55, .63], [.24, .44], [.35, .39], [0, .19]].map(([x, y]) => [x * w, y * h]));
    case 'wedgeRectCallout': case 'wedgeRoundRectCallout': case 'wedgeEllipseCallout': {
      const [x, y] = [w * (.5 + adj(1, -20833)), h * (.5 + adj(2, 62500))], side = Math.abs(x - w / 2) * h > Math.abs(y - h / 2) * w, body = outline({ kids: [{ name: 'a:prstGeom', set: { prst: { t: 'rect', o: 'roundRect', l: 'ellipse' }[{ wedgeRectCallout: 't', wedgeRoundRectCallout: 'o', wedgeEllipseCallout: 'l' }[kind]] }, kids: [] }] }, w, h);
      if (kind === 'wedgeRectCallout') { const lo = x < w / 2 ? [w / 6, w * 5 / 12] : [w * 7 / 12, w * 5 / 6], hi = y < h / 2 ? [h / 6, h * 5 / 12] : [h * 7 / 12, h * 5 / 6]; return poly([0, 0], ...(!side && y < 0 ? [[lo[0], 0], [x, y], [lo[1], 0]] : []), [w, 0], ...(side && x > w ? [[w, hi[0]], [x, y], [w, hi[1]]] : []), [w, h], ...(!side && y > h ? [[lo[1], h], [x, y], [lo[0], h]] : []), [0, h], ...(side && x < 0 ? [[0, hi[1]], [x, y], [0, hi[0]]] : [])); }
      const [cx, cy] = [w / 2, h / 2], n = Math.hypot(x - cx, y - cy) || 1, t = least * .12, ux = (x - cx) / n, uy = (y - cy) / n; // shortcut: the tip is its own piece, so a line around the shape also crosses the foot of the tip
      return { ...body, d: `${body.d}M${spots([[cx + ux * least * .3 - uy * t, cy + uy * least * .3 + ux * t], [x, y], [cx + ux * least * .3 + uy * t, cy + uy * least * .3 - ux * t]])}Z` };
    }
    case 'line': case 'straightConnector1': return open([0, 0], [w, h]);
    case 'bentConnector2': return open([0, 0], [w, 0], [w, h]);
    case 'bentConnector3': { const x = w * adj(1, 50000); return open([0, 0], [x, 0], [x, h], [w, h]); }
    case 'bentConnector4': { const [x, y] = [w * adj(1, 50000), h * adj(2, 50000)]; return open([0, 0], [x, 0], [x, y], [w, y], [w, h]); }
    case 'bentConnector5': { const [x, y, z] = [w * adj(1, 50000), h * adj(2, 50000), w * adj(3, 50000)]; return open([0, 0], [x, 0], [x, y], [z, y], [z, h], [w, h]); }
    case 'curvedConnector2': return { d: `M0 0C${r2(w / 2)} 0 ${r2(w)} ${r2(h / 2)} ${r2(w)} ${r2(h)}`, points: [[0, 0], [w / 2, 0], [w, h / 2], [w, h]], line: true };
    case 'curvedConnector3': case 'curvedConnector4': case 'curvedConnector5': { const x = w * adj(1, 50000); return { d: `M0 0C${r2(x)} 0 ${r2(x)} 0 ${r2(x)} ${r2(h / 2)}S${r2(x)} ${r2(h)} ${r2(w)} ${r2(h)}`, points: [[0, 0], [x, 0], [x, h], [w, h]], line: true }; }
    case 'leftBracket': { const r = Math.min(h / 2, least * adj(1, 8333)); return { d: `M${r2(w)} 0A${r2(w)} ${r2(r)} 0 0 0 0 ${r2(r)}V${r2(h - r)}A${r2(w)} ${r2(r)} 0 0 0 ${r2(w)} ${r2(h)}`, points: [], line: true }; }
    case 'rightBracket': { const r = Math.min(h / 2, least * adj(1, 8333)); return { d: `M0 0A${r2(w)} ${r2(r)} 0 0 1 ${r2(w)} ${r2(r)}V${r2(h - r)}A${r2(w)} ${r2(r)} 0 0 1 0 ${r2(h)}`, points: [], line: true }; }
    case 'leftBrace': case 'rightBrace': {
      const m = h * adj(2, 50000), r = Math.min(least * adj(1, 8333), m / 2, (h - m) / 2), left = kind === 'leftBrace', x = n => r2(left ? n : w - n), s = left ? 0 : 1, c = w / 2, arc = `A${r2(c)} ${r2(r)} 0 0 `;
      return { d: `M${x(w)} 0${arc}${s} ${x(c)} ${r2(r)}V${r2(m - r)}${arc}${1 - s} ${x(0)} ${r2(m)}${arc}${1 - s} ${x(c)} ${r2(m + r)}V${r2(h - r)}${arc}${s} ${x(w)} ${r2(h)}`, points: [], line: true };
    }
    case 'bracketPair': { const r = least * adj(1, 16667); return { d: `M${r2(r)} 0A${r2(r)} ${r2(r)} 0 0 0 0 ${r2(r)}V${r2(h - r)}A${r2(r)} ${r2(r)} 0 0 0 ${r2(r)} ${r2(h)}M${r2(w - r)} 0A${r2(r)} ${r2(r)} 0 0 1 ${r2(w)} ${r2(r)}V${r2(h - r)}A${r2(r)} ${r2(r)} 0 0 1 ${r2(w - r)} ${r2(h)}`, points: [], line: true }; }
  }
  return null;
}

// ---------- lines ----------
const DASHES = { dot: '1 3', sysDot: '1 1', dash: '4 3', sysDash: '3 1', lgDash: '8 3', dashDot: '4 3 1 3', lgDashDot: '8 3 1 3', lgDashDotDot: '8 3 1 3 1 3', sysDashDot: '3 1 1 1', sysDashDotDot: '3 1 1 1 1 1' };
/** The line around a shape: { colour, wide (in units of PowerPoint), dash, ends }, or nothing. `spr` is where the shape or its placeholder says it, `ref` the style it has from the theme. */
export function stroke(spr, ref, look) {
  const edge = at(spr, 'a:ln'), own = edge?.kids.some(k => FILL.test(k.name)), n = num(ref, 'idx'), theme = n ? at(look.styles, 'a:lnStyleLst')?.kids[n - 1] : null, f = own ? fill(edge, look) : n ? { flat: colour(ref, look) } : null;
  const c = f && (f.flat || f.stops && mean(f.stops.map(s => s.colour)));
  return c ? { colour: c, wide: num(edge, 'w', num(theme, 'w', 9525)), dash: DASHES[(at(edge, 'a:prstDash') || at(theme, 'a:prstDash'))?.set.val], ends: ['a:headEnd', 'a:tailEnd'].map(k => at(edge, k)).map(e => e && !/^(none)?$/.test(e.set.type || '') ? e.set : null), cap: edge?.set.cap === 'rnd' ? 'round' : null } : null;
}
/** The tip at one end of a line, as a path: it points from `from` to `to`. */
function tip({ type, w: across, len }, to, from, px) {
  const size = v => ({ sm: 2, lg: 5 }[v] || 3) * Math.max(px, 2.6), l = size(len), half = size(across) / 2, n = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1, [ux, uy] = [(to[0] - from[0]) / n, (to[1] - from[1]) / n], p = (a, b) => [to[0] - ux * a - uy * b, to[1] - uy * a + ux * b];
  if (type === 'oval') return `M${spots([p(-half, 0)])}A${r2(half)} ${r2(half)} 0 1 0 ${spots([p(half, 0)])}A${r2(half)} ${r2(half)} 0 1 0 ${spots([p(-half, 0)])}Z`;
  if (type === 'diamond') return `M${spots([p(-half, 0), p(0, half), p(half, 0), p(0, -half)])}Z`;
  return `M${spots([p(0, 0), p(l, half), ...(type === 'stealth' ? [p(l * .7, 0)] : []), p(l, -half)])}Z`;
}
/** The SVG of an outline, in pixels: `use` is its fill, `pen` its line with `wide` in pixels. */
export const inked = (path, use, pen, where = '') => {
  const line = pen ? ` stroke="${css(pen.colour)}" stroke-width="${r2(pen.wide)}"${pen.dash ? ` stroke-dasharray="${pen.dash.split(' ').map(n => r2(n * pen.wide)).join(' ')}"` : ''}${pen.cap ? ` stroke-linecap="${pen.cap}"` : ''}` : '', put = where && ` transform="${where}"`;
  const p = path.points, ends = pen && p.length > 1 && (path.line || path.open) ? pen.ends.map((e, k) => e ? tip(e, k ? p.at(-1) : p[0], (k ? p.toReversed() : p).find(q => Math.hypot(q[0] - (k ? p.at(-1) : p[0])[0], q[1] - (k ? p.at(-1) : p[0])[1]) > .5) || p[0], pen.wide) : '').join('') : '';
  return `<path${put} d="${path.d}" fill="${path.line ? 'none' : use}"${path.holes ? ' fill-rule="evenodd"' : ''}${line}/>${path.more && line ? `<path${put} d="${path.more}" fill="none"${line}/>` : ''}${ends ? `<path${put} d="${ends}" fill="${css(pen.colour)}"/>` : ''}`;
};
/** The colours of a picture after what PowerPoint does to them: two colours for dark and light, or brighter and with less contrast. As [slope, start] for red, green and blue, or nothing. */
export const shift = f => f.two ? [0, 1, 2].map(i => [f.two[1][i] - f.two[0][i], f.two[0][i]]) : f.lum ? Array(3).fill((([b, c]) => { const slope = c < 0 ? 1 + c : 1 / Math.max(.01, 1 - c); return [slope, .5 - .5 * slope + b * .7]; })(f.lum)) : null;
export const filter = (f, id) => { const s = shift(f); return s ? `<filter id="${id}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">${f.two ? '<feColorMatrix type="saturate" values="0"/>' : ''}<feComponentTransfer>${['R', 'G', 'B'].map((c, i) => `<feFunc${c} type="linear" slope="${r5(s[i][0])}" intercept="${r5(s[i][1])}"/>`).join('')}</feComponentTransfer></filter>` : ''; };
/** The definition of a gradient, and the way to use it. */
export const ink = (f, id) => {
  if (f.flat) return ['', css(f.flat)];
  const stops = f.stops.map(s => `<stop offset="${r5(s.at)}" stop-color="${css(s.colour.slice(0, 3))}" stop-opacity="${r5(s.colour[3])}"/>`).join('');
  if (f.centre) { const [x, y] = f.centre; return [`<radialGradient id="${id}" cx="${r5(x)}" cy="${r5(y)}" r="${r5(Math.hypot(Math.max(x, 1 - x), Math.max(y, 1 - y)))}">${stops}</radialGradient>`, `url(#${id})`]; }
  const a = f.angle * Math.PI / 180, [dx, dy] = [Math.cos(a), Math.sin(a)], half = (Math.abs(dx) + Math.abs(dy)) / 2;
  return [`<linearGradient id="${id}" x1="${r5(.5 - dx * half)}" y1="${r5(.5 - dy * half)}" x2="${r5(.5 + dx * half)}" y2="${r5(.5 + dy * half)}">${stops}</linearGradient>`, `url(#${id})`];
};

// ---------- a slide with what it stands on ----------
const type = k => { const ph = at(k.kids.find(n => /^p:nv/.test(n.name)), 'p:nvPr', 'p:ph'); return ph && { type: (ph.set.type || 'body').replace('ctrTitle', 'title').replace(/^(obj|subTitle)$/, 'body'), said: ph.set.type || '', idx: ph.set.idx }; };
export { type as holder };
const OFFICE = { dk1: '000000', lt1: 'ffffff', dk2: '44546a', lt2: 'e7e6e6', accent1: '4472c4', accent2: 'ed7d31', accent3: 'a5a5a5', accent4: 'ffc000', accent5: '5b9bd5', accent6: '70ad47', hlink: '0563c1', folHlink: '954f72' };
const MAP = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };

/** For one file: `chain(path)` gives the slide there with its layout, master and theme, and the colours, fonts and fills that count on each. */
export function reader({ zip, xml, links }) {
  const names = new Set(zip.names), kept = new Map(), once = (key, make) => { if (!kept.has(key)) kept.set(key, make()); return kept.get(key); };
  const read = (path = '') => once(path, async () => ({ root: path ? tree(await xml(path)).kids.find(k => k.kids.length) : undefined, links: path ? await links(path) : new Map() })), next = (has, kind) => [...has.values()].find(p => p.includes(`/${kind}/`));
  const chain = async path => {
    const slide = await read(path), layout = await read(next(slide.links, 'slideLayouts')), master = await read(next(layout.links, 'slideMasters')), theme = await read(next(master.links, 'theme'));
    const parts = at(theme.root, 'a:themeElements'), bare = { map: {}, colours: {} }, map = (node, before) => at(node, 'p:clrMapOvr', 'a:overrideClrMapping')?.set || before;
    const colours = { ...Object.fromEntries(Object.entries(OFFICE).map(([k, v]) => [k, [...hex(v), 1]])), ...Object.fromEntries((at(parts, 'a:clrScheme')?.kids || []).map(k => [k.name.slice(2), colour(k, bare)]).filter(([, c]) => c)) };
    const first = at(master.root, 'p:clrMap')?.set || MAP, second = map(layout.root, first), third = map(slide.root, second), face = kind => at(parts, 'a:fontScheme', kind, 'a:latin')?.set.typeface || '';
    const look = (part, m) => ({ colours, map: { ...MAP, ...m }, links: part.links, themeLinks: theme.links, names, styles: at(parts, 'a:fmtScheme'), fonts: { mj: face('a:majorFont'), mn: face('a:minorFont') } });
    return { slide, layout, master, looks: [[master, look(master, first)], [layout, look(layout, second)], [slide, look(slide, third)]] };
  };
  return { chain, read, bytes: path => once(`bytes ${path}`, () => zip.read(path)), once };
}
