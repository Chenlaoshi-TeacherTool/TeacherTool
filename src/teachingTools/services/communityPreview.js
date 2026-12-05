'use strict';

// Small thumbnail data for community cards: a style that hints at the activity's
// shape plus the first few words (Chinese, pinyin, English) from the shared content.
// Built from the post payload once and cached by the route (the card list has no payloads).

var fs = require('fs');
var path = require('path');
var vm = require('vm');
var pinyin = require('../public/vendor/pinyin-pro').pinyin;
var boardCore = require('../public/low-prep/board-games/board-games-core');
var form = require('./games/formTemplateGame');

var HAN = /[㐀-鿿]/;
var TONE = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]/i;
var MAX = { grid: 16, cards: 6, sheet: 4, tiles: 8 };
var MAX_LARGE = { grid: 25, cards: 12, sheet: 8, tiles: 12 };

var STYLE = {
  wordlist: 'cards',
  'bingo-generator': 'grid', 'word-sudoku': 'grid', 'board-games': 'board', 'escape-the-path': 'cards',
  'flash-card-generator': 'cards', 'tarsia-puzzle': 'cards', 'vocabulary-gacha': 'cards', 'measure-words': 'cards', 'spin-wheel': 'cards', 'word-match': 'cards',
  'stroke-order-worksheet': 'tiles', 'character-unscrambler': 'tiles', 'hanzi-word-choice': 'tiles'
};

function clip(value, max) {
  value = String(value || '').replace(/\s+/g, ' ').trim();
  return value.length > max ? value.slice(0, max - 1) + '…' : value;
}

// "猫 | māo | cat | 🐈" in any order: Chinese, pinyin (tone marks), English.
function splitLine(line) {
  var item = { zh: '', py: '', en: '' };
  line.split(/\s*[|｜\t]\s*/).forEach(function (part) {
    part = part.trim();
    if (!part) return;
    if (!item.zh && HAN.test(part)) item.zh = part;
    else if (!item.py && TONE.test(part) && !HAN.test(part)) item.py = part;
    else if (!item.en && /[a-z]/i.test(part) && !HAN.test(part)) item.en = part;
  });
  return item;
}

function fromText(text, style) {
  var lines = String(text || '').split(/\r?\n/).map(function (line) { return line.replace(/^\s*\d+[.)、]\s*/, ''); }).filter(function (line) { return line.trim(); });
  if (lines.length === 1 && !/[|｜\t]/.test(lines[0])) {
    var parts = lines[0].split(/[、，,;；\s]+/).filter(Boolean);
    if (style === 'tiles' && parts.length === 1) parts = Array.from(parts[0]).filter(function (ch) { return HAN.test(ch); });
    if (style === 'sheet' && parts.length < 3) return [{ zh: lines[0], py: '', en: '' }];
    lines = parts;
  }
  return lines.map(splitLine);
}

var ZH_KEYS = ['zh', 'hanzi', 'chinese', 'word', 'text', 'answer', 'character', 'sentence'];
var PY_KEYS = ['py', 'pinyin'];
var EN_KEYS = ['en', 'english', 'meaning', 'translation'];

function pick(object, keys, test) {
  for (var i = 0; i < keys.length; i++) {
    var value = object[keys[i]];
    if (typeof value === 'string' && value.trim() && test(value)) return value;
  }
  return '';
}

// Walk any game payload and collect word-like entries in order.
function fromGame(payload, limit) {
  var items = [];
  var seen = new Set();
  function add(item) {
    if (!item.zh || seen.has(item.zh) || items.length >= limit) return;
    seen.add(item.zh);
    items.push(item);
  }
  function walk(value, depth) {
    if (items.length >= limit || depth > 6 || value == null) return;
    if (typeof value === 'string') {
      if (HAN.test(value) && value.length <= 30) add(splitLine(value));
      return;
    }
    if (Array.isArray(value)) { value.forEach(function (child) { walk(child, depth + 1); }); return; }
    if (typeof value !== 'object') return;
    var zh = pick(value, ZH_KEYS, function (text) { return HAN.test(text); });
    if (zh) {
      add({ zh: zh, py: pick(value, PY_KEYS, function (text) { return !HAN.test(text); }), en: pick(value, EN_KEYS, function (text) { return !HAN.test(text); }) });
      return;
    }
    Object.keys(value).forEach(function (key) { if (key !== 'title' && key !== 'pics') walk(value[key], depth + 1); });
  }
  walk(payload, 0);
  return items;
}

