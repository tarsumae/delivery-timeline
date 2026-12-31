import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  DEFAULT_FILL_OPACITY,
  DEFAULT_ZONE_COLOR,
  DISTRICT_ORDER,
  DISTRICT_STYLE,
  DONG_DRAWN_POLYGONS_KEY,
  DONG_FILL_OPACITY_KEY,
  FILL_OPACITY_STEP_PERCENT,
  MAX_FILL_OPACITY_PERCENT,
  MIN_FILL_OPACITY_PERCENT,
  ZONE_COLORS,
  applyDistrictFillOpacity,
  canDecreaseFillOpacity,
  canIncreaseFillOpacity,
  clampFillOpacity,
  collectBounds,
  districtsFromGeoJSON,
  drawnHideButtonLabel,
  drawnZonesAreHidden,
  fillOpacityPercent,
  stepFillOpacity,
  loadDongDrawnPolygons,
  loadDongFillOpacity,
  canMoveZoneLabel,
  lonLatToLatLng,
  normalizeLabelPos,
  normalizeZoneColor,
  parseDongDrawnPolygons,
  pointInRing,
  ringsFromGeometry,
  saveDongDrawnPolygons,
  saveDongFillOpacity,
  serializeDongDrawnPolygons,
  shortDongName,
  shouldSelectDrawnZone,
  zoneColorStyle,
  zoneLabelPoint,
  DONG_SHARE_COPY_TOAST,
  buildDongShareUrl,
  compactDongSharePayload,
  decodeDongShareHash,
  dongShareOpenPlan,
  dongSharePolygonsEqual,
  encodeDongShareHash,
  polygonsFromDongSharePayload,
  readDongShareHash,
  roundDongShareCoord,
  serializeDongSharePayload,
  ADDRESS_SEARCH_MISS,
  ADDRESS_SEARCH_ZOOM,
  applyDongLegalAliases,
  buildAddressSearchQueries,
  deliveryGuForQuery,
  districtContainingPoint,
  geocodeStatusOk,
  normalizeSpokenAddress,
  pickBestGeocodeAddress,
  queryHasCityPrefix,
  requestedLotNumber,
  searchCopyText,
  searchResultView,
  shortJibunAddress,
  shortenDisplayAddress,
  speechRecognitionSupported,
  addressHasLotNumber,
  VOICE_SEARCH_ANDROID_TONE_DELAY_MS,
  VOICE_SEARCH_HTML_VOLUME,
  VOICE_SEARCH_NEGATIVE_TONES,
  VOICE_SEARCH_POSITIVE_TONES,
  VOICE_SEARCH_TONE_DELAY_MS,
  VOICE_SEARCH_TONE_MAX_PEAK,
  encodeSilentWav,
  encodeVoiceSearchToneWav,
  speechErrorVoiceOutcome,
  voiceSearchToneDelayMs,
  voiceSearchToneKind,
  voiceSearchToneNotes,
  voiceSearchTonePeak,
} from "../js/dong.js";
import {
  DRAWN_POLYGONS_KEY,
  loadDrawnPolygons,
  ringCentroid as drawnRingCentroid,
  saveDrawnPolygons,
} from "../js/timeline.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

test("dong page uses the Naver dynamic map and the existing public key path", async () => {
  const html = await readFile(path.join(root, "dong.html"), "utf8");
  const js = await readFile(path.join(root, "js/dong.js"), "utf8");
  const pages = await readFile(path.join(root, ".github/workflows/pages.yml"), "utf8");
  const index = await readFile(path.join(root, "index.html"), "utf8");
  const plan = await readFile(path.join(root, "plan.html"), "utf8");

  assert.match(html, /ncpKeyId=|js\/dong\.js/);
  assert.match(js, /ncpKeyId=/);
  assert.doesNotMatch(js, /ncpClientId/);
  assert.match(js, /naver\.maps\.Polygon/);
  assert.match(js, /data\/hjd_11\.geojson/);
  assert.match(js, /광교2동/);
  assert.match(js, /DISTRICT_ORDER\.length/);
  assert.match(js, /logoControl:\s*true/);
  assert.match(js, /mapDataControl:\s*true/);
  assert.match(js, /setSize/);
  assert.match(js, /readDongLayoutSize/);
  assert.match(js, /bindDongMapResize/);
  assert.match(js, /devicePosture/);
  assert.doesNotMatch(js, /visualViewport/);
  assert.doesNotMatch(js, /setInterval/);
  assert.match(js, /zoom_changed/);
  assert.doesNotMatch(html, /timeline\.enc\.json/);
  assert.doesNotMatch(js, /timeline\.enc\.json/);
  assert.doesNotMatch(html, /TIMELINE_PASSWORD|CLIENT_SECRET|client_secret/);
  assert.doesNotMatch(js, /TIMELINE_PASSWORD|CLIENT_SECRET|client_secret/);
  assert.doesNotMatch(html, /주간|야간|정차|고객 메모/);
  assert.doesNotMatch(js, /주간|야간/);
  assert.match(html, /name="robots" content="noindex"/);
  assert.match(pages, /dong\.html/);
  assert.match(pages, /js\/dong\.js/);
  assert.match(pages, /js\/dong-pwa\.js/);
  assert.match(pages, /js\/dong-memo\.js/);
  assert.match(pages, /js\/timeline\.js/);
  assert.match(pages, /css\/dong\.css/);
  assert.match(pages, /data\/hjd_11\.geojson/);
  assert.match(pages, /dong\.webmanifest/);
  assert.match(pages, /dong-sw\.js/);
  assert.match(pages, /icons\/dong-192\.png/);
  assert.doesNotMatch(index, /dong\.html/);
  assert.doesNotMatch(plan, /dong\.html/);
});

