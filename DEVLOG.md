# Project 25 — Development log

Private, local-first personal operating system. iPhone-first PWA.

## Architecture (v3.1.0)

- **Stack:** plain HTML, CSS and JavaScript ES modules. No framework, no build step, no dependencies at runtime. Any static host works.
- **Data:** one JSON object in `localStorage` under `project25.state.v1`, saved on every change. Coach data (conversations, memories, profile, forget list, spend log, relay settings) is in IndexedDB `project25-coach` (store `kv`, key `coach`). Nothing is sent anywhere unless the coach is switched on. The Content-Security-Policy (`connect-src 'self' https://*.workers.dev`) only allows the app to contact itself and a Cloudflare Worker.
- **Schema:** `schemaVersion: 2`. `logic.js → migrate()` upgrades older data step by step, then `normalise()` validates and repairs it. Used on load and on restore. Before any upgrade the untouched old data is kept on the device as `project25.pre-migration.v<N>`. Backups are always exported in normalised form.
- **Diary (v3.1):** `events` array of plans/appointments `{id, title, date, time, end, notes}` (time and end optional, `HH:MM`). Shown by the `diary` card, first on Today. `normalise()` puts `diary` at the top of older saved dashboard layouts once; if the user moves or hides it afterwards that is kept. Not sent to the coach.
- **Records for Phase 3:** every log is a flat, timestamped record (`date` + ISO `at`): `substanceLog`, `moodLog`, `workouts`, `bodyweight`, `journal`, `checkins`, `habitLog`. `insights.js → timeline({from, to, categories})` returns them as one sorted stream, filterable by category (`habits, mood, substances, gym, journal, goals`) so a future coach can be permission-gated per category.
- **Safety nets:** corrupt data is moved aside (`project25.corrupt.<time>`), never silently overwritten. Restore keeps the previous data for one-step undo (`project25.state.previous`). Deletes show an Undo toast. A nudge appears on Today if no backup in 14 days.
- **Offline:** `sw.js` caches the app shell (network-first, cache fallback). **Bump `VERSION` in `sw.js` on every release.**
- **Coach (Phase 3A):** app → owner's Cloudflare Worker relay (`worker/index.js`) → Claude API. The Worker holds the API key and a device token as Cloudflare secrets, checks the token and origin, picks the model (chat: Claude Sonnet 5.5 with thinking off via `between_tools`; background jobs: Claude Haiku 5.5), clamps `max_tokens`, enforces daily and monthly USD caps from a per-month KV record, streams SSE through and never stores message content. Setup: `COACH-SETUP.md`.
- **Dates:** all days are local `YYYY-MM-DD` strings; maths in `dates.js` uses UTC midnights so clock changes never shift counts.

```
index.html, styles.css, sw.js, manifest.webmanifest, icons/
js/app.js        shell: routing (#/view/param), event delegation (data-act, data-form, data-change), theme
js/store.js      load / save / export / restore / delete
js/logic.js      state shape, migrate + normalise, countdown, milestones, habits, tasks  (unit tested)
js/sobriety.js   streaks, use-free days, milestones (7–365), weekly use, cravings/triggers  (unit tested)
js/fitness.js    gym sessions per week/month, target streak, PBs, bodyweight  (unit tested)
js/insights.js   mood trends, derived achievements, timeline() for Phase 3  (unit tested)
js/dates.js      pure date helpers (unit tested)
js/ui.js         escaping, icons, bottom sheet, confirm, toast, chips
js/views/*.js    one module per screen; each exports render(), actions, forms
js/views/lock.js optional PIN lock (SHA-256 + salt, stored outside the data, never in backups)
js/coach/core.js     coach data model, permissions, memory + forget-list rules, costs  (unit tested)
js/coach/context.js  builds what the coach may see from real data, prompts  (unit tested)
js/coach/db.js       IndexedDB store for coach data
js/coach/client.js   calls the relay, streaming, error messages
js/views/coach.js    #/coach (home, chat, interview), #/coach/memory, #/coach/settings
worker/index.js      Cloudflare Worker relay (single file, paste into dashboard)  (unit tested)
tests/           coach.test.mjs (coach + worker), e2e-phase3a.mjs (coach flows, real Worker code with a fake AI provider), logic.test.mjs (node --test), e2e.mjs (Phase 1 flows), e2e-phase2.mjs (Phase 2 flows), fixtures/phase1-backup.json
```

