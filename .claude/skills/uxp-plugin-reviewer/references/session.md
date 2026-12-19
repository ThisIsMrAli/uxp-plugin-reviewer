# Session and dashboard

The dashboard uses UXP Assistant's session runtime and page. The agent records progress, checks, captures, evidence, and results. The local dashboard sends answers and comments. The server joins them using per-question nonces. The dashboard has activity and findings, a versioned interactive Playground preview, state-specific notes and captures, and a listing tab. The only write to the plugin is authorized work performed by the agent using the project's tooling.

## Commands

Use the output path printed by `start`.

```sh
node scripts/skill.mjs session next --out "$review_out"
node scripts/skill.mjs session mode --set dashboard --out "$review_out"
node scripts/skill.mjs dashboard start --out "$review_out"
node scripts/skill.mjs dashboard status --out "$review_out"
node scripts/skill.mjs dashboard stop --out "$review_out"
node scripts/skill.mjs session show --out "$review_out"
```

Start in `chat` when the user chose it or cannot reach the local browser. Dashboard URLs carry a private token. Share the link only with the developer in this review. Open it manually if the server reports `opened: false`. A sandbox error calls for an approved local retry, including when status or stop cannot reach the existing dashboard. Use chat fallback when the developer chooses it.

| Step | How it settles |
| --- | --- |
| `prepare` | Session creation |
| `docs` | `docs` saves Adobe’s published indexes, or `sources --record` records a manual source check |
| `check` | `scan` completes. Report errors can remain outstanding |
| `preview` | `preview --approve` or `--reviewed` on the current scan, or `--skip --reason` |
| `fix` | Agent records a verified fix batch or skips for review-only scope |
| `design`, `polish` | Apply the individual review decisions and verify any edits |
| `listing` | Generate and approve Marketplace copy and screenshots, or record the selected distribution scope |
| `done` | `finish` |

```sh
node scripts/skill.mjs session step --id fix --status running --doing "Checking the export and cancel paths" --progress 2/4 --out "$review_out"
node scripts/skill.mjs session note --id r1 --screen "Adobe rejection" --text "Describe the behavior and what verifies the fix" --out "$review_out"
node scripts/skill.mjs session note --id r1 --status fixed --out "$review_out"
node scripts/skill.mjs shot --file "/path/to/evidence.png" --kind panel --label "Export confirmation in Photoshop" --out "$review_out"
node scripts/skill.mjs session step --id fix --status done --detail "Rebuilt and verified the affected surfaces" --out "$review_out"
```

## Decisions and comments

Publish decisions after evidence exists. A custom question can use `--title`, `--prompt` and two or three `--option "id:Label:Effect"` values. Use `--definition /absolute/path/to/card.json` when the card needs a stop option, screenshots, or other structured input. A recorded answer returns the associated step to running. Close the step only after applying the answer. The question ID must match the definition. Set `ends: true` only for an explicit stop option. Typical cards are `fixes`, `design`, `polish`, `listing`, `listing-review`, and `shots-review`. Skip unnecessary decisions when the developer already specified the scope.

```sh
node scripts/skill.mjs session ask --id fixes --title "Fix findings?" --prompt "The current review found two reproducible issues." \
  --option "apply:Fix both:Patch and retest" --option "report:Keep review only:Record both issues" --out "$review_out"
node scripts/skill.mjs session wait --id fixes --timeout 25 --out "$review_out"
node scripts/skill.mjs session answer --id fixes --value apply --out "$review_out"
```

Use `answer` only for the developer's actual chat response. In dashboard mode wait for the click. If a question is already pending, wait on that ID. Reopening an existing question preserves its nonce and answer. To intentionally open a new card after the old answer has been applied, provide a new definition or pass `--replace` with the updated text. On `server-down`, restart once. If the sandbox blocked the restart, retry in the approved local execution context. Keep the same card and stay in dashboard mode unless the developer chooses chat. No step or test passes just because someone clicked a choice. Update the step after completing the promised work.

Read `session comments` at preview and verification milestones. Use `session comment --id <comment id> --reply "<resolution>"` and a note for any unresolved change. Requests for a new feature or broad redesign need a scope decision before edits.

Keep test credentials out of chat, reports, question attachments, saved browser state, source files, and captures. Ask the developer to enter test credentials directly in the Adobe app or approved service test screen, then return sanitized evidence. They can enter Marketplace reviewer access in the appropriate portal field.
