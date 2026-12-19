# UXP Plugin Reviewer

**An agent skill for reviewing Adobe UXP plugins before they ship.**

[![Tests](https://github.com/ThisIsMrAli/uxp-plugin-reviewer/actions/workflows/tests.yml/badge.svg)](https://github.com/ThisIsMrAli/uxp-plugin-reviewer/actions/workflows/tests.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Review your source, release CCX, panel behavior, and Adobe Marketplace listing in one live local session. The reviewer combines current Adobe documentation, static checks, interactive UXP Playground previews, and a fix-and-retest workflow.

![Example Marketplace cover generated from Adobe's Photoshop Hello World sample](docs/images/marketplace-example.png)

## Features

- **Current Adobe guidance.** Download and search shared UXP and host-specific documentation, with page-level freshness and source links.
- **Release preflight.** Inspect the manifest, permissions, icon density variants, host compatibility, dependencies, and exact CCX contents and SHA-256.
- **Live dashboard.** Follow review progress, interact with the current panel preview, attach comments, and approve decisions.
- **UI bug hunting.** Walk panel states in light and dark themes at representative sizes. Record visible layout defects with numbered screenshot annotations, and review accessibility and usability advisories.
- **Fix and verify.** Apply authorized edits, rebuild with the project's existing commands, replay affected views, and perform a final walkthrough.
- **Marketplace handoff.** Draft listing metadata and reviewer instructions, generate 1360 × 800 screenshots from verified panel captures, and record approval decisions and outstanding requirements.

## Installation

Requirements include Node.js 20+, Python 3.11+ for CCX inspection, Git, and a built [UXP Playground](https://github.com/ThisIsMrAli/uxp-playground) checkout with Playwright and Chromium for browser previews.

Clone the skill and Playground into sibling directories.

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

The installer links the canonical skill into supported local agent directories, including Codex, Claude Code, and Cursor. Keep the checkout in place so the links continue to work. Use the installer without `--global` for project-local links.

If Playground lives elsewhere, set `UXP_PLAYGROUND_DIR` to its absolute path.

## Quick start

Open your plugin project in your coding agent and invoke `$uxp-plugin-reviewer`.

Example prompts:

- Review this UXP plugin for Adobe Marketplace and follow the review on the live dashboard.
- Fix reproducible UI defects, rebuild the CCX, and prepare listing text and screenshots.
- Review this rejected CCX against the attached Adobe rejection reasons.
- Review only the package and panel, with findings recorded in a report.

You can also drive the session through the CLI:

```sh
npm run review -- start --project /path/to/plugin --channel marketplace --mode dashboard
npm run review -- dashboard start
npm run review -- session next
```

Follow the next action and use the returned session directory with `--out` to resume a specific review. Set `--scope review` for an explicitly review-only session or `--scope fix` to authorize fixes. Use `--ccx /path/to/plugin.ccx` to select an exact release candidate.

## Review workflow

1. **Intake** — identify the plugin, candidate, target host, distribution channel, and review scope.
2. **Adobe guidance** — fetch current documentation and applicable Marketplace requirements.
3. **Source and package** — check source, manifest, and release inventory.
4. **Panel walkthrough** — explore safe UI paths and exercise project-specific workflows with a custom walk when needed.
5. **Fix and verify** — apply scoped fixes, rebuild, and replay the defect before closing it.
6. **Design and polish** — review spacing, typography, focus, contrast and state feedback.
7. **Listing** — prepare copy and genuine screenshots, with separate revision and approval decisions.
8. **Wrap up** — save the review report and outstanding release requirements.

![Numbered overflow finding from Adobe's InDesign starter sample](docs/images/marked-finding.png)

## Coverage and limitations

UXP Playground supports browser previews for Photoshop, Premiere Pro, InDesign, Media Encoder (beta), and After Effects (beta). The reviewer has been exercised end to end on actual Premiere Pro, Photoshop and InDesign plugin projects. Host API calls in Playground use simulated implementations, so the report records any native host behavior still awaiting verification. Adobe determines Marketplace approval.

The reviewer keeps documentation, findings and listing assets in a review session outside the plugin directory. By default, sessions are stored under `~/.uxp-plugin-reviewer`, with a private temporary directory fallback when necessary.

## Documentation

- [Skill instructions](.claude/skills/uxp-plugin-reviewer/SKILL.md)
- [Dashboard and session commands](.claude/skills/uxp-plugin-reviewer/references/session.md)
- [Panel walkthrough and custom interactions](.claude/skills/uxp-plugin-reviewer/references/panel-and-host.md)
- [UI design and polish checks](.claude/skills/uxp-plugin-reviewer/references/polish.md)
- [Marketplace submission requirements](.claude/skills/uxp-plugin-reviewer/references/submission.md)
- [Verification and real-plugin tests](VERIFICATION.md)

## Development

```sh
npm test
UXP_REVIEW_BROWSER_TEST=1 npm test
```

The browser suite uses the built Playground checkout and requires local loopback access. The latest full verification passed 14 tests, including browser, release, dashboard, and listing checks. Three independent real-plugin reviews also completed; see the verification log for the details.

## Credits and license

The workflow builds on UXP Assistant and Express Add-on Review. See the [attribution notice](.claude/skills/uxp-plugin-reviewer/NOTICE.md) and [MIT license](LICENSE). The example images use the official Adobe Photoshop and InDesign sample panels as reviewed in Playground.
