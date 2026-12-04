'use strict';

var assert = require('node:assert/strict');
var fs = require('node:fs/promises');
var http = require('node:http');
var os = require('node:os');
var path = require('node:path');
var test = require('node:test');
var Core = require('../public/low-prep/chinese-input/input-core');

var tempRoot;
var server;
var baseUrl;

function post(pathname, body, cookie) {
  return fetch(baseUrl + pathname, {
    method: 'POST', redirect: 'manual',
    headers: Object.assign({ 'Content-Type': 'application/json' }, cookie ? { Cookie: cookie } : {}),
    body: JSON.stringify(body)
  });
}

test.before(async function () {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'teacher-tool-chinese-input-'));
  delete process.env.AZURE_STORAGE_CONNECTION_STRING;
  process.env.GAME_SHARE_LOCAL_ROOT = tempRoot;
  process.env.COOKIE_SECRET = 'chinese-input-test-secret';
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

test('sanitize keeps the task, word bank and minimum within limits', function () {
  var data = Core.sanitize({ title: '  我的周末 ', prompt: '写五句话。\n用生词。', words: '周末，公园 一起\n周末', minChars: 99999, webKeyboard: false });
  assert.equal(data.title, '我的周末');
  assert.equal(data.prompt, '写五句话。\n用生词。');
  assert.deepEqual(data.words, ['周末', '公园', '一起'], 'split on spaces/commas, duplicates dropped');
  assert.equal(data.minChars, 3000);
  assert.equal(data.webKeyboard, false);
  var empty = Core.sanitize(null);
  assert.equal(empty.title, '中文输入框');
  assert.equal(empty.minChars, 0);
  assert.equal(empty.webKeyboard, true, 'the web keyboard is on unless the teacher turns it off');
});

test('countHan counts Chinese characters only; usedWords finds bank words in 简 or 繁', function () {
  assert.equal(Core.countHan('我爱 Beijing，你呢？123'), 4);
  assert.deepEqual(Core.usedWords('周末我去了公園。', ['周末', '公园', '一起'], function (w) { return w === '公园' ? '公園' : w; }), ['周末', '公园']);
});

test('cleanWork keeps line breaks, checks the minimum and records bank words', function () {
  var payload = Core.sanitize({ words: ['周末', '公园'], minChars: 4 });
  assert.throws(function () { Core.cleanWork(payload, { text: '   ' }); }, /Write something/);
  assert.throws(function () { Core.cleanWork(payload, { text: '你好' }); }, /at least 4/);
  var work = Core.cleanWork(payload, { text: '周末\r\n我去公園玩。', shownWords: ['周末', '公園'], webKeyboard: true });
  assert.equal(work.text, '周末\n我去公園玩。');
  assert.equal(work.chars, 7);
  assert.deepEqual(work.used, ['周末', '公园']);
  assert.equal(work.wordTotal, 2);
  assert.equal(work.webKeyboard, true);
  assert.equal(Core.cleanWork(Core.sanitize({}), { text: '好'.repeat(6000) }).text.length, Core.MAX_TEXT);
});

test('students can hand in again; the teacher sees only the latest version', async function () {
  var created = await post('/api/game-shares', { gameType: 'chinese-input', version: 1, title: '我的周末', password: 'write-it', data: { prompt: '写一写', words: ['周末'] } });
  assert.equal(created.status, 201);
  var share = await created.json();
  var unlock = await post(share.url + '/unlock', { password: 'write-it' });
  var cookie = unlock.headers.get('set-cookie').split(';')[0];
  var page = await fetch(baseUrl + share.url, { headers: { Cookie: cookie } });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /chinese-input-player\.js/);

  assert.equal((await post(share.url + '/submit', { studentName: '小明', work: { text: '' } }, cookie)).status, 400);
  var first = await post(share.url + '/submit', { studentName: '小明', work: { text: '我喜欢周末。' } }, cookie);
  assert.equal(first.status, 201);
  var firstBody = (await first.json()).submission;
  assert.equal(firstBody.times, 1);

  var again = await post(share.url + '/submit', { studentName: ' 小明 ', work: { text: '我很喜欢周末，因为不上学。' } }, cookie);
  assert.equal(again.status, 201, 'a second hand-in is accepted');
  var againBody = (await again.json()).submission;
  assert.equal(againBody.times, 2);
  assert.equal(againBody.firstSubmittedAt, firstBody.submittedAt);

  var attempt = await (await post(share.url + '/attempt', { studentName: '小明' }, cookie)).json();
  assert.equal(attempt.submission.text, '我很喜欢周末，因为不上学。', 'reopening the link brings back the latest writing');

  var gallery = await (await post('/api/game-shares/' + share.shareId + '/gallery', { deleteToken: share.deleteToken })).json();
  assert.equal(gallery.submissions.length, 1);
  assert.equal(gallery.submissions[0].text, '我很喜欢周末，因为不上学。');
  assert.deepEqual(gallery.submissions[0].used, ['周末']);
});

test('other links that collect work still allow one hand-in per name', async function () {
  var data = { title: '像素画', grid: 12, words: [{ zh: '看书', py: 'kàn shū', en: 'read books' }], prompts: [] };
  var share = await (await post('/api/game-shares', { gameType: 'pixel-art', version: 1, password: 'draw-it', data: data })).json();
  var cookie = (await post(share.url + '/unlock', { password: 'draw-it' })).headers.get('set-cookie').split(';')[0];
  var work = { word: '看书', pixels: '4' + '0'.repeat(143) };
  assert.equal((await post(share.url + '/submit', { studentName: '小红', work: work }, cookie)).status, 201);
  assert.equal((await post(share.url + '/submit', { studentName: '小红', work: work }, cookie)).status, 409);
});

test('the tool page and the student-only box render', async function () {
  var page = await fetch(baseUrl + '/teaching-tools/chinese-input');
  assert.equal(page.status, 200);
  var html = await page.text();
  assert.match(html, /chinese-input\.js/);
  assert.match(html, /ciLinkHeading/);
  var student = await (await fetch(baseUrl + '/teaching-tools/chinese-input?student=1')).text();
  assert.match(student, /input-editor\.js/);
  assert.doesNotMatch(student, /ciLinkHeading/, 'students see only the box');
  assert.match(student, /noindex/);
});
