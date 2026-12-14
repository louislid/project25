// Phase 3A unit tests: coach data, memory rules, permissions, context, costs, and the Worker relay.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as L from '../js/logic.js';
import * as K from '../js/coach/core.js';
import { buildContext, chatRequest, SYSTEM_PROMPT } from '../js/coach/context.js';
import worker, { costUsd as workerCost } from '../worker/index.js';

const TODAY = '2026-12-24';
const NOW = '2026-12-24T10:00:00.000Z';

function sampleState() {
  const s = L.defaultState('2026-12-14');
  s.onboarded = true;
  s.settings.name = 'Alex';
  s.tasks.push({ id: 't1', title: 'Pay credit card', notes: '', area: 'finance', due: TODAY, estimate: null, steps: [], recur: 'none', priority: null, essential: false, done: false, doneAt: null, createdAt: '2026-12-14' });
  s.tasks.push({ id: 't2', title: 'Book dentist', notes: '', area: 'life', due: TODAY, estimate: null, steps: [], recur: 'none', priority: TODAY, essential: false, done: false, doneAt: null, createdAt: '2026-12-14' });
  s.sobriety[0].weeklySpend = 70;
  s.journal.push({ id: 'j1', date: '2026-12-23', kind: 'difficult', text: 'SECRET-JOURNAL-TEXT about a hard day', createdAt: '2026-12-23T20:00:00.000Z', updatedAt: '' });
  s.moodLog.push({ id: 'm1', date: TODAY, at: NOW, mood: 4, energy: 3, stress: 2, motivation: 4, tags: [], note: 'SECRET-MOOD-NOTE' });
  s.substanceLog.push({ id: 'u1', trackerId: 'alcohol', kind: 'use', date: '2026-12-20', at: '2026-12-20T22:00:00.000Z', intensity: null, amount: '', trigger: 'work drinks', note: 'SECRET-SUBSTANCE-NOTE' });
  s.workouts.push({ id: 'w1', date: '2026-12-22', at: '2026-12-22T18:00:00.000Z', exercises: [{ id: 'e', name: 'Bench press', sets: [{ reps: 5, weight: 60 }] }], note: '', minutes: 45, routineId: null });
  return L.normalise(s, TODAY);
}

test('coach defaults: off, sensitive categories off, normalise round-trips', () => {
  const k = K.defaultCoach();
  assert.equal(k.settings.enabled, false);
  assert.equal(K.ready(k), false);
  for (const id of ['mood', 'journal', 'substances', 'finance']) assert.equal(k.settings.permissions[id], false, id);
  for (const id of ['tasks', 'goals', 'habits', 'gym']) assert.equal(k.settings.permissions[id], true, id);
  assert.deepEqual(K.normaliseCoach(JSON.parse(JSON.stringify(k))), k);
  // enabled without consent is not allowed
  assert.equal(K.normaliseCoach({ settings: { enabled: true } }).settings.enabled, false);
  const r = { ...k, settings: { ...k.settings, enabled: true, consentAt: NOW, workerUrl: 'https://x.workers.dev', deviceToken: 'a'.repeat(64) } };
  assert.equal(K.ready(K.normaliseCoach(r)), true);
  assert.equal(K.ready(K.normaliseCoach({ ...r, settings: { ...r.settings, workerUrl: 'http://insecure' } })), false);
});

test('backups never include the device token', () => {
  const k = K.defaultCoach();
  k.settings.deviceToken = 'b'.repeat(64);
  k.settings.enabled = true; k.settings.consentAt = NOW;
  const e = K.exportable(k);
  assert.equal(e.settings.deviceToken, '');
  assert.equal(e.settings.enabled, false);
  assert.equal(k.settings.deviceToken, 'b'.repeat(64), 'original untouched');
});

