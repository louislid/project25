// Ask 25: AI coach (Phase 3A). Chat, onboarding interview, memory manager, permissions and costs.
// Nothing is sent anywhere until the owner has set up their own relay and switched the coach on.
import { esc, icon, toast, openSheet, closeSheet, confirmSheet, chips } from '../ui.js';
import { formatShort, relativeLabel, todayKey } from '../dates.js';
import * as db from '../coach/db.js';
import * as K from '../coach/core.js';
import { chatRequest, buildContext, PROFILE_PROMPT, SUGGEST_PROMPT, transcript } from '../coach/context.js';
import * as api from '../coach/client.js';

const STARTERS = [
  'Help me plan today',
  "I'm stuck on a task",
  'I have no energy today',
  'How did this week go?',
  'Help me get back on track',
];
const SETUP_GUIDE = 'https://github.com/louislid/project25/blob/main/COACH-SETUP.md';

let pending = null; // { convId, controller, text }
let lastHealth = null;
let query = '';

const nowIso = () => new Date().toISOString();
const coach = () => db.get();
const findConv = id => coach().conversations.find(c => c.id === id);

// ---------- Rendering ----------

export function render(c) {
  if (!db.isLoaded()) return '<p class="empty">Loading coach…</p>';
  const [sub, id] = c.route.params;
  if (sub === 'c' && findConv(id)) return conversation(c, findConv(id));
  if (sub === 'memory') return memoryView(c);
  if (sub === 'settings') return settingsView(c);
  return home(c);
}

function head(title, back = '#/coach', backLabel = 'Coach', extra = '') {
  return `<header class="page-head"><div><a href="${back}" class="back">${icon('back')} ${esc(backLabel)}</a><h1>${esc(title)}</h1></div>${extra}</header>`;
}

function spendBanner(c) {
  const k = coach();
  const m = K.monthSpend(k, c.today);
  const level = K.spendLevel(Math.max(m.usd, lastHealth ? lastHealth.monthUsd : 0), k.settings.caps.monthlyCapUsd);
  if (!level) return '';
  const msg = level === 'reached' ? 'Monthly spend cap reached. The coach is paused until next month (or raise the cap in Cloudflare).'
    : level === 'high' ? 'Over 80% of this month\'s coach budget used.' : 'Half of this month\'s coach budget used.';
  return `<p class="banner ${level}" data-test="spend-banner">${esc(msg)}</p>`;
}

function statusCard(c) {
  const k = coach();
  if (K.ready(k)) return '';
  const s = k.settings;
  const step = !s.workerUrl || !s.deviceToken ? 'Connect your relay' : 'Switch the coach on';
  return `<section class="card calm" data-test="coach-setup">
    <p class="eyebrow">Not connected</p>
    <p>The coach needs your own private relay before it can reply. Until then nothing is sent anywhere.</p>
    <a class="btn primary" href="#/coach/settings">${step}</a>
  </section>`;
}

function home(c) {
  const k = coach();
  const interview = k.conversations.find(x => x.kind === 'interview' && x.status !== 'done');
  const list = K.searchConversations(k, query);
  const r = K.ready(k);
  return `${head('Ask 25', '#/today', 'Today', `<a class="icon-btn" href="#/coach/settings" aria-label="Coach settings">${icon('settings')}</a>`)}
  ${spendBanner(c)}${statusCard(c)}
  ${!k.profile || interview ? `<section class="card" data-test="interview-card">
      <div class="card-head"><h3>${icon('spark')} Getting to know you</h3>${interview ? `<span class="badge">${interview.status === 'paused' ? 'Paused' : 'In progress'}</span>` : ''}</div>
      <p class="muted small">A short interview, one question at a time, so the coach understands you. Skip anything, pause any time, and you approve what it remembers.</p>
      ${interview ? `<a class="btn soft" href="#/coach/c/${interview.id}" data-test="resume-interview">Resume interview</a>`
        : `<button class="btn soft" data-act="coachInterview" ${r ? '' : 'disabled'}>Start interview</button>`}
    </section>` : ''}
  <section class="card"><h3>Start a conversation</h3>
    <div class="chips">${STARTERS.map(s => `<button class="chip" data-act="coachStarter" data-text="${esc(s)}" ${r ? '' : 'disabled'}>${esc(s)}</button>`).join('')}</div>
    <button class="btn primary" data-act="coachNew" style="margin-top:14px" ${r ? '' : 'disabled'}>${icon('plus')} New conversation</button>
  </section>
  <section class="card"><div class="card-head"><h3>Conversations</h3><a class="link small" href="#/coach/memory">Memory (${K.approvedMemories(k).length})</a></div>
    ${k.conversations.length ? `<input type="search" placeholder="Search conversations" value="${esc(query)}" data-input="coachSearch" aria-label="Search conversations" style="margin-bottom:8px">` : ''}
    <ul class="list" id="conv-list">${convRows(c, list)}</ul>
  </section>
  <p class="tiny muted center">Ask 25 is an AI coach, not a doctor, therapist or emergency service. In an emergency call 999. Samaritans: 116 123.</p>`;
}

