import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  dongMapSizeChanged,
  readDongViewportSize,
  readNaverMapSize,
} from "../js/dong.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

test("dong map measures the viewport instead of a pinned map element", async () => {
  const js = await readFile(path.join(root, "js/dong.js"), "utf8");
  const css = await readFile(path.join(root, "css/dong.css"), "utf8");
  const html = await readFile(path.join(root, "dong.html"), "utf8");
  const index = await readFile(path.join(root, "index.html"), "utf8");

  assert.match(js, /readDongViewportSize/);
  assert.match(js, /fillDongMapElement/);
  assert.match(js, /bindDongMapResize/);
  assert.match(js, /visualViewport/);
  assert.match(js, /orientationchange/);
  assert.match(js, /devicePosture/);
  assert.match(js, /setInterval/);
  assert.match(js, /map\.setCenter\(center\)/);
  assert.match(js, /map\.setZoom\(zoom\)/);
  assert.doesNotMatch(js, /mapEl\.clientWidth \|\| window\.innerWidth/);
  assert.doesNotMatch(js, /location\.reload/);
  assert.match(css, /#map \{[^}]*width:\s*100% !important/);
  assert.match(css, /#map \{[^}]*height:\s*100% !important/);
  assert.match(css, /\.menu-panel \{[^}]*width:\s*min\(300px, 50vw\)/);
  assert.match(html, /id="map"/);
  assert.doesNotMatch(index, /bindDongMapResize|readDongViewportSize/);

  assert.deepEqual(
    readDongViewportSize({
      innerWidth: 344,
      innerHeight: 882,
      visualViewport: { width: 344.4, height: 881.6 },
    }),
    { width: 344, height: 882 }
  );
  assert.deepEqual(
    readDongViewportSize({
      innerWidth: 690,
      innerHeight: 829,
      visualViewport: { width: 690, height: 829 },
    }),
    { width: 690, height: 829 }
  );
  assert.equal(dongMapSizeChanged({ width: 344, height: 882 }, { width: 690, height: 829 }), true);
  assert.equal(dongMapSizeChanged({ width: 690, height: 829 }, { width: 690, height: 829 }), false);
  assert.equal(dongMapSizeChanged({ width: 690, height: 829 }, { width: 344, height: 882 }), true);
  assert.deepEqual(readNaverMapSize({ getSize: () => ({ width: 344, height: 882 }) }), {
    width: 344,
    height: 882,
  });
  assert.equal(readNaverMapSize(null), null);
});
