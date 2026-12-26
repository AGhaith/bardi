// Slide overflow check for CI. The project itself stays dependency-free:
// Playwright is installed only by the workflow that runs this script.
// For every deck, each slide must fit its frame: no content taller than
// the slide, no code panel cut off, and no content wider than the slide
// (absolutely-positioned decoration that starts off-screen is ignored).
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const decks = readdirSync(join(root, 'decks'))
  .filter((name) => name.endsWith('.html'))
  .sort();

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
let failures = 0;

for (const deck of decks) {
  await page.goto(pathToFileURL(join(root, 'decks', deck)).href);
  const out = await page.evaluate(async () => {
    const slides = document.querySelectorAll('.stage > .slide');
    const results = [];
    for (let i = 0; i < slides.length; i++) {
      show(i);
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const slide = slides[i];
      const frame = slide.getBoundingClientRect();
      let cut = 0;
      slide.querySelectorAll('pre').forEach((pre) => {
        if (pre.scrollWidth > pre.clientWidth + 1) cut++;
      });
      let wide = 0;
      slide.querySelectorAll('*').forEach((el) => {
        const style = getComputedStyle(el);
        if (style.position === 'absolute' || style.position === 'fixed') return;
        const rect = el.getBoundingClientRect();
        if (rect.width && rect.left >= frame.left - 1 && rect.right > frame.right + 1) wide++;
      });
      results.push({
        i,
        over: slide.scrollHeight - slide.clientHeight,
        cut,
        wide,
      });
    }
    return results;
  });
  const bad = out.filter((r) => r.over > 0 || r.cut > 0 || r.wide > 0);
  if (bad.length) {
    failures += bad.length;
    console.error(deck + ': overflowing slides ' + JSON.stringify(bad));
  } else {
    console.log(deck + ': ' + out.length + ' slides ok');
  }
}

await browser.close();
if (failures) {
  console.error(failures + ' slide(s) overflow their frame');
  process.exit(1);
}
