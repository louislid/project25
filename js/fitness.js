// Gym and body maths. Pure functions, unit tested.
import { diffDays, addDays, startOfWeek } from './dates.js';

export function gymDays(state) { return [...new Set(state.workouts.map(w => w.date))].sort(); }

export function sessionsBetween(state, from, to) {
  return gymDays(state).filter(d => diffDays(from, d) >= 0 && diffDays(d, to) >= 0).length;
}

export function weekSessions(state, today) { return sessionsBetween(state, startOfWeek(today), today); }

export function monthSessions(state, today) { return sessionsBetween(state, today.slice(0, 8) + '01', today); }

// Last n weeks (oldest first), counting distinct gym days per Monday-Sunday week.
export function weeklyHistory(state, today, n = 8) {
  const thisWeek = startOfWeek(today);
  return Array.from({ length: n }, (_, i) => {
    const from = addDays(thisWeek, -7 * (n - 1 - i));
    return { from, count: sessionsBetween(state, from, addDays(from, 6)) };
  });
}

// Consecutive weeks hitting the target. The current week counts once it's hit,
// and doesn't break the streak while still in progress.
export function targetStreak(state, today) {
  const target = state.settings.gymTarget;
  const weeks = weeklyHistory(state, today, 104);
  let n = 0;
  let i = weeks.length - 1;
  if (weeks[i].count >= target) n++;
  for (i -= 1; i >= 0 && weeks[i].count >= target; i--) n++;
  return n;
}

export function isRestDay(state, d) { return state.restDays.includes(d); }

export function workoutOn(state, d) { return state.workouts.filter(w => w.date === d); }

export function exerciseNames(state) {
  const names = new Map();
  for (const w of state.workouts) for (const x of w.exercises) names.set(x.name.trim().toLowerCase(), x.name.trim());
  for (const r of state.routines) for (const x of r.exercises) names.set(x.name.trim().toLowerCase(), x.name.trim());
  return [...names.values()].sort((a, b) => a.localeCompare(b));
}

// Personal bests per exercise: heaviest set (ties broken by reps), first date achieved.
export function personalBests(state) {
  const best = new Map();
  const ordered = [...state.workouts].sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at));
  for (const w of ordered) {
    for (const x of w.exercises) {
      const k = x.name.trim().toLowerCase();
      for (const s of x.sets) {
        if (!s.weight && !s.reps) continue;
        const cur = best.get(k);
        if (!cur || s.weight > cur.weight || (s.weight === cur.weight && s.reps > cur.reps)) {
          best.set(k, { name: x.name.trim(), weight: s.weight, reps: s.reps, date: w.date, previous: cur || null });
        }
      }
    }
  }
  return [...best.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export function bodyweightSummary(state, today) {
  const list = state.bodyweight;
  if (!list.length) return null;
  const latest = list[list.length - 1];
  const monthAgo = addDays(today, -30);
  const base = list.find(b => diffDays(monthAgo, b.date) >= 0) || list[0];
  return { latest, change30: Math.round((latest.kg - base.kg) * 10) / 10, points: list.slice(-20) };
}

export function volume(workout) {
  return workout.exercises.reduce((t, x) => t + x.sets.reduce((s, y) => s + y.reps * y.weight, 0), 0);
}
