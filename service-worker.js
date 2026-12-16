// =========================
// CONFIG
// =========================

const DEV_MODE = false ; // 🔥 true = dev / false = production
const CACHE_NAME = "financeplus-beta-v21";

// fichiers à cacher (prod uniquement)
const urlsToCache = [
  "./",
  "./styles.css",
  "./balance.css",
  "./balance.js",
  "./operations.js",
  "./experience.js",
  "./suppressions.js",
  "./budget.js",
  "./integrite.js",
  "./recurrents.js",
  "./continuite.js",
  "./flux.js",
  "./foyer.js",
  "./flux-ui.js",

  "./app.js",
  "./stockage.js",
  "./sauvegarde.js",
  "./migration.js",
  "./planification.js",
  "./prevision.js",
  "./lep.js",
  "./lep-ui.js",
  "./demo.js",
  "./intelligence.js", "./groupes.js", "./financement.js",
  "./imports.js",
  "./ui.js",

  "./revenus.js",
  "./depenses.js",
  "./epargne.js",
  "./atelier.js",

  "./manifest.json",

  "./icons/balance.svg",
  "./icons/balance-180.png",
  "./icons/balance-192.png",
  "./icons/balance-512.png",
  "./exemples-beta.txt",
  "./exemples-beta.csv"
];

// =========================
// INSTALL
// =========================

self.addEventListener("install", event => {

  if (DEV_MODE) return;
  event.waitUntil(caches.open(CACHE_NAME)
    .then(cache => cache.addAll(urlsToCache.map(url => new Request(url, {cache: "reload"}))))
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
      // Sites redirige index.html vers la racine. Servir la réponse canonique du cache.
      return (await cache.match("./")) || fetch(event.request);
    }
    return (await cache.match(event.request)) || fetch(event.request);
  }));
});
