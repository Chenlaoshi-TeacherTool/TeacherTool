/* 中文词汇课 PPT 生成器 · Mandarin Vocabulary PPT Generator — page logic.
 * deck.js builds the slide model; this file keeps the teacher's input, renders the
 * preview from the same model and, only when "Download" is pressed, loads JSZip and
 * the .pptx writer. Stroke data is fetched per selected character when needed.
 */
(function () {
  'use strict';

  var Deck = window.VocabPptDeck;
  var ZH = window.VP_LANG === 'zh';
  function T(en, zh) { return ZH ? zh : en; }
  var $ = function (id) { return document.getElementById(id); };
  var DRAFT_KEY = 'vocabPpt.draft.v1';

  var MODULE_NAMES = {
    cover: ['Title slide', '封面'],
    'dn-radical': ['Do Now · Find the radical', 'Do Now · 找偏旁'],
    'dn-copy': ['Do Now · Copy the characters', 'Do Now · 抄字练习'],
    'dn-picture': ['Do Now · Look and answer (picture)', 'Do Now · 看图问答'],
    'dn-partner': ['Do Now · Ask your partner', 'Do Now · 两人互问'],
    'dn-writing': ['Do Now · Write it down', 'Do Now · 独立书写'],
    'new-words': ['New words (one per slide)', '教新词（每词一页）'],
    review: ['Review (all words, one slide)', '全词复习（一页）'],
    'game-missing': ["Game · What's Missing?", "游戏 · What's Missing?"],
    'game-reveal': ['Game · Question-mark reveal', '游戏 · 问号揭晓'],
    'game-fly': ['Game · Flying cards', '游戏 · 词卡飞入'],
    'game-apple': ['Game · Apple drop', '游戏 · 苹果树上掉单词'],
    'game-claw': ['Game · Claw machine', '游戏 · 夹娃娃'],
    strokes: ['Stroke order & notes', '笔顺与笔记']
  };

  function defaultState() {
    return {
      lessonTitle: '',
      emojiOn: false,
      words: [],
      chars: [],
      questions: [],
      patterns: [],
      modules: Deck.MODULES.map(function (m) { return { key: m.key, on: m.key !== 'dn-picture' }; }),
      opts: {
        'dn-copy': { showPy: true },
        'dn-picture': { showPy: true, showEn: false, items: [] },
        'dn-partner': { showPy: true, showEn: true, showPattern: true },
        'dn-writing': { showPy: false, showPattern: true },
        'new-words': { mode: 'step' },
        review: { showPy: false, showEn: false },
        'game-missing': { rounds: 2, showPy: false, seed: 7 },
        'game-reveal': { order: 'seq', showPy: false, showEn: false },
        'game-fly': { showPy: false, showEn: false },
        'game-apple': { speed: 'normal', blanks: true, review: true, showPy: false, seed: 7 },
        'game-claw': { mode: 'word', showPy: false, seed: 7 }
      },
      fonts: { zh: 'KaiTi', py: 'Andika' }
    };
  }

  var state = defaultState();
  var strokeCache = {}; // char → { status: 'loading'|'ok'|'none', img }
  var current = { slides: [], warnings: [] };

  /* ---------- draft (images are not saved) ---------- */

  function saveDraft() {
    try {
      var copy = JSON.parse(JSON.stringify(state, function (k, v) { return k === 'image' ? undefined : v; }));
      localStorage.setItem(DRAFT_KEY, JSON.stringify(copy));
    } catch (e) { /* private mode or full storage: the page still works */ }
  }

  function loadDraft() {
    try {
      var raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      var saved = JSON.parse(raw);
      var base = defaultState();
      state = Object.assign(base, saved);
      state.opts = Object.assign(base.opts, saved.opts || {});
      // Keep every known module, in the saved order, adding any new ones at the end.
      var known = {};
      state.modules = (saved.modules || []).filter(function (m) { return MODULE_NAMES[m.key] && !known[m.key] && (known[m.key] = true); });
      base = defaultState();
      base.modules.forEach(function (m) { if (!known[m.key]) state.modules.push(m); });
      state.fonts = Object.assign(defaultState().fonts, saved.fonts || {});
    } catch (e) { state = defaultState(); }
  }

  /* ---------- editable tables ---------- */

  var TABLES = {
    words: { el: 'vpWords', cols: [['zh', T('Characters', '汉字'), 'zh'], ['py', T('Pinyin', '拼音'), 'py'], ['en', T('English', '英文'), 'en']] },
    chars: { el: 'vpChars', cols: [['zh', T('Char', '字'), 'zh'], ['py', T('Pinyin', '拼音'), 'py'], ['en', T('English', '英文'), 'en']] },
    questions: { el: 'vpQuestions', cols: [['zh', T('Question', '问题'), 'zh'], ['py', T('Pinyin (optional)', '拼音（可不填）'), 'py'], ['en', T('English (optional)', '英文（可不填）'), 'en']] },
    patterns: { el: 'vpPatterns', cols: [['zh', T('Sentence pattern', '句型'), 'zh'], ['py', T('Pinyin (optional)', '拼音（可不填）'), 'py'], ['en', T('English (optional)', '英文（可不填）'), 'en']] }
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }

  function renderTable(name) {
    var cfg = TABLES[name];
    var rows = state[name];
    var html = rows.map(function (row, i) {
      var cells = cfg.cols.map(function (c) {
        return '<input class="vp-in vp-in-' + c[2] + '" data-t="' + name + '" data-i="' + i + '" data-f="' + c[0] + '" value="' + esc(row[c[0]]) + '" placeholder="' + esc(c[1]) + '" aria-label="' + esc(c[1]) + '">';
      }).join('');
      var extra = '';
      if (name === 'questions') {
        extra = '<div class="vp-q-extra"><label>' + T('Answer pattern', '回答句型') + ' <select data-t="questions" data-i="' + i + '" data-f="pattern"><option value="-1">' + T('none', '无') + '</option>' +
          state.patterns.map(function (p, k) { return '<option value="' + k + '"' + (Number(row.pattern) === k ? ' selected' : '') + '>' + (k + 1) + '. ' + esc(p.zh || '…') + '</option>'; }).join('') +
          '</select></label><label class="vp-check"><input type="checkbox" data-t="questions" data-i="' + i + '" data-f="write"' + (row.write !== false ? ' checked' : '') + '> ' + T('Use in “Write it down”', '用于「独立书写」') + '</label></div>';
      }
      var pic = name === 'words' && state.emojiOn ? emojiButton(row, i) : '';
      return '<div class="vp-tr vp-tr-' + name + (pic ? ' vp-tr-emoji' : '') + '"><span class="vp-idx">' + (i + 1) + '</span>' + cells + pic +
        '<button type="button" class="vp-del" data-del="' + name + '" data-i="' + i + '" title="' + T('Delete', '删除') + '" aria-label="' + T('Delete', '删除') + '">✕</button>' + extra + '</div>';
    }).join('');
    $(cfg.el).innerHTML = html || '<p class="vp-empty-row">' + T('Nothing yet.', '还没有内容。') + '</p>';
  }

  function renderTables() {
    Object.keys(TABLES).forEach(renderTable);
    $('vpWordCount').textContent = state.words.length ? '(' + state.words.length + ')' : '';
    $('vpCharCount').textContent = state.chars.length ? '(' + state.chars.length + ')' : '';
  }

  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t.dataset && t.dataset.t && TABLES[t.dataset.t] && t.dataset.f && t.type !== 'checkbox' && t.tagName !== 'SELECT') {
      state[t.dataset.t][Number(t.dataset.i)][t.dataset.f] = t.value;
      if (t.dataset.t === 'patterns') renderTable('questions');
      if (t.dataset.t === 'words') {
        $('vpWordCount').textContent = '(' + state.words.length + ')';
        var w = state.words[Number(t.dataset.i)];
        if (t.dataset.f !== 'py' && w.emojiBy === 'auto') { w.emojiBy = ''; w.hex = ''; w.emoji = ''; }
        if (state.emojiOn) { clearTimeout(matchTimer); matchTimer = setTimeout(autoEmoji, 700); }
      }
      changed();
    }
  });

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t.dataset) return;
    if (t.dataset.t === 'questions' && t.dataset.f === 'pattern') { state.questions[Number(t.dataset.i)].pattern = Number(t.value); changed(); }
    if (t.dataset.t === 'questions' && t.dataset.f === 'write') { state.questions[Number(t.dataset.i)].write = t.checked; changed(); }
  });

  document.addEventListener('click', function (e) {
    var del = e.target.closest('[data-del]');
    if (del) {
      var name = del.dataset.del;
      var i = Number(del.dataset.i);
      state[name].splice(i, 1);
      if (name === 'patterns') state.questions.forEach(function (q) {
        if (Number(q.pattern) === i) q.pattern = -1; else if (Number(q.pattern) > i) q.pattern = Number(q.pattern) - 1;
      });
      renderTables();
      changed();
      return;
    }
    var add = e.target.closest('[data-add]');
    if (add) {
      var list = state[add.dataset.add];
      list.push(add.dataset.add === 'questions' ? { zh: '', py: '', en: '', pattern: -1, write: true } : { zh: '', py: '', en: '' });
      renderTables();
      var inputs = $(TABLES[add.dataset.add].el).querySelectorAll('input.vp-in-zh');
      if (inputs.length) inputs[inputs.length - 1].focus();
      changed();
    }
  });

  $('vpImport').addEventListener('click', function () {
    var incoming = Deck.parseList($('vpPaste').value);
    if (!incoming.length) { status(T('Paste at least one word first.', '请先粘贴词语。')); return; }
    var before = state.words.length;
    state.words = Deck.mergeWords(state.words, incoming);
    $('vpPaste').value = '';
    renderTables();
    changed();
    if (state.emojiOn) autoEmoji();
    status(T('Added ' + (state.words.length - before) + ' new words (blank boxes of existing words were filled).', '新增 ' + (state.words.length - before) + ' 个词；已有的词只补了空白格。'));
  });

  $('vpExtract').addEventListener('click', function () {
    var before = state.chars.length;
    state.chars = Deck.extractChars(state.words, state.chars);
    renderTables();
    changed();
    status(T((state.chars.length - before) + ' characters added.', '新增 ' + (state.chars.length - before) + ' 个字。'));
  });

  $('vpTitle').addEventListener('input', function () { state.lessonTitle = $('vpTitle').value; changed(); });
  $('vpFontZh').addEventListener('change', function () { state.fonts.zh = $('vpFontZh').value; changed(); });
  $('vpFontPy').addEventListener('change', function () { state.fonts.py = $('vpFontPy').value; changed(); });

  /* ---------- optional auto-fill (loads the shared word list helpers on demand) ---------- */

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = function () { reject(new Error('load ' + src)); };
      document.head.appendChild(s);
    });
  }

  $('vpAuto').addEventListener('click', function () {
    status(T('Looking up pinyin and English…', '正在查拼音和英文……'));
    var ready = window.ChenWordlist ? Promise.resolve() : loadScript('/shared/wordlist-core.js?v=zh-1');
    ready.then(function () {
      return window.ChenWordlist.loadCedict ? window.ChenWordlist.loadCedict().catch(function () {}) : null;
    }).then(function () {
      var W = window.ChenWordlist;
      var n = 0;
      ['words', 'chars'].forEach(function (name) {
        state[name].forEach(function (w) {
          if (!w.zh) return;
          if (!w.py) { w.py = W.toPinyin(w.zh, { spaced: false }) || ''; if (w.py) n++; }
          if (!w.en) { w.en = W.toEnglish(w.zh) || ''; if (w.en) n++; }
        });
      });
      renderTables();
      changed();
      status(T(n + ' blank boxes filled. Please check them.', '补全了 ' + n + ' 个空白格，请检查一下。'));
    }).catch(function () { status(T('Could not load the dictionary. Type pinyin and English by hand.', '词典没加载成功，请手动填写拼音和英文。')); });
  });

  /* ---------- emoji (OpenMoji via the shared emoji-core; loaded only when switched on) ---------- */

  var emojiImgs = {}; // hexcode → { src, data?, promise? }
  var matchTimer = 0;
  var pickerRow = -1;
  var pickerTimer = 0;

  function emojiReady() {
    var p = Promise.resolve();
    if (!window.ChenWordlist) p = p.then(function () { return loadScript('/shared/wordlist-core.js?v=zh-1'); });
    if (!window.ChenEmoji) p = p.then(function () { return loadScript('/shared/emoji-core.js?v=svg-png-1'); });
    return p.then(function () {
      return window.ChenWordlist && window.ChenWordlist.loadCedict ? window.ChenWordlist.loadCedict().catch(function () {}) : null;
    }).then(function () { return window.ChenEmoji.load(); });
  }

  function emojiButton(row, i) {
    var has = row.hex && row.emojiBy !== 'none';
    return '<button type="button" class="vp-emoji' + (has ? '' : ' is-none') + (pickerRow === i ? ' is-open' : '') + '" data-emoji="' + i + '" title="' +
      esc(has ? T('Change the emoji', '换一个 emoji') : T('Choose an emoji', '选一个 emoji')) + '">' +
      (has ? '<img alt="" src="' + esc(window.ChenEmoji ? window.ChenEmoji.svgUrl(row.hex) : '') + '">' : (row.emojiBy === 'none' ? '–' : '＋')) + '</button>';
  }

  /** Finds an emoji for every word that has none yet (a teacher's own choice is never replaced). */
  function autoEmoji() {
    if (!state.emojiOn) return Promise.resolve();
    var todo = state.words.filter(function (w) { return (w.zh || '').trim() && !w.hex && !w.emojiBy; });
    if (!todo.length) { renderTables(); schedule(); return Promise.resolve(); }
    status(T('Matching emoji…', '正在配 emoji……'));
    return emojiReady().then(function (index) {
      var miss = 0;
      todo.forEach(function (w) {
        var hit = window.ChenEmoji.match({ zh: w.zh.trim(), en: (w.en || '').split(/[;,]/)[0].trim() }, index, { translate: true });
        if (hit && hit.hexcode) { w.hex = hit.hexcode; w.emoji = hit.emoji; w.emojiBy = 'auto'; }
        else miss++;
      });
      saveDraft();
      renderTables();
      schedule();
      status(miss ? T(miss + ' words have no emoji yet. Click ＋ next to a word to choose one.', '有 ' + miss + ' 个词没配上 emoji，点词旁边的 ＋ 自己选。')
        : T('Emoji added. Click one to change it.', '已配好 emoji，点图可以换。'));
    }).catch(function () { status(T('The emoji could not be loaded. Check your internet connection.', 'emoji 加载失败，请检查网络连接。')); });
  }

  /** Emoji pictures for the deck: the SVG for the preview, a PNG drawn from it for the .pptx. */
  function emojiImages() {
    var out = {};
    if (!window.ChenEmoji) return out;
    if (state.emojiOn) state.words.forEach(function (w) {
      if (!w.hex || w.emojiBy === 'none') return;
      var e = emojiImgs[w.hex] = emojiImgs[w.hex] || { src: window.ChenEmoji.svgUrl(w.hex) };
      out[w.hex] = e;
    });
    var art = [];
    if (isOn('game-apple')) art.push(Deck.TREE_HEX, Deck.APPLE_HEX);
    if (isOn('game-claw')) art.push(Deck.BOX_HEX);
    art.forEach(function (hex) {
      // The tree is our own copy of OpenMoji's, with the trunk joined up to the leaves.
      out[hex] = emojiImgs[hex] = emojiImgs[hex] || (hex === Deck.TREE_HEX ? { src: '/low-prep/vocab-ppt/tree.svg?v=1', size: 1024 } : { src: window.ChenEmoji.svgUrl(hex) });
    });
    return out;
  }

  function isOn(key) { return state.modules.some(function (m) { return m.on && m.key === key; }); }

  /** The apple and claw games draw OpenMoji pictures even when word emoji are off. */
  function ensureGameArt() {
    if (!(isOn('game-apple') || isOn('game-claw')) || window.ChenEmoji) return Promise.resolve();
    return loadScript('/shared/emoji-core.js?v=svg-png-1').then(function () { schedule(); }, function () {});
  }

  function rasterize(hex) {
    var e = emojiImgs[hex];
    if (e.data) return Promise.resolve();
    e.promise = e.promise || new Promise(function (resolve, reject) {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () {
        var c = document.createElement('canvas');
        c.width = c.height = e.size || 480;
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(function (blob) {
          if (!blob) { reject(new Error('png')); return; }
          blob.arrayBuffer().then(function (buf) { e.data = new Uint8Array(buf); resolve(); }, reject);
        }, 'image/png');
      };
      img.onerror = function () { reject(new Error('svg')); };
      img.src = e.src;
    }).catch(function () {
      // Fall back to OpenMoji's small PNG rather than leaving the picture out.
      return window.ChenEmoji.fetchPng(hex, e.size || 480).then(function (data) { if (data) e.data = data; else e.promise = null; });
    });
    return e.promise;
  }

  function ensureEmojiPngs() {
    var imgs = emojiImages();
    return Promise.all(Object.keys(imgs).map(rasterize));
  }

  $('vpEmojiOn').addEventListener('change', function () {
    state.emojiOn = $('vpEmojiOn').checked;
    if (!state.emojiOn) closePicker();
    renderTables();
    changed();
    if (state.emojiOn) autoEmoji();
  });

  function renderPicker() {
    var root = $('vpPickerResults');
    var query = $('vpPickerSearch').value.trim();
    var w = state.words[pickerRow];
    if (!w || !window.ChenEmoji) return;
    emojiReady().then(function (index) {
      if ($('vpPickerSearch').value.trim() !== query || state.words[pickerRow] !== w) return;
      var results = query ? window.ChenEmoji.search(query, index, { limit: 48 }) : [];
      if (!results.length) {
        root.innerHTML = '<p class="vp-note">' + esc(query ? T('No emoji found. Try another word, in English if you can.', '没有找到。换个词试试，用英文搜更容易找到。') : T('Type a word to search.', '输入一个词来搜索。')) + '</p>';
        return;
      }
      root.innerHTML = results.map(function (entry) {
        var cur = entry.hexcode === w.hex && w.emojiBy !== 'none';
        return '<button type="button" class="vp-pick' + (cur ? ' is-current' : '') + '" data-pick="' + esc(entry.hexcode) + '" data-char="' + esc(entry.emoji) + '" title="' + esc(entry.annotation || '') + '">' +
          '<img alt="' + esc(entry.annotation || '') + '" loading="lazy" src="' + esc(window.ChenEmoji.svgUrl(entry.hexcode)) + '"></button>';
      }).join('');
    }).catch(function () { root.innerHTML = '<p class="vp-note">' + esc(T('The emoji could not be loaded. Check your internet connection.', 'emoji 加载失败，请检查网络连接。')) + '</p>'; });
  }

  function openPicker(i) {
    var w = state.words[i];
    if (!w) return;
    pickerRow = i;
    $('vpPickerTitle').textContent = T('Emoji for ', '给这个词选 emoji：') + (w.zh || '');
    $('vpPickerSearch').value = (w.zh || '').trim();
    $('vpPicker').hidden = false;
    renderTables();
    $('vpPickerResults').innerHTML = '';
    emojiReady().then(renderPicker, renderPicker);
    $('vpPickerSearch').focus();
    $('vpPickerSearch').select();
  }

  function closePicker() {
    if (pickerRow < 0) return;
    pickerRow = -1;
    $('vpPicker').hidden = true;
    renderTables();
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-emoji]');
    if (b) { openPicker(Number(b.dataset.emoji)); return; }
    var p = e.target.closest('[data-pick]');
    if (p && pickerRow >= 0) {
      var w = state.words[pickerRow];
      w.hex = p.dataset.pick;
      w.emoji = p.dataset.char;
      w.emojiBy = 'pick';
      // Remembered per word, so the site's other tools use the same picture.
      window.ChenEmoji.remember({ zh: (w.zh || '').trim() }, w.emoji);
      closePicker();
      changed();
    }
  });
  $('vpPickerSearch').addEventListener('input', function () { clearTimeout(pickerTimer); pickerTimer = setTimeout(renderPicker, 250); });
  $('vpPickerClose').addEventListener('click', closePicker);
  $('vpPickerNone').addEventListener('click', function () {
    var w = state.words[pickerRow];
    if (w) { w.emojiBy = 'none'; w.hex = ''; w.emoji = ''; }
    closePicker();
    changed();
  });

  /* ---------- modules ---------- */

  function opt(key) { return (state.opts[key] = state.opts[key] || {}); }

  function checkbox(key, field, label, dflt) {
    var on = opt(key)[field] == null ? dflt : opt(key)[field];
    return '<label class="vp-check"><input type="checkbox" data-opt="' + key + '" data-field="' + field + '"' + (on ? ' checked' : '') + '> ' + label + '</label>';
  }

  function instrBox(key) {
    var v = opt(key).instr == null ? Deck.DEFAULT_INSTR[key] : opt(key).instr;
    return '<label class="vp-mini">' + T('Instructions on the slide', '幻灯片上的活动指令') + ' <button type="button" class="vp-link vp-reset" data-reset="' + key + '">' + T('reset', '恢复默认') + '</button></label>' +
      '<textarea rows="2" data-opt="' + key + '" data-field="instr">' + esc(v) + '</textarea>';
  }

  function settingsFor(key) {
    var py = T('Show pinyin', '显示拼音');
    var en = T('Show English', '显示英文');
    switch (key) {
      case 'dn-radical': return instrBox(key);
      case 'dn-copy': return instrBox(key) + checkbox(key, 'showPy', py, true);
      case 'dn-partner': return instrBox(key) + checkbox(key, 'showPy', py, true) + checkbox(key, 'showEn', en, true) + checkbox(key, 'showPattern', T('Show the answer pattern', '显示回答句型'), true);
      case 'dn-writing': return instrBox(key) + checkbox(key, 'showPy', py, false) + checkbox(key, 'showPattern', T('Add the sentence pattern as a scaffold', '附上句型支架'), true) +
        '<p class="vp-note">' + T('Questions ticked “Use in Write it down” appear here (3 per slide).', '勾选了「用于独立书写」的问题会出现在这里（每页 3 题）。') + '</p>';
      case 'dn-picture': return instrBox(key) + checkbox(key, 'showPy', py, true) + checkbox(key, 'showEn', en, false) + pictureItems();
      case 'new-words': {
        var m = opt(key).mode || 'step';
        return '<label class="vp-check"><input type="radio" name="vpNwMode" data-opt="new-words" data-field="mode" value="step"' + (m === 'step' ? ' checked' : '') + '> ' + T('Click by click: characters → pinyin → English', '逐次点击：汉字 → 拼音 → 英文') + '</label>' +
          '<label class="vp-check"><input type="radio" name="vpNwMode" data-opt="new-words" data-field="mode" value="all"' + (m === 'all' ? ' checked' : '') + '> ' + T('Show all three at once', '三项一起显示') + '</label>';
      }
      case 'review': return checkbox(key, 'showPy', py, false) + checkbox(key, 'showEn', en, false);
      case 'game-missing': {
        var r = Number(opt(key).rounds) || 2;
        return '<label class="vp-mini">' + T('Rounds (one slide each)', '轮数（每轮一页）') + ' <select data-opt="game-missing" data-field="rounds">' +
          [1, 2, 3, 4, 5].map(function (n) { return '<option' + (n === r ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></label>' +
          checkbox(key, 'showPy', py, false) + '<button type="button" class="vp-link" data-reseed="game-missing">🔀 ' + T('Pick other missing words', '换别的词消失') + '</button>' +
          '<p class="vp-note">' + T('Click 1: one word disappears. Click 2: the answer appears in its place. Uses up to 12 words.', '第一次点击：一个词消失；第二次点击：在原位公布答案。最多用 12 个词。') + '</p>';
      }
      case 'game-reveal': {
        var o = opt(key).order || 'seq';
        return '<label class="vp-mini">' + T('Reveal order', '揭开顺序') + ' <select data-opt="game-reveal" data-field="order"><option value="seq"' + (o === 'seq' ? ' selected' : '') + '>' + T('1, 2, 3 …', '按编号 1、2、3……') + '</option><option value="random"' + (o === 'random' ? ' selected' : '') + '>' + T('Random', '随机') + '</option></select></label>' +
          checkbox(key, 'showPy', py, false) + checkbox(key, 'showEn', en, false) + '<p class="vp-note">' + T('Each click uncovers one card; uncovered words stay. 12 cards per slide.', '每点一次揭开一格，揭开的词保持可见。每页 12 格。') + '</p>';
      }
      case 'game-apple': {
        var sp = opt(key).speed || 'normal';
        return '<label class="vp-mini">' + T('Falling speed', '掉落速度') + ' <select data-opt="game-apple" data-field="speed">' +
          [['fast', T('Fast', '快')], ['normal', T('Medium', '中')], ['slow', T('Slow', '慢')]].map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === sp ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select></label>' +
          checkbox(key, 'blanks', T('Mix in blank apples (stay quiet!)', '混入空苹果（不出声！）'), true) +
          checkbox(key, 'review', T('Last click: all the words under the tree', '最后一下：所有词落在树下复习'), true) +
          checkbox(key, 'showPy', py, false) + '<button type="button" class="vp-link" data-reseed="game-apple">🔀 ' + T('Shuffle the order', '换一个顺序') + '</button>' +
          '<p class="vp-note">' + T('Each click shakes the tree and one apple falls past the screen; read the word before it is gone. 8 words per slide.', '每点一次，树摇一摇，掉下一个苹果，穿过屏幕就不见了，要在它掉下去之前读出来。每页 8 个词。') + '</p>';
      }
      case 'game-claw': {
        var cm = opt(key).mode || 'word';
        return '<label class="vp-mini">' + T('Question type', '题型') + ' <select data-opt="game-claw" data-field="mode">' +
          [['word', T('See the picture, pick the word', '看图选词')], ['pic', T('See the word, pick the picture', '看词选图')], ['both', T('Both, taking turns', '两种轮流')]].map(function (x) {
            return '<option value="' + x[0] + '"' + (x[0] === cm ? ' selected' : '') + '>' + x[1] + '</option>';
          }).join('') + '</select></label>' +
          checkbox(key, 'showPy', py, false) + '<button type="button" class="vp-link" data-reseed="game-claw">🔀 ' + T('Shuffle the prizes', '换一组奖品') + '</button>' +
          '<p class="vp-note">' + T('One question per word, three prizes. Students press button A, B or C: the right prize is picked up and dropped in the box, a wrong one just wobbles. Pictures come from the word emoji (switch them on above); a word without one is shown by its English.',
            '每个生词一页，三选一。学生按 A、B、C 按钮：选对了，爪子把奖品夹进箱子；选错了，奖品晃一晃。图片用生词的 emoji（在上面打开「给生词配 emoji」），没有图的词显示英文。') + '</p>';
      }
      case 'game-fly': return checkbox(key, 'showPy', py, false) + checkbox(key, 'showEn', en, false) + '<p class="vp-note">' + T('Each click flies in one card; earlier cards stay. 12 cards per slide.', '每点一次飞入一张词卡，之前的留在原位。每页 12 张。') + '</p>';
      case 'strokes': return '<p class="vp-note">' + T('One slide per character in “Characters to write”: big character, numbered stroke steps and practice boxes.', '「练写字」里每个字一页：大字、编号笔顺和田字格。') + '</p>';
      case 'cover': return '';
      default: return '';
    }
  }

  function pictureItems() {
    var items = opt('dn-picture').items = opt('dn-picture').items || [];
    var qOptions = '<option value="">' + T('— pick a question —', '— 从问题列表选 —') + '</option>' + state.questions.map(function (q, i) {
      return '<option value="' + i + '">' + esc(q.zh) + '</option>';
    }).join('');
    return '<div class="vp-pics">' + items.map(function (it, i) {
      var thumb = it.image && it.image.src ? '<img src="' + it.image.src + '" alt="">' : '<span>' + T('No picture', '还没有图') + '</span>';
      return '<div class="vp-pic" data-pic="' + i + '">' +
        '<div class="vp-pic-thumb">' + thumb + '</div>' +
        '<div class="vp-pic-fields">' +
        '<label class="vp-file">📷 ' + T('Choose picture', '选择图片') + '<input type="file" accept="image/*" data-pic-file="' + i + '"></label>' +
        '<select data-pic-q="' + i + '">' + qOptions + '</select>' +
        '<input data-pic-f="question" data-pic-i="' + i + '" value="' + esc(it.question) + '" placeholder="' + T('Question, e.g. 这是谁？', '问题，比如：这是谁？') + '">' +
        '<input data-pic-f="py" data-pic-i="' + i + '" value="' + esc(it.py) + '" placeholder="' + T('Pinyin (optional)', '拼音（可不填）') + '">' +
        '<input data-pic-f="options" data-pic-i="' + i + '" value="' + esc(it.options) + '" placeholder="' + T('Options: 爸爸、妈妈、姐姐', '选项：爸爸、妈妈、姐姐') + '">' +
        '<label class="vp-mini">' + T('Answer (shown on click)', '答案（点击后显示）') + ' <select data-pic-f="answer" data-pic-i="' + i + '"><option value="">' + T('none', '不显示') + '</option>' +
        'ABCDEF'.split('').map(function (L) { return '<option' + (it.answer === L ? ' selected' : '') + '>' + L + '</option>'; }).join('') + '</select></label>' +
        '<button type="button" class="vp-link" data-pic-del="' + i + '">✕ ' + T('Remove', '删除这张') + '</button>' +
        '</div></div>';
    }).join('') + '<button type="button" class="vp-link" id="vpPicAdd">+ ' + T('Add a picture question', '加一道看图题') + '</button>' +
      '<p class="vp-note">' + T('Pictures are resized in your browser and are not uploaded or saved in the draft.', '图片只在你的浏览器里缩小处理，不上传，也不存进草稿。') + '</p></div>';
  }

  function renderModules() {
    $('vpModules').innerHTML = state.modules.map(function (m, i) {
      var name = MODULE_NAMES[m.key];
      var settings = settingsFor(m.key);
      return '<li class="vp-mod' + (m.on ? ' is-on' : '') + '">' +
        '<div class="vp-mod-head"><label class="vp-check"><input type="checkbox" data-mod="' + i + '"' + (m.on ? ' checked' : '') + '> <b>' + esc(T(name[0], name[1])) + '</b></label>' +
        '<span class="vp-mod-move"><button type="button" data-move="' + i + '" data-dir="-1" aria-label="' + T('Move up', '上移') + '"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
        '<button type="button" data-move="' + i + '" data-dir="1" aria-label="' + T('Move down', '下移') + '"' + (i === state.modules.length - 1 ? ' disabled' : '') + '>↓</button></span></div>' +
        (m.on && settings ? '<div class="vp-mod-body">' + settings + '</div>' : '') + '</li>';
    }).join('');
  }

  $('vpModules').addEventListener('change', function (e) {
    var t = e.target;
    if (t.dataset.mod != null) { state.modules[Number(t.dataset.mod)].on = t.checked; renderModules(); changed(); return; }
    if (t.dataset.opt) {
      var o = opt(t.dataset.opt);
      if (t.type === 'checkbox') o[t.dataset.field] = t.checked;
      else if (t.type === 'radio') o[t.dataset.field] = t.value;
      else if (t.tagName === 'SELECT') o[t.dataset.field] = t.dataset.field === 'rounds' ? Number(t.value) : t.value;
      changed();
      return;
    }
    if (t.dataset.picQ != null) {
      var q = state.questions[Number(t.value)];
      var it = opt('dn-picture').items[Number(t.dataset.picQ)];
      if (q && it) { it.question = q.zh; it.py = q.py || ''; it.en = q.en || ''; renderModules(); changed(); }
      return;
    }
    if (t.dataset.picF === 'answer') { opt('dn-picture').items[Number(t.dataset.picI)].answer = t.value; changed(); return; }
    if (t.dataset.picFile != null && t.files && t.files[0]) {
      var item = opt('dn-picture').items[Number(t.dataset.picFile)];
      status(T('Preparing the picture…', '正在处理图片……'));
      prepareImage(t.files[0]).then(function (img) { item.image = img; renderModules(); changed(); status(''); })
        .catch(function () { status(T('That file could not be read as a picture.', '这个文件无法作为图片读取。')); });
    }
  });

  $('vpModules').addEventListener('input', function (e) {
    var t = e.target;
    if (t.dataset.opt && t.dataset.field === 'instr') { opt(t.dataset.opt).instr = t.value; changed(); }
    if (t.dataset.picF && t.dataset.picF !== 'answer') { opt('dn-picture').items[Number(t.dataset.picI)][t.dataset.picF] = t.value; changed(); }
  });

  $('vpModules').addEventListener('click', function (e) {
    var mv = e.target.closest('[data-move]');
    if (mv) {
      var i = Number(mv.dataset.move);
      var j = i + Number(mv.dataset.dir);
      if (j < 0 || j >= state.modules.length) return;
      var tmp = state.modules[i]; state.modules[i] = state.modules[j]; state.modules[j] = tmp;
      renderModules(); changed();
      return;
    }
    var rs = e.target.closest('[data-reset]');
    if (rs) { delete opt(rs.dataset.reset).instr; renderModules(); changed(); return; }
    var seed = e.target.closest('[data-reseed]');
    if (seed) { opt(seed.dataset.reseed).seed = Math.floor(Math.random() * 100000) + 1; changed(); return; }
    if (e.target.id === 'vpPicAdd') {
      opt('dn-picture').items.push({ question: '', py: '', en: '', options: state.words.slice(0, 3).map(function (w) { return w.zh; }).join('、'), answer: '' });
      renderModules(); changed();
      return;
    }
    var pd = e.target.closest('[data-pic-del]');
    if (pd) { opt('dn-picture').items.splice(Number(pd.dataset.picDel), 1); renderModules(); changed(); }
  });

  /* ---------- pictures: resize in the browser ---------- */

  function canvasToImage(canvas, type) {
    return new Promise(function (resolve) {
      canvas.toBlob(function (blob) {
        blob.arrayBuffer().then(function (buf) {
          resolve({ data: new Uint8Array(buf), ext: type === 'image/png' ? 'png' : 'jpeg', w: canvas.width, h: canvas.height, src: URL.createObjectURL(blob) });
        });
      }, type, 0.86);
    });
  }

  function prepareImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * scale));
        c.height = Math.max(1, Math.round(img.naturalHeight * scale));
        var g = c.getContext('2d');
        var png = file.type === 'image/png' || file.type === 'image/gif';
        if (!png) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
        g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        canvasToImage(c, png ? 'image/png' : 'image/jpeg').then(resolve);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('not an image')); };
      img.src = url;
    });
  }

  /** Original illustration for the Family example: four family members, an arrow on 妈妈. */
  function familyPicture() {
    var c = document.createElement('canvas');
    c.width = 960; c.height = 720;
    var g = c.getContext('2d');
    g.fillStyle = '#e8f1ea'; g.fillRect(0, 0, 960, 720);
    g.fillStyle = '#d5e6d8'; g.fillRect(0, 560, 960, 160);
    var people = [
      { x: 190, h: 330, body: '#3d6fa8', hair: '#3a2a20', skirt: false },
      { x: 390, h: 310, body: '#c8553d', hair: '#3a2a20', skirt: true, long: true },
      { x: 580, h: 250, body: '#e0a43b', hair: '#5a3a24', skirt: true, long: true },
      { x: 760, h: 200, body: '#2e9c8f', hair: '#5a3a24', skirt: false }
    ];
    people.forEach(function (p) {
      var top = 580 - p.h;
      var r = p.h * 0.16;
      g.fillStyle = p.body;
      if (p.skirt) { g.beginPath(); g.moveTo(p.x - r * 0.9, top + r * 2.1); g.lineTo(p.x + r * 0.9, top + r * 2.1); g.lineTo(p.x + r * 1.5, top + p.h * 0.78); g.lineTo(p.x - r * 1.5, top + p.h * 0.78); g.closePath(); g.fill(); }
      else g.fillRect(p.x - r, top + r * 2.1, r * 2, p.h * 0.5);
      g.fillStyle = '#3a4a43';
      g.fillRect(p.x - r * 0.7, top + p.h * 0.75, r * 0.5, p.h * 0.25);
      g.fillRect(p.x + r * 0.2, top + p.h * 0.75, r * 0.5, p.h * 0.25);
      g.fillStyle = p.hair;
      if (p.long) { g.beginPath(); g.ellipse(p.x, top + r * 1.25, r * 1.2, r * 1.5, 0, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#f6d7b8';
      g.beginPath(); g.arc(p.x, top + r, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = p.hair;
      g.beginPath(); g.arc(p.x, top + r * 0.8, r, Math.PI, 0); g.fill();
      g.fillStyle = '#3a4a43';
      g.beginPath(); g.arc(p.x - r * 0.35, top + r * 1.05, r * 0.09, 0, 7); g.arc(p.x + r * 0.35, top + r * 1.05, r * 0.09, 0, 7); g.fill();
      g.strokeStyle = '#3a4a43'; g.lineWidth = 3;
      g.beginPath(); g.arc(p.x, top + r * 1.25, r * 0.35, 0.2, Math.PI - 0.2); g.stroke();
    });
    // arrow pointing at 妈妈
    g.fillStyle = '#c8553d';
    g.beginPath(); g.moveTo(390, 238); g.lineTo(360, 180); g.lineTo(380, 180); g.lineTo(380, 110); g.lineTo(400, 110); g.lineTo(400, 180); g.lineTo(420, 180); g.closePath(); g.fill();
    return canvasToImage(c, 'image/png');
  }

  /* ---------- example / clear ---------- */

  $('vpExample').addEventListener('click', function () {
    var F = Deck.FAMILY;
    var emojiOn = state.emojiOn;
    closePicker();
    state = defaultState();
    state.emojiOn = emojiOn;
    state.lessonTitle = F.lessonTitle;
    state.words = F.words.map(function (w) { return Object.assign({}, w); });
    state.chars = Deck.extractChars(F.words).filter(function (c) { return F.chars.indexOf(c.zh) >= 0; });
    state.questions = F.questions.map(function (q) { return Object.assign({}, q); });
    state.patterns = F.patterns.map(function (p) { return Object.assign({}, p); });
    state.modules.forEach(function (m) { m.on = true; });
    var item = Object.assign({}, F.picture);
    state.opts['dn-picture'].items = [item];
    familyPicture().then(function (img) { item.image = img; renderModules(); changed(); });
    syncInputs();
    changed();
    status(T('Family example loaded. Try changing anything.', '已载入「家庭」示例，可以随意修改。'));
    if (state.emojiOn) autoEmoji();
  });

  $('vpClear').addEventListener('click', function () {
    if (!window.confirm(T('Clear all words, characters, questions and patterns?', '清空所有生词、练写字、问题和句型？'))) return;
    var emojiOn = state.emojiOn;
    closePicker();
    state = defaultState();
    state.emojiOn = emojiOn;
    syncInputs();
    changed();
  });

  function syncInputs() {
    $('vpTitle').value = state.lessonTitle || '';
    $('vpEmojiOn').checked = !!state.emojiOn;
    $('vpFontZh').value = state.fonts.zh;
    $('vpFontPy').value = state.fonts.py;
    renderTables();
    renderModules();
  }

  /* ---------- stroke data ---------- */

  function strokesWanted() {
    return state.modules.some(function (m) { return m.on && m.key === 'strokes'; });
  }

  function loadStrokesModule() {
    if (window.VocabPptStrokes) return Promise.resolve();
    return loadScript('/low-prep/vocab-ppt/strokes.js?v=1');
  }

  /** Fetches stroke pictures for the selected characters; re-renders when new ones arrive. */
  function ensureStrokes() {
    if (!strokesWanted()) return Promise.resolve();
    var chars = state.chars.map(function (c) { return (c.zh || '').trim(); }).filter(Boolean);
    var todo = chars.filter(function (ch) { return !strokeCache[ch]; });
    if (!todo.length) return Promise.all(chars.map(function (ch) { return strokeCache[ch] && strokeCache[ch].promise; }));
    return loadStrokesModule().then(function () {
      return Promise.all(todo.map(function (ch) {
        var entry = strokeCache[ch] = { status: 'loading' };
        entry.promise = window.VocabPptStrokes.picture(ch).then(function (img) {
          entry.status = img ? 'ok' : 'none';
          entry.img = img;
        }).catch(function () { entry.status = 'none'; });
        return entry.promise;
      }));
    }).then(function () { schedule(); });
  }

  function strokeImages() {
    var out = {};
    Object.keys(strokeCache).forEach(function (ch) { if (strokeCache[ch].img) out[ch] = strokeCache[ch].img; });
    return out;
  }

  /* ---------- preview ---------- */

  var FONT_CSS = {
    KaiTi: 'KaiTi, STKaiti, "Kaiti SC", "Kaiti TC", serif',
    'Kaiti SC': '"Kaiti SC", STKaiti, KaiTi, serif',
    'Microsoft YaHei': '"Microsoft YaHei", "PingFang SC", sans-serif',
    SimSun: 'SimSun, "Songti SC", serif',
    Arial: 'Arial, Helvetica, sans-serif',
    'Segoe Print': '"Segoe Print", "Comic Sans MS", cursive',
    Andika: '"Andika VP", Andika, Arial, sans-serif'
  };

  function fontsForDeck() {
    return { zh: state.fonts.zh, py: state.fonts.py, en: 'Arial' };
  }

  function pct(v, total) { return (v / total * 100).toFixed(3) + '%'; }
  function cq(pt) { return (pt / 960 * 100).toFixed(3) + 'cqw'; }

  function elHtml(el, step, i) {
    var vis = Deck.visibleAt(el, step);
    var data = ' data-i="' + i + '"' + (el.key ? ' data-key="' + esc(el.key) + '"' : '');
    var style = 'left:' + pct(el.x, Deck.SW) + ';top:' + pct(el.y, Deck.SH) + ';width:' + pct(el.w, Deck.SW) + ';height:' + pct(el.h, Deck.SH) + ';';
    if (!vis) style += 'visibility:hidden;';
    var moving = step && (el.anims || []).filter(function (a) { return a.step === step && (a.fx === 'fall' || a.fx === 'teeter'); })[0];
    var cls = '';
    if (moving) {
      cls = moving.fx === 'fall' ? ' vp-fall' : ' vp-teeter';
      style += 'animation-delay:' + (moving.delay || 0) + 'ms;animation-duration:' + (moving.fx === 'fall' ? (moving.dur || 2000) : 1000) + 'ms;';
      if (moving.fx === 'fall') style += '--vp-rise:' + (-(moving.rise || el.y + el.h) / Deck.SW * 100).toFixed(3) + 'cqw;';
    }
    var fonts = fontsForDeck();
    if (el.type === 'line') {
      var ln = el.line || {};
      var b = cq(ln.w || 1) + ' ' + (ln.dash ? 'dashed' : 'solid') + ' #' + (ln.color || '333');
      return '<div class="vp-el"' + data + ' style="' + style + (el.w ? 'border-top:' + b : 'border-left:' + b) + '"></div>';
    }
    if (el.type === 'image') {
      return '<img class="vp-el' + cls + '"' + data + ' alt="" src="' + (el.src || '') + '" style="' + style + (el.line ? 'outline:1px solid #' + el.line.color + ';' : '') + '">';
    }
    if (el.fill) style += 'background:#' + el.fill + ';';
    if (el.line) style += 'border:' + cq(el.line.w || 1) + ' ' + (el.line.dash ? 'dashed' : 'solid') + ' #' + el.line.color + ';';
    if (el.shape === 'ellipse') style += 'border-radius:50%;';
    else if (el.shape === 'roundRect') style += 'border-radius:' + ((el.radius == null ? 0.12 : el.radius) * Math.min(el.w, el.h) / Deck.SW * 100).toFixed(3) + 'cqw;';
    var inset = el.inset == null ? 0.08 : el.inset;
    style += 'padding:' + (inset / Deck.SW * 100).toFixed(3) + 'cqw;justify-content:' + ({ t: 'flex-start', b: 'flex-end' }[el.anchor] || 'center') + ';';
    var paras = (el.paras || []).map(function (p) {
      var runs = (p.runs || []).map(function (r) {
        var face = FONT_CSS[fonts[r.font || 'zh']] || fonts[r.font || 'zh'];
        return '<span style="font-family:' + esc(face) + ';font-size:' + cq(r.size || 18) + ';color:#' + (r.color || '1F2D27') + ';' + (r.bold ? 'font-weight:700;' : '') + (r.italic ? 'font-style:italic;' : '') + '">' + esc(r.t) + '</span>';
      }).join('');
      return '<div style="text-align:' + ({ l: 'left', r: 'right' }[p.align] || 'center') + ';line-height:' + (1.15 * (p.lineSpacing || 1)) + ';' + (p.spaceBefore ? 'margin-top:' + cq(p.spaceBefore) + ';' : '') + '">' + (runs || '&nbsp;') + '</div>';
    }).join('');
    return '<div class="vp-el vp-tx' + cls + (el.key ? ' vp-trigger' : '') + '"' + data + ' style="' + style + '">' + paras + '</div>';
  }

  function slideHtml(slide, step) {
    return '<div class="vp-slide" style="background:#' + (slide.bg || 'FFFDF7') + '">' + slide.els.map(function (el, i) { return elHtml(el, step, i); }).join('') + '</div>';
  }

  var WARN = {
    empty: function (w) {
      var why = {
        'dn-radical': T('add characters in “Characters to write”', '请在「练写字」里加字'),
        'dn-copy': T('add characters in “Characters to write”', '请在「练写字」里加字'),
        strokes: T('add characters in “Characters to write”', '请在「练写字」里加字'),
        'dn-picture': T('add a picture question in its settings', '请在设置里加一道看图题'),
        'dn-partner': T('add at least one question', '请至少加一个问题'),
        'dn-writing': T('tick “Use in Write it down” on a question', '请在问题上勾选「用于独立书写」'),
        'game-missing': T('needs at least 3 words', '至少需要 3 个词')
      }[w.module] || T('add words first', '请先加生词');
      var n = MODULE_NAMES[w.module];
      return T(n[0], n[1]) + T(': no slides yet — ', '：还没有幻灯片——') + why + T('.', '。');
    },
    crowded: function (w) { return T('Review: ' + w.detail + ' words on one slide — the characters get small. It still fits; up to about 20 reads best from the back of the room.', '全词复习：' + w.detail + ' 个词放在一页，字会比较小。仍然保留一页，约 20 个以内后排看得最清楚。'); },
    first12: function () { return T("What's Missing? uses the first 12 words.", "What's Missing? 只用前 12 个词。"); },
    nostroke: function (w) { return T('No stroke-order data for “' + w.detail + '”. Its slide keeps the big character and practice boxes; add the order by hand.', '「' + w.detail + '」暂无笔顺数据。这一页仍保留大字和田字格，笔顺请老师手动补充。'); }
  };

  var previewSteps = [];

  function render() {
    current = Deck.build(state, { strokeImages: strokeImages(), emojiImages: emojiImages() });
    var loading = strokesWanted() && state.chars.some(function (c) { var e = strokeCache[(c.zh || '').trim()]; return !e || e.status === 'loading'; });
    var warnings = current.warnings.filter(function (w) { return !(loading && w.code === 'nostroke'); });
    $('vpWarnings').innerHTML = warnings.map(function (w) { return '<li>⚠️ ' + esc(WARN[w.code] ? WARN[w.code](w) : w.code) + '</li>'; }).join('') +
      (loading ? '<li class="vp-info">⏳ ' + T('Loading stroke-order data…', '正在加载笔顺数据……') + '</li>' : '');
    var slides = current.slides;
    previewSteps = slides.map(function () { return 0; });
    if (!slides.length) {
      $('vpSlides').innerHTML = '<p class="vp-empty">' + T('Load the Family example or add some words to see slides here.', '载入「家庭」示例或输入生词，这里会出现幻灯片。') + '</p>';
    } else {
      $('vpSlides').innerHTML = slides.map(function (s, i) {
        var n = Deck.steps(s);
        return '<figure class="vp-thumb" data-slide="' + i + '" tabindex="0" role="button" aria-label="' + esc(T('Play slide ', '放映第 ') + (i + 1) + T('', ' 页')) + '">' + slideHtml(s, 0) +
          '<figcaption><span>' + (i + 1) + '. ' + esc(s.label) + '</span>' + (n ? '<span class="vp-clicks">🖱 ' + n + T(n > 1 ? ' clicks' : ' click', ' 次点击') + '</span>' : '') + '</figcaption></figure>';
      }).join('');
    }
    var clicks = slides.reduce(function (a, s) { return a + Deck.steps(s); }, 0);
    $('vpSummary').textContent = slides.length ? T(slides.length + ' slides · ' + clicks + ' click steps', '共 ' + slides.length + ' 张幻灯片 · ' + clicks + ' 个点击步骤') : '';
    $('vpDownload').disabled = !slides.length;
  }

  var timer = 0;
  function schedule() { clearTimeout(timer); timer = setTimeout(render, 200); }

  function changed() {
    saveDraft();
    ensureStrokes();
    ensureGameArt();
    schedule();
  }

  function status(msg) { $('vpStatus').textContent = msg || ''; }

  /* ---------- slide show preview ---------- */

  var show = { i: 0, step: 0 };

  function showRender() {
    var s = current.slides[show.i];
    if (!s) return;
    $('vpShowStage').innerHTML = slideHtml(s, show.step);
    var n = Deck.steps(s);
    $('vpShowInfo').textContent = (show.i + 1) + ' / ' + current.slides.length + (n ? T(' · click ' + show.step + ' of ' + n, ' · 第 ' + show.step + ' / ' + n + ' 次点击') : '');
  }

  function showNext() {
    var s = current.slides[show.i];
    if (show.step < Deck.steps(s)) show.step += 1;
    else if (show.i < current.slides.length - 1) { show.i += 1; show.step = 0; }
    showRender();
  }

  function showPrev() {
    if (show.step > 0) show.step -= 1;
    else if (show.i > 0) { show.i -= 1; show.step = Deck.steps(current.slides[show.i]); }
    showRender();
  }

  function openShow(i) {
    show = { i: i, step: 0 };
    $('vpShow').hidden = false;
    document.body.classList.add('vp-showing');
    showRender();
  }

  function closeShow() { $('vpShow').hidden = true; document.body.classList.remove('vp-showing'); }

  $('vpSlides').addEventListener('click', function (e) {
    var f = e.target.closest('[data-slide]');
    if (f) openShow(Number(f.dataset.slide));
  });
  $('vpSlides').addEventListener('keydown', function (e) {
    var f = e.target.closest('[data-slide]');
    if (f && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openShow(Number(f.dataset.slide)); }
  });
  /** Plays what a trigger shape starts (the claw machine's buttons), as PowerPoint would. */
  function playTrigger(key) {
    var s = current.slides[show.i];
    var stage = $('vpShowStage');
    var found = false;
    var inch = function (v) { return (v / Deck.SW * 100).toFixed(3) + 'cqw'; };
    var move = function (v) { return 'translate(' + inch(v[0]) + ',' + inch(v[1]) + ')'; };
    s.els.forEach(function (el, i) {
      var node = stage.querySelector('[data-i="' + i + '"]');
      (el.anims || []).forEach(function (a) {
        if (a.on !== key || !node || !node.animate) return;
        found = true;
        var t = { delay: a.delay || 0, fill: 'forwards' };
        if (a.fx === 'path') node.animate([{ transform: move(a.from || [0, 0]) }, { transform: move(a.to || [0, 0]) }], Object.assign(t, { duration: a.dur || 1000 }));
        else if (a.fx === 'teeter') node.animate([{ transform: 'none' }, { transform: 'rotate(4deg)' }, { transform: 'rotate(-4deg)' }, { transform: 'rotate(4deg)' }, { transform: 'rotate(-2deg)' }, { transform: 'none' }], Object.assign(t, { duration: 1000, fill: 'none' }));
        else if (a.fx === 'fade' || a.fx === 'appear') node.animate([{ visibility: 'visible', opacity: a.fx === 'fade' ? 0 : 1 }, { visibility: 'visible', opacity: 1 }], Object.assign(t, { duration: a.fx === 'fade' ? 500 : 1 }));
        else if (a.fx === 'fadeOut' || a.fx === 'disappear') node.animate([{ visibility: 'visible', opacity: 1 }, { visibility: 'hidden', opacity: 0 }], Object.assign(t, { duration: a.fx === 'fadeOut' ? 500 : 1 }));
      });
    });
    return found;
  }

  $('vpShowStage').addEventListener('click', function (e) {
    var k = e.target.closest('[data-key]');
    if (k && playTrigger(k.dataset.key)) return;
    showNext();
  });
  $('vpShow').addEventListener('click', function (e) {
    var b = e.target.closest('[data-show]');
    if (!b) return;
    if (b.dataset.show === 'next') showNext();
    if (b.dataset.show === 'prev') showPrev();
    if (b.dataset.show === 'close') closeShow();
  });
  document.addEventListener('keydown', function (e) {
    if ($('vpShow').hidden) return;
    if (e.key === 'Escape') closeShow();
    else if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ' || e.key === 'Enter') { e.preventDefault(); showNext(); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); showPrev(); }
  });

  /* ---------- download ---------- */

  /** Andika (SIL OFL, unmodified) is embedded so the single-storey ɑ shows on computers without the font. */
  var andikaPromise = null;
  function pinyinFont() {
    if (state.fonts.py !== 'Andika') return Promise.resolve(null);
    andikaPromise = andikaPromise || fetch('/low-prep/vocab-ppt/fonts/Andika-Regular.ttf').then(function (r) {
      if (!r.ok) throw new Error('font ' + r.status);
      return r.arrayBuffer();
    }).then(function (buf) {
      return { typeface: 'Andika', panose: '02000000000000000000', regular: new Uint8Array(buf) };
    }).catch(function () { andikaPromise = null; return null; });
    return andikaPromise;
  }

  function fileName() {
    var base = (state.lessonTitle || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    return (base || T('Vocabulary lesson', '词汇课')) + '.pptx';
  }

  $('vpDownload').addEventListener('click', function () {
    var btn = $('vpDownload');
    btn.disabled = true;
    status(T('Building the PowerPoint…', '正在生成 PPT……'));
    var libs = [];
    if (!window.JSZip) libs.push(loadScript('/vendor/jszip.min.js'));
    if (!window.VocabPptWriter) libs.push(loadScript('/low-prep/vocab-ppt/pptx-writer.js?v=6'));
    Promise.all(libs).then(function () { return ensureGameArt(); }).then(function () { return Promise.all([ensureStrokes(), pinyinFont(), ensureEmojiPngs()]); }).then(function (got) {
      current = Deck.build(state, { strokeImages: strokeImages(), emojiImages: emojiImages() });
      return window.VocabPptWriter.buildPptx({ title: state.lessonTitle || 'Vocabulary', fonts: fontsForDeck(), slides: current.slides, embeddedFonts: got[1] ? [got[1]] : [] }, window.JSZip, 'blob');
    }).then(function (blob) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = fileName();
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
      status(T('Downloaded ' + fileName() + ' (' + current.slides.length + ' slides).', '已下载 ' + fileName() + '（' + current.slides.length + ' 张幻灯片）。'));
    }).catch(function (err) {
      console.error(err);
      status(T('Could not build the file. Please try again.', '生成失败，请再试一次。'));
    }).then(function () { btn.disabled = false; });
  });

  /* ---------- start ---------- */

  loadDraft();
  syncInputs();
  ensureStrokes();
  ensureGameArt();
  render();
  if (state.emojiOn) emojiReady().then(function () { renderTables(); autoEmoji(); }, function () {});
})();
