import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DRAWN_POLYGONS_KEY,
  closeRing,
  findDrawnPolygonAt,
  formatAreaM2,
  loadDrawnPolygons,
  normalizeDrawnPolygon,
  openRing,
  parseDrawnPolygons,
  polygonAreaM2,
  ringCentroid,
  saveDrawnPolygons,
  serializeDrawnPolygons,
} from "../js/timeline.js";

test("a 100m square near Suwon is about 10,000㎡", () => {
  const lat = 37.27;
  const lon = 127.05;
  const dlat = 100 / 111132.954;
  const dlon = 100 / (111132.954 * Math.cos((lat * Math.PI) / 180));
  const ring = [
    [lat, lon],
    [lat, lon + dlon],
    [lat + dlat, lon + dlon],
    [lat + dlat, lon],
  ];
  const area = polygonAreaM2(ring);
  assert.ok(Math.abs(area - 10000) < 30, `area was ${area}`);
  assert.equal(polygonAreaM2(ring.slice(0, 2)), 0);
});

test("formatAreaM2 matches a compact 총면적 style", () => {
  assert.equal(formatAreaM2(0), "0㎡");
  assert.equal(formatAreaM2(64894.5), "64,895㎡");
  assert.equal(formatAreaM2(12.34), "12.3㎡");
});

test("drawn polygon JSON round-trips without addresses or secrets", () => {
  const ring = [
    [37.2737, 127.0494],
    [37.27325, 127.05081],
    [37.27442, 127.05574],
    [37.27545, 127.0507],
  ];
  const raw = serializeDrawnPolygons([{ id: "z1", name: "주간 1구역", ring }]);
  assert.match(raw, /주간 1구역/);
  assert.doesNotMatch(raw, /영통구|password|TIMELINE|door|집|address|도로명/i);
  const parsed = parseDrawnPolygons(raw);
  assert.equal(parsed.polygons.length, 1);
  assert.equal(parsed.polygons[0].name, "주간 1구역");
  assert.equal(parsed.polygons[0].ring.length, 4);
  assert.deepEqual(openRing(closeRing(ring)), parsed.polygons[0].ring);

  const storage = new Map();
  const store = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  };
  assert.equal(saveDrawnPolygons(parsed.polygons, [], store), true);
  assert.ok(storage.has(DRAWN_POLYGONS_KEY));
  const loaded = loadDrawnPolygons(store);
  assert.equal(loaded.polygons[0].name, "주간 1구역");
  assert.equal(normalizeDrawnPolygon({ ring: ring.slice(0, 2) }), null);
});

test("a point inside a drawn ring can be selected", () => {
  const poly = normalizeDrawnPolygon({
    id: "a",
    name: "테스트",
    ring: [
      [37.27, 127.04],
      [37.27, 127.06],
      [37.28, 127.06],
      [37.28, 127.04],
    ],
  });
  assert.equal(findDrawnPolygonAt(37.275, 127.05, [poly]).id, "a");
  assert.equal(findDrawnPolygonAt(37.29, 127.05, [poly]), null);
  const c = ringCentroid(poly.ring);
  assert.ok(Math.abs(c.lat - 37.275) < 1e-6);
  assert.ok(Math.abs(c.lon - 127.05) < 1e-6);
});
