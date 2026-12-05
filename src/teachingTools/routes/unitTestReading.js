'use strict';

var express = require('express');

// POST /api/unit-test/reading — 单元测试生成器's AI reading passage.
// Members only (decided 2026-12-04): signed-in teachers with active access
// (trial or activation code) and site admins. Not tied to MEMBERSHIP_LIMITS_ENABLED,
// because every call uses the AI providers' daily allowance.
// Local testing: AI_READING_DEV_MEMBER=true lets localhost act as a member
// (never on Azure, where WEBSITE_INSTANCE_ID is set).
function create(options) {
  options = options || {};
  var ai = options.ai || require('../services/aiReading');
  var teacherLibrary = function () { return require('./teacherLibrary'); };
  var onAzure = options.onAzure || function () { return Boolean(process.env.WEBSITE_INSTANCE_ID); };
  var origin = new URL(options.origin || process.env.SITE_URL || 'https://clsteachingtools.com').origin;
  var now = options.now || Date.now;
  var perTeacherDaily = options.perTeacherDaily || Number(process.env.AI_READING_TEACHER_DAILY) || 20;
  var siteDaily = options.siteDaily || Number(process.env.AI_READING_SITE_DAILY) || 300;

  // Resolves to { key } for a member, or { status, error } when refused.
  var member = options.member || async function (req) {
    if (!onAzure() && process.env.AI_READING_DEV_MEMBER === 'true') return { key: 'local-dev' };
    var user = teacherLibrary().trustedUser(req);
    if (!user) return { status: 401, error: 'Sign in with your teacher account to use AI reading. / 请先登录老师账户。' };
    var key = teacherLibrary().ownerKey(user);
    var admin = user.provider === 'aad' && (process.env.ADMIN_USER_IDS || '').split(',').map(function (id) { return id.trim(); }).includes(user.id);
    if (admin) return { key: key };
    try { if (await require('../services/teacherLibraryRepository').hasActiveAccess(key)) return { key: key }; }
    catch (error) { return { status: 503, error: 'Membership check failed. Please try again. / 会员查询失败，请再试一次。' }; }
    return { status: 403, error: 'AI reading is for members. / AI 出阅读题是会员功能。', membership: '/membership' };
  };

  function sameSite(req) {
    var from = req.get('origin') || '';
    var local = !onAzure() && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(from);
    return (from === origin || local) && req.get('x-unit-test-request') === 'reading' &&
      (!req.get('sec-fetch-site') || req.get('sec-fetch-site') === 'same-origin');
  }

  // Daily counters, reset at the next UTC midnight. One instance, so memory is enough.
  var counts = new Map();
  function day() { return new Date(now()).toISOString().slice(0, 10); }
  function used(key) { var e = counts.get(key); return e && e.day === day() ? e.count : 0; }
  function add(key) {
    var today = day();
    if (counts.size > 5000) counts.forEach(function (e, k) { if (e.day !== today) counts.delete(k); });
    counts.set(key, { day: today, count: used(key) + 1 });
  }
  function refund(key) { var e = counts.get(key); if (e && e.day === day() && e.count > 0) e.count -= 1; }

  var router = express.Router();
  router.post('/unit-test/reading', express.json({ limit: '20kb' }), async function (req, res) {
    res.set('Cache-Control', 'no-store');
    if (!sameSite(req)) return res.status(403).json({ error: 'Request refused. / 请求被拒绝。' });
    var who = await member(req);
    if (!who.key) return res.status(who.status).json({ error: who.error, membership: who.membership || null });
    if (used('teacher:' + who.key) >= perTeacherDaily) return res.status(429).json({ error: 'You have used today’s ' + perTeacherDaily + ' AI passages. Try again tomorrow. / 今天的 AI 出题次数用完了，明天再来。' });
    if (used('site') >= siteDaily) return res.status(429).json({ error: 'AI reading has reached today’s limit for the site. Try again tomorrow. / 今天全站的 AI 出题次数用完了，明天再来。' });
    add('teacher:' + who.key);
    add('site');
    try {
      var result = await ai.generate(req.body);
      res.json(Object.assign(result, { left: perTeacherDaily - used('teacher:' + who.key) }));
    } catch (error) {
      // A failed passage does not use up the teacher's allowance.
      refund('teacher:' + who.key);
      refund('site');
      res.status(error.status || 500).json({ error: error.status ? error.message : 'Something went wrong. / 出错了。' });
    }
  });
  return router;
}

module.exports = create();
module.exports.create = create;
