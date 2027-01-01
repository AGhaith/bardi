// The app's chat and menu, in a browser with a pretend native side and a pretend assistant, on a copy of the decks. Needs Playwright, like editor.mjs.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { rels, zip } from '../app/tests/zip.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), copy = mkdtempSync(join(tmpdir(), 'bardi-app-')), APP = 'http://localhost:8799';
for (const name of ['engine', 'decks', 'index.html', 'serve.py']) cpSync(join(root, name), join(copy, name), { recursive: true });
mkdirSync(join(copy, 'deleted'));
// the decks trust the app's own address; here the app has another one
for (const name of ['theme.js', 'kit.js', 'look.js', 'look.html', 'sample.html']) {
  const path = join(copy, 'engine', name);
  writeFileSync(path, readFileSync(path, 'utf8').replaceAll("'tauri://localhost',", `'${APP}', 'tauri://localhost',`));
}
const server = spawn('python3', ['-c', `
import http.server, serve
serve.Handler.log_message = lambda *a: None
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), serve.Handler)
server.handle_error = lambda *a: None  # a page that leaves breaks off its downloads
serve.HOSTS.add(f'127.0.0.1:{server.server_port}')
print(server.server_port, flush=True)
server.serve_forever()`], { cwd: copy, stdio: ['ignore', 'pipe', 'inherit'] });
const port = await new Promise((resolve, reject) => {
  server.stdout.once('data', d => resolve(Number(d)));
  server.once('exit', () => reject(new Error('serve.py did not start')));
});
process.once('exit', () => server.kill());
const HOME = `http://127.0.0.1:${port}/`, versions = [];
const files = () => ['decks', 'decks/img'].flatMap(d => readdirSync(join(copy, d)).map(n => `${d}/${n}`)).filter(f => statSync(join(copy, f)).isFile());
let preview = '';
const native = {
  server_url: () => HOME,
  agent_status: () => 'ready',
  'plugin:app|version': () => '0.0.0',
  list_files: () => files().map(path => ({ path, stamp: String(statSync(join(copy, path)).mtimeMs), size: statSync(join(copy, path)).size })),
  taken_names: files,
  read_file: ({ path }) => [...readFileSync(join(copy, path))],
  write_file: (bytes, path) => writeFileSync(join(copy, decodeURIComponent(path)), Buffer.from(bytes)),
  delete_deck: ({ path }) => renameSync(join(copy, path), join(copy, 'deleted', basename(path))),
  opened_file: () => [],
  preview_deck: page => { preview = Buffer.from(page).toString(); },
  keep_version: () => String(versions.push(new Map(files().map(f => [f, readFileSync(join(copy, f))]))) - 1),
  restore_version: ({ version, files }) => {
    const now = native.keep_version();
    for (const f of files) if (versions[version].has(f)) writeFileSync(join(copy, f), versions[version].get(f));
    return now;
  },
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const list = () => new Function('window', `${readFileSync(join(copy, 'decks/list.js'), 'utf8')};return window.DECKS`)({});
const deck = name => list().find(d => d.file === `decks/${name}.html`);
const text = name => readFileSync(join(copy, `decks/${name}.html`), 'utf8');
const until = async (what, test) => {
  for (const end = Date.now() + 40000; Date.now() < end; await new Promise(done => setTimeout(done, 100))) if (await test()) return;
  assert.fail(`never happened: ${what}`);
};

// the app's page is not on a real address, and Chromium would keep such a page from loading one on this computer
const browser = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks'] }), errors = [];
/** The app from the start, with a fresh copy of the decks. */
async function open() {
  cpSync(join(root, 'decks'), join(copy, 'decks'), { recursive: true });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' })).newPage();
  page.setDefaultTimeout(40000);
  page.on('pageerror', e => errors.push(e.message));
  await page.route(`${APP}/**`, route => {
    const path = new URL(route.request().url()).pathname.slice(1) || 'index.html', file = join(root, path.startsWith('fonts/') ? 'engine' : 'app/ui', path);
    return existsSync(file) ? route.fulfill({ body: readFileSync(file), contentType: TYPES[extname(file)] || 'application/octet-stream' }) : route.fulfill({ status: 404 });
  });
  await page.exposeFunction('native', (name, args, path) => native[name]?.(args, path) ?? null);
  await page.addInitScript(() => {
    if (window !== top) return;
    localStorage.setItem('welcomed', '1');
    if (!localStorage.getItem('chat')) localStorage.setItem('chat', JSON.stringify({ agent: 'claude', model: {} }));
    window.prompts = [];
    // it changes the first slide of the "dot" deck at once and answers when the test calls `finish`
    const chat = async ({ prompt, events }) => {
      // no session id: then the app does not take pictures of the slides for it, which is slow without a graphics card
      const line = e => events.onmessage(JSON.stringify(e)), path = 'decks/dot.html';
      const say = words => { line({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: words } } }); line({ type: 'result', subtype: 'success', result: words }); return []; };
      line({ type: 'system', subtype: 'init' });
      prompts.push(prompt);
      if (prompt.endsWith('Fail once') && !window.failed) { window.failed = true; throw 'No connection'; }
      if (/A look [^\n]*$/.test(prompt)) return say('Wet streets.\n```look\n{"name":"Rain","bg":"#0c1220","fg":"#e8f0ff","accent":"' + (prompt.endsWith('warmer accent') ? '#ff8a3d' : '#3dc8ff') + '","font":"archivo","weight":700,"width":80,"spacing":-20}\n```');
      if (!prompt.endsWith('Change the line')) return say('Done.');
      line({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't', name: 'Edit', input: { file_path: path, old_string: 'Give it something to do', new_string: 'By the chat' } }] } });
      const html = new TextDecoder().decode(await invoke('read_file', { path }));
      await invoke('write_file', new TextEncoder().encode(html.replace('Give it something to do', 'By the chat')), { headers: { path } });
      line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't' }] } });
      window.part = words => line({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: words } } });
      const stopped = await new Promise(done => { window.finish = () => done(false); window.halt = () => done(true); });
      return stopped ? [] : say('Done.');
    };
    const invoke = async (name, args, options) => {
      if (name === 'chat') return chat(args);
      if (name === 'chat_stop') return window.halt?.();
      if (name === 'save_deck') { window.saved = [...args.slice(0, 25)]; window.page = new TextDecoder().decode(args); return 'It is only a dot.bardi'; }
      const given = await native(name, ['write_file', 'preview_deck'].includes(name) ? [...new Uint8Array(args.buffer || args)] : ['attach_file', 'place_attached', 'keep_attached'].includes(name) ? null : args, options?.headers?.path);
      return ['read_file', 'opened_file'].includes(name) ? new Uint8Array(given).buffer : given;
    };
    window.__TAURI__ = { event: { listen() {} }, core: { Channel: class {}, invoke } };
  });
  await page.goto(APP);
  const menu = page.frameLocator('#deck'), words = page.locator('#text');
  { // the version is at the end of the menu, and opens the updates
    await menu.getByRole('button', { name: 'Bardi 0.0.0' }).click();
    await page.locator('#update').getByText('You have version 0.0.0.').waitFor();
    await page.locator('#update-tab, #chat-tab').last().click();
  }
  const go = async path => {
    await page.evaluate(url => { document.getElementById('deck').src = url; }, HOME + path);
    await (path === 'index.html' ? menu.locator('.grid li').first() : menu.locator('.kit-strip .kit-tile').first()).waitFor();
    await page.waitForTimeout(500); // the page before it leaves
  };
  const send = async message => { await words.fill(message); await words.press('Enter'); };
  const remove = async title => {
    const card = menu.locator('.grid li:visible', { hasText: title });
    await card.hover();
    await card.locator('.more').click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await page.getByRole('button', { name: 'Delete mirage' }).click();
  };
  await menu.locator('.grid li').first().waitFor();
  await go('decks/dot.html#1');
  if (await words.evaluate(el => !!el.closest('[inert]'))) await page.locator('#chat-tab').click();
  return { page, menu, words, go, send, remove, undo: page.locator('.undo button'), changed: () => text('dot').includes('By the chat') };
}

