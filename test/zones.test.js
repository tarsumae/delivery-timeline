import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ZONE_DAY_1,
  inDayZone1,
  mapStopsForZone,
  pointInPolygon,
  roadKey,
} from "../js/timeline.js";

test("roadKey drops the district prefix and building number", () => {
  assert.equal(roadKey("영통구 월드컵로97번길 65"), "월드컵로97번길");
  assert.equal(roadKey("영통구 동수원로 542-13"), "동수원로");
  assert.equal(roadKey("영통구 중부대로 335"), "중부대로");
});

test("주간 1구역 contains interior landmarks and excludes the outside ones", () => {
  const inside = {
    복지센터: [37.273479, 127.053289],
    원천119: [37.273159, 127.054223],
    삼부자갈비: [37.273604, 127.052603],
    성당: [37.274174, 127.053555],
    동물놀이공원: [37.274443, 127.052793],
  };
  const outside = {
    지도박물관: [37.275603, 127.055108],
    정보과학고: [37.276252, 127.04965],
    월드컵로125: [37.275634, 127.050543],
    중부대로남쪽: [37.272085, 127.055024],
    광교초교쪽: [37.275696, 127.057928],
  };
  for (const [name, [lat, lon]] of Object.entries(inside)) {
    assert.equal(pointInPolygon(lat, lon, ZONE_DAY_1), true, name);
  }
  for (const [name, [lat, lon]] of Object.entries(outside)) {
    assert.equal(pointInPolygon(lat, lon, ZONE_DAY_1), false, name);
  }
});

test("only 주간 stops inside the zone collapse to one circle per road", () => {
  const dayInside = [
    { id: "a", kind: "주간", lat: 37.273604, lon: 127.052603, road: "영통구 중부대로 335", jibun: "영통구 원천동 96-1", t: "19:10" },
    { id: "b", kind: "주간", lat: 37.273604, lon: 127.052603, road: "영통구 중부대로 335", jibun: "영통구 원천동 96-1", t: "19:40" },
    { id: "c", kind: "주간", lat: 37.2735, lon: 127.0532, road: "영통구 중부대로 339", jibun: "영통구 원천동 610", t: "20:00" },
    { id: "d", kind: "주간", lat: 37.274145, lon: 127.052007, road: "영통구 동수원로 542-43", jibun: "영통구 원천동 614", t: "20:10" },
  ];
  const nightInside = {
    id: "n1", kind: "야간", lat: 37.273604, lon: 127.052603, road: "영통구 중부대로 335", jibun: "영통구 원천동 96-1", t: "03:10",
  };
  const dayOutside = {
    id: "o1", kind: "주간", lat: 37.276252, lon: 127.04965, road: "영통구 동수원로551번길 16", jibun: "영통구 원천동 1", t: "21:00",
  };
  assert.equal(inDayZone1(dayInside[0]), true);
  assert.equal(inDayZone1(nightInside), false);
  assert.equal(inDayZone1(dayOutside), false);

  const mapped = mapStopsForZone([...dayInside, nightInside, dayOutside]);
  const reps = mapped.filter((stop) => stop.representative);
  const rest = mapped.filter((stop) => !stop.representative);
  assert.equal(reps.length, 2);
  const jungbu = reps.find((stop) => stop.roadKey === "중부대로");
  assert.equal(jungbu.representedCount, 3);
  assert.equal(jungbu.road, "영통구 중부대로 335");
  assert.equal(reps.find((stop) => stop.roadKey === "동수원로").representedCount, 1);
  assert.deepEqual(rest.map((stop) => stop.id).sort(), ["n1", "o1"]);
});
