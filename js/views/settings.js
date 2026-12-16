import { esc, icon, toast, confirmSheet, chips } from '../ui.js';
import { formatShortYear, isKey, diffDays, todayKey } from '../dates.js';
import * as L from '../logic.js';
import * as store from '../store.js';
import * as lock from './lock.js';
import * as coachDb from '../coach/db.js';
import { exportable } from '../coach/core.js';

export const APP_VERSION = '3.1.0';

const CATEGORIES = [
  ['diary', 'Diary plans and appointments'],
  ['journal', 'Journal entries'],
  ['mood', 'Mood and check-ins'],
  ['substances', 'Substance logs (trackers stay)'],
  ['gym', 'Workouts, routines and bodyweight'],
];

export function render(c) {
  const s = c.s.settings;
  const cards = s.dashboardOrder.map(id => L.DASHBOARD_CARDS.find(x => x.id === id)).filter(Boolean);
  const lb = s.lastBackup;
  setTimeout(() => { if (c.route.params[0] === 'dashboard') document.getElementById('dash')?.scrollIntoView(); }, 0);
  return `<header class="page-head"><div><a href="#/today" class="back">${icon('back')} Today</a><h1>Settings</h1></div></header>

  <section class="card"><h3>You</h3>
    <form data-form="saveProfile" class="stack">
      <label class="field"><span>First name</span><input name="name" value="${esc(s.name)}" maxlength="40" autocomplete="given-name"></label>
      <div class="field two">
        <label><span>Project start</span><input type="date" name="startDate" value="${s.startDate}" required></label>
        <label><span>Target date</span><input type="date" name="targetDate" value="${s.targetDate}" required></label>
      </div>
      <label class="field"><span>Target name</span><input name="targetLabel" value="${esc(s.targetLabel)}" maxlength="40"></label>
      <label class="field"><span>Currency symbol</span><input name="currency" value="${esc(s.currency)}" maxlength="3" class="short"></label>
      <button class="btn soft">Save</button>
    </form></section>

  <section class="card"><h3>Appearance</h3>
    ${chips('theme', [['system', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']], s.theme, { act: 'setTheme' })}
  </section>

  <section class="card" id="dash"><h3>Dashboard</h3><p class="tiny muted">Reorder or hide cards on Today.</p>
    <ul class="list">${cards.map((card, i) => {
      const hidden = s.dashboardHidden.includes(card.id);
      return `<li class="row dash-row ${hidden ? 'is-hidden' : ''}">
        <label class="toggle grow"><input type="checkbox" data-change="toggleCard" data-id="${card.id}" ${hidden ? '' : 'checked'}><span>${card.name}</span></label>
        <button class="icon-btn small" data-act="moveCard" data-id="${card.id}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="Move ${card.name} up">${icon('up')}</button>
        <button class="icon-btn small" data-act="moveCard" data-id="${card.id}" data-dir="1" ${i === cards.length - 1 ? 'disabled' : ''} aria-label="Move ${card.name} down">${icon('down')}</button>
      </li>`;
    }).join('')}</ul></section>

  <section class="card"><h3>Sobriety trackers</h3>
    <p class="tiny muted">Edit start dates, weekly spend and visibility from each tracker.</p>
    <a class="btn soft small" href="#/track/sobriety">Open trackers</a></section>

  <section class="card"><h3>${icon('lock', 'tiny-ic')} Your data</h3>
    <p class="small">Everything is stored only on this device, in this browser. Nothing is sent to any server. If you delete the app or clear Safari data, it's gone unless you have a backup.</p>
    <p class="small muted" data-test="last-backup">${lb ? `Last backup: ${formatShortYear(lb)}` : 'No backup yet.'}</p>
    <div class="stack">
      <button class="btn primary" data-act="exportData">Export backup (JSON)</button>
      <label class="btn soft file-btn">Restore from backup<input type="file" accept="application/json,.json" data-change="restoreFile" hidden></label>
      ${store.hasPrevious() ? '<button class="btn ghost" data-act="undoRestore">Undo last restore</button>' : ''}
      <button class="btn ghost danger-text" data-act="deleteAll">Delete all data</button>
    </div></section>

  <section class="card"><h3>${icon('lock', 'tiny-ic')} Privacy</h3>
    <div class="row"><span class="grow small">App lock (PIN)</span>
      ${lock.isEnabled() ? '<button class="btn ghost small" data-act="disableLock">Turn off</button>' : '<button class="btn soft small" data-act="setupLock">Set up</button>'}</div>
    <p class="tiny muted">Project 25 sends no notifications. Nothing leaves this phone unless you switch on the Ask 25 coach, and then only the categories you allow in <a class="link" href="#/coach/settings">Coach settings</a>.</p>
    <div class="field"><span>Delete one kind of data</span>
      <div class="chips">${CATEGORIES.map(([k, l]) => `<button class="chip" data-act="deleteCategory" data-cat="${k}">${l}</button>`).join('')}</div></div>
  </section>

  <section class="card about"><h3>About</h3>
    <p class="small">Project 25 v${APP_VERSION} · Phase 3A</p>
    <p class="tiny muted">Working now: diary (plans and appointments on the front page), dashboard, countdown, roadmap and goals, sobriety and substance tracking, gym and bodyweight, habits, tasks, focus timer, check-ins, mood tracking, journal with search, calendar and trends, app lock, backup. Ask 25 coach: chat, onboarding interview, memory, permissions and spend caps (needs your own relay; see Coach settings).<br>
    Planned: coach actions, voice, briefings and reviews (Phase 3B onwards, needs your approval) · finances, career, projects, life admin · reminders and deeper analytics.</p>
    <p class="tiny muted">Not a medical or therapy service. If you are struggling, speak to your GP or call Samaritans on 116 123 (free, 24/7).</p>
  </section>`;
}