test('context respects permissions: sensitive data never included unless switched on', () => {
  const s = sampleState();
  const k = K.defaultCoach();
  const ctx = buildContext(s, k, TODAY, { now: new Date(NOW) });
  assert.match(ctx.text, /Alex/);
  assert.match(ctx.text, /Book dentist/);
  assert.match(ctx.text, /Bench press 60kg x 5/);
  for (const secret of ['SECRET-JOURNAL-TEXT', 'SECRET-MOOD-NOTE', 'SECRET-SUBSTANCE-NOTE', 'Pay credit card', 'Alcohol', 'Mood (']) assert.ok(!ctx.text.includes(secret), secret);
  assert.match(ctx.text, /NOT SHARED.*journal entries/);
  // Switch categories on one at a time
  k.settings.permissions.journal = true;
  assert.match(buildContext(s, k, TODAY).text, /SECRET-JOURNAL-TEXT/);
  k.settings.permissions.substances = true;
  const t = buildContext(s, k, TODAY).text;
  assert.match(t, /Alcohol \(goal: stop completely\): current run 3 days/);
  assert.ok(!t.includes('SECRET-SUBSTANCE-NOTE'), 'free-text substance notes are never sent');
  assert.ok(!t.includes('; money saved'), 'money is finance, still off');
  k.settings.permissions.finance = true;
  assert.match(buildContext(s, k, TODAY).text, /Pay credit card/);
  assert.match(buildContext(s, k, TODAY).text, /; money saved £90/);
  k.settings.permissions.mood = true;
  const m = buildContext(s, k, TODAY).text;
  assert.match(m, /today 4 \(Good\)/);
  assert.ok(!m.includes('SECRET-MOOD-NOTE'), 'mood notes are never sent');
  // Everything off
  for (const p of K.PERMISSIONS) k.settings.permissions[p.id] = false;
  const none = buildContext(s, k, TODAY).text;
  assert.ok(!none.includes('Book dentist') && !none.includes('Bench'));
  assert.match(none, /shared categories: none/);
});

test('context numbers come from the data (gym, habits, countdown)', () => {
  const s = sampleState();
  const k = K.defaultCoach();
  const t = buildContext(s, k, TODAY, { now: new Date(NOW) }).text;
  assert.match(t, /PROJECT: day 11;/);
  assert.match(t, /Gym: target 3 sessions\/week; this week \(from 21 Dec\) 1;/);
  assert.match(t, /Drink 2L of water: 0\/7 days/);
  assert.match(SYSTEM_PROMPT, /Never invent/);
  assert.match(SYSTEM_PROMPT, /Samaritans 116 123/);
});

test('memories: approval, forget list, deleted memories never come back', () => {
  const k = K.defaultCoach();
  const a = K.addMemory(k, { text: 'Works night shifts at a warehouse', category: 'routine' }, NOW);
  K.addMemory(k, { text: 'Wants to run a 10k by the summer', category: 'goals', kind: 'assumption' }, NOW);
  K.addMemory(k, { text: 'Likes blunt feedback', status: 'pending', source: 'chat' }, NOW);
  assert.equal(K.approvedMemories(k).length, 2);
  k.profile = { text: 'You work night shifts at a warehouse. You want to get fitter.', approvedAt: NOW };
  let ctx = buildContext(sampleState(), k, TODAY).text;
  assert.match(ctx, /\[FACT\] Works night shifts/);
  assert.match(ctx, /\[ASSUMPTION\] Wants to run a 10k/);
  assert.ok(!ctx.includes('Likes blunt feedback'), 'pending memories are not used');

  K.deleteMemory(k, a.id, NOW);
  assert.equal(k.forget.length, 1);
  assert.equal(K.scrubProfile(k), 1, 'profile sentence mentioning it is removed');
  assert.equal(k.profile.text, 'You want to get fitter.');
  ctx = buildContext(sampleState(), k, TODAY).text;
  assert.ok(!/night shift/i.test(ctx));
  // A later suggestion of the same thing (reworded) is filtered out
  const sugg = K.filterSuggestions(k, [
    { text: 'works night shifts in a warehouse', category: 'routine', kind: 'fact' },
    { text: 'Wants to run a 10K by summer', category: 'goals' },
    { text: 'Prefers morning workouts', category: 'health', kind: 'fact' },
    { text: 'Prefers morning workouts.', category: 'health' },
    { text: '', category: 'x' }, null,
  ]);
  assert.deepEqual(sugg.map(x => x.text), ['Prefers morning workouts']);
  // Approving it again deliberately lifts it off the forget list
  K.addMemory(k, { text: 'Works night shifts at a warehouse' }, NOW);
  assert.equal(k.forget.length, 0);
  // Profile text in context also filtered as a second safeguard
  k.forget.push({ text: 'You want to get fitter', at: NOW });
  assert.equal(K.profileText(k), '');
});

