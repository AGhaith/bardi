// The round code for a shared deck. Underneath it is an ordinary QR code, so any phone can read it. The rings outside are decoration.
import qrcode from './qrcode.js';

const INK = '#1e1e1b', PAPER = '#e8d5aa', HOLE = 6; // the logo covers this many modules from the middle; level H can lose far more
const MARK = 'M316 272H580A104 104 0 0 1 681.6 353.6H316ZM316 371.6H424V453.2H316ZM582 371.6H683.9A104 104 0 0 1 649.7 453.2H582ZM316 471.2H630.8A145 145 0 0 1 714.5 552.8H316ZM316 570.8H424V652.4H316ZM616 570.8H720.4A145 145 0 0 1 717.7 652.4H616ZM316 670.4H710.4A145 145 0 0 1 580 752H316Z';
const f = v => +v.toFixed(3);

/** An SVG of the code. `text` may only hold what a QR code can store compactly: capitals, digits and $%*+-./: */
export function code(text) {
  const qr = qrcode(0, 'H');
  qr.addData(text, 'Alphanumeric');
  qr.make();
  const n = qr.getModuleCount(), c = n / 2, R = c * Math.SQRT2 + .6, edge = R + 1.7;
  const eye = (x, y) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
  const dark = (x, y) => x < n && !eye(x, y) && Math.hypot(x + .5 - c, y + .5 - c) > HOLE && qr.isDark(y, x);
  let bars = '', rings = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let w = 0;
    while (dark(x + w, y)) w++;
    if (w) bars += `<rect x="${f(x + .04)}" y="${f(y + .13)}" width="${f(w - .08)}" height=".74" rx=".37"/>`;
    x += w;
  }
  // the same address always gets the same rings
  let seed = 7;
  for (const ch of text) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619) >>> 0;
  const next = () => { seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9 >>> 0; return ((seed ^ (seed >>> 13)) >>> 0) / 2 ** 32; };
  const step = Math.PI / 180, at = (a, r) => `${f(c + Math.cos(a) * r)} ${f(c + Math.sin(a) * r)}`;
  for (let r = c + 1.9; r <= R - .4; r += 1.55) {
    const clear = a => Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) * r > c + 1.5; // readers need an empty edge around the square
    let a = next() * 6;
    const end = a + 2 * Math.PI;
    while (a < end) {
      const length = (6 + next() * 34) * step;
      let b = a;
      while (b < a + length && b < end - 3 * step && clear(b)) b += step;
      if (b - a > 2.5 * step) rings += `M${at(a, r)}A${f(r)} ${f(r)} 0 0 1 ${at(b, r)}`;
      a = Math.max(b, a + step) + (3.2 + next() * 3) * step;
    }
  }
  const eyes = [[3.5, 3.5], [n - 3.5, 3.5], [3.5, n - 3.5]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="none" stroke="${INK}" stroke-width="1"/><circle cx="${x}" cy="${y}" r="1.55"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(c - edge)} ${f(c - edge)} ${f(2 * edge)} ${f(2 * edge)}"><circle cx="${c}" cy="${c}" r="${f(edge)}" fill="${PAPER}"/><g fill="${INK}" stroke="none">${bars}${eyes}<path d="${rings}" fill="none" stroke="${INK}" stroke-width=".82" stroke-linecap="round"/><path transform="translate(${c} ${c}) scale(${f(HOLE * 1.42 / 480)}) translate(-520 -512)" d="${MARK}"/></g></svg>`;
}
