// Device-only delivery memos for dong.html. Never share, export with polygons, or send over the network.

export const DONG_MEMOS_KEY = "delivery-timeline.v1.dong-memos";
export const DONG_MEMO_PANEL_KEY = "delivery-timeline.v1.dong-memo-panel";
export const DONG_MEMO_PRIVACY = "메모는 이 폰에만 남습니다.";
export const DONG_MEMO_MAX_LENGTH = 500;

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

export function parseDongMemos(json) {
  if (!json) return [];
  try {
    const data = typeof json === "string" ? JSON.parse(json) : json;
    const rows = Array.isArray(data) ? data : data && Array.isArray(data.memos) ? data.memos : [];
    return rows.map(normalizeDongMemo).filter(Boolean);
  } catch (err) {
    return [];
  }
}

export function serializeDongMemos(memos) {
  return JSON.stringify({
    v: 1,
    memos: (memos || []).map(normalizeDongMemo).filter(Boolean),
  });
}

export function loadDongMemos(storage) {
  const store = storeOf(storage);
  if (!store) return [];
  try {
    return parseDongMemos(store.getItem(DONG_MEMOS_KEY) || "");
  } catch (err) {
    return [];
  }
}

export function saveDongMemos(memos, storage) {
  const store = storeOf(storage);
  if (!store) return false;
  try {
    store.setItem(DONG_MEMOS_KEY, serializeDongMemos(memos));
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
  const next = upsertDongMemo(loadDongMemos(storage), { text: value, pinned: false });
  saveDongMemos(next, storage);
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

  let memos = loadDongMemos();
  let open = loadDongMemoPanelOpen();
  let query = "";
  let recognition = null;
  let saveTimer = 0;

  const persist = () => saveDongMemos(memos);
  const schedulePersist = () => {
    if (saveTimer) win.clearTimeout(saveTimer);
    saveTimer = win.setTimeout(() => {
      saveTimer = 0;
      persist();
    }, 80);
  };

  const setOpen = (next) => {
    open = !!next;
    panel.hidden = !open;
    if (toggle) {
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      toggle.setAttribute("aria-label", open ? "메모 접기" : "메모 펼치기");
    }
    if (doc.body) doc.body.classList.toggle("is-memo-open", open);
    saveDongMemoPanelOpen(open);
    if (open) render();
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
        memos = upsertDongMemo(memos, { id: memo.id, text: memo.text, pinned: !memo.pinned });
        persist();
        render();
      });
      const del = doc.createElement("button");
      del.type = "button";
      del.className = "memo-delete";
      del.textContent = "지우기";
      del.addEventListener("click", () => {
        memos = deleteDongMemo(memos, memo.id);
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
    memos = upsertDongMemo(memos, { text: value, pinned: false });
    persist();
    if (draftEl) draftEl.value = "";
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
      const imported = parseDongMemos(text);
      if (!imported.length && text.trim()) return;
      memos = imported;
      persist();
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
    persist();
  };
  win.addEventListener("pagehide", flush);
  doc.addEventListener("visibilitychange", () => {
    if (doc.hidden) flush();
  });

  setOpen(open);
  if (typeof win !== "undefined") {
    win.__dongMemos = () => memos.slice();
    win.__dongMemoOpen = () => open;
    win.__dongMemoReload = () => {
      memos = loadDongMemos();
      if (open) render();
    };
  }
  return { setOpen, persist };
}
