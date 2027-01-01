// Device-only search pins for dong.html. Never share, export with polygons, or send over the network.

export const DONG_SEARCH_PINS_KEY = "delivery-timeline.v1.dong-search-pins";
export const DONG_SEARCH_PINS_VISIBLE_KEY = "delivery-timeline.v1.dong-search-pins-visible";
export const DONG_SEARCH_PIN_PRIVACY = "검색한 주소는 이 폰에만 남습니다.";
export const DONG_SEARCH_PIN_RESTORE_CONFIRM = "이 기기의 검색 핀을 백업 파일로 바꿀까요?";
export const DONG_SEARCH_PIN_RESTORE_INVALID = "검색 핀 백업 파일이 아닙니다.";
export const DONG_SEARCH_PIN_CLEAR_CONFIRM = "검색 핀을 모두 지울까요?";
export const DONG_SEARCH_PIN_ZOOM = 17;

function storeOf(storage) {
  if (storage !== undefined) return storage;
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch (err) {
    return null;
  }
}

function cleanAddress(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

export function dongSearchPinKey(view) {
  const road = cleanAddress(view && (view.copyRoad || view.road)).toLowerCase();
  const jibun = cleanAddress(view && (view.copyJibun || view.jibun)).replace(/^지번\)\s*/, "").toLowerCase();
  if (road) return `road:${road}`;
  if (jibun) return `jibun:${jibun}`;
  const lat = Number(view && view.lat);
  const lon = Number(view && view.lon);
  if (Number.isFinite(lat) && Number.isFinite(lon)) return `pt:${lat.toFixed(5)},${lon.toFixed(5)}`;
  return "";
}

export function normalizeDongSearchPin(raw) {
  if (!raw || typeof raw !== "object") return null;
  const lat = Number(raw.lat);
  const lon = Number(raw.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const road = cleanAddress(raw.road || raw.copyRoad);
  const copyRoad = cleanAddress(raw.copyRoad || raw.road);
  const copyJibun = cleanAddress(raw.copyJibun || String(raw.jibun || "").replace(/^지번\)\s*/, ""));
  const jibun = cleanAddress(raw.jibun) || (copyJibun ? `지번) ${copyJibun}` : "");
  if (!road && !copyRoad && !copyJibun) return null;
  const id = String(raw.id || "").trim() || dongSearchPinKey({ copyRoad, copyJibun, lat, lon });
  if (!id) return null;
  const createdAt = Number(raw.createdAt) || Date.now();
  const searchedAt = Number(raw.searchedAt) || createdAt;
  const updatedAt = Number(raw.updatedAt) || searchedAt;
  return {
    id,
    road: road || copyRoad || copyJibun,
    jibun,
    copyRoad: copyRoad || road,
    copyJibun,
    lat,
    lon,
    dongLabel: cleanAddress(raw.dongLabel),
    inside: raw.inside !== false && raw.dongLabel !== "배송권역 밖",
    createdAt,
    searchedAt,
    updatedAt,
  };
}

export function parseDongSearchPinStore(json) {
  if (!json) return { pins: [], deleted: {}, restoreAt: 0 };
  try {
    const data = typeof json === "string" ? JSON.parse(json) : json;
    const rows = Array.isArray(data) ? data : data && Array.isArray(data.pins) ? data.pins : [];
    const deleted = {};
    if (data && data.deleted && typeof data.deleted === "object" && !Array.isArray(data.deleted)) {
      for (const [id, stamp] of Object.entries(data.deleted)) {
        const when = Number(stamp);
        if (id && when) deleted[id] = when;
      }
    }
    return {
      pins: rows.map(normalizeDongSearchPin).filter(Boolean),
      deleted,
      restoreAt: Number(data && data.restoreAt) || 0,
    };
  } catch (err) {
    return { pins: [], deleted: {}, restoreAt: 0 };
  }
}

export function serializeDongSearchPins(pins, deleted = {}, restoreAt = 0) {
  return JSON.stringify({
    v: 1,
    pins: (pins || []).map(normalizeDongSearchPin).filter(Boolean),
    deleted: deleted && typeof deleted === "object" ? deleted : {},
    restoreAt: Number(restoreAt) || 0,
  });
}

