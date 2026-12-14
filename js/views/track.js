import { esc, icon, toast, openSheet, closeSheet, chips, plural } from '../ui.js';
import { diffDays, addDays, startOfWeek, dayInitial } from '../dates.js';
import * as L from '../logic.js';
import * as sobriety from './sobriety.js';
import * as gym from './gym.js';

function habits(c) {
  const list = L.activeHabits(c.s);
  const week = Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(c.today), i));
  const archived = c.s.habits.filter(h => h.archived);
  return `<ul class="list card flat">${list.map(h => {
    const on = L.isDone(c.s, h.id, c.today);
    const sub = h.kind === 'weekly' ? `${L.weekCount(c.s, h.id, c.today)} of ${h.target} this week`
      : (() => { const n = L.habitStreak(c.s, h.id, c.today); return n ? `${plural(n, 'day')} in a row` : 'Daily'; })();
    return `<li class="row habit">
      <button class="check ${on ? 'on' : ''}" data-act="toggleHabit" data-id="${h.id}" data-day="${c.today}" aria-pressed="${on}" aria-label="${esc(h.name)} today">${icon('check')}</button>
      <button class="row-main" data-act="editHabit" data-id="${h.id}"><span class="row-title">${esc(h.name)}</span><span class="row-meta">${sub}</span></button>
      <div class="week-dots">${week.map(d => {
        const future = diffDays(c.today, d) > 0;
        const done = L.isDone(c.s, h.id, d);
        return `<button class="wd ${done ? 'on' : ''} ${d === c.today ? 'today' : ''}" ${future ? 'disabled' : `data-act="toggleHabit" data-id="${h.id}" data-day="${d}"`} aria-label="${d}">${dayInitial(d)}</button>`;
      }).join('')}</div>
    </li>`;
  }).join('') || '<li class="empty">No habits yet.</li>'}</ul>
    <button class="btn soft" data-act="editHabit">${icon('plus')} New habit</button>
    <p class="tiny muted">Gym sessions live in the Gym tab.</p>
    ${archived.length ? `<p class="tiny muted">Archived: ${archived.map(h => `<button class="link tiny" data-act="editHabit" data-id="${h.id}">${esc(h.name)}</button>`).join(', ')}</p>` : ''}`;
}

const TABS = [['sobriety', 'Sobriety'], ['gym', 'Gym'], ['habits', 'Habits']];

export function render(c) {
  const tab = TABS.some(t => t[0] === c.route.params[0]) ? c.route.params[0] : 'sobriety';
  const body = tab === 'habits' ? habits(c) : tab === 'gym' ? gym.render(c) : sobriety.render(c);
  return `<header class="page-head"><div><h1>Track</h1></div></header>
    <div class="seg three" role="tablist">${TABS.map(([id, label]) =>
      `<a href="#/track/${id}" role="tab" class="${tab === id ? 'on' : ''}" aria-selected="${tab === id}">${label}</a>`).join('')}</div>
    <div class="cards single">${body}</div>`;
}


export const actions = {
  editHabit(el, e, c) {
    const h = el.dataset.id ? c.s.habits.find(x => x.id === el.dataset.id) : null;
    const v = h || { name: '', kind: 'daily', target: 3 };
    openSheet(h ? 'Habit' : 'New habit', `<form data-form="saveHabit" data-id="${h ? h.id : ''}" class="stack">
      <label class="field"><span>Habit</span><input name="name" value="${esc(v.name)}" required maxlength="60" placeholder="e.g. 10 minute walk"></label>
      <div class="field"><span>How often</span>${chips('kind', [['daily', 'Every day'], ['weekly', 'Times per week']], v.kind)}</div>
      <label class="field"><span>Times per week (if weekly)</span><input type="number" name="target" min="1" max="7" value="${v.target}" inputmode="numeric"></label>
      <button class="btn primary">${h ? 'Save' : 'Add habit'}</button>
      ${h ? `<div class="row-btns">
        <button type="button" class="btn ghost" data-act="archiveHabit" data-id="${h.id}">${h.archived ? 'Restore' : 'Archive'}</button>
        <button type="button" class="btn ghost danger-text" data-act="deleteHabit" data-id="${h.id}">${icon('trash')} Delete</button></div>` : ''}
    </form>`);
    document.querySelector('.sheet .chips').dataset.required = '1';
  },
  archiveHabit(el, e, c) {
    closeSheet();
    c.update(s => { const h = s.habits.find(x => x.id === el.dataset.id); h.archived = !h.archived; });
    toast('Updated');
  },
  deleteHabit(el, e, c) {
    const h = c.s.habits.find(x => x.id === el.dataset.id);
    const idx = c.s.habits.indexOf(h);
    const log = JSON.parse(JSON.stringify(c.s.habitLog));
    closeSheet();
    c.update(s => {
      s.habits = s.habits.filter(x => x.id !== h.id);
      for (const k of Object.keys(s.habitLog)) { s.habitLog[k] = s.habitLog[k].filter(x => x !== h.id); if (!s.habitLog[k].length) delete s.habitLog[k]; }
    });
    toast('Habit deleted', () => c.update(s => { s.habits.splice(idx, 0, h); s.habitLog = log; }));
  },
};

export const forms = {
  saveHabit(data, f, c) {
    const name = (data.name || '').trim();
    if (!name) return;
    const kind = data.kind === 'weekly' ? 'weekly' : 'daily';
    const target = Math.max(1, Math.min(7, Number(data.target) || 1));
    c.update(s => {
      const id = f.dataset.id;
      if (id) Object.assign(s.habits.find(x => x.id === id), { name, kind, target });
      else s.habits.push({ id: L.uid(), name, kind, target, archived: false, createdAt: c.today });
    });
    closeSheet();
    toast('Saved');
  },
};
