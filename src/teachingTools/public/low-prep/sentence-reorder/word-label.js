(function () {
  'use strict';

  window.renderSentenceReorderWord = function (chip, showPinyin) {
    var word = chip.dataset.word;
    chip.textContent = word;
    if (!showPinyin || !/\p{Script=Han}/u.test(word) || !window.pinyinPro) return;

    var label = document.createElement('span');
    window.pinyinPro.pinyin(word, { type: 'all' }).forEach(function (part) {
      if (!part.isZh || !part.pinyin) {
        label.append(part.origin);
        return;
      }
      var ruby = document.createElement('ruby');
      ruby.textContent = part.origin;
      var reading = document.createElement('rt');
      reading.textContent = part.pinyin;
      ruby.appendChild(reading);
      label.appendChild(ruby);
    });
    chip.replaceChildren(label);
  };
})();
