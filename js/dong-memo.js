// Device-only delivery memos for dong.html. Never share, export with polygons, or send over the network.

export const DONG_MEMOS_KEY = "delivery-timeline.v1.dong-memos";
export const DONG_MEMO_PANEL_KEY = "delivery-timeline.v1.dong-memo-panel";
export const DONG_MEMO_DRAFT_KEY = "delivery-timeline.v1.dong-memo-draft";
export const DONG_MEMO_PRIVACY = "메모는 이 폰에만 남습니다.";
export const DONG_MEMO_MAX_LENGTH = 500;
export const DONG_MEMO_RESTORE_CONFIRM = "이 기기의 메모를 백업 파일로 바꿀까요?";
export const DONG_MEMO_RESTORE_INVALID = "메모 백업 파일이 아닙니다.";

function storeOf(storage) {
  if (storage !== undefined) return storage;
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch (err) {
    return null;
  }
}

export function makeDongMemoId() {
  return `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function normalizeDongMemo(raw) {
  if (!raw || typeof raw !== "object") return null;
  const text = String(raw.text || "").slice(0, DONG_MEMO_MAX_LENGTH);
  const createdAt = Number(raw.createdAt) || Date.now();
  const updatedAt = Number(raw.updatedAt) || createdAt;
  const id = String(raw.id || "").trim() || makeDongMemoId();
  return {
    id,
    text,
    pinned: !!raw.pinned,
    createdAt,
    updatedAt,
  };
}

export function parseDongMemoStore(json) {
  if (!json) return { memos: [], deleted: {}, restoreAt: 0 };
  try {
    const data = typeof json === "string" ? JSON.parse(json) : json;
    const rows = Array.isArray(data) ? data : data && Array.isArray(data.memos) ? data.memos : [];
    const deleted = {};
    if (data && data.deleted && typeof data.deleted === "object" && !Array.isArray(data.deleted)) {
      for (const [id, stamp] of Object.entries(data.deleted)) {
        const when = Number(stamp);
        if (id && when) deleted[id] = when;
      }
    }
    return {
      memos: rows.map(normalizeDongMemo).filter(Boolean),
      deleted,
      restoreAt: Number(data && data.restoreAt) || 0,
    };
  } catch (err) {
    return { memos: [], deleted: {}, restoreAt: 0 };
  }
}

export function parseDongMemos(json) {
  return parseDongMemoStore(json).memos;
}

export function serializeDongMemos(memos, deleted = {}, restoreAt = 0) {
  return JSON.stringify({
    v: 1,
    memos: (memos || []).map(normalizeDongMemo).filter(Boolean),
    deleted: deleted && typeof deleted === "object" ? deleted : {},
    restoreAt: Number(restoreAt) || 0,
  });
}

export function isDongMemoBackup(json) {
  try {
    const data = typeof json === "string" ? JSON.parse(json) : json;
    if (!data || typeof data !== "object") return false;
    const rows = Array.isArray(data) ? data : data.memos;
    if (!Array.isArray(rows)) return false;
    if (!Array.isArray(data) && data.v != null && Number(data.v) !== 1) return false;
    if (!Array.isArray(data) && data.polygons) return false;
    return rows.every((row) => row && typeof row === "object" && typeof row.text === "string");
  } catch (err) {
    return false;
  }
}

export function mergeDongMemoStores(left, right) {
  const a = left && Array.isArray(left.memos) ? left : parseDongMemoStore(left);
  const b = right && Array.isArray(right.memos) ? right : parseDongMemoStore(right);
  const newer = newerDongMemoRestore(a, b);
  if (newer) {
    return {
      memos: (newer.memos || []).map(normalizeDongMemo).filter(Boolean),
      deleted: { ...(newer.deleted || {}) },
      restoreAt: Number(newer.restoreAt) || 0,
    };
  }
  const deleted = { ...(a.deleted || {}) };
  for (const [id, stamp] of Object.entries(b.deleted || {})) {
    deleted[id] = Math.max(Number(deleted[id]) || 0, Number(stamp) || 0);
  }
  const byId = new Map();
  for (const memo of [...(a.memos || []), ...(b.memos || [])]) {
    const row = normalizeDongMemo(memo);
    if (!row) continue;
    const prev = byId.get(row.id);
    if (!prev || row.updatedAt >= prev.updatedAt) byId.set(row.id, row);
  }
  const memos = [...byId.values()].filter((memo) => !(deleted[memo.id] >= memo.updatedAt));
  return { memos, deleted, restoreAt: Math.max(Number(a.restoreAt) || 0, Number(b.restoreAt) || 0) };
}

export function newerDongMemoRestore(left, right) {
  const a = Number(left && left.restoreAt) || 0;
  const b = Number(right && right.restoreAt) || 0;
  if (a === b) return null;
  return a > b ? left : right;
}

export function applyDongMemoRestore(currentStore, backupStore, now = Date.now()) {
  const current = currentStore && Array.isArray(currentStore.memos) ? currentStore : parseDongMemoStore(currentStore);
  const backup = backupStore && Array.isArray(backupStore.memos) ? backupStore : parseDongMemoStore(backupStore);
  const latest = Math.max(
    now,
    Number(current.restoreAt) || 0,
    ...(current.memos || []).map((memo) => Number(memo.updatedAt) || 0),
    ...Object.values(current.deleted || {}).map((value) => Number(value) || 0),
    ...(backup.memos || []).map((memo) => Number(memo.updatedAt) || 0)
  );
  const stamp = latest + 1;
  const keep = new Set((backup.memos || []).map((memo) => memo && memo.id).filter(Boolean));
  const deleted = {};
  const absent = new Set([
    ...Object.keys(current.deleted || {}),
    ...Object.keys(backup.deleted || {}),
    ...(current.memos || []).map((memo) => memo && memo.id).filter(Boolean),
  ]);
  for (const id of absent) {
    if (!keep.has(id)) deleted[id] = stamp;
  }
  return {
    memos: (backup.memos || []).map((memo) =>
      normalizeDongMemo({
        ...memo,
        updatedAt: stamp,
      })
    ).filter(Boolean),
    deleted,
    restoreAt: stamp,
  };
}

export function loadDongMemoStore(storage) {
  const store = storeOf(storage);
  if (!store) return { memos: [], deleted: {}, restoreAt: 0 };
  try {
    return parseDongMemoStore(store.getItem(DONG_MEMOS_KEY) || "");
  } catch (err) {
    return { memos: [], deleted: {}, restoreAt: 0 };
  }
}

export function loadDongMemos(storage) {
  return loadDongMemoStore(storage).memos;
}

export function saveDongMemoStore(memos, deleted = {}, storage, restoreAt) {
  const store = storeOf(storage);
  if (!store) return false;
  try {
    const previous = loadDongMemoStore(storage);
    const stamp = restoreAt == null ? previous.restoreAt || 0 : restoreAt;
    store.setItem(DONG_MEMOS_KEY, serializeDongMemos(memos, deleted, stamp));
    return true;
  } catch (err) {
    return false;
  }
}

export function saveDongMemos(memos, storage) {
  const current = loadDongMemoStore(storage);
  const merged = mergeDongMemoStores(current, { memos, deleted: current.deleted });
  return saveDongMemoStore(merged.memos, merged.deleted, storage);
}

export function loadDongMemoDraft(storage) {
  const store = storeOf(storage);
  if (!store) return "";
  try {
    return String(store.getItem(DONG_MEMO_DRAFT_KEY) || "").slice(0, DONG_MEMO_MAX_LENGTH);
  } catch (err) {
    return "";
  }
}

export function saveDongMemoDraft(text, storage) {
  const store = storeOf(storage);
  if (!store) return false;
  try {
    store.setItem(DONG_MEMO_DRAFT_KEY, String(text || "").slice(0, DONG_MEMO_MAX_LENGTH));
    return true;
  } catch (err) {
    return false;
  }
}

export function loadDongMemoPanelOpen(storage) {
  const store = storeOf(storage);
  if (!store) return false;
  try {
    return store.getItem(DONG_MEMO_PANEL_KEY) === "open";
  } catch (err) {
    return false;
  }
}

export function saveDongMemoPanelOpen(open, storage) {
  const store = storeOf(storage);
  if (!store) return false;
  try {
    store.setItem(DONG_MEMO_PANEL_KEY, open ? "open" : "closed");
    return true;
  } catch (err) {
    return false;
  }
}

export function sortDongMemos(memos) {
  return (memos || []).slice().sort((a, b) => {
    if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });
}

export function filterDongMemos(memos, query) {
  const needle = String(query || "").trim().toLowerCase();
  const rows = sortDongMemos(memos);
  if (!needle) return rows;
  return rows.filter((memo) => String(memo.text || "").toLowerCase().includes(needle));
}

export function formatDongMemoDate(stamp) {
  const date = new Date(Number(stamp) || Date.now());
  if (Number.isNaN(date.getTime())) return "";
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${month}월 ${day}일 ${hour}:${minute}`;
}

