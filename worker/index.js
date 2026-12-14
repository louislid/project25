// Project 25 coach relay: a Cloudflare Worker that sits between the app and the Claude API.
//
// What it does:
//  - Holds the Anthropic API key as a Cloudflare secret, so it is never in the app, the phone or GitHub.
//  - Only accepts requests carrying your device token (another Cloudflare secret) from your app's address.
//  - Chooses the model and limits (the app can't ask for anything more expensive).
//  - Refuses requests once the daily or monthly spend cap is reached.
//  - Streams replies straight through. It never stores or logs what you write: the only thing it
//    keeps is a running spend total per day, in a KV namespace called SPEND.
//
// Settings (Cloudflare dashboard > Worker > Settings > Variables and secrets):
//   ANTHROPIC_API_KEY  secret   your Anthropic Console API key
//   DEVICE_TOKEN       secret   the token shown in Project 25 > Coach settings
//   ALLOWED_ORIGIN     text     https://louislid.github.io
//   DAILY_CAP_USD      text     e.g. 1.25
//   MONTHLY_CAP_USD    text     e.g. 19
//   SPEND              KV namespace binding
//
// Single file, no dependencies, so it can be pasted into the Cloudflare dashboard editor.

const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2026-10-21';
const MODELS = {
  chat: { model: 'claude-sonnet-5-5', maxTokens: 1200, thinking: { type: 'between_tools' } },
  background: { model: 'claude-haiku-5-5', maxTokens: 1500, thinking: { type: 'disabled' } },
};
// USD per million tokens (checked 14 Dec 2026).
const PRICES = {
  'claude-sonnet-5-5': { in: 2, out: 10, cacheRead: 0.10, cacheWrite: 2.5 },
  'claude-haiku-5-5': { in: 0.10, out: 0.50, cacheRead: 0.01, cacheWrite: 0.125 },
};
const MAX_BODY = 250_000;
const MAX_MESSAGES = 60;

export function costUsd(model, u = {}) {
  const p = PRICES[model] || PRICES['claude-sonnet-5-5'];
  return ((u.input_tokens || 0) * p.in + (u.output_tokens || 0) * p.out
    + (u.cache_read_input_tokens || 0) * p.cacheRead + (u.cache_creation_input_tokens || 0) * p.cacheWrite) / 1e6;
}

function cors(env, origin) {
  const allowed = (env.ALLOWED_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean);
  const ok = origin && allowed.includes(origin);
  return {
    ...(ok ? { 'Access-Control-Allow-Origin': origin } : {}),
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

// Constant-time comparison so the token can't be guessed by timing.
function sameToken(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !b || b.length < 32) return false;
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a.charCodeAt(i % (a.length || 1)) || 0) ^ b.charCodeAt(i);
  return diff === 0;
}

function day(now) { return now.toISOString().slice(0, 10); }

async function readSpend(env, now) {
  const month = day(now).slice(0, 7);
  const rec = env.SPEND ? await env.SPEND.get(`m:${month}`, 'json') : null;
  const days = (rec && rec.days) || {};
  const monthUsd = Object.values(days).reduce((a, b) => a + b, 0);
  return { month, days, monthUsd, dayUsd: days[day(now)] || 0 };
}

async function addSpend(env, now, usd) {
  if (!env.SPEND || !(usd > 0)) return;
  const { month, days } = await readSpend(env, now);
  const d = day(now);
  days[d] = (days[d] || 0) + usd;
  await env.SPEND.put(`m:${month}`, JSON.stringify({ days }), { expirationTtl: 60 * 60 * 24 * 100 });
}

function caps(env) {
  return { dailyCapUsd: Number(env.DAILY_CAP_USD) || 1.25, monthlyCapUsd: Number(env.MONTHLY_CAP_USD) || 19 };
}

function validate(body) {
  if (!body || typeof body !== 'object') return 'Bad request';
  if (!MODELS[body.purpose]) return 'Unknown purpose';
  const sys = Array.isArray(body.system) ? body.system : [body.system];
  if (!sys.every(s => typeof s === 'string' && s.length <= 60_000)) return 'Bad system prompt';
  const ms = body.messages;
  if (!Array.isArray(ms) || !ms.length || ms.length > MAX_MESSAGES) return 'Bad messages';
  for (let i = 0; i < ms.length; i++) {
    const m = ms[i];
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string' || !m.content.trim()) return 'Bad message';
    if (i === 0 && m.role !== 'user') return 'First message must be from the user';
    if (i > 0 && ms[i - 1].role === m.role) return 'Messages must alternate';
  }
  if (ms[ms.length - 1].role !== 'user') return 'Last message must be from the user';
  return null;
}