try {
  { // what the person did in the menu during an answer stays when that answer is undone
    const { page, menu, go, send, undo, changed } = await open();
    await send('Change the line');
    await until('the chat changes the slide', changed);
    await go('index.html');
    await menu.locator('#gather').click();
    await page.locator('.asking input:not([type=checkbox])').fill('Made meanwhile');
    for (const title of ['How a lock', 'Building blocks']) await page.locator('.picks label', { hasText: title }).click();
    await page.getByRole('button', { name: 'Make the dune' }).click();
    await until('the dune is there', () => deck('lock').dune === 'Made meanwhile');
    const card = menu.locator('.grid li:visible', { hasText: 'only a dot' });
    await card.hover();
    await card.locator('.more').click();
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    await page.locator('.asking input').fill('Tom & the dot');
    await page.locator('.asking .main').click();
    await until('the deck has its new name', () => deck('dot').title === 'Tom & the dot' && text('dot').includes('<title>Tom &amp; the dot</title>'));
    await page.evaluate(() => finish());
    await undo.click();
    await until('the change is undone', () => !changed());
    assert.deepEqual([deck('lock').dune, deck('blocks').dune], ['Made meanwhile', 'Made meanwhile'], 'undoing an answer leaves the dune alone');
    await undo.filter({ hasText: 'Bring them back' }).waitFor(); // the app is done with the files
    assert.deepEqual([deck('dot').title, text('dot').includes('<title>Tom &amp; the dot</title>')], ['Tom & the dot', true], 'and the new name, in the menu and in the deck');
    await undo.filter({ hasText: 'Bring them back' }).click();
    await until('the change is back', changed);
    assert.equal(deck('lock').dune, 'Made meanwhile');

    // a later change of the same deck is not undone without a question
    const again = undo.filter({ hasText: 'Undo changes' });
    await again.waitFor(); // the app is done with the files
    writeFileSync(join(copy, 'decks/dot.html'), text('dot').replace('By the chat', 'By the chat, then by me'));
    await again.click();
    await undo.filter({ hasText: 'Keep them' }).click();
    assert.ok(text('dot').includes('then by me'), 'a later change stays');
    await page.context().close();
  }
  { // a copy has its own name, also inside; and a click on a mirage counts while the menu is being replaced by a newer one
    const { page, menu, go } = await open();
    await go('index.html');
    const card = menu.locator('.grid li:visible', { hasText: 'only a dot' });
    await card.hover();
    await card.locator('.more').click();
    await page.getByRole('menuitem', { name: 'Duplicate' }).click();
    await until('the copy is there', () => readdirSync(join(copy, 'decks')).some(f => /dot-copy\.html$/.test(f) && readFileSync(join(copy, 'decks', f), 'utf8').includes('dot copy</title>')));
    await menu.locator('.grid li:visible', { hasText: 'only a dot copy' }).first().waitFor();
    await page.waitForTimeout(2500); // the menu is at rest again
    await menu.locator('body').evaluate(() => { document.querySelector('a.deck[href$="lock.html"]').click(); window.parent.postMessage({ renew: true }, '*'); });
    await page.locator('header strong', { hasText: 'How a lock' }).waitFor({ timeout: 20000 }); // the mirage opens, not the newer menu: a lost click never does, a slow computer takes its time
    await page.context().close();
    for (const f of readdirSync(join(copy, 'decks')).filter(f => /dot-copy\.html$/.test(f))) rmSync(join(copy, 'decks', f)); // the next tests start with the decks they know
  }
  { // a deck that the chat is changing can be deleted, and does not come back
    const { page, go, send, remove, changed } = await open();
    await send('Change the line');
    await until('the chat changes the slide', changed);
    await go('index.html');
    await remove('only a dot');
    await until('the deck is gone', () => !deck('dot') && !existsSync(join(copy, 'decks/dot.html')));
    await page.getByText('Stopped.').waitFor();
    assert.equal(deck('dot'), undefined, 'the end of the answer does not list it again');
    await page.context().close();
  }
  { // a half-typed message belongs to its deck, and one that waits is held when its deck is deleted
    const { page, words, go, send, remove, changed } = await open();
    await send('Change the line');
    await until('the chat changes the slide', changed);
    await words.fill('Half a thought');
    await go('decks/lock.html#1');
    await until('the other deck has an empty box', async () => await words.inputValue() === '');
    await send('Make the lock red');
    await page.locator('#queue', { hasText: 'Make the lock red' }).waitFor();
    await go('decks/dot.html#1');
    await until('the words are back', async () => await words.inputValue() === 'Half a thought');
    await go('index.html');
    await remove('How a lock');
    await until('the deck is gone', () => !deck('lock'));
    await page.evaluate(() => finish());
    await page.locator('.undo').first().waitFor({ state: 'attached' });
    await page.waitForTimeout(1500); // time in which it would go out
    assert.equal(await page.evaluate(() => prompts.length), 1, 'nothing is sent about a deleted deck');
    await page.context().close();
  }
  { // a mirage dragged onto another one makes a dune, and one dragged onto a dune goes in
    const { page, menu, go } = await open();
    await go('index.html');
    const middle = async title => { const b = await menu.locator('.grid li:visible', { hasText: title }).first().locator('.thumb').first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    const drag = async (from, to, end = () => page.mouse.up()) => {
      await menu.locator('.grid').evaluate(grid => grid.scrollIntoView());
      await page.waitForTimeout(1000); // the cards have arrived
      const target = await middle(to);
      await page.mouse.move(...await middle(from));
      await page.mouse.down();
      await page.mouse.move(...target, { steps: 8 });
      await menu.locator('.into', { hasText: to }).waitFor();
      await end();
    };
    const still = () => menu.locator('.lifted, .into, .nest').first().waitFor({ state: 'detached' }), before = readFileSync(join(copy, 'decks/list.js'), 'utf8'), same = () => readFileSync(join(copy, 'decks/list.js'), 'utf8') === before;
    const [first, second, third] = await menu.locator('.grid li:visible .deck:not(.dune) h2').allInnerTexts();
    await drag(second, first, () => page.keyboard.press('Escape'));
    await page.mouse.up();
    await still();
    await drag(second, first);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await still();
    assert.ok(same(), 'Escape and Cancel change nothing');
    assert.equal(await page.evaluate(() => document.querySelector('dialog')), null);
    await drag(second, first);
    await page.locator('dialog input').fill('By hand');
    await page.locator('dialog input').press('Enter');
    const own = () => list().filter(d => d.dune === 'By hand').map(d => d.title);
    await until('both are in the new dune', () => own().length === 2);
    assert.deepEqual(own().sort(), [first, second].sort());
    await menu.locator('.dune', { hasText: 'By hand' }).waitFor();
    assert.ok((await menu.locator('.dune .many').first().evaluate(m => [m.clientHeight - m.children[2].offsetTop - m.children[2].offsetHeight, m.children[2].offsetTop - m.children[0].offsetTop - m.children[0].offsetHeight])).every(gap => Math.abs(gap - 6) <= 1), 'the pictures on a dune do not cover each other');
    if (third) {
      await drag(third, 'By hand');
      await until('the third one goes in', () => own().length === 3);
      await page.locator('.told', { hasText: 'is in the dune' }).getByRole('button', { name: 'Undo' }).evaluate(b => b.click()); // at once: the note leaves after 10 s, and a slow computer needs longer to point at it
      await until('and out again', () => own().length === 2);
    }
    // a flick: pressed, moved and let go between two frames. Then out of the dune, onto the button above
    await page.waitForTimeout(1000);
    await menu.locator('.dune', { hasText: 'By hand' }).click();
    await menu.locator('main.in').waitFor();
    await page.waitForTimeout(700);
    await menu.locator('#grid').evaluate(grid => {
      const go = (type, [clientX, clientY], on) => on.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: 'mouse', clientX, clientY })), li = [...grid.children].find(li => !li.hidden), box = li.getBoundingClientRect(), from = [box.x + 50, box.y + 50], up = document.getElementById('up').getBoundingClientRect(), end = [up.x + 20, up.y + 20];
      go('pointerdown', from, li); go('pointermove', end, li); go('pointerup', end, li);
    });
    await until('one is out of the dune', () => own().length === 1);
    await page.locator('.told', { hasText: 'is out of the dune' }).getByRole('button', { name: 'Undo' }).evaluate(b => b.click());
    await until('and in again', () => own().length === 2);
    writeFileSync(join(copy, 'decks/list.js'), before);
    await page.context().close();
  }
  { // "Try again" repeats its own message and leaves the later ones; the words for a new deck stay with that deck
    const { page, menu, words, go, send } = await open(), answers = page.locator('#log .answer'), own = page.locator('#log .you');
    await send('Fail once');
    const again = page.getByRole('button', { name: 'Try again' });
    await again.waitFor();
    await send('Another question');
    await page.locator('#log .answer', { hasText: /Done\./ }).waitFor();
    await again.click();
    await until('both messages are answered', async () => await answers.filter({ hasText: /Done\./ }).count() === 2);
    assert.deepEqual(await own.allInnerTexts(), ['Another question', 'Fail once'], 'only the failed message moves to the end');

    await go('index.html');
    await menu.locator('#new').click();
    await page.locator('.new-deck input').first().fill('Made in the chat');
    await page.locator('.new-deck input').first().press('Enter');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.locator('input[value=chat]').check({ force: true });
    await page.route('**/decks/made-in-the-chat.html*', async route => { await new Promise(done => setTimeout(done, 6000)); await route.continue().catch(() => {}); }, { times: 1 }); // a slow start
    await page.getByRole('button', { name: 'Create mirage' }).click();
    await until('the words for the new deck are in the box', async () => /mirage/.test(await words.inputValue()));
    const suggested = await words.inputValue();
    await page.locator('.new-deck').waitFor({ state: 'detached' });
    await go('decks/lock.html#1');
    await until('they do not follow to another deck', async () => await words.inputValue() === '');
    await go('decks/made-in-the-chat.html#1');
    await until('they are back in the new deck', async () => await words.inputValue() === suggested);
    await page.context().close();
  }
  { // undoing an answer asks before it takes what the person did by hand during that answer
    const { page, menu, send, undo, changed } = await open(), hidden = () => /<section[^>]* data-skip/.test(text('dot'));
    await send('Change the line');
    await until('the chat changes the slide', changed);
    await page.waitForTimeout(1500); // the new version comes on screen
    await menu.locator('.kit-tile').nth(1).hover();
    await menu.locator('.kit-tile').nth(1).locator('button').first().click();
    await until('the slide is hidden', () => hidden() && changed());
    await page.evaluate(() => finish());
    await undo.click();
    await page.getByText('Your edits are undone too.').waitFor();
    await undo.filter({ hasText: 'Keep them' }).click();
    assert.ok(hidden() && changed(), 'nothing is undone yet');
    await undo.click();
    await undo.filter({ hasText: 'Undo all' }).click();
    await until('both are undone', () => !hidden() && !changed());
    await undo.filter({ hasText: 'Bring them back' }).click();
    await until('both are back', () => hidden() && changed());
    await page.context().close();
  }
  { // a saved file starts with the colours of its first slide, for its icon (app/shell/src/tint.rs)
    const { page } = await open();
    await page.locator('#share-tab').click();
    await page.getByRole('button', { name: 'Save as a file' }).click();
    await page.getByText('Saved as It is only a dot.bardi').waitFor();
    assert.deepEqual(await page.evaluate(() => saved.slice(10)), [13, 0, 66, 68, 9, 0, 0xfd, 0xf4, 0xf0, 0x30, 0x11, 0x2a, 0xa5, 0x26, 0x4c], 'as it looks now, in light');
    // an exported page goes the same way: the app asks where
    await page.frameLocator('#deck').locator('.kit-side [data-act="export"]').click();
    await page.frameLocator('#deck').locator('.kit-toast', { hasText: 'HTML exported' }).waitFor();
    assert.equal(await page.evaluate(() => String.fromCharCode(...saved.slice(0, 15))), '<!doctype html>');
    await page.context().close();
  }
  { // an answer that was at work when the app closed is still there, and can be undone
    const { page, words, send, undo, changed } = await open();
    await send('Change the line');
    await until('the chat changes the slide', changed);
    await send('And then this');
    await page.locator('#queue', { hasText: 'And then this' }).waitFor();
    await page.evaluate(() => part('Half an answer'));
    await page.waitForTimeout(1500); // all of it is written down
    await page.reload();
    await page.locator('#log').getByText('Stopped.').waitFor({ state: 'attached' });
    assert.match(await page.locator('#log .answer').textContent(), /Half an answer/, 'with what was said so far');
    assert.match(await page.locator('#log .file').innerText(), /only a dot/, 'called by its title');
    await page.locator('#deck').contentFrame().locator('.grid li, .kit-tile').first().waitFor();
    if (await words.evaluate(el => !!el.closest('[inert]'))) await page.locator('#chat-tab').click();
    await undo.click();
    await until('the change is undone', () => !changed());
    // a message that waited still does, and goes out only when the person says so
    await page.locator('#queue', { hasText: 'And then this' }).waitFor();
    assert.equal(await page.evaluate(() => prompts.length), 0, 'nothing is sent by itself');
    await page.getByRole('button', { name: 'Send now' }).click();
    await page.locator('#log .answer', { hasText: /Done\./ }).waitFor();
    assert.equal(await page.evaluate(() => prompts.length), 1);
    assert.equal(await page.evaluate(() => localStorage.getItem('line')), '[]', 'and only once');
    await page.context().close();
  }
  { // a PowerPoint file: picked, watched with a list of what is missing, added; and one dropped on the first page
    const { page, menu: library, go } = await open(), opened = page.locator('#opened');
    const slide = (title, more = '') => `<p:sld><p:cSld><p:spTree><p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>${title}</a:t></a:r></a:p></p:txBody></p:sp>${more}</p:spTree></p:cSld></p:sld>`;
    const talk = title => Buffer.from(zip({ 'ppt/presentation.xml': '<p:sldId id="1" r:id="a"/><p:sldId id="2" r:id="b"/>', 'ppt/_rels/presentation.xml.rels': rels({ a: 'slides/slide1.xml', b: 'slides/slide2.xml' }),
      'ppt/slides/slide1.xml': slide(title), 'ppt/slides/slide2.xml': slide('Sales', '<p:graphicFrame><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"/></a:graphic></p:graphicFrame>') }));
    await go('index.html');
    await library.getByRole('button', { name: 'Open PowerPoint' }).click();
    const picker = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Choose a file' }).click();
    await (await picker).setFiles({ name: 'Talk.pptx', mimeType: '', buffer: talk('Heron talk') });
    await opened.getByText('From a PowerPoint file · 2 slides').waitFor();
    assert.equal(await opened.locator('.lost').innerText().then(t => t.replace(/\s+/g, ' ')), 'Slide 2 a chart');
    assert.equal(await opened.getByText('contains code').count(), 0);
    assert.match(preview, /Heron talk<\/h2>/);
    await opened.getByRole('button', { name: 'Add to my mirages' }).click();
    await until('the mirage is added', () => deck('heron-talk')?.slides === 2);
    assert.match(text('heron-talk'), /Heron talk<\/h2>/);
    await page.locator('#home').click();
    await library.getByRole('button', { name: 'Open PowerPoint' }).waitFor();
    const drop = (name, bytes) => library.locator('body').evaluate((body, [name, bytes]) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File([new Uint8Array(bytes)], name));
      for (const type of ['dragover', 'drop']) body.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }));
    }, [name, [...bytes]]);
    await drop('Old.ppt', [0xd0, 0xcf, 0x11, 0xe0]);
    await opened.getByRole('alert').getByText('old PowerPoint file').waitFor();
    await opened.getByRole('button', { name: 'Your mirages' }).click();
    await drop('Second.pptx', talk('Second talk'));
    await opened.getByRole('heading', { name: 'Second talk' }).waitFor();
    await page.context().close();
  }
  { // a look of one's own: made in the editor, worn by a new mirage, changed in both only when asked, and deleted without touching them
    const { page, menu: library, go } = await open(), saved = () => JSON.parse(readFileSync(join(copy, 'decks/looks.json'), 'utf8')), worn = name => /<html[^>]*\sdata-look="([^"]*)"/.exec(text(name))?.[1];
    const code = page.getByLabel('Colour code'), swatch = name => page.locator('.swatches').getByRole('button', { name, exact: true });
    writeFileSync(join(copy, 'decks/dot.html'), text('dot').replace('</head>', '<style>:root { --bg: #101010; --accent-fill: #ffffff; }</style>\n</head>')); // colours of its own
    await go('index.html'); // the same address would not load again
    await go('decks/dot.html#1');
    const before = worn('dot');
    await library.getByRole('button', { name: 'Make a look' }).click();
    await page.getByRole('button', { name: 'Colours', exact: true }).click();
    await page.getByRole('button', { name: 'Save look' }).click();
    await page.getByRole('alert').getByText('Give your look a name first.').waitFor();
    await page.getByLabel('Name').fill('Night market');
    await code.fill('#1d0f33');
    await swatch('Accent').click();
    await code.fill('#ff5fa2');
    await page.getByRole('button', { name: 'Every colour' }).click();
    await swatch('Text').click();
    await code.fill('#33254a');
    await page.getByText('Hard to read in dark: Text, quiet text.').waitFor();
    await page.getByRole('button', { name: 'Fix it' }).click();
    await page.getByText('Easy to read in dark and light.').waitFor();
    // a click in the field is a colour too, and can be taken back
    const field = page.locator('.field'), kept = await code.inputValue();
    await field.click({ position: { x: 60, y: 60 } });
    assert.notEqual(await code.inputValue(), kept);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await swatch('Text').click();
    assert.equal(await code.inputValue(), kept);
    await page.getByLabel('Strength').press('ArrowUp');
    assert.notEqual(await code.inputValue(), kept, 'the arrow keys work in the field');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await page.getByRole('button', { name: 'Save look' }).click();
    await until('the mirage wears it', () => /^mine-/.test(worn('dot') ?? ''));
    const [{ name, look }] = saved();
    assert.equal(name, 'Night market');
    assert.equal(worn('dot'), look + '-colours', 'a mirage with colours of its own keeps its letters');
    assert.ok(!text('dot').includes('own-look'), 'the file carries the word only');
    await library.locator('.kit-side [data-act="export"]').click();
    await library.locator('.kit-toast', { hasText: 'HTML exported' }).waitFor();
    assert.ok((await page.evaluate(() => window.page)).includes(`:root[data-look="${worn('dot')}"]`), 'a copy has no theme.js, so it brings the colours along');
    assert.equal(await library.locator('html').evaluate(el => getComputedStyle(el).getPropertyValue('--accent-fill')), '#ff5fa2');
    await library.getByRole('button', { name: 'Undo', exact: true }).click();
    await until('undo takes it off', () => worn('dot') === before);
    await library.getByRole('button', { name: 'Redo', exact: true }).click();
    await until('redo puts it back', () => worn('dot') === look + '-colours');
    const pick = async () => {
      await go('index.html');
      await library.getByRole('button', { name: 'New mirage' }).click();
      await page.getByLabel('Title').fill('Stalls');
      await page.getByRole('button', { name: 'Next' }).click();
      await page.locator('.looks label', { hasText: 'Night market' }).click();
    };
    await pick();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Create mirage' }).click();
    await until('a new mirage wears it', () => deck('stalls') && worn('stalls') === look);
    await library.locator('.kit-strip .kit-tile').first().waitFor();
    await pick();
    await page.getByRole('button', { name: 'Change' }).click();
    await swatch('Accent').click();
    await code.fill('#7fe07f');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await page.getByRole('heading', { name: 'Update 2 mirages?' }).waitFor();
    assert.equal(worn('stalls'), look, 'nothing changes before the answer');
    await page.getByRole('button', { name: 'Update', exact: true }).click();
    const next = saved()[0].look;
    assert.notEqual(next, look);
    assert.equal(next.slice(12, 24), look.slice(12, 24), 'the text that was tuned by hand stays');
    await until('both wear the new version', () => worn('stalls') === next && worn('dot') === next + '-colours');
    await page.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('button', { name: 'Delete look' }).click();
    await until('the look is gone', () => !saved().length);
    assert.equal(worn('stalls'), next, 'the mirages keep it');
    await page.context().close();
  }
  { // a look from the chat: it lands on the page with the looks, a later version replaces it, and one made by hand is never replaced without a click
    const { page, menu: library, go } = await open(), saved = () => { try { return JSON.parse(readFileSync(join(copy, 'decks/looks.json'), 'utf8')); } catch { return []; } }, looks = page.locator('#looks'), log = page.locator('#log');
    await page.locator('#looks-tab').click();
    await looks.getByRole('heading', { name: 'Your looks' }).waitFor();
    assert.equal(await looks.getByRole('list', { name: 'Looks that come with Bardi' }).locator('li').count(), 5);
    { // made with the chat inside the page: it goes onto the slides, and is saved only with the button
      await looks.getByRole('button', { name: 'Make a look' }).click();
      const box = page.locator('.look-maker #text');
      await box.fill('A look like a rainy night');
      await box.press('Enter');
      await until('the chat names the look', async () => await page.getByLabel('Name', { exact: true }).inputValue() === 'Rain');
      assert.match(await page.evaluate(() => prompts.at(-1)), /They are making one right now[^]*It is now: \{"name":""/);
      await page.getByRole('button', { name: 'Colours', exact: true }).click();
      assert.equal(await page.getByLabel('Colour code').inputValue(), '#0c1220');
      assert.deepEqual(saved(), []);
      await page.getByLabel('Name', { exact: true }).fill('Drizzle');
      await page.getByRole('button', { name: 'Save look' }).click();
      await until('it is saved', () => saved()[0]?.name === 'Drizzle');
      await page.locator('#welcome').waitFor({ state: 'detached' });
      assert.ok(await page.locator('#panel > #chat').count(), 'the chat is back in its panel');
      writeFileSync(join(copy, 'decks/looks.json'), '[]\n');
    }
    if (await page.locator('#chat-tab').getAttribute('aria-expanded') !== 'true') await page.locator('#chat-tab').click();
    await page.locator('#fresh').evaluate(b => b.click());
    const say = async words => { await page.locator('#text').fill(words); await page.locator('#text').press('Enter'); await page.locator('body:not(.busy)').waitFor(); };
    await say('A look like a rainy night');
    await until('the look is saved', () => saved().length === 1);
    assert.match(await page.evaluate(() => prompts.at(-1)), /^\[They have the page with their looks open[^]*Their looks now:\nnone\]/);
    await looks.getByRole('button', { name: 'Change “Rain”' }).waitFor();
    await log.getByText('In your looks').waitFor();
    assert.ok(!(await log.innerText()).includes('"bg"'), 'nobody sees the block');
    const first = saved()[0].look;
    await say('A look with a warmer accent');
    await until('the new version took its place', () => saved().length === 1 && saved()[0].look !== first);
    assert.match(await page.evaluate(() => prompts.at(-1)), /\{"name":"Rain","bg":"#0c1220"/);
    assert.equal(saved()[0].look.slice(0, 11), first.slice(0, 11), 'it is the same look');
    await log.getByRole('button', { name: 'Use this version' }).click();
    await until('the first version is back', () => saved()[0].look === first);
    // changed by hand, so the chat asks first
    await looks.getByRole('button', { name: 'Change “Rain”' }).click();
    await page.getByLabel('Colour code').fill('#331100');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await until('changed by hand', () => saved()[0].look !== first);
    const hand = saved()[0].look;
    await page.locator('#welcome').waitFor({ state: 'detached' });
    await say('A look like a rainy night');
    await log.getByRole('button', { name: 'Use this version' }).last().waitFor();
    assert.equal(saved()[0].look, hand);
    // Bardi is opened again with this chat on screen: everything in the top bar still works
    await page.reload();
    await page.locator('#looks-tab').click();
    await looks.getByRole('button', { name: 'Change “Rain”' }).waitFor();
    await page.locator('#store-tab').click();
    await page.locator('#store').waitFor();
    await page.locator('#looks-tab').click();
    await page.locator('#chat-tab').click();
    await log.getByRole('button', { name: 'Use this version' }).last().waitFor();
    // worn by a new mirage from its menu
    await looks.getByRole('button', { name: 'More for “Rain”' }).click();
    await page.getByRole('menuitem', { name: 'New mirage with it' }).click();
    await page.getByLabel('Title').fill('Umbrellas');
    await page.getByRole('button', { name: 'Next' }).click();
    assert.ok(await page.locator('.looks label', { hasText: 'Rain' }).locator('input').isChecked());
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Create mirage' }).click();
    await until('the mirage wears it', () => deck('umbrellas') && text('umbrellas').includes(`data-look="${hand}"`));
    await looks.waitFor({ state: 'hidden' });
    await library.locator('.kit-strip .kit-tile').first().waitFor();
    writeFileSync(join(copy, 'decks/looks.json'), '[]\n');
    await page.context().close();
  }
  { // looks in the store: found with the filter, seen on real slides, added under a new id, and one's own sent from the page with the looks
    const word = (id, tone) => `mine-${id}-0d1326eaf1ff${tone}${tone}1a0610a9c4e6ffb35c-f8f7f3161412a81d5affc2d81a0d0b24507e8a4b00-archivo-800-72-45`, rain = word('rain01', 'ff4f8b'), own = word('owned1', '7fe3e8');
    writeFileSync(join(copy, 'decks/looks.json'), JSON.stringify([{ name: 'Rain', look: own }]));
    const { page } = await open(), shop = page.locator('#store'), shown = () => shop.locator('.grid > li:visible').count(), saved = () => JSON.parse(readFileSync(join(copy, 'decks/looks.json'), 'utf8')), sent = [], button = name => shop.getByRole('button', { name, exact: true });
    const item = (id, title, more) => ({ id, title, about: '', author: '@ann', object: 'o' + id, downloads: 0, at: `2026-01-0${id}`, ...more });
    let given = null, old = false;
    await page.route('https://bardi-*.workers.dev/**', route => {
      const url = new URL(route.request().url()), body = route.request().postData();
      const answer = { '/store': [item(1, 'Tides', { slides: 3, view: HOME + 'none' })], '/store/looks': [item(2, 'Rain', { look: rain })], '/store/source': { name: 'Rain', look: rain }, '/report': {},
        '/token': { session: 's', token: `a.${Buffer.from(JSON.stringify({ exp: 4e9 })).toString('base64')}.c` }, '/store/look': {}, '/store/mine': { keeper: false, own: [], waiting: [], reports: [], looks: { own: given ? [item(3, given.title, { path: 'looks/owned1', waiting: true, live: false, look: given.look })] : [], waiting: [] } } }[url.pathname];
      if (body && url.pathname !== '/token') sent.push([url.pathname, JSON.parse(body)]);
      if (url.pathname === '/store/look' && body) given = JSON.parse(body);
      return route.fulfill({ status: !answer || old && url.pathname === '/store/looks' ? 404 : 200, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*, Authorization', 'Access-Control-Allow-Methods': '*' }, json: answer || {} });
    });
    await page.locator('#store-tab').click();
    await shop.locator('.card').nth(1).waitFor();
    assert.equal(await shown(), 2);
    await button('Looks').click();
    assert.equal(await shown(), 1);
    await button('Dunes').click();
    await shop.getByText('No dunes here yet.').waitFor();
    await button('Looks').click();
    await shop.locator('.card:visible').click();
    const slide = shop.frameLocator('.try-on iframe');
    await slide.locator(`html[data-look="${rain}"]`).waitFor({ state: 'attached' });
    await button('Report this look').click();
    await shop.getByLabel('What is wrong with it?').fill('Too bright');
    await button('Send').click();
    await shop.getByText('Your report was sent').waitFor();
    assert.deepEqual(sent.pop(), ['/report', { object: 'o2', why: 'Too bright' }]);
    await button('Add to my looks').click();
    await button('See your looks').waitFor();
    assert.deepEqual(saved().map(l => l.name), ['Rain', 'Rain 2'], 'a name that is taken gets a number');
    assert.equal(saved()[0].look, own);
    assert.ok(saved()[1].look !== rain && saved()[1].look.slice(11) === rain.slice(11), 'the same look with an id of its own');
    await button('See your looks').click();
    // sending one's own needs an account
    const offer = async () => { await page.locator('#looks').getByRole('button', { name: 'More for “Rain”' }).click(); await page.getByRole('menuitem', { name: 'Put it in the store' }).click(); };
    await offer();
    await button('Sign in first').waitFor();
    await page.evaluate(() => localStorage.setItem('user', JSON.stringify({ id: 'u', email: 'a@example.com', session: 's', backup: false, me: { username: 'ann', name: 'Ann' } })));
    old = true; // a service from before looks
    await page.reload();
    await page.locator('#store-tab').click();
    await shop.locator('.card').first().waitFor();
    assert.equal(await shown(), 1, 'the mirages are still there');
    await page.locator('#looks-tab').click();
    await offer();
    await shop.getByText('Everyone sees “Made by @ann”.').waitFor();
    await shop.getByLabel('About the look').fill('For the night');
    await shop.getByRole('checkbox').check();
    await button('Send for approval').click();
    await shop.getByText('“Rain” is waiting for approval.').waitFor();
    assert.deepEqual(sent.pop(), ['/store/look', { look: own, title: 'Rain', about: 'For the night' }]);
    await button('← Your looks').click();
    await page.locator('#looks').waitFor();
    writeFileSync(join(copy, 'decks/looks.json'), '[]\n');
    await page.context().close();
  }
  assert.deepEqual(errors, []);
  console.log('app ok');
} finally {
  await browser.close();
  server.kill();
  rmSync(copy, { recursive: true, force: true });
}
