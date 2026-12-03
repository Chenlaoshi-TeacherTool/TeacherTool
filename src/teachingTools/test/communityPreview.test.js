'use strict';

const test = require('node:test');
const assert = require('node:assert');
const preview = require('../services/communityPreview');

test('word lists become word cards with pinyin filled in', () => {
  const result = preview.build({ kind: 'wordlist' }, [{ zh: '熊猫', py: 'xióngmāo', en: 'panda' }, { zh: '小狗', py: '', en: 'puppy' }]);
  assert.equal(result.style, 'cards');
  assert.deepEqual(result.items[0], { zh: '熊猫', py: 'xióngmāo', en: 'panda' });
  assert.equal(result.items[1].py, 'xiǎo gǒu');
});

test('printable templates read the main box in any column order', () => {
  const bingo = preview.build({ kind: 'game', gameType: 'bingo-generator' }, { main: '#terms', fields: { '#terms': '猫 | māo | cat\n狗\n鸟' } });
  assert.equal(bingo.style, 'grid');
  assert.deepEqual(bingo.items.map((item) => item.zh), ['猫', '狗', '鸟']);
  const tarsia = preview.build({ kind: 'game', gameType: 'tarsia-puzzle' }, { main: '#v', fields: { '#v': '苹果 | apple | píng guǒ' } });
  assert.deepEqual(tarsia.items[0], { zh: '苹果', py: 'píng guǒ', en: 'apple' });
  const stroke = preview.build({ kind: 'game', gameType: 'stroke-order-worksheet' }, { main: '#chars', fields: { '#chars': '山水火' } });
  assert.equal(stroke.style, 'tiles');
  assert.deepEqual(stroke.items.map((item) => item.zh), ['山', '水', '火']);
  const message = preview.build({ kind: 'game', gameType: 'secret-message' }, { main: '#m', fields: { '#m': '祝你生日快乐' } });
  assert.deepEqual(message.items.map((item) => item.zh), ['祝你生日快乐']);
});

test('other games are walked for Chinese words', () => {
  const result = preview.build({ kind: 'game', gameType: 'sentence-reorder' }, { title: '标题不算', sentences: ['我喜欢吃苹果。', '今天天气很好。'] });
  assert.equal(result.style, 'sheet');
  assert.deepEqual(result.items.map((item) => item.zh), ['我喜欢吃苹果。', '今天天气很好。']);
  const pairs = preview.build({ kind: 'game', gameType: 'measure-words' }, { items: [{ word: '苹果', measure: '个', pinyin: 'píngguǒ' }] });
  assert.deepEqual(pairs.items[0], { zh: '苹果', py: 'píngguǒ', en: '' });
});

test('no preview for external posts, empty or odd payloads', () => {
  assert.equal(preview.build({ kind: 'website' }, { url: 'https://x' }), null);
  assert.equal(preview.build({ kind: 'game', gameType: 'dice-story' }, { title: 'x', cells: [[]] }), null);
  assert.equal(preview.build({ kind: 'game', gameType: 'bingo-generator' }, null), null);
  assert.equal(preview.build({ kind: 'wordlist' }, 'not a list'), null);
});

test('board games show the real board, drawn from the saved settings', () => {
  const words = '气温 不该 尝一尝 很忙 香水 应该 暖和 颜色'.split(' ').map((zh) => ({ zh }));
  ['ladder', 'path', 'line', 'flight'].forEach((board) => {
    const result = preview.build({ kind: 'game', gameType: 'board-games' }, { title: 't', board, words, options: { seed: 7 } });
    assert.equal(result.style, 'board', board);
    assert.match(result.svg, /^<svg class="cp-svg" viewBox="0 0 [\d.]+ [\d.]+" focusable="false">/, board);
    assert.ok(result.svg.includes('尝一尝'), board);
  });
  const evil = preview.build({ kind: 'game', gameType: 'board-games' }, { board: 'line', words: '<b>x</b> 猫 狗 鸟'.split(' ').map((zh) => ({ zh })) });
  assert.ok(!evil.svg.includes('<b>'));
  assert.throws(() => preview.build({ kind: 'game', gameType: 'board-games' }, { board: 'ladder', words: [{ zh: '猫' }] }), { status: 400 });
});

test('the full list keeps every item and fills in missing pinyin', () => {
  const words = Array.from({ length: 30 }, (_, i) => ({ zh: '词' + String.fromCharCode(0x4e00 + i), py: '', en: 'w' + i }));
  const all = preview.list({ kind: 'game', gameType: 'board-games' }, { board: 'ladder', words });
  assert.equal(all.length, 30);
  assert.ok(all[0].py);
  const large = preview.build({ kind: 'wordlist' }, words, { large: true });
  assert.equal(large.items.length, 12);
  assert.deepEqual(preview.list({ kind: 'website' }, { url: 'x' }), []);
});
