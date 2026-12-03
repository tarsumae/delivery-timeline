import assert from "node:assert/strict";
import { test } from "node:test";
import {
  branchRoadLabel,
  labelAngle,
  midPathPoint,
  normalize,
  officialRoadOverlay,
  pathLengthM,
  walkPath,
} from "../js/timeline.js";

test("branchRoadLabel drops 번길, spaces, and 영통구", () => {
  assert.equal(branchRoadLabel("월드컵로97번길"), "월드컵로97");
  assert.equal(branchRoadLabel("매여울로67번길"), "매여울로67");
  assert.equal(branchRoadLabel("동탄 원천로 915번길"), "동탄원천로915");
  assert.equal(branchRoadLabel("영통구 동수원로551번길"), "동수원로551");
  assert.equal(branchRoadLabel("경기도 수원시 영통구 매여울로61번길"), "매여울로61");
  assert.equal(branchRoadLabel("산남로"), "산남로");
});

test("normalize keeps a valid roadOverlay and drops broken rows", () => {
  const timeline = normalize({
    days: [{
      date: "2026-11-22",
      shifts: [{
        kind: "주간",
        label: "주간 (저녁)",
        stops: [{ t: "19:00", lat: 37.27, lon: 127.05, road: "매여울로67번길 1", jibun: "원천동 1" }],
      }],
    }],
    roadOverlay: {
      branches: [
        { name: "매여울로67번길", path: [[37.269, 127.047], [37.2695, 127.048]] },
        { name: "", path: [[37.27, 127.05], [37.271, 127.051]] },
        { name: "잘린길번길", path: [[37.27]] },
      ],
      oneways: [
        { status: "confirmed", path: [[37.269, 127.047], [37.2692, 127.0475]] },
        { status: "unverified", path: [[37.27, 127.05], [37.2702, 127.0504]] },
        { status: "maybe", path: [[37.27, 127.05], [37.28, 127.06]] },
        { path: [[37.27, 127.05], [37.28, 127.06]] },
      ],
    },
  });
  const overlay = officialRoadOverlay(timeline);
  assert.equal(overlay.branches.length, 1);
  assert.equal(overlay.branches[0].name, "매여울로67");
  assert.equal(overlay.oneways.length, 2);
  assert.equal(overlay.oneways[0].status, "confirmed");
  assert.equal(overlay.oneways[1].status, "unverified");
});

test("normalize without roadOverlay still has an empty overlay", () => {
  const timeline = normalize({
    days: [{
      date: "2026-11-22",
      shifts: [{
        kind: "야간",
        label: "야간 (새벽)",
        stops: [{ t: "03:00", lat: 37.27, lon: 127.05, road: "매탄로 1", jibun: "매탄동 1" }],
      }],
    }],
  });
  const overlay = officialRoadOverlay(timeline);
  assert.deepEqual(overlay, { branches: [], oneways: [] });
});

test("walkPath places at least one arrow on a short alley and several on a long one", () => {
  const short = [[37.269, 127.047], [37.2692, 127.0472]];
  assert.ok(pathLengthM(short) > 0);
  assert.equal(walkPath(short, 55, 16).length, 1);
  const long = [[37.269, 127.047], [37.271, 127.047]];
  const pts = walkPath(long, 55, 16);
  assert.ok(pts.length >= 3);
  const mid = midPathPoint(long);
  assert.ok(Math.abs(mid.lat - 37.270) < 0.0002);
  assert.equal(labelAngle(0), 0);
  assert.equal(labelAngle(180), 0);
  assert.ok(Math.abs(labelAngle(45) - 45) < 0.01);
});
