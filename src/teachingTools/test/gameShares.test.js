'use strict';

var assert = require('node:assert/strict');
var fs = require('node:fs/promises');
var http = require('node:http');
var os = require('node:os');
var path = require('node:path');
var test = require('node:test');

var tempRoot;
var server;
var baseUrl;

function canonicalSolution() {
  return Array.from({ length: 81 }, function (_, index) {
    var row = Math.floor(index / 9);
    var column = index % 9;
    return (row * 3 + Math.floor(row / 3) + column) % 9 + 1;
  });
}

function validGameData() {
  var solution = canonicalSolution();
  return {
    title: 'Class Fruit Sudoku',
    items: ['apple', 'banana', 'grape', 'melon', 'berry', 'cherry', 'peach', 'orange', 'pear']
      .map(function (word, index) { return { word: word, icon: String(index + 1) }; }),
    level: 'medium',
    seed: 42,
    puzzle: solution.map(function (value, index) { return index < 36 ? value : 0; }),
    solution: solution
  };
}

function validSentenceReorderData() {
  return {
    title: 'Chinese Sentence Practice',
    relaxed: true,
    sentences: [
      { words: ['我', '喜欢', '苹果。'] },
      { words: ['她', '有', '一只', '小猫。'] }
    ]
  };
}

test.before(async function () {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'teacher-tool-game-share-'));
  delete process.env.AZURE_STORAGE_CONNECTION_STRING;
  process.env.GAME_SHARE_LOCAL_ROOT = tempRoot;
  process.env.COOKIE_SECRET = 'game-share-test-secret';
  process.env.DAB_BASE_URL = 'http://127.0.0.1:1/api';
  process.env.NODE_ENV = 'test';
  var app = require('../app');
  server = http.createServer(app);
  await new Promise(function (resolve) { server.listen(0, '127.0.0.1', resolve); });
  baseUrl = 'http://127.0.0.1:' + server.address().port;
});

test.after(async function () {
  if (server) await new Promise(function (resolve) { server.close(resolve); });
  if (tempRoot) await fs.rm(tempRoot, { recursive: true, force: true });
});

test('publishes, password-protects, opens, and deletes a shared game', async function () {
  var publishResponse = await fetch(baseUrl + '/api/game-shares', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      gameType: 'word-sudoku',
      version: 1,
      title: 'Class Fruit Sudoku',
      password: 'fruit9',
      data: validGameData()
    })
  });
  assert.equal(publishResponse.status, 201);
  var published = await publishResponse.json();
  assert.match(published.shareId, /^[0-9a-f-]{36}$/i);
  assert.equal(published.url, '/play/' + published.shareId);

  var gateResponse = await fetch(baseUrl + published.url);
  assert.equal(gateResponse.status, 200);
  assert.match(await gateResponse.text(), /Game password/);

  var wrongPassword = await fetch(baseUrl + published.url + '/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ password: 'wrong' }),
    redirect: 'manual'
  });
  assert.equal(wrongPassword.status, 401);

  var unlockResponse = await fetch(baseUrl + published.url + '/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ password: 'fruit9' }),
    redirect: 'manual'
  });
  assert.equal(unlockResponse.status, 302);
  var cookie = unlockResponse.headers.get('set-cookie').split(';')[0];

  var playerResponse = await fetch(baseUrl + published.url, { headers: { Cookie: cookie } });
  assert.equal(playerResponse.status, 200);
  var playerHtml = await playerResponse.text();
  assert.match(playerHtml, /Choose a square, then choose a word/);
  assert.match(playerHtml, /Class Fruit Sudoku/);

  var deleteResponse = await fetch(baseUrl + '/api/game-shares/' + published.shareId, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deleteToken: published.deleteToken })
  });
  assert.equal(deleteResponse.status, 200);

  var missingResponse = await fetch(baseUrl + published.url);
  assert.equal(missingResponse.status, 404);
});

