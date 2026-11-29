// Plain timeline helpers shared by the page and the Node tests.
// A merged row joins stops that share a non-empty complex name or the same
// non-empty road address. The link is transitive. Blank names and blank
// roads do not glue unrelated stops together.

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

function asString(value) {
  return value == null ? "" : String(value);
}

// A 주간 (evening) shift runs past midnight, so its 00:xx stops belong
// after that evening's stops, not before them.
function sortKey(stop) {
  const late = stop.kind === "주간" && stop.t < "12:00";
  return `${late ? "1" : "0"}${stop.t}`;
}

function stamp(stop) {
  return `${stop.date}T${sortKey(stop)}`;
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[ch]);
}

export function normalize(data) {
  const days = (data.days || []).map((day) => ({
    date: day.date,
    shifts: (day.shifts || []).map((shift) => ({
      kind: shift.kind,
      label: shift.label,
      path: Array.isArray(shift.path)
        ? shift.path.map((pair) => [Number(pair[0]), Number(pair[1])])
        : null,
      stops: (shift.stops || []).map((stop, index) => ({
        t: String(stop.t),
        lat: Number(stop.lat),
        lon: Number(stop.lon),
        road: asString(stop.road),
        jibun: asString(stop.jibun),
        name: asString(stop.name),
        date: day.date,
        kind: shift.kind,
        label: shift.label,
        id: `${day.date}|${shift.kind}|${index}|${stop.t}`,
      })),
    })),
  }));
  return { days };
}

export function datesOf(timeline) {
  return timeline.days.map((day) => day.date).slice().sort();
}

export function newestDate(timeline) {
  const dates = datesOf(timeline);
  return dates.length ? dates[dates.length - 1] : null;
}

