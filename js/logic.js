// Pure business logic. No DOM, no storage: everything here is unit-tested in Node.
import { diffDays, addDays, addMonths, startOfWeek, range, isKey } from './dates.js';

// No personal dates are hard-coded: the owner sets them during onboarding.

export const SCHEMA_VERSION = 2;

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
  { id: 'diary', name: 'Diary (plans and appointments)' },
  { id: 'countdown', name: 'Birthday countdown' },
  { id: 'priorities', name: "Today's priorities" },
  { id: 'checkin', name: 'Check-ins' },
  { id: 'sobriety', name: 'Sobriety streaks' },
  { id: 'achievements', name: 'Recent achievements' },
  { id: 'habits', name: 'Daily commitments' },
  { id: 'gym', name: 'Gym this week' },
  { id: 'mood', name: 'Mood' },
  { id: 'upcoming', name: 'Upcoming tasks' },
  { id: 'journal', name: 'Quick journal' },
  { id: 'week', name: 'Weekly overview' },
  { id: 'coach', name: 'Ask 25 coach' },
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
      gymTarget: 3,
    },
    habits: [
      { id: 'h-water', name: 'Drink 2L of water', kind: 'daily', target: 1, archived: false, createdAt: s },
      { id: 'h-bed', name: 'In bed by 23:30', kind: 'daily', target: 1, archived: false, createdAt: s },
    ],
    habitLog: {},
    sobriety: [
      tracker('alcohol', 'Alcohol', s),
      tracker('drugs', 'Recreational drugs', s),
      tracker('cannabis', 'Cannabis', s, { mode: 'track' }),
    ],
    substanceLog: [],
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
    events: [],
    moodLog: [],
    workouts: [],
    restDays: [],
    routines: [],
    bodyweight: [],
    celebrated: [],
  };
}

// mode 'abstain' = aiming to stop completely; 'track' = tracking and reducing, no abstinence required.
export function tracker(id, name, start, extra = {}) {
  return { id, name, start, weeklySpend: 0, enabled: true, mode: 'abstain', weeklyLimit: null, reasons: '', ...extra };
}

export const JOURNAL_KINDS = [
  ['journal', 'Journal'], ['gratitude', 'Gratitude'], ['positive', 'Positive'], ['difficult', 'Difficult'], ['trigger', 'Trigger'],
];

// ---------- Validation / migration (used on load and on restore) ----------

function arr(v) { return Array.isArray(v) ? v : []; }
function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
function str(v, d = '') { return typeof v === 'string' ? v : d; }
function key(v, d = null) { return isKey(v) ? v : d; }
function num(v, d = 0) { const n = Number(v); return Number.isFinite(n) ? n : d; }
function scale(v) { const n = Math.round(Number(v)); return n >= 1 && n <= 5 ? n : null; }
function iso(v, date) { return typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : `${date}T12:00:00.000Z`; }
function steps(v) { return arr(v).filter(s => s && s.text).map(s => ({ id: String(s.id || uid()), text: str(s.text), done: !!s.done })); }

// v1 -> v2: setbacks move into substanceLog, the gym habit becomes workouts,
// single daily mood becomes a timestamped moodLog entry. Nothing is dropped.
export function migrate(raw) {
  const r = JSON.parse(JSON.stringify(raw));
  if (r.schemaVersion === 1) {
    r.substanceLog = [];
    for (const t of arr(r.sobriety)) {
      for (const sb of arr(t.setbacks)) {
        if (isKey(sb.date)) r.substanceLog.push({ id: String(sb.id || uid()), trackerId: String(t.id), kind: 'use', date: sb.date, at: `${sb.date}T20:00:00.000Z`, trigger: str(sb.trigger), note: str(sb.note) });
      }
      delete t.setbacks;
    }
    const gym = arr(r.habits).find(h => h && h.isGym);
    r.workouts = [];
    r.settings = obj(r.settings);
    if (gym) {
      r.settings.gymTarget = gym.target;
      for (const [d, ids] of Object.entries(obj(r.habitLog))) {
        if (arr(ids).includes(gym.id)) r.workouts.push({ id: uid(), date: d, at: `${d}T18:00:00.000Z`, exercises: [], note: '', minutes: null, routineId: null });
        r.habitLog[d] = arr(ids).filter(x => x !== gym.id);
        if (!r.habitLog[d].length) delete r.habitLog[d];
      }
      r.habits = arr(r.habits).filter(h => h !== gym);
    }
    r.moodLog = [];
    for (const [d, c] of Object.entries(obj(r.checkins))) {
      if (c && c.mood) { r.moodLog.push({ id: uid(), date: d, at: `${d}T12:00:00.000Z`, mood: c.mood, tags: [], note: '' }); delete c.mood; }
      if (c && c.evening && c.evening.achieved && !c.evening.wentWell) { c.evening.wentWell = c.evening.achieved; delete c.evening.achieved; }
    }
    const order = arr(r.settings.dashboardOrder);
    const i = order.indexOf('sobriety');
    if (i >= 0 && !order.includes('achievements')) order.splice(i + 1, 0, 'achievements');
    r.schemaVersion = 2;
  }
  return r;
}

