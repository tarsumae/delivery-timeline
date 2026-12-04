import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

test("plan view is a blank roads-and-buildings map with no private data or place text", async () => {
  const html = await readFile(path.join(root, "plan.html"), "utf8");
  const index = await readFile(path.join(root, "index.html"), "utf8");
  const app = await readFile(path.join(root, "js/app.js"), "utf8");
  const bootPlan = app.slice(app.indexOf("async function bootPlan"), app.indexOf("async function boot()"));

  assert.match(index, /href="\?plan"/);
  assert.match(index, /id="plan-page"/);
  assert.match(index, /id="plan-map"/);
  assert.match(html, /href="\.\/"/);
  assert.match(html, /overlayType:\s*"bg\.ol"/);
  assert.match(bootPlan, /overlayType: "bg\.ol"/);
  assert.match(app, /if \(isPlanView\(\)\) \{\s*await bootPlan\(\);\s*return;/);
  assert.doesNotMatch(bootPlan, /loadPayload|timeline\.enc/);
  assert.doesNotMatch(html, /timeline\.enc\.json/);
  assert.doesNotMatch(html, /TIMELINE_PASSWORD|CLIENT_SECRET|client_secret/);
  assert.doesNotMatch(bootPlan, /TIMELINE_PASSWORD|CLIENT_SECRET|client_secret/);
  assert.doesNotMatch(html, /영통구|매탄동|원천동|주간|야간/);
  assert.doesNotMatch(bootPlan, /영통구|매탄동|원천동|주간|야간/);
  assert.match(html, /name="robots" content="noindex"/);
  assert.match(html, /id="zoom-in"/);
  assert.match(index, /id="plan-zoom-in"/);
  assert.match(html, /ncpKeyId=/);
  assert.doesNotMatch(html, /ncpClientId/);
});
