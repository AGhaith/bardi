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
const plain = html => html.replace(/ style="[^"]*"/g, '');
assert.ok(one.includes('<h1') && one.includes('Tea &amp; &lt;script&gt;alert(1)&lt;/script&gt;</h1>') && plain(one).includes('<div>Slowly</div>'));
assert.ok(two.includes('Leaves</h2>') && plain(two).includes('<div data-b="•">Green<span> tea</span></div><div data-b="•">Sencha</div><div data-b="•">Black</div>') && !plain(two).includes('>2<'), two);
assert.match(two, /font-weight:700[^>]*><div data-b="•"[^>]*>Green<span style="font-weight:400">/);
assert.ok(deck.html.includes('<title>Tea &amp; &lt;script') && deck.html.includes('<span id="tot">02</span>') && deck.html.includes('<html lang="en">'));
assert.deepEqual([/ on\w+=/.test(deck.html.replace(/<title>.*/, '')) || deck.html.match(/<script(?! src="\.\.\/engine\/)/)?.length || 0, deck.missing, Object.keys(deck.images)], [0, [], []], 'a converted deck holds no code');
assert.ok(parts((await convert(box('title', para('T')) + box('', para('" onload="x', ''), para('b')))).html)[0].includes('&quot; onload'));

// numbers, line breaks, and a text box without bullets
[one] = parts((await convert(box('', para('Third', '<a:pPr><a:buAutoNum type="arabicPeriod" startAt="3"/></a:pPr>'), para('Fourth', '<a:pPr><a:buAutoNum type="arabicPeriod"/></a:pPr>')) + box(null, para(`${run('One')}<a:br/>${run('two')}`), para('three')))).html);
assert.ok(plain(one).includes('<div data-b="3.">Third</div><div data-b="4.">Fourth</div>') && plain(one).includes('<div>One<br>two</div><div>three</div>'), one);

// tables
const cell = (words, set = '') => `<a:tc${set}><a:txBody><a:bodyPr/>${para(words)}</a:txBody><a:tcPr/></a:tc>`;
[one] = parts((await convert(frame('table', `<a:tbl><a:tblPr firstRow="1"/><a:tr h="1">${cell('City', ' gridSpan="2"')}${cell('x', ' hMerge="1"')}</a:tr><a:tr h="1">${cell('Cairo')}${cell('25')}</a:tr></a:tbl>`))).html);
assert.ok(plain(one).includes('<tr><th colspan="2"><div>City</div></th></tr><tr><td><div>Cairo</div></td><td><div>25</div></td></tr>'), one);
for (const n of ['100000000', '-5', 'x']) assert.ok(!/span="\d{3}/.test((await convert(frame('table', `<a:tbl><a:tr h="1">${cell('Wide', ` gridSpan="${n}" rowSpan="${n}"`)}</a:tr></a:tbl>`))).html), n);

// pictures: one file for a picture used twice, cropped, described; notes and hidden slides
const links = { p: '../media/image1.png', w: '../media/image2.wmf', n: '../notesSlides/notesSlide1.xml' };
deck = await fromPowerPoint(file([{ shapes: box('title', para('My cat')) + pic('p') + pic('p', '', '<a:srcRect l="25000" r="25000"/>'), links }, { shapes: pic('w') + pic('p', '<a:videoFile r:link="v"/>') + frame('chart') + frame('chart') + frame('diagram'), set: ' show="0"', links: { p: links.p, w: links.w } }],
  { 'ppt/media/image1.png': 'png', 'ppt/media/image2.wmf': 'wmf', 'ppt/notesSlides/notesSlide1.xml': `<p:notes>${box('body', para('Say &lt;hi&gt;'), para('Then stop'))}${box('sldNum', para('1'))}</p:notes>` }));
[one, two] = parts(deck.html);
const [name] = Object.keys(deck.images);
assert.deepEqual([Object.keys(deck.images).length, atob(deck.images[name])], [1, 'png']);
assert.equal(one.split(`src="${name.slice(6)}"`).length, 3);
assert.ok(one.includes('alt="A &quot;red&quot; cat"') && one.includes('class="crop"') && one.includes('width:200%;height:100%;left:-50%;top:0%') && one.includes('left:0px;top:0px;width:960px;height:480px'), one);
assert.match(one, /<aside class="notes" hidden>Say &lt;hi&gt;\nThen stop<\/aside>\s*<\/section>$/);
assert.ok(two.includes(' data-skip>') && !one.includes('data-skip'));
assert.deepEqual(deck.missing, [{ slide: 2, what: ['a picture Bardi cannot show', 'a video', '2 charts', 'a SmartArt drawing'] }]);

// everything is where PowerPoint has it: 2 pixels for a point, and in the middle of the stage for a slide of another shape
const shape = (at, inner = '', kind = 'rect', turn = '') => `<p:sp><p:nvSpPr><p:cNvPr id="7" name="Shape"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm${turn}><a:off x="${at[0]}" y="${at[1]}"/><a:ext cx="${at[2]}" cy="${at[3]}"/></a:xfrm><a:prstGeom prst="${kind}"/><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="0000FF"/></a:solidFill><a:tailEnd type="triangle"/></a:ln></p:spPr>${inner}</p:sp>`;
const group = (inner, turn = '') => `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="8" name="Group"/></p:nvGrpSpPr><p:grpSpPr><a:xfrm${turn}><a:off x="1270000" y="0"/><a:ext cx="2540000" cy="2540000"/><a:chOff x="0" y="0"/><a:chExt cx="1270000" cy="1270000"/></a:xfrm></p:grpSpPr>${inner}</p:grpSp>`;
const said = '<p:txBody><a:bodyPr lIns="127000" tIns="0" rIns="0" bIns="0" anchor="ctr"/><a:p><a:pPr algn="r"/><a:r><a:rPr sz="2000"/><a:t>Here</a:t></a:r></a:p></p:txBody>';
[one] = parts((await convert(shape([635000, 1270000, 2540000, 1270000], said) + shape([0, 0, 1270000, 0], '', 'line'))).html);
assert.ok(one.includes('left:100px;top:200px;width:400px;height:200px') && one.includes('padding:0px 0px 0px 20px;justify-content:center') && /font-size:40px;[^"]*text-align:right/.test(one), one);
assert.ok(one.includes('d="M0 0L400 0L400 200L0 200Z" fill="#ff0000" stroke="#0000ff" stroke-width="2"') && one.match(/fill="#0000ff"/g).length === 1, 'a line has a tip, a box has none');
[one] = parts((await convert(group(shape([127000, 127000, 127000, 254000]) + shape([381000, 127000, 127000, 254000], '', 'ellipse')) + group(shape([0, 0, 1270000, 635000], said), ' rot="5400000"'))).html);
assert.ok(one.includes('left:240px;top:40px;width:120px;height:80px') && one.match(/class="piece"/g).length === 2, 'a group is made larger, and its drawings are one piece');
assert.ok(one.includes('rotate(90)') && one.includes('transform:rotate(90deg)'), one);
const square = await fromPowerPoint(file([shape([0, 0, 9144000, 6858000])], { 'ppt/presentation.xml': '<p:presentation><p:sldId id="1" r:id="r0"/><p:sldSz cx="9144000" cy="6858000"/></p:presentation>' }));
assert.ok(square.html.includes('class="sheet" style="left:240px;top:0px;width:1440px;height:1080px"'), square.html);
assert.deepEqual((await convert(shape([0, 0, 9, 9], '', 'noSuchShape'))).missing, [{ slide: 1, what: ['a drawn shape'] }]);

// SmartArt comes from the drawing that PowerPoint keeps beside it
const art = `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="5" name="x"/></p:nvGraphicFramePr><p:xfrm><a:off x="1270000" y="0"/><a:ext cx="1270000" cy="1270000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/diagram"><dgm:relIds r:dm="d"/></a:graphicData></a:graphic></p:graphicFrame>`;
deck = await fromPowerPoint(file([{ shapes: art, links: { d: '../diagrams/data1.xml', e: '../diagrams/drawing1.xml' } }], { 'ppt/diagrams/data1.xml': '<dgm:dataModel><dsp:dataModelExt relId="e"/></dgm:dataModel>',
  'ppt/diagrams/drawing1.xml': `<dsp:drawing><dsp:spTree>${shape([127000, 0, 635000, 635000], said).replace(/p:/g, 'dsp:')}</dsp:spTree></dsp:drawing>` }));
assert.ok(deck.html.includes('left:220px;top:0px;width:100px;height:100px') && plain(deck.html).includes('<div>Here</div>'), deck.html);
assert.deepEqual(deck.missing, []);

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
assert.deepEqual([...deck.html.matchAll(/class="slide brought (back-\d)/g)].map(m => m[1]), ['back-1', 'back-1', 'back-2'], 'slides with the same background share it');
assert.ok(/color:#ffffff[^>]*>Night/.test(deck.html) && /\.back-1, [^}]*--fg: #ffffff;[^}]*--accent: #ffcc00;/.test(deck.html) && /\.back-2, [^}]*--bg: #ffffff; --fg: #12120f;/.test(deck.html), 'white words would be lost on white');
assert.ok((await themed([words], set(flat('AA0000')))).html.includes('{ background: #aa0000; }'), 'the layout comes before the master');
const whole = spot(0, 0, 12192000, 6858000), photo = pic('p').replace(/<a:xfrm>.*<\/a:xfrm>/, whole), wave = `<p:sp><p:nvSpPr><p:cNvPr id="9" name="Wave"/></p:nvSpPr><p:spPr>${spot(0, 6000000, 12192000, 858000)}<a:custGeom><a:pathLst><a:path w="10" h="10"><a:moveTo><a:pt x="0" y="5"/></a:moveTo><a:lnTo><a:pt x="10" y="0"/></a:lnTo><a:lnTo><a:pt x="10" y="10"/></a:lnTo><a:close/></a:path></a:pathLst></a:custGeom>${flat('00FF00')}</p:spPr></p:sp>`;
deck = await themed([{ shapes: photo + words.shapes }, { shapes: photo }], '', undefined, wave);
const drawing = Object.keys(deck.images).find(n => n.endsWith('.svg'));
assert.ok(atob(deck.images[drawing]).includes('d="M0 67.56L1920 0L1920 135.12Z" fill="#00ff00"'), atob(deck.images[drawing]));
[one, two] = parts(deck.html);
assert.ok(one.includes('<img') && two.includes('<img') && deck.html.includes(`url("${drawing.slice(6)}") 0 0 / 100% 100%`));
assert.deepEqual(deck.missing, []);

// files that do not open say why
const fails = (bytes, why) => assert.rejects(fromPowerPoint(bytes), why);
await fails(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]), /password.*\.ppt/);
await fails(new Uint8Array(50), /damaged/);
await fails(zip({ 'word/document.xml': '<w:p/>' }), /not a PowerPoint file/);
await fails(file([]), /no slides/);
console.log('pptx ok');
