// Optional app lock: a 4-digit PIN that hides the app from someone picking up your phone.
// It is privacy, not encryption: the PIN hash lives in localStorage separately from your data
// and is never included in backups.
import { icon, toast, openSheet, closeSheet } from '../ui.js';

const KEY = 'project25.lock';
const RELOCK_MS = 60 * 1000;
let unlocked = false;
let hiddenAt = 0;
let entry = '';

function cfg() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (_) { return null; } }
export function isEnabled() { return !!cfg(); }

async function hash(pin, salt) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pin}`));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function setPin(pin) {
  const salt = crypto.getRandomValues(new Uint32Array(2)).join('-');
  localStorage.setItem(KEY, JSON.stringify({ salt, hash: await hash(pin, salt), failures: 0 }));
  unlocked = true;
}
export function disable() { localStorage.removeItem(KEY); unlocked = true; render(); }

export function needsUnlock() { return isEnabled() && !unlocked; }

export function render() {
  const root = document.getElementById('lock-root');
  if (!needsUnlock()) { root.innerHTML = ''; root.classList.remove('open'); return; }
  root.classList.add('open');
  root.innerHTML = `<div class="lock">
    <div class="lock-icon">${icon('lock')}</div><h2>Project 25</h2><p class="muted small">Enter your PIN</p>
    <div class="pin-dots">${[0, 1, 2, 3].map(i => `<span class="pd ${i < entry.length ? 'on' : ''}"></span>`).join('')}</div>
    <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫'].map(k => k === '' ? '<span></span>'
      : `<button class="key" data-act="${k === '⌫' ? 'pinBack' : 'pinKey'}" data-k="${k}" aria-label="${k === '⌫' ? 'Delete' : k}">${k}</button>`).join('')}</div>
    <button class="link tiny" data-act="pinForgot">Forgot PIN?</button></div>`;
}

export function onHide() { hiddenAt = Date.now(); }
export function onShow() { if (isEnabled() && hiddenAt && Date.now() - hiddenAt > RELOCK_MS) { unlocked = false; entry = ''; render(); } }

export const actions = {
  async pinKey(el) {
    if (entry.length >= 4) return;
    entry += el.dataset.k;
    render();
    if (entry.length < 4) return;
    const c = cfg();
    const ok = c && (await hash(entry, c.salt)) === c.hash;
    if (ok) { unlocked = true; entry = ''; render(); document.dispatchEvent(new Event('p25:unlocked')); return; }
    entry = '';
    document.querySelector('.pin-dots')?.classList.add('shake');
    setTimeout(render, 400);
  },
  pinBack() { entry = entry.slice(0, -1); render(); },
  pinForgot() {
    const root = document.getElementById('lock-root');
    root.querySelector('.lock').innerHTML = `<h2>Forgot your PIN?</h2>
      <p class="small muted">For your privacy there is no way to recover it. You can erase this device's Project 25 data and restore from a backup file.</p>
      <button class="btn ghost" data-act="pinCancelForgot">Back</button>
      <button class="btn danger" data-act="pinErase">Erase data on this device</button>`;
  },
  pinCancelForgot() { render(); },
  pinErase() {
    Object.keys(localStorage).filter(k => k.startsWith('project25.')).forEach(k => localStorage.removeItem(k));
    location.reload();
  },
  setupLock() {
    openSheet('Set a PIN', `<form data-form="saveLock" class="stack">
      <p class="small muted">Asks for a 4-digit PIN when you open Project 25 or come back after a minute away. It stops casual snooping; it doesn't encrypt your data. If you forget it, the only option is to erase and restore from a backup.</p>
      <label class="field"><span>New PIN</span><input name="pin" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" required type="password"></label>
      <label class="field"><span>Repeat PIN</span><input name="pin2" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" required type="password"></label>
      <button class="btn primary">Turn on app lock</button></form>`);
  },
  disableLock(el, e, c) { disable(); toast('App lock off'); c.render(); },
};

export const forms = {
  async saveLock(data, f, c) {
    if (!/^\d{4}$/.test(data.pin)) { toast('Use 4 digits.'); return; }
    if (data.pin !== data.pin2) { toast("PINs don't match."); return; }
    await setPin(data.pin);
    closeSheet();
    toast('App lock on');
    c.render();
  },
};
