'use strict';

// Word Match (词卡配对): the student link plays the teacher's settings; the same
// payload is the community template. Only known settings are kept.

var MODES = ['word', 'py', 'en'];
var LIMITS = [4, 6, 8];

function fail(message) {
  var error = new Error(message);
  error.status = 400;
  throw error;
}

function sanitize(input) {
  if (!input || typeof input !== 'object') fail('请先输入词表。');
  var words = typeof input.words === 'string' ? input.words.replace(/\r\n?/g, '\n').slice(0, 4000) : '';
  if (!words.split('\n').some(function (line) { return /\p{Script=Han}/u.test(line); })) fail('请先输入至少一对有效卡片。');
  var mode = MODES.indexOf(input.mode) !== -1 ? input.mode : 'word';
  var limit = Number(input.limit);
  return {
    title: typeof input.title === 'string' ? input.title.slice(0, 120) : '',
    mode: mode,
    custom: mode === 'word' && input.custom === true,
    limit: LIMITS.indexOf(limit) !== -1 ? limit : 6,
    speak: input.speak !== false,
    scatter: input.scatter === true,
    mixSides: mode !== 'word' && input.scatter === true && input.mixSides === true,
    words: words
  };
}

module.exports = {
  type: 'word-match',
  version: 1,
  view: 'teaching-tools/word-match',
  sanitize: sanitize
};
