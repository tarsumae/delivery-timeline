// Administrative-district overlay for the combined delivery territory.
// GeoJSON rings are [lon, lat]. Naver LatLng is (lat, lon).

import {
  findDrawnPolygonAt,
  formatAreaM2,
  makeDrawnId,
  openRing as openDrawnRing,
  parseDrawnPolygons,
  polygonAreaM2,
  ringCentroid as drawnRingCentroid,
} from "./timeline.js";
import { bindDongPwa } from "./dong-pwa.js";
import { addDongMemoText, bindDongMemoUi } from "./dong-memo.js";
import { bindDongPinUi, dongSearchPinsVisible, rememberDongSearchPin } from "./dong-pins.js";

export const DISTRICT_ORDER = [
  "매탄1동",
  "매탄2동",
  "매탄3동",
  "매탄4동",
  "원천동",
  "영통1동",
  "영통2동",
  "영통3동",
  "광교1동",
  "광교2동",
  "우만2동",
  "인계동",
];

export const DISTRICT_STYLE = {
  매탄1동: { fill: "#F4A6A6", stroke: "#C62828", label: "매탄1동" },
  매탄2동: { fill: "#F0C48A", stroke: "#E65100", label: "매탄2동" },
  매탄3동: { fill: "#D5D48A", stroke: "#827717", label: "매탄3동" },
  매탄4동: { fill: "#A8D5A2", stroke: "#2E7D32", label: "매탄4동" },
  원천동: { fill: "#8FCBE0", stroke: "#0277BD", label: "원천동" },
  영통1동: { fill: "#8AA4E0", stroke: "#283593", label: "영통1동" },
  영통2동: { fill: "#B39DDB", stroke: "#4527A0", label: "영통2동" },
  영통3동: { fill: "#E0A0C8", stroke: "#AD1457", label: "영통3동" },
  광교1동: { fill: "#7EC8C3", stroke: "#00695C", label: "광교1동(이의동)" },
  광교2동: { fill: "#F2D36B", stroke: "#F57F17", label: "광교2동" },
  우만2동: { fill: "#C4B09A", stroke: "#5D4037", label: "우만2동" },
  인계동: { fill: "#B0B0B0", stroke: "#424242", label: "인계동" },
};

export const DEFAULT_FILL_OPACITY = 0.32;
export const FILL_OPACITY_STEP_PERCENT = 5;
export const MIN_FILL_OPACITY_PERCENT = 0;
export const MAX_FILL_OPACITY_PERCENT = 100;
export const DONG_FILL_OPACITY_KEY = "delivery-timeline.v1.dong-fill-opacity";

export function shortDongName(admNm) {
  const text = String(admNm || "").trim();
  if (!text) return "";
  const parts = text.split(/\s+/);
  return parts[parts.length - 1];
}

export function lonLatToLatLng(coord) {
  return { lat: Number(coord[1]), lon: Number(coord[0]) };
}

export function ringsFromGeometry(geometry) {
  if (!geometry || !geometry.coordinates) return [];
  if (geometry.type === "Polygon") {
    return geometry.coordinates.map((ring) => ring.map(lonLatToLatLng));
  }
  if (geometry.type === "MultiPolygon") {
    return geometry.coordinates.flatMap((poly) => poly.map((ring) => ring.map(lonLatToLatLng)));
  }
  return [];
}

export function openRing(ring) {
  if (!ring || ring.length < 2) return ring || [];
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first.lat === last.lat && first.lon === last.lon) return ring.slice(0, -1);
  return ring.slice();
}

export function pointInRing(lat, lon, ring) {
  const pts = openRing(ring);
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const yi = pts[i].lat;
    const yj = pts[j].lat;
    const xi = pts[i].lon;
    const xj = pts[j].lon;
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 0.0) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export const ADDRESS_SEARCH_MISS = "주소를 찾지 못했어요. 동 이름과 번지를 함께 입력해 보세요.";
export const ADDRESS_SEARCH_ZOOM = 17;
export const DONG_LEGAL_ALIASES = [
  ["매탄1동", "매탄동"],
  ["매탄2동", "매탄동"],
  ["매탄3동", "매탄동"],
  ["매탄4동", "매탄동"],
  ["영통1동", "영통동"],
  ["영통2동", "영통동"],
  ["영통3동", "영통동"],
  ["우만2동", "우만동"],
  ["광교1동", "이의동"],
  ["광교2동", "하동"],
];

const OTHER_REGION_RE = /(서울|부산|대구|인천|광주|대전|울산|세종|강원|충북|충남|전북|전남|경북|경남|제주|충청|전라|경상)/;
const SUWON_HINT_RE = /(경기도|수원시|수원|영통구|팔달구|권선구|장안구)/;
const PALDAL_DONG_RE = /(인계동|우만2동|우만동)/;

