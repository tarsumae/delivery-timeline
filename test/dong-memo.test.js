import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  DONG_MEMO_DRAFT_KEY,
  DONG_MEMO_PANEL_KEY,
  DONG_MEMO_PRIVACY,
  DONG_MEMOS_KEY,
  deleteDongMemo,
  filterDongMemos,
  formatDongMemoDate,
  isDongMemoBackup,
  loadDongMemoDraft,
  loadDongMemoPanelOpen,
  loadDongMemos,
  memoExportContainsOnlyMemos,
  applyDongMemoRestore,
  mergeDongMemoStores,
  newerDongMemoRestore,
  parseDongMemos,
  saveDongMemoDraft,
  saveDongMemoPanelOpen,
  saveDongMemos,
  serializeDongMemos,
  sortDongMemos,
  upsertDongMemo,
} from "../js/dong-memo.js";
import { serializeDongDrawnPolygons, serializeDongSharePayload } from "../js/dong.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

test("dong memos stay on this device and stay out of shared polygon data", async () => {
  const html = await readFile(path.join(root, "dong.html"), "utf8");
  const memoJs = await readFile(path.join(root, "js/dong-memo.js"), "utf8");
  const dongJs = await readFile(path.join(root, "js/dong.js"), "utf8");
  const css = await readFile(path.join(root, "css/dong.css"), "utf8");
  const sw = await readFile(path.join(root, "dong-sw.js"), "utf8");
  const pages = await readFile(path.join(root, ".github/workflows/pages.yml"), "utf8");
  const index = await readFile(path.join(root, "index.html"), "utf8");
  const readme = await readFile(path.join(root, "README.md"), "utf8");

  assert.match(html, /id="memo-menu-btn"/);
  assert.match(html, /id="memo-toggle"/);
  assert.match(html, /id="memo-panel"/);
  assert.match(html, /메모는 이 폰에만 남습니다/);
  assert.match(html, /id="memo-mic"/);
  assert.match(html, /id="memo-export"/);
  assert.match(html, /id="memo-import"/);
  assert.doesNotMatch(html, />닫기</);
  assert.doesNotMatch(html, /TIMELINE_PASSWORD|password|비밀번호/);
  assert.match(dongJs, /bindDongMemoUi/);
  assert.match(memoJs, /SpeechRecognition|webkitSpeechRecognition/);
  assert.match(memoJs, /ko-KR/);
  assert.match(memoJs, /delivery-timeline\.v1\.dong-memos/);
  assert.match(memoJs, /text\.value/);
  assert.match(memoJs, /storage/);
  assert.match(memoJs, /mergeDongMemoStores/);
  assert.match(memoJs, /isDongMemoBackup/);
  assert.match(memoJs, /confirm/);
  assert.match(memoJs, /dong-memo-draft/);
  assert.match(memoJs, /__dongMemoSearchResult/);
  assert.match(memoJs, /applyDongMemoRestore/);
  assert.match(memoJs, /fitPanelAboveResult|maxHeight/);
  assert.match(memoJs, /Math\.max\(0, available\)/);
  assert.match(memoJs, /overlapsX/);
  assert.match(memoJs, /restoreAt/);
  assert.match(memoJs, /visualViewport/);
  assert.match(memoJs, /orientationchange/);
  assert.match(memoJs, /devicePosture/);
  assert.doesNotMatch(memoJs, /setInterval/);
  assert.match(css, /#memo-search \{[^}]*min-height:\s*44px/);
  assert.doesNotMatch(memoJs, /fetch\(|XMLHttpRequest|sendBeacon/);
  assert.doesNotMatch(sw, /dong-memos|localStorage/);
  assert.match(pages, /js\/dong-memo\.js/);
  assert.match(css, /\.memo-toggle/);
  assert.match(css, /\.memo-panel/);
  assert.match(css, /right:\s*calc\(56px \+ env\(safe-area-inset-right\)\)/);
  assert.match(css, /\.search-result \{[^}]*z-index:\s*9/);
  assert.match(css, /min-height: 44px/);
  assert.match(css, /font-size: 16px/);
  assert.match(readme, /이 폰에만 남/);
  assert.doesNotMatch(index, /memo-panel|dong-memos|memo-toggle/);

  assert.equal(DONG_MEMOS_KEY, "delivery-timeline.v1.dong-memos");
  assert.equal(DONG_MEMO_PANEL_KEY, "delivery-timeline.v1.dong-memo-panel");
  assert.equal(DONG_MEMO_DRAFT_KEY, "delivery-timeline.v1.dong-memo-draft");
  assert.equal(DONG_MEMO_PRIVACY, "메모는 이 폰에만 남습니다.");

  const storage = new Map();
  const store = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  };
  let memos = upsertDongMemo([], { id: "m1", text: "공동현관 비밀번호 아님, 경비실에 맡기기" }, 1000);
  memos = upsertDongMemo(memos, { id: "m2", text: "101동 후문", pinned: true }, 2000);
  memos = upsertDongMemo(memos, { id: "m1", text: "경비실에 맡기기", pinned: false }, 3000);
  assert.equal(sortDongMemos(memos)[0].id, "m2");
  assert.equal(sortDongMemos(memos)[1].text, "경비실에 맡기기");
  assert.equal(filterDongMemos(memos, "후문").length, 1);
  assert.equal(saveDongMemos(memos, store), true);
  assert.equal(loadDongMemos(store).length, 2);
  assert.equal(loadDongMemos(store).find((memo) => memo.id === "m1").text, "경비실에 맡기기");
  assert.equal(saveDongMemoPanelOpen(true, store), true);
  assert.equal(loadDongMemoPanelOpen(store), true);
  assert.equal(storage.has(DONG_MEMOS_KEY), true);
  assert.equal(deleteDongMemo(memos, "m1").length, 1);

  const exported = serializeDongMemos(memos);
  assert.equal(memoExportContainsOnlyMemos(exported), true);
  assert.equal(parseDongMemos(exported).length, 2);
  assert.match(formatDongMemoDate(Date.UTC(2026, 11, 31, 7, 5)), /월/);

  const polygons = serializeDongDrawnPolygons([
    { id: "z1", name: "매탄", ring: [[37.25, 127.05], [37.25, 127.06], [37.26, 127.055]] },
  ]);
  const share = serializeDongSharePayload([
    { id: "z1", name: "매탄", ring: [[37.25, 127.05], [37.25, 127.06], [37.26, 127.055]] },
  ]);
  assert.doesNotMatch(polygons, /경비실|dong-memos|101동/);
  assert.doesNotMatch(share, /경비실|dong-memos|101동/);

  const merged = mergeDongMemoStores(
    { memos: [{ id: "m1", text: "이전", pinned: false, createdAt: 1, updatedAt: 10 }], deleted: {} },
    { memos: [{ id: "m1", text: "새 내용", pinned: true, createdAt: 1, updatedAt: 20 }], deleted: {} }
  );
  assert.equal(merged.memos[0].text, "새 내용");
  assert.equal(merged.memos[0].pinned, true);
  const deletedMerge = mergeDongMemoStores(
    { memos: [{ id: "m1", text: "새 내용", pinned: true, createdAt: 1, updatedAt: 20 }], deleted: {} },
    { memos: [], deleted: { m1: 30 } }
  );
  assert.equal(deletedMerge.memos.length, 0);

  assert.equal(isDongMemoBackup(exported), true);
  assert.equal(isDongMemoBackup(polygons), false);
  assert.equal(isDongMemoBackup("{"), false);
  assert.equal(isDongMemoBackup(JSON.stringify({ v: 1, polygons: [] })), false);
  assert.equal(saveDongMemoDraft("작성 중", store), true);
  assert.equal(loadDongMemoDraft(store), "작성 중");

  const restored = applyDongMemoRestore(
    {
      memos: [
        { id: "keep", text: "남김", pinned: false, createdAt: 1, updatedAt: 10 },
        { id: "gone", text: "지울 메모", pinned: false, createdAt: 1, updatedAt: 11 },
      ],
      deleted: {},
    },
    { memos: [{ id: "keep", text: "남김", pinned: false, createdAt: 1, updatedAt: 10 }], deleted: {} },
    40
  );
  assert.equal(restored.memos.length, 1);
  assert.equal(restored.deleted.gone, 41);
  assert.equal(restored.restoreAt, 41);
  assert.equal(restored.memos[0].updatedAt, 41);
  const otherTab = mergeDongMemoStores(
    {
      memos: [
        { id: "keep", text: "남김", pinned: false, createdAt: 1, updatedAt: 10 },
        { id: "gone", text: "지울 메모", pinned: false, createdAt: 1, updatedAt: 11 },
      ],
      deleted: {},
    },
    restored
  );
  assert.equal(otherTab.memos.some((memo) => memo.id === "gone"), false);
  assert.equal(otherTab.memos.some((memo) => memo.id === "keep"), true);

  const revived = applyDongMemoRestore(
    {
      memos: [],
      deleted: { back: 80 },
      restoreAt: 20,
    },
    { memos: [{ id: "back", text: "다시 살림", pinned: false, createdAt: 1, updatedAt: 5 }], deleted: {} },
    90
  );
  assert.equal(revived.memos[0].updatedAt, 91);
  assert.equal(revived.deleted.back, undefined);
  assert.equal(revived.restoreAt, 91);
  const tabWithTombstone = mergeDongMemoStores(
    { memos: [], deleted: { back: 80 }, restoreAt: 20 },
    revived
  );
  assert.equal(newerDongMemoRestore(
    { memos: [], deleted: { back: 80 }, restoreAt: 20 },
    revived
  ).restoreAt, 91);
  assert.equal(tabWithTombstone.restoreAt, 91);
  assert.equal(tabWithTombstone.memos.some((memo) => memo.id === "back"), true);
  assert.equal(tabWithTombstone.deleted.back, undefined);

  const older = applyDongMemoRestore(
    {
      memos: [{ id: "edit", text: "나중에 고친 글", pinned: false, createdAt: 1, updatedAt: 70 }],
      deleted: {},
      restoreAt: 20,
    },
    { memos: [{ id: "edit", text: "백업 글", pinned: false, createdAt: 1, updatedAt: 5 }], deleted: {} },
    90
  );
  assert.equal(older.memos[0].text, "백업 글");
  assert.equal(older.memos[0].updatedAt, 91);
  const tabWithNewerEdit = mergeDongMemoStores(
    { memos: [{ id: "edit", text: "나중에 고친 글", pinned: false, createdAt: 1, updatedAt: 70 }], deleted: {}, restoreAt: 20 },
    older
  );
  assert.equal(tabWithNewerEdit.memos[0].text, "백업 글");
  assert.equal(tabWithNewerEdit.restoreAt, 91);

  const laterEdit = mergeDongMemoStores(older, {
    memos: [{ id: "edit", text: "복원 뒤에 고침", pinned: false, createdAt: 1, updatedAt: 120 }],
    deleted: {},
    restoreAt: 91,
  });
  assert.equal(laterEdit.memos[0].text, "복원 뒤에 고침");
});
