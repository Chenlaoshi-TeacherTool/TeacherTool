'use strict';

// Builds the data for the in-page pinyin keyboard of 中文打字练习
// (public/low-prep/chinese-typing/ime-data.json.gz) from the CC-CEDICT copy the
// site already ships (public/low-prep/vocab-glossary/cedict.json.gz).
//
// CC-CEDICT has no frequency list, so a character's rank is how many dictionary
// words it appears in (是、子、人、大 come first; rare variants come last), with a
// boost for characters in the site's built-in classroom word list.
//
// Output: { s: { "shi": "是事时十…" }, w: { "jinnian": "今年|近年" } }
//   s — single characters per toneless syllable (ü written v), most common first
//   w — words of 2–4 characters per toneless pinyin string, most common first
//
// Run: node scripts/build-typing-ime.js

var fs = require('fs');
var path = require('path');
var zlib = require('zlib');

var ROOT = path.join(__dirname, '..');
var cedict = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'public/low-prep/vocab-glossary/cedict.json.gz'))));
var core = fs.readFileSync(path.join(ROOT, 'public/shared/wordlist-core.js'), 'utf8');
var enDict = JSON.parse(core.match(/var EN_DICT = (\{.*?\});\r?\n/)[1]);
var phrases = JSON.parse(core.match(/var PY_PHRASES = (\{.*?\});\r?\n/)[1]);
var HAN = /^[\u3400-\u9fff]+$/;
var MAX_CHARS_PER_SYLLABLE = 400;
var MAX_WORDS_PER_KEY = 8;

function toneless(py) {
  return py.normalize('NFD').replace(/u\u0308/g, 'v').replace(/U\u0308/g, 'V').replace(/[\u0300-\u036f]/g, '').replace(/u:/g, 'v').toLowerCase();
}

function onlyVariant(defs) {
  return (defs || []).every(function (d) { return /^(old |archaic |ancient |erroneous |Japanese )?variant of|^surname |^used in |^\(archaic\)|^\(old\)/i.test(d); });
}

// How common each character is, from four signals (no single one is good enough):
//   GB2312 level 1 — the 3,755 common characters (a big step up over the rest)
//   the classroom word list (EN_DICT) — words teachers actually use
//   the site's own Chinese text — real running text, so 的/是/你 rank high
//   CC-CEDICT word count — how many words a character builds (tie-break)
var level1 = new Set();
var gb = new TextDecoder('gb2312');
for (var hi = 0xB0; hi <= 0xD7; hi += 1) for (var lo = 0xA1; lo <= 0xFE; lo += 1) level1.add(gb.decode(Uint8Array.from([hi, lo])));
var wordCount = Object.create(null);
Object.keys(cedict).forEach(function (word) {
  if (!HAN.test(word) || word.length > 4) return;
  Array.from(word).forEach(function (ch) { wordCount[ch] = (wordCount[ch] || 0) + 1; });
});
var classroom = Object.create(null);
Object.keys(enDict).forEach(function (word) {
  Array.from(word).forEach(function (ch) { classroom[ch] = (classroom[ch] || 0) + 1; });
});
var corpus = Object.create(null);
var corpusRuns = []; // runs of Chinese text, for counting how often a word is used
(function walk(dir) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (entry) {
    var file = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (!/node_modules|tmp|vendor|^\./.test(entry.name)) walk(file); return; }
    if (!/\.(js|ejs|json|md|html|txt)$/.test(entry.name) || /wordlist-core|zh-script-data|cedict|pinyin|hanzi|graphics|dictionary|ime-data/i.test(entry.name)) return;
    if (fs.statSync(file).size > 3e6) return;
    var content = fs.readFileSync(file, 'utf8');
    Array.from(content).forEach(function (ch) { if (HAN.test(ch)) corpus[ch] = (corpus[ch] || 0) + 1; });
    corpusRuns.push((content.match(/[㐀-鿿]{2,}/g) || []).join('|'));
  });
})(ROOT);
var score = Object.create(null);
Object.keys(wordCount).forEach(function (ch) {
  score[ch] = (level1.has(ch) ? 1000 : 0) + Math.log1p(corpus[ch] || 0) * 60 + Math.log1p(classroom[ch] || 0) * 80 + Math.log1p(wordCount[ch]) * 25;
});

