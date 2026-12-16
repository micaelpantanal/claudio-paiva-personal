/* Service Worker da Gestão · Claudio Paiva
   Estratégia network-first: com internet usa sempre a versão mais nova;
   sem sinal, abre a última cópia guardada junto com o cache offline do Firestore. */

const CACHE = "gestao-cp-v1";
const ARQUIVOS_BASE = [
  "/gestao/",
  "/gestao/index.html",
  "/gestao/app.css",
  "/gestao/manifest.webmanifest",
  "/gestao/js/app.js",
  "/gestao/js/store.js",
  "/gestao/js/util.js",
  "/gestao/js/firebase-config.js",
  "/assets/img/logo.png",
  "/assets/img/logo-mark.png",
  "/assets/img/favicon-48.png",
  "/assets/img/apple-touch-icon.png",
];

const ORIGENS_ESTATICAS = new Set([
  "https://www.gstatic.com",
  "https://fonts.googleapis.com",
  "https://fonts.gstatic.com",
]);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ARQUIVOS_BASE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((chaves) => Promise.all(chaves.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function podeCachear(url) {
  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith("/__/")) return false;
    return url.pathname.startsWith("/gestao/") || url.pathname.startsWith("/assets/");
  }
  return ORIGENS_ESTATICAS.has(url.origin);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (!podeCachear(url)) return;

  event.respondWith(
    fetch(request)
      .then((res) => {
        if (res && (res.ok || res.type === "opaque")) {
          const copia = res.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copia)).catch(() => {});
        }
        return res;
      })
      .catch(async () => {
        const salvo = await caches.match(request);
        if (salvo) return salvo;
        if (request.mode === "navigate") return caches.match("/gestao/index.html");
        return Response.error();
      })
  );
});
