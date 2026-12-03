'use strict';

var crypto = require('crypto');
var express = require('express');
var multer = require('multer');
var rateLimit = require('../services/rateLimit');
var bcrypt = require('bcryptjs');
var router = express.Router();
var bookStorage = require('../services/bookGeneratorStorage');
var siteContentStore = require('../services/siteContentStore');
var membershipLimits = require('../services/membershipLimits');
var teacherActivities = require('../services/teacherActivities');

var MAX_PAGES = 20;
var SIZE_LIMITS = {
  image: 5 * 1024 * 1024,
  narration: 10 * 1024 * 1024,
  music: 15 * 1024 * 1024
};
var AUDIO_MEMBERS_ONLY = 'Narration and background music are part of the teacher membership. Books with pictures and captions can still be published.';
var AUTH_COOKIE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

var upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: Math.max(SIZE_LIMITS.image, SIZE_LIMITS.narration, SIZE_LIMITS.music), files: 1 }
});

// Uploads are held in memory until they reach blob storage, and no sign-in is
// needed, so cap them before multer reads the body: a generous per-IP budget
// (a whole class may share one school IP) and a site-wide cap on uploads in
// progress at once (6 x 15 MB at most). The page retries a 503 by itself.
var uploadsPerClient = rateLimit.perClient({
  windowMs: 10 * 60 * 1000,
  max: 300,
  message: 'Too many uploads from this network. Please wait a few minutes and try again. / 上传太频繁，请稍等几分钟再试。'
});
var uploadsInProgress = rateLimit.concurrency({
  max: 6,
  message: 'The server is busy. Please try again in a moment. / 服务器正忙，请稍后再试。'
});

// multer's own errors (file over 15 MB, extra files) as JSON the page can show.
function receiveFile(req, res, next) {
  upload.single('file')(req, res, function (err) {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      var tooBig = err.code === 'LIMIT_FILE_SIZE';
      return res.status(tooBig ? 413 : 400).json({ error: tooBig
        ? 'File too large (max ' + Math.round(SIZE_LIMITS.music / (1024 * 1024)) + 'MB). / 文件太大（最大' + Math.round(SIZE_LIMITS.music / (1024 * 1024)) + 'MB）。'
        : 'Upload one file at a time. / 请一次上传一个文件。' });
    }
    next(err);
  });
}

function isExpired(manifest) {
  return !manifest.expiresAt || new Date(manifest.expiresAt).getTime() < Date.now();
}

function authCookieName(bookId) {
  return 'book_auth_' + bookId;
}

function draftToken(draftId) {
  var secret = process.env.BOOK_DRAFT_SECRET || process.env.COOKIE_SECRET || 'dev-only-cookie-secret-change-in-production';
  return crypto.createHmac('sha256', secret).update(draftId).digest('hex');
}

function validDraftToken(draftId, token) {
  var expected = Buffer.from(draftToken(draftId));
  var supplied = Buffer.from(String(token || ''));
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}

