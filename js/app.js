import { decryptTimeline } from "./crypto.js";
import {
  allView,
  dayView,
  escapeHtml,
  formatKoreanDate,
  sizedInfoHtml,
  infoModel,
  newestDate,
  normalize,
  shortDate,
  mapStopsForZone,
  loadDrawnPolygons,
  saveDrawnPolygons,
  serializeDrawnPolygons,
  polygonAreaM2,
  formatAreaM2,
  ringCentroid,
  makeDrawnId,
  findDrawnPolygonAt,
  openRing,
  officialDayZones,
  normalizeDayZones,
  officialRoadOverlay,
  normalizeRoadOverlay,
  midPathPoint,
  walkPath,
  pathLengthM,
  branchLabelMetrics,
  labelBoxAt,
  pickBranchLabels,
  clusterBranchCandidates,
  offsetLatLon,
  mercatorXY,
  BASE_ROAD_ORDER,
  BASE_ROAD_LINES,
  groupStopsByBaseRoad,
  roadViewStops,
  roadListLabel,
} from "./timeline.js";

const STORAGE_KEY = "delivery-timeline.v1.password";
// 주소 목록은 잠시 숨김. 복구하려면 true로 바꾸고 index.html #list-pane의 hidden을 뺀다.
const SHOW_ADDRESS_LIST = true;
const STOP_ZOOM = 17;

const state = {
  payload: null,
  timeline: null,
  view: null,
  mode: "all",
  date: null,
  night: true,
  day: true,
  showPath: false,
  showRoadOverlay: true,
  selectedId: null,
  viewMode: "timeline",
  roadSel: null,
};

const $ = (id) => document.getElementById(id);

const lockScreen = $("lock-screen");
const lockForm = $("lock-form");
const passwordInput = $("password");
const rememberBox = $("remember");
const lockError = $("lock-error");
const unlockButton = $("unlock");
const app = $("app");
const datesEl = $("dates");
const listEl = $("list");
const summaryEl = $("summary");
const listPane = $("list-pane");
const mapPane = $("map-pane");
const roadPane = $("road-pane");
const mapEl = $("map");
const schemaEl = $("schema");
const mapNote = $("map-note");
const schemaInfo = $("schema-info");

let picked = false;

function readSaved() {
  try {
    return localStorage.getItem(STORAGE_KEY) || "";
  } catch (err) {
    return "";
  }
}

function writeSaved(password) {
  try {
    if (password) localStorage.setItem(STORAGE_KEY, password);
    else localStorage.removeItem(STORAGE_KEY);
  } catch (err) {
    // Private mode can reject storage. The unlock still works for this tab.
  }
}

function showError(message) {
  lockError.textContent = message || "";
}

function messageFor(err) {
  const name = err && err.name;
  if (name === "OperationError" || name === "InvalidAccessError") {
    return "비밀번호가 맞지 않습니다.";
  }
  return "기록을 열지 못했습니다.";
}

function clientId() {
  const id = String(window.NAVER_CLIENT_ID || "").trim();
  if (!id || id.startsWith("YOUR_")) return "";
  return id;
}

function filters() {
  return { night: state.night, day: state.day };
}

function currentView() {
  if (!state.timeline) return null;
  if (state.mode === "all") return allView(state.timeline, filters());
  return dayView(state.timeline, state.date, filters());
}

function findStop(id) {
  if (!state.view) return null;
  return state.view.stops.find((stop) => stop.id === id) || null;
}

function buttonById(root, id) {
  for (const button of root.querySelectorAll("[data-id]")) {
    if (button.dataset.id === id) return button;
  }
  return null;
}

function markSelected() {
  const id = state.selectedId;
  for (const button of roadPane.querySelectorAll(".stop-row")) {
    button.classList.toggle("is-selected", button.dataset.id === id);
  }
  for (const button of listEl.querySelectorAll(".stop-row")) {
    const on = button.dataset.id === id;
    button.classList.toggle("is-selected", on);
    if (on) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
  }
  for (const button of mapPane.querySelectorAll(".dot-btn")) {
    button.classList.toggle("is-selected", button.dataset.id === id);
  }
}

function clearSelection() {
  state.selectedId = null;
  markSelected();
  mapCtl.closeInfo();
}

function selectStop(id, { zoom }) {
  if (draw.mode) return;
  const stop = findStop(id);
  if (!stop) return;
  picked = true;
  setTimeout(() => {
    picked = false;
  }, 0);
  state.selectedId = id;
  markSelected();
  mapCtl.open(stop, { zoom });
  if (!zoom) {
    const row = buttonById(listEl, id);
    if (row) row.scrollIntoView({ block: "nearest" });
  }
}

function renderDates() {
  const dates = state.timeline.days.map((day) => day.date).slice().sort().reverse();
  datesEl.replaceChildren();
  datesEl.append(dateButton({ all: true, label: "전체 기간", selected: state.mode === "all" }));
  for (const date of dates) {
    datesEl.append(dateButton({
      all: false,
      date,
      label: shortDate(date),
      selected: state.mode === "day" && state.date === date,
    }));
  }
}

function dateButton({ all, date, label, selected }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "date-btn";
  button.setAttribute("role", "tab");
  button.setAttribute("aria-selected", selected ? "true" : "false");
  button.textContent = label;
  button.addEventListener("click", () => {
    state.mode = all ? "all" : "day";
    if (!all) state.date = date;
    state.selectedId = null;
    render({ fit: true, scrollList: true });
  });
  return button;
}

function syncToggles() {
  $("toggle-night").setAttribute("aria-pressed", state.night ? "true" : "false");
  $("toggle-day").setAttribute("aria-pressed", state.day ? "true" : "false");
  $("toggle-path").setAttribute("aria-pressed", state.showPath ? "true" : "false");
  const roads = $("toggle-roads");
  if (roads) roads.setAttribute("aria-pressed", state.showRoadOverlay ? "true" : "false");
}

function filtersLabel() {
  return state.mode === "all" ? "전체 기간" : shortDate(state.date);
}

function syncFiltersButton() {
  const button = $("filters-btn");
  const label = $("filters-label");
  const text = filtersLabel();
  if (label) label.textContent = text;
  else button.textContent = text;
  button.setAttribute("aria-expanded", $("controls").hidden ? "false" : "true");
}

function refreshMapSize() {
  requestAnimationFrame(() => {
    mapCtl.resize();
    requestAnimationFrame(() => mapCtl.resize());
  });
}

function toggleFilters() {
  const panel = $("controls");
  const open = panel.hidden;
  panel.hidden = !open;
  $("filters-btn").setAttribute("aria-expanded", open ? "true" : "false");
  refreshMapSize();
}

function summaryText(view) {
  if (view.mode === "all") {
    return `전체 기간 · ${view.rows.length}곳 · 방문 ${view.stops.length}회`;
  }
  return `${formatKoreanDate(state.date)} · ${view.stops.length}곳`;
}

