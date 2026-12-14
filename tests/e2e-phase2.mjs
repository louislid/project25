// Phase 2 end-to-end tests: migration, sobriety, gym, wellbeing, privacy, empty states, layout.
// Run: node tests/e2e-phase2.mjs  (static server on :8125, playwright installed)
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

async function newPage(time, opts = {}) {
  const ctx = await browser.newContext({ ...devices['iPhone 15 Pro'], acceptDownloads: true, ...opts });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await p.clock.install({ time: new Date(time) });
  return p;
}

let p = await newPage('2026-12-24T19:00:00');
const go = async (h) => { await p.goto(BASE + '#/' + h); await p.waitForTimeout(150); };
const reload = async () => { await p.reload(); await p.waitForTimeout(150); };
const text = (sel) => p.locator(sel).first().innerText();
const state = () => p.evaluate(() => JSON.parse(localStorage.getItem('project25.state.v1')));
const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true }); };
const closeAnySheet = async () => { if (await p.locator('.sheet').count()) await p.click('.sheet-head [data-act=closeSheet]'); };

// ---------- Existing data compatibility ----------
await step('Phase 1 data already on the phone upgrades in place', async () => {
  await p.goto(BASE);
  await p.evaluate(v1 => localStorage.setItem('project25.state.v1', v1), fs.readFileSync(FIXTURE, 'utf8'));
  await reload();
  await closeAnySheet();
  assert.match(await text('h1'), /Alex/);
  const s = await state();
  assert.equal(s.schemaVersion, 2);
  assert.equal(s.workouts.length, 1);
  assert.equal(s.substanceLog.filter(e => e.kind === 'use').length, 1);
  const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('project25.pre-migration.v1')));
  assert.equal(kept.schemaVersion, 1, 'untouched copy of Phase 1 data kept on device');
  assert.ok(s.journal.length >= 1 && s.tasks.length >= 5, 'journal and tasks kept');
  await go('track/sobriety');
  assert.equal(await text('[data-test=current-alcohol]'), '3 days');
  assert.equal(await text('[data-test=total-alcohol]'), '9');
});

await step('Phase 1 backup file restores through Settings', async () => {
  await go('settings');
  await p.setInputFiles('input[type=file]', FIXTURE.pathname);
  await p.waitForTimeout(200);
  assert.match(await text('.sheet'), /1 gym session/);
  await p.click('.sheet [data-act=confirmYes]');
  await reload();
  await closeAnySheet();
  assert.equal((await state()).schemaVersion, 2);
});

// ---------- Sobriety ----------
await step('quick daily check: clear, then a use replaces clear', async () => {
  await go('track/sobriety');
  await p.click('[data-qs=drugs] [data-act=markClear]');
  let s = await state();
  assert.ok(s.substanceLog.some(e => e.trackerId === 'drugs' && e.kind === 'clear' && e.date === '2026-12-24'));
  await p.click('[data-qs=drugs] [data-act=logUse]');
  assert.match(await text('.sheet .calm-note'), /stay with you/);
  await p.fill('.sheet input[name=amount]', 'small');
  await p.click('.sheet button.primary');
  s = await state();
  const today = s.substanceLog.filter(e => e.trackerId === 'drugs' && e.date === '2026-12-24');
  assert.deepEqual(today.map(e => e.kind), ['use']);
  assert.equal(await text('[data-test=current-drugs]'), '0 days');
  assert.equal(await text('[data-test=total-drugs]'), '10', 'today is not counted against totals');
});