export function normalizeSpokenAddress(raw) {
  let text = String(raw || "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  text = text.replace(/[－–—]/g, "-");
  text = text.replace(/(\d+)\s*다시\s*(\d+)/g, "$1-$2");
  text = text.replace(/(\d+)\s*의\s*(\d+)/g, "$1-$2");
  text = text.replace(/(\d+)\s*-\s*(\d+)/g, "$1-$2");
  text = text.replace(/(\d+)\s*번지/g, "$1");
  return text.replace(/\s+/g, " ").trim();
}

export function applyDongLegalAliases(query) {
  let text = String(query || "");
  for (const [from, to] of DONG_LEGAL_ALIASES) {
    text = text.split(from).join(to);
  }
  return text;
}

export function queryMentionsOtherRegion(query) {
  const text = String(query || "");
  if (SUWON_HINT_RE.test(text)) return false;
  return OTHER_REGION_RE.test(text);
}

export function queryHasCityPrefix(query) {
  return SUWON_HINT_RE.test(String(query || "")) || queryMentionsOtherRegion(query);
}

export function deliveryGuForQuery(query) {
  return PALDAL_DONG_RE.test(String(query || "")) ? "팔달구" : "영통구";
}

export function buildAddressSearchQueries(raw) {
  const normalized = normalizeSpokenAddress(raw);
  if (!normalized) return [];
  const aliased = applyDongLegalAliases(normalized);
  const queries = [];
  const add = (value) => {
    const text = String(value || "").replace(/\s+/g, " ").trim();
    if (text && !queries.includes(text)) queries.push(text);
  };
  if (queryHasCityPrefix(normalized) || queryMentionsOtherRegion(normalized)) {
    add(normalized);
    if (aliased !== normalized) add(aliased);
    return queries;
  }
  const gu = deliveryGuForQuery(`${normalized} ${aliased}`);
  add(`경기도 수원시 ${gu} ${normalized}`);
  if (aliased !== normalized) add(`경기도 수원시 ${gu} ${aliased}`);
  add(`경기도 수원시 ${normalized}`);
  if (aliased !== normalized) add(`경기도 수원시 ${aliased}`);
  add(normalized);
  if (aliased !== normalized) add(aliased);
  return queries;
}

export function shortenDisplayAddress(address) {
  let text = String(address || "").replace(/\s+/g, " ").trim();
  text = text.replace(/^대한민국\s*/, "");
  text = text.replace(/^경기도\s*/, "");
  text = text.replace(/^수원시\s*/, "");
  return text.trim();
}

export function shortJibunAddress(address) {
  const text = shortenDisplayAddress(address).replace(/^(영통구|팔달구|권선구|장안구)\s*/, "").trim();
  const lot = text.match(/^(.+?(?:동|리|가)\s*산?\s*\d+(?:-\d+)?)/);
  return lot ? lot[1].replace(/\s+/g, " ").trim() : text;
}

export function requestedLotNumber(query) {
  const text = normalizeSpokenAddress(query);
  if (!text) return "";
  const dongLot = text.match(/(?:[가-힣0-9]+(?:동|리|가))\s*산?\s*(\d+(?:-\d+)?)/);
  if (dongLot) return dongLot[1];
  const roadLot = text.match(/(?:로|길)\s+(\d+(?:-\d+)?)(?:\s|$)/);
  if (roadLot) return roadLot[1];
  const trailing = text.match(/(\d+(?:-\d+)?)\s*$/);
  return trailing ? trailing[1] : "";
}

export function addressHasLotNumber(item, lot) {
  const number = String(lot || "").trim();
  if (!number) return true;
  const hay = `${(item && item.jibunAddress) || ""} ${(item && item.roadAddress) || ""}`;
  const escaped = number.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^0-9])${escaped}(?:[^0-9]|$)`).test(hay);
}

export function geocodeAddressPoint(item) {
  const lon = Number(item && item.x);
  const lat = Number(item && item.y);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat, lon };
}

export function districtContainingPoint(lat, lon, districts) {
  for (const district of districts || []) {
    for (const ring of district.rings || []) {
      if (pointInRing(lat, lon, ring)) return district;
    }
  }
  return null;
}

function addressHaystack(item) {
  return `${(item && item.jibunAddress) || ""} ${(item && item.roadAddress) || ""}`;
}

function queryDongHints(query) {
  const text = `${normalizeSpokenAddress(query)} ${applyDongLegalAliases(query)}`;
  const hints = [];
  const names = [
    "매탄동", "원천동", "영통동", "이의동", "하동", "우만동", "인계동",
    "매탄1동", "매탄2동", "매탄3동", "매탄4동",
    "영통1동", "영통2동", "영통3동", "우만2동", "광교1동", "광교2동",
  ];
  for (const name of names) {
    if (text.includes(name) && !hints.includes(name)) hints.push(name);
  }
  return hints;
}

export function pickBestGeocodeAddress(addresses, districts, query) {
  const lot = requestedLotNumber(query);
  const rows = [];
  for (const item of addresses || []) {
    if (!addressHasLotNumber(item, lot)) continue;
    const point = geocodeAddressPoint(item);
    if (!point) continue;
    const district = districtContainingPoint(point.lat, point.lon, districts);
    rows.push({ item, point, district, inside: !!district });
  }
  if (!rows.length) return null;
  const inside = rows.filter((row) => row.inside);
  const pool = inside.length ? inside : rows;
  const hints = queryDongHints(query);
  if (hints.length) {
    const matched = pool.find((row) => hints.some((name) => addressHaystack(row.item).includes(name)));
    if (matched) return matched;
  }
  return pool[0];
}

export function geocodeStatusOk(status) {
  if (status === 200 || status === "OK" || status === "ok") return true;
  if (typeof naver !== "undefined" && naver.maps && naver.maps.Service && naver.maps.Service.Status) {
    return status === naver.maps.Service.Status.OK;
  }
  return false;
}

export function speechRecognitionSupported(root) {
  const host = root === undefined ? (typeof window === "undefined" ? null : window) : root;
  if (!host) return false;
  return typeof host.SpeechRecognition === "function" || typeof host.webkitSpeechRecognition === "function";
}

export function speechRecognitionCtor(root) {
  const host = root === undefined ? (typeof window === "undefined" ? null : window) : root;
  if (!host) return null;
  return host.SpeechRecognition || host.webkitSpeechRecognition || null;
}

export const VOICE_SEARCH_TONE_GAP_MS = 28;
export const VOICE_SEARCH_TONE_ATTACK_MS = 12;
export const VOICE_SEARCH_TONE_RELEASE_MS = 28;
export const VOICE_SEARCH_TONE_MAX_PEAK = 0.92;
export const VOICE_SEARCH_HTML_VOLUME = 1;
export const VOICE_SEARCH_TONE_DELAY_MS = 90;
export const VOICE_SEARCH_ANDROID_TONE_DELAY_MS = 320;
export const VOICE_SEARCH_POSITIVE_TONES = [
  { freq: 880, durationMs: 90, gain: 0.86 },
  { freq: 1319, durationMs: 140, gain: 0.88 },
];
export const VOICE_SEARCH_NEGATIVE_TONES = [
  { freq: 494, durationMs: 120, gain: 0.88 },
  { freq: 330, durationMs: 180, gain: 0.9 },
];

export function voiceSearchToneNotes(kind) {
  const source = kind === "positive"
    ? VOICE_SEARCH_POSITIVE_TONES
    : kind === "negative"
      ? VOICE_SEARCH_NEGATIVE_TONES
      : [];
  return source.map((note) => ({ ...note }));
}

export function voiceSearchToneKind(outcome) {
  const value = String(outcome || "");
  if (value === "found") return "positive";
  if (value === "miss" || value === "failed" || value === "unrecognized") return "negative";
  return "";
}

export function speechErrorVoiceOutcome(error, cancelled) {
  if (cancelled) return "cancelled";
  if (String(error || "") === "aborted") return "cancelled";
  return "unrecognized";
}

export function voiceSearchTonePeak(gain) {
  return Math.min(VOICE_SEARCH_TONE_MAX_PEAK, Math.max(0.08, Number(gain) || 0.86));
}

export function voiceSearchToneDelayMs(userAgent) {
  return /Android/i.test(String(userAgent || ""))
    ? VOICE_SEARCH_ANDROID_TONE_DELAY_MS
    : VOICE_SEARCH_TONE_DELAY_MS;
}

function triangleSample(phase) {
  const wrapped = phase - Math.floor(phase);
  return wrapped < 0.5 ? 4 * wrapped - 1 : 3 - 4 * wrapped;
}

function writeAscii(view, offset, text) {
  for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
}

export function encodeVoiceSearchToneWav(kind, sampleRate = 22050) {
  const notes = voiceSearchToneNotes(kind);
  const rate = Math.max(8000, Math.round(Number(sampleRate) || 22050));
  if (!notes.length) return new Uint8Array();
  const gapSamples = Math.round((VOICE_SEARCH_TONE_GAP_MS / 1000) * rate);
  let totalSamples = 0;
  for (let i = 0; i < notes.length; i += 1) {
    totalSamples += Math.max(1, Math.round((notes[i].durationMs / 1000) * rate));
    if (i < notes.length - 1) totalSamples += gapSamples;
  }
  const dataSize = totalSamples * 2;
  const bytes = new Uint8Array(44 + dataSize);
  const view = new DataView(bytes.buffer);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let n = 0; n < notes.length; n += 1) {
    const note = notes[n];
    const count = Math.max(1, Math.round((note.durationMs / 1000) * rate));
    const attack = Math.max(1, Math.round((VOICE_SEARCH_TONE_ATTACK_MS / 1000) * rate));
    const release = Math.max(1, Math.round((VOICE_SEARCH_TONE_RELEASE_MS / 1000) * rate));
    const peak = voiceSearchTonePeak(note.gain);
    for (let i = 0; i < count; i += 1) {
      let env = peak;
      if (i < attack) env = peak * (i / attack);
      else if (i > count - release) env = peak * ((count - i) / release);
      const sample = triangleSample((note.freq * i) / rate) * env;
      const clipped = Math.max(-1, Math.min(1, sample));
      view.setInt16(offset, Math.round(clipped * 32767), true);
      offset += 2;
    }
    if (n < notes.length - 1) {
      for (let i = 0; i < gapSamples; i += 1) {
        view.setInt16(offset, 0, true);
        offset += 2;
      }
    }
  }
  return bytes;
}

export function encodeSilentWav(durationMs = 40, sampleRate = 22050) {
  const rate = Math.max(8000, Math.round(Number(sampleRate) || 22050));
  const samples = Math.max(1, Math.round((Math.max(1, Number(durationMs) || 40) / 1000) * rate));
  const dataSize = samples * 2;
  const bytes = new Uint8Array(44 + dataSize);
  const view = new DataView(bytes.buffer);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);
  return bytes;
}

export function searchResultView(picked, drawnPolygons) {
  if (!picked || !picked.item || !picked.point) {
    return {
      ok: false,
      road: "",
      jibun: "",
      dongLabel: "",
      dongColor: "",
      zoneName: "",
      miss: ADDRESS_SEARCH_MISS,
    };
  }
  const roadFull = String(picked.item.roadAddress || "").trim();
  const jibunFull = String(picked.item.jibunAddress || "").trim();
  const road = shortenDisplayAddress(roadFull) || shortenDisplayAddress(jibunFull) || "주소";
  const jibunShort = shortJibunAddress(jibunFull);
  const district = picked.district || null;
  const zone = findDrawnPolygonAt(picked.point.lat, picked.point.lon, drawnPolygons || []);
  return {
    ok: true,
    road,
    jibun: jibunShort ? `지번) ${jibunShort}` : "",
    copyRoad: roadFull || road,
    copyJibun: jibunFull || jibunShort,
    dongLabel: district ? (district.label || district.name) : "배송권역 밖",
    dongColor: district ? district.stroke : "#6F675F",
    zoneName: zone ? (String(zone.name || "").trim() || "그린 구역") : "",
    miss: "",
    lat: picked.point.lat,
    lon: picked.point.lon,
  };
}

export function searchCopyText(view, kind = "road") {
  if (!view || !view.ok) return "";
  if (kind === "jibun") return String(view.copyJibun || view.jibun || "").replace(/^지번\)\s*/, "").trim();
  return String(view.copyRoad || view.road || "").trim();
}

export function ringCentroid(ring) {
  const pts = openRing(ring);
  if (!pts.length) return null;
  let lat = 0;
  let lon = 0;
  for (const p of pts) {
    lat += p.lat;
    lon += p.lon;
  }
  return { lat: lat / pts.length, lon: lon / pts.length };
}

export function labelPoint(ring) {
  const pts = openRing(ring);
  if (pts.length < 3) return ringCentroid(ring);
  const centroid = ringCentroid(pts);
  if (centroid && pointInRing(centroid.lat, centroid.lon, pts)) return centroid;

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const p of pts) {
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
    minLon = Math.min(minLon, p.lon);
    maxLon = Math.max(maxLon, p.lon);
  }
  const mid = { lat: (minLat + maxLat) / 2, lon: (minLon + maxLon) / 2 };
  if (pointInRing(mid.lat, mid.lon, pts)) return mid;

  for (let i = 1; i <= 8; i += 1) {
    for (let j = 1; j <= 8; j += 1) {
      const lat = minLat + ((maxLat - minLat) * i) / 9;
      const lon = minLon + ((maxLon - minLon) * j) / 9;
      if (pointInRing(lat, lon, pts)) return { lat, lon };
    }
  }
  return pts[0];
}

export function collectBounds(districts) {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const district of districts) {
    for (const ring of district.rings) {
      for (const p of ring) {
        minLat = Math.min(minLat, p.lat);
        maxLat = Math.max(maxLat, p.lat);
        minLon = Math.min(minLon, p.lon);
        maxLon = Math.max(maxLon, p.lon);
      }
    }
  }
  if (!Number.isFinite(minLat)) return null;
  return { minLat, maxLat, minLon, maxLon };
}

// Separate from the timeline page so drawing here cannot overwrite saved zones.
export const DONG_DRAWN_POLYGONS_KEY = "delivery-timeline.v1.dong-drawn-polygons";

// Dark strokes stay distinct from the pastel administrative-district fills.
export const DEFAULT_ZONE_COLOR = "#0F766E";
export const ZONE_COLORS = [
  { color: "#0F766E", stroke: "#115E59", label: "청록" },
  { color: "#1D4ED8", stroke: "#1E40AF", label: "파랑" },
  { color: "#9F1239", stroke: "#881337", label: "자주" },
  { color: "#A16207", stroke: "#854D0E", label: "황토" },
  { color: "#6B21A8", stroke: "#581C87", label: "보라" },
  { color: "#111827", stroke: "#030712", label: "검정" },
];

const ZONE_COLOR_BY_HEX = new Map(ZONE_COLORS.map((item) => [item.color, item]));

export function normalizeZoneColor(value) {
  const hex = String(value || "").trim().toUpperCase();
  const withHash = hex.startsWith("#") ? hex : `#${hex}`;
  return ZONE_COLOR_BY_HEX.has(withHash) ? withHash : DEFAULT_ZONE_COLOR;
}

export function zoneColorStyle(value) {
  return ZONE_COLOR_BY_HEX.get(normalizeZoneColor(value)) || ZONE_COLOR_BY_HEX.get(DEFAULT_ZONE_COLOR);
}

function rawDongPolygonList(json) {
  let data = json;
  if (typeof json === "string") {
    const text = json.trim();
    if (!text) return [];
    try {
      data = JSON.parse(text);
    } catch (err) {
      return [];
    }
  }
  if (!data || typeof data !== "object") return [];
  const list = Array.isArray(data) ? data : data.polygons;
  return Array.isArray(list) ? list : [];
}

export function attachDongPolygonColors(polygons, rawJson) {
  const rawList = rawDongPolygonList(rawJson);
  const colorsById = new Map();
  const colorsInOrder = [];
  for (const raw of rawList) {
    if (!raw || typeof raw !== "object") continue;
    const source = raw.ring || raw.vertices || raw.path || raw.coords;
    if (openDrawnRing(Array.isArray(source) ? source : []).length < 3) continue;
    const color = normalizeZoneColor(raw.color);
    colorsInOrder.push(color);
    const id = String(raw.id || "").trim();
    if (id) colorsById.set(id, color);
  }
  return (polygons || []).map((polygon, index) => ({
    ...polygon,
    color: colorsById.has(polygon.id) ? colorsById.get(polygon.id) : (colorsInOrder[index] || DEFAULT_ZONE_COLOR),
  }));
}

