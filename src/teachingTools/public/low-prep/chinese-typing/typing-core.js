/*
 * 中文打字练习 · Chinese Typing Practice — shared rules (browser + server).
 *
 * A teacher's text becomes "units": the whole article, or one unit per word.
 * Each unit is a list of characters; Chinese characters (and punctuation, when
 * the teacher asks for it) are the ones students type. Everything else (spaces,
 * letters, digits, skipped punctuation) is shown but not typed.
 *
 * A wrong character stays wrong — students keep going, and the score is
 * correct characters ÷ characters to type.
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChineseTyping = api;
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  var MAX_ARTICLE = 1500;
  var MAX_WORDS = 200;
  var MAX_WORD_LENGTH = 12;
  var PINYIN_MODES = ['show', 'hide', 'hint'];
  var HAN = /[㐀-鿿豈-﫿]/;
  // Punctuation a student can type. Half-width forms count as their full-width twin.
  var PUNCT = /[，。、；：？！“”‘’「」『』（）《》〈〉…—·,.;:?!"'()<>\-]/;
  var HALF_TO_FULL = { ',': '，', '.': '。', ';': '；', ':': '：', '?': '？', '!': '！', '(': '（', ')': '）', '<': '《', '>': '》', '-': '—' };

  function zh() {
    if (root && root.ChenZhScript) return root.ChenZhScript;
    if (typeof require === 'function') { try { return require('../../shared/zh-script.js'); } catch (error) { return null; } }
    return null;
  }

  function fail(message) {
    var error = new Error(message);
    error.status = 400;
    throw error;
  }

  function clean(value, max) {
    return typeof value === 'string' ? value.normalize('NFKC').replace(/\r\n?/g, '\n').slice(0, max) : '';
  }

  // NFKC turns full-width punctuation into ASCII; put the Chinese forms back.
  function restorePunct(text) {
    return text
      .replace(/,/g, '，').replace(/;/g, '；').replace(/:/g, '：').replace(/\?/g, '？').replace(/!/g, '！')
      .replace(/\(/g, '（').replace(/\)/g, '）');
  }

  function isHan(ch) { return HAN.test(ch); }
  function isPunct(ch) { return PUNCT.test(ch); }

  // Two characters match when they are the same after 繁→简 and half→full width.
  function same(a, b) {
    if (a === b) return true;
    if (!a || !b) return false;
    a = HALF_TO_FULL[a] || a;
    b = HALF_TO_FULL[b] || b;
    if (a === b) return true;
    if ((a === '“' || a === '”' || a === '"') && (b === '“' || b === '”' || b === '"')) return true;
    if ((a === '‘' || a === '’' || a === "'") && (b === '‘' || b === '’' || b === "'")) return true;
    var Zh = zh(); // Node loads its table on first use; the browser page loads it at start.
    return Boolean(Zh && Zh.toSimplified(a) === Zh.toSimplified(b));
  }

  function sanitize(data) {
    data = data || {};
    var mode = data.mode === 'words' ? 'words' : 'article';
    var out = {
      title: clean(data.title, 120).trim(),
      mode: mode,
      pinyin: PINYIN_MODES.indexOf(data.pinyin) >= 0 ? data.pinyin : 'hint',
      punct: Boolean(data.punct),
      shuffle: mode === 'words' && Boolean(data.shuffle),
      webKeyboard: Boolean(data.webKeyboard)
    };
    if (mode === 'article') {
      var text = restorePunct(clean(data.text, MAX_ARTICLE + 1).replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim());
      if (text.length > MAX_ARTICLE) fail('文章最多 ' + MAX_ARTICLE + ' 个字。 The text can be up to ' + MAX_ARTICLE + ' characters.');
      out.text = text;
      out.py = cleanPinyin(data.py, hanCount(text));
    } else {
      var words = (Array.isArray(data.words) ? data.words : []).map(function (word) { return restorePunct(clean(word, 40).replace(/\s+/g, '').trim()); }).filter(Boolean);
      if (words.length > MAX_WORDS) fail('最多 ' + MAX_WORDS + ' 个词。 Up to ' + MAX_WORDS + ' words.');
      words.forEach(function (word) { if (Array.from(word).length > MAX_WORD_LENGTH) fail('每个词最多 ' + MAX_WORD_LENGTH + ' 个字：' + word); });
      out.words = words;
      var py = Array.isArray(data.wordPy) ? data.wordPy : [];
      out.wordPy = words.map(function (word, index) { return cleanPinyin(py[index], hanCount(word)); });
    }
    if (typeCount(out) === 0) fail('请输入要打的中文。 Enter some Chinese for students to type.');
    return out;
  }

  // Pinyin is stored per Chinese character as "jīn nián …"; a wrong count is dropped.
  function cleanPinyin(value, count) {
    var list = typeof value === 'string' ? value.normalize('NFC').trim().split(/\s+/).filter(Boolean) : [];
    list = list.map(function (syl) { return syl.slice(0, 12); });
    return list.length === count ? list.join(' ') : '';
  }

  function hanCount(text) {
    return Array.from(text || '').filter(isHan).length;
  }

  // The units of a share: [{ chars: [{ ch, py, type }] }] where type marks the
  // characters students type. Pinyin lines up with the Chinese characters.
  function units(payload) {
    var texts = payload.mode === 'words' ? payload.words : [payload.text];
    var pys = payload.mode === 'words' ? payload.wordPy : [payload.py];
    return texts.map(function (text, index) {
      var py = (pys[index] || '').split(' ').filter(Boolean);
      var at = 0;
      return {
        chars: Array.from(text).map(function (ch) {
          var han = isHan(ch);
          return { ch: ch, py: han ? (py[at++] || '') : '', type: han || (payload.punct && isPunct(ch)) };
        })
      };
    });
  }

  function typeCount(payload) {
    return units(payload).reduce(function (sum, unit) { return sum + unit.chars.filter(function (c) { return c.type; }).length; }, 0);
  }

  // Scores a finished attempt. work.typed has one string per unit (in the
  // teacher's order) with one character per character to type.
  function grade(payload, work) {
    work = work || {};
    var typedIn = Array.isArray(work.typed) ? work.typed : [];
    var total = 0;
    var correct = 0;
    var wrong = [];
    var typed = units(payload).map(function (unit, index) {
      var targets = unit.chars.filter(function (c) { return c.type; });
      var answer = Array.from(typeof typedIn[index] === 'string' ? typedIn[index] : '').slice(0, targets.length);
      targets.forEach(function (target, k) {
        total += 1;
        if (same(answer[k], target.ch)) correct += 1;
        else wrong.push({ ch: target.ch, typed: answer[k] || '' });
      });
      return answer.join('');
    });
    var seconds = Math.max(0, Math.min(24 * 3600, Math.round(Number(work.seconds) || 0)));
    return {
      typed: typed,
      correct: correct,
      total: total,
      accuracy: total ? Math.round(correct / total * 100) : 0,
      seconds: seconds,
      speed: seconds ? Math.round(total / seconds * 60) : 0,
      hints: Math.max(0, Math.min(9999, Math.round(Number(work.hints) || 0))),
      webKeyboard: Boolean(work.webKeyboard),
      wrong: wrong.slice(0, 300)
    };
  }

  // What the server keeps when an exam is handed in.
  function cleanWork(payload, work) {
    var typed = Array.isArray(work && work.typed) ? work.typed : null;
    if (!typed || typed.length !== units(payload).length) fail('The typing could not be read. Please try again.');
    return grade(payload, work);
  }

  // Characters the class got wrong most often: [{ ch, count }].
  function classMisses(submissions, limit) {
    var counts = Object.create(null);
    (submissions || []).forEach(function (submission) {
      var seen = Object.create(null);
      (submission.wrong || []).forEach(function (item) {
        if (seen[item.ch]) return;
        seen[item.ch] = true;
        counts[item.ch] = (counts[item.ch] || 0) + 1;
      });
    });
    return Object.keys(counts).map(function (ch) { return { ch: ch, count: counts[ch] }; })
      .sort(function (a, b) { return b.count - a.count; }).slice(0, limit || 15);
  }

  function formatTime(seconds) {
    seconds = Math.max(0, Math.round(seconds || 0));
    var m = Math.floor(seconds / 60);
    var s = seconds % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  return {
    MAX_ARTICLE: MAX_ARTICLE,
    MAX_WORDS: MAX_WORDS,
    isHan: isHan,
    isPunct: isPunct,
    same: same,
    sanitize: sanitize,
    units: units,
    typeCount: typeCount,
    grade: grade,
    cleanWork: cleanWork,
    classMisses: classMisses,
    formatTime: formatTime
  };
});
