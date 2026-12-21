# Codex handoff • P2-d992838 • internal only

**Lead, before assigning work** — read this file. Record `ACK P2-d992838 | reviewed by <lead> | <disposition> | <open checks>`
in your internal plan. Have the scribe put the first ACK for this ID in the next SPRINT update. Keep game details,
logs and screenshots out of owner-facing messages. Repeat the intake when the ID changes.

## Intake
Phase 1 landed in #381. Phase 2 starts at d992838 on `codex/phase-2`. Check whether this handoff is on origin/main.
If pending, leave the PR to Codex and the owner. Avoid duplicate patches and coordinate the version before the next
release. If merged, verify checks for the final revision and the main deploy. Keep releases serial.

## What to preserve
- UI and art — six original SVG tiles, native buttons, stable HUD tooltip IDs and incremental cooldown updates.
  Mount once. Do not restore touchstart activation. Long press must show help without firing. Retain reduced motion,
  readable phone layouts and the gap above sheets. Check stacked messages and large text on a real phone.
- Rendering — maintain separate agent and delve ally branches. Check both renderers with one active and one downed
  ally. Keep the brighter ground bounce confined to daylight. Recheck the two wall faces and night contrast when
  changing lights. Fade whole labels at edges. Preserve priority and overlap behavior in the band index.
- QA — see docs/QUALITY.md. Keep browser captures private. Run one heavy job at a time locally. Full suite on GitHub.
  Retain phase 1 restore safeguards, backup rotation and exact-head release checks. No save schema change here.

## Local evidence
- In a seeded browser probe, 500 unchanged hotbar updates went from 500 replacements and 3,000 new tooltip IDs
  to zero of each. A synthetic 160-label layout took 1,632 box comparisons instead of 12,720 with all 160 drawn.
  Paired runs were refresh-limited at about 60 fps. No general frame rate improvement established.
- The maximum-width name no longer overflowed at 320, 360, 390 and 812 CSS pixels in Chromium. Mobile checks
  are emulated. Check actual iOS and Android touch, safe areas, and low-end graphics when hardware is available.

## Follow-up for the orchestrator
- PRs #198 and #199 overlap work described in v0.151.0 and v0.131.2. Compare remaining code and tests before
  disposition. #200 overlaps an open Parties 5.0 item. Review against current interfaces before salvaging it.
  Do not merge old versions wholesale. All three were left open.
- Preserve current worktrees. Check actual commit IDs and pending changes before cleanup. Give one role
  ownership of each shared file per wave, especially game.ts, renderer.ts, and the roadmap.
- Next QA priority is simultaneous restores and writes on two devices during an interrupted connection.
  The browser test exercises local recovery. The networking tests use a fake transport.
