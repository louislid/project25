import { esc, icon, toast, openSheet, closeSheet, plural } from '../ui.js';
import { formatShortYear } from '../dates.js';
import * as L from '../logic.js';

function areaName(id) { return L.AREAS.find(a => a.id === id)?.name || ''; }

function goalRow(g) {
  const done = g.steps.filter(s => s.done).length;
  return `<li class="row goal ${g.done ? 'is-done' : ''}">
    <button class="check ${g.done ? 'on' : ''}" data-act="toggleGoal" data-id="${g.id}" aria-pressed="${g.done}" aria-label="Complete ${esc(g.title)}">${icon('check')}</button>
    <button class="row-main" data-act="editGoal" data-id="${g.id}">
      <span class="row-title ${g.done ? 'struck' : ''}">${esc(g.title)}</span>
      <span class="row-meta">${[areaName(g.area), g.steps.length ? `${done}/${g.steps.length} steps` : ''].filter(Boolean).join(' · ')}</span>
      ${g.steps.length ? `<span class="mini-bar"><i style="width:${Math.round(done / g.steps.length * 100)}%"></i></span>` : ''}
    </button></li>`;
}

export function render(c) {
  const ms = L.milestones(c.s.settings, c.today);
  const nextIdx = ms.findIndex(m => !m.reached);
  const unplaced = c.s.goals.filter(g => !g.milestone);
  return `<header class="page-head"><div><h1>Roadmap</h1><p class="muted">${formatShortYear(c.s.settings.startDate)} → ${formatShortYear(c.s.settings.targetDate)}</p></div>
    <button class="icon-btn solid" data-act="editGoal" aria-label="New goal">${icon('plus')}</button></header>
    <ol class="timeline">${ms.map((m, i) => {
      const goals = c.s.goals.filter(g => g.milestone === m.id);
      const state = m.reached ? 'reached' : i === nextIdx ? 'next' : 'future';
      return `<li class="tl ${state}" data-milestone="${m.id}">
        <span class="tl-dot">${m.reached ? icon('check') : ''}</span>
        <div class="tl-body">
          <div class="tl-head"><h3>${esc(m.name)}</h3><span class="muted small">${formatShortYear(m.date)}</span></div>
          <p class="tiny muted">${m.reached ? (m.daysAway === 0 ? 'Today' : 'Reached') : `In ${plural(m.daysAway, 'day')}`}${goals.length ? ` · ${goals.filter(g => g.done).length}/${goals.length} goals done` : ''}</p>
          ${goals.length ? `<ul class="list">${goals.map(goalRow).join('')}</ul>` : ''}
          ${state !== 'reached' ? `<button class="link small" data-act="editGoal" data-milestone="${m.id}">${icon('plus', 'tiny-ic')} Add a goal</button>` : ''}
        </div></li>`;
    }).join('')}</ol>
    ${unplaced.length ? `<section class="group"><div class="group-head"><h3>Ongoing goals</h3><span class="count">${unplaced.length}</span></div>
      <ul class="list card flat">${unplaced.map(goalRow).join('')}</ul></section>` : ''}`;
}

function stepsHtml(g) {
  return g.steps.map(s => `<li class="row step">
    <button type="button" class="check small ${s.done ? 'on' : ''}" data-act="toggleGoalStep" data-goal="${g.id}" data-id="${s.id}" aria-pressed="${s.done}" aria-label="${esc(s.text)}">${icon('check')}</button>
    <span class="row-title ${s.done ? 'struck' : ''}">${esc(s.text)}</span>
    <button type="button" class="icon-btn small" data-act="deleteGoalStep" data-goal="${g.id}" data-id="${s.id}" aria-label="Delete step">${icon('x')}</button></li>`).join('');
}

function refresh(c, id) {
  const g = c.s.goals.find(x => x.id === id);
  const ul = document.querySelector('.sheet .steps');
  if (g && ul) ul.innerHTML = stepsHtml(g);
  c.render();
}

