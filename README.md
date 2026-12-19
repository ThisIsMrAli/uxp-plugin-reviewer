<div align="center">

# UXP Plugin Reviewer

### Review, repair and verify your Adobe Creative Cloud plugins.

An open-source AI agent skill for UXP developers. Find functional and visual bugs, validate your source and shipping package against Adobe's current guidance, repair reproducible issues and prepare Marketplace submissions with evidence from one live review session.

[![GitHub Actions](https://github.com/ThisIsMrAli/uxp-plugin-reviewer/actions/workflows/tests.yml/badge.svg)](https://github.com/ThisIsMrAli/uxp-plugin-reviewer/actions/workflows/tests.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-7c6cf2.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-5fa04e.svg)](https://nodejs.org/)

[Get started](#get-started) · [Real findings](#real-findings-across-adobe-hosts) · [Workflow](#review-workflow)

</div>

![The reviewer dashboard with an interactive Adobe Photoshop Spectrum panel, the selected dialog capture, developer feedback and verified walkthrough coverage](docs/images/dashboard.png)

*Live review of an Adobe Photoshop sample. The reviewer fetched 838 documentation records and replayed 96 UI states across 12 viewport and theme combinations after the source repairs.*

## What it reviews

| Area | Coverage |
| :--- | :--- |
| **Functionality** | Walk project-specific flows, detect broken interactions, validate forms, test error recovery and inspect action feedback. |
| **UI and UX** | Find overlapping controls, clipped text, inaccessible navigation, unreadable contrast, broken images, and dialogs with no visible exit. Exercise light and dark themes and actual panel dimensions. |
| **Source and manifest** | Inspect host compatibility, permissions, declared icon assets, APIs, dependencies and compiler diagnostics against the relevant Adobe guidance. |
| **Release package** | Inspect the exact CCX and compare its manifest and runtime asset hashes with the selected build. |
| **Repairs** | Apply authorized source changes, run the project's existing tests and build, repackage, replay failing states and verify the candidate. |
| **Marketplace** | Prepare listing fields, reviewer instructions, screenshot exports and submission requirements, with separate approvals for copy and images. |

The review workflow is driven by your project's manifest, source, commands and actual user journeys. Browser previews use [UXP Playground](https://github.com/ThisIsMrAli/uxp-playground), supporting Photoshop, Premiere Pro and InDesign, plus beta support for After Effects and Media Encoder. Host-only API behavior and unsupported preview surfaces are recorded in the report.

## Real findings across Adobe hosts

### Photoshop · A closed dialog covers the panel

In Adobe's official [UI Kitchen Sink sample](https://github.com/AdobeDocs/uxp-photoshop-plugin-samples/tree/d937f1a/ui-kitchen-sink), a confirmation dialog was rendered before the user opened it. The dialog's buttons and text overlapped the City selector, radio buttons and other controls. The reviewer marks the unexpected dialog and the overflowing panel content directly in the screenshot.

| Before · Dialog obstructs unrelated controls | After · Controls work independently |
| :--- | :--- |
| <img src="docs/images/marked-finding.png" width="320" alt="Red numbered findings highlight a closed dialog rendering over City, radio controls and other UI in Adobe's sample"> | <img src="docs/images/verified-finding.png" width="320" alt="The same 320 by 620 panel after repair, with accessible navigation and normal dialog controls"> |

The agent corrected the dialog display rules, responsive container and navigation, then reopened the dialog and dismissed it in both themes. The full replay captured **96 states at six panel sizes in two themes, with zero outstanding measured UI defects or advisories**. The [dialog opened on demand](docs/images/dialog-open.png) is also captured as evidence. These are actual screenshots of the original and repaired sample in Playground.

### InDesign · Find missing assets before packaging

Adobe's official [WebView sample](https://github.com/AdobeDocs/uxp-indesign-samples/tree/0536fb87cc743959211f2c4158653448b499bb5b/plugins/webview-sample) declares panel and plugin icons that are absent from its source tree. The reviewer identifies each affected icon and required density with the original manifest location and Adobe guidance.

![Real InDesign findings showing missing 1x and 2x panel and plugin icons](docs/images/manifest-findings.png)

The same review records whether the WebView bridge and host dialog can be exercised in the preview. This helps the developer resolve actual source errors while preserving host-specific verification requirements.

### Premiere Pro · Detect a stale shipping package

A working development build of a subtitle editor contained different JavaScript bytes from its release CCX. The reviewer caught the discrepancy, ran the project's seven tests, rebuilt and repackaged, and verified the replacement CCX with a fresh scan and panel walkthrough.

![Actual release-package finding marked fixed after the rebuilt CCX was rechecked](docs/images/package-rebuilt.png)

A separate functional walkthrough also detected silently skipped malformed input and a stale validation message. Both were recorded with their individual reproduction and verification state. See the [verification log](VERIFICATION.md) for the complete evidence.

## Get started

### 1. Install the skill

Requires **Node.js 20+**, **Python 3.11+**, and Git. Install the companion Playground checkout for interactive browser reviews.

```sh
git clone https://github.com/ThisIsMrAli/uxp-plugin-reviewer.git
git clone https://github.com/ThisIsMrAli/uxp-playground.git

cd uxp-playground
npm install
npx playwright install chromium
npm run build

cd ../uxp-plugin-reviewer
node install-agents.mjs --global
```

The installer links the skill for Codex, Claude Code, Cursor and other supported agents. Keep the checkout in place so the links stay valid. Run without `--global` for project-local links. Set `UXP_PLAYGROUND_DIR` to the absolute path if Playground lives elsewhere.

### 2. Open any existing UXP plugin project

Invoke the skill in your coding agent with the scope you need.

```text
$uxp-plugin-reviewer Review this plugin for Adobe Marketplace.
Exercise the main user workflows, find and fix reproducible issues,
verify the release package, and prepare the listing.
```

Other useful requests include reviewing a release CCX without making changes, verifying Adobe rejection reasons after a resubmission fix, or running a focused UI and UX review with screenshot evidence.

### 3. Follow the live review

The agent opens the dashboard, updates progress, presents findings, and handles the repair and approval loop. Inspect the running plugin, change its dimensions or theme, and send feedback directly from the dashboard.

For a terminal-driven session, start from the reviewer checkout.

```sh
npm run review -- start --project /path/to/plugin --channel marketplace --mode dashboard
npm run review -- dashboard start
npm run review -- session next
```

Use the returned `--out` path to resume a specific session. Pass `--scope review` for review only, `--scope fix` for authorized repairs, or `--ccx /path/to/release.ccx` to select the shipping package.

## Review workflow

1. **Identify the release** · Resolve the project, target host, manifest and intended package.
2. **Read Adobe's guidance** · Fetch shared UXP and host-specific documentation, API references, distribution and listing requirements, recording source freshness.
3. **Check source and package** · Inspect code, permissions, assets and dependencies. Record findings with evidence from the exact archive and selected build.
4. **Walk the panel** · Explore interactive screens, dialogs, controls and project-specific flows in Playground. Capture failures with numbered marks.
5. **Repair and replay** · Apply scoped fixes, rebuild, revisit the affected state and run the full walkthrough again.
6. **Review design and polish** · Inspect usability, text readability, focus, responsive layout and feedback. Recheck any changes.
7. **Prepare the listing** · Generate and validate metadata and screenshots, then collect revision and approval decisions.
8. **Finish the report** · Record verified fixes, evidence, test coverage and remaining submission requirements.

The dashboard stays linked to the review session throughout the workflow. Findings can remain open or be deferred with a specific reason and evidence. Review completion and Marketplace readiness are separately recorded.

## Marketplace submission materials

The Marketplace step prepares the plugin name, subtitle, description, categories, tags, support details, version notes, reviewer instructions and other required fields. It generates 1,360 × 800 listing screenshots from clean captures and validates the required image formats, dimensions and file size limits, including publisher and plugin icons.

The handoff includes the listing JSON, generated image files, release package identity and outstanding publisher requirements. Copy and images have independent approval and revision loops. The [submission reference](.claude/skills/uxp-plugin-reviewer/references/submission.md) documents the required assets and links to Adobe's current submission guidance.

## Tested on real plugins

| Project | Host | Verified coverage |
| :--- | :--- | :--- |
| Adobe UI Kitchen Sink | Photoshop | Five navigation destinations, overlapping closed dialog, responsive and contrast corrections, open/dismiss replay across 96 states |
| Adobe Hello World | Photoshop | Layer population, clearing, simulated alert, UI fixes and listing revisions |
| Adobe WebView Sample | InDesign | Manifest icon references, visual preview and WebView limitations |
| Adobe Panel Starter | InDesign | Overflow repair, design and polish retests, listing approval and dashboard recovery |
| Sub Maker | Premiere Pro | Source fix, project tests, release rebuild, CCX validation and listing approvals |
| Subitr | Premiere Pro | Interactive cue addition and editing, multiple panel sizes, exact CCX identity |

**16 automated tests passed with Chromium enabled.** Independent agent runs also completed full review workflows on three existing plugins. See [VERIFICATION.md](VERIFICATION.md) for the sample provenance, observed issues, retests and coverage limits.

## Documentation

- [Skill instructions](.claude/skills/uxp-plugin-reviewer/SKILL.md)
- [Dashboard and session commands](.claude/skills/uxp-plugin-reviewer/references/session.md)
- [Panel walkthrough and interaction scripting](.claude/skills/uxp-plugin-reviewer/references/panel-and-host.md)
- [UI design and polish](.claude/skills/uxp-plugin-reviewer/references/polish.md)
- [Marketplace submission and assets](.claude/skills/uxp-plugin-reviewer/references/submission.md)

Sessions and evidence are stored outside your plugin project under `~/.uxp-plugin-reviewer` when writable, with a private temporary directory fallback.

## Development

```sh
npm test
UXP_REVIEW_BROWSER_TEST=1 npm test
```

The browser suite requires the built Playground checkout, Chromium and local loopback access. Contributions and reproducible issues are welcome.

## License and credits

[MIT License](LICENSE). Built from the workflows of UXP Assistant and Express Add-on Review. See the [attribution notice](.claude/skills/uxp-plugin-reviewer/NOTICE.md). Photoshop and InDesign examples use Adobe's official plugin samples, reviewed on scratch copies. The documented Premiere Pro case uses a separate tested release fixture.