function renderList(view) {
  // 목록 숨김: 아래 본문은 그대로 두고 입구에서만 막는다.
  if (!SHOW_ADDRESS_LIST) {
    if (summaryEl) summaryEl.textContent = "";
    if (listEl) listEl.replaceChildren();
    return;
  }
  summaryEl.textContent = summaryText(view);
  listEl.replaceChildren();
  if (view.mode === "day") {
    if (!view.groups.length) {
      listEl.append(emptyNote("표시할 배송이 없습니다."));
      return;
    }
    const rowById = new Map(view.rows.map((row) => [row.id, row]));
    for (const group of view.groups) {
      const heading = document.createElement("h2");
      heading.className = "group-h";
      heading.dataset.kind = group.kind;
      const sq = document.createElement("span");
      sq.className = "sq";
      const label = document.createElement("span");
      label.textContent = group.label;
      const count = document.createElement("span");
      count.className = "count";
      count.textContent = `${group.stops.length}곳`;
      heading.append(sq, label, count);
      listEl.append(heading);
      for (const stop of group.stops) listEl.append(stopButton(rowById.get(stop.id)));
    }
    return;
  }
  if (!view.rows.length) {
    listEl.append(emptyNote("표시할 배송이 없습니다."));
    return;
  }
  for (const row of view.rows) listEl.append(stopButton(row));
}

function emptyNote(text) {
  const p = document.createElement("p");
  p.className = "empty";
  p.textContent = text;
  return p;
}

function stopButton(row) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "stop-row";
  button.dataset.id = row.id;
  button.dataset.kind = row.kind;
  const time = document.createElement("span");
  time.className = "time";
  time.textContent = row.timeText;
  const body = document.createElement("span");
  body.className = "body";
  const line = document.createElement("span");
  line.className = "addr";
  const primary = document.createElement("span");
  primary.className = "road";
  primary.textContent = row.primary;
  line.append(primary);
  if (row.secondary) {
    const secondary = document.createElement("span");
    secondary.className = "jibun";
    secondary.textContent = row.secondary;
    line.append(secondary);
  }
  body.append(line);
  if (row.name || row.meta) {
    const extra = document.createElement("span");
    extra.className = "name";
    extra.textContent = [row.name, row.meta].filter(Boolean).join(" · ");
    body.append(extra);
  }
  button.append(time, body);
  const label = [row.timeText, row.primary, row.secondary, row.name].filter(Boolean).join(", ");
  button.setAttribute("aria-label", label);
  button.addEventListener("click", () => selectStop(row.id, { zoom: true }));
  return button;
}

function render({ fit = false, scrollList = false } = {}) {
  state.view = currentView();
  if (!state.view) return;
  renderDates();
  syncToggles();
  syncFiltersButton();
  renderList(state.view);
  renderRoadPane(state.view);
  if (SHOW_ADDRESS_LIST && scrollList && listPane) listPane.scrollTop = 0;
  if (state.selectedId && !findStop(state.selectedId)) {
    state.selectedId = null;
    mapCtl.closeInfo();
  }
  markSelected();
  mapCtl.sync(state.view, { fit });
}

function isRoadMode() {
  return state.viewMode === "road";
}

// 도로명 기준 보기: 같은 주소는 한 곳으로 합치고, 도로를 골랐으면 그 도로의 배송지만 보인다.
function roadModeStops(view) {
  const stops = roadViewStops((view && view.stops) || []);
  if (!state.roadSel) return stops;
  return stops.filter((stop) => stop.baseRoad === state.roadSel);
}

function stopsForMap(view) {
  if (isRoadMode()) return roadModeStops(view);
  return mapStopsForZone((view && view.stops) || [], state.timeline);
}

function syncViewSwitch() {
  const road = isRoadMode();
  $("vs-timeline").setAttribute("aria-pressed", road ? "false" : "true");
  $("vs-road").setAttribute("aria-pressed", road ? "true" : "false");
  roadPane.hidden = !road;
  if (SHOW_ADDRESS_LIST && listPane) listPane.hidden = road;
  const label = $("drawer-handle-label");
  if (label) label.textContent = road ? "도로명 목록" : "주소 목록";
  document.documentElement.classList.toggle("road-mode", road);
}

function setViewMode(mode) {
  if (!state.timeline) return;
  const next = mode === "road" ? "road" : "timeline";
  if (state.viewMode === next) return;
  state.viewMode = next;
  state.roadSel = null;
  state.selectedId = null;
  try {
    history.replaceState(null, "", next === "road" ? "?road" : location.pathname);
  } catch (err) {
    // The address bar is cosmetic.
  }
  syncViewSwitch();
  refreshMapSize();
  render({ fit: true });
}

function selectRoad(name) {
  state.roadSel = name && state.roadSel !== name ? name : null;
  state.selectedId = null;
  mapCtl.closeInfo();
  render({ fit: false });
  mapCtl.fitRoad(state.roadSel);
}

function renderRoadPane(view) {
  if (!isRoadMode()) return;
  const groups = groupStopsByBaseRoad((view && view.stops) || []);
  const total = groups.reduce((sum, group) => sum + group.stops.length, 0);
  $("road-summary").textContent = state.roadSel
    ? `${state.roadSel} · ${groups.find((group) => group.road === state.roadSel).stops.length}곳 (같은 주소는 한 곳)`
    : `도로명 기준 · ${BASE_ROAD_ORDER.length}개 도로 · ${total}곳 (같은 주소는 한 곳)`;
  const chips = $("road-chips");
  chips.replaceChildren();
  const all = document.createElement("button");
  all.type = "button";
  all.className = "road-chip road-chip-all";
  all.setAttribute("aria-pressed", state.roadSel ? "false" : "true");
  all.textContent = `전체 ${total}`;
  all.addEventListener("click", () => selectRoad(null));
  chips.append(all);
  groups.forEach((group, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "road-chip";
    button.dataset.road = group.road;
    button.setAttribute("aria-pressed", state.roadSel === group.road ? "true" : "false");
    const no = document.createElement("span");
    no.className = "road-no";
    no.textContent = String(index + 1);
    const name = document.createElement("span");
    name.className = "road-name";
    name.textContent = group.road;
    const count = document.createElement("span");
    count.className = "road-count";
    count.textContent = String(group.stops.length);
    button.append(no, name, count);
    button.addEventListener("click", () => selectRoad(group.road));
    chips.append(button);
  });
  const host = $("road-groups");
  host.replaceChildren();
  for (const group of groups) {
    if (state.roadSel && group.road !== state.roadSel) continue;
    const heading = document.createElement("h2");
    heading.className = "group-h road-h";
    const label = document.createElement("span");
    label.textContent = group.road;
    const count = document.createElement("span");
    count.className = "count";
    count.textContent = `${group.stops.length}곳`;
    heading.append(label, count);
    host.append(heading);
    if (!group.stops.length) {
      host.append(emptyNote("이 도로에 배송지가 없습니다."));
      continue;
    }
    for (const stop of group.stops) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "stop-row road-stop";
      button.dataset.id = stop.id;
      button.dataset.kind = stop.kind;
      const dot = document.createElement("span");
      dot.className = "road-dot";
      const body = document.createElement("span");
      body.className = "body";
      const line = document.createElement("span");
      line.className = "addr";
      const road = document.createElement("span");
      road.className = "road";
      road.textContent = roadListLabel(stop.road) || stripJibun(stop);
      line.append(road);
      body.append(line);
      if (stop.jibun) {
        const jibun = document.createElement("span");
        jibun.className = "jibun";
        jibun.textContent = roadListLabel(stop.jibun);
        line.append(jibun);
      }
      button.append(dot, body);
      button.addEventListener("click", () => selectStop(stop.id, { zoom: true }));
      host.append(button);
    }
  }
}

function stripJibun(stop) {
  return roadListLabel(stop.jibun);
}

const savedDraw = loadDrawnPolygons();
const draw = {
  mode: false,
  draft: savedDraw.draft || [],
  polygons: savedDraw.polygons || [],
  selectedId: null,
  toastTimer: 0,
};

const ZONE_FILL = "#0F766E";

