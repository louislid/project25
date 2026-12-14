# Project 25 — Development log

Private, local-first personal operating system. iPhone-first PWA.

## Architecture (v1.0.0, Phase 1)

- **Stack:** plain HTML, CSS and JavaScript ES modules. No framework, no build step, no dependencies at runtime. Any static host works.
- **Data:** one JSON object in `localStorage` under `project25.state.v1`, saved on every change. Nothing is sent to any server. The Content-Security-Policy in `index.html` (`connect-src 'self'`) blocks the app from contacting other sites at all.
- **Schema:** `schemaVersion: 1`. `logic.js → normalise()` validates and repairs any loaded or restored data. Bump the version and add a migration there when the shape changes.
- **Safety nets:** corrupt data is moved aside (`project25.corrupt.<time>`), never silently overwritten. Restore keeps the previous data for one-step undo (`project25.state.previous`). Deletes show an Undo toast. A nudge appears on Today if no backup in 14 days.
- **Offline:** `sw.js` caches the app shell (network-first, cache fallback). **Bump `VERSION` in `sw.js` on every release.**
- **Dates:** all days are local `YYYY-MM-DD` strings; maths in `dates.js` uses UTC midnights so clock changes never shift counts.

```
index.html, styles.css, sw.js, manifest.webmanifest, icons/
js/app.js        shell: routing (#/view/param), event delegation (data-act, data-form, data-change), theme
js/store.js      load / save / export / restore / delete
js/logic.js      pure rules: countdown, milestones, sobriety, habits, tasks, normalise  (unit tested)
js/dates.js      pure date helpers (unit tested)
js/ui.js         escaping, icons, bottom sheet, confirm, toast, chips
js/views/*.js    one module per screen; each exports render(), actions, forms
tests/           logic.test.mjs (node --test), e2e.mjs (Playwright, mobile viewport)
```

## Key rules

- **Sobriety:** a day counts once it is over with no setback. Current streak = complete days since the last setback (or start). A setback resets the streak only; total sober days, longest streak and money saved keep everything earned. Today never counts until tomorrow.
- **Countdown:** start date is Day 1. Progress = elapsed / (target − start). Keeps working after the target date.
- **Milestones:** start + 7, 30, 60, 90 days, + 6 calendar months, target date.
- **Priorities:** max 3 per day (`task.priority = today`). Unfinished priorities quietly expire at midnight.
- **Recurring tasks:** completing rolls the due date forward (skipping missed cycles) and resets steps.
- **Low-energy mode:** Today shows only top priority, tasks marked Essential, sobriety and mood.

## Status

### Working (Phase 1)
- Today dashboard: greeting, date, countdown + Day N, priorities, check-in buttons, sobriety streaks, daily commitments, gym this week, mood, coming up, quick journal, weekly overview, Ask 25 placeholder (clearly labelled not built).
- Dashboard cards can be reordered and hidden (Settings).
- Sobriety: alcohol, recreational drugs, cannabis tracked separately; setbacks with date, trigger, note; history; money saved from weekly spend.
- Habits: daily or N-per-week; gym habit (3/week) drives the gym card; tick past days this week; archive, delete.
- Tasks: quick capture inbox, due dates with Today/Tomorrow/Next week/Someday, estimates, steps, recurrence, essential flag, carried-over (no red, no guilt), focus timer (10/25/45 min, survives lock/reload).
- Roadmap: milestone timeline, goals with area and steps.
- Morning and evening check-ins; morning priorities become tasks. Check-ins appear in the journal.
- Journal and gratitude entries: create, edit, delete.
- Settings: name, dates, currency, theme (auto/light/dark), dashboard layout, export JSON, restore JSON (validated, undoable), delete all (type DELETE).
- Offline PWA, installable via Safari → Share → Add to Home Screen.

### Planned
- Phase 2: fitness (workouts, sets/reps, PBs, body weight, sleep, water), finances, career, business projects, life admin with flexible recurrence, Reset (impulse pause) tool.
- Phase 3: Ask 25 AI coach (needs an API key held server-side or entered by the user, plus explicit per-category permissions), weekly reviews, pattern recognition.
- Phase 4: notifications/reminders, progress page with charts, performance work.

### Known limitations
- Data lives in one browser on one device. iOS can clear website data for sites not added to the Home Screen and unused for 7+ days, so **install to Home Screen and export backups regularly.**
- No sync between devices yet. No passcode lock (iPhone's own Face ID lock covers the device).
- E2E tests run in Chromium with an iPhone viewport; WebKit was not available in the build environment.

## Testing
```
npm test                                  # unit tests: dates, countdown, sobriety, habits, tasks, restore validation
python3 -m http.server 8125 & node tests/e2e.mjs   # 22 end-to-end checks incl. persistence, edit, delete, restore
```

## Log
- **2026-12-14 · v1.0.0** Phase 1 built. 7 unit test groups and 22 E2E checks passing.
