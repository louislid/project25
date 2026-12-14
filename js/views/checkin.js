// Morning and evening check-ins. Top section is taps only (under 30 seconds); everything else is optional.
import { esc, icon, toast, chips, scaleChips } from '../ui.js';
import { formatLong, isKey, diffDays } from '../dates.js';
import * as L from '../logic.js';
import { newTask } from './tasks.js';

const SLEEP = [[1, 'Terrible'], [2, 'Poor'], [3, 'Okay'], [4, 'Good'], [5, 'Great']];
const MOOD = L.MOODS.map((m, i) => [i + 1, m]);
const KEPT = [['yes', 'Yes'], ['partly', 'Partly'], ['no', 'No']];
export const REFLECT = [
  ['wentWell', 'What went well today?'],
  ['difficult', 'What was difficult?'],
  ['trigger', 'What triggered a strong emotional reaction?'],
  ['differently', 'What could I have handled differently?'],
  ['proud', 'What am I proud of?'],
  ['improve', 'What would make tomorrow better?'],
];

function soberRows(c, date) {
  const list = c.s.sobriety.filter(t => t.enabled && diffDays(t.start, date) >= 0);
  if (!list.length) return '';
  return `<div class="field"><span>Today, were you clear of…</span>${list.map(t => {
    const ev = c.s.substanceLog.filter(e => e.trackerId === t.id && e.date === date);
    const v = ev.some(e => e.kind === 'use') ? 'use' : ev.some(e => e.kind === 'clear') ? 'clear' : '';
    return `<div class="sober-q"><span class="small">${esc(t.name)}</span>${chips(`sober_${t.id}`, [['clear', 'Clear'], ['use', 'Used']], v)}</div>`;
  }).join('')}</div>`;
}

export function render(c) {
  const [kind = 'morning', dateParam] = c.route.params;
  const date = isKey(dateParam) && diffDays(dateParam, c.today) >= 0 ? dateParam : c.today;
  const isToday = date === c.today;
  const ci = (c.s.checkins[date] || {})[kind] || {};
  const head = `<header class="page-head"><div><a href="#/${isToday ? 'today' : 'journal'}" class="back">${icon('back')} Back</a>
    <h1>${kind === 'evening' ? 'Evening' : 'Morning'} check-in</h1><p class="muted">${formatLong(date)} · every question is optional</p></div></header>`;
  if (kind === 'evening') {
    const anyReflect = REFLECT.some(([k]) => ci[k]);
    return `${head}<form data-form="saveCheckin" data-kind="evening" data-date="${date}" class="stack card">
      <div class="field"><span>How was your day?</span>${chips('day', MOOD, ci.day)}</div>
      <div class="field"><span>Did you keep your commitments?</span>${chips('kept', KEPT, ci.kept)}</div>
      <div class="field"><span>Energy</span>${scaleChips('energy', ci.energy, 'Drained', 'Energised')}</div>
      <div class="field"><span>Stress</span>${scaleChips('stress', ci.stress, 'Calm', 'Very stressed')}</div>
      ${soberRows(c, date)}
      <details class="reflect" ${anyReflect ? 'open' : ''}><summary>Reflect (optional)</summary>
        <div class="stack">${REFLECT.map(([k, q]) => `<label class="field"><span>${q}</span><textarea name="${k}" rows="2">${esc(ci[k])}</textarea></label>`).join('')}</div>
      </details>
      <button class="btn primary">Save check-in</button></form>`;
  }
  const pr = isToday ? L.priorities(c.s, c.today) : [];
  return `${head}<form data-form="saveCheckin" data-kind="morning" data-date="${date}" class="stack card">
    <div class="field"><span>How did you sleep?</span>${chips('sleep', SLEEP, ci.sleep)}</div>
    <div class="field"><span>How are you feeling?</span>${chips('mood', MOOD, ci.mood)}</div>
    <div class="field"><span>Energy</span>${scaleChips('energy', ci.energy, 'Drained', 'Energised')}</div>
    <div class="field"><span>Motivation</span>${scaleChips('motivation', ci.motivation, 'None', 'Driven')}</div>
    <details class="reflect" ${isToday && !pr.length && !ci.commitments ? 'open' : ''}><summary>Priorities and commitments</summary><div class="stack">
    ${isToday ? `<div class="field"><span>Your three priorities</span>
      ${[0, 1, 2].map(i => `<input name="p${i}" value="${esc(pr[i]?.title || '')}" data-task="${pr[i]?.id || ''}" placeholder="Priority ${i + 1}" maxlength="140">`).join('')}
      <span class="tiny muted">These become today's priorities in Tasks.</span></div>` : ''}
    <label class="field"><span>What are you committing to today?</span><textarea name="commitments" rows="2" placeholder="e.g. No alcohol. Gym after work. In bed by 23:30.">${esc(ci.commitments)}</textarea></label>
    </div></details>
    <button class="btn primary">Save check-in</button></form>`;
}

export const forms = {
  saveCheckin(data, f, c) {
    const { kind, date } = f.dataset;
    const n = v => (v ? Number(v) : null);
    const t = v => (v || '').trim();
    const at = new Date().toISOString();
    c.update(s => {
      const ci = s.checkins[date] = s.checkins[date] || {};
      if (kind === 'morning') {
        ci.morning = { sleep: n(data.sleep), mood: n(data.mood), energy: n(data.energy), motivation: n(data.motivation), commitments: t(data.commitments), at };
        if (date === c.today) {
          [0, 1, 2].forEach(i => {
            const input = f.querySelector(`[name="p${i}"]`);
            const title = t(data[`p${i}`]);
            const existing = input.dataset.task && s.tasks.find(x => x.id === input.dataset.task);
            if (existing) { if (title) existing.title = title; else existing.priority = null; }
            else if (title && L.priorities(s, c.today).length < L.MAX_PRIORITIES) s.tasks.push(newTask({ title, due: c.today, priority: c.today }, c.today));
          });
        }
      } else {
        ci.evening = { day: n(data.day), kept: data.kept || null, energy: n(data.energy), stress: n(data.stress), at };
        for (const [k] of REFLECT) ci.evening[k] = t(data[k]);
        // Sobriety answers feed the same log as the Track tab.
        for (const tr of s.sobriety) {
          const v = data[`sober_${tr.id}`];
          if (!v) continue;
          const has = kind => s.substanceLog.some(e => e.trackerId === tr.id && e.date === date && e.kind === kind);
          if (v === 'clear' && !has('clear') && !has('use')) s.substanceLog.push({ id: L.uid(), trackerId: tr.id, kind: 'clear', date, at, trigger: '', note: '' });
          if (v === 'use' && !has('use')) {
            s.substanceLog = s.substanceLog.filter(e => !(e.trackerId === tr.id && e.date === date && e.kind === 'clear'));
            s.substanceLog.push({ id: L.uid(), trackerId: tr.id, kind: 'use', date, at, trigger: '', note: 'Logged in evening check-in', amount: '' });
          }
        }
      }
    }, { rerender: false });
    toast(kind === 'morning' ? 'Morning check-in saved' : 'Evening check-in saved. Rest well.');
    c.go(date === c.today ? 'today' : 'journal');
  },
};
