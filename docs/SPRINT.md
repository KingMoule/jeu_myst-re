# Sprint board

The Producer's board for the current night (see docs/TEAM.md "Rhythm"). The first session of a night replaces the
content below with a new sprint; the last one (7:30) adds the retrospective.

## Sprint 2026-12-19 (night of Dec 18 → 19, America/Toronto)
Open player report at planning time: #266 (desktop, menus overlapping on item hover), unfixed since v0.159.0.

Goals (owner priority → role):
1. Fix #266, tooltips stacking over each other and the panels (bug + UI polish) → ui-ux-designer. *23:35 session*
2. Parties that really work: N3 (goals follow the leader, formation, Stair companions, fight-then-leave, walk back)
   → gameplay-programmer. *23:35 session*; N4 (gold split, shared loot, summary, saved party) *a later session*.
3. Much more chat: N6, the chat director (budgets, threads between adventurers, partymates answer the player)
   → gameplay-programmer. *23:35 session*
4. QA: pin the two flaky tests (attune2, caravans4) and hunt in v0.161–v0.162 → qa-tester. *23:35 session*
5. Linked loops: the loops map and 3-5 missing links (owner request) → game-designer. *a later session*
6. N7 Needs v1 (requests on the contracts board), Save diet 2, Scale 3 budgets → *later sessions*
7. Content every stage + polish every hour (rotate graphics, sound, FPS, UI).

## Shipped
- 23:35 session (04:35 UTC): v0.162.1 (goal 4: flaky tests pinned, party hunt), v0.163.0 (goal 3: N6 chat director,
  town chat 8.2 -> 12.5 lines/min), v0.165.0 (goal 2: N3 parties in the field), v0.165.1 (goal 1: #266 tooltips flip
  instead of covering), docs (goal 5:
  docs/design/loops.md, loops L1-L15 and five missing links ML1-ML5 on the roadmap). Five builders, four QA gates
  (all PASS after small fixes); PRs ran CI in parallel and merged in order after docs-only rebases.
- 00:34 session (05:34 UTC): v0.168.0 (goal 7, content first hour: the pinion snare hand-off, its fragile catch-up
  test now asserts the real invariant; QA hunt on chat director + parties, no defects), v0.169.0 (goal 2: N4 party
  gold split, own loot rolls, recap), v0.169.1 (Scale 3 phase 0: budget tests, a save storage adapter, festival check
  O(n²) -> once), v0.170.0 (goal 5: ML2 mending kits). A Sound 5 builder was dropped: the local session shipped Sound 5
  in v0.167.0 meanwhile (check main before assigning polish). Four QA gates PASS.
- **Hand-off (content, first hour, done in v0.168.0):** branch `wip/pinion-snare` (a Workbench recipe, 3 Bramblekite pinions + a pine
  plank -> braided snare; v0.166.0 docs, news and tests on it) passed its own tests and the diag, but CI failed
  tests/qa_1034.test.ts "board eases" (cobalt drift 0.91, wants < 0.85 after a 2-day catch-up): the new recipe moves
  the offline trajectory. Next session: find why (haulers' cobalt sales offline?), fix the test's fragility or the
  cause, renumber and ship. PR #299 was closed unmerged.
- Next: N4 (party gold split, shared loot, summary, saved party), ML1 aftermath orders or ML2 mending kits, the frame's
  "walking back" mark. A local session claimed N7, the map 2 rework and R1.0 (#294) and shipped v0.164.0 (R1.0) meanwhile: leave
  its claims to it, and re-read main's version before numbering a release.