## Key rules

- **Sobriety:** a day counts once it is over with no `use` record. Current streak = complete days since the last use (or start). A use resets the streak only; total sober days, longest streak, money saved and earned milestones keep everything. Today never counts until tomorrow. Cravings never affect streaks. Trackers have a mode: `abstain` (stop completely) or `track` (track and reduce, optional weekly limit in days). Milestones: 7, 14, 30, 60, 90, 180, 365; each celebrated once (`state.celebrated`), only if reached in the last 2 days.
- **Gym:** a session = any workout record on a day (detail optional). Weekly count = distinct days Mon–Sun. Target in `settings.gymTarget`. PB = heaviest set per exercise (name matched case-insensitively), ties broken by reps.
- **Mood:** one tap = one timestamped `moodLog` reading; tapping again within 30 minutes adjusts it. Trends average all readings plus check-ins per day.
- **Countdown:** start date is Day 1. Progress = elapsed / (target − start). Keeps working after the target date.
- **Milestones:** start + 7, 30, 60, 90 days, + 6 calendar months, target date.
- **Priorities:** max 3 per day (`task.priority = today`). Unfinished priorities quietly expire at midnight.
- **Recurring tasks:** completing rolls the due date forward (skipping missed cycles) and resets steps.
- **Coach permissions:** tasks, goals, habits, gym on by default; mood, journal, substances, finance off until switched on. Profile and approved memories always included. Free-text mood notes and substance notes are never sent; journal (when allowed) sends the last 5 entries from 14 days, trimmed to 280 characters. Finance-area tasks/goals and money saved need the finance permission.
- **Coach truthfulness:** every number in the context is computed on the phone from records; the system prompt forbids inventing stats, activities or completed tasks and says the coach is not a medical or emergency service (UK crisis numbers included).
- **Memory:** model suggestions are always `pending` until approved; facts vs assumptions labelled. Deleting a memory puts its text on a forget list; suggestions similar to forgotten text are dropped, matching profile sentences are removed, and the context builder filters again. Chat history is not edited by memory deletion (delete the conversation for that).
- **Spend:** Worker caps are authoritative (`DAILY_CAP_USD`, `MONTHLY_CAP_USD`); the phone also logs estimated spend and warns at 50% / 80% / reached.
- **Low-energy mode:** Today shows only top priority, tasks marked Essential, sobriety and mood.

## Status

### Working
**Phase 1:** Today dashboard (customisable cards), countdown, priorities (max 3), check-ins, habits, tasks (capture, steps, estimates, recurrence, carried over, essential, focus timer), roadmap and goals, journal, settings, JSON backup/restore/undo, delete all, offline PWA.

**Phase 2:**
- Sobriety: independent trackers (alcohol, drugs, cannabis, plus any custom substance), start dates, stop vs track-and-reduce mode, quick daily check (Clear / Craving / Used), craving log with intensity and "didn't act on it", use log with amount, triggers with autocomplete, edit/delete any entry, milestones 7–365 with badges and a one-time celebration, calendar history, longest streak, totals, money saved, personal reasons (shown when logging a craving), common triggers. Non-judgemental copy throughout.
- Gym (Track › Gym): configurable weekly target, one-tap logging (with undo), rest days, optional detailed workouts (exercises, sets, reps, kg, prefilled from last time), saved routines (start in one tap), PBs with toast on a new PB, bodyweight with 30-day change and sparkline, 8-week consistency chart, weeks-at-target streak.
- Wellbeing (Journal): one-tap mood throughout the day with optional energy, stress, motivation, feeling tags and note; morning/evening check-ins rebuilt to be taps-first with optional reflection prompts; evening check-in also records sobriety; journal kinds (journal, gratitude, positive, difficult, trigger) with reflection prompts; instant search; mood calendar; 7/30-day trends.
- Dashboard: sobriety shows next milestone, gym card logs in one tap, mood card is the quick check-in, new "Recent wins" card (derived from data, hidden when empty).
- Privacy: optional PIN lock (relocks after 1 minute away), delete one category of data, no notifications, nothing leaves the device.

