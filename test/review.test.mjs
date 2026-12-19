import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { recheckScopes } from "../.claude/skills/uxp-plugin-reviewer/scripts/lib/preview.mjs";
import { inspectListing } from "../.claude/skills/uxp-plugin-reviewer/scripts/lib/listing.mjs";
import { auditProject } from "../.claude/skills/uxp-plugin-reviewer/scripts/lib/audit.mjs";
import { scanPlugin } from "../.claude/skills/uxp-plugin-reviewer/scripts/lib/scan.mjs";

const valid = {
  id: "publisher-test", name: "Fixture", version: "1.2.0", manifestVersion: 5, main: "index.html",
  host: { app: "PS", minVersion: "25.0" }, entrypoints: [{ type: "panel", id: "main", label: { default: "Fixture" } }]
};

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "uxp-reviewer-"));
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
  const project = path.join(root, "plugin");
  fs.mkdirSync(project);
  fs.writeFileSync(path.join(project, "manifest.json"), JSON.stringify(valid));
  fs.writeFileSync(path.join(project, "index.html"), '<script src="./main.js"></script>');
  fs.writeFileSync(path.join(project, "main.js"), 'document.body.textContent = "Fixture ready";');
  return { root, project };
}

test("scans the release bundle and the exact CCX without extracting it", (t) => {
  const { project, root } = fixture(t);
  const ccx = path.join(root, "candidate.ccx");
  execFileSync("python3", ["-c", `
import json, sys, zipfile
from pathlib import Path
project = Path(sys.argv[1])
manifest = json.loads((project / 'manifest.json').read_text())
manifest['version'] = '1.1.0'
with zipfile.ZipFile(sys.argv[2], 'w') as archive:
    archive.writestr('manifest.json', json.dumps(manifest))
    archive.write(project / 'index.html', 'index.html')
    archive.writestr('../outside', 'not extracted')
`, project, ccx]);
  const report = scanPlugin({ project, ccx, channel: "marketplace", expectedId: valid.id });
  assert.match(report.ccx.sha256, /^[a-f0-9]{64}$/);
  for (const id of ["ccx-structure", "entry-dependency-missing", "ccx-build-mismatch"]) {
    assert.ok(report.findings.some((item) => item.id === id), id);
  }
  assert.equal(fs.existsSync(path.join(root, "outside")), false);
  assert.equal(scanPlugin({ project, channel: "marketplace" }).findings.length, 0);
});

test("walkthrough selection follows the inspected CCX when the workspace declares commands only", (t) => {
  const { project, root } = fixture(t);
  const ccx = path.join(root, "candidate.ccx");
  execFileSync("python3", ["-c", `
import sys, zipfile
from pathlib import Path
project = Path(sys.argv[1])
with zipfile.ZipFile(sys.argv[2], 'w') as archive:
    for source in project.iterdir():
        archive.write(source, source.name)
`, project, ccx]);
  fs.writeFileSync(path.join(project, "manifest.json"), JSON.stringify({
    ...valid, entrypoints: [{ type: "command", id: "run", label: "Run" }]
  }));
  const out = path.join(root, "review");
  const run = (...args) => JSON.parse(execFileSync(process.execPath, [
    ".claude/skills/uxp-plugin-reviewer/scripts/skill.mjs", ...args, "--out", out
  ], { encoding: "utf8", env: { ...process.env, UXP_REVIEW_HOME: root } }));
  run("start", "--project", project, "--ccx", ccx, "--mode", "chat");
  run("docs", "--skip", "--reason", "Fixture tests only manifest selection.");
  run("check");
  assert.equal(run("session", "next").action, "preview");
  fs.appendFileSync(ccx, "changed");
  assert.throws(() => run("preview", "--reviewed", "--reason", "Stale package"), /CCX changed since the last check/);
});

test("recognizes Adobe manifest icon density suffixes and reports a missing declared variant", (t) => {
  const { project } = fixture(t);
  const manifest = { ...valid, icons: [{ path: "icons/plugin.png", scale: [1, 2, 2.5] }] };
  fs.writeFileSync(path.join(project, "manifest.json"), JSON.stringify(manifest));
  fs.mkdirSync(path.join(project, "icons"));
  for (const scale of [1, 2, 2.5]) fs.writeFileSync(path.join(project, "icons", "plugin@" + scale + "x.png"), "");
  assert.equal(scanPlugin({ project, channel: "direct" }).findings.length, 0);
  fs.unlinkSync(path.join(project, "icons", "plugin@2.5x.png"));
  const [issue] = scanPlugin({ project, channel: "direct" }).findings;
  assert.equal(issue.id, "asset-missing");
  assert.match(issue.message, /plugin@2\.5x\.png/);
  manifest.icons = [
    { path: "icons/plugin@1x.png", scale: [1, 2], theme: ["dark"] },
    { path: "icons/plugin@2x.png", scale: [1, 2], theme: ["light"] }
  ];
  fs.writeFileSync(path.join(project, "manifest.json"), JSON.stringify(manifest));
  assert.equal(scanPlugin({ project, channel: "direct" }).findings.length, 0);
  fs.unlinkSync(path.join(project, "icons", "plugin@2x.png"));
  const explicitFindings = scanPlugin({ project, channel: "direct" }).findings;
  assert.equal(explicitFindings.length, 1);
  const [explicit] = explicitFindings;
  assert.equal(explicit.id, "asset-missing");
  assert.match(explicit.message, /plugin@2x\.png/);
  assert.doesNotMatch(explicit.message, /@1x@2x/);
});

