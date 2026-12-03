import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ZONE_DAY_1,
  infoModel,
  mapStopsForZone,
  normalize,
  officialDayZones,
  roadKey,
} from "../js/timeline.js";

test("roadKey ignores a trailing building name on a geocoded road", () => {
  assert.equal(roadKey("영통구 월드컵로 85 인터프라자"), "월드컵로");
  assert.equal(roadKey("영통구 월드컵로97번길 65"), "월드컵로97번길");
});

test("normalize keeps official dayZones and drops a broken ring", () => {
  const timeline = normalize({
    days: [{
      date: "2026-11-22",
      shifts: [{
        kind: "주간",
        label: "주간 (저녁)",
        stops: [{ t: "19:00", lat: 37.27, lon: 127.05, road: "중부대로 1", jibun: "원천동 1" }],
      }],
    }],
    dayZones: [
      { name: "주간-테스트", ring: [[37.27, 127.05], [37.27, 127.06], [37.28, 127.06], [37.28, 127.05]], roads: ["중부대로"], refs: [] },
      { name: "bad", ring: [[37.27, 127.05]], roads: [] },
    ],
  });
  const zones = officialDayZones(timeline);
  assert.equal(zones.length, 1);
  assert.equal(zones[0].name, "주간-테스트");
  assert.equal(zones[0].roads[0], "중부대로");
});

test("an official day zone shows one delivery or reference marker per road", () => {
  const ring = [
    [37.2700, 127.0400],
    [37.2700, 127.0410],
    [37.2710, 127.0410],
    [37.2710, 127.0400],
  ];
  const timeline = {
    dayZones: [{
      id: "주간-테스트",
      name: "주간-테스트",
      kind: "주간",
      ring,
      roads: ["테스트로", "옆길"],
      refs: [{ roadKey: "옆길", road: "옆길 3", jibun: "원천동 9", lat: 37.2705, lon: 127.0405 }],
    }],
  };
  const stops = [
    { id: "d1", kind: "주간", lat: 37.2704, lon: 127.0403, road: "영통구 테스트로 10", jibun: "영통구 원천동 2", t: "19:10", name: "" },
    { id: "d2", kind: "주간", lat: 37.2706, lon: 127.0404, road: "영통구 테스트로 12", jibun: "영통구 원천동 3", t: "19:40", name: "" },
    { id: "n1", kind: "야간", lat: 37.2704, lon: 127.0403, road: "영통구 테스트로 10", jibun: "영통구 원천동 2", t: "03:10", name: "" },
  ];
  const mapped = mapStopsForZone(stops, timeline);
  const official = mapped.filter((stop) => stop.zoneId === "주간-테스트");
  assert.equal(official.length, 2);
  const delivery = official.find((stop) => stop.roadKey === "테스트로");
  assert.equal(delivery.source, "delivery");
  assert.equal(delivery.kind, "주간");
  assert.equal(delivery.representedCount, 2);
  const ref = official.find((stop) => stop.roadKey === "옆길");
  assert.equal(ref.source, "reference");
  assert.equal(ref.road, "옆길 3");
  assert.equal(ref.lat, 37.2705);
  const model = infoModel(ref);
  assert.equal(model.primary.includes("옆길"), true);
  assert.equal(model.primary.includes("주간"), false);
  assert.equal(model.secondary.includes("영통구"), false);
});

test("주간 1구역 with official dayZones uses a 월드컵로 reference, not a 번길 stand-in", () => {
  const stops = [
    { id: "a", kind: "주간", lat: 37.273604, lon: 127.052603, road: "영통구 중부대로 335", jibun: "영통구 원천동 96-1", t: "19:10", name: "" },
    { id: "e", kind: "주간", lat: 37.2742, lon: 127.0519, road: "영통구 동수원로 542-13", jibun: "영통구 원천동 615", t: "20:20", name: "" },
    { id: "i", kind: "주간", lat: 37.274821, lon: 127.050956, road: "영통구 월드컵로97번길 65", jibun: "영통구 원천동 623", t: "21:10", name: "" },
    { id: "n", kind: "야간", lat: 37.273604, lon: 127.052603, road: "영통구 중부대로 335", jibun: "영통구 원천동 96-1", t: "03:10", name: "" },
  ];
  const timeline = {
    dayZones: [{
      id: "주간 1구역",
      name: "주간 1구역",
      ring: ZONE_DAY_1,
      roads: ["중부대로", "동수원로", "월드컵로", "월드컵로97번길"],
      refs: [{ roadKey: "월드컵로", road: "영통구 월드컵로 85", jibun: "영통구 원천동 607", lat: 37.274028, lon: 127.054708 }],
    }],
  };
  const mapped = mapStopsForZone(stops, timeline);
  const official = mapped.filter((stop) => stop.kind === "주간" && stop.zoneId === "주간 1구역" && !stop.complex);
  const keys = official.map((stop) => stop.roadKey).sort();
  assert.deepEqual(keys, ["동수원로", "월드컵로", "월드컵로97번길", "중부대로"]);
  const world = official.find((stop) => stop.roadKey === "월드컵로");
  assert.equal(world.source, "reference");
  assert.equal(world.road, "영통구 월드컵로 85");
  const alley = official.find((stop) => stop.roadKey === "월드컵로97번길");
  assert.equal(alley.source, "delivery");
  assert.equal(alley.road, "영통구 월드컵로97번길 65");
  const night = mapped.filter((stop) => stop.kind === "야간" && !stop.complex);
  assert.ok(night.length >= 1);
  assert.equal(night.some((stop) => stop.road === "영통구 중부대로 335"), true);
});

