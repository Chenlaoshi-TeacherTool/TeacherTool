'use strict';

const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const ai = require('../services/aiReading');
const { create } = require('../routes/unitTestReading');

const PASSAGE = '小明早上喜欢喝牛奶，吃面包。妈妈说水果很好吃，要多吃苹果和香蕉。小明说他最喜欢吃苹果。中午他和朋友一起吃饭。';
const GOOD = { title: '我的早饭', passage: PASSAGE, questions: [
  { type: 'tf', q: '小明喜欢喝牛奶。', answer: true },
  { type: 'mc', q: '小明最喜欢吃什么？', options: ['A. 苹果', '香蕉', '面包'], answer: 'A' },
  { type: 'short', q: '妈妈说要多吃什么？', answer: '水果' },
  { type: 'mc', q: '坏题', options: ['只有一个'], answer: 0 }
] };

function reply(content, status) {
  return { ok: (status || 200) < 300, status: status || 200, json: async () => ({ choices: [{ message: { content } }] }) };
}
const providers = [{ name: 'first', url: 'https://one.example', key: 'k1', model: 'm' }, { name: 'second', url: 'https://two.example', key: 'k2', model: 'm' }];
const quiet = { error() {} };

test('only providers with a key are used, in the configured order', () => {
  const list = ai.configured({ GROQ_API_KEY: 'g', GEMINI_API_KEY: 'x', AI_PROVIDER_ORDER: 'groq,gemini', AI_GROQ_MODEL: 'custom' });
  assert.deepEqual(list.map((p) => p.name), ['groq', 'gemini']);
  assert.equal(list[0].model, 'custom');
  assert.deepEqual(ai.configured({}), []);
});

test('Cloudflare needs both the token and the account id, and gets thinking turned off', async () => {
  assert.deepEqual(ai.configured({ CF_API_TOKEN: 't' }), []);
  const [cf] = ai.configured({ CF_API_TOKEN: 't', CF_ACCOUNT_ID: 'acc', GROQ_API_KEY: 'g' });
  assert.equal(cf.name, 'cloudflare');
  assert.equal(cf.url, 'https://api.cloudflare.com/client/v4/accounts/acc/ai/run/@cf/qwen/qwen3.8-27b');
  let sent;
  const fetch = async (url, init) => { sent = JSON.parse(init.body); return { ok: true, status: 200, json: async () => ({ success: true, result: { choices: [{ message: { content: JSON.stringify(GOOD) } }] } }) }; };
  const result = await ai.generate({ words: ['苹果'] }, { providers: [cf], fetch, log: quiet });
  assert.equal(result.provider, 'cloudflare');
  assert.deepEqual(sent.chat_template_kwargs, { enable_thinking: false });
  assert.equal(sent.model, undefined);
});

test('a passage that skips the unit words is rewritten once', async () => {
  let n = 0;
  const fetch = async () => reply(JSON.stringify(++n === 1 ? GOOD : Object.assign({}, GOOD, { passage: PASSAGE + '西瓜和面条也好吃。' })));
  const result = await ai.generate({ words: ['苹果', '西瓜', '面条'] }, { providers, fetch, log: quiet });
  assert.equal(n, 2);
  assert.deepEqual(result.missingWords, []);
});

test('a reply wrapped in prose is parsed, and broken questions are dropped', () => {
  const result = ai.validate(ai.parseJson('好的：```json\n' + JSON.stringify(GOOD) + '\n```'));
  assert.equal(result.questions.length, 3);
  assert.deepEqual(result.questions[1].options, ['苹果', '香蕉', '面包']);
  assert.equal(result.questions[1].answer, 0);
  assert.equal(ai.validate({ passage: '太短了', questions: GOOD.questions }), null);
});

test('the request needs Chinese words; question counts are capped', () => {
  assert.throws(() => ai.normalizeRequest({ words: ['apple'] }), { status: 400 });
  const req = ai.normalizeRequest({ words: ['苹果'], tf: 99, mc: 0, short: 0, known: 'abc我你我' });
  assert.equal(req.tf, 6);
  assert.equal(req.known, '我你');
});

test('a failing provider falls through to the next one', async () => {
  const calls = [];
  const fetch = async (url) => { calls.push(url); return url.includes('one') ? reply('', 429) : reply(JSON.stringify(GOOD)); };
  const result = await ai.generate({ words: ['苹果'] }, { providers, fetch, log: quiet });
  assert.equal(result.provider, 'second');
  assert.deepEqual(calls, ['https://one.example', 'https://two.example']);
});

test('too many unknown characters asks the same provider for a rewrite', async () => {
  const prompts = [];
  const simple = Object.assign({}, GOOD, { passage: '我喜欢苹果。我喜欢苹果。我喜欢苹果。我喜欢苹果。我喜欢苹果。我喜欢苹果。我喜欢苹果。' });
  const fetch = async (url, init) => {
    prompts.push(JSON.parse(init.body).messages[0].content);
    return reply(JSON.stringify(prompts.length === 1 ? GOOD : simple));
  };
  const result = await ai.generate({ words: ['苹果'], known: '我喜欢' }, { providers, fetch, log: quiet });
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /没学过的字/);
  assert.equal(result.passage, simple.passage);
});

test('no providers set up, or all failing, gives a clear error', async () => {
  await assert.rejects(ai.generate({ words: ['苹果'] }, { providers: [] }), { status: 503 });
  await assert.rejects(ai.generate({ words: ['苹果'] }, { providers, fetch: async () => reply('不是 JSON'), log: quiet }), { status: 502 });
});

async function serve(options) {
  const app = express();
  app.use('/api', create(Object.assign({ origin: 'https://site.example', onAzure: () => true }, options)));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = (headers, body) => fetch(base + '/api/unit-test/reading', {
    method: 'POST',
    headers: Object.assign({ 'content-type': 'application/json', origin: 'https://site.example', 'x-unit-test-request': 'reading' }, headers),
    body: JSON.stringify(body || { words: ['苹果'] })
  });
  return { server, post };
}

test('the route is members only and same-site only', async () => {
  const { server, post } = await serve({
    member: async (req) => ({ alice: { key: 'a' }, bob: { status: 403, error: 'members', membership: '/membership' } }[req.get('test-user')] || { status: 401, error: 'sign in' }),
    ai: { generate: async () => ({ title: 't', passage: PASSAGE, questions: [] }) }
  });
  try {
    assert.equal((await post({})).status, 401);
    const refused = await post({ 'test-user': 'bob' });
    assert.equal(refused.status, 403);
    assert.equal((await refused.json()).membership, '/membership');
    assert.equal((await post({ 'test-user': 'alice', origin: 'https://evil.example' })).status, 403);
    const ok = await post({ 'test-user': 'alice' });
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).passage, PASSAGE);
  } finally { server.close(); }
});

test('each teacher has a daily limit, and failed passages do not count', async () => {
  let fail = true;
  const { server, post } = await serve({
    perTeacherDaily: 2,
    member: async () => ({ key: 'a' }),
    ai: { generate: async () => { if (fail) { const e = new Error('busy'); e.status = 502; throw e; } return { passage: PASSAGE, questions: [] }; } }
  });
  try {
    assert.equal((await post({})).status, 502);
    fail = false;
    assert.equal((await (await post({})).json()).left, 1);
    assert.equal((await post({})).status, 200);
    assert.equal((await post({})).status, 429);
  } finally { server.close(); }
});
