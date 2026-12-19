# UXP panel design and polish

Use the current Adobe UXP and target-host UI guidance. Start with the actual panel states, measurements, and developer comments. Walk the same states in light and dark at the declared minimum and preferred sizes. Use any additional size the panel claims to support.

## Automatic checks

- Record a numbered screenshot for blank panels, sideways overflow, hard-clipped or covered controls, unreachable dialog exits, misplaced close controls, oversized non-scrolling dialogs, and images that fail to load. Intentional scrolling and empty image placeholders are handled separately.
- Show smaller targets that crowd another interactive control, text under 11 CSS pixels, clipped text, and low contrast on a simple solid background as advisories. The 24 px target check and contrast measurements are accessibility review evidence. Host-controlled chrome, gradients, image backgrounds, and controls with no access to their internal rendering require inspection. [WCAG target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) · [WCAG contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
- Keep runtime errors and failed loads tied to the screen and the exact candidate. Replay reduced motion and keyboard interactions where they affect behavior.

## Design and polish pass

- Check focus order, visible focus, keyboard activation, accessible names on icon-only controls, and Escape and focus return for dialogs.
- Check target spacing, type hierarchy, long strings and localization, consistency of panel padding, and room for the primary action at the narrow size. Keep the visual system consistent with the host.
- Pair status color with a label. Give empty states a clear next action and place recovery messages beside affected fields.
- Check progress, cancellation, and repeat clicks on slow operations. Verify that reduced motion preserves all state feedback.
- Check the appropriate Spectrum control, text contrast, icon contrast, and dialog layout against the fetched host guidance. Apply Express-specific dimensions only to Express panels.
- On a review-only decision, record the screen, evidence, and suggested edit. On apply, make the scoped change, rebuild and recheck the candidate, replay the affected state, then run the full walkthrough.
