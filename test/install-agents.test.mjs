import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";

test("agent links resolve to the complete reviewer in both scopes", t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "review-install-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const run = (...args) => spawnSync(process.execPath, ["install-agents.mjs", ...args], {
    env: { ...process.env, HOME: tmp, USERPROFILE: tmp }, encoding: "utf8"
  });
  const source = fs.realpathSync(".claude/skills/uxp-plugin-reviewer");
  for (const [agent, folder] of Object.entries({ claude: ".claude", codex: ".agents", cursor: ".cursor", gemini: ".gemini" })) {
    const project = path.join(tmp, agent + " plugin");
    fs.mkdirSync(project);
    for (const [root, args] of [[tmp, ["--global"]], [project, ["--project", project]]]) {
      const result = run("--agent", agent, ...args);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(fs.realpathSync(path.join(root, folder, "skills/uxp-plugin-reviewer")), source);
    }
    assert.deepEqual(fs.readdirSync(project), [folder]);
  }
  assert.equal(run("--global").status, 0);
  assert.notEqual(run("--agent", "unknown").status, 0);
  assert.notEqual(run("--global", "--project", tmp).status, 0);
});