test('publishes and opens a shared Sentence Reorder game', async function () {
  var publishResponse = await fetch(baseUrl + '/api/game-shares', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      gameType: 'sentence-reorder',
      version: 1,
      title: 'Chinese Sentence Practice',
      password: 'sentences',
      data: validSentenceReorderData()
    })
  });
  assert.equal(publishResponse.status, 201);
  var published = await publishResponse.json();

  var unlockResponse = await fetch(baseUrl + published.url + '/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ password: 'sentences' }),
    redirect: 'manual'
  });
  assert.equal(unlockResponse.status, 302);
  var cookie = unlockResponse.headers.get('set-cookie').split(';')[0];

  var playerResponse = await fetch(baseUrl + published.url, { headers: { Cookie: cookie } });
  assert.equal(playerResponse.status, 200);
  var playerHtml = await playerResponse.text();
  assert.match(playerHtml, /Put this sentence in order/);
  assert.match(playerHtml, /Chinese Sentence Practice/);
  assert.match(playerHtml, /sentence-reorder-player\.js/);
});

test('Hanzi Word Choice shares practice and grades assignments with member-only results', async function () {
  var limits = require('../services/membershipLimits');
  var canView = limits.canViewQuizResults;
  var questions = [
    { word: '晴天', position: 0, alternatives: ['清', '睛'], hint: '今天是个大[ ]天。' },
    { word: '眼睛', position: 1, alternatives: ['晴', '情'] }
  ];
  function post(url, body, cookie) {
    return fetch(baseUrl + url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      body: JSON.stringify(body),
      redirect: 'manual'
    });
  }
  try {
    for (var mode of ['practice', 'assessment']) {
      var created = await post('/api/game-shares', { gameType: 'hanzi-word-choice', password: 'choice-test', data: { mode, questions } });
      assert.equal(created.status, 201);
      var share = await created.json();
      assert.equal((await post(share.url + '/submit', {})).status, 401);
      var unlock = await post(share.url + '/unlock', { password: 'choice-test' });
      assert.equal(unlock.status, 302);
      var cookie = unlock.headers.get('set-cookie').split(';')[0];
      var page = await fetch(baseUrl + share.url, { headers: { Cookie: cookie } });
      assert.equal(page.status, 200);
      var data = JSON.parse((await page.text()).match(/id="shared-game" type="application\/json">(.*?)<\/script>/s)[1]).data;
      assert.equal(data.mode, mode);
      if (mode === 'practice') {
        assert.equal(data.questions[0].word, '晴天');
        assert.equal((await post(share.url + '/submit', { studentName: '小林', answers: [['晴'], ['睛']] }, cookie)).status, 400);
        continue;
      }
      assert.deepEqual(data.questions[0], { prompt: '今天是个大[ ]天。', options: ['晴', '清', '睛'].sort() });
      assert.equal((await post(share.url + '/submit', { studentName: '小林', answers: [['晴'], ['字']] }, cookie)).status, 400);
      var submitted = await post(share.url + '/submit', { studentName: '小林', answers: [['晴'], ['情']] }, cookie);
      assert.equal(submitted.status, 201);
      assert.equal((await submitted.json()).submission.score, 1);
      assert.equal((await post(share.url + '/submit', { studentName: ' 小林 ', answers: [['晴'], ['睛']] }, cookie)).status, 409);
      var resultsUrl = '/api/game-shares/' + share.shareId + '/results';
      assert.equal((await post(resultsUrl, {})).status, 404);
      limits.canViewQuizResults = async function () { return false; };
      assert.equal((await post(resultsUrl, { deleteToken: share.deleteToken })).status, 403);
      limits.canViewQuizResults = async function () { return true; };
      var report = await post(resultsUrl, { deleteToken: share.deleteToken });
      assert.equal(report.status, 200);
      var results = await report.json();
      assert.deepEqual(results.prompts, ['晴天', '眼睛']);
      assert.deepEqual(results.submissions[0].correct, [true, false]);
      assert.equal((await post(resultsUrl + '.xlsx', { deleteToken: share.deleteToken })).status, 200);
    }
  } finally {
    limits.canViewQuizResults = canView;
  }
});

