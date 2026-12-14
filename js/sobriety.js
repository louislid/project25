// Sobriety maths. Pure functions, unit tested.
// Rule: a day counts as use-free once it is over with no 'use' logged. Today is in
// progress, so it never counts until tomorrow. A use day resets the current streak
// but never removes earlier use-free days, longest streak or earned milestones.
import { diffDays, addDays, startOfWeek, range } from './dates.js';

export const SOBER_MILESTONES = [7, 14, 30, 60, 90, 180, 365];

export function useDates(state, trackerId) {
  return [...new Set(state.substanceLog.filter(e => e.trackerId === trackerId && e.kind === 'use').map(e => e.date))].sort();
}

export function stats(t, uses, today) {
  const elapsed = diffDays(t.start, today);
  const empty = { notStarted: true, current: 0, longest: 0, soberDays: 0, useDays: 0, saved: 0, lastUse: null, trackedDays: 0, runs: [], earned: [], next: SOBER_MILESTONES[0] };
  if (elapsed < 0) return empty;
  const days = uses.filter(d => diffDays(t.start, d) >= 0 && diffDays(d, today) >= 0);
  const pastUses = days.filter(d => d !== today).length;
  const soberDays = elapsed - pastUses;
  const last = days[days.length - 1] || null;
  const current = last ? Math.max(0, diffDays(last, today) - 1) : elapsed;
  // Completed use-free runs, each with its first day, so milestone dates can be worked out.
  const runs = [];
  let runStart = t.start;
  for (const d of days) {
    const len = diffDays(runStart, d);
    if (len > 0) runs.push({ start: runStart, length: len });
    runStart = addDays(d, 1);
  }
  if (current > 0) runs.push({ start: runStart, length: current, ongoing: true });
  const longest = runs.reduce((m, r) => Math.max(m, r.length), 0);
  const earned = SOBER_MILESTONES.filter(m => longest >= m);
  return {
    notStarted: false, current, longest, soberDays, useDays: days.length, trackedDays: elapsed, lastUse: last, runs,
    earned, next: SOBER_MILESTONES.find(m => m > current) || null,
    saved: Math.round(soberDays * (t.weeklySpend / 7) * 100) / 100,
  };
}

export function trackerStats(state, t, today) { return stats(t, useDates(state, t.id), today); }

// For 'track' mode: use days in the current Monday-Sunday week.
export function weekUseDays(state, trackerId, today) {
  const from = startOfWeek(today);
  return useDates(state, trackerId).filter(d => diffDays(from, d) >= 0 && diffDays(d, today) >= 0).length;
}

// Dates each milestone was first reached (first run long enough), for achievements.
export function milestoneDates(st) {
  const out = [];
  for (const m of st.earned) {
    const run = st.runs.find(r => r.length >= m);
    if (run) out.push({ days: m, date: addDays(run.start, m) });
  }
  return out;
}

// Calendar status for one day: 'use' | 'clear' | 'today' | 'future' | 'before'
export function dayStatus(t, usesSet, cravingSet, d, today) {
  if (diffDays(t.start, d) < 0) return 'before';
  if (diffDays(today, d) > 0) return 'future';
  if (usesSet.has(d)) return 'use';
  if (d === today) return 'today';
  return 'clear';
}

export function eventsFor(state, trackerId) {
  return state.substanceLog.filter(e => e.trackerId === trackerId).sort((a, b) => b.at.localeCompare(a.at));
}

export function todayEvents(state, today) {
  return state.substanceLog.filter(e => e.date === today);
}

export function cravingStats(state, trackerId, today, days = 30) {
  const from = addDays(today, -days + 1);
  const list = state.substanceLog.filter(e => e.trackerId === trackerId && e.kind === 'craving' && diffDays(from, e.date) >= 0);
  const triggers = {};
  for (const e of state.substanceLog.filter(x => x.trackerId === trackerId && x.trigger && diffDays(from, x.date) >= 0)) {
    const k = e.trigger.trim().toLowerCase();
    triggers[k] = (triggers[k] || 0) + 1;
  }
  return {
    cravings: list.length, resisted: list.filter(e => e.resisted).length,
    topTriggers: Object.entries(triggers).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => ({ trigger: k, count: n })),
  };
}

export { range };
