# The Keeping Pool (solo middle levels; world-builder)

## Pitch
1. In the Mirefen, by a Mirewort patch, a hauling frame leans over a round eye of black peat water where nothing rots.
2. Sink one bundle (hides, oak, vole haunches or moonbarley); haul it up on a later day as leather, planks, jerky or brew.
3. The longer it lies (1, 2, 3 days) the more it gives, and it never spoils: being away costs nothing.
4. But on the third day the rope is tugging: the Peatmaw has found your bundle, and comes up with it. Greed is a fight.
5. The first haul brings up somebody else's old knot, with a parcel and a slate that warns about exactly that.

Loops: draws on hunting (hides), logging, trapping and the Tilled Field; feeds leatherwork, woodcraft, food and
tonics, all tradeable. Levels 13-28. It repeats every day, or every third day for those who like a fight.

## Decisions
- **Choice without a panel**: the bundle you carry the most of goes down (ties: list order). The hover badge names it
  before the click. The very first click only looks, so nobody loses goods by surprise.
- **Yield** (base value in -> out on day 1/2/3): 4 hide 28 -> 30/90/120; 6 oak 66 -> 84/140/168; 3 haunch 45 ->
  48/96/144; 3 moonbarley 45 -> 52/104/156. Gain stays under 45 g a day: a courtesy beside a crafting session, no
  recipe undercut (one bundle at a time). 40 XP per day lain in the craft it teaches.
- **Peatmaw**: `spawnLoose`, level 20, `behavior: 'leap'` (the Fen Leaper's marked jump), speed 1.7 (a player outwalks
  it), `dmgMul` 0.7 (36.5 a blow). It comes up on an open tile 1-2 tiles from the player (`foeTile`, Rootgrubber too), and a leap
  that hits slides it 1.1 tiles off its victim (`behaviors.ts` `land`, `m.place` foes only). The
  goods are already in the bags, so running is a fair answer. One at a time; it sinks back when no living player is
  within 24 tiles. Not in `MONSTERS`: no spawner, no bounty, adventurers unaffected.
- **Save**: no new shape, no `SAVE_VERSION` bump. `places.n[id]` = bundle index + 1 (0 empty), + 100 once the knot has
  come up; `places.d[id]` = the day it went down. `POOL_BUNDLES` is saved by index: append only.
- **World gen**: step 30, its own stream, `PlaceDef.grove.step: 30`. Nothing before it moves; it keeps 12 tiles off the
  roads, so the road campsites are equal with and without it (tested); the simhash is unchanged. Any region with a Mirewort node can host the row.
- **Adventurers** do not use it in this slice (their simulation is untouched). Follow-up below.

## Build plan
Done in the skeleton (do not redo): `src/data/keepingpool.ts` (data and words), `src/game/keepingpool.ts` (all rules),
the row, kind and lore in `src/data/places.ts`, world step 30, one-line hooks in `game/places.ts`, `render/places.ts`
and `render/renderer.ts`, older tests that assumed the Bee Tree was last. The hooks stay small on purpose: a large
sibling release edits the same files. **Swarm tickets must not touch any shared file.**

### 1. Look (`src/render/keepingpool.ts`; W1.1)
Signatures are fixed: `poolRows(rope, frame)`, `poolSprite(rope, frame)`, `drawPoolGround(ctx, sx, sy, rx, ry, rope, t)`.
- `poolRows`: exactly 17 wide x 23 high, every row the same length, `.` = empty. Bog-oak gallows: left post x 2-3,
  rows 3-22, right post x 13-14, rows 5-22 (so it leans); a crossbeam from (1,3) down to (15,5), 2 px thick, light on
  its top row; a diagonal brace under each end of the beam, 3 px long; a moss tuft (3 px) on the beam's left end and at
  both feet; a wooden pulley 3x3 centred on x 8 right under the beam.
  - `slack`: the rope coiled on the right post (4 rows, x 12-15, rows 10-13, two rope tones alternating by row), an
    iron hook (2 px) hanging 3 px below the pulley.
  - `down`: the rope a straight line at x 8 from the pulley to the last row; no coil, no hook.
  - `tug`: the same rope, but from row 12 down it bows 1 px (frame 0 to x 7, frame 1 to x 9), and the pulley's middle
    pixel switches tone with the frame. Frames of `slack` and `down` are identical.
