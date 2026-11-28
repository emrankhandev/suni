/* App-shell cache. Bump CACHE when the shell changes so clients pick it up. */
const CACHE = "pebble-shell-v1";

const SHELL = [
  "./",
  "index.html",
  "css/styles.css",
  "favicon.svg",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
  "js/app.js",
  "js/auth.js",
  "js/backup.js",
  "js/dom.js",
  "js/idle.js",
  "js/player.js",
  "js/playlist.js",
  "js/state.js",
  "js/timer.js",
  "js/version.js",
  "js/youtube.js",
  "js/views/cards.js",
  "js/views/drawer.js",
  "js/views/home.js",
  "js/views/locks.js",
  "js/views/parent.js",
  "js/views/player.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      // One failed URL must not abort the whole install.
      .then((cache) => Promise.allSettled(SHELL.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // Never touch cross-origin traffic: YouTube frames, thumbnails, Invidious.
  if (url.origin !== self.location.origin) return;

  // Navigations go to the network first so a new deploy is picked up, with the
  // cached shell as the offline fallback.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put("index.html", copy));
          return response;
        })
        .catch(() => caches.match("index.html").then((hit) => hit || caches.match("./")))
    );
    return;
  }

  // Static assets: cache-first, refreshed in the background.
  event.respondWith(
    caches.match(request).then((hit) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => hit);
      return hit || network;
    })
  );
});