test('conversation helpers: api messages alternate and start with user; search; titles', () => {
  const conv = { messages: [
    { role: 'assistant', text: 'orphan' },
    { role: 'user', text: 'hi' }, { role: 'user', text: 'again' },
    { role: 'assistant', text: '', error: 'failed' },
    { role: 'assistant', text: 'hello' },
    { role: 'user', text: 'plan my day' },
  ] };
  const m = K.apiMessages(conv);
  assert.deepEqual(m.map(x => x.role), ['user', 'assistant', 'user']);
  assert.equal(m[0].content, 'hi\n\nagain');
  const k = K.defaultCoach();
  const c1 = K.newConversation(k, 'chat', NOW); c1.title = 'Gym plan'; c1.messages.push({ role: 'user', text: 'deadlift form', id: 'x', at: NOW });
  K.newConversation(k, 'chat', NOW);
  assert.equal(K.searchConversations(k, 'DEADLIFT').length, 1);
  assert.equal(K.searchConversations(k, '').length, 2);
  assert.equal(K.titleFrom('a'.repeat(60)).length, 41);
  const req = chatRequest(sampleState(), k, { kind: 'interview' }, m, TODAY);
  assert.match(req.system[0], /ONE question at a time/);
  assert.equal(req.purpose, 'chat');
});

test('costs, spend levels and JSON extraction', () => {
  const u = { input_tokens: 4000, output_tokens: 700 };
  assert.equal(Math.round(K.costUsd('claude-sonnet-5-5', u) * 1e4) / 1e4, 0.015);
  assert.equal(K.costUsd('claude-sonnet-5-5', u), workerCost('claude-sonnet-5-5', u), 'app and worker agree');
  assert.ok(K.costUsd('claude-haiku-5-5', u) < 0.001);
  const k = K.defaultCoach();
  K.recordUsage(k, TODAY, 0.5); K.recordUsage(k, TODAY, 0.25); K.recordUsage(k, '2026-12-01', 1);
  assert.deepEqual(K.monthSpend(k, TODAY), { usd: 1.75, today: 0.75, requests: 3 });
  assert.equal(K.spendLevel(5, 19), null);
  assert.equal(K.spendLevel(10, 19), 'half');
  assert.equal(K.spendLevel(16, 19), 'high');
  assert.equal(K.spendLevel(19, 19), 'reached');
  assert.equal(K.fmtGbp(0.5), '50p');
  assert.equal(K.fmtGbp(12.345), '£12.35');
  assert.deepEqual(K.extractJson('Sure!\n```json\n[{"text":"a"}]\n```'), [{ text: 'a' }]);
  assert.deepEqual(K.extractJson('{"summary":"x","memories":[]} done'), { summary: 'x', memories: [] });
  assert.equal(K.extractJson('no json here'), null);
});

// ---------- Worker relay ----------

