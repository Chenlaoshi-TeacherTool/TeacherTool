/*
 * 中文打字练习 · Chinese Typing Practice — teacher page.
 * Step 1 text + settings, step 2 pinyin check + preview, step 3 links + results.
 */
(function () {
  'use strict';

  var Core = window.ChineseTyping;
  var UI = window.ChineseTypingUI;
  var CW = window.ChenWordlist;
  var Zh = window.ChenZhScript;
  var zhUi = document.body.getAttribute('data-lang') === 'zh';
  var DRAFT_KEY = 'chinese-typing:draft:v1';
  var TYPES = ['chinese-typing', 'chinese-typing-exam'];
  var EXAMPLES = {
    article: { title: '我的周末', text: '星期六早上，我和妈妈一起去公园。公园里有很多花，红的、黄的、白的，漂亮极了。我们在湖边看小鸭子游泳，还吃了冰淇淋。下午我们回家看书。这个周末我过得很开心！' },
    words: { title: '第五课 生词', words: ['今年', '上课', '休息', '电影', '时间', '明天', '米饭', '天气', '再见', '读书', '小学', '好看'] }
  };

  function L(en, cn) { return zhUi ? cn : en; }
  function $(id) { return document.getElementById(id); }
  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  var S = { mode: 'article', title: '', text: '', words: '', pinyin: 'hint', punct: false, shuffle: false, webKeyboard: false, fixes: {} };
  try { Object.assign(S, JSON.parse(localStorage.getItem(DRAFT_KEY)) || {}); } catch (error) { /* first visit */ }
  if (!S.fixes || typeof S.fixes !== 'object') S.fixes = {};

  function save() { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(S)); } catch (error) { /* private window */ } }

  var script = window.ChenZhContent ? window.ChenZhContent.create({
    mount: '#ctScriptSlot',
    label: L('Characters', '用字'),
    onChange: function () { renderCheck(); closePreview(); }
  }) : null;
  function scriptValue() { return script ? script.value : null; }
  function show(text) { return script ? script.text(text) : text; }

  function parseWords(text) {
    return String(text || '').split(/[\s,，、;；/]+/).map(function (word) { return word.trim(); }).filter(Boolean);
  }

  // Pinyin for one piece of text, one syllable per Chinese character, worked
  // out on the simplified form so polyphones and 一/不 get their context.
  function autoPinyin(text) {
    var source = Zh && Zh.hasTable && Zh.hasTable() ? Zh.toSimplified(text) : text;
    var out = [];
    (source.match(/[㐀-鿿豈-﫿]+/g) || []).forEach(function (run) {
      var chars = Array.from(run);
      var py = CW ? CW.toPinyin(run, { spaced: true }).split(' ') : [];
      if (py.length !== chars.length) py = chars.map(function (ch) { return CW ? CW.toPinyin(ch) : ''; });
      out = out.concat(py);
    });
    return out;
  }

  // The pieces the teacher typed (one passage, or each word) with pinyin, teacher fixes applied.
  function pieces() {
    var texts = S.mode === 'words' ? parseWords(S.words) : [S.text.trim()];
    return texts.filter(Boolean).map(function (text, unit) {
      var py = autoPinyin(text);
      var han = Array.from(text).filter(Core.isHan);
      py = py.map(function (syl, k) {
        var fix = S.fixes[S.mode + ':' + unit + ':' + k];
        return fix && fix.ch === han[k] ? fix.py : syl;
      });
      return { text: text, py: py };
    });
  }

  function buildData() {
    var list = pieces();
    var raw = { title: S.title || defaultTitle(), mode: S.mode, pinyin: S.pinyin, punct: S.punct, shuffle: S.shuffle, webKeyboard: S.webKeyboard };
    if (S.mode === 'words') {
      raw.words = list.map(function (p) { return p.text; });
      raw.wordPy = list.map(function (p) { return p.py.join(' '); });
    } else {
      raw.text = list.length ? list[0].text : '';
      raw.py = list.length ? list[0].py.join(' ') : '';
    }
    return Core.sanitize(raw);
  }

  function defaultTitle() {
    if (S.mode === 'words') return L('Word typing', '字词打字练习');
    return L('Typing practice', '中文打字练习');
  }

  // ----- Step 1 -----
  function syncForm() {
    document.querySelectorAll('input[name="ctMode"]').forEach(function (input) { input.checked = input.value === S.mode; });
    document.querySelectorAll('input[name="ctPinyin"]').forEach(function (input) { input.checked = input.value === S.pinyin; });
    $('ctTitle').value = S.title;
    $('ctText').value = S.text;
    $('ctWords').value = S.words;
    $('ctPunct').checked = S.punct;
    $('ctShuffle').checked = S.shuffle;
    $('ctWebKeyboard').checked = S.webKeyboard;
    $('ctArticleField').hidden = S.mode !== 'article';
    $('ctWordsField').hidden = S.mode !== 'words';
    $('ctShuffleRow').hidden = S.mode !== 'words';
  }

  function updateCount() {
    var count = $('ctCount');
    try {
      var data = buildData();
      var n = Core.typeCount(data);
      count.textContent = S.mode === 'words'
        ? L(data.words.length + ' words · ' + n + ' characters to type', data.words.length + ' 个词 · 要打 ' + n + ' 个字')
        : L(n + ' characters to type', '要打 ' + n + ' 个字') + (S.punct ? L(' (punctuation included)', '（包括标点）') : '');
      count.classList.remove('ct-hint', 'is-error');
    } catch (error) {
      count.textContent = (S.text || S.words) ? error.message : '';
    }
  }

  var checkTimer = 0;
  function changed() {
    save();
    updateCount();
    clearTimeout(checkTimer);
    checkTimer = setTimeout(renderCheck, 250);
  }

  document.querySelectorAll('input[name="ctMode"]').forEach(function (input) {
    input.addEventListener('change', function () { S.mode = input.value; syncForm(); changed(); closePreview(); });
  });
  document.querySelectorAll('input[name="ctPinyin"]').forEach(function (input) {
    input.addEventListener('change', function () { S.pinyin = input.value; changed(); closePreview(); });
  });
  $('ctTitle').addEventListener('input', function () { S.title = this.value; save(); });
  $('ctText').addEventListener('input', function () { S.text = this.value; if (script) script.suggest(this.value); changed(); });
  $('ctWords').addEventListener('input', function () { S.words = this.value; if (script) script.suggest(this.value); changed(); });
  $('ctPunct').addEventListener('change', function () { S.punct = this.checked; changed(); closePreview(); });
  $('ctShuffle').addEventListener('change', function () { S.shuffle = this.checked; save(); closePreview(); });
  $('ctWebKeyboard').addEventListener('change', function () { S.webKeyboard = this.checked; save(); closePreview(); });
  $('ctExample').addEventListener('click', function () {
    var example = EXAMPLES[S.mode];
    if ((S.mode === 'words' ? S.words : S.text).trim() && !window.confirm(L('Replace your text with the example?', '用示范替换现在的内容吗？'))) return;
    S.title = example.title;
    if (S.mode === 'words') S.words = example.words.join('\n'); else S.text = example.text;
    syncForm();
    changed();
  });

  // ----- Step 2: pinyin check + preview -----
  function renderCheck() {
    var box = $('ctPyCheck');
    box.replaceChildren();
    var list = pieces();
    if (!list.length) { box.appendChild(el('span', 'ct-hint', L('Type some Chinese in step 1.', '先在第一步输入中文。'))); return; }
    list.forEach(function (piece, unit) {
      var wrap = el('span', S.mode === 'words' ? 'ct-word' : '');
      var k = 0;
      Array.from(piece.text).forEach(function (ch) {
        if (ch === '\n') { wrap.appendChild(el('br')); return; }
        if (!Core.isHan(ch)) { wrap.appendChild(document.createTextNode(show(ch))); return; }
        var index = k++;
        var key = S.mode + ':' + unit + ':' + index;
        var fixed = S.fixes[key] && S.fixes[key].ch === ch;
        var button = el('button', 'ct-pyfix' + (fixed ? ' is-fixed' : ''));
        button.type = 'button';
        var ruby = el('ruby');
        ruby.append(document.createTextNode(show(ch)), el('rt', '', piece.py[index] || ''));
        button.appendChild(ruby);
        button.title = L('Click to change the pinyin', '点一下改拼音');
        button.addEventListener('click', function () {
          var answer = window.prompt(L('Pinyin for ', '「') + ch + L(' (with tone marks, e.g. hǎo). Leave empty to use the automatic one.', '」的拼音（带声调，比如 hǎo）。留空就用自动的拼音。'), piece.py[index] || '');
          if (answer === null) return;
          answer = answer.trim().split(/\s+/)[0] || '';
          if (answer) S.fixes[key] = { ch: ch, py: answer.normalize('NFC') };
          else delete S.fixes[key];
          save();
          renderCheck();
          closePreview();
        });
        wrap.appendChild(button);
      });
      box.appendChild(wrap);
    });
  }

  var preview = null;
  function closePreview() {
    if (preview) { preview.destroy(); preview = null; }
    $('ctTryClose').hidden = true;
  }

  $('ctTry').addEventListener('click', function () {
    var data;
    try { data = buildData(); } catch (error) { window.alert(error.message); return; }
    closePreview();
    var ready = scriptValue() === 't' ? script.ready() : Promise.resolve();
    ready.then(function () {
      function mountPreview() {
        if (preview) preview.destroy();
        preview = UI.mount($('ctPreview'), {
          data: data, zhScript: scriptValue(), title: data.title, label: L('Preview', '预览'),
          again: function () { mountPreview(); }
        });
        preview.focus();
      }
      mountPreview();
      $('ctTryClose').hidden = false;
    });
  });
  $('ctTryClose').addEventListener('click', closePreview);

  // ----- Step 3: links -----
  function shares() {
    return window.TeacherGameShare ? window.TeacherGameShare.listShares().filter(function (share) { return TYPES.indexOf(share.gameType) >= 0; }) : [];
  }

  function copy(text) {
    if (window.TeacherGameShare) return window.TeacherGameShare.copyText(text);
    return navigator.clipboard.writeText(text);
  }

  function renderLinks() {
    var list = $('ctLinks');
    list.replaceChildren();
    shares().forEach(function (share) {
      var exam = share.gameType === 'chinese-typing-exam';
      var expired = share.expiresAt && new Date(share.expiresAt).getTime() < Date.now();
      var row = el('div', 'ct-link' + (expired ? ' is-expired' : ''));
      row.appendChild(el('span', 'ct-link-kind' + (exam ? ' is-exam' : ''), exam ? L('Test', '考试版') : L('Practice', '练习版')));
      row.appendChild(el('strong', '', share.title));
      row.appendChild(el('span', 'ct-link-meta', expired ? L('Expired', '已过期') : L('Open until ', '有效至 ') + new Date(share.expiresAt).toLocaleDateString()));
      var actions = el('span', 'ct-actions');
      if (!expired) {
        if (exam) {
          var results = el('button', 'ct-btn ct-btn-small ct-btn-primary', L('View scores', '查看成绩'));
          results.type = 'button';
          results.addEventListener('click', function () { loadResults(share.shareId, share.deleteToken); });
          actions.appendChild(results);
        }
        var copyButton = el('button', 'ct-btn ct-btn-small', L('Copy link', '复制链接'));
        copyButton.type = 'button';
        copyButton.addEventListener('click', function () { copy(share.url).then(function () { copyButton.textContent = L('Copied!', '已复制！'); }); });
        var open = el('a', 'ct-btn ct-btn-small', L('Open', '打开'));
        open.href = share.url; open.target = '_blank'; open.rel = 'noopener';
        actions.append(copyButton, open);
      }
      row.appendChild(actions);
      list.appendChild(row);
    });
  }

  function share(gameType) {
    var data;
    try { data = buildData(); } catch (error) { window.alert(error.message); return; }
    if (!window.TeacherGameShare) return;
    window.TeacherGameShare.openPublisher({
      gameType: gameType,
      version: 1,
      title: function () { return data.title + (gameType === 'chinese-typing-exam' ? ' · 考试' : ' · 练习'); },
      getData: function () { return Object.assign({}, data, { zhScript: scriptValue() || undefined }); },
      onPublished: renderLinks
    });
  }

  $('ctSharePractice').addEventListener('click', function () { share('chinese-typing'); });
  $('ctShareExam').addEventListener('click', function () { share('chinese-typing-exam'); });

  // ----- Results of a test link -----
  var results = { shareId: '', deleteToken: '', title: '', items: [], sort: 'name', payload: null };

  function resultsStatus(message, isError) {
    var node = $('ctResultsStatus');
    node.textContent = message || '';
    node.classList.toggle('is-error', Boolean(isError));
  }

  function loadResults(shareId, deleteToken) {
    $('ctResultsBox').hidden = false;
    resultsStatus(L('Loading…', '正在载入……'));
    fetch('/api/game-shares/' + encodeURIComponent(shareId) + '/gallery', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ deleteToken: deleteToken || '' })
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) {
        if (!res.ok) throw new Error(body.error || L('Could not load the scores.', '成绩载入失败。'));
        return body;
      });
    }).then(function (body) {
      results.shareId = shareId;
      results.deleteToken = deleteToken || '';
      results.title = body.title;
      results.payload = body.payload;
      results.items = body.submissions || [];
      renderResults();
      $('ctResultsBox').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }).catch(function (error) { resultsStatus(error.message, true); });
  }

  function average(list, pick) {
    if (!list.length) return 0;
    return list.reduce(function (sum, item) { return sum + (Number(pick(item)) || 0); }, 0) / list.length;
  }

  function sorted() {
    var items = results.items.slice();
    var by = results.sort;
    items.sort(function (a, b) {
      if (by === 'accuracy') return b.accuracy - a.accuracy || a.seconds - b.seconds;
      if (by === 'time') return a.seconds - b.seconds;
      if (by === 'speed') return b.speed - a.speed;
      if (by === 'submitted') return String(a.submittedAt).localeCompare(String(b.submittedAt));
      return String(a.studentName).localeCompare(String(b.studentName), 'zh');
    });
    return items;
  }

  function renderResults() {
    var items = results.items;
    $('ctResultsTitle').textContent = results.title || '';
    resultsStatus(items.length
      ? L(items.length + ' students have handed in.', '已经有 ' + items.length + ' 个学生交了。')
      : L('No scores yet. Press Refresh when students have finished.', '还没有人交。学生打完以后点“刷新”。'));
    var summary = $('ctSummary');
    summary.replaceChildren();
    if (items.length) {
      [
        [L('Students', '人数'), items.length],
        [L('Average accuracy', '平均正确率'), Math.round(average(items, function (i) { return i.accuracy; })) + '%'],
        [L('Average time', '平均用时'), Core.formatTime(average(items, function (i) { return i.seconds; }))],
        [L('Average speed', '平均速度'), Math.round(average(items, function (i) { return i.speed; })) + L(' chars/min', ' 字/分钟')],
        [L('Characters to type', '要打的字数'), items[0].total]
      ].forEach(function (pair) {
        var box = el('div');
        box.append(el('span', '', pair[0]), el('b', '', String(pair[1])));
        summary.appendChild(box);
      });
    }
    var misses = Core.classMisses(items, 20);
    $('ctClassMissesWrap').hidden = !misses.length;
    var missBox = $('ctClassMisses');
    missBox.replaceChildren();
    misses.forEach(function (miss) {
      var chip = el('span', 'ct-wrong');
      chip.append(el('b', '', show(miss.ch)), el('small', '', miss.count + L(' students', ' 人')));
      missBox.appendChild(chip);
    });

    var table = $('ctTable');
    table.replaceChildren();
    if (!items.length) return;
    var head = el('tr');
    [['name', L('Student', '学生')], ['accuracy', L('Accuracy', '正确率')], [null, L('Correct', '打对')], ['time', L('Time', '用时')], ['speed', L('Speed', '速度')], [null, L('Pinyin hints', '看拼音')], [null, L('Wrong characters', '打错的字')], ['submitted', L('Handed in', '交卷时间')]].forEach(function (col) {
      var th = el('th', '', col[1] + (col[0] && results.sort === col[0] ? ' ▾' : ''));
      if (col[0]) th.addEventListener('click', function () { results.sort = col[0]; renderResults(); });
      head.appendChild(th);
    });
    var thead = el('thead');
    thead.appendChild(head);
    var tbody = el('tbody');
    sorted().forEach(function (item) {
      var tr = el('tr');
      var wrongChars = (item.wrong || []).map(function (w) { return show(w.ch); }).join('');
      [
        [item.studentName + (item.webKeyboard ? ' ⌨️' : ''), ''],
        [item.accuracy + '%', 'num'],
        [item.correct + ' / ' + item.total, 'num'],
        [Core.formatTime(item.seconds), 'num'],
        [item.speed + L(' /min', ' 字/分'), 'num'],
        [String(item.hints || 0), 'num'],
        [wrongChars || '—', 'ct-misses'],
        [item.submittedAt ? new Date(item.submittedAt).toLocaleString() : '', 'num']
      ].forEach(function (cell) { tr.appendChild(el('td', cell[1], cell[0])); });
      tbody.appendChild(tr);
    });
    table.append(thead, tbody);
  }

  function csvCell(value) {
    var text = String(value == null ? '' : value);
    return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }

  $('ctResultsCsv').addEventListener('click', function () {
    if (!results.items.length) return;
    var rows = [['Student 学生', 'Accuracy 正确率 (%)', 'Correct 打对', 'Total 总字数', 'Time 用时 (mm:ss)', 'Seconds 秒', 'Speed 字/分钟', 'Pinyin hints 看拼音次数', 'Web keyboard 网页键盘', 'Wrong characters 打错的字', 'Handed in 交卷时间']];
    sorted().forEach(function (item) {
      rows.push([item.studentName, item.accuracy, item.correct, item.total, Core.formatTime(item.seconds), item.seconds, item.speed, item.hints || 0, item.webKeyboard ? 'yes' : '',
        (item.wrong || []).map(function (w) { return show(w.ch) + (w.typed && w.typed !== '　' ? '→' + w.typed : ''); }).join(' '),
        item.submittedAt ? new Date(item.submittedAt).toLocaleString() : '']);
    });
    var csv = '﻿' + rows.map(function (row) { return row.map(csvCell).join(','); }).join('\r\n');
    var link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    link.download = (results.title || 'typing').replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 60) + ' - scores.csv';
    document.body.appendChild(link);
    link.click();
    setTimeout(function () { URL.revokeObjectURL(link.href); link.remove(); }, 1000);
  });
  $('ctResultsReload').addEventListener('click', function () { if (results.shareId) loadResults(results.shareId, results.deleteToken); });

  // ----- start -----
  syncForm();
  updateCount();
  var ready = script ? script.ready().catch(function () {}) : Promise.resolve();
  ready.then(renderCheck);
  // game-sharing.js loads deferred; wait for it before listing links.
  function whenShareReady(fn, tries) {
    if (window.TeacherGameShare) fn();
    else if ((tries || 0) < 50) setTimeout(function () { whenShareReady(fn, (tries || 0) + 1); }, 100);
  }
  whenShareReady(function () {
    renderLinks();
    // Opened from My activities: /teaching-tools/chinese-typing?results=<shareId>
    var resultsId = new URLSearchParams(location.search).get('results');
    if (resultsId) {
      var saved = shares().filter(function (item) { return item.shareId === resultsId; })[0];
      loadResults(resultsId, saved && saved.deleteToken);
    }
  });
})();
