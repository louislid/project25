// Project 25 — app shell: routing, event delegation, theme, day roll-over.
import * as store from './store.js';
import { todayKey } from './dates.js';
import { icon, closeSheet, runConfirm, runToastUndo, handleChip, toast, sheetOpen } from './ui.js';
import * as today from './views/today.js';
import * as tasks from './views/tasks.js';
import * as track from './views/track.js';
import * as goals from './views/goals.js';
import * as journal from './views/journal.js';
import * as settings from './views/settings.js';
import * as checkin from './views/checkin.js';
import * as onboarding from './views/onboarding.js';
import * as focus from './views/focus.js';
import * as sobriety from './views/sobriety.js';
import * as gym from './views/gym.js';
import * as lock from './views/lock.js';
import * as coach from './views/coach.js';
import * as diary from './views/diary.js';
import * as coachDb from './coach/db.js';


const TABS = [
  { id: 'today', label: 'Today', icon: 'today' },
  { id: 'tasks', label: 'Tasks', icon: 'tasks' },
  { id: 'track', label: 'Track', icon: 'track' },
  { id: 'goals', label: 'Goals', icon: 'goals' },
  { id: 'journal', label: 'Journal', icon: 'journal' },
];
const VIEWS = { today, tasks, track, goals, journal, settings, checkin, coach };
const MODULES = [diary, today, tasks, track, goals, journal, settings, checkin, onboarding, focus, sobriety, gym, lock, coach];

const actions = { closeSheet, confirmYes: runConfirm, toastUndo: runToastUndo, go: el => go(el.dataset.to) };
const forms = {};
for (const m of MODULES) { Object.assign(actions, m.actions || {}); Object.assign(forms, m.forms || {}); }

let currentDay = todayKey();

export function ctx() {
  return { s: store.get(), today: todayKey(), now: new Date(), update, render, go, route: parseRoute() };
}

function parseRoute() {
  const [view = 'today', ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  return { view: VIEWS[view] ? view : 'today', params: rest };
}

export function go(path) {
  if (location.hash === `#/${path}`) render();
  else location.hash = `#/${path}`;
}

// Mutate state, autosave, re-render. Shows a warning if the save fails (e.g. storage full).
export function update(fn, { rerender = true } = {}) {
  const ok = store.update(fn);
  if (!ok) toast('Could not save. Export a backup from Settings now.');
  if (rerender) render();
  return ok;
}

function applyTheme() {
  const t = store.get().settings.theme;
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0B1426' : '#F6F4EF');
}

export function render() {
  const c = ctx();
  applyTheme();
  const main = document.getElementById('main');
  const nav = document.getElementById('nav');
  if (!c.s.onboarded) {
    nav.hidden = true;
    main.innerHTML = onboarding.render(c);
    return;
  }
  nav.hidden = false;
  const viewChanged = main.dataset.view !== c.route.view + c.route.params.join('/');
  const scroll = window.scrollY;
  main.innerHTML = VIEWS[c.route.view].render(c);
  main.dataset.view = c.route.view + c.route.params.join('/');
  if (viewChanged) { window.scrollTo(0, 0); main.classList.remove('enter'); void main.offsetWidth; main.classList.add('enter'); }
  else window.scrollTo(0, scroll);
  const activeTab = ['checkin', 'settings', 'coach'].includes(c.route.view) ? 'today' : c.route.view;
  nav.innerHTML = TABS.map(t => `<a href="#/${t.id}" class="tab ${t.id === activeTab ? 'on' : ''}" ${t.id === activeTab ? 'aria-current="page"' : ''}>
      ${icon(t.icon)}<span>${t.label}</span></a>`).join('');
  focus.renderOverlay();
  lock.render();
  if (!lock.needsUnlock() && !sheetOpen()) sobriety.checkCelebrations(c);
}

function onClick(e) {
  const chip = e.target.closest('[data-chip]');
  if (chip && !chip.dataset.act) { handleChip(chip); return; }
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = actions[el.dataset.act];
  if (!fn) { console.warn('No action', el.dataset.act); return; }
  if (el.tagName === 'A' || el.tagName === 'BUTTON') e.preventDefault();
  try {
    const r = fn(el, e, ctx());
    if (r && r.catch) r.catch(err => { console.error(err); toast('Something went wrong. Your data is safe.'); });
  } catch (err) { console.error(err); toast('Something went wrong. Your data is safe.'); }
}

function onSubmit(e) {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  const fn = forms[f.dataset.form];
  try {
    const r = fn && fn(Object.fromEntries(new FormData(f)), f, ctx());
    if (r && r.catch) r.catch(err => { console.error(err); toast(err.message || 'Something went wrong.'); });
  } catch (err) { console.error(err); toast(err.message || 'Something went wrong.'); }
}

function onInput(e) {
  const el = e.target.closest('[data-input]');
  if (el && actions[el.dataset.input]) actions[el.dataset.input](el, e, ctx());
}

function onChange(e) {
  const el = e.target.closest('[data-change]');
  if (!el) return;
  const fn = actions[el.dataset.change];
  try { fn && fn(el, e, ctx()); } catch (err) { console.error(err); toast(err.message || 'Something went wrong.'); }
}

function checkDayRollover() {
  const k = todayKey();
  if (k !== currentDay) { currentDay = k; if (!sheetOpen()) render(); }
}

export function start() {
  store.load(todayKey());
  document.addEventListener('click', onClick);
  document.addEventListener('submit', onSubmit);
  document.addEventListener('change', onChange);
  document.addEventListener('input', onInput);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
  window.addEventListener('hashchange', () => { closeSheet(); render(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { lock.onHide(); return; }
    lock.onShow(); checkDayRollover(); focus.renderOverlay();
  });
  document.addEventListener('p25:unlocked', () => render());
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
  setInterval(checkDayRollover, 60000);
  render();
  coachDb.load().then(() => { if (!sheetOpen()) render(); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('./sw.js').catch(err => console.warn('SW registration failed', err));
  }
}

start();
