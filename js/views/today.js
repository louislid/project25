import { esc, icon, plural, money, ring, toast } from '../ui.js';
import { formatLong, greeting, relativeLabel, dayInitial, diffDays, formatShort } from '../dates.js';
import * as L from '../logic.js';
import { taskRow } from './tasks.js';

function header(c) {
  const { s, now } = c;
  const name = s.settings.name ? `, ${esc(s.settings.name)}` : '';
  const le = s.settings.lowEnergy;
  return `<header class="page-head">
    <div><p class="eyebrow">${esc(formatLong(c.today))}</p><h1>${greeting(now.getHours())}${name}</h1></div>
    <div class="head-actions">
      <button class="icon-btn ${le ? 'on' : ''}" data-act="toggleLowEnergy" aria-pressed="${le}" aria-label="Low-energy mode">${icon('battery')}</button>
      <a class="icon-btn" href="#/settings" aria-label="Settings">${icon('settings')}</a>
    </div></header>`;
}

const CARDS = {
  countdown(c) {
    const cd = L.countdown(c.s.settings, c.today);
    const next = L.milestones(c.s.settings, c.today).find(m => !m.reached);
    const label = esc(c.s.settings.targetLabel);
    const big = cd.passed ? 'Reached' : cd.daysLeft === 0 ? 'Today' : cd.daysLeft;
    return `<section class="card hero" data-card="countdown">
      <div class="hero-main">
        <div><p class="eyebrow">${cd.passed ? label : `Until your ${label}`}</p>
          <p class="hero-num" data-test="days-left">${big}</p>
          <p class="muted">${cd.passed || cd.daysLeft === 0 ? '' : `days · ${plural(cd.weeksLeft, 'week')}`}</p></div>
        <div class="hero-ring">${ring(cd.progress, 76, 7)}<span>${Math.round(cd.progress * 100)}%</span></div>
      </div>
      <div class="hero-foot">
        <span data-test="day-number">${cd.started ? `Day ${cd.dayNumber} of Project 25` : `Starts ${formatShort(c.s.settings.startDate)}`}</span>
        ${next ? `<a href="#/goals" class="link">Next: ${esc(next.name)} · ${next.daysAway === 0 ? 'today' : `in ${plural(next.daysAway, 'day')}`}</a>` : ''}
      </div></section>`;
  },

  priorities(c) {
    const p = L.priorities(c.s, c.today);
    return `<section class="card" data-card="priorities">
      <div class="card-head"><h3>Today's priorities</h3><span class="count">${p.length}/${L.MAX_PRIORITIES}</span></div>
      ${p.length ? `<ul class="list">${p.map(t => taskRow(t, c, { compact: true })).join('')}</ul>`
        : `<p class="empty">Pick up to three things that matter today.</p>`}
      ${p.length < L.MAX_PRIORITIES ? `<button class="btn soft small" data-act="newTask" data-priority="1">${icon('plus')} Add priority</button>` : ''}
    </section>`;
  },

  checkin(c) {
    const ci = c.s.checkins[c.today] || {};
    const hour = c.now.getHours();
    const b = (kind, label, done) => `<a class="checkin-btn ${done ? 'done' : ''}" href="#/checkin/${kind}">
      ${icon(kind === 'morning' ? 'sun' : 'moon')}<span>${label}</span><small>${done ? 'Done' : '1–2 min'}</small></a>`;
    return `<section class="card" data-card="checkin">
      <div class="card-head"><h3>Check-in</h3><span class="muted small">Optional</span></div>
      <div class="checkin-row">${hour < 15 || !ci.morning ? b('morning', 'Morning', !!ci.morning) : ''}${b('evening', 'Evening', !!ci.evening)}</div>
    </section>`;
  },

  sobriety(c) {
    const list = c.s.sobriety.filter(t => t.enabled);
    if (!list.length) return '';
    return `<a class="card tap" href="#/track/sobriety" data-card="sobriety">
      <div class="card-head"><h3>Free from</h3>${icon('chev', 'muted')}</div>
      <div class="sober-grid">${list.map(t => {
        const st = L.sobrietyStats(t, c.today);
        return `<div class="sober-cell" data-test="streak-${esc(t.id)}"><p class="sober-num">${st.current}</p>
          <p class="sober-name">${esc(t.name)}</p><p class="tiny muted">${st.notStarted ? 'Not started' : `${plural(st.soberDays, 'day')} total`}</p></div>`;
      }).join('')}</div></a>`;
  },

  habits(c) {
    const daily = L.activeHabits(c.s).filter(h => h.kind === 'daily');
    const p = L.dailyProgress(c.s, c.today);
    return `<section class="card" data-card="habits">
      <div class="card-head"><h3>Daily commitments</h3><span class="count" data-test="habits-count">${p.done}/${p.total}</span></div>
      ${daily.length ? `<ul class="list">${daily.map(h => {
        const on = L.isDone(c.s, h.id, c.today);
        return `<li class="row"><button class="check ${on ? 'on' : ''}" data-act="toggleHabit" data-id="${h.id}" data-day="${c.today}" aria-pressed="${on}" aria-label="${esc(h.name)}">${icon('check')}</button>
          <span class="row-title ${on ? 'struck' : ''}">${esc(h.name)}</span></li>`;
      }).join('')}</ul>` : `<p class="empty">No daily commitments yet. <a href="#/track/habits" class="link">Add one</a></p>`}
    </section>`;
  },

  gym(c) {
    const g = L.gymHabit(c.s);
    if (!g) return '';
    const n = L.weekCount(c.s, g.id, c.today);
    const doneToday = L.isDone(c.s, g.id, c.today);
    return `<section class="card" data-card="gym">
      <div class="card-head"><h3>Gym this week</h3><span class="count" data-test="gym-count">${n}/${g.target}</span></div>
      <div class="dots">${Array.from({ length: Math.max(g.target, n) }, (_, i) => `<span class="dot ${i < n ? 'on' : ''}"></span>`).join('')}</div>
      <button class="btn ${doneToday ? 'ghost' : 'soft'} small" data-act="toggleHabit" data-id="${g.id}" data-day="${c.today}">
        ${doneToday ? 'Logged today · undo' : `${icon('plus')} Log today's session`}</button>
    </section>`;
  },

  mood(c) {
    const m = L.currentMood(c.s, c.today);
    return `<section class="card" data-card="mood">
      <div class="card-head"><h3>How are you feeling?</h3>${m ? `<span class="muted small">${L.MOODS[m - 1]}</span>` : ''}</div>
      <div class="mood-row">${L.MOODS.map((label, i) => `<button class="mood ${m === i + 1 ? 'on' : ''}" data-act="setMood" data-v="${i + 1}" aria-pressed="${m === i + 1}">
        <span class="mood-dot m${i + 1}"></span><span>${label}</span></button>`).join('')}</div>
    </section>`;
  },

  upcoming(c) {
    const g = L.taskGroups(c.s, c.today);
    const list = [...g.carried, ...g.today, ...g.upcoming.filter(t => diffDays(c.today, t.due) <= 7)].slice(0, 5);
    const more = g.carried.length + g.today.length + g.upcoming.length - list.length;
    return `<section class="card" data-card="upcoming">
      <div class="card-head"><h3>Coming up</h3><a href="#/tasks" class="link small">All tasks</a></div>
      ${list.length ? `<ul class="list">${list.map(t => taskRow(t, c, { compact: true })).join('')}</ul>` : '<p class="empty">Nothing scheduled this week.</p>'}
      ${more > 0 ? `<a href="#/tasks" class="tiny muted">+${more} more in Tasks</a>` : ''}
    </section>`;
  },

  journal() {
    return `<section class="card" data-card="journal">
      <div class="card-head"><h3>Quick note</h3><a href="#/journal" class="link small">Journal</a></div>
      <form data-form="quickJournal" class="stack">
        <textarea name="text" rows="2" placeholder="What's on your mind?" aria-label="Quick journal entry"></textarea>
        <button class="btn soft small">Save to journal</button>
      </form></section>`;
  },

  week(c) {
    const w = L.weekOverview(c.s, c.today);
    const gym = L.gymHabit(c.s);
    const done = w.filter(d => !d.future);
    const avg = done.length ? Math.round(done.reduce((a, d) => a + d.ratio, 0) / done.length * 100) : 0;
    return `<section class="card" data-card="week">
      <div class="card-head"><h3>This week</h3><span class="muted small">${avg}% of commitments</span></div>
      <div class="bars">${w.map(d => `<div class="bar-col ${d.date === c.today ? 'today' : ''} ${d.future ? 'future' : ''}">
        <div class="bar"><div class="bar-fill" style="height:${Math.round(d.ratio * 100)}%"></div></div>
        <span class="bar-day">${dayInitial(d.date)}</span>
        <span class="bar-marks">${d.gym ? '<i class="mk gym" title="Gym"></i>' : ''}${d.checkin ? '<i class="mk ci" title="Check-in"></i>' : ''}</span>
      </div>`).join('')}</div>
      <p class="tiny muted legend"><i class="mk gym"></i> ${gym ? 'Gym' : ''} <i class="mk ci"></i> Check-in</p>
    </section>`;
  },

  coach() {
    return `<section class="card coach" data-card="coach">
      <div class="card-head"><h3>${icon('spark')} Ask 25</h3><span class="badge">Phase 3</span></div>
      <p class="muted small">Your AI coach isn't built yet. It will only ever read your data with your permission. Nothing is sent anywhere today.</p>
    </section>`;
  },
};

function lowEnergy(c) {
  const p = L.priorities(c.s, c.today);
  const ess = L.essentialTasks(c.s, c.today);
  return `<section class="card calm">
      <p class="eyebrow">Low-energy mode</p>
      <p>Just the essentials today. Doing less is fine.</p>
      <button class="btn ghost small" data-act="toggleLowEnergy">Back to full view</button>
    </section>
    <section class="card"><div class="card-head"><h3>Only these matter</h3></div>
      ${p.length || ess.length ? `<ul class="list">${[...p.slice(0, 1), ...ess].map(t => taskRow(t, c, { compact: true })).join('')}</ul>`
        : '<p class="empty">Nothing essential. Rest, eat, drink water.</p>'}
      <p class="tiny muted">Showing your top priority and tasks marked essential.</p>
    </section>
    ${CARDS.sobriety(c)}${CARDS.mood(c)}`;
}

export function render(c) {
  const s = c.s.settings;
  let body;
  if (s.lowEnergy) body = lowEnergy(c);
  else body = s.dashboardOrder.filter(id => !s.dashboardHidden.includes(id) && CARDS[id]).map(id => CARDS[id](c)).join('');
  const lastBackup = s.lastBackup ? diffDays(s.lastBackup, c.today) : null;
  const nudge = c.s.journal.length + c.s.tasks.length > 3 && (lastBackup === null || lastBackup > 14)
    ? `<a href="#/settings" class="nudge">${icon('lock')} Your data only lives on this phone. Back it up${lastBackup ? ` (last: ${relativeLabel(s.lastBackup, c.today).toLowerCase()})` : ''}.</a>` : '';
  return `${header(c)}<div class="cards">${body}${nudge}</div>
    ${s.lowEnergy ? '' : '<a href="#/settings/dashboard" class="customise">Customise dashboard</a>'}`;
}

export const actions = {
  toggleLowEnergy(el, e, c) {
    c.update(s => { s.settings.lowEnergy = !s.settings.lowEnergy; });
    toast(c.s.settings.lowEnergy ? 'Low-energy mode on' : 'Full view');
  },
  toggleHabit(el, e, c) {
    const { id, day } = el.dataset;
    c.update(s => {
      const list = s.habitLog[day] || [];
      s.habitLog[day] = list.includes(id) ? list.filter(x => x !== id) : [...list, id];
      if (!s.habitLog[day].length) delete s.habitLog[day];
    });
  },
  setMood(el, e, c) {
    const v = Number(el.dataset.v);
    c.update(s => {
      const ci = s.checkins[c.today] = s.checkins[c.today] || {};
      if (ci.mood === v) delete ci.mood; else ci.mood = v;
      if (!Object.keys(ci).length) delete s.checkins[c.today];
    });
  },
};

export const forms = {
  quickJournal(data, f, c) {
    const text = (data.text || '').trim();
    if (!text) { toast('Write something first.'); return; }
    const at = new Date().toISOString();
    c.update(s => { s.journal.unshift({ id: L.uid(), date: c.today, kind: 'journal', text, createdAt: at, updatedAt: at }); });
    toast('Saved to journal');
  },
};