export function isDongSearchPinBackup(json) {
  try {
    const data = typeof json === "string" ? JSON.parse(json) : json;
    if (!data || typeof data !== "object" || Array.isArray(data)) return false;
    if (!Array.isArray(data.pins)) return false;
    if (data.v != null && Number(data.v) !== 1) return false;
    if (data.polygons || data.memos) return false;
    return data.pins.every((row) => row && typeof row === "object" && Number.isFinite(Number(row.lat)) && Number.isFinite(Number(row.lon)));
  } catch (err) {
    return false;
  }
}

export function newerDongSearchPinRestore(left, right) {
  const a = Number(left && left.restoreAt) || 0;
  const b = Number(right && right.restoreAt) || 0;
  if (a === b) return null;
  return a > b ? left : right;
}

export function mergeDongSearchPinStores(left, right) {
  const a = left && Array.isArray(left.pins) ? left : parseDongSearchPinStore(left);
  const b = right && Array.isArray(right.pins) ? right : parseDongSearchPinStore(right);
  const newer = newerDongSearchPinRestore(a, b);
  if (newer) {
    return {
      pins: (newer.pins || []).map(normalizeDongSearchPin).filter(Boolean),
      deleted: { ...(newer.deleted || {}) },
      restoreAt: Number(newer.restoreAt) || 0,
    };
  }
  const deleted = { ...(a.deleted || {}) };
  for (const [id, stamp] of Object.entries(b.deleted || {})) {
    deleted[id] = Math.max(Number(deleted[id]) || 0, Number(stamp) || 0);
  }
  const byId = new Map();
  for (const pin of [...(a.pins || []), ...(b.pins || [])]) {
    const row = normalizeDongSearchPin(pin);
    if (!row) continue;
    const prev = byId.get(row.id);
    if (!prev || row.updatedAt >= prev.updatedAt) byId.set(row.id, row);
  }
  const pins = [...byId.values()].filter((pin) => !(deleted[pin.id] >= pin.updatedAt));
  return { pins, deleted, restoreAt: Math.max(Number(a.restoreAt) || 0, Number(b.restoreAt) || 0) };
}

export function applyDongSearchPinRestore(currentStore, backupStore, now = Date.now()) {
  const current = currentStore && Array.isArray(currentStore.pins) ? currentStore : parseDongSearchPinStore(currentStore);
  const backup = backupStore && Array.isArray(backupStore.pins) ? backupStore : parseDongSearchPinStore(backupStore);
  const latest = Math.max(
    now,
    Number(current.restoreAt) || 0,
    ...(current.pins || []).map((pin) => Number(pin.updatedAt) || 0),
    ...Object.values(current.deleted || {}).map((value) => Number(value) || 0),
    ...(backup.pins || []).map((pin) => Number(pin.updatedAt) || 0)
  );
  const stamp = latest + 1;
  const keep = new Set((backup.pins || []).map((pin) => pin && pin.id).filter(Boolean));
  const deleted = {};
  const absent = new Set([
    ...Object.keys(current.deleted || {}),
    ...Object.keys(backup.deleted || {}),
    ...(current.pins || []).map((pin) => pin && pin.id).filter(Boolean),
  ]);
  for (const id of absent) {
    if (!keep.has(id)) deleted[id] = stamp;
  }
  return {
    pins: (backup.pins || []).map((pin) => normalizeDongSearchPin({ ...pin, updatedAt: stamp })).filter(Boolean),
    deleted,
    restoreAt: stamp,
  };
}

export function loadDongSearchPinStore(storage) {
  const store = storeOf(storage);
  if (!store) return { pins: [], deleted: {}, restoreAt: 0 };
  try {
    return parseDongSearchPinStore(store.getItem(DONG_SEARCH_PINS_KEY) || "");
  } catch (err) {
    return { pins: [], deleted: {}, restoreAt: 0 };
  }
}

