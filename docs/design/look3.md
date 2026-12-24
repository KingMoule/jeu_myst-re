# Look 3: blows, the wild at night, ground and mountains, flasks

Owner: technical-artist. Night of 2026-12-24, tickets to be built 03:00 to 06:00 on the builders' branch, which takes
`feat/j-fps` in first. It answers `docs/look/weakest.md` 2, 3, 4, 5 and 15. Every number below was drawn and looked at on
this branch before it was written down, unless it says "not tried".

## 0. How to work from this

- **The hard parts exist.** The pure modules are on `feat/j-look3` with their tests: `src/render/blows.ts`,
  `src/render/groundblend.ts`, `src/render/crag.ts`. The wiring that made the pictures is on the local branch
  **`feat/j-look3-proto`**, rough (`any`, a debug switch `window.__np`). Read it with
  `git diff feat/j-look3 feat/j-look3-proto -- <file>` and do it again cleanly by hand: never merge or cherry-pick that branch.
- **Nobody chooses a number.** A table is changed only where a ticket says how. A thing that does not fit: stop and report.
- Rules of every ticket: `src/game` and `src/data` untouched; no per-frame allocation (reuse one object, no closures in a
  loop over bodies); `this.calm` (reduced motion) shows no new movement; 3D and classic 2D both; commit on the branch.
- Before and after, one agent with the browser lock: `npm run look -- --out l3-before` once at the start, then
  `--out l3-<ticket> --against l3-before --only <families of the ticket>`. Read `changed-*.png` first.

### Tickets, waves and files

| Wave | Ticket | Owns | Touches voxel, mixed, grass or the instancing? |
| --- | --- | --- | --- |
| 1 | **S1** blows wired | `renderer.ts`, `bodylang.ts` + `tests/bodylang.test.ts` | no |
| 1 | **N1** moonlight on what stands | `three/world3d.ts`, new `tests/moonrim.test.ts` | **yes, beside it**: the shader of the instanced and batched material (`withTintGlow` in world3d.ts); not voxel.ts, mixed.ts, grass.ts, nor how instances are filled |
| 1 | **S2** the bench's blows | `scripts/lib/look/motion.ts`, `families.ts`, `scripts/lookbench.mjs`, `docs/LOOKBENCH.md`, new `tests/lookmotion.test.ts` | no |
| 1 | **P1** flasks, the rest | `tests/icons.test.ts`, `docs/design/look2.md` | no |
| 2 | **G1** borders and mountains, painted | `renderer.ts`, `groundedge.ts`, `debris2d.ts` + `tests/groundedge.test.ts`, `tests/debris2d.test.ts` | no |
| 2 | **G2** mountains, raised | `three/world3d.ts` (`buildChunk` only) | no: terrain chunks are plain meshes |
| 3 | **V** look at the lot | nothing (a judge's pass) | no |

Four builders in wave 1, two in wave 2. G1 and G2 must ship together (paint and mesh share the cut corners). `crag.ts`,
`blows.ts` and `groundblend.ts` belong to nobody: they are finished.

**Cut first, in this order:** G2 with the crag half of G1 (the borders stand alone), then P1, then S2. S1 and N1 stay.

## 1. S1: blows that read as blows

**Weak today.** People have no wind-up at all, creatures lean back 0.15 for 0.24 s, and a blow is one pixel or two for 0.16 s.

**The shape of every blow**, `left` seconds before the damage and `since` after it (`stage()` in blows.ts):

| Part | When | Curve |
| --- | --- | --- |
| drawing back | the first 7/10 of `wind`, never more than 0.4 of the time between two blows | smoothstep 0 to 1 |
| held | the last 3/10, until the damage lands | still at 1: the pause is what the eye reads |
| thrown | `in` seconds from the landing | ease out, from fully back to fully thrown |
| stopped | `hold` | still at 1 |
| brought home | `out` | (1 - v) squared |
| given up | the quarry gets away | let down at 8 a second (`Gait.back` remembers it) |

The damage lands when it did: `stage` only reads the timers. The tables `ARMS` (sword, axe, staff, bow, bare hands) and
`BODIES` (pounce, smash, hop, swoop, whip, arm, spit) hold every number; `bodyBlow(look, ranged)` picks a creature's.

**Wire it in renderer.ts** (see the proto diff):
1. One `blowSt = newStage()`, one `blowK: Blow`, and `blowOf(what) = mixOf(this.blowK, this.blowSt, what)`.
   `personBlow(gait, held, left, since, every)` sets both; true while `back + hit > 0.001`. It must run for each body before
   anything reads `blowOf`, and `weaponOverlay` is called for that same body before the next one's.
2. `drawPlayer`: `every` is `interval`; `left` is `g.atkTimer` only while the foe is within `stats.range + 0.6 + size * 0.3`,
   else `Infinity`. While blowing: pose lean `+ face * lean`, `grow(pose, grow)`, lift `+ blowSt.lift`, the step along the
   line to the foe (`step`, the old `push` of 0.1 goes), the weapon's phase is `swing`. The old `strikeK` effort is not added on top.
3. `drawAgent`: the same with `rt.timer` and `rt.stats.atkInterval`; `left` only when `rt.target`, `rt.path` is empty and the
   target is in that same reach (`size ?? 1`). Not when `plain`, resting, or on a delve without `rt` (as today).
4. `weaponOverlay`: for a kind in `ARMS`, the hand goes `raise` up and `face * reach` forward. The arrow of a bow, while
   `blowSt.back > 0`, slides back along its shaft: `back += 2.5 * blowSt.back * (flip ? 1 : -1)` pixels (not tried).
5. `drawMonster`: `stage(bodyBlow(look, ranged), ...)` replaces `windUp`, the 0.12 step back and `monsterLunge`'s own curve;
   the time between blows stays `(boss ? 1.3 : 1.6) * (elite.atkMul ?? 1)`. `left` is given on today's condition (target, no
   crouch, not `midMove`, `reaches`), a ranged creature needing no reach. The step is `step * m.size` towards the target, or the
   way it faces. The picture is GATHER while `walk.back > 0.25`, STRIKE for `in + hold` seconds (a boss twice that), HURT as today.
   Lunge and step never pass 0.8 of the distance to the target's middle.