await step('reasons, craving log (ridden out), edit and delete an entry', async () => {
  await p.click('[data-tracker=alcohol] [data-act=editTracker]');
  await p.fill('.sheet textarea[name=reasons]', 'Clear head. Better sleep.');
  await p.click('.sheet button.primary');
  await p.click('[data-tracker=alcohol] [data-act=logCraving]');
  assert.match(await text('.sheet .reasons'), /Clear head/);
  await p.click('.sheet [data-chip=intensity][data-value="4"]');
  await p.fill('.sheet input[name=trigger]', 'Friday drinks');
  await p.click('.sheet button.primary');
  let s = await state();
  const cr = s.substanceLog.find(e => e.kind === 'craving');
  assert.equal(cr.intensity, 4); assert.equal(cr.resisted, true);
  assert.equal(await text('[data-test=current-alcohol]'), '3 days', 'craving does not reset the streak');
  await p.click('[data-tracker=alcohol] [data-act=sobrietyHistory]');
  await p.click('.sheet [data-act=editEvent]:has-text("Craving")');
  await p.fill('.sheet input[name=trigger]', 'Friday drinks invite');
  await p.click('.sheet button.primary');
  s = await state();
  assert.equal(s.substanceLog.find(e => e.kind === 'craving').trigger, 'Friday drinks invite');
  await p.click('[data-tracker=alcohol] [data-act=sobrietyHistory]');
  await p.click('.sheet [data-act=editEvent]:has-text("Craving")');
  await p.click('.sheet [data-act=deleteEvent]');
  assert.ok(!(await state()).substanceLog.some(e => e.kind === 'craving'));
  await p.click('#toast [data-act=toastUndo]');
  assert.ok((await state()).substanceLog.some(e => e.kind === 'craving'));
});

await step('cannabis can be tracked without abstinence (weekly use days, limit)', async () => {
  await p.click('[data-tracker=cannabis] [data-act=editTracker]');
  await p.click('.sheet [data-chip=mode][data-value=track]');
  await p.fill('.sheet input[name=weeklyLimit]', '2');
  await p.click('.sheet button.primary');
  await p.click('[data-tracker=cannabis] [data-act=logUse]');
  await p.click('.sheet button.primary');
  assert.match(await text('[data-test=week-cannabis]'), /1 use day this week · aiming for 2 or fewer/);
  assert.match(await text('[data-tracker=cannabis]'), /Use-free days in a row/);
});

await step('custom substance tracker can be added and deleted with undo', async () => {
  await p.click('[data-act=editTracker]:has-text("Track another substance")');
  await p.fill('.sheet input[name=name]', 'Nicotine');
  await p.fill('.sheet input[name=start]', '2026-12-20');
  await p.click('.sheet button.primary');
  let s = await state();
  const t = s.sobriety.find(x => x.name === 'Nicotine');
  assert.ok(t);
  assert.equal(await text(`[data-test=current-${t.id}]`), '4 days');
  await p.click(`[data-tracker=${t.id}] [data-act=editTracker]`);
  await p.click('.sheet [data-act=deleteTracker]');
  assert.ok(!(await state()).sobriety.some(x => x.name === 'Nicotine'));
  await p.click('#toast [data-act=toastUndo]');
  assert.ok((await state()).sobriety.some(x => x.name === 'Nicotine'));
});

await step('calendar history shows use and use-free days', async () => {
  await p.click('[data-tracker=alcohol] [data-act=sobrietyCalendar]');
  assert.ok(await p.locator('.sheet .cal-cell.use[data-date="2026-12-20"]').count());
  assert.ok(await p.locator('.sheet .cal-cell.clear[data-date="2026-12-19"]').count());
  await p.click('.sheet [data-act=sobrietyCalendar][aria-label="Previous month"]');
  assert.match(await text('.sheet .cal-head b'), /November 2026/);
  await shot('p2-sobriety-calendar');
  await closeAnySheet();
});

await step('milestone celebration appears once when 7 days is reached', async () => {
  await p.clock.setSystemTime(new Date('2026-12-27T09:00:00')); // alcohol: use 20 Dec, so 7 clear days complete on 28 Dec
  await go('today');
  await closeAnySheet();
  await p.clock.setSystemTime(new Date('2026-12-28T09:00:00'));
  await reload();
  assert.match(await text('.sheet .celebrate'), /7 days/);
  await p.click('.sheet .celebrate button');
  await reload();
  assert.equal(await p.locator('.sheet .celebrate').count(), 0, 'not shown twice');
  await go('track/sobriety');
  assert.ok(await p.locator('[data-tracker=alcohol] .ms-badge.on:text-is("7")').count());
});

