'use strict';

// 中文输入框 · Chinese Input Box: the teacher shares a writing task; each student
// writes their name, types in Chinese and hands it in. Students may hand in again;
// the teacher sees the latest version. Collecting work is a members' feature.
var core = require('../../public/low-prep/chinese-input/input-core');

module.exports = {
  type: 'chinese-input',
  version: 1,
  view: 'game-share/chinese-input-player',
  membersOnly: true,
  collectsWork: true,
  resubmit: true,
  sanitize: core.sanitize,
  cleanWork: core.cleanWork
};
