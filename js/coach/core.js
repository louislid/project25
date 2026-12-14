// Ask 25 coach: data model, memory rules, permissions and cost maths.
// Pure functions only (no DOM, no storage, no network) so all of it is unit-tested in Node.
// Nothing in this file sends data anywhere.

export const COACH_VERSION = 1;

// Data categories the coach may read. Sensitive ones are OFF until the owner turns them on.
export const PERMISSIONS = [
  { id: 'tasks', label: 'Tasks and priorities', sensitive: false, on: true },
  { id: 'goals', label: 'Goals', sensitive: false, on: true },
  { id: 'habits', label: 'Daily commitments (habits)', sensitive: false, on: true },
  { id: 'gym', label: 'Gym and bodyweight', sensitive: false, on: true },
  { id: 'mood', label: 'Mood and check-ins', sensitive: true, on: false },
  { id: 'journal', label: 'Journal entries', sensitive: true, on: false },
  { id: 'substances', label: 'Sobriety and substance logs', sensitive: true, on: false },
  { id: 'finance', label: 'Finance tasks, goals and money saved', sensitive: true, on: false },
];

export const INTENSITIES = [
  { id: 'gentle', label: 'Gentle', prompt: 'Gentle: warm, patient and encouraging. Celebrate small steps. Suggest, never push. If they are struggling, lower the bar.' },
  { id: 'balanced', label: 'Balanced', prompt: 'Balanced: supportive but honest. Name avoidance kindly when you see it, and always end with one clear next step.' },
  { id: 'strict', label: 'Strict', prompt: 'Strict: direct and firm, like a good personal trainer. Hold them to what they said they would do, call out excuses plainly, set a concrete deadline. Never shaming or insulting.' },
];

export const MEMORY_CATEGORIES = [
  ['about', 'About me'], ['goals', 'Goals and motivation'], ['health', 'Health and fitness'],
  ['routine', 'Routine'], ['challenges', 'Challenges'], ['coaching', 'How to coach me'], ['other', 'Other'],
];

// Claude API prices, USD per million tokens (checked 14 Dec 2026). Used for on-phone estimates;
// the Worker keeps its own copy and enforces the real caps.
export const PRICES = {
  'claude-sonnet-5-5': { in: 2, out: 10, cacheRead: 0.10, cacheWrite: 2.5 },
  'claude-haiku-5-5': { in: 0.10, out: 0.50, cacheRead: 0.01, cacheWrite: 0.125 },
};

let n = 0;
export function cid() { n = (n + 1) % 1e6; return Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + n.toString(36); }

export function defaultCoach() {
  return {
    version: COACH_VERSION,
    settings: {
      enabled: false, consentAt: null, workerUrl: '', deviceToken: '',
      intensity: 'balanced',
      permissions: Object.fromEntries(PERMISSIONS.map(p => [p.id, p.on])),
      usdPerGbp: 1.27,
      caps: { dailyCapUsd: 1.25, monthlyCapUsd: 19 }, // last values reported by your Worker
    },
    conversations: [],
    memories: [],
    forget: [],
    profile: null,
    usage: {},
  };
}

const arr = v => (Array.isArray(v) ? v : []);
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const str = (v, d = '') => (typeof v === 'string' ? v : d);

