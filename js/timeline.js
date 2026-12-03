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
  return { days, dayZones: normalizeDayZones(data.dayZones), roadOverlay: normalizeRoadOverlay(data.roadOverlay) };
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
  if (stop && stop.complexName) {
    return {
      primary: String(stop.complexName).trim(),
      secondary: stripRegion(stop.road),
    };
  }
  const road = stripRegion(stop && stop.road);
  const jibun = stripRegion(stop && stop.jibun);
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
  const match = text.match(/^(.+?번길|.+?로|.+?길)(?:\s|$)/);
  if (match) return match[1];
  return text.replace(/\s+\d+(?:-\d+)?$/, "").trim();
}

export function inDayZone1(stop) {
  return stop && stop.kind === "주간" && pointInPolygon(Number(stop.lat), Number(stop.lon));
}

// 주간 1구역을 제외한 나머지 권역. 경계는 OSM에서 편도 2차선 이상(대로·주요 로)으로
// 확인한 도로를 따라 이었다. 주간 1구역 안의 배송지(주간·야간 모두)는 아래 격자보다 우선한다.
// 각 소권역에서는 테두리 주 도로마다 대표 배송지 하나만 찍고, 번길 등 이면도로는 표시하지 않는다.
export const TERRITORY_ZONES = [
  {
    id: "중부대로–월드컵로–권광로–동수원로",
    roads: ["중부대로", "월드컵로", "권광로", "동수원로"],
    poly: [
      [37.276503, 127.038272],
      [37.27343, 127.048146],
      [37.273437, 127.048206],
      [37.275193, 127.05116],
      [37.275267, 127.05109],
      [37.276831, 127.049617],
      [37.279748, 127.043686],
      [37.282891, 127.038318],
      [37.281636, 127.037493],
      [37.280529, 127.037029],
      [37.277934, 127.037913],
      [37.276794, 127.037714],
      [37.276503, 127.038272],
    ],
  },
  {
    id: "월드컵로 이북",
    roads: ["월드컵로", "광교호수공원로", "광교중앙로", "권광로"],
    poly: [
      [37.282891, 127.038318],
      [37.279748, 127.043686],
      [37.276831, 127.049617],
      [37.275112, 127.051381],
      [37.273274, 127.059453],
      [37.275899, 127.060604],
      [37.278639, 127.060124],
      [37.280505, 127.059291],
      [37.282387, 127.05921],
      [37.283093, 127.058797],
      [37.285003, 127.056282],
      [37.2866, 127.056282],
      [37.2866, 127.038318],
      [37.282891, 127.038318],
    ],
  },
  {
    id: "중부대로–인계로–권광로–동수원로",
    roads: ["중부대로", "인계로", "권광로", "동수원로"],
    poly: [
      [37.276503, 127.038272],
      [37.27343, 127.048146],
      [37.27124, 127.043098],
      [37.265319, 127.040492],
      [37.266858, 127.033932],
      [37.266897, 127.033775],
      [37.273964, 127.036562],
      [37.276503, 127.038272],
    ],
  },
  {
    id: "중부대로–매영로–동수원로–매봉로",
    roads: ["중부대로", "매영로", "동수원로", "매봉로"],
    poly: [
      [37.27343, 127.048146],
      [37.273328, 127.051392],
      [37.272899, 127.0536],
      [37.268013, 127.05173],
      [37.270507, 127.042801],
      [37.272025, 127.044452],
      [37.273543, 127.048146],
      [37.27343, 127.048146],
    ],
  },
  {
    id: "중부대로–월드컵로–동수원로–광교호수공원로",
    roads: ["중부대로", "월드컵로", "동수원로", "광교호수공원로"],
    poly: [
      [37.273552, 127.048195],
      [37.273233, 127.052792],
      [37.271263, 127.058443],
      [37.271203, 127.058407],
      [37.273274, 127.059453],
      [37.275112, 127.051381],
      [37.275193, 127.05116],
      [37.273437, 127.048206],
      [37.273552, 127.048195],
    ],
  },
  {
    id: "중부대로–매영로–매봉로–삼성로",
    roads: ["중부대로", "매영로", "매봉로", "삼성로"],
    poly: [
      [37.272986, 127.053643],
      [37.27012, 127.061484],
      [37.268255, 127.069427],
      [37.267861, 127.068979],
      [37.265652, 127.063026],
      [37.264521, 127.061531],
      [37.266413, 127.058574],
      [37.267729, 127.052866],
      [37.268013, 127.05173],
      [37.272899, 127.0536],
      [37.272986, 127.053643],
    ],
  },
  {
    id: "중부대로–월드컵로–광교호수공원로–광교호수로",
    roads: ["중부대로", "월드컵로", "광교호수공원로", "광교호수로"],
    poly: [
      [37.271263, 127.058443],
      [37.27012, 127.061484],
      [37.269603, 127.062771],
      [37.271837, 127.064108],
      [37.271705, 127.064001],
      [37.273274, 127.059453],
      [37.271203, 127.058407],
      [37.271263, 127.058443],
    ],
  },
  {
    id: "매영로–효원로–매탄로–삼성로",
    roads: ["매영로", "효원로", "매탄로", "삼성로"],
    poly: [
      [37.267729, 127.052866],
      [37.266413, 127.058574],
      [37.264521, 127.061531],
      [37.262595, 127.060435],
      [37.255205, 127.054678],
      [37.257602, 127.049924],
      [37.258154, 127.048323],
      [37.258951, 127.042789],
      [37.259874, 127.043254],
      [37.26333, 127.043885],
      [37.264253, 127.044962],
      [37.269211, 127.047229],
      [37.267729, 127.052866],
    ],
  },
  {
    id: "매영로–덕영대로–삼성로–봉영로",
    roads: ["매영로", "덕영대로", "삼성로", "봉영로"],
    poly: [
      [37.264521, 127.061531],
      [37.2632, 127.063051],
      [37.253771, 127.067294],
      [37.251395, 127.071281],
      [37.246503, 127.066649],
      [37.246106, 127.062069],
      [37.245426, 127.047252],
      [37.246783, 127.047976],
      [37.261588, 127.059689],
      [37.264521, 127.061531],
    ],
  },
  {
    id: "중부대로–매영로–삼성로–봉영로",
    roads: ["중부대로", "매영로", "삼성로", "봉영로"],
    poly: [
      [37.268182, 127.069403],
      [37.267396, 127.074544],
      [37.251395, 127.071281],
      [37.253771, 127.067294],
      [37.2632, 127.063051],
      [37.264521, 127.061531],
      [37.265652, 127.063026],
      [37.267861, 127.068979],
      [37.268255, 127.069427],
      [37.268182, 127.069403],
    ],
  },
];

