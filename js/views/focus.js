// Focus timer. Stores an end timestamp (not a ticking counter) so it stays correct
// if the phone locks or the app is backgrounded.
import { esc, icon, ring, toast, closeSheet } from '../ui.js';

const KEY = 'project25.focus';
let tick = null;

function load() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (_) { return null; } }
function store(v) { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); }

function fmt(ms) {
  const t = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

export function renderOverlay() {
  const root = document.getElementById('focus-root');
  const f = load();
  if (!f) { root.innerHTML = ''; root.classList.remove('open'); clearInterval(tick); tick = null; return; }
  const left = f.paused ? f.remaining : f.end - Date.now();
  const done = left <= 0;
  root.classList.add('open');
  root.innerHTML = `<div class="focus">
    <p class="eyebrow">Focus</p>
    <h2>${esc(f.title || 'Focus session')}</h2>
    ${f.step ? `<p class="muted">Next step: ${esc(f.step)}</p>` : ''}
    <div class="focus-ring">${ring(done ? 1 : 1 - left / f.total, 220, 10)}<span class="focus-time" data-test="focus-time">${done ? 'Done' : fmt(left)}</span></div>
    ${done ? `<p>Nice work. Take a short break.</p>
      <div class="row-btns"><button class="btn primary" data-act="focusStop">Finish</button></div>`
      : `<div class="row-btns">
        <button class="btn ghost" data-act="focusStop">Stop</button>
        <button class="btn primary" data-act="focusPause">${f.paused ? 'Resume' : 'Pause'}</button></div>`}
    <p class="tiny muted">Phone down. One thing only.</p></div>`;
  if (!done && !f.paused && !tick) tick = setInterval(renderOverlay, 1000);
  if ((done || f.paused) && tick) { clearInterval(tick); tick = null; }
}

export const actions = {
  startFocus(el, e, c) {
    const t = c.s.tasks.find(x => x.id === el.dataset.id);
    const step = t?.steps.find(s => !s.done)?.text || '';
    const mins = [10, 25, 45];
    document.querySelector('.sheet-body').innerHTML = `<p class="muted">How long?</p>
      <div class="row-btns">${mins.map(m => `<button class="btn soft" data-act="focusGo" data-min="${m}" data-title="${esc(t?.title || '')}" data-step="${esc(step)}">${m} min</button>`).join('')}</div>`;
  },
  focusGo(el) {
    const total = Number(el.dataset.min) * 60000;
    store({ title: el.dataset.title, step: el.dataset.step, total, end: Date.now() + total, paused: false });
    closeSheet();
    renderOverlay();
  },
  focusPause() {
    const f = load();
    if (!f) return;
    if (f.paused) { f.end = Date.now() + f.remaining; f.paused = false; delete f.remaining; }
    else { f.remaining = f.end - Date.now(); f.paused = true; }
    store(f);
    renderOverlay();
  },
  focusStop() {
    const f = load();
    store(null);
    renderOverlay();
    if (f && f.end - Date.now() <= 0) toast('Focus session complete');
  },
};