export function normalizeLabelPos(value) {
  let lat;
  let lon;
  if (Array.isArray(value) && value.length >= 2) {
    lat = Number(value[0]);
    lon = Number(value[1]);
  } else if (value && typeof value === "object") {
    lat = Number(value.lat);
    lon = Number(value.lon != null ? value.lon : value.lng);
  } else {
    return null;
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return [lat, lon];
}

export function attachDongPolygonLabelPos(polygons, rawJson) {
  const rawList = rawDongPolygonList(rawJson);
  const posById = new Map();
  const posInOrder = [];
  for (const raw of rawList) {
    if (!raw || typeof raw !== "object") continue;
    const source = raw.ring || raw.vertices || raw.path || raw.coords;
    if (openDrawnRing(Array.isArray(source) ? source : []).length < 3) continue;
    const labelPos = normalizeLabelPos(raw.labelPos || raw.label_pos);
    posInOrder.push(labelPos);
    const id = String(raw.id || "").trim();
    if (id) posById.set(id, labelPos);
  }
  return (polygons || []).map((polygon, index) => {
    const labelPos = posById.has(polygon.id) ? posById.get(polygon.id) : posInOrder[index];
    if (!labelPos) return { ...polygon };
    return { ...polygon, labelPos };
  });
}

export function zoneLabelPoint(polygon) {
  const saved = normalizeLabelPos(polygon && polygon.labelPos);
  if (saved) return { lat: saved[0], lon: saved[1] };
  return drawnRingCentroid(polygon && polygon.ring);
}

export function canMoveZoneLabel(polygon, selectedId, drawing, hidden) {
  return !!(
    polygon &&
    polygon.name &&
    polygon.id === selectedId &&
    !drawing &&
    !hidden
  );
}

export function parseDongDrawnPolygons(json) {
  const parsed = parseDrawnPolygons(json);
  return {
    polygons: attachDongPolygonLabelPos(attachDongPolygonColors(parsed.polygons, json), json),
    draft: parsed.draft,
  };
}

export function serializeDongDrawnPolygons(polygons, draft = []) {
  return `${JSON.stringify({
    v: 1,
    polygons: (polygons || []).map((item) => {
      const saved = {
        id: item.id,
        name: item.name || "",
        color: normalizeZoneColor(item.color),
        ring: openDrawnRing(item.ring),
      };
      const labelPos = normalizeLabelPos(item.labelPos);
      if (labelPos) saved.labelPos = labelPos;
      return saved;
    }),
    draft: openDrawnRing(draft),
  }, null, 2)}\n`;
}

export function loadDongDrawnPolygons(storage) {
  const store = storage === undefined ? (typeof localStorage === "undefined" ? null : localStorage) : storage;
  if (!store || typeof store.getItem !== "function") return { polygons: [], draft: [] };
  try {
    return parseDongDrawnPolygons(store.getItem(DONG_DRAWN_POLYGONS_KEY) || "");
  } catch (err) {
    return { polygons: [], draft: [] };
  }
}

export function saveDongDrawnPolygons(polygons, draft = [], storage) {
  const store = storage === undefined ? (typeof localStorage === "undefined" ? null : localStorage) : storage;
  if (!store || typeof store.setItem !== "function") return false;
  try {
    store.setItem(DONG_DRAWN_POLYGONS_KEY, serializeDongDrawnPolygons(polygons, draft));
    return true;
  } catch (err) {
    return false;
  }
}

export const DONG_SHARE_COORD_DIGITS = 5;
export const DONG_SHARE_HASH_PREFIX = "z=";
export const DONG_SHARE_COPY_TOAST = "링크를 복사했어요. 폴드5에서 열면 그린 구역이 그대로 보여요.";

export function roundDongShareCoord(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const factor = 10 ** DONG_SHARE_COORD_DIGITS;
  return Math.round(n * factor) / factor;
}

function roundDongSharePoint(point) {
  if (!Array.isArray(point) || point.length < 2) return null;
  const lat = roundDongShareCoord(point[0]);
  const lon = roundDongShareCoord(point[1]);
  if (lat == null || lon == null) return null;
  return [lat, lon];
}

export function compactDongSharePayload(polygons) {
  const zones = [];
  for (const item of polygons || []) {
    const ring = openDrawnRing(item && item.ring)
      .map(roundDongSharePoint)
      .filter(Boolean);
    if (ring.length < 3) continue;
    const color = normalizeZoneColor(item && item.color);
    const colorIndex = Math.max(0, ZONE_COLORS.findIndex((entry) => entry.color === color));
    const row = [String((item && item.name) || "").trim().slice(0, 40), colorIndex, ring];
    const labelPos = normalizeLabelPos(item && item.labelPos);
    const roundedLabel = labelPos ? roundDongSharePoint(labelPos) : null;
    if (roundedLabel) row.push(roundedLabel);
    zones.push(row);
  }
  return { v: 1, z: zones };
}

export function serializeDongSharePayload(polygons) {
  return JSON.stringify(compactDongSharePayload(polygons));
}

export function polygonsFromDongSharePayload(data) {
  let payload = data;
  if (typeof data === "string") {
    const text = data.trim();
    if (!text) return [];
    try {
      payload = JSON.parse(text);
    } catch (err) {
      return [];
    }
  }
  if (!payload || typeof payload !== "object") return [];
  if (Array.isArray(payload.polygons) || Array.isArray(payload)) {
    return parseDongDrawnPolygons(payload).polygons;
  }
  const rows = Array.isArray(payload.z) ? payload.z : [];
  const polygons = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 3) continue;
    const ring = openDrawnRing(Array.isArray(row[2]) ? row[2] : [])
      .map(roundDongSharePoint)
      .filter(Boolean);
    if (ring.length < 3) continue;
    const colorIndex = Number(row[1]);
    const color = ZONE_COLORS[colorIndex] ? ZONE_COLORS[colorIndex].color : DEFAULT_ZONE_COLOR;
    const polygon = {
      id: makeDrawnId(),
      name: String(row[0] || "").trim().slice(0, 40),
      color,
      ring,
    };
    const labelPos = normalizeLabelPos(row[3]);
    const roundedLabel = labelPos ? roundDongSharePoint(labelPos) : null;
    if (roundedLabel) polygon.labelPos = roundedLabel;
    polygons.push(polygon);
  }
  return polygons;
}