export function weekday(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

export function shortDate(iso) {
  const [, month, day] = iso.split("-");
  return `${Number(month)}/${Number(day)} ${weekday(iso)}`;
}

export function formatKoreanDate(iso) {
  const [year, month, day] = iso.split("-");
  return `${year}년 ${Number(month)}월 ${Number(day)}일 (${weekday(iso)})`;
}

function kindOn(kind, filters) {
  if (kind === "야간") return !!filters.night;
  if (kind === "주간") return !!filters.day;
  return false;
}

export function stripRegion(value) {
  return String(value ?? "")
    .trim()
    .replace(/^(?:경기도?\s+)?(?:수원시\s+)?영통구\s+/, "");
}

function addressParts(stop) {
  const road = stripRegion(stop.road);
  const jibun = stripRegion(stop.jibun);
  return {
    primary: road || jibun,
    secondary: road ? jibun : "",
  };
}

export function infoModel(stop) {
  const parts = addressParts(stop);
  return {
    badge: stop.kind === "야간" ? "야간" : "주간",
    primary: parts.primary,
    secondary: parts.secondary,
  };
}

export const INFO_MIN_WIDTH = 90;
export const INFO_MAX_WIDTH = 240;

export function infoHtml(stop, options = {}) {
  const model = infoModel(stop);
  const secondary = model.secondary
    ? `<p class="iw-sub">${escapeHtml(model.secondary)}</p>`
    : "";
  const wrap = !!options.wrap;
  const width = Number(options.width);
  const widthRule = Number.isFinite(width) && width > 0
    ? `width:${Math.round(width)}px;`
    : "width:max-content;";
  const box =
    widthRule +
    `min-width:${INFO_MIN_WIDTH}px;max-width:${INFO_MAX_WIDTH}px;` +
    "box-sizing:border-box;display:block;" +
    (wrap ? "white-space:normal;" : "white-space:nowrap;") +
    "word-break:keep-all;overflow-wrap:break-word;";
  const wrapClass = wrap ? " iw-wrap" : "";
  return (
    `<div class="iw${wrapClass}" style="${box}">` +
    `<p class="iw-main">${escapeHtml(model.primary)}</p>` +
    secondary +
    `</div>`
  );
}

function probeInfoWidth(html) {
  const host = document.createElement("div");
  host.style.cssText = "position:absolute;left:0;top:0;opacity:0;pointer-events:none;z-index:-1;";
  document.body.appendChild(host);
  host.innerHTML = html;
  const card = host.querySelector(".iw") || host.firstElementChild;
  card.style.width = "auto";
  card.style.minWidth = "0";
  card.style.maxWidth = "none";
  card.style.whiteSpace = "nowrap";
  const cs = getComputedStyle(card);
  const pad =
    (parseFloat(cs.paddingLeft) || 0) +
    (parseFloat(cs.paddingRight) || 0) +
    (parseFloat(cs.borderLeftWidth) || 0) +
    (parseFloat(cs.borderRightWidth) || 0);
  const childMax = Math.max(0, ...[...card.children].map((el) => el.scrollWidth));
  const width = Math.ceil(Math.max(
    card.scrollWidth,
    card.getBoundingClientRect().width,
    childMax + pad,
  )) + 1;
  host.remove();
  return width;
}

export function sizedInfoHtml(stop) {
  const draft = infoHtml(stop);
  if (typeof document === "undefined" || !document.body) return draft;
  const natural = probeInfoWidth(draft);
  const wrap = natural > INFO_MAX_WIDTH;
  const width = Math.max(INFO_MIN_WIDTH, Math.min(INFO_MAX_WIDTH, natural || INFO_MIN_WIDTH));
  return infoHtml(stop, { width, wrap });
}

export function dayRowModel(stop) {
  const parts = addressParts(stop);
  return {
    id: stop.id,
    kind: stop.kind,
    timeText: stop.t,
    primary: parts.primary,
    secondary: parts.secondary,
    name: stop.name.trim(),
    meta: "",
    stop,
  };
}

function unique(values) {
  const out = [];
  for (const value of values) {
    if (value && !out.includes(value)) out.push(value);
  }
  return out;
}

export function mergeStops(stops) {
  const parent = stops.map((_, index) => index);
  function find(index) {
    let cursor = index;
    while (parent[cursor] !== cursor) {
      parent[cursor] = parent[parent[cursor]];
      cursor = parent[cursor];
    }
    return cursor;
  }
  function union(a, b) {
    const pa = find(a);
    const pb = find(b);
    if (pa !== pb) parent[pb] = pa;
  }
  const byName = new Map();
  const byRoad = new Map();
  stops.forEach((stop, index) => {
    const name = stop.name.trim();
    const road = stop.road.trim();
    if (name) {
      if (byName.has(name)) union(index, byName.get(name));
      else byName.set(name, index);
    }
    if (road) {
      if (byRoad.has(road)) union(index, byRoad.get(road));
      else byRoad.set(road, index);
    }
  });
  const groups = new Map();
  stops.forEach((stop, index) => {
    const root = find(index);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(stop);
  });
  const rows = [];
  for (const members of groups.values()) {
    const ordered = members.slice().sort((a, b) => stamp(a).localeCompare(stamp(b)));
    const latest = ordered[ordered.length - 1];
    const parts = addressParts(latest);
    const names = unique(ordered.map((stop) => stop.name.trim()));
    const kinds = unique(ordered.map((stop) => stop.kind));
    const days = unique(ordered.map((stop) => stop.date)).length;
    const count = ordered.length;
    rows.push({
      id: latest.id,
      kind: kinds.length === 1 ? kinds[0] : "both",
      timeText: count === 1 ? latest.t : `${count}회`,
      primary: parts.primary,
      secondary: parts.secondary,
      name: names.join(" · "),
      meta: count === 1 ? shortDate(latest.date) : `${days}일`,
      stop: latest,
      count,
      days,
      kinds,
    });
  }
  rows.sort((a, b) => stamp(b.stop).localeCompare(stamp(a.stop)));
  return rows;
}

function usablePath(shift) {
  return Array.isArray(shift.path) && shift.path.length >= 2
    ? { kind: shift.kind, path: shift.path }
    : null;
}

export function dayView(timeline, date, filters) {
  const day = timeline.days.find((item) => item.date === date);
  const groups = [];
  const paths = [];
  if (day) {
    for (const shift of day.shifts) {
      if (!kindOn(shift.kind, filters)) continue;
      const stops = shift.stops.slice().sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
      if (!stops.length) continue;
      groups.push({
        kind: shift.kind,
        label: shift.label,
        stops,
      });
      const path = usablePath(shift);
      if (path) paths.push(path);
    }
  }
  groups.sort((a, b) => sortKey(a.stops[0]).localeCompare(sortKey(b.stops[0])));
  return {
    mode: "day",
    date,
    groups,
    stops: groups.flatMap((group) => group.stops),
    paths,
    rows: groups.flatMap((group) => group.stops.map(dayRowModel)),
  };
}

export function allView(timeline, filters) {
  const stops = [];
  const paths = [];
  for (const day of timeline.days) {
    for (const shift of day.shifts) {
      if (!kindOn(shift.kind, filters)) continue;
      stops.push(...shift.stops);
      const path = usablePath(shift);
      if (path) paths.push(path);
    }
  }
  stops.sort((a, b) => stamp(a).localeCompare(stamp(b)));
  return {
    mode: "all",
    stops,
    paths,
    rows: mergeStops(stops),
    groups: [],
  };
}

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
