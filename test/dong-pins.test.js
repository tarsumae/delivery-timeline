import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  DONG_SEARCH_PIN_PRIVACY,
  DONG_SEARCH_PINS_KEY,
  applyDongSearchPinRestore,
  dongSearchPinKey,
  isDongSearchPinBackup,
  loadDongSearchPinsVisible,
  mergeDongSearchPinStores,
  rememberDongSearchPin,
  saveDongSearchPinsVisible,
  serializeDongSearchPins,
  upsertDongSearchPin,
} from "../js/dong-pins.js";
import { serializeDongDrawnPolygons, serializeDongSharePayload } from "../js/dong.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const hit = {
  ok: true,
  road: "광교중앙로 140",
  jibun: "지번) 이의동 1330",
  copyRoad: "경기도 수원시 영통구 광교중앙로 140",
  copyJibun: "이의동 1330",
  dongLabel: "이의동",
  lat: 37.29,
  lon: 127.05,
};

test("saved search pins stay on this device and out of shared polygon data", async () => {
  const html = await readFile(path.join(root, "dong.html"), "utf8");
  const pinJs = await readFile(path.join(root, "js/dong-pins.js"), "utf8");
  const dongJs = await readFile(path.join(root, "js/dong.js"), "utf8");
  const css = await readFile(path.join(root, "css/dong.css"), "utf8");
  const sw = await readFile(path.join(root, "dong-sw.js"), "utf8");
  const pwa = await readFile(path.join(root, "js/dong-pwa.js"), "utf8");
  const pages = await readFile(path.join(root, ".github/workflows/pages.yml"), "utf8");
  const index = await readFile(path.join(root, "index.html"), "utf8");
  const readme = await readFile(path.join(root, "README.md"), "utf8");

  assert.match(html, /id="pin-menu-btn"/);
  assert.match(html, /id="pin-panel"/);
  assert.match(html, /검색한 주소는 이 폰에만 남습니다/);
  assert.match(html, /id="pin-clear-btn"/);
  assert.match(html, />모두 지우기</);
  assert.doesNotMatch(html, />닫기</);
  assert.doesNotMatch(html, /TIMELINE_PASSWORD|password|비밀번호/);
  assert.match(dongJs, /rememberDongSearchPin/);
  assert.match(dongJs, /bindDongPinUi/);
  assert.match(pinJs, /delivery-timeline\.v1\.dong-search-pins/);
  assert.match(pinJs, /storage/);
  assert.match(pinJs, /mergeDongSearchPinStores/);
  assert.match(pinJs, /외웠음/);
  assert.match(pinJs, /주소 복사/);
  assert.match(pinJs, /배송권역 밖/);
  assert.match(pinJs, /fitPanelAboveResult/);
  assert.match(pinJs, /Math\.max\(0, available\)/);
  assert.match(pinJs, /visualViewport/);
  assert.match(pinJs, /orientationchange/);
  assert.match(pinJs, /devicePosture/);
  assert.match(pinJs, /closePopup\(\)/);
  assert.match(pinJs, /memo-panel/);
  assert.match(pinJs, /is-zone-drawing/);
  assert.match(pinJs, /clickable: !drawing/);
  assert.match(pinJs, /is-compact/);
  assert.match(pinJs, /zoom < 15/);
  assert.match(dongJs, /syncSearchPinDrawMode/);
  assert.match(dongJs, /is-zone-drawing/);
  assert.match(css, /\.saved-pin\.is-compact/);
  assert.match(css, /body\.is-zone-drawing \.saved-pin/);
  assert.match(css, /pointer-events:\s*none/);
  assert.doesNotMatch(pinJs, /fetch\(|XMLHttpRequest|sendBeacon|setInterval/);
  assert.doesNotMatch(pinJs, /visit|count/i);
  assert.doesNotMatch(sw, /dong-search-pins|localStorage/);
  assert.match(sw, /dong-pins/);
  assert.match(pwa, /dong-pins/);
  assert.match(pages, /js\/dong-pins\.js/);
  assert.match(css, /\.saved-pin/);
  assert.match(css, /\.pin-popup-card \{[^}]*rgba\(255, 255, 255, 0\.75\)/);
  assert.match(css, /\.pin-popup-actions button \{[^}]*min-height:\s*44px/);
  assert.match(readme, /검색 핀/);
  assert.match(readme, /배송권역 밖/);
  assert.doesNotMatch(index, /pin-panel|dong-search-pins|pin-menu-btn/);

  assert.equal(DONG_SEARCH_PINS_KEY, "delivery-timeline.v1.dong-search-pins");
  assert.equal(DONG_SEARCH_PIN_PRIVACY, "검색한 주소는 이 폰에만 남습니다.");

  const storage = new Map();
  const store = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  };

  assert.equal(upsertDongSearchPin([], { ok: false }, 10).length, 0);
  let pins = upsertDongSearchPin([], hit, 1000);
  assert.equal(pins.length, 1);
  assert.equal(pins[0].id, dongSearchPinKey(hit));
  pins = upsertDongSearchPin(pins, { ...hit, road: "광교중앙로 140" }, 2000);
  assert.equal(pins.length, 1);
  assert.equal(pins[0].searchedAt, 2000);
  assert.equal(pins[0].createdAt, 1000);

  const outside = upsertDongSearchPin(pins, {
    ...hit,
    copyRoad: "경기도 수원시 팔달구 효원로 1",
    road: "효원로 1",
    dongLabel: "배송권역 밖",
    lat: 37.26,
    lon: 127.03,
  }, 3000);
  assert.equal(outside.length, 2);
  assert.equal(outside[0].inside, false);

  assert.equal(rememberDongSearchPin({ ok: false }, store).length, 0);
  rememberDongSearchPin(hit, store);
  rememberDongSearchPin(hit, store);
  assert.equal(JSON.parse(storage.get(DONG_SEARCH_PINS_KEY)).pins.length, 1);

  assert.equal(saveDongSearchPinsVisible(false, store), true);
  assert.equal(loadDongSearchPinsVisible(store), false);

  const exportedPins = serializeDongSearchPins(outside);
  assert.equal(isDongSearchPinBackup(exportedPins), true);
  assert.equal(isDongSearchPinBackup(JSON.stringify({ v: 1, memos: [] })), false);
  const polygons = serializeDongDrawnPolygons([
    { id: "z1", name: "매탄", ring: [[37.25, 127.05], [37.25, 127.06], [37.26, 127.055]] },
  ]);
  const share = serializeDongSharePayload([
    { id: "z1", name: "매탄", ring: [[37.25, 127.05], [37.25, 127.06], [37.26, 127.055]] },
  ]);
  assert.doesNotMatch(polygons, /광교중앙로|dong-search-pins|이의동 1330/);
  assert.doesNotMatch(share, /광교중앙로|dong-search-pins|이의동 1330/);

  const revived = applyDongSearchPinRestore(
    { pins: [], deleted: { [dongSearchPinKey(hit)]: 80 }, restoreAt: 20 },
    { pins: [{ ...hit, id: dongSearchPinKey(hit), createdAt: 1, searchedAt: 5, updatedAt: 5 }], deleted: {} },
    90
  );
  assert.equal(revived.pins[0].updatedAt, 91);
  assert.equal(revived.deleted[dongSearchPinKey(hit)], undefined);
  const tabWithTombstone = mergeDongSearchPinStores(
    { pins: [], deleted: { [dongSearchPinKey(hit)]: 80 }, restoreAt: 20 },
    revived
  );
  assert.equal(tabWithTombstone.pins.length, 1);

  const older = applyDongSearchPinRestore(
    {
      pins: [{ ...hit, id: dongSearchPinKey(hit), road: "나중에 고친 주소", createdAt: 1, searchedAt: 70, updatedAt: 70 }],
      deleted: {},
      restoreAt: 20,
    },
    { pins: [{ ...hit, id: dongSearchPinKey(hit), createdAt: 1, searchedAt: 5, updatedAt: 5 }], deleted: {} },
    90
  );
  const tabWithNewerEdit = mergeDongSearchPinStores(
    {
      pins: [{ ...hit, id: dongSearchPinKey(hit), road: "나중에 고친 주소", createdAt: 1, searchedAt: 70, updatedAt: 70 }],
      deleted: {},
      restoreAt: 20,
    },
    older
  );
  assert.equal(tabWithNewerEdit.pins[0].road, "광교중앙로 140");
});
