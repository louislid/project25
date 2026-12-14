import { esc, icon, toast, openSheet, closeSheet, chips } from '../ui.js';
import { relativeLabel, addDays, isKey, startOfWeek } from '../dates.js';
import * as L from '../logic.js';

const RECUR = [['none', 'Once'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']];
const EST = [[5, '5m'], [15, '15m'], [30, '30m'], [60, '1h'], [120, '2h+']];
let openGroups = { carried: false, upcoming: false, done: false };

function meta(t, c) {
  const bits = [];
  if (t.due) bits.push(`<span class="${L.isOverdue(t, c.today) ? 'carried' : ''}">${L.isOverdue(t, c.today) ? 'Carried over' : relativeLabel(t.due, c.today)}</span>`);
  if (t.estimate) bits.push(`${t.estimate >= 60 ? `${t.estimate / 60}h` : `${t.estimate}m`}`);
  if (t.steps.length) bits.push(`${t.steps.filter(s => s.done).length}/${t.steps.length} steps`);
  if (t.recur !== 'none') bits.push(`${icon('repeat', 'tiny-ic')}`);
  if (t.essential) bits.push('Essential');
  return bits.join(' · ');
}

export function taskRow(t, c, { compact = false } = {}) {
  const isP = t.priority === c.today;
  return `<li class="row task ${t.done ? 'is-done' : ''}" data-task="${t.id}">
    <button class="check ${t.done ? 'on' : ''}" data-act="toggleTask" data-id="${t.id}" aria-pressed="${t.done}" aria-label="Complete ${esc(t.title)}">${icon('check')}</button>
    <button class="row-main" data-act="editTask" data-id="${t.id}">
      <span class="row-title ${t.done ? 'struck' : ''}">${esc(t.title)}</span>
      ${meta(t, c) ? `<span class="row-meta">${meta(t, c)}</span>` : ''}
    </button>
    ${compact || t.done ? '' : `<button class="star ${isP ? 'on' : ''}" data-act="togglePriority" data-id="${t.id}" aria-pressed="${isP}" aria-label="Priority">${icon('star')}</button>`}
  </li>`;
}

function group(id, title, list, c, { collapsible = false, note = '' } = {}) {
  if (!list.length) return '';
  const open = !collapsible || openGroups[id];
  return `<section class="group" data-group="${id}">
    <button class="group-head" ${collapsible ? `data-act="toggleGroup" data-id="${id}"` : 'disabled'}>
      <h3>${title}</h3><span class="count">${list.length}</span>${collapsible ? icon(open ? 'up' : 'down', 'muted') : ''}</button>
    ${note && open ? `<p class="tiny muted">${note}</p>` : ''}
    ${open ? `<ul class="list card flat">${list.map(t => taskRow(t, c)).join('')}</ul>` : ''}
  </section>`;
}

export function render(c) {
  const g = L.taskGroups(c.s, c.today);
  const p = g.priorities;
  const nothing = !p.length && !g.carried.length && !g.today.length && !g.upcoming.length && !g.inbox.length;
  return `<header class="page-head"><div><h1>Tasks</h1></div></header>
    <form data-form="capture" class="capture">
      <input name="title" placeholder="Capture a task…" autocomplete="off" aria-label="New task" enterkeyhint="done">
      <button class="icon-btn solid" aria-label="Add">${icon('plus')}</button>
    </form>
    <section class="group">
      <div class="group-head"><h3>Today's priorities</h3><span class="count">${p.length}/${L.MAX_PRIORITIES}</span></div>
      ${p.length ? `<ul class="list card flat">${p.map(t => taskRow(t, c)).join('')}</ul>` : '<p class="empty">Tap the star on up to three tasks.</p>'}
    </section>
    ${group('today', 'Today', g.today, c)}
    ${group('carried', 'Carried over', g.carried, c, { collapsible: true, note: 'No guilt. Do it, move it, or drop it.' })}
    ${group('inbox', 'Inbox', g.inbox, c, { note: 'Unscheduled. Give it a day when you are ready.' })}
    ${group('upcoming', 'Upcoming', g.upcoming, c, { collapsible: true })}
    ${group('done', 'Done today', g.doneToday, c, { collapsible: true })}
    ${nothing ? '<p class="empty center">All clear. Capture anything on your mind above.</p>' : ''}`;
}

function stepsHtml(t) {
  return t.steps.map(s => `<li class="row step">
    <button type="button" class="check small ${s.done ? 'on' : ''}" data-act="toggleStep" data-task="${t.id}" data-id="${s.id}" aria-pressed="${s.done}" aria-label="${esc(s.text)}">${icon('check')}</button>
    <span class="row-title ${s.done ? 'struck' : ''}">${esc(s.text)}</span>
    <button type="button" class="icon-btn small" data-act="deleteStep" data-task="${t.id}" data-id="${s.id}" aria-label="Delete step">${icon('x')}</button></li>`).join('');
}

function areaSelect(selected) {
  return `<select name="area"><option value="">No area</option>${L.AREAS.map(a => `<option value="${a.id}" ${a.id === selected ? 'selected' : ''}>${a.name}</option>`).join('')}</select>`;
}

export function openTaskSheet(c, id, defaults = {}) {
  const t = id ? c.s.tasks.find(x => x.id === id) : null;
  if (id && !t) return;
  const v = t || { title: '', notes: '', area: '', due: defaults.due ?? null, estimate: null, recur: 'none', essential: false, steps: [] };
  const isP = t ? t.priority === c.today : !!defaults.priority;
  openSheet(t ? 'Task' : defaults.priority ? 'New priority' : 'New task', `
    <form data-form="saveTask" data-id="${t ? t.id : ''}" class="stack">
      <input type="hidden" name="priority" value="${isP ? '1' : ''}">
      <label class="field"><span>Task</span><input name="title" value="${esc(v.title)}" required maxlength="140" placeholder="What needs doing?"></label>
      <div class="field"><span>When</span>
        <div class="chips">
          <button type="button" class="chip" data-act="setDue" data-v="${c.today}">Today</button>
          <button type="button" class="chip" data-act="setDue" data-v="${addDays(c.today, 1)}">Tomorrow</button>
          <button type="button" class="chip" data-act="setDue" data-v="${addDays(startOfWeek(c.today), 7)}">Next week</button>
          <button type="button" class="chip" data-act="setDue" data-v="">Someday</button>
        </div>
        <input type="date" name="due" value="${esc(v.due || '')}" aria-label="Due date"></div>
      <div class="field"><span>How long?</span>${chips('estimate', EST, v.estimate)}</div>
      <div class="field two">
        <label><span>Repeats</span><select name="recur">${RECUR.map(([k, l]) => `<option value="${k}" ${v.recur === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label><span>Area</span>${areaSelect(v.area)}</label>
      </div>
      <label class="toggle"><input type="checkbox" name="essential" ${v.essential ? 'checked' : ''}><span>Essential (shows in low-energy mode)</span></label>
      <label class="field"><span>Notes</span><textarea name="notes" rows="2">${esc(v.notes)}</textarea></label>
      ${t ? `<div class="field"><span>Smaller steps</span>
        <ul class="list steps">${stepsHtml(t)}</ul>
        <div class="inline-add"><input id="new-step" placeholder="Add a tiny first step…" maxlength="140" enterkeyhint="done"><button type="button" class="btn soft small" data-act="addStep" data-task="${t.id}">Add</button></div>
      </div>` : '<p class="tiny muted">Save first, then break it into smaller steps.</p>'}
      <button class="btn primary">${t ? 'Save' : 'Add task'}</button>
      ${t ? `<div class="row-btns">
        <button type="button" class="btn ghost" data-act="startFocus" data-id="${t.id}">${icon('timer')} Focus</button>
        <button type="button" class="btn ghost danger-text" data-act="deleteTask" data-id="${t.id}">${icon('trash')} Delete</button>
      </div>` : ''}
    </form>`);
  document.getElementById('new-step')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); document.querySelector('[data-act="addStep"]').click(); }
  });
}

function refreshSteps(c, taskId) {
  const t = c.s.tasks.find(x => x.id === taskId);
  const ul = document.querySelector('.sheet .steps');
  if (t && ul) ul.innerHTML = stepsHtml(t);
}

export const actions = {
  newTask(el, e, c) { openTaskSheet(c, null, { priority: !!el.dataset.priority, due: el.dataset.priority ? c.today : null }); },
  editTask(el, e, c) { openTaskSheet(c, el.dataset.id); },
  toggleTask(el, e, c) {
    const t = c.s.tasks.find(x => x.id === el.dataset.id);
    if (!t) return;
    const before = JSON.parse(JSON.stringify(t));
    c.update(s => {
      const i = s.tasks.findIndex(x => x.id === t.id);
      s.tasks[i] = t.done ? { ...t, done: false, doneAt: null } : L.completeTask(t, c.today);
    });
    if (!before.done) toast(before.recur !== 'none' ? `Done. Next: ${relativeLabel(c.s.tasks.find(x => x.id === t.id).due, c.today)}` : 'Done', () => {
      c.update(s => { const i = s.tasks.findIndex(x => x.id === before.id); if (i >= 0) s.tasks[i] = before; });
    });
  },
  togglePriority(el, e, c) {
    const t = c.s.tasks.find(x => x.id === el.dataset.id);
    if (!t) return;
    if (t.priority !== c.today && !L.canAddPriority(c.s, c.today)) { toast('Three priorities max. Unstar one first.'); return; }
    c.update(s => { const x = s.tasks.find(y => y.id === t.id); x.priority = x.priority === c.today ? null : c.today; });
  },
  toggleGroup(el, e, c) { openGroups[el.dataset.id] = !openGroups[el.dataset.id]; c.render(); },
  setDue(el) {
    const input = el.closest('form').querySelector('input[name="due"]');
    input.value = el.dataset.v;
    el.parentElement.querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === el));
  },
  toggleStep(el, e, c) {
    c.update(s => { const st = s.tasks.find(x => x.id === el.dataset.task)?.steps.find(x => x.id === el.dataset.id); if (st) st.done = !st.done; }, { rerender: false });
    refreshSteps(c, el.dataset.task);
    c.render();
  },
  deleteStep(el, e, c) {
    c.update(s => { const t = s.tasks.find(x => x.id === el.dataset.task); if (t) t.steps = t.steps.filter(x => x.id !== el.dataset.id); }, { rerender: false });
    refreshSteps(c, el.dataset.task);
    c.render();
  },
  addStep(el, e, c) {
    const input = document.getElementById('new-step');
    const text = input.value.trim();
    if (!text) return;
    c.update(s => { s.tasks.find(x => x.id === el.dataset.task)?.steps.push({ id: L.uid(), text, done: false }); }, { rerender: false });
    input.value = '';
    refreshSteps(c, el.dataset.task);
    input.focus();
    c.render();
  },
  deleteTask(el, e, c) {
    const t = c.s.tasks.find(x => x.id === el.dataset.id);
    if (!t) return;
    const idx = c.s.tasks.indexOf(t);
    closeSheet();
    c.update(s => { s.tasks = s.tasks.filter(x => x.id !== t.id); });
    toast('Task deleted', () => c.update(s => { s.tasks.splice(Math.min(idx, s.tasks.length), 0, t); }));
  },
};

export const forms = {
  capture(data, f, c) {
    const title = (data.title || '').trim();
    if (!title) return;
    c.update(s => { s.tasks.push(newTask({ title }, c.today)); });
    toast('Added to inbox');
    document.querySelector('form[data-form="capture"] input')?.focus();
  },
  saveTask(data, f, c) {
    const title = (data.title || '').trim();
    if (!title) { toast('Give the task a name.'); return; }
    const id = f.dataset.id;
    const fields = {
      title, notes: (data.notes || '').trim(), area: data.area || '',
      due: isKey(data.due) ? data.due : null,
      estimate: data.estimate ? Number(data.estimate) : null,
      recur: data.recur || 'none', essential: !!data.essential,
    };
    if (fields.recur !== 'none' && !fields.due) fields.due = c.today;
    const wantP = !!data.priority;
    if (!id && wantP && !L.canAddPriority(c.s, c.today)) { toast('Three priorities max.'); return; }
    c.update(s => {
      if (id) Object.assign(s.tasks.find(x => x.id === id), fields);
      else s.tasks.push(newTask({ ...fields, priority: wantP ? c.today : null }, c.today));
    });
    closeSheet();
    toast(id ? 'Saved' : 'Task added');
  },
};

export function newTask(fields, today) {
  return { id: L.uid(), title: '', notes: '', area: '', due: null, estimate: null, steps: [], recur: 'none', priority: null, essential: false, done: false, doneAt: null, createdAt: today, ...fields };
}

