// Marking what is wrong in a report: the real screen of the service around a small deck, in a browser.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { marksPage, reportPage } from '../service/report.js';

const DECK = '<!doctype html><style>body{margin:0}.stage{position:fixed;inset:0}.slide{position:absolute;inset:0}h1{margin:40px}</style><div class="stage"><section class="slide is-active"><h1>Short</h1></section></div>';
const server = createServer((ask, answer) => {
  const body = { '/decks/report': reportPage({ id: 'decks', title: 'Test', service: '', nonce: 'n' }), '/decks/marks': marksPage('decks'), '/decks/deck': DECK }[ask.url];
  answer.writeHead(body ? 200 : 404, { 'Content-Type': 'text/html', 'Access-Control-Allow-Origin': '*' }).end(body); // the frame has no origin of its own, like the real one
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { if (window === top) addEventListener('message', e => { if (e.data?.marks) window.got = e.data; }); });
  await page.goto(`http://127.0.0.1:${server.address().port}/decks/report`);
  await page.locator('#stage.here').waitFor();
  const stage = await page.locator('#stage').boundingBox(), x = part => stage.x + stage.width * part, y = part => stage.y + stage.height * part;
  const marks = async count => { await page.waitForFunction(n => got.marks.length === n, count, { timeout: 5000 }); await page.waitForTimeout(60); return page.evaluate(() => got.marks); };
  const drag = async (a, b, c, d) => { await page.mouse.move(x(a), y(b)); await page.mouse.down(); await page.mouse.move(x((a + c) / 2), y((b + d) / 2)); await page.mouse.move(x(c), y(d)); await page.mouse.up(); };
  const like = ([m], want) => { for (const [k, v] of Object.entries(want)) assert.ok(Math.abs(m[k] - v) < .01, `${k} is ${m[k]}, not ${v}`); };

  await page.mouse.click(x(.08), y(.1));
  assert.ok((await marks(1))[0].w < .2, 'a line is marked as wide as its words');
  await page.keyboard.press('Backspace');
  await marks(0);
  await drag(.4, .4, .7, .7);
  like(await marks(1), { x: .4, y: .4, w: .3, h: .3 });
  await drag(.55, .55, .45, .45);
  like(await marks(1), { x: .3, y: .3, w: .3, h: .3 });
  await drag(.6, .6, .8, .7);
  like(await marks(1), { x: .3, y: .3, w: .5, h: .4 });
  await drag(.5, .5, 1.5, 1.5);
  like(await marks(1), { x: .5, y: .6, w: .5, h: .4 }); // it stays on the slide
  await page.locator('#undo').click();
  await page.waitForTimeout(60);
  like(await marks(1), { x: .3, y: .3, w: .5, h: .4 });
  await page.mouse.click(x(.5), y(.5));
  await marks(1); // a click on a mark chooses it, and does not remove it
  await page.keyboard.press('Delete');
  await marks(0);
  await page.locator('#undo').click();
  await marks(1);
  await page.mouse.move(x(.5), y(.5));
  await page.mouse.click(x(.3) + 39, y(.3) - 20); // the cross beside its number
  await marks(0);
  for (let k = 0; k < 9; k++) await drag(.05 + k % 5 * .19, k < 5 ? .1 : .6, .13 + k % 5 * .19, k < 5 ? .2 : .7);
  await marks(8);
  await page.getByText('Eight marks is the most').waitFor();
  await page.locator('#next').click();
  await page.locator('#marks li').nth(7).waitFor();
  assert.deepEqual(errors, []);
  console.log('marks ok');
} finally {
  await browser.close();
  server.close();
}
