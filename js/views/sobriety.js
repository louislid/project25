// Sobriety section (Track › Sobriety): quick daily check, trackers, logs, calendar, milestones.
import { esc, icon, toast, openSheet, closeSheet, chips, plural, money, calendar, celebrate } from '../ui.js';
import { formatShortYear, isKey, diffDays } from '../dates.js';
import * as L from '../logic.js';
import * as S from '../sobriety.js';

const calMonth = {};

function nextMilestoneBar(st) {
  if (!st.next) return '<p class="tiny muted">Every milestone earned. Keep going.</p>';
  const prev = [...S.SOBER_MILESTONES].reverse().find(m => m <= st.current) || 0;
  const pct = Math.round((st.current - prev) / (st.next - prev) * 100);
  return `<div class="next-ms"><div class="tiny muted"><span>Next milestone: ${st.next} days</span><span>${plural(st.next - st.current, 'day')} to go</span></div>
    <span class="mini-bar"><i style="width:${pct}%"></i></span></div>`;
}

function badges(st) {
  return `<div class="badges">${S.SOBER_MILESTONES.map(m => `<span class="ms-badge ${st.earned.includes(m) ? 'on' : ''}" title="${m} days">${m}</span>`).join('')}</div>`;
}

function trackerCard(t, c) {
  const st = S.trackerStats(c.s, t, c.today);
  const cur = c.s.settings.currency;
  const track = t.mode === 'track';
  const week = track ? S.weekUseDays(c.s, t.id, c.today) : 0;
  const cr = S.cravingStats(c.s, t.id, c.today);
  return `<section class="card sober-card" data-tracker="${t.id}">
    <div class="card-head"><h3>${esc(t.name)}${track ? ' <span class="badge">Tracking</span>' : ''}</h3>
      <button class="icon-btn small" data-act="editTracker" data-id="${t.id}" aria-label="Edit ${esc(t.name)}">${icon('edit')}</button></div>
    ${st.notStarted ? `<p class="muted">Starts ${formatShortYear(t.start)}.</p>` : `
    <p class="big-num" data-test="current-${t.id}">${st.current}<span> ${st.current === 1 ? 'day' : 'days'}</span></p>
    <p class="muted small">${track ? 'Use-free days in a row' : 'Current streak'}</p>
    ${track ? `<p class="small" data-test="week-${t.id}">${plural(week, 'use day')} this week${t.weeklyLimit != null ? ` · aiming for ${t.weeklyLimit} or fewer` : ''}</p>` : ''}
    <div class="stats">
      <div><b data-test="total-${t.id}">${st.soberDays}</b><span>${track ? 'Use-free days' : 'Sober days'} in total</span></div>
      <div><b>${st.longest}</b><span>Longest streak</span></div>
      ${t.weeklySpend > 0 ? `<div><b data-test="saved-${t.id}">${money(st.saved, cur)}</b><span>Saved</span></div>` : ''}
      ${cr.cravings ? `<div><b>${cr.resisted}/${cr.cravings}</b><span>Cravings ridden out (30 days)</span></div>` : ''}
    </div>
    ${nextMilestoneBar(st)}${badges(st)}`}
    ${t.reasons ? `<p class="reasons small"><span class="tiny muted">Why this matters</span>${esc(t.reasons)}</p>` : ''}
    <div class="row-btns">
      <button class="btn ghost small" data-act="logCraving" data-id="${t.id}">Craving</button>
      <button class="btn ghost small" data-act="logUse" data-id="${t.id}">Log use</button>
      <button class="btn ghost small" data-act="sobrietyCalendar" data-id="${t.id}">Calendar</button>
      <button class="btn ghost small" data-act="sobrietyHistory" data-id="${t.id}">History</button>
    </div>
  </section>`;
}

// One row per tracker: Clear / Craving / Used. Two taps max.
export function quickCheck(c, { compact = false } = {}) {
  const list = c.s.sobriety.filter(t => t.enabled && diffDays(t.start, c.today) >= 0);
  if (!list.length) return '';
  const ev = S.todayEvents(c.s, c.today);
  return `<section class="card quick-sober" data-card-inner="sober-check">
    <div class="card-head"><h3>Today</h3><span class="muted small">Quick check</span></div>
    <ul class="list">${list.map(t => {
      const mine = ev.filter(e => e.trackerId === t.id);
      const used = mine.some(e => e.kind === 'use');
      const clear = mine.some(e => e.kind === 'clear');
      const cravings = mine.filter(e => e.kind === 'craving').length;
      return `<li class="row qs-row" data-qs="${t.id}"><span class="row-title grow">${esc(t.name)}${cravings ? ` <span class="tiny muted">· ${plural(cravings, 'craving')}</span>` : ''}</span>
        <div class="qs-btns">
          <button class="pill ${clear && !used ? 'on' : ''}" data-act="markClear" data-id="${t.id}" aria-pressed="${clear && !used}">${icon('check', 'tiny-ic')} Clear</button>
          ${compact ? '' : `<button class="pill" data-act="logCraving" data-id="${t.id}">Craving</button>`}
          <button class="pill ${used ? 'warn' : ''}" data-act="logUse" data-id="${t.id}">Used</button>
        </div></li>`;
    }).join('')}</ul></section>`;
}

