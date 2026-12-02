/*
 * sw.js: the service worker of the installed web version (docs/PARCHMENT.md, "On a phone, and installed").
 *
 * It keeps SYPH's own files on the device so an installed copy opens at once and still opens without a connection, and it does
 * nothing else. It touches only GET requests for this site's own address: Firebase, Giphy, Expo's push service and the call
 * connection never pass through it, so no sign-in token, message or call is ever kept here.
 *
 *   - The page that starts the app: the network first (a new version arrives as soon as there is one), the last copy kept when
 *     the network does not answer within a few seconds or is not there.
 *   - The app's own files (/_expo/static, /assets): Expo gives each a name that changes with its content, so a kept copy is
 *     right for as long as the name exists and is used without asking the network.
 *   - The icons and the manifest: the kept copy at once, refreshed in the background.
 *
 * Start from `startPwa` in src/services/pwa.ts, which registers this file only in a production build: a development server's
 * files keep their names while they change, and must never be kept.
 */
'use strict';

const VERSION = 'v1';
const PAGES = 'syph-pages-' + VERSION;
const FILES = 'syph-files-' + VERSION;
const MAX_PAGES = 12;
const MAX_FILES = 160;
const PAGE_WAIT_MS = 4000;
const START = '/';
const MATCH = { ignoreVary: true };
const SHELL_EXTRAS = ['/manifest.webmanifest', '/icons/icon-192.png', '/icons/apple-touch-icon.png'];

/** Files whose name changes when their content does: /_expo/static/js/web/entry-<hash>.js, /assets/<name>.<hash>.ttf. */
const HASHED = /[.-][0-9a-f]{8,}\.[a-z0-9]+$/i;

function isAppFile(path) {
  return path.startsWith('/_expo/static/') || path.startsWith('/assets/');
}

function isFixedFile(path) {
  return path.startsWith('/icons/') || path === '/favicon.ico' || path === '/manifest.webmanifest';
}

function after(ms, value) {
  return new Promise((resolve) => setTimeout(() => resolve(value), ms));
}

/** Drops the oldest entries (the cache lists them in the order they were added) past `max`. */
async function trim(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

async function keep(name, request, response, max) {
  const cache = await caches.open(name);
  await cache.put(request, response);
  await trim(name, max);
}

/** Fetches `url` and keeps it, unless it is kept already. Never throws: one file that fails must not spoil the rest. */
async function remember(url, force) {
  try {
    const cache = await caches.open(FILES);
    if (!force && (await cache.match(url, MATCH))) return;
    const response = await fetch(url);
    if (response.status === 200) await keep(FILES, url, response, MAX_FILES);
  } catch (error) {
    // Offline, or the file is gone: it is fetched again the next time it is asked for.
  }
}

/** The files the start page names itself, so the app opens offline even when it was installed on its first visit. */
function filesNamedIn(html) {
  const found = new Set();
  const pattern = /(?:src|href)="(\/(?:_expo\/static|assets)\/[^"?#]+)"/g;
  let match;
  while ((match = pattern.exec(html))) found.add(match[1]);
  return [...found];
}

async function install() {
  const response = await fetch(START, { cache: 'reload' });
  if (response.status !== 200) throw new Error('the start page answered ' + response.status);
  const html = await response.clone().text();
  await keep(PAGES, START, response, MAX_PAGES);
  await Promise.all([...filesNamedIn(html), ...SHELL_EXTRAS].map((url) => remember(url, true)));
}

async function activate() {
  for (const name of await caches.keys()) {
    if (name.startsWith('syph-') && name !== PAGES && name !== FILES) await caches.delete(name);
  }
  await self.clients.claim();
}

const OFFLINE_PAGE =
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>SYPH</title><body style="margin:0;background:#14232E;color:#EBD9AE;font:20px/1.4 Georgia,serif;text-align:center;padding:64px 24px">' +
  '<p>No signal, matey.</p><p style="font-size:16px;opacity:.8">SYPH could not be reached and has no copy of itself on this device yet. ' +
  'Go back online and open it once.</p></body></html>';

async function offlinePage() {
  return new Response(OFFLINE_PAGE, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

async function keptPage(request) {
  const cache = await caches.open(PAGES);
  return (await cache.match(request, MATCH)) || (await cache.match(START, MATCH));
}

/** The network's page when it comes in time (and a copy of it kept), the last kept page when it does not. */
async function page(event) {
  const request = event.request;
  const network = fetch(request).then(async (response) => {
    if (response.status === 200) await keep(PAGES, request, response.clone(), MAX_PAGES);
    return response;
  });
  event.waitUntil(network.catch(() => {}));
  const quick = await Promise.race([network.catch(() => null), after(PAGE_WAIT_MS, null)]);
  if (quick) return quick;
  const kept = await keptPage(request);
  if (kept) return kept;
  try {
    return await network;
  } catch (error) {
    return offlinePage();
  }
}

/** A kept copy at once; from the network only when there is none. */
async function fileFirst(request) {
  const cache = await caches.open(FILES);
  const kept = await cache.match(request, MATCH);
  if (kept) return kept;
  const response = await fetch(request);
  if (response.status === 200) await keep(FILES, request, response.clone(), MAX_FILES);
  return response;
}

function refreshFile(request) {
  return fetch(request)
    .then(async (response) => {
      if (response.status === 200) await keep(FILES, request, response.clone(), MAX_FILES);
      return response;
    })
    .catch(() => null);
}

/** A kept copy at once, and a fresh one fetched behind it for the next time. */
async function fileThenRefresh(event) {
  const refresh = refreshFile(event.request);
  event.waitUntil(refresh);
  const cache = await caches.open(FILES);
  const kept = await cache.match(event.request, MATCH);
  return kept || (await refresh) || Response.error();
}

self.addEventListener('install', (event) => {
  event.waitUntil(install().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(activate());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  // A range request (sound or video being played) needs a 206 answer, which a kept whole file cannot give.
  if (request.headers && request.headers.has('range')) return;
  // Chrome with its developer tools open can send this, and fetching it fails.
  if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(page(event));
  } else if (isAppFile(url.pathname)) {
    event.respondWith(HASHED.test(url.pathname) ? fileFirst(request) : fileThenRefresh(event));
  } else if (isFixedFile(url.pathname)) {
    event.respondWith(fileThenRefresh(event));
  }
});

// The page tells this worker which of its files it has already loaded, so the next visit can open offline whatever the first
// visit fetched before this worker was running (the fonts and pictures the app asks for as it starts).
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'keep-files' || !Array.isArray(data.urls)) return;
  const wanted = data.urls
    .filter((value) => typeof value === 'string')
    .map((value) => {
      try {
        return new URL(value, self.location.origin);
      } catch (error) {
        return null;
      }
    })
    .filter((url) => url && url.origin === self.location.origin && isAppFile(url.pathname) && HASHED.test(url.pathname))
    .slice(0, MAX_FILES);
  event.waitUntil(Promise.all(wanted.map((url) => remember(url.pathname + url.search, false))));
});
