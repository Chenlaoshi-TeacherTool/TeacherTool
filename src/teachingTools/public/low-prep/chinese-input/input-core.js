/*
 * 中文输入框 · Chinese Input Box — shared rules (browser + Node).
 *   sanitize(raw)          the teacher's link settings: title, prompt, word bank, minimum characters
 *   cleanWork(payload, w)  what a student hands in: their text, character count, bank words used
 *   countHan(text)         Chinese characters in a text (what "字数" means here)
 *   usedWords(text, words) which bank words appear in the text
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChineseInput = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAX_TEXT = 5000;
  var MAX_PROMPT = 1000;
  var MAX_WORDS = 40;
  var MAX_MIN_CHARS = 3000;
  var HAN = /[㐀-鿿豈-﫿\u{20000}-\u{2fa1f}]/u;

  function fail(message) {
    var error = new Error(message);
    error.status = 400;
    throw error;
  }

  function isHan(ch) { return HAN.test(ch); }

  function countHan(text) {
    return Array.from(String(text || '')).filter(isHan).length;
  }

  function oneLine(value, max) {
    return String(value == null ? '' : value).normalize('NFC').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  }

  // Keeps line breaks; drops other control characters; caps the length.
  function block(value, max) {
    return Array.from(String(value == null ? '' : value).normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, '').replace(/\n{4,}/g, '\n\n\n'))
      .slice(0, max).join('').trim();
  }

  function parseWords(value) {
    var list = Array.isArray(value) ? value : String(value || '').split(/[\s,，、;；/]+/);
    var seen = Object.create(null);
    var out = [];
    list.forEach(function (word) {
      var clean = oneLine(word, 20);
      if (!clean || seen[clean] || out.length >= MAX_WORDS) return;
      seen[clean] = true;
      out.push(clean);
    });
    return out;
  }

  function sanitize(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    var min = Math.round(Number(raw.minChars) || 0);
    return {
      title: oneLine(raw.title, 120) || '中文输入框',
      prompt: block(raw.prompt, MAX_PROMPT),
      words: parseWords(raw.words),
      minChars: Math.max(0, Math.min(MAX_MIN_CHARS, min)),
      webKeyboard: raw.webKeyboard !== false
    };
  }

  // Bank words found in the text. `display` converts a word to the script the
  // student sees (简/繁) so both forms count.
  function usedWords(text, words, display) {
    var body = String(text || '');
    return (words || []).filter(function (word) {
      if (body.indexOf(word) >= 0) return true;
      var shown = display ? display(word) : word;
      return shown !== word && body.indexOf(shown) >= 0;
    });
  }

  function cleanWork(payload, work) {
    var data = sanitize(payload);
    var text = block(work && work.text, MAX_TEXT);
    if (!text) fail('先写一点再交。 Write something first.');
    var chars = countHan(text);
    if (data.minChars && chars < data.minChars) fail('至少要写 ' + data.minChars + ' 个字，现在是 ' + chars + ' 个。 Write at least ' + data.minChars + ' characters.');
    var result = { text: text, chars: chars, webKeyboard: Boolean(work && work.webKeyboard) };
    if (data.words.length) {
      var shownWords = Array.isArray(work && work.shownWords) ? work.shownWords.map(function (w) { return oneLine(w, 20); }) : [];
      result.used = data.words.filter(function (word, index) {
        return text.indexOf(word) >= 0 || (shownWords[index] && text.indexOf(shownWords[index]) >= 0);
      });
      result.wordTotal = data.words.length;
    }
    return result;
  }

  return {
    sanitize: sanitize,
    cleanWork: cleanWork,
    countHan: countHan,
    usedWords: usedWords,
    parseWords: parseWords,
    isHan: isHan,
    MAX_TEXT: MAX_TEXT
  };
});
