// What a PowerPoint slide has behind its own things: the fill of the slide, its layout or its theme, and the pictures and shapes that the template draws on it.
// It becomes CSS for the slide, with one SVG for what CSS cannot draw, and colours for what Bardi adds to the slide, such as its counter.
import { toText } from './bundle.js';
import { at, clamp, colour, contrast, css, every, FILL, fill, filter, holder, ink, inked, light, mean, num, off, on, outline, over, placed, point, r2, r5, shift, spread, stroke, styled, times } from './pptx-draw.js';

const W = 1920, H = 1080, ACROSS = 32, DOWN = 18;
const inPolygon = (points, x, y) => { let is = false; for (let k = 0, j = points.length - 1; k < points.length; j = k++) { const [[a, b], [c, d]] = [points[k], points[j]]; if (b > y !== d > y && x < (c - a) * (y - b) / (d - b) + a) is = !is; } return is; };

/**
 * For one file: `seen(path)` gives a picture as a few colours, and `behind(chain)` gives { css, vars, said, lost } for the slide of that chain (see reader in pptx-draw.js). `css` is its background, in which `mark(path)`
 * stands for a picture of the file and `draw(svg)` for a drawing, and `said` has the shapes of the template that have words, as [shape, matrix, look].
 * `flat` is the matrix from PowerPoint's units to the stage, for a slide of `size`.
 */
