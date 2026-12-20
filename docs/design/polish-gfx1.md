# Polish GFX 1: ground edges (polish lane, 2026-12-20)

Owner: technical-artist. Branch `feat/polish-gfx1` (cut at v0.197.1). Files: `src/render/groundedge.ts` (new),
`src/render/renderer.ts` (the two ground painters and `tileAmt`), `tests/groundedge.test.ts` (new). No `src/game`,
no save change, no gameplay change, no new dependency, no change to `three/*`.

## Why this batch
Baseline shots (v0.197.1, `npm run shot`, folder
`C:\Users\da_sw\AppData\Local\Temp\claude\s\192463101648\scratchpad\gfx-base`): the weakest thing on screen in every
land is the ground's **tile grid**. Where two grounds meet they meet on a straight tile line, so the world reads as a
checkerboard of 1-tile squares: bright grass squares in the marsh (`z5/custom.png`), ash/grass and ash/snow staircases
(`z6/custom.png`, `z7/custom.png`, classic `z6/custom-2d.png`), flat orange lava squares (`z6`, `z7`), dirt road
staircases (`z5`), a flat white snow sheet (`z7`), and in town the dirt crossroads cut out of the cobbles with no edge
(`day/town-day.png`). Both views paint the ground with the same painter (renderer.ts: the 2D chunks, and the 3D
ground texture via `ground()` -> `buildChunk(cx, cy, true)`), so one fix there lands in 3D, classic 2D and the phone.

Already done, not redone: shore foam and water colour (v0.70/v0.110), contact shading of ground corners (v0.68/v0.74),
frost on grass (v0.110), rain/snow sheets and cloud shadows (v0.171/v0.174).

## Items (all four in the ground painter; cost: chunk painting only, which is cached; zero per-frame work, no draw call,
no instance, no shader change)
1. Ragged borders between soft grounds (grass, dark grass, marsh, sand, dirt road, ash, snow).
2. Lava crust: a dark cooled rim inside each lava pool's edge (the 3D lava glow is the art's colour, so it glows less).
3. Snow drifts and glints; ice cracks.
4. Kerbstones: paving (FLOOR) along soft ground gets a row of light kerbstones with dark joints (the town crossroads).

Measured cost budget: chunk paint time on this PC, baseline **7.3 ms** per 3D ground chunk (`ground()`), **8.0 ms**
per 2D chunk (`buildChunk(cx, cy, false)`) (the eval in the shot brief). Allowed: at most +15% (8.5 / 9.3 ms).

## Build plan

### Skeleton (committed)
- `src/render/groundedge.ts`: `TileSource`, constants `SOFT`, `RAGGED`, `SEED_*`, `CRUST`, `KERB`, `SNOW`, `ICE`
  (every value decided, below); **done**: `fillAround(w, x, y, out)` (N, E, S, W into an `Int16Array(4)`),
  `raggedTile(t, around)`; **stubs**: `blockKind`, `edgeAmt`, `snowAmt`, `iceAmt`.
- `tests/groundedge.test.ts`: the `grid(rows)` helper, two worked tests (`fillAround`, `raggedTile`), `it.todo`s.

Conventions (all functions): `x, y` the tile; `px, py` the block's top-left pixel inside the tile (even, 0..14);
`bx = px >> 1`, `by = py >> 1` (0..7). Block distance to each side, by side index `i` (the `around` order):
`i = 0` north: `by`; `1` east: `7 - bx`; `2` south: `7 - by`; `3` west: `bx`. The block hash is always
`hash2(x * 16 + px, y * 16 + py, SEED)` (the grain's coordinates, its own seed). No allocation in any of them (no
arrays, no closures: compute the side distance with a conditional expression).

