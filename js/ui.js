// Shared UI helpers: escaping, icons, sheets, toasts, confirmations.

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const P = {
  today: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  tasks: '<path d="M9 11l3 3L21 5"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>',
  track: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  goals: '<path d="M4 22V4"/><path d="M4 4h12l-2 4 2 4H4"/>',
  journal: '<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5z"/><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  battery: '<rect x="2" y="7" width="17" height="10" rx="2"/><path d="M22 11v2"/><path d="M6 11v2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  star: '<path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"/>',
  chev: '<path d="m9 6 6 6-6 6"/>',
  back: '<path d="m15 6-6 6 6 6"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
};

export function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
}

export function plural(n, one, many = one + 's') { return `${n} ${n === 1 ? one : many}`; }

export function money(n, cur) {
  return cur + (Math.round(n * 100) / 100).toLocaleString('en-GB', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
}

export function ring(progress, size = 64, stroke = 6) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" class="ring-bg" fill="none"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" class="ring-fg" fill="none"
      stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.min(1, Math.max(0, progress)))}" stroke-linecap="round"
      transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>`;
}

// ---------- Bottom sheet ----------
const sheetRoot = () => document.getElementById('sheet-root');

export function openSheet(title, bodyHtml, { onOpen } = {}) {
  const root = sheetRoot();
  root.innerHTML = `<div class="sheet-backdrop" data-act="closeSheet"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-grab"></div>
      <div class="sheet-head"><h2>${esc(title)}</h2>
        <button class="icon-btn" data-act="closeSheet" aria-label="Close">${icon('x')}</button></div>
      <div class="sheet-body">${bodyHtml}</div>
    </div>`;
  root.classList.add('open');
  document.body.classList.add('sheet-open');
  if (onOpen) onOpen(root);
}

export function closeSheet() {
  const root = sheetRoot();
  if (!root.classList.contains('open')) return;
  root.classList.remove('open');
  root.innerHTML = '';
  document.body.classList.remove('sheet-open');
}

export function sheetOpen() { return sheetRoot().classList.contains('open'); }

// ---------- Confirm (custom, never a browser dialog) ----------
let pendingConfirm = null;
export function confirmSheet(title, message, confirmLabel, onConfirm, { danger = true, typed = null } = {}) {
  pendingConfirm = onConfirm;
  openSheet(title, `<p class="muted">${esc(message)}</p>
    ${typed ? `<label class="field"><span>Type <b>${esc(typed)}</b> to confirm</span><input id="confirm-typed" autocomplete="off" autocapitalize="characters"></label>` : ''}
    <div class="row-btns">
      <button class="btn ghost" data-act="closeSheet">Cancel</button>
      <button class="btn ${danger ? 'danger' : 'primary'}" data-act="confirmYes" data-typed="${esc(typed || '')}">${esc(confirmLabel)}</button>
    </div>`);
}
export function runConfirm(el) {
  const typed = el.dataset.typed;
  if (typed) {
    const v = (document.getElementById('confirm-typed')?.value || '').trim().toUpperCase();
    if (v !== typed) { toast(`Type ${typed} to confirm.`); return; }
  }
  const fn = pendingConfirm; pendingConfirm = null;
  closeSheet();
  if (fn) fn();
}

// ---------- Toast with optional undo ----------
let toastTimer = null;
let toastUndo = null;
export function toast(message, undo = null) {
  const el = document.getElementById('toast');
  toastUndo = undo;
  el.innerHTML = `<span>${esc(message)}</span>${undo ? '<button data-act="toastUndo">Undo</button>' : ''}`;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.classList.remove('show'); toastUndo = null; }, undo ? 6000 : 2600);
}
export function runToastUndo() {
  const fn = toastUndo; toastUndo = null;
  document.getElementById('toast').classList.remove('show');
  if (fn) fn();
}

export function chips(name, options, selected, { act = null } = {}) {
  return `<div class="chips" role="radiogroup">${options.map(o => {
    const [v, label] = Array.isArray(o) ? o : [o, o];
    const on = String(v) === String(selected);
    return `<button type="button" class="chip ${on ? 'on' : ''}" role="radio" aria-checked="${on}" data-chip="${esc(name)}" data-value="${esc(v)}"${act ? ` data-act="${act}"` : ''}>${esc(label)}</button>`;
  }).join('')}</div><input type="hidden" name="${esc(name)}" value="${esc(selected ?? '')}">`;
}

// Generic chip-group behaviour inside forms: clicking selects (click again to clear).
export function handleChip(el) {
  const group = el.closest('.chips');
  const hidden = group.nextElementSibling;
  const already = el.classList.contains('on');
  group.querySelectorAll('.chip').forEach(c => { c.classList.remove('on'); c.setAttribute('aria-checked', 'false'); });
  if (already && el.dataset.clearable !== 'false' && !group.dataset.required) { hidden.value = ''; }
  else { el.classList.add('on'); el.setAttribute('aria-checked', 'true'); hidden.value = el.dataset.value; }
  hidden.dispatchEvent(new Event('change', { bubbles: true }));
}

// ---------- Month calendar (Monday first) ----------
// cell(dateKey) returns { cls, act, title } for each day.
export function calendar(month, cell, { navAct, navData = '' } = {}) {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const name = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  let cells = '';
  for (let i = 0; i < lead; i++) cells += '<span class="cal-cell blank"></span>';
  for (let d = 1; d <= days; d++) {
    const k = `${month}-${String(d).padStart(2, '0')}`;
    const c = cell(k) || {};
    cells += `<${c.act ? 'button' : 'span'} class="cal-cell ${c.cls || ''}" ${c.act ? `data-act="${c.act}" data-day="${k}"` : ''} ${c.title ? `title="${esc(c.title)}"` : ''} data-date="${k}"><span>${d}</span></${c.act ? 'button' : 'span'}>`;
  }
  return `<div class="cal">
    <div class="cal-head">
      <button class="icon-btn small" data-act="${navAct}" data-month="${prev}" ${navData} aria-label="Previous month">${icon('back')}</button>
      <b>${name}</b>
      <button class="icon-btn small" data-act="${navAct}" data-month="${next}" ${navData} aria-label="Next month">${icon('chev')}</button>
    </div>
    <div class="cal-grid">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<span class="cal-dow">${x}</span>`).join('')}${cells}</div>
  </div>`;
}

