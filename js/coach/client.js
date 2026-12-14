// Talks to your own Cloudflare Worker relay (never to the AI provider directly, and never with an API key).
// Only called after you've switched the coach on and agreed to what is sent.

const MESSAGES = {
  unauthorised: 'The coach relay rejected this phone. Check the device token in Coach settings matches the one in Cloudflare.',
  origin_not_allowed: 'The coach relay does not accept requests from this address. Check ALLOWED_ORIGIN in Cloudflare.',
  not_configured: 'The coach relay is missing its API key. Add ANTHROPIC_API_KEY in Cloudflare.',
  cap_reached: 'Spend cap reached, so the coach is paused to protect your budget.',
  bad_api_key: 'The AI provider rejected the API key. Create a new key in the Anthropic Console and update it in Cloudflare.',
  no_credit: 'Your Anthropic account is out of credit. Top up in the Anthropic Console.',
  rate_limited: 'Too many requests right now. Try again in a minute.',
  overloaded: 'The AI service is busy. Try again in a minute.',
  upstream_unreachable: 'The coach relay could not reach the AI service. Try again shortly.',
  upstream_error: 'The AI service returned an error.',
  too_large: 'That conversation is too long to send. Start a new one.',
  bad_request: 'The app sent something the relay did not accept.',
};

export class CoachError extends Error {
  constructor(code, message, extra = {}) { super(message); this.code = code; Object.assign(this, extra); }
}

function base(url) { return url.replace(/\/+$/, ''); }

async function failure(res) {
  let body = {};
  try { body = await res.json(); } catch (_) { /* ignore */ }
  const code = body.error || `http_${res.status}`;
  let msg = MESSAGES[code] || `The coach relay returned an error (${res.status}).`;
  if (code === 'cap_reached') msg = `${body.which === 'daily' ? 'Daily' : 'Monthly'} spend cap reached, so the coach is paused to protect your budget.`;
  if ((code === 'upstream_error' || code === 'bad_request') && body.message) msg += ` (${body.message})`;
  return new CoachError(code, msg, body);
}

async function call(settings, path, init = {}) {
  if (!navigator.onLine) throw new CoachError('offline', "You're offline. The coach needs a connection; everything else in the app still works.");
  let res;
  try {
    res = await fetch(base(settings.workerUrl) + path, {
      ...init,
      headers: { Authorization: `Bearer ${settings.deviceToken}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
      referrerPolicy: 'no-referrer', credentials: 'omit', cache: 'no-store',
    });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new CoachError('network', "Couldn't reach the coach relay. Check your connection and the relay address in Coach settings.");
  }
  if (!res.ok) throw await failure(res);
  return res;
}

export async function health(settings) {
  const res = await call(settings, '/health');
  return res.json();
}

// Non-streaming request (profile building, memory suggestions). Returns { text, usage, model, costUsd, stop_reason }.
export async function complete(settings, body, signal) {
  const res = await call(settings, '/chat', { method: 'POST', body: JSON.stringify({ ...body, stream: false }), signal });
  return res.json();
}

// Streaming chat. onText(fullTextSoFar) is called as words arrive.
// Returns { text, usage, model, stop_reason }.
export async function stream(settings, body, { onText, signal }) {
  const res = await call(settings, '/chat', { method: 'POST', body: JSON.stringify({ ...body, stream: true }), signal });
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let text = '';
  let model = res.headers.get('X-Coach-Model');
  let stop = null;
  const usage = {};
  let streamError = null;
  const handle = line => {
    if (!line.startsWith('data:')) return;
    let ev;
    try { ev = JSON.parse(line.slice(5).trim()); } catch (_) { return; }
    if (ev.type === 'message_start' && ev.message) { model = ev.message.model || model; Object.assign(usage, ev.message.usage || {}); }
    else if (ev.type === 'content_block_delta' && ev.delta && ev.delta.type === 'text_delta') { text += ev.delta.text; onText && onText(text); }
    else if (ev.type === 'message_delta') { if (ev.delta && ev.delta.stop_reason) stop = ev.delta.stop_reason; if (ev.usage) Object.assign(usage, ev.usage); }
    else if (ev.type === 'error') streamError = ev.error;
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop();
    lines.forEach(handle);
  }
  if (buf) handle(buf);
  if (streamError) throw new CoachError(streamError.type === 'overloaded_error' ? 'overloaded' : 'upstream_error', MESSAGES[streamError.type === 'overloaded_error' ? 'overloaded' : 'upstream_error'], { partial: text });
  return { text, usage, model, stop_reason: stop };
}

// 32 random bytes as hex: the shared secret between this phone and your Worker.
export function newDeviceToken() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return [...b].map(x => x.toString(16).padStart(2, '0')).join('');
}
