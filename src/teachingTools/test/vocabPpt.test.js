'use strict';

var assert = require('node:assert/strict');
var test = require('node:test');
var Deck = require('../public/low-prep/vocab-ppt/deck.js');
var Writer = require('../public/low-prep/vocab-ppt/pptx-writer.js');
var JSZip = require('../public/vendor/jszip.min.js');

var F = Deck.FAMILY;
function familyData(extra) {
  return Object.assign({
    lessonTitle: F.lessonTitle,
    words: F.words,
    chars: Deck.extractChars(F.words).filter(function (c) { return F.chars.indexOf(c.zh) >= 0; }),
    questions: F.questions,
    patterns: F.patterns,
    modules: Deck.MODULES.map(function (m) { return { key: m.key, on: true }; }),
    opts: { 'dn-picture': { items: [Object.assign({}, F.picture)] } }
  }, extra || {});
}
function only(keys) { return Deck.MODULES.map(function (m) { return { key: m.key, on: keys.indexOf(m.key) >= 0 }; }); }
function allText(slide) {
  return slide.els.map(function (el) { return (el.paras || []).map(function (p) { return p.runs.map(function (r) { return r.t; }).join(''); }).join('\n'); }).join('\n');
}

test('pasted word lists: characters only, tab / | / comma columns and spaced pinyin', function () {
  assert.deepEqual(Deck.parseLine('爸爸'), { zh: '爸爸', py: '', en: '' });
  assert.deepEqual(Deck.parseLine('妈妈\tmāma\tmom'), { zh: '妈妈', py: 'māma', en: 'mom' });
  assert.deepEqual(Deck.parseLine('姐姐 | jiějie | older sister'), { zh: '姐姐', py: 'jiějie', en: 'older sister' });
  assert.deepEqual(Deck.parseLine('哥哥, gēge, older brother, big brother'), { zh: '哥哥', py: 'gēge', en: 'older brother, big brother' });
  assert.deepEqual(Deck.parseLine('弟弟 dì di younger brother'), { zh: '弟弟', py: 'dì di', en: 'younger brother' });
  assert.deepEqual(Deck.parseLine('口\tkǒu\t'), { zh: '口', py: 'kǒu', en: '' });
  assert.equal(Deck.parseList('爸爸\n\n  \n妈妈\n').length, 2);
});

test('importing again keeps what the teacher already typed and only fills blanks', function () {
  var list = [{ zh: '爸爸', py: 'bàba', en: '' }];
  var merged = Deck.mergeWords(list, [{ zh: '爸爸', py: 'baba', en: 'dad' }, { zh: '妈妈', py: '', en: '' }]);
  assert.deepEqual(merged, [{ zh: '爸爸', py: 'bàba', en: 'dad' }, { zh: '妈妈', py: '', en: '' }]);
});

test('practice characters come from the words, de-duplicated, with the toned syllable', function () {
  var chars = Deck.extractChars([{ zh: '爸爸', py: 'bàba' }, { zh: '妈妈', py: 'māma' }, { zh: '姐姐', py: 'jiějie' }, { zh: '弟弟', py: 'dìdi' }]);
  assert.deepEqual(chars.map(function (c) { return c.zh + c.py; }), ['爸bà', '妈mā', '姐jiě', '弟dì']);
  var more = Deck.extractChars([{ zh: '爸爸' }, { zh: '中国', py: 'Zhōngguó' }], chars);
  assert.deepEqual(more.map(function (c) { return c.zh + c.py; }), ['爸bà', '妈mā', '姐jiě', '弟dì', '中Zhōng', '国guó']);
  assert.deepEqual(Deck.syllables("nǚ'ér"), ['nǚ', 'ér']);
});

