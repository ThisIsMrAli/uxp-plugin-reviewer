import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import extension from "../.claude/skills/uxp-plugin-reviewer/extension.mjs";
import { findDocs, refreshDocs } from "../.claude/skills/uxp-plugin-reviewer/scripts/lib/docs.mjs";
import { readMerged, startSession } from "../.claude/skills/uxp-plugin-reviewer/scripts/runtime/lib/session.mjs";

test("refreshes UXP and host indexes, saves small navigational pages, and recovers from a lost network", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "uxp-docs-fixture-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const previous = process.env.UXP_REVIEW_HOME;
  process.env.UXP_REVIEW_HOME = root;
  t.after(() => { if (previous === undefined) delete process.env.UXP_REVIEW_HOME; else process.env.UXP_REVIEW_HOME = previous; });
  const out = path.join(root, "review");
  fs.mkdirSync(out);
  startSession(out, { addon: "Test fixture", steps: extension.steps, askSteps: extension.askSteps });
  const seen = new Set();
  const fetchImpl = async (url) => {
    seen.add(url);
    if (url.endsWith("/uxp/config.md")) return new Response("- [Modules](/uxp/uxp-api/modules/)\n");
    if (url.endsWith("/photoshop/uxp/2022/config.md")) {
      return new Response("- [Modal](/photoshop/uxp/2022/ps-reference/executeasmodal/)\n");
    }
    if (url.endsWith("/uxp/uxp-api/modules/")) return new Response('<main><h1>Modules</h1><a href="./fs">fs</a></main>');
    if (url.endsWith("/executeasmodal/")) return new Response("<main><h1>executeAsModal</h1><p>Use the Photoshop modal API on supported versions.</p></main>");
    return new Response("<main><h1>Published review page</h1><p>Guidance indexed by Adobe for this review.</p></main>");
  };
  const manifest = { host: { app: "PS" } };
  const fresh = await refreshDocs(out, {}, manifest, { budget: 5 }, { fetchImpl });
  assert.equal(fresh.complete, true);
  assert.deepEqual(fresh.libraries.map((item) => item.host), ["shared", "phxs"]);
  assert.equal(seen.size >= 10, true);
  const [modal] = findDocs(out, "executeAsModal", "PS");
  assert.equal(modal.freshness, "fresh");
  assert.match(modal.url, /photoshop.*executeasmodal/);
  const saved = fs.readFileSync(path.join(out, "docs/shared/pages/uxp-api/modules.md"), "utf8");
  assert.match(saved, /\[fs\]\(https:\/\/developer\.adobe\.com\/uxp\/uxp-api\/modules\/fs\)/);

  const stale = await refreshDocs(out, {}, manifest, { budget: 5 }, {
    fetchImpl: async () => new Response("", { status: 404 })
  });
  assert.equal(stale.available, true);
  assert.equal(stale.complete, false);
  assert.ok(stale.libraries.every((item) => item.indexStatus === "stale"));
  assert.equal(findDocs(out, "executeAsModal", "PS")[0].freshness, "stale");
  assert.equal(readMerged(out).steps.find((step) => step.id === "docs").status, "running");
  assert.equal(readMerged(out).docs.needsRefresh, true);
});

test("follows the current Premiere documentation index and canonical page paths", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "uxp-premiere-docs-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const previous = process.env.UXP_REVIEW_HOME;
  process.env.UXP_REVIEW_HOME = root;
  t.after(() => { if (previous === undefined) delete process.env.UXP_REVIEW_HOME; else process.env.UXP_REVIEW_HOME = previous; });
  const out = path.join(root, "review");
  fs.mkdirSync(out);
  startSession(out, { addon: "Premiere fixture", steps: extension.steps, askSteps: extension.askSteps });
  const fetchImpl = async (url) => {
    if (url.endsWith("/premiere/uxp/config.md")) {
      return new Response("- [Project](/premiere/uxp/ppro-reference/classes/project/)\n");
    }
    if (url.endsWith("/uxp/config.md")) return new Response("- [Modules](/uxp/uxp-api/modules/)\n");
    if (url.endsWith(".d.ts")) return new Response("export interface Project {}");
    return new Response("<main><h1>Project API</h1><p>Project documentation.</p></main>");
  };
  const result = await refreshDocs(out, {}, { host: { app: "premierepro" } }, { budget: 5 }, { fetchImpl });
  assert.equal(result.complete, true);
  assert.equal(result.libraries.find((item) => item.host === "ppro").indexStatus, "fresh");
  assert.ok(findDocs(out, "Project API", "ppro").some((item) => item.url ===
    "https://developer.adobe.com/premiere/uxp/ppro-reference/classes/project/"));
});
