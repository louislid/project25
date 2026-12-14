// Gym section (Track › Gym). Consistency first: one tap logs a session; detail is optional.
import { esc, icon, toast, openSheet, closeSheet, plural, bars, sparkline } from '../ui.js';
import { formatShortYear, formatShort, isKey, diffDays, addDays, startOfWeek, dayInitial } from '../dates.js';
import * as L from '../logic.js';
import * as F from '../fitness.js';

// Workout being edited lives here until saved, so typing never triggers re-renders.
let draft = null;

export function weekStrip(c) {
  const start = startOfWeek(c.today);
  return `<div class="week-dots gym-week">${Array.from({ length: 7 }, (_, i) => {
    const d = addDays(start, i);
    const gym = F.workoutOn(c.s, d).length > 0;
    const rest = F.isRestDay(c.s, d);
    return `<span class="wd ${gym ? 'on' : ''} ${rest && !gym ? 'rest' : ''} ${d === c.today ? 'today' : ''}" title="${d}">${dayInitial(d)}</span>`;
  }).join('')}</div>`;
}

export function logButtons(c) {
  const today = F.workoutOn(c.s, c.today);
  const rest = F.isRestDay(c.s, c.today);
  if (today.length) return `<div class="row-btns"><button class="btn soft small" data-act="editWorkout" data-id="${today[0].id}">${icon('edit')} ${today[0].exercises.length ? 'View session' : 'Add details'}</button>
    <button class="btn ghost small" data-act="logGym">Undo</button></div>`;
  return `<div class="row-btns"><button class="btn primary small" data-act="logGym">${icon('plus')} Log gym session</button>
    <button class="btn ghost small ${rest ? 'on' : ''}" data-act="toggleRest" aria-pressed="${rest}">${rest ? 'Rest day ✓' : 'Rest day'}</button></div>`;
}

export function render(c) {
  const target = c.s.settings.gymTarget;
  const n = F.weekSessions(c.s, c.today);
  const hist = F.weeklyHistory(c.s, c.today, 8);
  const streak = F.targetStreak(c.s, c.today);
  const recent = [...c.s.workouts].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
  const pbs = F.personalBests(c.s).slice(0, 6);
  const bw = F.bodyweightSummary(c.s, c.today);
  return `<section class="card" data-section="gym-week">
      <div class="card-head"><h3>This week</h3><button class="link small" data-act="editGymTarget">Target: ${target}/week</button></div>
      <p class="big-num" data-test="gym-week">${n}<span> of ${target}</span></p>
      ${weekStrip(c)}
      ${logButtons(c)}
    </section>
    <section class="card"><div class="card-head"><h3>Consistency</h3><span class="muted small" data-test="gym-month">${plural(F.monthSessions(c.s, c.today), 'session')} this month</span></div>
      ${bars(hist.map((w, i) => ({ label: i === hist.length - 1 ? 'Now' : formatShort(w.from).split(' ')[0], value: w.count, cls: w.count >= target ? 'hit' : '' })), Math.max(target, ...hist.map(w => w.count)))}
      <p class="tiny muted">${streak ? `${plural(streak, 'week')} in a row at target.` : 'Weeks at target will build up here.'} Bars show sessions per week.</p>
    </section>
    <section class="group"><div class="group-head"><h3>Recent sessions</h3><button class="link small" data-act="newWorkout">${icon('plus', 'tiny-ic')} Past session</button></div>
      ${recent.length ? `<ul class="list card flat">${recent.map(w => `<li class="row"><button class="row-main" data-act="editWorkout" data-id="${w.id}">
        <span class="row-title">${formatShortYear(w.date)}${w.routineId ? ` · ${esc(c.s.routines.find(r => r.id === w.routineId)?.name || '')}` : ''}</span>
        <span class="row-meta">${w.exercises.length ? `${plural(w.exercises.length, 'exercise')} · ${plural(w.exercises.reduce((t, x) => t + x.sets.length, 0), 'set')}` : 'Session logged'}${w.minutes ? ` · ${w.minutes} min` : ''}</span></button>${icon('chev', 'muted')}</li>`).join('')}</ul>`
        : '<p class="empty">No sessions yet. One tap above is all it takes.</p>'}
    </section>
    <section class="group"><div class="group-head"><h3>Routines</h3><button class="link small" data-act="editRoutine">${icon('plus', 'tiny-ic')} New</button></div>
      ${c.s.routines.length ? `<ul class="list card flat">${c.s.routines.map(r => `<li class="row">
        <button class="row-main" data-act="editRoutine" data-id="${r.id}"><span class="row-title">${esc(r.name)}</span><span class="row-meta">${r.exercises.map(x => esc(x.name)).join(', ') || 'No exercises'}</span></button>
        <button class="btn soft small" data-act="startRoutine" data-id="${r.id}">Start</button></li>`).join('')}</ul>`
        : '<p class="empty">Save a routine to start a session in one tap. Optional.</p>'}
    </section>
    <section class="group"><div class="group-head"><h3>Personal bests</h3></div>
      ${pbs.length ? `<ul class="list card flat">${pbs.map(p => `<li class="row"><span class="row-title grow">${esc(p.name)}</span><span class="small"><b>${p.weight}kg</b> × ${p.reps}</span><span class="tiny muted">${formatShort(p.date)}</span></li>`).join('')}</ul>`
        : '<p class="empty">Log sets with weights and your bests appear here.</p>'}
    </section>
    <section class="card"><div class="card-head"><h3>Bodyweight</h3><button class="link small" data-act="addBodyweight">${icon('plus', 'tiny-ic')} Add</button></div>
      ${bw ? `<p class="big-num small-num">${bw.latest.kg}<span> kg</span></p>
        <p class="tiny muted">${bw.change30 === 0 ? 'No change' : `${bw.change30 > 0 ? '+' : ''}${bw.change30} kg`} over 30 days · last ${formatShort(bw.latest.date)}</p>
        ${sparkline(bw.points.map(p => p.kg))}
        <button class="link tiny" data-act="bodyweightHistory">History</button>`
        : '<p class="empty">Optional. Add a weigh-in if it helps you.</p>'}
    </section>`;
}

