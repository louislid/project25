// End-to-end tests in a mobile WebKit/Chromium browser.
// Run: node tests/e2e.mjs   (needs `npm i -D playwright` and a static server on :8125)
import { chromium, devices } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const URL = process.env.P25_URL || 'http://localhost:8125/';
const SHOTS = process.env.P25_SHOTS || null;
let passed = 0;
const errors = [];

async function step(name, fn) {
  try { await fn(); passed++; console.log('  ok', name); }
  catch (e) { console.log('  FAIL', name, '\n   ', e.message.split('\n').slice(0, 4).join('\n    ')); process.exitCode = 1; }
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 15 Pro'], acceptDownloads: true });
const p = await ctx.newPage();
p.on('pageerror', e => errors.push(e.message));
p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await p.clock.install({ time: new Date('2026-12-14T08:30:00') });

const go = async (h) => { await p.goto(URL + '#/' + h); await p.waitForTimeout(150); };
const reload = async () => { await p.reload(); await p.waitForTimeout(150); };
const text = (sel) => p.locator(sel).first().innerText();
const state = () => p.evaluate(() => JSON.parse(localStorage.getItem('project25.state.v1')));
const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true }); };

await p.goto(URL);

await step('onboarding saves name and persists across reload', async () => {
  await p.fill('input[name=name]', 'Louis');
  await p.fill('input[name=targetDate]', '2027-07-24');
  await p.click('text=Start Project 25');
  await reload();
  assert.match(await text('h1'), /Good morning, Louis/);
  assert.equal((await state()).onboarded, true);
});

await step('countdown: 222 days left, Day 1 on 14 Dec 2026', async () => {
  assert.equal(await text('[data-test=days-left]'), '222');
  assert.match(await text('[data-test=day-number]'), /Day 1 of Project 25/);
});

await step('tasks: quick capture persists', async () => {
  await go('tasks');
  await p.fill('form[data-form=capture] input', 'Book car service');
  await p.press('form[data-form=capture] input', 'Enter');
  await reload();
  assert.ok(await p.locator('.row-title', { hasText: 'Book car service' }).isVisible());
});

await step('tasks: edit title, due date and add/tick steps', async () => {
  await p.click('.row-main:has-text("Book car service")');
  await p.fill('.sheet input[name=title]', 'Book car MOT');
  await p.click('.sheet [data-act=setDue]:has-text("Tomorrow")');
  await p.fill('#new-step', 'Find garage');
  await p.press('#new-step', 'Enter');
  await p.click('.sheet [data-act=toggleStep]');
  await p.click('.sheet button.primary');
  await reload();
  const t = (await state()).tasks.find(x => x.title === 'Book car MOT');
  assert.ok(t, 'renamed task exists');
  assert.equal(t.due, '2026-12-15');
  assert.equal(t.steps.length, 1);
  assert.equal(t.steps[0].done, true);
});

await step('tasks: max three priorities enforced', async () => {
  for (const n of ['A', 'B', 'C', 'D']) {
    await p.fill('form[data-form=capture] input', `Prio ${n}`);
    await p.press('form[data-form=capture] input', 'Enter');
  }
  for (const n of ['A', 'B', 'C', 'D']) await p.click(`li:has(.row-title:text-is("Prio ${n}")) [data-act=togglePriority]`);
  const s = await state();
  assert.equal(s.tasks.filter(t => t.priority === '2026-12-14').length, 3);
  assert.match(await text('#toast'), /Three priorities max/);
});

