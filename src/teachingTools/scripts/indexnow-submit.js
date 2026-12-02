#!/usr/bin/env node
'use strict';

// Tells IndexNow (Bing, Yandex, ...) about new pages after a deploy.
//
// The deploy job runs it twice:
//   node scripts/indexnow-submit.js snapshot before.json   (before deploying)
//   node scripts/indexnow-submit.js submit before.json     (after deploying)
// "snapshot" saves the live sitemap's URLs and whether the live site already
// serves the IndexNow key. "submit" waits for the new deploy to answer,
// then sends only URLs that are new in the sitemap. The first deploy that
// adds the key file (snapshot without the key) sends every sitemap URL once.
// "submit --all" sends every URL regardless.
//
// SITE_URL overrides the site (default https://clsteachingtools.com).

var fs = require('fs');
var indexNow = require('../config/indexNow');

var SITE_URL = (process.env.SITE_URL || 'https://clsteachingtools.com').replace(/\/$/, '');
var MAX_URLS = 10000;

function urlsFromSitemap(xml) {
  var urls = [];
  var pattern = /<loc>\s*([^<]+?)\s*<\/loc>/g;
  var match;
  while ((match = pattern.exec(xml))) {
    urls.push(match[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'"));
  }
  return urls;
}

// Which URLs to send, given the snapshot taken before the deploy.
function urlsToSubmit(previous, current, options) {
  if ((options && options.all) || !previous || !previous.keyLive) return current.slice();
  var seen = new Set(previous.urls || []);
  return current.filter(function(url) { return !seen.has(url); });
}

function buildPayload(siteUrl, urls) {
  return {
    host: new URL(siteUrl).host,
    key: indexNow.KEY,
    keyLocation: siteUrl + indexNow.keyPath,
    urlList: urls.slice(0, MAX_URLS)
  };
}

async function fetchText(url) {
  var response = await fetch(url, { headers: { 'user-agent': 'clsteachingtools-indexnow' } });
  if (!response.ok) throw new Error(url + ' answered ' + response.status);
  return response.text();
}

async function keyIsLive(siteUrl) {
  try { return (await fetchText(siteUrl + indexNow.keyPath)).trim() === indexNow.KEY; }
  catch (error) { return false; }
}

// The app restarts after a deploy and can take ~40s to answer.
async function waitForKey(siteUrl, attempts, delayMs) {
  for (var i = 0; i < attempts; i++) {
    if (await keyIsLive(siteUrl)) return true;
    await new Promise(function(resolve) { setTimeout(resolve, delayMs); });
  }
  return false;
}

async function snapshot(file) {
  var data = { keyLive: await keyIsLive(SITE_URL), urls: [] };
  try { data.urls = urlsFromSitemap(await fetchText(SITE_URL + '/sitemap.xml')); }
  catch (error) { console.warn('Could not read the live sitemap:', error.message); }
  fs.writeFileSync(file, JSON.stringify(data));
  console.log('Snapshot: ' + data.urls.length + ' URLs, key ' + (data.keyLive ? 'live' : 'not live yet'));
}

async function submit(file, options) {
  var previous = null;
  if (file) {
    try { previous = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (error) { console.warn('No usable snapshot, sending every URL:', error.message); }
  }
  if (!(await waitForKey(SITE_URL, 18, 10000))) throw new Error('The key file ' + SITE_URL + indexNow.keyPath + ' is not live');
  var current = urlsFromSitemap(await fetchText(SITE_URL + '/sitemap.xml'));
  var urls = urlsToSubmit(previous, current, options);
  if (!urls.length) { console.log('No new URLs in the sitemap; nothing to send.'); return; }
  var response = await fetch(indexNow.endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify(buildPayload(SITE_URL, urls))
  });
  // 200 = accepted, 202 = accepted and the key is still being checked.
  if (response.status !== 200 && response.status !== 202) {
    throw new Error('IndexNow answered ' + response.status + ': ' + (await response.text()).slice(0, 300));
  }
  console.log('IndexNow accepted ' + urls.length + ' URL(s) (HTTP ' + response.status + '):');
  urls.forEach(function(url) { console.log('  ' + url); });
}

if (require.main === module) {
  var args = process.argv.slice(2);
  var command = args[0];
  var file = args.filter(function(arg, index) { return index > 0 && arg.indexOf('--') !== 0; })[0];
  var run = command === 'snapshot' && file ? snapshot(file)
    : command === 'submit' ? submit(file, { all: args.includes('--all') })
    : Promise.reject(new Error('Usage: indexnow-submit.js snapshot <file> | submit [<file>] [--all]'));
  run.catch(function(error) { console.error(error.message); process.exitCode = 1; });
}

module.exports = { urlsFromSitemap: urlsFromSitemap, urlsToSubmit: urlsToSubmit, buildPayload: buildPayload };
