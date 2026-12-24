# Tasks offered to Codex (Astra) · internal, spoilers inside

Proposed by the lead on 2026-12-22 at the owner's request. Each is independent, checkable by numbers, and away from the
files Claude's teams are changing. Take one at a time, on its own branch cut from `origin/main`; say so in
`docs/CODEX_HANDOFF.md` ("Taken: T3, branch, date") so that nobody doubles it. Rules: `AGENTS.md`. Never the owner's
server on port 8787. No limit of a test relaxed. Release serially, one PR per task.

| # | Task | Files it may touch | Done when |
|---|---|---|---|
| T1 | **Is a realm the same after a restart, at every size?** Your bench printed DIFFERENT at 5120 folk. Compare by ID what was in memory before the close, what is stored and what is reopened; name the first field that differs and why. | `scripts/r2livebench.ts`, a new test; a fix in `src/game/realm/` only as a proposed diff | a table by size (320, 1280, 2560, 5120), three runs each; a test that fails today if something is lost, or proof that only the print was wrong |
| T2 | **Play from far away.** A small local proxy that adds delay, jitter and loss (50, 120, 250 ms; 0, 1, 3 %) between a page and a trial server on a free port. Measure from a click to its answer for: walk, strike, gather, talk, buy, open a panel; reconnection after 5 s and 60 s of silence. | new `scripts/netsim.mjs`, new tests, a report in `docs/` | a table by act and network; the three worst acts named with file and line; no change to the protocol |
| T3 | **Hear without ears.** Render every sound and every ambience by place and hour with an offline audio context: loudness, peak, clipping, silence, energy by band, how much an ambience covers the important cues (being hit, a find, a call for help). | new `scripts/soundcheck.*`, new test with a loudness window | a table sorted by the worst; a check that runs in under a minute; no change of the sounds themselves |
| T4 | **One sheet of all models.** A page or script that lays out every creature, person, tool and house in 3D and in the classic view, same light, noon and night, with size in pixels, colours, voxel count and draw calls; two that can be mistaken for each other from afar are flagged by a measure of silhouette and colour. | new `scripts/modelsheet.*` | sheets in `shots/` (not committed), the list of the ten weakest models with a reason |
| T5 | **Large screens.** Every panel and the HUD at 1080p, 1440p and 4K, at browser zoom 80 to 150 %: overlap, clipped or tiny text, contrast under 4.5, targets under 24 px, keyboard focus lost or trapped. | `src/ui/*.css`, tests; `src/ui/townsfolk.*` only after asking the lead | before and after lists; no overlap or lost focus left; phone layout unchanged |
| T6 | **The slowest twenty test files.** Same assertions, less waiting: shared set-up, shorter stagings, no world built twice. Any test whose result leans on chance: force the luck both ways and make it certain. | `tests/` only | time of each before and after on the same machine; ten green runs of each; no limit and no assertion removed |
| T7 | **An interrupted restore.** Export, import and restore cut in the middle (tab closed, disk full, truncated or damaged file), on both kinds of save. | `tests/`, `scripts/qa.mjs`; fixes in `src/game/save.ts` only as a proposed diff | every cut ends with the old state or the new one, never between; a test for each |
| T8 | **The dedicated computer.** Rehearse the move described in `docs/SERVER.md` ("Two machines") on a clean Windows folder or virtual machine: install, copy the data, start with the computer, stop, update, go back. | `docs/SERVER.md`, `server/` scripts for start-up only | the steps as the owner will do them, in French, nothing assumed; what broke and how it was cured |

Order of value for the owner: T1, T2, T8, T3, then the others. Not offered, because a team is in it: `src/game/realm/folk.ts`,
the first lands, loot tables, skills, parties, `src/render/three/world3d.ts`.
