/*
 * 中文输入框 · Chinese Input Box — /teaching-tools/chinese-input
 *   The free writing box (also alone at ?student=1 for students),
 *   plus, for members, a link that collects students' writing and the results view.
 */
(function () {
  'use strict';

  var Core = window.ChineseInput;
  var Editor = window.ChineseInputEditor;
  var studentOnly = document.body.getAttribute('data-student') === '1';
  var zhUi = document.body.getAttribute('data-lang') === 'zh';
  var TYPE = 'chinese-input';
  var DRAFT_KEY = 'chinese-input:link-draft:v1';
  var EXAMPLE = {
    title: '我的周末',
    prompt: '写 5 句话介绍你的周末：你去了哪里？和谁一起？做了什么？至少用 3 个生词。',
    words: ['周末', '公园', '一起', '开心', '因为', '所以']
  };

  function L(en, cn) { return zhUi ? cn : en; }
  function $(id) { return document.getElementById(id); }
  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  // ----- the writing box -----
  var script = window.ChenZhContent ? window.ChenZhContent.create({
    mount: '#ciScriptSlot',
    label: '用字',
    onChange: function () { editor.refresh(); }
  }) : null;
  function show(text) { return script ? script.text(text) : text; }

  var editor = Editor.mount($('ciEditor'), {
    storageKey: 'chinese-input:box:v1',
    display: show,
    fileName: '中文输入框'
  });
  if (script) script.ready().then(function () { editor.refresh(); }).catch(function () {});
  editor.focus();

  if (studentOnly) return;

  // ----- free link for students -----
  var studentUrl = location.origin + '/teaching-tools/chinese-input?student=1';
  $('ciStudentUrl').value = studentUrl;
  $('ciOpenStudentUrl').href = studentUrl;
  $('ciCopyStudentUrl').addEventListener('click', function () {
    var button = this;
    copy(studentUrl).then(function () {
      button.textContent = L('✓ Copied', '✓ 已复制');
      setTimeout(function () { button.textContent = L('📋 Copy link', '📋 复制链接'); }, 1600);
    });
  });

  function copy(text) {
    if (window.TeacherGameShare) return window.TeacherGameShare.copyText(text);
    return navigator.clipboard.writeText(text);
  }

  // ----- members' link: settings -----
  var S = { title: '', prompt: '', words: '', minChars: 0, webKeyboard: true };
  try { Object.assign(S, JSON.parse(localStorage.getItem(DRAFT_KEY)) || {}); } catch (error) { /* first visit */ }
  function save() { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(S)); } catch (error) { /* private window */ } }

  function syncForm() {
    $('ciTitle').value = S.title;
    $('ciPrompt').value = S.prompt;
    $('ciWords').value = S.words;
    $('ciMin').value = S.minChars || 0;
    $('ciWebKeyboard').checked = S.webKeyboard !== false;
  }
  $('ciTitle').addEventListener('input', function () { S.title = this.value; save(); });
  $('ciPrompt').addEventListener('input', function () { S.prompt = this.value; save(); });
  $('ciWords').addEventListener('input', function () { S.words = this.value; save(); });
  $('ciMin').addEventListener('input', function () { S.minChars = Number(this.value) || 0; save(); });
  $('ciWebKeyboard').addEventListener('change', function () { S.webKeyboard = this.checked; save(); });
  $('ciExample').addEventListener('click', function () {
    if ((S.prompt || S.words).trim() && !window.confirm(L('Replace what you typed with the example?', '用示范替换现在的内容吗？'))) return;
    S.title = EXAMPLE.title;
    S.prompt = EXAMPLE.prompt;
    S.words = EXAMPLE.words.join('\n');
    S.minChars = 30;
    syncForm();
    save();
  });

  function buildData() {
    return Core.sanitize({
      title: S.title || L('Chinese writing', '中文写作'),
      prompt: S.prompt,
      words: Core.parseWords(S.words),
      minChars: S.minChars,
      webKeyboard: S.webKeyboard
    });
  }

  function shares() {
    return window.TeacherGameShare ? window.TeacherGameShare.listShares().filter(function (share) { return share.gameType === TYPE; }) : [];
  }

  function renderLinks() {
    var list = $('ciLinks');
    list.replaceChildren();
    shares().forEach(function (share) {
      var expired = share.expiresAt && new Date(share.expiresAt).getTime() < Date.now();
      var row = el('div', 'ci-link' + (expired ? ' is-expired' : ''));
      row.appendChild(el('strong', '', share.title));
      row.appendChild(el('span', 'ci-link-meta', expired ? L('Expired', '已过期') : L('Open until ', '有效至 ') + new Date(share.expiresAt).toLocaleDateString()));
      var actions = el('span', 'ci-actions');
      if (!expired) {
        var view = el('button', 'ci-btn ci-btn-small ci-btn-primary', L('View writing', '查看作业'));
        view.type = 'button';
        view.addEventListener('click', function () { loadResults(share.shareId, share.deleteToken); });
        var copyButton = el('button', 'ci-btn ci-btn-small', L('Copy link', '复制链接'));
        copyButton.type = 'button';
        copyButton.addEventListener('click', function () { copy(share.url).then(function () { copyButton.textContent = L('Copied!', '已复制！'); }); });
        var open = el('a', 'ci-btn ci-btn-small', L('Open', '打开'));
        open.href = share.url; open.target = '_blank'; open.rel = 'noopener';
        actions.append(view, copyButton, open);
      }
      row.appendChild(actions);
      list.appendChild(row);
    });
  }

  $('ciShare').addEventListener('click', function () {
    var data = buildData();
    if (!window.TeacherGameShare) return;
    window.TeacherGameShare.openPublisher({
      gameType: TYPE,
      version: 1,
      title: function () { return data.title; },
      getData: function () { return Object.assign({}, data, { zhScript: script ? script.value : undefined }); },
      onPublished: renderLinks
    });
  });

  // ----- results -----
  var results = { shareId: '', deleteToken: '', title: '', payload: null, items: [], sort: 'name' };

  function status(message, isError) {
    var node = $('ciResultsStatus');
    node.textContent = message || '';
    node.classList.toggle('is-error', Boolean(isError));
  }

  function loadResults(shareId, deleteToken) {
    $('ciResultsBox').hidden = false;
    status(L('Loading…', '正在载入……'));
    fetch('/api/game-shares/' + encodeURIComponent(shareId) + '/gallery', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ deleteToken: deleteToken || '' })
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) {
        if (!res.ok) throw new Error(body.error || L('Could not load the writing.', '作业载入失败。'));
        return body;
      });
    }).then(function (body) {
      results.shareId = shareId;
      results.deleteToken = deleteToken || '';
      results.title = body.title;
      results.payload = Core.sanitize(body.payload);
      results.items = body.submissions || [];
      renderResults();
      $('ciResultsBox').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }).catch(function (error) { status(error.message, true); });
  }

  function sorted() {
    var items = results.items.slice();
    items.sort(function (a, b) {
      if (results.sort === 'time') return String(b.submittedAt).localeCompare(String(a.submittedAt));
      if (results.sort === 'chars') return (b.chars || 0) - (a.chars || 0);
      return String(a.studentName).localeCompare(String(b.studentName), 'zh');
    });
    return items;
  }

  function when(iso) { return iso ? new Date(iso).toLocaleString() : ''; }

  function renderResults() {
    var items = results.items;
    var payload = results.payload || Core.sanitize({});
    $('ciResultsTitle').textContent = results.title || '';
    $('ciResultsPrompt').textContent = payload.prompt || '';
    $('ciResultsPrompt').hidden = !payload.prompt;
    status(items.length
      ? L((items.length === 1 ? '1 student has' : items.length + ' students have') + ' handed in. Students can hand in again; you see the latest version.', '已经有 ' + items.length + ' 个学生交了。学生可以改了再交，这里是最后一版。')
      : L('Nothing yet. Press Refresh when students have handed in.', '还没有人交。学生交了以后点“刷新”。'));
    $('ciSort').hidden = items.length < 2;
    document.querySelectorAll('#ciSort [data-sort]').forEach(function (button) { button.classList.toggle('is-active', button.dataset.sort === results.sort); });
    var box = $('ciCards');
    box.replaceChildren();
    sorted().forEach(function (item) {
      var card = el('article', 'ci-card');
      var head = el('div', 'ci-card-head');
      head.appendChild(el('strong', 'ci-card-name', item.studentName + (item.webKeyboard ? ' ⌨️' : '')));
      var meta = el('span', 'ci-card-meta');
      var bits = [L(item.chars + ' characters', item.chars + ' 字')];
      if (item.wordTotal) bits.push(L('word bank ', '生词 ') + (item.used || []).length + '/' + item.wordTotal);
      if (item.times > 1) bits.push(L('handed in ' + item.times + ' times', '交了 ' + item.times + ' 次'));
      bits.push(when(item.submittedAt));
      meta.textContent = bits.join(' · ');
      head.appendChild(meta);
      var copyButton = el('button', 'ci-btn ci-btn-small ci-no-print', L('Copy', '复制'));
      copyButton.type = 'button';
      copyButton.addEventListener('click', function () { copy(item.text).then(function () { copyButton.textContent = L('Copied!', '已复制！'); }); });
      head.appendChild(copyButton);
      card.appendChild(head);
      if (item.wordTotal) {
        var used = item.used || [];
        var missing = payload.words.filter(function (word) { return used.indexOf(word) < 0; });
        var line = el('div', 'ci-card-words');
        used.forEach(function (word) { line.appendChild(el('span', 'ci-chip is-used', word)); });
        missing.forEach(function (word) { line.appendChild(el('span', 'ci-chip is-missing', word)); });
        card.appendChild(line);
      }
      var text = el('div', 'ci-card-text', item.text);
      text.setAttribute('lang', 'zh');
      text.setAttribute('data-no-convert', '');
      card.appendChild(text);
      box.appendChild(card);
    });
  }

  document.querySelectorAll('#ciSort [data-sort]').forEach(function (button) {
    button.addEventListener('click', function () { results.sort = button.dataset.sort; renderResults(); });
  });
  $('ciResultsReload').addEventListener('click', function () { if (results.shareId) loadResults(results.shareId, results.deleteToken); });
  $('ciResultsPrint').addEventListener('click', function () {
    if (!results.items.length) return;
    document.body.classList.add('ci-printing');
    window.print();
    setTimeout(function () { document.body.classList.remove('ci-printing'); }, 500);
  });

  function csvCell(value) {
    var text = String(value == null ? '' : value);
    return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }
  $('ciResultsCsv').addEventListener('click', function () {
    if (!results.items.length) return;
    var payload = results.payload || Core.sanitize({});
    var rows = [['Student 学生', 'Characters 字数', 'Word bank used 用了的生词', 'Words not used 没用的生词', 'Times handed in 交的次数', 'Last handed in 最后交的时间', 'Writing 内容']];
    sorted().forEach(function (item) {
      var used = item.used || [];
      rows.push([item.studentName, item.chars, used.join(' '), payload.words.filter(function (w) { return used.indexOf(w) < 0; }).join(' '), item.times || 1, when(item.submittedAt), item.text]);
    });
    var csv = '﻿' + rows.map(function (row) { return row.map(csvCell).join(','); }).join('\r\n');
    var link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    link.download = (results.title || 'writing').replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 60) + ' - writing.csv';
    document.body.appendChild(link);
    link.click();
    setTimeout(function () { URL.revokeObjectURL(link.href); link.remove(); }, 1000);
  });

  // ----- start -----
  syncForm();
  function whenShareReady(fn, tries) {
    if (window.TeacherGameShare) fn();
    else if ((tries || 0) < 50) setTimeout(function () { whenShareReady(fn, (tries || 0) + 1); }, 100);
  }
  whenShareReady(function () {
    renderLinks();
    // Opened from My activities: /teaching-tools/chinese-input?results=<shareId>
    var resultsId = new URLSearchParams(location.search).get('results');
    if (resultsId) {
      var saved = shares().filter(function (item) { return item.shareId === resultsId; })[0];
      loadResults(resultsId, saved && saved.deleteToken);
    }
  });
})();