// Characters per syllable.
var bySyllable = Object.create(null);
Object.keys(cedict).forEach(function (ch) {
  if (ch.length !== 1 || !HAN.test(ch)) return;
  cedict[ch].forEach(function (entry, index) {
    var syl = toneless(entry.py || '');
    if (!/^[a-z]+$/.test(syl)) return;
    // A rare second reading that is only a variant or a surname sits at the back.
    var weight = (score[ch] || 0) * (index === 0 ? 1 : onlyVariant(entry.d) ? 0.05 : 0.4);
    var list = bySyllable[syl] || (bySyllable[syl] = new Map());
    list.set(ch, Math.max(list.get(ch) || 0, weight));
  });
});
var s = {};
Object.keys(bySyllable).sort().forEach(function (syl) {
  s[syl] = Array.from(bySyllable[syl].entries())
    .sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0]); })
    .slice(0, MAX_CHARS_PER_SYLLABLE).map(function (pair) { return pair[0]; }).join('');
});

// How often a word appears in the site's own Chinese text (0 when unused).
var corpusText = corpusRuns.join('|');
function usage(word) {
  var count = 0;
  for (var at = corpusText.indexOf(word); at >= 0 && count < 50; at = corpusText.indexOf(word, at + word.length)) count += 1;
  return count;
}

// Words: only ones made of reasonably common characters.
var rank = Object.create(null);
Object.keys(score).sort(function (a, b) { return score[b] - score[a]; }).forEach(function (ch, index) { rank[ch] = index; });
var byKey = Object.create(null);
Object.keys(cedict).forEach(function (word) {
  if (!HAN.test(word) || word.length < 2 || word.length > 4) return;
  var chars = Array.from(word);
  if (chars.some(function (ch) { return !(rank[ch] < 3800); })) return;
  var seen = new Set();
  cedict[word].forEach(function (entry) {
    if ((entry.d || []).some(function (d) { return /vulgar|obscene|sexual|slang|offensive|derog/i.test(d); })) return;
    var syls = (entry.py || '').trim().split(/\s+/).map(toneless);
    if (syls.length !== chars.length || syls.some(function (x) { return !/^[a-z]+$/.test(x); })) return;
    var key = syls.join('');
    if (seen.has(key)) return;
    seen.add(key);
    var weight = Math.min.apply(null, chars.map(function (ch) { return score[ch]; }));
    if (enDict[word]) weight += 100000;
    weight += usage(word) * 3000;
    if (/^[A-Z]/.test(entry.py)) weight *= 0.2; // proper nouns after ordinary words
    (byKey[key] || (byKey[key] = [])).push([word, weight]);
  });
});
var w = {};
Object.keys(byKey).sort().forEach(function (key) {
  w[key] = byKey[key].sort(function (a, b) { return b[1] - a[1]; }).slice(0, MAX_WORDS_PER_KEY).map(function (pair) { return pair[0]; }).join('|');
});

var json = JSON.stringify({ s: s, w: w });
var out = path.join(ROOT, 'public/low-prep/chinese-typing/ime-data.json.gz');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, zlib.gzipSync(json, { level: 9 }));
console.log('syllables', Object.keys(s).length, 'word keys', Object.keys(w).length, 'json', json.length, 'gz', fs.statSync(out).size);
['shi', 'ta', 'de', 'ni', 'jin', 'lv', 'xue'].forEach(function (syl) { console.log(syl, s[syl].slice(0, 20)); });
['jinnian', 'shangke', 'xuesheng', 'mingtian', 'zaijian', 'shijian'].forEach(function (key) { console.log(key, w[key]); });
