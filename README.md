<div align="center">

# UXP Plugin Reviewer

### Review, repair and verify your Adobe Creative Cloud plugins.

An open-source AI agent skill for UXP developers. Find functional and visual bugs, validate your source and shipping package against Adobe's current guidance, repair reproducible issues and prepare Marketplace submissions with evidence from one live review session.

[![GitHub Actions](https://github.com/ThisIsMrAli/uxp-plugin-reviewer/actions/workflows/tests.yml/badge.svg)](https://github.com/ThisIsMrAli/uxp-plugin-reviewer/actions/workflows/tests.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-7c6cf2.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-5fa04e.svg)](https://nodejs.org/)

[Install for Claude Code, Codex, Cursor or Gemini CLI](#get-started) · [Real findings](#real-findings-across-adobe-hosts) · [Workflow](#review-workflow) · [Project guide on UX Plugins](https://uxplugins.com/open-source/uxp-plugin-reviewer)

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

In Adobe’s [UI Kitchen Sink sample](https://github.com/AdobeDocs/uxp-photoshop-plugin-samples/tree/d937f1a/ui-kitchen-sink), **Vectorize Images?** appeared before anyone clicked **Open Dialog**. Its text ran through the City dropdown and its buttons covered the radio controls.

| Before · Overlapping controls | After · Panel repaired | Replay · Dialog opened |
| :---: | :---: | :---: |
| ![Finding 2 marks the dialog drawn across the City dropdown and radio buttons](docs/images/photoshop-dialog-before.png) | ![The repaired panel shows both dialog triggers and an unobstructed City dropdown](docs/images/photoshop-dialog-after.png) | ![Clicking Open Dialog displays a centered confirmation with both actions visible](docs/images/photoshop-dialog-replay.png) |

The agent fixed the dialog visibility, layout and navigation in the sample source. It then opened and dismissed the dialog at **six panel sizes in both themes**. Across **96 Playground states**, the reviewer found no remaining measured UI defects or advisories. All three captures above show the same 320 × 620 panel.

### InDesign · Find missing assets before packaging

Adobe's official [WebView sample](https://github.com/AdobeDocs/uxp-indesign-samples/tree/0536fb87cc743959211f2c4158653448b499bb5b/plugins/webview-sample) declares panel and plugin icons that are absent from its source tree. The reviewer identifies each affected icon and required density with the original manifest location and Adobe guidance.

![Real InDesign findings showing missing 1x and 2x panel and plugin icons](docs/images/manifest-findings.png)

The same review records whether the WebView bridge and host dialog can be exercised in the preview. This helps the developer resolve actual source errors while preserving host-specific verification requirements.

### Premiere Pro · Detect a stale shipping package

A working development build of a subtitle editor contained different JavaScript bytes from its release CCX. The reviewer caught the discrepancy, ran the project's seven tests, rebuilt and repackaged, and verified the replacement CCX with a fresh scan and panel walkthrough.

![Actual release-package finding marked fixed after the rebuilt CCX was rechecked](docs/images/package-rebuilt.png)

A separate functional walkthrough also detected silently skipped malformed input and a stale validation message. Both were recorded with their individual reproduction and verification state. See the [verification log](VERIFICATION.md) for the complete evidence.

## Get started

**Open your UXP plugin project in your coding agent.** Install the skill once, then start each review from chat.

### 1. Install from chat

Paste this request into your agent with file and network access enabled. Replace `<destination>` with the folder for your agent below.

```text
Install UXP Plugin Reviewer from https://github.com/ThisIsMrAli/uxp-plugin-reviewer.
Copy the complete .claude/skills/uxp-plugin-reviewer directory into <destination>/
and verify that uxp-plugin-reviewer/SKILL.md, scripts and references are present.
Check Node.js 20+, Python 3.11+ and Git. Set up UXP Playground from
https://github.com/ThisIsMrAli/uxp-playground for interactive previews,
install its dependencies and Playwright Chromium, and build it.
Show me the installed paths and flag any missing prerequisites.
```

| Agent | All my projects | Current project only |
| --- | --- | --- |
| [Claude Code](https://code.claude.com/docs/en/skills) | `~/.claude/skills` | `.claude/skills` |
| [Codex](https://developers.openai.com/codex/skills/) | `~/.agents/skills` | `.agents/skills` |
| [Cursor](https://cursor.com/docs/context/skills) | `~/.cursor/skills` | `.cursor/skills` |
| [Gemini CLI](https://geminicli.com/docs/cli/skills/) | `~/.gemini/skills` | `.gemini/skills` |

**Codex shortcut** · If you already have Playground, use the built-in skill installer directly in chat.

```text
$skill-installer Install https://github.com/ThisIsMrAli/uxp-plugin-reviewer/tree/main/.claude/skills/uxp-plugin-reviewer
```

### 2. Start a review in chat

Start a fresh session in the plugin project after installation. Pick your agent below.

**Claude Code** · Enter the slash command.

```text
/uxp-plugin-reviewer Review this plugin for Marketplace and open the live dashboard.
```

**Codex** · Type `$` to select the skill or paste the full request.

```text
$uxp-plugin-reviewer Review this plugin for Marketplace and open the live dashboard.
```

**Cursor** · In Agent chat, type `/`, select `uxp-plugin-reviewer`, then add your request.

```text
Review this plugin for Marketplace and open the live dashboard.
```

**Gemini CLI** · Ask for the skill by name.

```text
Use the uxp-plugin-reviewer skill to review this plugin and open the live dashboard.
```

### 3. Follow the live review

Inspect the running panel, change its dimensions or theme, and send feedback through the dashboard. Add a specific goal in chat to guide the review.

- **Audit only** — “Check the shipping CCX against the current build. Leave my source untouched.”
- **Fix and verify** — “Reproduce the reported bugs, fix them in source, rebuild and replay the failing steps.”
- **Prepare a listing** — “Capture populated panel states and draft the Marketplace listing. Flag any missing publisher details.”

<details>
<summary>Optional manual installation from a checkout</summary>

Use **Node.js 20+**, **Python 3.11+** and **Git**. Run these commands once in a directory where you keep developer tools. Playground powers the interactive preview and screenshot checks.

```sh
git clone https://github.com/ThisIsMrAli/uxp-plugin-reviewer.git
git clone https://github.com/ThisIsMrAli/uxp-playground.git
cd uxp-playground
npm install
npx playwright install chromium
npm run build
cd ../uxp-plugin-reviewer
```

Keep both checkouts in place. If Playground lives elsewhere, set `UXP_PLAYGROUND_DIR` to its absolute path in your agent’s environment.

Choose one command to link the skill. Replace `--global` with `--project "/path/to/my-plugin"` for a single project.

```sh
node install-agents.mjs --global --agent claude
node install-agents.mjs --global --agent codex
node install-agents.mjs --global --agent cursor
node install-agents.mjs --global --agent gemini
```

For all configured user directories, including Windsurf, Continue, Factory and Kiro, use `node install-agents.mjs --global`. Update linked installations with `git pull --ff-only` in the reviewer checkout.

</details>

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
