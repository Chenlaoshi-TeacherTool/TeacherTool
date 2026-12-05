'use strict';

// Writes a reading passage and questions for 单元测试生成器 (members only, see
// routes/unitTestReading.js). Every provider speaks the OpenAI chat format;
// the first one that answers with a usable passage wins, the rest are fallbacks.
//
// Only providers with a key in the environment are used:
//   CF_API_TOKEN + CF_ACCOUNT_ID  Cloudflare Workers AI, Qwen (free 10,000
//                        Neurons a day; most natural Chinese, so it goes first)
//   GEMINI_API_KEY       Google AI Studio (free tier; Google may use free-tier
//                        prompts to improve its products — prompts hold only a
//                        word list, never student data)
//   GROQ_API_KEY         Groq (free plan)
//   OPENROUTER_API_KEY   OpenRouter (free ":free" models, 50 requests a day)
//   DEEPSEEK_API_KEY     DeepSeek (paid, about $0.0004 a passage; the paid
//                        backstop, planned as the main provider once members pay)
// Models can be changed without a deploy: AI_CF_MODEL, AI_GEMINI_MODEL,
// AI_GROQ_MODEL, AI_OPENROUTER_MODEL, AI_DEEPSEEK_MODEL.
// AI_PROVIDER_ORDER (e.g. "deepseek,cloudflare") sets the order.

