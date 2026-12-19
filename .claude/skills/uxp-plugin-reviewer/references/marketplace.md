# Marketplace and distribution

## Current guidance

Run `node scripts/skill.mjs docs --out "$review_out"` on each new review. It pulls every published page in the shared UXP and target-host Adobe indexes, adds the core Marketplace sources, and retrieves Premiere Pro’s Adobe-published TypeScript declarations. A project or CCX manifest drives host selection. Pass `--host PS` or a comma-separated list if discovery is ambiguous. The downloader covers the Adobe-published UXP indexes for Photoshop, Premiere Pro, InDesign, Media Encoder and After Effects. Illustrator uses the shared UXP index. If the host has no supported index, verify its docs manually.

Read the freshness counts and each index status. `complete` means the matching index was fetched and its listed pages and expected declarations were saved fresh. A partial download lists stale and failed sources. Use the existing library within a review instead of downloading again after edits. To retry a limited run, extend the deadline with `--budget 240` or download the key sources through the web tool. If a live page conflicts with a cached requirement, use the current applicable source.

```sh
node scripts/skill.mjs docs --out "$review_out"
node scripts/skill.mjs find "executeAsModal" --host PS --out "$review_out"
node scripts/skill.mjs find "marketplace host CCX" --out "$review_out"
```

Raw indexes, page Markdown, source URLs, freshness, and a limits index are under the session’s `docs/` directory. Use `sources` for the canonical review links. When checking through the web tool, use `sources --record /path/to/sources.json` with an array containing one object per page with `id`, `url` and `freshness` (`fresh`, `stale` or `failed`). Optional `error` explains the limitation. If reusing an existing local library, record the sources consulted and their actual freshness with the same command so the final report retains their provenance. Simply marking the docs step complete skips this record. If neither route is available, record the specific blocker with `docs --skip --reason` and continue the independent checks. See [Extract and apply rules](review-rules.md) for the rule record. [Adobe Marketplace review guidelines](https://developer.adobe.com/uxp/guides/how-to/distribution/review-guidelines/) · [Manifest reference](https://developer.adobe.com/uxp/guides/explanation/concepts/manifest/) · [Adobe packaging](https://developer.adobe.com/uxp/guides/how-to/distribution/package/)

## Source and package checks

- Scan the shipping manifest and CCX. For UXP Assistant projects, the reviewer can use the original starter snapshot from the matching creation session. Pass `check --baseline /path/to/baseline.json` if it is stored elsewhere. Workspace compiler output and source patterns support investigation. Compare with the shipping bundle and actual behavior before calling them release defects. Run `scan --manifest` or `scan --ccx` again when the candidate changes. A build script or a portal filename is not evidence of a new release. Confirm the exact artifact path, version, ID, and SHA-256 before handing it off. Multi-host development manifests may be arrays. Verify a separate CCX per intended host and add a separate review session for each shipping artifact when needed.
- Compare the effective host/minimum version and API floor against the Adobe target docs, including version-gated features and host-specific build or runtime constraints. Trace each command and panel ID into registration. Compare permission declarations with calls that use network, storage, clipboard, process launch, WebViews, and imports. Decide which broad permissions are genuinely needed. Review source and generated output where bundling changes the result.
- Trace local HTML, script, CSS, images, fonts, WebViews, localization files and native dependencies. The inventory checks the root manifest and literal entry dependencies. Verify dynamic assets and runtime APIs separately. Check package hygiene for dev tools, debug UI, source maps, credentials or irrelevant files. Inspect Hybrid layouts, signing, notarization and platform coverage. Record any OS or host behavior outside the browser walkthrough.
- For Marketplace, confirm the Developer Distribution ID and current submission guidance. For direct or enterprise distribution, confirm the channel-specific ID, entitlement model, delivery and update path. Document the resulting delivery and update instructions. [Adobe distribution overview](https://developer.adobe.com/uxp/guides/how-to/distribution/overview/) · [Adobe installation](https://developer.adobe.com/uxp/guides/how-to/distribution/install/)
- For a rejection letter, match each reason to an independent note and a test that can close it. Include the failing version and the fixed version in the retest. Cover the remaining ordinary review checks after addressing the cited reasons.

### Optional source lint

If the project already uses `eslint-plugin-uxp-lint`, run its installed `uxp-lint` command from the project root and point it at the checked manifest. For example, run `uxp-lint . --manifest dist/manifest.json --format json --output "$review_out/uxp-lint.json"`. This adds manifest-aware checks for API versions, permissions, Photoshop modal handling, and unsupported HTML, CSS, and web APIs. Keep findings tied to the rule and exact source location. Trace starter helpers and look for the path in the shipping bundle before treating a lint diagnostic as a release defect. [UXP ESLint documentation](https://github.com/ThisIsMrAli/uxp-eslint)

## Listing

Use [Adobe submission fields and assets](submission.md) for the required forms, dimensions, and file types. Use [listing screenshots](listing-shots.md) for the capture, rendering, and approval loop.
