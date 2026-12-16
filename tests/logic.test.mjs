// Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../js/dates.js';
import * as L from '../js/logic.js';
import * as S from '../js/sobriety.js';
import * as F from '../js/fitness.js';
import * as I from '../js/insights.js';
import fs from 'node:fs';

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

test('sobriety: streaks, setbacks keep cumulative totals, money saved, milestones', () => {
  const t = { id: 'alcohol', start: '2026-12-14', weeklySpend: 70 };
  let uses = [];
  let s = S.stats(t, uses, '2026-12-14');
  assert.equal(s.current, 0); assert.equal(s.soberDays, 0);
  s = S.stats(t, uses, '2026-12-24');
  assert.equal(s.current, 10); assert.equal(s.soberDays, 10); assert.equal(s.saved, 100);
  assert.deepEqual(s.earned, [7]); assert.equal(s.next, 14);
  uses = ['2026-12-20'];
  s = S.stats(t, uses, '2026-12-24');
  assert.equal(s.current, 3); assert.equal(s.soberDays, 9); assert.equal(s.longest, 6);
  assert.equal(s.useDays, 1); assert.equal(s.saved, 90);
  assert.deepEqual(s.earned, [], '6-day run has not earned 7');
  uses = ['2026-12-20', '2026-12-24'];
  s = S.stats(t, uses, '2026-12-24');
  assert.equal(s.current, 0); assert.equal(s.soberDays, 9); assert.equal(s.useDays, 2);
  s = S.stats(t, uses, '2026-12-26');
  assert.equal(s.current, 1); assert.equal(s.soberDays, 10);
  assert.equal(S.stats({ ...t, start: '2027-01-01' }, uses, '2026-12-26').notStarted, true);
  // Milestone earned once is kept after a later setback
  const long = S.stats(t, ['2027-01-20'], '2027-01-25');
  assert.equal(long.longest, 37); assert.deepEqual(long.earned, [7, 14, 30]); assert.equal(long.current, 4);
  assert.deepEqual(S.milestoneDates(long).map(m => m.date), ['2026-12-21', '2026-12-28', '2027-01-13']);
  // Full year
  assert.deepEqual(S.stats(t, [], '2027-12-14').earned, S.SOBER_MILESTONES);
});

test('sobriety: substanceLog helpers', () => {
  const st = L.defaultState('2026-12-14');
  st.substanceLog = [
    { id: '1', trackerId: 'cannabis', kind: 'use', date: '2026-12-15', at: '2026-12-15T20:00:00Z', trigger: 'Boredom' },
    { id: '2', trackerId: 'cannabis', kind: 'use', date: '2026-12-15', at: '2026-12-15T22:00:00Z', trigger: 'boredom ' },
    { id: '3', trackerId: 'cannabis', kind: 'craving', date: '2026-12-16', at: '2026-12-16T20:00:00Z', resisted: true, trigger: 'Stress' },
    { id: '4', trackerId: 'alcohol', kind: 'use', date: '2026-12-16', at: '2026-12-16T20:00:00Z' },
  ];
  assert.deepEqual(S.useDates(st, 'cannabis'), ['2026-12-15']);
  assert.equal(S.weekUseDays(st, 'cannabis', '2026-12-17'), 1);
  assert.equal(S.weekUseDays(st, 'cannabis', '2026-12-21'), 0);
  const c = S.cravingStats(st, 'cannabis', '2026-12-17');
  assert.equal(c.cravings, 1); assert.equal(c.resisted, 1);
  assert.deepEqual(c.topTriggers[0], { trigger: 'boredom', count: 2 });
});

test('habits: daily progress, streaks', () => {
  const st = L.defaultState('2026-12-14');
  st.habitLog['2026-12-14'] = ['h-water'];
  st.habitLog['2026-12-15'] = ['h-water', 'h-bed'];
  st.habitLog['2026-12-16'] = ['h-water'];
  assert.deepEqual(L.dailyProgress(st, '2026-12-15'), { done: 2, total: 2 });
  assert.equal(L.habitStreak(st, 'h-water', '2026-12-16'), 3);
  assert.equal(L.habitStreak(st, 'h-water', '2026-12-17'), 3);
  assert.equal(L.habitStreak(st, 'h-water', '2026-12-18'), 0);
  st.workouts = [{ id: 'w', date: '2026-12-14', at: '2026-12-14T18:00:00Z', exercises: [] }];
  const w = L.weekOverview(st, '2026-12-16');
  assert.equal(w.length, 7); assert.equal(w[0].ratio, 0.5); assert.equal(w[0].gym, true); assert.equal(w[3].future, true);
});

