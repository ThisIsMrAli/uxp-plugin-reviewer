#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import extension from "../extension.mjs";
import { runListing } from "./lib/listing-workflow.mjs";
import { releaseBlockers } from "./runtime/lib/review-decisions.mjs";
import { auditProject, testFiles } from "./lib/audit.mjs";
import { runPackage, readScripts } from "./lib/package-project.mjs";
import { hostKey } from "./lib/library.mjs";
import { starterBaseline } from "./lib/starter-baseline.mjs";
import { typecheck } from "./lib/typecheck.mjs";
import { findDocs, refreshDocs } from "./lib/docs.mjs";
import { renderListingShot } from "./lib/listing.mjs";
import { findCheckout, runPreview } from "./lib/preview.mjs";
import { readCcx, readJson, scanPlugin, urls } from "./lib/scan.mjs";
import { startSkill } from "./runtime/start.mjs";
import { sessionCommand } from "./runtime/session.mjs";
import { createReviewFolder, resolveOut, reviewBin } from "./runtime/lib/paths.mjs";
import { nextAction } from "./runtime/lib/next.mjs";
import {
  addShot, dashboardUp, files, emptySession, finish, mutate, readMerged, readReport, recordDocs, setMode, setStep
} from "./runtime/lib/session.mjs";

const [operation, ...args] = process.argv.slice(2);
const command = operation === "check" ? "scan" : operation;
const extensionPath = fileURLToPath(new URL("../extension.mjs", import.meta.url));
process.env.SKILL_HOME_NAME = extension.homeDirName;
process.env.SKILL_SESSION_BIN = `${reviewBin()} session`;
process.env.SKILL_DASHBOARD_BIN = `${reviewBin()} dashboard`;

const stringOptions = ["out", "project", "manifest", "ccx", "channel", "expected-id", "mode", "record",
  "playground", "chromium", "walk", "sizes", "reason", "json", "label", "file", "kind", "summary", "changed", "host", "budget", "query", "scope", "listing", "baseline"];
const booleanOptions = ["approve", "reviewed", "skip", "draft", "stopped", "unattended", "yes", "recheck", "prepare", "render", "complete", "rebuild"];
const options = Object.fromEntries([
  ...stringOptions.map((name) => [name, { type: "string" }]),
  ...booleanOptions.map((name) => [name, { type: "boolean" }])
]);

try {
  if (command === "dashboard") {
    process.argv.splice(1, 2, fileURLToPath(new URL("./runtime/dashboard.mjs", import.meta.url)));
    await import("./runtime/dashboard.mjs");
  } else if (command === "help" || !command) {
    console.log("Usage: node scripts/skill.mjs start|docs|sources|find|check|scan|preview|session|dashboard|listing|listing-shot|shot|finish");
  } else {
    const outPos = args.indexOf("--out");
    const legacyFinish = command === "session" && args[0] === "done";
    const parsed = command === "session" && !legacyFinish ? { values: { out: outPos >= 0 ? args[outPos + 1] : undefined } }
      : parseArgs({ args: legacyFinish ? args.slice(1) : args, options, allowPositionals: command === "find" });
    const flags = parsed.values;
    if (command === "find" && !flags.query) flags.query = parsed.positionals.join(" ");
    const out = command === "start" ? undefined : resolveOut(flags.out);
    if (command === "session" && args[0] === "step" && args[args.indexOf("--id") + 1] === "done") throw new Error("Use session done to close the review.");
    if (out) upgradeReview(out);
    const result = command === "session" && !legacyFinish
      ? await sessionCommand(args, out)
      : await review(legacyFinish ? "finish" : command, flags, out);
    const folder = out || result.out;
    const next = nextAction(folder, { dashboardUp: dashboardUp(folder) });
    console.log(JSON.stringify({ ...result, next: result.next || next.say, ...(next.command ? { command: next.command } : {}) }, null, 2));
  }
} catch (error) {
  console.error(JSON.stringify({ ok: false, error: error.message }));
  process.exitCode = 1;
}