export function normaliseCoach(input) {
  const base = defaultCoach();
  const raw = obj(input);
  const st = obj(raw.settings);
  const perms = obj(st.permissions);
  const settings = {
    ...base.settings,
    enabled: !!st.enabled && !!st.consentAt,
    consentAt: str(st.consentAt) || null,
    workerUrl: str(st.workerUrl).trim(),
    deviceToken: str(st.deviceToken),
    intensity: INTENSITIES.some(i => i.id === st.intensity) ? st.intensity : 'balanced',
    permissions: Object.fromEntries(PERMISSIONS.map(p => [p.id, typeof perms[p.id] === 'boolean' ? perms[p.id] : p.on])),
    usdPerGbp: Number(st.usdPerGbp) > 0 ? Number(st.usdPerGbp) : 1.27,
    caps: {
      dailyCapUsd: Number(obj(st.caps).dailyCapUsd) > 0 ? Number(st.caps.dailyCapUsd) : 1.25,
      monthlyCapUsd: Number(obj(st.caps).monthlyCapUsd) > 0 ? Number(st.caps.monthlyCapUsd) : 19,
    },
  };
  const conversations = arr(raw.conversations).filter(c => c && c.id).map(c => ({
    id: String(c.id), title: str(c.title, 'Conversation').slice(0, 80), kind: c.kind === 'interview' ? 'interview' : 'chat',
    status: ['active', 'paused', 'done'].includes(c.status) ? c.status : 'active',
    createdAt: str(c.createdAt), updatedAt: str(c.updatedAt || c.createdAt),
    messages: arr(c.messages).filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string').map(m => ({
      id: String(m.id || cid()), role: m.role, text: m.text, at: str(m.at),
      ...(m.stopped ? { stopped: true } : {}), ...(m.error ? { error: str(m.error) } : {}),
    })),
  }));
  const memories = arr(raw.memories).filter(m => m && m.id && str(m.text).trim()).map(m => ({
    id: String(m.id), text: str(m.text).trim().slice(0, 500),
    category: MEMORY_CATEGORIES.some(c => c[0] === m.category) ? m.category : 'other',
    kind: m.kind === 'assumption' ? 'assumption' : 'fact',
    status: m.status === 'pending' ? 'pending' : 'approved',
    source: ['interview', 'chat', 'manual'].includes(m.source) ? m.source : 'manual',
    sourceId: m.sourceId ? String(m.sourceId) : null,
    createdAt: str(m.createdAt), updatedAt: str(m.updatedAt || m.createdAt),
  }));
  const forget = arr(raw.forget).filter(f => f && str(f.text)).map(f => ({ text: str(f.text), at: str(f.at) }));
  const p = obj(raw.profile);
  const profile = str(p.text).trim() ? { text: str(p.text).trim().slice(0, 4000), approvedAt: str(p.approvedAt), sourceId: p.sourceId ? String(p.sourceId) : null } : null;
  const usage = {};
  for (const [k, v] of Object.entries(obj(raw.usage))) if (/^\d{4}-\d{2}$/.test(k)) {
    const u = obj(v);
    usage[k] = { usd: Number(u.usd) || 0, requests: Number(u.requests) || 0, days: obj(u.days) };
  }
  return { version: COACH_VERSION, settings, conversations, memories, forget, profile, usage };
}

// Backups never contain the device token (like the app lock PIN).
export function exportable(coach) {
  const c = normaliseCoach(JSON.parse(JSON.stringify(coach)));
  c.settings.deviceToken = '';
  c.settings.enabled = false;
  return c;
}

// ---------- Memory rules ----------

export function normText(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9£$%\s]/g, ' ').replace(/\s+/g, ' ').trim();
}
const STOP = new Set(['i', 'a', 'an', 'the', 'and', 'or', 'to', 'of', 'my', 'me', 'is', 'am', 'are', 'in', 'on', 'at', 'for', 'with', 'it', 'be', 'that', 'this', 'he', 'she', 'they', 'his', 'her', 'their', 'louis', 'user', 'wants', 'want']);
function tokens(s) { return new Set(normText(s).split(' ').filter(w => w && !STOP.has(w))); }
export function similarity(a, b) {
  const A = tokens(a), B = tokens(b);
  if (!A.size || !B.size) return normText(a) === normText(b) ? 1 : 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / Math.min(A.size, B.size);
}

// Is this text something the owner deleted? Deleted memories must never silently come back.
export function isForgotten(coach, text, threshold = 0.75) {
  return coach.forget.some(f => similarity(f.text, text) >= threshold);
}

// Filters model-suggested memories: drops forgotten ones, duplicates and junk.
export function filterSuggestions(coach, suggestions) {
  const out = [];
  for (const s of arr(suggestions)) {
    const text = str(s && s.text).trim().slice(0, 500);
    if (text.length < 4) continue;
    if (isForgotten(coach, text)) continue;
    if (coach.memories.some(m => similarity(m.text, text) >= 0.8)) continue;
    if (out.some(m => similarity(m.text, text) >= 0.8)) continue;
    out.push({
      text,
      category: MEMORY_CATEGORIES.some(c => c[0] === s.category) ? s.category : 'other',
      kind: s.kind === 'assumption' ? 'assumption' : 'fact',
    });
  }
  return out;
}

export function addMemory(coach, { text, category = 'other', kind = 'fact', status = 'approved', source = 'manual', sourceId = null }, nowIso) {
  const m = { id: cid(), text: text.trim().slice(0, 500), category, kind, status, source, sourceId, createdAt: nowIso, updatedAt: nowIso };
  coach.memories.push(m);
  // Approving something again lifts it off the forget list.
  if (status === 'approved') coach.forget = coach.forget.filter(f => similarity(f.text, m.text) < 0.75);
  return m;
}

export function deleteMemory(coach, id, nowIso) {
  const m = coach.memories.find(x => x.id === id);
  if (!m) return null;
  coach.memories = coach.memories.filter(x => x.id !== id);
  if (m.status === 'approved' || m.status === 'pending') coach.forget.push({ text: m.text, at: nowIso });
  return m;
}