// Reads the SSE stream as it passes through, to pick up token usage for the spend total.
function usageTap(onDone) {
  const dec = new TextDecoder();
  let buf = '';
  const usage = {};
  let model = null;
  const take = line => {
    if (!line.startsWith('data:')) return;
    let ev;
    try { ev = JSON.parse(line.slice(5).trim()); } catch (_) { return; }
    if (ev.type === 'message_start' && ev.message) { model = ev.message.model; Object.assign(usage, ev.message.usage || {}); }
    if (ev.type === 'message_delta' && ev.usage) {
      for (const [k, v] of Object.entries(ev.usage)) if (typeof v === 'number') usage[k] = v;
    }
  };
  return new TransformStream({
    transform(chunk, ctl) {
      ctl.enqueue(chunk);
      buf += dec.decode(chunk, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop();
      lines.forEach(take);
    },
    flush() { if (buf) take(buf); onDone(model, usage); },
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const h = cors(env, origin);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });

    // Only the app's own address, and only with the device token.
    if (origin && !h['Access-Control-Allow-Origin']) return json({ error: 'origin_not_allowed' }, 403, h);
    const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (!sameToken(token, env.DEVICE_TOKEN)) return json({ error: 'unauthorised' }, 401, h);
    if (!env.ANTHROPIC_API_KEY) return json({ error: 'not_configured', message: 'ANTHROPIC_API_KEY secret is missing.' }, 500, h);

    const now = new Date();
    const c = caps(env);

    if (request.method === 'GET' && (url.pathname === '/health' || url.pathname === '/usage')) {
      const sp = await readSpend(env, now);
      return json({ ok: true, chatModel: MODELS.chat.model, dayUsd: sp.dayUsd, monthUsd: sp.monthUsd, ...c, kv: !!env.SPEND }, 200, h);
    }
    if (request.method !== 'POST' || url.pathname !== '/chat') return json({ error: 'not_found' }, 404, h);

    const len = Number(request.headers.get('Content-Length') || 0);
    if (len > MAX_BODY) return json({ error: 'too_large' }, 413, h);
    let body;
    try { const text = await request.text(); if (text.length > MAX_BODY) return json({ error: 'too_large' }, 413, h); body = JSON.parse(text); }
    catch (_) { return json({ error: 'bad_request', message: 'Body must be JSON.' }, 400, h); }
    const bad = validate(body);
    if (bad) return json({ error: 'bad_request', message: bad }, 400, h);

    const sp = await readSpend(env, now);
    if (sp.dayUsd >= c.dailyCapUsd) return json({ error: 'cap_reached', which: 'daily', ...c, dayUsd: sp.dayUsd, monthUsd: sp.monthUsd }, 429, h);
    if (sp.monthUsd >= c.monthlyCapUsd) return json({ error: 'cap_reached', which: 'monthly', ...c, dayUsd: sp.dayUsd, monthUsd: sp.monthUsd }, 429, h);

    const cfg = MODELS[body.purpose];
    const stream = body.stream !== false;
    const system = (Array.isArray(body.system) ? body.system : [body.system]).filter(Boolean).map(text => ({ type: 'text', text }));
    const upstreamBody = {
      model: cfg.model,
      max_tokens: cfg.maxTokens,
      thinking: cfg.thinking,
      system,
      messages: body.messages,
      cache_control: { type: 'ephemeral' },
      stream,
    };

    let res;
    try {
      res = await fetch(API_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': API_VERSION },
        body: JSON.stringify(upstreamBody),
      });
    } catch (_) {
      return json({ error: 'upstream_unreachable' }, 502, h);
    }
    if (!res.ok) {
      // Pass on the reason, never the key or the request.
      let detail = '';
      try { const e = await res.json(); detail = (e && e.error && e.error.message) || ''; } catch (_) { /* ignore */ }
      const code = res.status === 401 || res.status === 403 ? 'bad_api_key' : res.status === 429 ? 'rate_limited'
        : res.status === 529 || res.status === 503 ? 'overloaded' : res.status === 400 && /credit|billing/i.test(detail) ? 'no_credit' : 'upstream_error';
      return json({ error: code, status: res.status, message: detail.slice(0, 300) }, 502, h);
    }

    if (!stream) {
      const data = await res.json();
      const usd = costUsd(data.model || cfg.model, data.usage);
      ctx.waitUntil(addSpend(env, now, usd));
      const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
      return json({ text, stop_reason: data.stop_reason, usage: data.usage, model: data.model, costUsd: usd }, 200, h);
    }

    let finished;
    const done = new Promise(r => { finished = r; });
    ctx.waitUntil(done);
    const tap = usageTap((model, usage) => {
      addSpend(env, now, costUsd(model || cfg.model, usage)).catch(() => {}).finally(finished);
    });
    return new Response(res.body.pipeThrough(tap), {
      status: 200,
      headers: { ...h, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Coach-Model': cfg.model },
    });
  },
};
