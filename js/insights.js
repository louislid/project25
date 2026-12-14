// Derived views over the data: mood trends, achievements, and a unified timeline.
// The timeline is the read-only interface a future AI coach (Phase 3) will use,
// filtered by category so each one can be permission-gated. Nothing here sends data anywhere.
import { diffDays, addDays, range } from './dates.js';
import { trackerStats, milestoneDates } from './sobriety.js';
import { personalBests, weeklyHistory } from './fitness.js';

const avg = xs => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length * 10) / 10 : null);

// All mood-like readings for a day: quick check-ins plus morning/evening check-ins.
export function dayReadings(state, d) {
  const out = state.moodLog.filter(m => m.date === d).map(m => ({ mood: m.mood, energy: m.energy, stress: m.stress, motivation: m.motivation }));
  const c = state.checkins[d] || {};
  if (c.morning) out.push({ mood: c.morning.mood, energy: c.morning.energy, stress: c.morning.stress, motivation: c.morning.motivation, sleep: c.morning.sleep });
  if (c.evening) out.push({ mood: c.evening.day, energy: c.evening.energy, stress: c.evening.stress, motivation: c.evening.motivation });
  return out;
}

export function daySummary(state, d) {
  const r = dayReadings(state, d);
  const pick = k => avg(r.map(x => x[k]).filter(Boolean));
  return { date: d, mood: pick('mood'), energy: pick('energy'), stress: pick('stress'), motivation: pick('motivation'), sleep: pick('sleep'), count: r.length };
}

export function trend(state, today, days) {
  const list = range(addDays(today, -days + 1), today).map(d => daySummary(state, d));
  const col = k => avg(list.map(x => x[k]).filter(v => v != null));
  return {
    days: list, mood: col('mood'), energy: col('energy'), stress: col('stress'), motivation: col('motivation'), sleep: col('sleep'),
    logged: list.filter(x => x.count).length,
  };
}

// Achievements are derived from records, so they can never be lost by a later setback.
export function achievements(state, today, withinDays = 30) {
  const out = [];
  for (const t of state.sobriety.filter(x => x.enabled)) {
    const st = trackerStats(state, t, today);
    for (const m of milestoneDates(st)) {
      out.push({ date: m.date, kind: 'sobriety', key: `${t.id}:${m.days}`, text: `${m.days} days ${t.mode === 'track' ? `${t.name.toLowerCase()}-free in a row` : `free from ${t.name.toLowerCase()}`}` });
    }
  }
  for (const pb of personalBests(state)) if (pb.previous) out.push({ date: pb.date, kind: 'pb', text: `New PB: ${pb.name} ${pb.weight}kg × ${pb.reps}` });
  for (const g of state.goals) if (g.done && g.doneAt) out.push({ date: g.doneAt, kind: 'goal', text: `Goal achieved: ${g.title}` });
  const target = state.settings.gymTarget;
  for (const w of weeklyHistory(state, today, 8)) {
    if (w.count >= target) {
      const days = [...new Set(state.workouts.map(x => x.date))].filter(d => diffDays(w.from, d) >= 0 && diffDays(d, addDays(w.from, 6)) >= 0).sort();
      out.push({ date: days[target - 1], kind: 'gym', text: `Hit your gym target (${target}) for the week` });
    }
  }
  for (const c of state.substanceLog.filter(e => e.kind === 'craving' && e.resisted)) out.push({ date: c.date, kind: 'craving', text: 'Rode out a craving' });
  return out.filter(a => diffDays(a.date, today) >= 0 && diffDays(a.date, today) < withinDays)
    .sort((a, b) => b.date.localeCompare(a.date));
}

// Unified, timestamped records. categories: habits, mood, substances, gym, journal, goals
export function timeline(state, { from = '0000-01-01', to = '9999-12-31', categories = null } = {}) {
  const want = c => !categories || categories.includes(c);
  const inRange = d => diffDays(from, d) >= 0 && diffDays(d, to) >= 0;
  const out = [];
  if (want('mood')) {
    for (const m of state.moodLog) out.push({ category: 'mood', type: 'mood', date: m.date, at: m.at, data: m });
    for (const [d, c] of Object.entries(state.checkins)) for (const k of ['morning', 'evening']) if (c[k]) out.push({ category: 'mood', type: `checkin.${k}`, date: d, at: c[k].at || `${d}T12:00:00.000Z`, data: c[k] });
  }
  if (want('substances')) for (const e of state.substanceLog) out.push({ category: 'substances', type: `substance.${e.kind}`, date: e.date, at: e.at, data: e });
  if (want('gym')) {
    for (const w of state.workouts) out.push({ category: 'gym', type: 'workout', date: w.date, at: w.at, data: w });
    for (const b of state.bodyweight) out.push({ category: 'gym', type: 'bodyweight', date: b.date, at: `${b.date}T08:00:00.000Z`, data: b });
  }
  if (want('journal')) for (const j of state.journal) out.push({ category: 'journal', type: `journal.${j.kind}`, date: j.date, at: j.createdAt || `${j.date}T12:00:00.000Z`, data: j });
  if (want('habits')) for (const [d, ids] of Object.entries(state.habitLog)) out.push({ category: 'habits', type: 'habits', date: d, at: `${d}T23:59:00.000Z`, data: { done: ids } });
  if (want('goals')) for (const g of state.goals) if (g.doneAt) out.push({ category: 'goals', type: 'goal.done', date: g.doneAt, at: `${g.doneAt}T12:00:00.000Z`, data: g });
  return out.filter(r => inRange(r.date)).sort((a, b) => a.at.localeCompare(b.at));
}
