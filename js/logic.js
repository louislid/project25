// Pure business logic. No DOM, no storage: everything here is unit-tested in Node.
import { diffDays, addDays, addMonths, startOfWeek, range, isKey } from './dates.js';

// No personal dates are hard-coded: the owner sets them during onboarding.

export const SCHEMA_VERSION = 1;

export const AREAS = [
  { id: 'discipline', name: 'Discipline' },
  { id: 'health', name: 'Fitness & health' },
  { id: 'wellbeing', name: 'Wellbeing' },
  { id: 'finance', name: 'Finances' },
  { id: 'career', name: 'Career' },
  { id: 'projects', name: 'Projects' },
  { id: 'life', name: 'Life admin' },
];

export const DASHBOARD_CARDS = [
  { id: 'countdown', name: 'Birthday countdown' },
  { id: 'priorities', name: "Today's priorities" },
  { id: 'checkin', name: 'Check-ins' },
  { id: 'sobriety', name: 'Sobriety streaks' },
  { id: 'habits', name: 'Daily commitments' },
  { id: 'gym', name: 'Gym this week' },
  { id: 'mood', name: 'Mood' },
  { id: 'upcoming', name: 'Upcoming tasks' },
  { id: 'journal', name: 'Quick journal' },
  { id: 'week', name: 'Weekly overview' },
  { id: 'coach', name: 'Ask 25 (coming soon)' },
];

export const MAX_PRIORITIES = 3;

let idCounter = 0;
export function uid() {
  idCounter = (idCounter + 1) % 1e6;
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + idCounter.toString(36);
}

export function defaultState(today) {
  const s = today;
  return {
    schemaVersion: SCHEMA_VERSION,
    onboarded: false,
    settings: {
      name: '',
      startDate: s,
      targetDate: addMonths(s, 12),
      targetLabel: '25th birthday',
      theme: 'system',
      currency: '£',
      lowEnergy: false,
      dashboardOrder: DASHBOARD_CARDS.map(c => c.id),
      dashboardHidden: [],
      lastBackup: null,
    },
    habits: [
      { id: 'h-gym', name: 'Gym session', kind: 'weekly', target: 3, isGym: true, archived: false, createdAt: s },
      { id: 'h-water', name: 'Drink 2L of water', kind: 'daily', target: 1, isGym: false, archived: false, createdAt: s },
      { id: 'h-bed', name: 'In bed by 23:30', kind: 'daily', target: 1, isGym: false, archived: false, createdAt: s },
    ],
    habitLog: {},
    sobriety: [
      { id: 'alcohol', name: 'Alcohol', start: s, weeklySpend: 0, enabled: true, setbacks: [] },
      { id: 'drugs', name: 'Recreational drugs', start: s, weeklySpend: 0, enabled: true, setbacks: [] },
      { id: 'cannabis', name: 'Cannabis', start: s, weeklySpend: 0, enabled: true, setbacks: [] },
    ],
    tasks: [
      { id: uid(), title: 'Set up gym membership', notes: '', area: 'health', due: s, estimate: 30, steps: [
        { id: uid(), text: 'Shortlist 2 gyms near the flat', done: false },
        { id: uid(), text: 'Visit or book a trial', done: false },
        { id: uid(), text: 'Sign up', done: false },
      ], recur: 'none', priority: null, essential: false, done: false, doneAt: null, createdAt: s },
    ],
    goals: [],
    checkins: {},
    journal: [],
  };
}

// ---------- Validation / migration (used on load and on restore) ----------

function arr(v) { return Array.isArray(v) ? v : []; }
function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
function str(v, d = '') { return typeof v === 'string' ? v : d; }
function key(v, d = null) { return isKey(v) ? v : d; }
function num(v, d = 0) { const n = Number(v); return Number.isFinite(n) ? n : d; }

