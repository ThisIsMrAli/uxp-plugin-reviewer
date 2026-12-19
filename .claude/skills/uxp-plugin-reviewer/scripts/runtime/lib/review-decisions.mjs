// Express Add-on Review's decisions, with UXP release evidence and scope.
export function openFindings(session, report) {
  return {
    static: (report?.findings || []).filter((item) => item.severity === "error").length,
    staticWarnings: (report?.findings || []).filter((item) => item.severity !== "error").length,
    measured: (session.previewMeasured || []).filter((item) => item.status === "open" && item.severity !== "warning").map((item) => item.id),
    advisories: (session.previewMeasured || []).filter((item) => item.status === "open" && item.severity === "warning").map((item) => item.id),
    notes: session.notes.filter((item) => item.status === "open" && item.severity !== "warn").map((item) => item.id)
  };
}

export function listingChoice(session) {
  return session.listingChoice || session.asks.find((ask) => ask.id === "listing" && ask.status === "answered")?.answer
    || (session.unattended ? "skip" : null);
}

export function listingDecision(session, id, revision) {
  const answer = session.asks.find((ask) => ask.id === id && ask.status === "answered");
  return revision && answer?.answeredAt >= revision ? answer.answer : null;
}

export function releaseBlockers(session, report) {
  const open = openFindings(session, report);
  const reminders = [];
  if (open.static) reminders.push(open.static === 1 ? "One source or package error remains." : open.static + " source or package errors remain.");
  if (open.measured.length) reminders.push(open.measured.length === 1 ? "One panel finding remains open." : open.measured.length + " panel findings remain open.");
  if (open.notes.length) reminders.push(open.notes.length === 1 ? "One reviewer finding remains open." : open.notes.length + " reviewer findings remain open.");
  if (session.previewMeasured?.some((item) => item.status === "deferred" && item.severity !== "warning")) reminders.push("A measured panel defect is awaiting verification.");
  if ((session.previewCoverage || []).some((item) => item.status === "issue")) reminders.push("A checked panel flow still has a reported issue.");
  if (report?.channel === "marketplace") {
    const docs = session.docs?.pages || [];
    const required = [
      "/uxp/guides/how-to/distribution/listing/", "/uxp/guides/how-to/distribution/review-guidelines/",
      "/developer-distribution/creative-cloud/docs/guides/submission/what-review"
    ];
    if (!required.every((suffix) => docs.some((page) => page.url.endsWith(suffix) && page.freshness === "fresh"))) {
      reminders.push("Verify the current Adobe Marketplace listing and review guidance.");
    }
    if (!report.ccx?.sha256) reminders.push("The release CCX was not verified.");
    if (report.ccx?.sha256 && (report.releaseManifest || report.manifest)?.entrypoints?.some((item) => item?.type === "panel")
      && !session.previewCapture?.manifest?.includes("candidate-" + report.ccx.sha256 + "/")) {
      reminders.push("The panel walkthrough still needs to cover the exact release CCX.");
    }
    if (report.findings?.some((item) => item.id === "ccx-build-payload-mismatch")) reminders.push("Confirm which workspace revision produced the different CCX payload.");
    if (!report.expectedId) reminders.push("The Developer Distribution plugin ID still needs confirmation.");
    if (!session.listing?.textAt || session.listing.copyDiscarded) reminders.push("Marketplace listing copy remains outstanding.");
    if (session.listing?.shotsUnavailable) reminders.push(session.listing.shotsUnavailable);
    if (session.listing?.shotsDiscarded) reminders.push("Marketplace screenshots remain outstanding.");
    if (session.listing?.issues?.length) reminders.push(...session.listing.issues);
    if (!(session.shots || []).some((shot) => shot.kind === "listing")) reminders.push("The Marketplace screenshot is missing.");
  }
  return [...new Set(reminders)];
}

const opt = (id, label, detail) => ({ id, label, detail });
const recommended = (id, label, detail) => opt(id, label + " (Recommended)", detail);

export function reviewQuestion(session, report, id) {
  if (id === "fixes") {
    const f = openFindings(session, report);
    return { id, title: "Fix the review findings", prompt: `The review recorded ${f.static} source or package errors, ${f.measured.length} measured panel defects, and ${f.notes.length} open reviewer findings. There are ${f.staticWarnings} source or package advisories and ${f.advisories.length} panel advisories. How should they be handled?`,
      options: [
        recommended("all", "Fix reproducible findings", "Fix in scope, rebuild, and retest the same paths."),
        opt("errors", "Fix code and package errors", "Keep separate UI and publisher findings in the report."),
        opt("skip", "Review only", "Keep unresolved findings visible and continue to the listing."),
        { ...opt("stop", "Stop", "Keep the current report."), ends: true }
      ] };
  }
  if (id === "design" || id === "polish") {
    const title = id === "design" ? "Design review" : "Small UI polish";
    const prompt = id === "design" ? "Review the existing panel controls against Adobe’s UXP guidance?" : "Review small usability details such as keyboard focus, spacing and labels?";
    return { id, title, prompt, options: [
      opt("apply", "Review and apply", "Make scoped changes and retest the candidate."),
      opt("review", "Review only", "List suggestions for the developer."),
      recommended("skip", "Skip", "Continue the current review.")
    ] };
  }
  if (id === "listing") return { id, title: "Marketplace listing", prompt: "What should the reviewer prepare from the plugin and verified panel captures?",
    options: [
      recommended("both", "Listing text and screenshots", "Prepare the copy and render the Marketplace screenshots."),
      opt("text", "Listing text only", "Prepare the version fields and publisher checklist."),
      opt("shots", "Screenshots only", "Render genuine panel captures with the listing template."),
      opt("skip", "Not now", "Keep listing materials outstanding.")
    ] };
  if (id === "listing-review") return { id, title: "Approve the listing text",
    prompt: "Review the generated Marketplace copy in the Listing tab.",
    options: [
      recommended("keep", "Keep the draft", "Save this revision in the review folder."),
      opt("redo", "Revise the draft", "Prepare another revision for approval."),
      opt("skip", "Discard", "Keep the text outstanding.")
    ] };
  if (id === "shots-review") return { id, title: "Approve the Marketplace screenshots",
    prompt: "Inspect the 1360×800 screenshot files in the Listing tab.",
    images: (session.shots || []).filter((shot) => shot.kind === "listing").map((shot) => shot.id),
    options: [
      recommended("keep", "Keep these screenshots", "Save this revision in the review folder."),
      opt("redo", "Revise the screenshots", "Render another revision for approval."),
      opt("skip", "Discard", "Keep the screenshot materials outstanding.")
    ] };
  return null;
}
