(() => {
  const element = id => document.getElementById(id);
  // zh-Hant too: the 繁 site sends <html lang="zh-Hant">.
  const copy = (zh, en) => /^zh/i.test(document.documentElement.lang) ? zh : en;
  const mode = element('mode');
  const words = element('words');
  const custom = element('custom');
  const board = element('board');
  const answer = element('answer');
  const again = element('again');
  const applause = element('applause');
  const confetti = element('confetti');
  const vocabularyDefault = words.value;
  let vocabulary = vocabularyDefault;
  let customPairs = '一只 | 小猫\n打开 | 书包';
  let editingCustom = false;
  let roundPairs = [];
  let remaining = [];
  let selected;
  let busy = false;
  let round = 0; // bumped when a round starts or ends, so a running animation can tell it is stale
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const sharedNode = element('shared-game');
  const shared = sharedNode ? JSON.parse(sharedNode.textContent) : null;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  // 简 / 繁 for the cards. Whole words are converted before they are split, so
  // 头发 gives 頭 + 髮 (发 alone would be 發).
  const zhContent = window.ChenZhContent ? window.ChenZhContent.create({
    mount: '#zh-script-slot',
    label: copy('卡片用字', 'Card characters'),
    onChange: () => {
      if (element('play').hidden) { updatePreview(); return; }
      roundPairs = updatePreview();
      startRound();
    }
  }) : null;
  if (zhContent) zhContent.region(board).ready().then(() => updatePreview(), () => {});
  const T = value => zhContent ? zhContent.text(value) : value;

  function preparePairs() {
    const pairs = [];
    const skipped = [];
    words.value.split(/\r?\n/).forEach((line, index) => {
      if (!line.trim()) return;
      const [typed, py, en] = line.split(/[|\t]/).map(value => value.trim().normalize('NFC'));
      const zh = typed && T(typed);
      if (editingCustom && zh && py) {
        pairs.push([zh, T(py), zh + ' ' + T(py)]);
      } else if (!editingCustom && mode.value === 'word' && /^\p{Script=Han}{2}$/u.test(zh)) {
        pairs.push([...zh, zh]);
      } else if (mode.value !== 'word' && zh && (mode.value === 'py' ? py : en)) {
        const translation = mode.value === 'py' ? py : en;
        pairs.push([zh, translation, zh + ' · ' + translation]);
      } else {
        skipped.push(index + 1);
      }
    });
    return { pairs: pairs.slice(0, Number(element('limit').value)), skipped };
  }

  function updatePreview() {
    element('custom-label').hidden = mode.value !== 'word';
    element('mix-sides-label').hidden = mode.value === 'word' || !element('scatter').checked;
    const useCustom = mode.value === 'word' && custom.checked;
    if (useCustom !== editingCustom) {
      if (editingCustom) customPairs = words.value;
      else vocabulary = words.value;
      words.value = useCustom ? customPairs : vocabulary;
      editingCustom = useCustom;
    }
    element('format').textContent = editingCustom
      ? copy('每行填「左卡 | 右卡」，例如「一只 | 小猫」。', 'Enter left card | right card on each line.')
      : copy('每行填「中文 | 拼音 | 英文」，用 Tab 或 | 分列。组词模式只取双字词。', 'Enter Chinese | Pinyin | English on each line. Use Tab or |. Build-a-word uses two-character words.');
    const { pairs, skipped } = preparePairs();
    const messages = [copy(`本局 ${pairs.length} 对。`, `${pairs.length} pairs this round.`)];
    if (skipped.length) {
      const lines = skipped.join(', ');
      messages.push(copy(`第 ${lines} 行不符合当前模式，已跳过。`, `Skipped lines ${lines} because they do not fit this mode.`));
    }
    if (mode.value === 'word') {
      const cards = pairs.flatMap(([left, right]) => [left, right]);
      const repeats = [...new Set(cards.filter((card, index) => cards.indexOf(card) !== index))];
      if (repeats.length) {
        messages.push(copy(`有重复卡面（${repeats.join('、')}），请核对组词搭配。`, `Repeated cards (${repeats.join(', ')}). Check the intended combinations.`));
      }
    }
    element('preview').textContent = messages.join(' ');
    return pairs;
  }

  function shuffle(items) {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }

  function updateProgress() {
    const count = roundPairs.length - remaining.length;
    element('progress').textContent = copy(`已配 ${count} / ${roundPairs.length} 对`, `${count} / ${roundPairs.length} matched`);
  }

  // The Chinese side of a pair, read aloud when the pair is matched.
  function spoken(pair) {
    return mode.value === 'word' ? pair[0] + pair[1] : pair[0];
  }

  function speak(text) {
    if (!element('speak').checked || !('speechSynthesis' in window) || !/\p{Script=Han}/u.test(text)) return;
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = speechSynthesis.getVoices();
    const voice = voices.find(v => /^zh[-_](CN|Hans)/i.test(v.lang)) || voices.find(v => /^(zh|cmn)/i.test(v.lang));
    utterance.lang = voice ? voice.lang : 'zh-CN';
    if (voice) utterance.voice = voice;
    utterance.rate = 0.85;
    speechSynthesis.speak(utterance);
  }
  if ('speechSynthesis' in window) speechSynthesis.getVoices(); // Chrome loads the list on first ask

  // 🔊 / 🔇 on the game screen; it is the same setting as the checkbox in setup.
  const sound = element('sound');
  function paintSound() {
    const on = element('speak').checked;
    sound.setAttribute('aria-pressed', String(on));
    sound.textContent = on ? copy('🔊 读词：开', '🔊 Read aloud: on') : copy('🔇 读词：关', '🔇 Read aloud: off');
  }
  sound.hidden = !('speechSynthesis' in window);
  sound.addEventListener('click', () => {
    element('speak').checked = !element('speak').checked;
    if (!element('speak').checked) speechSynthesis.cancel();
    paintSound();
  });
  element('speak').addEventListener('change', paintSound);
  paintSound();

  // Copies of the two cards fly to the middle of the board, side by side in word
  // order, hold for a moment while the word is read, then shrink away.
  async function flyAway(cards, onLand) {
    const token = round;
    if (reduceMotion.matches || !Element.prototype.animate) {
      onLand();
      await wait(700);
      return token === round;
    }
    const area = board.getBoundingClientRect();
    // Tilted cards report a larger bounding box; use their real size around the same centre.
    const rects = cards.map(card => {
      const box = card.getBoundingClientRect();
      const width = card.offsetWidth;
      const height = card.offsetHeight;
      return { left: box.left + box.width / 2 - width / 2, top: box.top + box.height / 2 - height / 2, width, height };
    });
    const tilts = cards.map(card => card.style.getPropertyValue('--tilt') || '0deg');
    const scale = 1.15;
    const gap = 12;
    const total = (rects[0].width + rects[1].width) * scale + gap;
    const middleY = Math.min(Math.max(area.top + area.height / 2, 90), window.innerHeight - 90);
    let x = area.left + area.width / 2 - total / 2;
    const flights = cards.map((card, i) => {
      const r = rects[i];
      const copy = document.createElement('div');
      copy.className = 'wm-card wm-fly';
      copy.setAttribute('aria-hidden', 'true');
      copy.lang = card.lang;
      copy.textContent = card.textContent;
      copy.style.fontSize = getComputedStyle(card).fontSize;
      Object.assign(copy.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
      element('play').append(copy);
      const tx = x + r.width * scale / 2 - (r.left + r.width / 2);
      const ty = middleY - (r.top + r.height / 2);
      x += r.width * scale + gap;
      card.classList.add('cleared');
      return { copy, at: `translate(${tx}px, ${ty}px)`, from: `rotate(${tilts[i]})` };
    });
    try {
      await Promise.all(flights.map(({ copy, at, from }) => copy.animate([
        { transform: from },
        { transform: `${at} scale(${scale * 1.1})`, offset: 0.7 },
        { transform: `${at} scale(${scale})` }
      ], { duration: 450, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)', fill: 'forwards' }).finished));
      if (token !== round) return false;
      onLand();
      await wait(380);
      if (token !== round) return false;
      await Promise.all(flights.map(({ copy, at }) => copy.animate([
        { transform: `${at} scale(${scale})`, opacity: 1 },
        { transform: `${at} scale(${scale * 0.5})`, opacity: 0 }
      ], { duration: 250, easing: 'ease-in', fill: 'forwards' }).finished));
      return token === round;
    } catch {
      return false;
    } finally {
      flights.forEach(({ copy }) => copy.remove());
    }
  }

  async function choose(card) {
    if (busy) return;
    if (!selected || selected === card) {
      selected = selected === card ? null : card;
      card.setAttribute('aria-pressed', String(Boolean(selected)));
      return;
    }

    const first = selected;
    const mixed = mode.value === 'word';
    const left = mixed || first.dataset.side === 'left' ? first : card;
    const right = left === first ? card : first;
    const index = remaining.findIndex(([a, b]) =>
      (mixed || left.dataset.side !== right.dataset.side) &&
      ((a === left.dataset.text && b === right.dataset.text) ||
        (mixed && b === left.dataset.text && a === right.dataset.text)));
    const matched = index >= 0;
    const [pair] = matched ? remaining.splice(index, 1) : [];
    const token = round;
    const moveFocus = [first, card].includes(document.activeElement);
    selected = null;
    busy = true;
    for (const button of [first, card]) button.setAttribute('aria-pressed', 'false');

    if (!matched) {
      for (const button of [first, card]) button.classList.add('incorrect');
      answer.textContent = copy('再试一次', 'Try again');
      await wait(450);
      for (const button of [first, card]) button.classList.remove('incorrect');
      if (token === round) busy = false;
      return;
    }

    answer.textContent = pair[2];
    updateProgress();
    for (const button of [first, card]) button.classList.add('correct');
    await wait(150);
    if (token !== round) return;
    // Word order: the card showing the pair's first part goes on the left.
    const ordered = left.dataset.text === pair[0] ? [left, right] : [right, left];
    const finished = await flyAway(ordered, () => speak(spoken(pair)));
    for (const button of [first, card]) {
      button.classList.remove('correct');
      button.classList.add('cleared');
      button.disabled = true;
    }
    if (!finished) return;
    busy = false;
    if (!remaining.length) {
      answer.textContent = copy('全部配对完成！', 'All pairs matched!');
      board.hidden = true;
      element('prompt').hidden = true;
      applause.hidden = false;
      confetti.hidden = false;
      for (let i = 0; i < 24; i++) {
        const piece = document.createElement('span');
        piece.style.setProperty('--left', (i + 0.5) * 100 / 24 + '%');
        piece.style.setProperty('--delay', (i % 5) * 80 + 'ms');
        piece.style.setProperty('--drift', (i % 2 ? 1 : -1) * (24 + i % 4 * 12) + 'px');
        confetti.append(piece);
      }
      again.hidden = false;
      again.focus();
    } else if (moveFocus) {
      board.querySelector('button:not(.cleared)').focus();
    }
  }

  // ===== Scattered cards =====
  // The desk is cut into more cells than there are cards; each card takes a
  // random cell, a random tilt and a random spot inside it. Cells never overlap,
  // so every card stays whole and easy to tap. DOM order follows the cells
  // (reading order), so Tab still moves left to right, top to bottom.
  const CELL_RATIO = 0.7;  // cell height / width
  const CARD_W = 0.8;      // card width / cell width
  const CARD_H = 0.46;     // card height / cell width
  const MAX_TILT = 9;      // degrees

  function textUnits(text) {
    return [...text].reduce((sum, char) => sum + (/\p{Script=Han}/u.test(char) ? 1 : char === ' ' ? 0.3 : 0.6), 0);
  }

  function scatterDesk(desk, availableHeight) {
    const cards = [...desk.children];
    const width = desk.clientWidth;
    if (!cards.length || !width) return;
    const cells = Math.ceil(cards.length * 1.5);
    const cols = Math.max(2, Math.min(Math.ceil(Math.sqrt(cells * 1.5)), Math.floor(width / 150) || 2));
    const rows = Math.ceil(cells / cols);
    const cell = Math.min(width / cols, availableHeight / (rows * CELL_RATIO), 260);
    const offsetX = (width - cell * cols) / 2;
    desk.style.height = Math.ceil(rows * cell * CELL_RATIO) + 'px';
    const spots = shuffle([...Array(rows * cols).keys()]).slice(0, cards.length).sort((a, b) => a - b);
    const w = cell * CARD_W;
    const h = cell * CARD_H;
    // One font size per kind of card (Chinese / pinyin / English): the size the longest one fits.
    const sizes = {};
    for (const card of cards) {
      const size = Math.max(12, Math.min(h * 0.56, w * 0.84 / Math.max(textUnits(card.dataset.text), 1)));
      sizes[card.lang] = Math.min(sizes[card.lang] || Infinity, size);
    }
    cards.forEach((card, i) => {
      const tilt = (Math.random() * 2 - 1) * MAX_TILT;
      const rad = Math.abs(tilt) * Math.PI / 180;
      const boxW = w * Math.cos(rad) + h * Math.sin(rad);
      const boxH = h * Math.cos(rad) + w * Math.sin(rad);
      const col = spots[i] % cols;
      const row = Math.floor(spots[i] / cols);
      const x = offsetX + col * cell + Math.random() * Math.max(0, cell - boxW) + (boxW - w) / 2;
      const y = row * cell * CELL_RATIO + Math.random() * Math.max(0, cell * CELL_RATIO - boxH) + (boxH - h) / 2;
      Object.assign(card.style, {
        left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px',
        fontSize: sizes[card.lang] + 'px'
      });
      card.style.setProperty('--tilt', tilt.toFixed(1) + 'deg');
    });
    // spots is sorted and the cards were already shuffled, so this order is reading order.
  }

  function layoutDesks() {
    const desks = [...board.querySelectorAll('.desk')];
    if (!desks.length || element('play').hidden) return;
    const top = board.getBoundingClientRect().top;
    const room = Math.max(260, window.innerHeight - Math.max(top, 0) - 110);
    desks.forEach(desk => scatterDesk(desk, room - (desk.previousElementSibling ? 32 : 0)));
    lastDeskWidth = board.clientWidth;
  }

  let lastDeskWidth = 0;
  new ResizeObserver(() => {
    // Re-deal only when the width really changes (fullscreen, window resize).
    const width = board.clientWidth;
    if (!width || Math.abs(width - lastDeskWidth) < 24 || busy) return;
    layoutDesks();
  }).observe(board);

  function startRound() {
    round++;
    busy = false;
    selected = null;
    remaining = [...roundPairs];
    answer.textContent = '';
    again.hidden = true;
    applause.hidden = true;
    confetti.hidden = true;
    confetti.replaceChildren();
    board.hidden = false;
    updateProgress();
    const mixed = mode.value === 'word';
    const scattered = element('scatter').checked;
    // Pinyin / English cards mixed in with the Chinese ones (scatter only).
    const together = !mixed && scattered && element('mix-sides').checked;
    const left = roundPairs.map(([label]) => ({ label, side: 'left' }));
    const right = roundPairs.map(([, label]) => ({ label, side: 'right' }));
    const groups = mixed || together ? [shuffle([...left, ...right])] : [shuffle(left), shuffle(right)];
    board.className = (mixed ? 'mixed' : together ? 'together' : 'split') + (scattered ? ' scattered' : '');
    board.replaceChildren();
    for (const [index, cards] of groups.entries()) {
      const group = document.createElement('div');
      group.className = 'cards';
      let holder = group;
      if (!mixed && !together) {
        const title = document.createElement('h2');
        title.textContent = index === 0 ? copy('汉字', 'Chinese') :
          mode.value === 'py' ? copy('拼音', 'Pinyin') : copy('英文', 'English');
        group.append(title);
      }
      if (scattered) {
        holder = document.createElement('div');
        holder.className = 'desk';
        group.append(holder);
      }
      for (const { label, side } of cards) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'wm-card' + (!mixed && side === 'right' ? ' wm-alt' : '');
        button.dataset.side = side;
        button.lang = mixed || side === 'left' ? 'zh' : mode.value === 'py' ? 'zh-Latn' : 'en';
        button.setAttribute('aria-pressed', 'false');
        button.textContent = label;
        button.dataset.text = label; // compare this, not textContent (the 繁体 view may convert the display)
        button.addEventListener('click', () => choose(button));
        holder.append(button);
      }
      board.append(group);
    }
    element('setup').hidden = true;
    element('play').hidden = false;
    const prompt = element('prompt');
    prompt.hidden = false;
    prompt.textContent = mixed
      ? editingCustom ? copy('找出能搭配的两张卡', 'Find two cards that go together') : copy('找出能组成词语的两个字', 'Find two characters that form a word')
      : together
        ? mode.value === 'py' ? copy('把汉字和它的拼音配成一对', 'Match each word with its pinyin') : copy('把汉字和它的英文配成一对', 'Match each word with its English')
        : copy('从左右两边各选一张卡', 'Pick one card from each side');
    layoutDesks();
    prompt.focus();
  }

  for (const field of [mode, custom, element('limit'), element('scatter')]) field.addEventListener('change', updatePreview);
  words.addEventListener('input', updatePreview);
  element('settings').addEventListener('submit', event => {
    event.preventDefault();
    roundPairs = updatePreview();
    if (!roundPairs.length) {
      element('preview').textContent += copy(' 请先输入至少一对有效卡片。', ' Enter at least one valid pair to play.');
      words.focus();
      return;
    }
    startRound();
  });
  again.addEventListener('click', startRound);
  element('settings-back').addEventListener('click', () => {
    round++;
    busy = false;
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    element('play').hidden = true;
    element('setup').hidden = false;
    mode.focus();
  });
  const fullscreen = element('fullscreen');
  fullscreen.hidden = !document.fullscreenEnabled;
  fullscreen.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await element('word-match').requestFullscreen();
    } catch {
      fullscreen.hidden = true;
    }
  });
  document.addEventListener('fullscreenchange', () => {
    const active = Boolean(document.fullscreenElement);
    fullscreen.setAttribute('aria-pressed', String(active));
    fullscreen.textContent = active ? copy('退出全屏', 'Exit fullscreen') : copy('全屏', 'Fullscreen');
  });

  // ===== Saving, sharing and student links =====
  function settingsData() {
    return {
      title: copy('词卡配对', 'Word Match'),
      mode: mode.value,
      custom: mode.value === 'word' && custom.checked,
      limit: Number(element('limit').value),
      speak: element('speak').checked,
      scatter: element('scatter').checked,
      mixSides: mode.value !== 'word' && element('scatter').checked && element('mix-sides').checked,
      words: words.value
    };
  }

  function applySettings(data) {
    mode.value = data.mode;
    element('limit').value = String(data.limit);
    element('speak').checked = data.speak !== false;
    paintSound();
    custom.checked = Boolean(data.custom);
    element('scatter').checked = data.scatter === true;
    element('mix-sides').checked = data.mixSides === true;
    // Put the text straight into the box that matches the mode, so updatePreview does not swap it.
    editingCustom = mode.value === 'word' && custom.checked;
    if (editingCustom) customPairs = data.words;
    else vocabulary = data.words;
    words.value = data.words;
    return updatePreview();
  }

  function checkShareable() {
    if (preparePairs().pairs.length) return true;
    element('share-status').textContent = copy('请先输入至少一对有效卡片。', 'Enter at least one valid pair first.');
    words.focus();
    return false;
  }

  if (shared) {
    roundPairs = applySettings(shared.data);
    if (roundPairs.length) startRound();
  } else {
    updatePreview();
    element('share').addEventListener('click', () => {
      if (!checkShareable()) return;
      if (!window.TeacherGameShare) {
        element('share-status').textContent = copy('分享功能暂时无法使用，请刷新页面。', 'Sharing is not available right now. Please refresh the page.');
        return;
      }
      window.TeacherGameShare.openPublisher({
        gameType: 'word-match',
        title: copy('词卡配对', 'Word Match'),
        // Students see the characters the teacher picked (简 / 繁).
        getData: () => ({ ...settingsData(), words: T(words.value), zhScript: zhContent ? zhContent.value : undefined }),
        onPublished: () => { element('share-status').textContent = copy('学生链接和二维码已生成。', 'Student link and QR code are ready.'); }
      });
    });
    element('manage-links').addEventListener('click', () => window.TeacherGameShare?.openManager());
    document.addEventListener('DOMContentLoaded', () => {
      const button = element('save-template');
      if (!window.TeacherGameTemplate) {
        button.disabled = true;
        return;
      }
      window.TeacherGameTemplate.bind({
        button,
        gameType: 'word-match',
        getData() {
          if (!preparePairs().pairs.length) throw new Error(copy('请先输入至少一对有效卡片。', 'Enter at least one valid pair first.'));
          return settingsData();
        },
        restore(data) { applySettings(data); }
      });
    });
  }
})();