test('gym: weekly/monthly counts, target streak, PBs, bodyweight', () => {
  const st = L.defaultState('2026-12-01');
  const W = (date, ex = []) => ({ id: date + Math.random(), date, at: `${date}T18:00:00Z`, exercises: ex, note: '', minutes: null, routineId: null });
  st.workouts = ['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-14', '2026-12-14'].map(d => W(d));
  assert.equal(F.weekSessions(st, '2026-12-14'), 1, 'two workouts same day = one session');
  assert.equal(F.weekSessions(st, '2026-12-10'), 3);
  assert.equal(F.monthSessions(st, '2026-12-14'), 7);
  assert.equal(F.targetStreak(st, '2026-12-14'), 2, 'current week in progress does not break it');
  assert.equal(F.targetStreak(st, '2026-12-22'), 0);
  st.workouts.push(W('2026-12-15', [{ id: 'a', name: 'Bench press', sets: [{ reps: 8, weight: 60 }, { reps: 5, weight: 70 }] }]));
  st.workouts.push(W('2026-12-17', [{ id: 'b', name: 'bench press ', sets: [{ reps: 6, weight: 70 }, { reps: 10, weight: 50 }] }]));
  st.workouts.push(W('2026-12-18', [{ id: 'c', name: 'Squat', sets: [{ reps: 5, weight: 80 }] }]));
  const pbs = F.personalBests(st);
  const bench = pbs.find(p => p.name.toLowerCase() === 'bench press');
  assert.equal(bench.weight, 70); assert.equal(bench.reps, 6); assert.equal(bench.date, '2026-12-17');
  assert.ok(bench.previous);
  assert.equal(F.volume(st.workouts.find(w => w.date === '2026-12-15')), 830);
  st.bodyweight = [{ id: '1', date: '2026-11-01', kg: 82 }, { id: '2', date: '2026-11-20', kg: 81 }, { id: '3', date: '2026-12-14', kg: 79.5 }];
  const bw = F.bodyweightSummary(st, '2026-12-14');
  assert.equal(bw.latest.kg, 79.5); assert.equal(bw.change30, -1.5);
  assert.deepEqual(F.exerciseNames(st), ['bench press', 'Squat'], 'names de-duplicated ignoring case');
});

test('wellbeing: trends, achievements, timeline', () => {
  const st = L.defaultState('2026-12-14');
  st.settings.gymTarget = 2;
  st.moodLog = [
    { id: 'a', date: '2026-12-14', at: '2026-12-14T09:00:00Z', mood: 2, energy: 2, stress: 4, tags: [], note: '' },
    { id: 'b', date: '2026-12-14', at: '2026-12-14T18:00:00Z', mood: 4, energy: 4, stress: 2, tags: [], note: '' },
  ];
  st.checkins['2026-12-15'] = { morning: { sleep: 4, mood: 3, energy: 3, at: '2026-12-15T08:00:00Z' } };
  assert.equal(I.daySummary(st, '2026-12-14').mood, 3);
  const tr = I.trend(st, '2026-12-15', 7);
  assert.equal(tr.logged, 2); assert.equal(tr.mood, 3); assert.equal(tr.sleep, 4);
  st.workouts = ['2026-12-14', '2026-12-16'].map(d => ({ id: d, date: d, at: `${d}T18:00:00Z`, exercises: [] }));
  st.goals = [{ id: 'g', title: 'Join a gym', done: true, doneAt: '2026-12-16', steps: [] }];
  const ach = I.achievements(st, '2026-12-22');
  assert.ok(ach.some(a => a.kind === 'sobriety' && a.text.includes('7 days') && a.date === '2026-12-21'));
  assert.ok(ach.some(a => a.kind === 'gym' && a.date === '2026-12-16'));
  assert.ok(ach.some(a => a.kind === 'goal'));
  const tl = I.timeline(st, { from: '2026-12-14', to: '2026-12-15', categories: ['mood'] });
  assert.deepEqual(tl.map(r => r.type), ['mood', 'mood', 'checkin.morning']);
  assert.ok(I.timeline(st, { categories: ['gym'] }).every(r => r.category === 'gym'));
});

