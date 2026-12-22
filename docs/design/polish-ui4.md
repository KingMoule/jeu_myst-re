# Polish UI 4: four small interface fixes (polish lane, 2026-12-22)

Owner: ui-ux-designer. Branch `feat/polishui4`. All four are a few lines each, so they are built in the kernel commit:
**no swarm wave**. No `SAVE_VERSION` bump. Edits in `ui.ts` and `renderer.ts` are kept minimal: feat/launch (#398)
lands first and changes both.

## Build plan
1. **The pinned skill is saved.** `settings.hudSkill?: string` (absent: follow the last skill trained). `savedPin(raw)` in
   `src/ui/skillrow.ts` turns anything that is not a known skill into "no pin". Unpinning removes the key. This replaces
   the "session-local pins" decision of PLAYTEST_P6 (roadmap, critics 2026-12-20).
2. **Phone toasts clear of the goal / quest card.** Ruling: while the card is up, toasts keep to the lane on its left, at
   the same height as before. The card's height varies with the quest, so a spot under it would move and cover the
   character. CSS only (`#hudright:has(> #goals[style*="block"]) ~ #toasts`, phone block); without the card, or with a
   sheet open, the earlier full-width rules apply.
3. **Off-screen marker.** `labelSpot` (`src/render/labelspot.ts`, pure) puts the label beside, above or below the arrow by
   the label's real width, clear of the disc, inside the screen, and off the HUD panels when it can.
4. **Chronicle headline.** `headName` (`src/game/chronicle.ts`) capitalises the two nameless parties ("An Absent
   Wayfarer", "A Departed Stranger") in headlines only. Stories, logs and chat keep the lower case (tests pin them).
   Headlines already printed in a save stay as they are.

## Tests
`skillrow` (save round trip, old save, unknown skill), `hudlayout` (the lane's rule), `labelspot` (every direction, four
screens, four widths), `chronicle` (headline and story), and the phone step of `scripts/qa.mjs` (toast against card).
