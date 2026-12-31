// Draws app/icons/masks from app/icons/source: red is the share of the background, green of the text, blue of the accent; what is left is black
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const W = fileURLToPath(new URL('..', import.meta.url));
const TO = { '#fdfcf9': [1, 0, 0], '#2b241a': [0, 1, 0], '#c9964a': [0, 0, 1], '#b98f4c': [.15, 0, .85], '#d3b27a': [.4, 0, .6], '#e8d5aa': [.65, 0, .35], '#8f6a33': [0, 0, .65] };
const b = await chromium.launch(), p = await b.newPage();
for (const [n, f] of [[512, 'deck'], [32, 'deck-32'], [16, 'deck-16']]) {
  const svg = readFileSync(`${W}source/${f}.svg`, 'utf8').replace(/#[0-9a-f]{6}/g, c => { if (!TO[c]) throw c; return '#' + TO[c].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join(''); });
  await p.setViewportSize({ width: n, height: n }); await p.setContent(`<body style="margin:0">${svg.replace('<svg ', `<svg style="display:block" width="${n}" height="${n}" `)}`);
  writeFileSync(`${W}masks/${n}.png`, await p.screenshot({ omitBackground: true }));
}
await b.close();
