// Canopy Permaculture App — Offline Paddock Service Worker
const CACHE_NAME = "canopy-offline-v2";
const BASE = "/permaculture/app";
const CORE_ROUTES = [
  `${BASE}/`,
  `${BASE}/map`,
  `${BASE}/guilds`,
  `${BASE}/plants`,
  `${BASE}/calendar`,
  `${BASE}/seeds`,
  `${BASE}/tasks`,
  `${BASE}/harvest`,
  `${BASE}/animals`,
  `${BASE}/water`,
  `${BASE}/soil`,
  `${BASE}/journal`,
  `${BASE}/assistant`,
  `${BASE}/settings`,
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(CORE_ROUTES.map((url) => cache.add(url))),
    ),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Never intercept cross-origin tile/API calls or Canopy cloud API endpoints
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes("/api/")) return;
  if (!url.pathname.startsWith(BASE)) return;

  // Network-first for HTML navigations so fresh deploys arrive immediately, falling back to cache offline
  if (req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html")) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then((cached) => cached || caches.match(`${BASE}/`)),
        ),
    );
    return;
  }

  // Stale-while-revalidate for JS/CSS/images under /permaculture/app
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