function download(name, text) {
  const blob = new Blob([text], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad/.test(navigator.userAgent)) {
    return navigator.share({ files: [file], title: name }).then(() => true).catch(err => err.name === 'AbortError' ? false : fallback());
  }
  return Promise.resolve(fallback());
  function fallback() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return true;
  }
}

// Backups include coach conversations, memories and profile, but never the relay device token.
function backupText() {
  const data = JSON.parse(store.exportJSON());
  if (coachDb.isLoaded()) data.coach = exportable(coachDb.get());
  return JSON.stringify(data, null, 2);
}

// Coach data in a backup replaces the coach data here; this phone's relay connection is kept.
async function restoreCoach(text) {
  let parsed;
  try { parsed = JSON.parse(text); } catch (_) { return; }
  if (!parsed || !parsed.coach) return;
  const keep = coachDb.get().settings;
  const next = parsed.coach;
  next.settings = { ...(next.settings || {}), workerUrl: keep.workerUrl, deviceToken: keep.deviceToken, enabled: keep.enabled, consentAt: keep.consentAt };
  await coachDb.replace(next);
}

export const actions = {
  setTheme(el, e, c) { c.update(s => { s.settings.theme = el.dataset.value; }); },
  toggleCard(el, e, c) {
    c.update(s => {
      const h = s.settings.dashboardHidden;
      s.settings.dashboardHidden = el.checked ? h.filter(x => x !== el.dataset.id) : [...new Set([...h, el.dataset.id])];
    });
  },
  moveCard(el, e, c) {
    c.update(s => {
      const o = s.settings.dashboardOrder;
      const i = o.indexOf(el.dataset.id);
      const j = i + Number(el.dataset.dir);
      if (i < 0 || j < 0 || j >= o.length) return;
      [o[i], o[j]] = [o[j], o[i]];
    });
  },
  exportData(el, e, c) {
    c.update(s => { s.settings.lastBackup = c.today; }, { rerender: false });
    download(`project25-backup-${c.today}.json`, backupText()).then(ok => {
      if (ok) toast('Backup exported. Keep it somewhere safe, e.g. iCloud Drive.');
      c.render();
    });
  },
  restoreFile(el, e, c) {
    const file = el.files && el.files[0];
    if (!file) return;
    file.text().then(text => {
      el.value = '';
      let preview;
      try { preview = L.normalise(JSON.parse(text), c.today); } catch (err) { toast(err.message.includes('JSON') ? 'That file is not a valid backup.' : err.message); return; }
      confirmSheet('Restore backup?', `This replaces everything on this device with the backup (${preview.tasks.length} tasks, ${preview.journal.length} journal entries, ${preview.workouts.length} gym sessions, ${preview.substanceLog.length} substance log entries). You can undo this once.`, 'Restore', () => {
        try {
          store.restoreJSON(text, todayKey());
          toast('Backup restored'); c.go('today');
          restoreCoach(text).then(() => c.render(), err => { console.error(err); toast('Coach data in the backup could not be restored.'); });
        } catch (err) { toast(err.message); }
      }, { danger: false });
    });
  },
  undoRestore(el, e, c) { store.undoRestore(c.today); toast('Restore undone'); c.render(); },
  deleteCategory(el, e, c) {
    const [k, label] = CATEGORIES.find(x => x[0] === el.dataset.cat);
    confirmSheet(`Delete ${label.toLowerCase()}?`, 'This permanently removes them from this device. Everything else stays. Export a backup first if you might want them back.', 'Delete', () => {
      c.update(s => {
        if (k === 'diary') s.events = [];
        if (k === 'journal') s.journal = [];
        if (k === 'mood') { s.moodLog = []; s.checkins = {}; }
        if (k === 'substances') s.substanceLog = [];
        if (k === 'gym') { s.workouts = []; s.routines = []; s.bodyweight = []; s.restDays = []; }
      });
      toast('Deleted');
    }, { typed: 'DELETE' });
  },
  deleteAll(el, e, c) {
    confirmSheet('Delete all data?', 'This permanently removes every task, habit, journal entry and check-in from this device. Export a backup first if you might want it back.', 'Delete everything', () => {
      store.deleteAll(todayKey());
      coachDb.clear().then(() => { toast('All data deleted'); c.go('today'); });
    }, { typed: 'DELETE' });
  },
};

export const forms = {
  saveProfile(data, f, c) {
    if (!isKey(data.startDate) || !isKey(data.targetDate)) { toast('Check the dates.'); return; }
    if (diffDays(data.startDate, data.targetDate) <= 0) { toast('Target date must be after the start date.'); return; }
    c.update(s => {
      Object.assign(s.settings, {
        name: (data.name || '').trim(), startDate: data.startDate, targetDate: data.targetDate,
        targetLabel: (data.targetLabel || '').trim() || '25th birthday', currency: (data.currency || '£').trim() || '£',
      });
    });
    toast('Saved');
  },
};