await step('tasks: complete, undo, delete with undo, delete persists', async () => {
  await p.click('li:has(.row-title:text-is("Prio A")) [data-act=toggleTask]');
  assert.equal((await state()).tasks.find(t => t.title === 'Prio A').done, true);
  await p.click('#toast [data-act=toastUndo]');
  assert.equal((await state()).tasks.find(t => t.title === 'Prio A').done, false);
  await p.click('.row-main:has-text("Prio D")');
  await p.click('.sheet [data-act=deleteTask]');
  assert.ok(!(await state()).tasks.some(t => t.title === 'Prio D'));
  await p.click('#toast [data-act=toastUndo]');
  assert.ok((await state()).tasks.some(t => t.title === 'Prio D'));
  await p.click('.row-main:has-text("Prio D")');
  await p.click('.sheet [data-act=deleteTask]');
  await reload();
  assert.ok(!(await state()).tasks.some(t => t.title === 'Prio D'));
});

await step('tasks: recurring task rolls forward when completed', async () => {
  await p.fill('form[data-form=capture] input', 'Laundry');
  await p.press('form[data-form=capture] input', 'Enter');
  await p.click('.row-main:has-text("Laundry")');
  await p.selectOption('.sheet select[name=recur]', 'weekly');
  await p.click('.sheet [data-act=setDue]:has-text("Today")');
  await p.click('.sheet button.primary');
  await p.click('li:has(.row-title:text-is("Laundry")) [data-act=toggleTask]');
  const t = (await state()).tasks.find(x => x.title === 'Laundry');
  assert.equal(t.done, false);
  assert.equal(t.due, '2026-12-21');
});

await step('dashboard: habits and gym log persist', async () => {
  await go('today');
  await p.click('[data-card=habits] [data-act=toggleHabit] >> nth=0');
  await p.click('[data-card=gym] [data-act=logGym]');
  await reload();
  assert.equal(await text('[data-test=habits-count]'), '1/2');
  assert.equal(await text('[data-test=gym-count]'), '1/3');
});

await step('dashboard: mood and quick journal', async () => {
  await p.click('[data-act=setMood][data-v="4"]');
  await p.fill('[data-form=quickJournal] textarea', 'First day. Feeling hopeful.');
  await p.click('[data-form=quickJournal] button');
  const s = await state();
  assert.equal(s.moodLog[s.moodLog.length - 1].mood, 4);
  assert.equal(s.journal[0].text, 'First day. Feeling hopeful.');
  await shot('01-today-light');
});

await step('check-ins: morning priorities sync to tasks; evening saved', async () => {
  await go('checkin/morning');
  await p.click('[data-chip=sleep][data-value="4"]');
  // p0..p2 are prefilled with existing priorities (in a collapsed section); replace the second
  await p.click('details.reflect summary');
  await p.fill('input[name=p1]', 'Call the bank');
  await p.fill('textarea[name=commitments]', 'No alcohol. Gym.');
  await p.click('text=Save check-in');
  let s = await state();
  assert.equal(s.checkins['2026-12-14'].morning.sleep, 4);
  assert.ok(s.tasks.some(t => t.title === 'Call the bank' && t.priority === '2026-12-14'));
  assert.equal(s.tasks.filter(t => t.priority === '2026-12-14' && !t.done).length, 3);
  await go('checkin/evening');
  await p.click('[data-chip=kept][data-value=partly]');
  await p.click('details.reflect summary');
  await p.fill('textarea[name=proud]', 'Went to the gym');
  await p.click('text=Save check-in');
  s = await state();
  assert.equal(s.checkins['2026-12-14'].evening.kept, 'partly');
  assert.equal(s.checkins['2026-12-14'].morning.commitments, 'No alcohol. Gym.');
});

await step('journal: create, edit, delete', async () => {
  await go('journal');
  await p.click('[data-act=newEntry]');
  await p.click('.sheet [data-chip=kind][data-value=gratitude]');
  await p.fill('.sheet textarea', 'Grateful for the new flat');
  await p.click('.sheet button.primary');
  await p.click('.entry:has-text("Grateful for the new flat")');
  await p.fill('.sheet textarea', 'Grateful for the new flat and car');
  await p.click('.sheet button.primary');
  await reload();
  let s = await state();
  const j = s.journal.find(x => x.text === 'Grateful for the new flat and car');
  assert.ok(j); assert.equal(j.kind, 'gratitude');
  assert.ok(await p.locator('.entry', { hasText: 'Proud: Went to the gym' }).isVisible(), 'evening check-in shows in journal');
  await p.click('.entry:has-text("and car")');
  await p.click('.sheet [data-act=deleteEntry]');
  await reload();
  s = await state();
  assert.ok(!s.journal.some(x => x.text.includes('and car')));
});

