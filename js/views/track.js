import { esc, icon, toast, openSheet, closeSheet, chips, plural, money } from '../ui.js';
import { formatShortYear, isKey, diffDays, addDays, startOfWeek, dayInitial } from '../dates.js';
import * as L from '../logic.js';

function sobrietyCard(t, c) {
  const st = L.sobrietyStats(t, c.today);
  const cur = c.s.settings.currency;
  return `<section class="card sober-card" data-tracker="${t.id}">
    <div class="card-head"><h3>${esc(t.name)}</h3>
      <button class="icon-btn small" data-act="editTracker" data-id="${t.id}" aria-label="Edit ${esc(t.name)}">${icon('edit')}</button></div>
    ${st.notStarted ? `<p class="muted">Starts ${formatShortYear(t.start)}.</p>` : `
    <p class="big-num" data-test="current-${t.id}">${st.current}<span> ${st.current === 1 ? 'day' : 'days'}</span></p>
    <p class="muted small">Current streak${st.lastSetback ? '' : ` since ${formatShortYear(t.start)}`}</p>
    <div class="stats">
      <div><b data-test="total-${t.id}">${st.soberDays}</b><span>Sober days in total</span></div>
      <div><b>${st.longest}</b><span>Longest streak</span></div>
      ${t.weeklySpend > 0 ? `<div><b data-test="saved-${t.id}">${money(st.saved, cur)}</b><span>Saved</span></div>` : ''}
      <div><b>${st.setbackCount}</b><span>${st.setbackCount === 1 ? 'Setback' : 'Setbacks'}</span></div>
    </div>`}
    <div class="row-btns">
      <button class="btn ghost small" data-act="logSetback" data-id="${t.id}">Log a setback</button>
      ${t.setbacks.length ? `<button class="btn ghost small" data-act="setbackHistory" data-id="${t.id}">History</button>` : ''}
    </div>
  </section>`;
}