export function upsertDongMemo(memos, patch, now = Date.now()) {
  const list = (memos || []).map(normalizeDongMemo).filter(Boolean);
  const id = patch && patch.id;
  const index = list.findIndex((memo) => memo.id === id);
  if (index < 0) {
    const created = normalizeDongMemo({
      id: id || makeDongMemoId(),
      text: patch && patch.text,
      pinned: patch && patch.pinned,
      createdAt: now,
      updatedAt: now,
    });
    return created ? [created, ...list] : list;
  }
  const current = list[index];
  const next = normalizeDongMemo({
    ...current,
    ...patch,
    id: current.id,
    createdAt: current.createdAt,
    updatedAt: now,
  });
  list[index] = next;
  return list;
}

export function deleteDongMemo(memos, id) {
  return (memos || []).filter((memo) => memo && memo.id !== id);
}

export function addDongMemoText(text, storage) {
  const value = String(text || "").trim();
  if (!value) return loadDongMemos(storage);
  const current = loadDongMemoStore(storage);
  const next = upsertDongMemo(current.memos, { text: value, pinned: false });
  saveDongMemoStore(next, current.deleted, storage);
  if (typeof window !== "undefined" && typeof window.__dongMemoReload === "function") {
    window.__dongMemoReload();
  }
  return next;
}