export function normalise(input, today) {
  if (!input || typeof input !== 'object') throw new Error('Not a Project 25 backup.');
  if (typeof input.schemaVersion !== 'number') throw new Error('Not a Project 25 backup (missing schemaVersion).');
  if (input.schemaVersion > SCHEMA_VERSION) throw new Error('This backup is from a newer version of Project 25.');
  const raw = migrate(input);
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
    gymTarget: Math.max(1, Math.min(7, Math.round(num(st.gymTarget, 3)))),
  };
  const known = DASHBOARD_CARDS.map(c => c.id);
  const order = arr(st.dashboardOrder).filter(id => known.includes(id));
  // v3.1: the diary is the front page, so older saved layouts get it at the top once.
  if (order.length && !order.includes('diary')) order.unshift('diary');
  settings.dashboardOrder = [...new Set([...order, ...known])];
  settings.dashboardHidden = arr(st.dashboardHidden).filter(id => known.includes(id));

  const habits = arr(raw.habits).filter(h => h && h.id && h.name).map(h => ({
    id: String(h.id), name: str(h.name), kind: h.kind === 'weekly' ? 'weekly' : 'daily',
    target: Math.max(1, Math.min(7, Math.round(num(h.target, 1)))),
    archived: !!h.archived, createdAt: key(h.createdAt, settings.startDate),
  }));
  const habitLog = {};
  for (const [k, v] of Object.entries(obj(raw.habitLog))) if (isKey(k) && arr(v).length) habitLog[k] = arr(v).map(String);

  const sobriety = arr(raw.sobriety).filter(t => t && t.id).map(t => tracker(String(t.id), str(t.name, 'Tracker'), key(t.start, settings.startDate), {
    weeklySpend: Math.max(0, num(t.weeklySpend)), enabled: t.enabled !== false,
    mode: t.mode === 'track' ? 'track' : 'abstain',
    weeklyLimit: t.weeklyLimit == null || t.weeklyLimit === '' ? null : Math.max(0, Math.min(7, Math.round(num(t.weeklyLimit)))),
    reasons: str(t.reasons).slice(0, 2000),
  }));
  const trackerIds = new Set(sobriety.map(t => t.id));
  const substanceLog = arr(raw.substanceLog).filter(e => e && isKey(e.date) && trackerIds.has(String(e.trackerId)) && ['use', 'craving', 'clear'].includes(e.kind)).map(e => ({
    id: String(e.id || uid()), trackerId: String(e.trackerId), kind: e.kind, date: e.date, at: iso(e.at, e.date),
    intensity: scale(e.intensity), amount: str(e.amount).slice(0, 80), trigger: str(e.trigger).slice(0, 200), note: str(e.note),
    resisted: e.kind === 'craving' ? e.resisted !== false : undefined,
  })).map(e => { if (e.resisted === undefined) delete e.resisted; return e; });

  const tasks = arr(raw.tasks).filter(t => t && t.id && t.title).map(t => ({
    id: String(t.id), title: str(t.title), notes: str(t.notes), area: str(t.area),
    due: key(t.due), estimate: t.estimate ? Math.max(0, num(t.estimate)) : null,
    steps: steps(t.steps),
    recur: ['none', 'daily', 'weekly', 'monthly'].includes(t.recur) ? t.recur : 'none',
    priority: key(t.priority), essential: !!t.essential, done: !!t.done, doneAt: key(t.doneAt),
    createdAt: key(t.createdAt, today),
  }));

  const goals = arr(raw.goals).filter(g => g && g.id && g.title).map(g => ({
    id: String(g.id), title: str(g.title), area: str(g.area), notes: str(g.notes),
    milestone: MILESTONE_IDS.includes(g.milestone) ? g.milestone : null,
    done: !!g.done, doneAt: key(g.doneAt), createdAt: key(g.createdAt, today),
    steps: steps(g.steps),
  }));

  const checkins = {};
  for (const [k, v] of Object.entries(obj(raw.checkins))) if (isKey(k) && Object.keys(obj(v)).length) checkins[k] = obj(v);

  const kinds = JOURNAL_KINDS.map(k => k[0]);
  const journal = arr(raw.journal).filter(j => j && j.id && typeof j.text === 'string').map(j => ({
    id: String(j.id), date: key(j.date, today), kind: kinds.includes(j.kind) ? j.kind : 'journal',
    text: j.text, createdAt: str(j.createdAt), updatedAt: str(j.updatedAt),
  }));

  const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
  const events = arr(raw.events).filter(e => e && e.id && isKey(e.date) && str(e.title).trim()).map(e => {
    const time = TIME.test(e.time) ? e.time : '';
    return { id: String(e.id), title: str(e.title).slice(0, 120), date: e.date, time, end: time && TIME.test(e.end) && e.end > time ? e.end : '',
      notes: str(e.notes), createdAt: str(e.createdAt), updatedAt: str(e.updatedAt) };
  });

  const moodLog = arr(raw.moodLog).filter(m => m && isKey(m.date) && scale(m.mood)).map(m => ({
    id: String(m.id || uid()), date: m.date, at: iso(m.at, m.date), mood: scale(m.mood),
    energy: scale(m.energy), stress: scale(m.stress), motivation: scale(m.motivation),
    tags: arr(m.tags).filter(t => typeof t === 'string').slice(0, 10), note: str(m.note),
  })).sort((a, b) => a.at.localeCompare(b.at));

  const exercises = v => arr(v).filter(x => x && x.name).map(x => ({
    id: String(x.id || uid()), name: str(x.name).slice(0, 60),
    sets: arr(x.sets).map(s => ({ reps: Math.max(0, Math.round(num(s && s.reps))), weight: Math.max(0, num(s && s.weight)) })),
  }));
  const workouts = arr(raw.workouts).filter(w => w && isKey(w.date)).map(w => ({
    id: String(w.id || uid()), date: w.date, at: iso(w.at, w.date), exercises: exercises(w.exercises),
    note: str(w.note), minutes: w.minutes ? Math.max(0, num(w.minutes)) : null, routineId: w.routineId ? String(w.routineId) : null,
  })).sort((a, b) => a.at.localeCompare(b.at));
  const routines = arr(raw.routines).filter(r => r && r.id && r.name).map(r => ({
    id: String(r.id), name: str(r.name).slice(0, 60),
    exercises: arr(r.exercises).filter(x => x && x.name).map(x => ({ name: str(x.name).slice(0, 60), sets: Math.max(1, Math.round(num(x.sets, 3))), reps: Math.max(0, Math.round(num(x.reps, 10))), weight: Math.max(0, num(x.weight)) })),
  }));
  const bodyweight = arr(raw.bodyweight).filter(b => b && isKey(b.date) && num(b.kg) > 0).map(b => ({ id: String(b.id || uid()), date: b.date, kg: num(b.kg) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const restDays = [...new Set(arr(raw.restDays).filter(isKey))].sort();
  const celebrated = [...new Set(arr(raw.celebrated).filter(x => typeof x === 'string'))];

  return { schemaVersion: SCHEMA_VERSION, onboarded: raw.onboarded !== false, settings, habits, habitLog, sobriety, substanceLog, tasks, goals, checkins, journal, events, moodLog, workouts, restDays, routines, bodyweight, celebrated };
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
  const gymDays = new Set(state.workouts.map(w => w.date));
  return range(start, addDays(start, 6)).map(d => {
    const future = diffDays(today, d) > 0;
    const p = dailyProgress(state, d);
    return {
      date: d, future,
      ratio: p.total ? p.done / p.total : 0,
      done: p.done, total: p.total,
      gym: gymDays.has(d),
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

// Latest mood logged today (quick check-in or a check-in form), else null.
export function currentMood(state, today) {
  const todays = state.moodLog.filter(m => m.date === today);
  if (todays.length) return todays[todays.length - 1].mood;
  const c = state.checkins[today] || {};
  if (c.evening && c.evening.day) return c.evening.day;
  if (c.morning && c.morning.mood) return c.morning.mood;
  return null;
}
