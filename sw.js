const CACHE = "qr-phishing-scanner-v2";
const ASSETS = ["./", "index.html", "manifest.webmanifest",
  "static/style.css?v=2", "static/app.js?v=2", "static/jsqr.js",
  "static/earth-day.jpg", "static/earth-night.jpg", "static/earth-clouds.jpg",
  "static/icon-192.png", "static/icon-512.png", "static/icon-maskable-512.png"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(caches.match(e.request, {ignoreSearch: false}).then(hit =>
    hit || fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match("index.html"))));
});
