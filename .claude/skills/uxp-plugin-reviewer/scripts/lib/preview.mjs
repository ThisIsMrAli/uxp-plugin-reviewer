import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { mutate, readMerged, setStep } from "../runtime/lib/session.mjs";
import { pendingCoverage, publishLivePreview, workbenchOpen } from "../runtime/lib/workbench.mjs";
import { walkPanel } from "./panel-walk.mjs";
import { hideMarks, measurePanel, showMarks, syncLayoutReview } from "./layout-review.mjs";

const origin = "http://uxp-preview.localhost";
const pageTimeout = 12_000;
const mime = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript",
  ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml",
  ".png": "image/png", ".woff2": "font/woff2", ".ttf": "font/ttf", ".wasm": "application/wasm"
};

export function pluginManifest(project) {
  const built = path.join(project, "dist", "manifest.json");
  return fs.existsSync(built) ? built : path.join(project, "manifest.json");
}

function collectFiles(root) {
  const files = Object.create(null);
  let bytes = 0;
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || ["node_modules", "coverage"].includes(entry.name)) continue;
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(file);
      } else if (entry.isFile() && !/\.(map|ccx|zip)$/i.test(entry.name)) {
        bytes += fs.statSync(file).size;
        if (bytes > 40 * 1024 * 1024 || Object.keys(files).length >= 600) {
          throw new Error("The plugin folder exceeds Playground's import limits. Select the built plugin manifest with --manifest.");
        }
        files[path.relative(root, file).split(path.sep).join("/")] = { base64: fs.readFileSync(file).toString("base64") };
      }
    }
  }
  walk(root);
  return files;
}

function fingerprint(files) {
  const hash = createHash("sha256");
  for (const name of Object.keys(files).sort()) hash.update(name).update("\0").update(files[name].base64).update("\0");
  return hash.digest("hex");
}

function viewsFor(panel, extra) {
  const preferred = panel.preferredDockedSize || panel.preferredFloatingSize || panel.minimumSize || {};
  const minimum = panel.minimumSize || {};
  const normalize = (value, fallback) => Number(value) > 0 ? Math.round(Number(value)) : fallback;
  const regular = { width: normalize(preferred.width, 300), height: normalize(preferred.height, 400) };
  const narrow = { width: normalize(minimum.width, Math.min(regular.width, 260)), height: normalize(minimum.height, regular.height) };
  const sizes = [["default", regular], ["minimum", narrow]];
  if (panel.preferredFloatingSize) sizes.push(["floating", {
    width: normalize(panel.preferredFloatingSize.width, regular.width),
    height: normalize(panel.preferredFloatingSize.height, regular.height)
  }]);
  for (const size of extra) sizes.push([`size-${size.width}x${size.height}`, size]);
  const distinct = new Map();
  for (const [label, size] of sizes) {
    const key = `${size.width}x${size.height}`;
    if (!distinct.has(key)) distinct.set(key, [label, size]);
  }
  return [...distinct.values()].flatMap(([label, size]) => ["dark", "light"].map((theme) => ({ label: `${label}-${theme}`, theme, ...size })));
}

function requestedSizes(value) {
  if (!value) return [];
  return value.split(",").map((size) => {
    const match = size.trim().match(/^([1-9]\d*)x([1-9]\d*)$/i);
    if (!match) throw new Error("Use --sizes WIDTHxHEIGHT with commas between sizes.");
    const [width, height] = match.slice(1).map(Number);
    ensureCaptureSize(width, height);
    return { width, height };
  });
}

function ensureCaptureSize(width, height) {
  if (![width, height].every((dimension) => Number.isSafeInteger(dimension) && dimension > 0 && dimension <= 16384)
      || width * height > 40_000_000) {
    throw new Error(`This browser capture is too large (${width} × ${height}). Use a smaller --sizes viewport.`);
  }
}

