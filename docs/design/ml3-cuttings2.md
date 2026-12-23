# ML3 slice 2 — adventurers and the Undercroft cuttings

Follow-up of ML3 in `loops.md` (v0.205.0, player-side). Goal: the goods go round the realm without the player, and the
player can join at any step. Branch `feat/cuttings2`.

## The loop (every step a real exchange, nothing scripted)
1. **Find.** `agentDelve`: every warden felled from depth 8 down may leave a cutting, at the player's odds
   (`cuttingChance`) x `AGENT_CUTTING_SHARE`. Hashed on leader + time (`agentRunSeed`), no rng stream drawn. A party
   deals them round, leader first. A solo delver may say so (`CUTTING_LINES`).
2. **Sell.** Surplus goes on the post by the ordinary `tradeAtPost` path.
3. **Raise.** Gatherers and casual folk of the crop's Cultivation level keep and bid for 1 cutting of each kind (2 with
   over 2000 g). While they work the rows, live or offline, `raiseCutting` turns them into their crops. The Tilled Field and
   `CROPS` are untouched. They may say so (`RAISED_LINES`).
4. **Brew.** `UNDERCROFT_RECIPES` are in `RECIPES`: alchemists (35) and cooks (40) buy the crop by the usual input bids.
5. **Use.** One in three of the deep delvers packs a tonic (depth 8+) and a stew (12+); a deep run uses up one of each,
   each taking `PACKED_EASE` off every floor's risk. Who has been to depth 8 keeps both for the Stair
   (`savesForStair`); others drink the tonic on a hunt like any other.

Bids on all six goods are held to `UNDERCROFT_CAP` (1.4x worth); the board's Needs never ask for them, and the shared realm,
where nobody delves yet, wants none (QA F1, F2). Without it demand ran the tonic to its 3x ceiling.

## The stall (2026-12-23, seeds 91 / 2212 / 7, four days of catch-up)
17-40 tonic bids and 18-46 stew bids stood unfilled. Tonics were brewed all along, but about two in three were drunk on
ordinary hunts, so the delvers' bids never closed. The stew waited for gloomroot: growers sat on their cuttings, one
raised at a time. Changed: deep delvers keep both goods for the Stair; every held cutting rolls (`raiseCutting`); and,
since tonics then piled up near the vendor floor, brewers skip the tonic while its price and best bid are both under
0.7x worth (`tonicGlut`). The cap stays. After: 1-8 tonic bids, 8-38 stew bids. Still open: rimebell stays near 200 g
(the sage tonic and the top healing potion pull it, and only 3-5 adventurers can pick it).

## Build plan
### Built (kernel)
- `src/game/cuttings.ts`: all of the above. `sim.ts` has one import and four one-line hooks, `dungeon.ts` three.
- `src/data/items.ts`, `recipes.ts`: the rows pushed on at the END of `MATERIALS` / `RECIPES` (order matters: old rows
  keep their index).
- `tests/ml3_cuttings2.test.ts`: find -> chat -> book -> player buys; the old-save case.

### Saves
No `SAVE_VERSION` bump. Belief and price rows are decoded against the `matKeys` list stored in the same save, never
against the running build's list, and `migrate()` fills a missing belief with the base value. Tested with a save cut
down to the shorter list. Nothing new is saved.

### Left (swarm tickets, wave 1, file-disjoint)
- **T1** `tests/ml3_cuttings2.test.ts`: the five `it.todo` scenarios.
- **T2** (done another way, 2026-12-22): nothing was recorded again. `tests/before-ml3.ts`, imported first by the five
  pinned files, takes the six goods and the four hooks out; all the old pins hold as recorded, which also proves that
  nothing but this slice moved the sim. The next feature that moves the sim on purpose can do the same.
- Wave 2, **T3** (`test-runner`): every other test file in batches. Only 60-odd of 369 were run against the kernel;
  expect a few seed-lucky stagings to move (as `qa-recent2` did).

### Decided (done: the row is in)
- `src/ui/ui.ts` `marketCommodities()` lists goods from a fixed table without these six, so the post does not show them
  unless the player already holds one (bag menu -> sell). One row is needed:
  `['The Undercroft', ['seed_undercap', 'seed_gloomroot', 'crop_undercap', 'crop_gloomroot', 'pot_undercap', 'food_lanternstew']],`

### Acceptance
Scenarios green, typecheck, build, diag prices between the vendor floor and 1.5x worth, full suite on GitHub.

## Not in this slice
Croft-guest swaps for cuttings; Needs or contracts that ask for the tonic; a goal that points the player at the loop;
crop sprites; gloomroot growers are few (Cultivation 40), so its crop stays scarce: a niche left to the player.