6. `dust` (smash): `stepDust(m.x + step, m.y, m.size)` once, on the frame `since` first passes `in`, in view only.
7. `windUp` and `WIND_UP` stay in bodylang.ts: `tests/blowwire.test.ts` and `qa_trio` hold the wire to them.

**Not seen yet:** the sword's draw-back in `ARMS` was made stronger after its last picture (16 in 3D, 38 in 2D before that). If it
is still under 20 in 3D, set its `back` swing from -0.6 to -0.8, nothing else.
**Must show:** on `motion-3d` and `motion-2d` (S2) no row under 20 in `back` or `blow` but the bow's `blow`; the wound and the
thrown figure are told apart from their black shape. No weapon through its own head. `creatures` and `characters`: only
`attack` and `strike` cells change.
**Tests:** `blows bodylang strides weapons blowwire qa_y_looks qa_trio`. **Time:** `npm run prof -- --scene busy --cpu 4
--secs 6 --warm 4 --top 20` before and after, `drawMonster` and `drawAgent` within 3%.
**Cut first:** 6, then the arrow of 4.

## 2. N1: the wild at night

**Tried and dropped:** a pale pool on the ground under each figure (strength 0.12 and 0.22) moved nothing: lost by night
38.2% before, 38.6 and 38.0 after. The ground is not what is missing, the figure's own edge is.
**What works:** the moon catches the tops and the left sides of what stands still or walks, and nothing of the ground nor of the foliage, so the
night stays as dark and each body gets a lit edge.

| `MOON_RIM` | creatures lost by night | over half lost | plants and trees | over half lost |
| --- | --- | --- | --- | --- |
| 0 (now) | 38.2% | 11 of 42 | 48.0% | 25 of 47 |
| 0.10 | 39.9% | 7 | 46.2% | 23 |
| 0.18 | 37.4% | 5 | 44.3% | 17 |
| 0.26 | 34.3% | 3 | 43.3% | 18 |
| **0.36, use this** | **31.6%** | **1** | **40.7%** | **15** |

(Standing figures of `creatures-3d-night` without the large ones; trees and plants without the places.)

**In world3d.ts:**
1. `withTintGlow(mat, u)`: `u` gains `uMoon?: { value: THREE.Vector3 }` (default a shared zero vector `NO_MOON`). In the
   vertex shader, at the end of the `color_vertex` block:
   `vMoon = uMoon * (0.35 + 0.65 * tintBase) * (0.55 * max(normal.y, 0.0) + max(-normal.x, 0.0));` with `varying vec3 vMoon`.
   Fragment: `outgoingLight += vTintGlow * uGlowK + vMoon;`. The cache key stays one word for all: `'tint-glow'`.
2. One `moonU = { uGlowK: this.glowU.uGlowK, uMoon: { value: new THREE.Vector3() } }`, given to `spriteMat` and `mixed`
   only. **Not to `swayMat`, `mixedSway` or `grass`**: what the wind moves (trees, bushes, tufts) stays the dark the lit figures
   stand before, and a tree does not change as it goes see-through. The numbers above were taken so.
