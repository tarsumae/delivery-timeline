import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  DISTRICT_ORDER,
  DONG_DRAWN_POLYGONS_KEY,
  collectBounds,
  districtsFromGeoJSON,
  loadDongDrawnPolygons,
  lonLatToLatLng,
  ringsFromGeometry,
  saveDongDrawnPolygons,
  shortDongName,
} from "../js/dong.js";
import {
  DRAWN_POLYGONS_KEY,
  loadDrawnPolygons,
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
  assert.match(js, /logoControl:\s*true/);
  assert.match(js, /mapDataControl:\s*true/);
  assert.match(js, /setSize/);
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
  assert.match(pages, /js\/timeline\.js/);
  assert.match(pages, /css\/dong\.css/);
  assert.match(pages, /data\/hjd_11\.geojson/);
  assert.doesNotMatch(index, /dong\.html/);
  assert.doesNotMatch(plan, /dong\.html/);
});

test("dong page has the same polygon drawing controls as the timeline map", async () => {
  const html = await readFile(path.join(root, "dong.html"), "utf8");
  const js = await readFile(path.join(root, "js/dong.js"), "utf8");
  const css = await readFile(path.join(root, "css/dong.css"), "utf8");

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
  assert.match(js, /지도를 눌러 꼭짓점을 찍으세요/);
  assert.match(js, /총면적/);
  assert.match(js, /handleMapClick/);
  assert.match(js, /undoDraftVertex/);
  assert.match(js, /finishDraft/);
  assert.match(js, /serializeDrawnPolygons/);
  assert.match(js, /delivery-zones\.json/);
  assert.match(js, /zIndex: draft \? 31/);
  assert.match(css, /\.map-tools/);
  assert.match(css, /\.zone-label/);
  assert.match(css, /bottom: calc\(52px/);
  assert.match(css, /bottom: calc\(56px/);
  assert.match(css, /max-width: 156px/);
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
  assert.equal(loadedDong.draft.length, 1);

  const loadedTimeline = loadDrawnPolygons(store);
  assert.equal(loadedTimeline.polygons.length, 1);
  assert.equal(loadedTimeline.polygons[0].name, "타임라인");
  assert.equal(loadedTimeline.polygons[0].id, "t1");
});

test("hjd_11.geojson has the 11 delivery districts and no Mangpo", async () => {
  const geojson = JSON.parse(await readFile(path.join(root, "data/hjd_11.geojson"), "utf8"));
  const districts = districtsFromGeoJSON(geojson);
  assert.equal(districts.length, 11);
  assert.deepEqual(districts.map((d) => d.name), DISTRICT_ORDER);
  const names = geojson.features.map((f) => f.properties.adm_nm).join(" ");
  assert.doesNotMatch(names, /망포/);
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
  assert.ok(bounds.minLon < 127.03 && bounds.maxLon > 127.08);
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