export function bytesToBase64Url(bytes) {
  const list = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  let binary = "";
  for (let i = 0; i < list.length; i += 1) binary += String.fromCharCode(list[i]);
  const base64 = typeof btoa === "function"
    ? btoa(binary)
    : Buffer.from(list).toString("base64");
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlToBytes(text) {
  const raw = String(text || "").replace(/-/g, "+").replace(/_/g, "/");
  if (!raw) return new Uint8Array();
  const padded = raw + "=".repeat((4 - (raw.length % 4)) % 4);
  const binary = typeof atob === "function"
    ? atob(padded)
    : Buffer.from(padded, "base64").toString("binary");
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

async function transformBytes(bytes, stream) {
  const blob = new Blob([bytes]);
  const piped = blob.stream().pipeThrough(stream);
  return new Uint8Array(await new Response(piped).arrayBuffer());
}

export async function deflateDongShareBytes(bytes) {
  if (typeof CompressionStream !== "function") return null;
  try {
    return await transformBytes(bytes, new CompressionStream("deflate-raw"));
  } catch (err) {
    return null;
  }
}

export async function inflateDongShareBytes(bytes) {
  if (typeof DecompressionStream !== "function") return null;
  try {
    return await transformBytes(bytes, new DecompressionStream("deflate-raw"));
  } catch (err) {
    return null;
  }
}

export async function encodeDongShareHash(polygons, options = {}) {
  const json = serializeDongSharePayload(polygons);
  const bytes = new TextEncoder().encode(json);
  const allowCompress = options.compress !== false;
  if (allowCompress) {
    const packed = await deflateDongShareBytes(bytes);
    if (packed && packed.length) {
      return `${DONG_SHARE_HASH_PREFIX}d.${bytesToBase64Url(packed)}`;
    }
  }
  return `${DONG_SHARE_HASH_PREFIX}r.${bytesToBase64Url(bytes)}`;
}

export function readDongShareHash(hash) {
  const text = String(hash || "").replace(/^#/, "").trim();
  if (!text.startsWith(DONG_SHARE_HASH_PREFIX)) return null;
  const body = text.slice(DONG_SHARE_HASH_PREFIX.length);
  return body || null;
}

export async function decodeDongShareHash(hash) {
  const body = readDongShareHash(hash);
  if (!body) return [];
  const dotted = body.indexOf(".");
  const mode = dotted > 0 ? body.slice(0, dotted) : "r";
  const encoded = dotted > 0 ? body.slice(dotted + 1) : body;
  let bytes;
  try {
    bytes = base64UrlToBytes(encoded);
  } catch (err) {
    return [];
  }
  if (!bytes.length) return [];
  let jsonBytes = bytes;
  if (mode === "d") {
    const inflated = await inflateDongShareBytes(bytes);
    if (!inflated) return [];
    jsonBytes = inflated;
  }
  try {
    return polygonsFromDongSharePayload(new TextDecoder().decode(jsonBytes));
  } catch (err) {
    return [];
  }
}

export function buildDongShareUrl(pageHref, hash) {
  const url = new URL(String(pageHref || ""), "https://tarsumae.github.io/delivery-timeline/dong.html");
  const body = String(hash || "").replace(/^#/, "");
  url.hash = body;
  return url.toString();
}

export function dongSharePolygonsEqual(left, right) {
  return serializeDongSharePayload(left) === serializeDongSharePayload(right);
}

export function dongShareOpenPlan(localPolygons, sharedPolygons) {
  const local = localPolygons || [];
  const shared = sharedPolygons || [];
  if (!shared.length) {
    return { mode: "local", polygons: local, save: false, banner: false };
  }
  if (!local.length) {
    return { mode: "shared-saved", polygons: shared, save: true, banner: false };
  }
  if (dongSharePolygonsEqual(local, shared)) {
    return { mode: "shared-same", polygons: shared, save: false, banner: false };
  }
  return { mode: "shared-preview", polygons: shared, save: false, banner: true };
}

export function cloneDongDrawnState(polygons, draft = []) {
  const parsed = parseDongDrawnPolygons(serializeDongDrawnPolygons(polygons, draft));
  return { polygons: parsed.polygons, draft: parsed.draft };
}

// Hide is a view-only switch. Saved polygons stay in localStorage.
export function drawnZonesAreHidden(hidden, polygonCount) {
  return !!hidden && Number(polygonCount) > 0;
}

export function drawnHideButtonLabel(hidden) {
  return hidden ? "보이기" : "숨기기";
}

export function shouldSelectDrawnZone(hidden, drawing) {
  return !drawing && !hidden;
}

export function clampFillOpacity(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_FILL_OPACITY;
  return Math.min(1, Math.max(0, n));
}

export function fillOpacityPercent(opacity) {
  return Math.round(clampFillOpacity(opacity) * 100);
}

export function stepFillOpacity(opacity, direction) {
  const current = fillOpacityPercent(opacity);
  const step = FILL_OPACITY_STEP_PERCENT;
  const dir = Number(direction) < 0 ? -1 : 1;
  let next = current;
  if (dir > 0) {
    next = current % step === 0 ? current + step : Math.ceil(current / step) * step;
  } else {
    next = current % step === 0 ? current - step : Math.floor(current / step) * step;
  }
  next = Math.min(MAX_FILL_OPACITY_PERCENT, Math.max(MIN_FILL_OPACITY_PERCENT, next));
  return next / 100;
}

export function canDecreaseFillOpacity(opacity) {
  return fillOpacityPercent(opacity) > MIN_FILL_OPACITY_PERCENT;
}

export function canIncreaseFillOpacity(opacity) {
  return fillOpacityPercent(opacity) < MAX_FILL_OPACITY_PERCENT;
}

export function loadDongFillOpacity(storage) {
  const store = storage === undefined ? (typeof localStorage === "undefined" ? null : localStorage) : storage;
  if (!store || typeof store.getItem !== "function") return DEFAULT_FILL_OPACITY;
  try {
    const raw = store.getItem(DONG_FILL_OPACITY_KEY);
    if (raw == null || raw === "") return DEFAULT_FILL_OPACITY;
    return clampFillOpacity(raw);
  } catch (err) {
    return DEFAULT_FILL_OPACITY;
  }
}

export function saveDongFillOpacity(opacity, storage) {
  const store = storage === undefined ? (typeof localStorage === "undefined" ? null : localStorage) : storage;
  if (!store || typeof store.setItem !== "function") return false;
  try {
    store.setItem(DONG_FILL_OPACITY_KEY, String(clampFillOpacity(opacity)));
    return true;
  } catch (err) {
    return false;
  }
}

export function applyDistrictFillOpacity(shapes, opacity) {
  const fillOpacity = clampFillOpacity(opacity);
  for (const shape of shapes || []) {
    try {
      if (shape && typeof shape.setOptions === "function") {
        shape.setOptions({ fillOpacity });
      }
    } catch (err) {
      // Overlay updates can fail if the Naver map did not finish authenticating.
    }
  }
  return fillOpacity;
}

export function districtsFromGeoJSON(geojson) {
  const features = (geojson && geojson.features) || [];
  const byName = new Map();
  for (const feature of features) {
    const name = shortDongName(feature && feature.properties && feature.properties.adm_nm);
    if (!DISTRICT_STYLE[name]) continue;
    const rings = ringsFromGeometry(feature.geometry).filter((ring) => openRing(ring).length >= 3);
    if (!rings.length) continue;
    byName.set(name, {
      name,
      label: DISTRICT_STYLE[name].label,
      fill: DISTRICT_STYLE[name].fill,
      stroke: DISTRICT_STYLE[name].stroke,
      rings,
      labelAt: labelPoint(rings[0]),
    });
  }
  return DISTRICT_ORDER.map((name) => byName.get(name)).filter(Boolean);
}

function showNote(text) {
  const note = document.getElementById("note");
  if (!note) return;
  note.hidden = false;
  note.textContent = text;
}

function hideNote() {
  const note = document.getElementById("note");
  if (note) note.hidden = true;
}

function loadMaps(id) {
  return new Promise((resolve, reject) => {
    if (window.naver && window.naver.maps && window.naver.maps.Map) {
      resolve();
      return;
    }
    window.navermap_authFailure = function () {
      showNote("지도를 불러오지 못했습니다.");
    };
    const script = document.createElement("script");
    script.src = "https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=" + encodeURIComponent(id) + "&submodules=geocoder";
    script.async = true;
    script.onload = function () {
      resolve();
    };
    script.onerror = function () {
      reject(new Error("map"));
    };
    document.head.appendChild(script);
  });
}

function toNaverPath(ring) {
  return openRing(ring).map((p) => new naver.maps.LatLng(p.lat, p.lon));
}

export const DONG_MAP_RESIZE_RECHECKS_MS = [60, 240, 600];

export function readDongLayoutSize(win = globalThis, mapEl = null) {
  const view = win || {};
  const doc = view.document && view.document.documentElement;
  let width = Math.round((doc && doc.clientWidth) || view.innerWidth || 1);
  let height = Math.round((doc && doc.clientHeight) || view.innerHeight || 1);
  if (mapEl) {
    const containerWidth = Math.round(mapEl.clientWidth || 0);
    const containerHeight = Math.round(mapEl.clientHeight || 0);
    if (containerWidth > 1) width = containerWidth;
    if (containerHeight > 1) height = containerHeight;
  }
  return { width: Math.max(1, width), height: Math.max(1, height) };
}

export function dongMapSizeChanged(previous, next, tolerance = 1) {
  if (!next) return false;
  if (!previous) return true;
  return (
    Math.abs(Number(previous.width) - Number(next.width)) > tolerance ||
    Math.abs(Number(previous.height) - Number(next.height)) > tolerance
  );
}

export function readNaverMapSize(map) {
  if (!map || typeof map.getSize !== "function") return null;
  const size = map.getSize();
  if (!size) return null;
  const width = Number(size.width ?? size._width);
  const height = Number(size.height ?? size._height);
  if (!width || !height) return null;
  return { width, height };
}

function fillDongMapElement(mapEl) {
  if (!mapEl || !mapEl.style) return;
  mapEl.style.position = "absolute";
  mapEl.style.inset = "0";
  mapEl.style.left = "0";
  mapEl.style.top = "0";
  mapEl.style.right = "0";
  mapEl.style.bottom = "0";
  mapEl.style.width = "100%";
  mapEl.style.height = "100%";
}

function mapSize(mapEl) {
  fillDongMapElement(mapEl);
  const layout = readDongLayoutSize(typeof window !== "undefined" ? window : globalThis, mapEl);
  if (layout.width > 1 && layout.height > 1) {
    return new naver.maps.Size(layout.width, layout.height);
  }
  const rect = mapEl.getBoundingClientRect();
  return new naver.maps.Size(Math.max(1, Math.round(rect.width)), Math.max(1, Math.round(rect.height)));
}

function resizeMap(map, mapEl) {
  if (!map || !mapEl) return;
  fillDongMapElement(mapEl);
  const next = readDongLayoutSize(window, mapEl);
  const current = readNaverMapSize(map);
  if (!dongMapSizeChanged(current, next)) return;

  const center = typeof map.getCenter === "function" ? map.getCenter() : null;
  const zoom = typeof map.getZoom === "function" ? map.getZoom() : null;
  if (typeof map.setSize === "function") {
    map.setSize(new naver.maps.Size(next.width, next.height));
  } else if (typeof map.autoResize === "function") {
    map.autoResize();
  }
  if (center && typeof map.setCenter === "function") map.setCenter(center);
  if (zoom != null && typeof map.setZoom === "function") map.setZoom(zoom);
}

function bindDongMapResize(map, mapEl) {
  let frame = 0;
  let recheckTimers = [];
  const run = () => {
    resizeMap(map, mapEl);
  };
  const clearRechecks = () => {
    for (const timer of recheckTimers) clearTimeout(timer);
    recheckTimers = [];
  };
  const schedule = () => {
    if (frame) cancelAnimationFrame(frame);
    clearRechecks();
    frame = requestAnimationFrame(() => {
      frame = 0;
      run();
      recheckTimers = DONG_MAP_RESIZE_RECHECKS_MS.map((delay) => setTimeout(run, delay));
    });
  };

  window.addEventListener("resize", schedule);
  window.addEventListener("orientationchange", schedule);
  window.addEventListener("pageshow", schedule);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) schedule();
  });
  if (window.screen && window.screen.orientation && typeof window.screen.orientation.addEventListener === "function") {
    window.screen.orientation.addEventListener("change", schedule);
  }
  if (navigator.devicePosture && typeof navigator.devicePosture.addEventListener === "function") {
    navigator.devicePosture.addEventListener("change", schedule);
  }
  if (typeof ResizeObserver === "function") {
    new ResizeObserver(schedule).observe(document.documentElement);
    if (document.body) new ResizeObserver(schedule).observe(document.body);
    new ResizeObserver(schedule).observe(mapEl);
  }
  schedule();
}

function syncLabelVisibility(map, labels) {
  if (!map || !labels) return;
  const show = map.getZoom() >= 12;
  for (const marker of labels) marker.setMap(show ? map : null);
}

function fitDistricts(map, bounds) {
  if (!map || !bounds) return;
  const box = new naver.maps.LatLngBounds(
    new naver.maps.LatLng(bounds.minLat, bounds.minLon),
    new naver.maps.LatLng(bounds.maxLat, bounds.maxLon)
  );
  const pad = window.innerWidth < 720 ? 24 : 40;
  try {
    map.fitBounds(box, { top: pad + 52, right: pad + 8, bottom: pad + 20, left: pad });
  } catch (err) {
    map.fitBounds(box);
  }
}

function drawDistricts(map, districts, fillOpacity = DEFAULT_FILL_OPACITY) {
  const shapes = [];
  const labels = [];
  const opacity = clampFillOpacity(fillOpacity);
  for (const district of districts) {
    for (const ring of district.rings) {
      shapes.push(
        new naver.maps.Polygon({
          map,
          paths: toNaverPath(ring),
          clickable: false,
          fillColor: district.fill,
          fillOpacity: opacity,
          strokeColor: district.stroke,
          strokeOpacity: 0.92,
          strokeWeight: 2,
          strokeLineCap: "round",
          strokeLineJoin: "round",
          zIndex: 10,
        })
      );
    }
    if (district.labelAt) {
      labels.push(
        new naver.maps.Marker({
          map,
          position: new naver.maps.LatLng(district.labelAt.lat, district.labelAt.lon),
          clickable: false,
          zIndex: 20,
          icon: {
            content: `<div class="dong-label" style="color:${district.stroke}">${district.label}</div>`,
            anchor: new naver.maps.Point(0, 0),
          },
        })
      );
    }
  }
  return { shapes, labels };
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[ch]);
}

const ZONE_FILL = DEFAULT_ZONE_COLOR;

const savedDraw = loadDongDrawnPolygons();
const draw = {
  mode: false,
  draft: savedDraw.draft || [],
  polygons: savedDraw.polygons || [],
  selectedId: null,
  zonesHidden: false,
  placingLabel: false,
  toastTimer: 0,
};

const sharePreview = {
  active: false,
  localPolygons: [],
  localDraft: [],
};

const drawnCtl = {
  map: null,
  shapes: [],
  vertices: [],
  labels: [],
  line: null,
};

let pickedDrawn = false;
let draggingLabel = false;

function persistDraw() {
  if (sharePreview.active) return;
  saveDongDrawnPolygons(draw.polygons, draw.draft);
}

function eventLatLng(event) {
  const point = event && (event.coord || event.latlng);
  if (!point) return null;
  const lat = typeof point.lat === "function" ? point.lat() : point.lat;
  const lon = typeof point.lng === "function" ? point.lng() : point.lng;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat, lon };
}

function showDrawToast(message, duration = 2200) {
  const toast = document.getElementById("draw-toast");
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(draw.toastTimer);
  draw.toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, duration);
}

function syncShareBanner() {
  const banner = document.getElementById("share-banner");
  if (banner) banner.hidden = !sharePreview.active;
}

function syncDrawUi() {
  const panel = document.getElementById("draw-panel");
  const areaEl = document.getElementById("draw-area");
  const nameWrap = document.getElementById("draw-name-wrap");
  const nameInput = document.getElementById("draw-name");
  const colorWrap = document.getElementById("draw-color-wrap");
  const colorButtons = document.querySelectorAll("#draw-colors .draw-color");
  const undoBtn = document.getElementById("draw-undo");
  const doneBtn = document.getElementById("draw-done");
  const labelPosBtn = document.getElementById("draw-label-pos");
  const deleteBtn = document.getElementById("draw-delete");
  const exportBtn = document.getElementById("draw-export");
  const exportFab = document.getElementById("draw-export-fab");
  const shareBtn = document.getElementById("draw-share");
  const shareFab = document.getElementById("draw-share-fab");
  const drawBtn = document.getElementById("draw-btn");
  const hideBtn = document.getElementById("draw-hide");
  const stopBtn = document.getElementById("draw-stop");
  if (!panel || !drawBtn) return;
  const hidden = drawnZonesAreHidden(draw.zonesHidden, draw.polygons.length);
  const selected = hidden ? null : (draw.polygons.find((item) => item.id === draw.selectedId) || null);
  const canPlace = canMoveZoneLabel(selected, draw.selectedId, draw.mode, hidden);
  if (!canPlace) draw.placingLabel = false;
  const ring = draw.mode ? draw.draft : (selected ? selected.ring : []);
  const area = ring && ring.length >= 3 ? `총면적 ${formatAreaM2(polygonAreaM2(ring))}` : "";
  panel.hidden = !(draw.mode || selected);
  if (draw.mode) {
    areaEl.textContent = area || "지도를 눌러 꼭짓점을 찍으세요";
  } else if (draw.placingLabel) {
    areaEl.textContent = "지도를 눌러 이름 위치를 정하세요";
  } else {
    areaEl.textContent = area;
  }
  undoBtn.hidden = !draw.mode;
  doneBtn.hidden = !draw.mode;
  doneBtn.disabled = !draw.mode || draw.draft.length < 3;
  if (labelPosBtn) {
    labelPosBtn.hidden = !canPlace;
    labelPosBtn.setAttribute("aria-pressed", draw.placingLabel ? "true" : "false");
  }
  deleteBtn.hidden = !((selected && !draw.mode) || (draw.mode && draw.draft.length));
  if (stopBtn) stopBtn.hidden = !draw.mode;
  nameWrap.hidden = !(selected && !draw.mode);
  if (colorWrap) colorWrap.hidden = !(selected && !draw.mode);
  if (typeof document !== "undefined" && document.body) {
    document.body.classList.toggle("is-placing-label", !!draw.placingLabel);
  }
  if (selected && !draw.mode && document.activeElement !== nameInput) {
    nameInput.value = selected.name || "";
  }
  const selectedColor = selected && !draw.mode ? normalizeZoneColor(selected.color) : "";
  for (const button of colorButtons) {
    const on = button.getAttribute("data-color") === selectedColor;
    button.setAttribute("aria-checked", on ? "true" : "false");
  }
  exportBtn.hidden = draw.polygons.length === 0 || !selected || draw.mode;
  exportFab.hidden = draw.polygons.length === 0 || !panel.hidden;
  if (shareBtn) shareBtn.hidden = draw.polygons.length === 0 || !selected || draw.mode;
  if (shareFab) shareFab.hidden = draw.polygons.length === 0 || !panel.hidden;
  syncShareBanner();
  syncSearchResultCard();
  drawBtn.setAttribute("aria-pressed", draw.mode ? "true" : "false");
  if (hideBtn) {
    hideBtn.hidden = draw.polygons.length === 0;
    hideBtn.textContent = drawnHideButtonLabel(hidden);
    hideBtn.setAttribute("aria-pressed", hidden ? "true" : "false");
  }
}

