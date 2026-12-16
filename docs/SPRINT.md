# Sprint board

The Producer's board for the current night (see docs/TEAM.md "Rhythm"). The first session of a night replaces the
content below with a new sprint; the last one (7:30) adds the retrospective.

## Sprint 2026-12-16 (night of Dec 15 → 16, America/Toronto)
No open player reports at planning time.

Goals (owner priority → role):
1. Ship the player-reports branch (owner request, roadmap top) → engine-programmer. *23:34 session*
2. Adventurers × map 6: a road to the croft with camps (4: adventurers × map) → world-builder. *23:34 session*
3. Perf 3j: label widths and ground light pools (3: performance) → engine-programmer. *23:34 session*
4. Polish: a UI/UX pass on the mobile visual checks the roadmap lists → ui-ux-designer. *23:34 session*
5. Pre-production: spec Outpost 2 (a second settlement, caravans between them) and one new skill, for greenlight
   by the critics panel → game-designer. *a later session*
6. Content: build the greenlit spec(s) → gameplay-programmer / world-builder. *later sessions*

## Shipped
- 23:34 session: v0.148.0 (goal 2, croft lane and camp), v0.149.0 (goal 1, player reports), v0.149.1 (goal 4, barter
  dialog on phones), v0.149.2 (goal 3, Perf 3j). All four passed the QA gate.