test('rejects unsupported game types and malformed Sudoku data', async function () {
  var unsupported = await fetch(baseUrl + '/api/game-shares', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gameType: 'unknown-game', version: 1, password: 'abcd', data: {} })
  });
  assert.equal(unsupported.status, 400);

  var invalidData = validGameData();
  invalidData.solution[0] = invalidData.solution[1];
  var invalid = await fetch(baseUrl + '/api/game-shares', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gameType: 'word-sudoku', version: 1, password: 'abcd', data: invalidData })
  });
  assert.equal(invalid.status, 400);
  assert.match((await invalid.json()).error, /solution is invalid/i);

  var invalidSentence = await fetch(baseUrl + '/api/game-shares', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      gameType: 'sentence-reorder',
      version: 1,
      password: 'abcd',
      data: { sentences: [{ words: ['hello'] }] }
    })
  });
  assert.equal(invalidSentence.status, 400);
  assert.match((await invalidSentence.json()).error, /at least two words/i);
});

test('assessment links retain their mode through publishing and unlocking', async function () {
  var data = validSentenceReorderData();
  data.mode = 'assessment';
  var response = await fetch(baseUrl + '/api/game-shares', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gameType: 'sentence-reorder', version: 1, password: 'quiz1234', data: data })
  });
  assert.equal(response.status, 201);
  var published = await response.json();
  var unlock = await fetch(baseUrl + published.url + '/unlock', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ password: 'quiz1234' }), redirect: 'manual'
  });
  assert.equal(unlock.status, 302);
  var cookie = unlock.headers.get('set-cookie').split(';')[0];
  var player = await fetch(baseUrl + published.url, { headers: { Cookie: cookie } });
  assert.equal(player.status, 200);
  var html = await player.text();
  assert.match(html, /"mode":"assessment"/);
  assert.match(html, /id="checkButton"[^>]*hidden/);
  assert.doesNotMatch(html, /id="submitButton"[^>]*hidden/);
  assert.match(html, /sentences visited/);
});

test('quiz submissions are scored once per normalised student name across sessions', async function () {
  var data = validSentenceReorderData();
  data.mode = 'assessment';
  var publishedResponse = await fetch(baseUrl + '/api/game-shares', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gameType: 'sentence-reorder', version: 1, password: 'quiz-once', data: data })
  });
  var published = await publishedResponse.json();
  async function unlock() {
    var response = await fetch(baseUrl + published.url + '/unlock', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ password: 'quiz-once' }), redirect: 'manual'
    });
    return response.headers.get('set-cookie').split(';')[0];
  }
  var cookie = await unlock();
  function request(action, body, auth) {
    return fetch(baseUrl + published.url + '/' + action, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: auth || '' }, body: JSON.stringify(body)
    });
  }
  assert.equal((await request('attempt', { studentName: 'Alice' })).status, 401);
  assert.equal((await request('submit', { studentName: 'Alice', answers: data.sentences.map(function (sentence) { return sentence.words; }) })).status, 401);
  assert.equal((await request('attempt', { studentName: ' ' }, cookie)).status, 400);
  var fresh = await request('attempt', { studentName: 'Alice' }, cookie);
  assert.equal((await fresh.json()).submission, null);
  assert.equal((await request('submit', { studentName: 'Alice', answers: [] }, cookie)).status, 400);
  var answers = [data.sentences[0].words, data.sentences[1].words.slice().reverse()];
  var response = await request('submit', { studentName: 'Alice', answers: answers, score: 999 }, cookie);
  assert.equal(response.status, 201);
  var submission = (await response.json()).submission;
  assert.equal(submission.score, 1);
  assert.deepEqual(submission.correct, [true, false]);
  var anotherSession = await unlock();
  var restored = (await (await request('attempt', { studentName: '  ALICE  ' }, anotherSession)).json()).submission;
  assert.deepEqual(restored, submission);
  var repeat = await request('submit', { studentName: 'alice', answers: data.sentences.map(s => s.words) }, anotherSession);
  assert.equal(repeat.status, 409);
  assert.deepEqual((await repeat.json()).submission, submission);
  var simultaneous = await Promise.all([0, 1].map(function () {
    return request('submit', { studentName: 'Bob', answers: answers }, cookie);
  }));
  assert.deepEqual(simultaneous.map(r => r.status).sort(), [201, 409]);
  assert.equal((await (await request('attempt', { studentName: 'Carol' }, cookie)).json()).submission, null);
});

