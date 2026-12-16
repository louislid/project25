// Diary (front page planner) end-to-end tests.
// Run: node tests/e2e-diary.mjs  (static server on :8125, playwright installed)
import { chromium, devices } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const BASE = process.env.P25_URL || 'http://localhost:8125/';
const SHOTS = process.env.P25_SHOTS || null;
const FIXTURE = new URL('./fixtures/phase1-backup.json', import.meta.url);
let passed = 0;
const errors = [];

async function step(name, fn) {
  try { await fn(); passed++; console.log('  ok', name); }
  catch (e) { console.log('  FAIL', name, '\n   ', e.message.split('\n').slice(0, 4).join('\n    ')); process.exitCode = 1; }
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 15 Pro'] });
const p = await ctx.newPage();
p.on('pageerror', e => errors.push(e.message));
p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await p.clock.install({ time: new Date('2026-12-16T09:00:00') }); // a Wednesday

const go = async (h) => { await p.goto(BASE + '#/' + h); await p.waitForTimeout(150); };
const reload = async () => { await p.reload(); await p.waitForTimeout(150); };
const state = () => p.evaluate(() => JSON.parse(localStorage.getItem('project25.state.v1')));
const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: false }); };
const closeAnySheet = async () => { if (await p.locator('.sheet').count()) await p.click('.sheet-head [data-act=closeSheet]'); };
const cards = () => p.locator('[data-card]').evaluateAll(els => els.map(e => e.dataset.card));

await step('existing data on the phone gets the diary at the top of Today, nothing else lost', async () => {
  await p.goto(BASE);
  await p.evaluate(v1 => localStorage.setItem('project25.state.v1', v1), fs.readFileSync(FIXTURE, 'utf8'));
  await reload();
  await closeAnySheet();
  await go('today');
  const order = await cards();
  assert.equal(order[0], 'diary');
  for (const id of ['countdown', 'priorities', 'habits', 'mood', 'journal']) assert.ok(order.includes(id), `${id} still on Today`);
  const s = await state();
  assert.ok(!s.events || s.events.length === 0, 'no plans yet');
  assert.ok(s.journal.length >= 1 && s.tasks.length >= 5, 'journal and tasks kept');
  assert.match(await p.locator('[data-card=diary]').innerText(), /Nothing planned/);
});

await step('add an appointment for today with a time', async () => {
  await p.click('[data-act=diaryNew]');
  await p.fill('.sheet input[name=title]', 'Dentist');
  await p.fill('.sheet input[name=time]', '14:30');
  await p.fill('.sheet input[name=end]', '15:00');
  await p.fill('.sheet textarea[name=notes]', 'High Street surgery');
  await p.click('.sheet .btn.primary');
  await p.waitForTimeout(150);
  const t = await p.locator('[data-card=diary]').innerText();
  assert.match(t, /Dentist/);
  assert.match(t, /14:30–15:00 · High Street surgery/);
  const s = await state();
  assert.equal(s.events.length, 1);
  assert.equal(s.events[0].date, '2026-12-16');
});

await step('all-day plan sorts before timed ones; a task due today shows too', async () => {
  await p.click('[data-act=diaryNew]');
  await p.fill('.sheet input[name=title]', 'Mum\'s birthday');
  await p.click('.sheet .btn.primary');
  await p.waitForTimeout(150);
  const titles = await p.locator('[data-card=diary] .row-title').allInnerTexts();
  assert.equal(titles[0], "Mum's birthday");
  assert.equal(titles[1], 'Dentist');
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('project25.state.v1'));
    s.tasks.push({ id: 'tdue', title: 'Pay rent', notes: '', area: '', due: '2026-12-16', estimate: null, steps: [], recur: 'none', priority: null, essential: false, done: false, doneAt: null, createdAt: '2026-12-16' });
    localStorage.setItem('project25.state.v1', JSON.stringify(s));
  });
  await reload();
  assert.match(await p.locator('[data-card=diary]').innerText(), /Pay rent\s+Task due/);
  await shot('diary-today');
});

