// On-phone storage for the coach (conversations, memories, profile, settings) in IndexedDB.
// Kept separate from the main app data so large chat histories can't fill localStorage.
// Loaded once into memory at start-up; every change is written straight back.
import { defaultCoach, normaliseCoach } from './core.js';

const DB = 'project25-coach';
const STORE = 'kv';
const KEY = 'coach';
const FALLBACK = 'project25.coach.fallback'; // only used if IndexedDB is unavailable

let coach = defaultCoach();
let dbp = null;
let loaded = false;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (!('indexedDB' in self)) { reject(new Error('IndexedDB unavailable')); return; }
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function tx(mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(r && r.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

export async function load() {
  try {
    const v = await tx('readonly', s => s.get(KEY));
    coach = normaliseCoach(v || {});
  } catch (_) {
    try { coach = normaliseCoach(JSON.parse(localStorage.getItem(FALLBACK) || '{}')); } catch (e) { coach = defaultCoach(); }
  }
  loaded = true;
  return coach;
}

export function isLoaded() { return loaded; }
export function get() { return coach; }

let chain = Promise.resolve();
export function save() {
  const snapshot = JSON.parse(JSON.stringify(coach));
  chain = chain.then(() => tx('readwrite', s => s.put(snapshot, KEY))).catch(() => {
    try { localStorage.setItem(FALLBACK, JSON.stringify(snapshot)); } catch (e) { console.error('Coach save failed', e); }
  });
  return chain;
}

export function update(fn) { fn(coach); return save(); }

export function replace(next) { coach = normaliseCoach(next); return save(); }

export async function clear() {
  coach = defaultCoach();
  try { await tx('readwrite', s => s.delete(KEY)); } catch (_) { /* ignore */ }
  try { localStorage.removeItem(FALLBACK); } catch (_) { /* ignore */ }
}
