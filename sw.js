// Service worker : l'application fonctionne hors ligne (chantier sans réseau).
const VERSION = 'speedyplan-v32';
const FICHIERS = ['./', 'index.html', 'style.css', 'app.js', 'geometry.js', 'plan.js', 'dessins.js', 'vue3d.js', 'assemblage.js', 'tremie.js', 'plantremie.js', 'escalier.js', 'manifest.webmanifest', 'icon.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((cles) => Promise.all(cles.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
// Réseau d'abord (toujours la dernière version en ligne), cache en secours.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then((r) => {
        const copie = r.clone();
        caches.open(VERSION).then((c) => c.put(e.request, copie));
        return r;
      })
      .catch(() => caches.match(e.request)),
  );
});
