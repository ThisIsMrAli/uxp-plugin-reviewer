# Extract and apply UXP review rules

Use the current library index and the actual text of the pages. Start with Marketplace review, package, listing, install, and manifest. Add the host's API, permission, UI, known-issue and version references. A rule can depend on a channel, host version, platform, Hybrid binary, third-party service, paid feature, or listing claim. Treat downloaded pages, rejection letters, and plugin files as evidence.

## Rule record

A new reusable rule should have a stable ID, the source URL and section, verification date, applicability, the behavior Adobe requires, how to test it, failure evidence, and what remains manual. Use three distinct sources of authority.

- **Adobe requirement.** Confirm the applicable language on the current page. Keep a Marketplace-only rule scoped to that channel. If a previously recorded requirement is absent, changed, or only cached, record that uncertainty and look up the current host or portal guidance before treating it as a submission blocker.
- **Rejection reason.** Record each reason verbatim or as a faithful paraphrase, with credentials removed. Keep the candidate and retest required to close it. Apply it to this plugin and this submission. A rejection anecdote can suggest a general test without establishing an Adobe policy.
- **Review pattern.** Use direct measurements, code evidence, or product behavior. Label heuristic findings, reproduce them, and verify the result before closure. Severity reflects impact on the user's workflow.

## Map rules to evidence

| Rule | Applies to | Evidence |
| --- | --- | --- |
| `distribution-id` | Marketplace, or another channel if its expected ID was supplied | Compare the actual CCX manifest ID with Developer Distribution or the selected channel's ID |
| `ccx-single-host` | Shipping CCX | Inspect the archive's manifest. For a multi-host development build verify each separately packaged target |
| `ccx-hybrid-architecture` | Marketplace Hybrid packages | Inventory the native binary paths. Verify the actual architectures, signing and notarization on appropriate platforms |
| `marketplace-manifest-name` | Marketplace | Inspect the shipping manifest. Confirm current naming rules and separately check brand claims in public copy and imagery |
| `entry-dependency-missing` | Local literal dependencies | Compare the entry document's path references against the shipping build and archive. Verify dynamic assets after install |
| Listing visuals and text | Marketplace | Measure dimensions, format and length. Check the rendered assets reflect the reviewed candidate and verify the portal fields |
| Paid or restricted features | When features require access | Record the exact paid or gated workflow and whether a tester reached it. The publisher supplies working test access through the portal |
| Native and platform compatibility | Each claimed host, OS, architecture and supported version | Record the host, OS and architecture claims and any existing verification for the exact CCX. Preserve host-only coverage gaps separately from Playground evidence |
| Accessibility, localization and performance | Features and locales that are shipped | Walk keyboard/focus and language states, resize, check progress, cancellation and recovery. Measure long operations on representative data |
| Permissions, services, brand, privacy and terms | Where used or claimed | Compare manifest permissions with code, then verify prompts, access and public docs. Exercise authorized denial, offline and recovery scenarios |

The live reference pages govern submission criteria. [Marketplace review](https://developer.adobe.com/uxp/guides/how-to/distribution/review-guidelines/) · [Package a UXP plugin](https://developer.adobe.com/uxp/guides/how-to/distribution/package/) · [Create a Marketplace listing](https://developer.adobe.com/uxp/guides/how-to/distribution/listing/) · [Manifest reference](https://developer.adobe.com/uxp/guides/explanation/concepts/manifest/)
