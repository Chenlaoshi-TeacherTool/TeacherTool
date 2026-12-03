/* 中文词汇课 PPT 生成器 — lesson data → slide model.
 *
 * Pure functions, no DOM: the same model feeds the on-page preview and the
 * .pptx writer (pptx-writer.js), so what teachers preview is what they download.
 * Positions are inches on a 13.333 × 7.5 (16:9) slide; sizes are points.
 */
(function (root) {
  'use strict';

  var SW = 13.333;
  var SH = 7.5;
  var C = {
    bg: 'FFFDF7', dark: '194F45', green: '356E57', red: 'C8553D', gold: 'E0A43B', blue: '3D6FA8',
    pale: 'F1EBDD', ink: '1F2D27', muted: '5D7168', card: 'FFFFFF', cardLine: 'B9CBB4', grid: 'E39A9A', gridSoft: 'F1C4C4'
  };
  var COVERS = ['356E57', 'C8553D', '3D6FA8', 'B7791F', '8A5BA8', '2E9C8F'];

  var MODULES = [
    { key: 'cover', group: 'cover' },
    { key: 'dn-radical', group: 'donow' },
    { key: 'dn-copy', group: 'donow' },
    { key: 'dn-picture', group: 'donow' },
    { key: 'dn-partner', group: 'donow' },
    { key: 'dn-writing', group: 'donow' },
    { key: 'new-words', group: 'teach' },
    { key: 'review', group: 'review' },
    { key: 'game-missing', group: 'games' },
    { key: 'game-reveal', group: 'games' },
    { key: 'game-fly', group: 'games' },
    { key: 'game-apple', group: 'games' },
    { key: 'game-claw', group: 'games' },
    { key: 'strokes', group: 'strokes' }
  ];

  var DEFAULT_INSTR = {
    'dn-radical': '找一找每个字的偏旁，写在本子上。\nFind the radical in each character and write it in your notebook.',
    'dn-copy': '抄写每个字，写出英文意思，圈出偏旁。\nCopy each character, write its English meaning, and circle the radical.',
    'dn-picture': '看图，回答问题。选 A、B 还是 C？\nLook at the picture and answer the question. A, B or C?',
    'dn-partner': '两人一组，轮流问答。\nWork with a partner. Take turns asking and answering.',
    'dn-writing': '在本子上抄写问题，用完整的句子回答。\nCopy the question into your notebook and answer it in a full sentence.'
  };

  var CJK = /[⺀-鿿豈-﫿　-〿＀-￯]/;

  /* ---------- text helpers ---------- */

  function clean(s) { return String(s == null ? '' : s).trim(); }

  // Approximate width of text in em units.
  function units(text, font) {
    var u = 0;
    for (var ch of String(text || '')) u += CJK.test(ch) ? 1 : (font === 'zh' ? 0.55 : 0.56);
    return u;
  }

  /** Largest point size (≤ max) so `text` fits a w × h inch box in at most `maxLines` lines. */
  function fit(text, w, h, max, opts) {
    opts = opts || {};
    var min = opts.min || 10;
    var maxLines = opts.maxLines || 1;
    var lh = opts.lineHeight || 1.2;
    var u = Math.max(units(text, opts.font), 0.6);
    // PowerPoint wraps a little before the box edge (insets, side bearings): keep a margin.
    var usable = w * 0.86 - 0.08;
    for (var pt = max; pt > min; pt -= 1) {
      var lines = Math.ceil((u * pt / 72) / usable);
      if (lines <= maxLines && lines * pt * lh / 72 <= h * 0.92) return pt;
    }
    return min;
  }

  /** Splits text into Chinese runs (font zh) and Latin runs (font `latin`). */
  function mix(text, size, color, opts) {
    opts = opts || {};
    var latin = opts.latin || 'en';
    var runs = [];
    var cur = null;
    for (var ch of String(text || '')) {
      var font = CJK.test(ch) ? 'zh' : (/\s/.test(ch) && cur ? cur.font : latin);
      if (!cur || cur.font !== font) { cur = { t: '', font: font, size: size, color: color, bold: !!opts.bold, italic: !!opts.italic && font !== 'zh' }; runs.push(cur); }
      cur.t += ch;
    }
    return runs;
  }

  function para(runs, align, extra) { return Object.assign({ runs: runs, align: align || 'ctr' }, extra || {}); }

  /* ---------- pinyin helpers ---------- */

  var V = 'aeiouüvāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ';
  var SYL = new RegExp('(?:zh|ch|sh|[bpmfdtnlgkhjqxzcsrwy])?[' + V + ']+(?:ng(?![' + V + '])|n(?![' + V + '])|r(?![' + V + ']))?', 'gi');

  var FINALS = ' a o e i u ü v ai ei ui ao ou iu ie üe ve ue er an en in un ün ang eng ing ong ia iao ian iang iong ua uo uai uan uang '.split(' ');
  var BARE = ' a o e ai ei ao ou an en ang eng er yi ya ye yao you yan yin yang ying yong yu yue yuan yun wu wa wo wai wei wan wen wang weng '.split(' ');

  function plain(s) {
    return String(s).normalize('NFD').replace(/[̀́̄̌]/g, '').normalize('NFC').toLowerCase();
  }

  /** Is one toneless-or-toned chunk a real Mandarin syllable (erhua allowed)? */
  function validSyllable(s) {
    var p = plain(s);
    if (p.length > 1 && /r$/.test(p) && p !== 'er') p = p.slice(0, -1);
    var m = p.match(/^(zh|ch|sh|[bpmfdtnlgkhjqxzcsr])?(.*)$/);
    if (!m[1]) return BARE.indexOf(p) >= 0;
    return FINALS.indexOf(m[2]) >= 0 && m[2] !== '';
  }

  /** Splits a pinyin word into syllables; returns null when it doesn't parse cleanly. */
  function syllables(py) {
    var parts = [];
    var chunks = clean(py).split(/[\s'’\-]+/).filter(Boolean);
    for (var i = 0; i < chunks.length; i++) {
      var c = chunks[i];
      var m = c.match(SYL);
      if (!m || m.join('').toLowerCase() !== c.toLowerCase() || !m.every(validSyllable)) return null;
      parts = parts.concat(m);
    }
    return parts;
  }

  function hasTone(s) { return /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/i.test(s); }
  function isPinyinToken(t) { var s = syllables(t); return !!s && s.length > 0; }

  /* ---------- parsing teacher input ---------- */

  /** One pasted line → { zh, py, en }. Tabs, |, or commas separate columns; spaces work too. */
  function parseLine(line) {
    var s = String(line || '').replace(/ /g, ' ').trim();
    if (!s) return null;
    var cols;
    if (s.indexOf('\t') >= 0) cols = s.split('\t');
    else if (s.indexOf('|') >= 0) cols = s.split('|');
    else if (/[,，]/.test(s)) {
      var bits = s.split(/[,，]/);
      cols = [bits[0], bits[1] || '', bits.slice(2).join(',')];
    } else {
      // 爸爸 bàba dad / 爸爸 bà ba dad / 爸爸
      var m = s.match(/^(\S*[⺀-鿿豈-﫿]\S*)\s*(.*)$/);
      if (!m) return { zh: s, py: '', en: '' };
      var rest = m[2].split(/\s+/).filter(Boolean);
      var pyTokens = [];
      while (rest.length && isPinyinToken(rest[0])) pyTokens.push(rest.shift());
      // Without a tone mark, short English words like "he" or "a" also parse as pinyin:
      // accept a tone-less pinyin run only when nothing is left after it.
      if (pyTokens.length && !pyTokens.some(hasTone) && rest.length) { rest = pyTokens.concat(rest); pyTokens = []; }
      cols = [m[1], pyTokens.join(' '), rest.join(' ')];
    }
    cols = cols.map(clean);
    if (cols.length > 3) cols = [cols[0], cols[1], cols.slice(2).join(', ')];
    if (!cols[0]) return null;
    return { zh: cols[0], py: cols[1] || '', en: cols[2] || '' };
  }

  function parseList(text) {
    return String(text || '').split(/\r?\n/).map(parseLine).filter(Boolean);
  }

  /** Adds `incoming` to `list`; an existing word only gets its blank fields filled. */
  function mergeWords(list, incoming) {
    var out = list.map(function (w) { return Object.assign({}, w); });
    incoming.forEach(function (w) {
      var hit = out.find(function (o) { return o.zh === w.zh; });
      if (hit) {
        if (!clean(hit.py) && w.py) hit.py = w.py;
        if (!clean(hit.en) && w.en) hit.en = w.en;
      } else out.push({ zh: w.zh, py: w.py || '', en: w.en || '' });
    });
    return out;
  }

  /** Unique Han characters in word order, each with its syllable when the word's pinyin splits cleanly. */
  function extractChars(words, existing) {
    var have = {};
    var out = (existing || []).map(function (c) { have[c.zh] = true; return Object.assign({}, c); });
    words.forEach(function (w) {
      var chars = Array.from(clean(w.zh)).filter(function (ch) { return /[㐀-鿿豈-﫿]/.test(ch); });
      var syl = syllables(w.py);
      var fullChars = Array.from(clean(w.zh)).filter(function (ch) { return CJK.test(ch); });
      chars.forEach(function (ch) {
        if (have[ch]) return;
        have[ch] = true;
        var py = '';
        if (syl && syl.length === fullChars.length) py = syl[fullChars.indexOf(ch)] || '';
        // A neutral-tone repeat (ba in bàba) is not the character's own reading.
        if (py && !hasTone(py) && fullChars.length > 1) {
          var toned = fullChars.map(function (c, i) { return c === ch ? syl[i] : ''; }).find(hasTone);
          py = toned || '';
        }
        out.push({ zh: ch, py: py, en: chars.length === 1 && fullChars.length === 1 ? (w.en || '') : '' });
      });
    });
    return out;
  }

  /* ---------- slide building blocks ---------- */

  function text(x, y, w, h, paras, extra) { return Object.assign({ type: 'text', x: x, y: y, w: w, h: h, paras: paras }, extra || {}); }
  function box(x, y, w, h, extra) { return Object.assign({ type: 'rect', x: x, y: y, w: w, h: h }, extra || {}); }
  function line(x1, y1, x2, y2, color, wPt, dash) {
    return { type: 'line', x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), line: { color: color, w: wPt, dash: dash } };
  }

  function header(tag, title, tagColor) {
    var els = [];
    var tagW = Math.max(1.4, units(tag) * 16 / 72 + 0.5);
    els.push(text(0.55, 0.32, tagW, 0.46, [para(mix(tag, 16, 'FFFFFF', { bold: true }))], { shape: 'roundRect', radius: 0.5, fill: tagColor || C.green, inset: 0.04, name: 'Tag' }));
    els.push(text(0.5, 0.8, 12.3, 0.85, [para(mix(title, fit(title, 12.3, 0.85, 38), C.dark, { bold: true }), 'l')], { anchor: 'ctr', name: 'Title' }));
    return els;
  }

  function instruction(textValue, y, h) {
    var lines = clean(textValue).split(/\n/).filter(Boolean);
    if (!lines.length) return [];
    var each = (h || 0.95) / lines.length;
    return [text(0.55, y || 1.72, 12.2, h || 0.95, lines.map(function (l, i) {
      var zh = CJK.test(l);
      return para(mix(l, fit(l, 12.2, each, zh ? 26 : 20, { min: 11, font: zh ? 'zh' : 'en' }), i === 0 ? C.ink : C.muted), 'l');
    }), { shape: 'roundRect', radius: 0.18, fill: C.pale, inset: 0.14, name: 'Instructions' })];
  }

  /** Best cols × rows for n cards of aspect (w/h) inside an area. */
  function grid(n, area, aspect, gap) {
    gap = gap == null ? 0.22 : gap;
    var best = null;
    for (var cols = 1; cols <= n; cols++) {
      var rows = Math.ceil(n / cols);
      var cw = (area.w - gap * (cols - 1)) / cols;
      var ch = (area.h - gap * (rows - 1)) / rows;
      var w = Math.min(cw, ch * aspect);
      var h = w / aspect;
      if (!best || w * h > best.w * best.h) best = { cols: cols, rows: rows, w: w, h: h };
    }
    var totalW = best.cols * best.w + gap * (best.cols - 1);
    var totalH = best.rows * best.h + gap * (best.rows - 1);
    var x0 = area.x + (area.w - totalW) / 2;
    var y0 = area.y + (area.h - totalH) / 2;
    var cells = [];
    for (var i = 0; i < n; i++) {
      var r = Math.floor(i / best.cols);
      var c = i % best.cols;
      var inRow = Math.min(best.cols, n - r * best.cols);
      var rowShift = (best.cols - inRow) * (best.w + gap) / 2; // centre a short last row
      cells.push({ x: x0 + rowShift + c * (best.w + gap), y: y0 + r * (best.h + gap), w: best.w, h: best.h });
    }
    return cells;
  }

  function chunk(list, size) {
    var out = [];
    for (var i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
    return out;
  }

  /** Word card paragraphs: optional pinyin above the characters, optional English below. */
  function cardParas(w, cell, show, colors) {
    colors = colors || {};
    var py = show.py && clean(w.py);
    var en = show.en && clean(w.en);
    var zhShare = 0.58 + (py ? 0 : 0.14) + (en ? 0 : 0.14);
    var zhSize = fit(w.zh, cell.w, cell.h * zhShare, 140, { font: 'zh' });
    var paras = [];
    if (py) paras.push(para([{ t: py, font: 'py', size: fit(py, cell.w, cell.h * 0.16, Math.min(48, zhSize * 0.42), { font: 'py' }), color: colors.py || C.red }]));
    paras.push(para(mix(w.zh, zhSize, colors.zh || C.ink), 'ctr', { lineSpacing: 0.95 }));
    if (en) paras.push(para(mix(en, fit(en, cell.w, cell.h * 0.2, Math.min(32, zhSize * 0.36), { maxLines: 2 }), colors.en || C.muted)));
    return paras;
  }

  /** The word's emoji picture (OpenMoji, CC BY-SA 4.0), or null when the word has none. */
  function emojiFor(w, ctx) {
    var img = w.hex && ctx && ctx.emojiImages && ctx.emojiImages[w.hex];
    return img && (img.data || img.src) ? img : null;
  }

  function emojiEl(w, img, x, y, s, anims) {
    return { type: 'image', x: x, y: y, w: s, h: s, data: img.data, ext: 'png', src: img.src, name: 'Emoji ' + w.zh, descr: w.en || w.zh, anims: anims || null };
  }

  var EMOJI_CREDIT = 'Emoji: OpenMoji · CC BY-SA 4.0';
  function withCredit(slide, at) {
    if (slide.els.some(function (el) { return el.type === 'image' && /^Emoji /.test(el.name || ''); })) {
      at = at || { x: 9.2, y: 7.06, w: 3.75, align: 'r', color: 'A3ACA7' };
      slide.els.push(text(at.x, at.y, at.w, 0.3, [para(mix(EMOJI_CREDIT, 9, at.color), at.align)], { name: 'Emoji credit', inset: 0.02 }));
    }
    return slide;
  }

  function badge(n, x, y, size, color) {
    return text(x, y, size, size, [para([{ t: String(n), font: 'en', size: Math.round(size * 34), bold: true, color: 'FFFFFF' }])], { shape: 'ellipse', fill: color || C.red, inset: 0, name: 'Number ' + n });
  }

  function footer(lesson) {
    if (!clean(lesson)) return [];
    return [text(0.5, 7.02, 8, 0.36, [para(mix(lesson, 12, '8A968F'), 'l')], { name: 'Lesson', inset: 0.02 })];
  }

  /* ---------- modules ---------- */

  function cover(d) {
    var title = clean(d.lessonTitle) || '生词 Vocabulary';
    var words = d.words.slice(0, 10).map(function (w) { return w.zh; }).join('  ');
    return [{
      module: 'cover', label: title, bg: C.dark,
      els: [
        box(0, 5.9, SW, 1.6, { fill: '123B33' }),
        text(1, 1.6, 11.3, 2.2, [para(mix(title, fit(title, 11.3, 2.2, 72, { maxLines: 2 }), 'FFFFFF', { bold: true }))], { name: 'Lesson title' }),
        text(1, 3.9, 11.3, 0.8, [para(mix('生词 · Vocabulary · ' + d.words.length + ' words', 24, 'F1D9A7'))]),
        text(1, 6.1, 11.3, 1.1, [para(mix(words, fit(words, 11.3, 1.1, 40), 'FFFFFF'))], { name: 'Words' })
      ]
    }];
  }

  function radical(d, o) {
    var chars = d.chars.length ? d.chars : [];
    return chunk(chars, 10).map(function (group, gi) {
      var els = header('Do Now · 热身', '找偏旁 Find the radical' + (gi ? ' (' + (gi + 1) + ')' : ''), C.red)
        .concat(instruction(o.instr, 1.72, 0.95));
      grid(group.length, { x: 0.7, y: 2.95, w: 11.9, h: 3.95 }, 1, 0.3).forEach(function (cell, i) {
        els.push(text(cell.x, cell.y, cell.w, cell.h, [para(mix(group[i].zh, fit(group[i].zh, cell.w, cell.h * 0.8, 150, { font: 'zh' }), C.ink))], { shape: 'roundRect', radius: 0.1, fill: C.card, line: { color: C.cardLine, w: 2 }, name: 'Card ' + group[i].zh }));
        var b = Math.min(0.55, cell.w * 0.26);
        els.push(badge(gi * 10 + i + 1, cell.x - b * 0.25, cell.y - b * 0.25, b));
      });
      return { module: 'dn-radical', label: '找偏旁', els: els.concat(footer(d.lessonTitle)) };
    });
  }

  function copy(d, o) {
    return chunk(d.chars, 8).map(function (group, gi) {
      var els = header('Do Now · 热身', '抄字练习 Copy the characters' + (gi ? ' (' + (gi + 1) + ')' : ''), C.red)
        .concat(instruction(o.instr, 1.72, 0.95));
      grid(group.length, { x: 0.7, y: 2.95, w: 11.9, h: 3.95 }, 0.82, 0.3).forEach(function (cell, i) {
        var c = group[i];
        var py = o.showPy !== false && clean(c.py);
        var paras = [];
        if (py) paras.push(para([{ t: py, font: 'py', size: fit(py, cell.w, cell.h * 0.15, 36, { font: 'py' }), color: C.red }]));
        paras.push(para(mix(c.zh, fit(c.zh, cell.w, cell.h * (py ? 0.55 : 0.66), 130, { font: 'zh' }), C.ink), 'ctr', { lineSpacing: 0.95 }));
        paras.push(para(mix('English: ______', Math.max(12, Math.min(22, cell.w * 9)), C.muted), 'ctr', { spaceBefore: 4 }));
        els.push(text(cell.x, cell.y, cell.w, cell.h, paras, { shape: 'roundRect', radius: 0.1, fill: C.card, line: { color: C.cardLine, w: 2 }, name: 'Card ' + c.zh }));
        var b = Math.min(0.5, cell.w * 0.22);
        els.push(badge(gi * 8 + i + 1, cell.x - b * 0.25, cell.y - b * 0.25, b));
      });
      return { module: 'dn-copy', label: '抄字练习', els: els.concat(footer(d.lessonTitle)) };
    });
  }

  function splitOptions(s) {
    return String(s || '').split(/[,，、;；\n]/).map(clean).filter(Boolean).slice(0, 6);
  }

  function picture(d, o) {
    var items = (o.items || []).filter(function (it) { return it && (it.image || clean(it.question)); });
    return items.map(function (it, k) {
      var els = header('Do Now · 热身', '看图问答 Look and answer', C.red).concat(instruction(o.instr, 1.72, 0.9));
      var area = { x: 0.6, y: 2.85, w: 6.3, h: 4.2 };
      if (it.image && it.image.data) {
        var a = (it.image.w || 4) / (it.image.h || 3);
        var w = Math.min(area.w, area.h * a);
        var h = w / a;
        els.push({ type: 'image', x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w: w, h: h, data: it.image.data, ext: it.image.ext, src: it.image.src, line: { color: C.cardLine, w: 1.5 }, name: 'Picture', descr: it.question || '' });
      } else {
        els.push(text(area.x, area.y, area.w, area.h, [para(mix('（上传图片 Add a picture）', 20, C.muted))], { shape: 'roundRect', radius: 0.06, fill: 'F4F1E8', line: { color: C.cardLine, w: 1.5, dash: 'dash' } }));
      }
      var q = { zh: clean(it.question), py: clean(it.py), en: clean(it.en) };
      var rx = 7.25;
      var rw = 5.55;
      var qParas = [para(mix(q.zh, fit(q.zh, rw, 0.95, 36, { maxLines: 2 }), C.dark, { bold: true }), 'l')];
      if (o.showPy !== false && q.py) qParas.unshift(para([{ t: q.py, font: 'py', size: fit(q.py, rw, 0.4, 20, { font: 'py', maxLines: 2 }), color: C.red }], 'l'));
      if (o.showEn && q.en) qParas.push(para(mix(q.en, fit(q.en, rw, 0.4, 18, { maxLines: 2 }), C.muted, { italic: true }), 'l'));
      els.push(text(rx, 2.85, rw, 1.35, qParas, { anchor: 't', name: 'Question' }));
      var opts = splitOptions(it.options);
      var letters = 'ABCDEF';
      var top = 4.3;
      var gap = 0.16;
      var oh = Math.min(0.8, (7.05 - top - gap * (opts.length - 1)) / Math.max(opts.length, 1));
      opts.forEach(function (opt, i) {
        var y = top + i * (oh + gap);
        var size = fit(letters[i] + '  ' + opt, rw - 0.4, oh, 32);
        els.push(text(rx, y, rw, oh, [para([{ t: letters[i] + '   ', font: 'en', size: size, bold: true, color: C.red }].concat(mix(opt, size, C.ink)), 'l')], { shape: 'roundRect', radius: 0.25, fill: C.card, line: { color: C.cardLine, w: 1.5 }, inset: 0.22, name: 'Option ' + letters[i] }));
        if (it.answer === letters[i]) {
          els.push(text(rx, y, rw, oh, [para([{ t: letters[i] + '   ', font: 'en', size: size, bold: true, color: 'FFFFFF' }].concat(mix(opt + '  ✓', size, 'FFFFFF')), 'l')], { shape: 'roundRect', radius: 0.25, fill: C.green, inset: 0.22, name: 'Answer ' + letters[i], anims: [{ step: 1, fx: 'fade' }] }));
        }
      });
      return { module: 'dn-picture', label: '看图问答 ' + (k + 1), els: els.concat(footer(d.lessonTitle)) };
    });
  }

  function patternFor(d, q) {
    var i = q.pattern == null ? -1 : Number(q.pattern);
    return i >= 0 && d.patterns[i] && clean(d.patterns[i].zh) ? d.patterns[i] : null;
  }

  function partner(d, o) {
    var qs = d.questions.filter(function (q) { return clean(q.zh); });
    if (!qs.length) return [];
    return chunk(qs, 6).map(function (group, gi) {
      var els = header('Do Now · 热身', '两人互问 Ask your partner' + (gi ? ' (' + (gi + 1) + ')' : ''), C.red).concat(instruction(o.instr, 1.72, 0.85));
      var top = 2.75;
      var gap = 0.16;
      var rowH = Math.min(1.45, (7.0 - top - gap * (group.length - 1)) / group.length);
      group.forEach(function (q, i) {
        var y = top + i * (rowH + gap);
        var pat = o.showPattern !== false ? patternFor(d, q) : null;
        var py = o.showPy !== false && clean(q.py);
        var en = o.showEn && clean(q.en);
        var qw = pat ? 6.4 : 11.4;
        var lines = 1 + (py ? 0.45 : 0) + (en ? 0.45 : 0);
        var zhSize = fit(q.zh, qw, rowH / lines, 34, { maxLines: 2 });
        var qp = [para(mix(q.zh, zhSize, C.ink, { bold: true }), 'l')];
        if (py) qp.unshift(para([{ t: q.py, font: 'py', size: Math.max(12, Math.min(22, zhSize * 0.6)), color: C.red }], 'l'));
        if (en) qp.push(para(mix(q.en, Math.max(11, Math.min(18, zhSize * 0.5)), C.muted, { italic: true }), 'l'));
        els.push(box(0.55, y, 12.25, rowH, { shape: 'roundRect', radius: 0.15, fill: C.card, line: { color: C.cardLine, w: 1.5 } }));
        els.push(badge(gi * 6 + i + 1, 0.72, y + (rowH - 0.5) / 2, 0.5, C.green));
        els.push(text(1.35, y, qw, rowH, qp, { anchor: 'ctr', inset: 0.06, name: 'Question ' + (i + 1) }));
        if (pat) {
          var pp = [para(mix('答：' + pat.zh, fit('答：' + pat.zh, 4.7, rowH * 0.55, 28, { maxLines: 2 }), C.dark), 'l')];
          if (py && clean(pat.py)) pp.unshift(para([{ t: pat.py, font: 'py', size: Math.max(11, Math.min(18, zhSize * 0.5)), color: C.red }], 'l'));
          if (en && clean(pat.en)) pp.push(para(mix(pat.en, Math.max(10, Math.min(16, zhSize * 0.45)), C.muted, { italic: true }), 'l'));
          els.push(text(7.85, y + 0.1, 4.8, rowH - 0.2, pp, { shape: 'roundRect', radius: 0.2, fill: 'FBF3DF', inset: 0.12, name: 'Sentence pattern ' + (i + 1) }));
        }
      });
      return { module: 'dn-partner', label: '两人互问', els: els.concat(footer(d.lessonTitle)) };
    });
  }

  function writing(d, o) {
    var qs = d.questions.filter(function (q) { return clean(q.zh) && q.write !== false; });
    if (!qs.length) return [];
    return chunk(qs, 3).map(function (group, gi) {
      var els = header('Do Now · 热身', '独立书写 Write it down' + (gi ? ' (' + (gi + 1) + ')' : ''), C.red).concat(instruction(o.instr, 1.72, 0.85));
      var top = 2.8;
      var gap = 0.22;
      var rowH = (7.0 - top - gap * (group.length - 1)) / group.length;
      group.forEach(function (q, i) {
        var y = top + i * (rowH + gap);
        var pat = o.showPattern !== false ? patternFor(d, q) : null;
        var py = o.showPy && clean(q.py);
        var qh = pat ? rowH * 0.55 : rowH;
        var size = fit(q.zh, 11.2, qh * (py ? 0.62 : 0.9), 40, { maxLines: 2 });
        var qp = [para(mix(q.zh, size, C.ink, { bold: true }), 'l')];
        if (py) qp.unshift(para([{ t: q.py, font: 'py', size: Math.max(12, Math.min(24, size * 0.55)), color: C.red }], 'l'));
        els.push(badge(gi * 3 + i + 1, 0.6, y + Math.max(0, (qh - 0.55) / 2), 0.55, C.dark));
        els.push(text(1.35, y, 11.4, qh, qp, { anchor: 'ctr', name: 'Question ' + (i + 1) }));
        if (pat) {
          var ph = rowH - qh;
          els.push(text(1.35, y + qh, 11.4, ph - 0.05, [para(mix('✎ ' + pat.zh, fit('✎ ' + pat.zh, 11, ph * 0.8, 30), C.dark), 'l')], { shape: 'roundRect', radius: 0.2, fill: 'FBF3DF', line: { color: C.gold, w: 1.5, dash: 'dash' }, inset: 0.16, name: 'Sentence frame ' + (i + 1) }));
        }
      });
      return { module: 'dn-writing', label: '独立书写', els: els.concat(footer(d.lessonTitle)) };
    });
  }

  function newWords(d, o, ctx) {
    var together = o.mode === 'all';
    return d.words.map(function (w, i) {
      var py = clean(w.py);
      var en = clean(w.en);
      var pic = emojiFor(w, ctx);
      // With a picture, the emoji sits on the left and the word column moves right.
      var x = pic ? 4.75 : 0.7;
      var cw = pic ? 7.95 : 11.9;
      var els = [
        text(0.5, 0.3, 3, 0.5, [para(mix('生词 New word  ' + (i + 1) + ' / ' + d.words.length, 16, C.muted), 'l')], { name: 'Counter' }),
        text(x, 0.75, cw, 3.85, [para(mix(w.zh, fit(w.zh, cw, 3.85, 230, { font: 'zh' }), C.dark))], { name: 'Characters' })
      ];
      if (pic) els.push(emojiEl(w, pic, 0.85, 1.35, 3.6));
      var step = 0;
      if (py) {
        step += 1;
        els.push(text(x, 4.6, cw, 1.3, [para([{ t: py, font: 'py', size: fit(py, cw, 1.3, 80, { font: 'py' }), color: C.red }])], { name: 'Pinyin', anims: together ? null : [{ step: step, fx: 'fade' }] }));
      }
      if (en) {
        step += 1;
        els.push(text(x, 5.9, cw, 1.1, [para(mix(en, fit(en, cw, 1.1, 54, { maxLines: 2 }), C.muted))], { name: 'English', anims: together ? null : [{ step: step, fx: 'fade' }] }));
      }
      return withCredit({ module: 'new-words', label: w.zh, els: els.concat(footer(d.lessonTitle)) });
    });
  }

  function review(d, o, ctx) {
    var show = { py: !!o.showPy, en: !!o.showEn };
    var els = header('复习 Review', '全部生词 All the words', C.blue);
    var n = d.words.length;
    if (!n) return [];
    var aspect = show.en || show.py ? 1.15 : 1.35;
    grid(n, { x: 0.55, y: 1.8, w: 12.25, h: 5.2 }, aspect, n > 20 ? 0.12 : 0.2).forEach(function (cell, i) {
      els = els.concat(cardEls(d.words[i], cell, show, 'Word ' + d.words[i].zh, { radius: 0.1, line: { color: C.cardLine, w: 1.5 } }, ctx));
    });
    return [withCredit({ module: 'review', label: '复习', els: els.concat(footer(d.lessonTitle)) })];
  }

  // Deterministic shuffle so a preview and its download match.
  function seeded(seed) {
    var s = (seed >>> 0) || 1;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  function shuffled(list, rnd) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  /** A word card; with an emoji the picture takes the top of the card and the words sit below it. */
  function cardEls(w, cell, show, name, extra, ctx, colors) {
    extra = Object.assign({ shape: 'roundRect', radius: 0.12, fill: C.card, line: { color: C.cardLine, w: 2 }, inset: 0.05, name: name }, extra || {});
    var pic = emojiFor(w, ctx);
    if (!pic) return [text(cell.x, cell.y, cell.w, cell.h, cardParas(w, cell, show, colors), extra)];
    var s = Math.min(cell.h * 0.42, cell.w * 0.62);
    var top = cell.h * 0.06;
    var rest = { w: cell.w, h: cell.h - top - s };
    var card = text(cell.x, cell.y, cell.w, cell.h, cardParas(w, rest, show, colors), Object.assign(extra, { anchor: 'b' }));
    return [card, emojiEl(w, pic, cell.x + (cell.w - s) / 2, cell.y + top, s, extra.anims ? extra.anims.slice() : null)];
  }

  function missing(d, o, ctx) {
    var words = d.words.slice(0, 12);
    if (words.length < 3) return [];
    var rounds = Math.max(1, Math.min(5, Number(o.rounds) || 2));
    var rnd = seeded(o.seed || 7);
    var show = { py: !!o.showPy, en: false };
    var gone = shuffled(words.map(function (w, i) { return i; }), rnd);
    var out = [];
    for (var r = 0; r < rounds; r++) {
      var missingIdx = gone[r % gone.length];
      var els = header('游戏 Game', "What's Missing? 什么不见了？" + (rounds > 1 ? ' ' + (r + 1) : ''), C.gold);
      els.push(text(8.6, 0.32, 4.2, 0.46, [para(mix('点击：一个词消失 → 再点击：答案', 14, C.muted), 'r')], { inset: 0.02, name: 'How to play' }));
      grid(words.length, { x: 0.6, y: 1.85, w: 12.15, h: 5.15 }, 1.3, 0.25).forEach(function (cell, i) {
        if (i === missingIdx) {
          els = els.concat(cardEls(words[i], cell, show, 'Missing word', { anims: [{ step: 1, fx: 'fadeOut' }] }, ctx));
          els = els.concat(cardEls(words[i], cell, show, 'Answer', { fill: C.red, line: null, anims: [{ step: 2, fx: 'fade' }] }, ctx, { zh: 'FFFFFF', py: 'FFF4D6', en: 'FFF4D6' }));
        } else {
          els = els.concat(cardEls(words[i], cell, show, 'Word ' + words[i].zh, null, ctx));
        }
      });
      out.push(withCredit({ module: 'game-missing', label: "What's Missing? " + (r + 1), els: els.concat(footer(d.lessonTitle)) }));
    }
    return out;
  }

  function reveal(d, o, ctx) {
    var show = { py: !!o.showPy, en: !!o.showEn };
    var rnd = seeded((o.seed || 7) + 11);
    return chunk(d.words, 12).map(function (group, gi) {
      var els = header('游戏 Game', '问号揭晓 Reveal the words' + (gi ? ' (' + (gi + 1) + ')' : ''), C.gold);
      els.push(text(8.6, 0.32, 4.2, 0.46, [para(mix('每点击一次，揭开一格', 14, C.muted), 'r')], { inset: 0.02, name: 'How to play' }));
      var cells = grid(group.length, { x: 0.6, y: 1.85, w: 12.15, h: 5.15 }, 1.3, 0.25);
      var order = group.map(function (w, i) { return i; });
      if (o.order === 'random') order = shuffled(order, rnd);
      cells.forEach(function (cell, i) { els = els.concat(cardEls(group[i], cell, show, 'Word ' + group[i].zh, null, ctx)); });
      cells.forEach(function (cell, i) {
        var num = gi * 12 + i + 1;
        var big = Math.min(110, cell.h * 72 * 0.5);
        els.push(text(cell.x, cell.y, cell.w, cell.h, [
          para([{ t: '?', font: 'en', size: big, bold: true, color: 'FFFFFF' }], 'ctr', { lineSpacing: 0.9 }),
          para([{ t: String(num), font: 'en', size: Math.max(12, big * 0.28), bold: true, color: 'F6F3EA' }])
        ], { shape: 'roundRect', radius: 0.12, fill: COVERS[i % COVERS.length], inset: 0.04, name: 'Cover ' + num, anims: [{ step: order.indexOf(i) + 1, fx: 'fadeOut' }] }));
      });
      return withCredit({ module: 'game-reveal', label: '问号揭晓', els: els.concat(footer(d.lessonTitle)) });
    });
  }

  function fly(d, o, ctx) {
    var show = { py: !!o.showPy, en: !!o.showEn };
    return chunk(d.words, 12).map(function (group, gi) {
      var els = header('游戏 Game', '词卡飞入 Flying cards' + (gi ? ' (' + (gi + 1) + ')' : ''), C.gold);
      els.push(text(8.6, 0.32, 4.2, 0.46, [para(mix('每点击一次，飞来一张词卡', 14, C.muted), 'r')], { inset: 0.02, name: 'How to play' }));
      grid(group.length, { x: 0.6, y: 1.85, w: 12.15, h: 5.15 }, 1.3, 0.25).forEach(function (cell, i) {
        els = els.concat(cardEls(group[i], cell, show, 'Word ' + group[i].zh, { line: { color: COVERS[i % COVERS.length], w: 3 }, anims: [{ step: i + 1, fx: 'fly' }] }, ctx));
      });
      return withCredit({ module: 'game-fly', label: '词卡飞入', els: els.concat(footer(d.lessonTitle)) });
    });
  }

  /* 苹果树上掉单词: each click shakes the tree and one apple falls past the screen; read it before it's gone.
     Blank apples mixed in: stay quiet. A last click lays all the words out under the tree. */
  var TREE_HEX = '1F333';
  var APPLE_HEX = '1F34E';
  var FALL_MS = { fast: 1400, normal: 2200, slow: 3200 };

  function apples(d, o, ctx) {
    var show = { py: !!o.showPy, en: false };
    var rnd = seeded((o.seed || 7) + 23);
    var imgs = (ctx && ctx.emojiImages) || {};
    var tree = imgs[TREE_HEX] && (imgs[TREE_HEX].data || imgs[TREE_HEX].src) ? imgs[TREE_HEX] : null;
    var apple = imgs[APPLE_HEX] && (imgs[APPLE_HEX].data || imgs[APPLE_HEX].src) ? imgs[APPLE_HEX] : null;
    var dur = FALL_MS[o.speed] || FALL_MS.normal;
    var A = 2.1;
    var lanes = [];
    for (var lx = 0.5; lx <= SW - A - 0.5; lx += 1.15) lanes.push(lx);

    function appleEls(w, x, y, size, name, anims) {
      var els = [];
      if (apple) els.push({ type: 'image', x: x, y: y, w: size, h: size, data: apple.data, ext: 'png', src: apple.src, name: 'Emoji apple ' + name, descr: 'apple', anims: anims });
      if (!w) {
        if (!apple) els.push(box(x + size * 0.1, y + size * 0.14, size * 0.8, size * 0.78, { shape: 'ellipse', fill: 'D93A2B', name: 'Apple ' + name, anims: anims }));
        return els;
      }
      // The word sits on the body of the apple, below the stalk and leaf.
      var cell = { w: size * 0.72, h: size * 0.56 };
      var paras = cardParas(w, cell, show, { zh: 'FFFFFF', py: 'FFF4D6' });
      els.push(text(x + size * 0.14, y + size * 0.3, cell.w, cell.h, paras, apple
        ? { inset: 0, name: 'Word ' + name, anims: anims && anims.slice() }
        : { shape: 'ellipse', fill: 'D93A2B', inset: 0, name: 'Word ' + name, anims: anims && anims.slice() }));
      return els;
    }

    return chunk(d.words, 8).map(function (group, gi) {
      var els = [box(0, 6.85, SW, 0.65, { fill: 'A8CF84', name: 'Grass' })];
      els.push(text(0.4, 0.3, 2.6, 0.5, [para(mix('游戏 Game', 16, 'FFFFFF', { bold: true }))], { shape: 'roundRect', radius: 0.5, fill: C.gold, inset: 0.04, name: 'Tag' }));
      els.push(text(0.4, 0.9, 3.4, 1.2, [para(mix('苹果树上掉单词', 30, C.dark, { bold: true }), 'l'), para(mix('Apple drop' + (gi ? ' (' + (gi + 1) + ')' : ''), 18, C.muted), 'l')], { anchor: 't', name: 'Title' }));
      els.push(text(10.0, 0.3, 2.95, 1.3, [para(mix('点一下，掉一个苹果', 15, C.muted), 'r'), para(mix('快读出来！', 15, C.muted), 'r')].concat(o.blanks !== false ? [para(mix('空苹果：不出声！', 15, C.red), 'r')] : []), { anchor: 't', inset: 0.02, name: 'How to play' }));
      // OpenMoji's tree is drawn big, its trunk standing on the grass.
      var T = 7.8;
      var tx = (SW - T) / 2;
      var ty = -0.16;
      var teeter = [];
      if (tree) {
        els.push({ type: 'image', x: tx, y: ty, w: T, h: T, data: tree.data, ext: 'png', src: tree.src, name: 'Emoji tree', descr: 'tree', anims: teeter });
        // A few apples still hanging in the leaves.
        if (apple) [[0.25, 0.22], [0.47, 0.13], [0.68, 0.2], [0.36, 0.38], [0.6, 0.4]].forEach(function (pos, i) {
          els.push({ type: 'image', x: tx + T * pos[0], y: ty + T * pos[1], w: 0.75, h: 0.75, data: apple.data, ext: 'png', src: apple.src, name: 'Emoji apple on the tree ' + (i + 1), descr: 'apple' });
        });
      }
      else {
        els.push(box(SW / 2 - 0.45, 3.6, 0.9, 3.4, { fill: '8A5A3B', name: 'Trunk' }));
        els.push(box(tx + 0.6, 0.3, T - 1.2, 4.2, { shape: 'ellipse', fill: '5FA34A', name: 'Tree', anims: teeter }));
      }
      // Blank apples (about one for every two words) are mixed in at random.
      var drops = group.map(function (w) { return w; });
      if (o.blanks !== false) for (var b = 0; b < Math.max(1, Math.round(group.length / 2)); b++) drops.push(null);
      drops = shuffled(drops, rnd);
      var lastLane = -1;
      drops.forEach(function (w, k) {
        var lane;
        do { lane = Math.floor(rnd() * lanes.length); } while (lanes.length > 2 && Math.abs(lane - lastLane) < 2);
        lastLane = lane;
        teeter.push({ step: k + 1, fx: 'teeter' });
        // The apple ends below the slide, so it falls right through and is gone.
        els = els.concat(appleEls(w, lanes[lane], SH + 0.25, A, w ? w.zh : 'blank ' + (k + 1), [{ step: k + 1, fx: 'fall', dur: dur, delay: 500, rise: SH + 0.25 + A + 0.1 }]));
      });
      if (o.review !== false) {
        var n = group.length;
        var s = Math.min(1.75, (SW - 0.8) / n - 0.12);
        var x0 = (SW - (n * s + (n - 1) * 0.12)) / 2;
        group.forEach(function (w, i) {
          els = els.concat(appleEls(w, x0 + i * (s + 0.12), 7.0 - s, s, w.zh + ' (review)', [{ step: drops.length + 1, fx: 'fade' }]));
        });
      }
      return withCredit({ module: 'game-apple', label: '苹果树上掉单词' + (gi ? ' ' + (gi + 1) : ''), els: els.concat(footer(d.lessonTitle)) });
    });
  }

  /* 夹娃娃: one question per slide, three prizes, a button under each. The buttons are PowerPoint
     triggers: the right one sends the claw down to pick the prize up and drop it in the box; a wrong
     one sends the claw down and back up while the prize wobbles. */
  var BOX_HEX = '1F4E6';
  var CLAW = { cols: [6.2, 8.75, 11.3], prizeY: 4.35, P: 2.0, drop: 2.15, boxX: 1.45, boxY: 4.25, boxS: 2.3 };
  var BUTTONS = [['8BC34A', '5E8F2C'], ['FFD23F', 'C99A12'], ['17B3A3', '0E7F74']];
  var ABC = ['A', 'B', 'C'];

  function claw(d, o, ctx) {
    var imgs = (ctx && ctx.emojiImages) || {};
    var boxImg = imgs[BOX_HEX] && (imgs[BOX_HEX].data || imgs[BOX_HEX].src) ? imgs[BOX_HEX] : null;
    var rnd = seeded((o.seed || 7) + 41);
    var showPy = !!o.showPy;
    var mode = o.mode || 'word';
    var withPic = d.words.filter(function (w) { return emojiFor(w, ctx); });
    var out = [];
    d.words.forEach(function (w, wi) {
      // 看词选图 needs a picture for the word and for two others; otherwise ask 看图选词.
      var pic = (mode === 'pic' || (mode === 'both' && wi % 2 === 1)) && !!emojiFor(w, ctx) && withPic.length >= 3;
      var pool = (pic ? withPic : d.words).filter(function (x) { return x.zh !== w.zh; });
      var others = shuffled(pool, rnd).slice(0, 2);
      if (others.length < 2) return;
      var prompt = pic ? 'zh' : (emojiFor(w, ctx) ? 'pic' : (w.en ? 'en' : (w.py ? 'py' : '')));
      if (!prompt) return;
      var answer = Math.floor(rnd() * 3);
      var choices = others.slice();
      choices.splice(answer, 0, w);
      out.push(clawSlide(w, choices, answer, pic, prompt, showPy, ctx, boxImg, out.length + 1));
    });
    return out;
  }

  function clawSlide(w, choices, answer, pic, prompt, showPy, ctx, boxImg, n) {
    var K = CLAW;
    var els = [box(0.3, 0.85, SW - 0.6, 5.75, { fill: 'FBE7EC', name: 'Glass' })];
    // The question card.
    els.push(box(0.7, 1.15, 4.0, 2.95, { shape: 'roundRect', radius: 0.12, fill: 'FFFFFF', line: { color: 'EE8FAE', w: 2.5, dash: 'dash' }, name: 'Question card' }));
    var q = { x: 0.85, y: 1.25, w: 3.7, h: 2.2 };
    if (prompt === 'pic') els.push(emojiEl(w, emojiFor(w, ctx), q.x + (q.w - 2.05) / 2, q.y + 0.05, 2.05));
    else {
      var qp = [];
      var main = prompt === 'zh' ? w.zh : prompt === 'en' ? w.en : w.py;
      if (prompt === 'zh' && showPy && w.py) qp.push(para([{ t: w.py, font: 'py', size: fit(w.py, q.w, 0.6, 36, { font: 'py' }), color: C.red }]));
      if (prompt === 'py') qp.push(para([{ t: main, font: 'py', size: fit(main, q.w, 1.6, 66, { font: 'py' }), color: C.blue }]));
      else qp.push(para(mix(main, fit(main, q.w, prompt === 'zh' ? 1.6 : 1.7, prompt === 'zh' ? 110 : 54, { font: prompt === 'zh' ? 'zh' : 'en', maxLines: 2 }), C.blue, { bold: prompt !== 'zh' })));
      els.push(text(q.x, q.y, q.w, q.h, qp, { name: 'Question' }));
    }
    var good = text(0.7, 3.45, 4.0, 0.62, [para(mix('✓ 对了！Got it!', 24, '2E8B3D', { bold: true }))], { name: 'Correct', anims: [] });
    var again = text(0.7, 3.45, 4.0, 0.62, [para(mix('✗ 再试一次 Try again', 22, C.red, { bold: true }))], { name: 'Try again', anims: [] });
    els.push(good, again);

    var prizes = [];
    choices.forEach(function (c, i) {
      var x = K.cols[i] - K.P / 2;
      var look = { shape: 'roundRect', radius: 0.18, fill: 'FFFFFF', line: { color: BUTTONS[i][0], w: 3 }, anims: [] };
      var parts = pic
        ? [box(x, K.prizeY, K.P, K.P, Object.assign({ name: 'Prize ' + ABC[i] }, look)), emojiEl(c, emojiFor(c, ctx), x + 0.2, K.prizeY + 0.2, K.P - 0.4, [])]
        : [text(x, K.prizeY, K.P, K.P, cardParas(c, { w: K.P, h: K.P }, { py: showPy, en: false }), Object.assign({ inset: 0.05, name: 'Prize ' + ABC[i] + ' ' + c.zh }, look))];
      prizes.push(parts);
      els = els.concat(parts);
    });
    if (boxImg) els.push({ type: 'image', x: K.boxX, y: K.boxY, w: K.boxS, h: K.boxS, data: boxImg.data, ext: 'png', src: boxImg.src, name: 'Emoji box', descr: 'box' });
    else els.push(box(K.boxX + 0.15, K.boxY + 0.6, K.boxS - 0.3, K.boxS - 0.8, { fill: 'C08A4E', line: { color: '8A5A2B', w: 2 }, name: 'Box' }));

    var claws = K.cols.map(function (cx, i) {
      var metal = { fill: '8A8F98', line: { color: '5F646C', w: 1 }, anims: [] };
      var parts = [
        box(cx - 0.05, -2.0, 0.1, 3.75, Object.assign({}, metal, { name: 'Claw rod ' + ABC[i], anims: [] })),
        box(cx - 0.47, 1.95, 0.14, 0.6, Object.assign({}, metal, { shape: 'roundRect', radius: 0.5, name: 'Claw left ' + ABC[i], anims: [] })),
        box(cx + 0.33, 1.95, 0.14, 0.6, Object.assign({}, metal, { shape: 'roundRect', radius: 0.5, name: 'Claw right ' + ABC[i], anims: [] })),
        box(cx - 0.38, 1.6, 0.76, 0.55, { shape: 'ellipse', fill: 'E5483F', line: { color: 'A82B24', w: 2 }, name: 'Claw head ' + ABC[i], anims: [] })
      ];
      els = els.concat(parts);
      return parts;
    });

    // Awning and control panel go on top, so the claw rods disappear under the roof.
    var seg = SW / 14;
    for (var k = 0; k < 14; k++) {
      var col = k % 2 ? 'F7B2C4' : 'D7263D';
      els.push(box(k * seg, 0, seg + 0.01, 0.55, { fill: col, name: 'Awning' }));
      els.push(box(k * seg, 0.3, seg + 0.01, 0.55, { shape: 'ellipse', fill: col, name: 'Awning' }));
    }
    els.push(box(0, 6.6, SW, 0.9, { fill: 'F4A6BD', name: 'Control panel' }));
    els.push(text(0.35, 6.66, 1.5, 0.42, [para(mix('游戏 Game', 14, 'FFFFFF', { bold: true }))], { shape: 'roundRect', radius: 0.5, fill: C.gold, inset: 0.03, name: 'Tag' }));
    els.push(text(1.95, 6.62, 3.6, 0.5, [para(mix('夹娃娃 Claw machine  ' + n, 18, '7A2E45', { bold: true }), 'l')], { inset: 0.02, name: 'Title' }));
    els.push(text(0.35, 7.1, 5.2, 0.34, [para(mix('按下面的按钮，夹出正确的奖品！', 12, '7A2E45'), 'l')], { inset: 0.02, name: 'How to play' }));

    var D = K.drop;
    var target = K.boxX + K.boxS / 2;
    K.cols.forEach(function (cx, i) {
      var key = 'button-' + i;
      els.push(text(cx - 0.5, 6.7, 1.0, 0.68, [para([{ t: ABC[i], font: 'en', size: 22, bold: true, color: 'FFFFFF' }])], {
        shape: 'ellipse', fill: BUTTONS[i][0], line: { color: BUTTONS[i][1], w: 3 }, inset: 0, name: 'Button ' + ABC[i], key: key
      }));
      var on = function (a) { return Object.assign({ on: key }, a); };
      var dx = target - cx;
      claws[i].forEach(function (p) {
        p.anims.push(on({ fx: 'path', from: [0, 0], to: [0, D], dur: 900 }));
        p.anims.push(on({ fx: 'path', from: [0, D], to: [0, 0], dur: 900, delay: 900 }));
        if (i === answer) {
          // Over to the box, let go, and back home so the question stays in view.
          p.anims.push(on({ fx: 'path', from: [0, 0], to: [dx, 0], dur: 1200, delay: 1800 }));
          p.anims.push(on({ fx: 'path', from: [dx, 0], to: [0, 0], dur: 1200, delay: 3300 }));
        }
      });
      if (i === answer) {
        // Up with the claw, over to the box, and down into it.
        var into = K.boxY + 0.25 - K.prizeY;
        prizes[i].forEach(function (p) {
          p.anims.push(on({ fx: 'path', from: [0, 0], to: [0, -D], dur: 900, delay: 900 }));
          p.anims.push(on({ fx: 'path', from: [0, -D], to: [dx, -D], dur: 1200, delay: 1800 }));
          p.anims.push(on({ fx: 'path', from: [dx, -D], to: [dx, into], dur: 600, delay: 3000 }));
        });
        good.anims.push(on({ fx: 'fade', delay: 3400 }));
      } else {
        prizes[i].forEach(function (p) { p.anims.push(on({ fx: 'teeter', delay: 900 })); });
        again.anims.push(on({ fx: 'fade', delay: 1000 }));
        again.anims.push(on({ fx: 'fadeOut', delay: 2600 }));
      }
    });
    return withCredit({ module: 'game-claw', label: '夹娃娃 ' + w.zh, bg: 'B8506E', els: els }, { x: 8.8, y: 0.88, w: 4.2, align: 'r', color: 'C99AA8' });
  }

  function tianzige(x, y, s, name, charText, charColor, fonts) {
    var els = [box(x, y, s, s, { fill: 'FFFFFF', line: { color: C.grid, w: 2 }, name: name })];
    els.push(line(x + s / 2, y, x + s / 2, y + s, C.gridSoft, 1, 'dash'));
    els.push(line(x, y + s / 2, x + s, y + s / 2, C.gridSoft, 1, 'dash'));
    if (charText) els.push(text(x, y, s, s, [para(mix(charText, Math.round(s * 72 * 0.78), charColor || C.ink), 'ctr', { lineSpacing: 0.9 })], { inset: 0, name: name + ' character' }));
    return els;
  }

  function strokes(d, o, ctx) {
    var images = (ctx && ctx.strokeImages) || {};
    return d.chars.map(function (c) {
      var els = header('笔顺 Stroke order', '笔顺与笔记 Stroke order & notes', C.dark);
      els = els.concat(tianzige(0.7, 1.85, 3.4, 'Big grid', c.zh, C.dark));
      var info = [];
      if (clean(c.py)) info.push(para([{ t: c.py, font: 'py', size: 40, color: C.red }], 'l'));
      if (clean(c.en)) info.push(para(mix(c.en, fit(c.en, 3.4, 0.6, 22, { maxLines: 2 }), C.muted), 'l'));
      var counted = images[c.zh];
      if (counted && counted.count) info.push(para(mix('共 ' + counted.count + ' 画 · ' + counted.count + ' strokes', 16, C.muted), 'l', { spaceBefore: 4 }));
      if (info.length) els.push(text(0.7, 5.3, 3.4, 1.5, info, { anchor: 't', name: 'Pinyin and meaning' }));
      var img = images[c.zh];
      var area = { x: 4.55, y: 1.85, w: 8.2, h: 3.4 };
      if (img && img.data) {
        var a = img.w / img.h;
        var w = Math.min(area.w, area.h * a);
        var h = w / a;
        els.push({ type: 'image', x: area.x, y: area.y + (area.h - h) / 2, w: w, h: h, data: img.data, ext: 'png', src: img.src, name: 'Stroke order ' + c.zh, descr: c.zh + ' stroke order' });
      } else {
        els.push(text(area.x, area.y, area.w, area.h, [
          para(mix('暂无「' + c.zh + '」的笔顺图', 24, C.muted)),
          para(mix('Stroke-order data is not available for this character. Write the order on the board.', 14, C.muted))
        ], { shape: 'roundRect', radius: 0.06, fill: 'F4F1E8', line: { color: C.cardLine, w: 1.5, dash: 'dash' }, name: 'Stroke order missing' }));
      }
      // Practice row: one traceable character, then empty boxes.
      var s = 1.25;
      var gap = 0.18;
      for (var k = 0; k < 6; k++) {
        els = els.concat(tianzige(4.55 + k * (s + gap), 5.55, s, 'Practice ' + (k + 1), k === 0 ? c.zh : '', 'C9C9C9'));
      }
      return { module: 'strokes', label: '笔顺 ' + c.zh, els: els.concat(footer(d.lessonTitle)), missingStrokes: !(img && img.data) };
    });
  }

  var BUILDERS = {
    cover: cover, 'dn-radical': radical, 'dn-copy': copy, 'dn-picture': picture, 'dn-partner': partner, 'dn-writing': writing,
    'new-words': newWords, review: review, 'game-missing': missing, 'game-reveal': reveal, 'game-fly': fly, 'game-apple': apples, 'game-claw': claw, strokes: strokes
  };

  function normalize(data) {
    data = data || {};
    return {
      lessonTitle: clean(data.lessonTitle),
      words: (data.words || []).filter(function (w) { return w && clean(w.zh); }).map(function (w) {
        return { zh: clean(w.zh), py: clean(w.py), en: clean(w.en), hex: data.emojiOn && w.emojiBy !== 'none' ? clean(w.hex) : '' };
      }),
      chars: (data.chars || []).filter(function (c) { return c && clean(c.zh); }).map(function (c) { return { zh: clean(c.zh), py: clean(c.py), en: clean(c.en) }; }),
      questions: (data.questions || []).filter(function (q) { return q && clean(q.zh); }),
      patterns: data.patterns || []
    };
  }

  /**
   * Builds the slides for the enabled modules, in the teacher's order.
   * @returns {{ slides: object[], warnings: {module, code, detail}[] }}
   */
  function build(data, ctx) {
    var d = normalize(data);
    var opts = (data && data.opts) || {};
    var order = (data && data.modules) || MODULES.map(function (m) { return { key: m.key, on: true }; });
    var slides = [];
    var warnings = [];
    order.forEach(function (m) {
      if (!m.on || !BUILDERS[m.key]) return;
      var o = Object.assign({}, opts[m.key] || {});
      if (o.instr == null && DEFAULT_INSTR[m.key]) o.instr = DEFAULT_INSTR[m.key];
      var made = BUILDERS[m.key](d, o, ctx || {});
      if (!made.length) warnings.push({ module: m.key, code: 'empty' });
      slides = slides.concat(made);
    });
    if (order.some(function (m) { return m.on && m.key === 'review'; }) && d.words.length > 20) warnings.push({ module: 'review', code: 'crowded', detail: d.words.length });
    if (order.some(function (m) { return m.on && m.key === 'game-missing'; }) && d.words.length > 12) warnings.push({ module: 'game-missing', code: 'first12' });
    slides.forEach(function (s) { if (s.missingStrokes) warnings.push({ module: 'strokes', code: 'nostroke', detail: s.label.replace('笔顺 ', '') }); });
    return { slides: slides, warnings: warnings };
  }

  /** Number of clicks a slide needs (highest animation step). */
  function steps(slide) {
    var max = 0;
    (slide.els || []).forEach(function (el) { (el.anims || []).forEach(function (a) { if (a.step > max) max = a.step; }); });
    return max;
  }

  /** Is an element visible after `step` clicks? Emphasis and motion leave it as it is; an element
      shown only by a trigger starts hidden. */
  var ENTRANCE = /^(appear|fade|fly|fall)$/;
  var EXIT = /^(disappear|fadeOut)$/;
  function visibleAt(el, step) {
    var anims = (el.anims || []).filter(function (a) { return ENTRANCE.test(a.fx) || EXIT.test(a.fx); });
    if (!anims.length) return true;
    var stepped = anims.filter(function (a) { return a.step; }).sort(function (a, b) { return a.step - b.step; });
    var vis = !ENTRANCE.test((stepped[0] || anims[0]).fx);
    stepped.forEach(function (a) { if (a.step <= step) vis = ENTRANCE.test(a.fx); });
    return vis;
  }

  var FAMILY = {
    lessonTitle: '第三课 我的家 · My Family',
    words: [
      { zh: '爸爸', py: 'bàba', en: 'dad' },
      { zh: '妈妈', py: 'māma', en: 'mom' },
      { zh: '哥哥', py: 'gēge', en: 'older brother' },
      { zh: '姐姐', py: 'jiějie', en: 'older sister' },
      { zh: '弟弟', py: 'dìdi', en: 'younger brother' },
      { zh: '妹妹', py: 'mèimei', en: 'younger sister' },
      { zh: '家', py: 'jiā', en: 'family; home' },
      { zh: '口', py: 'kǒu', en: 'measure word for family members' },
      { zh: '有', py: 'yǒu', en: 'to have' },
      { zh: '几', py: 'jǐ', en: 'how many' }
    ],
    questions: [
      { zh: '你家有几口人？', py: 'Nǐ jiā yǒu jǐ kǒu rén?', en: 'How many people are in your family?', pattern: 0, write: true },
      { zh: '你家有谁？', py: 'Nǐ jiā yǒu shéi?', en: 'Who is in your family?', pattern: 1, write: true },
      { zh: '你有哥哥吗？', py: 'Nǐ yǒu gēge ma?', en: 'Do you have an older brother?', pattern: 2, write: false }
    ],
    patterns: [
      { zh: '我家有___口人。', py: 'Wǒ jiā yǒu ___ kǒu rén.', en: 'There are ___ people in my family.' },
      { zh: '我家有___、___和我。', py: 'Wǒ jiā yǒu ___, ___ hé wǒ.', en: 'My family has ___, ___ and me.' },
      { zh: '我有哥哥。/ 我没有哥哥。', py: 'Wǒ yǒu gēge. / Wǒ méiyǒu gēge.', en: 'I have / don’t have an older brother.' }
    ],
    chars: ['爸', '妈', '姐', '弟'],
    picture: { question: '这是谁？', py: 'Zhè shì shéi?', en: 'Who is this?', options: '爸爸、妈妈、姐姐', answer: 'B' }
  };

  var api = {
    FAMILY: FAMILY, TREE_HEX: TREE_HEX, APPLE_HEX: APPLE_HEX, BOX_HEX: BOX_HEX,
    MODULES: MODULES, DEFAULT_INSTR: DEFAULT_INSTR, SW: SW, SH: SH,
    parseLine: parseLine, parseList: parseList, mergeWords: mergeWords, extractChars: extractChars, syllables: syllables,
    splitOptions: splitOptions, fit: fit, build: build, steps: steps, visibleAt: visibleAt
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VocabPptDeck = api;
})(typeof window !== 'undefined' ? window : this);
