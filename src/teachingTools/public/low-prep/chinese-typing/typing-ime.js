/*
 * 网页拼音键盘 — a small pinyin input method for students whose computer has no
 * Chinese keyboard. Students type toneless pinyin (v for ü, ' to split
 * syllables) and pick a character or word from the list.
 *
 * Data: ime-data.json.gz, built by scripts/build-typing-ime.js
 *   { s: { syllable: "chars, most common first" }, w: { pinyin: "word|word" } }
 *
 * The engine is pure (works in Node for tests); attach() wires it to an input.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TypingIme = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DATA_URL = '/low-prep/chinese-typing/ime-data.json.gz?v=2';
  var PAGE = 9;
  var loading = null;

  // tune: optional cost overrides (for tests and tuning).
  function createEngine(data, tune) {
    var syl = Object.create(null);
    var prefixes = Object.create(null);
    Object.keys(data.s).forEach(function (s) {
      syl[s] = true;
      for (var k = 1; k <= s.length; k += 1) prefixes[s.slice(0, k)] = true;
    });
    var wordKeys = Object.keys(data.w).sort();

    // Splits "jinnian" into pieces [{ text, start, end, complete }]. Every piece is
    // a whole syllable except perhaps the last, which may still be typed (zh, jinn).
    // Apostrophes force a split. Returns null when the letters cannot be pinyin.
    function segment(buffer) {
      var out = [];
      var parts = buffer.split("'");
      var offset = 0;
      for (var p = 0; p < parts.length; p += 1) {
        var lastPart = p === parts.length - 1;
        var pieces = split(parts[p], lastPart);
        if (!pieces) return null;
        pieces.forEach(function (piece) { out.push({ text: piece.text, start: offset + piece.start, end: offset + piece.end, complete: piece.complete }); });
        offset += parts[p].length + 1;
      }
      return out;
    }

    function split(text, allowPartial) {
      var memo = Object.create(null);
      function from(i) {
        if (i === text.length) return [];
        if (memo[i] !== undefined) return memo[i];
        var result = null;
        for (var len = Math.min(6, text.length - i); len >= 1 && !result; len -= 1) {
          var piece = text.slice(i, i + len);
          if (syl[piece]) {
            var rest = from(i + len);
            if (rest) result = [{ text: piece, start: i, end: i + len, complete: true }].concat(rest);
          }
        }
        if (!result && allowPartial && prefixes[text.slice(i)]) result = [{ text: text.slice(i), start: i, end: text.length, complete: false }];
        memo[i] = result;
        return result;
      }
      return from(0);
    }

    function wordsWithPrefix(prefix, limit) {
      var lo = 0;
      var hi = wordKeys.length;
      while (lo < hi) { var mid = (lo + hi) >> 1; if (wordKeys[mid] < prefix) lo = mid + 1; else hi = mid; }
      var found = [];
      for (var i = lo; i < wordKeys.length && wordKeys[i].indexOf(prefix) === 0 && found.length < 200; i += 1) found.push(wordKeys[i]);
      found.sort(function (a, b) { return a.length - b.length; });
      var out = [];
      found.forEach(function (key) { data.w[key].split('|').forEach(function (word) { if (out.length < limit) out.push(word); }); });
      return out;
    }

    // Characters for one syllable, or for every syllable starting with a partial one.
    function charsFor(piece) {
      if (piece.complete) return Array.from(data.s[piece.text] || '');
      var lists = Object.keys(data.s).filter(function (s) { return s.indexOf(piece.text) === 0; }).map(function (s) { return Array.from(data.s[s]); });
      var out = [];
      for (var k = 0; lists.some(function (list) { return k < list.length; }); k += 1) {
        lists.forEach(function (list) { if (k < list.length) out.push(list[k]); });
      }
      return out;
    }

    // ----- Whole-sentence guess -----
    // Students often type a whole sentence (woshixuesheng). Choose the cheapest way to
    // cover every syllable with words and single characters, where a common
    // character is cheap and a dictionary word costs a little more than its
    // characters' commonness alone: 我是学生, not 卧室学生.
    var charRank = Object.create(null);
    Array.from(data.r || '').forEach(function (ch, index) { charRank[ch] = index; });
    var everyday = Object.create(null);
    String(data.c || '').split('|').forEach(function (word) { if (word) everyday[word] = true; });
    var T = Object.assign({
      single: 1,       // extra cost of a single character
      order: 1,        // per place down a syllable's list
      word: 1,         // extra cost of a dictionary word
      share: 0.7,      // how much a word's characters' commonness counts
      everyday: 2.5,   // discount for everyday words (老师, 喜欢 …)
      wordOrder: 0.2,  // per place down a pinyin key's word list
      rare: 4,         // extra cost of a word that is not an everyday word
      pair: 3,         // discount per log-count of a known character pair
      pairBase: 3,     // discount for any known character pair
      seen: 2          // discount for a word used in the beginner sentences
    }, tune || {});

    function charCost(ch) {
      var rank = charRank[ch];
      return Math.log((rank === undefined ? 8000 : rank) + 2);
    }

    var pairs = data.b || {};
    var seenWord = Object.create(null);
    String(data.k || '').split('|').forEach(function (word) { if (word) seenWord[word] = true; });

    // A few likely characters for one syllable: [{ text, cost }].
    function charOptions(syl) {
      return Array.from(data.s[syl] || '').slice(0, 12).map(function (ch, index) {
        // The syllable's own order (common readings, beginner picks) counts too.
        return { text: ch, cost: charCost(ch) + index * T.order + T.single };
      }).sort(function (a, b) { return a.cost - b.cost; }).slice(0, 6);
    }

    function wordOptions(key) {
      return String(data.w[key] || '').split('|').filter(Boolean).map(function (word, index) {
        return { text: word, cost: T.share * Array.from(word).reduce(function (sum, ch) { return sum + charCost(ch); }, 0) + T.word + index * T.wordOrder + (everyday[word] ? -T.everyday : T.rare) - (seenWord[word] ? T.seen : 0) };
      });
    }

    // Characters that often follow each other in beginner sentences (喝水, 一只) cost less.
    function pairBonus(prev, next) {
      var count = prev ? pairs[prev + next] : 0;
      return count ? T.pair * Math.log(1 + count) + T.pairBase : 0;
    }

    // syls: complete toneless syllables. Returns the guessed text, or ''.
    // best[i] keeps a few partial guesses for syllables 0..i, keyed by their last character.
    function sentence(syls) {
      var n = syls.length;
      var best = [[{ cost: 0, text: '', last: '' }]];
      for (var i = 1; i <= n; i += 1) {
        var states = Object.create(null);
        for (var len = 1; len <= Math.min(4, i); len += 1) {
          var options = len === 1 ? charOptions(syls[i - 1]) : wordOptions(syls.slice(i - len, i).join(''));
          if (!options.length) continue;
          best[i - len].forEach(function (from) {
            options.forEach(function (piece) {
              var chars = Array.from(piece.text);
              var cost = from.cost + piece.cost - pairBonus(from.last, chars[0]);
              var last = chars[chars.length - 1];
              if (!states[last] || cost < states[last].cost) states[last] = { cost: cost, text: from.text + piece.text, last: last };
            });
          });
        }
        best[i] = Object.keys(states).map(function (k) { return states[k]; }).sort(function (a, b) { return a.cost - b.cost; }).slice(0, 8);
        if (!best[i].length) return '';
      }
      return best[n][0].text;
    }

    // Candidates for what the student has typed: [{ text, consume }] where
    // consume is how many letters of the buffer the candidate uses up.
    function candidates(buffer) {
      buffer = String(buffer || '').toLowerCase().replace(/[^a-z']/g, '');
      var pieces = segment(buffer);
      if (!pieces || !pieces.length) return [];
      var list = [];
      var seen = Object.create(null);
      function add(text, consume) {
        if (!text || seen[text]) return;
        seen[text] = true;
        list.push({ text: text, consume: consume });
      }
      var whole = pieces.filter(function (piece) { return piece.complete; });
      var allComplete = whole.length === pieces.length;
      // Several whole syllables: the best guess for the whole sentence comes first.
      if (allComplete && pieces.length >= 2) add(sentence(pieces.map(function (p) { return p.text; })), buffer.length);
      // The whole buffer as one word (also while the last syllable is half typed).
      if (pieces.length >= 2) {
        if (allComplete) (data.w[pieces.map(function (p) { return p.text; }).join('')] || '').split('|').forEach(function (word) { add(word, buffer.length); });
        wordsWithPrefix(pieces.map(function (p) { return p.text; }).join(''), 6).forEach(function (word) { if (Array.from(word).length === pieces.length) add(word, buffer.length); });
      }
      // Shorter words from the front of the buffer, longest first.
      for (var k = Math.min(whole.length, 4); k >= 2; k -= 1) {
        if (k === pieces.length && allComplete) continue;
        var key = pieces.slice(0, k).map(function (p) { return p.text; }).join('');
        if (!pieces.slice(0, k).every(function (p) { return p.complete; })) continue;
        (data.w[key] || '').split('|').forEach(function (word) { add(word, pieces[k - 1].end); });
      }
      charsFor(pieces[0]).forEach(function (ch) { add(ch, pieces[0].end); });
      return list;
    }

    // Letters left after choosing a candidate (a leading apostrophe is dropped).
    function rest(buffer, candidate) {
      return String(buffer || '').slice(candidate.consume).replace(/^'+/, '');
    }

    return { segment: segment, candidates: candidates, rest: rest, sentence: sentence };
  }

  function load(url) {
    if (loading) return loading;
    loading = fetch(url || DATA_URL).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      if (typeof DecompressionStream === 'undefined' || !res.body) return res.json();
      return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).json();
    }).then(createEngine).catch(function (error) { loading = null; throw error; });
    return loading;
  }

  /*
   * Turns a text box into a pinyin keyboard while `isOn()` is true.
   * options: { engine, panel (element for the letters + candidates),
   *            isOn(), commit(text), display(text) for 简/繁 }
   */
  function attach(input, options) {
    var buffer = '';
    var page = 0;
    var list = [];
    var panel = options.panel;
    var show = options.display || function (text) { return text; };

    function render() {
      panel.replaceChildren();
      panel.hidden = !buffer;
      if (!buffer) return;
      var letters = document.createElement('div');
      letters.className = 'ct-ime-letters';
      var pieces = options.engine.segment(buffer.toLowerCase());
      letters.textContent = pieces ? pieces.map(function (p) { return p.text; }).join("'") : buffer;
      panel.appendChild(letters);
      var row = document.createElement('div');
      row.className = 'ct-ime-row';
      var shown = list.slice(page * PAGE, page * PAGE + PAGE);
      if (!shown.length) {
        var none = document.createElement('span');
        none.className = 'ct-ime-none';
        none.textContent = '没有这个拼音 · not pinyin';
        row.appendChild(none);
      }
      shown.forEach(function (candidate, index) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'ct-ime-cand';
        button.innerHTML = '<small>' + (index + 1) + '</small>';
        button.appendChild(document.createTextNode(show(candidate.text)));
        button.addEventListener('mousedown', function (event) { event.preventDefault(); });
        button.addEventListener('click', function () { choose(candidate); input.focus(); });
        row.appendChild(button);
      });
      if (list.length > PAGE) {
        var nav = document.createElement('span');
        nav.className = 'ct-ime-pages';
        [['‹', -1], ['›', 1]].forEach(function (pair) {
          var arrow = document.createElement('button');
          arrow.type = 'button';
          arrow.className = 'ct-ime-page';
          arrow.textContent = pair[0];
          arrow.setAttribute('aria-label', pair[1] < 0 ? '上一页 Previous' : '下一页 Next');
          arrow.disabled = pair[1] < 0 ? page === 0 : (page + 1) * PAGE >= list.length;
          arrow.addEventListener('mousedown', function (event) { event.preventDefault(); });
          arrow.addEventListener('click', function () { turn(pair[1]); input.focus(); });
          nav.appendChild(arrow);
        });
        row.appendChild(nav);
      }
      panel.appendChild(row);
    }

    function update() {
      list = buffer ? options.engine.candidates(buffer) : [];
      page = 0;
      render();
    }

    function turn(step) {
      var next = page + step;
      if (next < 0 || next * PAGE >= list.length) return;
      page = next;
      render();
    }

    function choose(candidate) {
      if (!candidate) return;
      buffer = options.engine.rest(buffer.toLowerCase(), candidate);
      options.commit(show(candidate.text));
      update();
    }

    function type(letters) {
      if (buffer.length + letters.length > 40) return;
      buffer += letters.toLowerCase();
      update();
    }

    input.addEventListener('keydown', function (event) {
      if (!options.isOn() || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      var key = event.key;
      if (/^[a-zA-Z]$/.test(key) || (key === "'" && buffer)) { event.preventDefault(); type(key); return; }
      if (!buffer) return;
      if (key === 'Backspace') { event.preventDefault(); buffer = buffer.slice(0, -1); update(); }
      else if (key === 'Escape') { event.preventDefault(); buffer = ''; update(); }
      else if (key === ' ' || key === 'Enter') { event.preventDefault(); choose(list[page * PAGE]); }
      else if (/^[1-9]$/.test(key)) { event.preventDefault(); choose(list[page * PAGE + Number(key) - 1]); }
      else if (key === '=' || key === '.' || key === 'PageDown' || key === 'ArrowDown' || key === 'ArrowRight') { event.preventDefault(); turn(1); }
      else if (key === '-' || key === ',' || key === 'PageUp' || key === 'ArrowUp' || key === 'ArrowLeft') { event.preventDefault(); turn(-1); }
      else if (key.length === 1) event.preventDefault();
    });
    // Phones and tablets often send letters only as input events.
    input.addEventListener('beforeinput', function (event) {
      if (!options.isOn() || event.inputType !== 'insertText' || !event.data) return;
      if (/^[a-zA-Z']+$/.test(event.data)) { event.preventDefault(); type(event.data.replace(/^'+/, buffer ? "'" : '')); }
      else if (/^\s+$/.test(event.data) && buffer) { event.preventDefault(); choose(list[page * PAGE]); }
    });

    return {
      clear: function () { buffer = ''; update(); },
      busy: function () { return Boolean(buffer); },
      // Commits the first candidate (e.g. before a punctuation key), or keeps
      // the letters as typed when nothing matches.
      commitFirst: function () {
        for (var guard = 0; buffer && list.length && guard < 20; guard += 1) choose(list[page * PAGE] || list[0]);
        if (buffer) { options.commit(buffer); buffer = ''; update(); }
      }
    };
  }

  return { createEngine: createEngine, load: load, attach: attach, DATA_URL: DATA_URL };
});
