// Reçoit les alertes, même quand l'application est fermée.
const HORS_LIGNE = "hors-ligne-1";

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(HORS_LIGNE).then((c) => c.add("/hors-ligne.html")));
});
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const nom of await caches.keys()) if (nom !== HORS_LIGNE) await caches.delete(nom);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", (e) => {
  if (e.request.mode === "navigate") e.respondWith(fetch(e.request).catch(() => caches.match("/hors-ligne.html")));
});

const fenetres = () => self.clients.matchAll({ type: "window", includeUncontrolled: true });

self.addEventListener("push", (e) => {
  e.waitUntil((async () => {
    let m = {};
    try { m = e.data.json(); } catch { /* alerte illisible : on prévient quand même */ }
    await self.registration.showNotification(m.titre || "Nouvelle offre en animation 3D", {
      body: m.texte || "Ouvre l'application pour la voir.", tag: m.tag, data: { url: m.url || "/" }, icon: "/icone-192.png", badge: "/badge-96.png", lang: "fr-CA", vibrate: [120, 60, 120],
    });
    for (const f of await fenetres()) f.postMessage({ type: "alerte" });
  })());
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data.url, self.location.origin).href;
  e.waitUntil((async () => {
    const [ouverte] = await fenetres();
    if (!ouverte) return self.clients.openWindow(url);
    await ouverte.focus().catch(() => {});
    ouverte.postMessage({ type: "ouvrir", url });
  })());
});

// Le navigateur renouvelle parfois l'abonnement tout seul : on prévient le serveur pour ne rien manquer.
self.addEventListener("pushsubscriptionchange", (e) => {
  e.waitUntil((async () => {
    const cle = e.oldSubscription?.options.applicationServerKey;
    const neuf = e.newSubscription || (cle && (await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cle })));
    if (neuf) await fetch("/api/appareils", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ abonnement: neuf, ancien: e.oldSubscription?.endpoint }) });
  })());
});