await step('goals: add to milestone, add step, complete', async () => {
  await go('goals');
  await p.click('[data-milestone=d30] [data-act=editGoal]');
  await p.fill('.sheet input[name=title]', '30 days alcohol-free');
  await p.click('.sheet button.primary');
  await p.click('.row-main:has-text("30 days alcohol-free")');
  await p.fill('#new-goal-step', 'Tell friends');
  await p.press('#new-goal-step', 'Enter');
  await p.click('.sheet-head [data-act=closeSheet]');
  await p.click('li.goal [data-act=toggleGoal]');
  await reload();
  const g = (await state()).goals[0];
  assert.equal(g.milestone, 'd30'); assert.equal(g.steps.length, 1); assert.equal(g.done, true);
  await shot('05-goals');
});

await step('sobriety: 10 days later streak = 10, setback keeps totals, delete setback restores', async () => {
  await p.clock.setSystemTime(new Date('2026-12-24T19:00:00'));
  await go('track/sobriety');
  assert.equal(await text('[data-test=current-alcohol]'), '10 days');
  await p.click('[data-tracker=alcohol] [data-act=editTracker]');
  await p.fill('.sheet input[name=weeklySpend]', '70');
  await p.click('.sheet button.primary');
  await p.click('[data-tracker=alcohol] [data-act=logUse]');
  await p.fill('.sheet input[name=date]', '2026-12-20');
  await p.fill('.sheet input[name=trigger]', 'Work drinks');
  await p.click('.sheet button.primary');
  await reload();
  assert.equal(await text('[data-test=current-alcohol]'), '3 days');
  assert.equal(await text('[data-test=total-alcohol]'), '9');
  assert.equal(await text('[data-test=saved-alcohol]'), '£90');
  await shot('03-sobriety');
  await p.click('[data-tracker=alcohol] [data-act=sobrietyHistory]');
  await p.click('.sheet [data-act=editEvent]');
  await p.click('.sheet [data-act=deleteEvent]');
  await reload();
  assert.equal(await text('[data-test=current-alcohol]'), '10 days');
});

await step('dates: countdown and Day number move with the clock', async () => {
  await go('today');
  assert.equal(await text('[data-test=days-left]'), '212');
  assert.match(await text('[data-test=day-number]'), /Day 11/);
  // Previous week's gym session no longer counts this week (Mon 21 Dec start)
  assert.equal(await text('[data-test=gym-count]'), '0/3');
});

await step('low-energy mode shows essentials only', async () => {
  await p.click('[data-act=toggleLowEnergy]');
  assert.ok(await p.locator('text=Low-energy mode').first().isVisible());
  assert.equal(await p.locator('[data-card=week]').count(), 0);
  await p.click('.calm [data-act=toggleLowEnergy]');
  assert.equal(await p.locator('[data-card=week]').count(), 1);
});

await step('settings: theme, hide and reorder dashboard cards persist', async () => {
  await go('settings');
  await p.click('[data-act=setTheme][data-value=dark]');
  await p.click('[data-act=moveCard][data-id=priorities][data-dir="-1"]');
  await p.click('label:has([data-id=coach])');
  await reload();
  assert.equal(await p.getAttribute('html', 'data-theme'), 'dark');
  await go('today');
  const order = await p.locator('[data-card]').evaluateAll(els => els.map(e => e.dataset.card));
  assert.deepEqual(order.slice(0, 2), ['diary', 'priorities'], 'diary is the front page; priorities moved above countdown');
  assert.ok(!order.includes('coach'));
  await shot('02-today-dark');
});