### §1 Ragged borders: `blockKind(t, around, x, y, px, py)`
- `t` not in `SOFT` -> return `t`.
- Find the nearest qualifying side: loop `i = 0..3`; skip if `around[i] === t`, or `!SOFT.has(around[i])`, or its
  distance `d >= RAGGED.length` (2). Keep `best`/`bd` (start `-1` / `RAGGED.length`): if `d < bd` take it; else if
  `d === bd` take it when `hash2(x * 16 + px, y * 16 + py, SEED_TIE) < 0.5` (a corner block: either side, half each).
- No side -> `t`. Else `hash2(x * 16 + px, y * 16 + py, SEED_RAGGED) < RAGGED[bd] ? around[best] : t`.
  `RAGGED = [0.5, 0.2]`: the block row touching the border swaps half the time, the next row a fifth. Both tiles do
  this on their own side, so a border becomes an 8-pixel interleave centred on the tile line.

### §2 Lava crust and §4 kerbstones: `edgeAmt(t, around, x, y, px, py)` (0 = none)
- `t === T.LAVA`: `bd` = the smallest distance over sides with `around[i] !== T.LAVA`; `bd >= CRUST.length` -> 0. Else
  `hash2(..., SEED_CRUST) < CRUST[bd][0] ? CRUST[bd][1] : 0`. `CRUST = [[0.8, -0.55], [0.35, -0.4]]`: lava `#d5502a`
  becomes `#602413` / `#803019` crust pixels, 80% of the edge row and 35% of the next.
- `t === T.FLOOR`: the first side in order N, E, S, W with `SOFT.has(around[i])` and distance 0 -> a kerb block:
  `along = (i === 0 || i === 2) ? x * 8 + bx : y * 8 + by` (world-aligned, so joints line up across tiles);
  `along % KERB.every === 0 ? KERB.joint : KERB.stone` with `KERB = { stone: 0.12, joint: -0.3, every: 4 }` (paving
  `#7c746a` -> stone `#8c857c`, joint `#57514a`; 8-pixel kerbstones). No such side -> 0.
- Any other `t` -> 0.

