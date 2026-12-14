// Phase 3A end-to-end tests: Ask 25 coach on an iPhone-sized screen.
// The real Worker code (worker/index.js) runs inside this test process via request interception.
// Only the AI provider is faked (TEST ONLY), so no network calls or API keys are involved.
// Run: node tests/e2e-phase3a.mjs  (static server on :8125, playwright installed)
import { chromium, devices } from 'playwright';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import worker from '../worker/index.js';

const BASE = process.env.P25_URL || 'http://localhost:8125/';
const SHOTS = process.env.P25_SHOTS || null;
const RELAY = 'https://test-coach.workers.dev';
let passed = 0;
const errors = [];
async function step(name, fn) {
  try { await fn(); passed++; console.log('  ok', name); }
  catch (e) { console.log('  FAIL', name, '\n   ', e.message.split('\n').slice(0, 6).join('\n    ')); process.exitCode = 1; }
}

// ---------- Fake AI provider (test only) and relay environment ----------
const upstream = []; // request bodies the relay sent to the "AI provider"
const relayHits = [];
const kvMap = new Map();
const relayEnv = {
  ANTHROPIC_API_KEY: ['test', 'key', 'not', 'real'].join('-'), DEVICE_TOKEN: '', ALLOWED_ORIGIN: new URL(BASE).origin,
  DAILY_CAP_USD: '1.25', MONTHLY_CAP_USD: '19',
  SPEND: { async get(k, t) { const v = kvMap.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, async put(k, v) { kvMap.set(k, v); } },
};
let interviewQ = 0;
const sse = (text, model = 'claude-sonnet-5-5') => {
  const ev = [
    { type: 'message_start', message: { model, usage: { input_tokens: 3000, output_tokens: 1 } } },
    ...text.match(/.{1,12}/gs).map(t => ({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: t } })),
    { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 200 } },
    { type: 'message_stop' },
  ];
  return new Response(ev.map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
};
const jsonReply = (text, model) => new Response(JSON.stringify({ model, content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 2000, output_tokens: 300 } }), { headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body);
  upstream.push(body);
  const sys = body.system.map(s => s.text).join('\n');
  const last = body.messages[body.messages.length - 1].content;
  if (sys.includes('Read the onboarding interview')) {
    return jsonReply(JSON.stringify({ summary: 'You want to be fitter and more organised by 25. You work night shifts at a warehouse. You like direct feedback.', memories: [
      { text: 'Works night shifts at a warehouse', category: 'routine', kind: 'fact' },
      { text: 'Wants to be fitter by 25', category: 'goals', kind: 'fact' },
      { text: 'Probably finds mornings hard', category: 'challenges', kind: 'assumption' },
    ] }), body.model);
  }
  if (sys.includes('suggest up to 5 things worth remembering')) {
    return jsonReply('```json\n[{"text":"Works night shifts in a warehouse","category":"routine","kind":"fact"},{"text":"Prefers a short plan with three items","category":"coaching","kind":"fact"}]\n```', body.model);
  }
  if (sys.includes('onboarding interview')) { interviewQ++; return sse(`Thanks. Question ${interviewQ}: what does a good day look like for you?`); }
  if (last.includes('trigger refusal')) {
    return new Response(`event: message_start\ndata: ${JSON.stringify({ type: 'message_start', message: { model: body.model, usage: { input_tokens: 10, output_tokens: 0 } } })}\n\nevent: message_delta\ndata: ${JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'refusal' }, usage: { output_tokens: 0 } })}\n\n`, { headers: { 'content-type': 'text/event-stream' } });
  }
  return sse(`Reply ${upstream.length}: **One step** for "${last.slice(0, 30)}".\n- Open your Book dentist task\n- Do the first step`);
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 15 Pro'], acceptDownloads: true });
const p = await ctx.newPage();
p.on('pageerror', e => errors.push(e.message));
p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
await p.clock.install({ time: new Date('2026-12-24T10:00:00') });
let slow = false;
await ctx.route(`${RELAY}/**`, async route => {
  const r = route.request();
  relayHits.push({ url: r.url(), method: r.method() });
  if (slow && r.method() === 'POST') await new Promise(res => setTimeout(res, 1500));
  const req = new Request(r.url(), { method: r.method(), headers: r.headers(), body: r.method() === 'POST' ? r.postData() : undefined });
  const waits = [];
  const res = await worker.fetch(req, relayEnv, { waitUntil: x => waits.push(x) });
  const body = Buffer.from(await res.arrayBuffer());
  await Promise.all(waits);
  try { await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body }); } catch (_) { /* aborted by the app */ }
});

