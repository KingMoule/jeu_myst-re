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
- Lesson: four builders plus their test runs overload the container (load ~20, timeouts, OOM kills): builders should
  run vitest with --maxWorkers=2 and only their files, leaving the full suite to CI; the session overran to ~1h30.