### §3 Snow and ice: `snowAmt(x, y, px, py, n)`, `iceAmt(x, y, px, py, n)` (`n` = the grain hash `tileAmt` already has)
- Snow: `n > 1 - SNOW.glint` -> `SNOW.glintAmt` (0.6, a near-white glint, ~3% of blocks). Else
  `v = valueNoise((x * 8 + bx) / SNOW.sx, (y * 8 + by) / SNOW.sy, SEED_DRIFT)` (sx 10, sy 4: drifts stretched
  east-west); `v > SNOW.drift` (0.64) -> `SNOW.driftAmt` (-0.07, `#e2e9ee` -> `#d2d9dd`). Else `(n - 0.5) * SNOW.grain`
  (0.05: flatter grain than today's 0.12, so the drifts read).
- Ice: `c = hash2(x, y, SEED_CRACK)`. If `c < ICE.crack` (0.6): start `s = Math.floor(hash2(x, y, SEED_CRACK + 1) *
  (8 - ICE.len + 1))` (0..4), the crack is `bx === by` when `c < ICE.crack / 2`, else `bx === 7 - by`, and only for
  `s <= bx < s + ICE.len` (4 blocks = an 8-pixel diagonal) -> `ICE.crackAmt` (0.3, `#b5d8ec` -> `#cbe4f2`). Else
  `n > 1 - ICE.glint` (0.06) -> `ICE.glintAmt` (0.25). Else `(n - 0.5) * ICE.grain` (0.06).

### §5 Renderer integration (`src/render/renderer.ts`; line numbers at v0.197.1)
- Import `blockKind, edgeAmt, fillAround, iceAmt, raggedTile, snowAmt` from `./groundedge`.
- Field next to `readyMemo` (~1308): `private around = new Int16Array(4);` (reused, never reallocated).
- `tileColor` (~894): add a last parameter `over = 0`; `const amt = over || this.tileAmt(t, x, y, px, py);`.
- `tileAmt` (~901): two more branches at the end of the `else if` chain:
  `else if (t === T.SNOW) amt = snowAmt(x, y, px, py, n); else if (t === T.ICE) amt = iceAmt(x, y, px, py, n);`
- Solo painter `buildChunk` (~1024, the non-water tile loop; leave the 3D lakebed branch above it untouched): before the
  block loops `const around = fillAround(w, x, y, this.around); const rag = raggedTile(t, around); const edged =
  t === T.LAVA || t === T.FLOOR;` then per block `const k = rag ? blockKind(t, around, x, y, px, py) : t;
  const over = edged ? edgeAmt(t, around, x, y, px, py) : 0; ctx.fillStyle = this.tileColor(k, x, y, px, py, over);`.
  The shoreline and wall overlays after it keep testing `t`.
- Chunked painter `paintChunked` (~937): per tile, after `k`/`n`/`r0,g0,b0`: `const around = fillAround(w, x, y,
  this.around); const rag = !bed && raggedTile(t, around); const edged = !bed && (t === T.LAVA || t === T.FLOOR);`.
  Per block: `const kk = rag ? blockKind(t, around, x, y, px, py) : k;` its base colour is `r0,g0,b0` when `kk === k`,
  else `parseInt(lookTileColor(w.lookAt!(x, y), kk).slice(1), 16)` split the same way; `const amt = (edged ?
  edgeAmt(t, around, x, y, px, py) : 0) || this.tileAmt(kk, x, y, px, py);` and the r/g/b lines use that base.
  (`chunkReady` already guarantees a tile of margin round the chunk is loaded, so the neighbours are real.)
- Nothing else: no change to `world3d.ts`, the minimap, the colour tiles or the realm worker.

### Tests (`tests/groundedge.test.ts`, fill the todos; statistics over >= 200 tiles, bounds loose enough to never flake
since everything is a fixed hash)
- non-soft / uniform tiles: `blockKind` returns `t` for all 64 blocks.
- grass with sand east (`grid` rows like `['...s']` over many `y`): columns `bx <= 5` always grass; `bx = 7` sand share
  in [0.4, 0.6]; `bx = 6` in [0.12, 0.28]; west column untouched.
- water / FLOOR / WALL / LAVA / ICE neighbours never taken.
- corner block (`bx = by = 0`, sand north, road west): both kinds appear, each 30-70% of the swaps.
- deterministic: same args -> same result; tiles at different `x` give different patterns.
- lava: inside a pool all 0; grass north -> row 0 share of `CRUST[0][1]` in [0.7, 0.9], row 1 share of `CRUST[1][1]`
  in [0.25, 0.45], rows 2-7 always 0.
- paving with road south: row 7 all non-zero, `KERB.joint` exactly where `(x * 8 + bx) % 4 === 0`; rows 0-6 are 0;
  paving by wall or water: 0; road south and east: row 7 and column 7 kerbed. Non-floor, non-lava: 0.
- snow: all values in [`SNOW.driftAmt - SNOW.grain`, `SNOW.glintAmt`]; glint share in [0.015, 0.05]; drift share
  in [0.08, 0.45]. Ice: crack tiles share in [0.45, 0.75]; on a crack tile exactly `ICE.len` blocks equal
  `ICE.crackAmt` and they lie on one diagonal.

### Acceptance (yes/no, from the shot brief's PNGs)
1. 3D (`z5`, `z6`, `z7` `custom.png`): borders between grass, marsh, dirt road, ash and snow are ragged (interleaved
   2-pixel blocks a few pixels each side); no long straight tile-edge line between two of those grounds.
2. Classic 2D (`z6/custom-2d.png`): the same ragged borders.
3. Lava pools (`z6`, `z7`): a dark red-brown speckled rim just inside the edge; the middle still bright orange.
4. Snow (`z7`): faint grey-blue elongated drift patches and a few white specks, still mostly near-white; some pale-blue
   ice tiles carry a short light diagonal line.
