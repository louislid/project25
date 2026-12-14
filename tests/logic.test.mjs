// Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../js/dates.js';
import * as L from '../js/logic.js';

test('date maths', () => {
  assert.equal(D.diffDays('2026-12-14', '2027-07-24'), 222);
  assert.equal(D.diffDays('2026-12-14', '2026-12-14'), 0);
  assert.equal(D.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(D.addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(D.addDays('2028-03-01', -1), '2028-02-29'); // leap year
  // Across UK clock changes (28 Mar 2027, 31 Oct 2027)
  assert.equal(D.diffDays('2027-03-27', '2027-03-29'), 2);
  assert.equal(D.diffDays('2027-10-30', '2027-11-01'), 2);
  assert.equal(D.addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(D.addMonths('2026-12-14', 6), '2027-06-14');
  assert.equal(D.addMonths('2026-11-15', 2), '2027-01-15');
  assert.equal(D.weekdayMon('2026-12-14'), 0); // Monday
  assert.equal(D.startOfWeek('2026-12-20'), '2026-12-14');
  assert.equal(D.formatLong('2026-12-14'), 'Monday 14 December 2026');
  assert.ok(D.isKey('2027-02-28'));
  assert.ok(!D.isKey('2027-02-30'));
  assert.ok(!D.isKey('hello'));
  assert.equal(D.relativeLabel('2026-12-15', '2026-12-14'), 'Tomorrow');
});

test('countdown to 25th birthday', () => {
  const s = { ...L.defaultState('2026-12-14').settings, targetDate: '2027-07-24' };
  const c = L.countdown(s, '2026-12-14');
  assert.equal(c.daysLeft, 222);
  assert.equal(c.dayNumber, 1);
  assert.equal(c.progress, 0);
  assert.equal(L.countdown(s, '2027-07-24').daysLeft, 0);
  assert.equal(L.countdown(s, '2027-07-24').progress, 1);
  const after = L.countdown(s, '2027-08-01');
  assert.equal(after.passed, true);
  assert.equal(after.dayNumber, 231);
  assert.equal(L.countdown(s, '2027-01-01').dayNumber, 19);
});

test('milestones', () => {
  const s = { ...L.defaultState('2026-12-14').settings, targetDate: '2027-07-24' };
  const m = L.milestones(s, '2026-12-21');
  assert.deepEqual(m.map(x => x.date), ['2026-12-21', '2027-01-13', '2027-02-12', '2027-03-14', '2027-06-14', '2027-07-24']);
  assert.equal(m[0].reached, true);
  assert.equal(m[1].reached, false);
});

test('sobriety: streaks, setbacks keep cumulative totals, money saved', () => {
  const t = { id: 'alcohol', start: '2026-12-14', weeklySpend: 70, setbacks: [] };
  let s = L.sobrietyStats(t, '2026-12-14');
  assert.equal(s.current, 0); assert.equal(s.soberDays, 0);
  s = L.sobrietyStats(t, '2026-12-24');
  assert.equal(s.current, 10); assert.equal(s.soberDays, 10); assert.equal(s.saved, 100);
  // Setback on 20 Dec (day 7)
  t.setbacks.push({ id: 'a', date: '2026-12-20' });
  s = L.sobrietyStats(t, '2026-12-24');
  assert.equal(s.current, 3);       // 21, 22, 23 complete
  assert.equal(s.soberDays, 9);     // only the setback day removed
  assert.equal(s.longest, 6);       // 14..19
  assert.equal(s.setbackCount, 1);
  assert.equal(s.saved, 90);
  // Setback today: streak 0, today not counted against totals until it ends
  t.setbacks.push({ id: 'b', date: '2026-12-24' });
  s = L.sobrietyStats(t, '2026-12-24');
  assert.equal(s.current, 0); assert.equal(s.soberDays, 9); assert.equal(s.setbackCount, 2);
  s = L.sobrietyStats(t, '2026-12-26');
  assert.equal(s.current, 1); assert.equal(s.soberDays, 10);
  // Duplicate setbacks on same day count once; future start not started
  t.setbacks.push({ id: 'c', date: '2026-12-24' });
  assert.equal(L.sobrietyStats(t, '2026-12-26').setbackCount, 2);
  assert.equal(L.sobrietyStats({ ...t, start: '2027-01-01' }, '2026-12-26').notStarted, true);
});

test('habits: daily progress, weekly gym count, streaks', () => {
  const st = L.defaultState('2026-12-14');
  st.habitLog['2026-12-14'] = ['h-gym', 'h-water'];
  st.habitLog['2026-12-15'] = ['h-water', 'h-bed'];
  st.habitLog['2026-12-16'] = ['h-gym', 'h-water'];
  assert.deepEqual(L.dailyProgress(st, '2026-12-15'), { done: 2, total: 2 });
  assert.equal(L.weekCount(st, 'h-gym', '2026-12-16'), 2);
  assert.equal(L.weekCount(st, 'h-gym', '2026-12-21'), 0); // new week
  assert.equal(L.habitStreak(st, 'h-water', '2026-12-16'), 3);
  assert.equal(L.habitStreak(st, 'h-water', '2026-12-17'), 3); // today not ticked yet
  assert.equal(L.habitStreak(st, 'h-water', '2026-12-18'), 0);
  const w = L.weekOverview(st, '2026-12-16');
  assert.equal(w.length, 7);
  assert.equal(w[0].ratio, 0.5);
  assert.equal(w[3].future, true);
});

test('tasks: priorities capped at 3, recurrence, overdue, low energy', () => {
  const st = L.defaultState('2026-12-14');
  const mk = (o) => ({ id: L.uid(), title: 'x', notes: '', area: '', due: null, estimate: null, steps: [], recur: 'none', priority: null, essential: false, done: false, doneAt: null, createdAt: '2026-12-14', ...o });
  st.tasks = [mk({ priority: '2026-12-14' }), mk({ priority: '2026-12-14' }), mk({ priority: '2026-12-14' })];
  assert.equal(L.canAddPriority(st, '2026-12-14'), false);
  assert.equal(L.canAddPriority(st, '2026-12-15'), true); // yesterday's priorities don't block today
  const daily = mk({ due: '2026-12-14', recur: 'daily', steps: [{ id: 's', text: 'a', done: true }] });
  const r = L.completeTask(daily, '2026-12-14');
  assert.equal(r.done, false); assert.equal(r.due, '2026-12-15'); assert.equal(r.steps[0].done, false);
  const monthly = mk({ due: '2027-01-31', recur: 'monthly' });
  assert.equal(L.completeTask(monthly, '2027-01-31').due, '2027-02-28');
  const late = mk({ due: '2026-12-01', recur: 'weekly' });
  assert.equal(L.completeTask(late, '2026-12-14').due, '2026-12-15'); // skips missed weeks
  assert.equal(L.completeTask(mk({}), '2026-12-14').done, true);
  assert.equal(L.isOverdue(mk({ due: '2026-12-13' }), '2026-12-14'), true);
  assert.equal(L.isOverdue(mk({ due: '2026-12-14' }), '2026-12-14'), false);
  st.tasks.push(mk({ essential: true, due: '2026-12-20' }), mk({ essential: true }));
  assert.equal(L.essentialTasks(st, '2026-12-14').length, 1);
});

test('normalise: rejects junk, repairs partial data, keeps unknown-free shape', () => {
  assert.throws(() => L.normalise(null, '2026-12-14'));
  assert.throws(() => L.normalise({ foo: 1 }, '2026-12-14'));
  assert.throws(() => L.normalise({ schemaVersion: 99 }, '2026-12-14'));
  const n = L.normalise({ schemaVersion: 1, settings: { name: 'Louis', theme: 'neon', dashboardOrder: ['mood', 'bogus'] }, tasks: [{ id: 1, title: 'a', due: '2027-02-30' }] }, '2026-12-14');
  assert.equal(n.settings.name, 'Louis');
  assert.equal(n.settings.theme, 'system');
  assert.equal(n.settings.dashboardOrder[0], 'mood');
  assert.equal(n.settings.dashboardOrder.length, L.DASHBOARD_CARDS.length);
  assert.equal(n.tasks[0].due, null);
  // Round trip
  const st = L.defaultState('2026-12-14');
  st.onboarded = true;
  assert.deepEqual(L.normalise(JSON.parse(JSON.stringify(st)), '2026-12-14'), st);
});
