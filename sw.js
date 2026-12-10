/* Application installable du Kit collectif MSS BZH.
   Ce fichier ne se modifie pas. Il garde une copie des pages consultées pour
   permettre la consultation hors connexion ; en ligne, le site récupère
   toujours la version la plus récente (le réseau passe en premier). */
var VERSION = "kit-mss-v1";
var COQUILLE = ["./", "index.html", "assets/kit.css", "assets/kit.js", "assets/admin.js", "assets/rubrique.css",
  "menu.txt", "comptes.txt", "validations.txt", "manifest.webmanifest", "assets/icones/icone-192.png", "assets/icones/icone-512.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) {
    return Promise.all(COQUILLE.map(function (u) { return c.add(new Request(u, { cache: "reload" })).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;            /* GitHub, statistiques, formulaire : jamais mis en cache */
  if (/\.(pdf|docx?|pptx?|xlsx?|odt|zip|mp4)$/i.test(u.pathname)) return;      /* documents lourds : uniquement en ligne */
  e.respondWith(fetch(r).then(function (rep) {
    if (rep.ok && rep.type === "basic") { var copie = rep.clone(); caches.open(VERSION).then(function (c) { c.put(u.origin + u.pathname, copie); }); }
    return rep;
  }).catch(function () {
    return caches.match(u.origin + u.pathname).then(function (m) {
      return m || (r.mode === "navigate" ? caches.match("index.html") : new Response("", { status: 504, statusText: "Hors connexion" }));
    });
  }));
});