export const MAIN_ROAD_LINES = {
  "매영로": [
    [[37.267729, 127.052866], [37.270507, 127.042801], [37.271463, 127.043566], [37.272137, 127.045051]],
    [[37.268733, 127.052022], [37.268488, 127.053135], [37.267729, 127.052866]],
    [[37.267729, 127.052866], [37.266413, 127.058574], [37.263816, 127.062539], [37.253771, 127.067294], [37.248678, 127.075711]],
  ],
  "매탄로": [
    [[37.256212, 127.040997], [37.253782, 127.039075], [37.252352, 127.036922]],
    [[37.256625, 127.040775], [37.256323, 127.040687], [37.256212, 127.040997]],
    [[37.269211, 127.047229], [37.264253, 127.044962], [37.26333, 127.043885], [37.259725, 127.043207], [37.256212, 127.040997]],
  ],
  "삼성로": [
    [[37.245426, 127.047252], [37.246783, 127.047976], [37.261588, 127.059689], [37.264521, 127.061531], [37.265533, 127.062778], [37.267944, 127.069177], [37.268328, 127.069447]],
  ],
  "효원로": [
    [[37.26155, 127.031856], [37.260008, 127.038217]],
    [[37.260008, 127.038217], [37.261773, 127.031948]],
    [[37.260008, 127.038217], [37.258951, 127.042789], [37.258068, 127.048748], [37.257602, 127.049924]],
  ],
  "매봉로": [
    [[37.272899, 127.0536], [37.268013, 127.05173]],
  ],
  "중부대로": [
    [[37.278116, 127.030767], [37.277812, 127.033261], [37.276532, 127.03817]],
    [[37.277969, 127.033272], [37.278223, 127.031465]],
    [[37.278835, 127.033562], [37.277969, 127.033272]],
    [[37.274022, 127.046506], [37.277969, 127.033272]],
    [[37.276503, 127.038272], [37.273423, 127.048173], [37.273154, 127.052786], [37.27237, 127.054993]],
    [[37.274022, 127.046506], [37.274529, 127.046713]],
    [[37.273923, 127.046818], [37.274022, 127.046506]],
    [[37.274559, 127.047126], [37.273923, 127.046818]],
    [[37.27012, 127.061484], [37.273233, 127.052792], [37.273472, 127.04857], [37.273923, 127.046818]],
    [[37.271485, 127.054672], [37.27237, 127.054993]],
    [[37.27237, 127.054993], [37.270673, 127.059667]],
    [[37.270708, 127.058172], [37.270673, 127.059667]],
    [[37.270673, 127.059667], [37.270045, 127.061313]],
    [[37.269845, 127.061806], [37.269073, 127.064076], [37.267085, 127.076697]],
    [[37.268857, 127.066268], [37.26923, 127.063921], [37.269921, 127.061965]],
    [[37.267188, 127.076965], [37.268847, 127.066327]],
  ],
  "덕영대로": [
    [[37.247906, 127.026223], [37.244786, 127.04057], [37.246013, 127.062085]],
    [[37.246106, 127.062069], [37.244965, 127.040515], [37.248132, 127.026286]],
    [[37.246683, 127.070621], [37.246106, 127.062069]],
    [[37.246683, 127.070621], [37.246642, 127.066788], [37.246106, 127.062069]],
    [[37.246013, 127.062085], [37.246597, 127.07065]],
    [[37.246013, 127.062085], [37.246597, 127.07065]],
    [[37.246597, 127.07065], [37.247023, 127.072653], [37.246683, 127.070621]],
  ],
  "광교호수로": [
    [[37.282407, 127.072791], [37.280864, 127.069192], [37.279567, 127.067806], [37.27424, 127.066091], [37.271968, 127.064214]],
    [[37.271928, 127.064299], [37.274079, 127.0662], [37.276181, 127.066855]],
    [[37.276296, 127.066868], [37.279197, 127.067721], [37.280108, 127.068428], [37.280764, 127.069281], [37.282311, 127.07287]],
  ],
  "동수원로": [
    [[37.239429, 127.027919], [37.240878, 127.02855], [37.244426, 127.031188], [37.249159, 127.033519]],
    [[37.249159, 127.033519], [37.27124, 127.043098]],
    [[37.249159, 127.033519], [37.248424, 127.036113]],
    [[37.272088, 127.042539], [37.27124, 127.043098]],
    [[37.272025, 127.044452], [37.27124, 127.043098]],
    [[37.272722, 127.043629], [37.272398, 127.043646], [37.272025, 127.044452]],
    [[37.274096, 127.049124], [37.272025, 127.044452]],
    [[37.272137, 127.045051], [37.273507, 127.048377], [37.275193, 127.05116]],
    [[37.27534, 127.051021], [37.274096, 127.049124]],
    [[37.274096, 127.049124], [37.275095, 127.049459]],
  ],
  "월드컵로": [
    [[37.291866, 127.028769], [37.284509, 127.036268]],
    [[37.284509, 127.036268], [37.283682, 127.037075], [37.280167, 127.04294], [37.276831, 127.049617], [37.275112, 127.051381]],
    [[37.275112, 127.051381], [37.276856, 127.049774], [37.27989, 127.043674], [37.283731, 127.037137], [37.284509, 127.036268]],
    [[37.275112, 127.051381], [37.273937, 127.055812], [37.273472, 127.058744], [37.271691, 127.064029]],
  ],
  "인계로": [
    [[37.268409, 127.027332], [37.266894, 127.033773]],
    [[37.266858, 127.033932], [37.264015, 127.045917]],
    [[37.264015, 127.045917], [37.264409, 127.04606]],
    [[37.264015, 127.045917], [37.262985, 127.050041]],
  ],
  "광교호수공원로": [
    [[37.271141, 127.058378], [37.275466, 127.060551], [37.27632, 127.060553], [37.278812, 127.060073], [37.280505, 127.059291], [37.282718, 127.059084], [37.285003, 127.056282]],
  ],
  "광교중앙로": [
    [[37.285078, 127.056055], [37.281947, 127.052787], [37.27534, 127.051021]],
    [[37.275276, 127.051257], [37.281484, 127.052733], [37.283052, 127.05398], [37.285607, 127.056869]],
    [[37.285607, 127.056869], [37.285173, 127.056174]],
    [[37.285607, 127.056869], [37.28876, 127.060545]],
    [[37.28876, 127.060545], [37.291114, 127.06367]],
    [[37.28876, 127.060545], [37.288275, 127.061237], [37.287062, 127.061132]],
  ],
  "권광로": [
    [[37.273964, 127.036562], [37.261808, 127.03181]],
    [[37.261773, 127.031948], [37.262382, 127.032178]],
    [[37.262382, 127.032178], [37.266858, 127.033932]],
    [[37.262382, 127.032178], [37.262121, 127.033205]],
    [[37.270253, 127.035296], [37.273972, 127.036726]],
    [[37.2745, 127.03683], [37.273964, 127.036562]],
    [[37.276689, 127.037677], [37.273964, 127.036562]],
    [[37.273972, 127.036726], [37.276639, 127.037872]],
    [[37.273972, 127.036726], [37.274486, 127.036914]],
    [[37.281636, 127.037493], [37.280492, 127.037126]],
    [[37.280491, 127.037217], [37.281467, 127.037538]],
    [[37.282929, 127.038264], [37.281636, 127.037493]],
    [[37.281636, 127.037493], [37.280529, 127.037029], [37.277934, 127.037913], [37.276794, 127.037714]],
    [[37.281467, 127.037538], [37.282854, 127.038372]],
    [[37.276731, 127.037907], [37.278025, 127.038107], [37.280419, 127.0373], [37.281467, 127.037538]],
  ],
  "봉영로": [
    [[37.241534, 127.063786], [37.24334, 127.064308], [37.245408, 127.065545], [37.243912, 127.064421], [37.24155, 127.063652]],
    [[37.245475, 127.065611], [37.251854, 127.071726]],
    [[37.251854, 127.071726], [37.252887, 127.072857]],
    [[37.254546, 127.074109], [37.251854, 127.071726]],
  ],
};

