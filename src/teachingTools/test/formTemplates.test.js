'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const form = require('../services/games/formTemplateGame');
const registry = require('../services/gameShareRegistry');
const community = require('../services/community');

test('every printable form template is registered and listed in the community', () => {
  form.TYPES.forEach((type) => {
    const adapter = registry.get(type, 1);
    assert.ok(adapter && adapter.templateOnly, type);
    const game = community.GAME_TYPES[type];
    assert.ok(game && game.templateEditor && game.printable, type);
  });
});

test('every printable tool page has a save/share button whose main field exists', () => {
  form.TYPES.forEach((type) => {
    const view = fs.readFileSync(path.join(__dirname, '../views/low-prep-activities', type + '.ejs'), 'utf8');
    const button = view.match(new RegExp('<button[^>]*data-form-template="' + type + '"[^>]*>'));
    assert.ok(button, type + ' button');
    const main = button[0].match(/data-template-main="#([\w-]+)"/);
    assert.ok(main && view.includes('id="' + main[1] + '"'), type + ' main field');
    assert.ok(view.includes('/shared/game-template.js') && view.includes('/shared/form-template.js'), type + ' scripts');
  });
});

test('the sanitizer keeps plain settings and drops everything else', () => {
  const data = form.sanitize({
    title: '  第五课 动物  ',
    main: '#terms',
    fields: { '#terms': '猫\n狗\n鸟', '#sheets': '10', '#freeSpace': true, 'displayField=zh': false, '#bad': { x: 1 }, '<x>': 'no', '#n': 5 },
    toggles: { '[data-mode]': 1, '.x': -1, '.y': 3.5 },
    extra: 'ignored'
  });
  assert.equal(data.title, '第五课 动物');
  assert.deepEqual(data.fields, { '#terms': '猫\n狗\n鸟', '#sheets': '10', '#freeSpace': true, 'displayField=zh': false });
  assert.deepEqual(data.toggles, { '[data-mode]': 1 });
  assert.equal(data.extra, undefined);
  assert.equal(form.count(data), 3);
});

test('empty or oversized templates are rejected', () => {
  assert.throws(() => form.sanitize(null), { status: 400 });
  assert.throws(() => form.sanitize({ main: '#terms', fields: { '#terms': '   ' } }), { status: 400 });
  assert.throws(() => form.sanitize({ main: '#missing', fields: { '#terms': '猫' } }), { status: 400 });
  const many = {};
  for (let i = 0; i < 200; i++) many['#f' + i] = 'x';
  assert.throws(() => form.sanitize({ main: '#f0', fields: many }), { status: 400 });
  const big = {};
  for (let i = 0; i < 10; i++) big['#f' + i] = 'x'.repeat(12000);
  assert.throws(() => form.sanitize({ main: '#f0', fields: big }), { status: 400 });
});

test('item count works for one-line character fields', () => {
  assert.equal(form.count({ main: '#chars', fields: { '#chars': '大小人' } }), 3);
  assert.equal(form.count({ main: '#w', fields: { '#w': '爸爸、妈妈、爷爷' } }), 3);
});