- Palette (in `poolSprite`): post `b #4a3626`, dark side `B #35261a`, beam light `L #6e5236`, moss `m #5e7a3a` and
  `M #7a9a4a`, rope `r #c8b080` and `R #a08a5c`, iron `i #5a5e66`, pulley `p #8a6a44`. Worked example:
  `render/places.ts` `lanternRows` / `lanternSprite`.
- `drawPoolGround`, in this order, every size from rx/ry only, no `Math.random`: (a) wet moss rim `rgba(62,74,38,0.55)`,
  an ellipse at 1.0; (b) black water `rgba(14,11,8,0.92)` at 0.84; (c) a brown sheen `rgba(92,66,34,0.35)` at 0.5,
  offset (-0.2 rx, -0.2 ry); (d) `slack`: one thin pale arc drifting with `t`; `down`: one ring from the centre growing
  0.1 -> 0.7 over 3 s and fading out; `tug`: three such rings a second apart over 1.2 s each, plus 3 bubbles as in
  `Renderer.hiddenGround`. Always `ctx.save()` / `ctx.restore()`.
- `poolBadge` stays as it is.
- Test file `tests/keepingpool-look.test.ts`: rows even and 17x23 in all states and frames; the three ropes differ;
  `slack`/`down` ignore the frame and `tug` does not; every letter used is in the palette (export it as `POOL_PAL`);
  `drawPoolGround` balances save/restore and passes only finite, non-negative radii (a stub ctx) for t = 0, 1.7, 1e6.

### 2. Test scenarios (`tests/keepingpool.test.ts`; W1.2)
Replace each `it.todo` by one test with the same title, using the file's `game`, `standBy`, `ready`. Do not change
`src/`; a failing expectation is a HANDBACK with the numbers.
1. What goes down: 1 hide bundle + 2 oak bundles -> oak; 1 + 1 -> hide; 3 hides only -> `need`, bags and
   `placeStage` unchanged.
2. Round trip `new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED)` after `sink`: same `poolState`; after a haul:
   stage 100 and no `d.mf_pool`. Delete `d.mf_pool` with a bundle down -> `days` 3, `ripe`. Stages 5, 99, 105, 250 set by
   hand -> `poolState` does not throw and `sunk` is null; then with a bundle in the bags `usePlace` returns `sink` and
   `poolState(...).sunk` is that bundle.
3. `sink`, then `g.sim.catchUp(2 * DAY)` -> `days` 2 (as in tests/firsthours6.test.ts, which calls `g.sim.catchUp`).
4. `g.p.hp = 0` -> `none`; standing 5 tiles off -> `far`; the bags unchanged in both.
5. Peatmaw: ripe haul, then sink and ripen again while it lives and haul -> still one, the same object;
   `g.hitMonster(m, 1e6, 'player')` -> dead, `peatmaw` null, the player's combat XP up; the next click with goods works.
   Another ripe haul, then `g.p.hp = 0` and `placesTick(g, true)` -> `peatmaw` null.
6. Two characters, set up as tests/qa_s33b.test.ts does: one sinks, the other's `poolState` is empty and can sink too.
7. `poolBadge` line: unfound contains `Click to look closer`; found and empty-handed `wants`; carrying hides
   `Click to sink 4 Rough Hide`; sunk today `back in`; day 1 `Click to haul up 1 Miretan Leather`; day 3 `tugging`.

### Acceptance
- `npx tsc --noEmit`, `npm run build`, the two pool test files, and `npx vitest run firsthours sunkchest realm2places
  s33b qa_1134 roadcamps goalmarker` green. Simhash equal to origin/main's.
- Shots at the pool, 3D and `?2d`, in the three rope states and by night: the frame reads as a hauling frame, the water
  as a hole of dark water, a tugging rope is told from a still one, no page errors. `--eval` staging: move the player to
  `world.approachTile` of the place whose id is `mf_pool`; after one `usePlace`-like click (or `__game.s.places.n ??= {}`), `__game.s.places.n.mf_pool = 1` and
  `__game.s.places.d.mf_pool` = `Math.floor(__game.now / 86400)` (`down`) or that - 3 (`tug`).

## Follow-ups (roadmap)
- Adventurers sink and haul too (they would move the simhash and need a coarse version offline).
- Realm 2.0: a `REALM2_PLACES` row for `mf_pool`.
- A second row for the Ashen Reach (27-44) with its own bundles, once the pool has proved itself.