function syncSearchPinDrawMode() {
  if (typeof document !== "undefined" && document.body) {
    document.body.classList.toggle("is-zone-drawing", !!draw.mode);
  }
  if (typeof window !== "undefined" && typeof window.__dongPinDrawMode === "function") {
    window.__dongPinDrawMode(!!draw.mode);
  }
}

function setDrawMode(on) {
  draw.mode = !!on;
  draw.placingLabel = false;
  if (draw.mode) {
    draw.selectedId = null;
    draw.zonesHidden = false;
    clearAddressSearch({ keepQuery: true });
  }
  persistDraw();
  renderDrawn();
  syncSearchPinDrawMode();
}

function toggleDrawnVisibility() {
  if (!draw.polygons.length) return;
  draw.zonesHidden = !draw.zonesHidden;
  draw.placingLabel = false;
  if (draw.zonesHidden) draw.selectedId = null;
  renderDrawn();
}

function addDraftVertex(lat, lon) {
  draw.draft.push([lat, lon]);
  persistDraw();
  renderDrawn();
}

function undoDraftVertex() {
  if (!draw.draft.length) return;
  draw.draft.pop();
  persistDraw();
  renderDrawn();
}

function finishDraft() {
  if (draw.draft.length < 3) return;
  const polygon = {
    id: makeDrawnId(),
    name: "",
    color: DEFAULT_ZONE_COLOR,
    ring: openDrawnRing(draw.draft),
  };
  draw.polygons.push(polygon);
  draw.draft = [];
  draw.mode = false;
  draw.selectedId = polygon.id;
  draw.zonesHidden = false;
  draw.placingLabel = false;
  persistDraw();
  renderDrawn();
  syncSearchPinDrawMode();
}

function deleteSelectedDrawn() {
  if (draw.mode) {
    draw.draft = [];
    persistDraw();
    renderDrawn();
    return;
  }
  if (!draw.selectedId) return;
  draw.polygons = draw.polygons.filter((item) => item.id !== draw.selectedId);
  draw.selectedId = null;
  draw.placingLabel = false;
  if (!draw.polygons.length) draw.zonesHidden = false;
  persistDraw();
  renderDrawn();
}

function selectDrawn(id) {
  if (!shouldSelectDrawnZone(drawnZonesAreHidden(draw.zonesHidden, draw.polygons.length), draw.mode)) return;
  draw.selectedId = id || null;
  draw.placingLabel = false;
  renderDrawn();
}

function renameSelectedDrawn(name) {
  const selected = draw.polygons.find((item) => item.id === draw.selectedId);
  if (!selected) return;
  selected.name = String(name || "").trim().slice(0, 40);
  if (!selected.name) draw.placingLabel = false;
  persistDraw();
  renderDrawn();
}

function setPlacingLabel(on) {
  const selected = draw.polygons.find((item) => item.id === draw.selectedId);
  const hidden = drawnZonesAreHidden(draw.zonesHidden, draw.polygons.length);
  draw.placingLabel = !!on && canMoveZoneLabel(selected, draw.selectedId, draw.mode, hidden);
  renderDrawn();
}

function moveSelectedLabel(lat, lon) {
  const selected = draw.polygons.find((item) => item.id === draw.selectedId);
  const hidden = drawnZonesAreHidden(draw.zonesHidden, draw.polygons.length);
  if (!canMoveZoneLabel(selected, draw.selectedId, draw.mode, hidden)) return false;
  const labelPos = normalizeLabelPos([lat, lon]);
  if (!labelPos) return false;
  selected.labelPos = labelPos;
  draw.placingLabel = false;
  persistDraw();
  renderDrawn();
  return true;
}

function markerLatLng(marker, event) {
  const fromEvent = eventLatLng(event);
  if (fromEvent) return fromEvent;
  if (!marker || typeof marker.getPosition !== "function") return null;
  const pos = marker.getPosition();
  if (!pos) return null;
  const lat = typeof pos.lat === "function" ? pos.lat() : pos.lat;
  const lon = typeof pos.lng === "function" ? pos.lng() : pos.lng;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat, lon };
}

function recolorSelectedDrawn(color) {
  const selected = draw.polygons.find((item) => item.id === draw.selectedId);
  if (!selected || draw.mode) return;
  selected.color = normalizeZoneColor(color);
  persistDraw();
  renderDrawn();
}

async function exportDrawn() {
  if (!draw.polygons.length) {
    showDrawToast("내보낼 구역이 없습니다");
    return;
  }
  const json = serializeDongDrawnPolygons(draw.polygons);
  let copied = false;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(json);
      copied = true;
    } catch (err) {
      copied = false;
    }
  }
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "delivery-zones.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showDrawToast(copied ? "구역 JSON을 복사하고 저장했습니다" : "구역 JSON 파일을 저장했습니다");
}

function copyTextWithTextarea(text) {
  if (typeof document === "undefined") return false;
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.setAttribute("aria-hidden", "true");
  area.style.position = "fixed";
  area.style.top = "0";
  area.style.left = "-9999px";
  document.body.appendChild(area);
  area.focus();
  area.select();
  area.setSelectionRange(0, text.length);
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch (err) {
    copied = false;
  }
  document.body.removeChild(area);
  return copied;
}

async function copyTextToClipboard(text) {
  if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      // Fall through to the textarea copy path when clipboard permission is blocked.
    }
  }
  if (copyTextWithTextarea(text)) return true;
  if (typeof window !== "undefined" && typeof window.prompt === "function") {
    window.prompt("아래 링크를 복사하세요", text);
  }
  return false;
}

async function copyShareLink() {
  if (!draw.polygons.length) {
    showDrawToast("복사할 구역이 없습니다");
    return;
  }
  try {
    const hash = await encodeDongShareHash(draw.polygons);
    const href = typeof location === "undefined" ? "" : location.href;
    const url = buildDongShareUrl(href, hash);
    const copied = await copyTextToClipboard(url);
    setMenuOpen(false);
    showDrawToast(
      copied ? DONG_SHARE_COPY_TOAST : "링크를 복사하지 못했습니다. 안내에 나온 주소를 직접 복사해 주세요.",
      copied ? 3600 : 2800
    );
  } catch (err) {
    showDrawToast("링크를 만들지 못했습니다");
  }
}

function applyImportedPolygons(polygons) {
  sharePreview.active = false;
  sharePreview.localPolygons = [];
  sharePreview.localDraft = [];
  draw.polygons = polygons;
  draw.draft = [];
  draw.mode = false;
  draw.selectedId = null;
  draw.zonesHidden = false;
  draw.placingLabel = false;
  syncSearchPinDrawMode();
  persistDraw();
  renderDrawn();
}

async function importDrawnFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const polygons = parseDongDrawnPolygons(text).polygons;
    if (!polygons.length) {
      showDrawToast("가져올 구역이 없습니다");
      return;
    }
    applyImportedPolygons(polygons);
    setMenuOpen(false);
    showDrawToast("가져온 구역을 저장했습니다");
  } catch (err) {
    showDrawToast("구역 파일을 읽지 못했습니다");
  }
}

function clearDongShareHash() {
  if (typeof location === "undefined" || typeof history === "undefined") return;
  if (!readDongShareHash(location.hash)) return;
  const next = `${location.pathname}${location.search}`;
  history.replaceState(null, "", next);
}

function saveSharedZonesToDevice() {
  if (!sharePreview.active) return;
  sharePreview.active = false;
  sharePreview.localPolygons = [];
  sharePreview.localDraft = [];
  persistDraw();
  clearDongShareHash();
  renderDrawn();
  showDrawToast("공유된 구역을 이 기기에 저장했습니다");
}

function restoreLocalZonesFromShare() {
  if (!sharePreview.active) return;
  draw.polygons = sharePreview.localPolygons;
  draw.draft = sharePreview.localDraft;
  draw.mode = false;
  draw.selectedId = null;
  draw.zonesHidden = false;
  draw.placingLabel = false;
  syncSearchPinDrawMode();
  sharePreview.active = false;
  sharePreview.localPolygons = [];
  sharePreview.localDraft = [];
  persistDraw();
  clearDongShareHash();
  renderDrawn();
}

async function applyIncomingDongShare() {
  if (typeof location === "undefined") return;
  if (!readDongShareHash(location.hash)) return;
  const shared = await decodeDongShareHash(location.hash);
  if (!shared.length) {
    showDrawToast("공유 링크를 읽지 못했습니다");
    return;
  }
  if (!sharePreview.active) {
    const stored = loadDongDrawnPolygons();
    draw.polygons = stored.polygons || [];
    draw.draft = stored.draft || [];
  }
  const localPolygons = sharePreview.active ? sharePreview.localPolygons : draw.polygons;
  const localDraft = sharePreview.active ? sharePreview.localDraft : draw.draft;
  const plan = dongShareOpenPlan(localPolygons, shared);
  if (plan.mode === "local") return;
  if (plan.banner) {
    const snapshot = cloneDongDrawnState(localPolygons, localDraft);
    sharePreview.active = true;
    sharePreview.localPolygons = snapshot.polygons;
    sharePreview.localDraft = snapshot.draft;
  } else {
    sharePreview.active = false;
    sharePreview.localPolygons = [];
    sharePreview.localDraft = [];
  }
  draw.polygons = plan.polygons;
  draw.draft = [];
  draw.mode = false;
  draw.selectedId = null;
  draw.zonesHidden = false;
  draw.placingLabel = false;
  if (plan.save) persistDraw();
  renderDrawn();
  syncSearchPinDrawMode();
}

let menuOpen = false;

function setMenuOpen(open) {
  menuOpen = !!open;
  const panel = document.getElementById("menu-panel");
  const btn = document.getElementById("menu-btn");
  if (panel) panel.hidden = !menuOpen;
  if (btn) {
    btn.setAttribute("aria-expanded", menuOpen ? "true" : "false");
    btn.setAttribute("aria-label", menuOpen ? "메뉴 닫기" : "메뉴 열기");
  }
  if (typeof document !== "undefined" && document.body) {
    document.body.classList.toggle("is-menu-open", menuOpen);
  }
}

function bindMenuUi() {
  const btn = document.getElementById("menu-btn");
  if (btn) btn.addEventListener("click", () => setMenuOpen(!menuOpen));
  const mapEl = document.getElementById("map");
  if (mapEl) {
    mapEl.addEventListener("click", () => {
      if (menuOpen) setMenuOpen(false);
    });
  }
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menuOpen) setMenuOpen(false);
  });
  setMenuOpen(false);
}

