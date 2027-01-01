/**
 * 2027 Life OS — Service Worker
 * - Network-First for HTML / JS / CSS app shell (ensures fresh deploys & triggers update toast)
 * - Cache-First for static assets (icons, fonts, images)
 * - Bypass for Google Apps Script API and non-GET requests
 */

const CACHE_VERSION = 'lifeos-2027-v6.10.0';
const SHELL_CACHE = `${CACHE_VERSION}-shell`;
const STATIC_CACHE = `${CACHE_VERSION}-static`;

const SHELL_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './completion-fx.js',
  './mandala.js',
  './calendar.js',
  './journal.js',
  './vision.js',
  './books.js',
  './review.js',
  './extras.js',
  './discipline.js',
  './braindump.js',
  './manifest.json',
];

const STATIC_ASSETS = [
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/icon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS)),
      caches.open(STATIC_CACHE).then((cache) => cache.addAll(STATIC_ASSETS)),
    ])
  );
  // Do NOT auto-skipWaiting so the UI can show an update toast and let the user reload gracefully.
  // If there is no active controller yet (first install), activate immediately.
  if (!self.registration.active) {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => !key.startsWith(CACHE_VERSION))
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Never intercept non-GET requests (POST syncs go straight to Apps Script)
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Bypass Google Apps Script / Google Workspace APIs completely
  if (
    url.hostname.includes('script.google.com') ||
    url.hostname.includes('script.googleusercontent.com')
  ) {
    return;
  }

  // Only handle http/https
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  const isSameOrigin = url.origin === self.location.origin;
  const isNavigation = req.mode === 'navigate';
  const isAppShellFile =
    isSameOrigin &&
    (url.pathname.endsWith('.html') ||
      url.pathname.endsWith('.js') ||
      url.pathname.endsWith('.css') ||
      url.pathname.endsWith('.json') ||
      url.pathname === '/' ||
      url.pathname.endsWith('/'));

  // Network-First for HTML / JS / CSS / manifest
  if (isNavigation || isAppShellFile) {
    event.respondWith(networkFirst(req, SHELL_CACHE, isNavigation));
    return;
  }

  // Cache-First for static assets (icons, fonts, images)
  const isStaticAsset =
    isSameOrigin && /\.(png|jpg|jpeg|svg|webp|gif|ico|woff2?)$/i.test(url.pathname) ||
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('fonts.gstatic.com');

  if (isStaticAsset) {
    event.respondWith(cacheFirst(req, STATIC_CACHE));
    return;
  }

  // Default fallback: Network-First for everything else same-origin
  if (isSameOrigin) {
    event.respondWith(networkFirst(req, STATIC_CACHE, false));
  }
});

async function networkFirst(request, cacheName, fallbackToIndex) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response && response.ok && response.type !== 'opaque') {
      cache.put(request, response.clone());
    }
    return response;
  } catch (err) {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (fallbackToIndex) {
      const shell = await cache.match('./index.html');
      if (shell) return shell;
    }
    throw err;
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response && (response.ok || response.type === 'opaque')) {
      cache.put(request, response.clone());
    }
    return response;
  } catch (err) {
    return new Response('', { status: 504, statusText: 'Offline' });
  }
}
