/*
 * 中文打字练习 — the typing screen. Used by the teacher's preview and by the
 * student link (/play/:id).
 *
 *   ChineseTypingUI.mount(container, {
 *     data,          sanitized payload (typing-core.js)
 *     zhScript,      's' | 't' | null — show and type in 简 or 繁
 *     label,         small heading line (e.g. 练习版)
 *     studentName,   shown on the score card (exam)
 *     saved,         { typed, pos, elapsed, hints, order } to resume an exam
 *     onProgress(state), onFinish(work) → Promise<result> (optional)
 *   })
 */
(function () {
  'use strict';

  var Core = window.ChineseTyping;
  var Ime = window.TypingIme;
  var KEYBOARD_PREF = 'chinese-typing:web-keyboard';

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function shuffled(list) {
    var copy = list.slice();
    for (var i = copy.length - 1; i > 0; i -= 1) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = copy[i]; copy[i] = copy[j]; copy[j] = tmp;
    }
    return copy;
  }

  function readPref() {
    try { return localStorage.getItem(KEYBOARD_PREF); } catch (error) { return null; }
  }

  function writePref(value) {
    try { localStorage.setItem(KEYBOARD_PREF, value ? '1' : '0'); } catch (error) { /* private window */ }
  }

  function mount(container, options) {
    var data = options.data;
    var Zh = window.ChenZhScript;
    var trad = options.zhScript === 't';
    var simp = options.zhScript === 's';
    function show(text) {
      if (!Zh || !Zh.hasTable || !Zh.hasTable()) return text;
      return trad ? Zh.toTraditional(text) : simp ? Zh.toSimplified(text) : text;
    }

    var units = Core.units(data);
    var saved = options.saved || {};
    var order = Array.isArray(saved.order) && saved.order.length === units.length ? saved.order : units.map(function (_u, i) { return i; });
    if (!saved.order && data.shuffle) order = shuffled(order);
    // The typing path: every character to type, in the order students see them.
    var seq = [];
    order.forEach(function (unitIndex) {
      var k = 0;
      units[unitIndex].chars.forEach(function (c, charIndex) {
        if (c.type) seq.push({ unit: unitIndex, k: k++, charIndex: charIndex, ch: c.ch });
      });
    });
    var typed = Array.isArray(saved.typed) && saved.typed.length === seq.length ? saved.typed.slice() : seq.map(function () { return ''; });
    var pos = Math.min(Number(saved.pos) || 0, seq.length);
    var elapsed = Number(saved.elapsed) || 0;
    var hints = Number(saved.hints) || 0;
    var startedAt = 0;
    var timerId = 0;
    var finished = false;
    var pinyinOn = data.pinyin === 'show';
    var latinTyped = 0;
    var sawComposition = false;
    var usedWebKeyboard = Boolean(saved.webKeyboard);
    var pref = readPref();
    var keyboardOn = pref === null ? Boolean(data.webKeyboard) : pref === '1';
    var ime = null;

    container.replaceChildren();
    container.classList.add('ct-player');
    container.setAttribute('data-no-convert', '');

    // ----- top bar: pinyin button, keyboard switch, timer -----
    var bar = el('div', 'ct-bar');
    var left = el('div', 'ct-bar-left');
    var hintBtn = null;
    if (data.pinyin === 'hint') {
      hintBtn = el('button', 'ct-chip');
      hintBtn.type = 'button';
      left.appendChild(hintBtn);
    }
    var kbBtn = el('button', 'ct-chip');
    kbBtn.type = 'button';
    left.appendChild(kbBtn);
    var timer = el('div', 'ct-timer', '00:00');
    timer.setAttribute('aria-label', '用时 Time');
    var fsBtn = el('button', 'ct-chip ct-fs-btn');
    fsBtn.type = 'button';
    var reFsBtn = el('button', 'ct-chip ct-fs-btn', '⛶ 全屏');
    reFsBtn.type = 'button';
    reFsBtn.title = 'Full screen';
    reFsBtn.hidden = true;
    if (options.studentName) left.insertBefore(el('span', 'ct-who', '👤 ' + options.studentName), left.firstChild);
    bar.append(left, timer, reFsBtn, fsBtn);
    if (options.label) bar.insertBefore(el('span', 'ct-label', options.label), timer);

    // ----- the text -----
    var card = el('div', 'ct-text' + (data.mode === 'words' ? ' is-words' : ''));
    card.lang = trad ? 'zh-Hant' : 'zh-Hans';
    var spans = [];
    var seqAt = Object.create(null);
    seq.forEach(function (item, index) { seqAt[item.unit + ':' + item.charIndex] = index; });
    order.forEach(function (unitIndex) {
      var unitNode = el('span', 'ct-unit');
      units[unitIndex].chars.forEach(function (c, charIndex) {
        if (c.ch === '\n') { unitNode.appendChild(el('br')); return; }
        var span = el('span', 'ct-ch' + (c.type ? '' : ' is-skip'));
        if (c.py) {
          var ruby = el('ruby');
          ruby.appendChild(document.createTextNode(show(c.ch)));
          ruby.appendChild(el('rt', '', c.py));
          span.appendChild(ruby);
        } else {
          span.textContent = c.ch === ' ' ? ' ' : show(c.ch);
        }
        var index = seqAt[unitIndex + ':' + charIndex];
        if (index !== undefined) spans[index] = span;
        // Closing punctuation never starts a line: keep it with the character before.
        var before = unitNode.lastChild;
        if (/[，。、；：？！”’）》〉」』…,.;:?!)]/.test(c.ch) && before && before.classList && before.classList.contains('ct-ch')) {
          var keep = el('span', 'ct-keep');
          unitNode.replaceChild(keep, before);
          keep.append(before, span);
        } else if (/[，。、；：？！”’）》〉」』…,.;:?!)]/.test(c.ch) && before && before.classList && before.classList.contains('ct-keep')) {
          before.appendChild(span);
        } else {
          unitNode.appendChild(span);
        }
      });
      card.appendChild(unitNode);
    });

    // ----- typing box + web keyboard panel -----
    var inputWrap = el('div', 'ct-input-wrap');
    var input = el('input', 'ct-input');
    input.type = 'text';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('aria-label', '在这里打字 Type here');
    input.placeholder = '在这里打字 · Type here';
    var imePanel = el('div', 'ct-ime');
    imePanel.hidden = true;
    inputWrap.append(input, imePanel);

    var note = el('div', 'ct-note');
    note.setAttribute('role', 'status');
    var result = el('div', 'ct-result');
    result.hidden = true;

    // ----- start screen: one click, then the focused full-screen layout -----
    var gate = el('div', 'ct-gate');
    var resuming = pos > 0 || elapsed > 0;
    gate.appendChild(el('p', 'ct-gate-title', resuming ? '继续打字 · Continue' : '准备好了吗？ Ready?'));
    gate.appendChild(el('p', 'ct-gate-info', '共 ' + seq.length + ' 个字' + (resuming ? '，已经打了 ' + pos + ' 个' : '') + '。点开始后会进入全屏，计时从打第一个字开始。'));
    var startBtn = el('button', 'ct-btn ct-btn-primary ct-gate-btn', resuming ? '▶ 继续 · Continue' : '▶ 开始打字 · Start');
    startBtn.type = 'button';
    gate.appendChild(startBtn);
    gate.appendChild(el('p', 'ct-gate-info', '点右上角「退出全屏」可以回到普通页面。 Use “Exit full screen” at the top right to leave.'));
    var started = false;

    container.append(gate, bar, card, inputWrap, note, result);
    [bar, card, inputWrap].forEach(function (node) { node.hidden = true; });

    function fullscreenEl() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
    var canFullscreen = Boolean(container.requestFullscreen || container.webkitRequestFullscreen);
    function askFullscreen() {
      var ask = container.requestFullscreen || container.webkitRequestFullscreen;
      if (!ask || fullscreenEl()) return;
      try { var p = ask.call(container); if (p && p.then) p.then(paintFsButtons, function () {}); } catch (error) { /* iPhone: keep the focus layout */ }
    }
    function paintFsButtons() {
      var on = container.classList.contains('is-focus');
      fsBtn.textContent = on ? '✕ 退出全屏' : '⛶ 全屏';
      fsBtn.title = on ? 'Exit full screen' : 'Full screen';
      // Esc ends the browser's full screen but keeps this layout; offer a way back.
      reFsBtn.hidden = !(on && canFullscreen && !fullscreenEl());
    }
    function setFocusMode(on) {
      container.classList.toggle('is-focus', on);
      document.documentElement.classList.toggle('ct-locked', on);
      paintFsButtons();
      if (on) {
        askFullscreen();
        requestAnimationFrame(function () { keepCurrentInView(true); });
      } else if (fullscreenEl() === container) {
        var leave = document.exitFullscreen || document.webkitExitFullscreen;
        if (leave) { try { var q = leave.call(document); if (q && q.catch) q.catch(function () {}); } catch (error) { /* ignore */ } }
      }
      if (!finished) input.focus();
    }
    function onFullscreenChange() {
      paintFsButtons();
      if (!finished && container.classList.contains('is-focus')) input.focus();
    }
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    fsBtn.addEventListener('click', function () { setFocusMode(!container.classList.contains('is-focus')); });
    reFsBtn.addEventListener('click', function () { askFullscreen(); input.focus(); });

    function begin() {
      if (started) return;
      started = true;
      gate.hidden = true;
      [bar, card, inputWrap].forEach(function (node) { node.hidden = false; });
      setFocusMode(true);
      paintChars();
      input.focus();
    }
    startBtn.addEventListener('click', begin);

    function setNote(text, kind) {
      note.textContent = text || '';
      note.className = 'ct-note' + (kind ? ' is-' + kind : '');
    }

    function paintPinyin() {
      card.classList.toggle('show-py', pinyinOn);
      if (hintBtn) {
        hintBtn.innerHTML = '';
        hintBtn.append(el('span', '', pinyinOn ? '🙈 隐藏拼音' : '💡 显示拼音'), el('kbd', '', 'Ctrl+I'));
        hintBtn.classList.toggle('is-on', pinyinOn);
      }
    }

    function togglePinyin() {
      if (!hintBtn || finished) return;
      pinyinOn = !pinyinOn;
      if (pinyinOn) hints += 1;
      paintPinyin();
      progress();
      input.focus();
    }

    function paintKeyboard() {
      kbBtn.innerHTML = '';
      kbBtn.append(el('span', '', '⌨️ 网页拼音键盘：' + (keyboardOn ? '开' : '关')));
      kbBtn.classList.toggle('is-on', keyboardOn);
      kbBtn.title = keyboardOn ? '用网页里的拼音键盘打字（不需要装中文输入法）' : '用电脑自己的中文输入法';
    }

    function setKeyboard(on) {
      keyboardOn = on;
      writePref(on);
      paintKeyboard();
      if (on && !ime) {
        setNote('正在载入网页拼音键盘…… Loading the pinyin keyboard…');
        Ime.load().then(function (engine) {
          if (!ime) ime = Ime.attach(input, { engine: engine, panel: imePanel, isOn: function () { return keyboardOn && !finished; }, commit: function (text) { commitText(text, true); }, display: show });
          setNote(keyboardOn ? '打拼音（ü 打 v），按空格或数字选字。 Type pinyin (v for ü), then Space or a number to pick.' : '');
        }).catch(function () {
          keyboardOn = false;
          paintKeyboard();
          setNote('网页拼音键盘载入失败，请刷新再试。 The pinyin keyboard did not load. Refresh and try again.', 'error');
        });
      } else if (on) {
        setNote('打拼音（ü 打 v），按空格或数字选字。 Type pinyin (v for ü), then Space or a number to pick.');
      } else {
        if (ime) ime.clear();
        setNote('');
      }
      input.focus();
    }

    function paintChars() {
      spans.forEach(function (span, index) {
        var mark = typed[index];
        span.classList.toggle('is-current', index === pos && !finished);
        span.classList.toggle('is-right', Boolean(mark) && Core.same(mark, seq[index].ch));
        span.classList.toggle('is-wrong', Boolean(mark) && !Core.same(mark, seq[index].ch));
        if (mark && !Core.same(mark, seq[index].ch)) span.setAttribute('data-typed', mark);
        else span.removeAttribute('data-typed');
      });
      keepCurrentInView(false);
    }

    // Scroll only the text box (never the page) so the typing box stays put.
    // The current character sits about a third of the way down.
    function keepCurrentInView(force) {
      var current = spans[pos];
      if (!current || card.hidden) return;
      var box = card.getBoundingClientRect();
      var rect = current.getBoundingClientRect();
      var offset = rect.top - box.top;
      if (!force && offset >= 0 && rect.bottom <= box.top + box.height * 0.72) return;
      var top = Math.max(0, card.scrollTop + offset - box.height / 3);
      if (card.scrollTo) card.scrollTo({ top: top, behavior: force ? 'auto' : 'smooth' });
      else card.scrollTop = top;
    }

    function seconds() {
      return elapsed + (startedAt ? (Date.now() - startedAt) / 1000 : 0);
    }

    function tick() { timer.textContent = Core.formatTime(seconds()); }

    function start() {
      if (startedAt || finished) return;
      startedAt = Date.now();
      timerId = setInterval(tick, 250);
    }

    function progress() {
      if (options.onProgress) options.onProgress({ typed: typed, pos: pos, elapsed: seconds(), hints: hints, order: order, webKeyboard: usedWebKeyboard });
    }

    function commitText(text, fromWebKeyboard) {
      Array.from(text).forEach(function (ch) {
        if (finished) return;
        if (/[A-Za-z0-9\s]/.test(ch)) { latinTyped += 1; return; }
        var wanted = Core.isHan(ch) || (data.punct && Core.isPunct(ch));
        if (!wanted) return;
        start();
        if (fromWebKeyboard) usedWebKeyboard = true;
        typed[pos] = ch;
        pos += 1;
      });
      if (latinTyped >= 3 && !sawComposition && !keyboardOn && !finished) {
        setNote('好像没有用中文输入法。可以点上面的「⌨️ 网页拼音键盘」来打中文。 No Chinese keyboard? Turn on the web pinyin keyboard above.', 'warn');
      }
      paintChars();
      progress();
      if (pos >= seq.length) finish();
    }

    function readInput() {
      var value = input.value;
      input.value = '';
      if (value) commitText(value);
    }

    input.addEventListener('compositionstart', function () { sawComposition = true; start(); });
    input.addEventListener('compositionend', function () { setTimeout(readInput, 0); });
    input.addEventListener('input', function (event) {
      if (event.isComposing) return;
      readInput();
    });
    input.addEventListener('keydown', function (event) {
      if ((event.ctrlKey || event.metaKey) && (event.key === 'i' || event.key === 'I')) { event.preventDefault(); togglePinyin(); return; }
      if (keyboardOn && /^[a-zA-Z]$/.test(event.key)) start();
    });
    input.addEventListener('paste', function (event) { event.preventDefault(); setNote('不能粘贴，请自己打字。 Pasting is turned off — type it yourself.', 'warn'); });
    input.addEventListener('drop', function (event) { event.preventDefault(); });
    function pageKey(event) {
      if ((event.ctrlKey || event.metaKey) && (event.key === 'i' || event.key === 'I') && document.activeElement !== input) { event.preventDefault(); togglePinyin(); }
    }
    document.addEventListener('keydown', pageKey);
    card.addEventListener('click', function () { input.focus(); });
    if (hintBtn) hintBtn.addEventListener('click', togglePinyin);
    kbBtn.addEventListener('click', function () { setKeyboard(!keyboardOn); });

    function work() {
      // One string per unit in the teacher's order, one character per character to type.
      var perUnit = units.map(function (unit) { return unit.chars.filter(function (c) { return c.type; }).map(function () { return ''; }); });
      seq.forEach(function (item, index) { perUnit[item.unit][item.k] = typed[index] || '　'; });
      return { typed: perUnit.map(function (list) { return list.join(''); }), seconds: Math.round(seconds()), hints: hints, webKeyboard: usedWebKeyboard };
    }

    function finish() {
      if (finished) return;
      finished = true;
      elapsed = seconds();
      startedAt = 0;
      clearInterval(timerId);
      tick();
      input.disabled = true;
      if (ime) ime.clear();
      paintChars();
      setFocusMode(false);
      var answer = work();
      if (options.onFinish) {
        setNote('正在交卷…… Handing in…');
        options.onFinish(answer).then(function (res) { setNote(''); showResult(res); })
          .catch(function (error) { setNote((error && error.message) || '交卷失败，请再试一次。', 'error'); showRetry(answer); });
      } else {
        setNote('');
        showResult(Core.grade(data, answer));
      }
    }

    function showRetry(answer) {
      var retry = el('button', 'ct-btn ct-btn-primary', '再交一次 · Try again');
      retry.type = 'button';
      retry.addEventListener('click', function () {
        retry.remove();
        setNote('正在交卷…… Handing in…');
        options.onFinish(answer).then(function (res) { setNote(''); showResult(res); })
          .catch(function (error) { setNote((error && error.message) || '交卷失败。', 'error'); showRetry(answer); });
      });
      note.appendChild(retry);
    }

    function showResult(res) {
      inputWrap.hidden = true;
      fsBtn.hidden = true;
      reFsBtn.hidden = true;
      result.hidden = false;
      result.replaceChildren(scoreCard(res, { title: options.title, studentName: options.studentName, label: options.label, show: show, nameInput: !options.studentName }));
      if (options.again) {
        var again = el('button', 'ct-btn ct-btn-primary', '🔁 再练一次 · Practise again');
        again.type = 'button';
        again.addEventListener('click', options.again);
        result.appendChild(again);
      }
      result.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    paintPinyin();
    paintKeyboard();
    paintFsButtons();
    paintChars();
    tick();
    if (keyboardOn) setKeyboard(true);
    if (pos >= seq.length && seq.length) {
      started = true;
      gate.hidden = true;
      [bar, card].forEach(function (node) { node.hidden = false; });
      finish();
    }

    return {
      focus: function () { if (started) input.focus(); else startBtn.focus(); },
      destroy: function () {
        clearInterval(timerId);
        finished = true;
        if (container.classList.contains('is-focus')) setFocusMode(false);
        document.removeEventListener('keydown', pageKey);
        document.removeEventListener('fullscreenchange', onFullscreenChange);
        document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
        container.classList.remove('is-focus');
        container.replaceChildren();
      }
    };
  }

  // The score card students screenshot (practice) or see after handing in (exam).
  function scoreCard(res, options) {
    var show = options.show || function (text) { return text; };
    var cardNode = el('div', 'ct-score');
    var head = el('div', 'ct-score-head');
    head.appendChild(el('strong', '', options.title || '中文打字练习'));
    if (options.label) head.appendChild(el('span', 'ct-label', options.label));
    cardNode.appendChild(head);
    if (options.studentName) {
      cardNode.appendChild(el('p', 'ct-score-name', '👤 ' + options.studentName));
    } else if (options.nameInput) {
      var nameLabel = el('label', 'ct-score-name');
      nameLabel.append(document.createTextNode('👤 '));
      var nameField = el('input', 'ct-name-input');
      nameField.placeholder = '写名字再截图 · Name';
      nameField.maxLength = 40;
      nameLabel.appendChild(nameField);
      cardNode.appendChild(nameLabel);
    }
    var stats = el('div', 'ct-stats');
    [
      ['正确率 Accuracy', res.accuracy + '%', 'is-big'],
      ['用时 Time', Core.formatTime(res.seconds)],
      ['打对 Correct', res.correct + ' / ' + res.total],
      ['速度 Speed', res.speed + ' 字/分钟'],
      ['看拼音 Pinyin hints', res.hints + ' 次']
    ].forEach(function (row) {
      var box = el('div', 'ct-stat' + (row[2] ? ' ' + row[2] : ''));
      box.append(el('span', '', row[0]), el('b', '', row[1]));
      stats.appendChild(box);
    });
    cardNode.appendChild(stats);
    if (res.wrong && res.wrong.length) {
      cardNode.appendChild(el('p', 'ct-score-sub', '打错的字 Characters to practise'));
      var list = el('div', 'ct-wrong-list');
      res.wrong.slice(0, 60).forEach(function (item) {
        var chip = el('span', 'ct-wrong');
        chip.append(el('b', '', show(item.ch)), el('small', '', item.typed && item.typed !== '　' ? '打成 ' + item.typed : '没打'));
        list.appendChild(chip);
      });
      cardNode.appendChild(list);
    } else {
      cardNode.appendChild(el('p', 'ct-score-sub is-perfect', '🎉 全部打对了！ All correct!'));
    }
    var foot = el('p', 'ct-score-foot', (res.submittedAt ? new Date(res.submittedAt) : new Date()).toLocaleString() + (res.webKeyboard ? ' · 用了网页拼音键盘' : ''));
    cardNode.appendChild(foot);
    return cardNode;
  }

  window.ChineseTypingUI = { mount: mount, scoreCard: scoreCard };
})();