let backupPath;
await step('backup: export downloads valid JSON', async () => {
  await go('settings');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act=exportData]')]);
  backupPath = '/tmp/p25-backup-test.json';
  await dl.saveAs(backupPath);
  const data = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
  assert.equal(data.app, 'Project 25');
  assert.equal(data.settings.name, 'Louis');
  assert.ok(data.tasks.length >= 5);
  assert.equal(dl.suggestedFilename(), 'project25-backup-2026-12-24.json');
});

await step('delete all data requires typing DELETE, then resets', async () => {
  await p.click('[data-act=deleteAll]');
  await p.click('.sheet [data-act=confirmYes]');
  assert.ok((await state()).settings.name === 'Louis', 'not deleted without typing');
  await p.fill('#confirm-typed', 'delete');
  await p.click('.sheet [data-act=confirmYes]');
  await p.waitForTimeout(150);
  assert.equal(await p.evaluate(() => localStorage.getItem('project25.state.v1')), null);
  assert.ok(await p.locator('text=Start Project 25').isVisible());
});

await step('restore: invalid file rejected, valid backup restores everything, undo works', async () => {
  await p.click('[data-act=skipToRestore]');
  fs.writeFileSync('/tmp/p25-bad.json', '{"hello":1}');
  await p.setInputFiles('input[type=file]', '/tmp/p25-bad.json');
  await p.waitForTimeout(200);
  assert.match(await text('#toast'), /Not a Project 25 backup/);
  await p.setInputFiles('input[type=file]', backupPath);
  await p.waitForTimeout(200);
  await p.click('.sheet [data-act=confirmYes]');
  await reload();
  const s = await state();
  const orig = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
  assert.equal(s.settings.name, 'Louis');
  assert.deepEqual(s.tasks, orig.tasks);
  assert.deepEqual(s.journal, orig.journal);
  assert.deepEqual(s.checkins, orig.checkins);
  assert.deepEqual(s.goals, orig.goals);
  assert.deepEqual(s.habitLog, orig.habitLog);
  assert.equal(s.sobriety[0].weeklySpend, 70);
  await go('settings');
  await p.click('[data-act=undoRestore]');
  assert.equal((await state()).settings.name, '');
  // restore again so later tests have data
  await p.setInputFiles('input[type=file]', backupPath);
  await p.waitForTimeout(200);
  await p.click('.sheet [data-act=confirmYes]');
});

await step('focus timer counts down and survives reload', async () => {
  await go('tasks');
  await p.click('[data-act=toggleGroup][data-id=carried]'); // overdue tasks are collapsed by default
  await p.click('.row-main:has-text("Book car MOT")');
  await p.click('.sheet [data-act=startFocus]');
  await p.click('[data-act=focusGo][data-min="10"]');
  assert.equal(await text('[data-test=focus-time]'), '10:00');
  await p.clock.runFor(61000);
  assert.equal(await text('[data-test=focus-time]'), '8:59');
  await reload();
  assert.equal(await text('[data-test=focus-time]'), '8:59');
  await p.clock.runFor(9 * 60000);
  assert.equal(await text('[data-test=focus-time]'), 'Done');
  await p.click('[data-act=focusStop]');
  assert.equal(await p.locator('.focus').count(), 0);
});

await step('corrupt storage does not crash the app and is kept aside', async () => {
  await p.evaluate(() => localStorage.setItem('project25.state.v1', '{broken'));
  await reload();
  assert.ok(await p.locator('text=Start Project 25').isVisible());
  const kept = await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('project25.corrupt.')).length);
  assert.equal(kept, 1);
});

await step('no JavaScript errors during the run', async () => {
  assert.deepEqual(errors.filter(e => !e.includes('Stored data could not be read') && !e.includes('stored data could not be read')), []);
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
await browser.close();