const go = async h => { await p.goto(BASE + '#/' + h); await p.waitForTimeout(200); };
const text = sel => p.locator(sel).first().innerText();
const coachState = () => p.evaluate(() => new Promise((res, rej) => {
  const r = indexedDB.open('project25-coach', 1);
  r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('coach'); g.onsuccess = () => res(g.result); g.onerror = rej; };
  r.onerror = rej;
}));
const shot = async n => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: false }); };
// Run an action that sends one request, then wait until the reply has fully landed.
async function sending(fn) {
  const before = upstream.length;
  await fn();
  for (let i = 0; i < 100 && upstream.length === before; i++) await new Promise(r => setTimeout(r, 50));
  assert.ok(upstream.length > before, 'request reached the relay');
  await p.waitForFunction(() => !document.getElementById('stream-bubble') && !document.querySelector('[data-act=coachStop]'), null, { timeout: 5000 });
  await p.waitForTimeout(100);
}

// Seed an onboarded profile with private entries that must not leave the phone by default.
const seed = L.defaultState('2026-12-14');
seed.onboarded = true;
seed.settings.name = 'Alex';
seed.tasks.push({ id: 't2', title: 'Book dentist', notes: '', area: 'life', due: '2026-12-24', estimate: null, steps: [], recur: 'none', priority: '2026-12-24', essential: false, done: false, doneAt: null, createdAt: '2026-12-14' });
seed.journal.push({ id: 'j1', date: '2026-12-23', kind: 'difficult', text: 'PRIVATE-JOURNAL-LINE', createdAt: '2026-12-23T20:00:00.000Z', updatedAt: '' });
seed.moodLog.push({ id: 'm1', date: '2026-12-24', at: '2026-12-24T09:00:00.000Z', mood: 2, energy: 2, stress: 4, motivation: 2, tags: [], note: 'PRIVATE-MOOD-NOTE' });

