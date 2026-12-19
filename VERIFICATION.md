# Reviewer verification

## Workflow comparison

- **Intake and launch** follow UXP Assistant’s local session and dashboard runtime. The reviewer resolves an existing project or CCX, records one dashboard or chat choice, and carries the same session through resumptions. Scratch sessions cover writable storage fallback and restarting at a pending card.
- **Adobe guidance** follows UXP Assistant’s published index download, per-page provenance, searchable library, and host API declarations. A stale-only refresh stays in recovery while preserving its cache. The reviewer also fetches Marketplace requirements, the submission form, and Developer Distribution review and branding pages.
- **Source and package** use UXP Assistant’s source preflight, TypeScript check, and standard npm scripts for authorized rebuilds. The reviewer compares against the original starter snapshot when available. It reports workspace compiler diagnostics separately and ties the panel walkthrough to the shipping CCX hash.
- **Preview and fixes** use UXP Assistant’s interactive Playground and Express Add-on Review’s bug hunt, numbered screenshots, targeted replay, and full final pass. Reviewers can script project-specific actions and attach numbered evidence to an observed defect.
- **Review and listing decisions** follow the Express sequence of one fix decision, optional design and polish, scope for the listing, then separate copy and screenshot revision cards. Dashboard tests exercise revising copy, keeping screenshots, and declining premature completion.
- **Close** records evidence and pending publisher or release work. The dashboard distinguishes a completed review from a release with blockers. Playground runs simulated host APIs. Native Adobe app testing is outside this workflow.

## Actual panel runs