function convRows(c, list) {
  if (!coach().conversations.length) return '<li class="empty">No conversations yet.</li>';
  if (!list.length) return '<li class="empty">Nothing matches.</li>';
  return list.map(x => {
    const last = x.messages[x.messages.length - 1];
    return `<li class="row"><a class="row-main" href="#/coach/c/${x.id}">
      <span class="row-title">${esc(x.title)}${x.kind === 'interview' ? ' <span class="badge">Interview</span>' : ''}</span>
      <span class="row-meta">${esc(relativeLabel(todayKey(new Date(x.updatedAt || x.createdAt)), c.today))} · ${x.messages.length} messages${last ? ` · ${esc(last.text.slice(0, 50))}` : ''}</span></a></li>`;
  }).join('');
}

function bubble(m, conv, isLastUser, isLastAssistant) {
  const cls = m.role === 'user' ? 'me' : m.error ? 'err' : 'ai';
  const tools = m.role === 'user' && !pending
    ? `<button class="bubble-act" data-act="coachEdit" data-id="${m.id}" aria-label="Edit message">${icon('edit')} Edit</button>`
    : m.error ? `<button class="bubble-act" data-act="coachRetry" aria-label="Try again">${icon('repeat')} Try again</button>`
      : m.role === 'assistant' && isLastAssistant && !pending ? `<button class="bubble-act" data-act="coachRegenerate" aria-label="Regenerate reply">${icon('repeat')} Regenerate</button>` : '';
  return `<div class="msg ${cls}" data-id="${m.id}"><div class="bubble">${fmt(m.error || m.text)}${m.stopped ? '<span class="tiny muted"> (stopped)</span>' : ''}</div>${tools}</div>`;
}

