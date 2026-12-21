# Codex handoff • P4-c7bb5fd • internal only

**Lead, before assigning work** — read this file. Record `ACK P4-c7bb5fd | reviewed by <lead> | <disposition> | <open checks>`
in the internal plan. Add the first ACK to SPRINT. Keep all game details, filenames, logs and captures private.

## Intake and ownership
Phase 3 landed in #385. Phase 4 (`codex/phase-4`) picks up the R2.1 p95 ticket in the P3-49aea59 ACK.
Check origin/main for this ID and the deployment of the merged revision. Keep the earlier release safeguards.
If present, **retest after S3.4a before scheduling another optimization pass**. The earlier engine ticket
and this work address the same symptom. Preserve both sets of sim.ts changes during integration.

## Findings and decisions
- A slow tick recurred every 20 updates. Separate the tail from average CPU share. The first profile
  implicated trading, but the periodic hunt and escort scans walked the entire population. In questboard.ts
  and allies.ts use the existing live pool for live tasks. Preserve save repair and offline processing.
  Keep solo roster order and all random draws. Revisit eligibility when live tiers are enabled.
- market.ts searches large books by runtime insertion sequence, verifies reference identity, compacts
  cancellation gaps and skips re-sorting when the price stays put. Preserve price-time ties, even with
  non-monotonic IDs. Creation time and owner of resting orders must stay immutable. Expiry skips a scan
  only when an indexed lower bound proves it safe. Never relax the local or CI timing limits.
- Removed strong references to the last market. Keep ownership of the indexes weak. The renderer also
  ties swing state to the agent object. sim.ts counts online agents without allocating a fresh roster
  for session and HUD checks. game.ts rejects distant targets before exact distance and tie checks.

## Evidence
- On 93964f1 the original optional test measured 5.68 ms p95. Three single-worker candidate runs measured
  2.42, 2.61 and 2.98 ms against 3 ms. Clock, scheduling and population vary. Recheck on quiet hardware.
- On c7bb5fd the baseline measured 4.86 ms p95. The rebased patch measured 1.87 ms p95.
  Both recorded 9,391 online at the end and means of 1.51 and 1.02 ms respectively.
- The deterministic 6 h + 48 h offline and 2 min live state fingerprint matched before and after on both
  bases (01db52c185ff4f9231f4851a8f3d45ffde274237). It omits telemetry. No schema or balance changes.
- In a separate 50k-order GC probe, all three sampled objects remained reachable on the first baseline,
  none after the change. This only tests those roots. See docs/QUALITY.md for reproduction and mobile stress.
- On the rebased patch all 19 tests in the five local stress and regression files passed with all four
  optional flags on, including 30 simulated days. Client, server and three Chromium views passed. With 4×
  CPU throttling the phone listener count stayed at 237 from cycle 25 to 100. This is emulation only.

## Follow-up for the orchestrator
- Checks still open from earlier phases: physical iOS and Android checks, a listening pass for the box
  and a simultaneous restore/write across devices during an interrupted connection. No home server used.
- Preserve P2 touch and label priorities, P3 optional local replay marks and P1 backup protection.
- Review older #198, #199 and #200 against current interfaces before salvaging any remaining work.
  Keep active worktrees intact. Release serially and verify GitHub checks on the exact PR revision.