async function review(action, flags, out) {
  if (action === "start") return start(flags);
  if (!readMerged(out)) throw new Error(`No reviewer session in ${out}.`);
  const configPath = path.join(out, "review.json");
  const config = readJson(configPath);
  if (action === "docs") {
    if (flags.skip) {
      if (!flags.reason?.trim()) throw new Error("Pass --reason with the source or network limitation.");
      setStep(out, "docs", "skipped", flags.reason);
      writeReport(out);
      return { ok: true, skipped: true };
    }
    const result = await refreshDocs(out, config, readReport(out)?.manifest, flags);
    writeReport(out);
    return { ok: result.available, ...result };
  }
  if (action === "find") return { ok: true, results: findDocs(out, flags.query, flags.host) };
  if (action === "sources") {
    const result = sources(out, flags, config);
    if (flags.record) writeReport(out);
    return result;
  }
  if (action === "scan") {
    if (flags.rebuild) {
      if (!config.project) throw new Error("Source rebuilding requires a project.");
      const state = readMerged(out);
      const allowed = state.reviewScope === "fix" || state.asks.some((ask) => ask.status === "answered"
        && ((ask.id === "fixes" && ["all", "errors"].includes(ask.answer))
          || (["design", "polish"].includes(ask.id) && ask.answer === "apply")));
      const automaticFix = !state.scopeExplicit && !state.unattended
        && state.steps.some((step) => step.id === "fix" && step.status === "running")
        && state.previewMeasured?.some((item) => item.status === "open" && item.severity !== "warning");
      if (!allowed && !automaticFix) throw new Error("Rebuilding writes to the plugin. Use the recorded fix scope.");
      const scripts = readScripts(config.project);
      if (!scripts?.build) throw new Error("Run the project's documented custom build and packaging commands, then run check.");
      const names = ["test", "build", "ccx"].filter((name) => scripts[name]);
      if (scripts.test && /^echo .*no test specified/i.test(scripts.test)) names.shift();
      setStep(out, "check", "running", "Running project tests, build and packaging", { doing: names.join(", ") });
      const tempDir = fs.mkdtempSync(path.join(out, "build-"));
      const result = runPackage(config.project, { only: names, tempDir });
      writeJson(path.join(out, "build-check.json"), result);
      if (result.status === "failed" || result.status === "unavailable") {
        return { ok: false, build: result, next: "Diagnose the failed project command, then retry the build and source check." };
      }
      if (!flags.ccx && names.includes("ccx")) {
        const packages = result.artifacts.filter((item) => /\.ccx$/i.test(item.file))
          .map((item) => path.resolve(config.project, item.file));
        if (packages.length === 1) config.ccx = packages[0];
        else if (!packages.includes(config.ccx)) throw new Error("Select the generated release package with check --ccx.");
      }
    }
    if (flags.ccx) config.ccx = inputFile(flags.ccx);
    if (flags.manifest) config.manifest = inputFile(flags.manifest);
    if (!config.ccx && config.project) {
      const candidates = findCandidates(config.project);
      if (candidates.length > 1) throw new Error(`Several CCX candidates were found. Select the release package with scan --ccx: ${candidates.join(", ")}`);
      config.ccx = candidates[0] || null;
    }
    const prior = readReport(out);
    setStep(out, "check", "running", "Checking manifest and package inventory");
    const scan = scanPlugin(config);
    if (operation === "check" && config.project && scan.manifestPath && scan.manifest) {
      setStep(out, "check", "running", "Checking source against Adobe docs and the project compiler", { doing: "UXP Assistant preflight" });
      const app = Array.isArray(scan.manifest.host) ? scan.manifest.host[0]?.app : scan.manifest.host?.app;
      const libDir = path.join(out, "docs", hostKey(app) || "shared");
      if (flags.baseline) config.baseline = inputFile(flags.baseline);
      const baseline = starterBaseline(config.project, config.baseline);
      const audit = auditProject({ project: config.project, plan: { host: hostKey(app), permissions: [] },
        libDir, starterChecks: false, baseline: baseline?.files });
      const types = typecheck(config.project, [...audit.scanned, ...testFiles(config.project)], {
        runImpl: (command, args, options) => spawnSync(command,
          [...args, "--incremental", "--tsBuildInfoFile", path.join(out, "check.tsbuildinfo")], options)
      });
      const cited = new Set(audit.findings.filter((item) => item.id === "api-unknown").map((item) => `${item.file}:${item.line}`));
      for (const item of audit.findings) {
        scan.findings.push({
          id: item.id, severity: item.severity === "warn" || item.id === "permission-missing" ? "warning" : item.severity,
          file: item.file, line: item.line,
          message: item.id === "permission-missing"
            ? item.text.replace(/The host will refuse it\.$/, "Confirm this source path is shipped and reachable before changing permissions.")
            : item.text,
          suggestion: item.id === "permission-missing"
            ? "Trace callers in the shipped bundle. Add only the permission required by a real feature." : item.fix,
          source: { kind: "source-analysis", ...(item.id.startsWith("permission-") ? { url: urls.manifest } : item.id === "host-button" ? { url: urls.button } : {}) }
        });
      }
      for (const item of types.findings.filter((entry) => !cited.has(entry.file + ":" + entry.line))) {
        scan.findings.push({ id: item.id, severity: "warning", file: item.file, line: item.line, message: item.text,
          suggestion: item.fix, source: { kind: "compiler" } });
      }
      scan.checks = { sourceFiles: audit.scanned.length, starterBaseline: baseline?.file || null,
        hostTypesRead: audit.typesRead, projectTypes: types.ran ? types.total ? "findings" : "checked" : "unavailable",
        compilerDiagnostics: types.compilerDiagnostics, authoredDiagnostics: types.total };

    }
    const report = {
      ...prior, ...scan, channel: config.channel, expectedId: config.expectedId, projectPath: config.project,
      coverageLimits: scan.skipped, docs: readMerged(out).docs || null,
      fetchedAt: readMerged(out).addon.fetchedAt || "", scannedAt: new Date().toISOString(),
      addon: typeof scan.manifest?.name === "string" ? scan.manifest.name : prior.addon,
      views: (Array.isArray(scan.manifest?.entrypoints) ? scan.manifest.entrypoints : []).filter((entry) => entry?.id)
        .map((entry) => ({ kind: entry.type, name: entry.id, file: scan.manifestPath ? path.basename(scan.manifestPath) : path.basename(config.ccx || "manifest.json") }))
    };
    writeJson(configPath, config);
    writeJson(files.report(out), report);
    const detail = `${scan.findings.length} findings. ${scan.ccx?.sha256 ? "Release CCX inventoried." : "Release package evidence incomplete."}`;
    mutate(out, (state) => { state.addon.name = report.addon;
      if (!prior.scannedAt) state.baseline = scan.findings.map((finding) => ({
        key: `${finding.id}|${finding.file}|${finding.message}`, id: finding.id, file: finding.file, message: finding.message,
        severity: finding.source?.kind === "review-pattern" ? "pattern" : finding.severity
      }));
    });
    setStep(out, "check", "done", detail);
    const recorded = readMerged(out).steps;
    if (recorded.some((step) => step.id === "preview" && ["done", "skipped"].includes(step.status))) {
      setStep(out, "preview", "pending", "Verify coverage on the latest scan.");
    }
    if (prior.scannedAt && readMerged(out).listing) {
      mutate(out, (state) => {
        state.listing.renderedAt = null;
        state.listing.shotsUnavailable = null;
        if (prior.ccx?.sha256 !== scan.ccx?.sha256 || prior.manifest?.version !== scan.manifest?.version) state.listing.textAt = null;
        state.listing.assetSources = [];
        state.shots = state.shots.map((shot) => shot.kind === "listing" ? { ...shot, kind: "listing-history" } : shot);
      });
      if (recorded.some((step) => step.id === "listing" && step.status === "done")) {
        setStep(out, "listing", "pending", "Candidate was checked again. Verify current listing evidence.");
      }
    }
    writeReport(out);
    return { ok: true, findings: scan.findings, manifest: scan.manifestPath, ccx: scan.ccx, report: path.join(out, "report.md") };
  }
  if (action === "preview") {
    const report = readReport(out);
    if (!flags.skip && !flags.draft) await verifyReleaseFile(report);
    const selected = flags.skip || flags.approve || flags.reviewed || flags.draft
      ? report.manifestPath : candidateManifest(out, report);
    if (!flags.skip && !flags.reviewed && !flags.approve && !selected) throw new Error("A checked build or release CCX is required for a browser preview.");
    if (flags.skip && readMerged(out).steps.find((step) => step.id === "check")?.status !== "done") throw new Error("Run check before recording the preview limitation.");
    const result = await runPreview(out, { ...flags, manifest: selected });
    if (result.report) {
      const capture = readJson(result.report);
      for (const view of capture.layout) {
        addShot(out, { file: view.cleanCapture, label: view.screen, kind: "panel", auto: true, theme: view.screen.split(" · ").at(-1) });
      }
    }
    writeReport(out);
    return result;
  }
  if (action === "listing-shot") {
    if (config.channel !== "marketplace") throw new Error("Marketplace screenshot formatting applies to Marketplace reviews.");
    const checkout = findCheckout(config.project || process.cwd(), flags.playground);
    if (!checkout) throw new Error("Pass --playground pointing to a built UXP Playground checkout.");
    const screenshot = await renderListingShot({
      input: inputFile(flags.file), caption: flags.label, checkout, chromium: flags.chromium, out
    });
    return { ok: true, screenshot };
  }
  if (action === "listing") {
    if (!flags.skip) await verifyReleaseFile(readReport(out));
    const result = await runListing(out, config, flags);
    if (!flags.prepare) writeReport(out);
    return result;
  }
  if (action === "shot") {
    if (!["panel", "note", "listing", "review"].includes(flags.kind || "panel")) throw new Error("Choose a shot kind: panel, note, listing, or review.");
    return { ok: true, shot: addShot(out, { file: inputFile(flags.file), label: flags.label, kind: flags.kind }).shot };
  }
  if (action === "finish") {
    const snapshot = readMerged(out);
    const active = snapshot.steps.filter((step) => step.id !== "done" && !["done", "skipped"].includes(step.status));
    if (active.length && !flags.stopped) throw new Error(`Resolve these steps first: ${active.map((step) => step.id).join(", ")}.`);
    if (!flags.summary?.trim()) throw new Error("Pass a concise --summary with the outcome and unresolved risks.");
    if (!flags.stopped && snapshot.steps.some((step) => step.id === "docs" && step.status === "done") && !snapshot.docs) {
      throw new Error("Record the Adobe sources used with sources --record, or document the access limitation with docs --skip.");
    }
    if (!flags.stopped && snapshot.asks.some((ask) => ask.status === "pending")) throw new Error("A dashboard or chat question is still pending.");
    const report = readReport(out);
    const previewRequired = Boolean((report?.manifestPath || report?.ccx?.sha256) && (report.releaseManifest || report.manifest)?.entrypoints?.some((item) => item?.type === "panel"));
    const limitations = snapshot.steps.filter((step) => step.status === "skipped"
      && (step.id === "docs" || (step.id === "preview" && previewRequired))).map((step) => step.id);
    if (limitations.length && !flags.stopped && !snapshot.unattended) {
      throw new Error(`Review still incomplete: ${limitations.join(", ")}. Recover these checks or leave the session open with its partial report.`);
    }
    const partial = Boolean(flags.stopped || limitations.length);
    if (!flags.stopped) await verifyReleaseFile(report);
    const blockers = releaseBlockers(snapshot, report);
    mutate(out, (state) => { state.releaseBlockers = blockers; state.partial = partial; });
    finish(out, flags.summary, { stopped: partial });
    writeReport(out, { stopped: partial });
    return { ok: true, partial, blockers, report: path.join(out, "report.md") };
  }
  throw new Error(`Unknown review command ${action}. Run help.`);
}

