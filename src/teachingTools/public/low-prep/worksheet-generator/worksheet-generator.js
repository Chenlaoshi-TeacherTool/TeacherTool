(function () {
  'use strict';

  var STORAGE_KEY = 'wg-worksheet-v1';
  var CJK = /[㐀-鿿豈-﫿]/;
  var END_PUNCT = /[。？！?!.，,；;：:]+$/;
  var LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  // Meaning languages. English comes from CC-CEDICT in the browser; the rest are
  // translated on the server (Azure Translator) when the teacher clicks 补全.
  var LANGS = [
    { code: 'en', zh: '英文', name: 'English' },
    { code: 'th', zh: '泰语', name: 'ภาษาไทย' },
    { code: 'vi', zh: '越南语', name: 'Tiếng Việt' },
    { code: 'ru', zh: '俄语', name: 'Русский' },
    { code: 'es', zh: '西班牙语', name: 'Español' },
    { code: 'fr', zh: '法语', name: 'Français' }
  ];
  var MAX_LANGS = 4;
  var TRANSLATE_BATCH = 60;
  // Extra languages are stored in the word line as "th=พ่อ | vi=bố".
  var LANG_TAG = /^(th|vi|ru|es|fr)\s*[=:：]\s*(.*)$/i;
  var LANG_BY_CODE = {};
  LANGS.forEach(function (l) { LANG_BY_CODE[l.code] = l; });

  // Shared with vocab-glossary / vocab-puzzle so the dictionary is cached once.
  var CEDICT_URL = '/low-prep/vocab-glossary/cedict.json.gz';

  // Filler characters for the word search grid (very common characters).
  var FILLER = '的一是不了人我在有他这中大来上个到说们为子和你地出道也时年得就那要下以生会自着去之过家学对可她里后小么心多天而能好都然没日于起还发成事只作当想看文无开手十用主行方又如前所本见经头面公同三已老从动两长';

  // Each question type renders a section. `count` = default number of items;
  // `max` caps it; `needs: 'sentences'` means it uses the example sentences.
  var TYPES = [
    { key: 'vocab', zh: '词汇表', en: 'Vocabulary List', on: true, count: 0,
      instr: '读一读，记住这些词语。Read each word aloud.' },
    { key: 'match', zh: '连线题', en: 'Matching', on: true, count: 6, max: 8,
      instr: '连线，或把对应的字母写在括号里。Draw a line, or write the matching letter in the brackets.' },
    { key: 'mc', zh: '选择题', en: 'Multiple Choice', on: true, count: 5, max: 12,
      instr: '选出正确的词语，圈出字母。Circle the letter of the correct Chinese word.' },
    { key: 'tf', zh: '判断题', en: 'True or False', on: false, count: 5, max: 12,
      instr: '意思对的写 ✓，错的写 ✗。Write ✓ if the meaning is correct and ✗ if it is not.' },
    { key: 'pinyin', zh: '看拼音写汉字', en: 'Pinyin to Characters', on: true, count: 6, max: 15,
      instr: '看拼音，写汉字。Write the characters for each pinyin.' },
    { key: 'fill', zh: '选词填空', en: 'Fill in the Blanks', on: true, count: 5, max: 12, needs: 'sentences',
      instr: '从词库中选词填空。Choose a word from the word bank to complete each sentence.' },
    { key: 'reorder', zh: '句子排序', en: 'Sentence Order', on: false, count: 4, max: 10, needs: 'sentences',
      instr: '把词语排成正确的句子，写在线上。Put the words in order and write the sentence on the line.' },
    { key: 'translate', zh: '翻译题', en: 'Translation', on: false, count: 5, max: 12,
      instr: '写出下面意思的中文词语。Write the Chinese word for each meaning.' },
    { key: 'makeSentence', zh: '造句题', en: 'Make a Sentence', on: false, count: 3, max: 8,
      instr: '用下面的词语造句。Write a sentence using each word.' },
    { key: 'dictation', zh: '听写题', en: 'Dictation', on: false, count: 8, max: 15,
      instr: '听老师读词语，写在格子里。Listen to your teacher and write each word.' },
    { key: 'wordsearch', zh: '汉字搜索', en: 'Word Search', on: false, count: 8, max: 10,
      instr: '在格子里找出下面的词语，圈起来（横着或竖着）。Find and circle each word (across or down).' },
    { key: 'trace', zh: '田字格描红', en: 'Character Tracing', on: true, count: 6, max: 24,
      instr: '先描红，再自己写。Trace the grey characters, then write on your own.' }
  ];

  // 同课分层: one word list, three sheets from easy to hard. 'a|b' means use a
  // when there are example sentences, otherwise b. pinyin: null keeps the setting.
  var TIERS = [
    { key: 'A', shape: '○', zh: 'A 基础', en: 'Foundation', pinyin: true, types: ['vocab', 'match', 'mc', 'trace'] },
    { key: 'B', shape: '△', zh: 'B 进阶', en: 'Core', pinyin: null, types: ['mc', 'pinyin', 'fill|translate', 'tf'] },
    { key: 'C', shape: '□', zh: 'C 挑战', en: 'Stretch', pinyin: false, types: ['translate', 'fill|pinyin', 'reorder|dictation', 'makeSentence'] }
  ];

  var SAMPLE_WORDS = [
    '爸爸 | bà ba | dad',
    '妈妈 | mā ma | mum',
    '哥哥 | gē ge | older brother',
    '姐姐 | jiě jie | older sister',
    '弟弟 | dì di | younger brother',
    '妹妹 | mèi mei | younger sister',
    '家 | jiā | home; family',
    '学校 | xué xiào | school'
  ].join('\n');

  var SAMPLE_SENTENCES = [
    '这是我的爸爸。',
    '我妈妈是老师。',
    '我的哥哥今年十岁。',
    '妹妹喜欢画画。',
    '弟弟每天去学校。'
  ].join('\n');

  var dict = null;
  var dictPromise = null;
  var seed = 1;
  var renderTimer = null;
  var el = {};
  var typeInputs = {};

  document.addEventListener('DOMContentLoaded', function () {
    ['words', 'sentences', 'autofill', 'dict-status', 'types', 'all', 'none', 'title', 'subtitle',
      'paper', 'font', 'versions', 'size', 'pinyin', 'info', 'answers', 'shuffle', 'print',
      'status', 'output', 'page-size', 'langs', 'qlang', 'tiers', 'tier-names'].forEach(function (id) {
      el[id.replace(/-(\w)/g, function (m, c) { return c.toUpperCase(); })] = document.getElementById('wg-' + id);
    });

    buildTypeControls();
    restore();
    el.langs.addEventListener('change', onLangChange);

    el.autofill.addEventListener('click', autofillWords);
    el.all.addEventListener('click', function () { setAllTypes(true); });
    el.none.addEventListener('click', function () { setAllTypes(false); });
    el.shuffle.addEventListener('click', function () {
      seed = Math.floor(Math.random() * 1e6) + 1;
      scheduleRender();
    });
    el.print.addEventListener('click', function () { window.print(); });

    // 简 / 繁 for the printed sheet. Words and sentences stay as typed and are
    // matched as typed; the finished sheet is converted as a whole (zh-content.js).
    if (window.ChenZhContent) {
      var zh = window.ChenZhContent.create({ mount: '#wg-zh-slot', label: '练习单用字 Characters' });
      zh.region(el.output, { convert: true });
      // Pinyin for words typed in 繁 is looked up from the simplified form.
      zh.ready().then(function () { if (typeof render === 'function') render(); }, function () {});
    }

    document.querySelector('.wg-controls').addEventListener('input', scheduleRender);
    document.querySelector('.wg-controls').addEventListener('change', scheduleRender);

    window.addEventListener('resize', fitPreview);
    render();

    loadDictionary().then(function () {
      el.dictStatus.textContent = '词典已就绪 Dictionary ready.';
      el.dictStatus.classList.add('is-ready');
      render();
    }).catch(function (err) {
      el.dictStatus.textContent = 'Could not load the dictionary (' + err.message + '). Type English yourself.';
      el.dictStatus.classList.add('is-error');
    });
  });

  // ---- Controls --------------------------------------------------------------

  function buildTypeControls() {
    TYPES.forEach(function (type) {
      var row = document.createElement('div');
      row.className = 'wg-type-row';

      var label = document.createElement('label');
      label.className = 'wg-check';
      var box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = type.on;
      var text = document.createElement('span');
      text.innerHTML = esc(type.zh) + ' <small>' + esc(type.en) +
        (type.needs ? ' · 需要例句' : '') + '</small>';
      label.appendChild(box);
      label.appendChild(text);
      row.appendChild(label);

      var count = null;
      if (type.count) {
        count = document.createElement('input');
        count.type = 'number';
        count.min = '1';
        count.max = String(type.max || 20);
        count.value = String(type.count);
        count.className = 'wg-count';
        count.setAttribute('aria-label', type.en + ' item count');
        row.appendChild(count);
      }
      typeInputs[type.key] = { box: box, count: count };
      el.types.appendChild(row);
    });
  }

  function setAllTypes(on) {
    TYPES.forEach(function (type) { typeInputs[type.key].box.checked = on; });
    scheduleRender();
  }

  function readSettings() {
    var types = {};
    TYPES.forEach(function (type) {
      var input = typeInputs[type.key];
      var n = input.count ? parseInt(input.count.value, 10) : 0;
      if (input.count && (!n || n < 1)) n = type.count;
      if (type.max && n > type.max) n = type.max;
      types[type.key] = { on: input.box.checked, count: n };
    });
    return {
      words: el.words.value,
      sentences: el.sentences.value,
      title: el.title.value,
      subtitle: el.subtitle.value,
      paper: el.paper.value,
      font: el.font.value,
      versions: parseInt(el.versions.value, 10) || 1,
      tiers: el.tiers.value === 'abc',
      tierNames: el.tierNames.checked,
      size: el.size.value,
      pinyin: el.pinyin.checked,
      info: el.info.checked,
      answers: el.answers.checked,
      langs: selectedLangs(),
      qlang: el.qlang.value || 'en',
      types: types,
      seed: seed
    };
  }

  function save(settings) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch (e) { /* storage unavailable */ }
  }

  function restore() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (e) { saved = null; }
    if (!saved) {
      el.words.value = SAMPLE_WORDS;
      el.sentences.value = SAMPLE_SENTENCES;
      el.title.value = '我的家人';
      el.subtitle.value = 'My Family';
      updateQlangOptions('en');
      return;
    }
    el.words.value = saved.words || '';
    el.sentences.value = saved.sentences || '';
    el.title.value = saved.title || '';
    el.subtitle.value = saved.subtitle || '';
    if (saved.paper) el.paper.value = saved.paper;
    if (saved.font) el.font.value = saved.font;
    if (saved.versions) el.versions.value = String(saved.versions);
    el.tiers.value = saved.tiers ? 'abc' : 'off';
    el.tierNames.checked = Boolean(saved.tierNames);
    if (saved.size) el.size.value = saved.size;
    el.pinyin.checked = saved.pinyin !== false;
    el.info.checked = saved.info !== false;
    el.answers.checked = saved.answers !== false;
    if (saved.seed) seed = saved.seed;
    if (Array.isArray(saved.langs) && saved.langs.length) {
      langBoxes().forEach(function (box) { box.checked = saved.langs.indexOf(box.value) !== -1; });
    }
    updateQlangOptions(saved.qlang);
    if (saved.types) {
      TYPES.forEach(function (type) {
        var t = saved.types[type.key];
        if (!t) return;
        typeInputs[type.key].box.checked = !!t.on;
        if (typeInputs[type.key].count && t.count) typeInputs[type.key].count.value = String(t.count);
      });
    }
  }

  // ---- Meaning languages -----------------------------------------------------

  function langBoxes() {
    return Array.prototype.slice.call(el.langs.querySelectorAll('input[type=checkbox]'));
  }

  function selectedLangs() {
    var codes = langBoxes().filter(function (b) { return b.checked; }).map(function (b) { return b.value; });
    return codes.length ? codes : ['en'];
  }

  function onLangChange(event) {
    var picked = langBoxes().filter(function (b) { return b.checked; });
    if (picked.length > MAX_LANGS && event.target.checked) {
      event.target.checked = false;
      el.dictStatus.textContent = '最多选 4 种语言。Choose up to 4 languages.';
    }
    if (!picked.length) event.target.checked = true;
    updateQlangOptions(el.qlang.value);
  }

  function updateQlangOptions(preferred) {
    var langs = selectedLangs();
    langBoxes().forEach(function (b) {
      b.disabled = !b.checked && langs.length >= MAX_LANGS;
    });
    el.qlang.innerHTML = langs.map(function (code) {
      var l = LANG_BY_CODE[code];
      return '<option value="' + code + '">' + esc(l.zh + ' ' + l.name) + '</option>';
    }).join('');
    el.qlang.value = langs.indexOf(preferred) !== -1 ? preferred : langs[0];
  }

  function meaning(it, code) {
    return code === 'en' ? it.en : (it.tr[code] || '');
  }

  function formatLine(it) {
    var parts = [it.hz, it.py, it.en];
    LANGS.forEach(function (l) {
      if (l.code !== 'en' && it.tr[l.code]) parts.push(l.code + '=' + it.tr[l.code]);
    });
    return parts.join(' | ');
  }

  // ---- Dictionary + pinyin ----------------------------------------------------

  function loadDictionary() {
    if (dict) return Promise.resolve(dict);
    if (dictPromise) return dictPromise;
    dictPromise = fetch(CEDICT_URL).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      if (typeof DecompressionStream === 'undefined' || !res.body) {
        throw new Error('this browser cannot decompress the dictionary');
      }
      return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).text();
    }).then(function (text) {
      dict = JSON.parse(text);
      return dict;
    });
    return dictPromise;
  }

  // 繁 → 简 for lookups (same length), when /shared/zh-script.js has its table.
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
    // 星期（几）: try without the brackets (星期几), then without the bracketed part (星期).
    if (!entry && /[（(]/.test(word)) {
      var joined = word.replace(/[（()）\s]/g, '');
      var bare = word.replace(/[（(][^）)]*[）)]/g, '').replace(/\s/g, '');
      entry = dict[joined] || dict[simplified(joined)] || dict[bare] || dict[simplified(bare)];
    }
    if (!entry) return '';
    var defs = [];
    entry.forEach(function (reading) {
      (reading.d || []).forEach(function (d) {
        if (/^(CL:|variant of|old variant|see |surname |also written)/i.test(d)) return;
        d = d.replace(/^\((coll\.|fig\.|lit\.|literary|dialect|loanword)\)\s*/i, '').trim();
        if (d && defs.indexOf(d) === -1) defs.push(d);
      });
    });
    var out = defs.slice(0, 2).join('; ');
    return out.length > 40 ? defs[0] || '' : out;
  }

  // Per-character pinyin aligned with Array.from(text); non-Chinese chars map to ''.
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

  // Blanks marked in a sentence with [ ], ［ ］ or 【 】: returns the sentence with
  // the brackets removed plus each blank's {start, end} character indices.
  // Empty brackets are just dropped.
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
        // "爸爸 dad" → leading Chinese run, the rest as English.
        var m = line.match(/^([^\sA-Za-z]+)\s*(.*)$/);
        parts = m ? [m[1], '', m[2]] : [line];
      }
      var hz = (parts[0] || '').replace(/\s+/g, '');
      if (!hz || !CJK.test(hz) || seen[hz]) return;
      seen[hz] = true;
      var py = (parts[1] || '').trim();
      var en = '';
      var tr = {};
      parts.slice(2).forEach(function (part) {
        part = part.trim();
        var tag = part.match(LANG_TAG);
        if (tag) tr[tag[1].toLowerCase()] = tag[2].trim();
        else if (part && !en) en = part;
      });
      items.push({ hz: hz, py: py || lookupPinyin(hz), en: en || lookupEnglish(hz), tr: tr });
    });
    return items;
  }

  function autofillWords() {
    var langs = selectedLangs();
    var extra = langs.filter(function (c) { return c !== 'en'; });
    el.autofill.disabled = true;
    el.dictStatus.textContent = '正在补全… Filling in…';

    var items;
    var translateError = '';
    loadDictionary().catch(function () {}).then(function () {
      items = parseWords(el.words.value);
      var need = items.filter(function (it) {
        return extra.some(function (c) { return !it.tr[c]; });
      }).map(function (it) { return it.hz; });
      if (!extra.length || !need.length) return null;

      // Translate in batches so long lists stay under the server's limit.
      var chain = Promise.resolve();
      for (var i = 0; i < need.length; i += TRANSLATE_BATCH) {
        chain = chain.then(translateBatch.bind(null, need.slice(i, i + TRANSLATE_BATCH), extra, items));
      }
      return chain.catch(function (err) { translateError = err.message; });
    }).then(function () {
      el.words.value = items.map(formatLine).join('\n');
      var missing = items.filter(function (it) {
        return langs.some(function (c) { return !meaning(it, c); });
      }).length;
      var msg = missing
        ? '已补全。' + missing + ' 个词还缺翻译，请自己填写。Filled in — ' + missing + ' word(s) still need a translation typed by hand.'
        : '已补全，请检查一下。Filled in — please check them.';
      if (translateError) msg = '翻译服务出错：' + translateError + ' ' + msg;
      el.dictStatus.textContent = msg;
      el.dictStatus.classList.toggle('is-error', !!translateError);
      render();
    }).then(function () { el.autofill.disabled = false; }, function () { el.autofill.disabled = false; });
  }

  function translateBatch(words, langs, items) {
    return fetch('/api/translate-words', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ words: words, to: langs })
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
        return data;
      });
    }).then(function (data) {
      var map = data.translations || {};
      items.forEach(function (it) {
        var t = map[it.hz];
        if (!t) return;
        langs.forEach(function (c) { if (!it.tr[c] && t[c]) it.tr[c] = t[c]; });
      });
    });
  }

  // ---- Helpers ------------------------------------------------------------------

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

  function pick(items, n, rng) {
    return shuffle(items, rng).slice(0, Math.min(n, items.length));
  }

  // Pinyin text in the school-style font (single-storey a).
  function pyHtml(py) { return py ? '<span class="wg-py">' + esc(py) + '</span>' : ''; }

  // Word with pinyin above each character (or above the whole word if the
  // syllable count doesn't line up).
  function rubyWord(hz, py, show) {
    if (!show || !py) return '<span class="wg-hz">' + esc(hz) + '</span>';
    var chars = Array.from(hz);
    var syl = py.trim().split(/\s+/);
    if (syl.length === chars.length) {
      return '<span class="wg-hz">' + chars.map(function (c, i) {
        return '<ruby>' + esc(c) + '<rt>' + esc(syl[i]) + '</rt></ruby>';
      }).join('') + '</span>';
    }
    return '<span class="wg-hz"><ruby>' + esc(hz) + '<rt>' + esc(py) + '</rt></ruby></span>';
  }

  function rubyChars(chars, pys, show) {
    return chars.map(function (c, i) {
      if (show && pys[i]) return '<ruby>' + esc(c) + '<rt>' + esc(pys[i]) + '</rt></ruby>';
      return esc(c);
    }).join('');
  }

  function tzg(ch, kind) {
    return '<span class="wg-tzg' + (kind ? ' is-' + kind : '') + '">' + (ch ? esc(ch) : '') + '</span>';
  }

  function tzgWord(word, answers) {
    return '<span class="wg-tzg-word">' + Array.from(word).map(function (c) {
      return tzg(answers ? c : '', answers ? 'answer' : '');
    }).join('') + '</span>';
  }

  // Forward max-match segmentation; vocabulary words win over dictionary words.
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
        // Punctuation / latin sticks to the previous chunk.
        if (out.length && !/[A-Za-z0-9]/.test(ch)) out[out.length - 1] += ch;
        else out.push(ch);
        i++;
        continue;
      }
      var matched = vocabAt(i) || ch;
      if (matched === ch) {
        for (var len = Math.min(8, chars.length - i); len >= 2; len--) {
          var cand = chars.slice(i, i + len).join('');
          // Don't let a dictionary word swallow the start of a vocabulary word (的哥 vs 哥哥).
          if (dict && dict[cand] && !crossesVocab(i, len)) { matched = cand; break; }
        }
      }
      out.push(matched);
      i += Array.from(matched).length;
    }
    // Keep the puzzle manageable: merge neighbouring single characters.
    while (out.length > 7) {
      var best = -1;
      for (var k = 0; k < out.length - 1; k++) {
        if (best === -1 || out[k].length + out[k + 1].length < out[best].length + out[best + 1].length) best = k;
      }
      out.splice(best, 2, out[best] + out[best + 1]);
    }
    return out;
  }

  // ---- Section renderers ----------------------------------------------------------
  // Each returns { body, needsNote } HTML; `ctx.answers` renders the answer key.

  var RENDER = {
    vocab: function (ctx) {
      var rows = ctx.items.map(function (it, i) {
        return '<tr><td class="wg-num">' + (i + 1) + '</td><td class="wg-cell-hz">' + esc(it.hz) +
          '</td><td class="wg-py">' + esc(it.py) + '</td>' + ctx.langs.map(function (c) {
            return '<td lang="' + c + '">' + esc(meaning(it, c)) + '</td>';
          }).join('') + '</tr>';
      }).join('');
      var heads = ctx.langs.map(function (c) {
        var l = LANG_BY_CODE[c];
        return '<th>' + esc(l.zh + ' ' + l.name) + '</th>';
      }).join('');
      return '<table class="wg-vocab wg-vocab-' + ctx.langs.length + '"><thead><tr><th></th><th>汉字 Hanzi</th><th>拼音 Pinyin</th>' + heads +
        '</tr></thead><tbody>' + rows + '</tbody></table>';
    },

    match: function (ctx) {
      var left = pick(ctx.items, ctx.count, ctx.rng);
      var right = shuffle(left, ctx.rng);
      var html = '<div class="wg-match">';
      left.forEach(function (it, i) {
        var target = right[i];
        var ansLetter = LETTERS[right.indexOf(it)];
        html += '<div class="wg-match-row wg-item">' +
          '<span class="wg-match-left"><span class="wg-match-paren">（<span class="wg-match-slot">' +
          (ctx.answers ? '<span class="wg-answer">' + ansLetter + '</span>' : '') + '</span>）</span>' +
          '<span class="wg-num">' + (i + 1) + '.</span> ' + rubyWord(it.hz, it.py, ctx.pinyin) + '</span>' +
          '<span></span><span class="wg-match-gap"></span><span class="wg-dot"></span>' +
          '<span class="wg-match-right"><span class="wg-num">' + LETTERS[i] + '.</span> ' + (target.mean ? esc(target.mean) : pyHtml(target.py)) + '</span>' +
          '</div>';
      });
      return html + '</div>';
    },

    mc: function (ctx) {
      var qs = pick(ctx.items, ctx.count, ctx.rng);
      return '<ol class="wg-list">' + qs.map(function (it) {
        var others = shuffle(ctx.items.filter(function (o) { return o !== it; }), ctx.rng).slice(0, 3);
        var options = shuffle(others.concat([it]), ctx.rng);
        return '<li class="wg-item"><div class="wg-q">' + (it.mean ? esc(it.mean) : pyHtml(it.py)) + '</div><div class="wg-options">' +
          options.map(function (o, i) {
            var correct = ctx.answers && o === it;
            return '<span class="wg-option' + (correct ? ' is-correct' : '') + '"><b>' + LETTERS[i] + '.</b> ' +
              rubyWord(o.hz, o.py, ctx.pinyin) + '</span>';
          }).join('') + '</div></li>';
      }).join('') + '</ol>';
    },

    tf: function (ctx) {
      var qs = pick(ctx.items, ctx.count, ctx.rng);
      return '<ol class="wg-list wg-cols-2">' + qs.map(function (it) {
        var others = ctx.items.filter(function (o) { return o !== it && o.mean && o.mean !== it.mean; });
        var isTrue = !others.length || ctx.rng() < 0.5;
        var shown = isTrue ? it.mean : others[Math.floor(ctx.rng() * others.length)].mean;
        return '<li class="wg-item wg-tf">' + rubyWord(it.hz, it.py, ctx.pinyin) + ' <span class="wg-eq">=</span> ' + esc(shown) +
          ' <span class="wg-paren">（' + (ctx.answers ? '<span class="wg-answer">' + (isTrue ? '✓' : '✗') + '</span>' : '&emsp;') + '）</span></li>';
      }).join('') + '</ol>';
    },

    pinyin: function (ctx) {
      var qs = pick(ctx.items, ctx.count, ctx.rng);
      return '<ol class="wg-list wg-cols-3">' + qs.map(function (it) {
        return '<li class="wg-item wg-py-item"><div class="wg-py-label wg-py">' + esc(it.py) + '</div>' + tzgWord(it.hz, ctx.answers) + '</li>';
      }).join('') + '</ol>';
    },

    fill: function (ctx) {
      var byHz = {};
      ctx.items.forEach(function (it) { byHz[it.hz] = it; });
      // Each row: the clean sentence, its per-character pinyin, and the blanks
      // ({start, end} character indices + the bank word that fills it).
      var rows = [];
      ctx.rawSentences.forEach(function (raw) {
        var parsed = parseBlanks(raw);
        var chars = Array.from(parsed.text);
        var pys = sentencePinyin(parsed.text);
        var blanks = [];
        if (parsed.blanks.length) {
          // Teacher marked the blanks with [ ]: use exactly those.
          parsed.blanks.forEach(function (b) {
            var hz = chars.slice(b.start, b.end).join('');
            var word = byHz[hz] || { hz: hz, py: pys.slice(b.start, b.end).filter(Boolean).join(' ') };
            blanks.push({ start: b.start, end: b.end, word: word });
          });
        } else {
          // No brackets: blank the longest vocab word the sentence contains.
          var s = parsed.text;
          var hits = ctx.items.filter(function (it) { return s.indexOf(it.hz) !== -1; });
          if (!hits.length) return;
          hits.sort(function (a, b) { return b.hz.length - a.hz.length; });
          var startIdx = Array.from(s.slice(0, s.indexOf(hits[0].hz))).length;
          blanks.push({ start: startIdx, end: startIdx + Array.from(hits[0].hz).length, word: hits[0] });
        }
        rows.push({ chars: chars, pys: pys, blanks: blanks });
      });
      if (!rows.length) return ctx.note('填空题需要包含生词的例句，或用 [ ] 框出要挖空的词。Add sentences that use your words, or mark blanks with [ ].');
      rows = pick(rows, ctx.count, ctx.rng);
      // The same word blanked in several places shows up once in the bank.
      var seen = {};
      var bankWords = [];
      rows.forEach(function (r) {
        r.blanks.forEach(function (b) {
          if (seen[b.word.hz]) return;
          seen[b.word.hz] = true;
          bankWords.push(b.word);
        });
      });
      var bank = shuffle(bankWords, ctx.rng);
      var html = '<div class="wg-bank"><span class="wg-bank-label">词库 Word bank</span>' + bank.map(function (w) {
        return '<span class="wg-bank-word">' + rubyWord(w.hz, w.py, ctx.pinyin) + '</span>';
      }).join('') + '</div><ol class="wg-list">';
      rows.forEach(function (r) {
        var out = '';
        var pos = 0;
        r.blanks.forEach(function (b) {
          out += rubyChars(r.chars.slice(pos, b.start), r.pys.slice(pos, b.start), ctx.pinyin);
          out += ctx.answers
            ? '<span class="wg-blank is-filled"><span class="wg-answer">' + esc(b.word.hz) + '</span></span>'
            : '<span class="wg-blank" style="min-width:' + (b.end - b.start + 1.5) + 'em"></span>';
          pos = b.end;
        });
        out += rubyChars(r.chars.slice(pos), r.pys.slice(pos), ctx.pinyin);
        html += '<li class="wg-item wg-sentence">' + out + '</li>';
      });
      return html + '</ol>';
    },

    reorder: function (ctx) {
      var vocabSet = {};
      ctx.items.forEach(function (it) { vocabSet[it.hz] = true; });
      var sentences = pick(ctx.sentences.filter(function (s) { return Array.from(s).length >= 3; }), ctx.count, ctx.rng);
      if (!sentences.length) return ctx.note('句子排序需要例句。Add example sentences for this section.');
      return '<ol class="wg-list">' + sentences.map(function (s) {
        var punct = (s.match(END_PUNCT) || [''])[0];
        var core = s.replace(END_PUNCT, '');
        var chunks = segmentSentence(core, vocabSet);
        var mixed = chunks;
        for (var tries = 0; tries < 6 && mixed.join('') === chunks.join('') && chunks.length > 1; tries++) {
          mixed = shuffle(chunks, ctx.rng);
        }
        var cards = mixed.map(function (c) {
          return '<span class="wg-chunk">' + rubyChars(Array.from(c), sentencePinyin(c), ctx.pinyin) + '</span>';
        }).join('');
        return '<li class="wg-item"><div class="wg-chunks">' + cards + '</div><div class="wg-line-wrap"><div class="wg-line">' +
          (ctx.answers ? '<span class="wg-answer">' + esc(core) + '</span>' : '') + '</div><span class="wg-line-end">' + esc(punct || '。') + '</span></div></li>';
      }).join('') + '</ol>';
    },

    translate: function (ctx) {
      var qs = pick(ctx.items.filter(function (it) { return it.mean; }), ctx.count, ctx.rng);
      if (!qs.length) return ctx.note('翻译题需要释义。Add meanings in the question language to your words.');
      return '<ol class="wg-list wg-cols-2">' + qs.map(function (it) {
        return '<li class="wg-item wg-translate"><span class="wg-en">' + esc(it.mean) + '</span><span class="wg-line">' +
          (ctx.answers ? '<span class="wg-answer">' + esc(it.hz) + '</span>' : '') + '</span></li>';
      }).join('') + '</ol>';
    },

    makeSentence: function (ctx) {
      var qs = pick(ctx.items, ctx.count, ctx.rng);
      return '<ol class="wg-list">' + qs.map(function (it) {
        return '<li class="wg-item wg-make"><div class="wg-make-word">' + rubyWord(it.hz, it.py, ctx.pinyin) +
          (it.mean ? ' <small>' + esc(it.mean) + '</small>' : '') + '</div>' +
          (ctx.answers ? '<div class="wg-line"><span class="wg-answer">答案不唯一 Answers will vary</span></div>'
            : '<div class="wg-line"></div><div class="wg-line"></div>') + '</li>';
      }).join('') + '</ol>';
    },

    dictation: function (ctx) {
      var qs = pick(ctx.items, ctx.count, ctx.rng);
      var html = '<ol class="wg-list wg-cols-3">' + qs.map(function (it) {
        return '<li class="wg-item wg-py-item">' + tzgWord(it.hz, ctx.answers) + '</li>';
      }).join('') + '</ol>';
      if (ctx.answers) {
        html = '<p class="wg-teacher-note">老师按这个顺序读 Read in this order: ' +
          qs.map(function (it, i) { return (i + 1) + '. ' + esc(it.hz); }).join('　') + '</p>' + html;
      }
      return html;
    },

    wordsearch: function (ctx) {
      var words = pick(ctx.items.filter(function (it) { return Array.from(it.hz).length >= 2; }), ctx.count, ctx.rng);
      if (!words.length) return ctx.note('汉字搜索需要两个字以上的词语。Word search needs words of 2+ characters.');
      var puzzle = ctx.cache.wordsearch || (ctx.cache.wordsearch = buildWordSearch(words, ctx.rng));
      var html = '<div class="wg-ws"><table class="wg-ws-grid"><tbody>';
      puzzle.grid.forEach(function (row, r) {
        html += '<tr>' + row.map(function (c, col) {
          var hit = ctx.answers && puzzle.used[r][col];
          return '<td' + (hit ? ' class="is-hit"' : '') + '>' + esc(c) + '</td>';
        }).join('') + '</tr>';
      });
      html += '</tbody></table><ul class="wg-ws-words">' + puzzle.placed.map(function (it) {
        return '<li><span class="wg-ws-box"></span>' + (ctx.pinyin ? pyHtml(it.py) : '') + (ctx.pinyin && it.mean ? ' · ' : '') + esc(it.mean) +
          (ctx.answers || (!it.mean && !ctx.pinyin) ? ' <span class="wg-answer">' + esc(it.hz) + '</span>' : '') + '</li>';
      }).join('') + '</ul></div>';
      return html;
    },

    trace: function (ctx) {
      var seen = {};
      var chars = [];
      ctx.items.forEach(function (it) {
        var pys = it.py.trim().split(/\s+/);
        var hzChars = Array.from(it.hz);
        hzChars.forEach(function (c, i) {
          if (seen[c] || !CJK.test(c)) return;
          seen[c] = true;
          chars.push({ c: c, py: pys.length === hzChars.length ? pys[i] : lookupPinyin(c) });
        });
      });
      chars = chars.slice(0, ctx.count);
      var perRow = ctx.paper === 'letter' ? 11 : 10;
      return '<div class="wg-trace">' + chars.map(function (ch) {
        var boxes = [tzg(ch.c, 'model')];
        for (var i = 0; i < 3; i++) boxes.push(tzg(ch.c, 'trace'));
        while (boxes.length < perRow) boxes.push(tzg('', ''));
        return '<div class="wg-trace-row wg-item">' + (ctx.pinyin ? '<span class="wg-trace-py wg-py">' + esc(ch.py) + '</span>' : '') +
          '<div class="wg-trace-boxes">' + boxes.join('') + '</div></div>';
      }).join('') + '</div>';
    }
  };

  // Words go across or down; overlaps allowed when the characters agree.
  function buildWordSearch(words, rng) {
    var longest = Math.max.apply(null, words.map(function (w) { return Array.from(w.hz).length; }));
    var total = words.reduce(function (s, w) { return s + Array.from(w.hz).length; }, 0);
    var size = Math.min(12, Math.max(7, longest + 2, Math.ceil(Math.sqrt(total * 2.6))));
    var grid = [];
    var used = [];
    for (var r = 0; r < size; r++) { grid.push(new Array(size).fill('')); used.push(new Array(size).fill(false)); }
    var placed = [];
    words.forEach(function (w) {
      var chars = Array.from(w.hz);
      for (var attempt = 0; attempt < 200; attempt++) {
        var down = rng() < 0.5;
        var r0 = Math.floor(rng() * (down ? size - chars.length + 1 : size));
        var c0 = Math.floor(rng() * (down ? size : size - chars.length + 1));
        var ok = chars.every(function (ch, i) {
          var cell = grid[r0 + (down ? i : 0)][c0 + (down ? 0 : i)];
          return !cell || cell === ch;
        });
        if (!ok) continue;
        chars.forEach(function (ch, i) {
          var rr = r0 + (down ? i : 0), cc = c0 + (down ? 0 : i);
          grid[rr][cc] = ch;
          used[rr][cc] = true;
        });
        placed.push(w);
        break;
      }
    });
    var pool = Array.from(FILLER).concat(Array.from(words.map(function (w) { return w.hz; }).join('')));
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        if (!grid[y][x]) grid[y][x] = pool[Math.floor(rng() * pool.length)];
      }
    }
    return { grid: grid, used: used, placed: placed };
  }

  // ---- Document assembly -------------------------------------------------------------

  function scheduleRender() {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, 200);
  }

  function render() {
    var s = readSettings();
    save(s);

    el.pageSize.textContent = '@page { size: ' + (s.paper === 'letter' ? 'letter' : 'A4') + '; margin: 12mm; }';
    el.output.className = 'wg-output wg-paper-' + s.paper + ' wg-font-' + s.font + ' wg-size-' + s.size;

    var items = parseWords(s.words);
    items.forEach(function (it) { it.mean = meaning(it, s.qlang); });
    var rawSentences = s.sentences.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    // Only 选词填空 reads the [ ] blank marks; every other type gets clean sentences.
    var sentences = rawSentences.map(function (l) { return parseBlanks(l).text; }).filter(Boolean);
    sentences.raw = rawSentences;

    if (!items.length) {
      el.output.innerHTML = '<div class="wg-sheet wg-empty"><p>在左边输入生词，练习单会出现在这里。<br>Type some words on the left and your worksheet appears here.</p></div>';
      el.status.textContent = '';
      el.print.disabled = true;
      fitPreview();
      return;
    }
    el.print.disabled = false;

    document.querySelector('.wg-controls').classList.toggle('is-tiered', s.tiers);
    el.versions.disabled = s.tiers;
    if (s.tiers) { renderTiers(s, items, sentences); return; }

    var active = TYPES.filter(function (t) { return s.types[t.key].on; });
    var sheets = [];
    var keys = [];
    for (var v = 0; v < s.versions; v++) {
      var label = s.versions > 1 ? LETTERS[v] : '';
      var caches = {};
      sheets.push(renderSheet(s, items, sentences, active, v, label, false, caches));
      if (s.answers) keys.push(renderSheet(s, items, sentences, active, v, label, true, caches));
    }
    el.output.innerHTML = sheets.concat(keys).join('');
    fitPreview();

    el.status.textContent = items.length + ' 个词 words · ' + active.length + ' 种题型 sections' +
      (s.versions > 1 ? ' · ' + s.versions + ' 个版本 versions' : '') + (s.answers ? ' · 含答案 with key' : '');
  }

  // Three sheets with the same words: A easier, C harder. The question-type
  // checkboxes are not used here; their item counts still are.
  function renderTiers(s, items, sentences) {
    var byKey = {};
    TYPES.forEach(function (t) { byKey[t.key] = t; });
    var sheets = [], keys = [];
    TIERS.forEach(function (tier, v) {
      var seen = {};
      var active = tier.types.map(function (choice) {
        var opts = choice.split('|');
        var key = opts[0];
        if (byKey[key].needs === 'sentences' && !sentences.length && opts[1]) key = opts[1];
        if (byKey[key].needs === 'sentences' && !sentences.length) return null;
        return key;
      }).filter(function (key) {
        if (!key || seen[key]) return false;
        seen[key] = true;
        return true;
      }).map(function (key) { return byKey[key]; });
      var tierSettings = Object.assign({}, s, {
        pinyin: tier.pinyin === null ? s.pinyin : tier.pinyin,
        tierLabel: s.tierNames ? tier.zh + ' ' + tier.en : tier.shape,
        tierFull: tier.zh + ' ' + tier.en
      });
      var caches = {};
      sheets.push(renderSheet(tierSettings, items, sentences, active, v, tier.key, false, caches));
      if (s.answers) keys.push(renderSheet(tierSettings, items, sentences, active, v, tier.key, true, caches));
    });
    el.output.innerHTML = sheets.concat(keys).join('');
    fitPreview();
    el.status.textContent = items.length + ' 个词 words · 分层 A/B/C tiered (○ 基础 △ 进阶 □ 挑战)' + (s.answers ? ' · 含答案 with key' : '') +
      (sentences.length ? '' : ' · 加几句例句，B、C 会多出填空和排序题 Add example sentences for fill-in and sentence order');
  }

  // Shrink the paper preview to fit narrow screens (print resets zoom to 1).
  function fitPreview() {
    el.output.style.zoom = '';
    var avail = el.output.parentNode.clientWidth - 4;
    var natural = el.output.scrollWidth;
    if (natural > avail && avail > 0) el.output.style.zoom = String(Math.max(0.35, avail / natural));
  }

  function renderSheet(s, items, sentences, active, version, label, answers, caches) {
    var html = '<article class="wg-sheet' + (answers ? ' is-key' : '') + '">';
    html += '<header class="wg-sheet-head"><div class="wg-sheet-titles"><h2>' + esc(s.title || '练习单') +
      (answers ? ' <span class="wg-key-tag">答案 Answer Key</span>' : '') + '</h2>' +
      (s.subtitle ? '<p>' + esc(s.subtitle) + '</p>' : '') + '</div>' +
      (label ? '<span class="wg-version">' + (s.tierLabel ? (answers ? s.tierFull : s.tierLabel) : (answers ? '' : 'Version ') + label) + '</span>' : '') + '</header>';
    if (s.info && !answers) {
      html += '<div class="wg-info"><span>姓名 Name <i></i></span><span>班级 Class <i></i></span><span>日期 Date <i></i></span></div>';
    }

    var num = 0;
    active.forEach(function (type, typeIndex) {
      num++;
      if (answers && (type.key === 'vocab' || type.key === 'trace')) return;
      var cache = caches[type.key] || (caches[type.key] = {});
      var ctx = {
        items: items,
        sentences: sentences,
        rawSentences: sentences.raw,
        count: s.types[type.key].count || items.length,
        pinyin: s.pinyin,
        answers: answers,
        paper: s.paper,
        langs: s.langs,
        // Same seed for the student sheet and its answer key so they line up.
        rng: mulberry32(s.seed * 7919 + version * 104729 + typeIndex * 131),
        cache: cache,
        note: function (msg) { return '<p class="wg-note wg-no-print">⚠️ ' + esc(msg) + '</p>'; }
      };
      html += '<section class="wg-section"><div class="wg-section-head"><span class="wg-section-num">' + num + '</span>' +
        '<h3>' + esc(type.zh) + ' <small>' + esc(type.en) + '</small></h3></div>' +
        (answers ? '' : '<p class="wg-instr">' + esc(type.instr) + '</p>') +
        RENDER[type.key](ctx) + '</section>';
    });
    if (!active.length) html += '<p class="wg-note wg-no-print">请至少选择一种题型。Pick at least one question type.</p>';
    return html + '</article>';
  }
})();