export function saveDongSearchPinStore(pins, deleted = {}, storage, restoreAt) {
  const store = storeOf(storage);
  if (!store) return false;
  try {
    const previous = loadDongSearchPinStore(storage);
    const stamp = restoreAt == null ? previous.restoreAt || 0 : restoreAt;
    store.setItem(DONG_SEARCH_PINS_KEY, serializeDongSearchPins(pins, deleted, stamp));
    return true;
  } catch (err) {
    return false;
  }
}

export function loadDongSearchPinsVisible(storage) {
  const store = storeOf(storage);
  if (!store) return true;
  try {
    const raw = store.getItem(DONG_SEARCH_PINS_VISIBLE_KEY);
    if (raw == null || raw === "") return true;
    return raw !== "0";
  } catch (err) {
    return true;
  }
}

export function saveDongSearchPinsVisible(visible, storage) {
  const store = storeOf(storage);
  if (!store) return false;
  try {
    store.setItem(DONG_SEARCH_PINS_VISIBLE_KEY, visible ? "1" : "0");
    return true;
  } catch (err) {
    return false;
  }
}

export function dongSearchPinsVisible(storage) {
  return loadDongSearchPinsVisible(storage);
}

export function upsertDongSearchPin(pins, view, now = Date.now()) {
  if (!view || !view.ok) return (pins || []).map(normalizeDongSearchPin).filter(Boolean);
  const id = dongSearchPinKey(view);
  const next = normalizeDongSearchPin({
    id,
    road: view.road,
    jibun: view.jibun,
    copyRoad: view.copyRoad,
    copyJibun: view.copyJibun,
    lat: view.lat,
    lon: view.lon,
    dongLabel: view.dongLabel,
    inside: view.dongLabel !== "배송권역 밖",
    searchedAt: now,
    updatedAt: now,
    createdAt: now,
  });
  if (!next) return (pins || []).map(normalizeDongSearchPin).filter(Boolean);
  const list = (pins || []).map(normalizeDongSearchPin).filter(Boolean);
  const index = list.findIndex((pin) => pin.id === next.id);
  if (index < 0) return [next, ...list];
  const current = list[index];
  list[index] = {
    ...next,
    createdAt: current.createdAt,
  };
  return list;
}

export function sortDongSearchPins(pins) {
  return [...(pins || [])].sort((a, b) => (b.searchedAt || 0) - (a.searchedAt || 0));
}