function persistDraw() {
  saveDrawnPolygons(draw.polygons, draw.draft);
}

function eventLatLng(event) {
  const point = event && (event.coord || event.latlng);
  if (!point) return null;
  const lat = typeof point.lat === "function" ? point.lat() : point.lat;
  const lon = typeof point.lng === "function" ? point.lng() : point.lng;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat, lon };
}

function setMarkersClickable(on) {
  document.body.classList.toggle("zone-drawing", !on);
  if (mapCtl.backend !== "naver" || !mapCtl.markers) return;
  for (const marker of mapCtl.markers) {
    if (typeof marker.setClickable === "function") marker.setClickable(on);
  }
}

function showDrawToast(message) {
  const toast = $("draw-toast");
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(draw.toastTimer);
  draw.toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 2200);
}

function syncDrawUi() {
  const panel = $("draw-panel");
  const areaEl = $("draw-area");
  const nameWrap = $("draw-name-wrap");
  const nameInput = $("draw-name");
  const undoBtn = $("draw-undo");
  const doneBtn = $("draw-done");
  const deleteBtn = $("draw-delete");
  const exportBtn = $("draw-export");
  const exportFab = $("draw-export-fab");
  const drawBtn = $("draw-btn");
  if (!panel || !drawBtn) return;
  const selected = draw.polygons.find((item) => item.id === draw.selectedId) || null;
  const ring = draw.mode ? draw.draft : (selected ? selected.ring : []);
  const area = ring && ring.length >= 3 ? `총면적 ${formatAreaM2(polygonAreaM2(ring))}` : "";
  panel.hidden = !(draw.mode || selected);
  if (draw.mode) {
    areaEl.textContent = area || "지도를 눌러 꼭짓점을 찍으세요";
  } else {
    areaEl.textContent = area;
  }
  undoBtn.hidden = !draw.mode;
  doneBtn.hidden = !draw.mode;
  doneBtn.disabled = !draw.mode || draw.draft.length < 3;
  deleteBtn.hidden = !((selected && !draw.mode) || (draw.mode && draw.draft.length));
  nameWrap.hidden = !(selected && !draw.mode);
  if (selected && !draw.mode && document.activeElement !== nameInput) {
    nameInput.value = selected.name || "";
  }
  exportBtn.hidden = draw.polygons.length === 0 || !selected || draw.mode;
  exportFab.hidden = draw.polygons.length === 0 || !panel.hidden;
  drawBtn.setAttribute("aria-pressed", draw.mode ? "true" : "false");
}

function setDrawMode(on) {
  if (on && mapCtl.backend !== "naver") {
    showDrawToast("네이버 지도에서만 그릴 수 있습니다");
    return;
  }
  draw.mode = !!on;
  if (draw.mode) {
    draw.selectedId = null;
    clearSelection();
    setMarkersClickable(false);
  } else {
    setMarkersClickable(true);
  }
  persistDraw();
  mapCtl.renderDrawn();
}

function addDraftVertex(lat, lon) {
  draw.draft.push([lat, lon]);
  persistDraw();
  mapCtl.renderDrawn();
}

function undoDraftVertex() {
  if (!draw.draft.length) return;
  draw.draft.pop();
  persistDraw();
  mapCtl.renderDrawn();
}

function finishDraft() {
  if (draw.draft.length < 3) return;
  const polygon = {
    id: makeDrawnId(),
    name: "",
    ring: openRing(draw.draft),
  };
  draw.polygons.push(polygon);
  draw.draft = [];
  draw.mode = false;
  draw.selectedId = polygon.id;
  setMarkersClickable(true);
  persistDraw();
  mapCtl.renderDrawn();
}

function deleteSelectedDrawn() {
  if (draw.mode) {
    draw.draft = [];
    persistDraw();
    mapCtl.renderDrawn();
    return;
  }
  if (!draw.selectedId) return;
  draw.polygons = draw.polygons.filter((item) => item.id !== draw.selectedId);
  draw.selectedId = null;
  persistDraw();
  mapCtl.renderDrawn();
}

function selectDrawn(id) {
  if (draw.mode) return;
  draw.selectedId = id || null;
  if (id) clearSelection();
  mapCtl.renderDrawn();
}

function renameSelectedDrawn(name) {
  const selected = draw.polygons.find((item) => item.id === draw.selectedId);
  if (!selected) return;
  selected.name = String(name || "").trim().slice(0, 40);
  persistDraw();
  mapCtl.renderDrawn();
}