export function render(c) {
  const list = c.s.sobriety.filter(t => t.enabled);
  const hidden = c.s.sobriety.filter(t => !t.enabled);
  return `${quickCheck(c)}
    ${list.map(t => trackerCard(t, c)).join('') || '<p class="empty">No trackers switched on.</p>'}
    <button class="btn soft" data-act="editTracker">${icon('plus')} Track another substance</button>
    ${hidden.length ? `<p class="tiny muted">Hidden: ${hidden.map(t => `<button class="link tiny" data-act="editTracker" data-id="${t.id}">${esc(t.name)}</button>`).join(', ')}</p>` : ''}
    <p class="tiny muted center">A day counts once it's over. A slip resets the current streak, never your totals or milestones.</p>`;
}

function trackerOf(c, id) { return c.s.sobriety.find(t => t.id === id); }

// After any change, celebrate newly earned milestones once (highest only, if several).
export function checkCelebrations(c) {
  for (const t of c.s.sobriety.filter(x => x.enabled)) {
    const st = S.trackerStats(c.s, t, c.today);
    const fresh = st.earned.filter(m => !c.s.celebrated.includes(`${t.id}:${m}`));
    if (!fresh.length) continue;
    const top = fresh[fresh.length - 1];
    c.update(s => { s.celebrated.push(...fresh.map(m => `${t.id}:${m}`)); }, { rerender: false });
    if (diffDays(S.milestoneDates(st).find(x => x.days === top)?.date || c.today, c.today) <= 2) {
      celebrate(`${top} days`, `${t.mode === 'track' ? `${top} use-free days in a row` : `${top} days free from ${t.name.toLowerCase()}`}. That's yours to keep.`);
    }
    return;
  }
}

