/*
 * 中文输入框 · the writing box, shared by the free page and the student link.
 * A big text box with the web pinyin keyboard (../chinese-typing/typing-ime.js),
 * Chinese punctuation, an optional word bank and a character count.
 *
 *   ChineseInputEditor.mount(container, {
 *     text,            starting text
 *     storageKey,      keep a draft in this browser under this key
 *     words,           word bank (chips to click; used words get a tick)
 *     minChars,        shown next to the count
 *     webKeyboard,     start with the web pinyin keyboard on (default true)
 *     display(text),   简/繁 for candidates, punctuation and word chips
 *     tools,           show copy / download / clear (default true)
 *     onChange(text)
 *   }) → { text(), value(), setText(t), focus(), webKeyboard(), refresh(), setNote() }
 */
(function () {
  'use strict';

  var Ime = window.TypingIme;
  var Core = window.ChineseInput;
  var KEYBOARD_PREF = 'chinese-input:web-keyboard';

  // Keys that become Chinese punctuation while the web keyboard is on.
  var PUNCT = { ',': '，', '.': '。', '?': '？', '!': '！', ':': '：', ';': '；', '\\': '、', '(': '（', ')': '）', '<': '《', '>': '》', '[': '【', ']': '】', '^': '……', '_': '——', '~': '～', '$': '￥' };
  var BUTTONS = ['，', '。', '？', '！', '、', '：', '；', '“”', '‘’', '《》', '（）', '……', '——'];

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function readPref(fallback) {
    try { var v = localStorage.getItem(KEYBOARD_PREF); return v === null ? fallback : v === '1'; } catch (error) { return fallback; }
  }
  function writePref(value) {
    try { localStorage.setItem(KEYBOARD_PREF, value ? '1' : '0'); } catch (error) { /* private window */ }
  }

  // Where the caret sits inside a textarea, in px from the textarea's top-left.
  function caretPoint(area) {
    var style = getComputedStyle(area);
    var mirror = document.createElement('div');
    ['boxSizing', 'width', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
      'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'wordSpacing', 'textIndent', 'tabSize'].forEach(function (prop) { mirror.style[prop] = style[prop]; });
    mirror.style.position = 'absolute';
    mirror.style.visibility = 'hidden';
    mirror.style.top = '0';
    mirror.style.left = '-9999px';
    mirror.style.whiteSpace = 'pre-wrap';
    mirror.style.overflowWrap = 'break-word';
    mirror.style.borderStyle = 'solid';
    mirror.textContent = area.value.slice(0, area.selectionEnd);
    var mark = document.createElement('span');
    mark.textContent = '​';
    mirror.appendChild(mark);
    document.body.appendChild(mirror);
    var point = { x: mark.offsetLeft, y: mark.offsetTop - area.scrollTop, line: parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.6 };
    mirror.remove();
    return point;
  }

  function mount(container, options) {
    options = options || {};
    var show = options.display || function (text) { return text; };
    var words = options.words || [];
    var keyboardOn = readPref(options.webKeyboard !== false);
    var ime = null;
    var quoteOpen = { '"': false, "'": false };

    var root = el('div', 'ci-editor');

    // ----- toolbar -----
    var bar = el('div', 'ci-bar');
    var kbBtn = el('button', 'ci-kb');
    kbBtn.type = 'button';
    var punct = el('div', 'ci-punct');
    punct.setAttribute('aria-label', '中文标点 Chinese punctuation');
    BUTTONS.forEach(function (mark) {
      var b = el('button', 'ci-punct-btn', mark);
      b.type = 'button';
      b.title = mark.length === 2 && mark !== '……' && mark !== '——' ? '插入 ' + mark + '（光标在中间）' : '插入 ' + mark;
      b.addEventListener('mousedown', function (event) { event.preventDefault(); });
      b.addEventListener('click', function () {
        if (ime) ime.commitFirst();
        if (mark.length === 2 && mark !== '……' && mark !== '——') insertPair(mark[0], mark[1]);
        else insert(mark);
        area.focus();
      });
      punct.appendChild(b);
    });
    bar.append(kbBtn, punct);

    // ----- word bank -----
    var bank = null;
    var chips = [];
    if (words.length) {
      bank = el('div', 'ci-bank');
      bank.appendChild(el('span', 'ci-bank-label', '生词 Word bank'));
      words.forEach(function (word) {
        var chip = el('button', 'ci-chip');
        chip.type = 'button';
        chip.dataset.word = word;
        chip.title = '点一下插入这个词 · Click to insert';
        chip.addEventListener('mousedown', function (event) { event.preventDefault(); });
        chip.addEventListener('click', function () { if (ime) ime.commitFirst(); insert(show(word)); area.focus(); });
        chips.push(chip);
        bank.appendChild(chip);
      });
    }

    // ----- text box + candidate panel -----
    var wrap = el('div', 'ci-area-wrap');
    var area = el('textarea', 'ci-area');
    area.setAttribute('lang', 'zh');
    area.setAttribute('spellcheck', 'false');
    area.setAttribute('autocomplete', 'off');
    area.setAttribute('autocapitalize', 'off');
    area.setAttribute('aria-label', '在这里打中文 · Type Chinese here');
    area.placeholder = '在这里打中文…… 打拼音（ü 打 v），按空格或数字选字。\nType pinyin here (v for ü), then press Space or a number to pick a character.';
    area.maxLength = Core.MAX_TEXT;
    var panel = el('div', 'ct-ime ci-ime');
    panel.hidden = true;
    wrap.append(area, panel);

    // ----- footer -----
    var foot = el('div', 'ci-foot');
    var count = el('span', 'ci-count');
    count.setAttribute('role', 'status');
    var note = el('span', 'ci-note');
    var actions = el('span', 'ci-actions');
    foot.append(count, note, actions);
    if (options.tools !== false) {
      var copyBtn = el('button', 'ci-btn ci-btn-small', '📋 复制全部 Copy all');
      copyBtn.type = 'button';
      copyBtn.addEventListener('click', function () {
        if (ime) ime.commitFirst();
        var text = area.value;
        if (!text) return;
        var done = function () { copyBtn.textContent = '✓ 已复制 Copied'; setTimeout(function () { copyBtn.textContent = '📋 复制全部 Copy all'; }, 1600); };
        if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, function () { area.select(); document.execCommand('copy'); done(); });
        else { area.select(); document.execCommand('copy'); done(); }
      });
      var dlBtn = el('button', 'ci-btn ci-btn-small', '⬇ 下载 .txt');
      dlBtn.type = 'button';
      dlBtn.addEventListener('click', function () {
        if (!area.value) return;
        var link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob(['﻿' + area.value.replace(/\n/g, '\r\n')], { type: 'text/plain;charset=utf-8' }));
        link.download = (options.fileName || '中文') + '.txt';
        document.body.appendChild(link);
        link.click();
        setTimeout(function () { URL.revokeObjectURL(link.href); link.remove(); }, 1000);
      });
      var clearBtn = el('button', 'ci-btn ci-btn-small', '🗑 清空 Clear');
      clearBtn.type = 'button';
      clearBtn.addEventListener('click', function () {
        if (area.value && !window.confirm('把框里的字都删掉吗？ Delete everything in the box?')) return;
        if (ime) ime.clear();
        setText('');
        area.focus();
      });
      actions.append(copyBtn, dlBtn, clearBtn);
    }

    root.append(bar);
    if (bank) root.appendChild(bank);
    root.append(wrap, foot);
    container.appendChild(root);

    // ----- behaviour -----
    function changed() {
      paintCount();
      if (options.storageKey) {
        try { localStorage.setItem(options.storageKey, area.value); } catch (error) { /* private window */ }
      }
      if (options.onChange) options.onChange(area.value);
    }

    function insert(text) {
      var start = area.selectionStart;
      var end = area.selectionEnd;
      if (area.value.length - (end - start) + text.length > Core.MAX_TEXT) return;
      area.setRangeText(text, start, end, 'end');
      changed();
      placePanel();
    }

    function insertPair(open, close) {
      var start = area.selectionStart;
      var end = area.selectionEnd;
      var inner = area.value.slice(start, end);
      area.setRangeText(open + inner + close, start, end, 'end');
      area.selectionStart = area.selectionEnd = start + 1 + inner.length;
      changed();
    }

    function paintCount() {
      var n = Core.countHan(area.value);
      var text = '字数 ' + n + (options.minChars ? ' / ' + options.minChars : '');
      if (words.length) {
        var used = Core.usedWords(area.value, words, show);
        text += ' · 用了生词 ' + used.length + ' / ' + words.length;
        chips.forEach(function (chip) { chip.classList.toggle('is-used', used.indexOf(chip.dataset.word) >= 0); });
      }
      count.textContent = text;
      count.classList.toggle('is-short', Boolean(options.minChars && n < options.minChars));
    }

    function paintChips() {
      chips.forEach(function (chip) { chip.textContent = show(chip.dataset.word); });
    }

    function setNote(text, kind) {
      note.textContent = text || '';
      note.className = 'ci-note' + (kind ? ' is-' + kind : '');
    }

    function paintKeyboard() {
      kbBtn.textContent = '⌨️ 网页拼音键盘：' + (keyboardOn ? '开 On' : '关 Off');
      kbBtn.classList.toggle('is-on', keyboardOn);
      kbBtn.setAttribute('aria-pressed', keyboardOn ? 'true' : 'false');
      kbBtn.title = keyboardOn ? '现在用网页里的拼音键盘（不用装中文输入法）。点一下改用电脑自己的输入法。' : '现在用电脑自己的输入法。点一下打开网页拼音键盘。';
    }

    function setKeyboard(on, quiet) {
      keyboardOn = on;
      if (!quiet) writePref(on);
      paintKeyboard();
      if (on && !ime) {
        setNote('正在载入拼音键盘…… Loading…');
        Ime.load().then(function (engine) {
          if (!ime) ime = Ime.attach(area, { engine: engine, panel: panel, isOn: function () { return keyboardOn; }, commit: function (text) { insert(text); }, display: show });
          setNote('');
        }).catch(function () {
          keyboardOn = false;
          paintKeyboard();
          setNote('拼音键盘载入失败，请刷新再试。 The pinyin keyboard did not load. Refresh and try again.', 'error');
        });
      } else if (!on && ime) {
        ime.clear();
      }
      if (!quiet) area.focus();
    }

    kbBtn.addEventListener('click', function () { setKeyboard(!keyboardOn); });

    // The Chinese mark for a key; quotes alternate open / close.
    function punctFor(key) {
      if (key === '"' || key === "'") {
        var mark = key === '"' ? (quoteOpen[key] ? '”' : '“') : (quoteOpen[key] ? '’' : '‘');
        quoteOpen[key] = !quoteOpen[key];
        return mark;
      }
      return PUNCT[key] || '';
    }

    // Chinese punctuation. Registered before the pinyin keyboard attaches, so it runs first.
    area.addEventListener('keydown', function (event) {
      if (!keyboardOn || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      var key = event.key;
      var busy = ime && ime.busy();
      // While pinyin is being typed: , . turn pages and ' splits syllables (the keyboard handles those).
      if (busy && (key === ',' || key === '.' || key === "'")) return;
      var mark = punctFor(key);
      if (!mark) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (busy) ime.commitFirst();
      insert(show(mark));
    });

    // Phones and tablets send characters as input events, without keydown.
    area.addEventListener('beforeinput', function (event) {
      if (!keyboardOn || event.inputType !== 'insertText' || !event.data || event.data.length !== 1) return;
      var key = event.data;
      var busy = ime && ime.busy();
      if (busy && (key === ',' || key === '.' || key === "'")) return;
      var mark = punctFor(key);
      if (!mark) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (busy) ime.commitFirst();
      insert(show(mark));
    });

    area.addEventListener('input', changed);

    // Keep the candidate list just under the caret.
    function placePanel() {
      if (panel.hidden) return;
      var p = caretPoint(area);
      var top = area.offsetTop + Math.max(0, Math.min(p.y, area.clientHeight - p.line)) + p.line + 6;
      var maxLeft = Math.max(0, wrap.clientWidth - panel.offsetWidth);
      panel.style.top = top + 'px';
      panel.style.left = Math.min(Math.max(0, area.offsetLeft + p.x - 12), maxLeft) + 'px';
    }
    new MutationObserver(function () { placePanel(); }).observe(panel, { childList: true, attributes: true, attributeFilter: ['hidden'] });
    area.addEventListener('scroll', placePanel);
    window.addEventListener('resize', placePanel);

    function setText(text) {
      area.value = String(text || '').slice(0, Core.MAX_TEXT);
      changed();
    }

    var start = options.text;
    if (start == null && options.storageKey) {
      try { start = localStorage.getItem(options.storageKey) || ''; } catch (error) { start = ''; }
    }
    area.value = start || '';
    paintChips();
    paintCount();
    paintKeyboard();
    if (keyboardOn) setKeyboard(true, true);

    return {
      // text() first turns any half-typed pinyin into characters; value() just reads the box.
      text: function () { if (ime) ime.commitFirst(); return area.value; },
      value: function () { return area.value; },
      setText: setText,
      focus: function () { area.focus(); },
      webKeyboard: function () { return keyboardOn; },
      // After a 简/繁 switch: repaint chips, count and candidates.
      refresh: function () { paintChips(); paintCount(); if (ime) ime.clear(); },
      setNote: setNote
    };
  }

  window.ChineseInputEditor = { mount: mount };
})();