async function exportDrawn() {
  if (!draw.polygons.length) {
    showDrawToast("내보낼 구역이 없습니다");
    return;
  }
  const json = serializeDrawnPolygons(draw.polygons);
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

function handleMapClick(event) {
  const point = eventLatLng(event);
  if (draw.mode) {
    if (point) addDraftVertex(point.lat, point.lon);
    return;
  }
  if (picked) return;
  if (point) {
    const hit = findDrawnPolygonAt(point.lat, point.lon, draw.polygons);
    if (hit) {
      selectDrawn(hit.id);
      return;
    }
  }
  selectDrawn(null);
  clearSelection();
}

function vertexIcon() {
  return {
    content: '<div class="zone-vertex"></div>',
    size: new naver.maps.Size(16, 16),
    anchor: new naver.maps.Point(8, 8),
  };
}

// 공식 주간 구역 이름 글자 표시 여부 (사용자 요청으로 숨김)
const SHOW_ZONE_LABELS = false;

function zoneLabelIcon(name) {
  return {
    content: `<div class="zone-label">${escapeHtml(name)}</div>`,
    size: new naver.maps.Size(220, 36),
    anchor: new naver.maps.Point(110, 18),
  };
}


function onewayArrowIcon(angle, unverified) {
  const cls = unverified ? "oneway-arrow is-unverified" : "oneway-arrow";
  return {
    content: `<div class="oneway-arrow-wrap" style="transform:rotate(${Number(angle) || 0}deg)"><span class="${cls}"></span></div>`,
    size: new naver.maps.Size(24, 24),
    anchor: new naver.maps.Point(12, 12),
  };
}

function branchLabelIcon(name) {
  const { width, height } = branchLabelMetrics(name);
  return {
    content: `<div class="branch-road-label">${escapeHtml(name)}</div>`,
    size: new naver.maps.Size(width, height),
    anchor: new naver.maps.Point(width / 2, height / 2),
  };
}

function mapPointToPx(map, lat, lon) {
  if (map && typeof map.toPx === "function") {
    const ll = new naver.maps.LatLng(lat, lon);
    const pt = map.toPx(ll);
    return { x: pt.x, y: pt.y };
  }
  const zoom = typeof map.getZoom === "function" ? map.getZoom() : 16;
  const center = map.getCenter();
  const clat = typeof center.lat === "function" ? center.lat() : Number(center.lat);
  const clon = typeof center.lng === "function" ? center.lng() : Number(center.lng);
  let width = 400;
  let height = 820;
  if (typeof map.getSize === "function") {
    const size = map.getSize();
    width = size.width;
    height = size.height;
  } else if (map.el) {
    width = map.el.clientWidth;
    height = map.el.clientHeight;
  }
  const point = mercatorXY(lat, lon, zoom);
  const origin = mercatorXY(clat, clon, zoom);
  return { x: point.x - origin.x + width / 2, y: point.y - origin.y + height / 2 };
}

function stopMarkerBox(px) {
  return { x: px.x - 22, y: px.y - 22, w: 44, h: 44 };
}

function arrowMarkerBox(px) {
  return { x: px.x - 12, y: px.y - 12, w: 24, h: 24 };
}

function mapChromeBoxes(map) {
  let width = 400;
  let height = 820;
  if (map && typeof map.getSize === "function") {
    const size = map.getSize();
    width = size.width;
    height = size.height;
  } else if (map && map.el) {
    width = map.el.clientWidth;
    height = map.el.clientHeight;
  }
  return [
    { x: -40, y: -40, w: width + 80, h: 40 },
    { x: -40, y: height, w: width + 80, h: 40 },
    { x: -40, y: 0, w: 40, h: height },
    { x: width, y: 0, w: 40, h: height },
    { x: 0, y: height - 58, w: 96, h: 58 },
    { x: width - 52, y: height / 2 - 36, w: 52, h: 72 },
  ];
}

function toLatLngs(ring) {
  return (ring || []).map(([lat, lon]) => new naver.maps.LatLng(lat, lon));
}

function polygonStyle(selected, draft) {
  return {
    fillColor: ZONE_FILL,
    fillOpacity: draft ? 0.14 : selected ? 0.28 : 0.18,
    strokeColor: selected ? "#115E59" : ZONE_FILL,
    strokeWeight: selected ? 5 : 3,
    strokeOpacity: 0.95,
    zIndex: draft ? 5 : selected ? 7 : 4,
  };
}

const mapCtl = {
  backend: null,
  map: null,
  info: null,
  markers: [],
  lines: [],
  drawnShapes: [],
  drawnVertices: [],
  drawnLabels: [],
  drawnLine: null,
  roadLines: [],
  roadArrows: [],
  roadLabels: [],
  sig: "",
  authFailed: false,
  note: "",
  lastW: 0,
  lastH: 0,

  async ensure() {
    if (this.backend) {
      this.resize();
      return;
    }
    const id = clientId();
    if (!id) {
      this.useSchema("Client ID를 넣으면 네이버 지도가 표시됩니다.");
      return;
    }
    try {
      await loadNaver(id, () => {
        this.authFailed = true;
      });
      if (this.authFailed || !window.naver || !window.naver.maps || !window.naver.maps.Map) {
        this.useSchema("네이버 지도 인증에 실패했습니다. Web 서비스 URL을 확인해 주세요.");
        return;
      }
      this.useNaver();
    } catch (err) {
      this.useSchema("네이버 지도를 불러오지 못했습니다.");
    }
  },

  useSchema(note) {
    this.backend = "schema";
    this.note = note;
    this.sig = "";
    schemaEl.hidden = false;
    mapNote.hidden = false;
    mapNote.textContent = note;
    this.watchSize();
  },

  watchSize() {
    if (this.resizeObs) return;
    this.resizeObs = new ResizeObserver(() => {
      const width = mapPane.clientWidth;
      const height = mapPane.clientHeight;
      if (width === this.lastW && height === this.lastH) return;
      this.lastW = width;
      this.lastH = height;
      if (this.backend === "naver") this.resize();
      else if (this.backend === "schema" && state.view) {
        const selected = state.selectedId;
        this.drawSchema(state.view);
        if (selected) {
          const stop = state.view.stops.find((item) => item.id === selected);
          if (stop) this.open(stop, { zoom: false });
        } else this.highlight();
      }
    });
    this.resizeObs.observe(mapPane);
  },

  useNaver() {
    const rect = mapEl.getBoundingClientRect();
    const options = {
      zoom: 16,
      center: new naver.maps.LatLng(37.263, 127.049),
      size: new naver.maps.Size(Math.max(1, Math.round(rect.width)), Math.max(1, Math.round(rect.height))),
      scaleControl: false,
      mapDataControl: true,
      logoControl: true,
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
          [typeId]: styleApi.getNormalMap({ overlayType: "bg.ol.ts.ctt.lko" }),
        });
        options.mapTypeId = typeId;
      } catch (err) {
        // Keep the default base map if the style helper is unavailable.
      }
    }
    this.map = new naver.maps.Map(mapEl, options);
    this.info = new naver.maps.InfoWindow({
      content: "",
      borderWidth: 0,
      backgroundColor: "transparent",
      disableAnchor: true,
      pixelOffset: new naver.maps.Point(0, -16),
    });
    naver.maps.Event.addListener(this.map, "click", (event) => handleMapClick(event));
    naver.maps.Event.addListener(this.map, "zoom_changed", () => this.renderRoadOverlay());
    this.backend = "naver";
    schemaEl.hidden = true;
    mapNote.hidden = true;
    schemaInfo.hidden = true;
    this.sig = "";
    this.watchSize();
  },

  resize() {
    if (!this.map) return;
    const rect = mapEl.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    if (typeof this.map.autoResize === "function") this.map.autoResize();
    this.map.setSize(new naver.maps.Size(Math.round(rect.width), Math.round(rect.height)));
  },

  signature(view) {
    const ids = view.stops.map((stop) => stop.id).join(",");
    const paths = state.showPath ? view.paths.map((path) => `${path.kind}:${path.path.length}`).join(",") : "";
    const road = isRoadMode() ? `#road:${state.roadSel || ""}:${ids.length}` : "";
    return `${ids}#${paths}${road}`;
  },

  sync(view, { fit }) {
    if (!this.backend || !view) return;
    const sig = this.signature(view);
    let redrew = false;
    if (sig !== this.sig) {
      this.sig = sig;
      this.draw(view);
      redrew = true;
      if (fit) this.fit(view);
    } else if (fit) {
      this.fit(view);
      if (this.backend === "schema") redrew = true;
    }
    this.highlight();
    if (this.backend === "naver") {
      this.renderOfficial();
      this.renderRoadOverlay();
      this.renderRoadFocus();
    }
    if (redrew && state.selectedId) {
      const stop = view.stops.find((item) => item.id === state.selectedId);
      if (stop) this.open(stop, { zoom: false });
    }
  },

  draw(view) {
    if (this.backend === "naver") this.drawNaver(view);
    else this.drawSchema(view);
  },

  clearNaver() {
    for (const marker of this.markers) marker.setMap(null);
    for (const line of this.lines) line.setMap(null);
    this.markers = [];
    this.lines = [];
    this.clearOfficial();
    this.clearRoadOverlay();
    this.clearRoadFocus();
  },

  clearRoadFocus() {
    for (const shape of this.roadFocus || []) shape.setMap(null);
    this.roadFocus = [];
  },

  // 도로명 기준 보기: 기준 도로 선형을 옅게 깔고, 고른 도로는 굵게 강조한다.
  renderRoadFocus() {
    this.clearRoadFocus();
    if (!isRoadMode() || this.backend !== "naver" || !this.map || !naver.maps.Polyline) return;
    const sel = state.roadSel;
    for (const name of BASE_ROAD_ORDER) {
      if (sel && name === sel) continue;
      for (const piece of BASE_ROAD_LINES[name]) {
        this.roadFocus.push(new naver.maps.Polyline({
          map: this.map,
          path: toLatLngs(piece),
          strokeColor: "#7C3AED",
          strokeOpacity: sel ? 0.22 : 0.5,
          strokeWeight: 5,
          strokeLineCap: "round",
          strokeLineJoin: "round",
          clickable: false,
          zIndex: 2,
        }));
      }
    }
    if (!sel) return;
    for (const piece of BASE_ROAD_LINES[sel]) {
      const path = toLatLngs(piece);
      this.roadFocus.push(new naver.maps.Polyline({
        map: this.map, path, strokeColor: "#FFFFFF", strokeOpacity: 0.9, strokeWeight: 12,
        strokeLineCap: "round", strokeLineJoin: "round", clickable: false, zIndex: 3,
      }));
      this.roadFocus.push(new naver.maps.Polyline({
        map: this.map, path, strokeColor: "#7C3AED", strokeOpacity: 0.95, strokeWeight: 7,
        strokeLineCap: "round", strokeLineJoin: "round", clickable: false, zIndex: 4,
      }));
    }
  },

  // 고른 도로(선형 + 그 도로의 배송지)가 모두 보이게 맞춘다. 도로를 비우면 전체로 돌아간다.
  fitRoad(name) {
    if (this.backend !== "naver" || !this.map) return;
    if (!name) {
      if (state.view) this.fit(state.view);
      return;
    }
    const points = [];
    for (const piece of BASE_ROAD_LINES[name] || []) {
      for (const [lat, lon] of piece) points.push([lat, lon]);
    }
    for (const stop of this.mapStops || []) points.push([Number(stop.lat), Number(stop.lon)]);
    if (!points.length) return;
    const first = new naver.maps.LatLng(points[0][0], points[0][1]);
    const bounds = new naver.maps.LatLngBounds(first, first);
    for (const [lat, lon] of points.slice(1)) bounds.extend(new naver.maps.LatLng(lat, lon));
    try {
      this.map.fitBounds(bounds, { top: 56, right: 60, bottom: 40, left: 40 });
    } catch (err) {
      this.map.fitBounds(bounds, 48);
    }
  },

  clearOfficial() {
    for (const shape of this.officialShapes || []) shape.setMap(null);
    for (const marker of this.officialLabels || []) marker.setMap(null);
    this.officialShapes = [];
    this.officialLabels = [];
  },

  renderOfficial() {
    this.clearOfficial();
    if (this.backend !== "naver" || !this.map || !window.naver || !naver.maps.Polygon) return;
    if (state.day === false || isRoadMode()) return;
    const zones = officialDayZones(state.timeline);
    for (const zone of zones) {
      this.officialShapes.push(new naver.maps.Polygon({
        map: this.map,
        paths: toLatLngs(zone.ring),
        clickable: false,
        fillColor: "#E86A17",
        fillOpacity: 0.10,
        strokeColor: "#E86A17",
        strokeOpacity: 0.45,
        strokeWeight: 2,
        zIndex: 2,
      }));
      const center = ringCentroid(zone.ring);
      if (SHOW_ZONE_LABELS && center && zone.name) {
        this.officialLabels.push(new naver.maps.Marker({
          map: this.map,
          position: new naver.maps.LatLng(center.lat, center.lon),
          clickable: false,
          zIndex: 6,
          icon: {
            content: `<div class="official-zone-label">${escapeHtml(zone.name)}</div>`,
            size: new naver.maps.Size(220, 36),
            anchor: new naver.maps.Point(110, 18),
          },
        }));
      }
    }
  },


  clearRoadOverlay() {
    for (const line of this.roadLines || []) line.setMap(null);
    for (const marker of this.roadArrows || []) marker.setMap(null);
    for (const marker of this.roadLabels || []) marker.setMap(null);
    this.roadLines = [];
    this.roadArrows = [];
    this.roadLabels = [];
  },

  renderRoadOverlay() {
    this.clearRoadOverlay();
    if (!state.showRoadOverlay || isRoadMode()) return;
    if (this.backend !== "naver" || !this.map || !window.naver || !naver.maps.Polyline) return;
    const overlay = officialRoadOverlay(state.timeline);
    const zoom = typeof this.map.getZoom === "function" ? this.map.getZoom() : 16;
    const showArrows = zoom >= 14;
    const showLabels = zoom >= 15;
    for (const item of overlay.oneways || []) {
      const unverified = item.status === "unverified";
      this.roadLines.push(new naver.maps.Polyline({
        map: this.map,
        path: toLatLngs(item.path),
        strokeColor: unverified ? "#E67800" : "#C81432",
        strokeOpacity: unverified ? 0.8 : 0.92,
        strokeWeight: 3,
        strokeStyle: unverified ? "dash" : "solid",
        strokeLineCap: "round",
        strokeLineJoin: "round",
        clickable: false,
        zIndex: 3,
      }));
      if (showArrows) {
        for (const pt of walkPath(item.path, 55, 16)) {
          this.roadArrows.push(new naver.maps.Marker({
            map: this.map,
            position: new naver.maps.LatLng(pt.lat, pt.lon),
            clickable: false,
            zIndex: 7,
            icon: onewayArrowIcon(pt.angle, unverified),
          }));
        }
      }
    }
    const candidates = [];
    for (const item of overlay.branches || []) {
      this.roadLines.push(new naver.maps.Polyline({
        map: this.map,
        path: toLatLngs(item.path),
        strokeColor: "#5C564E",
        strokeOpacity: 0.22,
        strokeWeight: 2,
        clickable: false,
        zIndex: 3,
      }));
      if (!showLabels) continue;
      const mid = midPathPoint(item.path);
      if (!mid) continue;
      const px = mapPointToPx(this.map, mid.lat, mid.lon);
      candidates.push({
        name: item.name,
        lat: mid.lat,
        lon: mid.lon,
        x: px.x,
        y: px.y,
        length: pathLengthM(item.path),
      });
    }
    if (showLabels) {
      const zoom = typeof this.map.getZoom === "function" ? this.map.getZoom() : 16;
      const obstacles = [];
      for (const stop of this.mapStops || []) {
        obstacles.push(stopMarkerBox(mapPointToPx(this.map, Number(stop.lat), Number(stop.lon))));
      }
      if (showArrows) {
        for (const item of overlay.oneways || []) {
          for (const pt of walkPath(item.path, 55, 16)) {
            obstacles.push(arrowMarkerBox(mapPointToPx(this.map, pt.lat, pt.lon)));
          }
        }
      }
      const picked = pickBranchLabels(clusterBranchCandidates(candidates, 160), obstacles.concat(mapChromeBoxes(this.map)));
      for (const item of picked) {
        const pos = (item.dx || item.dy)
          ? offsetLatLon(item.lat, item.lon, item.dx, item.dy, zoom)
          : { lat: item.lat, lon: item.lon };
        this.roadLabels.push(new naver.maps.Marker({
          map: this.map,
          position: new naver.maps.LatLng(pos.lat, pos.lon),
          clickable: false,
          zIndex: 8,
          icon: branchLabelIcon(item.name),
        }));
      }
    }
  },

  clearDrawn() {
    for (const shape of this.drawnShapes) shape.setMap(null);
    for (const marker of this.drawnVertices) marker.setMap(null);
    for (const marker of this.drawnLabels) marker.setMap(null);
    if (this.drawnLine) this.drawnLine.setMap(null);
    this.drawnShapes = [];
    this.drawnVertices = [];
    this.drawnLabels = [];
    this.drawnLine = null;
  },

  renderDrawn() {
    this.clearDrawn();
    syncDrawUi();
    if (this.backend !== "naver" || !this.map || !window.naver || !naver.maps.Polygon) return;
    for (const polygon of draw.polygons) {
      const selected = polygon.id === draw.selectedId && !draw.mode;
      const shape = new naver.maps.Polygon({
        map: this.map,
        paths: toLatLngs(polygon.ring),
        clickable: !draw.mode,
        ...polygonStyle(selected, false),
      });
      const id = polygon.id;
      naver.maps.Event.addListener(shape, "click", () => {
        picked = true;
        setTimeout(() => { picked = false; }, 0);
        selectDrawn(id);
      });
      this.drawnShapes.push(shape);
      if (polygon.name) {
        const center = ringCentroid(polygon.ring);
        if (center) {
          this.drawnLabels.push(new naver.maps.Marker({
            map: this.map,
            position: new naver.maps.LatLng(center.lat, center.lon),
            clickable: false,
            zIndex: 6,
            icon: zoneLabelIcon(polygon.name),
          }));
        }
      }
    }
    if (!draw.mode) return;
    if (draw.draft.length >= 3 && naver.maps.Polygon) {
      this.drawnShapes.push(new naver.maps.Polygon({
        map: this.map,
        paths: toLatLngs(draw.draft),
        clickable: false,
        ...polygonStyle(true, true),
      }));
    } else if (draw.draft.length === 2 && naver.maps.Polyline) {
      this.drawnLine = new naver.maps.Polyline({
        map: this.map,
        path: toLatLngs(draw.draft),
        strokeColor: ZONE_FILL,
        strokeWeight: 3,
        strokeOpacity: 0.9,
        clickable: false,
        zIndex: 5,
      });
    }
    for (const [lat, lon] of draw.draft) {
      this.drawnVertices.push(new naver.maps.Marker({
        map: this.map,
        position: new naver.maps.LatLng(lat, lon),
        clickable: false,
        zIndex: 8,
        icon: vertexIcon(),
      }));
    }
  },

  drawNaver(view) {
    this.clearNaver();
    this.closeInfo();
    if (state.showPath) {
      for (const path of view.paths) {
        this.lines.push(new naver.maps.Polyline({
          map: this.map,
          path: path.path.map(([lat, lon]) => new naver.maps.LatLng(lat, lon)),
          strokeColor: path.kind === "야간" ? "#1D4ED8" : "#E86A17",
          strokeOpacity: 0.8,
          strokeWeight: 4,
          strokeLineCap: "round",
          strokeLineJoin: "round",
          zIndex: 1,
          clickable: false,
        }));
      }
    }
    this.mapStops = stopsForMap(view);
    for (const stop of this.mapStops) {
      const marker = new naver.maps.Marker({
        position: new naver.maps.LatLng(stop.lat, stop.lon),
        map: this.map,
        zIndex: stop.representative ? 12 : 10,
        icon: stop.representative ? repIcon(stop) : dotIcon(stop),
      });
      naver.maps.Event.addListener(marker, "click", () => selectStop(stop.id, { zoom: false }));
      this.markers.push(marker);
    }
    if (draw.mode) setMarkersClickable(false);
    this.renderOfficial();
    this.renderRoadOverlay();
    this.renderRoadFocus();
    this.renderDrawn();
  },

  drawSchema(view) {
    schemaEl.replaceChildren();
    schemaInfo.hidden = true;
    const width = Math.max(schemaEl.clientWidth, mapPane.clientWidth, 1);
    const height = Math.max(schemaEl.clientHeight, mapPane.clientHeight, 1);
    const mapStops = stopsForMap(view);
    if (!mapStops.length) return;
    const points = mapStops.map((stop) => ({ lat: stop.lat, lon: stop.lon }));
    if (state.showPath) {
      for (const path of view.paths) {
        for (const pair of path.path) points.push({ lat: pair[0], lon: pair[1] });
      }
    }
    const proj = project(points, width, height);
    if (state.showPath && view.paths.length) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
      for (const path of view.paths) {
        const line = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
        line.setAttribute("fill", "none");
        line.setAttribute("stroke", path.kind === "야간" ? "#1D4ED8" : "#E86A17");
        line.setAttribute("stroke-width", "3");
        line.setAttribute("stroke-linecap", "round");
        line.setAttribute("stroke-linejoin", "round");
        line.setAttribute("opacity", "0.85");
        line.setAttribute("points", path.path.map(([lat, lon]) => {
          const point = proj({ lat, lon });
          return `${point.x},${point.y}`;
        }).join(" "));
        svg.append(line);
      }
      schemaEl.append(svg);
    }
    const placed = separatePoints(mapStops.map((stop) => proj(stop)), 40).map((point) => ({
      x: Math.min(width - 22, Math.max(22, point.x)),
      y: Math.min(height - 22, Math.max(46, point.y)),
    }));
    mapStops.forEach((stop, index) => {
      const model = infoModel(stop);
      const point = placed[index];
      const button = document.createElement("button");
      button.type = "button";
      button.className = "dot-btn";
      button.dataset.kind = stop.kind;
      button.dataset.id = stop.id;
      button.style.left = `${point.x}px`;
      button.style.top = `${point.y}px`;
      button.setAttribute("aria-label", `${model.primary}, ${model.badge}`);
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        selectStop(stop.id, { zoom: false });
      });
      schemaEl.append(button);
    });
  },

  fit(view) {
    const mapStops = this.mapStops || stopsForMap(view);
    if (!mapStops.length) return;
    if (this.backend === "naver") {
      if (mapStops.length === 1) {
        const only = mapStops[0];
        this.map.setCenter(new naver.maps.LatLng(only.lat, only.lon));
        this.map.setZoom(16);
        return;
      }
      const first = new naver.maps.LatLng(mapStops[0].lat, mapStops[0].lon);
      const bounds = new naver.maps.LatLngBounds(first, first);
      for (const stop of mapStops.slice(1)) {
        bounds.extend(new naver.maps.LatLng(stop.lat, stop.lon));
      }
      try {
        this.map.fitBounds(bounds, { top: 48, right: 56, bottom: 36, left: 24 });
      } catch (err) {
        this.map.fitBounds(bounds, 48);
      }
      return;
    }
    this.drawSchema(view);
  },

  highlight() {
    for (const button of mapPane.querySelectorAll(".dot-btn")) {
      const on = button.dataset.id === state.selectedId;
      button.classList.toggle("is-selected", on);
    }
    if (this.backend === "naver") {
      const mapStops = this.mapStops || [];
      this.markers.forEach((marker, index) => {
        const stop = mapStops[index];
        if (stop && marker.setZIndex) marker.setZIndex(stop.id === state.selectedId ? 20 : 10);
      });
    }
  },

  open(stop, { zoom }) {
    if (this.backend === "naver" && this.map) {
      const position = new naver.maps.LatLng(stop.lat, stop.lon);
      if (zoom) {
        if (typeof this.map.morph === "function") this.map.morph(position, STOP_ZOOM);
        else {
          this.map.setCenter(position);
          this.map.setZoom(STOP_ZOOM);
        }
      }
      const list = this.mapStops || state.view.stops;
      const marker = this.markers[list.findIndex((item) => item.id === stop.id)] || null;
      this.info.setContent(sizedInfoHtml(stop));
      if (marker) this.info.open(this.map, marker);
      else this.info.open(this.map, position);
      requestAnimationFrame(() => this.restyleInfoChrome());
      this.highlight();
      return;
    }
    schemaInfo.innerHTML = sizedInfoHtml(stop);
    schemaInfo.hidden = false;
    schemaInfo.style.transform = "translate(-50%, calc(-100% - 8px))";
    const button = buttonById(schemaEl, stop.id);
    if (button) {
      schemaInfo.style.left = button.style.left;
      schemaInfo.style.top = button.style.top;
    }
    this.highlight();
    requestAnimationFrame(() => {
      const card = schemaInfo.getBoundingClientRect();
      const pane = mapPane.getBoundingClientRect();
      if (card.top < pane.top + 28) {
        schemaInfo.style.transform = "translate(-50%, 14px)";
      }
    });
  },

  restyleInfoChrome() {
    const card = mapEl.querySelector(".iw") || schemaInfo.querySelector(".iw");
    if (!card) return;
    let node = card.parentElement;
    for (let i = 0; i < 8 && node && node !== mapPane; i += 1) {
      node.style.background = "transparent";
      node.style.backgroundColor = "transparent";
      node.style.border = "0";
      node.style.borderWidth = "0";
      node.style.boxShadow = "none";
      node = node.parentElement;
    }
  },

  closeInfo() {

    if (this.info && this.info.getMap && this.info.getMap()) this.info.close();
    schemaInfo.hidden = true;
    schemaInfo.replaceChildren();
  },

  reset() {
    this.sig = "";
    this.clearNaver();
    this.clearDrawn();
    this.closeInfo();
    schemaEl.replaceChildren();
  },
};

