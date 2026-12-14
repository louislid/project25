import { esc, toast } from '../ui.js';
import { isKey, diffDays } from '../dates.js';

export function render(c) {
  const s = c.s.settings;
  return `<div class="onboard">
    <p class="eyebrow">Project 25</p>
    <h1>Welcome.</h1>
    <p class="lead">A calm place to run your life, one day at a time, towards your next big milestone and beyond.</p>
    <form data-form="onboard" class="stack card">
      <label class="field"><span>What should I call you?</span><input name="name" value="${esc(s.name)}" maxlength="40" autocomplete="given-name" placeholder="First name"></label>
      <label class="field"><span>Project start date</span><input type="date" name="startDate" value="${s.startDate}" required></label>
      <label class="field"><span>Your big milestone (e.g. your 25th birthday)</span><input name="targetLabel" value="${esc(s.targetLabel)}" maxlength="40"></label>
      <label class="field"><span>Milestone date</span><input type="date" name="targetDate" required></label>
      <label class="field"><span>Alcohol-free since</span><input type="date" name="alcohol" value="${c.s.sobriety[0]?.start || s.startDate}" max="${c.today}"></label>
      <label class="field"><span>Drug-free since</span><input type="date" name="drugs" value="${c.s.sobriety[1]?.start || s.startDate}" max="${c.today}"></label>
      <label class="field"><span>Cannabis-free since</span><input type="date" name="cannabis" value="${c.s.sobriety[2]?.start || s.startDate}" max="${c.today}"></label>
      <p class="tiny muted">Everything stays on this phone. Nothing is sent anywhere. You can change all of this later.</p>
      <button class="btn primary">Start Project 25</button>
    </form>
    <p class="tiny muted center">Have a backup? <a href="#/settings" class="link" data-act="skipToRestore">Restore it in Settings</a></p>
  </div>`;
}

export const actions = {
  skipToRestore(el, e, c) { c.update(s => { s.onboarded = true; }, { rerender: false }); c.go('settings'); },
};

export const forms = {
  onboard(data, f, c) {
    if (!isKey(data.startDate)) { toast('Pick a start date.'); return; }
    if (!isKey(data.targetDate) || diffDays(data.startDate, data.targetDate) <= 0) { toast('The milestone date must be after the start date.'); return; }
    for (const k of ['alcohol', 'drugs', 'cannabis']) {
      if (data[k] && (!isKey(data[k]) || diffDays(data[k], c.today) < 0)) { toast('Sobriety dates cannot be in the future.'); return; }
    }
    c.update(s => {
      s.settings.name = (data.name || '').trim();
      s.settings.startDate = data.startDate;
      s.settings.targetDate = data.targetDate;
      s.settings.targetLabel = (data.targetLabel || '').trim() || '25th birthday';
      for (const t of s.sobriety) if (isKey(data[t.id])) t.start = data[t.id];
      s.habits.forEach(h => { if (diffDays(data.startDate, h.createdAt) > 0) h.createdAt = data.startDate; });
      s.onboarded = true;
    }, { rerender: false });
    c.go('today');
  },
};