async function start(flags) {
  if (!flags.project && !flags.ccx && !flags.manifest) throw new Error("Pass --project, --manifest, or --ccx.");
  const manifest = flags.manifest ? inputFile(flags.manifest) : null;
  const project = flags.project ? fs.realpathSync(flags.project) : manifest ? path.dirname(manifest) : null;
  if (project && !fs.statSync(project).isDirectory()) throw new Error("--project must point to a single plugin directory.");
  const packageCandidates = project && !flags.ccx ? findCandidates(project) : [];
  const ccx = flags.ccx ? inputFile(flags.ccx) : packageCandidates.length === 1 ? packageCandidates[0] : null;
  const channel = flags.channel || "marketplace";
  if (!["marketplace", "direct", "enterprise"].includes(channel)) throw new Error("Choose marketplace, direct, or enterprise.");
  const scope = flags.scope || "review";
  if (!["review", "fix"].includes(scope)) throw new Error("Choose review or fix for --scope.");
  if (flags.listing && !["both", "text", "shots", "skip"].includes(flags.listing)) throw new Error("Choose both, text, shots, or skip for --listing.");
  const unattended = Boolean(flags.yes || flags.unattended);
  const mode = unattended ? "chat" : flags.mode;
  if (mode && !["dashboard", "chat"].includes(mode)) throw new Error("Choose dashboard or chat.");
  const label = path.basename(project || ccx);
  const out = flags.out ? path.resolve(flags.out) : createReviewFolder(label);
  if (project && (out === project || out.startsWith(project + path.sep))) throw new Error("Create the review session outside the plugin project.");
  if (flags.out) fs.mkdirSync(out, { recursive: true, mode: 0o700 });
  if (fs.readdirSync(out).length) throw new Error("Use an empty session folder or resume the existing review with session next.");
  const actualOut = fs.realpathSync(out);
  if (project && (actualOut === project || actualOut.startsWith(project + path.sep))) throw new Error("Create the review session outside the plugin project.");
  fs.writeFileSync(path.join(out, "review.json"), JSON.stringify({ project, manifest, ccx, channel, scope, unattended, expectedId: flags["expected-id"] }, null, 2), { flag: "wx", mode: 0o600 });
  await startSkill({ extensionPath, out, input: project || ccx, kind: "existing", extra: { name: label } });
  if (mode) setMode(out, mode);
  mutate(out, (state) => { state.reviewScope = scope; state.scopeExplicit = Boolean(flags.scope); state.unattended = unattended; state.listingChoice = flags.listing || null; });
  return { ok: true, out, channel, scope, mode: mode || null, ccx, ...(packageCandidates.length > 1 ? { packageCandidates } : {}) };
}

