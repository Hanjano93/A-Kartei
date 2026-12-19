// Automatisch erzeugt von tools/build-sw.mjs – nicht von Hand ändern.
const CACHE = 'a-kartei-5bb9c01884';
const ASSETS = [
 "./",
 "./config.js",
 "./css/app.css",
 "./icons/apple-touch-icon.png",
 "./icons/favicon-64.png",
 "./icons/icon-192.png",
 "./icons/icon-512.png",
 "./icons/icon-maskable-512.png",
 "./icons/icon.svg",
 "./icons/logo.svg",
 "./index.html",
 "./js/app.js",
 "./js/cards.js",
 "./js/claude.js",
 "./js/db.js",
 "./js/more.js",
 "./js/plan.js",
 "./js/render.js",
 "./js/srs.js",
 "./js/store.js",
 "./js/sync.js",
 "./js/ui.js",
 "./manifest.webmanifest",
 "./vendor/anthropic-sdk.mjs",
 "./vendor/katex/fonts/KaTeX_AMS-Regular.woff2",
 "./vendor/katex/fonts/KaTeX_Caligraphic-Bold.woff2",
 "./vendor/katex/fonts/KaTeX_Caligraphic-Regular.woff2",
 "./vendor/katex/fonts/KaTeX_Fraktur-Bold.woff2",
 "./vendor/katex/fonts/KaTeX_Fraktur-Regular.woff2",
 "./vendor/katex/fonts/KaTeX_Main-Bold.woff2",
 "./vendor/katex/fonts/KaTeX_Main-BoldItalic.woff2",
 "./vendor/katex/fonts/KaTeX_Main-Italic.woff2",
 "./vendor/katex/fonts/KaTeX_Main-Regular.woff2",
 "./vendor/katex/fonts/KaTeX_Math-BoldItalic.woff2",
 "./vendor/katex/fonts/KaTeX_Math-Italic.woff2",
 "./vendor/katex/fonts/KaTeX_SansSerif-Bold.woff2",
 "./vendor/katex/fonts/KaTeX_SansSerif-Italic.woff2",
 "./vendor/katex/fonts/KaTeX_SansSerif-Regular.woff2",
 "./vendor/katex/fonts/KaTeX_Script-Regular.woff2",
 "./vendor/katex/fonts/KaTeX_Size1-Regular.woff2",
 "./vendor/katex/fonts/KaTeX_Size2-Regular.woff2",
 "./vendor/katex/fonts/KaTeX_Size3-Regular.woff2",
 "./vendor/katex/fonts/KaTeX_Size4-Regular.woff2",
 "./vendor/katex/fonts/KaTeX_Typewriter-Regular.woff2",
 "./vendor/katex/katex.min.css",
 "./vendor/katex/katex.min.js",
 "./vendor/katex/mhchem.min.js",
 "./vendor/supabase.js"
];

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