export function normalise(raw, today) {
  if (!raw || typeof raw !== 'object') throw new Error('Not a Project 25 backup.');
  if (typeof raw.schemaVersion !== 'number') throw new Error('Not a Project 25 backup (missing schemaVersion).');
  if (raw.schemaVersion > SCHEMA_VERSION) throw new Error('This backup is from a newer version of Project 25.');
  const base = defaultState(today);
  const st = obj(raw.settings);
  const settings = {
    ...base.settings,
    name: str(st.name).slice(0, 40),
    startDate: key(st.startDate, base.settings.startDate),
    targetDate: key(st.targetDate, base.settings.targetDate),
    targetLabel: str(st.targetLabel, base.settings.targetLabel) || base.settings.targetLabel,
    theme: ['system', 'light', 'dark'].includes(st.theme) ? st.theme : 'system',
    currency: str(st.currency, '£').slice(0, 3) || '£',
    lowEnergy: !!st.lowEnergy,
    lastBackup: key(st.lastBackup),
  };
  const known = DASHBOARD_CARDS.map(c => c.id);
  const order = arr(st.dashboardOrder).filter(id => known.includes(id));
  settings.dashboardOrder = [...new Set([...order, ...known])];
  settings.dashboardHidden = arr(st.dashboardHidden).filter(id => known.includes(id));

  const habits = arr(raw.habits).filter(h => h && h.id && h.name).map(h => ({
    id: String(h.id), name: str(h.name), kind: h.kind === 'weekly' ? 'weekly' : 'daily',
    target: Math.max(1, Math.min(7, Math.round(num(h.target, 1)))), isGym: !!h.isGym,
    archived: !!h.archived, createdAt: key(h.createdAt, settings.startDate),
  }));
  const habitLog = {};
  for (const [k, v] of Object.entries(obj(raw.habitLog))) if (isKey(k)) habitLog[k] = arr(v).map(String);

  const sobriety = arr(raw.sobriety).filter(t => t && t.id).map(t => ({
    id: String(t.id), name: str(t.name, 'Tracker'), start: key(t.start, settings.startDate),
    weeklySpend: Math.max(0, num(t.weeklySpend)), enabled: t.enabled !== false,
    setbacks: arr(t.setbacks).filter(s => s && isKey(s.date)).map(s => ({
      id: String(s.id || uid()), date: s.date, trigger: str(s.trigger), note: str(s.note),
    })),
  }));

  const tasks = arr(raw.tasks).filter(t => t && t.id && t.title).map(t => ({
    id: String(t.id), title: str(t.title), notes: str(t.notes), area: str(t.area),
    due: key(t.due), estimate: t.estimate ? Math.max(0, num(t.estimate)) : null,
    steps: arr(t.steps).filter(s => s && s.text).map(s => ({ id: String(s.id || uid()), text: str(s.text), done: !!s.done })),
    recur: ['none', 'daily', 'weekly', 'monthly'].includes(t.recur) ? t.recur : 'none',
    priority: key(t.priority), essential: !!t.essential, done: !!t.done, doneAt: key(t.doneAt),
    createdAt: key(t.createdAt, today),
  }));

  const goals = arr(raw.goals).filter(g => g && g.id && g.title).map(g => ({
    id: String(g.id), title: str(g.title), area: str(g.area), notes: str(g.notes),
    milestone: MILESTONE_IDS.includes(g.milestone) ? g.milestone : null,
    done: !!g.done, doneAt: key(g.doneAt), createdAt: key(g.createdAt, today),
    steps: arr(g.steps).filter(s => s && s.text).map(s => ({ id: String(s.id || uid()), text: str(s.text), done: !!s.done })),
  }));

  const checkins = {};
  for (const [k, v] of Object.entries(obj(raw.checkins))) if (isKey(k)) checkins[k] = obj(v);

  const journal = arr(raw.journal).filter(j => j && j.id && typeof j.text === 'string').map(j => ({
    id: String(j.id), date: key(j.date, today), kind: j.kind === 'gratitude' ? 'gratitude' : 'journal',
    text: j.text, createdAt: str(j.createdAt), updatedAt: str(j.updatedAt),
  }));

  return { schemaVersion: SCHEMA_VERSION, onboarded: raw.onboarded !== false, settings, habits, habitLog, sobriety, tasks, goals, checkins, journal };
}

// ---------- Countdown & milestones ----------

export function countdown(settings, today) {
  const { startDate, targetDate } = settings;
  const daysLeft = diffDays(today, targetDate);
  const span = Math.max(1, diffDays(startDate, targetDate));
  const elapsed = diffDays(startDate, today);
  return {
    daysLeft,
    dayNumber: elapsed + 1, // start date is Day 1
    started: elapsed >= 0,
    passed: daysLeft < 0,
    weeksLeft: Math.floor(Math.max(0, daysLeft) / 7),
    progress: Math.min(1, Math.max(0, elapsed / span)),
  };
}

export const MILESTONE_IDS = ['d7', 'd30', 'd60', 'd90', 'm6', 'target'];

export function milestones(settings, today) {
  const s = settings.startDate;
  const list = [
    { id: 'd7', name: 'First 7 days', date: addDays(s, 7) },
    { id: 'd30', name: 'First 30 days', date: addDays(s, 30) },
    { id: 'd60', name: 'First 60 days', date: addDays(s, 60) },
    { id: 'd90', name: 'First 90 days', date: addDays(s, 90) },
    { id: 'm6', name: 'Six months', date: addMonths(s, 6) },
    { id: 'target', name: settings.targetLabel, date: settings.targetDate },
  ];
  return list.map(m => ({ ...m, daysAway: diffDays(today, m.date), reached: diffDays(m.date, today) >= 0 }));
}

// ---------- Sobriety ----------
// Counting rule: a day counts as sober once it is complete with no setback logged.
// Today is still in progress, so it is not counted yet. A setback resets the
// current streak but never removes earlier sober days from the totals.

