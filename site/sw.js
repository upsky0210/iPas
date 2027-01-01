'use strict';
importScripts('./offline-files.js');
const prefix = 'ipas-practice-' + self.registration.scope + '-';
const cacheName = prefix + revision;
const root = self.registration.scope;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(files.map(path => new Request(new URL(path, root), {cache: 'reload'})))
  ));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

// Only serve the public static files belonging to this site.
const assets = new Set(files.map(path => new URL(path, root).href));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.hash = '';
  if (event.request.mode === 'navigate') url.search = '';
  const href = url.href === root ? root + 'index.html' : url.href;
  if (!assets.has(href)) return;
  event.respondWith(caches.open(cacheName).then(async cache =>
    (await cache.match(href)) || fetch(event.request)
  ));
});
