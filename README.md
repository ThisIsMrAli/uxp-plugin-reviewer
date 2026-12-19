<div align="center">

# UXP Plugin Reviewer

### Ship Adobe UXP plugins with a verified release.

An open-source AI review skill for Adobe Creative Cloud plugin developers. Find bugs across your source, release CCX and interactive panel, repair them, rebuild and retest, and prepare your Adobe Marketplace submission in one live review.

[![GitHub Actions](https://github.com/ThisIsMrAli/uxp-plugin-reviewer/actions/workflows/tests.yml/badge.svg)](https://github.com/ThisIsMrAli/uxp-plugin-reviewer/actions/workflows/tests.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-7c6cf2.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-5fa04e.svg)](https://nodejs.org/)

[Get started](#get-started) · [Real review examples](#real-review-examples) · [How it works](#how-the-review-works)

</div>

![Live UXP Plugin Reviewer dashboard showing a populated Premiere Pro subtitle editor, completed workflow, test coverage, marked findings and retest links](docs/images/dashboard.png)

*Real Premiere Pro reviewer session. The rebuilt subtitle panel is interactive in UXP Playground, here populated with four demo subtitles. The completed review preserves its original captures, findings and verification.*

## What it does

| | Capability |
| :--- | :--- |
| **Release preflight** | Review the shipped manifest, permissions, icon assets, host compatibility, dependencies and exact CCX contents. |
| **Fresh Adobe guidance** | Fetch the current shared and host-specific UXP documentation and Marketplace requirements. Each source retains its URL and freshness. |
| **Interactive review** | Inspect the panel in light and dark themes at different sizes. Follow the agent's progress and leave feedback from the dashboard. |
| **Bug hunting** | Detect visible layout failures, annotate screenshots, and investigate broken flows with project-specific interactions. |
| **Fix and verify** | Apply authorized repairs, run existing project tests and builds, replay affected states, and verify the rebuilt candidate. |
| **Marketplace preparation** | Generate listing copy, reviewer instructions and 1360 × 800 screenshots from actual reviewed panel captures. |

## Get started

### 1. Install the skill

Requires **Node.js 20+**, **Python 3.11+**, and Git. For interactive panel previews, install the companion [UXP Playground](https://github.com/ThisIsMrAli/uxp-playground).

Clone both repositories into sibling directories.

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

The installer links the skill for Codex, Claude Code, Cursor and other supported agents. Keep the checkout in place so the links stay valid. Run without `--global` to create project-local links.

For a Playground checkout elsewhere, set `UXP_PLAYGROUND_DIR` to its absolute path.

### 2. Open your plugin project

Open an existing UXP project in your coding agent and invoke the skill.

```text
$uxp-plugin-reviewer Review this plugin for Adobe Marketplace.
Fix reproducible issues, verify the release CCX, and prepare the listing.
```

You can also use it for a review-only pass or a rejected submission.

> Review my release CCX against the attached rejection reasons. Show findings in the live dashboard.

### 3. Follow the review

The agent opens the dashboard, walks the plugin, records findings, and handles the fix and approval loop. You can inspect the running panel and send feedback directly from the dashboard.

Prefer a terminal-driven session? Start it from this checkout.

```sh
npm run review -- start --project /path/to/plugin --channel marketplace --mode dashboard
npm run review -- dashboard start
npm run review -- session next
```

Use the returned `--out` path to resume a specific session. Pass `--scope review` for a review-only pass, `--scope fix` for authorized repairs, or `--ccx /path/to/release.ccx` to select the shipping package.

## How the review works

1. **Identify the release** · Resolve the project, target host, manifest and candidate CCX.
2. **Read Adobe's guidance** · Fetch the relevant documentation, review criteria and submission requirements.
3. **Check source and package** · Surface static findings with evidence and inspect the exact release archive.
4. **Walk the panel** · Exercise visible states, dialogs, controls and project-specific flows in Playground.
5. **Repair and replay** · Apply scoped fixes, rebuild, revisit the failing state, and repeat the full walkthrough.
6. **Review design and polish** · Inspect usability, keyboard focus, contrast, typography and spacing.
7. **Prepare the listing** · Generate and validate the requested metadata and screenshots, then collect revision and approval decisions.
8. **Finish the report** · Record verified fixes, findings, test coverage and remaining submission blockers.

## Real review examples

These findings come from actual review sessions on existing plugins. Each issue has a source or interaction that triggered it, and verified fixes have evidence from a new build.

### 1. Prevent shipping an outdated CCX

The reviewer compared the bytes of JavaScript in the packaged **Premiere Pro subtitle editor** with the selected build. The release archive contained different runtime code even though the project had a working build. Shipping that archive could undo recent fixes.

![Actual fixed release-package finding with mismatched runtime asset evidence](docs/images/package-rebuilt.png)

The agent ran the plugin's own tests, production build and CCX packaging command. All seven project tests passed. A fresh archive scan cleared the discrepancy, and the full panel walkthrough used the new CCX.

### 2. Find an interaction bug and prove the repair

The editor displayed an error asking for subtitle text even after the developer entered valid text. The agent reproduced the interaction and marked the exact status message. After a source edit, it ran a targeted replay and the wider six-view walkthrough of adding, editing, validating and removing subtitles.

| Before · Valid edit leaves an error | After · Confirmed on rebuilt CCX |
| :--- | :--- |
| ![Original footer with the incorrect error outlined in red](docs/images/marked-finding.png) | ![Replayed footer showing Updated subtitle](docs/images/verified-finding.png) |

*Actual screenshot crops of the same status region before and after the fix.*

![Dashboard evidence showing a linked marked screenshot, retest and coverage status](docs/images/coverage.png)

### 3. Catch silent data loss, even when the UI looks successful

A separate walkthrough imported an SRT file containing a valid cue and a malformed cue. Only one row appeared, and the success message failed to mention the skipped cue.

![The original import success message reporting a single imported subtitle](docs/images/mixed-import.png)

The reviewer recorded the reproducible data-loss issue as open, providing a concrete repair target. This review also exercised invalid imports, export, multilingual text and scrolling through long lists.

### 4. Surface permissions and source advisories with context

The same Premiere project contained a helper that can open an external link, but its manifest lacked the `launchProcess` permission. The reviewer linked the applicable Adobe guidance and suggested tracing the shipped callers before granting permissions.

![Actual source advisory showing the affected file, suggested edit and Adobe guideline link](docs/images/source-advisory.png)

The reviewer also reports workspace TypeScript diagnostics, identifies the affected files, and checks whether changes actually reach the release bundle. This helps the developer prioritize real release defects and avoid unnecessary permission changes.

### 5. Prepare the Marketplace handoff

Once the release has been reviewed, the dashboard gathers listing copy, reviewer instructions, required publisher details and validated screenshot exports. The agent can revise the copy and images independently based on your feedback.

![Actual Marketplace handoff showing drafted listing fields, remaining submission requirements and downloadable 1360 by 800 screenshots](docs/images/listing-review.png)

The Premiere review generated a listing draft and two valid 1,360 × 800 PNGs. It kept missing publisher details and icons visible as submission requirements, even after the review workflow finished. See the [submission reference](.claude/skills/uxp-plugin-reviewer/references/submission.md) and [Adobe's listing instructions](https://developer.adobe.com/uxp/guides/how-to/distribution/listing/).

## Tested on real plugins

| Plugin | Host | Verified workflow |
| :--- | :--- | :--- |
| Sub Maker | Premiere Pro | SRT editor interactions, source fix, tests, build, CCX packaging and listing approvals |
| Adobe Hello World | Photoshop | Layer population, clearing, simulated alert, UI fixes and listing revisions |
| Adobe Panel Starter | InDesign | Overflow repair, design and polish retests, listing approval and dashboard recovery |

**14 automated tests passed with Chromium enabled.** Three independent agent reviews completed the end-to-end workflow on scratch copies. Read the [verification log](VERIFICATION.md) for the recorded issues, improvements and retest results.

Playground supports browser previews for Premiere Pro, Photoshop, InDesign, Media Encoder (beta) and After Effects (beta). Host operations use simulated APIs during the browser review. The report records native coverage gaps, missing publisher details and release blockers.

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

[MIT License](LICENSE). Built from the workflows of UXP Assistant and Express Add-on Review. See the [attribution notice](.claude/skills/uxp-plugin-reviewer/NOTICE.md). Screenshots use Adobe's official Photoshop and InDesign sample panels as reviewed in Playground.