export const COMPLEXES = [
  {
    id: "현대힐스테이트아파트",
    name: "현대힐스테이트아파트",
    roadKey: "권광로260번길",
    road: "권광로260번길 36",
    lat: 37.271697,
    lon: 127.039624,
  },
  {
    id: "원천 레이크파크아파트",
    name: "원천 레이크파크아파트",
    roadKey: "중부대로448번길",
    road: "중부대로448번길 28",
    lat: 37.268691,
    lon: 127.060876,
  },
  {
    id: "한국아파트-매영로",
    name: "한국아파트",
    roadKey: "매영로",
    road: "매영로 84",
    lat: 37.267412,
    lon: 127.051530,
  },
  {
    id: "한국아파트-동탄원천로1109번길",
    name: "한국아파트",
    roadKey: "동탄원천로1109번길",
    road: "동탄원천로1109번길 37",
    lat: 37.269515,
    lon: 127.056672,
  },
  {
    id: "매탄 e-편한세상",
    name: "매탄 e-편한세상",
    roadKey: "매봉로",
    road: "매봉로 20",
    lat: 37.269804,
    lon: 127.053779,
  },
  {
    id: "원천1차삼성아파트",
    name: "원천1차삼성아파트",
    roadKey: "삼성로268번길",
    road: "삼성로268번길 8",
    lat: 37.264796,
    lon: 127.062872,
  },
  {
    id: "주공아파트",
    name: "주공아파트",
    roadKey: "중부대로271번길",
    road: "중부대로271번길 27-9",
    lat: 37.277473,
    lon: 127.046915,
  },
  {
    id: "더샵 광교레이크시티",
    name: "더샵 광교레이크시티",
    roadKey: "광교호수공원로",
    road: "광교호수공원로 20",
    lat: 37.271940,
    lon: 127.060144,
  },
  {
    id: "광교더샵",
    name: "광교더샵",
    roadKey: "광교호수로",
    road: "광교호수로 15",
    lat: 37.271710,
    lon: 127.061854,
  },
  {
    id: "광교두산위브",
    name: "광교두산위브",
    roadKey: "광교중앙로",
    road: "광교중앙로 55",
    lat: 37.280462,
    lon: 127.051196,
  },
  {
    id: "매탄 레이크파크아파트",
    name: "매탄 레이크파크아파트",
    roadKey: "매영로",
    road: "매영로 132",
    lat: 37.266422,
    lon: 127.056264,
  },
  {
    id: "매탄3차삼성아파트",
    name: "매탄3차삼성아파트",
    roadKey: "동탄원천로",
    road: "동탄원천로 1035",
    lat: 37.266193,
    lon: 127.050320,
  },
  {
    id: "성일아파트",
    name: "성일아파트",
    roadKey: "동탄원천로1109번길",
    road: "동탄원천로1109번길 42",
    lat: 37.270551,
    lon: 127.056648,
  },
  {
    id: "아주아파트",
    name: "아주아파트",
    roadKey: "동수원로537번길",
    road: "동수원로537번길 50",
    lat: 37.275207,
    lon: 127.046666,
  },
  {
    id: "광교원천 경기행복주택",
    name: "광교원천 경기행복주택",
    roadKey: "광교중앙로49번길",
    road: "광교중앙로49번길 40",
    lat: 37.280391,
    lon: 127.049924,
  },
  {
    id: "우성아파트",
    name: "우성아파트",
    roadKey: "권광로290번길",
    road: "권광로290번길 34-18",
    lat: 37.273311,
    lon: 127.038054,
  },
  {
    id: "신동아파라디움오피스텔",
    name: "신동아파라디움오피스텔",
    roadKey: "삼성로292번길",
    road: "삼성로292번길 25",
    lat: 37.265952,
    lon: 127.066706,
  },
  {
    id: "영통 아이파크 디어반",
    name: "영통 아이파크 디어반",
    roadKey: "신원로250번길",
    road: "신원로250번길 53",
    lat: 37.257592,
    lon: 127.062762,
  },
  {
    id: "포레나 영흥숲",
    name: "포레나 영흥숲",
    roadKey: "삼성로268번길",
    road: "삼성로268번길 30",
    lat: 37.264734,
    lon: 127.063763,
  },
  {
    id: "신미주아파트",
    name: "신미주아파트",
    roadKey: "삼성로",
    road: "삼성로 308",
    lat: 37.266638,
    lon: 127.067757,
  },
  {
    id: "금성아파트",
    name: "금성아파트",
    roadKey: "동탄원천로",
    road: "동탄원천로 1089",
    lat: 37.268247,
    lon: 127.056016,
  },
  {
    id: "백자아파트",
    name: "백자아파트",
    roadKey: "매영로",
    road: "매영로 110",
    lat: 37.266829,
    lon: 127.054218,
  },
];