test('teachers see a quiz’s class results and spreadsheet only with the link’s delete token', async function () {
  var data = validSentenceReorderData();
  data.mode = 'assessment';
  var published = await (await fetch(baseUrl + '/api/game-shares', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gameType: 'sentence-reorder', version: 1, title: '第一课 Quiz', password: 'results-pw', data: data })
  })).json();
  var unlock = await fetch(baseUrl + published.url + '/unlock', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ password: 'results-pw' }), redirect: 'manual'
  });
  var cookie = unlock.headers.get('set-cookie').split(';')[0];
  for (var entry of [['王小明', [data.sentences[0].words, data.sentences[1].words]], ['Ana', [data.sentences[0].words, data.sentences[1].words.slice().reverse()]]]) {
    await fetch(baseUrl + published.url + '/submit', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ studentName: entry[0], answers: entry[1] }) });
  }
  function post(pathname, body) {
    return fetch(baseUrl + pathname, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  }

  var summary = (await (await post('/api/game-shares/summary', { shares: [
    { shareId: published.shareId, deleteToken: published.deleteToken },
    { shareId: published.shareId, deleteToken: 'wrong' },
    { shareId: 'not-a-share', deleteToken: 'x' }
  ] })).json()).shares;
  assert.equal(summary[0].exists, true);
  assert.equal(summary[0].quiz, true);
  assert.equal(summary[0].submissions, 2);
  assert.deepEqual(summary[1], { shareId: published.shareId, exists: false });
  assert.equal(summary[2].exists, false);

  assert.equal((await post('/api/game-shares/' + published.shareId + '/results', {})).status, 404);
  assert.equal((await post('/api/game-shares/' + published.shareId + '/results', { deleteToken: 'wrong' })).status, 404);
  var resultsResponse = await post('/api/game-shares/' + published.shareId + '/results', { deleteToken: published.deleteToken });
  assert.equal(resultsResponse.status, 200);
  assert.equal(resultsResponse.headers.get('cache-control'), 'private, no-store');
  var results = await resultsResponse.json();
  assert.equal(results.title, '第一课 Quiz');
  assert.equal(results.sentences.length, 2);
  assert.deepEqual(results.submissions.map(function (s) { return s.studentName + ':' + s.score; }).sort(), ['Ana:1', '王小明:2']);

  var xlsx = await post('/api/game-shares/' + published.shareId + '/results.xlsx', { deleteToken: published.deleteToken });
  assert.equal(xlsx.status, 200);
  assert.match(xlsx.headers.get('content-type'), /spreadsheetml/);
  var ExcelJS = require('exceljs');
  var workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(await xlsx.arrayBuffer()));
  var sheet = workbook.getWorksheet(1);
  assert.equal(sheet.rowCount, 4);
  var names = [sheet.getCell(2, 1).value, sheet.getCell(3, 1).value].sort();
  assert.deepEqual(names, ['Ana', '王小明']);
  assert.equal(sheet.getCell(4, 6).value, 0.5);
  assert.equal(workbook.getWorksheet(2).rowCount, 5);
});

test('practice links have no results to show', async function () {
  var published = await (await fetch(baseUrl + '/api/game-shares', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gameType: 'sentence-reorder', version: 1, password: 'practice', data: validSentenceReorderData() })
  })).json();
  var response = await fetch(baseUrl + '/api/game-shares/' + published.shareId + '/results', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ deleteToken: published.deleteToken }) });
  assert.equal(response.status, 404);
});

