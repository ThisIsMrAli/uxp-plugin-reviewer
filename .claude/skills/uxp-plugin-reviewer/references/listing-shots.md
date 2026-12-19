# Listing screenshots

Use the Express Add-on Review template bundled here and existing captures from the full UXP Playground walkthrough. Select captures where the plugin's real interface supports the written claim. Review layout evidence first. Choose real UI states with clean demo data, remove private information, and leave out errors and visibly broken states. Make the cover useful on its own. Add feature and workflow views when the plugin has distinct states worth showing.

`listing --prepare` writes `listing/captures.json` with clean captures for the most recent checked build. The agent can supply a `shots` array in the validated draft, or use `listing --render --json <shot-recipe.json>` for screenshot-only revisions:

```json
{
  "shots": [{
    "kicker": "Subtitle editor",
    "headline": "Edit an SRT file",
    "sentence": "Review subtitle text and timecodes in the panel.",
    "pills": ["SRT"],
    "captures": ["/session/preview/clean-a.png", "/session/preview/clean-b.png"]
  }]
}
```

The three available layouts are the cover, feature, and workflow from Express Add-on Review. Playwright renders the template and crops around its safe area to Adobe's 1,360 × 800 requirement. The script validates PNG dimensions and byte size. Inspect the exported files for clipped text, legibility, and accurate representation before opening the screenshot approval card. Use a shorter caption or a different verified capture if rendering reports a crop issue. A new render creates another revision. When the review cannot verify any capture after recovery, record the reason with `listing --skip --reason "<limitation>"` and finish the copy that can be verified. Keep original panel captures as review evidence.