- **Premiere Pro, sub maker** used the existing 0.0.1 CCX. The review saved 796 fresh documentation records, checked the release and workspace, and walked three sizes in two themes. An eight-cue fixture imported and exported successfully. The last row in the narrow pane was reachable by scrolling. Mixed valid and malformed input silently dropped a cue. The marked screenshots show the success message. The review generated three 1,360 × 800 PNGs and a listing draft. The source project served as a review fixture.
- **Premiere Pro, subitr** was independently exercised by a Luna agent on a different CCX. Six views captured the default and edited-cue states. The test added and edited a subtitle using the Spectrum textarea’s real input. The checked CCX hash matched the extracted preview candidate.
- **Photoshop, Hello World Panel** ran the official version-4 sample. The stock preview opened six views. A custom walk populated layers from the simulated document and cleared the list. It recorded 30 images including numbered evidence and identified horizontal overflow at the narrow viewport. The icon checker was retested against the sample’s suffixed assets. [Adobe sample at the tested commit](https://github.com/AdobeDocs/uxp-photoshop-plugin-samples/tree/d937f1a36f3a2149a92c3f5af56181a3caaae036/hello-world-panel-js-sample)
- **InDesign, Panel Plugin Starter** opened four views with the stock walkthrough. A custom walk verified the starter copy in all four. Playground measured 24 px of horizontal overflow. A scratch source edit added border-box sizing. Targeted replay and the full walkthrough both passed, and the issue had a retest screenshot before closure. The icon checker was retested against the sample’s suffixed assets. [Adobe sample at the tested commit](https://github.com/AdobeDocs/uxp-indesign-samples/tree/0536fb87cc743959211f2c4158653448b499bb5b/plugins/panel-plugin-starter)
- **InDesign, WebView sample** was independently exercised by a Luna agent at two sizes in both themes. The panel opened. The sample’s dialog action threw a browser `HierarchyRequestError` and routed the session to preview recovery. The remote WebView bridge could not be exercised in Playground. The repo contains missing icon references. The empty snapshot placeholder retest showed zero broken-image findings across four WebView panel views. [Adobe sample at the tested commit](https://github.com/AdobeDocs/uxp-indesign-samples/tree/0536fb87cc743959211f2c4158653448b499bb5b/plugins/webview-sample)

The InDesign index returned HTTP 404 for three linked API pages. Its local summary retains the failed URLs. Adobe’s current storage and host-environment recipes cover the affected topics. [Storage](https://developer.adobe.com/indesign/uxp/resources/recipes/storage/) · [Host environment](https://developer.adobe.com/indesign/uxp/resources/recipes/host-info/)

## Improvements from the runs

- Link each compiler diagnostic to its source evidence and compare against the original UXP Assistant starter baseline. Check the shipped JavaScript before treating a source-only permission pattern as a release defect.
- Check the package and selected build for mismatched runtime asset bytes. Walk the inspected CCX when a package is present.
- Accept Adobe’s icon density filenames and report a declared density only when its file is missing. The Photoshop and InDesign examples exposed the original false positives.
- Exclude controls reachable through a scrollable container from the clipping detector. Verify the actual interaction independently. Treat blank image sources used as placeholders separately from concrete URLs that fail to load. Record crowded targets, small text, clipped text and measurable contrast as marked advisories. Keep keyboard, dialog and state feedback checks in the UXP polish checklist.
- Refuse truncated listing image files. Check the publisher profile state and the current Adobe review sources before claiming readiness. Keep red-box evidence clickable after the session closes.

## Repeat the checks

Run `npm test` for docs, package, listing, and state checks. Run `UXP_REVIEW_BROWSER_TEST=1 npm test` with local Chromium and loopback access for the dashboard, source edit, rebuild, CCX recheck, screenshot approvals, and report closure. The final reviewer suite passed all 10 tests with Chromium enabled. The comparison runs passed 44 UXP Assistant tests and 26 Express Add-on Review tests.

The optional local `uxp-lint` smoke run reported no findings on the official Photoshop sample. On sub maker it flagged the HTML title and a WebView permission in a starter helper. The permission finding requires a reachability check before it applies to the shipped native panel. The reviewer keeps this source lint optional.

## Three-plugin end-to-end rerun

Three independent GPT-6 Luna agents completed dashboard-mode Marketplace review sessions in scratch copies. The original plugins were used as input fixtures. Approval and revision choices were simulated developer decisions for the tests. All three sessions reached the finished state and their dashboards were stopped.

### Premiere Pro — sub maker

- Intake selected the existing CCX. The Adobe docs refresh initially failed to parse the Premiere index because Adobe changed the URL prefix. After updating the canonical URL, 796 documentation records were fresh with zero failures.
- Source scan found a different CCX and workspace payload. Rebuilding the scratch project ran its seven existing tests, build, and CCX packaging successfully.
- The six-view browser walkthrough exercised subtitle add, edit, remove and validation. A valid edit after a blank submission left a stale status message. The agent recorded a marked capture, corrected the status in the scratch source, rebuilt, and passed targeted replay and full preview. Stale coverage from the previous build was correctly refused.
- Design review completed, polish was skipped by the fixture choice, and the listing text and screenshot revision cards both exercised redo, replacement and approval. Two cover/feature PNGs were exported.
- Premature listing completion was rejected. Final completion succeeded with missing publisher inputs recorded as blockers. A separate rejection-note session exercised explicit partial completion.

### Photoshop — Adobe Hello World Panel

- Used the official sample pinned at commit d937f1a, from Playground's provenance-bearing example. Fetched 363 shared and 473 Photoshop pages plus index records.
- The six-view preview exercised layer population, clearing and the simulated host alert. Corrected footer overflow, text contrast and clear behavior in the scratch sample. The static source is directly loaded and has no packaging scripts.
- A reviewer false positive marked controls behind the intentional host alert as covered. The corrected detector recognized the alert dialog, and replay showed zero measured defects and advisories.
- Design applied a small cleanup, polish reviewed the result, and both listing copy and screenshots exercised redo and approval. Two valid PNGs were exported and the final report recorded missing CCX and publisher inputs.

### InDesign — Adobe Panel Plugin Starter

- Fetched 1,808 current documentation records. Three InDesign API URLs returned HTTP 404 and remain recorded. Source check completed.
- The four-view initial preview showed 24 px horizontal overflow. A scratch CSS correction passed targeted replay and full preview. Design and polish edits were each followed by a fresh source check and full preview.
- Both listing copy and one cover screenshot were approved through fixture dashboard choices. Final completion recorded unavailable CCX and publisher data.
- Independent dashboard start, stop, restart and stopped-session tests passed. A restricted status call now preserves the dashboard descriptor and explicitly requests an approved local retry.

### Reviewer corrections and regression checks

- Follow the current [Premiere UXP documentation](https://developer.adobe.com/premiere/uxp/) and [Premiere distribution listing guide](https://developer.adobe.com/premiere/uxp/plugins/distribution/listing/). Preserve prior source evidence during manual documentation recovery.
- Base preview requirements on the shipping manifest and verify the actual CCX hash before preview approval, listing work and final completion.
- Recognize visible alert dialogs and the Playground host alert. Document unique Spectrum control selectors to avoid ambiguous shadow controls.
- Preserve the identity of an existing dashboard when authenticated loopback access is unavailable and avoid signalling an unverified process. Display source advisories in the fix decision.
- The final full automated suite passed 14 of 14 tests with Chromium enabled, including the new regressions. All five listing PNG files from the three actual runs were checked at 1,360 × 800 and below Adobe's file size limit.

These results cover the tested plugins and Playground interactions. The sample reports retain their outstanding release evidence. Native Adobe host behavior was outside the requested workflow.

## Dashboard UI and UX regression review

- Reopened the real completed Premiere Pro review and the active Photoshop preview fixture. Checked the control alignment, custom dimensions, dropdown spacing, capture filmstrip, preview overflow, source findings, notes, activity and Marketplace handoff.
- Verified all four detail tabs in Chromium at viewport widths of 390, 768, 1024, 1280, 1440 and 1600 pixels in light and dark themes. The page had no horizontal overflow in those checks. A deliberately wider plugin remains horizontally scrollable inside its preview at its exact selected dimensions.
- The Premiere dashboard initially omitted all 14 source advisories because it recognized the older `warn` severity only. The corrected dashboard shows those advisories and their available Adobe guideline links. Completed session duration also remains fixed after closing.
- Added browser regression assertions for responsive control layout, custom dimensions, source warning and guideline visibility, and completed session duration. Updated the README with real reviewed package and interaction findings, screenshot crops, and submission evidence.

## Cross-host README evidence and new regressions

- **Photoshop UI Kitchen Sink** used Adobe's MIT-licensed official sample from [commit d937f1a](https://github.com/AdobeDocs/uxp-photoshop-plugin-samples/tree/d937f1a/ui-kitchen-sink). The untouched source showed a closed dialog overlapping the city selector and radio buttons, navigation outside the narrow viewport, and horizontal overflow of 43 px at 230 px and 24 px at 320 px. The original capture was reproduced by the automated closed-dialog detector after implementation. The scratch repair adjusted dialog display, responsive sizing, navigation, form layout and hover contrast, then a full custom walkthrough opened all five tabs and opened and dismissed the confirmation dialog at six sizes (230×200, 230×300, 230×620, 320×600, 320×620, 500×600) in both themes. The final 96-state run reported zero measured defects, advisories or browser errors. The source scan and documentation fetch also ran, retrieving 838 fresh guidance records. This was a UI verification on a scratch sample, without a shipping CCX or native-host execution.
- **InDesign WebView Sample** was rescanned from Adobe's official sample. Two referenced icon files were absent. The reviewer had previously doubled density suffixes in its missing-file messages when the manifest already declared suffixed paths. Normalized density paths and deduplicated equivalent diagnostics for the same panel or plugin icon. The fresh scan identified the four genuine missing panel/plugin density references and retained their Adobe guidance links.
- Added a regression test for a visible closed dialog, the clean hidden state and a negative confirmation action. Extended manifest regression coverage for already-suffixed icons, multiple theme declarations and a missing density variant.
- The official Photoshop kitchen sample intentionally uses native HTML buttons. Downgraded that source rule to a visual advisory with an official HTMLButtonElement reference and tested the classification. Native buttons need a visual check, but their presence alone is supported by Adobe.