export function backgrounds({ bytes, once, size, flat, mark, draw }) {
  const k = flat[0], room = [flat[4], flat[5], flat[4] + size[0] * k, flat[5] + size[1] * k];
  /** What a picture looks like from far away: ACROSS x DOWN colours. Nothing where there is no browser. */
  const seen = path => once(`seen ${path}`, async () => {
    if (!globalThis.document || !globalThis.createImageBitmap) return null;
    try {
      const bitmap = await createImageBitmap(new Blob([await bytes(path)])), canvas = document.createElement('canvas'), pen = Object.assign(canvas, { width: ACROSS, height: DOWN }).getContext('2d');
      pen.drawImage(bitmap, 0, 0, ACROSS, DOWN);
      bitmap.close();
      const { data } = pen.getImageData(0, 0, ACROSS, DOWN);
      return Array.from({ length: ACROSS * DOWN }, (_, n) => [...data.subarray(n * 4, n * 4 + 4)].map(c => c / 255));
    } catch { return null; }
  });

  return { seen, behind: async function behind({ slide, layout, master, looks }) {
    const { colours, map } = looks[2][1], layers = [], cells = Array(ACROSS * DOWN).fill(null), said = []; // layers from the bottom up: { css } or { svg }
    let lost = false, defs = 0;
    const paint = (points, what) => {
      for (let n = 0; n < cells.length; n++) {
        const x = (n % ACROSS + .5) * W / ACROSS, y = (Math.floor(n / ACROSS) + .5) * H / DOWN;
        if (points && !inPolygon(points, x, y)) continue;
        const c = typeof what === 'function' ? what(x, y) : what;
        cells[n] = c && over(c, cells[n]);
      }
    };
    const between = (stops, t) => { const b = stops.findIndex(s => s.at >= t); if (b < 1) return stops.at(b).colour; const [p, q] = [stops[b - 1], stops[b]], n = (t - p.at) / (q.at - p.at || 1); return p.colour.map((c, i) => c + (q.colour[i] - c) * n); };
    /** Where a box of w by h goes: its size in pixels, the SVG transform, and its corners on the stage. */
    const spot = (m, w, h, flipped) => { const s = spread(m, w, h, flipped); return { ...s, where: `translate(${r2(s.x)} ${r2(s.y)})${s.turn ? ` rotate(${s.turn})` : ''}${s.fx * s.fy < 0 ? ` scale(${s.fx} ${s.fy})` : ''} translate(${r2(-s.w / 2)} ${r2(-s.h / 2)})`, onStage: ([x, y]) => point(m, x / (s.w || 1) * w, y / (s.h || 1) * h) }; };
    const picture = async (f, s, d = '', cut = s) => { // `cut`: the place of the shape that shows a piece of it
      const box = [[0, 0], [s.w, 0], [s.w, s.h], [0, s.h]], ends = box.map(s.onStage), far = await seen(f.picture), [x, y] = ends[0], [x2, y2] = ends[2], straight = !s.turn && x2 > x && y2 > y, [l, t, r, b] = f.crop || [0, 0, 0, 0];
      const moved = shift(f), tinted = c => { const n = .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; return [...[0, 1, 2].map(i => moved ? clamp((f.two ? n : c[i]) * moved[i][0] + moved[i][1]) : c[i]), c[3] * f.solid]; };
      const cell = (v, n) => Math.min(n - 1, Math.max(0, Math.floor(v * n))), inside = straight ? (px, py) => tinted(far[cell(t + (py - y) / (y2 - y) * (1 - t - b), DOWN) * ACROSS + cell(l + (px - x) / (x2 - x) * (1 - l - r), ACROSS)]) : far && tinted(mean(far));
      paint(cut === s ? ends : [[0, 0], [cut.w, 0], [cut.w, cut.h], [0, cut.h]].map(cut.onStage), far ? inside : f.two && f.solid === 1 ? mean(f.two) : null);
      const [wide, high] = [s.w / (1 - l - r), s.h / (1 - t - b)];
      if (straight && !moved && f.solid === 1 && !d && (!f.crop || x <= 1 && y <= 1 && x2 >= W - 1 && y2 >= H - 1)) return layers.push({ css: `url("${mark(f.picture)}") ${r2(x - l * wide)}px ${r2(y - t * high)}px / ${r2(wide)}px ${r2(high)}px no-repeat` }); // CSS can: the picture stays one file, however many slides use it
      const id = ++defs, type = { jpg: 'jpeg' }[f.picture.split('.').pop().toLowerCase()] || f.picture.split('.').pop().toLowerCase();
      layers.push({ svg: `<clipPath id="c${id}"><path transform="${cut.where}" d="${d || `M0 0H${r2(cut.w)}V${r2(cut.h)}H0Z`}"/></clipPath>${filter(f, `f${id}`)}`
        + `<g clip-path="url(#c${id})"><image transform="${s.where}" href="data:image/${type};base64,${toText(await bytes(f.picture))}" x="${r2(-l * wide)}" y="${r2(-t * high)}" width="${r2(wide)}" height="${r2(high)}" preserveAspectRatio="none"${f.solid < 1 ? ` opacity="${r5(f.solid)}"` : ''}${moved ? ` filter="url(#f${id})"` : ''}/></g>` });
    };
    const drawn = async (node, m, look, group, flipped) => {
      const shape = at(node, 'p:spPr'), x = at(shape, 'a:xfrm'), own = placed(x), s = spot(times(m, own.m), own.w, own.h, flipped !== on(x?.set.flipH));
      if (!x) return;
      if (node.name === 'p:pic') { const f = fill(node, look); if (f?.picture) await picture(f, s); else lost = true; return; }
      const f = at(shape, 'a:grpFill') ? group : shape.kids.some(n => FILL.test(n.name)) ? fill(shape, look) : styled(at(node, 'p:style', 'a:fillRef'), look), pen = stroke(shape, at(node, 'p:style', 'a:lnRef'), look), path = outline(shape, s.w, s.h);
      if (f?.lost) lost = true;
      if (!path) { if (f || pen) lost = true; return; }
      const points = path.points.map(s.onStage), window = on(node.set.useBgFill) && !path.line;
      if (window) { // it shows the background, over what was drawn before
        if (base?.picture) await picture(base, spot(flat, ...size), path.d, s);
        else {
          const [def, use] = ink(base?.stops ? base : { flat: ground }, `g${++defs}`), id = ++defs;
          paint(points, base?.stops ? mean(base.stops.map(n => n.colour)) : ground);
          layers.push({ svg: `${def}<clipPath id="c${id}"><path transform="${s.where}" d="${path.d}"/></clipPath><path clip-path="url(#c${id})" d="M0 0H${W}V${H}H0Z" fill="${use}"/>` });
        }
      } else if (f?.picture) await picture(f, s, path.d);
      const [def, use] = f && !f.picture && !f.lost && !path.line && !window ? ink(f, `g${++defs}`) : ['', 'none'];
      if (use === 'none' && !pen) return;
      if (use !== 'none') paint(points, f.flat || mean(f.stops.map(n => n.colour)));
      layers.push({ svg: def + inked(path, use, pen && { ...pen, wide: pen.wide * k }, s.where) });
    };
    const walk = async (node, m, look, group, flipped = false) => {
      for (const n of node?.kids || []) {
        if (/^mc:/.test(n.name)) { await walk(n, m, look, group, flipped); continue; }
        if (holder(n) || on(at(n.kids.find(i => /^p:nv/.test(i.name)), 'p:cNvPr')?.set.hidden)) continue; // the slide brings the words that belong there
        if (n.name === 'p:grpSp') { const g = at(n, 'p:grpSpPr'), x = at(g, 'a:xfrm'); await walk(n, x ? times(m, placed(x, true).m) : m, look, at(g, 'a:grpFill') ? group : fill(g, look), flipped !== on(x?.set.flipH)); }
        else if (/^p:(sp|pic|cxnSp)$/.test(n.name)) { await drawn(n, m, look, group, flipped); if ([...every(at(n, 'p:txBody'), 'a:t')].some(w => w.words.trim())) said.push([n, m, look]); }
        else if (n.name === 'p:graphicFrame') lost = true;
      }
    };

    // the fill: of the slide, or else of its layout, or else of the master
    const from = [...looks].reverse().find(([part]) => at(part.root, 'p:cSld', 'p:bg')), bg = from && at(from[0].root, 'p:cSld', 'p:bg'), base = bg && (at(bg, 'p:bgPr') ? fill(at(bg, 'p:bgPr'), from[1]) : styled(at(bg, 'p:bgRef'), from[1]) || { flat: colour(at(bg, 'p:bgRef'), from[1]) });
    let ground = [1, 1, 1]; // what PowerPoint shows when nothing is said
    paint(null, ground);
    if (base?.lost) lost = true;
    if (base?.flat) { ground = over(base.flat, ground); paint(null, ground); } else if (base?.stops) {
      const { stops, centre, angle } = base, list = stops.map(s => `${css(s.colour)} ${r2(s.at * 100)}%`).join(', '), a = angle * Math.PI / 180, [dx, dy] = [Math.cos(a), Math.sin(a)], long = Math.abs(dx) * W + Math.abs(dy) * H;
      layers.push({ css: centre ? `radial-gradient(farthest-corner at ${r2(centre[0] * 100)}% ${r2(centre[1] * 100)}%, ${list})` : `linear-gradient(${r2(angle + 90)}deg, ${list})` });
      paint(null, centre ? (x, y) => between(stops, Math.min(1, Math.hypot(x / W - centre[0], y / H - centre[1]) / Math.hypot(...centre.map(c => Math.max(c, 1 - c))))) : (x, y) => between(stops, ((x - W / 2) * dx + (y - H / 2) * dy) / long + .5));
    } else if (base?.tile && !shift(base)) {
      const b = await bytes(base.picture), wide = b[0] === 0x89 ? new DataView(b.buffer, b.byteOffset).getUint32(16) : 0; // shortcut: a tile counts as 96 dots per inch, and only a PNG says its size here
      layers.push({ css: `url("${mark(base.picture)}") 0 0${wide ? ` / ${r2(wide * 9525 * k)}px auto` : ''}` });
      const far = await seen(base.picture);
      paint(null, far && mean(far));
    } else if (base?.picture) await picture(base, spot(flat, ...size));

    // what the template draws on it
    const hides = part => off(part.root?.set.showMasterSp);
    if (!hides(slide) && !hides(layout)) await walk(at(master.root, 'p:cSld', 'p:spTree'), flat, looks[0][1]);
    if (!hides(slide)) await walk(at(layout.root, 'p:cSld', 'p:spTree'), flat, looks[1][1]);

    // the colours for the counter and for what is added later
    const near = cells.filter(Boolean), reads = c => { const all = near.map(n => contrast(c, n)).sort((a, b) => a - b); return all.length ? all[Math.floor(all.length / 12)] : 21; }, black = [.07, .07, .06], white = [1, 1, 1], best = [black, white].sort((a, b) => reads(b) - reads(a))[0];
    const plain = (colours[map.tx1] || black).slice(0, 3), fg = reads(plain) >= 4.5 ? plain : best, mixed = (a, b, n) => a.map((c, i) => c + (b[i] - c) * n), middle = near.length ? mean(near).slice(0, 3) : light(fg) > .3 ? black : white;
    const readable = c => contrast(c, middle) >= 4.5, accent = [1, 2, 3, 4, 5, 6].map(n => colours[`accent${n}`]?.slice(0, 3)).find(c => c && readable(c)) || fg, muted = [.2, .1].map(n => mixed(fg, middle, n)).find(readable) || fg;

    // neighbouring drawings share one SVG
    const out = [], frame = room[0] > 1 || room[1] > 1; // a slide of another shape than the stage has bars beside it
    for (const l of layers) if (l.svg && out.at(-1)?.svg) out.at(-1).svg += l.svg; else out.push({ ...l });
    const urls = out.map(l => l.css || `url("${draw(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${frame ? `<clipPath id="room"><path d="M${r2(room[0])} ${r2(room[1])}H${r2(room[2])}V${r2(room[3])}H${r2(room[0])}Z"/></clipPath><g clip-path="url(#room)">${l.svg}</g>` : l.svg}</svg>`)}") 0 0 / 100% 100% no-repeat`).reverse();
    return {
      said, lost, css: [...urls, css(ground)].join(', ').replace(/, (#\w+)$/, urls.length ? ' $1' : '$1'),
      vars: `--bg: ${css(middle)}; --fg: ${css(fg)}; --muted: ${css(muted)}; --accent: ${css(accent)}; --accent-fill: ${css(accent)}; --accent-2: ${css(accent)}; --on-accent: ${css([black, white].sort((a, b) => contrast(b, accent) - contrast(a, accent))[0])}; --bg-2: ${css(mixed(middle, fg, .07))}; --panel: ${css(mixed(middle, fg, .04))}; --line: ${css(mixed(middle, fg, .2))}; --panel-line: ${css(mixed(middle, fg, .2))};`,
    };
  } };
}