schemaEl.addEventListener("click", () => {
  if (picked) return;
  clearSelection();
});

function repIcon(stop) {
  const model = infoModel(stop);
  const road = escapeHtml(model.primary);
  const jibun = model.secondary ? `<p class="rep-jibun">${escapeHtml(model.secondary)}</p>` : "";
  const content = (
    `<div class="rep-mark">` +
    `<button type="button" class="dot-btn" data-kind="${escapeHtml(stop.kind)}" data-source="${escapeHtml(stop.source || "delivery")}" data-id="${escapeHtml(stop.id)}" aria-label="${road}"></button>` +
    `<div class="rep-label"><p class="rep-road">${road}</p>${jibun}</div>` +
    `</div>`
  );
  let width = 200;
  let height = 44;
  if (typeof document !== "undefined" && document.body) {
    const host = document.createElement("div");
    host.style.cssText = "position:absolute;left:0;top:0;opacity:0;pointer-events:none;z-index:-1;";
    host.innerHTML = content;
    document.body.appendChild(host);
    const box = host.firstElementChild.getBoundingClientRect();
    width = Math.ceil(box.width) + 2;
    height = Math.max(44, Math.ceil(box.height) + 2);
    host.remove();
  }
  return {
    content,
    size: new naver.maps.Size(width, height),
    anchor: new naver.maps.Point(22, Math.min(22, height / 2)),
  };
}