// ---------- Workout editor ----------
function setRows(x, xi) {
  return x.sets.map((s, si) => `<div class="set-row">
    <span class="tiny muted">${si + 1}</span>
    <input type="number" inputmode="numeric" min="0" value="${s.reps || ''}" placeholder="reps" data-change="setField" data-x="${xi}" data-s="${si}" data-f="reps" aria-label="Reps">
    <span class="tiny muted">×</span>
    <input type="number" inputmode="decimal" min="0" step="0.5" value="${s.weight || ''}" placeholder="kg" data-change="setField" data-x="${xi}" data-s="${si}" data-f="weight" aria-label="Weight in kg">
    <button type="button" class="icon-btn small" data-act="removeSet" data-x="${xi}" data-s="${si}" aria-label="Remove set">${icon('x')}</button></div>`).join('');
}

function workoutBody(c) {
  const w = draft;
  return `<div class="stack" data-workout>
    <div class="field two">
      <label><span>Date</span><input type="date" value="${w.date}" max="${c.today}" data-change="workoutField" data-f="date"></label>
      <label><span>Minutes (optional)</span><input type="number" inputmode="numeric" min="0" value="${w.minutes || ''}" data-change="workoutField" data-f="minutes"></label>
    </div>
    ${w.exercises.map((x, xi) => `<div class="exercise">
      <div class="ex-head"><b>${esc(x.name)}</b><button type="button" class="icon-btn small" data-act="removeExercise" data-x="${xi}" aria-label="Remove ${esc(x.name)}">${icon('trash')}</button></div>
      ${setRows(x, xi)}
      <button type="button" class="link small" data-act="addSet" data-x="${xi}">${icon('plus', 'tiny-ic')} Add set</button></div>`).join('')}
    <div class="inline-add"><input id="new-ex" placeholder="Add exercise, e.g. Squat" list="ex-list" maxlength="60" enterkeyhint="done"><button type="button" class="btn soft small" data-act="addExercise">Add</button></div>
    <datalist id="ex-list">${F.exerciseNames(c.s).map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <label class="field"><span>Note (optional)</span><textarea rows="2" data-change="workoutField" data-f="note">${esc(w.note)}</textarea></label>
    <button type="button" class="btn primary" data-act="saveWorkout">Save session</button>
    <div class="row-btns">
      ${w.exercises.length ? '<button type="button" class="btn ghost small" data-act="saveAsRoutine">Save as routine</button>' : ''}
      ${w.existing ? `<button type="button" class="btn ghost small danger-text" data-act="deleteWorkout" data-id="${w.id}">${icon('trash')} Delete session</button>` : ''}
    </div></div>`;
}