export const COMPLEX_NAME_RE = /아파트|오피스텔|힐스테이트|e-편한세상|이편한세상|더샵|레이크파크|주공|행복주택|아이파크|포레나|래미안|푸르지오|자이|위브|파라디움/;

export function isComplexName(name) {
  return !!(name && COMPLEX_NAME_RE.test(String(name)));
}

export function matchComplex(stop) {
  const name = String((stop && stop.name) || "").trim();
  if (!isComplexName(name)) return null;
  const hits = COMPLEXES.filter((item) => item.name === name);
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) {
    const key = roadKey(stop.road);
    const byRoad = hits.find((item) => item.roadKey === key);
    if (byRoad) return byRoad;
    let best = hits[0];
    let bestD = Infinity;
    for (const item of hits) {
      const d = Math.hypot(
        (item.lat - Number(stop.lat)) * 111132,
        (item.lon - Number(stop.lon)) * 88800,
      );
      if (d < bestD) {
        bestD = d;
        best = item;
      }
    }
    return best;
  }
  return null;
}

function pointToSegmentMeters(lat, lon, a, b) {
  const mlat = 111132;
  const mlon = 111132 * Math.cos((lat * Math.PI) / 180);
  const ax = a[1] * mlon;
  const ay = a[0] * mlat;
  const bx = b[1] * mlon;
  const by = b[0] * mlat;
  const px = lon * mlon;
  const py = lat * mlat;
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy;
  let t = 0;
  if (len2 > 0) t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / len2));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

export function distanceToRingMeters(lat, lon, ring) {
  if (pointInPolygon(lat, lon, ring)) return 0;
  let best = Infinity;
  const n = ring.length;
  for (let i = 0; i < n; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    if (a[0] === b[0] && a[1] === b[1]) continue;
    const d = pointToSegmentMeters(lat, lon, a, b);
    if (d < best) best = d;
  }
  return best;
}

export function allZoneDefs() {
  return [
    {
      id: ZONE_DAY_1_ID,
      roads: ["중부대로", "월드컵로", "동수원로"],
      poly: ZONE_DAY_1,
      priority: true,
    },
    ...TERRITORY_ZONES,
  ];
}

export function inZone1(stop) {
  return !!(stop && pointInPolygon(Number(stop.lat), Number(stop.lon), ZONE_DAY_1));
}