var PROVIDERS = {
  // Cloudflare's own run endpoint (tested 2026-12-04). Qwen thinks at full
  // strength by default and spends the budget counting characters, so thinking is off.
  cloudflare: {
    url: function (env, model) { return 'https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(env.CF_ACCOUNT_ID) + '/ai/run/' + model; },
    key: 'CF_API_TOKEN', needs: ['CF_ACCOUNT_ID'], modelEnv: 'AI_CF_MODEL', model: '@cf/qwen/qwen3.8-27b',
    extra: { chat_template_kwargs: { enable_thinking: false } }, modelInUrl: true
  },
  gemini: { url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', key: 'GEMINI_API_KEY', modelEnv: 'AI_GEMINI_MODEL', model: 'gemini-flash-lite-latest' },
  groq: { url: 'https://api.groq.com/openai/v1/chat/completions', key: 'GROQ_API_KEY', modelEnv: 'AI_GROQ_MODEL', model: 'openai/gpt-oss-120b' },
  openrouter: { url: 'https://openrouter.ai/api/v1/chat/completions', key: 'OPENROUTER_API_KEY', modelEnv: 'AI_OPENROUTER_MODEL', model: 'openrouter/free' },
  deepseek: { url: 'https://api.deepseek.com/chat/completions', key: 'DEEPSEEK_API_KEY', modelEnv: 'AI_DEEPSEEK_MODEL', model: 'deepseek-chat' }
};
var DEFAULT_ORDER = ['cloudflare', 'gemini', 'groq', 'openrouter', 'deepseek'];
var HAN = /[㐀-鿿]/;

function configured(env) {
  env = env || process.env;
  var order = (env.AI_PROVIDER_ORDER || '').split(',').map(function (s) { return s.trim(); }).filter(function (s) { return PROVIDERS[s]; });
  if (!order.length) order = DEFAULT_ORDER;
  return order.filter(function (name) {
    var p = PROVIDERS[name];
    return env[p.key] && (p.needs || []).every(function (k) { return env[k]; });
  }).map(function (name) {
    var p = PROVIDERS[name];
    var model = (env[p.modelEnv] || p.model).trim();
    return { name: name, url: typeof p.url === 'function' ? p.url(env, model) : p.url, key: env[p.key].trim(), model: model, extra: p.extra || null, modelInUrl: Boolean(p.modelInUrl) };
  });
}

function clean(value, max) { return String(value == null ? '' : value).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max); }

// Checks and trims what the page sends.
function normalizeRequest(body) {
  body = body || {};
  var words = (Array.isArray(body.words) ? body.words : []).map(function (w) { return clean(w, 20); }).filter(function (w) { return HAN.test(w); }).slice(0, 40);
  var count = function (v, max) { var n = Math.round(Number(v)); return isFinite(n) ? Math.max(0, Math.min(max, n)) : 0; };
  var req = {
    words: words,
    topic: clean(body.topic, 60),
    grade: clean(body.grade, 30),
    length: Math.max(60, Math.min(400, count(body.length, 400) || 150)),
    known: Array.from(new Set(Array.from(clean(body.known, 4000)).filter(function (c) { return HAN.test(c); }))).join(''),
    tf: count(body.tf, 6), mc: count(body.mc, 6), short: count(body.short, 4),
    traditional: body.traditional === true
  };
  if (!req.words.length) { var e = new Error('Add the unit’s words first. / 请先输入生词。'); e.status = 400; throw e; }
  if (req.tf + req.mc + req.short === 0) req.tf = 2, req.mc = 2, req.short = 1;
  return req;
}

function prompt(req, unknown, missing) {
  var lines = [
    '你是给海外小学生出中文阅读题的老师。请写一篇简单的短文，并出阅读理解题。',
    '短文要求：',
    '- 大约 ' + req.length + ' 个汉字，用' + (req.traditional ? '繁体字' : '简体字') + '，句子短，适合' + (req.grade || '中文初学的小学生') + '。',
    '- 每个本课生词至少用一次：' + req.words.join('、') + '。',
    '- 用孩子说话的口语。每句不超过 15 个字。不用成语、四字词语、书面语和比喻（不要“微风轻拂”“翱翔天际”这样的词）。',
    req.topic ? '- 题目或话题：' + req.topic + '。' : '- 话题贴近学生生活（家庭、学校、食物、朋友等）。',
    req.known ? '- 只用学生学过的字。学过的字：' + req.known + '。不得已用到别的字要尽量少。' : '- 只用最常用的字，不用难字和成语。',
    '- 内容积极健康，不用真实人名。',
    '题目要求（答案都要能在短文里找到）：',
    '- 判断题 ' + req.tf + ' 道，答案是“对”或“错”，两种都要有。',
    '- 选择题 ' + req.mc + ' 道，每道 3 个选项，只有一个正确。',
    '- 问答题 ' + req.short + ' 道，参考答案一句话。',
    '只输出 JSON，不要别的文字，格式：',
    '{"title":"短文标题","passage":"短文","questions":[{"type":"tf","q":"句子","answer":true},{"type":"mc","q":"问题","options":["选项","选项","选项"],"answer":0},{"type":"short","q":"问题","answer":"参考答案"}]}'
  ];
  if (unknown && unknown.length) lines.push('上一稿用了学生没学过的字：' + unknown.join('') + '。请换成学过的字重新写。');
  if (missing && missing.length) lines.push('上一稿没有用上这些生词：' + missing.join('、') + '。重写时每个都要用上。');
  return lines.filter(Boolean).join('\n');
}

// The first {...} block in a reply, parsed. Models sometimes wrap JSON in prose or ``` fences.
function parseJson(text) {
  var s = String(text || '');
  var start = s.indexOf('{');
  var end = s.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(s.slice(start, end + 1)); } catch (error) { return null; }
}