function openWorkout(c, title) {
  openSheet(title, workoutBody(c));
  document.getElementById('new-ex')?.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); document.querySelector('[data-act="addExercise"]').click(); } });
}
// Read every visible input into the draft (change events may not have fired yet on iOS).
function sync() {
  if (!draft) return;
  document.querySelectorAll('.sheet [data-change="setField"], .sheet [data-change="workoutField"]').forEach(el => actions[el.dataset.change](el));
}
function redraw(c) {
  const body = document.querySelector('.sheet [data-workout]');
  if (body) body.outerHTML = workoutBody(c);
  document.getElementById('new-ex')?.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); document.querySelector('[data-act="addExercise"]').click(); } });
}

function newDraft(date, extra = {}) {
  return { id: L.uid(), date, at: new Date().toISOString(), exercises: [], note: '', minutes: null, routineId: null, existing: false, ...extra };
}

function cleanDraft() {
  const w = JSON.parse(JSON.stringify(draft));
  delete w.existing;
  w.exercises = w.exercises.map(x => ({ ...x, sets: x.sets.filter(s => s.reps || s.weight) }));
  return w;
}

export const actions = {
  logGym(el, e, c) {
    const today = F.workoutOn(c.s, c.today);
    if (today.length) {
      const w = today[today.length - 1];
      if (w.exercises.length) { toast('This session has details. Delete it from the session view.'); return; }
      c.update(s => { s.workouts = s.workouts.filter(x => x.id !== w.id); });
      toast('Session removed');
      return;
    }
    c.update(s => { s.workouts.push(newDraft(c.today)); delete s.workouts[s.workouts.length - 1].existing; s.restDays = s.restDays.filter(d => d !== c.today); });
    const n = F.weekSessions(c.s, c.today);
    const t = c.s.settings.gymTarget;
    toast(n === t ? `Session logged. Weekly target hit: ${n}/${t}.` : `Session logged. ${n}/${t} this week.`);
  },
  toggleRest(el, e, c) {
    c.update(s => { s.restDays = s.restDays.includes(c.today) ? s.restDays.filter(d => d !== c.today) : [...s.restDays, c.today]; });
    if (F.isRestDay(c.s, c.today)) toast('Rest day logged. Recovery is part of training.');
  },
  editGymTarget(el, e, c) {
    openSheet('Weekly gym target', `<form data-form="saveGymTarget" class="stack">
      <label class="field"><span>Sessions per week</span><input type="number" name="target" min="1" max="7" inputmode="numeric" value="${c.s.settings.gymTarget}" required></label>
      <button class="btn primary">Save</button></form>`);
  },
  newWorkout(el, e, c) { draft = newDraft(addDays(c.today, -1)); openWorkout(c, 'Log a past session'); },
  editWorkout(el, e, c) {
    const w = c.s.workouts.find(x => x.id === el.dataset.id);
    if (!w) return;
    draft = { ...JSON.parse(JSON.stringify(w)), existing: true };
    openWorkout(c, `Session · ${formatShortYear(w.date)}`);
  },
  startRoutine(el, e, c) {
    const r = c.s.routines.find(x => x.id === el.dataset.id);
    const existing = F.workoutOn(c.s, c.today)[0];
    draft = existing ? { ...JSON.parse(JSON.stringify(existing)), existing: true } : newDraft(c.today);
    draft.routineId = r.id;
    const have = new Set(draft.exercises.map(x => x.name.toLowerCase()));
    for (const x of r.exercises) if (!have.has(x.name.toLowerCase())) draft.exercises.push({ id: L.uid(), name: x.name, sets: Array.from({ length: x.sets }, () => ({ reps: x.reps, weight: x.weight })) });
    openWorkout(c, r.name);
  },
  workoutField(el) {
    const f = el.dataset.f;
    if (f === 'date') { if (isKey(el.value)) draft.date = el.value; }
    else if (f === 'minutes') draft.minutes = el.value ? Math.max(0, Number(el.value)) : null;
    else draft[f] = el.value;
  },
  setField(el) { draft.exercises[el.dataset.x].sets[el.dataset.s][el.dataset.f] = Math.max(0, Number(el.value) || 0); },
  addExercise(el, e, c) {
    sync();
    const input = document.getElementById('new-ex');
    const name = input.value.trim();
    if (!name) return;
    // Pre-fill from the last time this exercise was done
    const last = [...c.s.workouts].reverse().flatMap(w => w.exercises).find(x => x.name.toLowerCase() === name.toLowerCase());
    draft.exercises.push({ id: L.uid(), name, sets: last ? last.sets.map(s => ({ ...s })) : [{ reps: 0, weight: 0 }] });
    redraw(c);
    document.getElementById('new-ex')?.focus();
  },
  removeExercise(el, e, c) { sync(); draft.exercises.splice(Number(el.dataset.x), 1); redraw(c); },
  addSet(el, e, c) {
    sync();
    const x = draft.exercises[el.dataset.x];
    x.sets.push({ ...(x.sets[x.sets.length - 1] || { reps: 0, weight: 0 }) });
    redraw(c);
  },
  removeSet(el, e, c) { sync(); draft.exercises[el.dataset.x].sets.splice(Number(el.dataset.s), 1); redraw(c); },
  saveWorkout(el, e, c) {
    sync();
    if (diffDays(draft.date, c.today) < 0) { toast('Date cannot be in the future.'); return; }
    const w = cleanDraft();
    const before = F.personalBests(c.s);
    c.update(s => {
      const i = s.workouts.findIndex(x => x.id === w.id);
      if (i >= 0) s.workouts[i] = w; else s.workouts.push(w);
      s.workouts.sort((a, b) => a.at.localeCompare(b.at));
      s.restDays = s.restDays.filter(d => d !== w.date);
    });
    closeSheet();
    const newPbs = F.personalBests(c.s).filter(p => p.previous && !before.some(b => b.name.toLowerCase() === p.name.toLowerCase() && b.weight === p.weight && b.reps === p.reps));
    toast(newPbs.length ? `Saved. New PB: ${newPbs[0].name} ${newPbs[0].weight}kg × ${newPbs[0].reps}` : 'Session saved');
    draft = null;
  },
  deleteWorkout(el, e, c) {
    const w = c.s.workouts.find(x => x.id === el.dataset.id);
    if (!w) return;
    closeSheet();
    c.update(s => { s.workouts = s.workouts.filter(x => x.id !== w.id); });
    toast('Session deleted', () => c.update(s => { s.workouts.push(w); s.workouts.sort((a, b) => a.at.localeCompare(b.at)); }));
  },
  saveAsRoutine(el, e, c) {
    sync();
    const w = cleanDraft();
    openSheet('Save as routine', `<form data-form="saveRoutineFromWorkout" class="stack">
      <label class="field"><span>Routine name</span><input name="name" required maxlength="60" placeholder="e.g. Push day"></label>
      <p class="tiny muted">${w.exercises.map(x => esc(x.name)).join(', ')}</p>
      <button class="btn primary">Save routine</button></form>`);
  },
  editRoutine(el, e, c) {
    const r = el.dataset.id ? c.s.routines.find(x => x.id === el.dataset.id) : null;
    const v = r || { name: '', exercises: [] };
    const lines = v.exercises.map(x => `${x.name}, ${x.sets}x${x.reps}${x.weight ? ` @ ${x.weight}` : ''}`).join('\n');
    openSheet(r ? 'Routine' : 'New routine', `<form data-form="saveRoutine" data-id="${r ? r.id : ''}" class="stack">
      <label class="field"><span>Name</span><input name="name" value="${esc(v.name)}" required maxlength="60" placeholder="e.g. Full body A"></label>
      <label class="field"><span>Exercises, one per line</span><textarea name="lines" rows="6" placeholder="Squat, 3x8 @ 60&#10;Bench press, 3x8 @ 50&#10;Plank">${esc(lines)}</textarea>
        <span class="tiny muted">Format: name, sets x reps @ kg. Only the name is required.</span></label>
      <button class="btn primary">Save</button>
      ${r ? `<button type="button" class="btn ghost danger-text" data-act="deleteRoutine" data-id="${r.id}">${icon('trash')} Delete routine</button>` : ''}
    </form>`);
  },
  deleteRoutine(el, e, c) {
    const r = c.s.routines.find(x => x.id === el.dataset.id);
    const idx = c.s.routines.indexOf(r);
    closeSheet();
    c.update(s => { s.routines = s.routines.filter(x => x.id !== r.id); });
    toast('Routine deleted', () => c.update(s => { s.routines.splice(idx, 0, r); }));
  },
  addBodyweight(el, e, c) {
    const last = c.s.bodyweight[c.s.bodyweight.length - 1];
    openSheet('Bodyweight', `<form data-form="saveBodyweight" class="stack">
      <label class="field"><span>Weight (kg)</span><input type="number" name="kg" inputmode="decimal" step="0.1" min="20" max="400" value="${last ? last.kg : ''}" required></label>
      <label class="field"><span>Date</span><input type="date" name="date" value="${c.today}" max="${c.today}" required></label>
      <button class="btn primary">Save</button></form>`);
  },
  bodyweightHistory(el, e, c) {
    openSheet('Bodyweight history', `<ul class="list">${[...c.s.bodyweight].reverse().map(b => `<li class="row"><span class="row-title grow">${formatShortYear(b.date)}</span><b>${b.kg} kg</b>
      <button class="icon-btn small" data-act="deleteBodyweight" data-id="${b.id}" aria-label="Delete">${icon('trash')}</button></li>`).join('')}</ul>`);
  },
  deleteBodyweight(el, e, c) {
    const b = c.s.bodyweight.find(x => x.id === el.dataset.id);
    closeSheet();
    c.update(s => { s.bodyweight = s.bodyweight.filter(x => x.id !== b.id); });
    toast('Entry deleted', () => c.update(s => { s.bodyweight.push(b); s.bodyweight.sort((x, y) => x.date.localeCompare(y.date)); }));
  },
};