const TOKEN = 'c'.repeat(64);
const ORIGIN = 'https://louislid.github.io';
function kv() {
  const m = new Map();
  return { m, async get(k, t) { const v = m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, v); } };
}
function env(extra = {}) {
  return { ANTHROPIC_API_KEY: 'sk-ant-TEST-KEY-never-returned', DEVICE_TOKEN: TOKEN, ALLOWED_ORIGIN: ORIGIN, DAILY_CAP_USD: '1', MONTHLY_CAP_USD: '10', SPEND: kv(), ...extra };
}
function ctx() { const w = []; return { waitUntil: p => w.push(p), all: () => Promise.all(w) }; }
function req(path, { method = 'POST', body, token = TOKEN, origin = ORIGIN } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (origin) headers.Origin = origin;
  return new Request(`https://relay.example${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
}
const chatBody = (o = {}) => ({ purpose: 'chat', system: ['sys', 'ctx'], messages: [{ role: 'user', content: 'hello' }], ...o });

function sse(events) {
  return new Response(events.map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
}
const STREAM = [
  { type: 'message_start', message: { model: 'claude-sonnet-5-5', usage: { input_tokens: 4000, output_tokens: 1 } } },
  { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hi ' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'there' } },
  { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 700 } },
  { type: 'message_stop' },
];

test('worker: rejects wrong token, wrong origin, bad bodies; answers CORS preflight', async () => {
  const realFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls++; return sse(STREAM); };
  try {
    const e = env();
    const pre = await worker.fetch(new Request('https://relay.example/chat', { method: 'OPTIONS', headers: { Origin: ORIGIN } }), e, ctx());
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get('Access-Control-Allow-Origin'), ORIGIN);
    assert.equal((await worker.fetch(req('/chat', { body: chatBody(), token: null }), e, ctx())).status, 401);
    assert.equal((await worker.fetch(req('/chat', { body: chatBody(), token: 'd'.repeat(64) }), e, ctx())).status, 401);
    assert.equal((await worker.fetch(req('/chat', { body: chatBody(), token: TOKEN.slice(1) }), e, ctx())).status, 401);
    assert.equal((await worker.fetch(req('/chat', { body: chatBody(), origin: 'https://evil.example' }), e, ctx())).status, 403);
    assert.equal((await worker.fetch(req('/chat', { body: chatBody() }), env({ DEVICE_TOKEN: 'short' }), ctx())).status, 401, 'weak token config refused');
    for (const bad of [
      chatBody({ purpose: 'expensive' }),
      chatBody({ messages: [] }),
      chatBody({ messages: [{ role: 'assistant', content: 'x' }] }),
      chatBody({ messages: [{ role: 'user', content: 'a' }, { role: 'user', content: 'b' }] }),
      chatBody({ messages: [{ role: 'system', content: 'x' }] }),
      chatBody({ messages: Array.from({ length: 61 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'x' })) }),
    ]) assert.equal((await worker.fetch(req('/chat', { body: bad }), e, ctx())).status, 400);
    assert.equal(upstreamCalls, 0, 'nothing reached the AI provider');
  } finally { globalThis.fetch = realFetch; }
});

test('worker: streams replies, picks model server-side, records spend, never leaks the key', async () => {
  const realFetch = globalThis.fetch;
  let sent;
  globalThis.fetch = async (url, init) => { sent = { url, init, body: JSON.parse(init.body) }; return sse(STREAM); };
  try {
    const e = env();
    const c = ctx();
    const res = await worker.fetch(req('/chat', { body: chatBody({ model: 'claude-fable-5-2', max_tokens: 99999 }) }), e, c);
    assert.equal(res.status, 200);
    const text = await res.text();
    await c.all();
    assert.match(text, /"text":"there"/);
    assert.ok(!text.includes('sk-ant'), 'key not in response');
    assert.equal(sent.url, 'https://api.anthropic.com/v1/messages');
    assert.equal(sent.init.headers['x-api-key'], 'sk-ant-TEST-KEY-never-returned');
    assert.equal(sent.body.model, 'claude-sonnet-5-5', 'app cannot choose a pricier model');
    assert.equal(sent.body.max_tokens, 1200);
    assert.deepEqual(sent.body.system, [{ type: 'text', text: 'sys' }, { type: 'text', text: 'ctx' }]);
    const month = new Date().toISOString().slice(0, 7);
    const rec = JSON.parse(e.SPEND.m.get(`m:${month}`));
    const spent = Object.values(rec.days)[0];
    assert.equal(Math.round(spent * 1e4) / 1e4, 0.015);
    assert.ok(![...e.SPEND.m.values()].join('').includes('hello'), 'message content never stored');
    const h = await worker.fetch(req('/health', { method: 'GET' }), e, ctx());
    const hj = await h.json();
    assert.equal(hj.chatModel, 'claude-sonnet-5-5');
    assert.equal(Math.round(hj.monthUsd * 1e4) / 1e4, 0.015);
    assert.ok(!JSON.stringify(hj).includes('sk-ant'));
    // background purpose uses Haiku, non-streaming
    globalThis.fetch = async (url, init) => { sent = { body: JSON.parse(init.body) }; return new Response(JSON.stringify({ model: 'claude-haiku-5-5', content: [{ type: 'text', text: '[]' }], stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 10 } }), { headers: { 'content-type': 'application/json' } }); };
    const b = await worker.fetch(req('/chat', { body: { ...chatBody({ purpose: 'background' }), stream: false } }), e, ctx());
    const bj = await b.json();
    assert.equal(sent.body.model, 'claude-haiku-5-5');
    assert.equal(sent.body.stream, false);
    assert.equal(bj.text, '[]');
  } finally { globalThis.fetch = realFetch; }
});

test('worker: spend caps stop requests before they reach the AI provider', async () => {
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return sse(STREAM); };
  try {
    const e = env({ DAILY_CAP_USD: '0.02', MONTHLY_CAP_USD: '10' });
    const c1 = ctx();
    await (await worker.fetch(req('/chat', { body: chatBody() }), e, c1)).text(); await c1.all();
    const c2 = ctx();
    await (await worker.fetch(req('/chat', { body: chatBody() }), e, c2)).text(); await c2.all();
    const r = await worker.fetch(req('/chat', { body: chatBody() }), e, ctx());
    assert.equal(r.status, 429);
    const j = await r.json();
    assert.equal(j.error, 'cap_reached');
    assert.equal(j.which, 'daily');
    assert.equal(calls, 2);
    const e2 = env({ MONTHLY_CAP_USD: '0.01' });
    const c3 = ctx();
    await (await worker.fetch(req('/chat', { body: chatBody() }), e2, c3)).text(); await c3.all();
    assert.equal((await (await worker.fetch(req('/chat', { body: chatBody() }), e2, ctx())).json()).which, 'monthly');
  } finally { globalThis.fetch = realFetch; }
});

test('worker: upstream errors are explained without leaking anything', async () => {
  const realFetch = globalThis.fetch;
  try {
    for (const [status, msg, code] of [[401, 'invalid x-api-key', 'bad_api_key'], [429, 'rate', 'rate_limited'], [529, 'overloaded', 'overloaded'], [400, 'Your credit balance is too low', 'no_credit'], [500, 'boom', 'upstream_error']]) {
      globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: msg } }), { status });
      const r = await worker.fetch(req('/chat', { body: chatBody() }), env(), ctx());
      const j = await r.json();
      assert.equal(j.error, code);
      assert.ok(!JSON.stringify(j).includes('sk-ant'));
    }
    globalThis.fetch = async () => { throw new Error('network down'); };
    assert.equal((await (await worker.fetch(req('/chat', { body: chatBody() }), env(), ctx())).json()).error, 'upstream_unreachable');
    assert.equal((await (await worker.fetch(req('/chat', { body: chatBody() }), env({ ANTHROPIC_API_KEY: '' }), ctx())).json()).error, 'not_configured');
  } finally { globalThis.fetch = realFetch; }
});

test('no API keys anywhere in the app, worker or repo files', () => {
  const files = [];
  const walk = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    if (['node_modules', '.git'].includes(f.name)) continue;
    const p = `${d}/${f.name}`;
    if (f.isDirectory()) walk(p); else if (/\.(js|mjs|html|json|md|toml|webmanifest|css)$/.test(f.name)) files.push(p);
  } };
  walk(new URL('..', import.meta.url).pathname.replace(/\/$/, ''));
  assert.ok(files.length > 20);
  for (const f of files) {
    if (f.endsWith('tests/coach.test.mjs')) continue; // contains a fake test key on purpose
    const t = fs.readFileSync(f, 'utf8');
    assert.ok(!/sk-ant-[A-Za-z0-9_-]{10,}/.test(t), `possible Anthropic key in ${f}`);
    assert.ok(!/ANTHROPIC_API_KEY\s*[:=]\s*["'][^"']+["']/.test(t), `hard-coded key in ${f}`);
  }
});
