'use strict';

var assert = require('node:assert/strict');
var test = require('node:test');
var store = require('../services/siteContentStore');
store.refresh = async function() {};
store.get = function() { return { articles: [], toolGuides: {}, recommendations: [] }; };
var app = require('../app');
var indexNow = require('../config/indexNow');
var submit = require('../scripts/indexnow-submit');
var server;
var base;

test.before(async function() {
  server = app.listen(0, '127.0.0.1');
  await new Promise(function(resolve) { server.once('listening', resolve); });
  base = 'http://127.0.0.1:' + server.address().port;
});
test.after(function() { server.close(); });

test('the IndexNow key file is served as plain text at the site root', async function() {
  assert.match(indexNow.KEY, /^[a-f0-9]{32}$/);
  var response = await fetch(base + indexNow.keyPath);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/plain/);
  assert.equal(await response.text(), indexNow.KEY);
});

test('sitemap URLs are read back unescaped', async function() {
  var urls = submit.urlsFromSitemap(await (await fetch(base + '/sitemap.xml')).text());
  assert.ok(urls.length > 50);
  assert.ok(urls.every(function(url) { return /^https?:\/\//.test(url) && url.indexOf('&amp;') === -1; }));
  assert.deepEqual(submit.urlsFromSitemap('<url><loc>https://a.com/x?a=1&amp;b=2</loc></url>'), ['https://a.com/x?a=1&b=2']);
});

test('only new URLs are sent, except on the first deploy or with --all', function() {
  var current = ['https://a.com/', 'https://a.com/new'];
  assert.deepEqual(submit.urlsToSubmit({ keyLive: true, urls: ['https://a.com/'] }, current), ['https://a.com/new']);
  assert.deepEqual(submit.urlsToSubmit({ keyLive: false, urls: ['https://a.com/'] }, current), current);
  assert.deepEqual(submit.urlsToSubmit(null, current), current);
  assert.deepEqual(submit.urlsToSubmit({ keyLive: true, urls: current }, current, { all: true }), current);
  assert.deepEqual(submit.urlsToSubmit({ keyLive: true, urls: current }, current), []);
});

test('the payload names the host, key and key location', function() {
  assert.deepEqual(submit.buildPayload('https://clsteachingtools.com', ['https://clsteachingtools.com/a']), {
    host: 'clsteachingtools.com',
    key: indexNow.KEY,
    keyLocation: 'https://clsteachingtools.com' + indexNow.keyPath,
    urlList: ['https://clsteachingtools.com/a']
  });
});
