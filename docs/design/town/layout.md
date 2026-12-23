# The plan of Brindlehollow (layout, `TownPlan`, tickets)

World-builder, 2026-12-22, second version: revised after the critics (`decisions.md`, which wins over this file). Place names: `voice.md`; seats: `people.md`; buildings and ground: `kit.md`. Offsets are tiles from the hub's middle (0,0), x east, y south.

**The plan itself is data now**: `src/data/towns/brindlehollow.ts` (the grid, one character a tile, and every list), its format `src/data/towns/types.ts`, its rules `tests/townplan.test.ts`. This file says why it is so and what is left to build. The road join reads it (ticket 1, built); nothing else does yet.

## 1. The land, the shape, the reasons
**The real ground** (safe square 128 x 128, live seed 1122): forest; wet only in the far south-west corner (93 tiles); high NE, low SW. The 3D view draws all ground flat, so slope is a story here, never a dependency.

| Seed | Roads arrive at (offset, ~6 tiles outside the outline) | Tiles to the nearest gate | Natural water under the town |
|---|---|---|---|
| **1122 (live)** | E (56,2): Bridge, Old Span **and Fellstair**; SW (-48,27): Levels; NW (-45,-31): the Vale's woods | E 5, SW 8, NW 7 | 0 tiles |
| 2 | E (57,15), four roads; N (-2,-43); NW (-35,-32) | E 16 (over a stream: planks), N 15, NW 8 | 0 |
| 42 | SE (40,25), three roads; N (15,-43); one road ends inside | E 27 (round the wall), N 6, SW | 0 |

