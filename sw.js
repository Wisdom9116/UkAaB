/* =========================================================
   UkAaB — service worker
   Makes the app installable, load instantly, and work with
   a flaky connection (or no connection at all).

   Strategy
     • pages + content.json  → network first, cache fallback
     • css / js / icons      → cache first, refresh in background
     • fonts                 → cache first, long lived
   Publishing new tips does not require a new deploy for the
   app: content.json is fetched network-first on every load.
   ========================================================= */

const VERSION = "ukaab-v6";
const SHELL_CACHE = VERSION + "-shell";
const RUNTIME_CACHE = VERSION + "-runtime";

const SHELL = [
  "./",
  "./index.html",
  "./voice.html",
  "./voice.css",
  "./voice.js",
  "./voice-manifest.webmanifest",
  "./tips.html",
  "./results.html",
  "./leaderboard.html",
  "./ukaab-tips.html",
  "./links.html",
  "./about.html",
  "./privacy.html",
  "./404.html",
  "./assets/css/style.css",
  "./assets/js/app.js",
  "./assets/js/content.js",
  "./data/tips.js",
  "./manifest.webmanifest",
  "./assets/img/icon-192.png",
  "./assets/img/icon-512.png",
  "./assets/img/hero-stadium.jpg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

function isContentRequest(url) {
  return url.pathname.endsWith("content.json");
}

async function networkFirst(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  try {
    const fresh = await fetch(request, { cache: "no-store" });
    if (fresh && fresh.ok) cache.put(request, fresh.clone());
    return fresh;
  } catch (err) {
    const cached = (await cache.match(request)) || (await caches.match(request));
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) {
    // refresh quietly for next time
    fetch(request)
      .then((res) => {
        if (res && res.ok) caches.open(RUNTIME_CACHE).then((c) => c.put(request, res.clone()));
      })
      .catch(() => undefined);
    return cached;
  }
  const fresh = await fetch(request);
  if (fresh && fresh.ok) {
    const cache = await caches.open(RUNTIME_CACHE);
    cache.put(request, fresh.clone());
  }
  return fresh;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // never cache the admin panel or anything cross-origin except fonts
  if (url.pathname.includes("/admin/")) return;

  if (url.origin !== self.location.origin) {
    if (/fonts\.(googleapis|gstatic)\.com/.test(url.hostname)) {
      event.respondWith(cacheFirst(request));
    }
    return;
  }

  const isPage = request.mode === "navigate" || request.destination === "document";

  if (isPage || isContentRequest(url)) {
    event.respondWith(
      networkFirst(request).catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        const offline = await caches.match("./index.html");
        if (offline) return offline;
        return new Response("You are offline.", {
          status: 503,
          headers: { "Content-Type": "text/plain" },
        });
      })
    );
    return;
  }

  if (/\.(css|js|png|jpg|jpeg|svg|webp|woff2?)$/.test(url.pathname)) {
    event.respondWith(cacheFirst(request));
  }
});

/* Let the page ask the worker to update immediately */
self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") self.skipWaiting();
});