export function memoExportContainsOnlyMemos(payload) {
  const text = typeof payload === "string" ? payload : JSON.stringify(payload || {});
  return !/dong-drawn-polygons|timeline\.enc|labelPos|fill-opacity/.test(text);
}

function speechCtor(win) {
  if (!win) return null;
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function bindDongMemoUi(win = globalThis) {
  const doc = win.document;
  if (!doc || !doc.getElementById("memo-panel")) return null;

  const panel = doc.getElementById("memo-panel");
  const toggle = doc.getElementById("memo-toggle");
  const menuBtn = doc.getElementById("memo-menu-btn");
  const listEl = doc.getElementById("memo-list");
  const draftEl = doc.getElementById("memo-draft");
  const searchEl = doc.getElementById("memo-search");
  const addBtn = doc.getElementById("memo-add");
  const micBtn = doc.getElementById("memo-mic");
  const listenEl = doc.getElementById("memo-listen");
  const exportBtn = doc.getElementById("memo-export");
  const importBtn = doc.getElementById("memo-import");
  const importFile = doc.getElementById("memo-import-file");
  const statusEl = doc.getElementById("memo-status");

  let store = loadDongMemoStore();
  let memos = store.memos;
  let deleted = store.deleted;
  let restoreAt = store.restoreAt || 0;
  let preferredOpen = loadDongMemoPanelOpen();
  let open = preferredOpen;
  let searchHidesPanel = false;
  let pinHidesPanel = false;
  let query = "";
  let recognition = null;
  let saveTimer = 0;

  const showStatus = (message) => {
    if (!statusEl) return;
    statusEl.hidden = !message;
    statusEl.textContent = message || "";
  };

  const adoptStore = (next) => {
    memos = next.memos || [];
    deleted = next.deleted || {};
    restoreAt = next.restoreAt || 0;
  };

  const persist = () => {
    const stored = loadDongMemoStore();
    const restored = newerDongMemoRestore(stored, { memos, deleted, restoreAt });
    if (restored) {
      adoptStore(restored);
      saveDongMemoStore(memos, deleted, undefined, restoreAt);
      return;
    }
    const merged = mergeDongMemoStores(stored, { memos, deleted, restoreAt });
    adoptStore(merged);
    saveDongMemoStore(memos, deleted, undefined, restoreAt);
  };
  const schedulePersist = () => {
    if (saveTimer) win.clearTimeout(saveTimer);
    saveTimer = win.setTimeout(() => {
      saveTimer = 0;
      persist();
    }, 80);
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

  const applyOpen = () => {
    const visible = preferredOpen && !searchHidesPanel && !pinHidesPanel;
    open = visible;
    panel.hidden = !visible;
    if (toggle) {
      toggle.setAttribute("aria-expanded", visible ? "true" : "false");
      toggle.setAttribute("aria-label", visible ? "메모 접기" : "메모 펼치기");
    }
    if (doc.body) doc.body.classList.toggle("is-memo-open", visible);
    if (visible) render();
    fitPanelAboveResult();
  };

  const setOpen = (next) => {
    preferredOpen = !!next;
    saveDongMemoPanelOpen(preferredOpen);
    if (preferredOpen) searchHidesPanel = false;
    applyOpen();
  };

  const render = () => {
    if (!listEl) return;
    const rows = filterDongMemos(memos, query);
    listEl.replaceChildren();
    if (!rows.length) {
      const empty = doc.createElement("li");
      empty.className = "memo-empty";
      empty.textContent = query ? "찾는 메모가 없습니다." : "아직 메모가 없습니다.";
      listEl.appendChild(empty);
      return;
    }
    for (const memo of rows) {
      const item = doc.createElement("li");
      item.className = "memo-item" + (memo.pinned ? " is-pinned" : "");
      item.dataset.id = memo.id;

      const text = doc.createElement("textarea");
      text.className = "memo-text";
      text.maxLength = DONG_MEMO_MAX_LENGTH;
      text.value = memo.text;
      text.setAttribute("aria-label", "메모 내용");
      text.addEventListener("input", () => {
        memos = upsertDongMemo(memos, { id: memo.id, text: text.value, pinned: memo.pinned });
        const stamp = item.querySelector(".memo-date");
        if (stamp) stamp.textContent = formatDongMemoDate(Date.now());
        schedulePersist();
      });

      const meta = doc.createElement("div");
      meta.className = "memo-meta";
      const date = doc.createElement("span");
      date.className = "memo-date";
      date.textContent = formatDongMemoDate(memo.updatedAt);
      const pin = doc.createElement("button");
      pin.type = "button";
      pin.className = "memo-pin";
      pin.setAttribute("aria-pressed", memo.pinned ? "true" : "false");
      pin.textContent = memo.pinned ? "고정됨" : "고정";
      pin.addEventListener("click", () => {
        persist();
        const latest = memos.find((row) => row.id === memo.id) || memo;
        memos = upsertDongMemo(memos, {
          id: memo.id,
          text: text.value,
          pinned: !latest.pinned,
        });
        persist();
        render();
      });
      const del = doc.createElement("button");
      del.type = "button";
      del.className = "memo-delete";
      del.textContent = "지우기";
      del.addEventListener("click", () => {
        persist();
        memos = deleteDongMemo(memos, memo.id);
        deleted = { ...deleted, [memo.id]: Date.now() };
        persist();
        render();
      });
      meta.append(date, pin, del);
      item.append(text, meta);
      listEl.appendChild(item);
    }
  };

  const addMemo = (text) => {
    const value = String(text || "").trim();
    if (!value) return;
    persist();
    memos = upsertDongMemo(memos, { text: value, pinned: false });
    persist();
    if (draftEl) draftEl.value = "";
    saveDongMemoDraft("");
    render();
  };

  if (toggle) toggle.addEventListener("click", () => setOpen(!open));
  if (menuBtn) {
    menuBtn.addEventListener("click", () => {
      setOpen(true);
      const menuToggle = doc.getElementById("menu-btn");
      if (menuToggle && menuToggle.getAttribute("aria-expanded") === "true") menuToggle.click();
    });
  }
  if (addBtn) addBtn.addEventListener("click", () => addMemo(draftEl && draftEl.value));
  if (draftEl) {
    draftEl.value = loadDongMemoDraft();
    draftEl.addEventListener("input", () => saveDongMemoDraft(draftEl.value));
    draftEl.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        addMemo(draftEl.value);
      }
    });
  }
  if (searchEl) {
    searchEl.addEventListener("input", () => {
      query = searchEl.value;
      render();
    });
  }
  if (exportBtn) {
    exportBtn.addEventListener("click", () => {
      persist();
      const blob = new Blob([serializeDongMemos(memos)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = doc.createElement("a");
      link.href = url;
      link.download = "delivery-memos.json";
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
      if (!isDongMemoBackup(text)) {
        showStatus(DONG_MEMO_RESTORE_INVALID);
        return;
      }
      if (typeof win.confirm === "function" && !win.confirm(DONG_MEMO_RESTORE_CONFIRM)) return;
      const restored = applyDongMemoRestore(loadDongMemoStore(), parseDongMemoStore(text));
      adoptStore(restored);
      saveDongMemoStore(memos, deleted, undefined, restoreAt);
      showStatus("");
      render();
    });
  }

  const Ctor = speechCtor(win);
  if (micBtn && Ctor) {
    micBtn.hidden = false;
    micBtn.addEventListener("click", () => {
      if (recognition) {
        recognition.stop();
        recognition = null;
        micBtn.setAttribute("aria-pressed", "false");
        if (listenEl) listenEl.hidden = true;
        return;
      }
      recognition = new Ctor();
      recognition.lang = "ko-KR";
      recognition.interimResults = false;
      recognition.onresult = (event) => {
        const said = event.results && event.results[0] && event.results[0][0] && event.results[0][0].transcript;
        if (!said) return;
        if (draftEl && doc.activeElement === draftEl) {
          draftEl.value = `${draftEl.value} ${said}`.trim();
          saveDongMemoDraft(draftEl.value);
        } else {
          addMemo(said);
        }
      };
      recognition.onend = () => {
        recognition = null;
        micBtn.setAttribute("aria-pressed", "false");
        if (listenEl) listenEl.hidden = true;
      };
      try {
        recognition.start();
        micBtn.setAttribute("aria-pressed", "true");
        if (listenEl) listenEl.hidden = false;
      } catch (err) {
        recognition = null;
      }
    });
  }

  const flush = () => {
    if (saveTimer) {
      win.clearTimeout(saveTimer);
      saveTimer = 0;
    }
    if (draftEl) saveDongMemoDraft(draftEl.value);
    persist();
  };
  win.addEventListener("pagehide", flush);
  doc.addEventListener("visibilitychange", () => {
    if (doc.hidden) flush();
  });
  win.addEventListener("storage", (event) => {
    if (!event || event.key !== DONG_MEMOS_KEY) return;
    const stored = loadDongMemoStore();
    const restored = newerDongMemoRestore(stored, { memos, deleted, restoreAt });
    if (restored && restored.restoreAt === stored.restoreAt) adoptStore(stored);
    else adoptStore(mergeDongMemoStores({ memos, deleted, restoreAt }, stored));
    if (open) render();
  });

  const fitRechecksMs = [60, 240, 600];
  let fitTimers = [];
  const scheduleFit = () => {
    fitPanelAboveResult();
    if (typeof win.requestAnimationFrame === "function") {
      win.requestAnimationFrame(() => fitPanelAboveResult());
    }
    for (const id of fitTimers) win.clearTimeout(id);
    fitTimers = fitRechecksMs.map((delay) => win.setTimeout(() => fitPanelAboveResult(), delay));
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

  applyOpen();
  if (typeof win !== "undefined") {
    win.__dongMemos = () => memos.slice();
    win.__dongMemoOpen = () => open;
    win.__dongMemoReload = () => {
      const stored = loadDongMemoStore();
      const restored = newerDongMemoRestore(stored, { memos, deleted, restoreAt });
      if (restored && restored.restoreAt === stored.restoreAt) adoptStore(stored);
      else adoptStore(mergeDongMemoStores({ memos, deleted, restoreAt }, stored));
      if (open) render();
    };
    win.__dongMemoSearchResult = (visible) => {
      searchHidesPanel = !!visible;
      applyOpen();
    };
    win.__dongMemoPinPanel = (visible) => {
      pinHidesPanel = !!visible;
      applyOpen();
    };
    win.__dongMemoFitPanel = fitPanelAboveResult;
  }
  return { setOpen, persist };
}
