import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  DONG_INSTALL_HINT,
  DONG_INSTALL_LABEL,
  DONG_PWA_CACHE,
  DONG_PWA_CACHE_PREFIX,
  DONG_PWA_NAME,
  DONG_PWA_SHORT_NAME,
  DONG_PWA_SW_PATH,
  dongPwaCachesToDelete,
  isDongHtmlPath,
  isNaverMapsRequest,
  isStandaloneDisplay,
  isTimelinePagePath,
  networkFirstResponse,
  requestComesFromDongApp,
  shouldHandleDongFetch,
  shouldShowInstallEntry,
} from "../js/dong-pwa.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PAGE_ORIGIN = "https://tarsumae.github.io";
const DONG_URL = "https://tarsumae.github.io/delivery-timeline/dong.html";

function pngSize(buffer) {
  assert.equal(buffer.subarray(0, 8).toString("binary"), "\x89PNG\r\n\x1a\n");
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

test("dong page is an installable standalone app that launches on dong.html", async () => {
  const html = await readFile(path.join(root, "dong.html"), "utf8");
  const index = await readFile(path.join(root, "index.html"), "utf8");
  const plan = await readFile(path.join(root, "plan.html"), "utf8");
  const manifest = JSON.parse(await readFile(path.join(root, "dong.webmanifest"), "utf8"));
  const readme = await readFile(path.join(root, "README.md"), "utf8");

  assert.match(html, /<title>행정동 배송권역<\/title>/);
  assert.match(html, /rel="manifest" href="dong\.webmanifest"/);
  assert.match(html, /apple-mobile-web-app-title" content="배송권역"/);
  assert.match(html, /icons\/dong-192\.png/);
  assert.doesNotMatch(html, /TIMELINE_PASSWORD|password|비밀번호/);
  assert.doesNotMatch(index, /dong\.webmanifest|dong-sw\.js|manifest/);
  assert.doesNotMatch(plan, /dong\.webmanifest|dong-sw\.js|manifest/);

  assert.equal(manifest.name, DONG_PWA_NAME);
  assert.equal(manifest.short_name, DONG_PWA_SHORT_NAME);
  assert.equal(manifest.name, "행정동 배송권역");
  assert.equal(manifest.short_name, "배송권역");
  assert.equal(manifest.start_url, "./dong.html");
  assert.equal(manifest.scope, "./");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.lang, "ko");
  assert.equal(manifest.id, "./dong.html");
  assert.ok(manifest.icons.some((icon) => icon.sizes === "192x192" && icon.purpose === "any"));
  assert.ok(manifest.icons.some((icon) => icon.sizes === "512x512" && icon.purpose === "any"));
  assert.ok(manifest.icons.some((icon) => icon.sizes === "512x512" && icon.purpose === "maskable"));

  const icon192 = pngSize(await readFile(path.join(root, "icons/dong-192.png")));
  const icon512 = pngSize(await readFile(path.join(root, "icons/dong-512.png")));
  const maskable = pngSize(await readFile(path.join(root, "icons/dong-maskable-512.png")));
  assert.deepEqual(icon192, { width: 192, height: 192 });
  assert.deepEqual(icon512, { width: 512, height: 512 });
  assert.deepEqual(maskable, { width: 512, height: 512 });

  assert.match(readme, /홈 화면에 추가/);
  assert.match(readme, /배송권역/);
  assert.match(readme, /앱 설치/);
  assert.match(readme, /주소창 없이/);
});

test("install entry lives in the hamburger menu and hides in standalone mode", async () => {
  const html = await readFile(path.join(root, "dong.html"), "utf8");
  const js = await readFile(path.join(root, "js/dong.js"), "utf8");
  const pwa = await readFile(path.join(root, "js/dong-pwa.js"), "utf8");
  const css = await readFile(path.join(root, "css/dong.css"), "utf8");

  const menuStart = html.indexOf('id="menu-panel"');
  const menuEnd = html.indexOf("</aside>", menuStart);
  const menu = html.slice(menuStart, menuEnd);
  assert.match(menu, /id="install-btn"/);
  assert.match(menu, /id="install-hint"/);
  assert.match(menu, />홈 화면에 추가</);
  assert.doesNotMatch(html, /id="menu-close"/);
  assert.doesNotMatch(html, />닫기</);
  assert.equal((html.match(/id="install-btn"/g) || []).length, 1);
  assert.match(js, /bindDongPwa/);
  assert.match(pwa, /beforeinstallprompt/);
  assert.match(pwa, /deferredPrompt\.prompt/);
  assert.match(pwa, /홈 화면에 추가/);
  assert.match(pwa, /앱 설치/);
  assert.match(css, /#install-btn/);
  assert.match(css, /#install-btn \{[^}]*width: 100%/);
  assert.match(css, /min-height: 44px/);
  assert.match(css, /display-mode: standalone/);
  assert.match(css, /overscroll-behavior-y: none/);
  assert.match(css, /safe-area-inset-top/);
  assert.match(html, /class="install-hint-phrase">‘홈 화면에 추가’/);
  assert.match(html, /class="install-hint-phrase">‘앱 설치’/);
  assert.match(css, /\.install-hint \{[^}]*word-break:\s*keep-all/);
  assert.match(css, /\.install-hint-phrase \{[^}]*white-space:\s*nowrap/);

  assert.equal(DONG_INSTALL_LABEL, "홈 화면에 추가");
  assert.match(DONG_INSTALL_HINT, /홈 화면에 추가/);
  assert.equal(shouldShowInstallEntry({ standalone: false, installed: false }), true);
  assert.equal(shouldShowInstallEntry({ standalone: true, installed: false }), false);
  assert.equal(shouldShowInstallEntry({ standalone: false, installed: true }), false);
  assert.equal(isStandaloneDisplay({ navigator: { standalone: true } }), true);
  assert.equal(
    isStandaloneDisplay({
      navigator: {},
      matchMedia: (query) => ({ matches: query.includes("standalone") }),
    }),
    true
  );
  assert.equal(
    isStandaloneDisplay({
      navigator: {},
      matchMedia: () => ({ matches: false }),
    }),
    false
  );
});

test("dong service worker prefers the network and never traps an old version", async () => {
  const sw = await readFile(path.join(root, "dong-sw.js"), "utf8");
  const pwa = await readFile(path.join(root, "js/dong-pwa.js"), "utf8");
  const pages = await readFile(path.join(root, ".github/workflows/pages.yml"), "utf8");

  assert.equal(DONG_PWA_SW_PATH, "./dong-sw.js");
  assert.equal(DONG_PWA_CACHE, "dong-pwa-network-first-v1");
  assert.match(sw, /skipWaiting/);
  assert.match(sw, /clients\.claim/);
  assert.match(sw, /cache: "no-store"/);
  assert.match(sw, /networkFirst/);
  assert.match(sw, /updateViaCache|dong-pwa-network-first-v1/);
  assert.match(pwa, /updateViaCache: "none"/);
  assert.match(pwa, /registration\.update/);
  assert.match(pwa, /cache: "no-store"/);
  assert.doesNotMatch(pwa, /location\.reload/);
  assert.doesNotMatch(pwa, /controllerchange/);
  assert.doesNotMatch(sw, /cache-first|stale-while-revalidate/i);
  assert.match(sw, /dong-pwa-/);
  assert.match(sw, /startsWith\(CACHE_PREFIX\)/);
  assert.doesNotMatch(sw, /keys\.filter\(\(key\) => key !== CACHE_NAME\)/);
  assert.equal(DONG_PWA_CACHE_PREFIX, "dong-pwa-");
  assert.deepEqual(
    dongPwaCachesToDelete([
      "dong-pwa-network-first-v1",
      "dong-pwa-network-first-v0",
      "sandscram-v3",
      "workbox-precache",
    ]),
    ["dong-pwa-network-first-v0"]
  );
  assert.match(pages, /dong-sw\.js/);
  assert.match(pages, /dong\.webmanifest/);

  const calls = [];
  const fresh = {
    ok: true,
    clone() {
      return { cloned: true };
    },
  };
  const cached = { ok: true, cached: true };
  const live = await networkFirstResponse("dong.html", {
    fetchFn: async (request, options) => {
      calls.push(["fetch", request, options]);
      return fresh;
    },
    cacheMatch: async () => {
      calls.push(["match"]);
      return cached;
    },
    cachePut: async (request, response) => {
      calls.push(["put", request, response]);
    },
  });
  assert.equal(live, fresh);
  assert.deepEqual(calls[0], ["fetch", "dong.html", { cache: "no-store" }]);
  assert.equal(calls.some((item) => item[0] === "match"), false);

  const offline = await networkFirstResponse("dong.html", {
    fetchFn: async () => {
      throw new Error("offline");
    },
    cacheMatch: async () => cached,
    cachePut: async () => {},
  });
  assert.equal(offline, cached);
});

test("service worker ignores Naver Maps, geocoder, and the timeline page", async () => {
  const sw = await readFile(path.join(root, "dong-sw.js"), "utf8");
  const index = await readFile(path.join(root, "index.html"), "utf8");
  const timelineJs = await readFile(path.join(root, "js/app.js"), "utf8");

  assert.match(sw, /shouldHandleDongFetch/);
  assert.match(sw, /if \(!shouldHandleDongFetch\(event\.request\)\) return;/);
  assert.doesNotMatch(index, /serviceWorker|dong-sw/);
  assert.doesNotMatch(timelineJs, /serviceWorker|dong-sw/);

  assert.equal(isDongHtmlPath("/delivery-timeline/dong.html"), true);
  assert.equal(isTimelinePagePath("/delivery-timeline/"), true);
  assert.equal(isTimelinePagePath("/delivery-timeline/index.html"), true);
  assert.equal(isTimelinePagePath("/delivery-timeline/data/timeline.enc.json"), true);
  assert.equal(isNaverMapsRequest("https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=x"), true);
  assert.equal(isNaverMapsRequest("https://naveropenapi.apigw.ntruss.com/map-geocode/v2/geocode"), true);
  assert.equal(isNaverMapsRequest("https://nrbe.pstatic.net/styles/basic.json"), true);

  assert.equal(
    shouldHandleDongFetch({
      url: DONG_URL,
      mode: "navigate",
      pageOrigin: PAGE_ORIGIN,
    }),
    true
  );
  assert.equal(
    shouldHandleDongFetch({
      url: "https://tarsumae.github.io/delivery-timeline/",
      mode: "navigate",
      pageOrigin: PAGE_ORIGIN,
    }),
    false
  );
  assert.equal(
    shouldHandleDongFetch({
      url: "https://tarsumae.github.io/delivery-timeline/index.html",
      mode: "navigate",
      pageOrigin: PAGE_ORIGIN,
    }),
    false
  );
  assert.equal(
    shouldHandleDongFetch({
      url: "https://tarsumae.github.io/delivery-timeline/data/timeline.enc.json",
      referrer: DONG_URL,
      pageOrigin: PAGE_ORIGIN,
    }),
    false
  );
  assert.equal(
    shouldHandleDongFetch({
      url: "https://tarsumae.github.io/delivery-timeline/js/app.js",
      referrer: "https://tarsumae.github.io/delivery-timeline/",
      pageOrigin: PAGE_ORIGIN,
    }),
    false
  );
  assert.equal(
    shouldHandleDongFetch({
      url: "https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=x&submodules=geocoder",
      referrer: DONG_URL,
      pageOrigin: PAGE_ORIGIN,
    }),
    false
  );
  assert.equal(
    shouldHandleDongFetch({
      url: "https://naveropenapi.apigw.ntruss.com/map-geocode/v2/geocode?query=매탄동",
      referrer: DONG_URL,
      pageOrigin: PAGE_ORIGIN,
    }),
    false
  );
  assert.equal(
    shouldHandleDongFetch({
      url: "https://tarsumae.github.io/delivery-timeline/js/dong.js",
      referrer: DONG_URL,
      pageOrigin: PAGE_ORIGIN,
    }),
    true
  );
  assert.equal(
    shouldHandleDongFetch({
      url: "https://tarsumae.github.io/delivery-timeline/js/timeline.js",
      referrer: DONG_URL,
      pageOrigin: PAGE_ORIGIN,
    }),
    true
  );
  assert.equal(
    shouldHandleDongFetch({
      url: "https://tarsumae.github.io/delivery-timeline/js/timeline.js",
      referrer: "https://tarsumae.github.io/delivery-timeline/js/dong.js",
      pageOrigin: PAGE_ORIGIN,
    }),
    true
  );
  assert.equal(requestComesFromDongApp("https://tarsumae.github.io/delivery-timeline/js/dong.js"), true);
  assert.equal(
    shouldHandleDongFetch({
      url: "https://tarsumae.github.io/delivery-timeline/js/timeline.js",
      referrer: "https://tarsumae.github.io/delivery-timeline/",
      pageOrigin: PAGE_ORIGIN,
    }),
    false
  );
  assert.equal(
    shouldHandleDongFetch({
      url: "https://tarsumae.github.io/delivery-timeline/js/timeline.js",
      referrer: "https://tarsumae.github.io/delivery-timeline/js/app.js",
      pageOrigin: PAGE_ORIGIN,
    }),
    false
  );
  assert.equal(
    shouldHandleDongFetch({
      url: "https://tarsumae.github.io/delivery-timeline/config.js",
      referrer: "https://tarsumae.github.io/delivery-timeline/index.html",
      pageOrigin: PAGE_ORIGIN,
    }),
    false
  );
  assert.equal(
    shouldHandleDongFetch({
      url: "https://tarsumae.github.io/delivery-timeline/config.js",
      referrer: DONG_URL,
      pageOrigin: PAGE_ORIGIN,
    }),
    true
  );
});
