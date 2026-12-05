'use strict';

const test = require('node:test');
const assert = require('node:assert');
const registry = require('../services/gameShareRegistry');
const community = require('../services/community');
const preview = require('../services/communityPreview');

const adapter = registry.get('word-match', 1);

test('Word Match is registered for student links and templates', () => {
  assert.ok(adapter);
  assert.equal(adapter.view, 'teaching-tools/word-match');
  assert.ok(community.GAME_TYPES['word-match'].templateEditor);
});

test('the word match settings keep known fields and clean the rest', () => {
  const data = adapter.sanitize({
    title: '学校', mode: 'py', custom: true, limit: 99, speak: false, scatter: true, mixSides: true,
    words: '学校 | xué xiào | school\r\n老师 | lǎo shī | teacher', junk: '<script>'
  });
  assert.deepEqual(data, {
    title: '学校', mode: 'py', custom: false, limit: 6, speak: false, scatter: true, mixSides: true,
    words: '学校 | xué xiào | school\n老师 | lǎo shī | teacher'
  });
  assert.equal(adapter.sanitize({ mode: 'odd', custom: true, limit: '8', words: '一只 | 小猫' }).custom, true);
  // Build-a-word has no sides to mix; mixing needs scatter on.
  assert.equal(adapter.sanitize({ mode: 'word', scatter: true, mixSides: true, words: '学校' }).mixSides, false);
  assert.equal(adapter.sanitize({ mode: 'en', mixSides: true, words: '学校 | | school' }).mixSides, false);
});

test('an empty word list cannot be shared', () => {
  assert.throws(() => adapter.sanitize({ mode: 'word', words: '  ' }), { status: 400 });
  assert.throws(() => adapter.sanitize({ mode: 'en', words: 'cat | dog' }), { status: 400 });
});

test('community cards show the first words of a word match', () => {
  const items = preview.list({ kind: 'game', gameType: 'word-match' }, { words: '学校 | xué xiào | school\n老师 | lǎo shī | teacher' });
  assert.equal(items[0].zh, '学校');
  assert.equal(items[1].en, 'teacher');
});