export const actions = {
  editGoal(el, e, c) {
    const g = el.dataset.id ? c.s.goals.find(x => x.id === el.dataset.id) : null;
    const v = g || { title: '', area: '', milestone: el.dataset.milestone || '', notes: '', steps: [] };
    const ms = L.milestones(c.s.settings, c.today);
    openSheet(g ? 'Goal' : 'New goal', `<form data-form="saveGoal" data-id="${g ? g.id : ''}" class="stack">
      <label class="field"><span>Goal</span><input name="title" value="${esc(v.title)}" required maxlength="140" placeholder="e.g. 30 days alcohol-free"></label>
      <div class="field two">
        <label><span>By</span><select name="milestone"><option value="">Ongoing</option>${ms.map(m => `<option value="${m.id}" ${m.id === v.milestone ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
        <label><span>Area</span><select name="area"><option value="">None</option>${L.AREAS.map(a => `<option value="${a.id}" ${a.id === v.area ? 'selected' : ''}>${a.name}</option>`).join('')}</select></label>
      </div>
      <label class="field"><span>Why it matters (optional)</span><textarea name="notes" rows="2">${esc(v.notes)}</textarea></label>
      ${g ? `<div class="field"><span>Steps</span><ul class="list steps">${stepsHtml(g)}</ul>
        <div class="inline-add"><input id="new-goal-step" placeholder="Add a step…" maxlength="140" enterkeyhint="done"><button type="button" class="btn soft small" data-act="addGoalStep" data-goal="${g.id}">Add</button></div></div>` : ''}
      <button class="btn primary">${g ? 'Save' : 'Add goal'}</button>
      ${g ? `<button type="button" class="btn ghost danger-text" data-act="deleteGoal" data-id="${g.id}">${icon('trash')} Delete goal</button>` : ''}
    </form>`);
    document.getElementById('new-goal-step')?.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') { ev.preventDefault(); document.querySelector('[data-act="addGoalStep"]').click(); }
    });
  },
  toggleGoal(el, e, c) {
    c.update(s => { const g = s.goals.find(x => x.id === el.dataset.id); g.done = !g.done; g.doneAt = g.done ? c.today : null; });
    const g = c.s.goals.find(x => x.id === el.dataset.id);
    if (g.done) toast('Goal achieved. Well done.');
  },
  addGoalStep(el, e, c) {
    const input = document.getElementById('new-goal-step');
    const text = input.value.trim();
    if (!text) return;
    c.update(s => { s.goals.find(x => x.id === el.dataset.goal).steps.push({ id: L.uid(), text, done: false }); }, { rerender: false });
    input.value = '';
    refresh(c, el.dataset.goal);
    input.focus();
  },
  toggleGoalStep(el, e, c) {
    c.update(s => { const st = s.goals.find(x => x.id === el.dataset.goal).steps.find(x => x.id === el.dataset.id); st.done = !st.done; }, { rerender: false });
    refresh(c, el.dataset.goal);
  },
  deleteGoalStep(el, e, c) {
    c.update(s => { const g = s.goals.find(x => x.id === el.dataset.goal); g.steps = g.steps.filter(x => x.id !== el.dataset.id); }, { rerender: false });
    refresh(c, el.dataset.goal);
  },
  deleteGoal(el, e, c) {
    const g = c.s.goals.find(x => x.id === el.dataset.id);
    const idx = c.s.goals.indexOf(g);
    closeSheet();
    c.update(s => { s.goals = s.goals.filter(x => x.id !== g.id); });
    toast('Goal deleted', () => c.update(s => { s.goals.splice(idx, 0, g); }));
  },
};

export const forms = {
  saveGoal(data, f, c) {
    const title = (data.title || '').trim();
    if (!title) return;
    const fields = { title, area: data.area || '', milestone: data.milestone || null, notes: (data.notes || '').trim() };
    c.update(s => {
      if (f.dataset.id) Object.assign(s.goals.find(x => x.id === f.dataset.id), fields);
      else s.goals.push({ id: L.uid(), ...fields, done: false, doneAt: null, createdAt: c.today, steps: [] });
    });
    closeSheet();
    toast(f.dataset.id ? 'Saved' : 'Goal added. Tap it to break it into steps.');
  },
};