function safeEqual(left, right) {
  var leftBuffer = Buffer.from(String(left || ''));
  var rightBuffer = Buffer.from(String(right || ''));
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

// ===== Editor page =====

router.get('/teaching-tools/book-generator', function (req, res) {
  res.render('low-prep-activities/book-generator', {
    title: 'Book Generator',
    toolGuide: siteContentStore.get().toolGuides['book-generator'] || null
  });
});

router.post('/api/book-generator/drafts', async function (req, res, next) {
  try {
    var requestedId = req.body && req.body.draftId;
    if (requestedId && !/^[a-zA-Z0-9-]+$/.test(requestedId)) {
      return res.status(400).json({ error: 'Invalid draftId.' });
    }
    var draftId = requestedId || crypto.randomUUID();
    var existing = requestedId ? await bookStorage.getManifest(draftId) : null;
    if (existing && (!req.body.deleteToken || !existing.deleteToken || !safeEqual(req.body.deleteToken, existing.deleteToken))) {
      return res.status(403).json({ error: 'This draft cannot be changed from this browser.' });
    }
    res.status(201).json({ draftId: draftId, draftToken: draftToken(draftId) });
  } catch (error) {
    next(error);
  }
});

// ===== Draft asset upload =====

router.post('/api/book-generator/pages/upload', uploadsPerClient, uploadsInProgress, receiveFile, async function (req, res) {
  try {
    var draftId = req.body.draftId;
    var pageId = req.body.pageId;
    var kind = req.body.kind;
    if (!draftId || !/^[a-zA-Z0-9-]+$/.test(draftId)) {
      return res.status(400).json({ error: 'Invalid draftId.' });
    }
    if (!pageId || !/^[a-zA-Z0-9-]+$/.test(pageId)) {
      return res.status(400).json({ error: 'Invalid pageId.' });
    }
    if (['image', 'narration', 'music'].indexOf(kind) === -1) {
      return res.status(400).json({ error: 'Invalid kind.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded.' });
    }
    if (!validDraftToken(draftId, req.body.draftToken)) {
      return res.status(403).json({ error: 'This published book cannot be changed from this browser.' });
    }
    if (kind !== 'image' && !(await membershipLimits.canUseBookAudio(req))) {
      return res.status(403).json({ error: AUDIO_MEMBERS_ONLY });
    }
    if (req.file.size > SIZE_LIMITS[kind]) {
      return res.status(400).json({ error: 'File too large for ' + kind + ' (max ' + Math.round(SIZE_LIMITS[kind] / (1024 * 1024)) + 'MB).' });
    }

    var blobName = await bookStorage.uploadAsset(draftId, pageId, kind, req.file);
    res.json({ blobName: blobName, previewUrl: bookStorage.getReadUrl(draftId, blobName) });
  } catch (err) {
    console.error('book-generator upload error:', err);
    res.status(500).json({ error: 'Upload failed.' });
  }
});

// ===== Publish (finalize a book and generate the share link) =====

router.post('/api/book-generator/publish', async function (req, res) {
  try {
    var body = req.body || {};
    var draftId = body.draftId;
    var password = body.password;
    var pages = Array.isArray(body.pages) ? body.pages : [];

    if (!draftId || !/^[a-zA-Z0-9-]+$/.test(draftId)) {
      return res.status(400).json({ error: 'Invalid draftId.' });
    }
    if (!validDraftToken(draftId, body.draftToken)) {
      return res.status(403).json({ error: 'This draft cannot be published from this browser.' });
    }
    var existing = await bookStorage.getManifest(draftId);
    if (!password || String(password).length < 4) {
      return res.status(400).json({ error: 'Password must be at least 4 characters.' });
    }
    if (pages.length === 0) {
      return res.status(400).json({ error: 'Add at least one page.' });
    }
    if (pages.length > MAX_PAGES) {
      return res.status(400).json({ error: 'A book can have at most ' + MAX_PAGES + ' pages.' });
    }
    for (var i = 0; i < pages.length; i++) {
      if (!pages[i].imageBlob) {
        return res.status(400).json({ error: 'Page ' + (i + 1) + ' is missing an image.' });
      }
    }

    if ((body.musicBlob || pages.some(function (page) { return page.narrationBlob; })) && !(await membershipLimits.canUseBookAudio(req))) {
      return res.status(403).json({ error: AUDIO_MEMBERS_ONLY });
    }

    var passwordHash = await bcrypt.hash(String(password), 10);
    var deleteToken = existing ? existing.deleteToken : crypto.randomUUID();
    var now = new Date();
    var manifest = {
      bookId: draftId,
      title: typeof body.title === 'string' ? body.title.slice(0, 200) : '',
      passwordHash: passwordHash,
      deleteToken: deleteToken,
      createdAt: existing ? existing.createdAt : now.toISOString(),
      expiresAt: new Date(now.getTime() + await membershipLimits.shareLifetimeMs(req)).toISOString(),
      pages: pages.map(function (page) {
        return {
          id: page.id,
          caption: typeof page.caption === 'string' ? page.caption.slice(0, 2000) : '',
          imageBlob: page.imageBlob,
          narrationBlob: page.narrationBlob || null
        };
      }),
      musicBlob: body.musicBlob || null
    };
    var owner = (existing && existing.ownerKey) || teacherActivities.ownerKeyFor(req);
    if (owner) manifest.ownerKey = owner;

    await bookStorage.saveManifest(draftId, manifest);
    if (owner && !(existing && existing.ownerKey)) await teacherActivities.record(owner, { kind: 'book', id: draftId, gameType: 'book', title: manifest.title, createdAt: manifest.createdAt });
    res.json({ bookId: draftId, url: '/book/' + draftId, deleteToken: deleteToken });
  } catch (err) {
    console.error('book-generator publish error:', err);
    res.status(500).json({ error: 'Could not publish this book.' });
  }
});

// ===== Summary for My activities (delete token proves the book is yours) =====

router.post('/api/book-generator/summary', async function (req, res) {
  try {
    if (!(await membershipLimits.canUseMyActivities(req))) return res.status(403).json({ error: 'My activities is part of the teacher membership.', membersOnly: true });
    var books = Array.isArray(req.body && req.body.books) ? req.body.books.slice(0, 100) : [];
    var results = await Promise.all(books.map(async function (book) {
      var bookId = String(book && book.bookId || '');
      if (!/^[a-zA-Z0-9-]+$/.test(bookId)) return { bookId: bookId, exists: false };
      var manifest = await bookStorage.getManifest(bookId);
      if (!manifest || isExpired(manifest) || (!safeEqual(book.deleteToken, manifest.deleteToken) && !teacherActivities.isOwnerRequest(req, manifest))) return { bookId: bookId, exists: false };
      return { bookId: bookId, exists: true, title: manifest.title, expiresAt: manifest.expiresAt, pages: manifest.pages.length, otherAccount: teacherActivities.ownedByOther(req, manifest) };
    }));
    res.set('Cache-Control', 'private, no-store').json({ books: results });
  } catch (err) {
    console.error('book-generator summary error:', err);
    res.status(500).json({ error: 'Could not load your books.' });
  }
});

// ===== Delete a book (requires the delete token issued at publish time) =====

router.delete('/api/book-generator/books/:id', async function (req, res) {
  try {
    var bookId = req.params.id;
    var manifest = await bookStorage.getManifest(bookId);
    if (!manifest) return res.status(404).json({ error: 'Book not found.' });

    var deleteToken = req.body && req.body.deleteToken;
    if ((!deleteToken || !safeEqual(deleteToken, manifest.deleteToken)) && !teacherActivities.isOwnerRequest(req, manifest)) {
      return res.status(403).json({ error: 'Not authorized to delete this book.' });
    }

    await bookStorage.deleteBook(bookId);
    if (manifest.ownerKey) await teacherActivities.forget('book', bookId);
    res.json({ ok: true });
  } catch (err) {
    console.error('book-generator delete error:', err);
    res.status(500).json({ error: 'Could not delete this book.' });
  }
});

// ===== Share link: password gate + player =====

router.get('/book/:id', async function (req, res, next) {
  try {
    var bookId = req.params.id;
    var manifest = await bookStorage.getManifest(bookId);
    if (!manifest) return next();

    if (isExpired(manifest)) {
      await bookStorage.deleteBook(bookId);
      if (manifest.ownerKey) await teacherActivities.linkExpired('book', bookId);
      return res.status(410).render('book-generator/expired', { title: 'Book Expired' });
    }

    var authorized = req.signedCookies && req.signedCookies[authCookieName(bookId)] === '1';
    if (!authorized) {
      return res.render('book-generator/password-gate', { title: manifest.title || 'Enter Password', bookId: bookId, error: null });
    }

    var pages = manifest.pages.map(function (page) {
      return {
        id: page.id,
        caption: page.caption,
        imageUrl: bookStorage.getReadUrl(bookId, page.imageBlob),
        narrationUrl: page.narrationBlob ? bookStorage.getReadUrl(bookId, page.narrationBlob) : null
      };
    });
    var musicUrl = manifest.musicBlob ? bookStorage.getReadUrl(bookId, manifest.musicBlob) : null;

    var bookData = { title: manifest.title, pages: pages, musicUrl: musicUrl };

    res.render('book-generator/player', {
      title: manifest.title || 'Book',
      bookData: bookData,
      bookDataJson: JSON.stringify(bookData).replace(/</g, '\\u003c')
    });
  } catch (err) { next(err); }
});

router.post('/book/:id/unlock', async function (req, res, next) {
  try {
    var bookId = req.params.id;
    var manifest = await bookStorage.getManifest(bookId);
    if (!manifest) return next();

    if (isExpired(manifest)) {
      await bookStorage.deleteBook(bookId);
      if (manifest.ownerKey) await teacherActivities.linkExpired('book', bookId);
      return res.status(410).render('book-generator/expired', { title: 'Book Expired' });
    }

    var password = req.body && req.body.password;
    var matches = password && (await bcrypt.compare(String(password), manifest.passwordHash));
    if (!matches) {
      return res.status(401).render('book-generator/password-gate', {
        title: manifest.title || 'Enter Password',
        bookId: bookId,
        error: 'Incorrect password. Please try again.'
      });
    }

    res.cookie(authCookieName(bookId), '1', {
      signed: true,
      maxAge: AUTH_COOKIE_MAX_AGE_MS,
      httpOnly: true,
      sameSite: 'Lax'
    });
    res.redirect('/book/' + bookId);
  } catch (err) { next(err); }
});

// ===== Local-dev asset serving (only reachable when Azure Blob Storage isn't configured) =====

if (!bookStorage.isAzureConfigured()) {
  router.use(bookStorage.LOCAL_URL_PREFIX, express.static(bookStorage.LOCAL_ROOT));
}

module.exports = router;
