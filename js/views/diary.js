// Diary: a simple calendar planner (appointments and plans) shown first on Today.
// Stored on this device only, like everything else. Not shared with the coach.
import { esc, icon, toast, openSheet, closeSheet } from '../ui.js';
import { addDays, startOfWeek, formatLong, formatShort, dayInitial, diffDays, relativeLabel } from '../dates.js';
import * as L from '../logic.js';

let selDay = null; // selected day in the week strip; null = today
let lastToday = null;

const timeLabel = e => (e.time ? `${e.time}${e.end ? `–${e.end}` : ''}` : 'All day');

export function eventsOn(s, day) {
  return s.events.filter(e => e.date === day).sort((a, b) => (a.time || '').localeCompare(b.time || '') || a.title.localeCompare(b.title));
}

export function card(c) {
  if (lastToday !== c.today) { selDay = null; lastToday = c.today; }
  const day = selDay || c.today;
  const week = startOfWeek(day);
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const has = new Set(c.s.events.map(e => e.date));
  const evs = eventsOn(c.s, day);
  const due = c.s.tasks.filter(t => !t.done && t.due === day);
  const rel = relativeLabel(day, c.today);
  const heading = ['Today', 'Tomorrow', 'Yesterday'].includes(rel) ? `${rel}, ${formatShort(day)}` : formatLong(day);
  return `<section class="card diary" data-card="diary">
    <div class="card-head"><h3>Diary</h3>
      <button class="btn soft small" data-act="diaryNew" data-day="${day}">${icon('plus')} Add</button></div>
    <div class="week-strip">
      <button class="icon-btn small" data-act="diaryDay" data-day="${addDays(day, -7)}" aria-label="Previous week">${icon('back')}</button>
      ${days.map(d => `<button class="wk-day ${d === day ? 'sel' : ''} ${d === c.today ? 'is-today' : ''} ${diffDays(c.today, d) < 0 ? 'past' : ''}" data-act="diaryDay" data-day="${d}" aria-pressed="${d === day}" aria-label="${formatLong(d)}">
        <span class="wk-dow">${dayInitial(d)}</span><span class="wk-num">${Number(d.slice(8))}</span><i class="wk-dot ${has.has(d) ? 'on' : ''}"></i></button>`).join('')}
      <button class="icon-btn small" data-act="diaryDay" data-day="${addDays(day, 7)}" aria-label="Next week">${icon('chev')}</button>
    </div>
    <div class="diary-day"><b data-test="diary-heading">${esc(heading)}</b>
      ${day !== c.today ? `<button class="link small" data-act="diaryDay" data-day="${c.today}">Back to today</button>` : ''}</div>
    ${evs.length || due.length ? `<ul class="list">
      ${evs.map(e => `<li class="row"><button class="row-main" data-act="diaryEdit" data-id="${e.id}">
        <span class="row-title">${esc(e.title)}</span><span class="row-meta">${esc(timeLabel(e))}${e.notes ? ` · ${esc(e.notes.split('\n')[0].slice(0, 60))}` : ''}</span></button></li>`).join('')}
      ${due.map(t => `<li class="row"><a class="row-main" href="#/tasks"><span class="row-title">${esc(t.title)}</span><span class="row-meta">Task due</span></a></li>`).join('')}
    </ul>` : '<p class="empty">Nothing planned. Tap Add to put something in.</p>'}
  </section>`;
}

function eventSheet(c, e, day) {
  openSheet(e ? 'Edit plan' : 'Add to diary', `<form data-form="diarySave" data-id="${e ? e.id : ''}" class="stack">
    <label class="field"><span>What</span><input name="title" required maxlength="120" value="${esc(e ? e.title : '')}" placeholder="e.g. Dentist, dinner with Sam" autocomplete="off"></label>
    <label class="field"><span>Day</span><input type="date" name="date" value="${e ? e.date : day}" required></label>
    <div class="field two">
      <label><span>Time (optional)</span><input type="time" name="time" value="${e ? e.time : ''}"></label>
      <label><span>Ends (optional)</span><input type="time" name="end" value="${e ? e.end : ''}"></label>
    </div>
    <label class="field"><span>Notes (optional)</span><textarea name="notes" rows="2" placeholder="Where, what to bring">${esc(e ? e.notes : '')}</textarea></label>
    <button class="btn primary">Save</button>
    ${e ? `<button type="button" class="btn ghost danger-text" data-act="diaryDelete" data-id="${e.id}">${icon('trash')} Delete</button>` : ''}
  </form>`);
}

export const actions = {
  diaryDay(el, ev, c) { selDay = el.dataset.day === c.today ? null : el.dataset.day; c.render(); },
  diaryNew(el, ev, c) { eventSheet(c, null, el.dataset.day || c.today); },
  diaryEdit(el, ev, c) { const e = c.s.events.find(x => x.id === el.dataset.id); if (e) eventSheet(c, e); },
  diaryDelete(el, ev, c) {
    const e = c.s.events.find(x => x.id === el.dataset.id);
    if (!e) return;
    closeSheet();
    c.update(s => { s.events = s.events.filter(x => x.id !== e.id); });
    toast('Deleted', () => c.update(s => { s.events.push(e); }));
  },
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const forms = {
  diarySave(data, f, c) {
    const title = (data.title || '').trim();
    if (!title) { toast('Add what it is first.'); return; }
    const date = /^\d{4}-\d{2}-\d{2}$/.test(data.date) ? data.date : c.today;
    const time = TIME.test(data.time) ? data.time : '';
    const end = time && TIME.test(data.end) && data.end > time ? data.end : '';
    const fields = { title: title.slice(0, 120), date, time, end, notes: (data.notes || '').trim() };
    selDay = date === c.today ? null : date;
    closeSheet();
    c.update(s => {
      const x = f.dataset.id && s.events.find(e => e.id === f.dataset.id);
      if (x) Object.assign(x, fields, { updatedAt: new Date().toISOString() });
      else s.events.push({ id: L.uid(), ...fields, createdAt: new Date().toISOString(), updatedAt: '' });
    });
    toast('Saved');
  },
};
