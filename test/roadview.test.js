import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BASE_ROAD_LINES,
  BASE_ROAD_ORDER,
  baseRoadOf,
  groupStopsByBaseRoad,
  nearestBaseRoad,
  roadListLabel,
  roadViewStops,
} from "../js/timeline.js";

const REQUESTED = [
  "중부대로", "동수원로", "월드컵로", "매영로", "삼성로", "광교중앙로", "광교호수공원로",
  "매여울로", "권광로", "매봉로", "동탄원천로", "영통로", "덕영대로",
];

function stop(over) {
  return {
    t: "19:00", date: "2026-11-22", kind: "주간", lat: 37.27, lon: 127.05,
    road: "", jibun: "", name: "", id: `${over.road}|${over.jibun}|${over.kind || "주간"}`, ...over,
  };
}

test("기준 도로 13개가 모두 순서에 있고 선형이 있다", () => {
  assert.equal(BASE_ROAD_ORDER.length, 13);
  assert.deepEqual([...BASE_ROAD_ORDER].sort(), [...REQUESTED].sort());
  for (const name of BASE_ROAD_ORDER) assert.ok(BASE_ROAD_LINES[name].length > 0, name);
});

test("순서는 북서에서 남동으로, 북쪽이 우선이다", () => {
  const centers = BASE_ROAD_ORDER.map((name) => {
    const pts = BASE_ROAD_LINES[name].flat();
    return pts.reduce((sum, p) => sum + p[0], 0) / pts.length;
  });
  assert.equal(BASE_ROAD_ORDER[0], "광교중앙로");
  assert.equal(BASE_ROAD_ORDER.at(-1), "덕영대로");
  // 500 m 선형 중심 기준으로도 위쪽 도로가 아래쪽 도로보다 크게 뒤처지지 않는다.
  assert.ok(centers[0] > centers[centers.length - 1]);
});

test("번길은 갈라진 기준 도로로, 그 밖은 null", () => {
  assert.equal(baseRoadOf("영통구 매여울로67번길 59-1"), "매여울로");
  assert.equal(baseRoadOf("영통구 동탄원천로1109번길 59-1"), "동탄원천로");
  assert.equal(baseRoadOf("영통구 중부대로 238"), "중부대로");
  assert.equal(baseRoadOf("영통구 신원로 3"), null);
  assert.equal(baseRoadOf(""), null);
});

test("같은 주소는 한 곳으로 합치고, 이름이 안 맞는 도로는 가장 가까운 기준 도로로 보낸다", () => {
  const stops = [
    stop({ road: "영통구 매여울로67번길 5", jibun: "원천동 1" }),
    stop({ road: "영통구 매여울로67번길 5", jibun: "원천동 1", kind: "야간", date: "2026-11-23" }),
    stop({ road: "영통구 신원로 3", jibun: "매탄동 2", lat: 37.2455, lon: 127.0525 }),
  ];
  const merged = roadViewStops(stops);
  assert.equal(merged.length, 2);
  const a = merged.find((s) => s.road.includes("매여울로"));
  assert.equal(a.kind, "both");
  assert.equal(a.visits, 2);
  assert.equal(a.assigned, "name");
  const b = merged.find((s) => s.road.includes("신원로"));
  assert.equal(b.assigned, "nearest");
  assert.equal(b.baseRoad, nearestBaseRoad(37.2455, 127.0525));
  const groups = groupStopsByBaseRoad(stops);
  assert.deepEqual(groups.map((g) => g.road), BASE_ROAD_ORDER);
  assert.equal(groups.find((g) => g.road === "매여울로").stops.length, 1);
});

test("목록 문구는 번길을 줄이고 영통구를 뺀다", () => {
  assert.equal(roadListLabel("영통구 매여울로67번길 59-1"), "매여울로67 59-1");
  assert.equal(roadListLabel("영통구 중부대로 238"), "중부대로 238");
});
