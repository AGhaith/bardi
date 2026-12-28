import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { fromPaths, office, safeName, tell, unzip, used } from '../ui/attach.js';

const zip = files => { // the smallest zip that Office files need
  const parts = [], list = []; let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name), raw = Buffer.from(text), body = deflateRawSync(raw), head = Buffer.alloc(30), row = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50); head.writeUInt16LE(8, 8); head.writeUInt32LE(body.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(n.length, 26);
    row.writeUInt32LE(0x02014b50); row.writeUInt16LE(8, 10); row.writeUInt32LE(body.length, 20); row.writeUInt32LE(raw.length, 24); row.writeUInt16LE(n.length, 28); row.writeUInt32LE(at, 42);
    parts.push(head, n, body); list.push(row, n); at += 30 + n.length + body.length;
  }
  const middle = Buffer.concat(list), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(middle.length, 12); end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, middle, end]));
};
const rels = o => `<Relationships>${Object.entries(o).map(([id, to]) => `<Relationship Id="${id}" Target="${to}"/>`).join('')}</Relationships>`;

const deck = await unzip(zip({
  'ppt/presentation.xml': '<p:sldIdLst><p:sldId id="1" r:id="r2"/><p:sldId id="2" r:id="r1"/></p:sldIdLst>', 'ppt/_rels/presentation.xml.rels': rels({ r1: 'slides/slide1.xml', r2: 'slides/slide2.xml' }),
  'ppt/slides/slide1.xml': '<a:p><a:r><a:t>Last</a:t></a:r></a:p>', 'ppt/slides/slide2.xml': '<a:p><a:r><a:t>Tea &amp; </a:t></a:r><a:r><a:t>milk &#x2615;</a:t></a:r></a:p><a:p/>',
  'ppt/slides/_rels/slide2.xml.rels': rels({ a: '../media/image1.png', b: '../notesSlides/notesSlide1.xml' }), 'ppt/notesSlides/notesSlide1.xml': '<a:p><a:t>Slowly</a:t></a:p><a:p><a:t>1</a:t></a:p>', 'ppt/media/image1.png': 'x', 'ppt/media/a.emf': 'x' }));
assert.deepEqual(await office('t.pptx', deck), { text: '## Slide 1\nTea & milk ☕\nPictures: image1.png\nSpeaker notes: Slowly\n\n## Slide 2\nLast', pictures: ['ppt/media/image1.png'] }, 'slides in the order they are shown');
assert.equal((await office('t.docx', await unzip(zip({ 'word/document.xml': '<w:p><w:r><w:t xml:space="preserve">One </w:t><w:tab/><w:t>two</w:t></w:r></w:p><w:p><mc:Fallback><w:t>twice</w:t></mc:Fallback><w:t>three</w:t></w:p>' })))).text, 'One  two\nthree');
assert.equal((await office('t.xlsx', await unzip(zip({ 'xl/workbook.xml': '<sheets><sheet name="Birds" r:id="r1"/></sheets>', 'xl/_rels/workbook.xml.rels': rels({ r1: '/xl/worksheets/sheet1.xml' }), 'xl/sharedStrings.xml': '<sst><si><t>heron</t></si></sst>',
  'xl/worksheets/sheet1.xml': '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"/><c r="C1"><v>47</v></c></row><row r="2"><c r="B2" t="inlineStr"><is><t>x</t></is></c></row>' })))).text, '## Sheet Birds\nheron\t\t47\n\tx');
await assert.rejects(unzip(new Uint8Array(50)), /Not a zip/);

assert.equal(safeName('../../My talk: final (2).PPTX'), 'My-talk-final-2.PPTX');
assert.equal(safeName('...'), 'file');
assert.equal(safeName('قطط جميلة.png'), 'قطط-جميلة.png');
assert.ok(safeName(`${'a'.repeat(300)}.jpeg`).length < 70);

const cat = { id: 'k1', name: 'Cat.png', kind: 'picture', main: 'Cat.png', parts: ['Cat.png'] }, clip = { id: 'k2', name: 'c.mp4', kind: 'video', main: 'c.mp4', parts: ['still-1.jpg'], about: 'a video' };
assert.equal(tell([]), '');
assert.ok(tell([cat, clip]).includes('.attached/k2/still-1.jpg') && tell([cat, clip]).includes('img/k2-c.mp4') && !tell([cat, clip]).includes('img/k2-still'));
assert.ok(!tell([{ id: 'k3', name: 'a.pdf', kind: 'file', main: 'a.pdf', parts: ['a.pdf'] }]).includes('img/'));
assert.deepEqual(used([cat, clip], '<img src="img/k1-Cat.png">'), [['k1/Cat.png', 'decks/img/k1-Cat.png']]);
assert.equal(used([{ ...cat, main: 'é.png', parts: [] }], '<img src="./img/k1-%C3%A9.png">').length, 1);

// a path in a message
const saved = [], asked = [], here = { '~/My Talk': { name: 'My Talk', folder: true, files: ['notes.md', 'old/deck.pptx', 'pics/cat.png'], left: 2 }, '/tmp/a.txt': { name: 'a.txt', folder: false, files: ['a.txt'], left: 0 } };
const hands = { read: async path => path.endsWith('pptx') ? new Uint8Array(await office.sample) : new TextEncoder().encode('hello'), save: async path => { saved.push(path); },
  take: async (id, words) => { asked.push(words); if (words.startsWith('~/.ssh')) throw 'That is a hidden folder.'; const path = Object.keys(here).find(p => words.startsWith(p)); return path ? { path, ...here[path] } : null; } };
office.sample = zip({ 'ppt/presentation.xml': '<p:sldId id="1" r:id="r1"/>', 'ppt/_rels/presentation.xml.rels': '<Relationship Id="r1" Target="slides/slide1.xml"/>', 'ppt/slides/slide1.xml': '<a:p><a:t>Hi</a:t></a:p>' });
const talk = await fromPaths('Use ~/My Talk and “/tmp/a.txt”, not ~/.ssh or /no/such or and/or 1 / 2 or https://a.b/c', hands);
assert.deepEqual(talk.given.map(g => [g.name, g.kind, g.parts]), [['My Talk', 'folder', ['notes.md', 'old/deck.pptx', 'pics/cat.png', 'old/deck.pptx.parts/deck.txt']], ['a.txt', 'file', ['a.txt']]]);
assert.ok(asked.length === 4 && /“~\/.ssh” was not opened. That is a hidden folder/.test(talk.aside) && /Nothing was found on this computer at “\/no\/such”/.test(talk.aside), asked.join('|') + talk.aside);
assert.match(tell(talk.given), /a folder with 3 files. 2 more were left out[\s\S]*Its files: notes.md, old\/deck.pptx[\s\S]*img\/\w+-pics-cat.png/);
assert.deepEqual(used(talk.given, `<img src="img/${talk.given[0].id}-pics-cat.png">`), [[`${talk.given[0].id}/pics/cat.png`, `decks/img/${talk.given[0].id}-pics-cat.png`]]);
console.log('attach ok');