function handleMapClick(event) {
  if (menuOpen) setMenuOpen(false);
  const point = eventLatLng(event);
  if (draw.mode) {
    if (point) addDraftVertex(point.lat, point.lon);
    return;
  }
  if (draggingLabel) return;
  if (draw.placingLabel) {
    if (point) moveSelectedLabel(point.lat, point.lon);
    return;
  }
  if (pickedDrawn) return;
  if (!shouldSelectDrawnZone(drawnZonesAreHidden(draw.zonesHidden, draw.polygons.length), draw.mode)) return;
  if (point) {
    const hit = findDrawnPolygonAt(point.lat, point.lon, draw.polygons);
    if (hit) {
      selectDrawn(hit.id);
      return;
    }
  }
  selectDrawn(null);
}

function vertexIcon() {
  return {
    content: '<div class="zone-vertex"></div>',
    size: new naver.maps.Size(16, 16),
    anchor: new naver.maps.Point(8, 8),
  };
}

function zoneLabelIcon(name, movable, placing) {
  const classes = ["zone-label"];
  if (movable) classes.push("is-movable");
  if (placing) classes.push("is-placing");
  return {
    content: `<div class="${classes.join(" ")}">${escapeHtml(name)}</div>`,
    size: new naver.maps.Size(220, 36),
    anchor: new naver.maps.Point(110, 18),
  };
}

function toDrawnLatLngs(ring) {
  return (ring || []).map(([lat, lon]) => new naver.maps.LatLng(lat, lon));
}

function polygonStyle(selected, draft, color) {
  const palette = zoneColorStyle(draft ? DEFAULT_ZONE_COLOR : color);
  return {
    fillColor: palette.color,
    fillOpacity: draft ? 0.14 : selected ? 0.28 : 0.18,
    strokeColor: selected ? palette.stroke : palette.color,
    strokeWeight: selected ? 5 : 3,
    strokeOpacity: 0.95,
    zIndex: draft ? 31 : selected ? 32 : 30,
  };
}

function clearDrawn() {
  for (const shape of drawnCtl.shapes) shape.setMap(null);
  for (const marker of drawnCtl.vertices) marker.setMap(null);
  for (const marker of drawnCtl.labels) marker.setMap(null);
  if (drawnCtl.line) drawnCtl.line.setMap(null);
  drawnCtl.shapes = [];
  drawnCtl.vertices = [];
  drawnCtl.labels = [];
  drawnCtl.line = null;
}

function renderDrawn() {
  clearDrawn();
  syncDrawUi();
  if (!drawnCtl.map || !window.naver || !naver.maps || !naver.maps.Polygon) return;
  const hidden = drawnZonesAreHidden(draw.zonesHidden, draw.polygons.length);
  for (const polygon of hidden ? [] : draw.polygons) {
    const selected = polygon.id === draw.selectedId && !draw.mode;
    const shape = new naver.maps.Polygon({
      map: drawnCtl.map,
      paths: toDrawnLatLngs(polygon.ring),
      clickable: !draw.mode,
      ...polygonStyle(selected, false, polygon.color),
    });
    const id = polygon.id;
    naver.maps.Event.addListener(shape, "click", (event) => {
      pickedDrawn = true;
      setTimeout(() => { pickedDrawn = false; }, 0);
      setMenuOpen(false);
      if (draw.placingLabel) {
        const point = eventLatLng(event);
        if (point) moveSelectedLabel(point.lat, point.lon);
        return;
      }
      selectDrawn(id);
    });
    drawnCtl.shapes.push(shape);
    if (polygon.name) {
      const at = zoneLabelPoint(polygon);
      if (at) {
        const movable = canMoveZoneLabel(polygon, draw.selectedId, draw.mode, hidden);
        const marker = new naver.maps.Marker({
          map: drawnCtl.map,
          position: new naver.maps.LatLng(at.lat, at.lon),
          clickable: movable,
          draggable: movable,
          zIndex: movable ? 37 : 35,
          icon: zoneLabelIcon(polygon.name, movable, movable && draw.placingLabel),
        });
        if (movable) {
          naver.maps.Event.addListener(marker, "click", (event) => {
            pickedDrawn = true;
            setTimeout(() => { pickedDrawn = false; }, 0);
            setMenuOpen(false);
            if (draw.placingLabel) {
              const point = markerLatLng(marker, event);
              if (point) moveSelectedLabel(point.lat, point.lon);
            }
          });
          naver.maps.Event.addListener(marker, "dragstart", () => {
            draggingLabel = true;
            pickedDrawn = true;
          });
          naver.maps.Event.addListener(marker, "dragend", (event) => {
            draggingLabel = false;
            pickedDrawn = true;
            setTimeout(() => { pickedDrawn = false; }, 0);
            const point = markerLatLng(marker, event);
            if (point) moveSelectedLabel(point.lat, point.lon);
          });
        }
        drawnCtl.labels.push(marker);
      }
    }
  }
  if (!draw.mode) return;
  if (draw.draft.length >= 3 && naver.maps.Polygon) {
    drawnCtl.shapes.push(new naver.maps.Polygon({
      map: drawnCtl.map,
      paths: toDrawnLatLngs(draw.draft),
      clickable: false,
      ...polygonStyle(true, true),
    }));
  } else if (draw.draft.length === 2 && naver.maps.Polyline) {
    drawnCtl.line = new naver.maps.Polyline({
      map: drawnCtl.map,
      path: toDrawnLatLngs(draw.draft),
      strokeColor: ZONE_FILL,
      strokeWeight: 3,
      strokeOpacity: 0.9,
      clickable: false,
      zIndex: 31,
    });
  }
  for (const [lat, lon] of draw.draft) {
    drawnCtl.vertices.push(new naver.maps.Marker({
      map: drawnCtl.map,
      position: new naver.maps.LatLng(lat, lon),
      clickable: false,
      zIndex: 40,
      icon: vertexIcon(),
    }));
  }
}

function bindDrawUi() {
  const drawBtn = document.getElementById("draw-btn");
  const hideBtn = document.getElementById("draw-hide");
  const undoBtn = document.getElementById("draw-undo");
  const doneBtn = document.getElementById("draw-done");
  const labelPosBtn = document.getElementById("draw-label-pos");
  const deleteBtn = document.getElementById("draw-delete");
  const exportBtn = document.getElementById("draw-export");
  const exportFab = document.getElementById("draw-export-fab");
  const shareBtn = document.getElementById("draw-share");
  const shareFab = document.getElementById("draw-share-fab");
  const importFab = document.getElementById("draw-import-fab");
  const importFile = document.getElementById("draw-import-file");
  const shareSaveBtn = document.getElementById("share-save");
  const shareRestoreBtn = document.getElementById("share-restore");
  const stopBtn = document.getElementById("draw-stop");
  const nameInput = document.getElementById("draw-name");
  const colorButtons = document.querySelectorAll("#draw-colors .draw-color");
  if (drawBtn) {
    drawBtn.addEventListener("click", () => {
      const next = !draw.mode;
      if (next) setMenuOpen(false);
      setDrawMode(next);
    });
  }
  if (hideBtn) hideBtn.addEventListener("click", () => toggleDrawnVisibility());
  if (stopBtn) stopBtn.addEventListener("click", () => setDrawMode(false));
  if (undoBtn) undoBtn.addEventListener("click", () => undoDraftVertex());
  if (doneBtn) doneBtn.addEventListener("click", () => finishDraft());
  if (labelPosBtn) {
    labelPosBtn.addEventListener("click", () => setPlacingLabel(!draw.placingLabel));
  }
  if (deleteBtn) deleteBtn.addEventListener("click", () => deleteSelectedDrawn());
  if (exportBtn) exportBtn.addEventListener("click", () => exportDrawn());
  if (exportFab) exportFab.addEventListener("click", () => exportDrawn());
  if (shareBtn) shareBtn.addEventListener("click", () => copyShareLink());
  if (shareFab) shareFab.addEventListener("click", () => copyShareLink());
  if (importFab && importFile) {
    importFab.addEventListener("click", () => importFile.click());
    importFile.addEventListener("change", async () => {
      const file = importFile.files && importFile.files[0];
      importFile.value = "";
      await importDrawnFile(file);
    });
  }
  if (shareSaveBtn) shareSaveBtn.addEventListener("click", () => saveSharedZonesToDevice());
  if (shareRestoreBtn) shareRestoreBtn.addEventListener("click", () => restoreLocalZonesFromShare());
  if (typeof window !== "undefined") {
    window.addEventListener("hashchange", () => {
      applyIncomingDongShare();
    });
  }
  if (nameInput) {
    nameInput.addEventListener("change", (event) => renameSelectedDrawn(event.target.value));
    nameInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        event.target.blur();
      }
    });
  }
  for (const button of colorButtons) {
    button.addEventListener("click", () => recolorSelectedDrawn(button.getAttribute("data-color")));
  }
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && draw.placingLabel) setPlacingLabel(false);
  });
  syncDrawUi();
}

const addressSearch = {
  map: null,
  districts: [],
  marker: null,
  picked: null,
  view: null,
  seq: 0,
  listening: false,
  recognition: null,
  voiceListen: false,
  voiceCancelled: false,
  voiceSettled: false,
  toneSeq: -1,
};

const voiceAudio = {
  ctx: null,
  player: null,
  unlocked: false,
  urls: { silent: "", positive: "", negative: "" },
};

function audioContextCtor() {
  if (typeof window === "undefined") return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

function wavBytesToUrl(bytes) {
  if (typeof Blob !== "function" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
    return "";
  }
  return URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
}

function ensureVoiceToneUrls() {
  if (!voiceAudio.urls.silent) voiceAudio.urls.silent = wavBytesToUrl(encodeSilentWav());
  if (!voiceAudio.urls.positive) voiceAudio.urls.positive = wavBytesToUrl(encodeVoiceSearchToneWav("positive"));
  if (!voiceAudio.urls.negative) voiceAudio.urls.negative = wavBytesToUrl(encodeVoiceSearchToneWav("negative"));
}

function unlockHtmlVoiceAudio() {
  if (typeof Audio !== "function") return;
  ensureVoiceToneUrls();
  if (!voiceAudio.player) {
    voiceAudio.player = new Audio();
    voiceAudio.player.preload = "auto";
    voiceAudio.player.setAttribute("playsinline", "true");
  }
  const player = voiceAudio.player;
  player.muted = false;
  player.volume = VOICE_SEARCH_HTML_VOLUME;
  if (voiceAudio.urls.silent) player.src = voiceAudio.urls.silent;
  const play = player.play();
  if (play && typeof play.then === "function") {
    play.then(() => {
      try {
        player.pause();
        player.currentTime = 0;
      } catch (err) {
        // Unlock playback can fail after the silent clip ends.
      }
    }).catch(() => {});
  }
}

function unlockWebVoiceAudio() {
  const Ctor = audioContextCtor();
  if (!Ctor) return;
  if (!voiceAudio.ctx) voiceAudio.ctx = new Ctor();
  const ctx = voiceAudio.ctx;
  if (ctx.state === "suspended" && typeof ctx.resume === "function") {
    ctx.resume().catch(() => {});
  }
  const buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 22050);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.start(0);
}

function unlockVoiceSearchAudio() {
  try {
    unlockWebVoiceAudio();
  } catch (err) {
    // Search still works if Web Audio cannot start.
  }
  try {
    unlockHtmlVoiceAudio();
  } catch (err) {
    // Search still works if HTML audio cannot start.
  }
  voiceAudio.unlocked = true;
}