// Simple bar chart. values: [{ label, value (0..max) | null, cls }]
export function bars(values, max, { height = 72 } = {}) {
  return `<div class="bars" style="grid-template-columns:repeat(${values.length},1fr);gap:${values.length > 14 ? 3 : 8}px">${values.map(v => `<div class="bar-col ${v.cls || ''}">
    <div class="bar" style="height:${height}px"><div class="bar-fill" style="height:${v.value == null ? 0 : Math.round(Math.min(1, v.value / max) * 100)}%"></div></div>
    <span class="bar-day">${esc(v.label)}</span></div>`).join('')}</div>`;
}

export function sparkline(points, { w = 280, h = 56 } = {}) {
  if (points.length < 2) return '';
  const min = Math.min(...points), max = Math.max(...points);
  const span = max - min || 1;
  const xy = points.map((p, i) => `${(i / (points.length - 1) * (w - 8) + 4).toFixed(1)},${(h - 4 - (p - min) / span * (h - 8)).toFixed(1)}`);
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${xy.join(' ')}" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

// 1-5 scale picker used for energy, stress, motivation.
export function scaleChips(name, value, low, high) {
  return `<div class="scale">${chips(name, [1, 2, 3, 4, 5].map(n => [n, String(n)]), value)}<div class="scale-ends tiny muted"><span>${esc(low)}</span><span>${esc(high)}</span></div></div>`;
}

export function celebrate(title, text) {
  openSheet('', `<div class="celebrate"><div class="celebrate-ring">${icon('check')}</div><h2>${esc(title)}</h2><p class="muted">${esc(text)}</p>
    <button class="btn primary" data-act="closeSheet">Thanks</button></div>`);
}
