'use strict';

var assert = require('node:assert/strict');
var test = require('node:test');
var store = require('../services/siteContentStore');
store.refresh = async function() {};
var tools = require('../config/tools');
var translations = require('../locales/translations');
var slugForPath = require('../services/popularTools').slugForPath;

function translated(lang, key) {
  return key.split('.').reduce(function(node, part) { return node && node[part]; }, translations[lang]) !== undefined;
}

test('every catalog entry is complete and translated in both languages', function() {
  tools.TOOLS.forEach(function(tool) {
    var name = tool.href || tool.titleKey;
    assert.ok(tools.SECTIONS.indexOf(tool.section) !== -1, name + ' section');
    assert.equal(tool.section === 'coming-soon', Boolean(tool.comingSoon), name + ' coming-soon section');
    tool.uses.forEach(function(use) { assert.ok(['print', 'project', 'independent', 'manage'].indexOf(use) !== -1, name + ' use ' + use); });
    assert.equal(Boolean(tool.href), !tool.comingSoon, name + ' needs a page or comingSoon');
    var keys = [tool.titleKey, tool.scopeKey, tool.descKey].concat(tool.href ? [tool.actionKey] : []);
    keys.forEach(function(key) {
      ['en', 'zh'].forEach(function(lang) { assert.ok(key && translated(lang, key), name + ' ' + lang + ' ' + key); });
    });
  });
  tools.sections().forEach(function(section) {
    assert.ok(section.tools.length > 0, section.key + ' is empty');
    ['en', 'zh'].forEach(function(lang) {
      ['heading', 'desc'].forEach(function(part) { assert.ok(translated(lang, 'teachingToolsIndex.groups.' + section.key + '.' + part), section.key + ' ' + lang + ' ' + part); });
    });
  });
  tools.TOOLS.forEach(function(tool) { assert.ok(tool.subject === undefined || tool.subject === 'chinese', (tool.href || tool.titleKey) + ' subject'); });
  var chinese = tools.chineseGroups().reduce(function(all, group) { assert.ok(group.tools.length > 0, group.key + ' is empty'); return all.concat(group.tools); }, []);
  assert.deepEqual(chinese.map(function(tool) { return tool.href; }).sort(), tools.LIVE.filter(function(tool) { return tool.subject === 'chinese'; }).map(function(tool) { return tool.href; }).sort());
  var hrefs = tools.LIVE.map(function(tool) { return tool.href; });
  assert.equal(new Set(hrefs).size, hrefs.length);
});

test('the directory groups share tool entries and keep every tool discoverable', function() {
  var sections = tools.sections();
  assert.deepEqual(sections.map(function(section) { return section.key; }), tools.directoryKeys.concat('coming-soon'));
  assert.deepEqual(new Set(sections.flatMap(function(section) { return section.tools; })), new Set(tools.TOOLS));
  sections.forEach(function(section) {
    assert.equal(new Set(section.tools).size, section.tools.length, section.key);
    section.groups.forEach(function(group) {
      if (group.key === 'main') return;
      ['en', 'zh'].forEach(function(lang) {
        assert.ok(translated(lang, 'teachingToolsIndex.groups.' + group.key + '.heading'), group.key + ' ' + lang);
      });
    });
  });
  var placement = function(title) {
    var tool = tools.TOOLS.find(function(entry) { return entry.titleKey === 'teachingToolsIndex.' + title; });
    return sections.filter(function(section) { return section.tools.includes(tool); }).map(function(section) { return section.key; });
  };
  assert.deepEqual(placement('nameTentTitle'), ['manage', 'printables']);
  assert.deepEqual(placement('pixelArtTitle'), ['classroom-games', 'online-practice', 'printables']);
});

test('every /teaching-tools/<slug> page is in the catalog or deliberately unlisted', function() {
  var listed = tools.LIVE.map(function(tool) { return slugForPath(tool.href); });
  var routed = [require('../routes/index'), require('../routes/bookGenerator')].reduce(function(all, router) {
    return all.concat(router.stack.filter(function(layer) { return layer.route && typeof layer.route.path === 'string'; }).map(function(layer) { return layer.route.path; }));
  }, []).map(function(path) { return (/^\/teaching-tools\/([^/:]+)$/.exec(path) || [])[1]; }).filter(Boolean);

  assert.ok(routed.length >= 30);
  routed.forEach(function(slug) {
    assert.ok(listed.indexOf(slug) !== -1 || tools.UNLISTED[slug], slug + ' has a page but no entry in config/tools.js');
  });
  Object.keys(tools.UNLISTED).forEach(function(slug) {
    assert.ok(routed.indexOf(slug) !== -1, slug + ' is unlisted but has no page');
    assert.ok(listed.indexOf(slug) === -1, slug + ' is both listed and unlisted');
  });
});

test('every live tool has a launch date, and updates carry both languages', function () {
  var catalog = require('../config/tools');
  catalog.LIVE.forEach(function (tool) {
    assert.match(tool.added || '', /^20\d\d-[01]\d-[0-3]\d$/, tool.href + ' needs added: YYYY-MM-DD');
    if (tool.updated) {
      assert.match(tool.updated.date || '', /^20\d\d-[01]\d-[0-3]\d$/, tool.href + ' updated.date');
      assert.ok(tool.updated.en && tool.updated.zh, tool.href + ' updated needs en and zh notes');
    }
  });
});

test('newest tools: latest launch or big update first; NEW/UPDATED badges last 14 days', function () {
  var catalog = require('../config/tools');
  var list = catalog.newest(4, '2026-11-23');
  assert.equal(list.length, 4);
  for (var i = 1; i < list.length; i += 1) assert.ok(list[i - 1].freshDate >= list[i].freshDate);
  assert.equal(catalog.freshness({ added: '2026-11-12' }, '2026-11-23'), 'new');
  assert.equal(catalog.freshness({ added: '2026-11-01' }, '2026-11-23'), null);
  assert.equal(catalog.freshness({ added: '2026-09-01', updated: { date: '2026-11-20', en: 'x', zh: 'x' } }, '2026-11-23'), 'updated');
});

test('tools in the home page newest row have a one-line short description in both languages', function () {
  var catalog = require('../config/tools');
  catalog.newest(4).forEach(function (tool) {
    if (tool.fresh === 'updated') return;
    assert.ok(tool.short && tool.short.en && tool.short.zh, tool.href + ' needs short: { en, zh } in config/tools.js');
    assert.ok(tool.short.zh.length <= 30, tool.href + ' short.zh should be one short sentence');
  });
});
