// Journal & wellbeing: quick emotional check-ins, entries (searchable), mood calendar, trends.
import { esc, icon, toast, openSheet, closeSheet, chips, scaleChips, calendar, bars } from '../ui.js';
import { formatLong, formatShort, dayInitial, diffDays } from '../dates.js';
import * as L from '../logic.js';
import * as I from '../insights.js';

let filter = 'all';
let calMonth = null;
let calDay = null;
let trendDays = 7;
const SLEEP = ['Terrible', 'Poor', 'Okay', 'Good', 'Great'];
export const TAGS = ['Calm', 'Grateful', 'Proud', 'Anxious', 'Irritable', 'Tired', 'Lonely', 'Overwhelmed', 'Bored', 'Restless'];
const PROMPTS = ['What went well today?', 'What was difficult?', 'What triggered a strong emotional reaction?', 'What could I have handled differently?', 'What am I proud of?', 'What would make tomorrow better?'];
const KIND_LABEL = Object.fromEntries(L.JOURNAL_KINDS);

// ---------- Quick emotional check-in (also used on Today) ----------
export function quickMood(c, { title = 'How are you feeling?' } = {}) {
  const m = L.currentMood(c.s, c.today);
  const todays = c.s.moodLog.filter(x => x.date === c.today);
  const last = todays[todays.length - 1];
  const time = last ? new Date(last.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
  return `<section class="card" data-card="mood">
    <div class="card-head"><h3>${title}</h3>${last ? `<span class="muted small">${todays.length > 1 ? `${todays.length} today · ` : ''}${time}</span>` : ''}</div>
    <div class="mood-row">${L.MOODS.map((label, i) => `<button class="mood ${m === i + 1 ? 'on' : ''}" data-act="setMood" data-v="${i + 1}" aria-pressed="${m === i + 1}">
      <span class="mood-dot m${i + 1}"></span><span>${label}</span></button>`).join('')}</div>
    ${last ? `<button class="link small more-link" data-act="moodDetails" data-id="${last.id}">${last.energy || last.stress || last.motivation || last.tags.length || last.note ? 'Edit details' : 'Add energy, stress, what\'s going on'}</button>` : ''}
  </section>`;
}

function moodSheet(c, entry) {
  const v = entry || { mood: null, energy: null, stress: null, motivation: null, tags: [], note: '' };
  openSheet('Check-in', `<form data-form="saveMood" data-id="${entry ? entry.id : ''}" class="stack">
    <div class="field"><span>Mood</span>${chips('mood', L.MOODS.map((m, i) => [i + 1, m]), v.mood)}</div>
    <div class="field"><span>Energy</span>${scaleChips('energy', v.energy, 'Drained', 'Energised')}</div>
    <div class="field"><span>Stress</span>${scaleChips('stress', v.stress, 'Calm', 'Very stressed')}</div>
    <div class="field"><span>Motivation</span>${scaleChips('motivation', v.motivation, 'None', 'Driven')}</div>
    <div class="field"><span>Right now I feel (optional)</span><div class="chips">${TAGS.map(t => `<label class="chip check-chip"><input type="checkbox" name="tag" value="${t}" ${v.tags.includes(t) ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></div>
    <label class="field"><span>What's going on? (optional)</span><textarea name="note" rows="2">${esc(v.note)}</textarea></label>
    <button class="btn primary">Save</button>
    ${entry ? `<button type="button" class="btn ghost danger-text" data-act="deleteMood" data-id="${entry.id}">${icon('trash')} Delete check-in</button>` : ''}
  </form>`);
  document.querySelector('.sheet .chips').dataset.required = '1';
}

// ---------- Entries ----------
function checkinCards(date, ci) {
  const parts = [];
  if (ci.morning) parts.push(`<a class="entry ci" href="#/checkin/morning/${date}" data-text="${esc(JSON.stringify(ci.morning).toLowerCase())}"><span class="entry-kind">${icon('sun', 'tiny-ic')} Morning check-in</span>
    <span class="entry-text">${[ci.morning.sleep ? `Slept: ${SLEEP[ci.morning.sleep - 1]}` : '', ci.morning.mood ? `Feeling: ${L.MOODS[ci.morning.mood - 1]}` : '', ci.morning.energy ? `Energy ${ci.morning.energy}/5` : '', ci.morning.commitments ? esc(ci.morning.commitments) : ''].filter(Boolean).join(' · ')}</span></a>`);
  if (ci.evening) {
    const e = ci.evening;
    parts.push(`<a class="entry ci" href="#/checkin/evening/${date}" data-text="${esc(JSON.stringify(e).toLowerCase())}"><span class="entry-kind">${icon('moon', 'tiny-ic')} Evening check-in</span>
    <span class="entry-text">${esc([e.day && `Day: ${L.MOODS[e.day - 1]}`, e.wentWell && `Went well: ${e.wentWell}`, e.difficult && `Difficult: ${e.difficult}`, e.proud && `Proud: ${e.proud}`, e.improve && `Tomorrow: ${e.improve}`].filter(Boolean).join(' · ')) || 'Saved'}</span></a>`);
  }
  return parts.join('');
}

function moodCards(c, date) {
  return c.s.moodLog.filter(m => m.date === date).reverse().map(m => `<button class="entry ci" data-act="moodDetails" data-id="${m.id}" data-text="${esc([L.MOODS[m.mood - 1], ...m.tags, m.note].join(' ').toLowerCase())}">
    <span class="entry-kind">${new Date(m.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} · ${L.MOODS[m.mood - 1]}</span>
    ${m.tags.length || m.note || m.energy || m.stress ? `<span class="entry-text">${esc([m.tags.join(', '), m.energy && `Energy ${m.energy}/5`, m.stress && `Stress ${m.stress}/5`, m.note].filter(Boolean).join(' · '))}</span>` : ''}</button>`).join('');
}

function dayBlock(c, d) {
  const showJ = filter !== 'checkins';
  const showC = filter === 'all' || filter === 'checkins';
  const entries = showJ ? c.s.journal.filter(j => j.date === d && (filter === 'all' || filter === j.kind)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : [];
  const html = entries.map(j => `<button class="entry" data-act="editEntry" data-id="${j.id}" data-text="${esc(j.text.toLowerCase())}">
      ${j.kind !== 'journal' ? `<span class="entry-kind k-${j.kind}">${KIND_LABEL[j.kind]}</span>` : ''}<span class="entry-text">${esc(j.text)}</span></button>`).join('')
    + (showC ? checkinCards(d, c.s.checkins[d] || {}) + moodCards(c, d) : '');
  return html ? `<section class="day" data-day="${d}"><h3 class="day-head">${formatLong(d)}</h3>${html}</section>` : '';
}

function entriesView(c) {
  const dates = new Set(c.s.journal.map(j => j.date));
  for (const d of Object.keys(c.s.checkins)) dates.add(d);
  for (const m of c.s.moodLog) dates.add(m.date);
  const html = [...dates].sort().reverse().map(d => dayBlock(c, d)).join('');
  return `<div class="search"><input type="search" placeholder="Search your journal" data-input="journalSearch" aria-label="Search journal" autocomplete="off"></div>
    <div class="chips filter">${[['all', 'All'], ...L.JOURNAL_KINDS, ['checkins', 'Check-ins']].map(([k, l]) =>
      `<button class="chip ${filter === k ? 'on' : ''}" data-act="journalFilter" data-v="${k}">${l}</button>`).join('')}</div>
    <div class="entries">${html || '<p class="empty center">Nothing here yet. Tap + to write, or tap a mood above.</p>'}</div>
    <p class="empty center no-results" hidden>No matches.</p>`;
}

function calendarView(c) {
  const month = calMonth || c.today.slice(0, 7);
  const cal = calendar(month, d => {
    if (diffDays(d, c.today) < 0) return { cls: 'future' };
    const sum = I.daySummary(c.s, d);
    const has = sum.count || c.s.journal.some(j => j.date === d);
    return { cls: `${sum.mood ? `mood m${Math.round(sum.mood)}` : ''} ${has ? 'has' : ''} ${d === calDay ? 'sel' : ''} ${d === c.today ? 'is-today' : ''}`, act: 'pickDay', title: sum.mood ? L.MOODS[Math.round(sum.mood) - 1] : '' };
  }, { navAct: 'journalMonth' });
  const prevFilter = filter;
  filter = 'all';
  const day = calDay ? dayBlock(c, calDay) || `<p class="empty">Nothing logged on ${formatLong(calDay)}.</p>` : '<p class="tiny muted">Tap a day to see it. Colour shows average mood.</p>';
  filter = prevFilter;
  return `<section class="card">${cal}</section>${day}`;
}

function trendsView(c) {
  const t = I.trend(c.s, c.today, trendDays);
  const fmt = v => (v == null ? '–' : String(Math.round(v * 10) / 10));
  const kinds = {};
  for (const j of c.s.journal) if (diffDays(j.date, c.today) < trendDays) kinds[j.kind] = (kinds[j.kind] || 0) + 1;
  const tagCount = {};
  for (const m of c.s.moodLog) if (diffDays(m.date, c.today) < trendDays) for (const tg of m.tags) tagCount[tg] = (tagCount[tg] || 0) + 1;
  const topTags = Object.entries(tagCount).sort((a, b) => b[1] - a[1]).slice(0, 4);
  return `<div class="chips filter">${[[7, 'Last 7 days'], [30, 'Last 30 days']].map(([n, l]) => `<button class="chip ${trendDays === n ? 'on' : ''}" data-act="trendRange" data-v="${n}">${l}</button>`).join('')}</div>
    <section class="card"><div class="card-head"><h3>Mood</h3><span class="muted small">${t.logged}/${trendDays} days logged</span></div>
      ${bars(t.days.map((d, i) => ({ label: trendDays === 7 ? dayInitial(d.date) : (i % 5 === 0 ? formatShort(d.date).split(' ')[0] : ''), value: d.mood, cls: d.mood == null ? 'empty-bar' : '' })), 5, { height: 90 })}
      <p class="tiny muted">Average of everything you logged each day, 1 (awful) to 5 (great).</p></section>
    <section class="card"><h3>Averages</h3><div class="stats four">
      <div><b data-test="avg-mood">${fmt(t.mood)}</b><span>Mood</span></div>
      <div><b>${fmt(t.energy)}</b><span>Energy</span></div>
      <div><b>${fmt(t.stress)}</b><span>Stress</span></div>
      <div><b>${fmt(t.motivation)}</b><span>Motivation</span></div>
      <div><b>${fmt(t.sleep)}</b><span>Sleep</span></div>
    </div><p class="tiny muted">Patterns, not grades. A low week is information, not failure.</p></section>
    ${topTags.length || Object.keys(kinds).length ? `<section class="card"><h3>What came up</h3>
      ${topTags.length ? `<p class="small">${topTags.map(([k, n]) => `${esc(k)} ×${n}`).join(' · ')}</p>` : ''}
      ${Object.keys(kinds).length ? `<p class="small muted">${Object.entries(kinds).map(([k, n]) => `${KIND_LABEL[k]} entries: ${n}`).join(' · ')}</p>` : ''}</section>` : ''}`;
}

export function render(c) {
  const tab = ['calendar', 'trends'].includes(c.route.params[0]) ? c.route.params[0] : 'entries';
  return `<header class="page-head"><div><h1>Journal</h1><p class="muted">${icon('lock', 'tiny-ic')} Private. Stored only on this device.</p></div>
    <button class="icon-btn solid" data-act="newEntry" aria-label="New entry">${icon('plus')}</button></header>
    ${quickMood(c, { title: 'Right now' })}
    <div class="seg three" role="tablist">${[['entries', 'Entries'], ['calendar', 'Calendar'], ['trends', 'Trends']].map(([id, l]) =>
      `<a href="#/journal/${id}" role="tab" class="${tab === id ? 'on' : ''}" aria-selected="${tab === id}">${l}</a>`).join('')}</div>
    ${tab === 'calendar' ? calendarView(c) : tab === 'trends' ? trendsView(c) : entriesView(c)}`;
}

function entrySheet(c, j) {
  openSheet(j ? 'Edit entry' : 'New entry', `<form data-form="saveEntry" data-id="${j ? j.id : ''}" class="stack">
    ${chips('kind', L.JOURNAL_KINDS, j ? j.kind : 'journal')}
    ${j ? '' : `<div class="prompts"><span class="tiny muted">Need a prompt? Tap one.</span><div class="chips">${PROMPTS.map(p => `<button type="button" class="chip small-chip" data-act="usePrompt" data-v="${esc(p)}">${esc(p)}</button>`).join('')}</div></div>`}
    <textarea name="text" rows="8" required placeholder="${j ? '' : 'Write freely. No one else will see this.'}" aria-label="Entry">${esc(j ? j.text : '')}</textarea>
    <label class="field"><span>Date</span><input type="date" name="date" value="${j ? j.date : c.today}" max="${c.today}" required></label>
    <button class="btn primary">Save</button>
    ${j ? `<button type="button" class="btn ghost danger-text" data-act="deleteEntry" data-id="${j.id}">${icon('trash')} Delete entry</button>` : ''}
  </form>`);
  document.querySelector('.sheet .chips').dataset.required = '1';
}

export const actions = {
  journalFilter(el, e, c) { filter = el.dataset.v; c.render(); },
  journalSearch(el) {
    const q = el.value.trim().toLowerCase();
    let any = false;
    document.querySelectorAll('.entries .day').forEach(day => {
      let shown = 0;
      day.querySelectorAll('[data-text]').forEach(x => { const ok = !q || x.dataset.text.includes(q); x.hidden = !ok; if (ok) shown++; });
      day.hidden = !shown; if (shown) any = true;
    });
    const nr = document.querySelector('.no-results');
    if (nr) nr.hidden = any || !q;
  },
  journalMonth(el, e, c) { calMonth = el.dataset.month; c.render(); },
  pickDay(el, e, c) { calDay = el.dataset.day === calDay ? null : el.dataset.day; c.render(); },
  trendRange(el, e, c) { trendDays = Number(el.dataset.v); c.render(); },
  newEntry(el, e, c) { entrySheet(c, null); },
  editEntry(el, e, c) { entrySheet(c, c.s.journal.find(j => j.id === el.dataset.id)); },
  usePrompt(el) {
    const ta = document.querySelector('.sheet textarea[name="text"]');
    ta.value = (ta.value ? ta.value.replace(/\s*$/, '\n\n') : '') + el.dataset.v + '\n';
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  },
  deleteEntry(el, e, c) {
    const j = c.s.journal.find(x => x.id === el.dataset.id);
    const idx = c.s.journal.indexOf(j);
    closeSheet();
    c.update(s => { s.journal = s.journal.filter(x => x.id !== j.id); });
    toast('Entry deleted', () => c.update(s => { s.journal.splice(idx, 0, j); }));
  },
  // One tap = one timestamped reading. Re-tapping within 30 minutes adjusts it instead of adding another.
  setMood(el, e, c) {
    const v = Number(el.dataset.v);
    const now = new Date();
    const last = [...c.s.moodLog].reverse().find(m => m.date === c.today);
    const recent = last && now - new Date(last.at) < 30 * 60000;
    c.update(s => {
      if (recent) {
        const x = s.moodLog.find(m => m.id === last.id);
        if (x.mood === v && !x.note && !x.tags.length && !x.energy && !x.stress && !x.motivation) s.moodLog = s.moodLog.filter(m => m.id !== last.id);
        else x.mood = v;
      } else s.moodLog.push({ id: L.uid(), date: c.today, at: now.toISOString(), mood: v, energy: null, stress: null, motivation: null, tags: [], note: '' });
    });
  },
  moodDetails(el, e, c) { moodSheet(c, c.s.moodLog.find(m => m.id === el.dataset.id)); },
  deleteMood(el, e, c) {
    const m = c.s.moodLog.find(x => x.id === el.dataset.id);
    closeSheet();
    c.update(s => { s.moodLog = s.moodLog.filter(x => x.id !== m.id); });
    toast('Check-in deleted', () => c.update(s => { s.moodLog.push(m); s.moodLog.sort((a, b) => a.at.localeCompare(b.at)); }));
  },
};

export const forms = {
  saveEntry(data, f, c) {
    const text = (data.text || '').trim();
    if (!text) { toast('Write something first.'); return; }
    const now = new Date().toISOString();
    const kind = L.JOURNAL_KINDS.some(k => k[0] === data.kind) ? data.kind : 'journal';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(data.date) ? data.date : c.today;
    c.update(s => {
      if (f.dataset.id) Object.assign(s.journal.find(x => x.id === f.dataset.id), { text, kind, date, updatedAt: now });
      else s.journal.unshift({ id: L.uid(), date, kind, text, createdAt: now, updatedAt: now });
    });
    closeSheet();
    toast('Saved');
  },
  saveMood(data, f, c) {
    const n = v => (v ? Number(v) : null);
    if (!data.mood) { toast('Pick a mood.'); return; }
    const fields = { mood: n(data.mood), energy: n(data.energy), stress: n(data.stress), motivation: n(data.motivation),
      tags: [...f.querySelectorAll('input[name="tag"]:checked')].map(x => x.value), note: (data.note || '').trim() };
    c.update(s => {
      const x = f.dataset.id && s.moodLog.find(m => m.id === f.dataset.id);
      if (x) Object.assign(x, fields);
      else s.moodLog.push({ id: L.uid(), date: c.today, at: new Date().toISOString(), ...fields });
    });
    closeSheet();
    toast('Saved');
  },
};