// The profile is a summary, so it could still mention something deleted. Remove any sentence
// that matches the forget list. Returns the number of sentences removed.
export function scrubProfile(coach) {
  if (!coach.profile) return 0;
  const parts = coach.profile.text.split(/(?<=[.!?])\s+/);
  const keep = parts.filter(p => !isForgotten(coach, p));
  const removed = parts.length - keep.length;
  if (removed) coach.profile.text = keep.join(' ').trim();
  if (!coach.profile.text) coach.profile = null;
  return removed;
}

// Profile text with forgotten sentences removed (used when building context, as a second safeguard).
export function profileText(coach) {
  if (!coach.profile) return '';
  return coach.profile.text.split(/(?<=[.!?])\s+/).filter(p => !isForgotten(coach, p)).join(' ').trim();
}

export function approvedMemories(coach) { return coach.memories.filter(m => m.status === 'approved'); }

// ---------- Conversations ----------

export function newConversation(coach, kind, nowIso) {
  const c = { id: cid(), title: kind === 'interview' ? 'Getting to know you' : 'New conversation', kind, status: 'active', createdAt: nowIso, updatedAt: nowIso, messages: [] };
  coach.conversations.unshift(c);
  return c;
}

export function titleFrom(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  return t.length > 42 ? `${t.slice(0, 40).trim()}…` : (t || 'New conversation');
}

export function searchConversations(coach, q) {
  const s = normText(q);
  if (!s) return coach.conversations;
  return coach.conversations.filter(c => normText(c.title).includes(s) || c.messages.some(m => normText(m.text).includes(s)));
}

// Messages sent to the model: the last `limit` turns, starting with a user turn, no failed/empty replies.
export function apiMessages(conv, limit = 24) {
  const ms = conv.messages.filter(m => m.text.trim() && !m.error).map(m => ({ role: m.role, content: m.text }));
  const merged = [];
  for (const m of ms) {
    const last = merged[merged.length - 1];
    if (last && last.role === m.role) last.content += `\n\n${m.content}`;
    else merged.push({ ...m });
  }
  let out = merged.slice(-limit);
  while (out.length && out[0].role !== 'user') out = out.slice(1);
  return out;
}

// ---------- Costs ----------

export function costUsd(model, usage) {
  const p = PRICES[model] || PRICES['claude-sonnet-5-5'];
  const u = obj(usage);
  return ((Number(u.input_tokens) || 0) * p.in + (Number(u.output_tokens) || 0) * p.out
    + (Number(u.cache_read_input_tokens) || 0) * p.cacheRead + (Number(u.cache_creation_input_tokens) || 0) * p.cacheWrite) / 1e6;
}

export function recordUsage(coach, today, usd) {
  const m = today.slice(0, 7);
  const u = coach.usage[m] || (coach.usage[m] = { usd: 0, requests: 0, days: {} });
  u.usd += usd; u.requests += 1;
  u.days[today] = (u.days[today] || 0) + usd;
}

export function monthSpend(coach, today) {
  const u = coach.usage[today.slice(0, 7)];
  return { usd: u ? u.usd : 0, today: u ? (u.days[today] || 0) : 0, requests: u ? u.requests : 0 };
}

export function gbp(coach, usd) { return usd / coach.settings.usdPerGbp; }
export function fmtGbp(gbpValue) { return gbpValue < 1 ? `${Math.round(gbpValue * 100)}p` : `£${gbpValue.toFixed(2)}`; }

// Warning level for spend against the monthly cap: null, 'half', 'high', 'reached'.
export function spendLevel(spentUsd, capUsd) {
  if (!capUsd) return null;
  const r = spentUsd / capUsd;
  return r >= 1 ? 'reached' : r >= 0.8 ? 'high' : r >= 0.5 ? 'half' : null;
}

export function ready(coach) {
  const s = coach.settings;
  return !!(s.enabled && s.consentAt && /^https:\/\//.test(s.workerUrl) && s.deviceToken.length >= 32);
}

// Pull a JSON value out of a model reply (tolerates code fences or extra words).
export function extractJson(text) {
  const t = String(text || '');
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fence ? fence[1] : t;
  const start = body.search(/[[{]/);
  if (start < 0) return null;
  const open = body[start];
  const close = open === '[' ? ']' : '}';
  const end = body.lastIndexOf(close);
  if (end <= start) return null;
  try { return JSON.parse(body.slice(start, end + 1)); } catch (_) { return null; }
}
