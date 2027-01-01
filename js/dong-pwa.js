// PWA helpers for the dong.html installable app. Timeline pages do not load this.

export const DONG_PWA_NAME = "행정동 배송권역";
export const DONG_PWA_SHORT_NAME = "배송권역";
export const DONG_PWA_CACHE = "dong-pwa-network-first-v1";
export const DONG_PWA_CACHE_PREFIX = "dong-pwa-";
export const DONG_PWA_SW_PATH = "./dong-sw.js";
export const DONG_INSTALL_LABEL = "홈 화면에 추가";
export const DONG_INSTALL_HINT =
  "Chrome 메뉴(⋮)에서 ‘홈 화면에 추가’ 또는 ‘앱 설치’를 누르세요.";

const NAVER_HOST_RE = /(^|\.)(naver\.com|pstatic\.net|ntruss\.com|naver\.net)$/i;
const DONG_ONLY_ASSET_RE =
  /\/(dong\.html|dong\.webmanifest|dong-sw\.js|css\/dong\.css|js\/dong\.js|js\/dong-pwa\.js|js\/dong-memo\.js|js\/dong-pins\.js|data\/hjd_11\.geojson|icons\/dong-(?:192|512|maskable-512)\.png)$/i;
const DONG_SHARED_ASSET_RE = /\/(config\.js|js\/timeline\.js)$/i;

export function isStandaloneDisplay(win = globalThis) {
  try {
    if (win.navigator && win.navigator.standalone) return true;
    if (typeof win.matchMedia === "function") {
      if (win.matchMedia("(display-mode: standalone)").matches) return true;
      if (win.matchMedia("(display-mode: fullscreen)").matches) return true;
      if (win.matchMedia("(display-mode: minimal-ui)").matches) return true;
    }
  } catch (err) {
    return false;
  }
  return false;
}

export function shouldShowInstallEntry({ standalone = false, installed = false } = {}) {
  return !standalone && !installed;
}

export function parseRequestUrl(url, base = "https://example.invalid/") {
  try {
    return new URL(String(url || ""), base);
  } catch (err) {
    return null;
  }
}

export function isNaverMapsRequest(url, base) {
  const parsed = parseRequestUrl(url, base);
  if (!parsed) return false;
  return NAVER_HOST_RE.test(parsed.hostname);
}

export function isDongHtmlPath(pathname) {
  return /\/dong\.html\/?$/i.test(String(pathname || ""));
}

export function isTimelinePagePath(pathname) {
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

export function isDongAssetPath(pathname) {
  const path = String(pathname || "");
  return DONG_ONLY_ASSET_RE.test(path) || DONG_SHARED_ASSET_RE.test(path);
}

export function isDongOnlyAssetPath(pathname) {
  return DONG_ONLY_ASSET_RE.test(String(pathname || ""));
}

export function isDongSharedAssetPath(pathname) {
  return DONG_SHARED_ASSET_RE.test(String(pathname || ""));
}

export function requestComesFromDongApp(referrer) {
  const value = String(referrer || "");
  return /(?:^|\/)dong\.html(?:[?#]|$)/i.test(value) || /\/js\/dong(?:-pwa)?\.js(?:[?#]|$)/i.test(value);
}

export function clientLooksLikeDong(clientUrl, referrer) {
  return requestComesFromDongApp(clientUrl) || requestComesFromDongApp(referrer);
}

export function isDongPwaCacheName(name) {
  return String(name || "").startsWith(DONG_PWA_CACHE_PREFIX);
}

export function dongPwaCachesToDelete(keys, current = DONG_PWA_CACHE) {
  return (keys || []).filter((key) => isDongPwaCacheName(key) && key !== current);
}

export function shouldHandleDongFetch({
  url,
  method = "GET",
  mode = "",
  referrer = "",
  pageOrigin = "",
} = {}) {
  if (String(method || "GET").toUpperCase() !== "GET") return false;
  const parsed = parseRequestUrl(url, pageOrigin || "https://example.invalid/");
  if (!parsed) return false;
  if (pageOrigin && parsed.origin !== pageOrigin) return false;
  if (isNaverMapsRequest(parsed.href)) return false;
  if (isTimelinePagePath(parsed.pathname)) return false;
  if (mode === "navigate") return isDongHtmlPath(parsed.pathname);
  if (isDongOnlyAssetPath(parsed.pathname)) return true;
  if (isDongSharedAssetPath(parsed.pathname)) return requestComesFromDongApp(referrer);
  return false;
}

export async function networkFirstResponse(request, adapters) {
  const fetchFn = adapters.fetchFn;
  const cacheMatch = adapters.cacheMatch;
  const cachePut = adapters.cachePut;
  try {
    const fresh = await fetchFn(request, { cache: "no-store" });
    if (fresh && fresh.ok && typeof cachePut === "function") {
      try {
        await cachePut(request, fresh.clone());
      } catch (err) {
        // Cache write failures must not block a fresh network response.
      }
    }
    return fresh;
  } catch (err) {
    if (typeof cacheMatch === "function") {
      const cached = await cacheMatch(request);
      if (cached) return cached;
    }
    throw err;
  }
}

function setStandaloneClass(doc, standalone) {
  if (!doc || !doc.documentElement) return;
  doc.documentElement.classList.toggle("is-standalone", !!standalone);
}

function syncInstallUi(doc, { standalone, installed, hintVisible }) {
  const row = doc.getElementById("install-row");
  const hint = doc.getElementById("install-hint");
  const show = shouldShowInstallEntry({ standalone, installed });
  if (row) row.hidden = !show;
  if (hint) hint.hidden = !show || !hintVisible;
}

export function bindDongPwa(win = globalThis) {
  const doc = win.document;
  if (!doc || !doc.getElementById("install-btn")) return null;

  let deferredPrompt = null;
  let installed = false;
  let hintVisible = false;
  const standaloneNow = () => isStandaloneDisplay(win);

  const refresh = () => {
    const standalone = standaloneNow();
    setStandaloneClass(doc, standalone);
    syncInstallUi(doc, { standalone, installed, hintVisible });
  };

  refresh();

  win.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    hintVisible = false;
    refresh();
  });

  win.addEventListener("appinstalled", () => {
    installed = true;
    deferredPrompt = null;
    hintVisible = false;
    refresh();
  });

  if (typeof win.matchMedia === "function") {
    const media = win.matchMedia("(display-mode: standalone)");
    if (media && typeof media.addEventListener === "function") {
      media.addEventListener("change", refresh);
    } else if (media && typeof media.addListener === "function") {
      media.addListener(refresh);
    }
  }

  const btn = doc.getElementById("install-btn");
  btn.addEventListener("click", async () => {
    if (deferredPrompt && typeof deferredPrompt.prompt === "function") {
      deferredPrompt.prompt();
      try {
        const choice = await deferredPrompt.userChoice;
        if (choice && choice.outcome === "accepted") installed = true;
      } catch (err) {
        // Keep the menu entry if the prompt cannot report a choice.
      }
      deferredPrompt = null;
      hintVisible = false;
      refresh();
      return;
    }
    hintVisible = true;
    refresh();
  });

  if (win.navigator && win.navigator.serviceWorker) {
    const sw = win.navigator.serviceWorker;
    sw.register(DONG_PWA_SW_PATH, { scope: "./", updateViaCache: "none" })
      .then((registration) => {
        if (registration && typeof registration.update === "function") {
          registration.update().catch(() => {});
        }
      })
      .catch(() => {});
  }

  return {
    refresh,
    isStandalone: standaloneNow,
  };
}