test("dong page has the same polygon drawing controls as the timeline map", async () => {
  const html = await readFile(path.join(root, "dong.html"), "utf8");
  const js = await readFile(path.join(root, "js/dong.js"), "utf8");
  const css = await readFile(path.join(root, "css/dong.css"), "utf8");

  assert.match(html, /id="fill-opacity"/);
  assert.match(html, />투명도</);
  assert.match(html, /id="draw-btn"/);
  assert.match(html, />그리기</);
  assert.match(html, /id="draw-undo"/);
  assert.match(html, />되돌리기</);
  assert.match(html, /id="draw-done"/);
  assert.match(html, />완료</);
  assert.match(html, /id="draw-delete"/);
  assert.match(html, />지우기</);
  assert.match(html, /id="draw-export"/);
  assert.match(html, />내보내기</);
  assert.match(html, /id="draw-name"/);
  assert.match(html, /id="draw-label-pos"/);
  assert.match(html, />이름 위치</);
  assert.match(js, /지도를 눌러 꼭짓점을 찍으세요/);
  assert.match(js, /지도를 눌러 이름 위치를 정하세요/);
  assert.match(js, /총면적/);
  assert.match(js, /handleMapClick/);
  assert.match(js, /undoDraftVertex/);
  assert.match(js, /finishDraft/);
  assert.match(js, /serializeDongDrawnPolygons/);
  assert.match(js, /delivery-zones\.json/);
  assert.match(js, /zIndex: draft \? 31/);
  assert.match(css, /\.map-tools/);
  assert.match(css, /\.zone-label/);
  assert.match(css, /bottom: calc\(52px/);
  assert.match(css, /bottom: calc\(56px/);
  assert.match(css, /right: calc\(8px \+ env\(safe-area-inset-right\)\)/);
  assert.doesNotMatch(html, /주간|야간|정차|고객 메모/);
  assert.doesNotMatch(js, /saveDrawnPolygons\(|loadDrawnPolygons\(/);
});

test("dong drawings stay on their own key and leave timeline zones untouched", () => {
  const storage = new Map();
  const store = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  };
  const timelineRing = [
    [37.27, 127.04],
    [37.27, 127.06],
    [37.28, 127.06],
    [37.28, 127.04],
  ];
  const dongRing = [
    [37.25, 127.05],
    [37.25, 127.06],
    [37.26, 127.055],
  ];
  assert.equal(saveDrawnPolygons([{ id: "t1", name: "타임라인", ring: timelineRing }], [], store), true);
  const before = storage.get(DRAWN_POLYGONS_KEY);
  assert.equal(
    saveDongDrawnPolygons([{ id: "d1", name: "매탄", ring: dongRing }], [[37.25, 127.05]], store),
    true
  );
  assert.equal(storage.get(DRAWN_POLYGONS_KEY), before);
  assert.ok(storage.has(DONG_DRAWN_POLYGONS_KEY));
  assert.notEqual(DONG_DRAWN_POLYGONS_KEY, DRAWN_POLYGONS_KEY);

  const loadedDong = loadDongDrawnPolygons(store);
  assert.equal(loadedDong.polygons.length, 1);
  assert.equal(loadedDong.polygons[0].name, "매탄");
  assert.equal(loadedDong.polygons[0].color, DEFAULT_ZONE_COLOR);
  assert.equal(loadedDong.draft.length, 1);

  const loadedTimeline = loadDrawnPolygons(store);
  assert.equal(loadedTimeline.polygons.length, 1);
  assert.equal(loadedTimeline.polygons[0].name, "타임라인");
  assert.equal(loadedTimeline.polygons[0].id, "t1");
});

test("hjd_11.geojson has the 11 delivery districts, Gwanggyo 2-dong, and no Mangpo", async () => {
  const geojson = JSON.parse(await readFile(path.join(root, "data/hjd_11.geojson"), "utf8"));
  const districts = districtsFromGeoJSON(geojson);
  assert.equal(DISTRICT_ORDER.length, 12);
  assert.equal(districts.length, 12);
  assert.deepEqual(districts.map((d) => d.name), DISTRICT_ORDER);
  const names = geojson.features.map((f) => f.properties.adm_nm).join(" ");
  assert.match(names, /광교2동/);
  assert.doesNotMatch(names, /망포/);
  const fills = new Set(districts.map((d) => d.fill));
  assert.equal(fills.size, districts.length);
  const gwanggyo2 = districts.find((d) => d.name === "광교2동");
  assert.equal(gwanggyo2.label, "광교2동");
  assert.equal(gwanggyo2.fill, DISTRICT_STYLE.광교2동.fill);
  assert.notEqual(gwanggyo2.fill, DISTRICT_STYLE.광교1동.fill);
  for (const district of districts) {
    assert.ok(district.rings.length >= 1);
    assert.ok(district.labelAt);
    assert.ok(district.labelAt.lat > 37.2 && district.labelAt.lat < 37.4);
    assert.ok(district.labelAt.lon > 127.0 && district.labelAt.lon < 127.1);
  }
});

test("GeoJSON lon/lat is converted to Naver lat/lon without swapping districts", async () => {
  const geojson = JSON.parse(await readFile(path.join(root, "data/hjd_11.geojson"), "utf8"));
  const yeongtong2 = geojson.features.find((f) => shortDongName(f.properties.adm_nm) === "영통2동");
  const first = yeongtong2.geometry.coordinates[0][0][0];
  assert.deepEqual(lonLatToLatLng(first), { lat: first[1], lon: first[0] });
  const rings = ringsFromGeometry(yeongtong2.geometry);
  assert.equal(rings[0][0].lat, first[1]);
  assert.equal(rings[0][0].lon, first[0]);
  const bounds = collectBounds(districtsFromGeoJSON(geojson));
  assert.ok(bounds.minLat < 37.25 && bounds.maxLat > 37.31);
  assert.ok(bounds.minLon < 127.03 && bounds.maxLon > 127.09);
});

test("Yeongtong 2-dong north boundary shares vertices with Maetan 3-dong", async () => {
  const geojson = JSON.parse(await readFile(path.join(root, "data/hjd_11.geojson"), "utf8"));
  const ringOf = (name) => {
    const feature = geojson.features.find((f) => shortDongName(f.properties.adm_nm) === name);
    return feature.geometry.coordinates[0][0];
  };
  const yt2 = ringOf("영통2동");
  const mt3 = new Set(ringOf("매탄3동").map((p) => p[0] + "," + p[1]));
  const shared = yt2.filter((p) => mt3.has(p[0] + "," + p[1]));
  assert.ok(shared.length >= 20, "north boundary should stay a continuous shared chain");
  assert.equal(yt2[0][0], yt2[yt2.length - 1][0]);
  assert.equal(yt2[0][1], yt2[yt2.length - 1][1]);
});

test("Gwanggyo 2-dong shares a continuous boundary with Woncheon and Gwanggyo 1-dong", async () => {
  const geojson = JSON.parse(await readFile(path.join(root, "data/hjd_11.geojson"), "utf8"));
  const ringOf = (name) => {
    const feature = geojson.features.find((f) => shortDongName(f.properties.adm_nm) === name);
    return feature.geometry.coordinates[0][0];
  };
  const gg2 = ringOf("광교2동");
  assert.equal(gg2[0][0], gg2[gg2.length - 1][0]);
  assert.equal(gg2[0][1], gg2[gg2.length - 1][1]);
  const sharedCount = (name) => {
    const other = new Set(ringOf(name).map((p) => p[0] + "," + p[1]));
    return gg2.filter((p) => other.has(p[0] + "," + p[1])).length;
  };
  assert.ok(sharedCount("원천동") >= 17, "Woncheon boundary should stay a continuous shared chain");
  assert.ok(sharedCount("광교1동") >= 6, "Gwanggyo 1-dong boundary should stay a continuous shared chain");
});

test("dong fill opacity defaults to 0.32, persists, and updates every district shape", async () => {
  const html = await readFile(path.join(root, "dong.html"), "utf8");
  const js = await readFile(path.join(root, "js/dong.js"), "utf8");
  const css = await readFile(path.join(root, "css/dong.css"), "utf8");
  assert.match(html, /<title>행정동 배송권역<\/title>/);
  assert.match(html, /id="fill-opacity"/);
  assert.match(html, /id="fill-opacity-down"/);
  assert.match(html, /id="fill-opacity-up"/);
  assert.match(html, />−</);
  assert.match(html, />\+</);
  assert.match(html, />32%</);
  assert.match(html, />투명도</);
  assert.match(html, /id="fill-opacity-value"/);
  assert.match(html, /id="menu-panel"/);
  assert.doesNotMatch(html, /type="range"/);
  assert.doesNotMatch(html, /투명도 슬라이더/);
  assert.doesNotMatch(html, /행정동 경계/);
  assert.match(js, /DEFAULT_FILL_OPACITY = 0\.32/);
  assert.match(js, /FILL_OPACITY_STEP_PERCENT = 5/);
  assert.match(js, /fillOpacity: opacity/);
  assert.match(js, /applyDistrictFillOpacity/);
  assert.match(js, /stepFillOpacity/);
  assert.match(js, /fill-opacity-down/);
  assert.match(js, /fill-opacity-up/);
  assert.doesNotMatch(js, /type="range"|slider\.value/);
  assert.match(css, /\.opacity-row/);
  assert.match(css, /\.opacity-stepper/);
  assert.match(css, /\.opacity-step/);
  assert.match(css, /width: max-content/);
  assert.match(css, /min-height: 44px/);
  assert.match(css, /width: min\(300px, 50vw\)/);
  assert.match(css, /width: 50vw/);
  assert.doesNotMatch(css, /input\[type="range"\]|#fill-opacity \{[^}]*width: 100%/);
  assert.equal(DEFAULT_FILL_OPACITY, 0.32);
  assert.equal(FILL_OPACITY_STEP_PERCENT, 5);
  assert.equal(MIN_FILL_OPACITY_PERCENT, 0);
  assert.equal(MAX_FILL_OPACITY_PERCENT, 100);
  assert.equal(clampFillOpacity("nope"), 0.32);
  assert.equal(clampFillOpacity(-1), 0);
  assert.equal(clampFillOpacity(2), 1);
  assert.equal(fillOpacityPercent(0.32), 32);
  assert.equal(stepFillOpacity(0.32, 1), 0.35);
  assert.equal(stepFillOpacity(0.32, -1), 0.3);
  assert.equal(stepFillOpacity(0.3, 1), 0.35);
  assert.equal(stepFillOpacity(0.3, -1), 0.25);
  assert.equal(stepFillOpacity(0.02, -1), 0);
  assert.equal(stepFillOpacity(0.98, 1), 1);
  assert.equal(stepFillOpacity(0, -1), 0);
  assert.equal(stepFillOpacity(1, 1), 1);
  assert.equal(canDecreaseFillOpacity(0), false);
  assert.equal(canDecreaseFillOpacity(0.32), true);
  assert.equal(canIncreaseFillOpacity(1), false);
  assert.equal(canIncreaseFillOpacity(0.32), true);

  const storage = new Map();
  const store = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  };
  assert.equal(loadDongFillOpacity(store), 0.32);
  assert.equal(saveDongFillOpacity(0.18, store), true);
  assert.equal(storage.get(DONG_FILL_OPACITY_KEY), "0.18");
  assert.equal(loadDongFillOpacity(store), 0.18);
  assert.equal(saveDongFillOpacity(stepFillOpacity(0.32, 1), store), true);
  assert.equal(storage.get(DONG_FILL_OPACITY_KEY), "0.35");
  assert.equal(loadDongFillOpacity(store), 0.35);
  assert.equal(saveDongDrawnPolygons([{ id: "d1", name: "매탄", ring: [[37.25, 127.05], [37.25, 127.06], [37.26, 127.055]] }], [], store), true);
  assert.equal(loadDongFillOpacity(store), 0.35);

  const seen = [];
  const shapes = [
    { setOptions: (opts) => seen.push(opts.fillOpacity) },
    { setOptions: (opts) => seen.push(opts.fillOpacity) },
    { setOptions: () => { throw new Error("map"); } },
  ];
  assert.equal(applyDistrictFillOpacity(shapes, 0.5), 0.5);
  assert.deepEqual(seen, [0.5, 0.5]);
});

function hexRgb(hex) {
  const value = String(hex || "").replace("#", "");
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ];
}

function colorDistance(a, b) {
  const left = hexRgb(a);
  const right = hexRgb(b);
  return Math.hypot(left[0] - right[0], left[1] - right[1], left[2] - right[2]);
}

test("selected dong zones can change color without breaking old saved drawings", async () => {
  const html = await readFile(path.join(root, "dong.html"), "utf8");
  const js = await readFile(path.join(root, "js/dong.js"), "utf8");
  const css = await readFile(path.join(root, "css/dong.css"), "utf8");
  const timeline = await readFile(path.join(root, "js/timeline.js"), "utf8");

  assert.match(html, /id="draw-color-wrap"/);
  assert.match(html, /id="draw-colors"/);
  assert.match(html, />색</);
  assert.match(html, /id="draw-undo"/);
  assert.match(html, />되돌리기</);
  assert.equal((html.match(/class="draw-color"/g) || []).length, ZONE_COLORS.length);
  for (const item of ZONE_COLORS) {
    assert.match(html, new RegExp(`data-color="${item.color}"`));
    assert.match(html, new RegExp(`aria-label="${item.label}"`));
    assert.match(css, new RegExp(item.color));
  }
  assert.match(js, /recolorSelectedDrawn/);
  assert.match(js, /fillOpacity: draft \? 0\.14 : selected \? 0\.28 : 0\.18/);
  assert.match(js, /strokeColor: selected \? palette\.stroke : palette\.color/);
  assert.match(css, /\.draw-color-wrap/);
  assert.match(css, /\.draw-colors/);
  assert.match(css, /\.menu-panel/);
  assert.match(css, /\.menu-btn/);
  assert.doesNotMatch(html, /TIMELINE_PASSWORD|password|비밀번호/);
  assert.doesNotMatch(timeline, /dong-drawn-polygons/);
  assert.doesNotMatch(timeline, /ZONE_COLORS|serializeDongDrawnPolygons/);

  assert.equal(DEFAULT_ZONE_COLOR, "#0F766E");
  assert.equal(ZONE_COLORS.length, 6);
  assert.equal(normalizeZoneColor(""), DEFAULT_ZONE_COLOR);
  assert.equal(normalizeZoneColor("#ff00aa"), DEFAULT_ZONE_COLOR);
  assert.equal(normalizeZoneColor("1d4ed8"), "#1D4ED8");
  assert.equal(zoneColorStyle("#9F1239").stroke, "#881337");

  const zoneHexes = ZONE_COLORS.map((item) => item.color);
  assert.equal(new Set(zoneHexes).size, zoneHexes.length);
  for (let i = 0; i < zoneHexes.length; i += 1) {
    for (let j = i + 1; j < zoneHexes.length; j += 1) {
      assert.ok(colorDistance(zoneHexes[i], zoneHexes[j]) >= 70, `${zoneHexes[i]} vs ${zoneHexes[j]}`);
    }
    for (const district of Object.values(DISTRICT_STYLE)) {
      assert.ok(
        colorDistance(zoneHexes[i], district.fill) >= 80,
        `${zoneHexes[i]} too close to district fill ${district.fill}`
      );
    }
  }

  const ring = [
    [37.25, 127.05],
    [37.25, 127.06],
    [37.26, 127.055],
  ];
  const legacy = JSON.stringify({
    v: 1,
    polygons: [{ id: "old1", name: "노원신", ring }],
    draft: [],
  });
  const parsedLegacy = parseDongDrawnPolygons(legacy);
  assert.equal(parsedLegacy.polygons.length, 1);
  assert.equal(parsedLegacy.polygons[0].name, "노원신");
  assert.equal(parsedLegacy.polygons[0].color, DEFAULT_ZONE_COLOR);
  assert.deepEqual(parsedLegacy.polygons[0].ring, ring);

  const exported = serializeDongDrawnPolygons([
    { id: "z-blue", name: "야간", color: "#1D4ED8", ring },
    { id: "z-old", name: "기존", ring },
  ]);
  assert.match(exported, /"color": "#1D4ED8"/);
  assert.match(exported, /"color": "#0F766E"/);
  const parsedExport = parseDongDrawnPolygons(exported);
  assert.equal(parsedExport.polygons[0].color, "#1D4ED8");
  assert.equal(parsedExport.polygons[1].color, DEFAULT_ZONE_COLOR);

  const storage = new Map();
  const store = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  };
  store.setItem(DONG_DRAWN_POLYGONS_KEY, legacy);
  const loadedLegacy = loadDongDrawnPolygons(store);
  assert.equal(loadedLegacy.polygons[0].color, DEFAULT_ZONE_COLOR);
  assert.equal(storage.get(DONG_DRAWN_POLYGONS_KEY), legacy);

  assert.equal(
    saveDongDrawnPolygons(
      [
        { id: "z-blue", name: "야간", color: "#1D4ED8", ring },
        { id: "z-rose", name: "주간", color: "#9F1239", ring },
      ],
      [],
      store
    ),
    true
  );
  const loaded = loadDongDrawnPolygons(store);
  assert.equal(loaded.polygons[0].color, "#1D4ED8");
  assert.equal(loaded.polygons[1].color, "#9F1239");
  assert.equal(loaded.polygons[0].name, "야간");

  const timelineBefore = storage.get(DRAWN_POLYGONS_KEY);
  assert.equal(saveDrawnPolygons([{ id: "t1", name: "타임라인", ring }], [], store), true);
  const timelineSaved = storage.get(DRAWN_POLYGONS_KEY);
  assert.notEqual(timelineSaved, timelineBefore);
  assert.equal(
    saveDongDrawnPolygons([{ id: "z-blue", name: "야간", color: "#6B21A8", ring }], [], store),
    true
  );
  assert.equal(storage.get(DRAWN_POLYGONS_KEY), timelineSaved);
  assert.equal(loadDrawnPolygons(store).polygons[0].name, "타임라인");
  assert.equal(loadDrawnPolygons(store).polygons[0].color, undefined);
});

test("drawn dong zones can hide so the administrative districts stay visible", async () => {
  const html = await readFile(path.join(root, "dong.html"), "utf8");
  const js = await readFile(path.join(root, "js/dong.js"), "utf8");
  const css = await readFile(path.join(root, "css/dong.css"), "utf8");
  const timeline = await readFile(path.join(root, "js/timeline.js"), "utf8");

  assert.match(html, /id="draw-hide"/);
  assert.match(html, />숨기기</);
  assert.match(html, /id="draw-btn"/);
  assert.match(html, /id="draw-export-fab"/);
  assert.match(js, /toggleDrawnVisibility/);
  assert.match(js, /drawnZonesAreHidden/);
  assert.match(js, /shouldSelectDrawnZone/);
  assert.match(js, /draw\.zonesHidden = false/);
  assert.match(js, /hidden \? \[\] : draw\.polygons/);
  assert.match(css, /#draw-hide/);
  assert.match(css, /#draw-hide\[aria-pressed="true"\]/);
  assert.doesNotMatch(html, /TIMELINE_PASSWORD|password|비밀번호/);
  assert.doesNotMatch(js, /saveDrawnPolygons\(|loadDrawnPolygons\(/);
  assert.doesNotMatch(timeline, /dong-drawn-polygons|draw-hide|zonesHidden/);

  assert.equal(drawnHideButtonLabel(false), "숨기기");
  assert.equal(drawnHideButtonLabel(true), "보이기");
  assert.equal(drawnZonesAreHidden(true, 1), true);
  assert.equal(drawnZonesAreHidden(true, 0), false);
  assert.equal(drawnZonesAreHidden(false, 2), false);
  assert.equal(shouldSelectDrawnZone(false, false), true);
  assert.equal(shouldSelectDrawnZone(true, false), false);
  assert.equal(shouldSelectDrawnZone(false, true), false);

  const ring = [
    [37.25, 127.05],
    [37.25, 127.06],
    [37.26, 127.055],
  ];
  const storage = new Map();
  const store = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  };
  const saved = serializeDongDrawnPolygons([
    { id: "z-hide", name: "매탄 구역", color: "#1D4ED8", ring },
  ]);
  store.setItem(DONG_DRAWN_POLYGONS_KEY, saved);
  assert.equal(saveDongDrawnPolygons(parseDongDrawnPolygons(saved).polygons, [], store), true);
  const afterHideWrite = storage.get(DONG_DRAWN_POLYGONS_KEY);
  assert.equal(afterHideWrite.includes("zonesHidden"), false);
  assert.equal(afterHideWrite.includes("숨기기"), false);
  const loaded = loadDongDrawnPolygons(store);
  assert.equal(loaded.polygons.length, 1);
  assert.equal(loaded.polygons[0].name, "매탄 구역");
  assert.equal(loaded.polygons[0].color, "#1D4ED8");
  assert.deepEqual(loaded.polygons[0].ring, ring);

  const timelineBefore = storage.get(DRAWN_POLYGONS_KEY);
  assert.equal(saveDrawnPolygons([{ id: "t1", name: "타임라인", ring }], [], store), true);
  const timelineSaved = storage.get(DRAWN_POLYGONS_KEY);
  assert.notEqual(timelineSaved, timelineBefore);
  assert.equal(saveDongDrawnPolygons(loaded.polygons, [], store), true);
  assert.equal(storage.get(DRAWN_POLYGONS_KEY), timelineSaved);
  assert.equal(loadDrawnPolygons(store).polygons[0].name, "타임라인");
});

test("dong map keeps every control inside a closed hamburger menu", async () => {
  const html = await readFile(path.join(root, "dong.html"), "utf8");
  const js = await readFile(path.join(root, "js/dong.js"), "utf8");
  const css = await readFile(path.join(root, "css/dong.css"), "utf8");
  const index = await readFile(path.join(root, "index.html"), "utf8");

  assert.match(html, /id="menu-btn"/);
  assert.match(html, /aria-controls="menu-panel"/);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /aria-label="메뉴 열기"/);
  assert.match(html, /id="menu-panel" class="menu-panel" hidden/);
  assert.doesNotMatch(html, /id="menu-close"/);
  assert.doesNotMatch(html, /class="menu-close"/);
  assert.doesNotMatch(html, />닫기</);
  assert.match(html, /id="fit-btn"/);
  assert.match(html, />전체</);
  assert.match(html, /id="legend"/);
  assert.match(html, /id="legend-list"/);
  assert.match(html, /id="draw-stop"/);
  assert.match(html, />그리기 종료</);
  assert.match(html, /id="install-btn"/);
  assert.match(html, />홈 화면에 추가</);
  assert.match(html, /id="memo-menu-btn"/);
  assert.match(html, /id="memo-toggle"/);
  assert.match(html, />메모</);
  assert.match(html, /<details class="usage">/);
  assert.match(html, />사용법</);
  assert.match(html, /메뉴에서 그리기를 누른 뒤 지도를 눌러 꼭짓점을 찍습니다/);
  assert.match(html, /다 그린 구역을 지도에서 누르면 이름 입력, 6가지 색 변경, 지우기, 내보내기/);
  assert.match(html, /이름 라벨을 끌어 옮기거나/);
  assert.match(html, /이름 위치<\/strong>를 누르고 지도를 한 번 누르면/);
  assert.match(html, /숨기기\/보이기로 그린 구역을 잠시 가릴 수 있고, − \/ \+ 버튼으로 행정동 색 진하기를 5%씩 조절합니다/);
  assert.doesNotMatch(html, /투명도 슬라이더/);
  assert.match(html, /링크 복사<\/strong>로 폰에서 바로 열 수 있습니다/);
  assert.match(html, /내보내기<\/strong>한 JSON을 다른 기기에서 <strong>가져오기<\/strong>/);
  assert.match(html, /그린 구역과 투명도는 본인 기기\(브라우저\)에 저장됩니다/);
  assert.doesNotMatch(html, /id="legend-btn"/);
  assert.doesNotMatch(html, /class="topbar"/);
  assert.doesNotMatch(html, /TIMELINE_PASSWORD|password|비밀번호/);
  assert.match(js, /bindMenuUi/);
  assert.match(js, /setMenuOpen/);
  assert.match(js, /btn\.addEventListener\("click", \(\) => setMenuOpen\(!menuOpen\)\)/);
  assert.match(js, /aria-label", menuOpen \? "메뉴 닫기" : "메뉴 열기"/);
  assert.doesNotMatch(js, /menu-close/);
  assert.match(js, /if \(next\) setMenuOpen\(false\)/);
  assert.match(js, /if \(menuOpen\) setMenuOpen\(false\)/);
  assert.match(js, /naver\.maps \|\| !naver\.maps\.Polygon/);
  assert.match(css, /\.menu-btn/);
  assert.match(css, /\.menu-btn\[aria-expanded="true"\] \.menu-btn-bar:nth-child\(1\)/);
  assert.match(css, /\.menu-panel/);
  assert.match(css, /\.menu-head/);
  assert.doesNotMatch(css, /\.menu-close/);
  assert.match(css, /\.usage/);
  assert.match(css, /width: min\(300px, 50vw\)/);
  assert.match(css, /width: 50vw/);
  assert.doesNotMatch(css, /#legend-btn/);
  assert.doesNotMatch(index, /menu-panel|dong-hamburger/);
});

test("named dong zones can move the label and keep that position after reload", async () => {
  const html = await readFile(path.join(root, "dong.html"), "utf8");
  const js = await readFile(path.join(root, "js/dong.js"), "utf8");
  const css = await readFile(path.join(root, "css/dong.css"), "utf8");
  const timeline = await readFile(path.join(root, "js/timeline.js"), "utf8");
  const index = await readFile(path.join(root, "index.html"), "utf8");

  assert.match(html, /id="draw-label-pos"/);
  assert.match(html, />이름 위치</);
  assert.match(html, /aria-pressed="false">이름 위치/);
  assert.match(js, /draggable: movable/);
  assert.match(js, /placingLabel/);
  assert.match(js, /moveSelectedLabel/);
  assert.match(js, /zoneLabelPoint/);
  assert.match(js, /labelPos/);
  assert.match(js, /hidden \? \[\] : draw\.polygons/);
  assert.match(css, /\.zone-label\.is-movable/);
  assert.match(css, /#draw-label-pos/);
  assert.match(css, /body\.is-placing-label #map/);
  assert.doesNotMatch(html, /TIMELINE_PASSWORD|password|비밀번호/);
  assert.doesNotMatch(timeline, /labelPos|dong-drawn-polygons/);
  assert.doesNotMatch(index, /draw-label-pos|labelPos/);

  assert.deepEqual(normalizeLabelPos([37.261, 127.046]), [37.261, 127.046]);
  assert.deepEqual(normalizeLabelPos({ lat: 37.261, lon: 127.046 }), [37.261, 127.046]);
  assert.equal(normalizeLabelPos(null), null);
  assert.equal(normalizeLabelPos(["nope", 127]), null);
  assert.equal(normalizeLabelPos([120, 127]), null);

  const cRing = [
    [37.268, 127.042],
    [37.268, 127.052],
    [37.270, 127.052],
    [37.270, 127.045],
    [37.276, 127.045],
    [37.276, 127.052],
    [37.278, 127.052],
    [37.278, 127.042],
  ];
  const centroid = drawnRingCentroid(cRing);
  const inside = [37.273, 127.0435];
  const ringPts = cRing.map(([lat, lon]) => ({ lat, lon }));
  assert.ok(centroid);
  assert.equal(pointInRing(centroid.lat, centroid.lon, ringPts), false);
  assert.equal(pointInRing(inside[0], inside[1], ringPts), true);

  const legacy = JSON.stringify({
    v: 1,
    polygons: [{ id: "c-old", name: "노원신(야)", ring: cRing }],
    draft: [],
  });
  const parsedLegacy = parseDongDrawnPolygons(legacy);
  assert.equal(parsedLegacy.polygons.length, 1);
  assert.equal(parsedLegacy.polygons[0].name, "노원신(야)");
  assert.equal(parsedLegacy.polygons[0].labelPos, undefined);
  assert.deepEqual(zoneLabelPoint(parsedLegacy.polygons[0]), {
    lat: centroid.lat,
    lon: centroid.lon,
  });

  const moved = {
    ...parsedLegacy.polygons[0],
    labelPos: inside,
  };
  assert.deepEqual(zoneLabelPoint(moved), { lat: inside[0], lon: inside[1] });
  assert.equal(canMoveZoneLabel(moved, "c-old", false, false), true);
  assert.equal(canMoveZoneLabel(moved, "c-old", true, false), false);
  assert.equal(canMoveZoneLabel(moved, "c-old", false, true), false);
  assert.equal(canMoveZoneLabel({ ...moved, name: "" }, "c-old", false, false), false);
  assert.equal(canMoveZoneLabel(moved, "other", false, false), false);

  const exported = serializeDongDrawnPolygons([
    moved,
    { ...parsedLegacy.polygons[0], id: "c-plain" },
  ]);
  assert.match(exported, /"labelPos": \[\s*37\.273,\s*127\.0435\s*\]/);
  const parsedExport = parseDongDrawnPolygons(exported);
  assert.deepEqual(parsedExport.polygons[0].labelPos, inside);
  assert.equal(parsedExport.polygons[1].labelPos, undefined);
  assert.deepEqual(zoneLabelPoint(parsedExport.polygons[1]), {
    lat: centroid.lat,
    lon: centroid.lon,
  });

  const storage = new Map();
  const store = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  };
  store.setItem(DONG_DRAWN_POLYGONS_KEY, legacy);
  const loadedLegacy = loadDongDrawnPolygons(store);
  assert.equal(loadedLegacy.polygons[0].labelPos, undefined);
  assert.equal(storage.get(DONG_DRAWN_POLYGONS_KEY), legacy);

  assert.equal(saveDongDrawnPolygons([moved], [], store), true);
  const saved = storage.get(DONG_DRAWN_POLYGONS_KEY);
  assert.match(saved, /"labelPos"/);
  const reloaded = loadDongDrawnPolygons(store);
  assert.deepEqual(reloaded.polygons[0].labelPos, inside);
  assert.deepEqual(zoneLabelPoint(reloaded.polygons[0]), { lat: inside[0], lon: inside[1] });

  const invalid = parseDongDrawnPolygons(JSON.stringify({
    v: 1,
    polygons: [{ id: "bad", name: "깨진위치", ring: cRing, labelPos: ["x", 1] }],
    draft: [],
  }));
  assert.equal(invalid.polygons[0].labelPos, undefined);
  assert.deepEqual(zoneLabelPoint(invalid.polygons[0]), { lat: centroid.lat, lon: centroid.lon });

  const timelineBefore = storage.get(DRAWN_POLYGONS_KEY);
  assert.equal(saveDrawnPolygons([{ id: "t1", name: "타임라인", ring: cRing }], [], store), true);
  const timelineSaved = storage.get(DRAWN_POLYGONS_KEY);
  assert.notEqual(timelineSaved, timelineBefore);
  assert.equal(saveDongDrawnPolygons(reloaded.polygons, [], store), true);
  assert.equal(storage.get(DRAWN_POLYGONS_KEY), timelineSaved);
  assert.equal(loadDrawnPolygons(store).polygons[0].name, "타임라인");
  assert.equal(loadDrawnPolygons(store).polygons[0].labelPos, undefined);
});

test("dong zones can be copied as a compressed share link and imported from JSON", async () => {
  const html = await readFile(path.join(root, "dong.html"), "utf8");
  const js = await readFile(path.join(root, "js/dong.js"), "utf8");
  const css = await readFile(path.join(root, "css/dong.css"), "utf8");
  const timeline = await readFile(path.join(root, "js/timeline.js"), "utf8");
  const index = await readFile(path.join(root, "index.html"), "utf8");

  assert.match(html, /id="draw-share-fab"/);
  assert.match(html, /id="draw-share"/);
  assert.match(html, />링크 복사</);
  assert.match(html, /id="draw-import-fab"/);
  assert.match(html, />가져오기</);
  assert.match(html, /id="draw-import-file"/);
  assert.match(html, /id="share-banner"/);
  assert.match(html, /공유된 구역 보는 중/);
  assert.match(html, /id="share-save"/);
  assert.match(html, />이 기기에 저장</);
  assert.match(html, /id="share-restore"/);
  assert.match(html, />내 구역 보기</);
  assert.match(html, /id="share-banner" class="share-banner" hidden/);
  assert.match(js, /CompressionStream\("deflate-raw"\)/);
  assert.match(js, /DecompressionStream\("deflate-raw"\)/);
  assert.match(js, /encodeDongShareHash/);
  assert.match(js, /decodeDongShareHash/);
  assert.match(js, /copyShareLink/);
  assert.match(js, /importDrawnFile/);
  assert.match(js, /applyIncomingDongShare/);
  assert.match(js, /sharePreview\.active/);
  assert.match(js, /DONG_SHARE_COPY_TOAST/);
  assert.match(js, /execCommand\("copy"\)/);
  assert.match(css, /\.share-banner/);
  assert.match(css, /#draw-share-fab/);
  assert.match(css, /#draw-import-fab/);
  assert.match(css, /#draw-share/);
  assert.doesNotMatch(html, /TIMELINE_PASSWORD|password|비밀번호/);
  assert.doesNotMatch(timeline, /encodeDongShareHash|dong-drawn-polygons|draw-share/);
  assert.doesNotMatch(index, /draw-share|share-banner|가져오기/);
  assert.equal(DONG_SHARE_COPY_TOAST, "링크를 복사했어요. 폴드5에서 열면 그린 구역이 그대로 보여요.");

  assert.equal(roundDongShareCoord(37.1234567), 37.12346);
  assert.equal(roundDongShareCoord("127.050004"), 127.05);

  const ring = [
    [37.25123456, 127.05123456],
    [37.25123456, 127.06123456],
    [37.26123456, 127.05623456],
  ];
  const polygons = [
    {
      id: "z-share",
      name: "매탄 구역",
      color: "#1D4ED8",
      ring,
      labelPos: [37.25555555, 127.05555555],
    },
    {
      id: "z-plain",
      name: "원천",
      color: "#9F1239",
      ring: [
        [37.27, 127.04],
        [37.27, 127.05],
        [37.28, 127.045],
      ],
    },
  ];
  const compact = compactDongSharePayload(polygons);
  assert.equal(compact.v, 1);
  assert.equal(compact.z.length, 2);
  assert.equal(compact.z[0][0], "매탄 구역");
  assert.equal(compact.z[0][1], 1);
  assert.deepEqual(compact.z[0][2][0], [37.25123, 127.05123]);
  assert.deepEqual(compact.z[0][3], [37.25556, 127.05556]);
  assert.equal(compact.z[1][3], undefined);
  assert.doesNotMatch(serializeDongSharePayload(polygons), /z-share|labelPos/);

  const compressed = await encodeDongShareHash(polygons);
  const raw = await encodeDongShareHash(polygons, { compress: false });
  assert.match(compressed, /^z=d\./);
  assert.match(raw, /^z=r\./);
  assert.ok(compressed.length < raw.length);
  assert.equal(readDongShareHash(`#${compressed}`), compressed.slice(2));

  const decoded = await decodeDongShareHash(`#${compressed}`);
  assert.equal(decoded.length, 2);
  assert.equal(decoded[0].name, "매탄 구역");
  assert.equal(decoded[0].color, "#1D4ED8");
  assert.deepEqual(decoded[0].ring[0], [37.25123, 127.05123]);
  assert.deepEqual(decoded[0].labelPos, [37.25556, 127.05556]);
  assert.equal(decoded[1].name, "원천");
  assert.equal(decoded[1].color, "#9F1239");
  assert.equal(decoded[1].labelPos, undefined);
  assert.equal(dongSharePolygonsEqual(polygons, decoded), true);

  const decodedRaw = await decodeDongShareHash(raw);
  assert.equal(decodedRaw[0].name, "매탄 구역");
  assert.deepEqual(decodedRaw[0].labelPos, [37.25556, 127.05556]);
  assert.deepEqual(await decodeDongShareHash("#z=broken"), []);
  assert.deepEqual(await decodeDongShareHash(""), []);

  const shareUrl = buildDongShareUrl(
    "https://tarsumae.github.io/delivery-timeline/dong.html#old",
    compressed
  );
  assert.equal(shareUrl, `https://tarsumae.github.io/delivery-timeline/dong.html#${compressed}`);

  const emptyPlan = dongShareOpenPlan([], decoded);
  assert.equal(emptyPlan.mode, "shared-saved");
  assert.equal(emptyPlan.save, true);
  assert.equal(emptyPlan.banner, false);

  const samePlan = dongShareOpenPlan(polygons, decoded);
  assert.equal(samePlan.mode, "shared-same");
  assert.equal(samePlan.banner, false);

  const conflictPlan = dongShareOpenPlan(
    [{ id: "local", name: "내 구역", color: "#0F766E", ring }],
    decoded
  );
  assert.equal(conflictPlan.mode, "shared-preview");
  assert.equal(conflictPlan.save, false);
  assert.equal(conflictPlan.banner, true);

  const exported = serializeDongDrawnPolygons(polygons);
  const imported = parseDongDrawnPolygons(exported).polygons;
  assert.equal(imported.length, 2);
  assert.equal(imported[0].name, "매탄 구역");
  assert.equal(imported[0].color, "#1D4ED8");
  assert.deepEqual(imported[0].labelPos, [37.25555555, 127.05555555]);
  assert.equal(polygonsFromDongSharePayload(JSON.parse(exported)).length, 2);

  const storage = new Map();
  const store = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  };
  assert.equal(saveDongDrawnPolygons(decoded, [], store), true);
  const loaded = loadDongDrawnPolygons(store);
  assert.equal(loaded.polygons[0].name, "매탄 구역");
  assert.equal(loaded.polygons[0].color, "#1D4ED8");
  assert.deepEqual(loaded.polygons[0].labelPos, [37.25556, 127.05556]);
  assert.equal(saveDrawnPolygons([{ id: "t1", name: "타임라인", ring }], [], store), true);
  const timelineSaved = storage.get(DRAWN_POLYGONS_KEY);
  assert.equal(saveDongDrawnPolygons(imported, [], store), true);
  assert.equal(storage.get(DRAWN_POLYGONS_KEY), timelineSaved);
});

test("dong map can search a jibun or road address and show the road name", async () => {
  const html = await readFile(path.join(root, "dong.html"), "utf8");
  const js = await readFile(path.join(root, "js/dong.js"), "utf8");
  const css = await readFile(path.join(root, "css/dong.css"), "utf8");
  const readme = await readFile(path.join(root, "README.md"), "utf8");
  const timeline = await readFile(path.join(root, "js/timeline.js"), "utf8");
  const index = await readFile(path.join(root, "index.html"), "utf8");

  assert.match(html, /id="addr-search"/);
  assert.match(html, /id="addr-query"/);
  assert.match(html, /placeholder="지번·도로명 주소 검색"/);
  assert.match(html, /id="addr-clear"/);
  assert.match(html, /aria-label="입력 지우기"/);
  assert.match(html, /id="addr-mic"/);
  assert.match(html, /id="addr-submit"/);
  assert.match(html, />검색</);
  assert.match(html, /id="search-result"/);
  assert.match(html, /id="search-road"/);
  assert.match(html, /id="search-jibun"/);
  assert.match(html, /id="search-dong-badge"/);
  assert.match(html, /id="search-zone-badge"/);
  assert.match(html, /id="search-result-close"/);
  assert.match(html, /id="search-copy-road"/);
  assert.match(html, />주소 복사</);
  assert.match(html, /id="search-copy-jibun"/);
  assert.match(html, />지번 복사</);
  assert.match(html, /id="search-to-memo"/);
  assert.match(html, />메모에 넣기</);
  assert.match(html, />복사됨</);
  assert.match(js, /copySearchAddress/);
  assert.match(js, /copyTextToClipboard/);
  assert.match(js, /execCommand\("copy"\)/);
  assert.match(readme, /주소 복사/);
  assert.match(readme, /복사됨/);
  assert.match(html, /주소를 듣고 있어요/);
  assert.match(html, /지번이나 도로명 주소를 입력하거나 마이크로 말하면/);
  assert.match(html, /도로명 주소를 크게 보여 줍니다/);
  assert.match(js, /submodules=geocoder/);
  assert.match(js, /naver\.maps\.Service\.geocode/);
  assert.match(js, /SpeechRecognition/);
  assert.match(js, /webkitSpeechRecognition/);
  assert.match(js, /ko-KR/);
  assert.match(js, /ADDRESS_SEARCH_ZOOM = 17/);
  assert.match(js, /normalizeSpokenAddress/);
  assert.match(js, /buildAddressSearchQueries/);
  assert.match(js, /pickBestGeocodeAddress/);
  assert.match(js, /pointInRing/);
  assert.match(js, /배송권역 밖/);
  assert.match(js, /다시/);
  assert.match(css, /\.addr-search/);
  assert.match(css, /\.search-result/);
  assert.match(css, /\.search-road/);
  assert.match(css, /\.search-jibun/);
  assert.match(css, /--search-road-size:\s*clamp\(20px, 5\.6vw, 28px\)/);
  assert.match(css, /font-size:\s*calc\(var\(--search-road-size\) \* 3 \/ 4\)/);
  assert.match(css, /\.search-jibun \{[^}]*font-weight:\s*700/);
  assert.match(css, /\.search-jibun \{[^}]*color:\s*var\(--muted\)/);
  assert.doesNotMatch(css, /font-size:\s*calc\(var\(--search-road-size\) \* 2 \/ 3\)/);
  assert.match(css, /--search-road-size:\s*20px/);
  assert.match(css, /\.search-pin/);
  assert.match(css, /left: calc\(60px \+ env\(safe-area-inset-left\)\)/);
  assert.match(readme, /submodules=geocoder/);
  assert.match(readme, /매탄1동 123 다시 4/);
  assert.doesNotMatch(html, /TIMELINE_PASSWORD|password|비밀번호/);
  assert.doesNotMatch(js, /주간|야간/);
  assert.doesNotMatch(timeline, /addr-search|submodules=geocoder|normalizeSpokenAddress/);
  assert.doesNotMatch(index, /addr-search|dong-address/);
  assert.equal(ADDRESS_SEARCH_ZOOM, 17);
  assert.equal(ADDRESS_SEARCH_MISS, "주소를 찾지 못했어요. 동 이름과 번지를 함께 입력해 보세요.");

  assert.equal(normalizeSpokenAddress("매탄1동 123 다시 4"), "매탄1동 123-4");
  assert.equal(normalizeSpokenAddress("인계동 1024의 5"), "인계동 1024-5");
  assert.equal(normalizeSpokenAddress("원천동 71 - 1"), "원천동 71-1");
  assert.equal(normalizeSpokenAddress("영통동 957-6"), "영통동 957-6");
  assert.equal(normalizeSpokenAddress("  우만2동  55-1  "), "우만2동 55-1");
  assert.equal(applyDongLegalAliases("매탄1동 123-4"), "매탄동 123-4");
  assert.equal(applyDongLegalAliases("영통3동 10"), "영통동 10");
  assert.equal(applyDongLegalAliases("우만2동 55-1"), "우만동 55-1");
  assert.equal(applyDongLegalAliases("광교1동 1331"), "이의동 1331");
  assert.equal(applyDongLegalAliases("광교2동 12"), "하동 12");
  assert.equal(deliveryGuForQuery("인계동 1024-5"), "팔달구");
  assert.equal(deliveryGuForQuery("우만2동 55-1"), "팔달구");
  assert.equal(deliveryGuForQuery("매탄동 123-4"), "영통구");
  assert.equal(queryHasCityPrefix("경기도 수원시 영통구 매탄동 1"), true);
  assert.equal(queryHasCityPrefix("매탄동 123-4"), false);

  const maetanQueries = buildAddressSearchQueries("매탄1동 123 다시 4");
  assert.equal(maetanQueries[0], "경기도 수원시 영통구 매탄1동 123-4");
  assert.ok(maetanQueries.includes("경기도 수원시 영통구 매탄동 123-4"));
  const ingyeQueries = buildAddressSearchQueries("인계동 1024의 5");
  assert.equal(ingyeQueries[0], "경기도 수원시 팔달구 인계동 1024-5");
  const prefixed = buildAddressSearchQueries("경기도 수원시 영통구 원천동 71-1");
  assert.deepEqual(prefixed, ["경기도 수원시 영통구 원천동 71-1"]);
  assert.deepEqual(buildAddressSearchQueries(""), []);

  assert.equal(
    shortenDisplayAddress("경기도 수원시 영통구 동수원로537번길 40 아주아파트"),
    "영통구 동수원로537번길 40 아주아파트"
  );
  assert.equal(shortJibunAddress("경기도 수원시 영통구 원천동 71-1"), "원천동 71-1");
  assert.equal(shortJibunAddress("경기도 수원시 영통구 원천동 71-1 아주아파트"), "원천동 71-1");
  assert.equal(requestedLotNumber("매탄동 123-4"), "123-4");
  assert.equal(requestedLotNumber("매탄1동 123 다시 4"), "123-4");
  assert.equal(requestedLotNumber("인계동 1024의 5"), "1024-5");
  assert.equal(requestedLotNumber("동수원로537번길 40"), "40");
  assert.equal(addressHasLotNumber({ jibunAddress: "경기도 수원시 영통구 원천동 71-1 아주아파트" }, "71-1"), true);
  assert.equal(addressHasLotNumber({ jibunAddress: "경기도 수원시 영통구 매탄동 121-3" }, "123-4"), false);
  assert.equal(geocodeStatusOk(200), true);
  assert.equal(geocodeStatusOk("OK"), true);
  assert.equal(speechRecognitionSupported({}), false);
  assert.equal(speechRecognitionSupported({ webkitSpeechRecognition: function () {} }), true);

  const geojson = JSON.parse(await readFile(path.join(root, "data/hjd_11.geojson"), "utf8"));
  const districts = districtsFromGeoJSON(geojson);
  const yeongtong2 = districts.find((d) => d.name === "영통2동");
  assert.ok(yeongtong2 && yeongtong2.labelAt);
  const inside = districtContainingPoint(yeongtong2.labelAt.lat, yeongtong2.labelAt.lon, districts);
  assert.equal(inside && inside.name, "영통2동");
  assert.equal(districtContainingPoint(37.5, 127.0, districts), null);

  const insideItem = {
    roadAddress: "경기도 수원시 영통구 청명로 1",
    jibunAddress: "경기도 수원시 영통구 영통동 1",
    x: String(yeongtong2.labelAt.lon),
    y: String(yeongtong2.labelAt.lat),
  };
  const outsideItem = {
    roadAddress: "서울특별시 중구 세종대로 1",
    jibunAddress: "서울특별시 중구 태평로1가 1",
    x: "126.9780",
    y: "37.5665",
  };
  const picked = pickBestGeocodeAddress([outsideItem, insideItem], districts, "영통동 1");
  assert.equal(picked.inside, true);
  assert.equal(picked.item.jibunAddress, insideItem.jibunAddress);
  assert.equal(
    pickBestGeocodeAddress(
      [{ jibunAddress: "경기도 수원시 영통구 매탄동 121-3", roadAddress: "경기도 수원시 영통구 매여울로10번길 14-15", x: "127.0476", y: "37.2714" }],
      districts,
      "매탄동 123-4"
    ),
    null
  );

  const view = searchResultView(picked, []);
  assert.equal(view.ok, true);
  assert.equal(view.road, "영통구 청명로 1");
  assert.equal(view.jibun, "지번) 영통동 1");
  assert.equal(view.dongLabel, "영통2동");
  assert.equal(view.zoneName, "");

  const zoneRing = [
    [yeongtong2.labelAt.lat - 0.002, yeongtong2.labelAt.lon - 0.002],
    [yeongtong2.labelAt.lat - 0.002, yeongtong2.labelAt.lon + 0.002],
    [yeongtong2.labelAt.lat + 0.002, yeongtong2.labelAt.lon + 0.002],
    [yeongtong2.labelAt.lat + 0.002, yeongtong2.labelAt.lon - 0.002],
  ];
  const zoneView = searchResultView(picked, [{ id: "z1", name: "노원신(야)", ring: zoneRing }]);
  assert.equal(zoneView.zoneName, "노원신(야)");

  const outsidePicked = pickBestGeocodeAddress([outsideItem], districts, "서울 중구");
  const outsideView = searchResultView(outsidePicked, []);
  assert.equal(outsideView.dongLabel, "배송권역 밖");
  assert.equal(searchResultView(null, []).miss, ADDRESS_SEARCH_MISS);
  assert.equal(searchCopyText(view, "road"), "경기도 수원시 영통구 청명로 1");
  assert.equal(searchCopyText(view, "jibun"), "경기도 수원시 영통구 영통동 1");
  assert.equal(searchCopyText(null, "road"), "");
});

test("voice address search plays one distinct result tone and stays silent for typing", async () => {
  const html = await readFile(path.join(root, "dong.html"), "utf8");
  const js = await readFile(path.join(root, "js/dong.js"), "utf8");
  const readme = await readFile(path.join(root, "README.md"), "utf8");
  const timeline = await readFile(path.join(root, "js/timeline.js"), "utf8");
  const index = await readFile(path.join(root, "index.html"), "utf8");

  assert.match(html, /음성 검색 신호음/);
  assert.match(html, /찾았을 때는 올라가는 소리, 못 찾거나 알아듣지 못했을 때는 내려가는 소리/);
  assert.match(html, /키보드로 검색하거나 마이크를 다시 눌러 취소하면 소리가 나지 않습니다/);
  assert.match(js, /unlockVoiceSearchAudio/);
  assert.match(js, /AudioContext \|\| window\.webkitAudioContext/);
  assert.match(js, /playsinline/);
  assert.match(js, /suspendVoiceSearchAudioForMic/);
  assert.match(js, /restoreVoiceSearchAudioAfterMic/);
  assert.match(js, /gain\.gain\.setValueAtTime\(peak, sustainAt\)/);
  assert.match(js, /player\.volume = VOICE_SEARCH_HTML_VOLUME/);
  assert.doesNotMatch(js, /Math\.min\(0\.34/);
  assert.doesNotMatch(js, /player\.volume = 0\.86/);
  assert.match(js, /runAddressSearch\(said, \{ voice: true \}\)/);
  assert.match(js, /runAddressSearch\(input\.value\)/);
  assert.match(js, /settleVoiceSearchTone\("unrecognized"\)/);
  assert.match(js, /finishVoice\("found"\)/);
  assert.match(js, /finishVoice\("miss"\)/);
  assert.match(js, /finishVoice\("failed"\)/);
  assert.match(js, /voiceCancelled = true/);
  assert.match(readme, /올라가는 짧은 신호음/);
  assert.match(readme, /내려가는 짧은 신호음/);
  assert.doesNotMatch(html, /TIMELINE_PASSWORD|password|비밀번호/);
  assert.doesNotMatch(timeline, /unlockVoiceSearchAudio|voiceSearchToneKind|신호음/);
  assert.doesNotMatch(index, /unlockVoiceSearchAudio|신호음/);

  assert.equal(voiceSearchToneKind("found"), "positive");
  assert.equal(voiceSearchToneKind("miss"), "negative");
  assert.equal(voiceSearchToneKind("failed"), "negative");
  assert.equal(voiceSearchToneKind("unrecognized"), "negative");
  assert.equal(voiceSearchToneKind("cancelled"), "");
  assert.equal(voiceSearchToneKind("keyboard"), "");
  assert.equal(voiceSearchToneKind(""), "");
  assert.equal(speechErrorVoiceOutcome("no-speech", false), "unrecognized");
  assert.equal(speechErrorVoiceOutcome("network", false), "unrecognized");
  assert.equal(speechErrorVoiceOutcome("aborted", false), "cancelled");
  assert.equal(speechErrorVoiceOutcome("no-speech", true), "cancelled");

  const positive = voiceSearchToneNotes("positive");
  const negative = voiceSearchToneNotes("negative");
  assert.equal(positive.length, 2);
  assert.equal(negative.length, 2);
  assert.equal(positive[0].freq, 880);
  assert.equal(positive[1].freq, 1319);
  assert.equal(negative[0].freq, 494);
  assert.equal(negative[1].freq, 330);
  assert.equal(positive[0].durationMs, 90);
  assert.equal(positive[1].durationMs, 140);
  assert.equal(negative[0].durationMs, 120);
  assert.equal(negative[1].durationMs, 180);
  assert.ok(positive[1].freq > positive[0].freq);
  assert.ok(negative[1].freq < negative[0].freq);
  assert.ok(positive[0].freq > negative[0].freq);
  assert.ok(positive.every((note) => note.gain >= 0.86));
  assert.ok(negative.every((note) => note.gain >= 0.88));
  assert.equal(voiceSearchTonePeak(0.88), 0.88);
  assert.equal(voiceSearchTonePeak(1.4), VOICE_SEARCH_TONE_MAX_PEAK);
  assert.equal(VOICE_SEARCH_HTML_VOLUME, 1);
  assert.equal(voiceSearchToneDelayMs("Mozilla/5.0 (Linux; Android 14)"), VOICE_SEARCH_ANDROID_TONE_DELAY_MS);
  assert.equal(voiceSearchToneDelayMs("Mozilla/5.0"), VOICE_SEARCH_TONE_DELAY_MS);
  assert.ok(VOICE_SEARCH_ANDROID_TONE_DELAY_MS > VOICE_SEARCH_TONE_DELAY_MS);
  assert.deepEqual(positive, VOICE_SEARCH_POSITIVE_TONES);
  assert.deepEqual(negative, VOICE_SEARCH_NEGATIVE_TONES);
  assert.deepEqual(voiceSearchToneNotes("cancelled"), []);

  const upWav = encodeVoiceSearchToneWav("positive");
  const downWav = encodeVoiceSearchToneWav("negative");
  const silentWav = encodeSilentWav();
  const header = (bytes) => String.fromCharCode(...bytes.slice(0, 4));
  assert.equal(header(upWav), "RIFF");
  assert.equal(header(downWav), "RIFF");
  assert.equal(header(silentWav), "RIFF");
  assert.ok(upWav.length > 44);
  assert.ok(downWav.length > upWav.length);
  assert.equal(encodeVoiceSearchToneWav("cancelled").length, 0);

  const stats = (bytes) => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let peak = 0;
    let sumSq = 0;
    let count = 0;
    let clipped = 0;
    for (let offset = 44; offset + 1 < bytes.length; offset += 2) {
      const sample = view.getInt16(offset, true);
      const abs = Math.abs(sample);
      peak = Math.max(peak, abs);
      sumSq += sample * sample;
      count += 1;
      if (abs >= 32767) clipped += 1;
    }
    return { peak, rms: Math.sqrt(sumSq / Math.max(1, count)), clipped };
  };
  const upStats = stats(upWav);
  const downStats = stats(downWav);
  assert.ok(upStats.peak > 26000);
  assert.ok(downStats.peak > 27000);
  assert.ok(upStats.peak < 31000);
  assert.ok(downStats.peak < 31000);
  assert.ok(upStats.rms > 12000);
  assert.ok(downStats.rms > 13000);
  assert.equal(upStats.clipped, 0);
  assert.equal(downStats.clipped, 0);
  assert.equal(stats(silentWav).peak, 0);
});