function eventForm(c, t, kind, e) {
  const v = e || { date: c.today, trigger: '', note: '', amount: '', intensity: null, resisted: true };
  const st = S.trackerStats(c.s, t, c.today);
  const header = kind === 'craving'
    ? `${t.reasons ? `<p class="reasons small"><span class="tiny muted">Remember why</span>${esc(t.reasons)}</p>` : ''}<p class="calm-note">Cravings rise and pass, usually within 15 to 30 minutes. Logging it is already a pause.</p>`
    : (!e && st.soberDays ? `<p class="calm-note">Your ${plural(st.soberDays, t.mode === 'track' ? 'use-free day' : 'sober day')} and ${st.earned.length ? 'milestones stay' : 'progress stays'} with you. One day doesn't undo them.</p>` : '');
  return `<form data-form="saveEvent" data-id="${e ? e.id : ''}" data-tracker="${t.id}" data-kind="${kind}" class="stack">
    ${header}
    ${kind === 'craving' ? `<div class="field"><span>How strong?</span>${chips('intensity', [[1, 'Mild'], [2, '2'], [3, '3'], [4, '4'], [5, 'Intense']], v.intensity)}</div>` : ''}
    <label class="field"><span>What triggered it? (optional)</span><input name="trigger" value="${esc(v.trigger)}" maxlength="200" placeholder="e.g. stress, social plans, boredom" list="trigger-list"></label>
    <datalist id="trigger-list">${[...new Set(c.s.substanceLog.map(x => x.trigger).filter(Boolean))].slice(0, 20).map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    ${kind === 'use' ? `<label class="field"><span>How much? (optional)</span><input name="amount" value="${esc(v.amount)}" maxlength="80" placeholder="e.g. 3 pints"></label>` : ''}
    ${kind === 'craving' ? `<label class="toggle"><input type="checkbox" name="resisted" ${v.resisted !== false ? 'checked' : ''}><span>I didn't act on it</span></label>` : ''}
    <label class="field"><span>Note (optional)</span><textarea name="note" rows="2" placeholder="${kind === 'use' ? 'What might help next time?' : 'What helped?'}">${esc(v.note)}</textarea></label>
    <label class="field"><span>Date</span><input type="date" name="date" value="${v.date}" max="${c.today}" min="${t.start}" required></label>
    <button class="btn primary">${e ? 'Save' : kind === 'craving' ? 'Log craving' : 'Log it'}</button>
    ${e ? `<button type="button" class="btn ghost danger-text" data-act="deleteEvent" data-id="${e.id}">${icon('trash')} Delete entry</button>` : ''}
  </form>`;
}

const KIND_LABEL = { use: 'Used', craving: 'Craving', clear: 'Clear day' };

export const actions = {
  markClear(el, e, c) {
    const id = el.dataset.id;
    const existing = c.s.substanceLog.find(x => x.trackerId === id && x.date === c.today && x.kind === 'clear');
    if (c.s.substanceLog.some(x => x.trackerId === id && x.date === c.today && x.kind === 'use')) { toast('Already logged as a use day. Edit it in History.'); return; }
    c.update(s => {
      if (existing) s.substanceLog = s.substanceLog.filter(x => x !== existing && x.id !== existing.id);
      else s.substanceLog.push({ id: L.uid(), trackerId: id, kind: 'clear', date: c.today, at: new Date().toISOString(), trigger: '', note: '' });
    });
    if (!existing) toast('Noted. Clear so far today.');
  },
  logUse(el, e, c) { const t = trackerOf(c, el.dataset.id); openSheet(t.mode === 'track' ? `Log ${t.name.toLowerCase()} use` : `Log a slip: ${t.name}`, eventForm(c, t, 'use')); },
  logCraving(el, e, c) { const t = trackerOf(c, el.dataset.id); openSheet(`Craving: ${t.name}`, eventForm(c, t, 'craving')); },
  editEvent(el, e, c) {
    const ev = c.s.substanceLog.find(x => x.id === el.dataset.id);
    if (!ev) return;
    const t = trackerOf(c, ev.trackerId);
    if (ev.kind === 'clear') { actions.deleteEvent(el, e, c); return; }
    openSheet(`Edit: ${KIND_LABEL[ev.kind]}`, eventForm(c, t, ev.kind, ev));
  },
  deleteEvent(el, e, c) {
    const ev = c.s.substanceLog.find(x => x.id === el.dataset.id);
    if (!ev) return;
    closeSheet();
    c.update(s => { s.substanceLog = s.substanceLog.filter(x => x.id !== ev.id); });
    toast('Entry removed', () => c.update(s => { s.substanceLog.push(ev); }));
  },
  sobrietyHistory(el, e, c) {
    const t = trackerOf(c, el.dataset.id);
    const list = S.eventsFor(c.s, t.id).filter(x => x.kind !== 'clear');
    const cr = S.cravingStats(c.s, t.id, c.today);
    openSheet(`${t.name} history`, `
      ${cr.topTriggers.length ? `<p class="small"><span class="tiny muted">Common triggers (30 days)</span><br>${cr.topTriggers.map(x => `${esc(x.trigger)} ×${x.count}`).join(' · ')}</p>` : ''}
      ${list.length ? `<ul class="list">${list.map(x => `<li class="row"><button class="row-main" data-act="editEvent" data-id="${x.id}">
        <span class="row-title">${KIND_LABEL[x.kind]}${x.kind === 'craving' ? (x.resisted ? ' · ridden out' : ' · acted on') : ''}${x.amount ? ` · ${esc(x.amount)}` : ''}</span>
        <span class="row-meta">${formatShortYear(x.date)}${x.trigger ? ` · ${esc(x.trigger)}` : ''}${x.note ? ` · ${esc(x.note)}` : ''}</span></button></li>`).join('')}</ul>`
        : '<p class="empty">Nothing logged yet.</p>'}
      <p class="tiny muted">Tap an entry to edit or delete it.</p>`);
  },
  sobrietyCalendar(el, e, c) {
    const t = trackerOf(c, el.dataset.id);
    const month = el.dataset.month || calMonth[t.id] || c.today.slice(0, 7);
    calMonth[t.id] = month;
    const uses = new Set(S.useDates(c.s, t.id));
    const cravings = new Set(c.s.substanceLog.filter(x => x.trackerId === t.id && x.kind === 'craving').map(x => x.date));
    const html = `${calendar(month, d => {
      const st = S.dayStatus(t, uses, cravings, d, c.today);
      return { cls: `${st}${cravings.has(d) ? ' craving' : ''}${d === c.today ? ' is-today' : ''}`, title: st };
    }, { navAct: 'sobrietyCalendar', navData: `data-id="${t.id}"` })}
      <p class="tiny muted legend"><i class="mk clear"></i> ${t.mode === 'track' ? 'Use-free' : 'Sober'} <i class="mk use"></i> Used <i class="mk craving"></i> Craving</p>`;
    if (el.dataset.month && document.querySelector('.sheet .cal')) document.querySelector('.sheet-body').innerHTML = html;
    else openSheet(`${t.name} calendar`, html);
  },
  editTracker(el, e, c) {
    const t = el.dataset.id ? trackerOf(c, el.dataset.id) : null;
    const v = t || L.tracker('', '', c.today);
    openSheet(t ? t.name : 'Track a substance', `<form data-form="saveTracker" data-id="${t ? t.id : ''}" class="stack">
      <label class="field"><span>Name</span><input name="name" value="${esc(v.name)}" required maxlength="40" placeholder="e.g. Cocaine, Nicotine"></label>
      <div class="field"><span>Your aim</span>${chips('mode', [['abstain', 'Stop completely'], ['track', 'Track and reduce']], v.mode)}</div>
      <label class="field"><span>Weekly limit (track and reduce only, optional)</span><input type="number" name="weeklyLimit" min="0" max="7" inputmode="numeric" value="${v.weeklyLimit ?? ''}" placeholder="Days per week"></label>
      <label class="field"><span>Counting from</span><input type="date" name="start" value="${v.start}" max="${c.today}" required></label>
      <label class="field"><span>Typical weekly spend (${esc(c.s.settings.currency)}), optional</span><input type="number" name="weeklySpend" inputmode="decimal" min="0" step="0.01" value="${v.weeklySpend || ''}" placeholder="0"></label>
      <label class="field"><span>Why this matters to you (optional)</span><textarea name="reasons" rows="3" placeholder="Shown when you log a craving">${esc(v.reasons)}</textarea></label>
      ${t ? `<label class="toggle"><input type="checkbox" name="enabled" ${t.enabled ? 'checked' : ''}><span>Show this tracker</span></label>` : ''}
      <button class="btn primary">${t ? 'Save' : 'Start tracking'}</button>
      ${t ? `<button type="button" class="btn ghost danger-text" data-act="deleteTracker" data-id="${t.id}">${icon('trash')} Delete tracker and its history</button>` : ''}
    </form>`);
    document.querySelector('.sheet .chips').dataset.required = '1';
  },
  deleteTracker(el, e, c) {
    const t = trackerOf(c, el.dataset.id);
    const idx = c.s.sobriety.indexOf(t);
    const log = c.s.substanceLog.filter(x => x.trackerId === t.id);
    closeSheet();
    c.update(s => { s.sobriety = s.sobriety.filter(x => x.id !== t.id); s.substanceLog = s.substanceLog.filter(x => x.trackerId !== t.id); });
    toast('Tracker deleted', () => c.update(s => { s.sobriety.splice(idx, 0, t); s.substanceLog.push(...log); }));
  },
};

export const forms = {
  saveEvent(data, f, c) {
    if (!isKey(data.date) || diffDays(data.date, c.today) < 0) { toast('Pick a date that is not in the future.'); return; }
    const { tracker: trackerId, kind, id } = f.dataset;
    const fields = {
      date: data.date, trigger: (data.trigger || '').trim(), note: (data.note || '').trim(),
      ...(kind === 'use' ? { amount: (data.amount || '').trim() } : {}),
      ...(kind === 'craving' ? { intensity: data.intensity ? Number(data.intensity) : null, resisted: !!data.resisted } : {}),
    };
    c.update(s => {
      if (id) Object.assign(s.substanceLog.find(x => x.id === id), fields);
      else {
        // A use replaces today's "clear" marker for that day.
        if (kind === 'use') s.substanceLog = s.substanceLog.filter(x => !(x.trackerId === trackerId && x.date === data.date && x.kind === 'clear'));
        s.substanceLog.push({ id: L.uid(), trackerId, kind, at: new Date().toISOString(), ...fields });
      }
    });
    closeSheet();
    if (id) toast('Saved');
    else if (kind === 'craving') toast(fields.resisted ? 'Logged. You rode that one out.' : 'Logged. Noticing it is how patterns change.');
    else toast('Logged honestly. Tomorrow is a fresh start.');
  },
  saveTracker(data, f, c) {
    if (!isKey(data.start) || diffDays(data.start, c.today) < 0) { toast('Start date cannot be in the future.'); return; }
    const name = (data.name || '').trim();
    if (!name) return;
    const fields = {
      name, start: data.start, mode: data.mode === 'track' ? 'track' : 'abstain',
      weeklyLimit: data.weeklyLimit === '' || data.weeklyLimit == null ? null : Math.max(0, Math.min(7, Math.round(Number(data.weeklyLimit)))),
      weeklySpend: Math.max(0, Number(data.weeklySpend) || 0), reasons: (data.reasons || '').trim(),
    };
    c.update(s => {
      if (f.dataset.id) Object.assign(s.sobriety.find(x => x.id === f.dataset.id), fields, { enabled: !!data.enabled });
      else s.sobriety.push(L.tracker(`t-${L.uid()}`, name, data.start, fields));
    });
    closeSheet();
    toast('Saved');
  },
};

