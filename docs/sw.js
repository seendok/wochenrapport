/*
 * Service worker: caches ONLY the app's own files (HTML, CSS, JS, icons)
 * so the app opens fast from the home screen.
 * It never caches report data or translation requests.
 * → Increase VERSION after every change so phones get the update.
 */
const VERSION = "v1.0.0";
const CACHE = `wochenrapport-${VERSION}`;
const ASSETS = [
  "./",
  "./index.html",
  "./css/style.css",
  "./js/config.js",
  "./js/translate.js",
  "./js/pdf.js",
  "./js/share.js",
  "./js/app.js",
  "./vendor/jspdf.umd.min.js",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // Only same-origin GET requests for app files. Translation (POST, other origin) passes through untouched.
  if (req.method !== "GET" || url.origin !== self.location.origin) return;

  // Network first (so updates arrive), cache as offline fallback.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && res.type === "basic") {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match("./index.html")))
  );
});
