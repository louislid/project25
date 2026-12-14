// Persistence. Everything lives in this device's localStorage. Nothing is sent anywhere.
import { defaultState, normalise, SCHEMA_VERSION } from './logic.js';
import { todayKey } from './dates.js';

export const STORAGE_KEY = 'project25.state.v1';
const PREV_KEY = 'project25.state.previous'; // last good copy, written before risky operations

let state = null;
let listeners = [];
let saveError = null;

export function load(today) {
  let raw = null;
  try { raw = localStorage.getItem(STORAGE_KEY); } catch (e) { saveError = e; }
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      // Before upgrading to a new data format, keep an untouched copy of the old data on the device.
      if (parsed && parsed.schemaVersion < SCHEMA_VERSION) {
        try { localStorage.setItem(`project25.pre-migration.v${parsed.schemaVersion}`, raw); } catch (_) { /* ignore */ }
      }
      state = normalise(parsed, today);
      return state;
    }
    catch (e) {
      // Corrupt data: keep the broken copy aside rather than silently losing it.
      try { localStorage.setItem(`project25.corrupt.${Date.now()}`, raw); } catch (_) { /* ignore */ }
      console.error('Project 25: stored data could not be read', e);
    }
  }
  state = defaultState(today);
  return state;
}

export function get() { return state; }

export function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    saveError = null;
  } catch (e) {
    saveError = e;
    console.error('Project 25: save failed', e);
  }
  listeners.forEach(fn => fn(saveError));
  return !saveError;
}

export function lastSaveError() { return saveError; }
export function onSave(fn) { listeners.push(fn); }

// Apply a change and autosave immediately.
export function update(mutator) {
  mutator(state);
  return save();
}

// Backups are always written in canonical (normalised) form.
export function exportJSON(now = new Date()) {
  return JSON.stringify({ app: 'Project 25', exportedAt: now.toISOString(), ...normalise(JSON.parse(JSON.stringify(state)), todayKey(now)) }, null, 2);
}

// Validates fully before touching current data; keeps the previous copy for one-step undo.
export function restoreJSON(text, today) {
  let parsed;
  try { parsed = JSON.parse(text); } catch (e) { throw new Error('That file is not valid JSON.'); }
  const next = normalise(parsed, today);
  try { localStorage.setItem(PREV_KEY, JSON.stringify(state)); } catch (_) { /* ignore */ }
  state = next;
  state.onboarded = true;
  return save();
}

export function hasPrevious() { try { return !!localStorage.getItem(PREV_KEY); } catch (_) { return false; } }

export function undoRestore(today) {
  const raw = localStorage.getItem(PREV_KEY);
  if (!raw) return false;
  state = normalise(JSON.parse(raw), today);
  localStorage.removeItem(PREV_KEY);
  return save();
}

export function deleteAll(today) {
  // Removes data, focus timer, previous-restore copy and the app lock PIN.
  Object.keys(localStorage).filter(k => k.startsWith('project25.')).forEach(k => localStorage.removeItem(k));
  state = defaultState(today);
}

export { SCHEMA_VERSION };
