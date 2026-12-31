import assert from 'node:assert/strict';
import { fromPowerPoint } from '../ui/pptx.js';
import { rels, zip } from './zip.mjs';

const run = (words, look = '') => `<a:r><a:rPr lang="en-US"${look}/><a:t>${words}</a:t></a:r>`, para = (words, set = '') => `<a:p>${set}${words.startsWith('<') ? words : run(words)}<a:endParaRPr/></a:p>`;
const box = (type, ...paras) => `<p:sp><p:nvSpPr><p:cNvPr id="2" name="x"/><p:cNvSpPr/><p:nvPr>${type === null ? '' : `<p:ph${type && ` type="${type}"`}/>`}</p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/>${paras.join('')}</p:txBody></p:sp>`;
const pic = (id, more = '', cut = '') => `<p:pic><p:nvPicPr><p:cNvPr id="4" name="Picture 1" descr="A &quot;red&quot; cat"/><p:cNvPicPr/><p:nvPr>${more}</p:nvPr></p:nvPicPr><p:blipFill><a:blip r:embed="${id}"/>${cut}</p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="6096000" cy="3048000"/></a:xfrm></p:spPr></p:pic>`;
const frame = (kind, inner = '') => `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="5" name="x"/></p:nvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/${kind}">${inner}</a:graphicData></a:graphic></p:graphicFrame>`;
/** A file with these slides: each is its shapes, or { shapes, set, links }. */
const file = (list, more = {}) => {
  const files = { 'ppt/presentation.xml': `<p:presentation><p:sldIdLst>${list.map((_, k) => `<p:sldId id="${k + 256}" r:id="r${k}"/>`).join('')}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`, 'ppt/_rels/presentation.xml.rels': rels(Object.fromEntries(list.map((_, k) => [`r${k}`, `slides/slide${k + 1}.xml`]))), ...more };
  list.forEach((s, k) => {
    const { shapes, set = '', links = {} } = typeof s === 'string' ? { shapes: s } : s;
    files[`ppt/slides/slide${k + 1}.xml`] = `<p:sld xmlns:a="x"${set}><p:cSld><p:spTree>${shapes}</p:spTree></p:cSld></p:sld>`;
    files[`ppt/slides/_rels/slide${k + 1}.xml.rels`] = rels(links);
  });
  return zip(files);
};
const convert = (...slides) => fromPowerPoint(file(slides)), parts = html => html.match(/<section[^]*?<\/section>/g);

// titles, levels, bold, and everything escaped
let deck = await convert(box('ctrTitle', para('Tea &amp; &lt;script&gt;alert(1)&lt;/script&gt;')) + box('subTitle', para('Slowly')),
  box('title', para('Leaves')) + box('', para(run('Green', ' b="1"') + run(' tea')), para('Sencha', '<a:pPr lvl="1"/>'), para('Black')) + box('sldNum', para('2')));