test('family example builds every module, with the review on a single slide', function () {
  var deck = Deck.build(familyData(), {});
  var count = function (m) { return deck.slides.filter(function (s) { return s.module === m; }).length; };
  assert.equal(count('new-words'), F.words.length);
  assert.equal(count('review'), 1);
  assert.equal(count('strokes'), 4, 'one stroke slide per practice character');
  ['cover', 'dn-radical', 'dn-copy', 'dn-picture', 'dn-partner', 'dn-writing', 'game-missing', 'game-reveal', 'game-fly'].forEach(function (m) {
    assert.ok(count(m) >= 1, m);
  });
  var review = deck.slides.find(function (s) { return s.module === 'review'; });
  F.words.forEach(function (w) { assert.ok(allText(review).indexOf(w.zh) >= 0, w.zh); });
  // Do Now uses the teacher's own questions and patterns.
  var partner = allText(deck.slides.find(function (s) { return s.module === 'dn-partner'; }));
  assert.ok(partner.indexOf('你家有几口人？') >= 0 && partner.indexOf('我家有___口人。') >= 0);
  var writing = allText(deck.slides.find(function (s) { return s.module === 'dn-writing'; }));
  assert.ok(writing.indexOf('你有哥哥吗') < 0, 'unticked question stays out of Write it down');
});

test('new-word slides: characters, then pinyin, then English; blanks skip their click', function () {
  var deck = Deck.build({ words: [{ zh: '妈', py: 'mā', en: 'mom' }, { zh: '爸', py: '', en: 'dad' }, { zh: '家' }], modules: only(['new-words']) });
  assert.deepEqual(deck.slides.map(Deck.steps), [2, 1, 0]);
  var ma = deck.slides[0];
  var py = ma.els.find(function (e) { return e.name === 'Pinyin'; });
  var en = ma.els.find(function (e) { return e.name === 'English'; });
  assert.deepEqual([Deck.visibleAt(py, 0), Deck.visibleAt(en, 0)], [false, false]);
  assert.deepEqual([Deck.visibleAt(py, 1), Deck.visibleAt(en, 1)], [true, false]);
  assert.deepEqual([Deck.visibleAt(py, 2), Deck.visibleAt(en, 2)], [true, true]);
  var together = Deck.build({ words: [{ zh: '妈', py: 'mā', en: 'mom' }], modules: only(['new-words']), opts: { 'new-words': { mode: 'all' } } });
  assert.equal(Deck.steps(together.slides[0]), 0);
});

test('games: missing word leaves and comes back, covers lift one per click, cards fly in one per click', function () {
  var data = familyData({ modules: only(['game-missing', 'game-reveal', 'game-fly']) });
  var deck = Deck.build(data);
  var miss = deck.slides.find(function (s) { return s.module === 'game-missing'; });
  var gone = miss.els.filter(function (e) { return (e.anims || []).some(function (a) { return a.fx === 'fadeOut'; }); });
  assert.equal(gone.length, 1, 'exactly one word disappears');
  assert.equal(Deck.steps(miss), 2);
  var reveal = deck.slides.find(function (s) { return s.module === 'game-reveal'; });
  var covers = reveal.els.filter(function (e) { return /^Cover/.test(e.name); });
  assert.equal(covers.length, F.words.length);
  assert.deepEqual(covers.map(function (c) { return c.anims[0].step; }), F.words.map(function (w, i) { return i + 1; }));
  // after click 3, covers 1–3 are gone and the rest still cover their words
  assert.deepEqual(covers.map(function (c) { return Deck.visibleAt(c, 3); }).slice(0, 5), [false, false, false, true, true]);
  var fly = deck.slides.find(function (s) { return s.module === 'game-fly'; });
  assert.equal(Deck.steps(fly), F.words.length);
});

