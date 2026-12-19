// Erzeugt sw.js mit der Liste aller App-Dateien (für den Offline-Modus).
// Aufruf nach jeder Änderung:  node tools/build-sw.mjs
import { readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';

const root = new URL('..', import.meta.url).pathname;
const skip = new Set(['tools', 'supabase', '.git', 'sw.js', 'ANLEITUNG.md', 'README.md', 'node_modules']);
const files = [];
(function walk(dir) {
  for (const f of readdirSync(dir)) {
    if (skip.has(f) || f.startsWith('.') || f.endsWith('.md') || f.includes('LICENSE')) continue;
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p); else files.push(relative(root, p));
  }
})(root);
files.sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join(root, f)));
const version = hash.digest('hex').slice(0, 10);
const assets = ['./', ...files.map(f => './' + f)];
writeFileSync(join(root, 'sw.js'), `// Automatisch erzeugt von tools/build-sw.mjs – nicht von Hand ändern.
const CACHE = 'a-kartei-${version}';
const ASSETS = ${JSON.stringify(assets, null, 1)};

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // Supabase usw. direkt ans Netz
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (req.mode === 'navigate') return (await cache.match('./')) || fetch(req);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch {
      return new Response('Offline', { status: 503 });
    }
  })());
});
`);
console.log('sw.js:', assets.length, 'Dateien, Version', version);