(Seeds 3, 4, 6, 7, 9, 10 and 77 already fail in today's lands or roads code, before any town. A long way round, as on 42, is accepted: the live seed is the one that ships.)

**How it grew**, as a looker can read it: the **well** where the roads cross; two crooked rows one wagon wide, south-west of it (**Wellside**); the market moves west to ground where carts can turn (**Cartway**), the broad **Long Wait** running to the Levels; fire and stink go east, where smoke already drifts in the 3D view (**Downwind**), the Tannery last, at the end of the **Rinse**; the wall swells north round ground nobody built on (**the Slack**) and sticks out east along the bridge road, because the carts were there; the guilds take the end of the north street's view (**Highside**); homes fill the quiet south (**the Backs**). The outline has three lobes, one per real road: never a ring.

**On the live map the trail to the Hollow Stair already runs through the arrival point and out east.** Stair Street points towards the Stair (128,48) and stops at a blank wall: that mystery is true of the ground, not painted on it.

**Where this plan and `voice.md` differ** (the plan wins): Fell Gate has no road on 1122 (the Fellstair road leaves by Bridge Gate), only a path that fades; the Rinse is a one-tile gutter one walks over, never water that blocks; Ledger Steps are drawn, not climbed.

## 2. What the critics changed
| Ruling | In the plan |
|---|---|
| A1 tighter | 88 x 66 tiles inside the wall (93 x 73 before), 3 to 6 in on the north, north-east, west, south-west and south. Plots b, f, 5 gone: 41 left. Lawn: 152 tiles, in the Slack and Nobody's Garden only (1,921 before). The rest is `yard`, 1,226 tiles, never more than 7 from the house that owns it |
| A2 modest wall | a gatehouse (p) and a tower (z, one tile south, to be built 0.3 lower) at Bridge Gate only. e and g, once gatehouses, are plain cottages beside the Kindling and Levels gates |
| A4 two squares | Well Square in setts, the Cartmarket in earth with a gravel strip before the Trading Post; three stalls on the earth at its edge. Setts lie over any street that runs into them, so no street ends in a round stub on a square: the Long Wait runs on to Well Square along the market's south side |
| A5 landmark | the axle at (5,1), the First Winter stone at (4,2): on open setts, five tiles from the arrival point, nothing within three tiles, no walk made longer |
| Pictures (editor critic) | two full storeys for `wagon_row_3`, `tailboard_2`, `quiet_2`; `wagon_row_3`, `quiet_2`, `axle_2` stand a tile further south than their neighbours. Two main roads, 4.6 and 4.8 wide; Tailboard Lane and Quiet Street 2.2, Linen Lane and Sawyers' Way 2.4. Along Sawyers' Way: sawn boards, a bench, washing lines, a goat pen, an oak. Five trees, each with nothing in front |
| A7 the round | six legs in the test, all within the limit (below). Two lanes made it possible: **the lane by the Hearth** (x -13, -12) and **the Snicket** (x -10, -9), between the Trading Post and General Goods. The Workbench and the Tannery moved north, the Alembic south |
| A8 first goal | `starters`: 77 pines, veins, crags, dawnpetals and shoals round the gates, so no kind of beginner's node is scarcer within 90 tiles than before the town (4 shoals in the stream south of the Levels road); all stand on 1122 |
| A9 fingerpost | at (-2,3), used from (-1,4), 4 tiles from arrival |
| Kit | `gravel`, `yard`; a width on each street; the forge one tile lower down and the Alembic at y -17, so the apothecary's spots show whatever the forge's ridge; 1 to 2 more rows behind l-o and u-x: with every roof counted, at least one visible row of yard parts each from the street behind it |
| Sabeth | (-12,-2), 6 tiles from the Realm Ledger's stand (-7,2) and 6 from Kit's nearest spot (-18,0) |

**Gates**: Bridge (48,0), Levels (-38,23), Kindling (-37,-23), Fell (12,-35), Croft (4,30), and the walled-up Stair Gate (49,14). Each open one still meets the same real road as before; from Croft Gate a path runs round the croft's ring to its gate at (13,42). The croft does not move.

### Walking from the arrival point (tiles, a diagonal 1.414; everyday limit: today + 20%)
| Service | Today | New | | Service | Today | New | |
|---|---|---|---|---|---|---|---|
| Contract Board | 8.1 | 8.1 | 0% | Runestone Circle | 13.5 | 13.1 | -3% |
| Realm Ledger | 8.1 | 7.8 | -3% | Tilled Field | 14.3 | 15.2 | +7% |
| General Goods | 11.7 | 6.2 | -47% | Alembic | 16.7 | 17.7 | +6% |
| Forge | 12.2 | 13.2 | +9% | Mason's Yard | 20.2 | 21.7 | +7% |
| Trading Post | 14.2 | 16.2 | +14% | Guild Hall | 24.4 | 24.8 | +2% |
| Vault | 18.1 | 19.9 | +10% | *Trophy Lodge* | 26.1 | 34.1 | +8 tiles, 2 s |
| Workbench | 19.3 | 20.5 | +6% | *Tannery* | 24.1 | 30.7 | +7 tiles, 2 s |
| Hearth | 20.2 | 20.2 | 0% | gates | - | E 48, SW 48, NW 49, N 40, S 33 | |

| The crafter's round | Today | New | Limit | | | Today | New | Limit |
|---|---|---|---|---|---|---|---|---|
| Vault - Forge | 27.3 | 26.6 | 30.3 | | Alembic - Post | 27.3 | 29.7 | 30.3 |
| Forge - Workbench | 20.2 | 20.7 | 23.2 | | Post - Hearth | 23.7 | 24.2 | 26.7 |
| Workbench - Alembic | 28.2 | 30.7 | 31.2 | | **Hearth - Vault** | 31.7 | 34.8 | **34.9** |

The Lodge and the Tannery are not on the everyday list; that is what their quarters cost. Hearth - Vault has a tenth of a tile to spare: nothing solid may be put in the lane by the Hearth or the Snicket. Compass words in the goals stay true (Post NW, Forge NE, Hearth SW, Workbench E).

### Doors and the camera
The camera looks north, 50 degrees down: a wall facing north is never seen, one facing east or west is a sliver at best.
- **All 40 doors face south**, as today. What varies is the front: 3 to 11 wide, 3 to 7 deep, gable or eave, joined rows, neighbours that step in and out.
- **So the streets are laid for it**: fronts stand on the north side of an east-west street; its south side gets yards, gardens and stalls. A north-south street passes gable corners.
- **A building hides what is behind it**, by kit.md's measures: 1 tile (cottage) to 4 (tower). The test holds the kit's own limits per type, and the tall props': no door, stand, lamp or named spot may be hidden, and under 7% of the streets (now under 6%).
- From a street's south edge one looks at roofs. Roofs, chimneys and yards must carry those sides.

## 3. How the format meets any seed
`types.ts` is commented line by line. It holds the eleven shapes of `towns.md`: a **stilt village** has `plank` streets over water and `on: 'stilts'` plots; a **fort** an edge all round and one to three gates; a **24-tile outpost** is 24 rows, 5-6 plots, a watchfire prop and `stakes`; an open side has no edge mark. A hub without a plan keeps today's stamp, tile for tile.

| Meets | Rule |
|---|---|
| Ground | Read in `baseTile` step 3, pure per tile. `own` leaves the land alone; any other mark lays its surface, planks over natural water; barrier rock is cleared. Plots, edges and solid props always block |
| Surfaces | Tile kinds stay (cobble, sett, steps, gutter, gravel: FLOOR; earth: ROAD; grass, yard, bed: GRASS), as 14 of 16 codes are used. The renderer reads the exact surface from the plan: nothing on the wire |
| Low solid things | Solid props get a new decor code (10 of 16 are used), never `T.WALL`: `realmtowns` reads a wall tile without a building as a fault |
| Roads | Once per core: cut at the outline, joined to a gate, led along the streets (ticket 1) |
| Spare gates | A gate without a road keeps the path drawn in the grid. Gates never move, so names and seats hold |
| Chunk lines | On 1122: x -16 and 48, y -40 and 24. **10 plots straddle one**, and may: blocking comes from the grid, not from `pieces`. A plot's site lives in its door's chunk |
| Yards | A yard tile belongs to the nearest plot, the first in the list on a tie |
| Wild content | None inside the outline + 3: on today's ground that costs 33 of the 481 nodes in the square (21 pines, 6 dawnpetal, 4 copper, 2 crag). Each chunk rolls its own nodes from its own stream, so the few chunks the town touches roll again on their new ground; every other chunk must stay byte for byte the same |

**A save from before**: `genVersion` stays 1 (the lands do not move, and the code refuses any other). A player or adventurer whose tile is now a house goes to the arrival point already (`server/realm.ts`, `game.ts`); ticket 7 spreads them. Service ids do not change. No migration. Page and server each make the ground, so they must be the same build, as today.
**Server start**: the plan is read and the roads joined once per core. Target under 10 ms (a core takes 540-1,100 ms here). Not measured yet.

## 4. Risks, and what to cut first
| Risk | Answer |
|---|---|
| **Changing the roads' points** touches the graph everyone travels by | ticket 1, alone, first |
| 41 buildings against 26 today: draw calls, shadows | all in the town's merge, a joined row as one body; over budget, drop d |
| The town is denser: forty adventurers in fewer free tiles | ticket 6 sends them to `meet` and to counters, three at most at one |
| The kit's roofs come out taller | `hides()` replaces the test's table: a hidden door fails |

**Cut in this order**: pens and carts; plot d; Fell Gate's footpath. Not in slice A at all: `levels`, the realm map's close view. **Never cut**: the road join, the south doors, the walking distances, the stalls, the well, the axle, Stair Street.

## 5. Tickets for the terrain
Files under `src/render` belong to the technical artist (C:/dev/wt-town-kit) and are in no ticket here. Every ticket: `npm run build`, its own tests, both views still start. "Specialist" = needs design judgement or touches a hot or shared path; "builder" = Sonnet, from this table. A wave starts when the one before is merged; no two tickets of a wave share a file.

| # | Wave | Title | Who | Files |
|---|---|---|---|---|
| 1 | 1 | Road join | **specialist** (engine or world) | new `src/game/realm/town.ts`, new `src/data/towns/index.ts`, `src/game/realm/plan.ts`, `tests/realm2plan.test.ts`, new `tests/townroads.test.ts` |
| 2 | 1 | Goals that know the gates | builder | `src/game/goals.ts`, `src/game/goalmarker.ts`, new `tests/towngoals.test.ts` |
| 3 | 2 | The ground from the grid | **specialist** (world) | `src/game/realm/chunk.ts`, `src/game/realm/town.ts`, `tests/realm2chunk.test.ts`, `tests/townroads.test.ts` |
| 4 | 3 | Stations, homes, lamps and starters from the plan | builder, reviewed by world | `src/game/realm/content.ts`, `tests/realm2content.test.ts`, `tests/realm2chunk.test.ts` (one pin) |
| 5 | 4 | What the renderer is told | builder | `src/game/world.ts`, `src/game/worldlike.ts`, `src/game/realm/harness.ts`, `tests/realmtowns.test.ts` |
| 6 | 4 | Adventurers use the streets | builder, reviewed by gameplay | `src/game/realm/folk.ts`, `tests/l2-folk.test.ts` |
| 7 | 4 | Nobody wakes inside a house | builder | `src/game/game.ts`, `server/realm.ts`, new `tests/townsave.test.ts` |
| 8 | 5 | The fingerpost, and doors before people | builder, from the UI designer's drawing | new `src/ui/fingerpost.ts`, `src/ui/ui.ts`, `src/main.ts`, new `tests/fingerpost.test.ts` |
| 9 | 5 | The town walked on the real map | builder | new `tests/townwalk.test.ts` |

**1. Road join.** *Interface* (`town.ts`, no DOM, exact maths only: no sin, cos, hypot or pow): `townOf(hubId): Town | undefined`; `Town { plan; cell(dx, dy): number }` (a code per tile, from a typed array filled once); `insideTown(t, dx, dy, margin = 0): boolean`; `joinRoads(core): void`. `index.ts`: `TOWN_PLANS: Readonly<Record<string, TownPlan>>`.
*Behaviour*: at the end of `buildRoutes`, for each hub with a plan and each edge whose points come within the outline + 6: (a) cut the points there, from the outside in; (b) join the cut to the `out` of the open gate that costs least by A* on tiles outside the outline + 2 (natural water costs 4 a tile, barrier rock is closed, the croft's ring is closed); (c) from `out` through `at`, follow the `streets` lines (a small graph: lines meet where they come within half a width) to `arrive`. An edge that only crosses the town goes gate to gate through the streets; one that starts inside starts on `arrive`. Points stay whole tiles, spaced as today; `len`, `cum` and `cost` are made again from them. Two edges joined to one gate share the same points from `out` on. No way to any gate: keep the old points and list the edge in `core.timings.unjoined`, never throw. Same file, same ticket: `musterX/Y` from `plan.muster`; `safeAt` is the square **or** the outline + `safe.outline`.
**As built** (the code proved four points wrong; `town.ts` wins over the text above):
- *Streets*: the lines do not meet (Well Square and the Cartmarket have none, and `arrive` lies on no line), so the way inside is a least-cost search over the grid's own tiles: paving only, down the middle of a street (a broad one, 4 or wider, by choice), off the walls. Every point is on a walkable tile by construction.
- *Barrier rock* needs no test of its own: it stands only between lands, and a new way keeps to the hub's land.
- *A district whose middle lies in the town* (A1 on seeds 42 and 1, not on the live one) has its **route node** moved to `arrive`, so its roads end there; `DistrictInfo.centre` stays. Its signpost then asks for a place by the well: ticket 4 drops it.
- A road in and out by one gate goes round the town instead; one that never comes within 2 tiles of the outline is left alone. `arrive` must be `[0, 0]`, the hub's route node, for any town.
- *Interface*: `joinRoads(core): string[]` returns the unjoined, which the core keeps in `timings.unjoined`, with `timings.joinMs`. `cell()` codes: under `CELL_EDGE` an index into `GROUNDS` (0 `own`), then `CELL_EDGE + EDGES`, `CELL_PROP`, `CELL_PLOT + index in plots`; `cellBlocks(code)` says whether it blocks. `insideTown` with a margin counts both sides of the line.
- *"Identical" leaves out the hub's own houses and lamps*: today's stamp numbers its houses over the whole town, so one chunk of the town without a joined road gets new house ids until ticket 4.
- *On 1122* 5 chunks of 1,024 change: the town's four and (9,15) east of Bridge Gate, where the first tiles of the road moved (one camp more, `gw_cairn` 11 tiles away). No anchor moves on any of the five seeds, so `content.ts` keeps reading the joined points.
- *Pins left red on purpose*, since tickets 3 and 4 move them again: chunk (8,15) in `realm2chunk` and `realm2content`, and the host's pins in `server-s36-pins` and `server-s36b-pins` (`far`, `walk`), whose rule is that the lead decides.
*Tests*: seeds 1122, 2, 42, 1, 5: every point of every edge inside the outline is on a walkable tile of the plan; consecutive points no further apart than today's longest step; each edge ends on `arrive`; no edge over 40 tiles longer than before; on 1122 the three eastern roads use Bridge Gate, the Levels road Levels Gate, A1 Kindling Gate, `unjoined` empty; the first T2 hub from the capital is still Hollin Cross; hubs without a plan keep their points byte for byte; **sites, camps and dens in chunks without a joined road are identical to before** (`content.ts` picks some of its anchors from the roads' points: if the join moves any elsewhere, stop and report); two cores of one seed agree; the join takes under 10 ms.

**2. Goals that know the gates.** `GOAL_TEXT_REALM` for the ids whose text names a place that moved (`tan`: the Tannery is at the end of Sawyers' Way, past the Workbench); solo keeps its text. In `goalmarker.ts`: `throughGate(target, px, py, gates): GoalTarget`, given the world's `gates?: readonly { x; y; out: [x, y] }[]` and `inTown(x, y)`: player inside, target outside, returns the open gate with the least (player to gate + `out` to target), its label unchanged; once the player is within 3 tiles of the gate or outside, the target itself. No gates: today's result. *Tests*: goal text on realm and solo; from the well, a pine at (-4,33) leads to Croft Gate and one at (57,-9) to Bridge Gate; outside, the target; no flicker when stepping back and forth over the gate tile (a player 3 tiles inside keeps the target).

**3. The ground from the grid.** `baseTile` step 3: if `townOf(hub.id)`, `cell()` decides (table of §3) and the old stamp is skipped, `houseStands` too; `own` falls through to steps 1, 2 and 4 with barrier rock cleared. Steps 1-2 keep their order, so a road outside the wall is unchanged. New `DECOR_KINDS` entry `prop` (solid, look 0). `hubWallAt` becomes `insideTown(…, 3)` for planned hubs, so no wild node is rolled there. Still pure per tile: `realm2TileAt` equals the chunk. *Tests*: on 1122 every tile of the grid blocks or not as the plan says, across the chunk lines; no `repair` change inside the outline; seed 2 lays planks over its stream only where the plan paves; other hubs' chunk hashes unchanged; the capital's goldens pinned again, with the reason; chunks the outline + 3 does not touch are unchanged; a chunk's making no slower than today + 5%.

**As built**:
- *`own` gets no decor* (step 4) inside a hub's safe square, as today: decor there would change three chunks the town does not touch. No tile inside the outline is `own`.
- *A prop's ground* is not in the grid (`*`), so `town.ts` gives `ground(dx, dy)`: the nearest ground beside it. Plots and edges are `T.WALL`, solid props the decor `prop` on that ground. Water the plan draws stays water. Neither `repair` nor a glade ever clears a `prop`; `content.ts` `walkTile` knows it blocks.
- *Also kept free of rolled nodes, dens and camps*: 1 tile round each starter (on all five seeds a rolled node stood on or against one; 2 tiles cost a beginner more nodes than the starters gave), and the crofts' plot.
- *On 1122* the ground changes six chunks: the town's four, (8,14) by the outline's top row, (9,15) by its margin and the starters. Everything else is byte for byte the same on 1122, and in the 7 x 7 chunks round the town and at every hub on 2, 42, 1 and 5 (`townroads.test.ts`).
- *Between tickets 3 and 4* the old station layout finds room for 5 of the capital's services, so every test that needs its vendor, bank or tannery fails (listed under ticket 4).

**4. Stations, homes, lamps and starters.** All in `src/game/realm/content.ts`. `townOf(h.id)` (`./town`) gives the plan; every offset is from the hub's middle.
(a) *`hubStations`*: with a plan, return early with this list, in this order; the old code below stays as it is for the other hubs.
- For each service of `h.stations`, in that order: the plot or the prop with that `service` -> `{ id: '<hub>_<service>', kind: 'station', hub, ref: service, x, y: the plot's door or the prop's stand, region: h.region, rect: [h.x + rx, h.y + ry, w, h] }`. `croft` has neither: `{ id: '<hub>_croft', kind: 'prop', ref: 'croft' }` on the `at` of the gate `croft`.
- Each plot with a door and no service: `{ id: '<hub>_house_<plot.id>', kind: 'house', ref: 'house', plot: plot.id, x, y: door, rect }`: 29 of them. `bridge_tower` has no door and gets no site (ticket 5 reads it from the plan).
- Each prop without a service: `{ id: '<hub>_<prop.id>', kind: 'prop', ref: prop.kind, x, y: the first tile of its rect }`.
- Each lamp: `{ id: '<hub>_decor_<n>', kind: 'decor', ref: 'lamp', x, y }`.
- **No `pieces` on any of them**: the ground blocks already (`solid` comes from the grid). `StationPlan` and `RealmSite` get `plot?: string`; step 7's `c.sites.push` copies it. `bucket` puts a site in its door's chunk; its `rect` may reach into the next one, and that is meant.
(b) *Wild content in the town*: rolled nodes, dens, camps, haunts and landmarks keep out already (ticket 3). What is left is a signpost, a threshold or a work, which look for a roadside: in the loop of steps 8-9, if the `spot` lies in `insideTown(town, x, y, 3)` of a planned hub, `continue`. That drops `sign_A1` on seeds 42 and 1 and nothing on 1122.
(c) *Starters*: **before step 17's `if (!extra.length) return;`**, or most chunks would never get them. For each starter of a planned hub whose tile is in this chunk: skip it if the tile is in the chunk's 2-tile ring (`!inner(i, j)`: three on seed 2), is not `walk(k)` (three on seed 5 are in water), is a road (`roadAt`: two on seed 2, one on 42, three on 5), has a node, or `c.nodes.length` is 255. Else push `{ idx: id * 256 + c.nodes.length, def: the NODE_DEFS entry, x, y, charges: def.charges[1], respawnAt: 0, users: 0 }`, set `nodeAt[k] = 1`, and `solid[k] = 1` for trees, veins and crags (through `stand`, so they close no way). A fishing starter is laid on water beside a reached bank only. No rng draw.
*Tests* (`realm2content.test.ts`): each service of the hub once, its door reached with `findPath` from the hub's middle; 28 houses with a `plot`, no two sites with one id; no node, den, camp or non-hub site inside the outline + 3 on seeds 1122, 42 and 1; all 77 starters on 1122 with full charges, at least 45 on seeds 2, 42, 1 and 5; chunks without a site or starter of the town keep their sites, nodes and ids (compare with the realm without plans, built as `tests/townroads.test.ts` does it). "The pathfinder" test's old floor of 8 stations becomes the hub's own count. Pin again, with the reason: `8,15` in `realm2content.test.ts`, and `8,15` in the first list of `realm2chunk.test.ts` (**its `TERRAIN` must not move**: if it does, stop).
*Red now, for want of these stations; run them all*: `realm2content` (3), `qa_launch` (3), `server-realmops` (3), `realmtowns` (4), `qa_l3`, `l2-folk`, `realm2harness`, `server-s35b-open` (1 each). They should turn green; a check that reads the old town's shape belongs to ticket 5 (`realmtowns`) or 6 (`l2-folk`): report it, do not bend `content.ts` to it. `server-s36-pins` and `server-s36b-pins` stay red until wave 4 ends.

**5. What the renderer is told.** `Station.kit?: { plot: string; type: BuildType; look?: string; storeys: number; seed: number }` (seed = `mix(realm seed, hash of the plot id)`), filled in `follow` for planned hubs, houses and tower z included. `WorldLike.town?(x, y): { plan: TownPlan; x: number; y: number } | null`, and `gates` and `inTown` for ticket 2. `startAt` tries `arrive` first. *Tests*: 41 bodies near the capital, all with `kit`; other hubs without; `startAt` is the hub's middle on 1122; compass checks of `realmtowns` unchanged; two worlds build the same list in either order.

**6. Adventurers use the streets.** `home()`: one of `plan.meet`, then a free walkable tile within 2 of it that is on a street or square, not a yard, not a `seats` spot, not a door or stand; the same number of rng draws whatever is found. Counters: at most 3 at one station's door, the fourth waits at the nearest `meet`. Hubs without a plan: as today. *Tests*: 200 draws all on streets, none on a seat's spot, all reachable; 40 adventurers over 20 minutes: never more than 3 at a counter, none stuck, errands done within 5% of today's count; two runs of one seed agree.
*Corrected in the building:* (a) the wall and streets need ways: `game/realm/townways.ts` reads them off the plan once (costs to the gates, `meet` and service doors, posts round the outline), and `Folk.way` lets it lay every walk that meets the town. (b) The counters' 18 places cannot serve 340 adventurers (waits of 19 minutes, a quarter fewer errands): at most three wait, a minute at most; the others do their craft or trade errand standing at a `meet` spot (`Body.apart`), so the economy's shares stay as they were.

**7. Nobody wakes inside a house.** `arrivalSpot(world, id: string): { x, y }`: with a plan, `meet` chosen by the hash of the id, then the nearest free walkable tile; else `startAt`. Used where a player's or an adventurer's tile no longer walks (`game.ts` constructor, `server/realm.ts` join). A new character still starts at `startAt`. *Tests*: an old realm save with 40 adventurers and 2 players on tiles that are now buildings: all on walkable reachable ground, no two on one tile, nothing else in the save changed; a player standing on open ground does not move; solo unchanged.

**8. The fingerpost, and doors before people.** A click on the post (or its tile) opens a small list: every service of the hub, its icon, its street, "Show me", which sets the existing guide arrow until the door is reached or the list is asked again. On a phone the list is a sheet. `main.ts` `tapWorld`: a station whose door tile or front was clicked wins over an adventurer standing there; a click on the body above the door tile still picks the person. *Tests*: the list equals the hub's services; "Show me" sets and clears; a tap on a door with an adventurer on it opens the station; a tap on the same adventurer two tiles away opens the profile; realm without a plan and solo: no post, clicks as today.

**9. The town walked on the real map.** In the harness on 1122: `findPath` from `startAt` to every door and stand, within the limits of §2, and the six legs; to all five gates and 30 tiles beyond each; from the croft's gate to the arrival point; the same reachability on seeds 2 and 42; the world's making no slower than main + 0.3 s.

After wave 5: `qa-tester` on the branch, then pictures (with the technical artist's part merged) for the editor critic.