test('apple drop: each click shakes the tree and drops one apple through the slide; blanks mixed in; review last', async function () {
  var png = { data: new Uint8Array([137, 80, 78, 71]) };
  var imgs = {}; imgs[Deck.TREE_HEX] = png; imgs[Deck.APPLE_HEX] = png;
  var data = familyData({ modules: only(['game-apple']), opts: { 'game-apple': { speed: 'fast' } } });
  var deck = Deck.build(data, { emojiImages: imgs });
  var slides = deck.slides;
  assert.equal(slides.length, 2, '10 words → 8 + 2');
  var s = slides[0];
  var words = s.els.filter(function (e) { return /^Word /.test(e.name) && !/review/.test(e.name); });
  var blanks = s.els.filter(function (e) { return /^Emoji apple blank/.test(e.name); });
  assert.equal(words.length, 8);
  assert.equal(blanks.length, 4);
  assert.equal(Deck.steps(s), 8 + 4 + 1, 'one click per apple, plus the review');
  var tree = s.els.find(function (e) { return e.name === 'Emoji tree'; });
  assert.equal(tree.anims.length, 12);
  assert.ok(tree.anims.every(function (a) { return a.fx === 'teeter'; }));
  words.forEach(function (w) {
    assert.ok(w.y >= Deck.SH, 'ends below the slide');
    assert.equal(w.anims[0].fx, 'fall');
    assert.equal(w.anims[0].dur, 1400);
    var pic = s.els.find(function (e) { return e.name === 'Emoji apple ' + w.name.slice(5); });
    assert.equal(pic.anims[0].step, w.anims[0].step, 'apple and word fall together');
    assert.equal(pic.anims[0].rise, w.anims[0].rise);
  });
  assert.ok(s.els.some(function (e) { return e.name === 'Emoji credit'; }));
  var noBlanks = Deck.build(familyData({ modules: only(['game-apple']), opts: { 'game-apple': { blanks: false, review: false } } }), { emojiImages: imgs });
  assert.equal(Deck.steps(noBlanks.slides[0]), 8);
  // Without the pictures it still makes apples out of shapes.
  var plain = Deck.build(data).slides[0];
  assert.ok(plain.els.some(function (e) { return e.name === 'Tree' && e.anims.length === 12; }));

  var buf = await Writer.buildPptx({ title: 't', slides: slides }, JSZip, 'nodebuffer');
  var zip = await JSZip.loadAsync(buf);
  var xml = await zip.file('ppt/slides/slide1.xml').async('string');
  assert.equal((xml.match(/nodeType="clickEffect"/g) || []).length, 13);
  assert.equal((xml.match(/presetID="32" presetClass="emph"/g) || []).length, 12);
  assert.ok(/<p:animRot by="120000">/.test(xml));
  assert.ok(/<p:cond delay="500"\/>/.test(xml), 'apple falls after the shake starts');
  assert.ok(/dur="1400"/.test(xml));
  assert.ok(/#ppt_y-1\.\d+/.test(xml), 'falls from above the slide');
});

test('claw machine: three prizes, buttons are triggers, the right one carries its prize to the box', async function () {
  var png = { data: new Uint8Array([137, 80, 78, 71]) };
  var imgs = {}; imgs[Deck.BOX_HEX] = png;
  F.words.forEach(function (w, i) { imgs['E' + i] = png; });
  var words = F.words.map(function (w, i) { return Object.assign({ hex: 'E' + i }, w); });
  var data = familyData({ words: words, emojiOn: true, modules: only(['game-claw']), opts: { 'game-claw': { mode: 'both' } } });
  var slides = Deck.build(data, { emojiImages: imgs }).slides;
  assert.equal(slides.length, F.words.length, 'one question per word');
  slides.forEach(function (s, si) {
    assert.equal(Deck.steps(s), 0, 'no ordinary clicks: the buttons drive it');
    var buttons = s.els.filter(function (e) { return /^button-/.test(e.key || ''); });
    assert.equal(buttons.length, 3);
    var correct = s.els.find(function (e) { return e.name === 'Correct'; });
    assert.equal(correct.anims.length, 1);
    assert.equal(Deck.visibleAt(correct, 0), false, 'the praise waits for the right button');
    var right = correct.anims[0].on;
    var prizes = s.els.filter(function (e) { return /^Prize /.test(e.name); });
    assert.equal(prizes.length, 3);
    var carried = prizes.filter(function (e) { return e.anims.some(function (a) { return a.fx === 'path'; }); });
    assert.equal(carried.length, 1);
    assert.ok(carried[0].anims.every(function (a) { return a.on === right; }));
    assert.equal(prizes.filter(function (e) { return e.anims.some(function (a) { return a.fx === 'teeter'; }); }).length, 2);
    // a path starts where the one before it ended
    var paths = carried[0].anims.filter(function (a) { return a.fx === 'path'; });
    for (var k = 1; k < paths.length; k++) assert.deepEqual(paths[k].from, paths[k - 1].to);
    // 看图选词 on even slides, 看词选图 (pictures as prizes) on odd ones
    var pics = s.els.filter(function (e) { return e.type === 'image' && /^Emoji /.test(e.name) && e.name !== 'Emoji box'; });
    assert.equal(pics.length, si % 2 ? 3 : 1);
  });

  var buf = await Writer.buildPptx({ title: 't', slides: slides }, JSZip, 'nodebuffer');
  var zip = await JSZip.loadAsync(buf);
  var xml = await zip.file('ppt/slides/slide1.xml').async('string');
  assert.equal((xml.match(/nodeType="interactiveSeq"/g) || []).length, 3);
  assert.ok(!/nodeType="mainSeq"/.test(xml));
  assert.ok(/<p:animMotion origin="layout" path="M 0\.00000 0\.00000 L 0\.00000 0\.28667 E"/.test(xml), 'claw goes down');
  var ids = {};
  (xml.match(/<p:cNvPr id="(\d+)" name="Button [ABC]"/g) || []).forEach(function (m) { ids[m.match(/id="(\d+)"/)[1]] = 1; });
  var triggerIds = (xml.match(/<p:cond evt="onClick" delay="0"><p:tgtEl><p:spTgt spid="(\d+)"/g) || []).map(function (m) { return m.match(/spid="(\d+)"/)[1]; });
  assert.equal(triggerIds.length, 6, 'start and next condition per button');
  triggerIds.forEach(function (id) { assert.ok(ids[id], 'trigger points at a button'); });

  // Without emoji: English prompts, word prizes.
  var plain = Deck.build(familyData({ modules: only(['game-claw']) })).slides;
  assert.equal(plain.length, F.words.length);
  assert.ok(allText(plain[0]).indexOf(F.words[0].en) >= 0);
});

test('crowded review stays one slide with a warning; missing stroke data keeps the practice slide', function () {
  var words = [];
  for (var i = 0; i < 26; i++) words.push({ zh: '词' + i });
  var deck = Deck.build({ words: words, chars: [{ zh: '爸' }, { zh: '𠀀' }], modules: only(['review', 'strokes']) }, { strokeImages: { '爸': { data: new Uint8Array([1]), w: 400, h: 100, count: 8 } } });
  assert.equal(deck.slides.filter(function (s) { return s.module === 'review'; }).length, 1);
  assert.ok(deck.warnings.some(function (w) { return w.code === 'crowded'; }));
  assert.equal(deck.slides.filter(function (s) { return s.module === 'strokes'; }).length, 2);
  assert.deepEqual(deck.warnings.filter(function (w) { return w.code === 'nostroke'; }).map(function (w) { return w.detail; }), ['𠀀']);
  var missingSlide = deck.slides.find(function (s) { return s.label === '笔顺 𠀀'; });
  assert.ok(missingSlide.els.some(function (e) { return /^Practice/.test(e.name || ''); }), 'practice boxes kept');
});

test('long questions shrink to fit instead of overflowing', function () {
  var long = '你周末喜欢和你的爸爸妈妈哥哥姐姐弟弟妹妹一起去公园散步，还是喜欢一个人在家里看电视、看书、玩游戏或者给朋友打电话？';
  var deck = Deck.build({ words: [{ zh: '家' }], questions: [{ zh: long, pattern: -1 }], patterns: [], modules: only(['dn-partner', 'dn-writing']) });
  assert.equal(deck.slides.length, 2);
  deck.slides.forEach(function (s) {
    var q = s.els.find(function (e) { return /^Question/.test(e.name || ''); });
    var size = q.paras[q.paras.length - 1].runs[0].size;
    assert.ok(size < 34 && size >= 10, 'shrunk: ' + size);
  });
});

test('only characters typed: every module still builds', function () {
  var deck = Deck.build({ words: [{ zh: '猫' }, { zh: '狗' }, { zh: '鸟' }], chars: [{ zh: '猫' }], modules: Deck.MODULES.map(function (m) { return { key: m.key, on: true }; }) });
  assert.ok(deck.slides.length > 5);
  deck.slides.forEach(function (s) { assert.ok(!/undefined|null/.test(allText(s)), s.label); });
});

test('writer: valid package parts, editable text and one click per step', async function () {
  var deck = Deck.build(familyData({ modules: only(['new-words', 'game-reveal']) }));
  var files = Writer.buildFiles({ title: 't', slides: deck.slides });
  ['[Content_Types].xml', '_rels/.rels', 'ppt/presentation.xml', 'ppt/_rels/presentation.xml.rels', 'ppt/slideMasters/slideMaster1.xml',
    'ppt/slideLayouts/slideLayout1.xml', 'ppt/theme/theme1.xml', 'docProps/core.xml', 'docProps/app.xml'].forEach(function (p) { assert.ok(files[p], p); });
  assert.equal(Object.keys(files).filter(function (p) { return /^ppt\/slides\/slide\d+\.xml$/.test(p); }).length, deck.slides.length);
  var first = files['ppt/slides/slide1.xml'];
  assert.ok(first.indexOf('<a:t>爸爸</a:t>') >= 0 && first.indexOf('<a:t>bàba</a:t>') >= 0, 'text is real, editable text');
  assert.equal((first.match(/delay="indefinite"/g) || []).length, 2, 'two clicks');
  assert.equal((first.match(/nodeType="clickEffect"/g) || []).length, 2);
  var reveal = files['ppt/slides/slide' + deck.slides.length + '.xml'];
  assert.equal((reveal.match(/nodeType="clickEffect"/g) || []).length, F.words.length);
  assert.equal((reveal.match(/presetClass="exit"/g) || []).length, F.words.length);
  // Shape ids are unique on each slide.
  var ids = (reveal.match(/<p:cNvPr id="(\d+)"/g) || []);
  assert.equal(new Set(ids).size, ids.length);
  var buf = await Writer.buildPptx({ title: 't', slides: deck.slides }, JSZip, 'nodebuffer');
  var zip = await JSZip.loadAsync(buf);
  assert.ok(zip.file('[Content_Types].xml'));
  assert.equal(buf.slice(0, 2).toString(), 'PK');
});

test('writer escapes teacher text', function () {
  var files = Writer.buildFiles({ slides: [{ els: [{ type: 'text', x: 0, y: 0, w: 1, h: 1, paras: [{ runs: [{ t: 'A & <B> "c"\u0001', font: 'en', size: 20 }] }] }] }] });
  assert.ok(files['ppt/slides/slide1.xml'].indexOf('<a:t>A &amp; &lt;B&gt; &quot;c&quot;</a:t>') >= 0);
});

test('writer embeds the unmodified Andika font as EOT, as PowerPoint stores it', function () {
  var fs = require('node:fs');
  var ttf = new Uint8Array(fs.readFileSync(require.resolve('../public/low-prep/vocab-ppt/fonts/Andika-Regular.ttf')));
  var eot = Writer.toEot(ttf);
  var dv = new DataView(eot.buffer);
  assert.equal(dv.getUint32(0, true), eot.length, 'EOTSize');
  assert.equal(dv.getUint32(4, true), ttf.length, 'FontDataSize');
  assert.equal(dv.getUint32(8, true), 0x00020002, 'version');
  assert.equal(dv.getUint32(12, true), 0, 'not compressed');
  assert.equal(dv.getUint16(34, true), 0x504C, 'magic');
  assert.deepEqual(Buffer.from(eot.slice(eot.length - ttf.length)), Buffer.from(ttf), 'font bytes untouched');
  // family name "Andika" with its UTF-16 null terminator
  assert.equal(dv.getUint16(82, true), 14);
  assert.equal(Buffer.from(eot.slice(84, 96)).toString('utf16le'), 'Andika');

  var files = Writer.buildFiles({ fonts: { zh: 'KaiTi', py: 'Andika', en: 'Arial' }, embeddedFonts: [{ typeface: 'Andika', panose: '02000000000000000000', regular: ttf }], slides: [{ els: [] }] });
  assert.ok(files['ppt/fonts/font1.fntdata']);
  assert.ok(files['[Content_Types].xml'].indexOf('Extension="fntdata" ContentType="application/x-fontdata"') >= 0);
  assert.match(files['ppt/presentation.xml'], /embedTrueTypeFonts="1"/);
  assert.doesNotMatch(files['ppt/presentation.xml'], /saveSubsetFonts/);
  assert.match(files['ppt/presentation.xml'], /<p:embeddedFontLst><p:embeddedFont><p:font typeface="Andika"[^>]*\/><p:regular r:id="rId7"\/><\/p:embeddedFont><\/p:embeddedFontLst><\/p:presentation>/);
  assert.match(files['ppt/_rels/presentation.xml.rels'], /Id="rId7" Type="[^"]*\/relationships\/font" Target="fonts\/font1.fntdata"/);
});

test('emoji: only when switched on, never for a word set to "no picture", and animated with its card', function () {
  var png = new Uint8Array([137, 80, 78, 71]);
  var words = [{ zh: '妈妈', py: 'māma', en: 'mom', hex: '1F469' }, { zh: '爸爸', py: 'bàba', en: 'dad', hex: '1F468', emojiBy: 'none' }, { zh: '家', py: 'jiā', en: 'home', hex: '1F3E0' }];
  var ctx = { emojiImages: { '1F469': { data: png, src: 'a.svg' }, '1F468': { data: png, src: 'b.svg' }, '1F3E0': { data: png, src: 'c.svg' } } };
  var modules = ['new-words', 'review', 'game-missing', 'game-fly'].map(function (k) { return { key: k, on: true }; });
  function pics(slide) { return slide.els.filter(function (e) { return e.type === 'image'; }); }

  var off = Deck.build({ words: words, modules: modules }, ctx).slides;
  assert.equal(off.reduce(function (n, s) { return n + pics(s).length; }, 0), 0, 'no emoji while switched off');

  var on = Deck.build({ emojiOn: true, words: words, modules: modules }, ctx).slides;
  var nw = on.filter(function (s) { return s.module === 'new-words'; });
  assert.equal(pics(nw[0]).length, 1);
  assert.equal(pics(nw[1]).length, 0, 'no picture for a word set to none');
  assert.ok(nw[0].els.some(function (e) { return e.name === 'Emoji credit'; }), 'OpenMoji credit on slides with emoji');
  assert.ok(!nw[1].els.some(function (e) { return e.name === 'Emoji credit'; }));
  assert.equal(Deck.steps(nw[0]), 2, 'still two clicks per new word');

  var flySlide = on.filter(function (s) { return s.module === 'game-fly'; })[0];
  pics(flySlide).forEach(function (p) {
    var card = flySlide.els.filter(function (e) { return e.name === 'Word ' + p.name.replace('Emoji ', ''); })[0];
    assert.deepEqual(p.anims, card.anims, 'emoji flies in with its card');
  });

  var files = Writer.buildFiles({ slides: [nw[0]] });
  assert.ok(files['ppt/media/image1.png'], 'emoji PNG embedded');
  assert.match(files['ppt/slides/slide1.xml'], /<p:pic>.*name="Emoji 妈妈" descr="mom"/);
});