export function sobrietyStats(t, today) {
  const elapsed = diffDays(t.start, today);
  if (elapsed < 0) return { notStarted: true, current: 0, longest: 0, soberDays: 0, setbackCount: 0, saved: 0, lastSetback: null, trackedDays: 0 };
  const days = [...new Set(t.setbacks.map(s => s.date))]
    .filter(d => diffDays(t.start, d) >= 0 && diffDays(d, today) >= 0).sort();
  const pastSetbacks = days.filter(d => d !== today).length;
  const soberDays = elapsed - pastSetbacks;
  const last = days[days.length - 1] || null;
  const current = last ? Math.max(0, diffDays(last, today) - 1) : elapsed;
  let longest = 0;
  let prev = null;
  for (const d of days) {
    const run = prev ? diffDays(prev, d) - 1 : diffDays(t.start, d);
    longest = Math.max(longest, run);
    prev = d;
  }
  longest = Math.max(longest, current);
  return {
    notStarted: false, current, longest, soberDays, trackedDays: elapsed,
    setbackCount: days.length, lastSetback: last,
    saved: Math.round(soberDays * (t.weeklySpend / 7) * 100) / 100,
  };
}

// ---------- Habits ----------

export function activeHabits(state) { return state.habits.filter(h => !h.archived); }

export function isDone(state, habitId, day) { return (state.habitLog[day] || []).includes(habitId); }

export function weekCount(state, habitId, today) {
  return range(startOfWeek(today), today).filter(d => isDone(state, habitId, d)).length;
}

export function dailyProgress(state, day) {
  const daily = activeHabits(state).filter(h => h.kind === 'daily' && diffDays(h.createdAt, day) >= 0);
  const done = daily.filter(h => isDone(state, h.id, day)).length;
  return { done, total: daily.length };
}

export function gymHabit(state) { return activeHabits(state).find(h => h.isGym) || null; }

// Current run of consecutive completed days for a daily habit. Today counts if done,
// but an unticked today does not break the streak yet.
export function habitStreak(state, habitId, today) {
  let n = 0;
  let d = isDone(state, habitId, today) ? today : addDays(today, -1);
  while (isDone(state, habitId, d)) { n++; d = addDays(d, -1); }
  return n;
}

// Mon..Sun of the current week: share of daily commitments completed each day.
export function weekOverview(state, today) {
  const start = startOfWeek(today);
  const gym = gymHabit(state);
  return range(start, addDays(start, 6)).map(d => {
    const future = diffDays(today, d) > 0;
    const p = dailyProgress(state, d);
    return {
      date: d, future,
      ratio: p.total ? p.done / p.total : 0,
      done: p.done, total: p.total,
      gym: gym ? isDone(state, gym.id, d) : false,
      checkin: !!(state.checkins[d] && (state.checkins[d].morning || state.checkins[d].evening)),
    };
  });
}

// ---------- Tasks ----------

export function nextDue(due, recur) {
  if (recur === 'daily') return addDays(due, 1);
  if (recur === 'weekly') return addDays(due, 7);
  if (recur === 'monthly') return addMonths(due, 1);
  return null;
}

// Completing a recurring task rolls it forward instead of closing it.
export function completeTask(task, today) {
  if (task.recur !== 'none') {
    let next = nextDue(task.due || today, task.recur);
    while (diffDays(today, next) <= 0) next = nextDue(next, task.recur); // skip missed cycles
    return { ...task, due: next, priority: null, doneAt: today, steps: task.steps.map(s => ({ ...s, done: false })) };
  }
  return { ...task, done: true, doneAt: today, priority: null };
}

export function priorities(state, today) {
  return state.tasks.filter(t => !t.done && t.priority === today).slice(0, MAX_PRIORITIES);
}

export function canAddPriority(state, today) { return priorities(state, today).length < MAX_PRIORITIES; }

export function isOverdue(task, today) { return !task.done && task.due && diffDays(task.due, today) > 0; }

export function taskGroups(state, today) {
  const open = state.tasks.filter(t => !t.done);
  const byDue = (a, b) => (a.due || '').localeCompare(b.due || '') || a.createdAt.localeCompare(b.createdAt);
  return {
    priorities: priorities(state, today),
    carried: open.filter(t => isOverdue(t, today) && t.priority !== today).sort(byDue),
    today: open.filter(t => t.due === today && t.priority !== today),
    upcoming: open.filter(t => t.due && diffDays(today, t.due) > 0).sort(byDue),
    inbox: open.filter(t => !t.due && t.priority !== today).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    doneToday: state.tasks.filter(t => t.doneAt === today),
  };
}

// Low-energy mode: only priorities and tasks marked essential that are due by today.
export function essentialTasks(state, today) {
  return state.tasks.filter(t => !t.done && t.priority !== today && t.essential && (!t.due || diffDays(t.due, today) >= 0));
}

// ---------- Mood ----------

export const MOODS = ['Awful', 'Low', 'Okay', 'Good', 'Great'];

export function currentMood(state, today) {
  const c = state.checkins[today] || {};
  if (c.mood) return c.mood;
  if (c.evening && c.evening.day) return c.evening.day;
  if (c.morning && c.morning.mood) return c.morning.mood;
  return null;
}
