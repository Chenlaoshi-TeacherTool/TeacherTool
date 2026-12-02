/* 中文词汇课 PPT 生成器 — static stroke-order pictures.
 *
 * Stroke data: hanzi-writer-data 2.0.1 (one JSON per character, fetched only for the
 * characters a teacher selects). It is derived from Make Me a Hanzi, whose character
 * graphics are under the Arphic Public License — see COPYING-makemeahanzi.txt.
 * Each picture is a row of numbered boxes: box k shows strokes 1…k with stroke k in red.
 */
(function (root) {
  'use strict';

  var SOURCES = [
    function (c) { return 'https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0.1/' + encodeURIComponent(c) + '.json'; },
    function (c) { return 'https://unpkg.com/hanzi-writer-data@2.0.1/' + encodeURIComponent(c) + '.json'; }
  ];
  var cache = {};

  /** Resolves to the character's data, or null when no source has it. */
  function load(ch) {
    if (cache[ch]) return cache[ch];
    cache[ch] = (function tryFrom(i) {
      if (i >= SOURCES.length) return Promise.resolve(null);
      return fetch(SOURCES[i](ch)).then(function (r) {
        if (r.status === 404) return null;            // the character is simply not in the set
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(function (data) {
        return data && data.strokes && data.strokes.length ? data : null;
      }).catch(function () { return tryFrom(i + 1); });
    })(0).then(function (data) {
      if (!data) delete cache[ch]; // allow a retry later (network may have been down)
      return data;
    });
    return cache[ch];
  }

  /** Columns for n boxes so the picture fills an area of aspect `areaAspect` best. */
  function layout(n, areaAspect, labelRatio) {
    var best = { cols: n, rows: 1, s: 0 };
    for (var cols = 1; cols <= n; cols++) {
      var rows = Math.ceil(n / cols);
      var s = Math.min(areaAspect / cols, 1 / (rows * (1 + labelRatio)));
      if (s > best.s) best = { cols: cols, rows: rows, s: s };
    }
    return best;
  }

  /** Draws the numbered step boxes; resolves to { data: Uint8Array, w, h, count, src }. */
  function render(data, opts) {
    opts = opts || {};
    var n = data.strokes.length;
    var cell = 150;
    var label = 34;
    var gap = 14;
    var lay = layout(n, opts.aspect || 8.2 / 3.4, (label + gap) / cell);
    var w = lay.cols * cell + (lay.cols - 1) * gap;
    var h = lay.rows * (cell + label) + (lay.rows - 1) * gap;
    var canvas = document.createElement('canvas');
    canvas.width = w * 2;
    canvas.height = h * 2;
    var g = canvas.getContext('2d');
    g.scale(2, 2);
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    var paths = data.strokes.map(function (d) { return new Path2D(d); });
    for (var k = 0; k < n; k++) {
      var x = (k % lay.cols) * (cell + gap);
      var y = Math.floor(k / lay.cols) * (cell + label + gap);
      // 田字格
      g.strokeStyle = '#e39a9a';
      g.lineWidth = 2;
      g.setLineDash([]);
      g.strokeRect(x + 1, y + 1, cell - 2, cell - 2);
      g.strokeStyle = '#f1c4c4';
      g.lineWidth = 1;
      g.setLineDash([5, 5]);
      g.beginPath();
      g.moveTo(x + cell / 2, y); g.lineTo(x + cell / 2, y + cell);
      g.moveTo(x, y + cell / 2); g.lineTo(x + cell, y + cell / 2);
      g.stroke();
      g.setLineDash([]);
      // strokes 1…k (hanzi-writer coordinates: 1024 box, y up, baseline at 900)
      g.save();
      g.translate(x + cell * 0.06, y + cell * 0.06);
      g.scale(cell * 0.88 / 1024, cell * 0.88 / 1024);
      g.translate(0, 900);
      g.scale(1, -1);
      for (var s = 0; s <= k; s++) {
        g.fillStyle = s === k ? '#c8553d' : '#3a4a43';
        g.fill(paths[s]);
      }
      g.restore();
      g.fillStyle = '#194f45';
      g.font = 'bold 22px Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(k + 1), x + cell / 2, y + cell + label / 2 + 2);
    }
    return new Promise(function (resolve) {
      canvas.toBlob(function (blob) {
        blob.arrayBuffer().then(function (buf) {
          resolve({ data: new Uint8Array(buf), w: w, h: h, count: n, src: URL.createObjectURL(blob) });
        });
      }, 'image/png');
    });
  }

  /** Stroke picture for one character, or null when there is no data for it. */
  function picture(ch, opts) {
    return load(ch).then(function (data) { return data ? render(data, opts) : null; });
  }

  root.VocabPptStrokes = { load: load, picture: picture, layout: layout };
})(window);