export function locateZone(stop) {
  const lat = Number(stop.lat);
  const lon = Number(stop.lon);
  if (pointInPolygon(lat, lon, ZONE_DAY_1)) {
    return allZoneDefs()[0];
  }
  for (const zone of TERRITORY_ZONES) {
    if (pointInPolygon(lat, lon, zone.poly)) return zone;
  }
  let best = null;
  let bestD = Infinity;
  for (const zone of allZoneDefs()) {
    const d = distanceToRingMeters(lat, lon, zone.poly);
    if (d < bestD) {
      bestD = d;
      best = zone;
    }
  }
  return best;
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

function meanPoint(members) {
  return {
    lat: members.reduce((sum, stop) => sum + Number(stop.lat), 0) / members.length,
    lon: members.reduce((sum, stop) => sum + Number(stop.lon), 0) / members.length,
  };
}

export function distanceToLineMeters(lat, lon, pieces) {
  let best = Infinity;
  for (const piece of pieces || []) {
    for (let i = 0; i < piece.length - 1; i += 1) {
      const d = pointToSegmentMeters(lat, lon, piece[i], piece[i + 1]);
      if (d < best) best = d;
    }
  }
  return best;
}

export function pickMainRoadRepresentative(members, mainName) {
  const onRoad = (members || []).filter((stop) => roadKey(stop.road) === mainName);
  if (onRoad.length) {
    return {
      stop: pickRepresentative(onRoad),
      onMainRoad: true,
      representedCount: onRoad.length,
    };
  }
  if (!members || !members.length) return null;
  const line = MAIN_ROAD_LINES[mainName] || [];
  let best = members[0];
  let bestD = Infinity;
  for (const stop of members) {
    const d = distanceToLineMeters(Number(stop.lat), Number(stop.lon), line);
    if (d < bestD) {
      bestD = d;
      best = stop;
    }
  }
  return {
    stop: best,
    onMainRoad: false,
    distanceM: bestD,
    representedCount: 1,
  };
}

export function mapStopsForTerritory(stops) {
  const list = stops || [];
  const complexMembers = new Map();
  const byZone = new Map();

  for (const stop of list) {
    const catalog = matchComplex(stop);
    const name = String((stop && stop.name) || "").trim();
    if (catalog) {
      if (!complexMembers.has(catalog.id)) {
        complexMembers.set(catalog.id, { meta: catalog, members: [] });
      }
      complexMembers.get(catalog.id).members.push(stop);
    } else if (isComplexName(name)) {
      const key = `${name}\0${roadKey(stop.road)}`;
      if (!complexMembers.has(key)) {
        complexMembers.set(key, { meta: null, fallbackName: name, members: [] });
      }
      complexMembers.get(key).members.push(stop);
    }
    const zone = locateZone(stop);
    const zoneId = zone ? zone.id : "";
    if (!byZone.has(zoneId)) byZone.set(zoneId, { zone, members: [] });
    byZone.get(zoneId).members.push(stop);
  }

  const out = [];
  for (const entry of complexMembers.values()) {
    const members = entry.members;
    const chosen = pickRepresentative(members);
    const dayCount = members.filter((stop) => stop.kind === "주간").length;
    const nightCount = members.length - dayCount;
    const kind = dayCount >= nightCount ? "주간" : "야간";
    const loc = entry.meta || { ...meanPoint(members), id: entry.fallbackName, name: entry.fallbackName };
    const road = entry.meta ? entry.meta.road : chosen.road;
    const zone = locateZone({ ...chosen, lat: loc.lat, lon: loc.lon, kind });
    out.push({
      ...chosen,
      lat: loc.lat,
      lon: loc.lon,
      road,
      name: loc.name,
      complexName: loc.name,
      complexId: loc.id,
      kind,
      representative: true,
      complex: true,
      zoneId: zone ? zone.id : "",
      representedCount: members.length,
    });
  }

  for (const { zone, members } of byZone.values()) {
    if (!zone) continue;
    for (const mainName of zone.roads || []) {
      const picked = pickMainRoadRepresentative(members, mainName);
      if (!picked) continue;
      const chosen = picked.stop;
      out.push({
        ...chosen,
        representative: true,
        complex: false,
        zoneId: zone.id,
        roadKey: mainName,
        onMainRoad: picked.onMainRoad,
        distanceM: picked.onMainRoad ? 0 : picked.distanceM,
        representedCount: picked.representedCount,
      });
    }
  }
  return out;
}


export function normalizeDayZone(raw) {
  if (!raw || typeof raw !== "object") return null;
  const ring = [];
  for (const point of raw.ring || []) {
    if (!Array.isArray(point) || point.length < 2) continue;
    const lat = Number(point[0]);
    const lon = Number(point[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    ring.push([lat, lon]);
  }
  if (ring.length < 3) return null;
  const roads = [];
  for (const name of raw.roads || []) {
    const key = roadKey(name) || String(name || "").trim();
    if (key && !roads.includes(key)) roads.push(key);
  }
  const refs = [];
  for (const item of raw.refs || []) {
    if (!item || typeof item !== "object") continue;
    const lat = Number(item.lat);
    const lon = Number(item.lon);
    const key = roadKey(item.roadKey || item.road);
    if (!key || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    refs.push({
      roadKey: key,
      road: String(item.road || ""),
      jibun: String(item.jibun || ""),
      lat,
      lon,
    });
  }
  const name = String(raw.name || raw.id || "").trim();
  if (!name) return null;
  return {
    id: String(raw.id || name),
    name,
    kind: "주간",
    ring,
    roads,
    refs,
  };
}

export function normalizeDayZones(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map(normalizeDayZone).filter(Boolean);
}

export function officialDayZones(timeline) {
  return timeline && Array.isArray(timeline.dayZones) ? timeline.dayZones : [];
}

export function branchRoadLabel(name) {
  let text = asString(name);
  text = text.replace(/^(?:경기도?\s+)?(?:수원시\s+)?영통구\s+/, "");
  text = text.replace(/\s+/g, "");
  return text.replace(/번길$/, "");
}

function asLatLonPath(raw) {
  if (!Array.isArray(raw) || raw.length < 2) return [];
  const path = [];
  for (const pair of raw) {
    if (!pair || pair.length < 2) continue;
    const lat = Number(pair[0]);
    const lon = Number(pair[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;
    path.push([lat, lon]);
  }
  return path.length >= 2 ? path : [];
}

export function normalizeRoadOverlay(raw) {
  if (!raw || typeof raw !== "object") return { branches: [], oneways: [] };
  const branches = [];
  for (const item of raw.branches || []) {
    if (!item) continue;
    const name = branchRoadLabel(item.name);
    const path = asLatLonPath(item.path);
    if (!name || !path.length) continue;
    branches.push({ name, path });
  }
  const oneways = [];
  for (const item of raw.oneways || []) {
    if (!item) continue;
    const status = item.status === "unverified" ? "unverified" : item.status === "confirmed" ? "confirmed" : "";
    const path = asLatLonPath(item.path);
    if (!status || !path.length) continue;
    oneways.push({ path, status });
  }
  return { branches, oneways };
}

export function officialRoadOverlay(timeline) {
  if (timeline && timeline.roadOverlay && typeof timeline.roadOverlay === "object") {
    return timeline.roadOverlay;
  }
  return { branches: [], oneways: [] };
}

export function pathLengthM(path) {
  let total = 0;
  for (let i = 0; i < (path || []).length - 1; i += 1) {
    total += segmentMeters(path[i], path[i + 1]);
  }
  return total;
}

function segmentMeters(a, b) {
  const mid = ((a[0] + b[0]) / 2) * Math.PI / 180;
  const dy = (b[0] - a[0]) * 111320;
  const dx = (b[1] - a[1]) * 111320 * Math.cos(mid);
  return Math.hypot(dx, dy);
}

export function pathBearing(a, b) {
  const mid = ((a[0] + b[0]) / 2) * Math.PI / 180;
  const dy = (b[0] - a[0]) * 111320;
  const dx = (b[1] - a[1]) * 111320 * Math.cos(mid);
  let ang = Math.atan2(dx, dy) * 180 / Math.PI;
  if (ang < 0) ang += 360;
  return ang;
}

export function pointAlongPath(path, at) {
  if (!path || path.length < 2) return null;
  let remain = Math.max(0, at);
  for (let i = 0; i < path.length - 1; i += 1) {
    const span = segmentMeters(path[i], path[i + 1]);
    if (span >= remain || i === path.length - 2) {
      const t = span === 0 ? 0 : Math.min(1, remain / span);
      return {
        lat: path[i][0] + (path[i + 1][0] - path[i][0]) * t,
        lon: path[i][1] + (path[i + 1][1] - path[i][1]) * t,
        angle: pathBearing(path[i], path[i + 1]),
      };
    }
    remain -= span;
  }
  const last = path[path.length - 1];
  return { lat: last[0], lon: last[1], angle: pathBearing(path[path.length - 2], last) };
}

export function midPathPoint(path) {
  return pointAlongPath(path, pathLengthM(path) / 2);
}

export function walkPath(path, spacing = 55, pad = 16) {
  const total = pathLengthM(path);
  if (total < 12 || !path || path.length < 2) return [];
  if (total < spacing) {
    const mid = midPathPoint(path);
    return mid ? [mid] : [];
  }
  const start = Math.min(pad, total / 4);
  const end = Math.max(start, total - Math.min(pad, total / 4));
  const span = end - start;
  const count = Math.max(1, Math.round(span / spacing));
  const step = span / count;
  const points = [];
  for (let i = 0; i <= count; i += 1) {
    const pt = pointAlongPath(path, start + step * i);
    if (pt) points.push(pt);
  }
  return points;
}

export function labelAngle(bearing) {
  let angle = Number(bearing) || 0;
  while (angle > 180) angle -= 360;
  while (angle < -180) angle += 360;
  if (angle > 90) angle -= 180;
  if (angle < -90) angle += 180;
  return angle;
}

export function findOfficialDayZoneAt(lat, lon, zones) {
  let hit = null;
  for (const zone of zones || []) {
    if (zone && pointInPolygon(lat, lon, zone.ring)) hit = zone;
  }
  return hit;
}

function mapStopsForOfficialDayZones(stops, dayZones) {
  const dayStops = (stops || []).filter((stop) => stop.kind === "주간");
  const out = [];
  for (const zone of dayZones || []) {
    const inside = dayStops.filter((stop) => pointInPolygon(Number(stop.lat), Number(stop.lon), zone.ring));
    const complexIds = new Set();
    const complexMembers = new Map();
    for (const stop of inside) {
      const catalog = matchComplex(stop);
      const name = String((stop && stop.name) || "").trim();
      if (catalog) {
        if (!complexMembers.has(catalog.id)) {
          complexMembers.set(catalog.id, { meta: catalog, members: [] });
        }
        complexMembers.get(catalog.id).members.push(stop);
      } else if (isComplexName(name)) {
        const key = `${name}\0${roadKey(stop.road)}`;
        if (!complexMembers.has(key)) {
          complexMembers.set(key, { meta: null, fallbackName: name, members: [] });
        }
        complexMembers.get(key).members.push(stop);
      }
    }
    for (const entry of complexMembers.values()) {
      const loc = entry.meta || { ...meanPoint(entry.members), id: entry.fallbackName, name: entry.fallbackName };
      if (!pointInPolygon(Number(loc.lat), Number(loc.lon), zone.ring)) continue;
      const chosen = pickRepresentative(entry.members);
      const road = entry.meta ? entry.meta.road : chosen.road;
      if (loc.id) complexIds.add(loc.id);
      entry.members.forEach((stop) => { stop.__officialComplex = true; });
      out.push({
        ...chosen,
        lat: loc.lat,
        lon: loc.lon,
        road,
        name: loc.name,
        complexName: loc.name,
        complexId: loc.id,
        kind: "주간",
        representative: true,
        complex: true,
        source: "delivery",
        zoneId: zone.id,
        representedCount: entry.members.length,
      });
    }
    const roadPool = inside.filter((stop) => !stop.__officialComplex);
    for (const mainName of zone.roads || []) {
      const members = roadPool.filter((stop) => roadKey(stop.road) === mainName);
      if (members.length) {
        const chosen = pickRepresentative(members);
        out.push({
          ...chosen,
          representative: true,
          complex: false,
          source: "delivery",
          zoneId: zone.id,
          roadKey: mainName,
          onMainRoad: true,
          representedCount: members.length,
        });
        continue;
      }
      const ref = (zone.refs || []).find((item) => item.roadKey === mainName);
      if (!ref) continue;
      out.push({
        id: `ref|${zone.id}|${mainName}`,
        t: "00:00",
        date: "",
        kind: "주간",
        label: "",
        name: "",
        lat: ref.lat,
        lon: ref.lon,
        road: ref.road,
        jibun: ref.jibun,
        representative: true,
        complex: false,
        source: "reference",
        zoneId: zone.id,
        roadKey: mainName,
        onMainRoad: true,
        representedCount: 0,
      });
    }
  }
  for (const stop of dayStops) delete stop.__officialComplex;
  return out;
}

export function mapStopsForZone(stops, timeline) {
  const dayZones = officialDayZones(timeline);
  if (!dayZones.length) return mapStopsForTerritory(stops);
  const official = mapStopsForOfficialDayZones(stops, dayZones);
  const leftover = [];
  for (const stop of stops || []) {
    if (stop.kind === "주간" && dayZones.some((zone) => pointInPolygon(Number(stop.lat), Number(stop.lon), zone.ring))) {
      continue;
    }
    leftover.push(stop);
  }
  const terr = mapStopsForTerritory(leftover).filter((marker) => {
    if (marker.kind !== "주간") return true;
    return !dayZones.some((zone) => pointInPolygon(Number(marker.lat), Number(marker.lon), zone.ring));
  });
  return official.concat(terr);
}

export const DRAWN_POLYGONS_KEY = "delivery-timeline.v1.drawn-polygons";

export function closeRing(ring) {
  const out = [];
  for (const point of ring || []) {
    if (!Array.isArray(point) || point.length < 2) continue;
    const lat = Number(point[0]);
    const lon = Number(point[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    out.push([lat, lon]);
  }
  if (!out.length) return [];
  const first = out[0];
  const last = out[out.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) out.push([first[0], first[1]]);
  return out;
}

export function openRing(ring) {
  const closed = closeRing(ring);
  if (closed.length >= 2) closed.pop();
  return closed;
}

export function polygonAreaM2(ring) {
  const pts = closeRing(ring);
  if (pts.length < 4) return 0;
  const lat0 = pts.reduce((sum, point) => sum + point[0], 0) / pts.length;
  const mlat = 111132.954;
  const mlon = 111132.954 * Math.cos((lat0 * Math.PI) / 180);
  let sum = 0;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const x1 = pts[i][1] * mlon;
    const y1 = pts[i][0] * mlat;
    const x2 = pts[i + 1][1] * mlon;
    const y2 = pts[i + 1][0] * mlat;
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

export function formatAreaM2(area) {
  const value = Number(area);
  if (!Number.isFinite(value) || value <= 0) return "0㎡";
  const rounded = value >= 100 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${rounded.toLocaleString("ko-KR")}㎡`;
}

export function ringCentroid(ring) {
  const pts = openRing(ring);
  if (!pts.length) return null;
  if (pts.length < 3) {
    return { lat: pts[0][0], lon: pts[0][1] };
  }
  const closed = closeRing(pts);
  let area2 = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < closed.length - 1; i += 1) {
    const [y1, x1] = closed[i];
    const [y2, x2] = closed[i + 1];
    const cross = x1 * y2 - x2 * y1;
    area2 += cross;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  }
  if (Math.abs(area2) < 1e-18) {
    return {
      lat: pts.reduce((sum, point) => sum + point[0], 0) / pts.length,
      lon: pts.reduce((sum, point) => sum + point[1], 0) / pts.length,
    };
  }
  return { lon: cx / (3 * area2), lat: cy / (3 * area2) };
}

export function makeDrawnId() {
  return `z${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function normalizeDrawnPolygon(raw) {
  if (!raw || typeof raw !== "object") return null;
  const source = raw.ring || raw.vertices || raw.path || raw.coords;
  const ring = openRing(Array.isArray(source) ? source : []);
  if (ring.length < 3) return null;
  const name = String(raw.name || raw.label || "").trim().slice(0, 40);
  const id = String(raw.id || "").trim() || makeDrawnId();
  return { id, name, ring };
}

export function parseDrawnPolygons(json) {
  let data = json;
  if (typeof json === "string") {
    const text = json.trim();
    if (!text) return { polygons: [], draft: [] };
    try {
      data = JSON.parse(text);
    } catch (err) {
      return { polygons: [], draft: [] };
    }
  }
  if (!data || typeof data !== "object") return { polygons: [], draft: [] };
  const list = Array.isArray(data) ? data : data.polygons;
  const polygons = (Array.isArray(list) ? list : []).map(normalizeDrawnPolygon).filter(Boolean);
  const draft = openRing(data.draft || []);
  return { polygons, draft };
}

export function serializeDrawnPolygons(polygons, draft = []) {
  return `${JSON.stringify({
    v: 1,
    polygons: (polygons || []).map((item) => ({
      id: item.id,
      name: item.name || "",
      ring: openRing(item.ring),
    })),
    draft: openRing(draft),
  }, null, 2)}\n`;
}

export function loadDrawnPolygons(storage) {
  const store = storage === undefined ? (typeof localStorage === "undefined" ? null : localStorage) : storage;
  if (!store || typeof store.getItem !== "function") return { polygons: [], draft: [] };
  try {
    return parseDrawnPolygons(store.getItem(DRAWN_POLYGONS_KEY) || "");
  } catch (err) {
    return { polygons: [], draft: [] };
  }
}

export function saveDrawnPolygons(polygons, draft = [], storage) {
  const store = storage === undefined ? (typeof localStorage === "undefined" ? null : localStorage) : storage;
  if (!store || typeof store.setItem !== "function") return false;
  try {
    store.setItem(DRAWN_POLYGONS_KEY, serializeDrawnPolygons(polygons, draft));
    return true;
  } catch (err) {
    return false;
  }
}

export function findDrawnPolygonAt(lat, lon, polygons) {
  const list = polygons || [];
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (pointInPolygon(Number(lat), Number(lon), list[i].ring)) return list[i];
  }
  return null;
}


export const BRANCH_LABEL_FONT = 14;
export const BRANCH_LABEL_PAD_X = 10;
export const BRANCH_LABEL_H = 24;
export const BRANCH_LABEL_NUDGES = [
  [0, 0], [0, -12], [0, 12], [0, -22], [0, 22], [0, -34], [0, 34],
  [-16, 0], [16, 0], [-16, -12], [16, -12], [-16, 12], [16, 12],
  [-16, -34], [16, -34], [-16, 34], [16, 34],
];

export function branchLabelMetrics(name) {
  const text = String(name || "");
  const width = Math.ceil(Math.max(24, text.length * BRANCH_LABEL_FONT + BRANCH_LABEL_PAD_X * 2));
  return { width, height: BRANCH_LABEL_H };
}

export function labelBoxAt(name, cx, cy) {
  const { width, height } = branchLabelMetrics(name);
  return { x: cx - width / 2, y: cy - height / 2, w: width, h: height, name };
}

export function boxesOverlap(a, b, gap = 3) {
  if (!a || !b) return false;
  return a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;
}

export function pickBranchLabels(candidates, obstacles, nudges = BRANCH_LABEL_NUDGES) {
  const sorted = (candidates || []).slice().sort((a, b) => {
    const len = (b.length || 0) - (a.length || 0);
    if (len) return len;
    return String(a.name).localeCompare(String(b.name), "ko");
  });
  const blocked = (obstacles || []).slice();
  const placed = [];
  for (const item of sorted) {
    let chosen = null;
    for (const [dx, dy] of nudges) {
      const box = labelBoxAt(item.name, item.x + dx, item.y + dy);
      if (blocked.some((other) => boxesOverlap(box, other))) continue;
      chosen = {
        name: item.name,
        x: item.x + dx,
        y: item.y + dy,
        dx,
        dy,
        length: item.length || 0,
        lat: item.lat,
        lon: item.lon,
        box,
      };
      break;
    }
    if (!chosen) continue;
    placed.push(chosen);
    blocked.push(chosen.box);
  }
  return placed;
}

export function offsetLatLon(lat, lon, dx, dy, zoom) {
  const z = zoom == null ? 16 : zoom;
  const start = mercatorXY(lat, lon, z);
  return mercatorToLatLon(start.x + dx, start.y + dy, z);
}

export function mercatorXY(lat, lon, zoom) {
  const scale = 256 * 2 ** zoom;
  const x = (lon + 180) / 360 * scale;
  const s = Math.sin(lat * Math.PI / 180);
  const y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale;
  return { x, y };
}

export function mercatorToLatLon(x, y, zoom) {
  const scale = 256 * 2 ** zoom;
  const lon = x / scale * 360 - 180;
  const n = Math.PI - 2 * Math.PI * y / scale;
  const lat = 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lon };
}

export function clusterBranchCandidates(items, radiusM = 90) {
  const sorted = (items || []).slice().sort((a, b) => (b.length || 0) - (a.length || 0));
  const kept = [];
  for (const item of sorted) {
    const dup = kept.some((prev) => {
      if (prev.name !== item.name) return false;
      const midLat = ((prev.lat + item.lat) / 2) * Math.PI / 180;
      const dy = (item.lat - prev.lat) * 111320;
      const dx = (item.lon - prev.lon) * 111320 * Math.cos(midLat);
      return Math.hypot(dx, dy) < radiusM;
    });
    if (!dup) kept.push(item);
  }
  return kept;
}