await step('coach is off by default: nothing is sent, starters disabled', async () => {
  await p.goto(BASE);
  await p.evaluate(s => localStorage.setItem('project25.state.v1', s), JSON.stringify(seed));
  await p.reload(); await p.waitForTimeout(300);
  assert.match(await text('[data-card=coach]'), /isn't connected yet/);
  await p.click('[data-card=coach] a:has-text("Set up coach")');
  await p.waitForTimeout(150);
  assert.match(await text('h1'), /Coach settings/);
  await go('coach');
  assert.ok(await p.locator('[data-test=coach-setup]').count());
  assert.ok(await p.locator('[data-act=coachNew]').isDisabled());
  assert.ok(await p.locator('[data-act=coachInterview]').isDisabled());
  assert.equal(relayHits.length, 0);
  await shot('3a-coach-off');
});

await step('connect relay: token created, connection tested, explicit consent required', async () => {
  await go('coach/settings');
  await p.click('[data-act=tokenNew]');
  const token = await text('[data-test=device-token]');
  assert.match(token, /^[0-9a-f]{64}$/);
  relayEnv.DEVICE_TOKEN = token;
  await p.fill('input[name=workerUrl]', 'http://insecure.example');
  await p.click('form[data-form=coachConnect] button.soft');
  assert.match(await text('#toast'), /https/);
  await p.fill('input[name=workerUrl]', `${RELAY}/`);
  await p.click('form[data-form=coachConnect] button.soft');
  await p.click('[data-act=coachTest]');
  await p.waitForSelector('[data-test=health]');
  assert.match(await text('[data-test=health]'), /claude-sonnet-5-5/);
  assert.match(await text('[data-test=health]'), /98p a day, £14.96 a month/);
  await p.click('[data-act=coachEnable]');
  assert.match(await text('#toast'), /Tick the box/);
  assert.equal(upstream.length, 0, 'testing the connection sends no personal data to the AI');
  await p.check('#consent');
  await p.click('[data-act=coachEnable]');
  await p.waitForTimeout(200);
  const k = await coachState();
  assert.equal(k.settings.enabled, true);
  assert.ok(k.settings.consentAt);
  assert.equal(k.settings.workerUrl, RELAY);
});

await step('permissions: sensitive categories off by default; preview shows exactly what is sent', async () => {
  await go('coach/settings');
  for (const id of ['mood', 'journal', 'substances', 'finance']) assert.equal(await p.isChecked(`[data-change=coachPerm][data-id=${id}]`), false, id);
  await p.click('[data-act=coachPreview]');
  let pv = await text('[data-test=preview]');
  assert.match(pv, /Book dentist/);
  assert.ok(!pv.includes('PRIVATE-JOURNAL-LINE'));
  await p.click('.sheet-head [data-act=closeSheet]');
  await p.locator('[data-change=coachPerm][data-id=journal]').check({ force: true });
  await p.waitForTimeout(150);
  await p.click('[data-act=coachPreview]');
  pv = await text('[data-test=preview]');
  assert.match(pv, /PRIVATE-JOURNAL-LINE/);
  await p.click('.sheet-head [data-act=closeSheet]');
  await p.locator('[data-change=coachPerm][data-id=journal]').uncheck({ force: true });
  await p.waitForTimeout(150);
  assert.equal((await coachState()).settings.permissions.journal, false);
});

await step('chat: starter streams a reply; sensitive data not sent; model chosen by relay', async () => {
  await go('coach');
  await sending(() => p.click('[data-act=coachStarter][data-text="Help me plan today"]'));
  assert.match(await text('.msg.ai .bubble'), /One step/);
  assert.equal(await p.locator('.msg.ai .bubble b').count(), 1, 'bold formatting');
  assert.equal(await p.locator('.msg.ai .bubble li').count(), 2, 'bullets');
  const sent = upstream[upstream.length - 1];
  const all = JSON.stringify(sent);
  assert.equal(sent.model, 'claude-sonnet-5-5');
  assert.ok(all.includes('Book dentist'));
  for (const secret of ['PRIVATE-JOURNAL-LINE', 'PRIVATE-MOOD-NOTE']) assert.ok(!all.includes(secret), secret);
  assert.ok(!all.includes('test-key-not-real'));
  assert.deepEqual(sent.messages, [{ role: 'user', content: 'Help me plan today' }]);
  assert.match(await text('h1'), /Help me plan today/);
  const k = await coachState();
  assert.equal(k.conversations[0].messages.length, 2);
  assert.ok(Object.values(k.usage)[0].usd > 0, 'spend recorded on the phone');
  await shot('3a-chat');
});

await step('follow-up, regenerate and edit-and-resend', async () => {
  await p.fill('.composer textarea', 'What first?');
  await sending(() => p.click('.composer .send'));
  let sent = upstream[upstream.length - 1];
  assert.deepEqual(sent.messages.map(m => m.role), ['user', 'assistant', 'user']);
  const before = await text('.msg.ai:last-of-type .bubble');
  await sending(() => p.click('[data-act=coachRegenerate]'));
  const after = await p.locator('.msg.ai .bubble').last().innerText();
  assert.notEqual(after, before);
  assert.equal(await p.locator('.msg.ai').count(), 2, 'old reply replaced');
  await p.click('.msg.me >> nth=0 >> [data-act=coachEdit]');
  await p.fill('.sheet textarea[name=text]', 'Help me plan tomorrow');
  await sending(() => p.click('.sheet button.primary'));
  assert.equal(await p.locator('.msg.me').count(), 1);
  sent = upstream[upstream.length - 1];
  assert.deepEqual(sent.messages, [{ role: 'user', content: 'Help me plan tomorrow' }]);
});

await step('stop, offline, refusal and spend-cap errors are clear and recoverable', async () => {
  slow = true;
  await p.fill('.composer textarea', 'Slow one');
  await p.click('.composer .send');
  await p.waitForSelector('[data-act=coachStop]');
  await p.click('[data-act=coachStop]');
  await p.waitForSelector('.composer .send.primary');
  await p.waitForTimeout(1700); // let the aborted request finish on the relay side
  slow = false;
  let k = await coachState();
  assert.equal(k.conversations[0].messages.at(-1).text, 'Slow one', 'nothing saved for a stopped empty reply');
  await ctx.setOffline(true);
  await p.fill('.composer textarea', 'Are you there?');
  await p.click('.composer .send');
  await p.waitForSelector('.msg.err');
  assert.match(await text('.msg.err'), /offline/);
  await ctx.setOffline(false);
  await sending(() => p.click('[data-act=coachRetry]'));
  assert.equal(await p.locator('.msg.err').count(), 0);
  await p.fill('.composer textarea', 'trigger refusal');
  await p.click('.composer .send');
  await p.waitForSelector('.msg.err');
  assert.match(await text('.msg.err'), /declined/);
  relayEnv.DAILY_CAP_USD = '0.0001';
  await p.click('[data-act=coachRetry]');
  await p.waitForFunction(() => /Daily spend cap/.test(document.querySelector('.msg.err')?.innerText || ''), null, { timeout: 5000 });
  relayEnv.DAILY_CAP_USD = '1.25';
  const sentBefore = upstream.length;
  k = await coachState();
  assert.equal(k.settings.caps.dailyCapUsd, 0.0001);
  assert.equal(upstream.length, sentBefore);
  await sending(() => p.click('[data-act=coachRetry]'));
});

await step('spend warnings appear at 50% and 80% of the monthly cap', async () => {
  await p.evaluate(() => new Promise(res => {
    const r = indexedDB.open('project25-coach', 1);
    r.onsuccess = () => {
      const st = r.result.transaction('kv', 'readwrite').objectStore('kv');
      const g = st.get('coach');
      g.onsuccess = () => { const v = g.result; v.usage['2026-12'].usd = 16; v.settings.caps = { dailyCapUsd: 1.25, monthlyCapUsd: 19 }; st.put(v, 'coach').onsuccess = res; };
    };
  }));
  await p.reload(); await p.waitForTimeout(300);
  await go('coach');
  assert.match(await text('[data-test=spend-banner]'), /80%/);
  await go('coach/settings');
  assert.match(await text('[data-test=spend]'), /£12\.6/);
});

await step('interview: one question at a time, skip, pause, resume, finish, review and approve', async () => {
  await go('coach');
  await sending(() => p.click('[data-act=coachInterview]'));
  assert.match(await text('.msg.ai .bubble'), /Question 1/);
  assert.match(JSON.stringify(upstream.at(-1).system), /ONE question at a time/);
  await sending(() => p.click('[data-act=coachSkip]'));
  assert.equal(upstream.at(-1).messages.at(-1).content, 'Skip this question.');
  await p.click('[data-act=coachPause]');
  await p.waitForTimeout(200);
  assert.match(await text('[data-test=interview-card]'), /Paused/);
  await go('today');
  assert.match(await text('[data-card=coach]'), /paused/);
  await p.click('[data-card=coach] a:has-text("Resume interview")');
  await p.waitForTimeout(200);
  await p.fill('.composer textarea', 'Up at 2pm after night shifts at the warehouse.');
  await sending(() => p.click('.composer .send'));
  await p.click('[data-test=finish-interview]');
  await p.waitForSelector('.sheet form[data-form=profileApprove]');
  assert.match(await p.inputValue('.sheet textarea[name=summary]'), /night shifts/);
  await p.uncheck('.sheet input[name=keep2]');
  await p.fill('.sheet input[name=text1]', 'Wants to be much fitter by 25');
  await shot('3a-profile-review');
  await p.click('.sheet button.primary');
  await p.waitForTimeout(250);
  assert.match(await text('h1'), /Memory/);
  const k = await coachState();
  assert.ok(k.profile && /night shifts/.test(k.profile.text));
  assert.deepEqual(k.memories.map(m => m.text).sort(), ['Wants to be much fitter by 25', 'Works night shifts at a warehouse']);
  assert.ok(k.memories.every(m => m.status === 'approved' && m.source === 'interview'));
  assert.equal(k.conversations.find(c => c.kind === 'interview').status, 'done');
  assert.match(await text('.badge.fact'), /Fact/);
});

await step('approved memories are used; deleted ones are forgotten and scrubbed from the profile', async () => {
  await go('coach');
  await sending(() => p.click('[data-act=coachStarter][data-text="I have no energy today"]'));
  let sys = JSON.stringify(upstream.at(-1).system);
  assert.match(sys, /\[FACT\] Works night shifts at a warehouse/);
  await go('coach/memory');
  await p.click('[data-test=memory-row]:has-text("night shifts") [data-act=memDelete]');
  await p.click('.sheet [data-act=confirmYes]');
  await p.waitForTimeout(200);
  let k = await coachState();
  assert.equal(k.forget.length, 1);
  assert.ok(!/night shifts/.test(k.profile.text), 'profile sentence removed');
  assert.match(k.profile.text, /fitter/);
  // Suggestions from a chat skip the forgotten memory
  await go('coach');
  await p.click('#conv-list a >> nth=0');
  await p.waitForTimeout(200);
  await p.click('[data-act=coachConvMenu]');
  await p.click('.sheet [data-act=coachSuggest]');
  await p.waitForTimeout(400);
  assert.match(await text('h1'), /Memory/);
  k = await coachState();
  const pending = k.memories.filter(m => m.status === 'pending');
  assert.deepEqual(pending.map(m => m.text), ['Prefers a short plan with three items']);
  assert.equal(upstream.at(-1).model, 'claude-haiku-5-5', 'background job on the cheaper model');
  await p.click('[data-act=memApprove]');
  await p.waitForTimeout(150);
  await go('coach');
  await sending(() => p.click('[data-act=coachStarter][data-text="I\'m stuck on a task"]'));
  sys = JSON.stringify(upstream.at(-1).system);
  assert.ok(!/night shift/i.test(sys), 'deleted memory never sent again');
  assert.match(sys, /Prefers a short plan/);
});

await step('search conversations, rename and delete', async () => {
  await go('coach');
  const n = await p.locator('#conv-list li').count();
  await p.fill('input[data-input=coachSearch]', 'tomorrow');
  assert.equal(await p.locator('#conv-list li').count(), 1);
  await p.fill('input[data-input=coachSearch]', 'zzzz');
  assert.match(await text('#conv-list'), /Nothing matches/);
  await p.fill('input[data-input=coachSearch]', '');
  await p.click('#conv-list a >> nth=0');
  await p.waitForTimeout(150);
  await p.click('[data-act=coachConvMenu]');
  await p.fill('.sheet input[name=title]', 'Low energy day');
  await p.click('.sheet form[data-form=coachRename] button');
  await p.waitForTimeout(150);
  assert.match(await text('h1'), /Low energy day/);
  await p.click('[data-act=coachConvMenu]');
  await p.click('.sheet [data-act=coachDeleteConv]');
  await p.click('.sheet [data-act=confirmYes]');
  await p.waitForTimeout(200);
  assert.equal(await p.locator('#conv-list li').count(), n - 1);
});

await step('backup includes coach data but never the device token; restore keeps this phone\'s relay', async () => {
  await go('settings');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act=exportData]')]);
  const path = await dl.path();
  const fs = await import('node:fs');
  const backup = JSON.parse(fs.readFileSync(path, 'utf8'));
  assert.ok(backup.coach && backup.coach.memories.length >= 2);
  assert.equal(backup.coach.settings.deviceToken, '');
  assert.ok(!JSON.stringify(backup).includes(relayEnv.DEVICE_TOKEN));
  backup.coach.memories.push({ id: 'restored1', text: 'Restored memory', category: 'other', kind: 'fact', status: 'approved', source: 'manual', createdAt: '2026-12-24T10:00:00.000Z' });
  fs.writeFileSync('/tmp/p25-coach-backup.json', JSON.stringify(backup));
  await p.setInputFiles('input[type=file]', '/tmp/p25-coach-backup.json');
  await p.waitForTimeout(200);
  await p.click('.sheet [data-act=confirmYes]');
  await p.waitForTimeout(300);
  const k = await coachState();
  assert.ok(k.memories.some(m => m.text === 'Restored memory'));
  assert.equal(k.settings.deviceToken, relayEnv.DEVICE_TOKEN, 'relay token kept');
  assert.equal(k.settings.enabled, true);
});

await step('switching off stops all sending; delete all coach data', async () => {
  await go('coach/settings');
  await p.click('[data-act=coachDisable]');
  await go('coach');
  assert.ok(await p.locator('[data-act=coachNew]').isDisabled());
  const hits = relayHits.length;
  await go('coach/settings');
  await p.click('[data-act=coachWipe][data-what=all]');
  await p.fill('#confirm-typed', 'DELETE');
  await p.click('.sheet [data-act=confirmYes]');
  await p.waitForTimeout(250);
  const k = await coachState();
  assert.ok(!k, 'coach store emptied');
  assert.equal(relayHits.length, hits);
  await go('today');
  assert.match(await text('[data-card=coach]'), /isn't connected yet/);
});

await step('no horizontal overflow on coach screens at 320px and 430px; no JS errors', async () => {
  for (const w of [320, 430]) {
    await p.setViewportSize({ width: w, height: 800 });
    for (const h of ['coach', 'coach/settings', 'coach/memory']) {
      await go(h);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(over <= 0, `${h} overflows by ${over}px at ${w}px`);
    }
  }
  assert.deepEqual(errors, []);
});

await browser.close();
console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
