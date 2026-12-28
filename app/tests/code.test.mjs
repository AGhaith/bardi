// node code.test.mjs: every module of the drawing outside the eyes and the logo matches the QR code it was made from
import assert from 'node:assert/strict';
import { code } from '../ui/code.js';
import qrcode from '../ui/qrcode.js';
const text = 'HTTPS://BARDI-SHARE.BARDI-BACKUP.WORKERS.DEV/K7QM2XR9TB', svg = code(text), qr = qrcode(0, 'Q');
qr.addData(text, 'Alphanumeric');
qr.make();
const n = qr.getModuleCount(), drawn = new Set();
for (const [, x, y, w] of svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)"/g)) for (let k = 0; k < Math.round(+w + .08); k++) drawn.add(`${Math.round(x - .04) + k},${Math.round(y - .04)}`);
let lost = 0;
for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
  if ((x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7)) continue;
  if (Math.hypot(x + .5 - n / 2, y + .5 - n / 2) <= 4.6) { lost++; continue; }
  assert.equal(drawn.has(`${x},${y}`), qr.isDark(y, x), `${x},${y}`);
}
assert.ok(lost / n ** 2 < .1, 'the logo hides less than a tenth');
assert.equal(code(text), svg);
console.log('code ok');