// Minimal, safe formatting: escape everything, then allow **bold**, bullet lines and paragraphs.
export function fmt(text) {
  const e = esc(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const bullet = /^\s*([-•*]|\d+\.)\s+/;
  return e.split(/\n{2,}/).map(p => {
    let out = '';
    let para = [];
    let items = [];
    const flushPara = () => { if (para.length) out += `<p>${para.join('<br>')}</p>`; para = []; };
    const flushList = () => { if (items.length) out += `<ul>${items.map(i => `<li>${i}</li>`).join('')}</ul>`; items = []; };
    for (const l of p.split('\n')) {
      if (bullet.test(l)) { flushPara(); items.push(l.replace(bullet, '')); }
      else { flushList(); if (l.trim()) para.push(l); }
    }
    flushPara(); flushList();
    return out;
  }).join('');
}

function conversation(c, conv) {
  const k = coach();
  const msgs = conv.messages;
  const lastA = [...msgs].reverse().find(m => m.role === 'assistant' && !m.error);
  const streaming = pending && pending.convId === conv.id;
  const interview = conv.kind === 'interview';
  const r = K.ready(k);
  return `${head(conv.title, '#/coach', 'Coach', `<button class="icon-btn" data-act="coachConvMenu" data-id="${conv.id}" aria-label="Conversation options">${icon('settings')}</button>`)}
  ${spendBanner(c)}${statusCard(c)}
  <div class="chat" id="chat" data-conv="${conv.id}">
    ${msgs.length ? '' : `<p class="empty center">${interview ? 'Starting…' : 'Ask anything about your day, tasks, habits or goals.'}</p>`}
    ${msgs.map(m => bubble(m, conv, false, m === lastA && msgs[msgs.length - 1] === m)).join('')}
    ${streaming ? `<div class="msg ai"><div class="bubble" id="stream-bubble">${pending.text ? fmt(pending.text) : '<span class="typing"><i></i><i></i><i></i></span>'}</div></div>` : ''}
  </div>
  ${interview && conv.status !== 'done' ? `<div class="row-btns interview-btns">
      <button class="btn ghost small" data-act="coachSkip" ${streaming || !r ? 'disabled' : ''}>Skip question</button>
      <button class="btn ghost small" data-act="coachPause">Pause</button>
      <button class="btn soft small" data-act="coachFinish" ${streaming || msgs.length < 4 ? 'disabled' : ''} data-test="finish-interview">Finish and build profile</button>
    </div>` : ''}
  <form class="composer" data-form="coachSend">
    <textarea name="text" rows="1" placeholder="${interview ? 'Your answer…' : 'Message Ask 25…'}" aria-label="Message" ${!r ? 'disabled' : ''} data-input="coachGrow"></textarea>
    ${streaming ? `<button type="button" class="btn danger send" data-act="coachStop" aria-label="Stop">Stop</button>`
      : `<button class="btn primary send" aria-label="Send" ${!r ? 'disabled' : ''}>Send</button>`}
  </form>
  <p class="tiny muted center"><button class="link" data-act="coachPreview" data-id="${conv.id}">What the coach can see</button> · AI can make mistakes. Not medical advice.</p>`;
}

function memoryRow(m) {
  return `<li class="row" data-test="memory-row">
    <div class="row-main static"><span class="row-title">${esc(m.text)}</span>
      <span class="row-meta"><span class="badge ${m.kind}">${m.kind === 'fact' ? 'Fact' : 'Assumption'}</span> ${esc(m.source === 'interview' ? 'From interview' : m.source === 'chat' ? 'From a chat' : 'Added by you')} · ${esc(formatShort(todayKey(new Date(m.updatedAt || m.createdAt))))}</span></div>
    ${m.status === 'pending' ? `<button class="btn soft small" data-act="memApprove" data-id="${m.id}">Keep</button>` : ''}
    <button class="icon-btn" data-act="memEdit" data-id="${m.id}" aria-label="Edit">${icon('edit')}</button>
    <button class="icon-btn" data-act="memDelete" data-id="${m.id}" aria-label="${m.status === 'pending' ? 'Dismiss' : 'Delete'}">${icon('trash')}</button>
  </li>`;
}

function memoryView(c) {
  const k = coach();
  const pend = k.memories.filter(m => m.status === 'pending');
  const appr = K.approvedMemories(k);
  return `${head('Memory')}
  <p class="muted small" style="margin:-8px 2px 16px">Everything the coach remembers about you. It only ever uses what you've approved. Deleted items go on a forget list so they aren't suggested again.</p>
  ${pend.length ? `<section class="card"><h3>Suggestions to review (${pend.length})</h3><ul class="list">${pend.map(memoryRow).join('')}</ul></section>` : ''}
  <section class="card"><div class="card-head"><h3>Profile</h3>${k.profile ? `<button class="link small" data-act="profileEdit">Edit</button>` : ''}</div>
    ${k.profile ? `<p class="small" data-test="profile-text">${esc(k.profile.text)}</p><p class="tiny muted">Approved ${esc(formatShort(todayKey(new Date(k.profile.approvedAt))))} · <button class="link danger-text" data-act="profileDelete">Delete profile</button></p>`
      : '<p class="empty">No profile yet. Finish the interview to build one.</p>'}
  </section>
  ${K.MEMORY_CATEGORIES.map(([cat, label]) => {
    const list = appr.filter(m => m.category === cat);
    return list.length ? `<section class="card"><h3>${esc(label)}</h3><ul class="list">${list.map(memoryRow).join('')}</ul></section>` : '';
  }).join('')}
  ${!appr.length ? '<section class="card"><p class="empty">No memories yet.</p></section>' : ''}
  <section class="card"><h3>Add a memory</h3>
    <form data-form="memAdd" class="stack">
      <label class="field"><span>Something the coach should know</span><textarea name="text" rows="2" maxlength="500" required></textarea></label>
      <label class="field"><span>Category</span><select name="category">${K.MEMORY_CATEGORIES.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select></label>
      <button class="btn soft">Add</button>
    </form>
  </section>
  ${k.forget.length ? `<section class="card"><details class="reflect"><summary>Forget list (${k.forget.length})</summary>
    <p class="tiny muted">The coach won't suggest these again. Remove one to allow it.</p>
    <ul class="list">${k.forget.map((f, i) => `<li class="row"><span class="row-main static small">${esc(f.text)}</span><button class="btn ghost small" data-act="forgetRemove" data-i="${i}">Allow</button></li>`).join('')}</ul></details></section>` : ''}`;
}

function settingsView(c) {
  const k = coach();
  const s = k.settings;
  const m = K.monthSpend(k, c.today);
  const g = usd => K.fmtGbp(K.gbp(k, usd));
  return `${head('Coach settings')}
  <section class="card"><h3>1. Your private relay</h3>
    <p class="muted small">The coach talks to the AI through a small relay you own on Cloudflare, which holds the API key. <a class="link" href="${SETUP_GUIDE}" target="_blank" rel="noopener">Setup guide</a></p>
    <form data-form="coachConnect" class="stack">
      <label class="field"><span>Relay address</span><input name="workerUrl" type="url" inputmode="url" placeholder="https://project25-coach.yourname.workers.dev" value="${esc(s.workerUrl)}" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
      <div class="field"><span>Device token (paste into Cloudflare as DEVICE_TOKEN)</span>
        ${s.deviceToken ? `<code class="token" data-test="device-token">${esc(s.deviceToken)}</code>
          <div class="row-btns"><button type="button" class="btn ghost small" data-act="tokenCopy">Copy</button><button type="button" class="btn ghost small" data-act="tokenNew">Replace token</button></div>`
          : '<button type="button" class="btn soft small" data-act="tokenNew">Create device token</button>'}
      </div>
      <div class="row-btns"><button class="btn soft">Save</button><button type="button" class="btn ghost" data-act="coachTest" ${s.workerUrl && s.deviceToken ? '' : 'disabled'}>Test connection</button></div>
      ${lastHealth ? `<p class="small ok-text" data-test="health">Connected. Model: ${esc(lastHealth.chatModel)}. Caps: ${g(lastHealth.dailyCapUsd)} a day, ${g(lastHealth.monthlyCapUsd)} a month.</p>` : ''}
    </form>
  </section>

  <section class="card"><h3>2. Switch on</h3>
    ${s.enabled ? `<p class="small">On since ${esc(formatShort(todayKey(new Date(s.consentAt))))}. Each message sends your words, recent messages in that conversation, your approved memories and the categories below to Anthropic (the AI provider) via your relay.</p>
      <button class="btn ghost" data-act="coachDisable">Switch coach off</button>`
      : `<p class="small">When on, each message sends your words, recent messages in that conversation, your approved memories and only the categories you allow below, to Anthropic via your relay. Anthropic doesn't use API data for training by default. Nothing is sent in the background.</p>
      <label class="toggle"><input type="checkbox" id="consent"> I understand and want to switch the coach on</label>
      <button class="btn primary" data-act="coachEnable" style="margin-top:12px" ${s.workerUrl && s.deviceToken ? '' : 'disabled'}>Switch on</button>`}
  </section>

  <section class="card"><h3>Coaching style</h3>
    ${chips('intensity', K.INTENSITIES.map(i => [i.id, i.label]), s.intensity, { act: 'coachIntensity' })}
    <p class="tiny muted" style="margin-top:8px">${esc((K.INTENSITIES.find(i => i.id === s.intensity) || K.INTENSITIES[1]).prompt.split(': ')[1])}</p>
  </section>

  <section class="card"><h3>What the coach can see</h3>
    <p class="tiny muted">Sensitive categories are off until you switch them on. Your profile and approved memories are always included.</p>
    <ul class="list">${K.PERMISSIONS.map(p => `<li class="row"><label class="toggle grow"><span class="row-main static"><span class="row-title">${esc(p.label)}</span>${p.sensitive ? '<span class="row-meta">Sensitive</span>' : ''}</span>
      <input type="checkbox" data-change="coachPerm" data-id="${p.id}" ${s.permissions[p.id] ? 'checked' : ''}></label></li>`).join('')}</ul>
    <button class="btn ghost small" data-act="coachPreview">Preview exactly what is sent</button>
  </section>

  <section class="card"><h3>Spending</h3>
    <p class="small" data-test="spend">This month on this phone: <b>${g(m.usd)}</b> (${m.requests} requests) · today ${g(m.today)}</p>
    ${lastHealth ? `<p class="small">Relay totals: ${g(lastHealth.dayUsd)} today, ${g(lastHealth.monthUsd)} this month.</p>` : ''}
    <p class="tiny muted">Caps are enforced by your relay: ${g(s.caps.dailyCapUsd)} a day and ${g(s.caps.monthlyCapUsd)} a month. Change them in Cloudflare (DAILY_CAP_USD, MONTHLY_CAP_USD). Estimates use £1 = $${s.usdPerGbp}.</p>
    ${spendBanner(c)}
  </section>

  <section class="card"><h3>Coach data</h3>
    <p class="tiny muted">Stored only on this phone and included in your backups (without the device token).</p>
    <div class="stack">
      <button class="btn ghost danger-text" data-act="coachWipe" data-what="chats">Delete all conversations</button>
      <button class="btn ghost danger-text" data-act="coachWipe" data-what="memory">Delete all memories and profile</button>
      <button class="btn ghost danger-text" data-act="coachWipe" data-what="all">Delete all coach data and settings</button>
    </div>
  </section>`;
}

// ---------- Sending ----------

function refresh(c) { if (location.hash.startsWith('#/coach')) c.render(); }

function scrollChat() {
  requestAnimationFrame(() => window.scrollTo(0, document.body.scrollHeight));
}

async function sendTurn(c, conv) {
  const k = coach();
  if (!K.ready(k)) { toast('Set up and switch on the coach first.'); return; }
  const messages = K.apiMessages(conv);
  if (!messages.length) return;
  const req = chatRequest(c.s, k, conv, messages, c.today, { now: new Date() });
  const controller = new AbortController();
  pending = { convId: conv.id, controller, text: '' };
  refresh(c); scrollChat();
  try {
    const out = await api.stream(k.settings, { purpose: req.purpose, system: req.system, messages: req.messages }, {
      signal: controller.signal,
      onText: t => {
        pending.text = t;
        const el = document.getElementById('stream-bubble');
        if (el) { el.innerHTML = fmt(t); scrollChat(); }
      },
    });
    const usd = K.costUsd(out.model || 'claude-sonnet-5-5', out.usage);
    await db.update(x => {
      const cv = x.conversations.find(y => y.id === conv.id);
      if (!cv) return;
      if (out.stop_reason === 'refusal') cv.messages.push({ id: K.cid(), role: 'assistant', text: out.text, error: 'The AI declined to answer that. Try rephrasing, or start a new conversation.', at: nowIso() });
      else if (out.text.trim()) cv.messages.push({ id: K.cid(), role: 'assistant', text: out.text, at: nowIso() });
      else cv.messages.push({ id: K.cid(), role: 'assistant', text: '', error: 'The coach sent an empty reply.', at: nowIso() });
      cv.updatedAt = nowIso();
      K.recordUsage(x, c.today, usd);
    });
  } catch (err) {
    const stopped = err.name === 'AbortError';
    const partial = pending ? pending.text : '';
    await db.update(x => {
      const cv = x.conversations.find(y => y.id === conv.id);
      if (!cv) return;
      if (stopped && partial.trim()) cv.messages.push({ id: K.cid(), role: 'assistant', text: partial, stopped: true, at: nowIso() });
      else if (!stopped) cv.messages.push({ id: K.cid(), role: 'assistant', text: err.partial || '', error: err.message || 'Something went wrong.', at: nowIso() });
      cv.updatedAt = nowIso();
    });
    if (err.code === 'cap_reached' && err.monthlyCapUsd) {
      lastHealth = { ...(lastHealth || {}), ...err };
      await db.update(x => { x.settings.caps = { dailyCapUsd: err.dailyCapUsd, monthlyCapUsd: err.monthlyCapUsd }; });
    }
  } finally {
    pending = null;
    refresh(c); scrollChat();
  }
}

async function addUserMessage(c, conv, text) {
  await db.update(x => {
    const cv = x.conversations.find(y => y.id === conv.id);
    cv.messages.push({ id: K.cid(), role: 'user', text, at: nowIso() });
    if (cv.kind === 'chat' && cv.messages.filter(m => m.role === 'user').length === 1) cv.title = K.titleFrom(text);
    cv.updatedAt = nowIso();
    if (cv.status === 'paused') cv.status = 'active';
  });
  return sendTurn(c, findConv(conv.id));
}

async function startConversation(c, kind, firstText) {
  if (!K.ready(coach())) { c.go('coach/settings'); return; }
  let conv;
  await db.update(x => { conv = K.newConversation(x, kind, nowIso()); });
  c.go(`coach/c/${conv.id}`);
  if (firstText) await addUserMessage(c, conv, firstText);
}

// ---------- Profile and memory suggestions ----------

async function buildProfile(c, conv) {
  const k = coach();
  toast('Building your profile…');
  let out;
  try {
    out = await api.complete(k.settings, { purpose: 'chat', system: PROFILE_PROMPT, messages: [{ role: 'user', content: `INTERVIEW:\n\n${transcript(conv)}` }] });
  } catch (err) { toast(err.message); return; }
  await db.update(x => K.recordUsage(x, c.today, out.costUsd || K.costUsd(out.model, out.usage)));
  const data = K.extractJson(out.text);
  if (!data || typeof data.summary !== 'string') { toast("Couldn't read the profile. Try again."); return; }
  const mems = K.filterSuggestions(coach(), data.memories);
  openSheet('Review your profile', `<form data-form="profileApprove" data-conv="${conv.id}" class="stack">
      <p class="tiny muted">Edit anything that's wrong. Untick anything you don't want remembered. Nothing is saved until you approve.</p>
      <label class="field"><span>Summary</span><textarea name="summary" rows="7" maxlength="4000">${esc(data.summary)}</textarea></label>
      <div class="field"><span>Memories</span>
        ${mems.map((m, i) => `<div class="mem-review"><input type="checkbox" name="keep${i}" checked aria-label="Keep">
          <input name="text${i}" value="${esc(m.text)}" maxlength="500"><input type="hidden" name="cat${i}" value="${m.category}"><input type="hidden" name="kind${i}" value="${m.kind}">
          <span class="badge ${m.kind}">${m.kind === 'fact' ? 'Fact' : 'Assumption'}</span></div>`).join('') || '<p class="empty">No memories suggested.</p>'}
        <input type="hidden" name="count" value="${mems.length}">
      </div>
      <button class="btn primary">Approve and save</button>
    </form>`);
}

async function suggestMemories(c, conv) {
  const k = coach();
  const known = K.approvedMemories(k).map(m => `- ${m.text}`).join('\n') || '- (nothing yet)';
  const msgs = { ...conv, messages: conv.messages.slice(-30) };
  toast('Looking for things worth remembering…');
  let out;
  try {
    out = await api.complete(k.settings, { purpose: 'background', system: SUGGEST_PROMPT, messages: [{ role: 'user', content: `KNOWN:\n${known}\n\nCONVERSATION:\n\n${transcript(msgs)}` }] });
  } catch (err) { toast(err.message); return; }
  const list = K.filterSuggestions(coach(), K.extractJson(out.text));
  await db.update(x => {
    K.recordUsage(x, c.today, out.costUsd || K.costUsd(out.model, out.usage));
    for (const m of list) K.addMemory(x, { ...m, status: 'pending', source: 'chat', sourceId: conv.id }, nowIso());
  });
  toast(list.length ? `${list.length} suggestion${list.length === 1 ? '' : 's'} to review` : 'Nothing new worth remembering.');
  if (list.length) c.go('coach/memory');
}

function previewSheet(c) {
  const ctx = buildContext(c.s, coach(), c.today, { now: new Date() });
  openSheet('What the coach can see', `<p class="tiny muted">This is the exact app information sent with each message, plus your recent messages in that conversation. Change categories in Coach settings.</p>
    <pre class="preview" data-test="preview">${esc(ctx.text)}</pre>`);
}

// ---------- Actions ----------

export const actions = {
  coachSearch(el, e, c) {
    query = el.value;
    const ul = document.getElementById('conv-list');
    if (ul) ul.innerHTML = convRows(c, K.searchConversations(coach(), query));
  },
  coachGrow(el) { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 180)}px`; },
  coachNew(el, e, c) { return startConversation(c, 'chat'); },
  coachStarter(el, e, c) { return startConversation(c, 'chat', el.dataset.text); },
  coachInterview(el, e, c) { return startConversation(c, 'interview', "Hi, I'm ready to start the interview."); },
  coachStop() { if (pending) pending.controller.abort(); },
  coachRetry(el, e, c) {
    const conv = findConv(c.route.params[1]);
    if (!conv || pending) return;
    return db.update(() => { while (conv.messages.length && conv.messages[conv.messages.length - 1].role === 'assistant') conv.messages.pop(); }).then(() => sendTurn(c, conv));
  },
  coachRegenerate(el, e, c) { return actions.coachRetry(el, e, c); },
  coachEdit(el, e, c) {
    const conv = findConv(c.route.params[1]);
    const m = conv && conv.messages.find(x => x.id === el.dataset.id);
    if (!m) return;
    const later = conv.messages.length - conv.messages.indexOf(m) - 1;
    openSheet('Edit message', `<form data-form="coachEditSave" data-id="${m.id}" class="stack">
      <textarea name="text" rows="4" required>${esc(m.text)}</textarea>
      ${later ? `<p class="tiny muted">The ${later} message${later === 1 ? '' : 's'} after this will be replaced with a new reply.</p>` : ''}
      <button class="btn primary">Save and resend</button></form>`);
  },
  coachSkip(el, e, c) { const conv = findConv(c.route.params[1]); if (conv && !pending) return addUserMessage(c, conv, 'Skip this question.'); },
  coachPause(el, e, c) {
    const conv = findConv(c.route.params[1]);
    if (pending) pending.controller.abort();
    return db.update(() => { if (conv) conv.status = 'paused'; }).then(() => { toast('Interview paused. Resume any time.'); c.go('coach'); });
  },
  coachFinish(el, e, c) { const conv = findConv(c.route.params[1]); if (conv) return buildProfile(c, conv); },
  coachConvMenu(el, e, c) {
    const conv = findConv(el.dataset.id);
    openSheet('Conversation', `<div class="stack">
      <form data-form="coachRename" data-id="${conv.id}" class="inline-add"><input name="title" value="${esc(conv.title)}" maxlength="80" aria-label="Title"><button class="btn soft">Rename</button></form>
      <button class="btn soft" data-act="coachSuggest" data-id="${conv.id}" ${K.ready(coach()) && conv.messages.length >= 2 ? '' : 'disabled'}>Suggest memories from this chat</button>
      ${conv.kind === 'interview' ? `<button class="btn soft" data-act="coachFinishFromMenu" data-id="${conv.id}" ${conv.messages.length >= 4 ? '' : 'disabled'}>Build profile from this interview</button>` : ''}
      <button class="btn ghost danger-text" data-act="coachDeleteConv" data-id="${conv.id}">Delete conversation</button></div>`);
  },
  coachFinishFromMenu(el, e, c) { closeSheet(); return buildProfile(c, findConv(el.dataset.id)); },
  coachSuggest(el, e, c) { closeSheet(); return suggestMemories(c, findConv(el.dataset.id)); },
  coachDeleteConv(el, e, c) {
    const id = el.dataset.id;
    confirmSheet('Delete conversation?', 'This removes it from this phone. Memories you approved stay until you delete them.', 'Delete', () => {
      db.update(x => { x.conversations = x.conversations.filter(y => y.id !== id); }).then(() => { toast('Conversation deleted'); c.go('coach'); });
    });
  },
  coachPreview(el, e, c) { previewSheet(c); },
  coachIntensity(el, e, c) { return db.update(x => { x.settings.intensity = el.dataset.value; }).then(() => c.render()); },
  coachPerm(el, e, c) { return db.update(x => { x.settings.permissions[el.dataset.id] = el.checked; }).then(() => c.render()); },
  tokenNew(el, e, c) {
    const run = () => db.update(x => { x.settings.deviceToken = api.newDeviceToken(); }).then(() => { lastHealth = null; c.render(); toast('New token created. Paste it into Cloudflare as DEVICE_TOKEN.'); });
    if (coach().settings.deviceToken) confirmSheet('Replace device token?', 'The old token stops working straight away. You will need to paste the new one into Cloudflare.', 'Replace', run);
    else return run();
  },
  tokenCopy() {
    const t = coach().settings.deviceToken;
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Copied'), () => toast('Select the token and copy it.'));
  },
  async coachTest(el, e, c) {
    el.disabled = true;
    try {
      lastHealth = await api.health(coach().settings);
      await db.update(x => { x.settings.caps = { dailyCapUsd: lastHealth.dailyCapUsd, monthlyCapUsd: lastHealth.monthlyCapUsd }; });
      toast(lastHealth.kv ? 'Connected' : 'Connected, but the SPEND store is missing, so caps cannot be enforced. See the setup guide.');
    } catch (err) { lastHealth = null; toast(err.message); }
    c.render();
  },
  coachEnable(el, e, c) {
    if (!document.getElementById('consent')?.checked) { toast('Tick the box to confirm first.'); return; }
    return db.update(x => { x.settings.enabled = true; x.settings.consentAt = nowIso(); }).then(() => { toast('Coach switched on'); c.go('coach'); });
  },
  coachDisable(el, e, c) { return db.update(x => { x.settings.enabled = false; x.settings.consentAt = null; }).then(() => { toast('Coach switched off. Nothing will be sent.'); c.render(); }); },
  coachWipe(el, e, c) {
    const what = el.dataset.what;
    const copy = {
      chats: ['Delete all conversations?', 'Every conversation is removed from this phone. Memories stay.'],
      memory: ['Delete all memories and your profile?', 'They are removed and added to the forget list so they are not suggested again.'],
      all: ['Delete all coach data?', 'Conversations, memories, profile, forget list, spend history and relay settings are removed from this phone. Your relay on Cloudflare is not touched.'],
    }[what];
    confirmSheet(copy[0], copy[1], 'Delete', async () => {
      if (what === 'all') { await db.clear(); lastHealth = null; }
      else await db.update(x => {
        if (what === 'chats') x.conversations = [];
        if (what === 'memory') { for (const m of [...x.memories]) K.deleteMemory(x, m.id, nowIso()); x.profile = null; }
      });
      toast('Deleted'); c.render();
    }, { typed: 'DELETE' });
  },
  memApprove(el, e, c) {
    return db.update(x => {
      const m = x.memories.find(y => y.id === el.dataset.id);
      if (m) { m.status = 'approved'; m.updatedAt = nowIso(); }
    }).then(() => c.render());
  },
  memEdit(el) {
    const m = coach().memories.find(y => y.id === el.dataset.id);
    if (!m) return;
    openSheet('Edit memory', `<form data-form="memSave" data-id="${m.id}" class="stack">
      <textarea name="text" rows="3" maxlength="500" required>${esc(m.text)}</textarea>
      <label class="field"><span>Category</span><select name="category">${K.MEMORY_CATEGORIES.map(([v, l]) => `<option value="${v}" ${v === m.category ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <label class="field"><span>Type</span><select name="kind"><option value="fact" ${m.kind === 'fact' ? 'selected' : ''}>Fact (true)</option><option value="assumption" ${m.kind === 'assumption' ? 'selected' : ''}>Assumption (not confirmed)</option></select></label>
      <button class="btn primary">${m.status === 'pending' ? 'Save and keep' : 'Save'}</button></form>`);
  },
  memDelete(el, e, c) {
    const m = coach().memories.find(y => y.id === el.dataset.id);
    if (!m) return;
    const go = () => db.update(x => { K.deleteMemory(x, m.id, nowIso()); return K.scrubProfile(x); })
      .then(() => { toast(m.status === 'pending' ? 'Dismissed' : 'Memory deleted'); c.render(); });
    if (m.status === 'pending') return go();
    confirmSheet('Delete this memory?', `"${m.text}" will be removed, added to the forget list, and taken out of your profile summary if it's mentioned there.`, 'Delete', go);
  },
  forgetRemove(el, e, c) { return db.update(x => { x.forget.splice(Number(el.dataset.i), 1); }).then(() => c.render()); },
  profileEdit() {
    openSheet('Edit profile', `<form data-form="profileSave" class="stack"><textarea name="text" rows="9" maxlength="4000" required>${esc(coach().profile.text)}</textarea><button class="btn primary">Save</button></form>`);
  },
  profileDelete(el, e, c) {
    confirmSheet('Delete your profile?', 'The summary is removed. Your individual memories stay. You can redo the interview any time.', 'Delete', () => {
      db.update(x => { x.profile = null; for (const cv of x.conversations) if (cv.kind === 'interview') cv.status = 'done'; }).then(() => { toast('Profile deleted'); c.render(); });
    });
  },
};

