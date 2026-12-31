// The editor's behaviour, on a copy of the project in a temporary folder. Needs Playwright, like check-slides.mjs.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const copy = mkdtempSync(join(tmpdir(), 'bardi-editor-'));
for (const name of ['engine', 'decks', 'index.html', 'serve.py']) cpSync(join(root, name), join(copy, name), { recursive: true });

// serve.py without its fixed port and without opening a browser
const server = spawn('python3', ['-c', `
import http.server, serve
serve.Handler.log_message = lambda *a: None
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), serve.Handler)
serve.HOSTS.add(f'127.0.0.1:{server.server_port}')
print(server.server_port, flush=True)
server.serve_forever()`], { cwd: copy, stdio: ['ignore', 'pipe', 'inherit'] });
const port = await new Promise((resolve, reject) => {
  server.stdout.once('data', d => resolve(Number(d)));
  server.once('exit', () => reject(new Error('serve.py did not start')));
});
const deck = `http://127.0.0.1:${port}/decks/welcome.html`;
const file = async () => (await fetch(deck)).text();

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(deck + '#5');
  await page.locator('.kit-strip .kit-tile').first().waitFor();

  const slide = () => page.evaluate(() => [...document.querySelectorAll('.stage > .slide')].findIndex(s => s.classList.contains('is-active')) + 1);
  const title = page.locator('.stage > .slide.is-active :is(h1, h2)[data-kit]').first();
  const moved = () => title.evaluate(el => el.style.translate);
  const box = await title.boundingBox(), x = box.x + 30, y = box.y + box.height / 2;
  const drag = async (dx, dy) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    await page.mouse.up();
  };

  await drag(2, 1);
  assert.equal(await moved(), '', 'a click with an unsteady hand moves nothing');
  await drag(60, 40);
  const there = await moved();
  assert.notEqual(there, '', 'a drag moves the item');

  await page.keyboard.press('Escape');
  await page.keyboard.press('End');
  assert.notEqual(await slide(), 5);
  await page.keyboard.press('Control+z');
  assert.equal(await slide(), 5, 'undo shows the slide it changed');
  assert.equal(await moved(), '');
  await page.keyboard.press('End');
  await page.keyboard.press('Control+Shift+z');
  assert.equal(await slide(), 5, 'redo shows the slide it changed');
  assert.equal(await moved(), there);

  const saved = async words => {
    for (let n = 0; n < 40; n++) {
      if ((await file()).includes(words)) return true;
      await new Promise(resolve => setTimeout(resolve, 200));
    }
  };
  await page.locator('.kit-notes textarea').click();
  await page.keyboard.type('remember the numbers');
  assert.ok(await saved('remember the numbers'), 'a note is saved while it is being typed');
  await page.keyboard.type(' twice');
  assert.match(await page.locator('.kit-notes textarea').inputValue(), /remember the numbers twice$/, 'the caret stays in the notes');
  await page.keyboard.press('Escape');
  assert.ok(await saved('numbers twice'));

  await title.dblclick();
  await page.keyboard.press('End');
  await page.keyboard.type(' again');
  assert.ok(await saved(' again</h'), 'words are saved while they are being typed');
  await page.keyboard.type(' and on');
  assert.match(await title.innerText(), / again and on$/, 'typing goes on after a save');
  await page.keyboard.press('Escape');
  assert.ok(await saved(' again and on</h'));

  const key = process.platform === 'darwin' ? 'Meta' : 'Control', boxes = page.locator('.stage > .slide.is-active .kit-text');
  await title.click();
  await page.keyboard.press(key + '+c');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press(key + '+v');
  assert.match(await boxes.last().innerText(), / again and on$/, 'text can be copied to another slide');
  await page.keyboard.press(key + '+x');
  assert.equal(await boxes.count(), 0, 'cut takes it away');
  await page.evaluate(() => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', 'Pasted <img src=x>');
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  });
  assert.equal(await boxes.last().innerHTML(), 'Pasted &lt;img src=x&gt;', 'words from elsewhere never become markup');
  assert.ok(await saved('Pasted &lt;img'));
  assert.ok(await boxes.last().evaluate(e => { const was = e.textContent; e.textContent = 'https://example.org/' + 'x'.repeat(400); const fits = e.scrollWidth <= e.clientWidth; e.textContent = was; return fits; }), 'a long web address stays in its box');

  assert.doesNotMatch(await file(), /contenteditable|kit-sel|data-kit=/, 'nothing of the editor is in the file');
  await page.keyboard.press('p');
  await page.waitForFunction(() => document.fullscreenElement);
  const black = () => page.locator('.kit-fx[data-tool="black"]').count();
  await page.keyboard.press('b');
  await page.locator('.kit-fx').waitFor();
  assert.equal(await black(), 1, 'B makes the screen black');
  await page.keyboard.press('ArrowRight');
  assert.equal(await black(), 0, 'the next slide brings the deck back');

  // the pen takes back one stroke at a time
  const ink = () => page.evaluate(() => { const c = document.querySelector('.kit-fx'); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data.reduce((n, v, k) => n + (k % 4 === 3 && v > 0), 0); });
  const draw = async y => { await page.mouse.move(300, y); await page.mouse.down(); await page.mouse.move(700, y, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(100); };
  await page.keyboard.press('i');
  await page.locator('.kit-fx[data-tool="pen"]').waitFor();
  await draw(300);
  const first = await ink();
  await draw(400);
  assert.ok(first > 0 && await ink() > first, 'the pen draws');
  for (const left of [first, 0, 0]) { await page.keyboard.press(key + '+z'); await page.waitForTimeout(100); assert.equal(await ink(), left, 'one stroke is taken back'); }

  // a side handle moves its own side only, wherever the text starts
  await page.emulateMedia({ reducedMotion: 'reduce' }); // a title that is still arriving changes its width
  for (const [n, dir, side] of [[1, 'ltr', 'e'], [2, 'rtl', 'e'], [3, 'rtl', 'w']]) {
    await page.goto(`http://127.0.0.1:${port}/decks/blocks.html?${n}#2`);
    await page.locator('.kit-strip .kit-tile').first().waitFor();
    await page.evaluate(d => document.documentElement.setAttribute('dir', d), dir);
    await page.waitForTimeout(400); // the stage finds its size
    await title.click();
    const handle = await page.locator(`.kit-box [data-h="${side}"]`).boundingBox(), before = await title.boundingBox(), by = side === 'e' ? 50 : -50;
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(handle.x + handle.width / 2 + by, handle.y + handle.height / 2, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(100);
    const after = await title.boundingBox(), left = after.x - before.x, right = left + after.width - before.width;
    assert.ok(Math.abs(left - (side === 'w' ? by : 0)) < 2 && Math.abs(right - (side === 'e' ? by : 0)) < 2, `${dir}, handle ${side}: left ${left}, right ${right}`);
    await page.keyboard.press(key + '+z');
  }

  await page.goto(`http://127.0.0.1:${port}/decks/blocks.html?n#11`);
  await page.locator('.kit-strip .kit-tile').first().waitFor();
  // every press on the slide sets this class. Restyling all thumbnails with it cost a frame in a deck of 40 slides
  assert.notEqual(await page.locator('.kit-thumb .kit-stage > *').first().evaluate(el => {
    document.body.classList.add('kit-dragging');
    const cursor = getComputedStyle(el).cursor;
    document.body.classList.remove('kit-dragging');
    return cursor;
  }), 'grabbing', 'a press leaves the thumbnails alone');
  const count = await page.locator('.stage > .slide').count();
  await page.keyboard.press('Home');
  await page.keyboard.press('n');
  await page.locator('.stage > .slide h2[contenteditable]').waitFor();
  await page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+z`);
  assert.equal(await page.locator('.stage > .slide').count(), count, 'undo takes a slide back that was just added');
  assert.equal(await slide(), 1, 'and shows the one it came after');
  const texts = await boxes.count();
  await page.keyboard.press('t');
  await boxes.nth(texts).waitFor();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Escape');
  assert.equal(await boxes.count(), texts, 'a text box without words goes');
  await page.keyboard.press('End');
  await page.keyboard.press('n');
  await page.keyboard.type('Next year');
  assert.equal(await page.locator('.stage > .slide').count(), count + 1, 'N adds one slide, and is a letter while typing');
  assert.equal(await page.locator('.stage > .slide').last().locator('h2').innerText(), 'Next year', 'typing replaces its heading');
  await page.waitForFunction(n => { const now = document.querySelector('.kit-strip .is-current'), t = now?.getBoundingClientRect(), s = document.querySelector('.kit-strip').getBoundingClientRect(); return document.querySelectorAll('.kit-strip .kit-tile').length === n && t.width && t.left >= s.left && t.right <= s.right + 1; }, count + 1).catch(() => assert.fail('its thumbnail is in view'));
  await page.locator('.kit-strip .kit-tile').nth(1).getByRole('button', { name: 'Duplicate slide' }).click();
  const labels = await page.evaluate(() => [...document.querySelectorAll('.stage > .slide')].map(s => s.getAttribute('aria-label')));
  assert.ok(labels.every((l, k) => l.startsWith(`Slide ${k + 1}: `)), 'the slide numbers a screen reader says follow the order');

  await page.goto(`http://127.0.0.1:${port}/decks/blocks.html?bars#11`);
  await page.waitForTimeout(400); // the stage finds its size
  assert.equal(await page.locator('.stage > .slide').count(), count + 2, 'the duplicate made just before leaving is kept');
  const chart = page.locator('.stage > .slide.is-active .bars').first(), style = (el, name) => el.evaluate((e, n) => e.style.getPropertyValue(n).trim(), name);
  await chart.locator('b').nth(2).dblclick();
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => String(getSelection())), '', 'no words stay highlighted after typing');
  await chart.locator('b').nth(2).dblclick();
  await page.keyboard.type('6,000 m');
  assert.equal(await style(chart.locator('li').nth(2), '--v'), '6000', 'a typed number moves its bar');
  assert.equal(await style(chart, '--max'), '6000', 'and the longest bar sets the scale');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Delete');
  assert.equal(await chart.locator('li').count(), 3, 'a deleted bar leaves no gap');
  assert.equal(await style(chart, '--max'), '3.03', 'and the next longest sets the scale');

  await title.click();
  await page.locator('[data-color="accent"]').click();
  assert.equal(await title.evaluate(e => e.style.color), 'var(--accent)', 'text takes a colour of the deck');
  await page.keyboard.press('Control+b');
  assert.equal(await title.evaluate(e => e.style.fontWeight), '400');
  await page.keyboard.press('Control+b');
  assert.equal(await title.evaluate(e => e.style.fontWeight), '', 'bold again is its own weight again');

  await page.goto(`http://127.0.0.1:${port}/decks/blocks.html?steps#2`);
  await page.waitForTimeout(400); // the stage finds its size
  const steps = page.locator('.stage > .slide.is-active .steps').first(), columns = () => steps.evaluate(e => getComputedStyle(e).gridTemplateColumns.split(' ').length);
  assert.equal(await columns(), 3);
  await steps.locator('h3').nth(1).click({ modifiers: ['Alt'] });
  await page.keyboard.press('Delete');
  assert.equal(await columns(), 2, 'two steps share the width');

  await page.goto(`http://127.0.0.1:${port}/decks/blocks.html?keys#2`);
  await page.waitForTimeout(400);
  const chosen = page.locator('.stage .kit-sel');
  await page.keyboard.press('Tab');
  assert.equal(await chosen.evaluate(e => e.localName), 'h2', 'Tab selects without a mouse');
  await page.keyboard.press('Enter');
  await page.keyboard.type('!');
  await page.keyboard.press('Escape');
  assert.match(await chosen.innerText(), /!$/, 'Enter types at the end');
  await page.keyboard.press('F6');
  await page.keyboard.press('Enter');
  assert.equal(await chosen.evaluate(e => e.style.fontWeight), '400', 'Enter presses the focused button');
  assert.match(page.url(), /#2$/, 'and does not turn the slide');
  await page.keyboard.press('F6');
  for (let i = 0; i < 40 && await chosen.count(); i++) await page.keyboard.press('Tab');
  assert.equal(await chosen.count(), 0, 'and Tab leaves the slide after the last one');

  // typed, and loaded again before the save finished
  const sends = [];
  page.on('response', r => { if (r.request().method() === 'PUT') sends.push(r.status()); });
  page.on('requestfailed', r => { if (r.method() === 'PUT') sends.push(r.failure()?.errorText); });
  for (const wait of [0, 60]) {
    const word = `Quick${wait}`, first = page.locator('.stage > .slide.is-active h2').first();
    await first.dblclick();
    await page.keyboard.press('End');
    await page.keyboard.type(word);
    await page.waitForTimeout(wait);
    await page.reload({ waitUntil: 'commit' });
    await page.locator('.stage > .slide.is-active h2', { hasText: word }).waitFor(); // the last edit is on the page
    // seen missing twice on GitHub, never here: say whether it was late or lost, and what was sent
    const since = Date.now(), filed = async () => (await (await fetch(page.url().split(/[?#]/)[0])).text()).includes(word);
    let there = await filed();
    while (!there && Date.now() - since < 8000) { await page.waitForTimeout(100); there = await filed(); }
    if (Date.now() - since > 1600) console.log(`${word}: ${there ? 'in the file after' : 'not in the file after'} ${Date.now() - since} ms. Saves: ${sends.join(', ') || 'none'}`);
    assert.ok(there, `and in the file: ${await page.locator('.kit-status').innerText()}`);
    await page.locator('.kit-status[data-state="saved"]').waitFor();
  }

  // a save that did not get through is sent again without another edit
  {
    const saves = '**/decks/blocks.html*', heading = page.locator('.stage > .slide.is-active h2').first();
    let lost = 0;
    await page.route(saves, route => route.request().method() === 'PUT' && !lost++ ? route.abort() : route.continue());
    await heading.dblclick();
    await page.keyboard.press('End');
    await page.keyboard.type('Again');
    await page.keyboard.press('Escape');
    await page.locator('.kit-status[data-state="error"]').waitFor();
    await page.locator('.kit-status[data-state="saved"]').waitFor();
    assert.ok((await (await fetch(page.url().split(/[?#]/)[0])).text()).includes('Again'), 'a lost save is sent again');
    await page.unroute(saves);
  }

  // typed while an earlier save is still under way, and loaded again: the file is newer, but it is this tab's own
  {
    const saves = '**/decks/blocks.html*', sent = [], heading = page.locator('.stage > .slide.is-active h2').first();
    await page.route(saves, async route => {
      const q = route.request();
      if (q.method() !== 'PUT') return route.continue();
      sent.push(q);
      if (sent.length > 1) return route.abort(); // the page is gone by then
      await fetch(q.url(), { method: 'PUT', headers: { 'If-Match': q.headers()['if-match'], 'Content-Type': 'text/html' }, body: q.postData() }); // saved, and no answer
    });
    for (const word of ['Early', 'Later']) {
      await heading.dblclick();
      await page.keyboard.press('End');
      await page.keyboard.type(word);
      if (word === 'Later') break;
      await page.keyboard.press('Escape');
      for (let i = 0; i < 50 && !(await (await fetch(page.url().split(/[?#]/)[0])).text()).includes('Early'); i++) await page.waitForTimeout(100);
    }
    await page.reload({ waitUntil: 'commit' });
    await page.unroute(saves);
    await page.waitForTimeout(2000);
    assert.match(await heading.innerText(), /EarlyLater/, 'the edit typed during a save stays on the page');
    assert.match(await (await fetch(page.url().split(/[?#]/)[0])).text(), /EarlyLater/, 'and reaches the file');
  }

  // lines typed or pasted into a text are line breaks: on the slide, in the file, and also while it is still typed
  await page.goto(`http://127.0.0.1:${port}/decks/lock.html#3`);
  await page.locator('.kit-side').waitFor({ state: 'attached' });
  if (!await page.evaluate(() => document.body.classList.contains('kit-edit'))) await page.keyboard.press('e');
  const lines = page.locator('.stage > .slide.is-active h2').first(), tall = () => lines.evaluate(e => e.offsetHeight);
  await lines.dblclick();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('one');
  await page.keyboard.press('Enter');
  await page.keyboard.type('two');
  const two = await tall();
  await page.keyboard.press('Control+s');
  await page.waitForFunction(async () => (await (await fetch(location.pathname, { cache: 'no-store' })).text()).includes('>one<br>two<')); // saved while it is typed
  await page.keyboard.press('Escape');
  assert.equal(await tall(), two, 'the second line stays');
  assert.equal(await lines.innerHTML(), 'one<br>two');
  await lines.dblclick();
  await lines.evaluate(e => { e.innerHTML = 'one<div>two</div><div><br></div><div>three</div>'; }); // what WebKit makes of pasted lines
  await page.keyboard.press('Escape');
  assert.equal(await lines.innerHTML(), 'one<br>two<br><br>three');
  const as = await lines.evaluate(e => { e.innerHTML = 'one\n      line'; return e.innerHTML; });
  await lines.dblclick();
  assert.equal(await lines.innerText(), 'one line', 'spacing in the file does not show while typing');
  await page.keyboard.press('Escape');
  assert.equal(await lines.innerHTML(), as, 'and a text that was not changed stays as the author wrote it');

  // undo puts back the one slide that changed, in its place, and leaves every other slide as it is
  await page.goto(`http://127.0.0.1:${port}/decks/dot.html#3`);
  await page.locator('.kit-side').waitFor({ state: 'attached' });
  if (!await page.evaluate(() => document.body.classList.contains('kit-edit'))) await page.keyboard.press('e');
  const all = () => page.evaluate(() => [...document.querySelectorAll('.stage > .slide')].map(s => s.textContent));
  const text = await all();
  await page.evaluate(() => { window.kept = [...document.querySelectorAll('.stage > .slide')]; });
  await page.locator('.kit-strip .kit-tile').nth(2).getByRole('button', { name: 'Delete slide' }).click();
  assert.equal((await all()).length, text.length - 1);
  await page.waitForTimeout(700);
  await page.evaluate(() => { window.seen = []; (function look() { seen.push(+getComputedStyle(document.querySelector('.stage > .slide.is-active')).opacity); requestAnimationFrame(look); })(); });
  await page.keyboard.press('Control+z');
  assert.deepEqual(await all(), text, 'the slide is back in its place');
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => Math.min(...seen)), 1, 'a new version of the slide on screen does not fade in from nothing');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.stage > .slide')].map((s, k) => s === kept[k])), text.map((_, k) => k !== 2), 'only that slide is new');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.stage > .slide')].map(s => s.getAttribute('aria-label').match(/\d+/)[0])), text.map((_, k) => String(k + 1)));

  // all slides: a drawing keeps its size, the icon rules stop at the buttons
  await page.goto(`http://127.0.0.1:${port}/decks/dot.html?all#3`);
  await page.waitForSelector('.kit-side [data-act="slides"]', { state: 'attached' });
  await page.evaluate(() => document.querySelector('.kit-side [data-act="slides"]').click());
  await page.waitForSelector('.kit-overview .kit-tile:nth-child(3) svg.art', { state: 'attached' });
  const art = await page.evaluate(() => getComputedStyle(document.querySelector('.kit-overview .kit-tile:nth-child(3) svg.art')).width);
  assert.ok(parseFloat(art) > 1900, `the drawing in "All slides" is ${art} wide`);
  const words = q => page.evaluate(q => { const c = getComputedStyle(document.querySelector(q)); return [c.fontSize, c.fontFamily, c.color]; }, q);
  assert.deepEqual(await words('.kit-overview .kit-tile:nth-child(3) svg.art'), await words('.stage > .slide:nth-of-type(3) svg.art'), 'the slides keep their own letters and colour there');

  // a look that is picked wins over the colours a deck brings along, and the first dot gives those back
  const copyOf = readFileSync(join(copy, 'decks/blocks.html'), 'utf8');
  writeFileSync(join(copy, 'decks/own.html'), copyOf.replace('</head>', '<style>:root { --bg: #2e2a27; --accent: #f39a6b; } [data-theme="light"] { --bg: #dcd8d0; --accent: #943510; }</style></head>'));
  await page.goto(`http://127.0.0.1:${port}/decks/own.html`);
  const dots = page.locator('[data-look-name]'), ground = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
  const own = await ground();
  assert.match(own, /#2e2a27|#dcd8d0/);
  assert.equal(await dots.first().getAttribute('aria-label'), 'This mirage’s own colours');
  await dots.nth(2).click();
  assert.match(await ground(), /#0b2a5b|#edf3fb/, 'the picked look shows');
  await dots.first().click();
  assert.equal(await ground(), own);

  // the slide counter can be hidden: the deck's file keeps that, undo brings it back, and it stays with the look
  const counting = page.getByRole('switch', { name: 'Slide counter' }), rootTag = () => /<html[^>]*>/.exec(readFileSync(join(copy, 'decks/own.html'), 'utf8'))[0];
  await dots.nth(2).click();
  await counting.click();
  await page.evaluate(() => window.settle());
  assert.match(rootTag(), /data-look="blueprint[\w-]*" data-uncounted>/);
  await page.reload();
  assert.equal(await counting.getAttribute('aria-checked'), 'false');
  assert.notEqual(await page.evaluate(() => getComputedStyle(document.querySelector('.counter')).clipPath), 'none');
  await counting.click();
  await page.keyboard.press('ControlOrMeta+z');
  assert.equal(await counting.getAttribute('aria-checked'), 'false', 'undo');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await dots.first().click();
  await page.evaluate(() => window.settle());
  assert.doesNotMatch(rootTag(), /data-(uncounted|look="blueprint)/);

  // a hidden slide stays in the file and the editor; the talk, its counter and the presenter window go past it
  await page.goto(`http://127.0.0.1:${port}/decks/own.html#1`);
  await page.waitForSelector('.kit-strip .kit-tile:nth-child(3)');
  const total = await page.locator('.kit-strip .kit-tile').count(), hide = n => page.locator(`.kit-strip .kit-tile:nth-child(${n}) [data-ov="skip"]`), corner = () => page.evaluate(() => document.querySelector('.counter').textContent.replace(/\s/g, ''));
  await hide(2).click();
  await hide(total).click();
  await page.evaluate(() => window.settle());
  assert.equal(readFileSync(join(copy, 'decks/own.html'), 'utf8').match(/<section[^>]* data-skip=?/g).length, 2);
  assert.equal(await corner(), `01/${String(total).padStart(2, '0')}`, 'the editor counts them all');
  const [hall] = await Promise.all([page.waitForEvent('popup'), page.keyboard.press('s')]);
  await hall.waitForFunction(n => document.querySelector('.pv-count span')?.textContent === String(n), total - 2);
  await hall.keyboard.press('ArrowRight');
  await page.waitForFunction(() => location.hash === '#3');
  assert.equal(await hall.evaluate(() => document.querySelector('.pv-count b').textContent), '2');
  await hall.keyboard.press('End');
  await page.waitForFunction(n => location.hash === '#' + n, total - 1);
  assert.equal(await hall.evaluate(() => document.querySelector('.pv-end').hidden), false);
  await hall.close();
  await page.evaluate(() => { document.body.classList.remove('kit-edit'); countSlides(); });
  assert.equal(await corner(), `${String(total - 2).padStart(2, '0')}/${String(total - 2).padStart(2, '0')}`, 'the talk counts what is shown');
  // what the app gives to the store
  const given = await page.evaluate(async ([code, html]) => (await import(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })))).forOthers(html), [readFileSync(join(root, 'app/ui/bundle.js'), 'utf8'), readFileSync(join(copy, 'decks/own.html'), 'utf8')]);
  assert.equal(given.slides, total, 'the store gets the hidden slides too');
  assert.equal(given.html.match(/<section[^>]* data-skip/g).length, 2, 'still hidden');
  assert.doesNotMatch(given.html, /class="notes"/);
  await page.evaluate(() => { document.body.classList.add('kit-edit'); show(0); });
  await hide(2).click();
  await hide(total).click();
  await page.evaluate(() => window.settle());
  assert.doesNotMatch(readFileSync(join(copy, 'decks/own.html'), 'utf8'), /data-skip/, 'and back again');

  // a changed slide gets a new thumbnail; the ones behind it stay where they are
  await page.goto(`http://127.0.0.1:${port}/decks/own.html#1`);
  await page.waitForSelector('.kit-strip .kit-tile:nth-child(3)');
  await page.evaluate(() => {
    window.put = 0;
    new MutationObserver(all => all.forEach(m => { put += m.addedNodes.length; })).observe(document.querySelector('.kit-strip'), { childList: true });
    document.querySelector('.stage > .slide :is(h1, h2)').style.color = 'red';
    document.querySelector('.kit-notes textarea').dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  });
  await page.waitForFunction(() => put > 0);
  assert.equal(await page.evaluate(() => put), 1, 'only the changed thumbnail is put in');

  // measured while nothing is on screen, as in a window that is being opened: the pictures get their size when there is one
  await page.evaluate(() => {
    put = 0;
    document.querySelector('.kit-strip').style.display = 'none';
    document.querySelector('.stage > .slide :is(h1, h2)').style.color = 'green';
    document.querySelector('.kit-notes textarea').dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  });
  await page.waitForFunction(() => put > 0);
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => { document.querySelector('.kit-strip').style.display = ''; done(); }))));
  await page.waitForFunction(() => [...document.querySelectorAll('.kit-strip .kit-stage')].every(s => Number(s.style.zoom || s.firstElementChild?.style.zoom) > .05), null, { timeout: 5000 });

  // the place of a slide the assistant is writing: free in the strip, never in the file, and gone when nothing is written
  const place = () => page.evaluate(() => [...document.querySelectorAll('.kit-strip > *')].findIndex(e => e.className === 'kit-next') + 1);
  await page.evaluate(() => markSlide([], 'Editing', 3));
  assert.equal(await place(), 3);
  assert.equal(await page.locator('.kit-work').count(), 1, 'no slide that is there is marked');
  await page.evaluate(() => { document.querySelector('.stage > .slide :is(h1, h2)').style.color = 'blue'; document.querySelector('.kit-notes textarea').dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
  await page.waitForFunction(() => document.querySelector('.kit-strip .kit-tile .kit-thumb-slide :is(h1, h2)').style.color === 'blue');
  assert.equal(await place(), 3, 'also after another slide was changed');
  await page.evaluate(() => window.settle());
  assert.doesNotMatch(readFileSync(join(copy, 'decks/own.html'), 'utf8'), /kit-next/);
  await page.evaluate(() => markSlide([2], 'Editing'));
  assert.equal(await place(), 0);
  await page.evaluate(() => markSlide([], 'Editing'));

  // every slide that the keyboard reaches in the strip is fully in sight
  await page.evaluate(() => { const strip = document.querySelector('.kit-strip'); strip.scrollLeft = 0; strip.style.maxWidth = strip.querySelector('.kit-tile').offsetWidth * 2.6 + 'px'; }); // the third is cut
  await page.locator('.kit-strip .kit-tile').first().focus();
  for (const _ of Array(12)) {
    await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(() => { const strip = document.querySelector('.kit-strip').getBoundingClientRect(), tile = document.activeElement.closest('.kit-strip .kit-tile')?.getBoundingClientRect(); return !tile || tile.left >= strip.left && tile.right <= strip.right; }), 'the slide with the keyboard is in sight');
  }
  await page.evaluate(() => { document.querySelector('.kit-strip').style.maxWidth = ''; });

  // Next pressed again before a slow slide is up: every press counts, and the talk never goes back
  await page.goto('about:blank'); // from another slide of the same mirage, #1 alone would not load it again
  await page.goto(`http://127.0.0.1:${port}/decks/own.html#1`);
  await page.waitForSelector('.kit-strip .kit-tile:nth-child(3)');
  await page.evaluate(() => { const was = show; window.show = k => { const t = performance.now(); while (performance.now() - t < 150); was(k); }; });
  const [talk] = await Promise.all([page.waitForEvent('popup'), page.keyboard.press('s')]);
  await talk.waitForFunction(() => document.querySelector('.pv-count span')?.textContent > 2 && !document.querySelector('.pv-lost').textContent);
  await talk.waitForTimeout(1000);
  const counted = await talk.evaluate(async () => {
    const count = document.querySelector('.pv-count b'), seen = [];
    new MutationObserver(() => seen.push(Number(count.textContent))).observe(count, { childList: true });
    for (let n = 0; n < 2; n++) { document.querySelector('[data-act="next"]').click(); await new Promise(r => setTimeout(r, 60)); }
    await new Promise(r => setTimeout(r, 1500));
    return seen;
  });
  assert.equal(counted.at(-1), 3, `both presses count: ${counted}, then ${await page.evaluate(() => location.hash)}`);
  assert.ok(counted.every((n, k) => !k || n >= counted[k - 1]), `the presenter window never goes back: ${counted}`);
  const wrong = [];
  talk.on('pageerror', e => wrong.push(e.message));
  await talk.setViewportSize({ width: 700, height: 480 });
  await talk.waitForTimeout(200);
  assert.deepEqual(wrong, [], 'the presenter window can be resized');
  await talk.close();

  // opened while presenting, the presenter window ends full screen: the page says how to go on
  await page.locator('.kit-side [data-mode="present"]').click();
  await page.waitForFunction(() => document.fullscreenElement);
  const [late] = await Promise.all([page.waitForEvent('popup'), page.keyboard.press('s')]);
  await page.locator('.kit-toast', { hasText: 'Click Present to go on' }).waitFor({ timeout: 5000 });
  await late.close();

  // the app loads the menu again after a deck is renamed, copied or deleted: the search stays, once
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.locator('#find').fill('own');
  await page.evaluate(() => settle());
  await page.goto('about:blank');
  await page.goto(`http://127.0.0.1:${port}/`);
  assert.equal(await page.locator('#find').inputValue(), 'own', 'the search is still there');
  await page.goto('about:blank');
  await page.goto(`http://127.0.0.1:${port}/`);
  assert.equal(await page.locator('#find').inputValue(), '', 'and does not come back later');

  // a window that is almost 16:9 is filled in a talk: no thin dark line at the edge
  await page.goto(`http://127.0.0.1:${port}/decks/dot.html#1`);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.waitForFunction(() => window.fitStage && document.querySelector('.kit-bar'));
  await page.evaluate(() => document.body.classList.contains('kit-edit') && document.querySelector('.kit-side [data-mode="present"]').click());
  await page.waitForFunction(() => { const r = document.querySelector('.stage').getBoundingClientRect(); return r.left <= 0 && r.top <= 0 && r.right >= innerWidth && r.bottom >= innerHeight; });

  // a deck's own styles count in its thumbnails, and stay out of the editor's headings
  writeFileSync(join(copy, 'decks/rules.html'), copyOf.replace('</head>', '<style>.slide > .wrap { padding-top: 77px; } .stage h1 { width: 333px; } .stage h2 { text-align: center; } h2, h4, p, b, span, button, svg { position: absolute; top: 333px; } svg, path { stroke-width: 9; }</style></head>').replace('</section>', '<svg><pattern></pattern><circle style="offset-path:path(\'M0 0H9\');offset-distance:100%"/></svg></section>'));
  await page.goto(`http://127.0.0.1:${port}/decks/rules.html#2`);
  await page.waitForSelector('.kit-side [data-act="slides"]', { state: 'attached' });
  await page.evaluate(() => document.querySelector('.kit-side [data-act="slides"]').click());
  await page.waitForSelector('.kit-overview .kit-tile:nth-child(2) .wrap', { state: 'attached' });
  assert.deepEqual(await page.evaluate(() => [getComputedStyle(document.querySelector('.kit-overview .kit-tile:nth-child(2) .wrap')).paddingTop, ...['.kit-ov-head h2', '.kit-ov-head p', '.kit-side h4', '.kit-side p', '.kit-side .kit-row span', '.kit-tile-foot button', '.kit-tile-foot svg'].map(q => getComputedStyle(document.querySelector(q)).position), getComputedStyle(document.querySelector('.kit-side path')).strokeWidth]), ['77px', ...Array(7).fill('static'), '2px']);
  assert.equal(await page.evaluate(() => { const h = document.querySelector('.stage h1'); return h.hasAttribute('data-kit') && getComputedStyle(h).width; }), '333px', 'a width the deck sets holds while editing');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.stage > .slide:not(.is-active) pattern')).visibility), 'visible', 'thumbnails can use the patterns of a hidden slide');
  assert.deepEqual(await page.evaluate(() => ['.stage > .slide h2', '.kit-overview h2:not(.kit-ov-head h2)'].map(q => { const c = getComputedStyle(document.querySelector(q)); return [c.textAlign, c.width === 'fit-content' || document.querySelector(q).dataset.kit]; })), [['center', 'wide'], ['center', undefined]], 'centred text keeps its box, and what a deck writes for .stage reaches the thumbnails');
  await page.waitForFunction(() => { const a = document.querySelector('.kit-overview .kit-stage'); return a.style.zoom && a.querySelector('circle').style.transform.startsWith('translate(9px'); }); // WebKit loses a motion path in a zoomed drawing

  await page.goto(`http://127.0.0.1:${port}/decks/dot.html#5`);
  await page.waitForSelector('.stage > .is-active h2[data-kit]');
  assert.ok(await page.evaluate(() => document.querySelector('.stage > .is-active h2').offsetWidth > 1000), 'a heading whose words are placed freely keeps its box while editing');
  await page.goto(`http://127.0.0.1:${port}/decks/rules.html#2`);
  await page.waitForSelector('.kit-strip .is-current');

  // a browser that takes no new address for now (Safari, after 100 in 10 seconds) must not stop the deck
  await page.evaluate(() => { History.prototype.replaceState = () => { throw new DOMException('too many', 'SecurityError'); }; show(0); show(2); });
  assert.match(await page.locator('.kit-strip .is-current').getAttribute('aria-label'), /^Slide 3/, 'the strip follows');

  // the file changes while the page is loading: the page must not keep the old slides, and never write them over the new ones
  const lock = `http://127.0.0.1:${port}/decks/lock.html`;
  let landed = false;
  await page.route(lock, async route => {
    if (route.request().resourceType() === 'fetch' && !landed) {
      landed = true;
      const old = await fetch(lock), words = await old.text();
      await fetch(lock, { method: 'PUT', body: words.replace('And why', 'Newer. And why'), headers: { 'If-Match': old.headers.get('ETag'), Origin: new URL(lock).origin } });
    }
    await route.continue();
  });
  await page.goto(lock);
  await page.locator('.stage > .slide.is-active', { hasText: 'Newer' }).waitFor(); // the page shows the newer file
  assert.ok(landed);
  await page.unroute(lock);

  // the assistant writes the file while a slide is changed here: both changes stay
  const joint = join(copy, 'decks/joint.html'), four = readFileSync(join(copy, 'decks/lock.html'), 'utf8').replace(/<section[\s\S]*<\/section>/, () => ['One', 'Two', 'Three', 'Four'].map((w, k) => `<section class="slide" aria-label="Slide ${k + 1}: ${w}">\n  <h2>${w}</h2>\n</section>`).join('\n\n'));
  const both = async (mine, theirs) => {
    writeFileSync(joint, four);
    await page.goto('about:blank');
    await page.goto(`http://127.0.0.1:${port}/decks/joint.html#2`);
    await page.waitForSelector('.kit-strip .is-current');
    await page.evaluate(() => window.settle());
    writeFileSync(joint, theirs(readFileSync(joint, 'utf8')));
    await page.evaluate(mine);
    await page.evaluate(() => window.settle());
    const words = html => [...html.matchAll(/<h2[^>]*>([^<]*)/g)].map(m => m[1]).join(' ');
    return { file: words(readFileSync(joint, 'utf8')), page: await page.evaluate(() => [...document.querySelectorAll('.stage > .slide h2')].map(h => h.textContent).join(' ')), says: await page.evaluate(() => document.querySelector('.kit-toast')?.textContent || '') };
  };
  const edit = () => { document.querySelectorAll('.stage > .slide h2')[1].textContent = 'Mine'; };
  const agree = words => ({ file: words, page: words, says: '' });
  assert.deepEqual(await both(edit, t => t.replace('>Three<', '>Theirs<')), agree('One Mine Theirs Four'), 'another slide');
  assert.deepEqual(await both(edit, t => t.replace('<section', '<section class="slide" aria-label="Slide 1: New"><h2>New</h2></section>\n<section')), agree('New One Mine Three Four'), 'they added a slide');
  assert.deepEqual(await both(() => document.querySelectorAll('.stage > .slide')[0].remove(), t => t.replace('>Three<', '>Theirs<')), agree('Two Theirs Four'), 'a slide deleted here');
  const twice = await both(() => document.querySelectorAll('.stage > .slide h2').forEach((h, k) => { if (k) h.textContent = `Mine${k}`; }), t => t.replace('>Three<', '>Theirs<'));
  assert.equal(twice.file, 'One Mine1 Theirs Mine3', 'the same slide: the file wins, the others stay');
  assert.equal(twice.page, twice.file);
  assert.match(twice.says, /was not kept/);
  await page.keyboard.press('ControlOrMeta+z');
  assert.match(await page.evaluate(() => document.querySelector('.stage').textContent), /Theirs/, 'undo never takes their change out');
  // the app says that the assistant saved the deck: its slides come into this page, and nothing else moves
  const take = async (theirs, mine) => {
    writeFileSync(joint, four.replace('</head>', '<style>h2 { color: rgb(1, 2, 3); }</style></head>'));
    await page.goto('about:blank');
    await page.goto(`http://127.0.0.1:${port}/decks/joint.html#2`);
    await page.waitForSelector('.kit-strip .is-current');
    await page.evaluate(() => { window.here = document.querySelectorAll('.stage > .slide')[1]; return window.settle(); });
    if (mine) await page.evaluate(mine);
    writeFileSync(joint, theirs(readFileSync(joint, 'utf8')));
    const took = await page.evaluate(() => window.takeNew());
    await page.evaluate(() => window.settle());
    return { took, stays: await page.evaluate(() => window.here.isConnected && window.here.classList.contains('is-active')), page: await page.evaluate(() => [...document.querySelectorAll('.stage > .slide h2')].map(h => h.textContent).join(' ')), file: [...readFileSync(joint, 'utf8').matchAll(/<h2[^>]*>([^<]*)/g)].map(m => m[1]).join(' '), colour: await page.evaluate(() => getComputedStyle(document.querySelector('.stage h2')).color) };
  };
  const takes = (words, more) => ({ took: true, stays: true, page: words, file: words, colour: 'rgb(1, 2, 3)', ...more });
  assert.deepEqual(await take(t => t.replace('>Three<', '>Theirs<')), takes('One Two Theirs Four'), 'a slide they changed');
  { // the slide on screen: taking it is no edit, so there is nothing to undo and nothing to save
    let puts = 0;
    const count = r => { if (r.method() === 'PUT') puts++; };
    page.on('request', count);
    assert.deepEqual(await take(t => t.replace('>Two<', '>Second<')), takes('One Second Three Four', { stays: false }));
    await page.waitForTimeout(1100);
    assert.deepEqual([puts, await page.locator('[data-act="undo"]').getAttribute('aria-disabled')], [0, 'true']);
    page.off('request', count);
  }
  assert.deepEqual(await take(t => t.replace('<section', '<section class="slide" aria-label="Slide 1: New"><h2>New</h2></section>\n<section')), takes('New One Two Three Four'), 'a slide they added before the one on screen');
  assert.deepEqual(await take(t => t.replace('rgb(1, 2, 3)', 'rgb(9, 8, 7)')), takes('One Two Three Four', { colour: 'rgb(9, 8, 7)' }), 'a style they changed');
  assert.deepEqual(await take(t => t.replace('>Three<', '>Theirs<'), () => { document.querySelectorAll('.stage > .slide h2')[3].textContent = 'Mine'; }), takes('One Two Theirs Mine'), 'and what was changed here stays');
  assert.equal((await take(t => t.replace('</body>', '<script>window.more = 1</script></body>'))).took, false, 'a new script needs a new page');
  // a page that loads while the joined slides are being saved must see which version of the file they belong to
  const saves = [];
  await page.route('**/decks/joint.html', async route => {
    if (route.request().method() === 'PUT') saves.push([route.request().headers()['if-match'], await page.evaluate(() => localStorage.getItem(Object.keys(localStorage).find(k => k.includes('joint') && k.endsWith(':of'))))]);
    await route.continue();
  });
  await both(edit, t => t.replace('>Three<', '>Theirs<'));
  assert.ok(saves.length > 1);
  assert.equal(saves.at(-1)[1], saves.at(-1)[0], 'the draft names its version');
  await page.unroute('**/decks/joint.html');
  assert.equal(await page.evaluate(() => { document.body.append(Object.assign(document.createElement('canvas'), { className: 'kit-water', ariaHidden: 'true' })); document.querySelector('.kit-side [data-act="slides"]').click(); return document.querySelectorAll('.kit-overview .kit-water').length; }), 0, 'thumbnails leave the water out');
  // changed here and by the assistant before the page knew its version of the file: both changes stay. On the same slide the file is
  // never overwritten, and the deck says so
  for (const [word, end] of [['Three', 'One Mine Theirs Four'], ['Two', 'One Theirs Three Four']]) {
    await page.goto('about:blank');
    writeFileSync(joint, four);
    let early = false;
    await page.route('**/decks/joint.html', async route => {
      if (route.request().resourceType() === 'fetch' && !early) {
        early = true;
        await page.evaluate(() => { document.querySelectorAll('.stage > .slide h2')[1].textContent = 'Mine'; document.querySelector('.kit-notes textarea').dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
        writeFileSync(joint, four.replace(`>${word}<`, '>Theirs<'));
      }
      await route.continue();
    });
    await page.goto(`http://127.0.0.1:${port}/decks/joint.html#1`);
    await page.locator('.stage > .slide', { hasText: 'Theirs' }).waitFor({ state: 'attached' });
    if (word === 'Two') await page.locator('.kit-toast', { hasText: 'was changed since' }).waitFor();
    assert.ok(early);
    await page.waitForTimeout(1200);
    assert.equal([...readFileSync(joint, 'utf8').matchAll(/<h2[^>]*>([^<]*)/g)].map(m => m[1]).join(' '), end, 'an early edit');
    await page.unroute('**/decks/joint.html');
  }
  // two pages of one deck, both loaded just before the file changed, as in the app: both must end with the new slides
  writeFileSync(joint, four);
  let stale = 0;
  await page.route('**/decks/joint.html', route => route.request().resourceType() === 'document' && stale++ < 2 ? route.fulfill({ body: four, contentType: 'text/html' }) : route.continue());
  await page.goto('about:blank');
  writeFileSync(joint, four.replace('>Three<', '>Theirs<'));
  await page.setContent(`<iframe src="http://127.0.0.1:${port}/decks/joint.html"></iframe>`.repeat(2));
  await page.waitForTimeout(3000);
  assert.deepEqual(await Promise.all(page.frames().slice(1).map(f => f.evaluate(() => document.querySelectorAll('.stage > .slide h2')[2].textContent))), ['Theirs', 'Theirs'], 'no page keeps the old slides');
  await page.unroute('**/decks/joint.html');
  // while a word is being typed the cursor stays
  writeFileSync(joint, four);
  await page.goto('about:blank');
  await page.goto(`http://127.0.0.1:${port}/decks/joint.html#1`);
  await page.waitForSelector('.kit-strip .is-current');
  await page.locator('.stage > .is-active h2').dblclick();
  await page.keyboard.press('End');
  await page.keyboard.type(' and');
  writeFileSync(joint, four.replace('>Three<', '>Theirs<'));
  await page.waitForTimeout(2600); // the pause that saves
  await page.keyboard.type(' more');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.settle());
  assert.match(readFileSync(joint, 'utf8'), /One and more[\s\S]*Theirs/, 'typing goes on through a join');

  // the picture for the menu shows the whole slide: nothing of this title reaches the right edge
  const spread = await page.evaluate(async () => {
    const f = Object.assign(document.createElement('iframe'), { src: '/decks/blocks.html?picture', width: 960, height: 540 });
    document.body.append(f);
    await new Promise(r => { f.onload = r; });
    const { picture } = await import('/engine/picture.js'), img = await createImageBitmap(await picture(f)), g = new OffscreenCanvas(960, 540).getContext('2d');
    g.drawImage(img, 0, 0);
    f.remove();
    const at = x => { const d = g.getImageData(x, 100, 1, 200).data, v = [...d].filter((_, k) => k % 4 === 0); return Math.max(...v) - Math.min(...v); };
    return [Math.max(at(100), at(120), at(140)), Math.max(at(860), at(900), at(940))];
  });
  assert.ok(spread[0] > 120 && spread[1] < 60, `the picture is cropped: ${spread}. The file: ${(await (await fetch(`http://127.0.0.1:${port}/decks/blocks.html`)).text()).slice(0, 200)}`);

  {
    // that picture is small, and has the photo behind a slide in it
    const [kind, weight, green] = await page.evaluate(async () => {
      const f = Object.assign(document.createElement('iframe'), { src: '/decks/blocks.html?picture', width: 960, height: 540 }), c = Object.assign(document.createElement('canvas'), { width: 1600, height: 900 }), g = c.getContext('2d');
      document.body.append(f);
      await new Promise(r => { f.onload = r; });
      g.fillStyle = '#0a0'; g.fillRect(0, 0, 1600, 900);
      f.contentDocument.querySelector('.stage > .is-active').style.background = `url(${c.toDataURL('image/jpeg')}) center / cover`;
      const { picture } = await import('/engine/picture.js'), blob = await picture(f);
      f.remove();
      g.drawImage(await createImageBitmap(blob), 0, 0);
      return [blob.type, blob.size, g.getImageData(700, 20, 1, 1).data[1]];
    });
    assert.ok(kind === 'image/jpeg' && weight < 60e3 && green > 120, `the picture: ${kind}, ${weight} bytes, green ${green}`);

    // the cards of the menu keep their pictures when they are scrolled away, and an old picture stays until there is a new one
    const lots = join(copy, 'decks/list.js'), few = readFileSync(lots, 'utf8');
    writeFileSync(lots, `window.DECKS = ${JSON.stringify(Array.from({ length: 24 }, (_, k) => ({ file: `decks/${k ? `gone${k}` : 'dot'}.html`, title: `M${k}`, session: '', about: '', slides: 1, date: '2026-01-01' })))};`);
    await page.goto(`http://127.0.0.1:${port}/`);
    const first = page.locator('[data-deck="0"]').first();
    await first.locator('img').nth(1).waitFor({ state: 'attached' });
    await page.waitForFunction(() => !document.querySelector('[data-deck="0"] iframe'));
    await first.evaluate(e => { window.kept = e.firstChild; scrollTo(0, 1e5); });
    await page.waitForTimeout(500);
    assert.ok(await first.evaluate(e => e.firstChild === window.kept), 'the picture stays');
    writeFileSync(join(copy, 'decks/dot.html'), readFileSync(join(copy, 'decks/dot.html'), 'utf8') + '\n<!-- changed -->');
    await page.reload();
    await page.evaluate(() => scrollTo(0, 0));
    await first.locator('img').first().waitFor({ state: 'attached' });
    await page.locator('iframe.studio').waitFor({ state: 'attached' });
    assert.ok(await first.locator('img').count() >= 2, 'the old picture stays while a new one is taken');
    await first.evaluate(e => { window.kept = e.firstChild; });
    await page.waitForFunction(() => document.querySelector('[data-deck="0"]').firstChild !== window.kept);
    writeFileSync(lots, few);
  }

  // an exported page is whole: a drawing in single quotes stays, a lost picture with a % in its name is named, the fonts are in it once
  const drawing = `url('data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/%3E')`;
  writeFileSync(join(copy, 'decks/out.html'), readFileSync(join(copy, 'decks/dot.html'), 'utf8').replace('</head>', `<style>.drawn { background: ${drawing}; }</style></head>`).replace('</section>', '<i class="drawn"></i><img src="100%.png" alt=""></section>'));
  await page.goto(`http://127.0.0.1:${port}/decks/out.html#1`);
  await page.evaluate(() => { delete window.showSaveFilePicker; }); // as in Safari and Firefox
  const [exported] = await Promise.all([page.waitForEvent('download'), page.getByText('Export web page').click()]);
  const whole = readFileSync(await exported.path(), 'utf8');
  assert.ok(whole.includes(drawing), 'the drawing is in the exported page');
  assert.doesNotMatch(whole, /@import/, 'the fonts are in it once');
  await page.locator('.kit-toast', { hasText: 'missing: 100%.png' }).waitFor();
  // a browser with a save window asks where the page goes; closing it saves nothing and says nothing
  await page.evaluate(() => { window.showSaveFilePicker = async ask => { window.asked = ask.suggestedName; return { createWritable: async () => ({ write: async t => { window.wrote = t; }, close: async () => { window.ended = true; } }) }; }; });
  await page.getByText('Export web page').click();
  await page.waitForFunction(() => window.ended);
  assert.deepEqual(await page.evaluate(() => [asked, wrote.startsWith('<!doctype html>')]), ['out-deck.html', true]);
  await page.evaluate(() => { window.wrote = null; window.showSaveFilePicker = async () => { throw new DOMException('', 'AbortError'); }; });
  await page.getByText('Export web page').click();
  await page.waitForFunction(() => !document.querySelector('.kit-toast') && !document.querySelector('.kit-side [data-act="export"]').disabled);
  assert.equal(await page.evaluate(() => wrote), null);

  assert.deepEqual(errors, []);
  console.log('The editor behaves.');
} finally {
  await browser.close();
  server.removeAllListeners('exit');
  server.kill();
  rmSync(copy, { recursive: true });
}
