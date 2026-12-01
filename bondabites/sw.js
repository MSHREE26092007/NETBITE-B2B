const CACHE_NAME = "bondabites-v1";
const ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
  "./plate-empty-trans.png",
  "./raw-bonda.png",
  "./fried-bonda.png",
  "./ing-maida.png",
  "./ing-onion.png",
  "./ing-chilli.png",
  "./ing-cumin.png",
  "./addon-vadai.png",
  "./addon-bajji.png",
  "./addon-chutney-coconut.png",
  "./addon-chutney-mint.png",
  "./addon-chutney-tomato.png",
  "./plate-vadai.png",
  "./plate-bajji.png",
  "./plate-chutney-coconut.png",
  "./plate-chutney-mint.png",
  "./plate-chutney-tomato.png",
  "./side-murukku.png",
  "./side-sweet-poli.png",
  "./side-tea.png",
  "./side-coffee.png",
  "./side-bonda.png",
  "./cook.mp4"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request))
  );
});
