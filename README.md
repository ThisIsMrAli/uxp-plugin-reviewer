<div align="center">

# UXP Plugin Reviewer

### Find, fix and verify UXP plugin issues before release.

An open-source agent skill for Adobe Creative Cloud plugin developers. Review your manifest, source code, release CCX, interactive panel and Marketplace submission materials in one live session.

[![GitHub Actions](https://github.com/ThisIsMrAli/uxp-plugin-reviewer/actions/workflows/tests.yml/badge.svg)](https://github.com/ThisIsMrAli/uxp-plugin-reviewer/actions/workflows/tests.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-7c6cf2.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-5fa04e.svg)](https://nodejs.org/)

[Get started](#get-started) · [How it works](#how-the-review-works) · [Real plugin tests](#tested-on-real-plugins)

</div>

![Live UXP Plugin Reviewer dashboard showing a populated Photoshop sample panel, workflow progress, captured states and developer feedback](docs/images/dashboard.png)

*The actual local reviewer dashboard, running a Photoshop sample in UXP Playground.*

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

Clone both repositories into sibling directories:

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

You can also use it for a review-only pass or a rejected submission:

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

### Findings with evidence

<div align="center">
  <table>
    <tr>
      <th>Before · Measured overflow</th>
      <th>After · Repaired and polished</th>
    </tr>
    <tr>
      <td><img src="docs/images/marked-finding.png" alt="Numbered red annotation marking horizontal overflow in an InDesign panel" width="300"></td>
      <td><img src="docs/images/verified-finding.png" alt="The repaired InDesign panel with consistent spacing and readable wrapping" width="300"></td>
    </tr>
  </table>
</div>

Both captures come from the official InDesign panel starter during a real reviewer test. The defect was reproduced, the scratch source was repaired, and the panel was replayed across sizes and themes.

### Submission materials

The Marketplace step prepares a listing draft with name, subtitle, description, keywords, categories, version notes and reviewer instructions. It renders genuine panel captures at Adobe's required screenshot dimensions and validates image formats, size limits and required publisher fields. Copy and screenshots have independent approval and revision stages.

See [Adobe's Marketplace instructions](https://developer.adobe.com/uxp/guides/how-to/distribution/listing/) and the [submission reference](.claude/skills/uxp-plugin-reviewer/references/submission.md).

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