// ---------- Gym ----------
await step('gym: one-tap log, undo, rest day, configurable target', async () => {
  await go('track/gym');
  assert.equal(await text('[data-test=gym-week]'), '0 of 3');
  await p.click('[data-section=gym-week] [data-act=logGym]');
  assert.equal(await text('[data-test=gym-week]'), '1 of 3');
  await p.click('[data-section=gym-week] [data-act=logGym]:has-text("Undo")');
  assert.equal(await text('[data-test=gym-week]'), '0 of 3');
  await p.click('[data-act=toggleRest]');
  assert.deepEqual((await state()).restDays, ['2026-12-28']);
  await p.click('[data-act=editGymTarget]');
  await p.fill('.sheet input[name=target]', '4');
  await p.click('.sheet button.primary');
  assert.equal(await text('[data-test=gym-week]'), '0 of 4');
  await p.click('[data-section=gym-week] [data-act=logGym]');
  assert.deepEqual((await state()).restDays, [], 'logging a session clears the rest day');
});

await step('gym: detailed workout with sets, edit, PB detection', async () => {
  await p.click('[data-section=gym-week] [data-act=editWorkout]');
  await p.fill('#new-ex', 'Bench press');
  await p.press('#new-ex', 'Enter');
  await p.fill('.set-row input[data-f=reps] >> nth=0', '8');
  await p.fill('.set-row input[data-f=weight] >> nth=0', '60');
  await p.click('[data-act=addSet]');
  await p.fill('.set-row input[data-f=weight] >> nth=1', '65');
  await p.click('[data-act=saveWorkout]');
  let s = await state();
  const w = s.workouts.find(x => x.date === '2026-12-28');
  assert.deepEqual(w.exercises[0].sets, [{ reps: 8, weight: 60 }, { reps: 8, weight: 65 }]);
  // A heavier set on a later day is a PB
  await p.clock.setSystemTime(new Date('2026-12-30T18:00:00'));
  await go('track/gym');
  await p.click('[data-section=gym-week] [data-act=logGym]');
  await p.click('[data-section=gym-week] [data-act=editWorkout]');
  await p.fill('#new-ex', 'bench press');
  await p.click('[data-act=addExercise]');
  assert.equal(await p.inputValue('.set-row input[data-f=weight] >> nth=1'), '65', 'prefilled from last time');
  await p.fill('.set-row input[data-f=weight] >> nth=1', '70');
  await p.click('[data-act=saveWorkout]');
  assert.match(await text('#toast'), /New PB: bench press 70kg × 8/);
  assert.match(await text('.group:has-text("Personal bests")'), /70kg/);
  // Edit: remove a set
  await p.click('.row-main:has-text("30 Dec 2026")');
  await p.click('[data-act=removeSet] >> nth=0');
  await p.click('[data-act=saveWorkout]');
  s = await state();
  assert.equal(s.workouts.find(x => x.date === '2026-12-30').exercises[0].sets.length, 1);
  assert.equal(await text('[data-test=gym-month]'), '3 sessions this month');
});

await step('gym: routines from text, start a routine, delete a session with undo', async () => {
  await p.click('[data-act=editRoutine]:has-text("New")');
  await p.fill('.sheet input[name=name]', 'Legs');
  await p.fill('.sheet textarea[name=lines]', 'Squat, 3x5 @ 80\nLunges, 2x10');
  await p.click('.sheet button.primary');
  const r = (await state()).routines[0];
  assert.deepEqual(r.exercises, [{ name: 'Squat', sets: 3, reps: 5, weight: 80 }, { name: 'Lunges', sets: 2, reps: 10, weight: 0 }]);
  await p.click('[data-act=startRoutine]');
  assert.equal(await p.locator('.sheet .exercise').count(), 3, 'routine exercises added to today\'s session');
  await p.click('[data-act=saveWorkout]');
  const today = (await state()).workouts.filter(w => w.date === '2026-12-30');
  assert.equal(today.length, 1);
  assert.equal(today[0].routineId, r.id);
  await p.click('.row-main:has-text("30 Dec 2026")');
  await p.click('.sheet [data-act=deleteWorkout]');
  assert.equal((await state()).workouts.filter(w => w.date === '2026-12-30').length, 0);
  await p.click('#toast [data-act=toastUndo]');
  assert.equal((await state()).workouts.filter(w => w.date === '2026-12-30').length, 1);
});

await step('bodyweight: add, change over time, delete', async () => {
  await p.click('[data-act=addBodyweight]');
  await p.fill('.sheet input[name=kg]', '82.4');
  await p.fill('.sheet input[name=date]', '2026-12-10');
  await p.click('.sheet button.primary');
  await p.click('[data-act=addBodyweight]');
  await p.fill('.sheet input[name=kg]', '81');
  await p.click('.sheet button.primary');
  assert.match(await text('.card:has-text("Bodyweight")'), /-1.4 kg over 30 days/);
  await p.click('[data-act=bodyweightHistory]');
  await p.click('.sheet [data-act=deleteBodyweight] >> nth=0');
  assert.equal((await state()).bodyweight.length, 1);
  await shot('p2-gym');
});