function dotIcon(stop) {
  const model = infoModel(stop);
  return {
    content: `<button type="button" class="dot-btn" data-kind="${escapeHtml(stop.kind)}" data-source="${escapeHtml(stop.source || "delivery")}" data-id="${escapeHtml(stop.id)}" aria-label="${escapeHtml(model.primary)}"></button>`,
    size: new naver.maps.Size(44, 44),
    anchor: new naver.maps.Point(22, 22),
  };
}

function separatePoints(points, gap) {
  const placed = points.map((point) => ({ x: point.x, y: point.y }));
  for (let pass = 0; pass < 12; pass += 1) {
    let moved = false;
    for (let i = 0; i < placed.length; i += 1) {
      for (let j = 0; j < i; j += 1) {
        let dx = placed[i].x - placed[j].x;
        let dy = placed[i].y - placed[j].y;
        let dist = Math.hypot(dx, dy);
        if (dist < 0.01) {
          dx = 1;
          dy = 0;
          dist = 1;
        }
        if (dist < gap) {
          const push = (gap - dist) / 2;
          placed[i].x += (dx / dist) * push;
          placed[i].y += (dy / dist) * push;
          placed[j].x -= (dx / dist) * push;
          placed[j].y -= (dy / dist) * push;
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
  return placed;
}

function project(points, width, height) {
  let minLat = Math.min(...points.map((point) => point.lat));
  let maxLat = Math.max(...points.map((point) => point.lat));
  let minLon = Math.min(...points.map((point) => point.lon));
  let maxLon = Math.max(...points.map((point) => point.lon));
  const latPad = Math.max((maxLat - minLat) * 0.22, 0.0015);
  const lonPad = Math.max((maxLon - minLon) * 0.22, 0.0015);
  minLat -= latPad;
  maxLat += latPad;
  minLon -= lonPad;
  maxLon += lonPad;
  const innerW = Math.max(width - 28, 1);
  const innerH = Math.max(height - 56, 1);
  return (point) => ({
    x: 14 + ((point.lon - minLon) / (maxLon - minLon)) * innerW,
    y: 40 + ((maxLat - point.lat) / (maxLat - minLat)) * innerH,
  });
}

function loadNaver(id, onAuthFailure) {
  window.navermap_authFailure = onAuthFailure;
  return new Promise((resolve, reject) => {
    if (window.naver && window.naver.maps && window.naver.maps.Map) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    // Current NCP Maps v3 parameter. Do not switch this back to the old name.
    script.src = `https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${encodeURIComponent(id)}`;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("map"));
    document.head.appendChild(script);
  });
}

async function loadPayload() {
  const url = new URL("data/timeline.enc.json", document.baseURI);
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error("fetch");
  return response.json();
}

function showApp() {
  lockScreen.hidden = true;
  app.hidden = false;
}

async function unlock(password, remember) {
  const raw = await decryptTimeline(state.payload, password);
  const timeline = normalize(raw);
  if (!timeline.days.length) throw new Error("empty");
  state.timeline = timeline;
  state.date = newestDate(timeline);
  state.mode = "all";
  state.night = true;
  state.day = true;
  state.showPath = false;
  state.showRoadOverlay = true;
  state.selectedId = null;
  state.viewMode = wantsRoadView() ? "road" : "timeline";
  state.roadSel = null;
  syncViewSwitch();
  writeSaved(remember ? password : "");
  passwordInput.value = "";
  showError("");
  showApp();
  await new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
  render({ fit: true, scrollList: true });
  await mapCtl.ensure();
  mapCtl.sync(state.view, { fit: true });
}

// 목록 서랍: PC는 마우스를 올리면 열리고 떼면 닫힌다. 터치 기기는 손잡이를 탭해 여닫는다.
const drawer = {
  el: $("list-drawer"),
  handle: $("drawer-handle"),
  hoverOpen: false,
  tapOpen: false,
  closeTimer: 0,
};

function hoverCapable() {
  try {
    return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  } catch (err) {
    return false;
  }
}

function syncDrawer() {
  const open = drawer.hoverOpen || drawer.tapOpen;
  drawer.el.dataset.open = open ? "true" : "false";
  drawer.handle.setAttribute("aria-expanded", open ? "true" : "false");
}

function bindDrawer() {
  if (!drawer.el || !drawer.handle) return;
  drawer.el.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "mouse" || !hoverCapable()) return;
    clearTimeout(drawer.closeTimer);
    drawer.hoverOpen = true;
    syncDrawer();
  });
  drawer.el.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "mouse" || !hoverCapable()) return;
    clearTimeout(drawer.closeTimer);
    drawer.closeTimer = setTimeout(() => {
      drawer.hoverOpen = false;
      syncDrawer();
    }, 250);
  });
  drawer.handle.addEventListener("click", (event) => {
    // 마우스 클릭은 이미 올려 둔 상태라 토글하면 오히려 닫힌다. 키보드(detail 0)와 터치만 토글.
    if (event.detail > 0 && hoverCapable()) return;
    drawer.tapOpen = !(drawer.hoverOpen || drawer.tapOpen);
    if (!drawer.tapOpen) drawer.hoverOpen = false;
    syncDrawer();
  });
  drawer.el.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && (drawer.hoverOpen || drawer.tapOpen)) {
      drawer.hoverOpen = false;
      drawer.tapOpen = false;
      syncDrawer();
      drawer.handle.focus();
    }
  });
  syncDrawer();
}