let [one, two] = parts(deck.html);
assert.ok(one.includes('<h1') && one.includes('Tea &amp; &lt;script&gt;alert(1)&lt;/script&gt;</h1>') && one.includes('Slowly</p>'));
assert.ok(two.includes('Leaves</h2>') && two.includes('<ul><li><b>Green</b> tea<ul><li>Sencha</li></ul></li><li>Black</li></ul>'), two);
assert.ok(deck.html.includes('<title>Tea &amp; &lt;script') && deck.html.includes('<span id="tot">02</span>') && deck.html.includes('<html lang="en">'));
assert.deepEqual([/ on\w+=/.test(deck.html.replace(/<title>.*/, '')) || deck.html.match(/<script(?! src="\.\.\/engine\/)/)?.length || 0, deck.missing, deck.full, Object.keys(deck.images)], [0, [], [], []], 'a converted deck holds no code');
assert.ok(parts((await convert(box('title', para('T')) + box('', para('" onload="x', ''), para('b')))).html)[0].includes('&quot; onload'));

// numbers, line breaks, and a text box without bullets
[one] = parts((await convert(box('', para('Third', '<a:pPr><a:buAutoNum type="arabicPeriod" startAt="3"/></a:pPr>'), para('Fourth', '<a:pPr><a:buAutoNum type="arabicPeriod"/></a:pPr>')) + box(null, para(`${run('One')}<a:br/>${run('two')}`), para('three')))).html);
assert.ok(one.includes('<ol start="3"><li>Third</li><li>Fourth</li></ol>') && one.includes('<p>One<br>two</p><p>three</p>'), one);

// tables
const cell = (words, set = '') => `<a:tc${set}><a:txBody><a:bodyPr/>${para(words)}</a:txBody><a:tcPr/></a:tc>`;
[one] = parts((await convert(frame('table', `<a:tbl><a:tblPr firstRow="1"/><a:tr h="1">${cell('City', ' gridSpan="2"')}${cell('x', ' hMerge="1"')}</a:tr><a:tr h="1">${cell('Cairo')}${cell('25')}</a:tr></a:tbl>`))).html);
assert.ok(one.includes('<thead><tr><th colspan="2">City</th></tr></thead><tbody><tr style="--i:1"><td>Cairo</td><td>25</td></tr></tbody>'), one);
for (const n of ['100000000', '-5', 'x']) assert.equal((await convert(frame('table', `<a:tbl><a:tr h="1">${cell('Wide', ` gridSpan="${n}" rowSpan="${n}"`)}</a:tr></a:tbl>`))).full.length, 0, n);

// pictures: one file for a picture used twice, cropped, described; notes and hidden slides
const links = { p: '../media/image1.png', w: '../media/image2.wmf', n: '../notesSlides/notesSlide1.xml' };
deck = await fromPowerPoint(file([{ shapes: box('title', para('My cat')) + pic('p') + pic('p', '', '<a:srcRect l="25000" r="25000"/>'), links }, { shapes: pic('w') + pic('p', '<a:videoFile r:link="v"/>') + frame('chart') + frame('chart') + frame('diagram'), set: ' show="0"', links: { p: links.p, w: links.w } }],
  { 'ppt/media/image1.png': 'png', 'ppt/media/image2.wmf': 'wmf', 'ppt/notesSlides/notesSlide1.xml': `<p:notes>${box('body', para('Say &lt;hi&gt;'), para('Then stop'))}${box('sldNum', para('1'))}</p:notes>` }));
[one, two] = parts(deck.html);
const [name] = Object.keys(deck.images);
assert.deepEqual([Object.keys(deck.images).length, atob(deck.images[name])], [1, 'png']);
assert.equal(one.split(`src="${name.slice(6)}"`).length, 3);
assert.ok(one.includes('alt="A &quot;red&quot; cat"') && one.includes('class="crop"') && one.includes('width:200%;height:100%;left:-50%'), one);
assert.match(one, /<aside class="notes" hidden>Say &lt;hi&gt;\nThen stop<\/aside>\s*<\/section>$/);
assert.ok(two.includes(' data-skip>') && !one.includes('data-skip'));
assert.deepEqual(deck.missing, [{ slide: 2, what: ['a picture Bardi cannot show', 'a video', '2 charts', 'a SmartArt drawing'] }]);

// a full slide gets smaller text, and says so when even that is too much
const many = n => box('title', para('Full')) + box('', ...Array.from({ length: n }, () => para('A sentence that is about as long as the ones on real slides are.')));
const size = html => +/--size:(\d+)px/.exec(html)[1];
const [few, more, most] = [await convert(many(3)), await convert(many(14)), await convert(many(60))];
assert.ok(size(few.html) > size(more.html) && size(more.html) >= size(most.html));
assert.deepEqual([few.full, more.full, most.full], [[], [], [1]]);

// Arabic runs from right to left
assert.ok((await convert(box('title', para('قهوة الصباح')))).html.includes('<html lang="ar" dir="rtl">'));

// files that do not open say why
const fails = (bytes, why) => assert.rejects(fromPowerPoint(bytes), why);
await fails(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]), /password.*\.ppt/);
await fails(new Uint8Array(50), /damaged/);
await fails(zip({ 'word/document.xml': '<w:p/>' }), /not a PowerPoint file/);
await fails(file([]), /no slides/);
console.log('pptx ok');