5. Town by day (`custom.png` of run 1): the cobble paving along the dirt crossroads ends in a row of lighter stones
   with dark joints.
6. Unchanged: water and shore foam, town walls, houses, bridges, the phone layout, night lighting.
7. No page errors; chunk paint time within budget (8.5 ms 3D, 9.3 ms 2D).

## Swarm tickets (one wave, two builders in parallel)

```
Swarm ticket polish-gfx1-W1.1 · builder
Worktree: C:\dev\wt-polish-gfx1 (shared: no commit) · Plan: docs/design/polish-gfx1.md "Build plan" §1-§3 + Tests
Files (only these): src/render/groundedge.ts, tests/groundedge.test.ts
Do: replace the four stubs (blockKind, edgeAmt, snowAmt, iceAmt) by the rules of §1, §2, §3 exactly (constants as
  committed; no allocation; remove the `void [...]` lines and the TODOs); worked example: fillAround / raggedTile in the
  same file. Fill every it.todo in tests/groundedge.test.ts per the plan's Tests list (use the committed `grid`);
  remove the trailing `void [...]` line once the imports are used.
Tests: HM_TEST_WORKERS=2 npx vitest run tests/groundedge.test.ts · Done when: all tests pass (no todo left),
  `npx tsc --noEmit -p .` clean, no change outside the two files.
```
```
Swarm ticket polish-gfx1-W1.2 · builder
Worktree: C:\dev\wt-polish-gfx1 (shared: no commit) · Plan: docs/design/polish-gfx1.md "Build plan" §5
Files (only these): src/render/renderer.ts
Do: the six edits of §5 exactly (import; `private around`; `tileColor(..., over = 0)`; SNOW/ICE branches in tileAmt;
  the solo painter's block loop in buildChunk; the chunked painter's block loop in paintChunked). Code against the
  committed signatures of src/render/groundedge.ts (another builder fills their bodies at the same time: do not edit
  that file). Keep the 3D lakebed branch, the shoreline/wall overlays and the building pass as they are.
Tests: npx tsc --noEmit -p . ; HM_TEST_WORKERS=2 npx vitest run tests/tags.test.ts tests/debris.test.ts
  · Done when: typecheck clean, those tests pass, `git diff --stat` shows only renderer.ts.
```

## Test-runner (after the wave)
```
npx tsc --noEmit -p .
HM_TEST_WORKERS=2 npx vitest run tests/groundedge.test.ts tests/tags.test.ts tests/debris.test.ts tests/strike.test.ts tests/qa20.test.ts tests/realm2stream.test.ts tests/weather.test.ts
npm run build
```

## Shot-checker brief
Worktree `C:\dev\wt-polish-gfx1`. One shot process at a time. Baseline folder (v0.197.1):
`C:\Users\da_sw\AppData\Local\Temp\claude\s\192463101648\scratchpad\gfx-base`. Write the after-shots to
`C:\Users\da_sw\AppData\Local\Temp\claude\s\192463101648\scratchpad\gfx-after`.
Save this staging script as `C:\Users\da_sw\AppData\Local\Temp\claude\s\192463101648\scratchpad\tp.js` (it pins day,
then drops the player in the nearest big patch of tile kind `window.__TPT`: 5 marsh, 6 ash, 7 snow):
```
(function(){const g=window.__game;window.__renderer.dayOverride=0.3;const want=Number(window.__TPT);const cx=g.p.x|0,cy=g.p.y|0;let best=null;for(let y=0;y<g.world.mapH;y+=1)for(let x=0;x<g.world.mapW;x+=1){if(g.world.tile(x,y)!==want)continue;let ok=0;for(let d=-3;d<=3;d++)for(let e=-3;e<=3;e++)if(g.world.tile(x+d,y+e)===want)ok++;if(ok<30)continue;const dd=Math.hypot(x-cx,y-cy);if(!best||dd<best.d)best={x,y,d:dd};}if(!best)return 'none';let w=null;for(let r=0;r<8&&!w;r++)for(let d=-r;d<=r&&!w;d++)for(let e=-r;e<=r&&!w;e++)if(g.world.walkable(best.x+d,best.y+e))w=[best.x+d,best.y+e];if(!w)return 'nowalk';g.p.x=w[0]+0.5;g.p.y=w[1]+0.5;g.path=[];return w;})()
```
Runs (bash, from the worktree; `S=C:/Users/da_sw/AppData/Local/Temp/claude/s/192463101648/scratchpad`):
1. `npm run shot -- --views town,night,mobile,classic --eval "window.__renderer.dayOverride = 0.3; null" --out $S/gfx-after`
   -> compare `custom.png` with base `day/town-day.png`, `custom-mobile.png` with `day/custom-mobile.png`,
   `custom-2d.png` with `day/custom-2d.png`, `night.png` with `night.png`.
