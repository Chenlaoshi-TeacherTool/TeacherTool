/*
 * 中文输入框 · student link (/play/:id): write your name, type, hand in.
 * Students may change their writing and hand in again; the teacher sees the latest version.
 */
(function () {
  'use strict';

  var Core = window.ChineseInput;
  var Editor = window.ChineseInputEditor;
  var game = window.__SHARED_GAME__;
  var data = Core.sanitize(game.data);
  var app = document.getElementById('ciApp');
  var Zh = window.ChenZhScript;

  function show(text) {
    if (!Zh || !Zh.hasTable || !Zh.hasTable()) return text;
    return game.zhScript === 't' ? Zh.toTraditional(text) : game.zhScript === 's' ? Zh.toSimplified(text) : text;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function header(name) {
    var head = el('header', 'ci-play-head');
    head.appendChild(el('p', 'ci-eyebrow', '⌨️ 中文输入框 · Chinese Input Box' + (name ? ' · ' + name : '')));
    head.appendChild(el('h1', '', show(game.title || '中文输入框')));
    if (data.prompt) {
      var prompt = el('div', 'ci-task');
      prompt.appendChild(el('strong', '', '要求 Task'));
      prompt.appendChild(el('p', '', show(data.prompt)));
      head.appendChild(prompt);
    }
    var rules = el('ul', 'ci-rules');
    [
      '打拼音（ü 打 v），按空格或数字选字。不打拼音时按 , . ? ! 就是中文标点。',
      data.minChars ? '至少写 ' + data.minChars + ' 个字。' : '',
      '写完点「交给老师」。交了以后还可以改，改完再交一次，老师看到的是最后一版。'
    ].filter(Boolean).forEach(function (line) { rules.appendChild(el('li', '', line)); });
    head.appendChild(rules);
    return head;
  }

  function api(path, body) {
    return fetch('/play/' + encodeURIComponent(game.shareId) + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (json) {
        if (!res.ok) throw new Error(json.error || '出错了，请再试一次。 Something went wrong — try again.');
        return json;
      });
    });
  }

  function draftKey(name) { return 'chinese-input:play:' + game.shareId + ':' + name.toLowerCase(); }

  function nameForm() {
    app.replaceChildren(header());
    var form = el('form', 'ci-name-form');
    var label = el('label', '', '你的名字 Your name');
    var input = el('input', 'ci-input ci-name-input');
    input.required = true;
    input.maxLength = 80;
    input.autocomplete = 'name';
    try { input.value = localStorage.getItem('chinese-input:name') || ''; } catch (error) { /* ignore */ }
    label.appendChild(input);
    var button = el('button', 'ci-btn ci-btn-primary', '开始写 · Start');
    button.type = 'submit';
    var note = el('p', 'ci-note');
    form.append(label, button, note);
    app.appendChild(form);
    input.focus();
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var name = input.value.normalize('NFKC').trim().replace(/\s+/g, ' ');
      if (!name) return;
      button.disabled = true;
      note.textContent = '请稍等…… One moment…';
      api('/attempt', { studentName: name }).then(function (res) {
        try { localStorage.setItem('chinese-input:name', name); } catch (error) { /* ignore */ }
        write(res.studentName || name, res.submission);
      }).catch(function (error) {
        button.disabled = false;
        note.textContent = error.message;
        note.className = 'ci-note is-error';
      });
    });
  }

  function write(name, submission) {
    app.replaceChildren(header(name));
    var box = el('section', 'ci-panel');
    app.appendChild(box);
    var status = el('p', 'ci-submit-status');
    status.setAttribute('role', 'status');
    var draft = null;
    try { draft = localStorage.getItem(draftKey(name)); } catch (error) { /* ignore */ }
    var holder = el('div');
    box.appendChild(holder);
    var editor = Editor.mount(holder, {
      text: draft != null ? draft : (submission ? submission.text : ''),
      storageKey: draftKey(name),
      words: data.words,
      minChars: data.minChars,
      webKeyboard: data.webKeyboard,
      display: show,
      fileName: game.title || '中文',
      onChange: function () { paintStatus(); }
    });

    var row = el('div', 'ci-submit-row');
    var send = el('button', 'ci-btn ci-btn-primary ci-btn-big', '📤 交给老师 Hand in');
    send.type = 'button';
    var change = el('button', 'ci-btn ci-btn-small', '换名字 Not you?');
    change.type = 'button';
    change.addEventListener('click', nameForm);
    row.append(send, status, change);
    box.appendChild(row);

    var last = submission;
    function paintStatus() {
      if (!last) { status.textContent = ''; status.className = 'ci-submit-status'; return; }
      var time = new Date(last.submittedAt).toLocaleString();
      var same = editor && editor.value().trim() === String(last.text || '').trim();
      status.textContent = same
        ? '✓ 已交给老师（' + time + '）。还可以改，改完再交一次。 Handed in — you can still edit and hand in again.'
        : '✏️ 你改了内容，还没交。 You have changes that are not handed in yet.';
      status.className = 'ci-submit-status ' + (same ? 'is-done' : 'is-changed');
      send.textContent = '📤 再交一次 Hand in again';
    }

    send.addEventListener('click', function () {
      var text = editor.text();
      var chars = Core.countHan(text);
      if (!text.trim()) { status.textContent = '先写一点再交。 Write something first.'; status.className = 'ci-submit-status is-error'; return; }
      if (data.minChars && chars < data.minChars) {
        status.textContent = '至少要写 ' + data.minChars + ' 个字，现在是 ' + chars + ' 个。 Write at least ' + data.minChars + ' characters.';
        status.className = 'ci-submit-status is-error';
        return;
      }
      send.disabled = true;
      status.textContent = '正在交…… Handing in…';
      status.className = 'ci-submit-status';
      api('/submit', { studentName: name, work: { text: text, webKeyboard: editor.webKeyboard(), shownWords: data.words.map(show) } }).then(function (res) {
        last = res.submission;
        paintStatus();
      }).catch(function (error) {
        status.textContent = error.message;
        status.className = 'ci-submit-status is-error';
      }).then(function () { send.disabled = false; });
    });

    paintStatus();
    editor.focus();
  }

  var ready = game.zhScript && Zh ? Zh.load().catch(function () {}) : Promise.resolve();
  ready.then(nameForm);
})();
