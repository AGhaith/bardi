import assert from 'node:assert/strict';
import { fromPowerPoint } from '../ui/pptx.js';
import { rels, zip } from './zip.mjs';

const run = (words, look = '') => `<a:r><a:rPr lang="en-US"${look}/><a:t>${words}</a:t></a:r>`, para = (words, set = '') => `<a:p>${set}${words.startsWith('<') ? words : run(words)}<a:endParaRPr/></a:p>`;
const box = (type, ...paras) => `<p:sp><p:nvSpPr><p:cNvPr id="2" name="x"/><p:cNvSpPr/><p:nvPr>${type === null ? '' : `<p:ph${type && ` type="${type}"`}/>`}</p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/>${paras.join('')}</p:txBody></p:sp>`;
const pic = (id, more = '', cut = '') => `<p:pic><p:nvPicPr><p:cNvPr id="4" name="Picture 1" descr="A &quot;red&quot; cat"/><p:cNvPicPr/><p:nvPr>${more}</p:nvPr></p:nvPicPr><p:blipFill><a:blip r:embed="${id}"/>${cut}</p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="6096000" cy="3048000"/></a:xfrm></p:spPr></p:pic>`;
const frame = (kind, inner = '') => `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="5" name="x"/></p:nvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/${kind}">${inner}</a:graphicData></a:graphic></p:graphicFrame>`;
/** A file with these slides: each is its shapes, or { shapes, bg, set, links }. */
const file = (list, more = {}) => {
  const files = { 'ppt/presentation.xml': `<p:presentation><p:sldIdLst>${list.map((_, k) => `<p:sldId id="${k + 256}" r:id="r${k}"/>`).join('')}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`, 'ppt/_rels/presentation.xml.rels': rels(Object.fromEntries(list.map((_, k) => [`r${k}`, `slides/slide${k + 1}.xml`]))), ...more };
  list.forEach((s, k) => {
    const { shapes, bg = '', set = '', links = {} } = typeof s === 'string' ? { shapes: s } : s;
    files[`ppt/slides/slide${k + 1}.xml`] = `<p:sld xmlns:a="x"${set}><p:cSld>${bg}<p:spTree>${shapes}</p:spTree></p:cSld></p:sld>`;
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

// the background of the slide, of its layout or of the theme, with what the template draws on it, and words that can be read there
const flat = c => `<a:solidFill><a:srgbClr val="${c}"/></a:solidFill>`, set = inner => `<p:bg><p:bgPr>${inner}<a:effectLst/></p:bgPr></p:bg>`, spot = (x, y, w, h) => `<a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>`;
const themed = (slides, layout = '', master = '<p:bg><p:bgRef idx="1002"><a:schemeClr val="bg1"/></p:bgRef></p:bg>', shapes = '') => fromPowerPoint(file(slides.map(s => ({ ...s, links: { l: '../slideLayouts/slideLayout1.xml', p: '../media/image1.png' } })), {
  'ppt/media/image1.png': 'png', 'ppt/slideLayouts/slideLayout1.xml': `<p:sldLayout><p:cSld>${layout}<p:spTree/></p:cSld></p:sldLayout>`, 'ppt/slideLayouts/_rels/slideLayout1.xml.rels': rels({ m: '../slideMasters/slideMaster1.xml' }),
  'ppt/slideMasters/slideMaster1.xml': `<?xml version="1.0"?><p:sldMaster><p:cSld>${master}<p:spTree>${shapes}</p:spTree></p:cSld><p:clrMap bg1="dk1" tx1="lt1"/><p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr><a:solidFill><a:schemeClr val="tx1"/></a:solidFill></a:defRPr></a:lvl1pPr></p:titleStyle></p:txStyles></p:sldMaster>`,
  'ppt/slideMasters/_rels/slideMaster1.xml.rels': rels({ t: '../theme/theme1.xml' }),
  'ppt/theme/theme1.xml': `<a:theme><a:themeElements><a:clrScheme><a:dk1><a:srgbClr val="102030"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:accent1><a:srgbClr val="FFCC00"/></a:accent1></a:clrScheme><a:fmtScheme><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:gradFill><a:gsLst><a:gs pos="0"><a:schemeClr val="phClr"/></a:gs><a:gs pos="100000"><a:srgbClr val="000000"/></a:gs></a:gsLst><a:lin ang="5400000"/></a:gradFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>` }));
const words = { shapes: box('title', para('Night')) + box('', para('One'), para('Two')) };
deck = await themed([words, words, { ...words, bg: set(flat('FFFFFF')) }]);
assert.ok(deck.html.includes('{ background: linear-gradient(180deg, #102030 0%, #000000 100%) #ffffff; }'), deck.html);
assert.deepEqual([...deck.html.matchAll(/class="slide brought back (back-\d)/g)].map(m => m[1]), ['back-1', 'back-1', 'back-2'], 'slides with the same background share it');
assert.ok(/\.back-1, [^}]*--fg: #ffffff;[^}]*--accent: #ffcc00;/.test(deck.html) && /\.back-2, [^}]*--bg: #ffffff; --fg: #12120f;/.test(deck.html), 'white words would be lost on white');
assert.ok((await themed([words], set(flat('AA0000')))).html.includes('{ background: #aa0000; }'), 'the layout comes before the master');
const whole = spot(0, 0, 12192000, 6858000), photo = pic('p').replace(/<a:xfrm>.*<\/a:xfrm>/, whole), wave = `<p:sp><p:nvSpPr><p:cNvPr id="9" name="Wave"/></p:nvSpPr><p:spPr>${spot(0, 6000000, 12192000, 858000)}<a:custGeom><a:pathLst><a:path w="10" h="10"><a:moveTo><a:pt x="0" y="5"/></a:moveTo><a:lnTo><a:pt x="10" y="0"/></a:lnTo><a:lnTo><a:pt x="10" y="10"/></a:lnTo><a:close/></a:path></a:pathLst></a:custGeom>${flat('00FF00')}</p:spPr></p:sp>`;
deck = await themed([{ shapes: photo + words.shapes }, { shapes: photo }], '', undefined, wave);
const drawing = Object.keys(deck.images).find(n => n.endsWith('.svg'));
assert.ok(atob(deck.images[drawing]).includes('d="M0 429000L12192000 0L12192000 858000Z" fill="#00ff00"'), atob(deck.images[drawing]));
[one, two] = parts(deck.html);
assert.ok(!one.includes('<img') && two.includes('<img') && deck.html.includes(`url("${Object.keys(deck.images).find(n => n.endsWith('.png')).slice(6)}") 0px 0px / 1920px 1080px no-repeat, url("${drawing.slice(6)}") 0 0 / 100% 100%`), 'a photo behind words is a background, alone it is a picture');
assert.deepEqual(deck.missing, []);

// files that do not open say why
const fails = (bytes, why) => assert.rejects(fromPowerPoint(bytes), why);
await fails(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]), /password.*\.ppt/);
await fails(new Uint8Array(50), /damaged/);
await fails(zip({ 'word/document.xml': '<w:p/>' }), /not a PowerPoint file/);
await fails(file([]), /no slides/);
console.log('pptx ok');
