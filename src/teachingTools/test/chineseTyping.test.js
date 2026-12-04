'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const registry = require('../services/gameShareRegistry');
const Core = require('../public/low-prep/chinese-typing/typing-core');
const Ime = require('../public/low-prep/chinese-typing/typing-ime');

const practice = registry.get('chinese-typing', 1);
const exam = registry.get('chinese-typing-exam', 1);

test('practice links are free and store nothing; test links are members-only and collect scores', () => {
  assert.ok(practice && !practice.membersOnly && !practice.collectsWork);
  assert.ok(exam && exam.membersOnly && exam.collectsWork && typeof exam.cleanWork === 'function');
  assert.equal(practice.view, 'game-share/chinese-typing-player');
  assert.equal(exam.view, 'game-share/chinese-typing-player');
});

test('sanitize keeps the settings, restores Chinese punctuation and checks pinyin counts', () => {
  const data = Core.sanitize({ mode: 'article', text: '你好，老师！', py: 'nǐ hǎo lǎo shī', pinyin: 'show', punct: true });
  assert.equal(data.text, '你好，老师！');
  assert.equal(data.py, 'nǐ hǎo lǎo shī');
  assert.equal(data.pinyin, 'show');
  assert.equal(Core.typeCount(data), 6);
  const noPunct = Core.sanitize({ mode: 'article', text: '你好，老师！', py: 'nǐ hǎo', pinyin: 'nope' });
  assert.equal(noPunct.py, '', 'a pinyin list that does not fit is dropped');
  assert.equal(noPunct.pinyin, 'hint');
  assert.equal(Core.typeCount(noPunct), 4);
  assert.throws(() => Core.sanitize({ mode: 'article', text: 'hello 123' }), /中文|Chinese/);
  assert.throws(() => Core.sanitize({ mode: 'article', text: '字'.repeat(Core.MAX_ARTICLE + 1) }), /1500/);
});

test('word lists keep each word with its own pinyin and can be shuffled', () => {
  const data = Core.sanitize({ mode: 'words', words: ['今年', ' 上课 ', ''], wordPy: ['jīn nián', 'shàng kè'], shuffle: true });
  assert.deepStrictEqual(data.words, ['今年', '上课']);
  assert.deepStrictEqual(data.wordPy, ['jīn nián', 'shàng kè']);
  assert.ok(data.shuffle);
  assert.equal(Core.units(data)[1].chars[0].py, 'shàng');
  assert.equal(Core.sanitize({ mode: 'article', text: '好', shuffle: true }).shuffle, false);
});

test('a wrong character stays wrong and the score is correct ÷ total', () => {
  const data = Core.sanitize({ mode: 'words', words: ['今年', '上课'] });
  const result = Core.grade(data, { typed: ['金年', '上课'], seconds: 30, hints: 2 });
  assert.equal(result.total, 4);
  assert.equal(result.correct, 3);
  assert.equal(result.accuracy, 75);
  assert.equal(result.speed, 8);
  assert.equal(result.hints, 2);
  assert.deepStrictEqual(result.wrong, [{ ch: '今', typed: '金' }]);
});

test('traditional and half-width input count as correct', () => {
  const data = Core.sanitize({ mode: 'article', text: '学习，快乐。', punct: true });
  const result = Core.grade(data, { typed: ['學習,快樂.'], seconds: 10 });
  assert.equal(result.correct, 6);
  assert.equal(result.accuracy, 100);
});

test('cleanWork rejects work that does not match the share', () => {
  const data = Core.sanitize({ mode: 'words', words: ['今年', '上课'] });
  assert.throws(() => exam.cleanWork(data, { typed: ['今年'] }), /could not be read/);
  const saved = exam.cleanWork(data, { typed: ['今年', '上课'], seconds: 99999999, hints: -3 });
  assert.equal(saved.seconds, 24 * 3600);
  assert.equal(saved.hints, 0);
});

test('class misses count each student once per character', () => {
  const misses = Core.classMisses([
    { wrong: [{ ch: '课' }, { ch: '课' }, { ch: '年' }] },
    { wrong: [{ ch: '课' }] }
  ]);
  assert.deepStrictEqual(misses[0], { ch: '课', count: 2 });
  assert.deepStrictEqual(misses[1], { ch: '年', count: 1 });
});

test('the web pinyin keyboard finds common characters and words', () => {
  const data = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, '../public/low-prep/chinese-typing/ime-data.json.gz'))));
  const engine = Ime.createEngine(data);
  const first = (buffer) => engine.candidates(buffer).map((c) => c.text);
  assert.equal(first('jinnian')[0], '今年');
  assert.ok(first('jinni').includes('今年'), 'a half-typed last syllable still finds the word');
  assert.ok(first('ni').slice(0, 3).includes('你'));
  assert.ok(first('shi').slice(0, 9).includes('是'));
  assert.ok(first('lv').slice(0, 20).includes('绿'), 'v types ü');
  assert.equal(first("xi'an")[0], '西安');
  assert.deepStrictEqual(engine.candidates('qqq'), []);
  const shangke = engine.candidates('shangkele');
  assert.equal(shangke[0].text, '上课了', 'whole syllables: the sentence guess comes first');
  assert.equal(engine.rest('shangkele', shangke[0]), '');
  const word = shangke.find((c) => c.text === '上课');
  assert.ok(word, 'the word on its own is still offered');
  assert.equal(engine.rest('shangkele', word), 'le');
});

test('the web pinyin keyboard ranks what beginners mean first', () => {
  const data = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, '../public/low-prep/chinese-typing/ime-data.json.gz'))));
  const engine = Ime.createEngine(data);
  const top = (buffer) => (engine.candidates(buffer)[0] || {}).text;
  // One syllable: the common character, not a rarer reading or homophone.
  [['qu', '去'], ['wo', '我'], ['ma', '吗'], ['dou', '都'], ['chi', '吃'], ['de', '的'], ['le', '了'], ['lv', '绿'], ['ta', '他']].forEach(([py, ch]) => assert.equal(top(py), ch, py));
  // Whole sentences typed in one go.
  [
    ['woshixuesheng', '我是学生'],
    ['tashiwodepengyou', '他是我的朋友'],
    ['jintiantianqihenhao', '今天天气很好'],
    ['wozaixuexiaoshangke', '我在学校上课'],
    ['womenyiqiqugongyuan', '我们一起去公园'],
    ['zheshishenme', '这是什么'],
    ['nichifanlema', '你吃饭了吗'],
    ['xiexielaoshi', '谢谢老师']
  ].forEach(([py, text]) => assert.equal(top(py), text, py));
  // Ordinary words still come out as words.
  [['laoshi', '老师'], ['xuesheng', '学生'], ['shijian', '时间'], ['pengyou', '朋友'], ['dianying', '电影'], ['zaijian', '再见']].forEach(([py, text]) => assert.equal(top(py), text, py));
});
