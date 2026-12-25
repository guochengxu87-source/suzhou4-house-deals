const CACHE_NAME = "sz5-pwa-v10.0-cockpit";
// Only precache lightweight app shell (~40KB) — NEVER fight page for MB-sized data downloads!
const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then(async (keys) => {
      const oldKeys = keys.filter(
        (k) => (k.startsWith("sz5-pwa-") || k.startsWith("sz4-pwa-") || k.startsWith("sip-pwa-")) && k !== CACHE_NAME
      );
      await Promise.all(oldKeys.map((k) => caches.delete(k)));
      await self.clients.claim();
      if (oldKeys.length) {
        const list = await self.clients.matchAll({ type: "window" });
        list.forEach((client) => client.postMessage({ type: "PWA_UPDATED", version: CACHE_NAME }));
      }
    })
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

async function networkFirstShell(req, fallbackUrl) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const netResp = await fetch(req);
    if (netResp && netResp.ok) {
      // Safe for small shell files only
      const copy = netResp.clone();
      cache.put(req, copy).catch(() => {});
    }
    return netResp;
  } catch (err) {
    const cached = await cache.match(req);
    if (cached) return cached;
    if (fallbackUrl) {
      const fb = await cache.match(fallbackUrl);
      if (fb) return fb;
    }
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // NEVER intercept /data/ or /images/ with SW clone()/tee() — avoids Android WebView/VPN stream deadlocks!
  // App.js manages /data/ caching directly via Cache Storage API after clean XHR completion.
  if (url.pathname.includes("/data/") || url.pathname.includes("/images/")) {
    return;
  }

  if (req.mode === "navigate") {
    event.respondWith(networkFirstShell(req, "./index.html"));
    return;
  }
  if (url.pathname.endsWith(".css") || url.pathname.endsWith(".js") || url.pathname.endsWith(".webmanifest") || url.pathname.includes("/icons/")) {
    event.respondWith(networkFirstShell(req));
  }
});
