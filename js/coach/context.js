// Builds what the coach is allowed to see for one request, on the phone, from the owner's data,
// filtered by the per-category permissions. Every number here is computed from real records so
// the coach never has to guess. Pure functions: unit-tested in Node. Nothing is sent from here.
import { diffDays, addDays, range, formatLong, formatShort, startOfWeek } from '../dates.js';
import * as L from '../logic.js';
import * as S from '../sobriety.js';
import * as F from '../fitness.js';
import * as I from '../insights.js';
import { PERMISSIONS, INTENSITIES, MEMORY_CATEGORIES, approvedMemories, profileText, isForgotten } from './core.js';

// Stable part of the system prompt (cached by the API between messages).
export const SYSTEM_PROMPT = `You are "Ask 25", a personal life coach inside the Project 25 app. The owner is working towards becoming healthier, more disciplined and more independent by a target date (usually their 25th birthday). They have severe ADHD.

How you write:
- British English. Short and clear: usually under 120 words. Bullet points only when they help.
- ADHD-friendly: one thing at a time, end with one small, concrete next step they can start in under 5 minutes.
- Warm and human. No lectures, no shame. A setback is information, not failure.
- Follow the coaching intensity given in the context.

Truthfulness rules (these matter most):
- Only state numbers, streaks, dates, activities or completed tasks that appear in the APP DATA or that the owner told you in this conversation. Never invent or estimate them.
- If something isn't in the data, say you can't see it. If a category is listed under NOT SHARED, say it isn't shared with you and that they can switch it on in Coach settings if they want.
- Memories are listed as FACT (the owner confirmed it) or ASSUMPTION (unconfirmed). Treat assumptions as tentative and check them.
- You cannot change anything in the app, set reminders or contact anyone. Don't claim you did. Suggest what they could do instead.

Safety:
- You are not a doctor, therapist, addiction counsellor or emergency service, and you do not monitor them. Say so if it's relevant.
- If they mention wanting to harm themselves, being in danger, or a medical emergency: respond with care, encourage them to contact someone now, and give UK options: 999 for emergencies, NHS 111, Samaritans 116 123 (free, 24/7), or text SHOUT to 85258.
- For medication, withdrawal or serious health questions, suggest their GP or pharmacist.`;

export const INTERVIEW_PROMPT = `You are running the onboarding interview, to get to know the owner so you can coach them well.
Rules:
- Ask ONE question at a time. Keep each turn short: a brief, genuine acknowledgement of their answer (one sentence) and then the next question.
- Cover these topics in roughly this order, adapting to their answers: what they want their life to look like by the target date and why it matters; a typical day now (sleep, work or study, evenings); health and fitness; how ADHD affects them day to day and what has helped before; what tends to knock them off track; what motivates them; how they like to be coached (tone, how direct, what to avoid); who supports them.
- Before asking about alcohol, drugs, money or mental health, ask whether they're happy to talk about it. Respect a no.
- If they say "skip", move on without comment. If they ask to pause, say they can resume any time.
- Don't give advice yet. Don't repeat questions already answered.
- After about 10 questions (or when they want to stop), thank them and tell them to tap "Finish and build profile" so they can review what you'll remember.`;

export const PROFILE_PROMPT = `Read the onboarding interview below and return ONLY JSON, no other text, in this shape:
{"summary": "...", "memories": [{"text": "...", "category": "about|goals|health|routine|challenges|coaching|other", "kind": "fact|assumption"}]}
- summary: under 150 words, second person ("You want..."), only what they actually said.
- memories: 5 to 15 short, standalone statements useful for coaching. "fact" only for things they stated directly; "assumption" for anything you inferred. Do not include anything they declined to discuss, and no exact quotes of sensitive details.`;

export const SUGGEST_PROMPT = `From the conversation below, suggest up to 5 things worth remembering long-term to coach the owner better (lasting preferences, goals, circumstances, what helps or doesn't). Skip one-off details and anything already in KNOWN. Return ONLY a JSON array, no other text:
[{"text": "...", "category": "about|goals|health|routine|challenges|coaching|other", "kind": "fact|assumption"}]
Use "fact" only for things the owner stated directly. Return [] if nothing is worth keeping.`;

const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : 'n/a');