await step('plan for another day: dot on the week strip, tap the day to see it', async () => {
  await p.click('[data-act=diaryNew]');
  await p.fill('.sheet input[name=title]', 'Gym induction');
  await p.fill('.sheet input[name=date]', '2026-12-19');
  await p.fill('.sheet input[name=time]', '10:00');
  await p.click('.sheet .btn.primary');
  await p.waitForTimeout(150);
  assert.match(await p.locator('[data-test=diary-heading]').innerText(), /Saturday/);
  await p.click('[data-card=diary] .link[data-act=diaryDay]'); // back to today
  assert.match(await p.locator('[data-test=diary-heading]').innerText(), /Today/);
  assert.equal(await p.locator('.wk-day[data-day="2026-12-19"] .wk-dot.on').count(), 1);
  await p.click('.wk-day[data-day="2026-12-19"]');
  assert.match(await p.locator('[data-card=diary]').innerText(), /Gym induction\s+10:00/);
});

await step('next and previous week arrows', async () => {
  await p.click('[aria-label="Next week"]');
  assert.equal(await p.locator('.wk-day[data-day="2026-12-26"].sel').count(), 1);
  await p.click('[aria-label="Previous week"]');
  await p.click('[aria-label="Previous week"]');
  assert.equal(await p.locator('.wk-day[data-day="2026-12-12"].sel').count(), 1);
  assert.match(await p.locator('[data-card=diary]').innerText(), /Nothing planned/);
});

await step('edit, then delete with undo', async () => {
  await p.click('.wk-day[data-day="2026-12-19"]').catch(async () => { await p.click('[aria-label="Next week"]'); await p.click('.wk-day[data-day="2026-12-19"]'); });
  await p.click('[data-card=diary] [data-act=diaryEdit]');
  await p.fill('.sheet input[name=title]', 'Gym induction (bring ID)');
  await p.click('.sheet .btn.primary');
  await p.waitForTimeout(150);
  assert.match(await p.locator('[data-card=diary]').innerText(), /bring ID/);
  await p.click('[data-card=diary] [data-act=diaryEdit]');
  await p.click('.sheet [data-act=diaryDelete]');
  await p.waitForTimeout(100);
  assert.equal((await state()).events.length, 2);
  await p.click('[data-act=toastUndo]');
  await p.waitForTimeout(100);
  assert.equal((await state()).events.length, 3);
});

await step('saves survive reload; empty title is refused', async () => {
  await reload();
  assert.equal((await state()).events.length, 3);
  await p.click('[data-act=diaryNew]');
  await p.click('.sheet .btn.primary'); // browser "required" blocks submit
  await p.waitForTimeout(100);
  assert.equal(await p.locator('.sheet').count(), 1);
  await closeAnySheet();
  assert.equal((await state()).events.length, 3);
});

await step('low-energy mode still shows the diary', async () => {
  await p.click('[data-act=toggleLowEnergy]');
  assert.equal(await p.locator('[data-card=diary]').count(), 1);
  await p.click('[data-act=toggleLowEnergy]');
});

await step('diary can be hidden from Today in Settings and comes back', async () => {
  await go('settings');
  await p.click('label:has([data-id=diary])');
  await go('today');
  assert.equal(await p.locator('[data-card=diary]').count(), 0);
  await go('settings');
  await p.click('label:has([data-id=diary])');
  await go('today');
  assert.equal((await cards())[0], 'diary');
});

await step('delete only diary plans from Settings, everything else kept', async () => {
  const before = await state();
  await go('settings');
  await p.click('[data-act=deleteCategory][data-cat=diary]');
  await p.fill('.sheet input', 'DELETE');
  await p.click('.sheet [data-act=confirmYes]');
  await p.waitForTimeout(150);
  const s = await state();
  assert.equal(s.events.length, 0);
  assert.equal(s.journal.length, before.journal.length);
  assert.equal(s.tasks.length, before.tasks.length);
});

await step('no horizontal overflow on Today at 320px, 393px and 430px', async () => {
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('project25.state.v1'));
    s.events.push({ id: 'long', title: 'A very long appointment name that keeps going and going to test wrapping on small phones', date: '2026-12-16', time: '08:00', end: '23:45', notes: 'Notes '.repeat(30), createdAt: '', updatedAt: '' });
    localStorage.setItem('project25.state.v1', JSON.stringify(s));
  });
  for (const width of [320, 393, 430]) {
    await p.setViewportSize({ width, height: 800 });
    await go('today');
    const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(over <= 0, `overflows by ${over}px at ${width}px`);
  }
});

await step('no JavaScript errors during the run', async () => { assert.deepEqual(errors, []); });

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
await browser.close();
