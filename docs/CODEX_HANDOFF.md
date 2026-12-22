# Codex handoff • P6-8bcf749 • internal only

**Lead, before assigning work** — read this file and docs/PLAYTEST_P6.md. Record
`ACK P6-8bcf749 | reviewed by <lead> | <disposition> | <open checks>` in the internal plan.
Add the first ACK to SPRINT. Keep all game details, filenames, logs and captures private.

## Intake
- Verify this ID on origin/main and check deployment of the merged revision before scheduling changes.
  Phase 6 follows #387 and incorporates #388–390. Phase 5 was not part of this assignment.
- Seven scripted play styles, no human panel. Read the report for observations and checks by profile.
  Preserve the two filtered views, focus through live refresh, readable phone rows and single-layer
  Escape. Pin and view choices stay in memory. No migration or gameplay tuning.
- QA owns the device pass. UI owns shared interaction code. Give one integrator responsibility for
  ui.ts, style.css and main.ts. Keep the browser regression in quick CI and the additional touch checks
  in extended QA. Keep previous backup, HUD, replay and engine protections in place.

## Open checks
- Small physical iPhone and Android with enlarged text, screen reader and first-time discovery.
  Listening pass for the box and new audio. Interrupted two-device restore/write. No home server used.
- Recheck R2.1 after S3.4a. P4 changed sim.ts and periodic live scans, market and renderer ownership.
  Preserve both changes. The optional single-worker test measured 2.38 ms p95 on this base against
  3 ms. Timing varies, keep thresholds intact. Earlier measurements are in the #387 handoff.
- Reassess older #198–200 against current interfaces before reuse. Keep other worktrees intact.
  Serialize releases and verify checks on the exact revision.
