/*
 * 中文打字练习 · student link (/play/:id).
 *   练习版 (chinese-typing): practise as often as you like; nothing is stored.
 *   考试版 (chinese-typing-exam): write your name, one try, the score goes to the teacher.
 */
(function () {
  'use strict';

  var Core = window.ChineseTyping;
  var UI = window.ChineseTypingUI;
  var game = window.__SHARED_GAME__;
  var exam = game.gameType === 'chinese-typing-exam';
  var app = document.getElementById('ctApp');
  var data = game.data;
  var label = exam ? '考试版 · Test' : '练习版 · Practice';

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function header() {
    var head = el('header', 'ct-play-head');
    head.appendChild(el('p', 'ct-eyebrow', '⌨️ 中文打字练习 · ' + label));
    head.appendChild(el('h1', '', game.title || '中文打字练习'));
    var rules = el('ul', 'ct-rules');
    [
      '看着上面的字，在下面的框里打字。打完一个字，会自动跳到下一个。',
      '打错了不能改，继续往下打。最后看正确率和用时。',
      data.punct ? '标点符号也要打。' : '不用打标点符号。',
      exam ? '只能交一次，打完会自动交给老师。' : '打完可以截图发给老师，也可以再练一次。'
    ].forEach(function (line) { rules.appendChild(el('li', '', line)); });
    head.appendChild(rules);
    return head;
  }

  function api(path, body) {
    return fetch('/play/' + encodeURIComponent(game.shareId) + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (json) {
        if (!res.ok && !(res.status === 409 && json.submission)) throw new Error(json.error || '出错了，请再试一次。');
        return json;
      });
    });
  }

  function practice() {
    app.replaceChildren(header());
    var box = el('section', 'ct-stage');
    app.appendChild(box);
    var player = UI.mount(box, {
      data: data, zhScript: game.zhScript, title: game.title, label: label,
      again: function () { player.destroy(); practice(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    });
    player.focus();
  }

  function draftKey(name) { return 'chinese-typing:exam:' + game.shareId + ':' + name; }
  function readDraft(name) { try { return JSON.parse(localStorage.getItem(draftKey(name))); } catch (error) { return null; } }
  function writeDraft(name, state) { try { localStorage.setItem(draftKey(name), JSON.stringify(state)); } catch (error) { /* private window */ } }

  function showSubmitted(name, submission, message) {
    app.replaceChildren(header());
    if (message) app.appendChild(el('p', 'ct-note is-warn', message));
    var box = el('section', 'ct-stage');
    box.appendChild(UI.scoreCard(submission, { title: game.title, studentName: name, label: label }));
    box.appendChild(el('p', 'ct-hint', '成绩已经交给老师了。 Your score has been sent to your teacher.'));
    app.appendChild(box);
  }

  function nameForm() {
    app.replaceChildren(header());
    var form = el('form', 'ct-name-form');
    var labelNode = el('label', '', '你的名字 Your name');
    var input = el('input', 'ct-name-input');
    input.required = true;
    input.maxLength = 80;
    input.autocomplete = 'name';
    try { input.value = localStorage.getItem('chinese-typing:name') || ''; } catch (error) { /* ignore */ }
    labelNode.appendChild(input);
    var button = el('button', 'ct-btn ct-btn-primary', '开始 · Start');
    button.type = 'submit';
    var status = el('p', 'ct-note');
    form.append(labelNode, button, status);
    app.appendChild(form);
    input.focus();
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var name = input.value.normalize('NFKC').trim().replace(/\s+/g, ' ');
      if (!name) return;
      button.disabled = true;
      status.textContent = '请稍等…… One moment…';
      api('/attempt', { studentName: name }).then(function (res) {
        try { localStorage.setItem('chinese-typing:name', name); } catch (error) { /* ignore */ }
        if (res.submission) showSubmitted(res.studentName || name, res.submission, '这个名字已经交过了。 This name has already handed in.');
        else startExam(res.studentName || name);
      }).catch(function (error) {
        button.disabled = false;
        status.textContent = error.message;
        status.className = 'ct-note is-error';
      });
    });
  }

  function startExam(name) {
    app.replaceChildren(header());
    var who = el('p', 'ct-who', '👤 ' + name);
    app.appendChild(who);
    var box = el('section', 'ct-stage');
    app.appendChild(box);
    var player = UI.mount(box, {
      data: data, zhScript: game.zhScript, title: game.title, label: label, studentName: name,
      saved: readDraft(name),
      onProgress: function (state) { writeDraft(name, state); },
      onFinish: function (work) {
        return api('/submit', { studentName: name, work: work }).then(function (res) { return res.submission; });
      }
    });
    player.focus();
  }

  var ready = game.zhScript && window.ChenZhScript ? window.ChenZhScript.load().catch(function () {}) : Promise.resolve();
  ready.then(function () {
    if (!Core.typeCount(data)) { app.textContent = '这个链接里没有要打的字。'; return; }
    if (exam) nameForm(); else practice();
  });
})();
