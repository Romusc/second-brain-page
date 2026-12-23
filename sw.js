// Garde l'interface disponible hors ligne. Ne touche jamais aux appels GitHub.
const C = "page-v1", F = ["./", "app.css", "app.js", "core.js", "store.js", "manifest.webmanifest", "icon.png", "fonts/gabarito.woff2"];
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open(C).then((c) => c.addAll(F))); });
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith("page-") && x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then((r) => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(C).then((k) => k.put(e.request, c))); } return r; }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
});
