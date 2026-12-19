# Panel walkthrough

## Walk the browser-supported surfaces

Use a checked bundle and a trusted, built UXP Playground checkout. The command discovers a sibling `uxp-playground` checkout near the plugin or the current skill directory. If it lives elsewhere, set `UXP_PLAYGROUND_DIR` or use `--playground`. Use `--chromium` when Playwright's bundled browser or Chrome cannot be found. A local sandbox launcher error calls for an approved retry before recording the browser check as unavailable. The current Playground supports Photoshop, Premiere Pro, InDesign, Media Encoder (beta), and After Effects (beta). For hosts it does not yet emulate, continue manifest, source, package, and listing checks where evidence exists, and state which panel behavior remains unverified. Treat the imported bundle as untrusted content in the browser and use only a walkthrough you wrote or reviewed.

```sh
node scripts/skill.mjs preview --playground /path/to/uxp-playground --walk /path/to/walk.mjs --out "$review_out"
```

With no custom walkthrough, the renderer explores visible tabs and safe navigation controls to two levels, with up to six attempted paths per view. It resets the simulated panel before alternate paths. Import, export, deletion, purchase, and external navigation are outside that pass. Inspect the recorded discovery counts and script the important flows it could not infer.

The renderer derives panels from the manifest and records initial screenshots, view diagnostics, and extra states captured by the interaction script. Keep each project’s custom walk in that session’s review folder. The reusable checks do not depend on its control names or sample data. It uses the manifest's preferred and minimum dimensions in light and dark, with a practical narrow fallback if no minimum was declared. Add `--sizes 320x450,700x580` when those sizes reflect actual host use. Review one host target at a time. For a development manifest with several hosts, the preview uses the first declared target. Select the matching single-host release build for other targets.

Inventory user-visible destinations from the manifest, source and intended listing. Open each relevant tab, dialog, menu and tour. Exercise validation, empty, loading, error, cancel, success, and restricted flows when applicable. Check focus order, labels, dismissal, scrolling, overlapping controls, text clipping and readability. Use reversible interactions on fixtures. Leave any operation that would mutate real host files, purchase, or send data for authorized testing with safe input. Chromium's simulated UI and mocked host calls are browser evidence.

```js
export default async function walk({ frame, capture, view }) {
  if (view.panel !== "main") return;
  const settings = frame.locator("#settings-button");
  await settings.click();
  await frame.getByRole("heading", { name: "Settings" }).waitFor();
  await capture("settings");
  await frame.locator("#back-button").click();
  await settings.waitFor();
}
```

Use the actual selectors from the plugin. Spectrum custom elements can expose both an outer control and a shadow button to role locators. Target a unique element to avoid strict-mode ambiguity.

In dashboard mode the first successful capture publishes an interactive preview. The developer can switch panels, themes and sizes, pause following the latest revision, and attach comments and screenshots. To publish a quick draft after an authorized build, run `preview --draft`. Use the full preview for signoff. Keep responding to `session comments` while working. Each comment retains the panel, dimensions, theme and revision where it was filed.

Open the captures and diagnostics. `session findings` lists measured defects and links marked screenshots. The Findings tab keeps each numbered red-box capture available even after the review closes. For a behavior confirmed by a custom walk, call `capture("state", { marks: [{ selector: "<visible control>", code: "<finding-code>", message: "<observed behavior>" }] })` when the bug occurs. Clean captures stay separate for the listing. Fix scoped defects, rerun the build and check, then run `preview --recheck` to replay the affected panel, state, width, and theme. A targeted pass preserves the last full walkthrough for comparison. A measured defect closes only after a capture verifies it. Use `session findings --id <id> --defer "<specific reason and native test>"` for a measurement that needs a host check. Capture both the affected state and surrounding flow, then rerun the full applicable inventory.

```sh
node scripts/skill.mjs session coverage --id settings --label "Settings panel" --status passed --evidence "Opened and dismissed in both themes at the tested sizes." --out "$review_out"
node scripts/skill.mjs session coverage --id export --label "Export with the native picker" --status host --evidence "Verify cancellation and file creation in the claimed Photoshop version using a disposable document." --out "$review_out"
node scripts/skill.mjs preview --approve --reason "Browser states checked, native picker remains in host matrix." --out "$review_out"
```

Coverage must belong to the current scan and preview. `preview --reviewed --reason "…"` records a completed walkthrough with known issues still open. Use it before fixes to preserve evidence, or for a review-only result. `--approve` requires the recorded walkthrough and no unresolved measured defects. If the browser cannot support a surface, use manual browser and Adobe evidence where available. Use `preview --skip --reason "<limitation and affected states>"` for any unresolved renderer or approval limitation. For command-only plugins, record browser panel coverage as inapplicable and record command coverage limits. Keep the dashboard preview and reports free of personal documents and account details.
