import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ZONE_DAY_1,
  ZONE_DAY_1_ID,
  COMPLEXES,
  inDayZone1,
  inZone1,
  infoModel,
  locateZone,
  mapStopsForZone,
  matchComplex,
  pickMainRoadRepresentative,
  pointInPolygon,
  roadKey,
} from "../js/timeline.js";

test("roadKey drops the district prefix and building number", () => {
  assert.equal(roadKey("영통구 월드컵로97번길 65"), "월드컵로97번길");
  assert.equal(roadKey("영통구 동수원로 542-13"), "동수원로");
  assert.equal(roadKey("영통구 중부대로 335"), "중부대로");
  assert.notEqual(roadKey("영통구 월드컵로97번길 65"), "월드컵로");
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

test("주간 1구역은 주 도로 세 곳(중부대로·동수원로·월드컵로)만 남긴다", () => {
  const dayInside = [
    { id: "a", kind: "주간", lat: 37.273604, lon: 127.052603, road: "영통구 중부대로 335", jibun: "영통구 원천동 96-1", t: "19:10" },
    { id: "b", kind: "주간", lat: 37.273604, lon: 127.052603, road: "영통구 중부대로 335", jibun: "영통구 원천동 96-1", t: "19:40" },
    { id: "c", kind: "주간", lat: 37.2735, lon: 127.0532, road: "영통구 중부대로 339", jibun: "영통구 원천동 610", t: "20:00" },
    { id: "d", kind: "주간", lat: 37.274145, lon: 127.052007, road: "영통구 동수원로 542-43", jibun: "영통구 원천동 614", t: "20:10" },
    { id: "e", kind: "주간", lat: 37.2742, lon: 127.0519, road: "영통구 동수원로 542-13", jibun: "영통구 원천동 615", t: "20:20" },
    { id: "f", kind: "주간", lat: 37.2742, lon: 127.0519, road: "영통구 동수원로 542-13", jibun: "영통구 원천동 615", t: "20:30" },
    { id: "g", kind: "주간", lat: 37.2742, lon: 127.0519, road: "영통구 동수원로 542-13", jibun: "영통구 원천동 615", t: "21:00" },
    { id: "h", kind: "야간", lat: 37.273604, lon: 127.052603, road: "영통구 중부대로 335", jibun: "영통구 원천동 96-1", t: "03:10" },
    { id: "i", kind: "주간", lat: 37.274821, lon: 127.050956, road: "영통구 월드컵로97번길 65", jibun: "영통구 원천동 623", t: "21:10" },
  ];
  const dayOutside = {
    id: "o1", kind: "주간", lat: 37.276252, lon: 127.04965, road: "영통구 동수원로551번길 16", jibun: "영통구 원천동 1", t: "21:00",
  };

  assert.equal(inZone1(dayInside[0]), true);
  assert.equal(inZone1(dayInside[7]), true);
  assert.equal(inDayZone1(dayInside[7]), false);
  assert.equal(locateZone(dayInside[0]).id, ZONE_DAY_1_ID);
  assert.equal(locateZone(dayInside[7]).id, ZONE_DAY_1_ID);
  assert.notEqual(locateZone(dayOutside).id, ZONE_DAY_1_ID);

  const mapped = mapStopsForZone([...dayInside, dayOutside]);
  const zone1 = mapped.filter((stop) => stop.zoneId === ZONE_DAY_1_ID && !stop.complex);
  assert.equal(zone1.length, 3);
  const keys = zone1.map((stop) => stop.roadKey).sort();
  assert.deepEqual(keys, ["동수원로", "월드컵로", "중부대로"]);

  const jungbu = zone1.find((stop) => stop.roadKey === "중부대로");
  assert.equal(jungbu.onMainRoad, true);
  assert.equal(jungbu.road, "영통구 중부대로 335");
  assert.equal(jungbu.representedCount, 4);

  const dong = zone1.find((stop) => stop.roadKey === "동수원로");
  assert.equal(dong.onMainRoad, true);
  assert.equal(dong.road, "영통구 동수원로 542-13");
  assert.equal(dong.representedCount, 4);

  const world = zone1.find((stop) => stop.roadKey === "월드컵로");
  assert.equal(world.onMainRoad, false);
  assert.equal(world.road, "영통구 월드컵로97번길 65");
  assert.equal(roadKey(world.road), "월드컵로97번길");

  assert.equal(mapped.some((stop) => !stop.complex && stop.roadKey === "월드컵로97번길"), false);
});

test("같은 주 도로의 주간·야간 배송은 하나의 대표로 합친다", () => {
  const stops = [
    { id: "d", kind: "주간", lat: 37.273604, lon: 127.052603, road: "영통구 중부대로 335", jibun: "영통구 원천동 96-1", t: "19:10" },
    { id: "n", kind: "야간", lat: 37.273604, lon: 127.052603, road: "영통구 중부대로 335", jibun: "영통구 원천동 96-1", t: "03:10" },
  ];
  const picked = pickMainRoadRepresentative(stops, "중부대로");
  assert.equal(picked.onMainRoad, true);
  assert.equal(picked.representedCount, 2);
  const mapped = mapStopsForZone(stops);
  const roads = mapped.filter((stop) => !stop.complex && stop.zoneId === ZONE_DAY_1_ID);
  assert.equal(roads.filter((stop) => stop.roadKey === "중부대로").length, 1);
});

test("아파트 단지는 지오코딩한 중심에 하나만 찍고, 같은 이름 두 단지는 따로 둔다", () => {
  const hill = COMPLEXES.find((item) => item.id === "현대힐스테이트아파트");
  const hankuk1 = COMPLEXES.find((item) => item.id === "한국아파트-매영로");
  const hankuk2 = COMPLEXES.find((item) => item.id === "한국아파트-동탄원천로1109번길");
  assert.ok(hill && hankuk1 && hankuk2);

  const stops = [
    { id: "h1", kind: "주간", name: "현대힐스테이트아파트", lat: 37.2712, lon: 127.0395, road: "영통구 권광로260번길 36", jibun: "영통구 매탄동 176", t: "19:10" },
    { id: "h2", kind: "주간", name: "현대힐스테이트아파트", lat: 37.2714, lon: 127.0399, road: "영통구 권광로260번길 36", jibun: "영통구 매탄동 176", t: "19:40" },
    { id: "k1", kind: "야간", name: "한국아파트", lat: 37.2674, lon: 127.0515, road: "영통구 매영로 84", jibun: "영통구 매탄동 1217", t: "03:10" },
    { id: "k2", kind: "야간", name: "한국아파트", lat: 37.2675, lon: 127.0516, road: "영통구 매영로 84", jibun: "영통구 매탄동 1217", t: "03:20" },
    { id: "k3", kind: "야간", name: "한국아파트", lat: 37.2695, lon: 127.0567, road: "영통구 동탄원천로1109번길 37", jibun: "영통구 매탄동 1211", t: "04:00" },
    { id: "r1", kind: "주간", name: "", lat: 37.27331, lon: 127.03805, road: "영통구 권광로290번길 34-18", jibun: "영통구 매탄동 164-10", t: "20:00" },
  ];
  assert.equal(matchComplex(stops[0]).id, "현대힐스테이트아파트");
  assert.equal(matchComplex(stops[2]).id, "한국아파트-매영로");
  assert.equal(matchComplex(stops[4]).id, "한국아파트-동탄원천로1109번길");

  const mapped = mapStopsForZone(stops);
  const complexes = mapped.filter((stop) => stop.complex);
  assert.equal(complexes.length, 3);
  const hillMark = complexes.find((stop) => stop.complexId === "현대힐스테이트아파트");
  assert.equal(hillMark.lat, hill.lat);
  assert.equal(hillMark.lon, hill.lon);
  assert.equal(hillMark.representedCount, 2);
  assert.equal(hillMark.complexName, "현대힐스테이트아파트");
  assert.equal(mapped.some((stop) => !stop.complex && stop.roadKey === "권광로290번길"), false);
});

test("표시용 문구에는 영통구와 주간·야간 구분, 시각이 들어가지 않는다", () => {
  const roadStop = {
    kind: "주간",
    road: "영통구 중부대로 335",
    jibun: "영통구 원천동 96-1",
    t: "19:10",
    name: "",
  };
  const roadModel = infoModel(roadStop);
  assert.equal(roadModel.primary, "중부대로 335");
  assert.equal(roadModel.secondary, "원천동 96-1");
  assert.equal(roadModel.primary.includes("영통구"), false);
  assert.equal(roadModel.secondary.includes("영통구"), false);
  assert.equal(roadModel.primary.includes("주간"), false);
  assert.equal(roadModel.secondary.includes("야간"), false);
  assert.equal(roadModel.secondary.includes("19:10"), false);

  const complexStop = {
    kind: "야간",
    complexName: "원천 레이크파크아파트",
    road: "중부대로448번길 28",
    jibun: "영통구 원천동 548",
    t: "03:15",
  };
  const complexModel = infoModel(complexStop);
  assert.equal(complexModel.primary, "원천 레이크파크아파트");
  assert.equal(complexModel.secondary, "중부대로448번길 28");
  assert.equal(complexModel.primary.includes("영통구"), false);
  assert.equal(complexModel.secondary.includes("영통구"), false);
  assert.equal(`${complexModel.primary} ${complexModel.secondary}`.includes("야간"), false);
  assert.equal(`${complexModel.primary} ${complexModel.secondary}`.includes("03:15"), false);
});
