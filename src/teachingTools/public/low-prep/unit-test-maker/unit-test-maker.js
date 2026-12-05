/* 单元测试生成器 · Unit Test Maker
 * Word list → a printable unit test with points and an answer key.
 * Character facts (radical / strokes / structure) come from makemeahanzi
 * (data/char-info.json.gz, built by scripts/build-unit-test-data.js); radical
 * meanings from the 部件卡片 guide; English + example words from CC-CEDICT.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'ut-test-v1';
  var FIX_KEY = 'ut-char-fixes-v1';
  var CJK = /[㐀-鿿豈-﫿]/;
  var CJK_ALL = /[㐀-鿿豈-﫿]/g;
  var EMOJI = /\p{Extended_Pictographic}/u;
  var END_PUNCT = /[。？！?!.，,；;：:]+$/;
  var LETTERS = 'ABCDEFGH';
  var NUMS = '一二三四五六七八九十';

  var CEDICT_URL = '/low-prep/vocab-glossary/cedict.json.gz';
  var CHAR_URL = '/low-prep/unit-test-maker/data/char-info.json.gz';
  var GUIDE_URL = '/low-prep/component-cards/data/component-guide.json';

  var STRUCTURES = { D: '独体', L: '左右', M: '左中右', T: '上下', U: '上中下', B: '半包围', Q: '全包围', P: '品字' };
  var STRUCT_ORDER = ['D', 'L', 'M', 'T', 'U', 'B', 'Q', 'P'];

  // The parts of the test, in the order they print. `count` 0 = no item count.
  var TYPES = [
    { key: 'emoji', zh: '看图写词', en: 'Write the word', count: 6, max: 12, points: 12,
      instr: '看图，写出词语。Look at each picture and write the word.' },
    { key: 'fill', zh: '选词填空', en: 'Fill in the blanks', count: 5, max: 10, points: 10,
      instr: '选择合适的词语填空。Choose a word from the box for each blank.' },
    { key: 'radical', zh: '写偏旁部首和意思', en: 'Radicals & meanings', count: 6, max: 12, points: 12,
      instr: '写出每个字的部首和部首的意思。Write the radical of each character and what it means.' },
    { key: 'strokes', zh: '数笔画', en: 'Stroke count', count: 8, max: 16, points: 8,
      instr: '数一数，每个字有几画？Write how many strokes each character has.' },
    { key: 'structure', zh: '分辨结构', en: 'Character structure', count: 8, max: 16, points: 8,
      instr: '选一选，把字母写在括号里。Write the letter of each character’s structure.' },
    { key: 'compose', zh: '单字组词', en: 'Make words', count: 6, max: 12, points: 12,
      instr: '用每个字组两个词。Make two words with each character.' },
    { key: 'makeSentence', zh: '造句', en: 'Make a sentence', count: 3, max: 6, points: 9,
      instr: '用下面的词语造句。Write a sentence with each word.' },
    { key: 'reorder', zh: '连词成句', en: 'Word order', count: 3, max: 6, points: 9,
      instr: '把词语连成一句话，写在线上。Put the words in order and write the sentence.' },
    { key: 'reading', zh: '阅读', en: 'Reading', count: 0, points: 10,
      instr: '读短文，回答问题。Read the passage and answer the questions.' },
    { key: 'essay', zh: '作文', en: 'Writing', count: 0, points: 10,
      instr: '' }
  ];

  var SAMPLE = {
    words: ['苹果 | píng guǒ | apple', '香蕉 | xiāng jiāo | banana', '西瓜 | xī guā | watermelon', '牛奶 | niú nǎi | milk',
      '面包 | miàn bāo | bread', '米饭 | mǐ fàn | cooked rice', '喜欢 | xǐ huan | to like', '吃 | chī | to eat',
      '喝 | hē | to drink', '好吃 | hǎo chī | tasty'].join('\n'),
    sentences: ['我喜欢吃[苹果]。', '妈妈每天喝[牛奶]。', '这个西瓜很[好吃]。', '早上我吃[面包]。', '弟弟不[喜欢]吃米饭。'].join('\n'),
    readTitle: '我的早饭',
    readText: '我叫小明，今年八岁。每天早上，妈妈给我做早饭。我喜欢吃面包，也喜欢喝牛奶。妹妹不喜欢喝牛奶，她喜欢吃香蕉。爸爸说：“水果很好吃，你们要多吃水果。”我觉得苹果最好吃。',
    readQs: ['判断：小明今年九岁。= 错', '判断：妹妹喜欢吃香蕉。= 对', '小明早上喜欢喝什么？| 牛奶 | 果汁 | 水 = A', '爸爸说要多吃什么？= 水果'].join('\n'),
    essayTitle: '我最喜欢的食物',
    essayPrompt: '写一写你最喜欢吃什么，它是什么样子的，为什么喜欢。',
    essayMin: '80',
    title: '第一单元测试',
    subtitle: '好吃的食物 · Unit 1',
    time: '40'
  };

  var dict = null;
  var charInfo = null;
  var guide = {};
  var fixes = {};
  var emojiMap = {};
  var emojiPending = false;
  var seed = 1;
  var renderTimer = null;
  var factsKey = '';
  var el = {};
  var typeInputs = {};

  document.addEventListener('DOMContentLoaded', function () {
    ['words', 'chars', 'sentences', 'dict-status', 'types', 'total', 'read-title', 'read-text', 'read-qs',
      'essay-title', 'essay-prompt', 'essay-min', 'essay-grid', 'facts', 'facts-reset', 'title', 'subtitle',
      'time', 'versions', 'paper', 'font', 'size', 'pinyin', 'read-pinyin', 'info', 'answers',
      'shuffle', 'print', 'status', 'output', 'page-size', 'level', 'known', 'read-check',
      'class-no', 'py-chars', 'essay-pinyin', 'essay-py-ok', 'ai-topic', 'ai-length', 'ai-tf', 'ai-mc', 'ai-short', 'ai-go', 'ai-status'].forEach(function (id) {
      el[id.replace(/-(\w)/g, function (m, c) { return c.toUpperCase(); })] = document.getElementById('ut-' + id);
    });

    try { fixes = JSON.parse(localStorage.getItem(FIX_KEY) || '{}') || {}; } catch (e) { fixes = {}; }

    buildTypeControls();
    restore();
    takeHandoff();

    el.shuffle.addEventListener('click', function () {
      seed = Math.floor(Math.random() * 1e6) + 1;
      scheduleRender();
    });
    el.print.addEventListener('click', function () { window.print(); });
    el.factsReset.addEventListener('click', function () {
      fixes = {};
      saveFixes();
      factsKey = '';
      render();
    });
    el.aiGo.addEventListener('click', writeReading);
    el.facts.addEventListener('input', onFactEdit);
    el.facts.addEventListener('change', onFactEdit);

    if (window.ChenZhContent) {
      var zh = window.ChenZhContent.create({ mount: '#ut-zh-slot', label: '考卷用字 Characters' });
      zh.region(el.output, { convert: true });
      zh.ready().then(function () { render(); }, function () {});
    }

    var controls = document.querySelector('.ut-controls');
    controls.addEventListener('input', function (e) { if (!el.facts.contains(e.target)) scheduleRender(); });
    controls.addEventListener('change', function (e) { if (!el.facts.contains(e.target)) scheduleRender(); });
    window.addEventListener('resize', fitPreview);
    render();

    Promise.all([
      loadGz(CEDICT_URL).then(function (d) { dict = d; }),
      loadGz(CHAR_URL).then(function (d) { charInfo = d; }),
      fetch(GUIDE_URL).then(function (r) { return r.json(); }).then(function (list) {
        list.forEach(function (g) {
          (g.forms || [g.comp]).concat([g.comp]).forEach(function (f) { if (!guide[f]) guide[f] = g; });
        });
      }).catch(function () {})
    ]).then(function () {
      el.dictStatus.textContent = '词典已就绪 Dictionary ready.';
      el.dictStatus.classList.add('is-ready');
      factsKey = '';
      render();
    }).catch(function (err) {
      el.dictStatus.textContent = '词典没有载入 Could not load the dictionary (' + err.message + ').';
      el.dictStatus.classList.add('is-error');
    });
  });

  function loadGz(url) {
    return fetch(url).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      if (typeof DecompressionStream === 'undefined' || !res.body) throw new Error('this browser cannot decompress data');
      return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).text();
    }).then(JSON.parse);
  }

  // A list handed over from the word list library / Vocab Game Switcher.
  function takeHandoff() {
    var handoff = window.ChenWordlistHandoff;
    var list = handoff && handoff.active && handoff.active();
    if (!list || !list.items || !list.items.length) return;
    el.words.value = list.items.map(function (it) {
      return [it.zh, it.py || '', it.en || ''].join(' | ').replace(/( \| )+$/, '');
    }).join('\n');
    if (list.title || list.name) el.title.value = list.title || list.name;
    if (handoff.mountBar) handoff.mountBar(list);
  }

  // ---- Controls ---------------------------------------------------------------

  function buildTypeControls() {
    TYPES.forEach(function (type) {
      var row = document.createElement('div');
      row.className = 'ut-type-row';
      var label = document.createElement('label');
      label.className = 'ut-check';
      var box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = true;
      var text = document.createElement('span');
      text.innerHTML = esc(type.zh) + ' <small>' + esc(type.en) + '</small>';
      label.appendChild(box);
      label.appendChild(text);
      row.appendChild(label);

      var count = document.createElement('input');
      count.type = 'number';
      count.className = 'ut-count';
      if (type.count) {
        count.min = '1';
        count.max = String(type.max);
        count.value = String(type.count);
        count.setAttribute('aria-label', type.en + ' items');
      } else {
        count.disabled = true;
        count.value = '';
        count.placeholder = '—';
        count.setAttribute('aria-hidden', 'true');
        count.tabIndex = -1;
      }
      row.appendChild(count);

      var pts = document.createElement('input');
      pts.type = 'number';
      pts.className = 'ut-count';
      pts.min = '0';
      pts.max = '100';
      pts.value = String(type.points);
      pts.setAttribute('aria-label', type.en + ' points');
      row.appendChild(pts);

      typeInputs[type.key] = { box: box, count: count, points: pts };
      el.types.appendChild(row);
    });
  }

  function readSettings() {
    var types = {};
    TYPES.forEach(function (type) {
      var input = typeInputs[type.key];
      var n = parseInt(input.count.value, 10);
      if (type.count && (!n || n < 1)) n = type.count;
      if (type.max && n > type.max) n = type.max;
      var p = parseInt(input.points.value, 10);
      types[type.key] = { on: input.box.checked, count: type.count ? n : 0, points: p >= 0 ? p : 0 };
    });
    return {
      words: el.words.value, chars: el.chars.value, sentences: el.sentences.value,
      readTitle: el.readTitle.value, readText: el.readText.value, readQs: el.readQs.value,
      essayTitle: el.essayTitle.value, essayPrompt: el.essayPrompt.value, essayMin: el.essayMin.value,
      essayGrid: parseInt(el.essayGrid.value, 10) || 0,
      title: el.title.value, subtitle: el.subtitle.value, time: el.time.value,
      versions: parseInt(el.versions.value, 10) || 1,
      paper: el.paper.value, font: el.font.value, size: el.size.value,
      pinyin: el.pinyin.checked, readPinyin: el.readPinyin.value, pyChars: el.pyChars.value,
      essayPinyin: el.essayPinyin.checked, essayPyOk: el.essayPyOk.checked,
      info: el.info.checked, classNo: el.classNo.checked, answers: el.answers.checked,
      level: parseInt(el.level.value, 10) || 0, known: el.known.value,
      ai: { topic: el.aiTopic.value, length: el.aiLength.value, tf: el.aiTf.value, mc: el.aiMc.value, short: el.aiShort.value },
      types: types, seed: seed
    };
  }

  function save(s) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch (e) { /* storage unavailable */ }
  }

  function restore() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (e) { saved = null; }
    var s = saved || SAMPLE;
    el.words.value = s.words || '';
    el.chars.value = s.chars || '';
    el.sentences.value = s.sentences || '';
    el.readTitle.value = s.readTitle || '';
    el.readText.value = s.readText || '';
    el.readQs.value = s.readQs || '';
    el.essayTitle.value = s.essayTitle || '';
    el.essayPrompt.value = s.essayPrompt || '';
    el.essayMin.value = s.essayMin || '';
    el.title.value = s.title || '';
    el.subtitle.value = s.subtitle || '';
    el.time.value = s.time || '';
    if (!saved) return;
    if (saved.essayGrid !== undefined) el.essayGrid.value = String(saved.essayGrid);
    if (saved.versions) el.versions.value = String(saved.versions);
    if (saved.paper) el.paper.value = saved.paper;
    if (saved.font) el.font.value = saved.font;
    if (saved.size) el.size.value = saved.size;
    el.pinyin.checked = !!saved.pinyin;
    el.readPinyin.value = saved.readPinyin === true ? 'all' : (['none', 'new', 'all'].indexOf(saved.readPinyin) >= 0 ? saved.readPinyin : 'none');
    el.pyChars.value = saved.pyChars || '';
    el.essayPinyin.checked = !!saved.essayPinyin;
    el.essayPyOk.checked = !!saved.essayPyOk;
    el.info.checked = saved.info !== false;
    el.classNo.checked = !!saved.classNo;
    el.answers.checked = saved.answers !== false;
    if (saved.seed) seed = saved.seed;
    if (saved.level !== undefined) el.level.value = String(saved.level);
    el.known.value = saved.known || '';
    if (saved.ai) {
      el.aiTopic.value = saved.ai.topic || '';
      if (saved.ai.length) el.aiLength.value = saved.ai.length;
      ['tf', 'mc', 'short'].forEach(function (k) { if (saved.ai[k] !== undefined && saved.ai[k] !== '') el['ai' + k.charAt(0).toUpperCase() + k.slice(1)].value = saved.ai[k]; });
    }
    if (saved.types) {
      TYPES.forEach(function (type) {
        var t = saved.types[type.key];
        if (!t) return;
        typeInputs[type.key].box.checked = !!t.on;
        if (type.count && t.count) typeInputs[type.key].count.value = String(t.count);
        if (t.points !== undefined) typeInputs[type.key].points.value = String(t.points);
      });
    }
  }

  // ---- Dictionary helpers ---------------------------------------------------------

  function simplified(text) {
    var Zh = window.ChenZhScript;
    return Zh && Zh.hasTable() ? Zh.toSimplified(text) : text;
  }

  function lookupPinyin(word) {
    word = simplified(word);
    if (window.pinyinPro && typeof window.pinyinPro.pinyin === 'function') {
      try { return window.pinyinPro.pinyin(word, { toneType: 'symbol' }) || ''; } catch (e) { /* fall through */ }
    }
    var entry = dict && dict[word];
    return entry ? (entry[0].py || '') : '';
  }

  function lookupEnglish(word) {
    if (!dict) return '';
    var entry = dict[word] || dict[simplified(word)];
    if (!entry) return '';
    var defs = [];
    entry.forEach(function (reading) {
      (reading.d || []).forEach(function (d) {
        if (/^(CL:|variant of|old variant|see |surname |also written)/i.test(d)) return;
        d = d.replace(/^\((coll\.|fig\.|lit\.|literary|dialect|loanword)\)\s*/i, '').trim();
        if (d && defs.indexOf(d) === -1) defs.push(d);
      });
    });
    return defs[0] || '';
  }

  function sentencePinyin(text) {
    var chars = Array.from(text);
    var arr = null;
    if (window.pinyinPro) {
      try { arr = window.pinyinPro.pinyin(simplified(text), { type: 'array', toneType: 'symbol' }); } catch (e) { arr = null; }
    }
    return chars.map(function (ch, i) {
      if (!CJK.test(ch)) return '';
      return arr && arr.length === chars.length ? arr[i] : '';
    });
  }

  var BLANK_MARK = /[\[［【]([^\]］】\[［【]*)[\]］】]/g;
  function parseBlanks(raw) {
    var text = '';
    var blanks = [];
    var last = 0;
    var m;
    BLANK_MARK.lastIndex = 0;
    while ((m = BLANK_MARK.exec(raw))) {
      text += raw.slice(last, m.index);
      var inner = m[1].trim();
      if (inner) {
        var start = Array.from(text).length;
        text += inner;
        blanks.push({ start: start, end: Array.from(text).length });
      }
      last = m.index + m[0].length;
    }
    text += raw.slice(last);
    return { text: text, blanks: blanks };
  }

  function parseWords(text) {
    var seen = {};
    var items = [];
    text.split(/\r?\n/).forEach(function (line) {
      line = line.trim();
      if (!line) return;
      var parts;
      if (/[|｜\t]/.test(line)) {
        parts = line.split(/\s*[|｜\t]\s*/);
      } else {
        var m = line.match(/^([^\sA-Za-z]+)\s*(.*)$/);
        parts = m ? [m[1], '', m[2]] : [line];
      }
      var hz = (parts[0] || '').replace(/\s+/g, '');
      if (!hz || !CJK.test(hz) || seen[hz]) return;
      seen[hz] = true;
      var emoji = '';
      var rest = parts.slice(1).filter(function (p) {
        p = p.trim();
        if (p && !emoji && EMOJI.test(p) && !/[A-Za-z㐀-鿿]/.test(p)) { emoji = p; return false; }
        return true;
      });
      var py = (rest[0] || '').trim();
      var en = (rest[1] || '').trim();
      items.push({ hz: hz, py: py || lookupPinyin(hz), en: en || lookupEnglish(hz), emoji: emoji });
    });
    return items;
  }

  // Characters tested in 偏旁 / 笔画 / 结构 / 组词: the teacher's list, or every
  // character in the words, first appearance first.
  function testChars(s, items) {
    var source = s.chars.trim() ? s.chars : items.map(function (it) { return it.hz; }).join('');
    var seen = {};
    return (source.match(CJK_ALL) || []).filter(function (c) {
      if (seen[c]) return false;
      seen[c] = true;
      return true;
    });
  }

  // Facts for one character: automatic values, then the teacher's corrections.
  function facts(c) {
    var raw = charInfo && (charInfo[c] || charInfo[simplified(c)]);
    var parts = raw ? raw.split('|') : ['', '', ''];
    var g = guide[parts[0]];
    var auto = { radical: parts[0], meaning: g ? g.meaning : '', strokes: parts[1] ? parseInt(parts[1], 10) : 0, structure: parts[2] || '' };
    var fix = fixes[c] || {};
    return {
      radical: fix.radical !== undefined ? fix.radical : auto.radical,
      meaning: fix.meaning !== undefined ? fix.meaning : auto.meaning,
      strokes: fix.strokes !== undefined ? fix.strokes : auto.strokes,
      structure: fix.structure !== undefined ? fix.structure : auto.structure,
      auto: auto
    };
  }

  // Up to four example words that use c: the unit's own words first, then the
  // most frequent HSK words (built into char-info).
  function exampleWords(c, items) {
    var out = [];
    items.forEach(function (it) {
      if (it.hz.indexOf(c) !== -1 && Array.from(it.hz).length >= 2 && out.indexOf(it.hz) === -1) out.push(it.hz);
    });
    var raw = charInfo && (charInfo[c] || charInfo[simplified(c)]);
    ((raw && raw.split('|')[3]) || '').split(',').filter(Boolean).forEach(function (w) {
      if (out.indexOf(w) === -1) out.push(w);
    });
    return out.slice(0, 4);
  }

  // ---- Character facts table -------------------------------------------------------

  function renderFacts(chars) {
    var key = chars.join('') + (charInfo ? '1' : '0');
    if (key === factsKey) return;
    factsKey = key;
    if (!chars.length) { el.facts.innerHTML = '<p class="ut-hint">还没有字。No characters yet.</p>'; return; }
    var opts = function (cur) {
      return '<option value=""></option>' + STRUCT_ORDER.map(function (k) {
        return '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + STRUCTURES[k] + '</option>';
      }).join('');
    };
    el.facts.innerHTML = '<table class="ut-facts-table"><thead><tr><th>字</th><th>部首</th><th>意思</th><th>笔画</th><th>结构</th></tr></thead><tbody>' +
      chars.map(function (c) {
        var f = facts(c);
        var fixed = fixes[c] ? ' class="is-fixed"' : '';
        return '<tr data-char="' + esc(c) + '"' + fixed + '><th>' + esc(c) + '</th>' +
          '<td><input data-field="radical" value="' + esc(f.radical) + '" aria-label="' + esc(c) + ' 部首"></td>' +
          '<td><input data-field="meaning" value="' + esc(f.meaning) + '" aria-label="' + esc(c) + ' 部首意思"></td>' +
          '<td><input data-field="strokes" inputmode="numeric" value="' + (f.strokes || '') + '" aria-label="' + esc(c) + ' 笔画"></td>' +
          '<td><select data-field="structure" aria-label="' + esc(c) + ' 结构">' + opts(f.structure) + '</select></td></tr>';
      }).join('') + '</tbody></table>';
  }

  function onFactEdit(e) {
    var field = e.target.getAttribute('data-field');
    var row = e.target.closest('tr[data-char]');
    if (!field || !row) return;
    var c = row.getAttribute('data-char');
    var f = facts(c);
    var value = e.target.value.trim();
    if (field === 'strokes') value = parseInt(value, 10) || 0;
    var fix = fixes[c] || {};
    if (value === f.auto[field]) delete fix[field];
    else fix[field] = value;
    if (Object.keys(fix).length) fixes[c] = fix; else delete fixes[c];
    row.classList.toggle('is-fixed', !!fixes[c]);
    saveFixes();
    scheduleRender();
  }

  function saveFixes() {
    try { localStorage.setItem(FIX_KEY, JSON.stringify(fixes)); } catch (e) { /* storage unavailable */ }
  }

  // ---- Emoji ---------------------------------------------------------------------

  function emojiKey(it) { return it.hz + '|' + it.emoji + '|' + it.en; }

  function ensureEmoji(items) {
    if (!window.ChenEmoji || emojiPending) return;
    var need = items.filter(function (it) { return !(emojiKey(it) in emojiMap); });
    if (!need.length) return;
    emojiPending = true;
    window.ChenEmoji.load().then(function (index) {
      need.forEach(function (it) {
        var m = null;
        try { m = window.ChenEmoji.match({ zh: it.hz, en: it.en, emoji: it.emoji }, index); } catch (e) { m = null; }
        emojiMap[emojiKey(it)] = m && m.hexcode ? m : (it.emoji ? { emoji: it.emoji } : null);
      });
    }).catch(function () {
      need.forEach(function (it) { emojiMap[emojiKey(it)] = it.emoji ? { emoji: it.emoji } : null; });
    }).then(function () {
      emojiPending = false;
      render();
    });
  }

  function emojiHtml(m) {
    if (m.hexcode) return '<img class="ut-emoji-img" src="' + esc(window.ChenEmoji.svgUrl(m.hexcode)) + '" alt="">';
    return '<span class="ut-emoji-char">' + esc(m.emoji) + '</span>';
  }

  // ---- Small helpers ------------------------------------------------------------------

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function shuffle(arr, rng) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function pick(items, n, rng) { return shuffle(items, rng).slice(0, Math.min(n, items.length)); }

  function rubyWord(hz, py, show) {
    if (!show || !py) return '<span class="ut-hz">' + esc(hz) + '</span>';
    var chars = Array.from(hz);
    var syl = py.trim().split(/\s+/);
    if (syl.length === chars.length) {
      return '<span class="ut-hz">' + chars.map(function (c, i) {
        return '<ruby>' + esc(c) + '<rt>' + esc(syl[i]) + '</rt></ruby>';
      }).join('') + '</span>';
    }
    return '<span class="ut-hz"><ruby>' + esc(hz) + '<rt>' + esc(py) + '</rt></ruby></span>';
  }

  function rubyChars(chars, pys, show) {
    return chars.map(function (c, i) {
      if (show && pys[i]) return '<ruby>' + esc(c) + '<rt>' + esc(pys[i]) + '</rt></ruby>';
      return esc(c);
    }).join('');
  }

  // Reading passage: pinyin on every character, none, or only on characters the
  // class has not learned (the step 4 check) plus the teacher's extra list.
  function passageRuby(text, ctx) {
    var mode = ctx.s.readPinyin;
    if (mode === 'all') return rubyText(text, true);
    if (mode !== 'new') return rubyText(text, false);
    if (ctx.known === undefined) {
      ctx.known = ctx.s.level > 0 && !charInfo ? null : knownChars(ctx.s, ctx.items);
      ctx.extraPy = {};
      (simplified(ctx.s.pyChars || '').match(CJK_ALL) || []).forEach(function (c) { ctx.extraPy[c] = true; });
    }
    if (!ctx.known) return rubyText(text, false);
    var chars = Array.from(text);
    var pys = sentencePinyin(text);
    return rubyChars(chars, pys.map(function (py, i) {
      var c = simplified(chars[i]);
      return CJK.test(c) && (!ctx.known[c] || ctx.extraPy[c]) ? py : '';
    }), true);
  }

  function rubyText(text, show) { return rubyChars(Array.from(text), show ? sentencePinyin(text) : [], show); }

  function tzg(ch, kind) {
    return '<span class="ut-tzg' + (kind ? ' is-' + kind : '') + '">' + (ch ? esc(ch) : '') + '</span>';
  }

  function tzgWord(word, answers) {
    return '<span class="ut-tzg-word">' + Array.from(word).map(function (c) {
      return tzg(answers ? c : '', answers ? 'answer' : '');
    }).join('') + '</span>';
  }

  // A blank in brackets: （　　） or, on the key, （答案）.
  function paren(answer, show, width) {
    return '<span class="ut-paren">（<span class="ut-paren-in" style="min-width:' + (width || 3) + 'em">' +
      (show ? '<span class="ut-answer">' + esc(answer) + '</span>' : '') + '</span>）</span>';
  }

  function segmentSentence(text, vocabSet) {
    var chars = Array.from(text);
    var out = [];
    var i = 0;
    function vocabAt(pos) {
      for (var len = Math.min(8, chars.length - pos); len >= 1; len--) {
        var cand = chars.slice(pos, pos + len).join('');
        if (vocabSet[cand] && (len > 1 || CJK.test(cand))) return cand;
      }
      return '';
    }
    function crossesVocab(pos, len) {
      for (var k = 1; k < len; k++) {
        var v = vocabAt(pos + k);
        if (v && k + Array.from(v).length > len) return true;
      }
      return false;
    }
    while (i < chars.length) {
      var ch = chars[i];
      if (!CJK.test(ch)) {
        if (/\s/.test(ch)) { i++; continue; }
        if (out.length && !/[A-Za-z0-9]/.test(ch)) out[out.length - 1] += ch;
        else out.push(ch);
        i++;
        continue;
      }
      var matched = vocabAt(i) || ch;
      if (matched === ch) {
        for (var len = Math.min(8, chars.length - i); len >= 2; len--) {
          var cand = chars.slice(i, i + len).join('');
          if (dict && dict[cand] && !crossesVocab(i, len)) { matched = cand; break; }
        }
      }
      out.push(matched);
      i += Array.from(matched).length;
    }
    while (out.length > 7) {
      var best = -1;
      for (var k = 0; k < out.length - 1; k++) {
        if (best === -1 || out[k].length + out[k + 1].length < out[best].length + out[best + 1].length) best = k;
      }
      out.splice(best, 2, out[best] + out[best + 1]);
    }
    return out;
  }

  // ---- Reading questions -------------------------------------------------------------

  function parseQuestions(text) {
    return text.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (line) {
      var answer = '';
      var m = line.match(/^(.*?)\s*[=＝]\s*([^=＝]*)$/);
      if (m) { line = m[1].trim(); answer = m[2].trim(); }
      var tf = line.match(/^(判断|对错|T\/F)\s*[:：]\s*(.*)$/i);
      if (tf) {
        var yes = /^(对|是|✓|√|T|true|对的)$/i.test(answer);
        var no = /^(错|不对|否|✗|×|X|F|false)$/i.test(answer);
        return { kind: 'tf', q: tf[2], answer: yes ? '✓' : (no ? '✗' : answer) };
      }
      if (/[|｜]/.test(line)) {
        var parts = line.split(/\s*[|｜]\s*/);
        var opts = parts.slice(1).filter(Boolean);
        var letter = answer.toUpperCase();
        var idx = LETTERS.indexOf(letter);
        if (idx === -1 || letter.length !== 1) idx = opts.indexOf(answer);
        return { kind: 'mc', q: parts[0], options: opts, correct: idx };
      }
      return { kind: 'short', q: line, answer: answer };
    });
  }

  // ---- Section renderers ---------------------------------------------------------------
  // Each returns HTML. ctx.answers = render the answer key.

  var RENDER = {
    emoji: function (ctx) {
      ensureEmoji(ctx.items);
      var ready = ctx.items.filter(function (it) { return Array.from(it.hz).length <= 4 && emojiMap[emojiKey(it)]; });
      if (!ready.length) {
        return ctx.note(emojiPending || !Object.keys(emojiMap).length
          ? '正在找图… Finding pictures…'
          : '这些词没有找到合适的图。可以在词后面加一个 emoji，例如 苹果 | | | 🍎。No pictures found; add an emoji after a word.');
      }
      var qs = pick(ready, ctx.count, ctx.rng);
      ctx.used(qs.length);
      return '<ol class="ut-list ut-emoji-grid">' + qs.map(function (it) {
        return '<li class="ut-item ut-emoji-card">' + emojiHtml(emojiMap[emojiKey(it)]) +
          (ctx.pinyin ? '<span class="ut-py ut-emoji-py">' + esc(it.py) + '</span>' : '') +
          tzgWord(it.hz, ctx.answers) + '</li>';
      }).join('') + '</ol>';
    },

    fill: function (ctx) {
      var byHz = {};
      ctx.items.forEach(function (it) { byHz[it.hz] = it; });
      var rows = [];
      ctx.rawSentences.forEach(function (raw) {
        var parsed = parseBlanks(raw);
        var chars = Array.from(parsed.text);
        var pys = sentencePinyin(parsed.text);
        var blanks = [];
        if (parsed.blanks.length) {
          parsed.blanks.forEach(function (b) {
            var hz = chars.slice(b.start, b.end).join('');
            blanks.push({ start: b.start, end: b.end, word: byHz[hz] || { hz: hz, py: pys.slice(b.start, b.end).filter(Boolean).join(' ') } });
          });
        } else {
          var s = parsed.text;
          var hits = ctx.items.filter(function (it) { return s.indexOf(it.hz) !== -1; });
          if (!hits.length) return;
          hits.sort(function (a, b) { return b.hz.length - a.hz.length; });
          var startIdx = Array.from(s.slice(0, s.indexOf(hits[0].hz))).length;
          blanks.push({ start: startIdx, end: startIdx + Array.from(hits[0].hz).length, word: hits[0] });
        }
        rows.push({ chars: chars, pys: pys, blanks: blanks });
      });
      if (!rows.length) return ctx.note('选词填空需要包含生词的例句（第 2 步）。Add sentences that use your words in step 2.');
      rows = pick(rows, ctx.count, ctx.rng);
      var blanksTotal = 0;
      var seen = {};
      var bankWords = [];
      rows.forEach(function (r) {
        r.blanks.forEach(function (b) {
          blanksTotal++;
          if (seen[b.word.hz]) return;
          seen[b.word.hz] = true;
          bankWords.push(b.word);
        });
      });
      ctx.used(blanksTotal);
      var html = '<div class="ut-bank">' + shuffle(bankWords, ctx.rng).map(function (w) {
        return '<span class="ut-bank-word">' + rubyWord(w.hz, w.py, ctx.pinyin) + '</span>';
      }).join('') + '</div><ol class="ut-list">';
      rows.forEach(function (r) {
        var out = '';
        var pos = 0;
        r.blanks.forEach(function (b) {
          out += rubyChars(r.chars.slice(pos, b.start), r.pys.slice(pos, b.start), ctx.pinyin);
          out += ctx.answers
            ? '<span class="ut-blank is-filled"><span class="ut-answer">' + esc(b.word.hz) + '</span></span>'
            : '<span class="ut-blank" style="min-width:' + (b.end - b.start + 1.5) + 'em"></span>';
          pos = b.end;
        });
        out += rubyChars(r.chars.slice(pos), r.pys.slice(pos), ctx.pinyin);
        html += '<li class="ut-item ut-sentence">' + out + '</li>';
      });
      return html + '</ol>';
    },

    radical: function (ctx) {
      // Characters that are their own radical (水, 口) make poor questions.
      var pool = ctx.chars.filter(function (c) { var f = facts(c); return f.radical && f.radical !== c; });
      if (!pool.length) pool = ctx.chars.filter(function (c) { return facts(c).radical; });
      if (!pool.length) return ctx.note(charInfo ? '没有可以考部首的字。No characters to test.' : '正在载入汉字数据… Loading character data…');
      var qs = pick(pool, ctx.count, ctx.rng);
      ctx.used(qs.length);
      return '<table class="ut-table ut-radical"><thead><tr><th>汉字</th><th>部首</th><th>部首的意思</th></tr></thead><tbody>' +
        qs.map(function (c) {
          var f = facts(c);
          return '<tr class="ut-item"><td class="ut-cell-hz">' + esc(c) + '</td><td class="ut-cell-hz">' +
            (ctx.answers ? '<span class="ut-answer">' + esc(f.radical) + '</span>' : '') + '</td><td>' +
            (ctx.answers ? '<span class="ut-answer">' + esc(f.meaning || '（请老师补充）') + '</span>' : '') + '</td></tr>';
        }).join('') + '</tbody></table>';
    },

    strokes: function (ctx) {
      var pool = ctx.chars.filter(function (c) { return facts(c).strokes; });
      if (!pool.length) return ctx.note(charInfo ? '没有可以数笔画的字。No characters to test.' : '正在载入汉字数据… Loading character data…');
      var qs = pick(pool, ctx.count, ctx.rng);
      ctx.used(qs.length);
      return '<ol class="ut-list ut-cols-4">' + qs.map(function (c) {
        return '<li class="ut-item ut-inline"><span class="ut-hz">' + esc(c) + '</span>' + paren(facts(c).strokes, ctx.answers, 2) + '<span class="ut-unit">画</span></li>';
      }).join('') + '</ol>';
    },

    structure: function (ctx) {
      var pool = ctx.chars.filter(function (c) { return facts(c).structure; });
      if (!pool.length) return ctx.note(charInfo ? '没有可以考结构的字。No characters to test.' : '正在载入汉字数据… Loading character data…');
      // Spread the picks across structures so the answers are not all 左右.
      var groups = {};
      shuffle(pool, ctx.rng).forEach(function (c) { (groups[facts(c).structure] = groups[facts(c).structure] || []).push(c); });
      var order = shuffle(Object.keys(groups), ctx.rng);
      var qs = [];
      while (qs.length < Math.min(ctx.count, pool.length)) {
        order.forEach(function (k) { if (groups[k].length && qs.length < ctx.count) qs.push(groups[k].shift()); });
      }
      qs = shuffle(qs, ctx.rng);
      ctx.used(qs.length);
      var shown = ['D', 'L', 'T', 'B', 'Q'];
      qs.forEach(function (c) { var k = facts(c).structure; if (shown.indexOf(k) === -1) shown.push(k); });
      shown.sort(function (a, b) { return STRUCT_ORDER.indexOf(a) - STRUCT_ORDER.indexOf(b); });
      // Lettered choices (A. 独体结构 …) so students answer like a multiple-choice question.
      return '<div class="ut-bank ut-bank-small">' + shown.map(function (k, i) {
        return '<span class="ut-bank-word"><b>' + LETTERS[i] + '.</b> ' + STRUCTURES[k] + '结构</span>';
      }).join('') + '</div><ol class="ut-list ut-cols-4">' + qs.map(function (c) {
        var k = facts(c).structure;
        var key = LETTERS[shown.indexOf(k)] + ' ' + STRUCTURES[k];
        return '<li class="ut-item ut-inline"><span class="ut-hz">' + esc(c) + '</span>' + paren(key, ctx.answers, 3) + '</li>';
      }).join('') + '</ol>';
    },

    compose: function (ctx) {
      if (!ctx.chars.length) return ctx.note('没有字。No characters.');
      var qs = pick(ctx.chars, ctx.count, ctx.rng);
      ctx.used(qs.length * 2);
      return '<ol class="ut-list ut-cols-2">' + qs.map(function (c) {
        if (ctx.answers) {
          var ex = exampleWords(c, ctx.items);
          return '<li class="ut-item ut-inline"><span class="ut-hz">' + esc(c) + '</span>：<span class="ut-answer">' +
            esc(ex.length ? ex.join('　') + '（参考）' : '答案不唯一') + '</span></li>';
        }
        return '<li class="ut-item ut-inline"><span class="ut-hz">' + esc(c) + '</span>：' + paren('', false, 3.5) + paren('', false, 3.5) + '</li>';
      }).join('') + '</ol>';
    },

    makeSentence: function (ctx) {
      var qs = pick(ctx.items, ctx.count, ctx.rng);
      ctx.used(qs.length);
      return '<ol class="ut-list">' + qs.map(function (it) {
        return '<li class="ut-item ut-make"><span class="ut-make-word">' + rubyWord(it.hz, it.py, ctx.pinyin) + '</span>' +
          (ctx.answers ? '<span class="ut-line"><span class="ut-answer">答案不唯一，用对词语、句子通顺即可。</span></span>'
            : '<span class="ut-line"></span>') + '</li>';
      }).join('') + '</ol>';
    },

    reorder: function (ctx) {
      var vocabSet = {};
      ctx.items.forEach(function (it) { vocabSet[it.hz] = true; });
      var sentences = pick(ctx.sentences.filter(function (s) { return Array.from(s).length >= 4; }), ctx.count, ctx.rng);
      if (!sentences.length) return ctx.note('连词成句需要例句（第 2 步）。Add sentences in step 2.');
      ctx.used(sentences.length);
      return '<ol class="ut-list">' + sentences.map(function (s) {
        var punct = (s.match(END_PUNCT) || [''])[0];
        var core = s.replace(END_PUNCT, '');
        var chunks = segmentSentence(core, vocabSet);
        var mixed = chunks;
        for (var tries = 0; tries < 6 && mixed.join('') === chunks.join('') && chunks.length > 1; tries++) mixed = shuffle(chunks, ctx.rng);
        return '<li class="ut-item"><div class="ut-chunks">' + mixed.map(function (c) {
          return '<span class="ut-chunk">' + rubyText(c, ctx.pinyin) + '</span>';
        }).join('') + '</div><div class="ut-line-wrap"><div class="ut-line">' +
          (ctx.answers ? '<span class="ut-answer">' + esc(core) + '</span>' : '') + '</div><span class="ut-line-end">' + esc(punct || '。') + '</span></div></li>';
      }).join('') + '</ol>';
    },

    reading: function (ctx) {
      var s = ctx.s;
      if (!s.readText.trim()) return ctx.note('在第 4 步粘贴短文和题目。Paste a passage and questions in step 4.');
      var qs = parseQuestions(s.readQs);
      ctx.used(qs.length);
      var paras = s.readText.split(/\r?\n/).map(function (p) { return p.trim(); }).filter(Boolean);
      var html = '<div class="ut-passage ut-item">' + (s.readTitle ? '<h4>' + passageRuby(s.readTitle, ctx) + '</h4>' : '') +
        paras.map(function (p) { return '<p>' + passageRuby(p, ctx) + '</p>'; }).join('') + '</div>';
      if (!qs.length) return html + ctx.note('还没有题目。Add questions in step 4.');
      return html + '<ol class="ut-list ut-reading-qs">' + qs.map(function (q) {
        if (q.kind === 'tf') {
          return '<li class="ut-item ut-inline">' + paren(q.answer, ctx.answers, 2) + ' ' + rubyText(q.q, ctx.pinyin) + '</li>';
        }
        if (q.kind === 'mc') {
          return '<li class="ut-item"><div>' + rubyText(q.q, ctx.pinyin) + ' ' + paren(q.correct >= 0 ? LETTERS[q.correct] : '', ctx.answers, 2) + '</div>' +
            '<div class="ut-options">' + q.options.map(function (o, i) {
              return '<span class="ut-option' + (ctx.answers && i === q.correct ? ' is-correct' : '') + '"><b>' + LETTERS[i] + '.</b> ' + rubyText(o, ctx.pinyin) + '</span>';
            }).join('') + '</div></li>';
        }
        return '<li class="ut-item"><div>' + rubyText(q.q, ctx.pinyin) + '</div><span class="ut-line">' +
          (ctx.answers ? '<span class="ut-answer">' + esc(q.answer || '答案不唯一') + '</span>' : '') + '</span></li>';
      }).join('') + '</ol>';
    },

    essay: function (ctx) {
      var s = ctx.s;
      var min = parseInt(s.essayMin, 10) || 0;
      var py = s.essayPinyin;
      var instr = (s.essayPrompt || '') + (min ? '不少于 ' + min + ' 个字。' : '') + (s.essayPyOk ? '不会写的字可以写拼音。' : '');
      var html = '<div class="ut-essay-head' + (py ? ' has-pinyin' : '') + '">' +
        (s.essayTitle ? '<p class="ut-essay-title">' + rubyText('题目：' + s.essayTitle, py) + '</p>' : '') +
        (instr ? '<p class="ut-instr-plain">' + rubyText(instr, py) + '</p>' : '') + '</div>';
      if (ctx.answers) {
        var p = ctx.points;
        var a = Math.round(p * 0.4), b = Math.round(p * 0.3), c = p - a - b;
        return html + '<table class="ut-table ut-rubric"><thead><tr><th>评分项</th><th>要求</th><th>分值</th></tr></thead><tbody>' +
          '<tr><td>内容</td><td>切题，内容具体，有自己的想法</td><td>' + a + '</td></tr>' +
          '<tr><td>语言</td><td>用上本单元的词语，句子通顺、完整</td><td>' + b + '</td></tr>' +
          '<tr><td>书写</td><td>汉字正确、工整，标点正确' + (min ? '，字数达到 ' + min + ' 字' : '') + '</td><td>' + c + '</td></tr>' +
          '</tbody></table>';
      }
      if (!s.essayGrid) {
        var lines = '';
        for (var i = 0; i < 8; i++) lines += '<span class="ut-line ut-essay-line"></span>';
        return html + '<div class="ut-essay-lines">' + lines + '</div>';
      }
      var perRow = ctx.paper === 'letter' ? 16 : 15;
      var rows = Math.ceil(s.essayGrid / perRow);
      var grid = '';
      for (var r = 0; r < rows; r++) {
        var cells = '';
        for (var k = 0; k < perRow; k++) cells += '<span class="ut-gz"></span>';
        var count = (r + 1) * perRow;
        var mark = Math.floor(count / 50) > Math.floor((count - perRow) / 50) ? '<span class="ut-gz-count">' + Math.floor(count / 50) * 50 + '</span>' : '';
        grid += '<div class="ut-gz-row">' + cells + mark + '</div>';
      }
      return html + '<div class="ut-gz-grid">' + grid + '</div>';
    }
  };

  // ---- Document assembly -------------------------------------------------------------------

  function scheduleRender() {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, 200);
  }

  function updateTotal(s) {
    var total = 0;
    TYPES.forEach(function (t) { if (s.types[t.key].on) total += s.types[t.key].points; });
    el.total.textContent = '总分 Total: ' + total + (total === 100 ? ' ✓' : '（通常是 100 · usually 100）');
    el.total.classList.toggle('is-off', total !== 100);
    return total;
  }

  // ---- Known characters and AI reading ------------------------------------------------

  // Characters the class knows: the unit's words and test characters, the
  // teacher's extra list, and every character up to the chosen HSK level.
  function knownChars(s, items) {
    var set = {};
    var add = function (text) { (simplified(text || '').match(CJK_ALL) || []).forEach(function (c) { set[c] = true; }); };
    items.forEach(function (it) { add(it.hz); });
    add(s.chars);
    add(s.known);
    if (charInfo && s.level > 0) {
      Object.keys(charInfo).forEach(function (c) {
        var level = parseInt(charInfo[c].split('|')[4], 10);
        if (level && level <= s.level) set[c] = true;
      });
    }
    return set;
  }

  function checkReading(s, items) {
    var box = el.readCheck;
    box.className = 'ut-read-check';
    var text = simplified(s.readText || '');
    if (!(text.match(CJK_ALL) || []).length) { box.textContent = ''; return; }
    if (s.level > 0 && !charInfo) { box.textContent = '正在载入汉字数据… Loading character data…'; return; }
    var known = knownChars(s, items);
    var counts = {};
    (text.match(CJK_ALL) || []).forEach(function (c) { if (!known[c]) counts[c] = (counts[c] || 0) + 1; });
    var unknown = Object.keys(counts);
    if (!unknown.length) {
      box.classList.add('is-ok');
      box.textContent = '✓ 短文里的字都学过。Every character in the passage is one the class knows.';
      return;
    }
    box.classList.add('is-warn');
    box.innerHTML = '这些字可能没学过（' + unknown.length + ' 个），可以换掉或加拼音：These may be new to the class: ' +
      unknown.map(function (c) { return '<mark>' + esc(c) + '</mark>'; }).join('');
  }

  function aiQuestionLines(questions) {
    return questions.map(function (q) {
      if (q.type === 'tf') return '判断：' + q.q + ' = ' + (q.answer ? '对' : '错');
      if (q.type === 'mc') return q.q + ' | ' + q.options.join(' | ') + ' = ' + LETTERS.charAt(q.answer);
      return q.q + (q.answer ? ' = ' + q.answer : '');
    }).join('\n');
  }

  function writeReading() {
    var s = readSettings();
    var items = parseWords(s.words);
    var status = el.aiStatus;
    status.className = 'ut-hint';
    if (!items.length) { status.textContent = '请先输入生词。Add the unit’s words first.'; status.classList.add('is-error'); return; }
    if (el.readText.value.trim() && !window.confirm('用 AI 写的短文和题目替换现在的内容吗？Replace the current passage and questions?')) return;
    var known = (s.level > 0 || s.known.trim()) ? Object.keys(knownChars(s, items)).join('') : '';
    el.aiGo.disabled = true;
    status.textContent = '正在写… 大约 10–30 秒。Writing… about 10–30 seconds.';
    fetch('/api/unit-test/reading', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Unit-Test-Request': 'reading' },
      body: JSON.stringify({
        words: items.map(function (it) { return simplified(it.hz); }),
        topic: s.ai.topic.trim() || s.essayTitle.trim(),
        grade: s.subtitle.trim(),
        length: parseInt(s.ai.length, 10) || 150,
        known: known,
        tf: parseInt(s.ai.tf, 10) || 0, mc: parseInt(s.ai.mc, 10) || 0, short: parseInt(s.ai.short, 10) || 0
      })
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) { return { ok: res.ok, status: res.status, body: body }; });
    }).then(function (r) {
      if (!r.ok) {
        status.classList.add('is-error');
        status.textContent = r.body.error || ('出错了 Something went wrong (' + r.status + ').');
        if (r.status === 403 && r.body.membership) {
          status.appendChild(document.createTextNode(' '));
          var link = document.createElement('a');
          link.href = r.body.membership;
          link.className = 'ut-ai-status-link';
          link.textContent = '了解会员 Membership →';
          status.appendChild(link);
        }
        return;
      }
      var data = r.body;
      el.readTitle.value = data.title || '';
      el.readText.value = data.passage || '';
      el.readQs.value = aiQuestionLines(data.questions || []);
      var reading = typeInputs.reading;
      if (reading && !reading.box.checked) reading.box.checked = true;
      status.classList.add('is-ready');
      status.textContent = '写好了，请检查一遍再打印。Done — please read it through before printing.' +
        (typeof data.left === 'number' ? '（今天还能写 ' + data.left + ' 篇 · ' + data.left + ' left today）' : '') +
        (data.missingWords && data.missingWords.length ? ' 没用上的生词 Words not used: ' + data.missingWords.join('、') : '');
      render();
    }).catch(function () {
      status.classList.add('is-error');
      status.textContent = '连不上服务器，请稍后再试。Could not reach the server; please try again.';
    }).then(function () { el.aiGo.disabled = false; });
  }

  function render() {
    var s = readSettings();
    save(s);
    var total = updateTotal(s);

    el.pageSize.textContent = '@page { size: ' + (s.paper === 'letter' ? 'letter' : 'A4') + '; margin: 12mm; }';
    el.output.className = 'ut-output ut-paper-' + s.paper + ' ut-font-' + s.font + ' ut-size-' + s.size;

    var items = parseWords(s.words);
    var chars = testChars(s, items);
    renderFacts(chars);
    checkReading(s, items);

    var rawSentences = s.sentences.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    var sentences = rawSentences.map(function (l) { return parseBlanks(l).text; }).filter(Boolean);

    if (!items.length && !chars.length) {
      el.output.innerHTML = '<div class="ut-sheet ut-empty"><p>在左边输入生词，考卷会出现在这里。<br>Type some words on the left and your test appears here.</p></div>';
      el.status.textContent = '';
      el.print.disabled = true;
      fitPreview();
      return;
    }
    el.print.disabled = false;

    var active = TYPES.filter(function (t) { return s.types[t.key].on; });
    var data = { items: items, chars: chars, sentences: sentences, rawSentences: rawSentences, total: total };
    var sheets = [];
    var keys = [];
    for (var v = 0; v < s.versions; v++) {
      var label = s.versions > 1 ? LETTERS[v] + ' 卷' : '';
      sheets.push(renderSheet(s, data, active, v, label, false));
      if (s.answers) keys.push(renderSheet(s, data, active, v, label, true));
    }
    el.output.innerHTML = sheets.concat(keys).join('');
    fitPreview();
    el.status.textContent = items.length + ' 个词 words · ' + chars.length + ' 个字 characters · ' + active.length + ' 个部分 parts · ' + total + ' 分' +
      (s.versions > 1 ? ' · A/B 卷' : '') + (s.answers ? ' · 含答案 with key' : '');
  }

  function fitPreview() {
    el.output.style.zoom = '';
    var avail = el.output.parentNode.clientWidth - 4;
    var natural = el.output.scrollWidth;
    if (natural > avail && avail > 0) el.output.style.zoom = String(Math.max(0.35, avail / natural));
  }

  function renderSheet(s, data, active, version, label, answers) {
    var html = '<article class="ut-sheet' + (answers ? ' is-key' : '') + '">';
    html += '<header class="ut-sheet-head">' + (label ? '<span class="ut-version">' + esc(label) + '</span>' : '') +
      '<h2>' + esc(s.title || '单元测试') + (answers ? ' <span class="ut-key-tag">答案 Answer Key</span>' : '') + '</h2>' +
      (s.subtitle ? '<p>' + esc(s.subtitle) + '</p>' : '') +
      '<p class="ut-meta">' + (s.time ? '考试时间：' + esc(s.time) + ' 分钟　　' : '') + '满分：' + data.total + ' 分</p></header>';
    if (s.info && !answers) {
      html += '<div class="ut-info"><span>姓名 <i></i></span><span>班级 <i></i></span>' + (s.classNo ? '<span class="ut-info-short">班号 <i></i></span>' : '') + '<span>日期 <i></i></span><span class="ut-info-score">得分 <i></i></span></div>';
    }

    var hasEmoji = false;
    active.forEach(function (type, typeIndex) {
      var conf = s.types[type.key];
      var usedCount = 0;
      var ctx = {
        s: s,
        items: data.items,
        chars: data.chars,
        sentences: data.sentences,
        rawSentences: data.rawSentences,
        count: conf.count,
        points: conf.points,
        pinyin: s.pinyin,
        answers: answers,
        paper: s.paper,
        rng: mulberry32(s.seed * 7919 + version * 104729 + typeIndex * 131),
        used: function (n) { usedCount = n; },
        note: function (msg) { return '<p class="ut-note ut-no-print">⚠️ ' + esc(msg) + '</p>'; }
      };
      var body = RENDER[type.key](ctx);
      if (type.key === 'emoji' && usedCount) hasEmoji = true;
      var each = usedCount && conf.points % usedCount === 0 && conf.points / usedCount > 0 ? '，每' + (type.key === 'fill' || type.key === 'compose' ? '空' : '题') + ' ' + (conf.points / usedCount) + ' 分' : '';
      var heading = type.key === 'essay' ? '作文' : type.zh;
      html += '<section class="ut-section"><div class="ut-section-head"><h3>' + NUMS[typeIndex] + '、' + esc(heading) +
        '<span class="ut-points">（' + conf.points + ' 分' + each + '）</span></h3>' +
        (answers ? '' : '<span class="ut-score-box">得分</span>') + '</div>' +
        (answers || !type.instr ? '' : '<p class="ut-instr">' + esc(type.instr) + '</p>') + body + '</section>';
    });
    if (!active.length) html += '<p class="ut-note ut-no-print">请至少选择一个部分。Pick at least one part.</p>';
    if (hasEmoji && window.ChenEmoji) html += '<p class="ut-credit">' + esc(window.ChenEmoji.CREDIT) + '</p>';
    return html + '</article>';
  }
})();
