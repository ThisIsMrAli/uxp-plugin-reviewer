import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { measurePanel } from "../.claude/skills/uxp-plugin-reviewer/scripts/lib/layout-review.mjs";

const playground = process.env.UXP_PLAYGROUND_DIR || path.resolve("../uxp-playground");
const enabled = process.env.UXP_REVIEW_BROWSER_TEST === "1";

test("publishes the first preview, fixes a measured bug, repackages the CCX, approves listing revisions, and closes with blockers", {
  skip: !enabled,
  timeout: 120_000
}, async (t) => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "uxp-review-browser-"));
  const out = path.join(scratch, "review");
  const project = path.join(scratch, "plugin");
  fs.mkdirSync(project);
  t.after(() => fs.rmSync(scratch, { recursive: true, force: true }));
  const env = { ...process.env, UXP_REVIEW_HOME: path.join(scratch, "home") };
  const call = (...args) => JSON.parse(execFileSync(process.execPath, [".claude/skills/uxp-plugin-reviewer/scripts/review.mjs", ...args, "--out", out], { env, encoding: "utf8" }));
  fs.writeFileSync(path.join(project, "manifest.json"), JSON.stringify({
    manifestVersion: 5, id: "fixture-review", name: "Reviewer smoke test", version: "1.0.0",
    main: "index.html", host: { app: "PS", minVersion: "25.0.0" },
    entrypoints: [{ type: "panel", id: "review", label: { default: "Reviewer smoke test" },
      minimumSize: { width: 260, height: 320 }, preferredDockedSize: { width: 320, height: 420 } }]
  }));
  const entry = path.join(project, "index.html");
  const markup = '<!doctype html><html><head><meta charset="utf-8"></head><body><sp-button id="toggle">Settings</sp-button><p id="settings" style="display:none;width:1200px">Settings active</p><img src="" style="width:24px;height:24px" alt=""><p id="advisory" style="font-size:10px;background:white;color:#999">Small text</p><script src="main.js"></script></body></html>';
  fs.writeFileSync(entry, markup);
  fs.writeFileSync(path.join(project, "main.js"), `
    require("uxp").entrypoints.setup({panels:{review:{show(){}}}});
    document.getElementById("toggle").addEventListener("click", () => {document.getElementById("settings").style.display = "block";});
  `);
  const walk = path.join(scratch, "walk.mjs");
  fs.writeFileSync(walk, `export default async ({frame,capture}) => {
    await frame.getByText("Settings", {exact: true}).click();
    await frame.getByText("Settings active").waitFor();
    await capture("settings");
  };`);
  const ccx = path.join(project, "fixture.ccx");
  const packScript = path.join(scratch, "pack.py");
  fs.writeFileSync(packScript, `
from pathlib import Path
from zipfile import ZipFile
import sys
project = Path(sys.argv[1])
root = project / "dist" if (project / "dist").is_dir() else project
with ZipFile(project / "fixture.ccx", "w") as archive:
    for member in ["manifest.json", "index.html", "main.js"]:
        archive.write(root / member, member)
`);
  fs.writeFileSync(path.join(scratch, "build.mjs"), `
import fs from "node:fs";
fs.mkdirSync("dist", { recursive: true });
for (const name of ["manifest.json", "index.html", "main.js"]) fs.copyFileSync(name, "dist/" + name);
`);
  fs.writeFileSync(path.join(project, "package.json"), JSON.stringify({ scripts: {
    test: 'node --check main.js', build: 'node ../build.mjs', ccx: 'python3 ../pack.py .'
  } }));
  execFileSync("python3", [packScript, project]);
  fs.appendFileSync(entry, "<!-- Workspace revision after packaging -->");
  call("start", "--project", project, "--ccx", ccx, "--mode", "dashboard", "--scope", "fix");
  const sourceRecord = path.join(scratch, "sources.json");
  fs.writeFileSync(sourceRecord, JSON.stringify([{ id: "manifest", url: "https://developer.adobe.com/uxp/guides/explanation/concepts/manifest/", freshness: "fresh" }]));
  call("sources", "--record", sourceRecord);
  call("scan");
  const dashboard = call("dashboard", "start", "--no-open");
  const { chromium } = createRequire(path.join(playground, "package.json"))("playwright");
  let browser;
  try {
    const state = () => JSON.parse(fs.readFileSync(path.join(out, "session.json"), "utf8"));
    const capture = () => call("preview", "--playground", playground, "--walk", walk);
    const first = call("preview", "--playground", playground);
    assert.ok(first.livePreview, "The first capture publishes a live preview");
    assert.equal(first.measuredIssues, 1);
    const firstFindings = call("session", "findings").findings;
    const finding = firstFindings.find((item) => item.severity === "error");
    assert.ok(firstFindings.some((item) => item.code === "small-type" && item.severity === "warning"));
    assert.ok(firstFindings.some((item) => item.code === "low-contrast" && item.severity === "warning"));
    assert.equal(finding.code, "horizontal-overflow");
    assert.equal(finding.occurrences.length, 4);
    assert.match(finding.screen, /^walk-settings-/);
    browser = await chromium.launch();
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(dashboard.url);
    await page.getByTitle("Interactive plugin preview").waitFor();
    await page.getByRole("tab", { name: /Findings/ }).click();
    await page.getByRole("button", { name: /Warnings [1-9]/ }).click();
    const packageWarning = page.locator(".finding").filter({ hasText: "ccx-build-payload-mismatch" });
    await packageWarning.getByRole("link", { name: "Guideline" }).waitFor();
    assert.match(await packageWarning.getByRole("link", { name: "Guideline" }).getAttribute("href"), /developer\.adobe\.com/);
    const interactive = page.getByRole("region", { name: "Interactive panel" });
    const themeControl = interactive.getByRole("combobox", { name: "Theme", exact: true });
    const sizeControl = interactive.getByRole("combobox", { name: "Size", exact: true });
    assert.equal(await themeControl.evaluate((element) => getComputedStyle(element).appearance), "none");
    await sizeControl.selectOption("custom");
    await page.getByLabel("Width in px").fill("400");
    await page.getByLabel("Height in px").fill("300");
    await page.getByLabel("Height in px").press("Tab");
    await page.waitForFunction(() => document.querySelector(".live-stage iframe")?.width === "400");
    for (const width of [1600, 1280, 768, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      const dimensions = await page.evaluate(() => ({
        document: document.documentElement.scrollWidth,
        controls: document.querySelector(".live-controls").scrollWidth,
        controlsWidth: document.querySelector(".live-controls").clientWidth,
        frame: document.querySelector(".live-stage iframe").width
      }));
      assert.equal(dimensions.document, width, `Dashboard must not overflow at ${width}px`);
      assert.equal(dimensions.controls, dimensions.controlsWidth, "Controls must wrap without clipping");
      assert.equal(dimensions.frame, "400", "Responsive layout preserves the selected panel width");
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await interactive.getByRole("combobox", { name: "Theme", exact: true }).selectOption("light");
    await interactive.getByRole("combobox", { name: "Size", exact: true }).selectOption("narrow");
    await page.getByLabel("Comment", { exact: true }).fill("Settings overflows in narrow light mode.");
    await page.getByRole("button", { name: "Send comment", exact: true }).click();
    await page.getByText("Settings overflows in narrow light mode.", { exact: true }).waitFor();
    const [comment] = call("session", "comments").comments;
    assert.equal(comment.theme, "light");
    assert.equal(comment.size, "narrow");
    assert.equal(call("session", "next").action, "review-preview-comments");
    call("session", "comment", "--id", comment.id, "--reply", "Reproduced in the narrow views. Applied to the fixture fix batch.");
    const runDecision = async (label) => {
      await page.getByText(label, { exact: true }).click();
      await page.getByRole("button", { name: "Confirm choice", exact: true }).click();
    };
    const coverage = (status, evidence) => call("session", "coverage", "--id", "settings", "--label", "Settings", "--status", status, "--evidence", evidence);
    coverage("issue", "Settings overflows at both reviewed widths.");
    call("preview", "--reviewed", "--reason", "Walkthrough recorded with a measured overflow.");
    call("session", "ask", "--id", "fixes", "--prompt", "Apply the localized settings fix?", "--option", "apply:Apply fixture fix", "--option", "report:Keep finding");
    const pendingNonce = state().asks.find((ask) => ask.id === "fixes").nonce;
    call("session", "ask", "--id", "fixes");
    assert.equal(state().asks.find((ask) => ask.id === "fixes").nonce, pendingNonce);
    await runDecision("Apply fixture fix");
    // Simulate agent restart after the click but before consuming it.
    await page.waitForFunction(() => !document.body.innerText.includes("Apply the localized settings fix?"));
    assert.equal(call("session", "next").action, "read-answer");
    assert.equal(call("session", "wait", "--id", "fixes", "--timeout", "2").value, "apply");
    assert.equal(state().steps.find((step) => step.id === "fix").status, "running");

    fs.writeFileSync(entry, markup.replace("width:1200px", "max-width:100%"));
    const updated = call("check", "--rebuild");
    const build = JSON.parse(fs.readFileSync(path.join(out, "build-check.json"), "utf8"));
    assert.equal(build.status, "written");
    assert.deepEqual(build.runs.map((run) => run.args), [["run", "test"], ["run", "build"], ["run", "ccx"]]);
    const targeted = call("preview", "--recheck");
    assert.equal(targeted.screenshots.filter((file) => !file.endsWith("-marked.png")).length, 4, "Only the affected defect states are captured in the recheck");
    assert.equal(targeted.measuredIssues, 0);
    const second = capture();
    assert.equal(second.measuredIssues, 0);
    assert.match(state().previewCapture.manifest, new RegExp(updated.ccx.sha256));
    assert.ok(second.livePreview.revision > first.livePreview.revision);
    assert.ok(call("session", "findings", "--all").findings.find((item) => item.id === finding.id).verification);
    coverage("passed", "Opened settings successfully with no horizontal overflow at both widths and themes.");
    call("preview", "--approve", "--reason", "Verified initial and settings states in both themes.");
    call("session", "step", "--id", "fix", "--status", "done", "--detail", "Rechecked the settings defect in all four views.");

    for (const id of ["design", "polish"]) {
      assert.equal(call("session", "next").ask, id);
      call("session", "ask", "--id", id);
      await runDecision("Skip");
      assert.equal(call("session", "wait", "--id", id, "--timeout", "5").value, "skip");
      call("session", "step", "--id", id, "--status", "skipped");
    }
    call("session", "ask", "--id", "listing");
    await runDecision("Listing text and screenshots");
    assert.equal(call("session", "wait", "--id", "listing", "--timeout", "5").value, "both");
    const prepared = call("listing", "--prepare");
    const listing = { ...JSON.parse(fs.readFileSync(prepared.draft, "utf8")),
      summary: "Open fixture settings", description: "Use the Settings button to open the settings view.",
      categories: ["Tools & Automation"], languages: ["English"], releaseNotes: "Adds the settings view.",
      reviewerInstructions: "Select Settings and verify that the settings text fits." };
    fs.writeFileSync(prepared.draft, JSON.stringify(listing));
    call("listing", "--json", prepared.draft);
    call("session", "ask", "--id", "listing-review");
    await runDecision("Revise the draft");
    assert.equal(call("session", "wait", "--id", "listing-review", "--timeout", "5").value, "redo");
    assert.equal(call("session", "next").action, "draft-listing");
    fs.writeFileSync(prepared.draft, JSON.stringify({ ...listing, summary: "Open the settings panel" }));
    call("listing", "--json", prepared.draft);
    assert.equal(call("session", "next").ask, "listing-review");
    call("session", "ask", "--id", "listing-review", "--replace");
    await runDecision("Keep the draft");
    assert.equal(call("session", "wait", "--id", "listing-review", "--timeout", "5").value, "keep");

    assert.equal(call("session", "next").action, "make-shots");
    const rendered = call("listing", "--render", "--playground", playground);
    assert.ok(rendered.screenshots.length);
    for (const file of rendered.screenshots) {
      const bytes = fs.readFileSync(file);
      assert.equal(bytes.readUInt32BE(16), 1360);
      assert.equal(bytes.readUInt32BE(20), 800);
      assert.ok(bytes.length < 5_000_000);
    }
    assert.throws(() => call("listing", "--complete"), /record their approval/);
    call("session", "ask", "--id", "shots-review");
    await runDecision("Keep these screenshots");
    assert.equal(call("session", "wait", "--id", "shots-review", "--timeout", "5").value, "keep");
    call("listing", "--complete");
    const closed = call("finish", "--summary", "Fixture review recorded. Publisher information is pending.");
    assert.match(fs.readFileSync(closed.report, "utf8"), /fixed.*horizontal-overflow/);
    await page.getByRole("heading", { name: "Submission blocked" }).waitFor();
    assert.match(await page.getByLabel("Summary").innerText(), /Completed in/);
    await page.getByRole("tab", { name: /Findings/ }).click();
    const panelFindings = page.getByRole("region", { name: "Panel findings" });
    await panelFindings.getByRole("button", { name: "View red mark 1" }).click();
    await page.getByRole("img", { name: "View red mark 1" }).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("tab", { name: /Listing/ }).click();
    await page.getByRole("link", { name: /Download 01-cover\.png/ }).waitFor();
    assert.equal(call("session", "next").action, "finished");
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    call("dashboard", "stop");
  }
});