test("treats native HTML buttons as visual review advisories", (t) => {
  const { project } = fixture(t);
  fs.appendFileSync(path.join(project, "index.html"), "<button>Open dialog</button>");
  const audit = auditProject({ project, plan: { host: "phxs", permissions: [] }, starterChecks: false });
  const finding = audit.findings.find((item) => item.id === "host-button");
  assert.equal(finding?.severity, "warn");
});

test("replays open defects first and supports targeted polish once defects are settled", () => {
  const defect = { status: "open", severity: "error", occurrences: [{ scope: "broken-dialog" }] };
  const advisory = { status: "open", severity: "warning", occurrences: [{ scope: "small-text" }] };
  assert.deepEqual([...recheckScopes([defect, advisory])], ["broken-dialog"]);
  assert.deepEqual([...recheckScopes([{ ...defect, status: "fixed" }, advisory])], ["small-text"]);
});

test("keeps the same review across source, preview limitation, open findings, and partial close", (t) => {
  const { project, root } = fixture(t);
  const out = path.join(root, "review");
  const run = (...args) => JSON.parse(execFileSync(process.execPath, [".claude/skills/uxp-plugin-reviewer/scripts/review.mjs", ...args, "--out", out], {
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, UXP_REVIEW_HOME: root }
  }));
  run("start", "--project", project, "--mode", "chat");
  const sources = path.join(root, "sources.json");
  fs.writeFileSync(sources, JSON.stringify([{ id: "manifest", url: "https://developer.adobe.com/uxp/guides/explanation/concepts/manifest/", freshness: "fresh" }]));
  run("sources", "--record", sources);
  fs.writeFileSync(sources, JSON.stringify([{ id: "listing", url: "https://developer.adobe.com/uxp/guides/how-to/distribution/listing/", freshness: "fresh" }]));
  run("sources", "--record", sources);
  const recorded = JSON.parse(fs.readFileSync(path.join(out, "session.json"), "utf8")).docs;
  assert.deepEqual(recorded.fresh, ["manifest", "listing"]);
  assert.equal(recorded.pages.length, 2);
  assert.equal(run("scan").findings.length, 0);
  run("preview", "--skip", "--reason", "Browser unavailable in the fixture");
  run("session", "step", "--id", "fix", "--status", "skipped");
  run("session", "note", "--id", "export", "--text", "Export failed");
  for (const step of ["design", "polish", "listing"]) run("session", "step", "--id", step, "--status", "skipped");
  assert.equal(run("session", "next").action, "review-blocked");
  assert.throws(() => run("session", "done", "--summary", "Premature"), /Review still incomplete: preview/);
  const final = run("session", "done", "--stopped", "--summary", "Fixture stopped with preview coverage pending");
  assert.equal(final.partial, true);
  const report = fs.readFileSync(final.report, "utf8");
  assert.match(report, /open.*export.*Export failed/);
  assert.doesNotMatch(report, /Adobe app testing/);
  assert.match(report, /Submission blockers/);
});

test("validates the screenshot dimensions and rejects a truncated image with a convincing header", (t) => {
  const { root } = fixture(t);
  execFileSync("python3", ["-c", `
from pathlib import Path
import struct, sys, zlib
root = Path(sys.argv[1])
def png(width, height):
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))
    header = struct.pack(">IIBBBBB", width, height, 8, 0, 0, 0, 0)
    return bytes([137, 80, 78, 71, 13, 10, 26, 10]) + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(bytes((width + 1) * height))) + chunk(b"IEND", b"")
(root / "shot.png").write_bytes(png(1360, 800))
(root / "wrong.png").write_bytes(png(320, 800))
(root / "truncated.png").write_bytes(png(1360, 800)[:24])
`, root]);
  const result = inspectListing({ screenshots: ["shot.png", "wrong.png", "truncated.png"] }, root);
  assert.deepEqual(result.screenshots, [path.join(root, "shot.png")]);
  assert.ok(result.issues.some((item) => item.includes("expected 1360×800")));
  assert.ok(result.issues.some((item) => item.includes("truncated or missing image data")));
});