**Phase 3A (built and tested; needs the owner's relay set up before it can reply):**
- Ask 25 coach (Today card → `#/coach`): streaming chat, starters, stop, regenerate, edit and resend, retry on error, rename, delete, search conversations.
- Onboarding interview: one question at a time, skip, pause/resume, finish → editable profile and memories for approval.
- Memory manager: categories, fact/assumption, source and date, approve/edit/delete suggestions, manual add, forget list.
- Coach settings: relay address, device token (create/copy/replace), connection test, explicit switch-on consent, intensity (Gentle/Balanced/Strict), per-category permissions, "what the coach can see" preview, spend summary and warnings, delete chats/memories/all.
- Backups include coach data without the device token; restore keeps this phone's relay connection.

**Diary (v3.1.0, 16 Dec 2026):**
- Front page planner: the Diary card is the first thing on Today. Week strip (Mon–Sun) with dots on days that have plans, arrows for previous/next week, tap a day to see it, "Back to today".
- Add a plan in one sheet: what, day, optional start and end time, optional notes. All-day plans list first, then by time. Tasks due that day show underneath as "Task due".
- Edit, delete with Undo. Also shown in low-energy mode. Can be hidden or moved in Customise dashboard. Settings › delete one category includes "Diary plans and appointments". Included in backups.

### Planned
- Diary: repeating plans (weekly, yearly birthdays), reminders, a full month view, import from Apple Calendar. Not built yet.
- Finances, career, business projects, life admin with flexible recurrence, Reset (impulse pause) tool.
- Phase 3B onwards (needs approval): coach actions with permissions and undo, voice notes and live voice, briefings and weekly reviews, event-driven guidance. Not built: no autonomous actions, voice, notifications or background coaching exist yet.
- Reminders/notifications (would be content-free by default), progress page with richer charts.

### Known limitations
- Data lives in one browser on one device. iOS can clear website data for sites not added to the Home Screen and unused for 7+ days, so **install to Home Screen and export backups regularly.**
- The PIN lock deters casual access; it is not encryption. Anyone with the unlocked phone and Safari's developer tools could read the data.
- No sync between devices.
- The coach has only been tested against the real Worker code with a fake AI provider. The first real reply happens after the owner completes `COACH-SETUP.md`. The relay uses the Claude API's `anthropic-version: 2026-10-21`.
- Server-side refusal fallbacks are not enabled (they don't combine safely with thinking turned off); a declined reply shows a clear message instead.
- E2E tests run in Chromium with iPhone viewports; WebKit is not available in the build environment, so a manual pass on the real iPhone is still worth doing.

## Testing
```
npm test                                           # 24 unit tests (logic, coach, Worker relay, no-API-key scan)
python3 -m http.server 8125 &
node tests/e2e.mjs                                 # 22 Phase 1 end-to-end checks
node tests/e2e-phase2.mjs                          # 24 Phase 2 checks incl. migration, empty states, 320px–1280px layout
node tests/e2e-phase3a.mjs                         # 13 coach checks (needs no network or API key)
node tests/e2e-diary.mjs                           # 12 diary checks incl. upgrade of existing data, 320–430px layout
```

## Log
- **2026-12-14 · v1.0.0** Phase 1 built. 7 unit test groups and 22 E2E checks passing.
- **2026-12-14 · v2.0.0** Phase 2: sobriety, gym, wellbeing, achievements, app lock, schema v2 with migration. Phase 1 checkpoint: branch `phase1-checkpoint`. 11 unit groups, 22 + 24 E2E checks passing.
- **2026-12-14 · v3.0.0** Phase 3A: Ask 25 coach foundations (chat, interview, memory, permissions, cost caps) and Cloudflare Worker relay. Architecture approved by Louis 14 Dec. Phase 2 checkpoint: branch `phase2-checkpoint`. 23 unit tests, 22 + 24 + 13 E2E checks passing.
- **2026-12-16 · v3.1.0** Diary: calendar planner (plans and appointments) as the first card on Today, as Louis asked ("the front page will be a diary", meaning a calendar diary). Nothing removed. 24 unit tests, 22 + 24 + 13 + 12 E2E checks passing (Chromium, iPhone viewports).