3. Where `uGlowK` is set each frame: `uMoon.value.set(0.55, 0.72, 1).multiplyScalar(delve ? 0 : MOON_RIM * night)`.
   Export `MOON_RIM`. It takes no allocation, no draw call, no triangle.
4. `three/voxel.ts` keeps a `normal` on every model (after `feat/j-fps` too, as normalised bytes): nothing to do there. A model
   turned about the vertical takes its own left side: accepted.

Classic 2D has no such shader and is judged legible already (its figures have dark outlines): nothing there.
**Must show:** `creatures-3d-night` and `plants-3d-night` at or under the numbers above; every `-day` sheet unchanged
to the pixel; no rock or ore reads as snow. `scenes` night `bright`: if it goes up by more than 2, take 0.30 and say so (not measured).
**Tests:** `tests/moonrim.test.ts`: the patched vertex and fragment sources hold `uMoon` and `vMoon` exactly where asked (call
`onBeforeCompile` with a stub shader, as tests of `withSway` do), and a material without `uMoon` gets a zero vector.
**Cut first:** nothing; it is thirty lines.

## 3. G1: borders in curves, mountains of stone (paint)

**Weak today.** `blockKind` only roughens two rows of a border between two *kinds*; two shades of one kind (heath and moor,
steppe and meadow) meet on the bare tile line, and a mountain is one brick pattern for every land.

**The border** (`blendAt`): each 2-pixel block asks the four tiles round it, the nearest the loudest, from a point pushed up to
0.45 tile by a noise 2.7 tiles long and 0.09 by its own dice; the ground with most of the say is painted. `ids[i]` is
`kind * 0x1000000 + colour` for a kind in `SOFT`, -1 for anything else; in 3D water counts as sand, as `bedAround` has it.

**In renderer.ts:**
1. `paintChunked`: fill `ids` (one `Float64Array(9)`) for each tile; when `mixedTile(ids)`, a block's kind and colour are those
   of `ids[blendAt(...)]`, its grain `tileAmt` of that kind. `raggedTile` and `blockKind` are no longer asked here.