- 01:34 session (06:34 UTC): docs #239 (goal 5: Outpost 2 and Stonewright specs, both greenlit by the panel, see
  docs/CRITICS.md; reports script on REST), v0.149.3 (polish: dialog choices on phones, load-aware test workers),
  v0.150.0 (adventurers × map 7: croft guests and growers' rounds), v0.151.0 (Monsters 5.2: wild hurlers, split lane).
  All passed the QA gate.
- **Hand-off (goal 6):** branch `wip/stonewright` holds the Stonewright launch slice (spec tickets 1 + part of 2: skill,
  T1–T2 crags, stone goods, blocks and hones at the Workbench, hone edge; tests/stonewright.test.ts). Before it ships:
  rebase on main (its world gen `placeCrags` is also "step 24": renumber it step 25, after the hurler haunts), QA gate,
  `npm run shot` of a crag in 3D and 2D, and explain the simhash orders rise (3159 → 3602) or the diag. Not built yet:
  the Mason's Yard station, works, masons.
- 02:34 session (07:34 UTC): v0.151.1 (QA hunt over v0.148–v0.151: no defects, regression tests), v0.151.2 (polish:
  names and phone captions for icon-only controls), v0.151.3 (Perf 4b: profile, exact tonic lookups, curio wishes move
  on; the 3.7 s goal is still open, see Perf 4c). Goal 6: the Stonewright slice was rebased and hardened on
  `feat/stonewright` / `wip/stonewright` by a builder; it did not ship this hour (finished at the time box, no QA gate yet).
- **Hand-off (goal 6), updated:** branch `wip/stonewright2` (supersedes `wip/stonewright`) is rebased on v0.151.0 and
  complete: crags at world gen step 25 (kept HURLER_ROOM+1 off hurler spawners), masons among the adventurers (by id
  hash, no rng; live and offline), fighters buy and use hones, stone goods trade on the book; full suite and build
  passed on the branch; shots of a crag in 3D and 2D checked. Next session: rebase on main (v0.151.3 touched
  sim.ts tonic lookups and lore.ts), run the qa-tester gate, ship as a minor. Watch: hones settle near 3× base,
  `blk_slate` is slow-trading, econ5 test seed moved to 1_765_000_002 (explained on the branch).
- 03:34 session (08:34 UTC): v0.151.4 (polish: 3D contact shadows), v0.152.0 (goal 6: Stonewright launch, the hand-off
  branch shipped), v0.153.0 (adventurers × map 8: seed swaps and barter at the gate stall), v0.154.0 (goal 6: Outpost 2
  ticket 1, Scorchwell site). All passed the QA gate. Next for goal 6: Outpost 2 ticket 2 (factor, drift, purse),
  Stonewright 2 (Mason's Yard, hone supply).
- 04:34 session (09:34 UTC): v0.154.1 (polish: 3D station names on their own roofs, lamp shades), v0.155.0 (goal 6:
  Outpost 2 ticket 2, Scorchwell's Factor's Counter with drift and purse), v0.155.1 (Perf 4c: offline craft batching,
  merged adventurer orders). Three builders + three QA gates (all PASS); builders ran only their own test files and
  the container held. Next for goal 6: Outpost 2 haulers on the factor, Stonewright 2 (Mason's Yard).
- 05:34 session (10:34 UTC): v0.155.2 (QA hunt over v0.154–v0.155: no defects, regression tests), v0.155.3 (polish:
  Labels 2, board names on their boards, far-zoom names shrink), v0.156.0 (adventurers × economy: haulers at
  Scorchwell's factor, live and offline; money supply counts factor purses). All passed the QA gate.
- **Hand-off (goal 6):** branch `wip/stonewright2-yard` holds Stonewright 2 (Mason's Yard at world gen step 27, the
  Brindle Waystone work with courses and plaques, goal "First Course", masons lay blocks and bind hones while the hone
  pays, edge tooltip uses EDGE_ELITE_MUL). QA gate PASS on the branch (fixes: campsite kept in place with a 2-tile yard
  margin, Windows-safe emoji, perf3f reference, goal order, econ5 seed ..003). Next session: rebase on main (v0.156.0
  touched sim.ts with haulers, history.ts money supply), rerun the full suite (econ5 seed and simhash may move again),
  ship as v0.157.0. Watch: blocks trade ~2.7× base (spec 0.9–1.6×: lower the lay share), the yard's door sits in a
  Greenwood monster area, the Works panel and its phone layout were not visually checked.
- 06:34 session (11:34 UTC): v0.156.1 (polish: Labels 3, boards stand clear, buildings fade only when they hide the
  player), v0.156.2 (Perf 4d: cheaper offline trade bookkeeping, simhash unchanged), v0.157.0 (goal 6: Stonewright 2,
  Mason's Yard, Brindle Waystone and Fen Footing). All passed the QA gate. The `wip/stonewright2-yard` hand-off was
  missed at planning and rebuilt from the spec; it is superseded (Stonewright 3 roadmap line lists what to compare).
- Lesson: read the whole Shipped section (hand-offs) before planning.
- Lesson: four builders plus their test runs overload the container (load ~20, timeouts, OOM kills): builders should
  run vitest with --maxWorkers=2 and only their files, leaving the full suite to CI; the session overran to ~1h30.
- 07:34 session (12:34 UTC): v0.158.0 (goal 6: Outpost 2 ticket 4, the caravan road to Scorchwell and the Cracked
  Axle), v0.158.1 (polish: the works rise in the world, Stonewright ticket 5), v0.159.0 (adventurers × map 9: seed at
  the gate stall, offline swaps, growers sow saved seed). Three builders, three QA gates (all PASS), builders ran only
  their own tests (container held at 4 cores).

## Retrospective (07:34 session)
- **Shipped tonight:** 15 releases, v0.148.0 → v0.159.0: Outpost 2 tickets 1, 2, 4 and haulers; Stonewright tickets
  1–5; adventurers × map 6–9; Perf 3j, 4b, 4c, 4d; player reports; polish every hour (phones, labels, shadows, works).
- **Slipped:** Stonewright 2 shipped two hours late (hand-off missed at planning, then rebuilt); Outpost 2 tickets 3
  (Quartermaster, goal) and 5–7 (notice deliveries, factor/notice UI) are still open; Perf 4b's 3.7 s catch-up goal.
- **Panel playtest (critic-newcomer, critic-sim):** no RETHINK on the systems. KEEP: first-goal card, town names,
  croft lane and stall, factor drift and purse, haulers, masons and works. IMPROVE (now roadmap lines tagged
  `(critics)`): a crowded town and phone HUD (labels, 8-button grid, locked hotbar slots); new stations arrive
  without an introduction and use jargon (factor, drift, hone); the factor lane should act as a market signal and
  Scorchwell needs life beyond trade; the works must be seen rising (done in v0.158.1).
- **Lessons:** (1) read the whole Shipped section for hand-offs before planning (kept from 10:34); (2) three builders
  with --maxWorkers=2 and targeted tests keep the container healthy; the full suite takes ~9 min here, so run it once
  per PR at most and let CI be the gate; (3) next sprint, weight the newcomer findings: an intro pass for mid-game
  stations is worth a UI/UX goal.