function sobriety(c) {
  const list = c.s.sobriety.filter(t => t.enabled);
  return `${list.map(t => sobrietyCard(t, c)).join('') || '<p class="empty">No trackers switched on. Turn them on in Settings.</p>'}
    <p class="tiny muted center">A day counts once it's over. A setback resets the streak, never your total.</p>`;
}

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
    ${archived.length ? `<p class="tiny muted">Archived: ${archived.map(h => `<button class="link tiny" data-act="editHabit" data-id="${h.id}">${esc(h.name)}</button>`).join(', ')}</p>` : ''}`;
}

export function render(c) {
  const tab = c.route.params[0] === 'habits' ? 'habits' : 'sobriety';
  return `<header class="page-head"><div><h1>Track</h1></div></header>
    <div class="seg" role="tablist">
      <a href="#/track/sobriety" role="tab" class="${tab === 'sobriety' ? 'on' : ''}" aria-selected="${tab === 'sobriety'}">Sobriety</a>
      <a href="#/track/habits" role="tab" class="${tab === 'habits' ? 'on' : ''}" aria-selected="${tab === 'habits'}">Habits</a>
    </div>
    <div class="cards">${tab === 'habits' ? habits(c) : sobriety(c)}</div>`;
}

function trackerOf(c, id) { return c.s.sobriety.find(t => t.id === id); }

export const actions = {
  logSetback(el, e, c) {
    const t = trackerOf(c, el.dataset.id);
    const st = L.sobrietyStats(t, c.today);
    openSheet(`Setback: ${t.name}`, `<form data-form="saveSetback" data-id="${t.id}" class="stack">
      <p class="calm-note">${st.soberDays ? `Your ${plural(st.soberDays, 'sober day')} still count. ` : ''}Logging this honestly is the disciplined move.</p>
      <label class="field"><span>When</span><input type="date" name="date" value="${c.today}" max="${c.today}" min="${t.start}" required></label>
      <label class="field"><span>What triggered it? (optional)</span><input name="trigger" maxlength="200" placeholder="e.g. stress, social pressure, boredom"></label>
      <label class="field"><span>Note to self (optional)</span><textarea name="note" rows="2" placeholder="What would help next time?"></textarea></label>
      <button class="btn primary">Log setback</button></form>`);
  },
  setbackHistory(el, e, c) {
    const t = trackerOf(c, el.dataset.id);
    const list = [...t.setbacks].sort((a, b) => b.date.localeCompare(a.date));
    openSheet(`${t.name} history`, `<ul class="list">${list.map(s => `<li class="row">
      <div class="row-main static"><span class="row-title">${formatShortYear(s.date)}</span>
      ${s.trigger || s.note ? `<span class="row-meta">${esc([s.trigger, s.note].filter(Boolean).join(' · '))}</span>` : ''}</div>
      <button class="icon-btn small" data-act="deleteSetback" data-tracker="${t.id}" data-id="${s.id}" aria-label="Delete">${icon('trash')}</button></li>`).join('')}</ul>
      <p class="tiny muted">Delete an entry only if it was logged by mistake.</p>`);
  },
  deleteSetback(el, e, c) {
    const t = trackerOf(c, el.dataset.tracker);
    const sb = t.setbacks.find(x => x.id === el.dataset.id);
    closeSheet();
    c.update(s => { const x = s.sobriety.find(y => y.id === t.id); x.setbacks = x.setbacks.filter(y => y.id !== sb.id); });
    toast('Setback removed', () => c.update(s => { s.sobriety.find(y => y.id === t.id).setbacks.push(sb); }));
  },
  editTracker(el, e, c) {
    const t = trackerOf(c, el.dataset.id);
    openSheet(t.name, `<form data-form="saveTracker" data-id="${t.id}" class="stack">
      <label class="field"><span>Name</span><input name="name" value="${esc(t.name)}" required maxlength="40"></label>
      <label class="field"><span>Counting from</span><input type="date" name="start" value="${t.start}" max="${c.today}" required></label>
      <label class="field"><span>Typical weekly spend (${esc(c.s.settings.currency)}) for money saved</span><input type="number" name="weeklySpend" inputmode="decimal" min="0" step="0.01" value="${t.weeklySpend || ''}" placeholder="0"></label>
      <label class="toggle"><input type="checkbox" name="enabled" ${t.enabled ? 'checked' : ''}><span>Show this tracker</span></label>
      <button class="btn primary">Save</button></form>`);
  },
  editHabit(el, e, c) {
    const h = el.dataset.id ? c.s.habits.find(x => x.id === el.dataset.id) : null;
    const v = h || { name: '', kind: 'daily', target: 3 };
    openSheet(h ? 'Habit' : 'New habit', `<form data-form="saveHabit" data-id="${h ? h.id : ''}" class="stack">
      <label class="field"><span>Habit</span><input name="name" value="${esc(v.name)}" required maxlength="60" placeholder="e.g. 10 minute walk"></label>
      <div class="field"><span>How often</span>${chips('kind', [['daily', 'Every day'], ['weekly', 'Times per week']], v.kind)}</div>
      <label class="field"><span>Times per week (if weekly)</span><input type="number" name="target" min="1" max="7" value="${v.target}" inputmode="numeric"></label>
      ${h && h.isGym ? '<p class="tiny muted">This habit feeds the gym card on your dashboard.</p>' : ''}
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
  saveSetback(data, f, c) {
    if (!isKey(data.date) || diffDays(data.date, c.today) < 0) { toast('Pick a date that is not in the future.'); return; }
    c.update(s => {
      s.sobriety.find(t => t.id === f.dataset.id).setbacks.push({ id: L.uid(), date: data.date, trigger: (data.trigger || '').trim(), note: (data.note || '').trim() });
    });
    closeSheet();
    toast('Logged. Tomorrow is a fresh day.');
  },
  saveTracker(data, f, c) {
    if (!isKey(data.start) || diffDays(data.start, c.today) < 0) { toast('Start date cannot be in the future.'); return; }
    c.update(s => {
      const t = s.sobriety.find(x => x.id === f.dataset.id);
      t.name = data.name.trim() || t.name; t.start = data.start;
      t.weeklySpend = Math.max(0, Number(data.weeklySpend) || 0); t.enabled = !!data.enabled;
    });
    closeSheet();
    toast('Saved');
  },
  saveHabit(data, f, c) {
    const name = (data.name || '').trim();
    if (!name) return;
    const kind = data.kind === 'weekly' ? 'weekly' : 'daily';
    const target = Math.max(1, Math.min(7, Number(data.target) || 1));
    c.update(s => {
      const id = f.dataset.id;
      if (id) Object.assign(s.habits.find(x => x.id === id), { name, kind, target });
      else s.habits.push({ id: L.uid(), name, kind, target, isGym: false, archived: false, createdAt: c.today });
    });
    closeSheet();
    toast('Saved');
  },
};