export function parseRoutineLines(text) {
  return String(text || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const [name, rest = ''] = l.split(/,(.*)/s);
    const m = rest.match(/(\d+)\s*[x×]\s*(\d+)(?:\s*@\s*([\d.]+))?/i);
    return { name: name.trim().slice(0, 60), sets: m ? Number(m[1]) : 3, reps: m ? Number(m[2]) : 10, weight: m && m[3] ? Number(m[3]) : 0 };
  }).filter(x => x.name);
}

export const forms = {
  saveGymTarget(data, f, c) {
    const n = Math.max(1, Math.min(7, Math.round(Number(data.target) || 3)));
    c.update(s => { s.settings.gymTarget = n; });
    closeSheet();
    toast(`Target: ${n} a week`);
  },
  saveRoutineFromWorkout(data, f, c) {
    const w = cleanDraft();
    const name = (data.name || '').trim();
    if (!name) return;
    const routine = { id: L.uid(), name, exercises: w.exercises.map(x => ({ name: x.name, sets: Math.max(1, x.sets.length), reps: x.sets[0]?.reps || 10, weight: x.sets[0]?.weight || 0 })) };
    c.update(s => { s.routines.push(routine); });
    draft.routineId = routine.id;
    openWorkout(c, 'Session');
    toast('Routine saved');
  },
  saveRoutine(data, f, c) {
    const name = (data.name || '').trim();
    if (!name) return;
    const exercises = parseRoutineLines(data.lines);
    c.update(s => {
      if (f.dataset.id) Object.assign(s.routines.find(x => x.id === f.dataset.id), { name, exercises });
      else s.routines.push({ id: L.uid(), name, exercises });
    });
    closeSheet();
    toast('Routine saved');
  },
  saveBodyweight(data, f, c) {
    const kg = Math.round(Number(data.kg) * 10) / 10;
    if (!(kg > 0) || !isKey(data.date)) { toast('Enter a weight.'); return; }
    c.update(s => {
      s.bodyweight = s.bodyweight.filter(b => b.date !== data.date);
      s.bodyweight.push({ id: L.uid(), date: data.date, kg });
      s.bodyweight.sort((a, b) => a.date.localeCompare(b.date));
    });
    closeSheet();
    toast('Saved');
  },
};