function lock() {
  state.timeline = null;
  state.view = null;
  state.selectedId = null;
  state.date = null;
  writeSaved("");
  rememberBox.checked = false;
  passwordInput.value = "";
  showError("");
  listEl.replaceChildren();
  summaryEl.textContent = "";
  datesEl.replaceChildren();
  roadPane.hidden = true;
  mapCtl.reset();
  app.hidden = true;
  lockScreen.hidden = false;
  passwordInput.focus();
}

function bind() {
  lockForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const password = passwordInput.value;
    if (!password) {
      showError("비밀번호를 입력하세요.");
      return;
    }
    unlockButton.disabled = true;
    unlockButton.textContent = "여는 중…";
    try {
      await unlock(password, rememberBox.checked);
    } catch (err) {
      showError(messageFor(err));
    } finally {
      unlockButton.disabled = false;
      unlockButton.textContent = "열기";
    }
  });
  $("lock-btn").addEventListener("click", lock);
  $("vs-timeline").addEventListener("click", () => setViewMode("timeline"));
  $("vs-road").addEventListener("click", () => setViewMode("road"));
  bindDrawer();
  $("filters-btn").addEventListener("click", toggleFilters);
  $("toggle-night").addEventListener("click", () => {
    state.night = !state.night;
    state.selectedId = null;
    render({ fit: true, scrollList: true });
  });
  $("toggle-day").addEventListener("click", () => {
    state.day = !state.day;
    state.selectedId = null;
    render({ fit: true, scrollList: true });
  });
  $("toggle-path").addEventListener("click", () => {
    state.showPath = !state.showPath;
    render({ fit: false });
  });
  $("toggle-roads").addEventListener("click", () => {
    state.showRoadOverlay = !state.showRoadOverlay;
    syncToggles();
    if (mapCtl) mapCtl.renderRoadOverlay();
  });
  $("draw-btn").addEventListener("click", () => setDrawMode(!draw.mode));
  $("draw-undo").addEventListener("click", () => undoDraftVertex());
  $("draw-done").addEventListener("click", () => finishDraft());
  $("draw-delete").addEventListener("click", () => deleteSelectedDrawn());
  $("draw-export").addEventListener("click", () => exportDrawn());
  $("draw-export-fab").addEventListener("click", () => exportDrawn());
  $("draw-name").addEventListener("change", (event) => renameSelectedDrawn(event.target.value));
  $("draw-name").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.target.blur();
    }
  });
  syncDrawUi();
}

