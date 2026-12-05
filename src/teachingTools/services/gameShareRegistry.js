'use strict';

var adapters = new Map();

function register(adapter) {
  if (!adapter || !adapter.type || !adapter.version || (!adapter.view && !adapter.templateOnly) || typeof adapter.sanitize !== 'function') {
    throw new Error('Invalid shared game adapter.');
  }
  adapters.set(adapter.type + '@' + adapter.version, adapter);
  return adapter;
}

function get(gameType, version) {
  return adapters.get(String(gameType || '') + '@' + Number(version || 1)) || null;
}

register(require('./games/wordSudokuGame'));
register(require('./games/sentenceReorderGame'));
register(require('./games/measureWordsGame'));
register(require('./games/hanziWordChoiceGame'));
register(require('./games/vocabularyGachaGame'));
register(require('./games/diceStoryGame'));
register(require('./games/spinWheelGame'));
register(require('./games/pixelArtGame'));
register(require('./games/sentenceLadderGame'));
register(require('./games/boardGamesGame'));
register(require('./games/escapePathGame'));
register(require('./games/chineseTypingGame').practice);
register(require('./games/chineseTypingGame').exam);
register(require('./games/chineseInputGame'));
register(require('./games/wordMatchGame'));
require('./games/formTemplateGame').adapters.forEach(register);

module.exports = { register: register, get: get };