// ---------- Wellbeing ----------
await step('quick emotional check-in: one tap, then optional details', async () => {
  await go('journal');
  await p.click('[data-card=mood] [data-act=setMood][data-v="2"]');
  let s = await state();
  assert.equal(s.moodLog[s.moodLog.length - 1].mood, 2);
  await p.click('[data-card=mood] [data-act=moodDetails]');
  await p.click('.sheet [data-chip=energy][data-value="2"]');
  await p.click('.sheet [data-chip=stress][data-value="4"]');
  await p.click('.sheet label.check-chip:has-text("Anxious")');
  await p.fill('.sheet textarea[name=note]', 'Busy day at work');
  await p.click('.sheet button.primary');
  s = await state();
  const m = s.moodLog[s.moodLog.length - 1];
  assert.deepEqual([m.mood, m.energy, m.stress, m.tags, m.note], [2, 2, 4, ['Anxious'], 'Busy day at work']);
  // Re-tap within 30 minutes adjusts the same reading; later, a new one is added
  await p.click('[data-card=mood] [data-act=setMood][data-v="3"]');
  assert.equal((await state()).moodLog.length, s.moodLog.length);
  await p.clock.runFor(45 * 60000);
  await p.click('[data-card=mood] [data-act=setMood][data-v="4"]');
  assert.equal((await state()).moodLog.length, s.moodLog.length + 1);
});

await step('journal: difficult entry with a prompt, search finds it', async () => {
  await p.click('[data-act=newEntry]');
  await p.click('.sheet [data-chip=kind][data-value=difficult]');
  await p.click('.sheet [data-act=usePrompt]:has-text("What was difficult?")');
  await p.type('.sheet textarea', 'Argument with my landlord about the boiler.');
  await p.click('.sheet button.primary');
  const j = (await state()).journal.find(x => x.kind === 'difficult');
  assert.match(j.text, /^What was difficult\?\nArgument with my landlord/);
  await p.fill('[data-input=journalSearch]', 'landlord');
  assert.equal(await p.locator('.entries [data-text]:visible').count(), 1);
  await p.fill('[data-input=journalSearch]', 'zzzz');
  assert.ok(await p.locator('.no-results').isVisible());
  await p.fill('[data-input=journalSearch]', '');
  assert.ok(await p.locator('.entries [data-text]:visible').count() > 1);
});

await step('journal: calendar and trends', async () => {
  await go('journal/calendar');
  assert.ok(await p.locator('.cal-cell.mood[data-date="2026-12-30"]').count());
  await p.click('.cal-cell[data-date="2026-12-30"]');
  assert.ok(await p.locator('.day[data-day="2026-12-30"]').isVisible());
  await go('journal/trends');
  assert.notEqual(await text('[data-test=avg-mood]'), '–');
  await p.click('[data-act=trendRange][data-v="30"]');
  assert.equal(await p.locator('.bars .bar-col').count(), 30);
  await shot('p2-trends');
});

await step('evening check-in: optional reflection and sobriety answers feed the log', async () => {
  await go('checkin/evening');
  await p.click('[data-chip=day][data-value="4"]');
  await p.click('[data-chip=sober_alcohol][data-value=clear]');
  await p.click('details.reflect summary');
  await p.fill('textarea[name=wentWell]', 'Gym and an early night');
  await p.click('text=Save check-in');
  const s = await state();
  assert.equal(s.checkins['2026-12-30'].evening.wentWell, 'Gym and an early night');
  assert.ok(s.substanceLog.some(e => e.trackerId === 'alcohol' && e.date === '2026-12-30' && e.kind === 'clear'));
});

await step('dashboard: compact summaries and recent wins', async () => {
  await go('today');
  assert.match(await text('[data-card=sobriety]'), /Next: 14 days/);
  assert.match(await text('[data-card=achievements]'), /7 days free from alcohol/);
  assert.match(await text('[data-card=gym]'), /2\/4/);
  assert.ok(await p.locator('[data-card=mood] .mood.on').count());
  await shot('p2-today');
});