// Returns { text, shared: [ids], notShared: [ids] }.
export function buildContext(state, coach, today, { now = new Date() } = {}) {
  const perm = coach.settings.permissions;
  const shared = PERMISSIONS.filter(p => perm[p.id]).map(p => p.id);
  const notShared = PERMISSIONS.filter(p => !perm[p.id]).map(p => p.id);
  const s = state.settings;
  const intensity = INTENSITIES.find(i => i.id === coach.settings.intensity) || INTENSITIES[1];
  const lines = [];
  const cd = L.countdown(s, today);
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  lines.push(`TODAY: ${formatLong(today)}, ${time} local time.`);
  if (s.name) lines.push(`NAME: ${s.name}`);
  lines.push(cd.started
    ? `PROJECT: day ${cd.dayNumber}; ${Math.max(0, cd.daysLeft)} days left until "${s.targetLabel}" on ${formatLong(s.targetDate)}.`
    : `PROJECT: starts ${formatLong(s.startDate)}; target "${s.targetLabel}" on ${formatLong(s.targetDate)}.`);
  lines.push(`COACHING INTENSITY: ${intensity.prompt}`);

  const prof = profileText(coach);
  if (prof) lines.push('', 'PROFILE (approved by the owner):', prof);
  const mems = approvedMemories(coach).filter(m => !isForgotten(coach, m.text));
  if (mems.length) {
    lines.push('', 'MEMORIES (approved by the owner):');
    for (const [cat, label] of MEMORY_CATEGORIES) {
      const group = mems.filter(m => m.category === cat);
      if (group.length) lines.push(`${label}:`, ...group.map(m => `- [${m.kind === 'fact' ? 'FACT' : 'ASSUMPTION'}] ${m.text}`));
    }
  }

  lines.push('', `APP DATA (shared categories: ${shared.length ? shared.join(', ') : 'none'}):`);
  const finance = !!perm.finance;
  const okArea = a => finance || a !== 'finance';

  if (perm.tasks) {
    const g = L.taskGroups(state, today);
    const fmt = t => `${t.title}${t.due ? ` (due ${formatShort(t.due)})` : ''}${t.steps.length ? ` [${t.steps.filter(x => x.done).length}/${t.steps.length} steps]` : ''}`;
    const vis = list => list.filter(t => okArea(t.area));
    lines.push(`Tasks: today's priorities: ${vis(g.priorities).map(fmt).join('; ') || 'none set'}.`);
    lines.push(`Overdue/carried over (${vis(g.carried).length}): ${vis(g.carried).slice(0, 6).map(fmt).join('; ') || 'none'}.`);
    lines.push(`Due today: ${vis(g.today).slice(0, 6).map(fmt).join('; ') || 'none'}. Upcoming: ${vis(g.upcoming).slice(0, 5).map(fmt).join('; ') || 'none'}. Undated inbox: ${vis(g.inbox).length} tasks.`);
    const doneWeek = state.tasks.filter(t => t.done && t.doneAt && okArea(t.area) && diffDays(t.doneAt, today) >= 0 && diffDays(t.doneAt, today) < 7);
    lines.push(`Completed in the last 7 days (${doneWeek.length}): ${doneWeek.slice(0, 8).map(t => t.title).join('; ') || 'none recorded'}.`);
  }
  if (perm.goals) {
    const goals = state.goals.filter(x => okArea(x.area));
    const open = goals.filter(x => !x.done);
    lines.push(`Goals (${open.length} open): ${open.slice(0, 8).map(x => `${x.title}${x.steps.length ? ` [${x.steps.filter(y => y.done).length}/${x.steps.length} steps]` : ''}`).join('; ') || 'none set'}. Achieved: ${goals.filter(x => x.done).map(x => x.title).join('; ') || 'none yet'}.`);
  }
  if (perm.habits) {
    const week = range(addDays(today, -6), today);
    const hs = L.activeHabits(state);
    if (hs.length) {
      lines.push('Daily commitments, last 7 days (today included, may not be finished yet):');
      for (const h of hs) {
        const done = week.filter(d => L.isDone(state, h.id, d)).length;
        lines.push(`- ${h.name}: ${done}/7 days${h.kind === 'daily' ? `, current streak ${L.habitStreak(state, h.id, today)}` : ''}${L.isDone(state, h.id, today) ? ', done today' : ', not done today yet'}.`);
      }
    } else lines.push('Daily commitments: none set up.');
  }
  if (perm.gym) {
    const hist = F.weeklyHistory(state, today, 4);
    const last = F.gymDays(state).slice(-1)[0];
    lines.push(`Gym: target ${s.gymTarget} sessions/week; this week (from ${formatShort(startOfWeek(today))}) ${F.weekSessions(state, today)}; last 4 weeks oldest first: ${hist.map(w => w.count).join(', ')}; weeks in a row on target: ${F.targetStreak(state, today)}; last session: ${last ? formatShort(last) : 'none logged'}${F.isRestDay(state, today) ? '; today is marked as a rest day' : ''}.`);
    const pbs = F.personalBests(state).slice(0, 4);
    if (pbs.length) lines.push(`Recent personal bests: ${pbs.map(p => `${p.name} ${p.weight}kg x ${p.reps} (${formatShort(p.date)})`).join('; ')}.`);
    const bw = F.bodyweightSummary(state, today);
    if (bw) lines.push(`Bodyweight: ${bw.latest.kg}kg on ${formatShort(bw.latest.date)}; change over ~30 days: ${bw.change30 > 0 ? '+' : ''}${bw.change30}kg.`);
  }
  if (perm.mood) {
    const t7 = I.trend(state, today, 7);
    const t28 = I.trend(state, today, 28);
    const cur = L.currentMood(state, today);
    lines.push(`Mood (1 to 5 scales; stress: higher is more stressed): today ${cur ? `${cur} (${L.MOODS[cur - 1]})` : 'not logged'}; 7-day average mood ${t7.mood ?? 'n/a'}, energy ${t7.energy ?? 'n/a'}, stress ${t7.stress ?? 'n/a'}, sleep quality ${t7.sleep ?? 'n/a'} (logged on ${t7.logged}/7 days); 28-day average mood ${t28.mood ?? 'n/a'}.`);
    const c = state.checkins[today] || {};
    lines.push(`Check-ins today: morning ${c.morning ? 'done' : 'not done'}, evening ${c.evening ? 'done' : 'not done'}.`);
  }
  if (perm.substances) {
    for (const t of state.sobriety.filter(x => x.enabled)) {
      const st = S.trackerStats(state, t, today);
      if (st.notStarted) { lines.push(`${t.name}: tracking starts ${formatShort(t.start)}.`); continue; }
      const cr = S.cravingStats(state, t.id, today, 30);
      const goal = t.mode === 'track' ? `goal: reduce${t.weeklyLimit != null ? `, limit ${t.weeklyLimit} days/week (used on ${S.weekUseDays(state, t.id, today)} days this week)` : ''}` : 'goal: stop completely';
      lines.push(`${t.name} (${goal}): current run ${st.current} days (today isn't counted until it's over); longest ${st.longest}; use-free days ${st.soberDays} of ${st.trackedDays}; last use ${st.lastUse ? formatShort(st.lastUse) : 'none logged'}${finance && t.weeklySpend ? `; money saved ${s.currency}${st.saved}` : ''}; cravings in 30 days: ${cr.cravings}, ${cr.resisted} ridden out${cr.topTriggers.length ? ` (common triggers: ${cr.topTriggers.map(x => x.trigger).join(", ")})` : ""}.`);
    }
  }
  if (perm.journal) {
    const recent = [...state.journal].filter(j => diffDays(j.date, today) >= 0 && diffDays(j.date, today) < 14)
      .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 5);
    lines.push(`Journal, last 14 days (${recent.length} shown, newest first, trimmed):`);
    for (const j of recent) lines.push(`- ${formatShort(j.date)} [${j.kind}]: ${j.text.replace(/\s+/g, ' ').slice(0, 280)}`);
    if (!recent.length) lines.push('- none');
  }
  if (notShared.length) lines.push('', `NOT SHARED (you cannot see these): ${notShared.map(id => PERMISSIONS.find(p => p.id === id).label.toLowerCase()).join('; ')}.`);
  return { text: lines.join('\n'), shared, notShared };
}

// Full request body for a chat turn (the Worker adds model settings and the API key).
export function chatRequest(state, coach, conv, messages, today, opts = {}) {
  const ctx = buildContext(state, coach, today, opts);
  const system = conv.kind === 'interview' ? `${SYSTEM_PROMPT}\n\n${INTERVIEW_PROMPT}` : SYSTEM_PROMPT;
  return { purpose: 'chat', system: [system, ctx.text], messages, context: ctx };
}

export function transcript(conv) {
  return conv.messages.filter(m => !m.error && m.text.trim()).map(m => `${m.role === 'user' ? 'OWNER' : 'COACH'}: ${m.text}`).join('\n\n');
}
