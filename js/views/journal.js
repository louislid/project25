import { esc, icon, toast, openSheet, closeSheet, chips } from '../ui.js';
import { formatLong } from '../dates.js';
import * as L from '../logic.js';

let filter = 'all';
const SLEEP = ['Terrible', 'Poor', 'Okay', 'Good', 'Great'];

function checkinSummary(date, ci) {
  const parts = [];
  if (ci.morning) parts.push(`<a class="entry ci" href="#/checkin/morning/${date}"><span class="entry-kind">${icon('sun', 'tiny-ic')} Morning check-in</span>
    <span class="entry-text">${[ci.morning.sleep ? `Slept: ${SLEEP[ci.morning.sleep - 1]}` : '', ci.morning.mood ? `Feeling: ${L.MOODS[ci.morning.mood - 1]}` : '', ci.morning.commitments ? esc(ci.morning.commitments) : ''].filter(Boolean).join(' · ')}</span></a>`);
  if (ci.evening) parts.push(`<a class="entry ci" href="#/checkin/evening/${date}"><span class="entry-kind">${icon('moon', 'tiny-ic')} Evening check-in</span>
    <span class="entry-text">${esc([ci.evening.achieved, ci.evening.proud && `Proud: ${ci.evening.proud}`, ci.evening.improve && `Tomorrow: ${ci.evening.improve}`].filter(Boolean).join(' · ')) || 'Saved'}</span></a>`);
  return parts.join('');
}

export function render(c) {
  const entries = c.s.journal.filter(j => filter === 'all' || filter === j.kind);
  const byDate = {};
  if (filter !== 'checkins') for (const j of entries) (byDate[j.date] = byDate[j.date] || []).push(j);
  if (filter === 'all' || filter === 'checkins') for (const d of Object.keys(c.s.checkins)) if (c.s.checkins[d].morning || c.s.checkins[d].evening) byDate[d] = byDate[d] || [];
  const dates = Object.keys(byDate).sort().reverse();
  return `<header class="page-head"><div><h1>Journal</h1><p class="muted">${icon('lock', 'tiny-ic')} Private. Stored only on this device.</p></div>
    <button class="icon-btn solid" data-act="newEntry" aria-label="New entry">${icon('plus')}</button></header>
    <div class="chips filter">${[['all', 'All'], ['journal', 'Journal'], ['gratitude', 'Gratitude'], ['checkins', 'Check-ins']].map(([k, l]) =>
      `<button class="chip ${filter === k ? 'on' : ''}" data-act="journalFilter" data-v="${k}">${l}</button>`).join('')}</div>
    ${dates.length ? dates.map(d => `<section class="day"><h3 class="day-head">${formatLong(d)}</h3>
      ${(byDate[d] || []).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(j => `<button class="entry" data-act="editEntry" data-id="${j.id}">
        ${j.kind === 'gratitude' ? '<span class="entry-kind">Gratitude</span>' : ''}<span class="entry-text">${esc(j.text)}</span></button>`).join('')}
      ${filter === 'all' || filter === 'checkins' ? checkinSummary(d, c.s.checkins[d] || {}) : ''}
    </section>`).join('') : '<p class="empty center">Nothing here yet. Tap + to write.</p>'}`;
}

function entrySheet(c, j) {
  openSheet(j ? 'Edit entry' : 'New entry', `<form data-form="saveEntry" data-id="${j ? j.id : ''}" class="stack">
    ${chips('kind', [['journal', 'Journal'], ['gratitude', 'Gratitude']], j ? j.kind : 'journal')}
    <textarea name="text" rows="8" required placeholder="${j ? '' : 'Write freely. No one else will see this.'}" aria-label="Entry">${esc(j ? j.text : '')}</textarea>
    <label class="field"><span>Date</span><input type="date" name="date" value="${j ? j.date : c.today}" max="${c.today}" required></label>
    <button class="btn primary">Save</button>
    ${j ? `<button type="button" class="btn ghost danger-text" data-act="deleteEntry" data-id="${j.id}">${icon('trash')} Delete entry</button>` : ''}
  </form>`);
  document.querySelector('.sheet .chips').dataset.required = '1';
}

export const actions = {
  journalFilter(el, e, c) { filter = el.dataset.v; c.render(); },
  newEntry(el, e, c) { entrySheet(c, null); },
  editEntry(el, e, c) { entrySheet(c, c.s.journal.find(j => j.id === el.dataset.id)); },
  deleteEntry(el, e, c) {
    const j = c.s.journal.find(x => x.id === el.dataset.id);
    const idx = c.s.journal.indexOf(j);
    closeSheet();
    c.update(s => { s.journal = s.journal.filter(x => x.id !== j.id); });
    toast('Entry deleted', () => c.update(s => { s.journal.splice(idx, 0, j); }));
  },
};

export const forms = {
  saveEntry(data, f, c) {
    const text = (data.text || '').trim();
    if (!text) { toast('Write something first.'); return; }
    const now = new Date().toISOString();
    const kind = data.kind === 'gratitude' ? 'gratitude' : 'journal';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(data.date) ? data.date : c.today;
    c.update(s => {
      if (f.dataset.id) Object.assign(s.journal.find(x => x.id === f.dataset.id), { text, kind, date, updatedAt: now });
      else s.journal.unshift({ id: L.uid(), date, kind, text, createdAt: now, updatedAt: now });
    });
    closeSheet();
    toast('Saved');
  },
};