// The Board Game Maker's own drawing code (browser script) run in a small sandbox, so the
// card shows the teacher's real board: same squares, words, ladders and slides. No pictures.
var boardDraw = null;
function drawer() {
  if (!boardDraw) {
    var code = fs.readFileSync(path.join(__dirname, '../public/low-prep/board-games/board-games-draw.js'), 'utf8');
    var sandbox = { BoardGamesCore: boardCore, BG_LANG: 'zh', document: { documentElement: { lang: 'zh' } } };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(code, sandbox, { timeout: 1000 });
    boardDraw = sandbox.BoardGamesDraw;
  }
  return boardDraw;
}

function boardPreview(payload) {
  var layout = boardCore.generate(boardCore.template(payload));
  var svg = drawer().draw(layout, 180, 180, null, {});
  if (typeof svg !== 'string' || svg.indexOf('<svg') !== 0 || svg.length > 200000) return null;
  return { style: 'board', svg: svg.replace(/^<svg class="bg-svg"([^>]*?) style="[^"]*"/, '<svg class="cp-svg"$1 focusable="false"'), items: [] };
}

// Every word or sentence in the post, in order (for the detail page list).
function rawItems(post, payload, style, limit) {
  var type = post.kind === 'wordlist' ? 'wordlist' : post.gameType;
  var items;
  if (post.kind === 'wordlist') items = Array.isArray(payload) ? payload : [];
  else if (type === 'board-games') items = Array.isArray(payload.words) ? payload.words : [];
  else if (type === 'word-match') items = fromText(payload.words, style);
  else if (form.TYPES.includes(type) && payload.fields) items = fromText(payload.fields[payload.main], style);
  else items = fromGame(payload, limit);
  return items.filter(function (item) { return item && typeof item.zh === 'string' && item.zh.trim(); }).slice(0, limit);
}

function list(post, payload) {
  if (!payload || (post.kind !== 'wordlist' && post.kind !== 'game')) return [];
  var type = post.kind === 'wordlist' ? 'wordlist' : post.gameType;
  return rawItems(post, payload, STYLE[type] || 'sheet', 200).map(function (item) {
    var zh = clip(item.zh, 60);
    var py = clip(item.py, 60);
    if (!py && Array.from(zh).length <= 6) {
      try { py = pinyin(zh); } catch (error) { py = ''; }
    }
    return { zh: zh, py: py, en: clip(item.en, 80) };
  });
}

// options.large: the bigger picture on the post's own page.
function build(post, payload, options) {
  if (post.kind === 'game' && post.gameType === 'board-games' && payload) return boardPreview(payload);
  if (!payload || (post.kind !== 'wordlist' && post.kind !== 'game')) return null;
  var type = post.kind === 'wordlist' ? 'wordlist' : post.gameType;
  var style = STYLE[type] || 'sheet';
  var limit = (options && options.large ? MAX_LARGE : MAX)[style];
  var items = rawItems(post, payload, style, limit).map(function (item) {
    var zh = clip(item.zh, style === 'sheet' ? 24 : 8);
    var py = clip(item.py, 24);
    if (!py && style !== 'sheet' && style !== 'grid' && zh.length <= 6) {
      try { py = pinyin(zh); } catch (error) { py = ''; }
    }
    return { zh: zh, py: py, en: clip(item.en, 18) };
  });
  return items.length ? { style: style, items: items } : null;
}

module.exports = { build: build, list: list, splitLine: splitLine };
