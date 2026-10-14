/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

/* Pico Web IDE service worker: verified offline copies (OFF 01, OFF 02, OFF 04).
 *
 * Nothing is cached until the user asks for offline use. Preparing downloads
 * every file listed in offline-manifest.json into a new cache, checks each
 * file's SHA-256, and only then makes that cache the active copy. The previous
 * complete copy stays in use until the new one is verified, so an interrupted
 * update never leaves a broken IDE. The page decides when to update, so an
 * update never happens while a program runs or a transfer is in progress.
 */

const META_CACHE = 'pico-ide-meta';
const META_KEY = new URL('__pico_ide_meta__/active.json', self.registration.scope).href;
const CACHE_PREFIX = 'pico-ide-app-';

self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

async function readActive() {
  try {
    const meta = await caches.open(META_CACHE);
    const res = await meta.match(META_KEY);
    return res ? await res.json() : null;
  } catch {
    return null;
  }
}

async function writeActive(info) {
  const meta = await caches.open(META_CACHE);
  await meta.put(META_KEY, new Response(JSON.stringify(info), { headers: { 'Content-Type': 'application/json' } }));
}

function scopeUrl(path) {
  return new URL(path, self.registration.scope).href;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // PyPI downloads go to the network.
  if (url.pathname.endsWith('/sw.js')) return;
  event.respondWith(respond(req, url));
});

async function respond(req, url) {
  const active = await readActive();
  if (active) {
    try {
      const cache = await caches.open(active.cache);
      const key = req.mode === 'navigate' ? scopeUrl('index.html') : url.origin + url.pathname;
      const hit = await cache.match(key);
      if (hit) return hit;
    } catch {
      // Fall through to the network.
    }
  }
  return fetch(req);
}

async function sha256(buffer) {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function fetchManifest() {
  const res = await fetch(scopeUrl('offline-manifest.json'), { cache: 'no-store' });
  if (!res.ok) throw new Error(`offline-manifest.json: ${res.status}`);
  const manifest = await res.json();
  if (manifest.format !== 1 || !Array.isArray(manifest.files)) throw new Error('Unsupported offline manifest');
  return manifest;
}

/** Check that every file of the active copy is present. */
async function status() {
  if (!self.crypto?.subtle) return { state: 'unsupported' };
  const active = await readActive();
  if (!active) return { state: 'not-prepared' };
  const cache = await caches.open(active.cache);
  let missing = 0;
  for (const f of active.files) {
    if (!(await cache.match(scopeUrl(f.path)))) missing++;
  }
  if (missing) return { state: 'incomplete', missing, version: active.version };
  return { state: 'ready', version: active.version, app: active.app, preparedAt: active.preparedAt };
}

let preparing = null;

async function prepare(port) {
  const manifest = await fetchManifest();
  const active = await readActive();
  if (active && active.version === manifest.version) {
    const s = await status();
    if (s.state === 'ready') return s;
  }
  const cacheName = CACHE_PREFIX + manifest.version;
  await caches.delete(cacheName);
  const cache = await caches.open(cacheName);
  let done = 0;
  const total = manifest.totalBytes || manifest.files.reduce((n, f) => n + f.size, 0);
  try {
    for (const f of manifest.files) {
      const url = scopeUrl(f.path);
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error(`${f.path}: ${res.status}`);
      const body = await res.arrayBuffer();
      if ((await sha256(body)) !== f.sha256) throw new Error(`${f.path}: content does not match`);
      const headers = new Headers();
      const type = res.headers.get('Content-Type');
      if (type) headers.set('Content-Type', type);
      await cache.put(url, new Response(body, { status: 200, headers }));
      done += f.size;
      port?.postMessage({ type: 'progress', done, total });
    }
  } catch (err) {
    // Keep the previous complete copy; throw away the partial one.
    await caches.delete(cacheName);
    throw err;
  }
  await writeActive({
    version: manifest.version,
    app: manifest.app,
    cache: cacheName,
    files: manifest.files.map((f) => ({ path: f.path })),
    preparedAt: new Date().toISOString(),
  });
  for (const name of await caches.keys()) {
    if (name.startsWith(CACHE_PREFIX) && name !== cacheName) await caches.delete(name);
  }
  return status();
}

async function checkUpdate() {
  const active = await readActive();
  if (!active) return { available: null };
  const manifest = await fetchManifest();
  return { available: manifest.version !== active.version ? manifest.app || manifest.version : null };
}

async function forget() {
  for (const name of await caches.keys()) if (name.startsWith(CACHE_PREFIX) || name === META_CACHE) await caches.delete(name);
  return { state: 'not-prepared' };
}

self.addEventListener('message', (event) => {
  const port = event.ports && event.ports[0];
  const reply = (msg) => port?.postMessage(msg);
  const type = event.data && event.data.type;
  const run = async () => {
    try {
      if (type === 'status') reply({ type: 'result', result: await status() });
      else if (type === 'prepare') {
        preparing = preparing || prepare(port).finally(() => (preparing = null));
        reply({ type: 'result', result: await preparing });
      } else if (type === 'check-update') reply({ type: 'result', result: await checkUpdate() });
      else if (type === 'forget') reply({ type: 'result', result: await forget() });
    } catch (err) {
      const name = err && err.name;
      reply({ type: 'error', error: name === 'QuotaExceededError' ? 'quota' : String((err && err.message) || err) });
    }
  };
  event.waitUntil(run());
});
