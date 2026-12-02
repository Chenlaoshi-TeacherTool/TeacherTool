/* 圣诞节快乐 · 名字涂色页 · Christmas Name Coloring Pages
 * The 8 templates come unchanged from templates.js (window.XN_TEMPLATES).
 * Per page we only touch: #student-name (text, font, size, vertical centring),
 * the sentence-pattern text inside each shape, the title/subtitle/footer wording
 * when the teacher changes the pattern, and fills in the colour version.
 * Shapes, ring and banner positions are never moved. */
(function () {
  'use strict';

  var ZH = window.XN_LANG === 'zh';
  function L(en, zh) { return ZH ? zh : en; }

  var TEMPLATES = window.XN_TEMPLATES || {};
  var IDS = Object.keys(TEMPLATES);
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var STORE_KEY = 'xn-christmas-name-v1';

  // roles of the filled shapes inside one pattern group, in document order:
  // m = main colour (cycles), g = gold, s = silver, w = white
  var META = {
    lights: { zh: '彩灯', en: 'Lights', roles: ['m', 's'] },
    gift: { zh: '礼物盒', en: 'Gifts', roles: ['m', 'm', 'g', 'g', 'g', 'g'] },
    candy: { zh: '糖果', en: 'Candy', roles: ['m', 'm', 'm'] },
    orn: { zh: '圣诞球', en: 'Ornaments', roles: ['g', 'g', 'm'] },
    stock: { zh: '圣诞袜', en: 'Stockings', roles: ['m', 'w'], palette: ['#f4877f', '#7fcf94'] },
    bell: { zh: '铃铛', en: 'Bells', roles: ['g', 'm', 'g', 'g'], palette: ['#ffd75e', '#f4877f', '#7fcf94', '#ffd75e', '#86b7f2'] },
    mitten: { zh: '手套', en: 'Mittens', roles: ['w', 'm', 'm'], fillOpen: true },
    // name wreaths: pictures all round, outlined name on a wide banner, no sentences in the shapes
    mix: { zh: '圣诞大集合', en: 'Christmas Mix', wreath: true },
    snow: { zh: '雪花花环', en: 'Snowflake Wreath', wreath: true, palette: ['#a8d8f5', '#c7e3fb', '#b9e6e0', '#d7cdf5', '#86b7f2'] },
    sweet: { zh: '甜蜜圣诞', en: 'Sweet Christmas', wreath: true },
    winter: { zh: '冬日雪人', en: 'Winter Friends', wreath: true }
  };
  var PALETTE = ['#f4877f', '#7fcf94', '#ffd75e', '#86b7f2', '#f7a8c8', '#b79cf0'];
  var ROLE_FILL = { g: '#f9c74f', s: '#cfd8de', w: '#ffffff' };

  var FONT_STACK_TAIL = "'Noto Sans SC','Noto Sans CJK SC','PingFang SC','Microsoft YaHei',sans-serif";
  var NAME_FONTS = {
    cute: "'ZCOOL KuaiLe'," + FONT_STACK_TAIL,
    plain: FONT_STACK_TAIL,
    // LXGW WenKai TC on Google Fonts also covers simplified characters, so it works for both scripts
    kai: "'LXGW WenKai TC',KaiTi,STKaiti," + FONT_STACK_TAIL
  };
  var NAME_FONT_LOAD = { cute: "900 100px 'ZCOOL KuaiLe'", plain: "900 100px 'Noto Sans SC'", kai: "700 100px 'LXGW WenKai TC'" };
  var PY_FAMILY = "Andika,'Noto Sans',sans-serif"; // single-storey ɑ, like the rest of the site's pinyin
  // name size cap when pinyin also has to fit on the banner (the wreath banner is taller)
  var NAME_MAX_WITH_PY = 62, WREATH_MAX_WITH_PY = 74;

  var DEFAULT_PATTERN = { zh: '我是…', en: 'I am…' };

  var els = {
    names: document.getElementById('xnNames'),
    patterns: document.getElementById('xnPatterns'),
    count: document.getElementById('xnCount'),
    tiles: document.getElementById('xnTiles'),
    reroll: document.getElementById('xnReroll'),
    color: document.getElementById('xnColor'),
    pinyin: document.getElementById('xnPinyin'),
    blank: document.getElementById('xnBlank'),
    pyTip: document.getElementById('xnPyTip'),
    pages: document.getElementById('xnPages'),
    empty: document.getElementById('xnEmpty'),
    pager: document.getElementById('xnPager'),
    prev: document.getElementById('xnPrev'),
    next: document.getElementById('xnNext'),
    pageInfo: document.getElementById('xnPageInfo'),
    status: document.getElementById('xnStatus'),
    print: document.getElementById('xnPrint')
  };

  var state = {
    assign: 'one',
    tpl: 'lights',
    font: 'cute',
    view: 'single',
    color: false,
    pinyin: false,
    blank: false,
    current: 0,
    shuffle: []
  };

  /* ---------- storage (per-viewer convenience only) ---------- */
  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      var s = JSON.parse(raw);
      if (typeof s.names === 'string') els.names.value = s.names;
      if (typeof s.patterns === 'string') els.patterns.value = s.patterns;
      if (['one', 'random', 'rotate'].indexOf(s.assign) >= 0) state.assign = s.assign;
      if (IDS.indexOf(s.tpl) >= 0) state.tpl = s.tpl;
      if (NAME_FONTS[s.font]) state.font = s.font;
      if (s.view === 'all' || s.view === 'single') state.view = s.view;
      state.color = !!s.color;
      state.pinyin = !!s.pinyin;
      state.blank = !!s.blank;
    } catch (e) { /* ignore */ }
  }
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        names: els.names.value, patterns: els.patterns.value, assign: state.assign,
        tpl: state.tpl, font: state.font, view: state.view, color: state.color, pinyin: state.pinyin, blank: state.blank
      }));
    } catch (e) { /* ignore */ }
  }

  /* ---------- input parsing ---------- */
  // each line: 名字  or  名字 | pīn yīn  (the part after | fixes the name's pinyin)
  function readNames() {
    return els.names.value.split(/\r?\n/).map(function (line) {
      var parts = line.split(/[|｜]/);
      return { name: (parts[0] || '').trim(), py: parts.slice(1).join(' ').trim() };
    }).filter(function (n) { return n.name; });
  }
  function withEllipsis(s) {
    s = s.trim();
    if (!s) return s;
    if (/(…|\.\.\.|_+|＿+|。|！|？|!|\?|：|:)$/.test(s)) return s.replace(/\.\.\.$/, '…');
    return s + '…';
  }
  function readPatterns() {
    var lines = els.patterns.value.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    var out = lines.map(function (line) {
      var parts = line.split(/[|｜]/);
      return { zh: withEllipsis(parts[0] || ''), en: withEllipsis(parts.slice(1).join(' ').trim()) };
    }).filter(function (p) { return p.zh || p.en; });
    return out.length ? out : [DEFAULT_PATTERN];
  }
  function isDefaultPatterns(list) {
    return list.length === 1 && list[0].zh === DEFAULT_PATTERN.zh && list[0].en === DEFAULT_PATTERN.en;
  }

  /* ---------- template parsing + measurement ---------- */
  var parsed = {};
  function templateRoot(id) {
    if (!parsed[id]) {
      var doc = new DOMParser().parseFromString(TEMPLATES[id], 'image/svg+xml');
      parsed[id] = doc.documentElement;
    }
    return parsed[id];
  }

  function textParts(svg) {
    var texts = Array.prototype.slice.call(svg.querySelectorAll('text'));
    var out = { name: null, title: null, sub: null, footer: null, pairs: [] };
    texts.forEach(function (t) {
      var fs = t.getAttribute('font-size');
      if (t.id === 'student-name') out.name = t;
      else if (fs === '26') out.title = t;
      else if (fs === '13') out.sub = t;
      else if (fs === '10.5') out.footer = t;
      else if (fs === '9.5') out.pairs.push({ zh: t, en: null });
      else if (fs === '7' && out.pairs.length) out.pairs[out.pairs.length - 1].en = t;
    });
    return out;
  }
  function groupFor(textEl) {
    var n = textEl.previousElementSibling;
    while (n && n.tagName.toLowerCase() !== 'g') n = n.previousElementSibling;
    return n;
  }
  function filledShapes(g) {
    return Array.prototype.slice.call(g.children).filter(function (c) {
      var f = c.getAttribute('fill');
      return f && f !== 'none';
    });
  }

  // For every shape in a template: how wide the inside is along horizontal lines
  // around the pattern text (sampled every 1 unit from -70 to +40 of the zh baseline).
  var geometry = {};
  var measureHost = null, fitHost = null;
  function makeHost() {
    var host = document.createElement('div');
    host.className = 'xn-measure';
    host.setAttribute('aria-hidden', 'true');
    document.body.appendChild(host);
    return host;
  }
  var DY_MIN = -70, DY_MAX = 40; // tall enough to reach the top of every shape
  function shapeGeometry(id) {
    if (geometry[id]) return geometry[id];
    if (!measureHost) measureHost = makeHost();
    var svg = document.importNode(templateRoot(id), true);
    svg.setAttribute('width', '612');
    svg.setAttribute('height', '792');
    measureHost.innerHTML = '';
    measureHost.appendChild(svg);
    var parts = textParts(svg);
    var result = parts.pairs.map(function (pair) {
      var g = groupFor(pair.zh);
      var shapes = g ? filledShapes(g) : [];
      // decorative lines drawn on the shape (bell highlights etc.): keep text a few units off them
      var lines = g ? Array.prototype.slice.call(g.children).filter(function (c) {
        var open = c.tagName.toLowerCase() === 'path' && !/z\s*$/i.test(c.getAttribute('d') || '');
        return (open || c.getAttribute('fill') === 'none') && c.getAttribute('stroke') && c.isPointInStroke;
      }) : [];
      lines.forEach(function (l) { l.setAttribute('stroke-width', String((parseFloat(l.getAttribute('stroke-width')) || 1) + 7)); });
      // only the main body (the biggest filled shape): bulb screws, stocking cuffs and bows are too small to write on
      if (shapes.length > 1) {
        var area = function (sh) { try { var bb = sh.getBBox(); return bb.width * bb.height; } catch (e) { return 0; } };
        shapes = [shapes.reduce(function (best, sh) { return area(sh) > area(best) ? sh : best; })];
      }
      var x = parseFloat(pair.zh.getAttribute('x'));
      var y = parseFloat(pair.zh.getAttribute('y'));
      var textM = pair.zh.getCTM();
      var inv = shapes.map(function (s) { return s.getCTM().inverse().multiply(textM); });
      var lineInv = lines.map(function (l) { return l.getCTM().inverse().multiply(textM); });
      function onLine(px, py) {
        for (var j = 0; j < lines.length; j++) {
          try { if (lines[j].isPointInStroke(new DOMPoint(px, py).matrixTransform(lineInv[j]))) return true; } catch (e) { /* skip */ }
        }
        return false;
      }
      function inside(px, py) {
        if (lines.length && onLine(px, py)) return false;
        for (var i = 0; i < shapes.length; i++) {
          var p = new DOMPoint(px, py).matrixTransform(inv[i]);
          try { if (shapes[i].isPointInFill(p)) return true; } catch (e) { /* old browsers */ return true; }
        }
        return false;
      }
      function halfWidth(py, dir) {
        var d = 0, step = 2;
        while (d < 140 && inside(x + dir * (d + step), py)) d += step;
        // refine in half-unit steps (at most step / 0.5 tries)
        for (var k = 0; k < step / 0.5 && inside(x + dir * (d + 0.5), py); k++) d += 0.5;
        return d;
      }
      var widths = {};
      for (var dy = DY_MIN; dy <= DY_MAX; dy++) {
        var py = y + dy;
        if (!inside(x, py)) { widths[dy] = 0; continue; }
        // text is centred, so the usable width is twice the shorter side
        widths[dy] = 2 * Math.min(halfWidth(py, -1), halfWidth(py, 1));
      }
      return { x: x, y: y, widths: widths };
    });
    measureHost.innerHTML = '';
    geometry[id] = result;
    return result;
  }
  function usableWidth(geo, top, bottom) {
    var a = Math.max(DY_MIN, Math.floor(top - geo.y)), b = Math.min(DY_MAX, Math.ceil(bottom - geo.y));
    if (top - geo.y < DY_MIN || bottom - geo.y > DY_MAX) return 0;
    var w = Infinity;
    for (var d = a; d <= b; d++) w = Math.min(w, geo.widths[d]);
    return w === Infinity ? 0 : w - 7; // 2.6 stroke each side + breathing room
  }

  /* ---------- text measuring (canvas, same fonts as the SVG) ---------- */
  var ctx = document.createElement('canvas').getContext('2d');
  function textWidth(str, weight, size, family) {
    ctx.font = weight + ' ' + size + 'px ' + family;
    return ctx.measureText(str).width;
  }

  /* ---------- pinyin ---------- */
  function isHan(ch) { return /[㐀-鿿豈-﫿]/.test(ch); }
  // one syllable per character of `text` ('' for anything that is not a Chinese character)
  function charSyllables(text, override) {
    var core = window.ChenWordlist;
    var chars = Array.from(text);
    var han = chars.filter(isHan).length;
    if (!han || !core) return null;
    var out = chars.map(function () { return ''; });
    if (override) {
      var given = override.trim().split(/\s+/);
      if (given.length !== han && core.splitPinyin) { try { given = core.splitPinyin(override.replace(/\s+/g, '')) || given; } catch (e) { /* keep */ } }
      if (given.length === han) {
        var k = 0;
        chars.forEach(function (ch, i) { if (isHan(ch)) out[i] = given[k++]; });
        return out;
      }
    }
    var i = 0;
    while (i < chars.length) {
      if (!isHan(chars[i])) { i++; continue; }
      var j = i;
      while (j < chars.length && isHan(chars[j])) j++;
      var py = '';
      try { py = core.toPinyin(chars.slice(i, j).join(''), { spaced: true }); } catch (e) { py = ''; }
      var syl = py.trim().split(/\s+/).filter(Boolean);
      for (var m = i; m < j; m++) {
        if (syl.length === j - i) out[m] = syl[m - i];
        else { try { out[m] = core.toPinyin(chars[m]); } catch (e) { out[m] = ''; } } // 儿化 etc.: char by char
      }
      i = j;
    }
    return out;
  }
  // width of a pinyin row once placeRuby has spaced it out (syllables + the gaps between them)
  function pyWidth(syls, size, weight) {
    if (!syls) return 0;
    var list = syls.filter(Boolean);
    var w = 0;
    list.forEach(function (py) { w += textWidth(py, weight || 400, size, PY_FAMILY); });
    return w + Math.max(0, list.length - 1) * size * 0.35;
  }
  // Put each syllable centred over its character; push apart any that would touch, then re-centre.
  function placeRuby(textEl, syls, from, baseY, pySize, weight, fill, bounds) {
    var items = [];
    syls.forEach(function (py, i) {
      if (!py) return;
      var ext;
      try { ext = textEl.getExtentOfChar(from + i); } catch (e) { return; }
      items.push({ py: py, cx: ext.x + ext.width / 2, w: textWidth(py, weight, pySize, PY_FAMILY) });
    });
    if (!items.length) return [];
    var before = (items[0].cx + items[items.length - 1].cx) / 2;
    var gap = pySize * 0.35;
    for (var k = 1; k < items.length; k++) {
      var minC = items[k - 1].cx + items[k - 1].w / 2 + gap + items[k].w / 2;
      if (items[k].cx < minC) items[k].cx = minC;
    }
    var shift = before - (items[0].cx + items[items.length - 1].cx) / 2;
    if (bounds) { // keep the whole row inside the shape
      var lo = items[0].cx - items[0].w / 2 + shift, hi = items[items.length - 1].cx + items[items.length - 1].w / 2 + shift;
      if (hi - lo <= bounds.max - bounds.min) {
        if (lo < bounds.min) shift += bounds.min - lo;
        else if (hi > bounds.max) shift -= hi - bounds.max;
      }
    }
    var anchor = textEl;
    return items.map(function (it) {
      var t = document.createElementNS(SVG_NS, 'text');
      t.setAttribute('class', 'xn-py');
      t.setAttribute('x', (it.cx + shift).toFixed(2));
      t.setAttribute('y', baseY.toFixed(2));
      t.setAttribute('font-family', PY_FAMILY);
      t.setAttribute('font-size', pySize.toFixed(2));
      if (weight !== 400) t.setAttribute('font-weight', String(weight));
      t.setAttribute('text-anchor', 'middle');
      t.setAttribute('fill', fill);
      t.setAttribute('text-rendering', 'geometricPrecision');
      t.textContent = it.py;
      anchor.parentNode.insertBefore(t, anchor.nextSibling);
      anchor = t;
      return { el: t, left: it.cx + shift - it.w / 2, right: it.cx + shift + it.w / 2 };
    });
  }

  /* ---------- pattern layout inside one shape ---------- */
  function splitTwo(str) {
    var chars = Array.from(str);
    if (/\s/.test(str)) {
      var mid = str.length / 2, best = -1;
      str.replace(/\s/g, function (m, i) { if (best < 0 || Math.abs(i - mid) < Math.abs(best - mid)) best = i; return m; });
      if (best > 0) return [str.slice(0, best).trim(), str.slice(best).trim()];
    }
    var cut = Math.ceil(chars.length / 2);
    return [chars.slice(0, cut).join(''), chars.slice(cut).join('')];
  }
  // The sentence starter sits small at the top of each shape, so the rest is free for writing.
  // Tries "我想… I want…" on one line, then Chinese over English; centred layout is the last resort.
  function layoutPattern(geo, zh, en, withPy) {
    // start where the shape has opened up (skips narrow necks such as the bulb's, when the shape points down)
    var widest = 0, first = null;
    for (var d0 = DY_MIN; d0 <= DY_MAX; d0++) widest = Math.max(widest, geo.widths[d0] || 0);
    for (var d = DY_MIN; d <= DY_MAX; d++) if (geo.widths[d] >= widest * 0.45) { first = d; break; }
    if (first !== null && zh) {
      var zhW = function (str, size) { return textWidth(str, 700, size, FONT_STACK_TAIL); };
      var enW = function (str, size) { return textWidth(str, 400, size, FONT_STACK_TAIL); };
      var syls = withPy ? charSyllables(zh) : null;
      var shapeTop = geo.y + first + 2.5;
      var lastStart = geo.y - 4; // never lower than about where the old text began
      for (var size = 7.5; size >= 5.5; size -= 0.25) {
        var pyS = Math.max(3.5, Math.round(size * 0.55 * 4) / 4);
        var pyRow = syls ? pyS * 0.95 + size * 0.08 : 0;
        var enSize = Math.round(size * 0.8 * 4) / 4;
        var gap = size * 0.5;
        var wz = zhW(zh, size), we = en ? enW(en, enSize) : 0;
        var pw = syls ? pyWidth(syls, pyS) : 0;
        for (var t = shapeTop; t <= lastStart; t += 1) {
          var b = t + pyRow + size * 0.92, pb = t + pyS * 0.8;
          if (syls && pw > usableWidth(geo, pb - pyS * 0.9, pb + pyS * 0.25)) continue;
          var room = usableWidth(geo, b - size * 0.88, b + size * 0.12);
          // one line: 我想… I want…
          var total = wz + (en ? gap + we : 0);
          if (total <= room) {
            var left = geo.x - total / 2;
            return { top: true, size: size, lines: [zh], baselines: [b], zhX: left + wz / 2,
              en: en ? { size: enSize, y: b, x: left + wz + gap + we / 2 } : null,
              syls: [syls], pyBaselines: [pb], pySize: pyS };
          }
          // two lines: Chinese, then English underneath
          if (en && wz <= room) {
            var eb = b + enSize * 1.2;
            if (we <= usableWidth(geo, eb - enSize * 0.75, eb + enSize * 0.22)) {
              return { top: true, size: size, lines: [zh], baselines: [b], zhX: geo.x,
                en: { size: enSize, y: eb, x: geo.x }, syls: [syls], pyBaselines: [pb], pySize: pyS };
            }
          }
        }
      }
      // a long starter: Chinese on two lines, English underneath, still at the top
      if (Array.from(zh).length >= 4) {
        var two = splitTwo(zh);
        var twoSyls = two.map(function (l) { return withPy ? charSyllables(l) : null; });
        for (var s2 = 7; s2 >= 5.5; s2 -= 0.25) {
          var pyS2 = Math.max(3.5, Math.round(s2 * 0.55 * 4) / 4);
          var pyRow2 = withPy ? pyS2 * 0.95 + s2 * 0.08 : 0;
          var lh2 = s2 * 1.12 + pyRow2;
          var en2 = Math.round(s2 * 0.8 * 4) / 4;
          for (var t2 = shapeTop; t2 <= lastStart; t2 += 1) {
            var ok = true, bl = [], pbl = [];
            for (var li = 0; li < 2 && ok; li++) {
              var b2 = t2 + lh2 * li + pyRow2 + s2 * 0.92, pb2 = t2 + lh2 * li + pyS2 * 0.8;
              if (zhW(two[li], s2) > usableWidth(geo, b2 - s2 * 0.88, b2 + s2 * 0.12)) ok = false;
              if (twoSyls[li] && pyWidth(twoSyls[li], pyS2) > usableWidth(geo, pb2 - pyS2 * 0.9, pb2 + pyS2 * 0.25)) ok = false;
              bl.push(b2); pbl.push(pb2);
            }
            var eb2 = bl[1] + en2 * 1.2;
            if (ok && en && enW(en, en2) > usableWidth(geo, eb2 - en2 * 0.75, eb2 + en2 * 0.22)) ok = false;
            if (ok) return { top: true, size: s2, lines: two, baselines: bl, zhX: geo.x,
              en: en ? { size: en2, y: eb2, x: geo.x } : null, syls: twoSyls, pyBaselines: pbl, pySize: pyS2 };
          }
        }
      }
      if (withPy) { var noPy = layoutPattern(geo, zh, en, false); if (noPy.top) return noPy; }
    }
    return layoutCentered(geo, zh, en, withPy);
  }
  function layoutCentered(geo, zh, en, withPy) {
    var c = geo.y + 1.5; // vertical centre of the original 我是… / I am… block
    var zhW = function (s, size) { return textWidth(s, 700, size, FONT_STACK_TAIL); };
    var enW = function (s, size) { return textWidth(s, 400, size, FONT_STACK_TAIL); };
    function attempt(size, lines) {
      var zhLines = !zh ? [] : (lines === 2 ? splitTwo(zh) : [zh]);
      var syls = zhLines.map(function (l) { return withPy ? charSyllables(l) : null; });
      var hasPy = syls.some(Boolean);
      var pyS = Math.max(3.5, Math.round(size * 0.55 * 4) / 4);
      var pyRow = hasPy ? pyS * 0.95 + size * 0.08 : 0;
      var lh = size * 1.12 + pyRow;
      var enSize = en ? Math.max(5, Math.round(size * 0.74 * 4) / 4) : 0;
      var total = zhLines.length * lh + (en ? enSize * 1.25 : 0);
      var top = c - total / 2;
      var baselines = [], pyBaselines = [];
      for (var i = 0; i < zhLines.length; i++) {
        var b = top + lh * i + pyRow + size * 0.92;
        if (zhW(zhLines[i], size) > usableWidth(geo, b - size * 0.88, b + size * 0.12)) return null;
        baselines.push(b);
        var pb = top + lh * i + pyS * 0.8;
        if (syls[i] && pyWidth(syls[i], pyS) > usableWidth(geo, pb - pyS * 0.9, pb + pyS * 0.25)) return null;
        pyBaselines.push(pb);
      }
      var enLayout = null;
      if (en) {
        var eb = top + zhLines.length * lh + enSize * 1.05;
        var room = usableWidth(geo, eb - enSize * 0.75, eb + enSize * 0.22);
        var s = enSize;
        while (s > 4 && enW(en, s) > room) s -= 0.25;
        if (enW(en, s) > room) return null;
        enLayout = { size: s, y: eb };
      }
      return { size: size, lines: zhLines, baselines: baselines, en: enLayout, syls: syls, pyBaselines: pyBaselines, pySize: pyS };
    }
    var s, r;
    for (s = 9.5; s >= 8; s -= 0.25) if ((r = attempt(s, 1))) return r;
    if (zh && Array.from(zh).length >= 4) for (s = 9.5; s >= 6.5; s -= 0.25) if ((r = attempt(s, 2))) return r;
    for (s = 7.75; s >= 5; s -= 0.25) if ((r = attempt(s, 1))) return r;
    if (withPy && (r = layoutCentered(geo, zh, en, false))) return r; // no room for pinyin in this shape: leave it out
    return attempt(5, Array.from(zh).length >= 4 ? 2 : 1) || { size: 5, lines: [zh], baselines: [c + 2], en: en ? { size: 4, y: c + 8 } : null, syls: [] };
  }

  function setLines(textEl, x, lines, baselines) {
    while (textEl.firstChild) textEl.removeChild(textEl.firstChild);
    if (lines.length === 1) {
      textEl.textContent = lines[0];
      textEl.setAttribute('y', baselines[0].toFixed(1));
      return;
    }
    textEl.setAttribute('y', baselines[0].toFixed(1));
    lines.forEach(function (line, i) {
      var t = document.createElementNS(SVG_NS, 'tspan');
      t.setAttribute('x', x.toFixed(1));
      t.setAttribute('y', baselines[i].toFixed(1));
      t.textContent = line;
      textEl.appendChild(t);
    });
  }

  function applyPatterns(svg, id, parts, patterns) {
    if (!parts.pairs.length) return; // name wreaths have no sentences in the shapes
    if (state.blank) { // empty shapes: students write whatever the teacher asks
      parts.pairs.forEach(function (pair) { pair.zh.textContent = ''; if (pair.en) pair.en.textContent = ''; });
      parts.title.textContent = (parts.title.textContent.split(' · ')[0] || '').trim();
      parts.sub.textContent = (parts.sub.textContent.split(' · ')[0] || '').trim();
      return;
    }
    var isDefault = isDefaultPatterns(patterns);
    var geo = shapeGeometry(id);
    var cache = {};
    parts.pairs.forEach(function (pair, i) {
      var p = patterns[i % patterns.length];
      var g = geo[i];
      var key = i + '|' + p.zh + '|' + p.en;
      var lay = cache[key] || (cache[key] = layoutPattern(g, p.zh, p.en, state.pinyin));
      pair.zh.setAttribute('font-size', String(lay.size));
      pair.zh.setAttribute('x', (lay.zhX != null ? lay.zhX : g.x).toFixed(1));
      setLines(pair.zh, g.x, lay.lines.length ? lay.lines : [''], lay.baselines.length ? lay.baselines : [g.y]);
      var from = 0;
      (lay.syls || []).forEach(function (syl, li) {
        if (syl) {
          var pb = lay.pyBaselines[li];
          var room = usableWidth(g, pb - lay.pySize * 0.9, pb + lay.pySize * 0.25);
          placeRuby(pair.zh, syl, from, pb, lay.pySize, 400, '#444', { min: g.x - room / 2, max: g.x + room / 2 });
        }
        from += lay.lines[li].length;
      });
      if (pair.en) {
        if (lay.en) {
          pair.en.textContent = p.en;
          pair.en.setAttribute('font-size', String(lay.en.size));
          pair.en.setAttribute('y', lay.en.y.toFixed(1));
          pair.en.setAttribute('x', (lay.en.x != null ? lay.en.x : g.x).toFixed(1));
        } else {
          pair.en.textContent = '';
        }
      }
    });

    if (isDefault) return;
    var themeZh = (parts.title.textContent.split(' · ')[0] || '').trim();
    var themeEn = (parts.sub.textContent.split(' · ')[0] || '').trim();
    if (patterns.length === 1) {
      var p0 = patterns[0];
      parts.title.textContent = p0.zh ? themeZh + ' · ' + p0.zh.replace(/…$/, '……') : themeZh;
      parts.sub.textContent = p0.en ? themeEn + ' · ' + p0.en : themeEn;
    } else {
      parts.title.textContent = themeZh;
      parts.sub.textContent = themeEn;
    }
    parts.footer.textContent = '中间写上你的名字，在每个图案里把句子写完整，涂上颜色，剪下来贴在窗户上！';
  }

  /* ---------- name fitting ---------- */
  function fitName(nameEl, entry, fontKey, id) {
    var name = entry.name;
    var family = NAME_FONTS[fontKey];
    var maxW = parseFloat(nameEl.getAttribute('data-max-width'));
    var maxSize = parseFloat(nameEl.getAttribute('data-max-size'));
    // banner centre, from the template's own full-size position (446 → 410, 456 → 418)
    var cy = parseFloat(nameEl.getAttribute('y')) - maxSize * 0.36;
    // wreath templates draw the name twice: a thick dark outline underneath, the white letters on top
    var outline = nameEl.previousElementSibling;
    if (!(outline && outline.tagName.toLowerCase() === 'text' && outline.getAttribute('fill') === 'none')) outline = null;
    var syls = state.pinyin ? charSyllables(name, entry.py) : null;
    if (syls) maxSize = Math.min(maxSize, META[id] && META[id].wreath ? WREATH_MAX_WITH_PY : NAME_MAX_WITH_PY);
    var spacing = parseFloat(nameEl.getAttribute('letter-spacing')) || 0;
    var stroke = Math.max(parseFloat(nameEl.getAttribute('stroke-width')) || 0, outline ? parseFloat(outline.getAttribute('stroke-width')) || 0 : 0);
    var n = Array.from(name).length;
    function width(size) { return textWidth(name, 900, size, family) + spacing * n + stroke; }
    var size = maxSize;
    var w = width(size);
    if (w > maxW) {
      // width grows linearly with size apart from the fixed letter-spacing + stroke
      var fixed = spacing * n + stroke;
      size = maxSize * (maxW - fixed) / (w - fixed);
      while (size > 4 && width(size) > maxW) size -= 0.5;
      size = Math.floor(size * 2) / 2;
    }
    nameEl.textContent = name;
    nameEl.setAttribute('font-family', family);
    nameEl.setAttribute('font-size', String(size));
    // no font hinting: the name keeps the same width in the small preview, in print and in the PNG
    nameEl.setAttribute('text-rendering', 'geometricPrecision');
    // canvas and SVG (and screen vs print scale) can differ by a unit or two: check the real width (plus the outline)
    try {
      var guard = 0;
      while (size > 4 && nameEl.getBBox().width + Math.max(3, stroke) > maxW && guard++ < 40) {
        size -= 0.5;
        nameEl.setAttribute('font-size', String(size));
      }
    } catch (e) { /* not rendered: keep the canvas estimate */ }
    var fullSize = parseFloat(nameEl.getAttribute('data-max-size'));
    var nameStroke0 = parseFloat(nameEl.getAttribute('stroke-width')) || 0;
    var outlineStroke0 = outline ? parseFloat(outline.getAttribute('stroke-width')) || 0 : 0;
    function syncOutline() {
      if (!outline) return;
      outline.textContent = name;
      ['font-family', 'font-size', 'y', 'text-rendering'].forEach(function (a) { outline.setAttribute(a, nameEl.getAttribute(a)); });
      // a smaller name gets a proportionally thinner outline, so busy characters (娜, 赢…) don't fill in
      var k = Math.min(1, parseFloat(nameEl.getAttribute('font-size')) / fullSize);
      outline.setAttribute('stroke-width', (outlineStroke0 * k).toFixed(2));
      nameEl.setAttribute('stroke-width', (nameStroke0 * k).toFixed(2));
    }
    if (!syls) {
      // keep a smaller name vertically centred on the banner (at full size this is the template's own y)
      nameEl.setAttribute('y', (cy + size * 0.36).toFixed(1));
      syncOutline();
      return size;
    }
    // pinyin row + name, centred together on the banner
    var pySize = Math.min(19, Math.max(8, size * 0.3));
    for (var tries = 0; tries < 12; tries++) {
      var total = pySize * 0.85 + size * 0.12 + size;
      var top = cy - total / 2;
      nameEl.setAttribute('y', (top + pySize * 0.85 + size * 0.12 + size * 0.88).toFixed(1));
      syncOutline();
      var placed = placeRuby(nameEl, syls, 0, top + pySize * 0.8, pySize, 700, '#222');
      if (!placed.length) break;
      var left = Math.min.apply(null, placed.map(function (q) { return q.left; }));
      var right = Math.max.apply(null, placed.map(function (q) { return q.right; }));
      if (right - left <= maxW - 3 || pySize <= 6) break;
      placed.forEach(function (q) { q.el.remove(); });
      pySize -= 1;
    }
    return size;
  }

  /* ---------- colour version ---------- */
  function applyColor(svg, id) {
    var meta = META[id];
    var palette = meta.palette || PALETTE;
    if (meta.wreath) { applyWreathColor(svg, palette); return; }
    var groups = Array.prototype.slice.call(svg.children).filter(function (c) { return c.tagName.toLowerCase() === 'g'; });
    groups.forEach(function (g, gi) {
      var main = palette[gi % palette.length];
      filledShapes(g).forEach(function (s, si) {
        var d = s.getAttribute('d');
        if (!meta.fillOpen && s.tagName.toLowerCase() === 'path' && d && !/z\s*$/i.test(d.trim())) { s.setAttribute('fill', 'none'); return; }
        var role = meta.roles[si] || 'm';
        s.setAttribute('fill', role === 'm' ? main : ROLE_FILL[role]);
      });
    });
    Array.prototype.slice.call(svg.children).forEach(function (c) {
      var tag = c.tagName.toLowerCase();
      if (tag === 'polygon' && c.getAttribute('fill') === '#fff') c.setAttribute('fill', '#ffd34d');
      if (tag === 'path' && c.getAttribute('fill') === '#fff') c.setAttribute('fill', '#fff6dc'); // banner
    });
    var name = svg.querySelector('#student-name');
    name.setAttribute('fill', '#e53935');
    name.setAttribute('paint-order', 'stroke'); // outline under the fill so the red stays visible
  }

  // Wreaths mix many different pictures, so colour them by position: each picture's shapes take
  // turns through the palette, the wreath ring turns green and the name red.
  function applyWreathColor(svg, palette) {
    var groups = Array.prototype.slice.call(svg.children).filter(function (c) { return c.tagName.toLowerCase() === 'g'; });
    groups.forEach(function (g, gi) {
      Array.prototype.forEach.call(g.querySelectorAll('*'), function (s, si) {
        if (s.getAttribute('fill') === '#fff') s.setAttribute('fill', palette[(gi * 2 + si) % palette.length]);
      });
    });
    Array.prototype.slice.call(svg.children).forEach(function (c) {
      var tag = c.tagName.toLowerCase();
      if (tag === 'polygon' && c.getAttribute('fill') === '#fff') c.setAttribute('fill', '#ffd34d'); // little stars
      if (tag === 'path' && c.getAttribute('fill') === '#fff') c.setAttribute('fill', '#fff6dc'); // banner
      if (tag === 'circle' && c.getAttribute('stroke') === '#fff') c.setAttribute('stroke', '#7fcf94'); // wreath ring
    });
    var name = svg.querySelector('#student-name');
    name.setAttribute('fill', '#e53935');
    name.setAttribute('stroke', '#e53935');
  }

  /* ---------- building pages ---------- */
  function shuffledFor(count) {
    while (state.shuffle.length < count) {
      var prev = state.shuffle[state.shuffle.length - 1];
      var pick;
      do { pick = IDS[Math.floor(Math.random() * IDS.length)]; } while (pick === prev && IDS.length > 1);
      state.shuffle.push(pick);
    }
    return state.shuffle;
  }
  function templateFor(i) {
    if (state.assign === 'rotate') return IDS[i % IDS.length];
    if (state.assign === 'random') return shuffledFor(i + 1)[i];
    return state.tpl;
  }

  function buildSvg(id, entry, patterns) {
    var svg = document.importNode(templateRoot(id), true);
    var parts = textParts(svg);
    if (!fitHost) fitHost = makeHost();
    fitHost.appendChild(svg); // rendered (but invisible) so the name width can be checked
    fitName(parts.name, entry, state.font, id);
    applyPatterns(svg, id, parts, patterns);
    if (state.color) applyColor(svg, id);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', entry.name);
    return svg;
  }

  function safeFile(s) { return s.replace(/[\\/:*?"<>|\s]+/g, '_'); }

  var pagesData = [];
  function render() {
    var names = readNames();
    var patterns = readPatterns();
    els.count.textContent = names.length
      ? L(names.length + (names.length === 1 ? ' student · 1 page' : ' students · ' + names.length + ' pages'), names.length + ' 个学生 · ' + names.length + ' 页')
      : '';
    els.print.disabled = !names.length;
    els.empty.hidden = !!names.length;
    els.pages.hidden = !names.length;
    els.pager.hidden = state.view !== 'single' || names.length < 2;
    els.pages.classList.toggle('is-single', state.view === 'single');

    var frag = document.createDocumentFragment();
    pagesData = names.map(function (entry, i) {
      var name = entry.name;
      var id = templateFor(i);
      var card = document.createElement('figure');
      card.className = 'xn-card';
      card.dataset.index = String(i);
      var bar = document.createElement('figcaption');
      bar.className = 'xn-card-bar';
      var label = document.createElement('span');
      label.className = 'xn-card-name';
      label.textContent = (i + 1) + '. ' + name + ' ';
      var small = document.createElement('small');
      small.textContent = L(META[id].en, META[id].zh);
      label.appendChild(small);
      var actions = document.createElement('span');
      actions.className = 'xn-card-actions';
      actions.innerHTML = '<button type="button" class="xn-dl" data-dl="png">⬇ PNG</button><button type="button" class="xn-dl" data-dl="svg">⬇ SVG</button>';
      bar.appendChild(label);
      bar.appendChild(actions);
      var sheet = document.createElement('div');
      sheet.className = 'xn-sheet';
      sheet.appendChild(buildSvg(id, entry, patterns));
      card.appendChild(bar);
      card.appendChild(sheet);
      frag.appendChild(card);
      return { name: name, id: id, card: card };
    });
    els.pages.innerHTML = '';
    els.pages.appendChild(frag);
    if (state.current >= pagesData.length) state.current = Math.max(0, pagesData.length - 1);
    showCurrent();
  }

  function showCurrent() {
    pagesData.forEach(function (p, i) { p.card.classList.toggle('is-current', i === state.current); });
    els.pageInfo.textContent = pagesData.length ? (state.current + 1) + ' / ' + pagesData.length : '0 / 0';
    els.prev.disabled = state.current <= 0;
    els.next.disabled = state.current >= pagesData.length - 1;
  }
  function go(delta) {
    var n = Math.min(Math.max(0, state.current + delta), pagesData.length - 1);
    if (n !== state.current) { state.current = n; showCurrent(); }
  }

  /* ---------- fonts ---------- */
  var PY_SAMPLE = 'abcdefghijklmnopqrstuvwxyzāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü';
  function fontsFor(names, patterns) {
    var nameText = names.map(function (n) { return n.name; }).join('') || '名字';
    var patText = patterns.map(function (p) { return p.zh + p.en; }).join('') + '圣诞彩灯礼物盒雪花糖果球袜铃铛手套我是中间写上你的名字在每个图案里把句子完整涂颜色剪下来贴窗户';
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.all([
      document.fonts.load(NAME_FONT_LOAD[state.font] || NAME_FONT_LOAD.cute, nameText),
      document.fonts.load('700 10px \'Noto Sans SC\'', patText),
      document.fonts.load('400 10px \'Noto Sans SC\'', patText),
      document.fonts.load('900 26px \'Noto Sans SC\'', patText),
      state.pinyin ? document.fonts.load('400 10px Andika', PY_SAMPLE) : null,
      state.pinyin ? document.fonts.load('700 10px Andika', PY_SAMPLE) : null
    ]).catch(function () {});
  }

  var renderTimer = null, renderSeq = 0;
  function scheduleRender(delay) {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(function () {
      var seq = ++renderSeq;
      var names = readNames(), patterns = readPatterns();
      fontsFor(names, patterns).then(function () {
        if (seq !== renderSeq) return;
        render();
      });
    }, delay == null ? 250 : delay);
    save();
  }

  /* ---------- downloads ---------- */
  var fontCssCache = {};
  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(r.result); };
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  }
  // Fetch a tiny font subset with only the characters on this page and inline it,
  // so the SVG/PNG looks the same in Canva, PowerPoint or another computer.
  function embeddedFontCss(svg) {
    var chars = {};
    Array.prototype.forEach.call(svg.querySelectorAll('text'), function (t) {
      Array.from(t.textContent).forEach(function (ch) { if (ch.trim()) chars[ch] = 1; });
    });
    var text = Object.keys(chars).sort().join('');
    var url = 'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;700;900' +
      (state.font === 'cute' ? '&family=ZCOOL+KuaiLe' : '') + (state.font === 'kai' ? '&family=LXGW+WenKai+TC:wght@700' : '') + (state.pinyin ? '&family=Andika:wght@400;700' : '') + '&text=' + encodeURIComponent(text);
    if (fontCssCache[url]) return fontCssCache[url];
    fontCssCache[url] = fetch(url).then(function (r) {
      if (!r.ok) throw new Error('font css');
      return r.text();
    }).then(function (css) {
      var urls = [];
      css.replace(/url\((https:[^)]+)\)/g, function (m, u) { urls.push(u); return m; });
      return Promise.all(urls.map(function (u) {
        return fetch(u).then(function (r) { return r.blob(); }).then(blobToDataUrl).then(function (data) { css = css.split(u).join(data); });
      })).then(function () { return css; });
    }).catch(function () { delete fontCssCache[url]; return ''; });
    return fontCssCache[url];
  }
  function exportSvgString(page) {
    var src = page.card.querySelector('.xn-sheet > svg');
    var svg = src.cloneNode(true);
    svg.removeAttribute('role');
    svg.removeAttribute('aria-label');
    return embeddedFontCss(svg).then(function (css) {
      if (css) {
        var style = document.createElementNS(SVG_NS, 'style');
        style.textContent = css;
        svg.insertBefore(style, svg.firstChild);
      }
      return new XMLSerializer().serializeToString(svg);
    });
  }
  function saveBlob(blob, filename) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  function fileBase(page) {
    return safeFile(page.name) + '_' + (ZH ? '圣诞名字涂色页' : 'christmas-name') + '_' + page.id + (state.color ? '_color' : '');
  }
  function downloadSvg(page) {
    return exportSvgString(page).then(function (str) {
      saveBlob(new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + str], { type: 'image/svg+xml' }), fileBase(page) + '.svg');
    });
  }
  function downloadPng(page) {
    return exportSvgString(page).then(function (str) {
      return new Promise(function (resolve, reject) {
        var img = new Image();
        img.onload = function () {
          // 300 dpi US Letter: 2550 × 3300
          var canvas = document.createElement('canvas');
          canvas.width = 2550;
          canvas.height = 3300;
          var c = canvas.getContext('2d');
          c.fillStyle = '#fff';
          c.fillRect(0, 0, canvas.width, canvas.height);
          c.drawImage(img, 0, 0, canvas.width, canvas.height);
          canvas.toBlob(function (blob) {
            if (!blob) { reject(new Error('png')); return; }
            saveBlob(blob, fileBase(page) + '.png');
            resolve();
          }, 'image/png');
        };
        img.onerror = reject;
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(str);
      });
    });
  }

  /* ---------- controls ---------- */
  function syncSeg(field, value) {
    document.querySelectorAll('.xn-seg[data-field="' + field + '"] button').forEach(function (b) {
      var on = b.dataset.value === value;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.setAttribute('role', 'radio');
    });
  }
  function syncTiles() {
    els.tiles.classList.toggle('is-off', state.assign !== 'one');
    els.tiles.querySelectorAll('.xn-tile').forEach(function (b) {
      var on = state.assign === 'one' && b.dataset.value === state.tpl;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    els.reroll.hidden = state.assign !== 'random';
  }
  function buildTiles() {
    IDS.forEach(function (id) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'xn-tile';
      b.dataset.value = id;
      b.setAttribute('role', 'radio');
      var img = document.createElement('img');
      img.alt = '';
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(TEMPLATES[id]);
      b.appendChild(img);
      b.appendChild(document.createTextNode(L(META[id].en, META[id].zh)));
      els.tiles.appendChild(b);
    });
  }

  document.querySelectorAll('.xn-seg[data-field]').forEach(function (seg) {
    seg.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      var field = seg.dataset.field, v = b.dataset.value;
      if (field === 'assign') { state.assign = v; syncTiles(); }
      if (field === 'font') state.font = v;
      if (field === 'view') {
        state.view = v;
        syncSeg('view', v);
        els.pages.classList.toggle('is-single', v === 'single');
        els.pager.hidden = v !== 'single' || pagesData.length < 2;
        save();
        return;
      }
      syncSeg(field, v);
      scheduleRender(0);
    });
  });
  els.tiles.addEventListener('click', function (e) {
    var b = e.target.closest('.xn-tile');
    if (!b) return;
    state.tpl = b.dataset.value;
    state.assign = 'one';
    syncSeg('assign', 'one');
    syncTiles();
    scheduleRender(0);
  });
  els.reroll.addEventListener('click', function () { state.shuffle = []; scheduleRender(0); });
  els.names.addEventListener('input', function () { scheduleRender(); });
  els.patterns.addEventListener('input', function () { scheduleRender(); });
  document.querySelectorAll('.xn-chip').forEach(function (chip) {
    chip.addEventListener('click', function () {
      els.patterns.value = chip.dataset.pattern;
      scheduleRender(0);
    });
  });
  els.color.addEventListener('change', function () { state.color = els.color.checked; scheduleRender(0); });
  els.pinyin.addEventListener('change', function () {
    state.pinyin = els.pinyin.checked;
    els.pyTip.hidden = !state.pinyin;
    scheduleRender(0);
  });
  function syncBlank() {
    els.patterns.disabled = state.blank;
    document.querySelectorAll('.xn-chip').forEach(function (c) { c.disabled = state.blank; });
  }
  els.blank.addEventListener('change', function () {
    state.blank = els.blank.checked;
    syncBlank();
    scheduleRender(0);
  });
  els.prev.addEventListener('click', function () { go(-1); });
  els.next.addEventListener('click', function () { go(1); });
  document.addEventListener('keydown', function (e) {
    if (state.view !== 'single') return;
    var tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'textarea' || tag === 'input') return;
    if (e.key === 'ArrowLeft') go(-1);
    if (e.key === 'ArrowRight') go(1);
  });
  els.pages.addEventListener('click', function (e) {
    var b = e.target.closest('.xn-dl');
    if (!b) return;
    var card = b.closest('.xn-card');
    var page = pagesData[Number(card.dataset.index)];
    if (!page) return;
    var old = b.textContent;
    b.disabled = true;
    b.textContent = '…';
    els.status.textContent = '';
    (b.dataset.dl === 'png' ? downloadPng(page) : downloadSvg(page)).catch(function () {
      els.status.textContent = L('Download did not work — please try again.', '下载没有成功，请再试一次。');
    }).then(function () { b.disabled = false; b.textContent = old; });
  });
  els.print.addEventListener('click', function () {
    if (!pagesData.length) return;
    // make sure the fonts used on the pages are ready before the print snapshot
    fontsFor(readNames(), readPatterns()).then(function () { window.print(); });
  });

  /* ---------- start ---------- */
  load();
  if (!els.patterns.value.trim()) els.patterns.value = DEFAULT_PATTERN.zh + ' | ' + DEFAULT_PATTERN.en;
  els.color.checked = state.color;
  els.pinyin.checked = state.pinyin;
  els.blank.checked = state.blank;
  syncBlank();
  els.pyTip.hidden = !state.pinyin;
  buildTiles();
  syncSeg('assign', state.assign);
  syncSeg('font', state.font);
  syncSeg('view', state.view);
  syncTiles();
  scheduleRender(0);

  // test hook: lets an automated check read the fitted name sizes
  window.XN_DEBUG = {
    pages: function () { return pagesData; },
    render: function () { return fontsFor(readNames(), readPatterns()).then(render); },
    svgString: function (i) { return exportSvgString(pagesData[i]); }
  };
})();
