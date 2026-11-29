// 주간 1구역: 원천동, 중부대로(남)·월드컵로(북)·동수원로(서)와
// 동쪽으로 월드컵로 이마트24 부근에서 중부대로 원천119 부근을 잇는 선.
// 꼭짓점은 네이버 지오코딩으로 잡은 도로·건물 위치를 구역 안쪽으로 살짝 들인 값이다.
//
// 동쪽 경계는 이름이 확인된 남북 도로가 없다. 월드컵로 76(이마트24 광교아이엠센터)과
// 중부대로 349(원천119안전센터)를 잇는 직선으로 두었고, 실제 경계 도로는 이 선의
// 약간 서쪽에 있는 이면도로일 수 있다.

export const ZONE_DAY_1_ID = "주간 1구역";

export const ZONE_DAY_1 = [
  [37.2737, 127.0494],
  [37.27325, 127.05081],
  [37.27358, 127.05221],
  [37.27355, 127.0526],
  [37.27343, 127.05329],
  [37.2731, 127.05422],
  [37.27377, 127.05498],
  [37.27442, 127.05574],
  [37.27415, 127.05471],
  [37.27421, 127.05418],
  [37.2743, 127.05356],
  [37.27495, 127.052],
  [37.2752, 127.051],
  [37.27545, 127.0507],
  [37.27474, 127.04985],
  [37.2738, 127.0494],
];

export function pointInPolygon(lat, lon, ring = ZONE_DAY_1) {
  const n = ring.length;
  let inside = false;
  for (let i = 0; i < n; i += 1) {
    const [y1, x1] = ring[i];
    const [y2, x2] = ring[(i + 1) % n];
    if (lat === y1 && lon === x1) return true;
    if (y1 === y2 && lat === y1 && lon >= Math.min(x1, x2) && lon <= Math.max(x1, x2)) {
      return true;
    }
    const crosses = (y1 > lat) !== (y2 > lat);
    if (crosses) {
      const xint = ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1;
      if (lon === xint) return true;
      if (lon < xint) inside = !inside;
    }
  }
  return inside;
}

export function roadKey(road) {
  let text = String(road || "").trim();
  text = text.replace(/^(?:경기도?\s+)?(?:수원시\s+)?영통구\s+/, "");
  text = text.replace(/\s+\d+(?:-\d+)?$/, "").trim();
  return text;
}

export function inDayZone1(stop) {
  return stop && stop.kind === "주간" && pointInPolygon(Number(stop.lat), Number(stop.lon));
}

function pickRepresentative(members) {
  const clat = members.reduce((sum, stop) => sum + Number(stop.lat), 0) / members.length;
  const clon = members.reduce((sum, stop) => sum + Number(stop.lon), 0) / members.length;
  const groups = new Map();
  for (const stop of members) {
    const key = `${stop.road}\0${stop.jibun}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(stop);
  }
  const ranked = [...groups.values()].sort((a, b) => {
    if (b.length !== a.length) return b.length - a.length;
    const da = Math.hypot(Number(a[0].lat) - clat, Number(a[0].lon) - clon);
    const db = Math.hypot(Number(b[0].lat) - clat, Number(b[0].lon) - clon);
    return da - db;
  });
  return ranked[0][0];
}

export function mapStopsForZone(stops) {
  const kept = [];
  const grouped = new Map();
  for (const stop of stops || []) {
    if (!inDayZone1(stop)) {
      kept.push(stop);
      continue;
    }
    const key = roadKey(stop.road);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(stop);
  }
  for (const [key, members] of grouped) {
    const chosen = pickRepresentative(members);
    kept.push({
      ...chosen,
      representative: true,
      zoneId: ZONE_DAY_1_ID,
      roadKey: key,
      representedCount: members.length,
    });
  }
  return kept;
}