export async function openPlayground(checkout, executablePath) {
  const dist = fs.realpathSync(path.join(checkout, "dist"));
  if (!fs.existsSync(path.join(dist, "index.html"))) throw new Error("Run npm run build in the UXP Playground checkout.");
  const { chromium } = createRequire(path.join(checkout, "package.json"))("playwright");
  const options = { executablePath, timeout: pageTimeout };
  let browser;
  try {
    browser = await chromium.launch(options);
  } catch (error) {
    if (executablePath || !error.message.includes("Executable doesn't exist")) throw error;
    browser = await chromium.launch({ ...options, channel: "chrome" }).catch(() => { throw error; });
  }
  try {
    const context = await browser.newContext({ serviceWorkers: "block", acceptDownloads: false });
    // Fulfill only static Playground resources. The plugin tree goes directly to the importer.
    await context.route("**/*", async (route) => {
      try {
        const url = new URL(route.request().url());
        if (url.origin === origin && route.request().method() === "GET") {
          const requested = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
          const file = fs.realpathSync(path.resolve(dist, `.${requested}`));
          if (file.startsWith(dist + path.sep) && fs.statSync(file).isFile()) {
            return await route.fulfill({ path: file, contentType: mime[path.extname(file)] || "application/octet-stream" });
          }
        }
      } catch (error) {
        if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
      }
      await route.abort();
    });
    await context.routeWebSocket("**/*", (socket) => socket.close());
    return { browser, context };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

async function waitForRun(page, after = 0) {
  await page.waitForFunction((previous) => {
    const preview = document.querySelector('[data-testid="preview-col"]');
    return preview?.dataset.state === "ready" && Number(preview.dataset.readyRun) > previous;
  }, after, { timeout: pageTimeout });
}

async function render({ checkout, chromium, panels, manifest, files, folder, walkFile, report, publish, activity, draft, extraSizes, recheckScopes }) {
  const walk = walkFile ? (await import(pathToFileURL(path.resolve(walkFile)).href)).default : null;
  if (walkFile && typeof walk !== "function") throw new Error("The walk script must export a default async function.");
  const { browser, context } = await openPlayground(checkout, chromium);
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(pageTimeout);
    page.on("pageerror", (error) => report.errors.push(error.message));
    await page.goto(`${origin}/?embed=1&view=preview&readonly=1`, { timeout: pageTimeout });
    await waitForRun(page);
    const beforeImport = Number(await page.getByTestId("preview-col").getAttribute("data-ready-run"));
    const imported = await page.evaluate((input) => window.uxpPlayground.importFiles(input, { root: "" }), files);
    if (!imported.ok) throw new Error(imported.error);
    report.import = imported.report;
    await waitForRun(page, beforeImport);
    const chosenViews = recheckScopes && new Set([...recheckScopes].map((key) => {
      const [panel, , theme, width, height] = JSON.parse(key);
      return JSON.stringify([panel, theme, width, height]);
    }));
    const cases = panels.flatMap((panel, index) => {
      const views = viewsFor(panel, extraSizes);
      const narrow = views.find((view) => view.label === "minimum-dark") || views[0];
      return (draft ? views.slice(0, 1) : views).map((view) => ({ ...view, panel, index, narrow }));
    }).filter((view) => !chosenViews || chosenViews.has(JSON.stringify([view.panel.id, view.theme, view.width, view.height])));
    for (const { label, theme, width, height, panel: entry, index, narrow } of cases) {
      ensureCaptureSize(width, height);
      activity(`${entry.id} · ${width} × ${height} · ${theme}`, { done: report.views.length, total: cases.length });
      const selectedManifest = panels.length > 1 ? JSON.stringify({
        ...manifest, entrypoints: [entry, ...manifest.entrypoints.filter((item) => item !== entry)]
      }) : null;
      const screenshotLabel = panels.length > 1 ? `panel-${index + 1}-${label}` : label;
      await page.setViewportSize({ width: Math.max(640, width + 120), height: Math.max(620, height + 140) });
      const before = Number(await page.getByTestId("preview-col").getAttribute("data-ready-run"));
      const accepted = await page.evaluate(({ theme, size, selectedManifest }) => {
        const api = window.uxpPlayground;
        const project = api.getProject();
        const files = selectedManifest ? { ...project.files, "manifest.json": selectedManifest } : project.files;
        return api.setProject({ ...project, files, theme, size });
      }, { theme, size: { width, height }, selectedManifest });
      if (!accepted) throw new Error("UXP Playground rejected the preview project.");
      await waitForRun(page, before);
      const panel = page.getByTestId("preview-frame");
      const frame = page.frameLocator('[data-testid="preview-frame"]');
      if (width > 2000 || height > 2000) {
        await panel.evaluate((node, size) => {
          node.style.width = `${size.width}px`;
          node.style.height = `${size.height}px`;
        }, { width, height });
      }
      if (publish && label === "default-dark") {
        const html = await panel.getAttribute("srcdoc");
        if (!html) throw new Error("UXP Playground did not provide a panel document.");
        const panelLabel = typeof entry.label === "string" ? entry.label : entry.label?.default || entry.id;
        report.livePreview = publish(html, {
          draft, panel: entry.id, label: panelLabel, width, height, narrowWidth: narrow.width, narrowHeight: narrow.height
        }, report.livePreview?.id);
      }
      const capture = async (state, { surface = frame, marks = [] } = {}) => {
        if (typeof state !== "string" || !/^[a-z0-9-]{1,50}$/.test(state)) throw new Error("Use a lowercase hyphenated screenshot label.");
        const scope = JSON.stringify([entry.id, state, theme, width, height]);
        if (recheckScopes && !recheckScopes.has(scope)) return;
        const screenshot = path.join(folder, `${screenshotLabel}-${state}.png`);
        await panel.screenshot({ path: screenshot, animations: "disabled" });
        report.screenshots.push(screenshot);
        const findings = await measurePanel(surface);
        for (const { selector, code, message } of marks) {
          if (!selector?.trim() || !code?.trim() || !message?.trim()) throw new Error("A review mark needs a selector, code, and observed finding.");
          const rect = await surface.locator(selector).evaluate((element) => {
            const box = element.getBoundingClientRect();
            return { x: box.x, y: box.y, width: box.width, height: box.height };
          });
          if (!rect.width || !rect.height) throw new Error("A review mark must point to a visible control.");
          findings.push({ selector, code, message, rect, origin: "walkthrough" });
        }
        const scan = {
          panel: entry.id, state, scope,
          screen: `${entry.id} · ${state} · ${width} × ${height} · ${theme}`, findings, cleanCapture: screenshot
        };
        if (findings.length) {
          scan.capture = path.join(folder, `${screenshotLabel}-${state}-marked.png`);
          await showMarks(surface, findings);
          try {
            await panel.screenshot({ path: scan.capture, animations: "disabled" });
            report.screenshots.push(scan.capture);
          } finally {
            await hideMarks(surface);
          }
        }
        report.layout.push(scan);
      };
      await capture("initial");
      if (walk) {
        try {
          await walk({ page, frame, capture, view: { panel: entry.id, theme, width, height, label } });
        } catch (error) {
          report.errors.push(`${entry.id} / ${label}: ${error.message}`);
        }
      }
      let discovery;
      if (!walk && !draft) {
        discovery = await walkPanel({ frame, capture, reset: async () => {
          const ready = Number(await page.getByTestId("preview-col").getAttribute("data-ready-run"));
          await page.evaluate(() => window.uxpPlayground.run());
          await waitForRun(page, ready);
        } });
      }
      const data = await page.evaluate(() => window.uxpPlayground.getReport());
      report.views.push({ label, panel: entry.id, width, height, discovery, ...data });
    }
  } finally {
    await browser.close();
  }
}

export function findCheckout(project, explicit) {
  const configured = explicit || process.env.UXP_PLAYGROUND_DIR;
  const candidates = configured ? [configured] : [
    path.resolve(project, "..", "uxp-playground"),
    path.resolve(import.meta.dirname, "../../../../../..", "uxp-playground"),
    path.resolve(import.meta.dirname, "../../..", "uxp-playground")
  ];
  return candidates.find((folder) => fs.existsSync(path.join(folder, "dist", "index.html")));
}

function previewDiagnostics(report) {
  const diagnostics = report.errors.map((message) => ({ surface: "Browser preview", message }));
  if (report.import?.entryStub) diagnostics.push({ surface: "Import", message: "Playground generated a fallback entry. Build the plugin with its project toolchain." });
  for (const skipped of report.import?.skipped || []) {
    if (skipped.reason !== "source map") diagnostics.push({ surface: "Import", message: `${skipped.path}: ${skipped.reason}` });
  }
  for (const view of report.views) {
    const surface = `${view.panel} · ${view.label}`;
    for (const message of [
      ...view.errors.filter((entry) => entry.startsWith("error:")),
      ...view.hostErrors,
      ...view.missing.map((file) => `Missing file ${file}`),
      ...view.unresolvedPackages.map((name) => `Unresolved package ${name}`)
    ]) diagnostics.push({ surface, message });
  }
  return diagnostics;
}

export function recheckScopes(findings) {
  const open = findings.filter((item) => item.status === "open");
  const defects = open.filter((item) => item.severity !== "warning");
  const targets = defects.length ? defects : open;
  return new Set(targets.flatMap((item) => item.occurrences.map((hit) => hit.scope)));
}

export async function runPreview(out, { approve, reviewed, skip, reason, playground, manifest, chromium, walk, draft = false, recheck = false, sizes } = {}) {
  const session = readMerged(out);
  const check = session.steps.find((step) => step.id === "check");
  if ([approve, reviewed, skip, draft, recheck].filter(Boolean).length > 1) throw new Error("Choose one of --approve, --reviewed, --skip, --draft, or --recheck.");
  if (check?.status !== "done") throw new Error("Run scan before previewing the plugin.");
  if (!session.steps.some((step) => step.id === "preview")) throw new Error("Run check again to add the preview step to this session.");
  const latest = path.join(out, "preview.json");
  if (approve || reviewed || skip) {
    if (!reason?.trim()) throw new Error("Pass --reason with the visual review summary or the specific preview limitation.");
    if (approve || reviewed) {
      const result = fs.existsSync(latest) ? JSON.parse(fs.readFileSync(latest, "utf8")) : null;
      if (!result?.ok || result.checkedAt !== check.endedAt || !result.screenshots?.length || !result.screenshots.every((file) => fs.existsSync(file))) {
        throw new Error("Capture a clean preview from the latest check and inspect the screenshots before approving.");
      }
      if (fingerprint(collectFiles(path.dirname(result.manifest))) !== result.fingerprint) {
        throw new Error("The plugin build changed after capture. Run check and preview again before approving.");
      }
      const coverage = session.previewCoverage || [];
      if (!coverage.length) throw new Error("Record the panel's review coverage with session coverage before approving.");
      const remaining = reviewed
        ? coverage.filter((item) => !["passed", "issue", "host"].includes(item.status) || item.checkedAt !== check.endedAt)
        : pendingCoverage(session, check.endedAt);
      if (remaining.length) throw new Error(`Review coverage on this build: ${remaining.map((item) => item.label).join(", ")}.`);
      if (approve && session.notes.some((note) => note.source === "preview" && note.status === "open")) {
        throw new Error("Fix or document the open preview issues before approving.");
      }
      if (approve && session.previewMeasured?.some((item) => item.status === "open" && item.severity !== "warning")) {
        throw new Error("Fix the measured UI issues and capture the affected states again before approving. Run session findings.");
      }
    }
    setStep(out, "preview", skip ? "skipped" : "done", reason);
    return { ok: true, reviewed: Boolean(approve || reviewed), approved: Boolean(approve), skipped: Boolean(skip), reason, hostExecuted: false };
  }

  const prior = fs.existsSync(latest) ? JSON.parse(fs.readFileSync(latest, "utf8")) : null;
  const saved = prior?.captureOptions || {};
  walk ||= saved.walk;
  sizes ||= saved.sizes;
  playground ||= saved.playground;
  chromium ||= saved.chromium;
  const requestedScopes = recheck ? recheckScopes(session.previewMeasured || []) : null;
  if (recheck && !requestedScopes.size) throw new Error("No measured findings are open. Use the full preview to verify the candidate.");

  if (draft) {
    setStep(out, "preview", "pending", "Final browser review follows check");
    setStep(out, "preview", "running", "Refreshing the plugin draft", { doing: "Rendering a live preview" });
  } else {
    setStep(out, "preview", "running", "Rendering the checked plugin in UXP Playground", { doing: "Capturing the browser panel" });
  }
  const folder = fs.mkdtempSync(path.join(out, "preview-"));
  const report = { checkedAt: draft ? null : check.endedAt, draft: Boolean(draft), recheck, captureOptions: { walk, sizes, playground, chromium }, screenshots: [], views: [], layout: [], errors: [], hostExecuted: false };
  // Clear the previous candidate before launching so a failed rerun cannot reuse it.
  if (!recheck) fs.rmSync(latest, { force: true });
  try {
    const project = session.addon.path;
    const checkout = findCheckout(project, playground);
    if (!checkout) throw new Error("No built UXP Playground checkout found. Pass --playground <checkout> after running npm install and npm run build there.");
    const file = manifest ? path.resolve(manifest) : pluginManifest(project);
    const config = JSON.parse(fs.readFileSync(file, "utf8"));
    const panels = config.entrypoints?.filter((entry) => entry?.type === "panel") || [];
    if (!panels.length) throw new Error("The manifest has no panel entrypoint to preview.");
    const app = Array.isArray(config.host) ? config.host[0] : config.host;
    if (!["PS", "ID", "premierepro", "ame", "aftereffects"].includes(app?.app)) {
      throw new Error("UXP Playground has no browser runtime for " + (app?.app || "the unspecified host") + ". Continue source and package review and record the affected panel coverage.");
    }
    report.host = app.app;
    report.manifest = file;
    report.panels = panels.map((panel) => panel.id);
    const files = collectFiles(path.dirname(file));
    report.fingerprint = fingerprint(files);
    await render({
      checkout: path.resolve(checkout), chromium: chromium || process.env.UXP_PLAYGROUND_CHROMIUM,
      panels, manifest: config, files, folder, walkFile: walk, report, draft, extraSizes: requestedSizes(sizes), recheckScopes: requestedScopes,
      activity: (doing, progress) => setStep(out, "preview", "running", undefined, { doing, progress, silent: true }),
      publish: !recheck && workbenchOpen(readMerged(out)) ? (html, size, revision) => {
        const current = readMerged(out);
        if (!workbenchOpen(current) || (!draft && current.steps.find((step) => step.id === "check")?.endedAt !== report.checkedAt)) {
          throw new Error("The session moved on during capture. Preview the current build.");
        }
        return publishLivePreview(out, html, size, revision);
      } : null
    });
  } catch (error) {
    report.errors.push(error.message);
  }
  const current = readMerged(out).steps.find((step) => step.id === "check");
  if (!draft && (current.status !== "done" || current.endedAt !== report.checkedAt)) throw new Error("The plugin check changed during capture. Run preview again for the latest build.");
  const diagnostics = previewDiagnostics(report);
  const measured = report.layout.length ? syncLayoutReview(out, report.layout) : session.previewMeasured || [];
  const openIssues = measured.filter((item) => item.status === "open" && item.severity !== "warning");
  const advisories = measured.filter((item) => item.status === "open" && item.severity === "warning").length;
  report.ok = report.screenshots.length > 0 && diagnostics.length === 0;
  const reportFile = path.join(folder, "report.json");
  fs.writeFileSync(reportFile, `${JSON.stringify(report, null, 2)}\n`);
  mutate(out, (session) => {
    session.previewDiagnostics = diagnostics.slice(0, 30).map(({ surface, message }) => ({ surface, message: message.slice(0, 700) }));
    if (!draft && !recheck) {
      session.previewCapture = report.ok ? { checkedAt: report.checkedAt, manifest: report.manifest } : null;
      session.previewAttempt = { checkedAt: report.checkedAt, ok: report.ok, report: reportFile };
    }
  });
  if (draft) {
    const status = report.livePreview ? `Draft ${report.livePreview.revision} published` : report.ok ? "Draft rendered" : "Draft preview needs attention";
    setStep(out, "preview", "running", status, { doing: report.ok ? "Continuing implementation" : "Reviewing draft diagnostics", progress: null });
  } else {
    if (!recheck) fs.copyFileSync(reportFile, latest);
    const detail = openIssues.length ? `${openIssues.length} measured UI issue${openIssues.length === 1 ? "" : "s"} to fix`
      : report.ok ? "Screenshots ready for visual review" : "Browser preview needs attention";
    setStep(out, "preview", "running", detail, { doing: openIssues.length ? detail : report.ok ? "Reviewing the panel" : "Reviewing browser diagnostics", progress: null });
  }
  return {
    ok: report.ok && !openIssues.length, draft: report.draft, livePreview: report.livePreview, report: reportFile,
    screenshots: report.screenshots, errors: report.errors, diagnostics: diagnostics.slice(0, 10), hostExecuted: false,
    measuredIssues: openIssues.length, measuredAdvisories: advisories,
    next: recheck
      ? "Inspect the targeted retest. After the fix batch, run the full preview on the checked candidate before signoff."
      : draft
      ? "Inspect the draft and diagnostics, read queued feedback with session comments, and continue implementation. Publish another draft at the next visible milestone."
      : report.ok && openIssues.length
        ? "Run session findings. Record the walkthrough with preview --reviewed if issues are open, then batch authorized fixes and replay affected states."
        : report.ok
      ? "Open every screenshot, read the report, and follow the Browser preview instructions in SKILL.md before recording approval."
      : "Read the browser report. Fix plugin issues, rerun check, and recapture. If a Playground-only limitation prevents review, record it with preview --skip --reason."
  };
}