test("does not mistake the covered panel behind a visible alertdialog for broken controls", { skip: !enabled }, async () => {
  const { chromium } = createRequire(path.join(playground, "package.json"))("playwright");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 300, height: 400 } });
    await page.setContent('<button id="panel-button">Open settings</button><div role="alertdialog" style="position:fixed;inset:0;background:#333;color:white;display:grid;place-items:center"><button>OK</button></div>');
    const findings = await measurePanel(page);
    assert.ok(!findings.some((item) => item.selector === "#panel-button" || item.code === "dialog-no-exit"));
  } finally {
    await browser.close();
  }
});


test("reports a closed dialog rendered by CSS and recognizes a negative action as an exit", { skip: !enabled }, async () => {
  const { chromium } = createRequire(path.join(playground, "package.json"))("playwright");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 600 } });
    await page.setContent(`<button>Open export</button><dialog id="export-dialog" style="display:block"><p>Export settings</p><button>Don't export</button></dialog>`);
    const leaked = await measurePanel(page);
    assert.ok(leaked.some((item) => item.code === "closed-dialog-visible" && item.selector === "#export-dialog"));
    await page.addStyleTag({ content: "dialog:not([open]) { display: none !important; }" });
    assert.ok(!(await measurePanel(page)).some((item) => item.code === "closed-dialog-visible"));
    await page.locator("dialog").evaluate((dialog) => dialog.showModal());
    const opened = await measurePanel(page);
    assert.ok(!opened.some((item) => item.code === "closed-dialog-visible" || item.code === "dialog-no-exit"));
  } finally {
    await browser.close();
  }
});