2. `chunkSteps` (the solo map): the same, `ids` being the kind alone.
3. Damp sand, lava crust, kerbstones, haze, towns: as they are, after it.
4. `groundedge.ts`: delete `blockKind`, `raggedTile`, `RAGGED`, `SEED_RAGGED`, `SEED_TIE` and their tests once nothing imports them.
5. **Mountains**: rock is `T.WALL` on ground that is not `safeAt` and not on a delve; walls of a town keep their bricks. For a rock tile:
   `depthOf`, `cuts`, `drop` (bits 1 west, 2 south, 4 east, 8 north, set where the neighbour's depth is less). A block that
   `bareAt` lays bare takes the first soft ground found in the order south, west, east, north, then the corners. For any other the
   stone is blended as the ground is: `rocks[i]` is `stoneOf(look)` as a number, plus 0x1000000 in a cold look (snow, frost, tundra), -1 for
   what is not rock, and `blendAt(rocks, ...)` picks. It is shaded by `cragAmt(depth, drop, cold, !ground3d, ...)`; 9 means `SNOWY` with a
   grain of ±0.03. In the classic view a block that `rimAt` names is -0.45: the outline goes round the cut corners. The dark
   strip of 3 pixels at a wall's foot stays for walls only. On the solo map the look is `soloLook(w.zoneAt(x, y))`.
6. `chunkReady` reads one tile round a chunk; rock reads two more: widen its four corners to 3 tiles.
7. **Peat** (`tileAmt`, T.SWAMP): the dark patches are whole tiles today. Dark where `n > 0.6` and
   `valueNoise((x * 16 + px) / 23, (y * 16 + py) / 17, 3) > 0.6`.
8. `debris2d.ts`: rubble and its seam only under the part of the foot that is not cut: from `cut[1] * 16` to `16 - cut[2] * 16` of
   `cuts(rock, x, y - 1)` (seen without it: black dashes hanging off the slope).

**Must show:** `lands-3d-day` B, C, D and `lands-2d-day`: no border along the tile grid for more than a tile; roads as wide and as
whole as before. H and L: no bricks, faces and cracks of the land's own stone, white high ground in L. No seam on a chunk's edge.
(Pale square patches on a mountain are `hazeTile`'s, the lands not yet woven in: not yours.)
Since then: `hazeTile` leaves its grain off a mountain in 3D (flat veil only), and in 3D veils the bank inside a water
tile down to the waterline (`overWater`), as the land beside it.
**Tests:** `crag groundedge groundlayer townground litter`-named files, and one new case in `groundedge.test.ts`: two neighbouring
chunks painted apart agree on their shared border. **Time:** a chunk's paint (`chunkSteps` run to its end, 40 chunks of land D,
the middle one; 3.2 ms here with all of this in, not measured without) at most 25% over before; over that, skip `blendAt` for tiles whose nine ids are the same first (`mixedTile` does).
**Cut first:** 5, 6 and 8 (with G2).

## 4. G2: mountains that rise

A rock tile's top stands by its depth: 0.60, 1.12, 1.65 tiles as seen, the first two 0.2 higher and the inside 0.35 or 0.7 higher
where a slow noise says so: ledges and blocks several tiles wide (dice for each tile drew a grid of lines). Never steeper than one tile a
tile, so that it hides no more of what lies behind than the slab of 0.70 did (a test holds it). Its outer corners are cut:
whole when it is the tile's only one, else half, so a flight of stairs reads as one slope.

**In world3d.ts `buildChunk`:** where a tile is rock (the rule of G1.5), `cragMesh(rock, topOf, x, y, tri)` gives its triangles;
`topOf` is `cragUnits(cragTop(depth, x, y))` for rock, else `blockHeight`. A corner (u, v, h, foot) becomes
`[x + u, h, y + v, u0 + (u1 - u0) * u, v0 + (v1 - v0) * v, foot ? WALL_FOOT_AO : 1]`; sides are shadow casters, the top and the
bare ground are not. `nb` of the other tiles uses `topOf` as well. Work out `topOf` once a tile into a `Float32Array((CHUNK + 2) ** 2)`
before the loop. The chunk box of `ensureTerrain` is 4 high: enough (2.35 tiles are 2.8 units).

**Must show:** H and L of `lands-3d-day`, and the far zoom: terraces with a lit top and a dark face, a sloping foot, no hole, no
light through a cut corner, the shadow of the rock on the ground. `scenes` triangles up by under 1%.
**Tests:** `crag groundlayer`, `realm`-view tests that build chunks. **Cut first:** the cut corners (give `cuts` zeros, in G1 as well).

## 5. S2: the bench sees blows

`scripts/lib/look/motion.ts` is on the proto branch and works. Bring it over with `export` on `figures` and `Subject` in families.ts:
1. Register `motion` in `FAMILIES`, in lookbench.mjs's `DRAWN` and its help line, both views; default runs include it.
2. Rows: sword, axe, staff, bow, bare hands, then wolf, boar, slime, toad, golem, bear, imp, wraith, husk, bandit, serpent, troll,
   raider, kindlehound, crab, stag. Columns: -0.6, -0.16, -0.03, +0.04, +0.1, +0.2, +0.36 seconds from the landing.
   People wear a helm: hair goes by the id and would move the outlines.
3. Two readings a row: `wound` (rest against -0.03) and `thrown` (-0.03 against +0.1), each 1 less the share two outlines
   have in common. Under 0.2 it is a finding, "motion: a strike looks like standing".
4. docs/LOOKBENCH.md: a line in the table of measures, and strike "Motion is only hinted at by the stills".
**Tests:** `clockAt` (the timer at the last frame is the moment asked for, before and after the landing) and `apart` (same 0, apart 1,
half) in `tests/lookmotion.test.ts`; move both to `measure.ts` if the import of `stage.ts` needs a page.

## 6. P1: flasks

**Built on this branch** (`icons/shapes.ts`, `icons/looks.ts`): the look tells what a potion does.

| Shape | Does | Items |
| --- | --- | --- |
| `bottle` | heals | the four mending ones, as before |
| `phial` | gathers faster | swift, tracker, featherlight, sn_sap |
| `squat` | armour, ward | bark, ward, quillguard, undercap, sn_mist |
| `spire` | damage | wrath, pepperfire, sn_kiln |
| `globe` | experience | sage, owlsight, hushwing, graven |
| `eared` | mends over time | heartbrew, sn_frost |
| `salve` | rubbed in | emberhide, webmend |
| `flask` | anything else | what is new and fits none |

Left to do: the table above into look2.md's word list; a case in `tests/icons.test.ts` that no two items of `MATERIALS` with a
`buff` of different `stat` share a shape, salves apart. **For the ITEMS team** (their files, `src/data/book/w1made.ts` and `w2made.ts`):
six new potions still ask for `flask/...`; the shape by this table, the mark as it is.

## 7. V: looking at the lot

One agent, all families, `--against l3-before`, then in the running game (`npm run shot -- --eval`, one line): a fight with a wolf, a golem and
a bandit in 3D, in `?2d` and on a phone; the fen at night; H and L at zoom 1. Marks by the grid in `docs/look/history.md`,
Motion first. The aim: Motion 3, Light 3 with lost by night under the number of N1, nothing else down.
