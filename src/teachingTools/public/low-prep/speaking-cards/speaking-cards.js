/*
 * 口语任务卡 · Speaking Task Cards
 *   roles      role-play cards: each situation prints as a pair, card A | card B,
 *              each card with a role, a task, sentence patterns and words to use
 *   interview  "find someone who…" sheet: a grid of questions from the word list
 * Situations and frames live in speaking-scenarios.js.
 */
(function () {
  'use strict';

  var ZH = window.SC_LANG === 'zh';
  function T(en, zh) { return ZH ? zh : en; }
  var $ = function (id) { return document.getElementById(id); };
  var SCENES = window.SpeakingScenarios, FRAMES = window.SpeakingFrames;
  var PAPER = { A4: [210, 297], Letter: [215.9, 279.4] };
  var DEFAULT_SCENES = ['restaurant', 'shop', 'directions', 'plans'];
  var state = { mode: 'roles', seed: Math.floor(Math.random() * 1e6) + 1, words: [] };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function rng(seed) {
    var s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return function () { s = s * 16807 % 2147483647; return (s - 1) / 2147483646; };
  }
  function shuffle(list, rand) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rand() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function pinyin(text) {
    try { return window.ChenWordlist ? window.ChenWordlist.toPinyin(text, { spaced: true }) : ''; } catch (e) { return ''; }
  }

  function parseWords() {
    var core = window.ChenWordlist;
    var list = core ? core.parseText($('scWords').value) : [];
    var seen = {};
    return list.filter(function (w) { if (!w.zh || seen[w.zh]) return false; seen[w.zh] = true; return true; }).slice(0, 80);
  }

  // Deals words out in a shuffled cycle so every word gets used before any repeats.
  function dealer(words, rand) {
    var deck = [];
    return function () {
      if (!words.length) return null;
      if (!deck.length) deck = shuffle(words, rand);
      return deck.pop();
    };
  }

  // ---------- role-play cards ----------

  function chosenScenes() {
    var keys = Array.prototype.filter.call($('scScenarios').querySelectorAll('input'), function (b) { return b.checked; }).map(function (b) { return b.value; });
    var list = SCENES.filter(function (s) { return keys.indexOf(s.key) !== -1; });
    var own = ownScene();
    if (own) list.push(own);
    return list;
  }

  function ownScene() {
    var title = $('scOwnTitle').value.trim();
    if (!title) return null;
    return {
      key: 'own', icon: '⭐', zh: title, en: '',
      a: { role: $('scOwnARole').value.trim() || 'A', roleEn: '', task: $('scOwnATask').value.trim(), taskEn: '' },
      b: { role: $('scOwnBRole').value.trim() || 'B', roleEn: '', task: $('scOwnBTask').value.trim(), taskEn: '' },
      patterns: $('scOwnPatterns').value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 4)
        .map(function (p) { return { zh: p, py: '', en: '', auto: true }; }) // pinyin is made when drawn
    };
  }

  function wordChips(words, opts) {
    if (!words.length) return '';
    return '<div class="sc-words"><span class="sc-label">' + T('Use these words', '一定要用到') + '</span>' + words.map(function (w) {
      return '<span class="sc-word' + (opts.pinyin ? ' sc-ruby' : '') + '"><b>' + (opts.pinyin ? rubyText(w.zh, w.py) : esc(w.zh)) + '</b>' + (opts.english && w.en ? '<small>' + esc(w.en) + '</small>' : '') + '</span>';
    }).join('') + '<span class="sc-tick">' + T('Tick each word when you use it', '用到一个就打个勾') + ' ☐</span></div>';
  }

  function card(scene, side, words, opts) {
    var r = scene[side];
    var letter = side === 'a' ? 'A' : 'B';
    var patterns = scene.patterns.map(function (p) {
      return '<li' + (opts.pinyin ? ' class="sc-ruby"' : '') + '><span class="sc-zh">' + (opts.pinyin ? rubyText(p.zh, p.auto ? '' : p.py) : esc(p.zh)) + '</span>' + (opts.english && p.en ? '<small>' + esc(p.en) + '</small>' : '') + '</li>';
    }).join('');
    return '<div class="sc-card sc-card-' + side + '">' +
      '<div class="sc-card-head"><span class="sc-icon">' + scene.icon + '</span><span><b>' + esc(scene.zh) + '</b>' + (opts.english && scene.en ? '<small>' + esc(scene.en) + '</small>' : '') + '</span><span class="sc-letter">' + letter + '</span></div>' +
      '<p class="sc-role">' + T('You are', '你是') + ' <b>' + esc(r.role) + '</b>' + (opts.english && r.roleEn ? ' <small>(' + esc(r.roleEn) + ')</small>' : '') + '</p>' +
      (r.task ? '<p class="sc-task' + (opts.pinyin ? ' sc-ruby' : '') + '">' + (opts.pinyin ? rubyText(r.task, r.taskPy) : esc(r.task)) + (opts.english && r.taskEn ? '<small>' + esc(r.taskEn) + '</small>' : '') + '</p>' : '') +
      (patterns ? '<div class="sc-patterns"><span class="sc-label">' + T('You can say', '可以这样说') + '</span><ul>' + patterns + '</ul></div>' : '') +
      wordChips(words, opts) +
      '</div>';
  }

  function rolePages(opts) {
    var scenes = chosenScenes();
    if (!scenes.length) return '<p class="sc-empty">' + T('Choose at least one situation.', '至少选一个情景。') + '</p>';
    var per = Number($('scPerRole').value), sets = Number($('scSets').value);
    var deal = dealer(state.words, rng(state.seed));
    var pairs = [];
    for (var s = 0; s < sets; s++) {
      scenes.forEach(function (scene) {
        var take = function () { var out = []; for (var i = 0; i < per; i++) { var w = deal(); if (w && out.indexOf(w) === -1) out.push(w); } return out; };
        pairs.push(card(scene, 'a', take(), opts) + card(scene, 'b', take(), opts));
      });
    }
    var html = '';
    for (var i = 0; i < pairs.length; i += 2) {
      html += sheet('<div class="sc-pairs">' + pairs.slice(i, i + 2).map(function (p) { return '<div class="sc-pair">' + p + '</div>'; }).join('') + '</div>');
    }
    return html;
  }

  // ---------- interview sheet ----------

  function normQ(s) { return String(s).replace(/_+/g, '____').replace(/[？?]\s*$/, '').trim(); }

  // A question the teacher typed: reuse a built-in frame when it is one (hand-checked pinyin, English),
  // otherwise derive the box title by dropping 你…吗？.
  function makeFrame(ask) {
    var known = FRAMES.filter(function (f) { return normQ(f.ask) === normQ(ask); })[0];
    if (known) return known;
    var core = ask.replace(/[？?]\s*$/, '').replace(/^你/, '').replace(/吗$/, '');
    return { ask: ask, find: core + '的同学', en: '', own: true };
  }

  function frame() {
    var own = $('scOwnFrame').value.trim();
    if (own && /_+/.test(own)) return makeFrame(own);
    return FRAMES.filter(function (f) { return f.key === $('scFrame').value; })[0] || FRAMES[0];
  }

  // Several patterns, one per line, each followed by its own words:
  //   你喜欢____吗？ 苹果 熊猫      ·  a line without ____ is one whole question
  // A pattern with no words of its own takes the words from step 1.
  function parsePatterns() {
    var core = window.ChenWordlist;
    return $('scPatterns').value.split('\n').map(function (line) {
      line = line.trim();
      if (!line) return null;
      var m = line.match(/^(.*?[？?])\s*[:：]?\s*(.*)$/) || line.match(/^(\S+?)(?:\s*[:：]\s*|\s+)(.*)$/) || [line, line, ''];
      var ask = m[1].trim(), rest = m[2] || '';
      if (!/_+/.test(ask)) return { frame: makeFrame(line.match(/[？?]/) ? ask : line), words: [null] };
      var words = rest.split(/[\s,，、;；|\/]+/).filter(Boolean).map(function (zh) {
        return { zh: zh, py: '', en: core ? core.toEnglish(zh) : '' };
      });
      return { frame: makeFrame(ask), words: words.length ? words : state.words };
    }).filter(Boolean);
  }

  // Every box the sheet can hold: { frame, word } (word is null for a whole question).
  function questionPool() {
    if ($('scQMode').value !== 'many') return state.words.map(function (w) { return { frame: frame(), word: w }; });
    var pool = [];
    parsePatterns().forEach(function (p) { p.words.forEach(function (w) { pool.push({ frame: p.frame, word: w }); }); });
    return pool;
  }

  function fill(text, w) { return w ? esc(text).replace(/_+/, '<b>' + esc(w.zh) + '</b>') : esc(text); }

  // Pinyin above the characters: one <ruby> per character, taking syllables from syl[at…].
  // 儿 after an erhua syllable (nǎr) gets none. Returns the html and how many syllables it used.
  var HAN = /[㐀-鿿]/;
  function rubyRun(text, syl, at) {
    var chars = text.split(''), html = '', k = at;
    chars.forEach(function (c) {
      if (!HAN.test(c)) { html += esc(c); return; }
      var erhua = c === '儿' && /r$/.test(syl[k - 1] || '') && !/^(er|r)$/.test(toneless(syl[k] || ''));
      var rt = erhua ? '' : (syl[k++] || '');
      html += '<ruby>' + esc(c) + '<rt>' + esc(rt) + '</rt></ruby>';
    });
    return { html: html, used: k - at };
  }

  var PY_LETTERS = /[^a-zA-Zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜüê]+/;
  function syllables(s) { return String(s || '').split(PY_LETTERS).filter(Boolean); }
  function toneless(s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }

  // Chinese with its pinyin above, one syllable per character. Uses the hand-written pinyin
  // when it splits into exactly one syllable per character, otherwise looks the text up.
  function rubyText(zh, py) {
    var core = window.ChenWordlist;
    var hand = py && core && core.splitPinyin ? core.splitPinyin(py) : null;
    if (hand) {
      var r = rubyRun(zh, hand, 0);
      // every syllable used, and no character left bare (except 儿 in erhua)
      if (r.used === hand.length && !/<ruby>[^儿]<rt><\/rt>/.test(r.html)) return r.html;
    }
    return rubyRun(zh, syllables(pinyin(zh)), 0).html;
  }

  function askHtml(f, w, showPy) {
    if (!showPy) return fill(f.ask, w);
    var text = w ? f.ask.replace(/_+/, w.zh) : f.ask;
    // built-in frames carry hand-checked syllables; only the word is looked up
    var syl = f.syl ? syllables(f.syl.replace('____', w ? pinyin(w.zh) : '')) : syllables(pinyin(text));
    var segs = w ? [f.ask.slice(0, f.ask.search(/_+/)), w.zh, f.ask.replace(/^[^_]*_+/, '')] : [text];
    var at = 0;
    return segs.map(function (seg, i) {
      var r = rubyRun(seg, syl, at);
      at += r.used;
      return i === 1 ? '<b>' + r.html + '</b>' : r.html;
    }).join('');
  }

  function interviewPages(opts) {
    var pool = questionPool();
    if (!pool.length) return '<p class="sc-empty">' + ($('scQMode').value === 'many' ? T('Type a few questions first.', '先写几个句型。') : T('Type a few words first.', '先输入几个词。')) + '</p>';
    var n = Number($('scGrid').value), copies = Number($('scCopies').value);
    var rand = rng(state.seed);
    var html = '';
    for (var c = 0; c < copies; c++) {
      var deal = dealer(pool, rand), cells = '';
      for (var i = 0; i < n * n; i++) {
        var q = deal(), f = q.frame, w = q.word;
        var wEn = w ? (/(can|to) ____/.test(f.en) ? w.en.replace(/^to /, '') : w.en) : ''; // "can swim", not "can to swim"
        var en = opts.english && f.en && (!w || w.en) ? f.en.replace('____', wEn) : '';
        cells += '<div class="sc-cell"><p class="sc-find">' + fill(f.find, w) + '</p>' +
          '<p class="sc-ask' + (opts.pinyin ? ' sc-ruby' : '') + '"><span class="sc-ask-lbl">' + T('Ask:', '问：') + '</span> ' + askHtml(f, w, opts.pinyin) + '</p>' +
          (en ? '<p class="sc-en">Someone who ' + esc(en) + '</p>' : '') +
          '<p class="sc-sign">' + T('Name', '名字') + '<span></span></p></div>';
      }
      html += sheet('<div class="sc-int-head"><h2>🔍 ' + T('Find someone who…', '找一个……的同学') + '</h2><span>' + T('My name', '我的名字') + ' <span class="sc-blank"></span></span></div>' +
        '<p class="sc-int-rule">' + T('Walk around and ask the question in each box. If a classmate says yes, write their name. Each name only once! Get a whole row to shout “宾果！”', '在教室里走一走，用格子里的问题问同学。同学说“是”，就请他写上名字。一个人只能写一次！连成一行就大声说“宾果！”') + '</p>' +
        '<div class="sc-grid" style="grid-template-columns:repeat(' + n + ',1fr);grid-template-rows:repeat(' + n + ',1fr)">' + cells + '</div>', 'sc-int-sheet grid-' + n);
    }
    return html;
  }

  // ---------- sheets ----------

  function sheet(inner, cls) {
    var size = PAPER[$('scPaper').value];
    return '<div class="sc-sheet ' + (cls || '') + '" style="width:' + size[0] + 'mm;height:' + size[1] + 'mm"><div class="sc-sheet-inner">' + inner +
      '<div class="sc-sheet-foot"><span>CLS Teaching Tools</span><span>clsteachingtools.com</span></div></div></div>';
  }

  function render() {
    state.words = parseWords();
    $('scCount').textContent = T(state.words.length + ' words', '共 ' + state.words.length + ' 个词');
    var opts = { pinyin: $('scPinyin').checked, english: $('scEnglish').checked };
    $('scSheets').innerHTML = state.mode === 'roles' ? rolePages(opts) : interviewPages(opts);
    fit();
    var n = Number($('scGrid').value), boxes = n * n, have = state.mode === 'interview' ? questionPool().length : 0;
    $('scStatus').textContent = have && have < boxes
      ? T('Only ' + have + ' questions for ' + boxes + ' boxes: some appear twice.' + (n > 3 && have >= 9 ? ' Try 3 × 3, or add more.' : ' Add more words or patterns.'),
          '只有 ' + have + ' 个问题、' + boxes + ' 个格子，有的会出现两次。' + (n > 3 && have >= 9 ? '可以换成 3 × 3，或者多加几个。' : '多加几个词或句型吧。'))
      : '';
  }

  // Shrink text on any card or cell that overflows.
  function fit() {
    Array.prototype.forEach.call($('scSheets').querySelectorAll('.sc-card, .sc-cell'), function (box) {
      var size = 100;
      box.style.fontSize = '';
      while (box.scrollHeight > box.clientHeight + 1 && size > 60) { size -= 5; box.style.fontSize = size + '%'; }
    });
    var stage = $('scStage'), sheets = $('scSheets');
    sheets.style.zoom = 1;
    var first = sheets.querySelector('.sc-sheet');
    if (first) sheets.style.zoom = Math.min(1, (stage.clientWidth - 24) / first.offsetWidth);
  }

  // ---------- projector ----------

  function showCard() {
    var scenes = chosenScenes();
    if (!scenes.length) return;
    var rand = Math.random;
    var scene = scenes[Math.floor(rand() * scenes.length)];
    var per = Math.max(1, Number($('scPerRole').value));
    var words = shuffle(state.words, rand);
    var opts = { pinyin: $('scPinyin').checked, english: $('scEnglish').checked };
    var box = $('scShowBox');
    box.hidden = false;
    box.innerHTML = '<div class="sc-show-cards">' + card(scene, 'a', words.slice(0, per), opts) + card(scene, 'b', words.slice(per, per * 2), opts) + '</div>' +
      '<div class="sc-show-bar"><button type="button" class="sc-btn" data-again>🔀 ' + T('Another card', '换一张') + '</button><button type="button" class="sc-btn sc-btn-ghost" data-close>✕ ' + T('Close', '关闭') + '</button></div>';
    if (!document.fullscreenElement && box.requestFullscreen) box.requestFullscreen().catch(function () {});
  }

  $('scShowBox').addEventListener('click', function (e) {
    if (e.target.closest('[data-again]')) showCard();
    if (e.target.closest('[data-close]')) { $('scShowBox').hidden = true; if (document.fullscreenElement) document.exitFullscreen().catch(function () {}); }
  });
  document.addEventListener('fullscreenchange', function () { if (!document.fullscreenElement) $('scShowBox').hidden = true; });

  // ---------- controls ----------

  $('scScenarios').innerHTML = SCENES.map(function (s) {
    return '<label><input type="checkbox" value="' + s.key + '"' + (DEFAULT_SCENES.indexOf(s.key) !== -1 ? ' checked' : '') + '> ' + s.icon + ' ' + s.zh + (ZH ? '' : ' <small>' + esc(s.en) + '</small>') + '</label>';
  }).join('');
  $('scFrame').innerHTML = FRAMES.map(function (f) { return '<option value="' + f.key + '">' + esc(f.ask) + (ZH ? '' : ' · Someone who ' + esc(f.en)) + '</option>'; }).join('');

  function setQMode() {
    var many = $('scQMode').value === 'many';
    $('scOneBox').hidden = many;
    $('scManyBox').hidden = !many;
  }
  $('scQMode').addEventListener('change', setQMode);

  function setMode(mode) {
    state.mode = mode;
    document.querySelectorAll('[data-mode]').forEach(function (b) { b.setAttribute('aria-checked', String(b.dataset.mode === mode)); });
    document.querySelectorAll('[data-for]').forEach(function (el) { el.hidden = el.dataset.for !== mode; });
    render();
  }
  document.querySelectorAll('[data-mode]').forEach(function (b) { b.addEventListener('click', function () { setMode(b.dataset.mode); }); });

  var timer = null;
  function schedule() { clearTimeout(timer); timer = setTimeout(render, 250); }
  ['scWords', 'scOwnTitle', 'scOwnARole', 'scOwnBRole', 'scOwnATask', 'scOwnBTask', 'scOwnPatterns', 'scOwnFrame', 'scPatterns'].forEach(function (id) { $(id).addEventListener('input', schedule); });
  ['scPerRole', 'scSets', 'scQMode', 'scFrame', 'scGrid', 'scCopies', 'scPinyin', 'scEnglish'].forEach(function (id) { $(id).addEventListener('change', render); });
  $('scScenarios').addEventListener('change', render);
  $('scPaper').addEventListener('change', function () { $('scPageSize').textContent = '@page { size: ' + $('scPaper').value + '; margin: 0; }'; render(); });
  $('scShuffle').addEventListener('click', function () { state.seed = Math.floor(Math.random() * 1e6) + 1; render(); });
  $('scPrint').addEventListener('click', function () { if ($('scSheets').querySelector('.sc-sheet')) window.print(); });
  $('scShow').addEventListener('click', showCard);
  window.addEventListener('resize', function () { clearTimeout(timer); timer = setTimeout(fit, 150); });

  var handoff = window.ChenWordlistHandoff;
  var handed = handoff && handoff.active();
  if (handed) {
    $('scWords').value = handed.items.map(function (item) { return [item.zh, item.py, item.en].filter(Boolean).join(' | '); }).join('\n');
    handoff.mountBar(handed);
  }
  var pack = window.ChenPrintPack;
  if (pack) {
    pack.remember('speaking-cards', ['scPerRole', 'scSets', 'scQMode', 'scFrame', 'scGrid', 'scCopies', 'scPinyin', 'scEnglish']);
    pack.provide({
      css: ['/low-prep/speaking-cards/'],
      prepare: function (o) { pack.setControl('scPaper', o.paper); pack.setControl('scPinyin', o.pinyin); render(); },
      pages: function () {
        return pack.settled($('scSheets'), '.sc-sheet').then(function () {
          return Array.prototype.map.call($('scSheets').querySelectorAll('.sc-sheet'), function (s) { return s.outerHTML; });
        });
      }
    });
  }
  setQMode();
  setMode(new URLSearchParams(location.search).get('mode') === 'interview' ? 'interview' : 'roles');
  if (window.ChenWordlist && window.ChenWordlist.loadCedict) window.ChenWordlist.loadCedict().then(render, function () {});
})();
