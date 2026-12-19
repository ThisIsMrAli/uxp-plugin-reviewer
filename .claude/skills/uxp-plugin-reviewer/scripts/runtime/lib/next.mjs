import { modeAsk } from "./ask.mjs";
import { listingChoice, listingDecision, openFindings } from "./review-decisions.mjs";
import { readMerged, readReport } from "./session.mjs";
import { dashboardBin, reviewBin, sessionBin } from "./paths.mjs";

const quote = (value) => "'" + String(value).replaceAll("'", "'\\''") + "'";
const active = (step) => step && ["pending", "running", "waiting"].includes(step.status);

export function nextAction(out, { dashboardUp = false } = {}) {
  const session = readMerged(out);
  if (!session) return { action: "start", say: "Start a review of a plugin folder or CCX." };
  const step = (id) => session.steps.find((item) => item.id === id);
  const answer = (id) => session.asks.find((ask) => ask.id === id && ask.status === "answered");
  const report = readReport(out);
  const candidate = report?.releaseManifest || report?.manifest;
  const askStep = (id) => session.askSteps[id];
  const sessionCmd = sessionBin();
  const dashCmd = dashboardBin();
  const outArg = `--out ${quote(out)}`;
  const run = (command) => `${reviewBin()} ${command} ${outArg}`;
  const wait = (ask) => `${sessionCmd} wait --id ${quote(ask.id)} ${outArg} --timeout 25`;
  const result = (action, say, command, extra = {}) => ({ action, say, ...(command ? { command } : {}), ...extra });
  const question = (id, say, replace = false) => result("ask", say,
    `${sessionCmd} ask --id ${quote(id)}${replace ? " --replace" : ""} ${outArg}`, { ask: id });
  const settle = (id, status, detail) => result("settle-step", detail,
    `${sessionCmd} step --id ${id} --status ${status} --detail ${quote(detail)} ${outArg}`, { step: id });
  if (step("done")?.status === "done") {
    return result("finished", session.releaseBlockers?.length ? "The report is saved. Submission remains blocked. Stop the dashboard if it is still running." : "The report is final. Stop the dashboard if it is still running.", `${dashCmd} stop ${outArg}`);
  }
  if (!session.mode) {
    return result("ask-mode", "Use the user's stated preference or ask how they want to follow the review.",
      `${sessionCmd} mode --set <dashboard|chat> ${outArg}`, { question: modeAsk() });
  }
  if (session.asks.some((ask) => ask.status === "answered" && ask.options.find((option) => option.id === ask.answer)?.ends)) {
    return result("stop", "Save the partial review and end the session.", run("session done --stopped --summary 'Stopped by request'"));
  }
  if (session.mode === "dashboard" && !dashboardUp) {
    return result("start-dashboard", "Start the loopback dashboard. If the local sandbox blocks it, retry with approved local execution. Keep the dashboard mode unless the developer chooses chat.", `${dashCmd} start ${outArg}`);
  }

  const pending = session.asks.find((ask) => ask.status === "pending");
  if (pending) {
    return session.mode === "dashboard"
      ? result("wait", "Wait for the dashboard answer in short calls. Continue after the recorded choice.", wait(pending), { ask: pending.id })
      : result("ask-in-chat", "Ask this question in chat and record the answer. Take any independent review steps first.",
        `${sessionCmd} ask --id ${quote(pending.id)} ${outArg}`, { ask: pending.id });
  }
  const unread = session.asks.find((ask) => ask.status === "answered" && ask.via === "dashboard"
    && (!ask.deliveredAt || step(askStep(ask.id))?.status === "waiting"));
  if (unread) return result("read-answer", "Read the recorded choice before applying it.", wait(unread), { ask: unread.id });

  if (session.previewComments.some((comment) => !comment.reply)) {
    return result("review-preview-comments", "Review and reply to the queued preview comments.", `${sessionCmd} comments ${outArg}`);
  }
  const current = session.steps.find((item) => item.id !== "done" && active(item));
  if (current?.id === "docs" && current.status === "running" && (session.docs?.needsRefresh || session.docs?.ok === false)) {
    return result("recover-docs", "The download could not verify current guidance. Look up the essential Adobe pages with approved network access or the web tool and record their status. Keep saved pages available for reference. If recovery fails, record the specific limitation and continue.");
  }
  if (current?.id === "preview" && candidate && !candidate.entrypoints?.some((item) => item?.type === "panel")) {
    return result("skip-preview", "The manifest has no panel. Record that scope and continue.", run("preview --skip --reason 'The manifest has no panel entrypoint'"));
  }
  if (current?.id === "preview" && session.previewAttempt && session.previewAttempt.checkedAt === step("check")?.endedAt) {
    if (!session.previewAttempt.ok) {
      return result("recover-preview", "Diagnose the reported browser or plugin failure. Retry after a concrete correction, or record which surfaces remain unverified with preview --skip.",
        undefined, { evidence: session.previewAttempt.report });
    }
    return result("record-preview", "Inspect the latest capture and diagnostics, record coverage, then run preview --reviewed or --approve. Batch any authorized edits in the fix step.",
      undefined, { evidence: session.previewAttempt.report });
  }
  if (current?.id === "fix") {
    const scope = session.reviewScope || "review";
    const choice = answer("fixes");
    const findings = openFindings(session, report);
    const hasFindings = findings.static || findings.measured.length || findings.notes.length || findings.advisories.length || report?.findings?.length;
    if (!hasFindings && current.status === "running") return result("verify-fixes", "Record the rebuilt candidate and retest evidence to close the fix step.", undefined, { step: "fix" });
    if (!hasFindings) return settle("fix", "skipped", "No fixes are needed in the reviewed scope.");
    if (scope === "review" && (session.scopeExplicit || session.unattended || choice?.answer === "skip")) {
      return settle("fix", "skipped", "Review-only scope. Unresolved findings remain open.");
    }
    if (!choice && findings.measured.length && !session.scopeExplicit && !session.unattended) {
      return result("fix", "Fix the measured panel defects first. Mark fix running, patch the source, run check --rebuild, replay the affected states, then repeat the full walk.", undefined,
        { step: "fix", choice: "measured", findings });
    }
    if (scope !== "fix" && !choice) return question("fixes", "Ask how the developer wants to handle the reported findings.");
    return result("fix", "Mark fix running, reproduce and patch the authorized source defects, run check --rebuild to test, build, package and scan, replay measured defects with preview --recheck, then run the full walk. Keep remaining issues open.", undefined,
      { step: "fix", scope, choice: choice?.answer || "all", findings });
  }
  if (["design", "polish"].includes(current?.id)) {
    const choice = answer(current.id);
    if (session.unattended || (session.scopeExplicit && session.reviewScope === "review") || choice?.answer === "skip") {
      return settle(current.id, "skipped", "Optional changes are outside the selected review scope.");
    }
    if (!choice) return question(current.id, `Ask whether to include the optional ${current.label.toLowerCase()} pass.`);
    return result(current.id, "Apply the recorded scope. Repeat the source check and full browser walk after any edits.", undefined, { choice: choice.answer });
  }
  if (current?.id === "listing") {
    if (report?.channel && report.channel !== "marketplace") return settle("listing", "skipped", "Marketplace listing is outside this distribution channel.");
    const choice = listingChoice(session);
    if (!choice) return question("listing", "Ask what Marketplace materials to prepare.");
    if (choice === "skip") return settle("listing", "skipped", "Listing materials remain outstanding.");
    const text = ["both", "text"].includes(choice);
    const shots = ["both", "shots"].includes(choice) && !session.listing?.shotsUnavailable;
    const textAnswer = answer("listing-review");
    const shotAnswer = answer("shots-review");
    if (text && (!session.listing?.textAt || listingDecision(session, "listing-review", session.listing.textAt) === "redo")) {
      return result("draft-listing", "Prepare or revise the evidence-grounded draft. Fill only known fields, validate it, and show it for approval.", run("listing --prepare"));
    }
    if (text && !session.unattended && !["keep", "skip"].includes(listingDecision(session, "listing-review", session.listing.textAt))) {
      return question("listing-review", "Show the prepared listing copy before proceeding.", Boolean(textAnswer));
    }
    if (shots && step("preview")?.status === "skipped" && !session.listing?.renderedAt) {
      return result("record-shot-limitation", "The review has no verified panel captures. Record the screenshot limitation and finish the available listing work.",
        run("listing --skip --reason 'No verified screenshots from the release candidate'"));
    }
    if (shots && (!session.listing?.renderedAt || listingDecision(session, "shots-review", session.listing.renderedAt) === "redo")) {
      return result("make-shots", "Render the verified panel captures with the Express listing template.", run("listing --render"));
    }
    if (shots && !session.unattended && !["keep", "skip"].includes(listingDecision(session, "shots-review", session.listing.renderedAt))) {
      return question("shots-review", "Show the rendered Marketplace screenshots for approval.", Boolean(shotAnswer));
    }
    return result("settle-listing", "Record the listing decisions and preserve publisher-only items in the handoff.", run("listing --complete"));
  }
  if (current) {
    return result(current.id, current.say, current.command ? `${current.command.replace(/^node scripts\/(?:review|skill)\.mjs/, () => reviewBin())} ${outArg}` : undefined, { step: current.id });
  }
  const previewRequired = Boolean((report?.manifestPath || report?.ccx?.sha256) && candidate?.entrypoints?.some((item) => item?.type === "panel"));
  if (!session.unattended && (step("docs")?.status === "skipped" || (previewRequired && step("preview")?.status === "skipped"))) {
    return result("review-blocked", "The documentation or panel check still needs recovery. Use the saved evidence and continue the same review. Preserve it as partial while blocked.");
  }
  return result("finish", "Write the final findings, test coverage, and remaining release checks.", run("session done --summary '<review outcome>'"));
}

export function reminder(out, options) {
  return nextAction(out, options).say;
}