// Keeps only well-formed questions; null if the reply is not a usable passage.
function validate(data) {
  if (!data || typeof data !== 'object') return null;
  var passage = clean(data.passage, 1500).replace(/\s*\n\s*/g, '\n');
  if ((passage.match(/[㐀-鿿]/g) || []).length < 30) return null;
  var questions = (Array.isArray(data.questions) ? data.questions : []).map(function (q) {
    if (!q || typeof q !== 'object') return null;
    var text = clean(q.q || q.question, 120).replace(/[|=]/g, '');
    if (!HAN.test(text)) return null;
    if (q.type === 'tf') {
      var a = q.answer;
      if (typeof a === 'string') a = /^(true|对|對|t|yes)$/i.test(a.trim());
      return { type: 'tf', q: text, answer: Boolean(a) };
    }
    if (q.type === 'mc') {
      var options = (Array.isArray(q.options) ? q.options : []).map(function (o) { return clean(o, 40).replace(/[|=]/g, '').replace(/^[A-D][.、．:：]\s*/, ''); }).filter(Boolean).slice(0, 4);
      var answer = typeof q.answer === 'string' && /^[A-D]$/i.test(q.answer.trim()) ? q.answer.trim().toUpperCase().charCodeAt(0) - 65 : Number(q.answer);
      if (options.length < 2 || !(answer >= 0 && answer < options.length)) return null;
      return { type: 'mc', q: text, options: options, answer: answer };
    }
    if (q.type === 'short') return { type: 'short', q: text, answer: clean(q.answer, 80).replace(/[|=]/g, '') };
    return null;
  }).filter(Boolean).slice(0, 16);
  if (!questions.length) return null;
  return { title: clean(data.title, 30), passage: passage, questions: questions };
}

function missingWords(passage, words) {
  return words.filter(function (w) { return passage.indexOf(w) === -1; });
}

function unknownChars(passage, known) {
  if (!known) return [];
  var set = new Set(Array.from(known));
  return Array.from(new Set(Array.from(passage).filter(function (c) { return HAN.test(c) && !set.has(c); })));
}

async function callProvider(provider, text, options) {
  var fetchImpl = options.fetch || fetch;
  var response = await fetchImpl(provider.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + provider.key },
    body: JSON.stringify(Object.assign(provider.modelInUrl ? {} : { model: provider.model },
      { temperature: 0.7, max_tokens: 2500, messages: [{ role: 'user', content: text }] }, provider.extra || {})),
    signal: AbortSignal.timeout(options.timeoutMs || 40000)
  });
  if (!response.ok) {
    var error = new Error(provider.name + ' answered ' + response.status);
    error.status = response.status;
    throw error;
  }
  var body = await response.json();
  if (body && body.result && !body.choices) body = body.result; // Cloudflare wraps the answer in result
  return body && body.choices && body.choices[0] && body.choices[0].message && body.choices[0].message.content;
}

// Tries each provider in turn. When the class's known characters are given and
// the passage uses too many others, asks the same provider once more to swap them.
async function generate(input, options) {
  options = options || {};
  var req = normalizeRequest(input);
  var providers = options.providers || configured(options.env);
  if (!providers.length) { var none = new Error('AI reading is not set up yet. / AI 出题还没有开通。'); none.status = 503; throw none; }
  var log = options.log || console;
  var allowed = req.known ? req.known + req.words.join('') : '';
  for (var i = 0; i < providers.length; i++) {
    var provider = providers[i];
    try {
      var result = validate(parseJson(await callProvider(provider, prompt(req), options)));
      if (!result) throw new Error(provider.name + ' gave no usable passage');
      // One rewrite when the passage uses many unknown characters or skips
      // more than a third of the unit's words; keep whichever draft is better.
      var score = function (r) { return unknownChars(r.passage, allowed).length + 2 * missingWords(r.passage, req.words).length; };
      var unknown = unknownChars(result.passage, allowed);
      var missing = missingWords(result.passage, req.words);
      if (unknown.length > 3 || missing.length > req.words.length / 3) {
        var retry = validate(parseJson(await callProvider(provider, prompt(req, unknown, missing), options).catch(function () { return null; })));
        if (retry && score(retry) < score(result)) result = retry;
      }
      result.missingWords = missingWords(result.passage, req.words);
      result.provider = provider.name;
      return result;
    } catch (error) {
      log.error('ai reading:', provider.name, error.message);
    }
  }
  var failed = new Error('The AI services are busy. Please try again in a minute. / AI 服务繁忙，请稍后再试。');
  failed.status = 502;
  throw failed;
}

module.exports = { generate: generate, configured: configured, normalizeRequest: normalizeRequest, validate: validate, parseJson: parseJson, prompt: prompt, unknownChars: unknownChars, missingWords: missingWords, PROVIDERS: PROVIDERS };
