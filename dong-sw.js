/* Network-first service worker for dong.html only. Timeline pages and Naver Maps pass through. */
const CACHE_NAME = "dong-pwa-network-first-v1";
const CACHE_PREFIX = "dong-pwa-";
const NAVER_HOST_RE = /(^|\.)(naver\.com|pstatic\.net|ntruss\.com|naver\.net)$/i;
const DONG_ONLY_ASSET_RE =
  /\/(dong\.html|dong\.webmanifest|dong-sw\.js|css\/dong\.css|js\/dong\.js|js\/dong-pwa\.js|js\/dong-memo\.js|js\/dong-pins\.js|data\/hjd_11\.geojson|icons\/dong-(?:192|512|maskable-512)\.png)$/i;
const DONG_SHARED_ASSET_RE = /\/(config\.js|js\/timeline\.js)$/i;

function isNaverMapsRequest(url) {
  try {
    return NAVER_HOST_RE.test(new URL(url).hostname);
  } catch (err) {
    return false;
  }
}

function isDongHtmlPath(pathname) {
  return /\/dong\.html\/?$/i.test(String(pathname || ""));
}

function isTimelinePagePath(pathname) {
  const path = String(pathname || "");
  if (isDongHtmlPath(path)) return false;
  return (
    /\/index\.html$/i.test(path) ||
    /\/plan\.html$/i.test(path) ||
    /\/delivery-timeline\/?$/i.test(path) ||
    path === "/" ||
    /\/css\/app\.css$/i.test(path) ||
    /\/js\/app\.js$/i.test(path) ||
    /\/js\/crypto\.js$/i.test(path) ||
    /\/data\/timeline\.enc\.json$/i.test(path)
  );
}

function requestComesFromDongApp(referrer) {
  const value = String(referrer || "");
  return /(?:^|\/)dong\.html(?:[?#]|$)/i.test(value) || /\/js\/dong(?:-pwa)?\.js(?:[?#]|$)/i.test(value);
}

function dongPwaCachesToDelete(keys) {
  return (keys || []).filter((key) => String(key || "").startsWith(CACHE_PREFIX) && key !== CACHE_NAME);
}

function shouldHandleDongFetch(request) {
  if (!request || String(request.method || "GET").toUpperCase() !== "GET") return false;
  let parsed;
  try {
    parsed = new URL(request.url);
  } catch (err) {
    return false;
  }
  if (parsed.origin !== self.location.origin) return false;
  if (isNaverMapsRequest(parsed.href)) return false;
  if (isTimelinePagePath(parsed.pathname)) return false;
  if (request.mode === "navigate") return isDongHtmlPath(parsed.pathname);
  if (DONG_ONLY_ASSET_RE.test(parsed.pathname)) return true;
  if (DONG_SHARED_ASSET_RE.test(parsed.pathname)) return requestComesFromDongApp(request.referrer);
  return false;
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const fresh = await fetch(request, { cache: "no-store" });
    if (fresh && fresh.ok) {
      try {
        await cache.put(request, fresh.clone());
      } catch (err) {
        // Ignore quota errors; the live response still wins.
      }
    }
    return fresh;
  } catch (err) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw err;
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(dongPwaCachesToDelete(keys).map((key) => caches.delete(key)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  if (!shouldHandleDongFetch(event.request)) return;
  event.respondWith(networkFirst(event.request));
});