test('a share made while signed in is managed by its owner from any device, without the delete token', async function () {
  var teacherActivities = require('../services/teacherActivities');
  var original = { ownerKeyFor: teacherActivities.ownerKeyFor, repository: teacherActivities.repository };
  var rows = [];
  teacherActivities.ownerKeyFor = function (req) { return req.get('test-owner') || null; };
  teacherActivities.repository = { add: async function (owner, item) { rows.push(Object.assign({ owner: owner }, item)); }, removeItem: async function (kind, id) { rows = rows.filter(function (row) { return row.id !== id; }); } };
  try {
    var data = validSentenceReorderData();
    data.mode = 'assessment';
    var published = await (await fetch(baseUrl + '/api/game-shares', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'test-owner': 'owner-a' },
      body: JSON.stringify({ gameType: 'sentence-reorder', version: 1, title: 'Owned quiz', password: 'owned-pw', data: data })
    })).json();
    assert.deepEqual(rows.map(function (row) { return row.owner + ':' + row.kind + ':' + row.title; }), ['owner-a:game:Owned quiz']);
    var site = { 'Content-Type': 'application/json', origin: 'https://clsteachingtools.com', 'x-library-request': 'activities' };
    function post(pathname, owner, headers) {
      return fetch(baseUrl + pathname, { method: 'POST', headers: Object.assign({}, site, headers, owner ? { 'test-owner': owner } : {}), body: JSON.stringify({}) });
    }
    assert.equal((await post('/api/game-shares/' + published.shareId + '/results', 'owner-a')).status, 200);
    assert.equal((await post('/api/game-shares/' + published.shareId + '/results', 'owner-b')).status, 404);
    assert.equal((await post('/api/game-shares/' + published.shareId + '/results', 'owner-a', { origin: 'https://evil.example' })).status, 404);
    assert.equal((await post('/api/game-shares/' + published.shareId + '/results', 'owner-a', { 'x-library-request': '' })).status, 404);
    var summary = await (await fetch(baseUrl + '/api/game-shares/summary', { method: 'POST', headers: Object.assign({ 'test-owner': 'owner-a' }, site), body: JSON.stringify({ shares: [{ shareId: published.shareId }] }) })).json();
    assert.equal(summary.shares[0].exists, true);
    assert.equal(summary.shares[0].otherAccount, false);
    // Same browser (delete token), now signed in with another account: shown, but not claimable.
    var other = await (await fetch(baseUrl + '/api/game-shares/summary', { method: 'POST', headers: Object.assign({ 'test-owner': 'owner-b' }, site), body: JSON.stringify({ shares: [{ shareId: published.shareId, deleteToken: published.deleteToken }] }) })).json();
    assert.equal(other.shares[0].exists, true);
    assert.equal(other.shares[0].otherAccount, true);
    var denied = await fetch(baseUrl + '/api/game-shares/' + published.shareId, { method: 'DELETE', headers: Object.assign({ 'test-owner': 'owner-b' }, site), body: JSON.stringify({}) });
    assert.equal(denied.status, 403);
    var removed = await fetch(baseUrl + '/api/game-shares/' + published.shareId, { method: 'DELETE', headers: Object.assign({ 'test-owner': 'owner-a' }, site), body: JSON.stringify({}) });
    assert.equal(removed.status, 200);
    assert.deepEqual(rows, []);
  } finally {
    teacherActivities.ownerKeyFor = original.ownerKeyFor;
    teacherActivities.repository = original.repository;
  }
});

test('an expired owned link is deleted but its saved game stays in the account and can be shared again', async function () {
  var teacherActivities = require('../services/teacherActivities');
  var storage = require('../services/gameShareStorage');
  var publisher = require('../services/gameSharePublisher');
  var original = { ownerKeyFor: teacherActivities.ownerKeyFor, repository: teacherActivities.repository };
  var rows = [];
  teacherActivities.ownerKeyFor = function (req) { return req.get('test-owner') || null; };
  teacherActivities.repository = {
    add: async function (owner, item) { rows.push(Object.assign({ owner: owner }, item)); },
    removeItem: async function (kind, id) { rows = rows.filter(function (row) { return row.id !== id; }); },
    linkExpired: async function (kind, id) { rows = rows.filter(function (row) { return row.id !== id || row.payload; }); }
  };
  try {
    var published = await (await fetch(baseUrl + '/api/game-shares', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'test-owner': 'owner-a' },
      body: JSON.stringify({ gameType: 'sentence-reorder', version: 1, title: 'Old quiz', password: 'old-pw', data: validSentenceReorderData() })
    })).json();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].version, 1);
    assert.ok(rows[0].expiresAt);
    var manifest = await storage.getManifest(published.shareId);
    manifest.expiresAt = new Date(Date.now() - 1000).toISOString();
    await storage.saveManifest(published.shareId, manifest);
    assert.equal((await fetch(baseUrl + '/play/' + published.shareId)).status, 410);
    assert.equal(await storage.getManifest(published.shareId), null);
    assert.equal(rows.length, 1, 'the activity and its content stay in the account');

    // The saved (already cleaned) content passes validation again for a new link.
    var again = await publisher.publish({ gameType: rows[0].gameType, version: rows[0].version, title: rows[0].title, data: rows[0].payload, password: 'new-pw', owner: 'owner-a', lifetimeMs: 7 * 86400000 });
    assert.deepEqual(again.payload, rows[0].payload);
    assert.equal((await fetch(baseUrl + '/play/' + again.shareId)).status, 200);
    var sudoku = await publisher.publish({ gameType: 'word-sudoku', version: 1, data: validGameData(), password: 'pw-1234', lifetimeMs: 1000 });
    var sudokuAgain = await publisher.publish({ gameType: 'word-sudoku', version: 1, data: sudoku.payload, password: 'pw-1234', lifetimeMs: 1000 });
    assert.deepEqual(sudokuAgain.payload, sudoku.payload);
  } finally {
    teacherActivities.ownerKeyFor = original.ownerKeyFor;
    teacherActivities.repository = original.repository;
  }
});