export function formatDongSearchPinDate(stamp) {
  const date = new Date(Number(stamp) || Date.now());
  if (Number.isNaN(date.getTime())) return "";
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${month}월 ${day}일 ${hour}:${minute}`;
}

export function rememberDongSearchPin(view, storage) {
  if (!view || !view.ok) return loadDongSearchPinStore(storage).pins;
  const current = loadDongSearchPinStore(storage);
  const pins = upsertDongSearchPin(current.pins, view);
  const id = dongSearchPinKey(view);
  const deleted = { ...(current.deleted || {}) };
  if (id) delete deleted[id];
  saveDongSearchPinStore(pins, deleted, storage, current.restoreAt || 0);
  if (typeof window !== "undefined" && typeof window.__dongPinReload === "function") window.__dongPinReload();
  return pins;
}

function copyTextWithTextarea(text) {
  if (typeof document === "undefined") return false;
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.left = "-9999px";
  document.body.appendChild(area);
  area.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch (err) {
    copied = false;
  }
  area.remove();
  return copied;
}

async function copyText(text) {
  if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      // Fall through when clipboard permission is blocked.
    }
  }
  return copyTextWithTextarea(text);
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function bindDongPinUi(map, win = globalThis) {
  const doc = win.document;
  if (!doc || !doc.getElementById("pin-panel")) return null;

  const panel = doc.getElementById("pin-panel");
  const menuBtn = doc.getElementById("pin-menu-btn");
  const foldBtn = doc.getElementById("pin-fold-btn");
  const listEl = doc.getElementById("pin-list");
  const statusEl = doc.getElementById("pin-status");
  const visibleBtn = doc.getElementById("pin-visible-btn");
  const clearBtn = doc.getElementById("pin-clear-btn");
  const exportBtn = doc.getElementById("pin-export");
  const importBtn = doc.getElementById("pin-import");
  const importFile = doc.getElementById("pin-import-file");
  const popup = doc.getElementById("pin-popup");

  let store = loadDongSearchPinStore();
  let pins = store.pins;
  let deleted = store.deleted;
  let restoreAt = store.restoreAt || 0;
  let visible = loadDongSearchPinsVisible();
  let open = false;
  let selectedId = "";
  const markers = new Map();

  const showStatus = (message) => {
    if (!statusEl) return;
    statusEl.hidden = !message;
    statusEl.textContent = message || "";
  };

  const adoptStore = (next) => {
    pins = next.pins || [];
    deleted = next.deleted || {};
    restoreAt = next.restoreAt || 0;
  };

  const persist = () => {
    const stored = loadDongSearchPinStore();
    const restored = newerDongSearchPinRestore(stored, { pins, deleted, restoreAt });
    if (restored) {
      adoptStore(restored);
      saveDongSearchPinStore(pins, deleted, undefined, restoreAt);
      return;
    }
    const merged = mergeDongSearchPinStores(stored, { pins, deleted, restoreAt });
    adoptStore(merged);
    saveDongSearchPinStore(pins, deleted, undefined, restoreAt);
  };

  const closePopup = () => {
    selectedId = "";
    if (!popup) return;
    popup.hidden = true;
    popup.innerHTML = "";
  };

  const placePopup = () => {
    if (!popup || popup.hidden || !selectedId || !map) return;
    const pin = pins.find((row) => row.id === selectedId);
    if (!pin || !win.naver || !win.naver.maps) return;
    const projection = typeof map.getProjection === "function" ? map.getProjection() : null;
    if (!projection || typeof projection.fromCoordToOffset !== "function") return;
    const offset = projection.fromCoordToOffset(new win.naver.maps.LatLng(pin.lat, pin.lon));
    const mapEl = doc.getElementById("map");
    const mapRect = mapEl ? mapEl.getBoundingClientRect() : { left: 0, top: 0, width: win.innerWidth, height: win.innerHeight };
    const width = popup.offsetWidth || 180;
    const height = popup.offsetHeight || 80;
    let left = mapRect.left + offset.x - width / 2;
    let top = mapRect.top + offset.y - height - 36;
    if (top < 112) top = mapRect.top + offset.y + 22;
    left = Math.max(8, Math.min(left, win.innerWidth - width - 8));
    top = Math.max(112, Math.min(top, win.innerHeight - height - 8));
    popup.style.left = `${Math.round(left)}px`;
    popup.style.top = `${Math.round(top)}px`;
  };

  const openPopup = (pin) => {
    if (!popup || !pin) return;
    selectedId = pin.id;
    const jibun = pin.jibun ? `<p class="pin-popup-jibun">${escapeHtml(pin.jibun)}</p>` : "";
    const outside = pin.inside ? "" : `<p class="pin-popup-out">배송권역 밖</p>`;
    popup.innerHTML =
      `<div class="pin-popup-card">` +
      `<p class="pin-popup-road">${escapeHtml(pin.road)}</p>` +
      jibun +
      outside +
      `<div class="pin-popup-actions">` +
      `<button type="button" data-pin-delete="${escapeHtml(pin.id)}">외웠음</button>` +
      `<button type="button" data-pin-copy="road">주소 복사</button>` +
      (pin.copyJibun ? `<button type="button" data-pin-copy="jibun">지번 복사</button>` : "") +
      `</div>` +
      `<p class="pin-popup-status" hidden>복사됨</p>` +
      `</div>`;
    popup.hidden = false;
    placePopup();
    if (typeof win.requestAnimationFrame === "function") win.requestAnimationFrame(placePopup);
  };

  const clearMarkers = () => {
    for (const marker of markers.values()) {
      try {
        marker.setMap(null);
      } catch (err) {
        // Marker cleanup can fail if the map was already torn down.
      }
    }
    markers.clear();
  };

  const drawingNow = () => !!(doc.body && doc.body.classList.contains("is-zone-drawing"));

  const compactPins = () => {
    const zoom = map && typeof map.getZoom === "function" ? Number(map.getZoom()) : 17;
    return Number.isFinite(zoom) && zoom < 15;
  };

  const renderMarkers = () => {
    clearMarkers();
    if (!visible || !map || !win.naver || !win.naver.maps || !win.naver.maps.Marker) return;
    const drawing = drawingNow();
    const compact = compactPins();
    const size = compact ? 14 : 30;
    for (const pin of pins) {
      const classes = ["saved-pin"];
      if (compact) classes.push("is-compact");
      if (drawing) classes.push("is-drawing");
      const marker = new win.naver.maps.Marker({
        map,
        position: new win.naver.maps.LatLng(pin.lat, pin.lon),
        clickable: !drawing,
        zIndex: 60,
        icon: {
          content: `<div class="${classes.join(" ")}"></div>`,
          size: new win.naver.maps.Size(size, size),
          anchor: new win.naver.maps.Point(size / 2, size / 2),
        },
      });
      if (!drawing && win.naver.maps.Event && typeof win.naver.maps.Event.addListener === "function") {
        win.naver.maps.Event.addListener(marker, "click", () => {
          if (drawingNow()) return;
          openPopup(pin);
        });
      }
      markers.set(pin.id, marker);
    }
    if (drawing) closePopup();
    else if (selectedId && !pins.some((pin) => pin.id === selectedId)) closePopup();
    else placePopup();
  };

  const panToPin = (pin) => {
    if (!map || !pin || !win.naver || !win.naver.maps) return;
    const position = new win.naver.maps.LatLng(pin.lat, pin.lon);
    try {
      if (typeof map.morph === "function") map.morph(position, DONG_SEARCH_PIN_ZOOM);
      else {
        map.setCenter(position);
        map.setZoom(DONG_SEARCH_PIN_ZOOM);
      }
    } catch (err) {
      map.setCenter(position);
      map.setZoom(DONG_SEARCH_PIN_ZOOM);
    }
    openPopup(pin);
  };

  const renderList = () => {
    if (!listEl) return;
    listEl.innerHTML = "";
    const rows = sortDongSearchPins(pins);
    if (!rows.length) {
      const empty = doc.createElement("li");
      empty.className = "pin-empty";
      empty.textContent = "아직 검색한 주소가 없습니다.";
      listEl.appendChild(empty);
      return;
    }
    for (const pin of rows) {
      const item = doc.createElement("li");
      item.className = "memo-item pin-item";
      const go = doc.createElement("button");
      go.type = "button";
      go.className = "pin-go";
      const road = doc.createElement("span");
      road.className = "pin-road";
      road.textContent = pin.road;
      go.appendChild(road);
      if (pin.jibun) {
        const jibun = doc.createElement("span");
        jibun.className = "pin-jibun";
        jibun.textContent = pin.jibun;
        go.appendChild(jibun);
      }
      const meta = doc.createElement("span");
      meta.className = "pin-meta";
      meta.textContent = pin.inside ? formatDongSearchPinDate(pin.searchedAt) : `${formatDongSearchPinDate(pin.searchedAt)} · 배송권역 밖`;
      go.appendChild(meta);
      go.addEventListener("click", () => {
        setOpen(false);
        panToPin(pin);
      });
      const del = doc.createElement("button");
      del.type = "button";
      del.className = "memo-delete";
      del.textContent = "지우기";
      del.addEventListener("click", () => {
        persist();
        pins = pins.filter((row) => row.id !== pin.id);
        deleted = { ...deleted, [pin.id]: Date.now() };
        persist();
        if (selectedId === pin.id) closePopup();
        render();
      });
      item.appendChild(go);
      item.appendChild(del);
      listEl.appendChild(item);
    }
  };

  const syncVisibleButton = () => {
    if (!visibleBtn) return;
    visibleBtn.setAttribute("aria-pressed", visible ? "true" : "false");
    visibleBtn.textContent = visible ? "핀 숨기기" : "핀 보이기";
  };

  const render = () => {
    syncVisibleButton();
    renderMarkers();
    if (open) renderList();
  };

  const fitPanelAboveResult = () => {
    if (!panel) return;
    const card = doc.getElementById("search-result");
    if (panel.hidden || !card || card.hidden) {
      panel.style.maxHeight = "";
      return;
    }
    const place = () => {
      panel.style.maxHeight = "";
      const cardRect = card.getBoundingClientRect();
      const panelRect = panel.getBoundingClientRect();
      const overlapsX = panelRect.left < cardRect.right - 1 && panelRect.right > cardRect.left + 1;
      if (!overlapsX) return;
      const available = Math.floor(cardRect.top - panelRect.top - 8);
      panel.style.maxHeight = `${Math.max(0, available)}px`;
    };
    place();
    if (typeof win.requestAnimationFrame === "function") win.requestAnimationFrame(place);
  };

  const setOpen = (next) => {
    open = !!next;
    panel.hidden = !open;
    if (open) closePopup();
    if (doc.body) doc.body.classList.toggle("is-pin-open", open);
    if (typeof win.__dongMemoPinPanel === "function") win.__dongMemoPinPanel(open);
    if (open) renderList();
    fitPanelAboveResult();
  };

  const deletePin = (id) => {
    persist();
    pins = pins.filter((row) => row.id !== id);
    deleted = { ...deleted, [id]: Date.now() };
    persist();
    if (selectedId === id) closePopup();
    render();
  };

  if (menuBtn) {
    menuBtn.addEventListener("click", () => {
      setOpen(true);
      const menuToggle = doc.getElementById("menu-btn");
      if (menuToggle && menuToggle.getAttribute("aria-expanded") === "true") menuToggle.click();
    });
  }
  if (foldBtn) foldBtn.addEventListener("click", () => setOpen(false));
  if (visibleBtn) {
    visibleBtn.addEventListener("click", () => {
      visible = !visible;
      saveDongSearchPinsVisible(visible);
      if (!visible) closePopup();
      render();
    });
  }
  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      if (!pins.length) return;
      if (typeof win.confirm === "function" && !win.confirm(DONG_SEARCH_PIN_CLEAR_CONFIRM)) return;
      persist();
      const now = Date.now();
      const nextDeleted = { ...deleted };
      for (const pin of pins) nextDeleted[pin.id] = now;
      pins = [];
      deleted = nextDeleted;
      persist();
      closePopup();
      render();
    });
  }
  if (exportBtn) {
    exportBtn.addEventListener("click", () => {
      persist();
      const blob = new Blob([serializeDongSearchPins(pins, deleted, restoreAt)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = doc.createElement("a");
      link.href = url;
      link.download = "delivery-search-pins.json";
      link.click();
      URL.revokeObjectURL(url);
    });
  }
  if (importBtn && importFile) {
    importBtn.addEventListener("click", () => importFile.click());
    importFile.addEventListener("change", async () => {
      const file = importFile.files && importFile.files[0];
      importFile.value = "";
      if (!file) return;
      const text = await file.text();
      if (!isDongSearchPinBackup(text)) {
        showStatus(DONG_SEARCH_PIN_RESTORE_INVALID);
        return;
      }
      if (typeof win.confirm === "function" && !win.confirm(DONG_SEARCH_PIN_RESTORE_CONFIRM)) return;
      const restored = applyDongSearchPinRestore(loadDongSearchPinStore(), parseDongSearchPinStore(text));
      adoptStore(restored);
      saveDongSearchPinStore(pins, deleted, undefined, restoreAt);
      showStatus("");
      closePopup();
      render();
    });
  }
  if (popup) {
    popup.addEventListener("click", async (event) => {
      const target = event.target && event.target.closest ? event.target.closest("button") : null;
      if (!target) return;
      const pin = pins.find((row) => row.id === selectedId);
      if (!pin) return;
      if (target.getAttribute("data-pin-delete")) {
        deletePin(pin.id);
        return;
      }
      const kind = target.getAttribute("data-pin-copy");
      if (!kind) return;
      const text = kind === "jibun" ? pin.copyJibun : pin.copyRoad || pin.road;
      const copied = await copyText(text);
      const status = popup.querySelector(".pin-popup-status");
      if (status) {
        status.hidden = false;
        status.textContent = copied ? "복사됨" : "복사하지 못했습니다";
      }
    });
  }

  const reload = () => {
    const stored = loadDongSearchPinStore();
    const restored = newerDongSearchPinRestore(stored, { pins, deleted, restoreAt });
    if (restored && restored.restoreAt === stored.restoreAt) adoptStore(stored);
    else adoptStore(mergeDongSearchPinStores({ pins, deleted, restoreAt }, stored));
    render();
  };

  win.addEventListener("storage", (event) => {
    if (!event || event.key !== DONG_SEARCH_PINS_KEY) return;
    reload();
  });
  win.addEventListener("pagehide", persist);
  doc.addEventListener("visibilitychange", () => {
    if (doc.hidden) persist();
  });
  const schedulePlace = () => {
    placePopup();
    fitPanelAboveResult();
    if (typeof win.requestAnimationFrame === "function") {
      win.requestAnimationFrame(() => {
        placePopup();
        fitPanelAboveResult();
      });
    }
  };
  const fitRechecksMs = [60, 240, 600];
  let fitTimers = [];
  const scheduleFit = () => {
    schedulePlace();
    for (const id of fitTimers) win.clearTimeout(id);
    fitTimers = fitRechecksMs.map((delay) => win.setTimeout(() => {
      fitPanelAboveResult();
      placePopup();
    }, delay));
  };
  win.addEventListener("resize", scheduleFit);
  win.addEventListener("orientationchange", scheduleFit);
  win.addEventListener("pageshow", scheduleFit);
  if (win.visualViewport) {
    win.visualViewport.addEventListener("resize", scheduleFit);
    win.visualViewport.addEventListener("scroll", scheduleFit);
  }
  if (win.screen && win.screen.orientation && typeof win.screen.orientation.addEventListener === "function") {
    win.screen.orientation.addEventListener("change", scheduleFit);
  }
  if (win.navigator && win.navigator.devicePosture && typeof win.navigator.devicePosture.addEventListener === "function") {
    win.navigator.devicePosture.addEventListener("change", scheduleFit);
  }
  if (typeof win.ResizeObserver === "function" && doc.documentElement) {
    new win.ResizeObserver(scheduleFit).observe(doc.documentElement);
  }
  const resultCard = doc.getElementById("search-result");
  if (resultCard && typeof win.MutationObserver === "function") {
    new win.MutationObserver(() => fitPanelAboveResult()).observe(resultCard, { attributes: true, attributeFilter: ["hidden"] });
  }
  const memoPanel = doc.getElementById("memo-panel");
  if (memoPanel && typeof win.MutationObserver === "function") {
    new win.MutationObserver(() => {
      if (!memoPanel.hidden) closePopup();
    }).observe(memoPanel, { attributes: true, attributeFilter: ["hidden"] });
  }
  if (map && win.naver && win.naver.maps && win.naver.maps.Event) {
    win.naver.maps.Event.addListener(map, "idle", placePopup);
    win.naver.maps.Event.addListener(map, "zoom_changed", () => renderMarkers());
    win.naver.maps.Event.addListener(map, "click", () => closePopup());
  }
  doc.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && open) setOpen(false);
    else if (event.key === "Escape") closePopup();
  });

  win.__dongPinReload = reload;
  win.__dongSearchPins = () => pins.slice();
  win.__dongPinOpen = () => open;
  win.__dongPinDrawMode = () => {
    if (drawingNow()) closePopup();
    renderMarkers();
  };
  win.__dongPinFitPanel = fitPanelAboveResult;
  render();
  return { setOpen, persist };
}
