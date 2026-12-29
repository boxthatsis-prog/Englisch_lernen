/*
 * Service Worker: Die App startet ohne Netz, und Aufnahmen bleiben nach dem ersten Hören auf dem Gerät.
 * Anfragen an KI-Anbieter fasst er nicht an.
 */
const FASSUNG = 'app-__FASSUNG__';
const TON = 'ton-' + '__FASSUNG__'.split('-')[0];
const DATEIEN = '__DATEIEN__';
const BEHALTEN = [FASSUNG, TON, 'aussprache-1'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(FASSUNG).then((c) => c.addAll(DATEIEN)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches.keys().then((l) => Promise.all(l.filter((n) => /^(app|ton)-/.test(n) && !BEHALTEN.includes(n)).map((n) => caches.delete(n)))).then(() => self.clients.claim()),
  ),
);

/** Erst eine abgeschottete Seite darf mit mehreren Kernen rechnen. GitHub Pages und Co. lassen diese Angaben nicht selbst setzen. */
async function abgeschottet(r) {
  const kopf = new Headers(r.headers);
  kopf.set('Cross-Origin-Opener-Policy', 'same-origin');
  kopf.set('Cross-Origin-Embedder-Policy', 'require-corp');
  kopf.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: kopf });
}
async function ausFach(fach, anfrage) {
  const c = await caches.open(fach);
  const da = await c.match(anfrage, { ignoreSearch: true });
  if (da) return da;
  const r = await fetch(anfrage);
  if (r.status === 200) await c.put(anfrage, r.clone()).catch(() => undefined);
  return r;
}
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (e.request.mode === 'navigate') return e.respondWith(caches.match('./', { cacheName: FASSUNG }).then((r) => r ?? fetch(e.request)).then(abgeschottet));
  // Das Aussprachemodell legt der Rechenhelfer selbst ab und zeigt dabei den Fortschritt.
  if (u.pathname.endsWith('.onnx')) return;
  e.respondWith(ausFach(/\/ton\//.test(u.pathname) ? TON : FASSUNG, e.request).then(abgeschottet));
});
