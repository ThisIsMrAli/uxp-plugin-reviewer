# Adobe Marketplace submission

Use the current host listing guide, shared UXP listing guide, UXP distribution review guidelines, and Developer Distribution submission and branding criteria. Fetch them with `docs` and verify any missing or stale submission page through the live source before using it as a rule. [Shared listing guide](https://developer.adobe.com/uxp/guides/how-to/distribution/listing/) · [Premiere Pro listing guide](https://developer.adobe.com/premiere/uxp/plugins/distribution/listing/) · [UXP review guidelines](https://developer.adobe.com/uxp/guides/how-to/distribution/review-guidelines/) · [Developer Distribution review criteria](https://developer.adobe.com/developer-distribution/creative-cloud/docs/guides/submission/what-review)

[Submission workflow and publisher profile](https://developer.adobe.com/developer-distribution/creative-cloud/docs/guides/submission/overview) · [Adobe branding requirements](https://developer.adobe.com/developer-distribution/creative-cloud/docs/guides/branding-guidelines)

## Listing fields

- Public plugin name (45 characters), subtitle (30), description (5,000), at least one Adobe category, and support email (1,000). Give an English description and use accurate branding and feature claims.
- Optional tags (300 characters), plus help, privacy policy, and terms of service URLs (1,000 each). Check public links. Confirm purchase method as Free, Perpetual, or Subscription.
- For each version provide release notes, supported languages, and instructions for Adobe reviewers (1,000 characters each). Walk through the exact checked build, mention any sample files needed, and identify any restricted feature. Provide actual reviewer access through Developer Distribution when applicable.
- Confirm the Developer Distribution plugin ID matches the manifest in the uploaded CCX. Set `firstPublisherProfile` after confirming whether a profile exists. For a first submission, record the publisher name, website, description and logo. Confirm EU trader information when distributing in the EU. [Adobe packaging guide](https://developer.adobe.com/uxp/guides/how-to/distribution/package/)

## Files

- One required 1,360 × 800 screenshot, plus up to four optional at the same size. JPG or PNG, each under 5 MB.
- Three plugin card icons, 48 × 48, 96 × 96, and 192 × 192. JPG or PNG, each under 1 MB. Verify the logo is original and readable in dark mode. Use the publisher's approved brand artwork to export the three sizes. Keep any missing icon or placeholder in the handoff.
- Publisher logo for a first publisher profile, 250 × 250. JPG or PNG, under 2 MB.
- Up to five optional YouTube or Vimeo videos with captions of up to 255 characters.
- The exact checked CCX and its recorded SHA-256.

## Draft and approval

1. Run `listing --prepare` to create `listing/draft.json` and a verified capture inventory beside it. Fill the copy and known publisher facts from the checked build and confirmed user inputs. Describe independently usable features only. Leave missing fields blank.
2. Run `listing --json <draft.json>`. The dashboard Listing tab shows the copy and concrete field and asset issues. Ask `listing-review` where applicable. On revise, edit the draft, validate again, then reopen the card with `--replace`. Keep text revisions outside the shipping plugin.
3. For screenshots, follow [listing screenshots](listing-shots.md), then get the separate `shots-review` decision. Run `listing --complete` to save both decisions and preserve outstanding checks. Return the final JSON, screenshot paths, and report.