async function verifyReleaseFile(report) {
  const ccx = report?.ccx;
  if (!ccx?.sha256) return;
  const hash = createHash("sha256");
  try {
    for await (const chunk of fs.createReadStream(ccx.path)) hash.update(chunk);
  } catch {
    throw new Error("The checked release CCX is unavailable. Run check on the current candidate before continuing.");
  }
  if (hash.digest("hex") !== ccx.sha256) {
    throw new Error("The release CCX changed since the last check. Run check again before continuing.");
  }
}

function candidateManifest(out, report) {
  if (!report.ccx?.sha256) return report.manifestPath;
  const target = path.join(out, "candidate-" + report.ccx.sha256);
  const snapshot = path.join(target, "manifest.json");
  if (!fs.existsSync(snapshot)) {
    const stage = fs.mkdtempSync(path.join(out, "candidate-"));
    try {
      const result = readCcx(report.ccx.path, stage, report.ccx.sha256);
      if (result.error) throw new Error(result.error);
      fs.renameSync(stage, target);
    } finally {
      fs.rmSync(stage, { recursive: true, force: true });
    }
  }
  return snapshot;
}

function findCandidates(project) {
  return ["", "ccx", "dist", "dist-ccx", "release"].flatMap((folder) => {
    const dir = path.resolve(project, folder);
    if (!fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return [];
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter((item) => item.isFile() && /\.ccx$/i.test(item.name))
      .map((item) => path.join(dir, item.name));
  }).sort();
}

function inputFile(file) {
  if (!file) throw new Error("Pass the input file path.");
  const full = fs.realpathSync(file);
  if (!fs.statSync(full).isFile()) throw new Error(`Expected a file: ${full}`);
  return full;
}

function writeJson(file, value) {
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(temp, file);
}

function sources(out, flags, config) {
  if (!flags.record) return { ok: true, urls };
  const list = readJson(inputFile(flags.record));
  if (!Array.isArray(list) || !list.length || list.some((page) => !page || typeof page.id !== "string"
    || !/^https:\/\/developer\.adobe\.com\//.test(page.url) || !["fresh", "stale", "failed"].includes(page.freshness))) {
    throw new Error("Record an array of Adobe pages with id, url, and freshness (fresh, stale, or failed).");
  }
  const previous = readMerged(out).docs;
  const pages = new Map((previous?.pages || []).map((page) => [page.url, page]));
  const status = new Map(["fresh", "stale", "failed"].flatMap((key) =>
    (previous?.[key] || []).map((id) => [id, key])));
  for (const page of list) {
    const id = pages.get(page.url)?.id || page.id;
    pages.set(page.url, { ...page, id });
    status.set(id, page.freshness);
  }
  const byStatus = (value) => [...status].filter(([, freshness]) => freshness === value).map(([id]) => id);
  const fresh = byStatus("fresh");
  const essential = [urls.review, urls.listing, urls.submissionReview];
  const needsRefresh = Boolean(previous?.needsRefresh && config.channel === "marketplace"
    && essential.some((url) => pages.get(url)?.freshness !== "fresh"));
  recordDocs(out, { ok: Boolean(fresh.length), needsRefresh, fresh, stale: byStatus("stale"), failed: byStatus("failed"),
    retrievedAt: new Date().toISOString(), pages: [...pages.values()] });
  if (!fresh.length) setStep(out, "docs", "skipped", "Current Adobe guidance could not be verified.");
  else if (needsRefresh) setStep(out, "docs", "running", "Fresh Adobe review guidance is incomplete. Recover the remaining essential pages.");
  return { ok: Boolean(fresh.length), pages: pages.size };
}

function upgradeReview(out) {
  const old = readMerged(out);
  if (!old?.steps.some((step) => step.id === "try")) return;
  const current = emptySession(extension.steps).steps;
  mutate(out, (state) => {
    const finished = state.steps.some((step) => step.id === "done" && step.status === "done");
    state.steps = current.map((step) => state.steps.find((past) => past.id === step.id)
      || { ...step, status: "skipped", detail: "Optional step added after this review started." });
    state.askSteps = extension.askSteps;
    state.asks = state.asks.filter((ask) => ask.id !== "feedback");
    if (finished) state.releaseBlockers = releaseBlockers(state, readReport(out));
  });
}

function writeReport(out, { stopped = false } = {}) {
  const report = readReport(out);
  const session = readMerged(out);
  const currentKeys = new Set((report.findings || []).map((item) => `${item.id}|${item.file}|${item.message}`));
  const resolved = session.baseline.filter((item) => item.message && !currentKeys.has(item.key));
  const list = (items, empty) => items.length ? items.map((item) => `- ${item}`) : [`- ${empty}`];
  const lines = [
    `# ${report.addon}`, "", `Distribution channel: ${report.channel || "Pending"}`,
    ...(stopped ? ["", "Partial review. Unverified checks are listed below."] : []),
    ...(session.summary ? ["", session.summary] : []),
    ...(releaseBlockers(session, report).length ? ["", "## Submission blockers", "", ...list(releaseBlockers(session, report), "")] : []),
    "", "## Candidate", "",
    `- Selected manifest: ${report.manifestPath || "Unavailable"}`,
    `- Release CCX: ${report.ccx?.path || "Unavailable"}`,
    `- CCX SHA-256: ${report.ccx?.sha256 || "Unavailable"}`,
    "", "## Adobe sources consulted", "",
    ...(session.addon.fetchedAt ? [`Review recorded ${session.addon.fetchedAt}.`, ""] : []),
    ...list((session.docs?.pages || []).map((page) => `[${page.id}](${page.url}) — ${page.freshness}`), "No source verification recorded."),
    "", "## Static findings", "",
    ...(report.checks?.starterBaseline ? ["- Compared plugin changes against the original [UXP Assistant starter snapshot](" + report.checks.starterBaseline + ")."] : []),
    ...(report.checks?.compilerDiagnostics !== undefined ? ["- TypeScript reported " + report.checks.compilerDiagnostics
      + " project diagnostics, " + report.checks.authoredDiagnostics + " in reviewed source or test files. Compiler diagnostics describe the workspace."] : []),
    ...list((report.findings || []).map((item) => `**${item.severity}** · ${item.file}${item.line ? `:${item.line}` : ""} · ${item.message}${item.source?.url ? " [Adobe guidance](" + item.source.url + ")" : item.source?.kind === "compiler" ? " (TypeScript)" : ""}`), "No findings in the executed static checks."),
    ...(fs.existsSync(path.join(out, "build-check.json")) ? ["", "- [Project test, build and package command evidence](build-check.json)"] : []),
    ...(resolved.length ? ["", "## No longer detected on rescan", "", ...resolved.map((item) => `- ${item.file} · ${item.message}`)] : []),
    "", "## Reviewer findings and feedback", "",
    ...list(session.notes.map((item) => `**${item.status}** · ${item.id} · ${item.screen || "Review"} · ${item.text}${item.shot ? ` [Evidence](${item.shot})` : ""}`), "No manual notes recorded."),
    "", "## Panel defects and advisories", "",
    ...list((session.previewMeasured || []).map((item) => `**${item.status}** · ${item.id} · ${item.severity || "error"} · ${item.code} · ${item.selector}${item.reason ? ` · ${item.reason}` : ""} · ${item.occurrences.map((hit) => `[${hit.screen}](${hit.shot})`).join(", ")}${item.verification ? ` · [Retest](${item.verification.shot})` : ""}`), "No measured panel findings recorded."),
    "", "## Coverage", "",
    ...list(session.steps.filter((step) => step.id !== "prepare").map((step) => `**${step.label}** · ${step.status}${step.detail ? ` · ${step.detail}` : ""}`), "No steps recorded."),
    ...list((session.previewCoverage || []).map((item) => `**${item.status}** · ${item.label} · ${item.evidence || "Evidence pending"}`), "No individual browser surfaces verified."),
    ...list(report.coverageLimits || [], "See the coverage and findings above for remaining checks."),
    ...(session.listing ? ["", "## Listing materials", "",
      ...(session.listing.draftPath && !session.listing.copyDiscarded ? ["- [Listing fields](listing/listing.json)"] : []),
      ...(!session.listing.shotsDiscarded ? session.shots.filter((shot) => shot.kind === "listing").map((shot) => `- [${shot.label}](${shot.file})`) : []),
      ...(session.listing.issues || []).map((issue) => `- ${issue}`)] : []),
    "", "The report records preflight evidence. Adobe determines Marketplace approval.", ""
  ];
  fs.writeFileSync(path.join(out, "report.md"), lines.join("\n"), { mode: 0o600 });
}
