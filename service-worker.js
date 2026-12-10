// =========================
// CONFIG
// =========================

const DEV_MODE = false ; // 🔥 true = dev / false = production
const CACHE_NAME = "financeplus-beta-v1";

// fichiers à cacher (prod uniquement)
const urlsToCache = [
  "./",
  "./index.html",
  "./styles.css",

  "./app.js",
  "./stockage.js",
  "./sauvegarde.js",
  "./planification.js",
  "./prevision.js",
  "./demo.js",
  "./financement.js",
  "./imports.js",
  "./ui.js",

  "./revenus.js",
  "./depenses.js",
  "./epargne.js",
  "./atelier.js",

  "./manifest.json",

  "./beta-icon-180.png",
  "./beta-icon-192.png",
  "./beta-icon-512.png",
  "./exemples-beta.txt",
  "./exemples-beta.csv"
];

// =========================
// INSTALL
// =========================

self.addEventListener("install", event => {

  if (DEV_MODE) return;
  event.waitUntil(caches.open(CACHE_NAME)
    .then(cache => cache.addAll(urlsToCache))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys
      .filter(key => key.startsWith("financeplus-beta-") && key !== CACHE_NAME)
      .map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;

  event.respondWith(caches.open(CACHE_NAME).then(async cache => {
    if (event.request.mode === "navigate") {
      // Garder le document et ses scripts issus de la même version du cache.
      return (await cache.match("./index.html")) || fetch(event.request);
    }
    return (await cache.match(event.request)) || fetch(event.request);
  }));
});