test('free teachers get a membership notice instead of activity status or class results once limits are on', async function () {
  var membershipLimits = require('../services/membershipLimits');
  var original = { activities: membershipLimits.canUseMyActivities, results: membershipLimits.canViewQuizResults };
  membershipLimits.canUseMyActivities = async function () { return false; };
  membershipLimits.canViewQuizResults = async function () { return false; };
  try {
    var data = validSentenceReorderData();
    data.mode = 'assessment';
    var published = await (await fetch(baseUrl + '/api/game-shares', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameType: 'sentence-reorder', version: 1, password: 'free-pw', data: data })
    })).json();
    function post(pathname, body) { return fetch(baseUrl + pathname, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
    var summary = await post('/api/game-shares/summary', { shares: [{ shareId: published.shareId, deleteToken: published.deleteToken }] });
    assert.equal(summary.status, 403);
    assert.equal((await summary.json()).membersOnly, true);
    assert.equal((await post('/api/book-generator/summary', { books: [] })).status, 403);
    assert.equal((await post('/api/game-shares/' + published.shareId + '/results', { deleteToken: published.deleteToken })).status, 403);
    var removed = await fetch(baseUrl + '/api/game-shares/' + published.shareId, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ deleteToken: published.deleteToken }) });
    assert.equal(removed.status, 200, 'free teachers can still delete their own links');
  } finally {
    membershipLimits.canUseMyActivities = original.activities;
    membershipLimits.canViewQuizResults = original.results;
  }
});

test('quiz results allow same-origin referrers for Azure session-authenticated POST requests', async function () {
  var response = await fetch(baseUrl + '/teaching-tools/my-activities/quiz-results.html');
  assert.equal(response.status, 200);
  var html = await response.text();
  // Azure rejects authenticated POSTs without a Referer. External sites must
  // still receive no quiz URL or identifier.
  assert.match(html, /<meta name="referrer" content="same-origin">/);
  assert.doesNotMatch(html, /<meta name="referrer" content="no-referrer">/);
});

test('a student link follows the teacher’s 简 / 繁 choice, not the student’s cookies', async function () {
  async function open(zhScript, studentCookie) {
    var published = await (await fetch(baseUrl + '/api/game-shares', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameType: 'sentence-reorder', version: 1, title: '句子练习', password: 'abc123', data: validSentenceReorderData(), zhScript: zhScript })
    })).json();
    var unlock = await fetch(baseUrl + published.url + '/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ password: 'abc123' }),
      redirect: 'manual'
    });
    var cookie = unlock.headers.get('set-cookie').split(';')[0] + (studentCookie ? '; ' + studentCookie : '');
    return (await fetch(baseUrl + published.url, { headers: { Cookie: cookie } })).text();
  }

  var hant = await open('t', 'lang=en');
  assert.match(hant, /<html lang="zh-Hant">/);
  assert.match(hant, /\/shared\/zh-ui\.js/);
  assert.match(hant, /"zhScript":"t"/);
  assert.match(hant, /一只/); // the game data itself stays as typed; the page converts what it shows

  var hans = await open('s', 'lang=zh; zhScript=hant');
  assert.doesNotMatch(hans, /zh-ui\.js/);
  assert.doesNotMatch(hans, /lang="zh-Hant"/);
  assert.match(hans, /"zhScript":"s"/);

  var none = await open(undefined, 'lang=zh; zhScript=hant');
  assert.match(none, /zh-ui\.js/);
  assert.match(none, /"zhScript":null/);
});