test("an unattended fix review keeps working without opening cards and remembers its session", (t) => {
  const { root, project } = fixture(t);
  const output = path.join(root, "review");
  const env = { ...process.env, UXP_REVIEW_HOME: path.join(root, "home") };
  const run = (...args) => JSON.parse(execFileSync(process.execPath, [".claude/skills/uxp-plugin-reviewer/scripts/review.mjs", ...args], { env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }));
  run("start", "--project", project, "--out", output, "--yes", "--scope", "fix");
  run("docs", "--skip", "--reason", "Source download tested separately.");
  const manifest = path.join(project, "manifest.json");
  fs.writeFileSync(manifest, JSON.stringify({ ...valid, main: "missing.html" }));
  assert.ok(run("scan").findings.some((item) => item.id === "asset-missing"));
  assert.throws(() => run("session", "done", "--summary", "Premature"), /Resolve these steps first/);
  run("preview", "--skip", "--reason", "Fixture manifest is intentionally broken before the fix.");
  const fix = run("session", "next");
  assert.equal(fix.action, "fix");
  assert.equal(fix.scope, "fix");
  assert.equal(fix.findings.static, 1);
  assert.throws(() => run("session", "ask", "--id", "fixes", "--prompt", "Should I act?", "--option", "yes:Fix", "--option", "no:Skip"), /unattended/);
  fs.writeFileSync(manifest, JSON.stringify(valid));
  assert.deepEqual(run("scan").findings, []);
  assert.equal(run("session", "next").action, "preview");
  run("preview", "--skip", "--reason", "Chromium is outside the scope of this non-browser fixture.");
  run("session", "step", "--id", "fix", "--status", "done", "--detail", "Restored the entry document and rescanned.");
  for (const step of ["design", "polish", "listing"]) {
    assert.equal(run("session", "next").step, step);
    run("session", "step", "--id", step, "--status", "skipped");
  }
  const { report } = run("finish", "--summary", "Fixture repair complete.");
  assert.match(fs.readFileSync(report, "utf8"), /No longer detected on rescan[\s\S]*missing\.html/);
  assert.equal(run("session", "next").action, "finished");
});

test("selects a sole CCX in ccx/ and keeps an explicitly selected dashboard at startup", (t) => {
  const { project, root } = fixture(t);
  const output = path.join(root, "review");
  const releaseDir = path.join(project, "ccx");
  fs.mkdirSync(releaseDir);
  const candidate = path.join(releaseDir, "release.ccx");
  fs.writeFileSync(candidate, "Package candidate for the intake test.");
  const env = { ...process.env, UXP_REVIEW_HOME: path.join(root, "home") };
  const run = (...args) => JSON.parse(execFileSync(process.execPath, [
    ".claude/skills/uxp-plugin-reviewer/scripts/review.mjs", ...args, "--out", output
  ], { env, encoding: "utf8" }));
  const started = run("start", "--project", project, "--mode", "dashboard");
  assert.equal(started.ccx, path.join(fs.realpathSync(project), "ccx", "release.ccx"));
  const next = run("session", "next");
  assert.equal(next.action, "start-dashboard");
  assert.match(next.command, /node '\/.*\/scripts\/skill\.mjs' dashboard start/);
  assert.match(next.next, /Keep the dashboard mode unless the developer chooses chat/);
  assert.equal(run("session", "show").mode, "dashboard");
});

test("dashboard lifecycle preserves a live PID when its authenticated endpoint is unreachable", (t) => {
  const { project, root } = fixture(t);
  const out = path.join(root, "review");
  const script = ".claude/skills/uxp-plugin-reviewer/scripts/skill.mjs";
  const env = { ...process.env, UXP_REVIEW_HOME: root };
  execFileSync(process.execPath, [script, "start", "--project", project, "--out", out, "--mode", "dashboard"], { env });
  const descriptor = path.join(out, "server.json");
  const data = JSON.stringify({ pid: process.pid, port: 1, token: "fixture" });
  fs.writeFileSync(descriptor, data);
  for (const command of ["status", "start", "stop"]) {
    assert.throws(() => execFileSync(process.execPath, [script, "dashboard", command, "--out", out, "--no-open"],
      { env, stdio: ["ignore", "pipe", "pipe"] }), (error) => {
      assert.equal(error.status, 2);
      assert.equal(JSON.parse(error.stdout).running, null);
      return true;
    });
    assert.equal(fs.readFileSync(descriptor, "utf8"), data);
  }
});