2. For t in 5 6 7: `npm run shot -- --views classic --eval "window.__TPT=$t;$(cat $S/tp.js)" --out $S/gfx-after/z$t`
   -> compare `z5/custom.png`, `z6/custom.png`, `z6/custom-2d.png`, `z7/custom.png` with the same names in the base.
3. Perf: `npm run shot -- --views none --out $S/gfx-after/perf --eval "(() => { const r = window.__renderer, g = window.__game; const cx0 = (g.p.x/16|0)-3, cy0 = (g.p.y/16|0)-3; const res = []; for (let rep = 0; rep < 3; rep++) { const t0 = performance.now(); let n = 0; for (let cy = cy0; cy < cy0 + 7; cy++) for (let cx = cx0; cx < cx0 + 7; cx++) { r.ground(cx, cy); n++; } res.push(+((performance.now() - t0) / n).toFixed(2)); } const t1 = performance.now(); for (let i = 0; i < 49; i++) r.buildChunk(cx0 + i%7, cy0 + (i/7|0), false); return { ms3d: res, ms2d: +((performance.now()-t1)/49).toFixed(2) }; })()"`
   (baseline on this PC: ms3d 7.41 / 7.32 / 7.27, ms2d 8.03).
Checklist (answer yes/no each, crop and zoom where needed):
1. No page errors in any run.
2. `z5/custom.png` (3D marsh): the borders of the bright grass patches and the dirt road are ragged (interleaved
   2-pixel blocks), not straight tile-long lines.
3. `z6/custom.png` and `z7/custom.png`: ash/grass and ash/snow borders ragged the same way.
4. `z6/custom-2d.png` (classic 2D): the same ragged borders.
5. `z6`/`z7` lava pools: a dark red-brown speckled rim just inside the edge; the middle still bright orange.
6. `z7/custom.png`: snow has faint grey-blue elongated drift patches and a few white specks, still reads as clean white
   snow; some pale-blue ice tiles show a short light diagonal line.
7. `custom.png` (town, day): the cobble paving along the dirt crossroads ends in a row of lighter stones with dark joints.
8. Water edges and shore foam, town walls, houses and bridges look as in the baseline (no dither into water or walls).
9. `custom-mobile.png` and `night.png`: nothing broken or missing compared with the baseline.
10. Perf: ms3d average <= 8.5 and ms2d <= 9.3.

## Follow-ups (not in this batch)
- Lighting: east/west faces of terrain blocks (town walls) render near-black by day (sampled 1-8 sRGB): the hemisphere
  fill is weak against the sun after the /pi Lambert term and ACES. A global fill-light pass (hemi vs sun balance, or a
  weak unshadowed fill) needs a live look across lands and times of day.
- The dungeon portal ring is a smooth ellipse among pixel art: snap it to the art's grid.
- Ragged borders could also take diagonal neighbours (concave corners stay square today).
