'use strict';

// 中文打字练习 · Chinese Typing Practice. Two links from the same text:
//   chinese-typing       练习版 — anyone can make it; nothing is stored, students
//                        practise as often as they like and screenshot the score.
//   chinese-typing-exam  考试版 — one try per name; the score (accuracy, time,
//                        wrong characters) is kept for the teacher, so it is a
//                        members' feature like other links that collect work.
var core = require('../../public/low-prep/chinese-typing/typing-core');

var practice = {
  type: 'chinese-typing',
  version: 1,
  view: 'game-share/chinese-typing-player',
  sanitize: core.sanitize
};

var exam = {
  type: 'chinese-typing-exam',
  version: 1,
  view: 'game-share/chinese-typing-player',
  membersOnly: true,
  collectsWork: true,
  sanitize: core.sanitize,
  cleanWork: core.cleanWork
};

module.exports = { practice: practice, exam: exam };
