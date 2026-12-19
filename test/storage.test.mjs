import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createReviewFolder, rememberedOut, rememberOut, writableLibraryHome } from "../.claude/skills/uxp-plugin-reviewer/scripts/runtime/lib/paths.mjs";

test("restricted default storage falls back to a private temp folder and preserves the resume pointer", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "uxp-review-storage-"));
  const previousTmp = os.tmpdir;
  const previousHome = process.env.SKILL_TEST_HOME;
  const previousOverride = process.env.UXP_REVIEW_HOME;
  t.after(() => {
    os.tmpdir = previousTmp;
    if (previousHome === undefined) delete process.env.SKILL_TEST_HOME;
    else process.env.SKILL_TEST_HOME = previousHome;
    if (previousOverride === undefined) delete process.env.UXP_REVIEW_HOME;
    else process.env.UXP_REVIEW_HOME = previousOverride;
    fs.rmSync(root, { recursive: true, force: true });
  });
  const blockedHome = path.join(root, "not-a-directory");
  fs.writeFileSync(blockedHome, "");
  process.env.SKILL_TEST_HOME = blockedHome;
  delete process.env.UXP_REVIEW_HOME;
  os.tmpdir = () => root;

  const out = createReviewFolder("Test UXP");
  const tempHome = path.dirname(path.dirname(out));
  assert.equal(path.dirname(tempHome), root);
  assert.match(path.basename(out), /^Test-UXP-/);
  if (process.getuid) assert.equal(fs.statSync(tempHome).mode & 0o077, 0);
  fs.writeFileSync(path.join(out, "session.json"), "{}");
  rememberOut(out);
  assert.equal(rememberedOut(), out);
  assert.equal(writableLibraryHome(), path.join(tempHome, "library"));

  const customHome = path.join(root, "explicit");
  process.env.UXP_REVIEW_HOME = customHome;
  assert.ok(createReviewFolder("Explicit").startsWith(customHome + path.sep));
});