export const forms = {
  coachSend(data, f, c) {
    const text = (data.text || '').trim();
    const conv = findConv(c.route.params[1]);
    if (!text || !conv || pending) return;
    f.reset();
    return addUserMessage(c, conv, text);
  },
  coachEditSave(data, f, c) {
    const conv = findConv(c.route.params[1]);
    const text = (data.text || '').trim();
    if (!conv || !text) return;
    closeSheet();
    return db.update(() => {
      const i = conv.messages.findIndex(m => m.id === f.dataset.id);
      if (i < 0) return;
      conv.messages[i].text = text;
      conv.messages[i].at = nowIso();
      conv.messages.splice(i + 1);
      conv.updatedAt = nowIso();
    }).then(() => sendTurn(c, conv));
  },
  coachRename(data, f, c) {
    const title = (data.title || '').trim();
    if (!title) return;
    closeSheet();
    return db.update(x => { const cv = x.conversations.find(y => y.id === f.dataset.id); if (cv) cv.title = title.slice(0, 80); }).then(() => c.render());
  },
  coachConnect(data, f, c) {
    const url = (data.workerUrl || '').trim().replace(/\/+$/, '');
    if (url && !/^https:\/\/[^\s/]+/.test(url)) { toast('The relay address must start with https://'); return; }
    return db.update(x => { x.settings.workerUrl = url; }).then(() => { lastHealth = null; toast('Saved'); c.render(); });
  },
  profileApprove(data, f, c) {
    const summary = (data.summary || '').trim();
    const n = Number(data.count) || 0;
    closeSheet();
    return db.update(x => {
      if (summary) x.profile = { text: summary.slice(0, 4000), approvedAt: nowIso(), sourceId: f.dataset.conv };
      for (let i = 0; i < n; i++) {
        const text = (data[`text${i}`] || '').trim();
        if (data[`keep${i}`] && text) K.addMemory(x, { text, category: data[`cat${i}`], kind: data[`kind${i}`], status: 'approved', source: 'interview', sourceId: f.dataset.conv }, nowIso());
      }
      const cv = x.conversations.find(y => y.id === f.dataset.conv);
      if (cv) cv.status = 'done';
    }).then(() => { toast('Profile saved'); c.go('coach/memory'); });
  },
  profileSave(data, f, c) {
    const text = (data.text || '').trim();
    if (!text) return;
    closeSheet();
    return db.update(x => { x.profile = { ...(x.profile || {}), text: text.slice(0, 4000), approvedAt: nowIso() }; }).then(() => c.render());
  },
  memAdd(data, f, c) {
    const text = (data.text || '').trim();
    if (!text) return;
    return db.update(x => K.addMemory(x, { text, category: data.category, kind: 'fact', status: 'approved', source: 'manual' }, nowIso()))
      .then(() => { toast('Added'); c.render(); });
  },
  memSave(data, f, c) {
    const text = (data.text || '').trim();
    if (!text) return;
    closeSheet();
    return db.update(x => {
      const m = x.memories.find(y => y.id === f.dataset.id);
      if (!m) return;
      Object.assign(m, { text: text.slice(0, 500), category: data.category, kind: data.kind === 'assumption' ? 'assumption' : 'fact', status: 'approved', updatedAt: nowIso() });
    }).then(() => c.render());
  },
};

// Dashboard card on Today.
export function card(c) {
  if (!db.isLoaded()) return '';
  const k = coach();
  const interview = k.conversations.find(x => x.kind === 'interview' && x.status !== 'done');
  const r = K.ready(k);
  return `<section class="card coach" data-card="coach">
    <div class="card-head"><h3>${icon('spark')} Ask 25</h3><a class="link small" href="#/coach">Open</a></div>
    ${!r ? '<p class="muted small">Your coach isn\'t connected yet. Nothing is sent anywhere until you set it up and switch it on.</p><a class="btn soft small" href="#/coach/settings">Set up coach</a>'
      : interview ? '<p class="muted small">You paused the getting-to-know-you interview.</p><a class="btn soft small" href="#/coach/c/' + interview.id + '">Resume interview</a>'
        : `<div class="chips">${STARTERS.slice(0, 3).map(s => `<button class="chip" data-act="coachStarter" data-text="${esc(s)}">${esc(s)}</button>`).join('')}</div>`}
  </section>`;
}
