'use strict';

// IndexNow (https://www.indexnow.org) lets the site tell Bing, Yandex and the
// other participating search engines which URLs changed, instead of waiting
// for them to re-crawl. The key is public by design: it only proves that
// whoever submits URLs for clsteachingtools.com can also put a file on it.
// The site serves it at /<key>.txt (routes/index.js) and
// scripts/indexnow-submit.js sends URLs after each deploy.
var KEY = '1c75abfd4b90bb8c5927878a7ca3f1d5';

module.exports = {
  KEY: KEY,
  keyPath: '/' + KEY + '.txt',
  endpoint: 'https://api.indexnow.org/indexnow'
};