function wantsRoadView() {
  try {
    return location.hash === "#road" || /(?:^|[?&])road(?:&|=|$)/.test(location.search);
  } catch (err) {
    return false;
  }
}

function isPlanView() {
  try {
    return location.hash === "#plan" || /(?:^|[?&])plan(?:&|=|$)/.test(location.search);
  } catch (err) {
    return false;
  }
}

async function bootPlan() {
  // Label-free roads + building footprints only. No encrypted timeline, no overlays.
  const SW = [37.247, 127.037];
  const NE = [37.286, 127.068];
  const page = $("plan-page");
  const mapEl = $("plan-map");
  const note = $("plan-note");
  document.documentElement.classList.add("plan-view");
  if (page) page.hidden = false;
  function showNote(text) {
    if (!note) return;
    note.hidden = false;
    note.textContent = text;
  }
  const id = clientId();
  if (!id) {
    showNote("지도를 불러오지 못했습니다.");
    return;
  }
  try {
    await loadNaver(id, () => showNote("지도를 불러오지 못했습니다."));
  } catch (err) {
    showNote("지도를 불러오지 못했습니다.");
    return;
  }
  if (!window.naver || !naver.maps || !naver.maps.Map) {
    showNote("지도를 불러오지 못했습니다.");
    return;
  }
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const rect = mapEl.getBoundingClientRect();
  const options = {
    zoom: 16,
    center: new naver.maps.LatLng(37.263, 127.049),
    size: new naver.maps.Size(Math.max(1, Math.round(rect.width)), Math.max(1, Math.round(rect.height))),
    scaleControl: false,
    mapDataControl: false,
    mapTypeControl: false,
    logoControl: true,
    zoomControl: false,
  };
  const styleApi = naver.maps.NaverStyleMapTypeOptions;
  if (styleApi && typeof styleApi.getNormalMap === "function") {
    try {
      const typeId = (naver.maps.MapTypeId && naver.maps.MapTypeId.NORMAL) || "normal";
      options.mapTypes = new naver.maps.MapTypeRegistry({
        [typeId]: styleApi.getNormalMap({ overlayType: "bg.ol" }),
      });
      options.mapTypeId = typeId;
    } catch (err) {
      // Keep the default base map if the style helper is unavailable.
    }
  }
  const map = new naver.maps.Map(mapEl, options);
  if (typeof map.autoResize === "function") map.autoResize();
  const size = mapEl.getBoundingClientRect();
  if (size.width >= 2 && size.height >= 2 && typeof map.setSize === "function") {
    map.setSize(new naver.maps.Size(Math.round(size.width), Math.round(size.height)));
  }
  const bounds = new naver.maps.LatLngBounds(
    new naver.maps.LatLng(SW[0], SW[1]),
    new naver.maps.LatLng(NE[0], NE[1]),
  );
  try {
    map.fitBounds(bounds, { top: 24, right: 56, bottom: 24, left: 24 });
  } catch (err) {
    map.fitBounds(bounds);
  }
  const zoomIn = $("plan-zoom-in");
  const zoomOut = $("plan-zoom-out");
  if (zoomIn) zoomIn.addEventListener("click", () => map.setZoom(map.getZoom() + 1));
  if (zoomOut) zoomOut.addEventListener("click", () => map.setZoom(map.getZoom() - 1));
  window.__planMap = map;
}

async function boot() {
  if (isPlanView()) {
    await bootPlan();
    return;
  }
  bind();
  try {
    state.payload = await loadPayload();
  } catch (err) {
    showError("기록을 불러오지 못했습니다.");
    document.documentElement.classList.remove("booting");
    return;
  }
  const saved = readSaved();
  if (!saved) {
    document.documentElement.classList.remove("booting");
    passwordInput.focus();
    return;
  }
  try {
    await unlock(saved, true);
  } catch (err) {
    writeSaved("");
    showError("저장된 비밀번호로 열지 못했습니다.");
  } finally {
    document.documentElement.classList.remove("booting");
  }
}

boot();

if (typeof window !== "undefined") {
  window.__deliveryApp = {
    setDayZones(zones) {
      if (!state.timeline) return false;
      state.timeline.dayZones = normalizeDayZones(zones);
      if (mapCtl) mapCtl.sig = "";
      render({ fit: true });
      return true;
    },
    officialZones() {
      return officialDayZones(state.timeline);
    },
    setRoadOverlay(overlay) {
      if (!state.timeline) return false;
      state.timeline.roadOverlay = normalizeRoadOverlay(overlay);
      if (mapCtl) mapCtl.renderRoadOverlay();
      return true;
    },
    roadOverlay() {
      return officialRoadOverlay(state.timeline);
    },
    setMapView(lat, lon, zoom) {
      if (!mapCtl || !mapCtl.map) return false;
      if (lat != null && lon != null) mapCtl.map.setCenter(new naver.maps.LatLng(lat, lon));
      if (zoom != null && typeof mapCtl.map.setZoom === "function") mapCtl.map.setZoom(zoom);
      mapCtl.renderRoadOverlay();
      return true;
    },
  };
}