test('migration: Phase 1 backup upgrades to v2 without losing anything', () => {
  const v1 = JSON.parse(fs.readFileSync(new URL('./fixtures/phase1-backup.json', import.meta.url)));
  const v2 = L.normalise(v1, '2026-12-24');
  assert.equal(v2.schemaVersion, 2);
  assert.equal(v2.settings.name, 'Alex');
  assert.equal(v2.settings.gymTarget, 3);
  assert.ok(!v2.habits.some(h => h.id === 'h-gym'), 'gym habit became workouts');
  assert.deepEqual(v2.workouts.map(w => w.date), ['2026-12-14']);
  assert.deepEqual(v2.habitLog['2026-12-14'], ['h-water']);
  assert.deepEqual(v2.substanceLog.map(e => [e.trackerId, e.kind, e.date, e.trigger]), [['alcohol', 'use', '2026-12-20', 'Work drinks']]);
  assert.equal(v2.moodLog[0].mood, 4);
  assert.equal(v2.checkins['2026-12-14'].mood, undefined);
  assert.equal(v2.checkins['2026-12-14'].evening.proud, 'Went to the gym');
  assert.equal(v2.tasks.length, v1.tasks.length);
  assert.equal(v2.journal.length, v1.journal.length);
  assert.equal(v2.goals.length, v1.goals.length);
  assert.equal(v2.sobriety[0].weeklySpend, 70);
  assert.equal(v2.sobriety[0].mode, 'abstain');
  assert.ok(v2.settings.dashboardOrder.indexOf('achievements') === v2.settings.dashboardOrder.indexOf('sobriety') + 1);
  // Stats survive migration
  assert.equal(S.trackerStats(v2, v2.sobriety[0], '2026-12-24').soberDays, 9);
  // Idempotent: normalising again changes nothing
  assert.deepEqual(L.normalise(JSON.parse(JSON.stringify(v2)), '2026-12-24'), v2);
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
  // Diary is added to the top of older saved layouts once; the rest of the order is kept.
  assert.equal(n.settings.dashboardOrder[0], 'diary');
  assert.equal(n.settings.dashboardOrder[1], 'mood');
  assert.equal(n.settings.dashboardOrder.length, L.DASHBOARD_CARDS.length);
  assert.equal(n.tasks[0].due, null);
  // Round trip
  const st = L.defaultState('2026-12-14');
  st.onboarded = true;
  assert.deepEqual(L.normalise(JSON.parse(JSON.stringify(st)), '2026-12-14'), st);
});

test('diary events: normalised, repaired, order kept once diary exists', () => {
  const n = L.normalise({ schemaVersion: 2, settings: { dashboardOrder: ['mood', 'diary'] }, events: [
    { id: 'e1', title: 'Dentist', date: '2026-12-18', time: '09:30', end: '10:00', notes: 'Bring card' },
    { id: 'e2', title: 'Bad times', date: '2026-12-18', time: '25:00', end: '08:00' },
    { id: 'e3', title: '', date: '2026-12-18' },
    { id: 'e4', title: 'No date', date: 'tomorrow' },
    { id: 'e5', title: 'End before start', date: '2026-12-19', time: '14:00', end: '13:00' },
  ] }, '2026-12-16');
  assert.deepEqual(n.events.map(e => e.id), ['e1', 'e2', 'e5']);
  assert.equal(n.events[0].end, '10:00');
  assert.equal(n.events[1].time, '');
  assert.equal(n.events[1].end, '');
  assert.equal(n.events[2].end, '');
  assert.deepEqual(n.settings.dashboardOrder.slice(0, 2), ['mood', 'diary'], 'user moved diary: not forced back to top');
  assert.equal(L.defaultState('2026-12-16').settings.dashboardOrder[0], 'diary');
  assert.deepEqual(L.normalise({ schemaVersion: 2 }, '2026-12-16').events, []);
});