test("two official day zones keep their own road markers", () => {
  const a = {
    id: "주간-A", name: "주간-A", kind: "주간",
    ring: [[37.2700, 127.0400], [37.2700, 127.0410], [37.2710, 127.0410], [37.2710, 127.0400]],
    roads: ["가길"], refs: [],
  };
  const b = {
    id: "주간-B", name: "주간-B", kind: "주간",
    ring: [[37.2720, 127.0400], [37.2720, 127.0410], [37.2730, 127.0410], [37.2730, 127.0400]],
    roads: ["나길"],
    refs: [{ roadKey: "나길", road: "나길 7", jibun: "원천동 8", lat: 37.2725, lon: 127.0405 }],
  };
  const stops = [
    { id: "s1", kind: "주간", lat: 37.2705, lon: 127.0405, road: "영통구 가길 1", jibun: "영통구 원천동 1", t: "19:10", name: "" },
  ];
  const mapped = mapStopsForZone(stops, { dayZones: [a, b] });
  const marks = mapped.filter((stop) => stop.kind === "주간" && !stop.complex);
  assert.equal(marks.length, 2);
  const ma = marks.find((stop) => stop.zoneId === "주간-A");
  const mb = marks.find((stop) => stop.zoneId === "주간-B");
  assert.equal(ma.source, "delivery");
  assert.equal(ma.road, "영통구 가길 1");
  assert.equal(mb.source, "reference");
  assert.equal(mb.road, "나길 7");
});

test("areas without an official day zone use territory main-road deliveries, not reference addresses", () => {
  const far = {
    id: "주간-멀리",
    name: "주간-멀리",
    kind: "주간",
    ring: [[37.2800, 127.0600], [37.2800, 127.0610], [37.2810, 127.0610], [37.2810, 127.0600]],
    roads: ["먼길"],
    refs: [{ roadKey: "먼길", road: "먼길 1", jibun: "원천동 1", lat: 37.2805, lon: 127.0605 }],
  };
  const stops = [
    { id: "a", kind: "주간", lat: 37.273604, lon: 127.052603, road: "영통구 중부대로 335", jibun: "영통구 원천동 96-1", t: "19:10", name: "" },
    { id: "e", kind: "주간", lat: 37.2742, lon: 127.0519, road: "영통구 동수원로 542-13", jibun: "영통구 원천동 615", t: "20:20", name: "" },
    { id: "i", kind: "주간", lat: 37.274821, lon: 127.050956, road: "영통구 월드컵로97번길 65", jibun: "영통구 원천동 623", t: "21:10", name: "" },
  ];
  const mapped = mapStopsForZone(stops, { dayZones: [far] });
  const refs = mapped.filter((stop) => stop.source === "reference");
  assert.equal(refs.length, 1);
  assert.equal(refs[0].road, "먼길 1");
  const leftover = mapped.filter((stop) => stop.zoneId === "주간 1구역" && !stop.complex);
  const keys = leftover.map((stop) => stop.roadKey).sort();
  assert.deepEqual(keys, ["동수원로", "월드컵로", "중부대로"]);
  const world = leftover.find((stop) => stop.roadKey === "월드컵로");
  assert.notEqual(world.source, "reference");
  assert.equal(world.onMainRoad, false);
  assert.equal(world.road, "영통구 월드컵로97번길 65");
  assert.equal(leftover.every((stop) => stop.source !== "reference"), true);
  assert.equal(mapped.some((stop) => /동수원로551번길 5|월드컵로 85|중부대로 283-5|동수원로 535|월드컵로149번길 16/.test(stop.road || "")), false);
});
