import fs from "node:fs";
import path from "node:path";
import { inspectListing } from "./listing.mjs";
import { listingCaptures, renderMarketplace } from "./listing-batch.mjs";
import { findCheckout } from "./preview.mjs";
import { listingChoice, listingDecision } from "../runtime/lib/review-decisions.mjs";
import { addShot, mutate, readMerged, readReport, setListing, setStep } from "../runtime/lib/session.mjs";

const read = (file) => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;

function save(file, data) {
  const temp = file + "." + process.pid + ".tmp";
  fs.writeFileSync(temp, JSON.stringify(data, null, 2) + "\n", { mode: 0o600 });
  fs.renameSync(temp, file);
}

function reducePaths(draft, root) {
  const resolve = (file) => typeof file === "string" && file ? path.resolve(root, file) : file;
  return {
    ...draft,
    icons: Object.fromEntries(Object.entries(draft.icons || {}).map(([size, file]) => [size, resolve(file)])),
    publisherLogo: resolve(draft.publisherLogo),
    screenshots: (draft.screenshots || []).map(resolve),
    shots: draft.shots?.map((shot) => ({ ...shot, captures: shot.captures.map(resolve) }))
  };
}

export async function runListing(out, config, flags) {
  if (config.channel !== "marketplace") throw new Error("Marketplace materials apply to Marketplace reviews.");
  const folder = path.join(out, "listing");
  const seed = path.join(folder, "draft.json");
  const final = path.join(folder, "listing.json");
  const capturesFile = path.join(folder, "captures.json");
  const snapshot = readMerged(out);
  const report = readReport(out);
  const preview = read(path.join(out, "preview.json"));
  const check = snapshot.steps.find((step) => step.id === "check");
  if (check?.status !== "done") throw new Error("Run the source and package check before preparing the Marketplace listing.");
  const captures = preview?.ok && preview.checkedAt && preview.checkedAt === check?.endedAt
    ? listingCaptures(preview) : [];
  const prior = read(final);
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 });

  if (flags.skip) {
    if (!flags.reason?.trim()) throw new Error("Record the specific screenshot limitation with --reason.");
    mutate(out, (state) => { state.listing = { ...state.listing, shotsUnavailable: flags.reason }; });
    return { ok: true, reason: flags.reason };
  }

  if (flags.complete) {
    const choice = listingChoice(snapshot);
    if (!["both", "text", "shots"].includes(choice)) throw new Error("Record the listing scope first.");
    const accepted = (id, at) => Boolean(at && (snapshot.unattended || ["keep", "skip"].includes(listingDecision(snapshot, id, at))));
    if (["both", "text"].includes(choice) && !accepted("listing-review", snapshot.listing?.textAt)) throw new Error("Generate the listing text and record its approval or discard choice.");
    if (["both", "shots"].includes(choice) && !snapshot.listing?.shotsUnavailable
      && (!snapshot.listing?.assetSources?.length || !accepted("shots-review", snapshot.listing?.renderedAt))) {
      throw new Error("Render the screenshots and record their approval or discard choice.");
    }
    mutate(out, (state) => {
      state.listing.copyDiscarded = listingDecision(snapshot, "listing-review", snapshot.listing.textAt) === "skip";
      state.listing.shotsDiscarded = listingDecision(snapshot, "shots-review", snapshot.listing.renderedAt) === "skip";
    });
    setStep(out, "listing", "done", "Recorded the Marketplace drafts and decisions. See submission blockers for surviving requirements.");
    return { ok: true, draft: final };
  }

  if (flags.prepare) {
    if (!fs.existsSync(seed)) {
      const manifest = report.releaseManifest || report.manifest;
      save(seed, prior || { name: manifest?.name || report.addon, version: manifest?.version || "",
        summary: "", description: "", keywords: [], categories: [], languages: [], purchaseMethod: "",
        supportEmail: "", helpUrl: "", privacyUrl: "", termsUrl: "", releaseNotes: "", reviewerInstructions: "",
        firstPublisherProfile: null, publisher: {}, icons: {}, screenshots: [] });
    }
    save(capturesFile, captures);
    return { ok: true, draft: seed, captures: capturesFile,
      next: "Fill the draft with facts from the checked build, then run listing --json with that file." };
  }

  let draft;
  if (flags.render) {
    if (snapshot.steps.find((step) => step.id === "preview")?.status !== "done") {
      throw new Error("Record the current full walkthrough before generating screenshots.");
    }
    const checkout = findCheckout(config.project || process.cwd(), flags.playground || preview?.captureOptions?.playground);
    if (!checkout) throw new Error("Pass --playground pointing to the built UXP Playground used for the walkthrough.");
    draft = prior || read(seed) || { name: report.addon };
    if (flags.json) {
      const recipe = path.resolve(flags.json);
      const input = read(recipe);
      if (!Array.isArray(input?.shots)) throw new Error("The screenshot recipe must contain a shots array.");
      draft = { ...draft, shots: reducePaths(input, path.dirname(recipe)).shots };
    }
    draft.screenshots = await renderMarketplace({ folder, draft, captures, checkout, chromium: flags.chromium || preview?.captureOptions?.chromium });
  } else {
    if (!flags.json) throw new Error("Use listing --prepare, --json <draft>, --render, or --complete.");
    const input = path.resolve(flags.json);
    const supplied = read(input);
    if (!supplied) throw new Error("Listing draft does not exist.");
    draft = reducePaths(supplied, path.dirname(input));
    if (prior?.screenshots?.length && snapshot.listing?.sourceCheck === check?.endedAt && !draft.screenshots.length) draft.screenshots = prior.screenshots;
  }

  const checked = inspectListing(draft, folder);
  save(final, draft);
  save(path.join(out, "listing-check.json"), checked);
  const previous = snapshot.listing || {};
  const updated = new Date().toISOString();
  const savedShots = previous.assetSources || [];
  const shotsChanged = JSON.stringify(savedShots) !== JSON.stringify(checked.screenshots);
  mutate(out, (state) => {
    if (shotsChanged) state.shots = state.shots.map((shot) => shot.kind === "listing" ? { ...shot, kind: "listing-history" } : shot);
  });
  if (shotsChanged) {
    for (const file of checked.screenshots) addShot(out, { file, label: path.basename(file), kind: "listing" });
  }
  const keys = ["name", "summary", "description", "categories", "purchaseMethod", "keywords", "supportEmail",
    "helpUrl", "privacyUrl", "termsUrl", "releaseNotes", "reviewerInstructions", "languages"];
  setListing(out, { ...previous, ...Object.fromEntries(keys.map((key) => [key, draft[key]])), issues: checked.issues,
    assetSources: checked.screenshots, draftPath: final, textAt: flags.render ? previous.textAt : updated,
    renderedAt: !checked.screenshots.length ? null : shotsChanged || flags.render ? updated : previous.renderedAt,
    sourceCheck: check?.endedAt, sourceManifest: flags.render ? preview.manifest : previous.sourceManifest,
    copyDiscarded: flags.render && previous.copyDiscarded, shotsDiscarded: !shotsChanged && previous.shotsDiscarded,
    shotsUnavailable: checked.screenshots.length ? null : previous.shotsUnavailable });
  return { ok: true, draft: final, ...checked };
}