// ---------- Privacy ----------
let backupPath;
await step('backup includes Phase 2 data but never the PIN', async () => {
  await go('settings');
  await p.click('[data-act=setupLock]');
  await p.fill('.sheet input[name=pin]', '2507');
  await p.fill('.sheet input[name=pin2]', '2507');
  await p.click('.sheet button.primary');
  await p.waitForTimeout(100);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act=exportData]')]);
  backupPath = '/tmp/p25-phase2-backup.json';
  await dl.saveAs(backupPath);
  const txt = fs.readFileSync(backupPath, 'utf8');
  const data = JSON.parse(txt);
  assert.equal(data.schemaVersion, 2);
  assert.ok(data.workouts.length && data.moodLog.length && data.substanceLog.length && data.routines.length && data.bodyweight.length);
  assert.ok(!/salt|hash|2507/.test(JSON.stringify(Object.keys(data))) && !txt.includes('project25.lock'));
});

await step('app lock: required after reload, wrong PIN rejected, right PIN unlocks', async () => {
  await reload();
  assert.ok(await p.locator('.lock').isVisible());
  for (const k of '1111') await p.click(`.key[data-k="${k}"]`);
  await p.waitForTimeout(500);
  assert.ok(await p.locator('.lock').isVisible());
  for (const k of '2507') await p.click(`.key[data-k="${k}"]`);
  await p.waitForTimeout(200);
  assert.equal(await p.locator('.lock-root.open').count(), 0);
  await p.click('[data-act=disableLock]');
  await reload();
  assert.equal(await p.locator('.lock-root.open').count(), 0);
});

await step('delete one category only (journal), everything else kept', async () => {
  await go('settings');
  const before = await state();
  await p.click('[data-act=deleteCategory][data-cat=journal]');
  await p.fill('#confirm-typed', 'DELETE');
  await p.click('.sheet [data-act=confirmYes]');
  const s = await state();
  assert.equal(s.journal.length, 0);
  assert.equal(s.moodLog.length, before.moodLog.length);
  assert.equal(s.workouts.length, before.workouts.length);
  assert.equal(s.tasks.length, before.tasks.length);
});

await step('full restore of a Phase 2 backup brings the journal back exactly', async () => {
  await p.setInputFiles('input[type=file]', backupPath);
  await p.waitForTimeout(200);
  await p.click('.sheet [data-act=confirmYes]');
  await reload();
  await closeAnySheet();
  const s = await state();
  const orig = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
  for (const k of ['journal', 'moodLog', 'workouts', 'routines', 'bodyweight', 'substanceLog', 'sobriety', 'checkins', 'tasks', 'goals', 'habitLog']) assert.deepEqual(s[k], orig[k], k);
});

// ---------- Empty states and layout ----------
await step('empty states render on a fresh install without errors', async () => {
  p = await newPage('2026-12-14T08:00:00');
  await p.goto(BASE);
  await p.fill('input[name=targetDate]', '2027-07-24');
  await p.click('text=Start Project 25');
  for (const [h, expect] of [['track/gym', 'No sessions yet'], ['track/sobriety', 'Track another substance'], ['track/habits', 'New habit'],
    ['journal', 'Nothing here yet'], ['journal/calendar', 'Tap a day'], ['journal/trends', '0/7 days logged'], ['goals', 'Add a goal'], ['today', 'Free from']]) {
    await go(h);
    assert.match(await p.locator('#main').innerText(), new RegExp(expect), h);
  }
  assert.equal(await p.locator('[data-card=achievements]').count(), 0, 'no empty achievements card');
});

await step('no horizontal overflow on iPhone SE, iPhone 15 Pro Max or desktop', async () => {
  for (const vp of [{ width: 320, height: 640 }, { width: 430, height: 932 }, { width: 1280, height: 800 }]) {
    await p.setViewportSize(vp);
    for (const h of ['today', 'tasks', 'track/sobriety', 'track/gym', 'track/habits', 'goals', 'journal', 'journal/trends', 'journal/calendar', 'settings', 'checkin/morning', 'checkin/evening']) {
      await go(h);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(over <= 0, `${h} overflows by ${over}px at ${vp.width}px`);
    }
  }
});

await step('no JavaScript errors during the run', async () => { assert.deepEqual(errors, []); });

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
await browser.close();
