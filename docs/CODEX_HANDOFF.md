# Codex handoff • P3-ac54884 • internal only

**Lead, before assigning work** — read this file. Record `ACK P3-ac54884 | reviewed by <lead> | <disposition> | <open checks>`
in your internal plan. Put the first ACK for this ID in the next SPRINT update. Keep the game, changelog, test names
and captures out of owner-facing messages. Repeat intake for a new ID.

## Intake
Phase 1 landed in #381. Phase 2 landed in #382 and is included in #383. Phase 3 starts at ac54884 on
`codex/phase-3`. Check origin/main for this ID before scheduling. A local candidate is not a release.
Leave pending integration to Codex and the owner. Reconcile vNEXT entries with the current branch, run the
full suite on GitHub and verify the main deployment after any merge. Keep releases serial.

## What to try
At Skills → Lore open The ferryman’s box. Align each column with the pin count above it. Try listening to
a bad arrangement. The three restored airs tell one story. The encore reads the character’s existing lore.
There is no timer, inventory cost or loot. This should feel like finding a working object inside a field guide.
- UI and art — src/ui/ui.ts, ferrydialog.ts, ferryscene.ts and ferrybox.css. Keep the scene legible in silent
  mode. Reset scrambles the current air. Recall restores an earned solution, including after a reload.
- Design — src/ui/ferrybox.ts. Keep air order stable. A three-bit browser bookmark is shared by characters on
  this device and never grants power. Only complete airs persist. If storage fails, the current session still works.
- Audio — src/audio/ferrybox.ts. A single short buffer routes through the existing master. Stop on edit, hide
  and close. Keep the Music and Sound toggles, no autoplay. src/data/news.ts contains one in-game teaser.

## Independent critique by Codex
One review through six lenses. These are design judgments and scripted checks, not feedback from six people.
1. Newcomer — one turn solves the first air. Discovery is the weak link. Ask a fresh tester to find the box
   without directions after their first harvest. If missed twice, try a small mark on Lore before adding a popup.
2. Occasional player — losing a restored air after Reset was frustrating. Recall now costs one press. Partial
   turns survive closing the panel but not reloading. A device bookmark is enough while no progression depends on it.
3. Veteran — the last roll set needs nine turns along the shortest path. The encore reflects the strongest
   gathering samples. Test whether players hear the changed note after a new kind overtakes the previous leader.
4. Optimizer — each hint gives one exact correction. This makes the story accessible but bypasses deduction.
   Keep it optional and free. Never award currency, XP or tradable items for a browser-local completion flag.
5. Creative direction — preserve the dry bench payoff and the four passengers in the final carving. Resist a
   fourth generic air. First check how the tune sits against the hearth lute at night on phone speakers.
6. Critical QA — the scans are visual even in silence. Added written notes for the encore and a stationary
   boat in reduced motion. Check with a screen reader and physical touch devices before claiming full accessibility.

## Evidence and remaining checks
- 69 distinct targeted tests passed, including tests/ferrybox.test.ts. Each air has exactly one solution across
  512 offsets. Every offset matched its audio events. Tests cover clipping bounds, ties and refused storage.
- Client build and both browser modes passed. scripts/ferryqa.mjs follows the displayed clues in three fresh
  Chromium contexts. Extra 320 px blocked-storage and 812 px landscape reload checks passed locally.
- No physical device or human listening pass. The existing Vite chunk warning remains. See docs/QUALITY.md.
  Preserve phase 2 stable controls, label priority and touch gestures, and phase 1 restore and release safeguards.

## Follow-up for the orchestrator
- PRs #198 and #199 overlap work described in v0.151.0 and v0.131.2. Compare remaining code and tests before
  disposition. #200 overlaps an open Parties 5.0 item. Review against current interfaces before salvaging it.
  Do not merge old versions wholesale. All three were left open.
- Preserve current worktrees. Check actual commit IDs and pending changes before cleanup. Give one role
  ownership of each shared file per wave, especially game.ts, renderer.ts, and the roadmap.
- Next QA priority is simultaneous restores and writes on two devices during an interrupted connection.
  The browser test exercises local recovery. The networking tests use a fake transport.