function suspendVoiceSearchAudioForMic() {
  try {
    if (typeof navigator === "undefined" || !/Android/i.test(navigator.userAgent || "")) return;
    const ctx = voiceAudio.ctx;
    if (ctx && ctx.state === "running" && typeof ctx.suspend === "function") {
      ctx.suspend().catch(() => {});
    }
  } catch (err) {
    // Speech recognition should continue even if the audio context stays running.
  }
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function resumeVoiceSearchAudio() {
  const ctx = voiceAudio.ctx;
  if (!ctx || typeof ctx.resume !== "function") return ctx;
  if (ctx.state === "suspended" || ctx.state === "interrupted") {
    try {
      await ctx.resume();
    } catch (err) {
      return ctx;
    }
  }
  return ctx;
}

async function restoreVoiceSearchAudioAfterMic() {
  const android = typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent || "");
  if (android && voiceAudio.ctx && typeof voiceAudio.ctx.close === "function") {
    const previous = voiceAudio.ctx;
    voiceAudio.ctx = null;
    try {
      await previous.close();
    } catch (err) {
      // A closed context can be replaced even if close() rejects.
    }
    try {
      unlockWebVoiceAudio();
    } catch (err) {
      voiceAudio.ctx = previous;
    }
  }
  return resumeVoiceSearchAudio();
}

function playWebVoiceSearchTone(kind) {
  const ctx = voiceAudio.ctx;
  const notes = voiceSearchToneNotes(kind);
  if (!ctx || !notes.length || ctx.state !== "running") return false;
  let when = ctx.currentTime + 0.02;
  const attack = VOICE_SEARCH_TONE_ATTACK_MS / 1000;
  const release = VOICE_SEARCH_TONE_RELEASE_MS / 1000;
  for (const note of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const duration = Math.max(0.05, note.durationMs / 1000);
    const peak = voiceSearchTonePeak(note.gain);
    const sustainAt = Math.max(when + attack, when + duration - release);
    osc.type = "triangle";
    osc.frequency.setValueAtTime(note.freq, when);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(peak, when + attack);
    gain.gain.setValueAtTime(peak, sustainAt);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(when);
    osc.stop(when + duration + 0.02);
    when += duration + VOICE_SEARCH_TONE_GAP_MS / 1000;
  }
  return true;
}

async function playHtmlVoiceSearchTone(kind) {
  ensureVoiceToneUrls();
  const url = voiceAudio.urls[kind];
  if (!url || typeof Audio !== "function") return false;
  if (!voiceAudio.player) {
    voiceAudio.player = new Audio();
    voiceAudio.player.setAttribute("playsinline", "true");
  }
  const player = voiceAudio.player;
  player.muted = false;
  player.volume = VOICE_SEARCH_HTML_VOLUME;
  player.src = url;
  try {
    await player.play();
    return true;
  } catch (err) {
    return false;
  }
}

async function playVoiceSearchToneNow(kind) {
  if (kind !== "positive" && kind !== "negative") return;
  const userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent;
  await waitMs(voiceSearchToneDelayMs(userAgent));
  try {
    await restoreVoiceSearchAudioAfterMic();
    if (playWebVoiceSearchTone(kind)) return;
  } catch (err) {
    // Fall through to the HTML audio clip.
  }
  try {
    await playHtmlVoiceSearchTone(kind);
  } catch (err) {
    // A failed tone must never interrupt address search.
  }
}

function playVoiceSearchTone(kind) {
  Promise.resolve()
    .then(() => playVoiceSearchToneNow(kind))
    .catch(() => {});
}

function settleVoiceSearchTone(outcome, seq) {
  const kind = voiceSearchToneKind(outcome);
  if (!kind) return;
  if (seq != null && seq !== addressSearch.seq) return;
  if (seq != null && addressSearch.toneSeq === seq) return;
  if (seq == null && addressSearch.voiceSettled) return;
  if (seq != null) addressSearch.toneSeq = seq;
  addressSearch.voiceSettled = true;
  playVoiceSearchTone(kind);
}

function waitForGeocoder(timeoutMs = 4000) {
  return new Promise((resolve) => {
    const started = Date.now();
    const tick = () => {
      if (window.naver && naver.maps && naver.maps.Service && typeof naver.maps.Service.geocode === "function") {
        resolve(true);
        return;
      }
      if (Date.now() - started >= timeoutMs) {
        resolve(false);
        return;
      }
      setTimeout(tick, 40);
    };
    tick();
  });
}

function geocodeQuery(query, coordinate) {
  return new Promise((resolve) => {
    if (!window.naver || !naver.maps || !naver.maps.Service || typeof naver.maps.Service.geocode !== "function") {
      resolve([]);
      return;
    }
    try {
      naver.maps.Service.geocode({ query, coordinate }, (status, response) => {
        if (!geocodeStatusOk(status)) {
          resolve([]);
          return;
        }
        const addresses = response && response.v2 && Array.isArray(response.v2.addresses)
          ? response.v2.addresses
          : [];
        resolve(addresses);
      });
    } catch (err) {
      resolve([]);
    }
  });
}

function searchCoordinateBias() {
  const bounds = collectBounds(addressSearch.districts);
  if (!bounds) return "127.05,37.27";
  const lon = (bounds.minLon + bounds.maxLon) / 2;
  const lat = (bounds.minLat + bounds.maxLat) / 2;
  return `${lon},${lat}`;
}

function clearSearchMarker() {
  if (addressSearch.marker) {
    try {
      addressSearch.marker.setMap(null);
    } catch (err) {
      // Marker cleanup can fail if the map was already torn down.
    }
  }
  addressSearch.marker = null;
}

function syncSearchResultCard() {
  const card = document.getElementById("search-result");
  const roadEl = document.getElementById("search-road");
  const jibunEl = document.getElementById("search-jibun");
  const badges = document.getElementById("search-badges");
  const dongBadge = document.getElementById("search-dong-badge");
  const zoneBadge = document.getElementById("search-zone-badge");
  const missEl = document.getElementById("search-miss");
  const copyRow = document.getElementById("search-copy-row");
  const copyJibunBtn = document.getElementById("search-copy-jibun");
  const copyStatus = document.getElementById("search-copy-status");
  if (!card || !roadEl || !jibunEl || !badges || !dongBadge || !zoneBadge || !missEl) return;
  const view = addressSearch.view;
  const drawPanel = document.getElementById("draw-panel");
  const drawOpen = !!(drawPanel && !drawPanel.hidden);
  if (!view || drawOpen) {
    card.hidden = true;
    if (typeof window !== "undefined" && typeof window.__dongMemoSearchResult === "function") {
      window.__dongMemoSearchResult(false);
    }
    return;
  }
  card.hidden = false;
  if (typeof window !== "undefined" && typeof window.__dongMemoSearchResult === "function") {
    window.__dongMemoSearchResult(true);
  }
  if (!view.ok) {
    roadEl.hidden = true;
    jibunEl.hidden = true;
    badges.hidden = true;
    if (copyRow) copyRow.hidden = true;
    if (copyStatus) copyStatus.hidden = true;
    missEl.hidden = false;
    missEl.textContent = view.miss || ADDRESS_SEARCH_MISS;
    return;
  }
  if (copyRow) copyRow.hidden = false;
  if (copyJibunBtn) copyJibunBtn.hidden = !searchCopyText(view, "jibun");
  missEl.hidden = true;
  roadEl.hidden = false;
  roadEl.textContent = view.road;
  if (view.jibun) {
    jibunEl.hidden = false;
    jibunEl.textContent = view.jibun;
  } else {
    jibunEl.hidden = true;
    jibunEl.textContent = "";
  }
  badges.hidden = false;
  dongBadge.textContent = view.dongLabel;
  dongBadge.style.color = view.dongColor || "";
  if (view.zoneName) {
    zoneBadge.hidden = false;
    zoneBadge.textContent = view.zoneName;
  } else {
    zoneBadge.hidden = true;
    zoneBadge.textContent = "";
  }
}

function showSearchCopyStatus(message) {
  const status = document.getElementById("search-copy-status");
  if (!status) return;
  status.hidden = false;
  status.textContent = message;
}

async function copySearchAddress(kind) {
  const text = searchCopyText(addressSearch.view, kind);
  if (!text) return;
  const copied = await copyTextToClipboard(text);
  showSearchCopyStatus(copied ? "복사됨" : "복사하지 못했습니다");
}

function sendSearchAddressToMemo() {
  const text = searchCopyText(addressSearch.view, "road") || searchCopyText(addressSearch.view, "jibun");
  if (!text) return;
  addDongMemoText(text);
  showSearchCopyStatus("메모에 넣음");
}

function showSearchMiss(message) {
  clearSearchMarker();
  addressSearch.picked = null;
  addressSearch.view = {
    ok: false,
    road: "",
    jibun: "",
    dongLabel: "",
    dongColor: "",
    zoneName: "",
    miss: message || ADDRESS_SEARCH_MISS,
  };
  syncSearchResultCard();
}

function showSearchHit(picked) {
  const view = searchResultView(picked, draw.polygons);
  addressSearch.picked = picked;
  addressSearch.view = view;
  clearSearchMarker();
  if (view.ok) rememberDongSearchPin(view);
  const savedPinShown = view.ok && dongSearchPinsVisible();
  if (!savedPinShown && addressSearch.map && window.naver && naver.maps && naver.maps.Marker && view.ok) {
    const position = new naver.maps.LatLng(view.lat, view.lon);
    addressSearch.marker = new naver.maps.Marker({
      map: addressSearch.map,
      position,
      clickable: false,
      zIndex: 50,
      icon: {
        content: '<div class="search-pin"></div>',
        size: new naver.maps.Size(22, 22),
        anchor: new naver.maps.Point(11, 22),
      },
    });
  }
  if (addressSearch.map && window.naver && naver.maps && view.ok) {
    const position = new naver.maps.LatLng(view.lat, view.lon);
    try {
      if (typeof addressSearch.map.morph === "function") {
        addressSearch.map.morph(position, ADDRESS_SEARCH_ZOOM);
      } else {
        addressSearch.map.setCenter(position);
        addressSearch.map.setZoom(ADDRESS_SEARCH_ZOOM);
      }
    } catch (err) {
      addressSearch.map.setCenter(position);
      addressSearch.map.setZoom(ADDRESS_SEARCH_ZOOM);
    }
  }
  syncSearchResultCard();
}

function clearAddressSearch(options = {}) {
  addressSearch.seq += 1;
  addressSearch.voiceListen = false;
  stopAddressListen();
  clearSearchMarker();
  addressSearch.picked = null;
  addressSearch.view = null;
  if (!options.keepQuery) {
    const input = document.getElementById("addr-query");
    if (input) input.value = "";
  }
  syncAddressSearchChrome();
  syncSearchResultCard();
}

function syncAddressSearchChrome() {
  const input = document.getElementById("addr-query");
  const clearBtn = document.getElementById("addr-clear");
  const micBtn = document.getElementById("addr-mic");
  const listen = document.getElementById("addr-listen");
  const hasText = !!(input && String(input.value || "").trim());
  if (clearBtn) clearBtn.hidden = !hasText;
  if (micBtn) {
    micBtn.hidden = !speechRecognitionSupported();
    micBtn.setAttribute("aria-pressed", addressSearch.listening ? "true" : "false");
    micBtn.setAttribute("aria-label", addressSearch.listening ? "음성 입력 중지" : "음성으로 주소 말하기");
  }
  if (listen) listen.hidden = !addressSearch.listening;
}

function stopAddressListen() {
  addressSearch.listening = false;
  const recognition = addressSearch.recognition;
  addressSearch.recognition = null;
  if (recognition) {
    try {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition.stop();
    } catch (err) {
      // Some browsers throw if recognition already ended.
    }
  }
  syncAddressSearchChrome();
}

