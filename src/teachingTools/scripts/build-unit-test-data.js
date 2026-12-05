'use strict';
// Builds public/low-prep/unit-test-maker/data/char-info.json.gz for
// 单元测试生成器 · Unit Test Maker from makemeahanzi's dictionary.txt.
//
// Usage: node scripts/build-unit-test-data.js [dictionary.txt] [complete.json]
// Without paths it downloads makemeahanzi's dictionary.txt and the HSK word list
// (drkameleon/complete-hsk-vocabulary, MIT) from GitHub.
//
// Each entry:  "米": "米|6|D|米饭,大米,玉米|2"
//   radical | stroke count | structure code | common two-character words (answer
//   key for 单元测试's 组词, most frequent first) | HSK 3.0 level of the easiest
//   word with this character (1–7, 7 = 7–9; empty = not in HSK), used by the
//   reading check to mark characters above the class's level
// Structure codes (school terms):
//   L 左右  M 左中右  T 上下  U 上中下  P 品字  Q 全包围  B 半包围  D 独体
// makemeahanzi's splits don't always match what a textbook teaches (我, 开),
// so the page lets teachers correct any character.

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const URL = 'https://raw.githubusercontent.com/skishore/makemeahanzi/master/dictionary.txt';
const HSK_URL = 'https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/complete.json';
const WORDS_PER_CHAR = 4;
const OUT_DIR = path.join(__dirname, '..', 'public', 'low-prep', 'unit-test-maker', 'data');
const ARITY = { '⿰': 2, '⿱': 2, '⿲': 3, '⿳': 3, '⿴': 2, '⿵': 2, '⿶': 2, '⿷': 2, '⿸': 2, '⿹': 2, '⿺': 2, '⿻': 2 };

// Splits an IDS string into its operator and top-level children.
function parse(ids) {
  const chars = Array.from(ids || '');
  if (!chars.length || !ARITY[chars[0]]) return null;
  let i = 1;
  function skip() {
    const c = chars[i++];
    if (c && ARITY[c]) for (let k = 0; k < ARITY[c]; k++) skip();
  }
  const parts = [];
  for (let k = 0; k < ARITY[chars[0]]; k++) {
    const start = i;
    skip();
    parts.push(chars.slice(start, i).join(''));
  }
  return i === chars.length ? { op: chars[0], parts } : null;
}

function structure(ids) {
  const top = parse(ids);
  if (!top) return 'D';
  const { op, parts } = top;
  const sub = parts.map(parse);
  if (op === '⿲') return 'M';
  if (op === '⿳') return 'U';
  if (op === '⿰') return sub.some(s => s && s.op === '⿰') ? 'M' : 'L';
  if (op === '⿱') {
    // 品 森 晶: one piece on top of two copies of it.
    const s = sub[1];
    if (s && s.op === '⿰' && s.parts[0] === parts[0] && s.parts[1] === parts[0]) return 'P';
    return sub.some(x => x && x.op === '⿱') ? 'U' : 'T';
  }
  if (op === '⿴') return 'Q';
  if ('⿵⿶⿷⿸⿹⿺'.includes(op)) return 'B';
  return 'D'; // ⿻ and anything unsplit
}

async function main() {
  const src = process.argv[2];
  const text = src ? fs.readFileSync(src, 'utf8') : await (await fetch(URL)).text();
  const hskSrc = process.argv[3];
  const hsk = JSON.parse(hskSrc ? fs.readFileSync(hskSrc, 'utf8') : await (await fetch(HSK_URL)).text());
  // Two-character HSK words, most frequent first (frequency is a rank: lower = more common).
  const byChar = {};
  hsk.filter(w => /^[㐀-鿿]{2}$/.test(w.simplified) && w.frequency)
    .sort((a, b) => a.frequency - b.frequency)
    .forEach(w => {
      new Set(Array.from(w.simplified)).forEach(c => {
        const list = byChar[c] || (byChar[c] = []);
        if (list.length < WORDS_PER_CHAR && !list.includes(w.simplified)) list.push(w.simplified);
      });
    });
  // Lowest HSK 3.0 ("new-N") level of any word containing the character.
  const level = {};
  hsk.forEach(w => {
    const n = Math.min(...(w.level || []).filter(l => /^new-\d$/.test(l)).map(l => Number(l.slice(4))));
    if (!isFinite(n)) return;
    Array.from(w.simplified || '').forEach(c => { if (!level[c] || n < level[c]) level[c] = n; });
  });
  const out = {};
  let n = 0;
  text.split(/\r?\n/).forEach(line => {
    if (!line.trim()) return;
    const e = JSON.parse(line);
    const strokes = (e.matches || []).length;
    if (!strokes) return;
    out[e.character] = [e.radical || '', strokes, structure(e.decomposition), (byChar[e.character] || []).join(','), level[e.character] || ''].join('|');
    n++;
  });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'char-info.json.gz'), zlib.gzipSync(JSON.stringify(out), { level: 9 }));
  console.log('wrote', n, 'characters');
}

main().catch(err => { console.error(err); process.exit(1); });
