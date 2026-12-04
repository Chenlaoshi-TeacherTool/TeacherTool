'use strict';

var crypto = require('crypto');
var express = require('express');
var bcrypt = require('bcryptjs');
var registry = require('../services/gameShareRegistry');
var storage = require('../services/gameShareStorage');
var membershipLimits = require('../services/membershipLimits');
// exceljs takes ~1 s to load and is only needed for exports, so it loads on
// first use instead of at startup (keeps Azure's start-up probe short).
var ExcelJS = { get Workbook() { return require('exceljs').Workbook; } };
var teacherActivities = require('../services/teacherActivities');
var publisher = require('../services/gameSharePublisher');

var router = express.Router();
var AUTH_COOKIE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
var ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
var MAX_ATTEMPTS = 10;
var attempts = new Map();

function isExpired(manifest) {
  return !manifest.expiresAt || new Date(manifest.expiresAt).getTime() < Date.now();
}

function cookieName(shareId) {
  return 'game_auth_' + shareId;
}

function safeEqual(left, right) {
  var leftBuffer = Buffer.from(String(left || ''));
  var rightBuffer = Buffer.from(String(right || ''));
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function attemptKey(req, shareId) {
  return String(req.ip || req.socket.remoteAddress || 'unknown') + ':' + shareId;
}

function getAttemptState(key) {
  var state = attempts.get(key);
  if (!state || state.resetAt <= Date.now()) {
    state = { count: 0, resetAt: Date.now() + ATTEMPT_WINDOW_MS };
    attempts.set(key, state);
  }
  return state;
}

function renderGate(res, manifest, error, status) {
  return res.status(status || 200).render('game-share/password-gate', {
    title: manifest.title,
    shareId: manifest.shareId,
    error: error || null
  });
}

async function loadManifest(req, res, next) {
  try {
    if (!storage.validShareId(req.params.id)) return next('route');
    var manifest = await storage.getManifest(req.params.id);
    if (!manifest) return next('route');
    if (isExpired(manifest)) {
      await storage.deleteShare(req.params.id);
      if (manifest.ownerKey) await teacherActivities.linkExpired('game', req.params.id);
      return res.status(410).render('game-share/expired', { title: 'Game Link Expired' });
    }
    req.gameShareManifest = manifest;
    next();
  } catch (error) {
    next(error);
  }
}

router.post('/api/game-shares', async function (req, res) {
  try {
    var body = req.body || {};
    var owner = teacherActivities.ownerKeyFor(req);
    var manifest = await publisher.publish({
      gameType: body.gameType, version: body.version, title: body.title, data: body.data, password: body.password,
      zhScript: body.zhScript, owner: owner, lifetimeMs: await membershipLimits.shareLifetimeMs(req),
      allowMembersOnly: await membershipLimits.canCollectStudentWork(req)
    });
    await teacherActivities.record(owner, { kind: 'game', id: manifest.shareId, gameType: manifest.gameType, version: manifest.version, title: manifest.title,
      createdAt: manifest.createdAt, expiresAt: manifest.expiresAt, payload: manifest.payload });
    res.status(201).json({
      shareId: manifest.shareId,
      url: '/play/' + manifest.shareId,
      deleteToken: manifest.deleteToken,
      expiresAt: manifest.expiresAt
    });
  } catch (error) {
    if (error.membersOnly) return res.status(403).json({ error: error.message, membersOnly: true });
    if (error.status === 400 || error.status === 413) return res.status(error.status).json({ error: error.message });
    console.error('game-share publish error:', error);
    res.status(500).json({ error: 'Could not create the game link.' });
  }
});

router.delete('/api/game-shares/:id', async function (req, res, next) {
  try {
    if (!storage.validShareId(req.params.id)) return next();
    var manifest = await storage.getManifest(req.params.id);
    if (!manifest) return res.status(404).json({ error: 'Game link not found.' });
    if (!safeEqual(req.body && req.body.deleteToken, manifest.deleteToken) && !teacherActivities.isOwnerRequest(req, manifest)) {
      return res.status(403).json({ error: 'Not authorized to delete this game link.' });
    }
    await storage.deleteShare(req.params.id);
    if (manifest.ownerKey) await teacherActivities.forget('game', req.params.id);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

function requireAssessment(req, res, next) {
  var manifest = req.gameShareManifest;
  if (!req.signedCookies || req.signedCookies[cookieName(manifest.shareId)] !== '1') {
    return res.status(401).json({ error: 'Enter the game password first.' });
  }
  if (!takesSubmissions(manifest)) {
    return res.status(400).json({ error: 'This link is not a quiz.' });
  }
  var name = typeof req.body.studentName === 'string' ? req.body.studentName.normalize('NFKC').trim().replace(/\s+/g, ' ') : '';
  if (!name || name.length > 80) return res.status(400).json({ error: 'Enter your name (up to 80 characters).' });
  req.studentName = name;
  res.set('Cache-Control', 'no-store');
  next();
}

router.post('/play/:id/attempt', loadManifest, requireAssessment, async function (req, res, next) {
  try {
    var submission = await storage.getSubmission(req.params.id, req.studentName);
    res.json({ studentName: req.studentName, submission: submission });
  } catch (error) { next(error); }
});

router.post('/play/:id/submit', loadManifest, requireAssessment, async function (req, res, next) {
  try {
    var existing = await storage.getSubmission(req.params.id, req.studentName);
    var manifest = req.gameShareManifest;
    var adapter = registry.get(manifest.gameType, manifest.version);
    // Links with `resubmit` (中文输入框) keep only the latest version of each student's work.
    var again = Boolean(existing && adapter.resubmit);
    if (existing && !again) return res.status(409).json({ error: 'This name has already submitted this quiz.', submission: existing });
    var submission;
    if (adapter.collectsWork) {
      submission = Object.assign({ studentName: req.studentName }, adapter.cleanWork(manifest.payload, req.body.work), { submittedAt: new Date().toISOString() });
      if (adapter.resubmit) {
        submission.firstSubmittedAt = (existing && (existing.firstSubmittedAt || existing.submittedAt)) || submission.submittedAt;
        submission.times = existing ? (Number(existing.times) || 1) + 1 : 1;
      }
    } else {
      var answers = req.body.answers;
      var correct = adapter.grade(manifest.payload, answers);
      submission = { studentName: req.studentName, answers: answers, correct: correct, score: correct.filter(Boolean).length, submittedAt: new Date().toISOString() };
    }
    if (!(await storage.saveSubmission(req.params.id, req.studentName, submission, { replace: Boolean(adapter.resubmit) }))) {
      return res.status(409).json({ error: 'This name has already submitted this quiz.', submission: await storage.getSubmission(req.params.id, req.studentName) });
    }
    res.status(201).json({ submission: submission });
  } catch (error) {
    if (error.status === 400) return res.status(400).json({ error: error.message });
    next(error);
  }
});

router.get('/play/:id', loadManifest, function (req, res, next) {
  var manifest = req.gameShareManifest;
  var authorized = req.signedCookies && req.signedCookies[cookieName(manifest.shareId)] === '1';
  if (!authorized) return renderGate(res, manifest);

  var adapter = registry.get(manifest.gameType, manifest.version);
  if (!adapter) return next();
  if (takesSubmissions(manifest)) res.set('Cache-Control', 'private, no-store');
  // The teacher's 简 / 繁 choice decides the whole student page, whatever the
  // student's own site setting is (services/zhHant.js converts it).
  var zhScript = publisher.normalizeZhScript(manifest.payload && manifest.payload.zhScript);
  if (zhScript) res.locals.zhScript = zhScript === 't' ? 'hant' : 'hans';
  var safeJson = JSON.stringify({
    zhScript: zhScript,
    shareId: manifest.shareId,
    gameType: manifest.gameType,
    version: manifest.version,
    title: manifest.title,
    data: adapter.studentData ? adapter.studentData(manifest.payload) : manifest.payload
  }).replace(/</g, '\\u003c');
  res.render(adapter.view, { title: manifest.title, gameDataJson: safeJson });
});

router.post('/play/:id/unlock', loadManifest, async function (req, res, next) {
  try {
    var manifest = req.gameShareManifest;
    var key = attemptKey(req, manifest.shareId);
    var state = getAttemptState(key);
    if (state.count >= MAX_ATTEMPTS) {
      res.set('Retry-After', String(Math.ceil((state.resetAt - Date.now()) / 1000)));
      return renderGate(res, manifest, 'Too many attempts. Please wait 15 minutes and try again.', 429);
    }

    var password = req.body && req.body.password;
    var matches = password && await bcrypt.compare(String(password), manifest.passwordHash);
    if (!matches) {
      state.count += 1;
      return renderGate(res, manifest, 'Incorrect password. Please try again.', 401);
    }

    attempts.delete(key);
    res.cookie(cookieName(manifest.shareId), '1', {
      signed: true,
      maxAge: AUTH_COOKIE_MAX_AGE_MS,
      httpOnly: true,
      sameSite: 'Lax',
      secure: req.secure || process.env.NODE_ENV === 'production'
    });
    res.redirect('/play/' + manifest.shareId);
  } catch (error) {
    next(error);
  }
});

// ===== Teacher views (My activities). Proof of ownership is either the delete
// token the creating browser keeps (sent in the body, never in a URL) or the
// signed-in teacher account recorded on the share. =====

function isQuiz(manifest) {
  return manifest.payload?.mode === 'assessment' && typeof registry.get(manifest.gameType, manifest.version)?.grade === 'function';
}

// Links whose students hand in work (pixel art) rather than answer a quiz.
function collectsWork(manifest) {
  return Boolean(registry.get(manifest.gameType, manifest.version)?.collectsWork);
}

function takesSubmissions(manifest) {
  return isQuiz(manifest) || collectsWork(manifest);
}

async function ownedManifest(req, shareId, deleteToken) {
  if (!storage.validShareId(shareId)) return null;
  var manifest = await storage.getManifest(shareId);
  if (!manifest || isExpired(manifest)) return null;
  if (!safeEqual(deleteToken, manifest.deleteToken) && !teacherActivities.isOwnerRequest(req, manifest)) return null;
  return manifest;
}

router.post('/api/game-shares/summary', async function (req, res, next) {
  try {
    if (!(await membershipLimits.canUseMyActivities(req))) return res.status(403).json({ error: 'My activities is part of the teacher membership.', membersOnly: true });
    var shares = Array.isArray(req.body && req.body.shares) ? req.body.shares.slice(0, 100) : [];
    var results = await Promise.all(shares.map(async function (share) {
      var shareId = String(share && share.shareId || '');
      var manifest = await ownedManifest(req, shareId, share && share.deleteToken);
      if (!manifest) return { shareId: shareId, exists: false };
      var summary = { shareId: shareId, exists: true, title: manifest.title, gameType: manifest.gameType, expiresAt: manifest.expiresAt, quiz: isQuiz(manifest), gallery: collectsWork(manifest),
        otherAccount: teacherActivities.ownedByOther(req, manifest) };
      if (summary.quiz || summary.gallery) summary.submissions = (await storage.listSubmissions(shareId)).length;
      return summary;
    }));
    res.set('Cache-Control', 'private, no-store').json({ shares: results });
  } catch (error) { next(error); }
});

async function loadResults(req, res) {
  var manifest = await ownedManifest(req, req.params.id, req.body && req.body.deleteToken);
  if (!manifest || !isQuiz(manifest)) { res.status(404).json({ error: 'Quiz results were not found for this link.' }); return null; }
  if (!(await membershipLimits.canViewQuizResults(req))) { res.status(403).json({ error: 'Class results are part of the teacher membership.' }); return null; }
  res.set('Cache-Control', 'private, no-store');
  return {
    title: manifest.title,
    expiresAt: manifest.expiresAt,
    gameType: manifest.gameType,
    prompts: manifest.gameType === 'hanzi-word-choice' ? manifest.payload.questions.map(function (question) { return question.word; }) : undefined,
    sentences: registry.get(manifest.gameType, manifest.version).answerKey(manifest.payload),
    submissions: await storage.listSubmissions(req.params.id)
  };
}

// The class gallery for a pixel-art link: the word list plus every drawing.
router.post('/api/game-shares/:id/gallery', async function (req, res, next) {
  try {
    var manifest = await ownedManifest(req, req.params.id, req.body && req.body.deleteToken);
    if (!manifest || !collectsWork(manifest)) return res.status(404).json({ error: 'This class gallery was not found. It may have expired.' });
    if (!(await membershipLimits.canCollectStudentWork(req))) return res.status(403).json({ error: 'The class gallery is part of the teacher membership.', membersOnly: true });
    res.set('Cache-Control', 'private, no-store').json({
      shareId: manifest.shareId, title: manifest.title, expiresAt: manifest.expiresAt, payload: manifest.payload,
      submissions: await storage.listSubmissions(manifest.shareId)
    });
  } catch (error) { next(error); }
});

router.post('/api/game-shares/:id/results', async function (req, res, next) {
  try {
    var results = await loadResults(req, res);
    if (results) res.json(results);
  } catch (error) { next(error); }
});

router.post('/api/game-shares/:id/results.xlsx', async function (req, res, next) {
  try {
    var results = await loadResults(req, res);
    if (!results) return;
    var workbook = new ExcelJS.Workbook();
    var count = results.sentences.length;
    var wordChoice = results.gameType === 'hanzi-word-choice';
    var sheet = workbook.addWorksheet('Results 结果');
    sheet.addRow(['Student 学生', 'Score 得分', 'Percent 百分比', 'Submitted 提交时间'].concat(results.sentences.map(function (_words, index) { return (wordChoice ? 'Q' : 'S') + (index + 1); })));
    results.submissions.forEach(function (submission) {
      sheet.addRow([submission.studentName, submission.score + ' / ' + count, count ? Math.round(submission.score / count * 100) / 100 : 0, submission.submittedAt ? new Date(submission.submittedAt) : '']
        .concat(results.sentences.map(function (_words, index) { return submission.correct[index] ? '✓' : '✗'; })));
    });
    var submitted = results.submissions.length;
    sheet.addRow(['Class correct rate 全班正确率', '', '', ''].concat(results.sentences.map(function (_words, index) {
      return submitted ? Math.round(results.submissions.filter(function (submission) { return submission.correct[index]; }).length / submitted * 100) / 100 : 0;
    })));
    sheet.getRow(1).font = { bold: true };
    sheet.getRow(sheet.rowCount).font = { bold: true };
    sheet.getColumn(1).width = 24; sheet.getColumn(2).width = 10; sheet.getColumn(3).width = 12; sheet.getColumn(4).width = 20;
    sheet.getColumn(3).numFmt = '0%'; sheet.getColumn(4).numFmt = 'yyyy-mm-dd hh:mm';
    for (var column = 5; column < 5 + count; column += 1) { sheet.getColumn(column).width = 7; sheet.getColumn(column).alignment = { horizontal: 'center' }; sheet.getCell(sheet.rowCount, column).numFmt = '0%'; }
    sheet.views = [{ state: 'frozen', xSplit: 1, ySplit: 1 }];
    var answers = workbook.addWorksheet('Answers 答案');
    answers.addRow(['Student 学生', wordChoice ? 'Question 题目' : 'Sentence 句子', 'Result 结果', 'Student answer 学生答案', 'Correct answer 正确答案']);
    results.submissions.forEach(function (submission) {
      results.sentences.forEach(function (words, index) {
        answers.addRow([submission.studentName, wordChoice ? (index + 1) + '. ' + results.prompts[index] : index + 1, submission.correct[index] ? '✓' : '✗', (submission.answers[index] || []).join(' '), words.join(' ')]);
      });
    });
    answers.getRow(1).font = { bold: true };
    answers.columns.forEach(function (column, index) { column.width = [24, 10, 10, 40, 40][index]; });
    var buffer = await workbook.xlsx.writeBuffer();
    res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.set('Content-Disposition', "attachment; filename=quiz-results.xlsx; filename*=UTF-8''" + encodeURIComponent((results.title || 'quiz').slice(0, 60) + ' - results.xlsx'));
    res.send(Buffer.from(buffer));
  } catch (error) { next(error); }
});

module.exports = router;