function startAddressListen() {
  const Ctor = speechRecognitionCtor();
  const input = document.getElementById("addr-query");
  if (!Ctor || !input) return;
  if (addressSearch.listening) {
    addressSearch.voiceCancelled = true;
    addressSearch.voiceListen = false;
    addressSearch.voiceSettled = true;
    stopAddressListen();
    return;
  }
  unlockVoiceSearchAudio();
  const recognition = new Ctor();
  recognition.lang = "ko-KR";
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  addressSearch.recognition = recognition;
  addressSearch.listening = true;
  addressSearch.voiceListen = true;
  addressSearch.voiceCancelled = false;
  addressSearch.voiceSettled = false;
  syncAddressSearchChrome();
  recognition.onresult = (event) => {
    const result = event && event.results && event.results[0] && event.results[0][0];
    const said = result && result.transcript ? String(result.transcript).trim() : "";
    const cancelled = addressSearch.voiceCancelled;
    addressSearch.voiceListen = false;
    stopAddressListen();
    if (cancelled) return;
    if (!said) {
      showSearchMiss(ADDRESS_SEARCH_MISS);
      settleVoiceSearchTone("unrecognized");
      return;
    }
    input.value = said;
    syncAddressSearchChrome();
    runAddressSearch(said, { voice: true });
  };
  recognition.onerror = (event) => {
    const cancelled = addressSearch.voiceCancelled;
    const outcome = speechErrorVoiceOutcome(event && event.error, cancelled);
    const pending = addressSearch.voiceListen;
    addressSearch.voiceListen = false;
    stopAddressListen();
    if (!pending || cancelled) return;
    settleVoiceSearchTone(outcome);
  };
  recognition.onend = () => {
    const pending = addressSearch.voiceListen && addressSearch.recognition === recognition;
    const cancelled = addressSearch.voiceCancelled;
    if (addressSearch.recognition === recognition) stopAddressListen();
    if (!pending || cancelled || addressSearch.voiceSettled) return;
    addressSearch.voiceListen = false;
    settleVoiceSearchTone("unrecognized");
  };
  try {
    recognition.start();
    suspendVoiceSearchAudioForMic();
  } catch (err) {
    addressSearch.voiceListen = false;
    stopAddressListen();
    settleVoiceSearchTone("failed");
  }
}

async function runAddressSearch(raw, options = {}) {
  const query = String(raw || "").trim();
  const voice = !!options.voice;
  clearAddressSearch({ keepQuery: true });
  const seq = addressSearch.seq;
  setMenuOpen(false);
  const finishVoice = (outcome) => {
    if (voice) settleVoiceSearchTone(outcome, seq);
  };
  if (!query) {
    showSearchMiss(ADDRESS_SEARCH_MISS);
    finishVoice("miss");
    return;
  }
  const ready = await waitForGeocoder();
  if (seq !== addressSearch.seq) return;
  if (!ready) {
    showSearchMiss("주소 검색을 불러오지 못했습니다.");
    finishVoice("failed");
    return;
  }
  const queries = buildAddressSearchQueries(query);
  const coordinate = searchCoordinateBias();
  const collected = [];
  let fallback = null;
  for (const item of queries) {
    const addresses = await geocodeQuery(item, coordinate);
    if (seq !== addressSearch.seq) return;
    for (const address of addresses) collected.push(address);
    const picked = pickBestGeocodeAddress(collected, addressSearch.districts, query);
    if (picked && picked.inside) {
      showSearchHit(picked);
      finishVoice("found");
      return;
    }
    if (picked && !fallback) fallback = picked;
  }
  if (fallback) {
    showSearchHit(fallback);
    finishVoice("found");
    return;
  }
  showSearchMiss(ADDRESS_SEARCH_MISS);
  finishVoice("miss");
}

function bindAddressSearchUi(map, districts) {
  addressSearch.map = map;
  addressSearch.districts = districts || [];
  const form = document.getElementById("addr-search");
  const input = document.getElementById("addr-query");
  const clearBtn = document.getElementById("addr-clear");
  const micBtn = document.getElementById("addr-mic");
  const closeBtn = document.getElementById("search-result-close");
  if (!form || !input) return;
  if (form.dataset.bound === "true") {
    syncAddressSearchChrome();
    return;
  }
  form.dataset.bound = "true";
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    runAddressSearch(input.value);
  });
  input.addEventListener("input", () => syncAddressSearchChrome());
  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      input.value = "";
      input.focus();
      syncAddressSearchChrome();
    });
  }
  if (micBtn) micBtn.addEventListener("click", () => startAddressListen());
  if (closeBtn) closeBtn.addEventListener("click", () => clearAddressSearch({ keepQuery: true }));
  const copyRoadBtn = document.getElementById("search-copy-road");
  const copyJibunBtn = document.getElementById("search-copy-jibun");
  const jibunEl = document.getElementById("search-jibun");
  const toMemoBtn = document.getElementById("search-to-memo");
  if (copyRoadBtn) copyRoadBtn.addEventListener("click", () => copySearchAddress("road"));
  if (copyJibunBtn) copyJibunBtn.addEventListener("click", () => copySearchAddress("jibun"));
  if (jibunEl) jibunEl.addEventListener("click", () => copySearchAddress("jibun"));
  if (toMemoBtn) toMemoBtn.addEventListener("click", () => sendSearchAddressToMemo());
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && addressSearch.view) clearAddressSearch({ keepQuery: true });
  });
  syncAddressSearchChrome();
}

function fillLegend(districts) {
  const list = document.getElementById("legend-list");
  if (!list) return;
  list.innerHTML = districts
    .map(
      (d) =>
        `<li><span class="swatch" style="background:${d.fill};border-color:${d.stroke}"></span>${d.label}</li>`
    )
    .join("");
}

function syncOpacityUi(opacity) {
  const valueEl = document.getElementById("fill-opacity-value");
  const downBtn = document.getElementById("fill-opacity-down");
  const upBtn = document.getElementById("fill-opacity-up");
  const percent = fillOpacityPercent(opacity);
  if (valueEl) {
    valueEl.textContent = `${percent}%`;
    valueEl.setAttribute("aria-valuenow", String(percent));
  }
  if (downBtn) downBtn.disabled = !canDecreaseFillOpacity(opacity);
  if (upBtn) upBtn.disabled = !canIncreaseFillOpacity(opacity);
}

let districtShapes = [];

function bindOpacityUi() {
  const row = document.getElementById("fill-opacity");
  const downBtn = document.getElementById("fill-opacity-down");
  const upBtn = document.getElementById("fill-opacity-up");
  let opacity = loadDongFillOpacity();
  syncOpacityUi(opacity);
  applyDistrictFillOpacity(districtShapes, opacity);
  if (typeof window !== "undefined") window.__dongFillOpacity = opacity;
  if (!downBtn || !upBtn || (row && row.dataset.bound === "true") || downBtn.dataset.bound === "true") {
    return opacity;
  }
  if (row) row.dataset.bound = "true";
  downBtn.dataset.bound = "true";
  upBtn.dataset.bound = "true";
  const applyStep = (direction) => {
    opacity = stepFillOpacity(opacity, direction);
    syncOpacityUi(opacity);
    applyDistrictFillOpacity(districtShapes, opacity);
    saveDongFillOpacity(opacity);
    if (typeof window !== "undefined") window.__dongFillOpacity = opacity;
  };
  downBtn.addEventListener("click", () => applyStep(-1));
  upBtn.addEventListener("click", () => applyStep(1));
  return opacity;
}

async function boot() {
  bindMenuUi();
  bindDongPwa();
  bindDongMemoUi();
  bindOpacityUi();
  syncAddressSearchChrome();
  const mapEl = document.getElementById("map");
  const id = String(window.NAVER_CLIENT_ID || "").trim();
  if (!id) {
    showNote("지도를 불러오지 못했습니다.");
    return;
  }

  let geojson;
  try {
    const res = await fetch("data/hjd_11.geojson");
    if (!res.ok) throw new Error("geojson");
    geojson = await res.json();
  } catch (err) {
    showNote("행정동 경계를 불러오지 못했습니다.");
    return;
  }

  const districts = districtsFromGeoJSON(geojson);
  if (districts.length !== DISTRICT_ORDER.length) {
    showNote("행정동 경계를 불러오지 못했습니다.");
    return;
  }
  fillLegend(districts);

  try {
    await loadMaps(id);
  } catch (err) {
    showNote("지도를 불러오지 못했습니다.");
    return;
  }
  if (!window.naver || !naver.maps || !naver.maps.Map || !naver.maps.Polygon) {
    showNote("지도를 불러오지 못했습니다.");
    return;
  }

  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

  const bounds = collectBounds(districts);
  const options = {
    zoom: 13,
    center: new naver.maps.LatLng(
      bounds ? (bounds.minLat + bounds.maxLat) / 2 : 37.27,
      bounds ? (bounds.minLon + bounds.maxLon) / 2 : 127.05
    ),
    size: mapSize(mapEl),
    scaleControl: false,
    mapDataControl: true,
    mapTypeControl: false,
    logoControl: true,
    logoControlOptions: { position: naver.maps.Position.BOTTOM_LEFT },
    zoomControl: true,
    zoomControlOptions: {
      position: naver.maps.Position.RIGHT_CENTER,
      style: naver.maps.ZoomControlStyle.SMALL,
    },
  };
  const styleApi = naver.maps.NaverStyleMapTypeOptions;
  if (styleApi && typeof styleApi.getNormalMap === "function") {
    try {
      const typeId = (naver.maps.MapTypeId && naver.maps.MapTypeId.NORMAL) || "normal";
      options.mapTypes = new naver.maps.MapTypeRegistry({
        [typeId]: styleApi.getNormalMap({ overlayType: "bg.ol.ts.lko" }),
      });
      options.mapTypeId = typeId;
    } catch (err) {
      // Keep the default base map if the style helper is unavailable.
    }
  }

  fillDongMapElement(mapEl);
  const map = new naver.maps.Map(mapEl, options);
  resizeMap(map, mapEl);
  const drawn = drawDistricts(map, districts, loadDongFillOpacity());
  districtShapes = drawn.shapes;
  const fillOpacity = bindOpacityUi();
  drawnCtl.map = map;
  naver.maps.Event.addListener(map, "click", (event) => handleMapClick(event));
  bindDrawUi();
  bindAddressSearchUi(map, districts);
  bindDongPinUi(map);
  await applyIncomingDongShare();
  renderDrawn();
  fitDistricts(map, bounds);
  syncLabelVisibility(map, drawn.labels);
  hideNote();

  bindDongMapResize(map, mapEl);
  naver.maps.Event.addListener(map, "zoom_changed", () => syncLabelVisibility(map, drawn.labels));

  const fitBtn = document.getElementById("fit-btn");
  if (fitBtn) {
    fitBtn.addEventListener("click", () => {
      fitDistricts(map, bounds);
      setMenuOpen(false);
    });
  }

  window.__dongMap = map;
  window.__dongDistricts = districts;
  window.__dongShapes = drawn.shapes;
  window.__dongDraw = draw;
  window.__dongSharePreview = sharePreview;
  window.__dongZonesHidden = () => drawnZonesAreHidden(draw.zonesHidden, draw.polygons.length);
  window.__dongFillOpacity = fillOpacity;
  window.__dongFit = () => fitDistricts(map, bounds);
  window.__dongSearch = addressSearch;
  window.__dongRunSearch = (query) => runAddressSearch(query);
  window.__dongUnlockVoiceAudio = () => unlockVoiceSearchAudio();
  window.__dongPlayVoiceTone = (kind) => playVoiceSearchTone(kind);
  window.__dongYeongtong2North = function () {
    map.setCenter(new naver.maps.LatLng(37.2506, 127.0532));
    map.setZoom(17);
  };
}

if (typeof document !== "undefined" && document.getElementById("map")) {
  boot();
}
