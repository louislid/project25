// Offline support: cache the app shell. Bump VERSION on every release so phones pick up updates.
const VERSION = 'p25-v3.1.0';
const SHELL = [
  './', './index.html', './styles.css', './manifest.webmanifest',
  './js/app.js', './js/store.js', './js/logic.js', './js/dates.js', './js/ui.js', './js/sobriety.js', './js/fitness.js', './js/insights.js',
  './js/views/today.js', './js/views/tasks.js', './js/views/track.js', './js/views/goals.js',
  './js/views/journal.js', './js/views/settings.js', './js/views/checkin.js', './js/views/onboarding.js', './js/views/focus.js', './js/views/sobriety.js', './js/views/gym.js', './js/views/lock.js', './js/views/coach.js', './js/views/diary.js',
  './js/coach/core.js', './js/coach/context.js', './js/coach/db.js', './js/coach/client.js',
  './icons/icon.svg', './icons/apple-touch-icon.png', './icons/icon-192.png', './icons/icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// Network first (so updates arrive), fall back to cache when offline.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then(res => {
      const copy = res.clone();
      if (res.ok) caches.open(VERSION).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
  );
});
