/* Flux service worker — prefer deployed files without disrupting active sessions. */
const CACHE = "flux-shell-v5";
const SCOPE_PATH = new URL(self.registration.scope).pathname.replace(/\/$/, "");
const scoped = (path) => `${SCOPE_PATH}${path}`;
const PRECACHE = [scoped("/"), scoped("/manifest.webmanifest"), scoped("/favicon.ico"), scoped("/flux-icon.png"), scoped("/brand/flux-symbol.png"), scoped("/icons/flux-192.png"), scoped("/icons/flux-512.png"), scoped("/apple-touch-icon.png")];

self.addEventListener("install", (event) => {
  // Do NOT call skipWaiting(). A newly deployed worker should wait until the
  // current Flux tab is closed instead of taking over a live social session.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE).catch(() => undefined)));
});

self.addEventListener("activate", (event) => {
  // Activation happens naturally after the previous worker has no active
  // clients. Avoid clients.claim() so an already-loaded page keeps one release
  // boundary for its full lifetime.
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith(scoped("/api/")) || url.pathname.endsWith(".mp3")) return;

  const isReleaseProof = /\/(version\.txt|release\.json)$/.test(url.pathname);
  // Content-hashed build assets are immutable: cache-first, no network wait
  // on repeat visits. HTML/release proof stay network-first below.
  if (url.pathname.includes("/_next/static/")) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => undefined);
          }
          return response;
        });
      })
    );
    return;
  }
  event.respondWith(
    fetch(request, { cache: request.mode === "navigate" || isReleaseProof ? "no-store" : "default" })
      .then((response) => {
        if (response.ok && request.mode !== "navigate" && !isReleaseProof) {
          const copy = response.clone();
          void caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => undefined);
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        const shell = await caches.match(scoped("/"));
        return shell || Response.error();
      })
  );
});
