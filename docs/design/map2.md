# Map 2.0: the Realm 2.0 world (spec, pre-production 2026-12-18)

World-builder spec, with the game-designer lens, for the server's fresh-start realm (docs/SERVER.md "Restart
directions" and "Realm 2.0"). It covers the map only; adventurers, pacing numbers and parties are
`docs/design/population2.md` (written in parallel; the interface this spec expects is in §8). The solo GitHub Pages
game keeps today's 200x200 map, untouched, through `RealmConfig` (server-s1.md §10).

## 1. Fantasy, pillars, priority
Today's map is one valley of the March: Brindlehollow and its four rings. The server realm opens the whole March:
twelve lands, each with its own ground, people, hubs and story, split by a river, ridges, cliffs and a chasm, crossed
at bridges, a ford, a ferry, stairs and passes. Players start in one of three corners, climb along branching roads,
meet in the middle bands, and push north-east into the Unwatched, the land past the last lit beacon, where the best
rewards are and no one keeps the peace. Pillars: 1 (a living realm: roads, hubs and lit beacons give adventurers
places to be seen), 2 (a regional economy: goods are cheap where they grow and dear where they are needed),
3 (many paths: every region feeds gathering, crafting, trade and combat at once), 5 (endless: sealed lands open later
without moving the map), 6 (respect: caravan rides between visited hubs). Owner directions 1, 2 and 4; 3 belongs to
population2.

### Originality note (for the critic-editor)
What we took from large hand-made online worlds and old open skilling worlds is **structure only**: lands with their
own identity, several starts, bands laid along branching routes, crossings at barriers, a dangerous frontier,
resources by terrain, fast travel you unlock, landmarks and secrets. Every name below is new and grows from our own
lore (the beacon chain, the reed-cutters' lampwright and ferryman, the Windharp herders, the old-realm script on the
cairn stones, the Banked Forge). Our mechanics differ on purpose: fast travel rides the realm's real caravans (they
can be ambushed, adventurers ride them too); the frontier is lawless because no beacon watches it, and the realm can
push it back by lighting beacons that monsters put out (no player-versus-player, no item drop on death); shortcuts
open through Stonewright works the whole realm builds, or through a player's own gathering lore.

## 2. The macro layout

### 2.1 Scale and units
- Realm 2048x2048 tiles (~105x today's area, ~75x today's land), cut into 32x32 **gen chunks** of 64x64 tiles. One
  macro cell of the plan = one gen chunk. Rendering keeps its own 16-tile chunks inside.
- Walking speed 4.4 tiles/s: Brindlehollow to Hollin Cross ~2.5 min, Brindlehollow to Gullwick ~6 min by road,
  coast to coast ~10 min. Big enough to feel far, short enough that one session crosses a land.
- Three levels of place: **realm** -> **regions** (13: 12 open, 1 sealed) -> **districts** (4-6 per region, ~65 in
  all, each about the size of today's whole map). A district carries a sub-band; bands rise along roads, not radius.

### 2.2 The sketch (1 character = one 64x64 macro cell, north up; real edges are noise-warped by up to ~48 tiles)
```
   x 0         1         2         3
     01234567890123456789012345678901
 0   ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
 1   ~~JJJJJJJJJJ=KKKKKKKLLLLLL#MMMM~
 2   ~~JJJJJJJJJJ=KKKKKvKLLLL*L#MMMM~
 3   ~~JJJJJJJJJJ=KKKKKKKLLLLLL#MMMM~
 4   ~~JJJJwJJJJJ=KKKnKKKLLLLLLxMMMM~
 5   ~~JJJJJJJJJJ+KKKKKKKLLLLLL#MMMM~
 6   ~~JJJJJJJJJJ=KKKKKKKLL*LLL#MMMM~
 7   ~~JJJJJJJJJJ=KKKKKKKLLLLLL#MMMM~
 8   ~~JJJJJJJJJJ=KKKKKKKLLLLLL#####~
 9   ~~IIIIIIIIII=^^^+^^^^^^^+^^^^^^~
10   ~~IIIIIIIIII=HHHHHHHHHHHHHHHHHH~
11   ~~IIII8IIIII=^^^+^^^^^^^^+^^^^^~
12   ~~IIIIIIIIII+GGGGGGGGGG!C9CCCCC~
13   ~~IIIIIIIIII=GGGGG7GGGG!CCCCCCC~
14   ~~^^^^^+^^^^=GGGGGGGGGGxCCCCCCC~
15   ~~AAAAAAAAAA=GGGGGGGGGG!CCCCCCC~
16   ~~AAAAAAAAAA=EEEEEEEEEEECCCCCCC~
17   ~~AAAAAAAAAA=EEEEEEEEEEECCCC3CC~
18   ~~AAAAA1AAAA+EEEE4EEEEEECCCCCCC~
19   ~~AAAhAAAAAA=EEEEEEEEEEECCCCCCC~
20   ~~AAAAAAAAqA=EEEEEEEkEEECCCCCgC~
21   ~~AAAAAAAAAA+EEEEEEEEEEECCCCCCC~
22   ~~BBBBBBBBB=DDDDDDDDFFFFFFFFFFF~
23   ~~BBBBBBBBB=DtDDDDDDFFFFFFFFFFF~
24   ~~BBBBBBBBB+DDDDDDDDFFFFFFFFFFF~
25   ~~BBB2BBBBB=DDDDDDDDFFFFFFFFFFF~
26   ~~BBBBBBBBB=DDDD5DDDFFFFFFFFFFF~
27   ~~BBBBBBBBB=DDDDDDDDFFFFF6FFFFF~
28   ~~BBBBBBbBB=DDDDDDDDFFFFFFFFFuF~
29   ~~~BBBBBBBB=DDDDDDDDFFFFFFFFFF~~
30   ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
31   ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
```
Legend: `~` sea; `=` the Sallowrun (deep river); `^` peaks (the Fell escarpment in row 14, the Kilnback Ridges in
rows 9 and 11); `!` the Scald (cliffs); `#` the Sunder (chasm); `+` open crossing; `x` closed crossing; `*` frontier
beacon site. Hubs: `1` Brindlehollow, `2` Sallowmere, `3` Gullwick, `4` Hollin Cross, `5` Lampwright's Landing,
`6` Saltcote, `7` Scorchwell Redoubt, `8` Harpstead, `9` Beaconhold, `w` Whitecairn, `n` Slagwatch, `t` Sallowmere
Stockade. Pockets: `h` the Hollow Stair, `q` the Old Quarry, `k` Hollin Keep, `g` the Gull Caves, `b` the Drowned
Barrow, `u` the Sunken Steps, `v` Stillwater Hollow.

The sketch **is the data**: `src/data/realm2.ts` holds these 32 strings, and the generator reads them (§4.1).

### 2.3 Regions
Band tiers follow today's content tiers: T1 1-14, T2 13-28, T3 27-44, T4 43-62 (T5+ is future content). "Family" is
the content key today's zones give (1 forest, 2 fen, 3 ash, 4 snow): monsters, nodes, herbs, decor, camps, nests and
world bosses are looked up by family; their level comes from the district band.

| Region | Role | Band | Family, ground | Resources (tier by band) | Landmark and pocket kinds |
|---|---|---|---|---|---|
| A Brindle Vale | start, capital | 1-12 | forest; meadows, old woods | pine, copper, minnow, dawnpetal; fieldstone crags | lookout, cairns, stump caches, a stone ring; Old Quarry (16-22); the Hollow Stair (endless) |
| B Sallowmere Levels | start | 1-12 | fen, low and wet; the river delta | minnow, trout, dawnpetal, early mirewort; reeds | stilt lanterns, a skiff, a drowned shrine; the Drowned Barrow (14-20) |
| C Gullwick Shore | start | 1-12 | forest + coast: heath, dunes, sea cliffs | minnow, trout, copper and iron in the cliffs, driftwood pine | lookouts, wrecks, cairns; the Gull Caves (15-20) |
| D Mirefen | T2 | 13-28 | fen | trout, pike, mirewort, oak on the islands; fenslate crags | the Stilt Lantern, shrine, skiff; Murkmother's deep |
| E Briarholt | T2 | 13-28 | forest, deep and tangled | oak, iron, mirewort; warrens | bandit hideouts, Old Mossback's grove; Hollin Keep (30-36) |
| F Wrackline | T2 | 13-28 | forest + coast: salt flats, wrack beaches | trout, pike, salt, iron | salt pans, wrecks; the Sunken Steps (32-40) |
| G Ashen Reach | T3 | 27-44 | ash, smouldering hills | ashwood, cobalt, emberthistle, cinderpepper seeds | the Banked Forge, the Old Beacon, Cinder Dens; Kilnheart |
| H Kilnback Ridges | T3 | 30-44 | ash + snow, ridge valleys | iron, cobalt, a few starmetal veins at the east end | miners' cuts, a dead-end east valley |
| I Greyfell | T3 | 27-44 | snow (light): upland moor | ashwood, iron, trout, rimebell (late) | herders' folds, cairns, a ring; the Greyford camp |
| J Whitewold | T4 | 43-62 | snow | ironbark, starmetal, glimmerwater, rimebell | the Sleeper and his pages, the Windharp; the Pale Shepherd |
| K Clinkerlands | T4 | 43-62 | ash, slag fields | cobalt, starmetal, ashwood | slag towers; Stillwater Hollow (calm, 20-26) |
| L The Unwatched | frontier | 50-62 | snow + ash, old-realm ruins | every T4 node, denser | 6-8 beacon sites, old-realm ruins, roaming elites |
| M The Hushlands | sealed | future 60-90 | not generated in detail until opened | none at launch | the Threadbridge (broken) |

Districts: each region lists its districts in route order (authored count and sub-bands, e.g. A: 1-4 around the hub,
4-8 east bank, 8-12 under the Fell, pocket 16-22). Their shapes are seeded Voronoi cells inside the region; the macro
pass sorts them by road distance from the region's entry and hands out the sub-bands in that order (§4.1). A
**pocket** is a district whose band breaks the rule: a dangerous cave in a calm land, or Stillwater Hollow, a warm
calm valley inside the Clinkerlands where hurt travellers rest and rare herbs grow.

### 2.4 Barriers and crossings
| Barrier | Crossing | Kind | Joins | Guard |
|---|---|---|---|---|
| the Sallowrun | Brindle Bridge (12,18) | stone bridge | A-E | none (start road) |
| the Sallowrun | Old Span (12,21) | old-realm bridge | A-D/E | none |
| the Sallowrun | Ferryman's Bell (11,24) | ferry: two jetties, a short ride | B-D | none |
| the Sallowrun | Greyford (12,12) | ford, shallow tiles | I-G | a camp at 30 holds the far bank |
| the Sallowrun | Hoarbridge (12,5) | high bridge | J-K | a Rime Lair at its west end |
| the Fell | Fellstair (7,14) | cut stair up the escarpment | A-I | warden sign "the moor is hard ground" below Lv 24 |
| Kilnback Ridges | Cinder Notch (16,9-11) | pass through the ridge valleys | G-H-K | a Cinder Den in the notch |
| Kilnback Ridges | Smokestair (24-25,9-11) | stair pass | C-H-L | Beaconhold's wardens at its foot |
| the Scald | Scald Ladder (23,14) | closed: a Stonewright work | G-C | opens for everyone when built |
| the Sunder | Threadbridge (26,4) | closed: broken old-realm bridge | L-M | future content |

### 2.5 The route graph (bands along branching routes)
```
          J(43-62) ==Hoarbridge== K(43-62) ---- L frontier(50-62) ==x Threadbridge== M (sealed)
             |                       |  Cinder Notch      | Smokestair
          I(27-44) ==Greyford== G(27-44) ---- H ridges(30-44) ---- (Beaconhold) C
             | Fellstair              |   x Scald Ladder (work) ------------------ C
          A start ==Brindle Bridge== E(13-28) ---------------------------------- C start
             |  ==Old Span==         |
          B start ==Ferry== D(13-28) ---- F(13-28) ---------------------------- C
```
- Every start touches the next band by at least two ways: A reaches E (bridge) and D (Old Span); B reaches D
  (ferry) and E (via A); C reaches E and F by open roads.
- Every T2 region is reachable from two starts, so players from different corners **meet at the T2 hubs** (Hollin
  Cross: A and C; Lampwright's Landing: A and B; Saltcote: C, and B through D).
- Two or more places per band: T1 A/B/C, T2 D/E/F, T3 G/H/I, T4 J/K plus the frontier.
- Shortcuts that skip a band are dangerous on purpose: the Fellstair takes an A player straight up to the T3 moor;
  the Smokestair takes a C player to the ridges and the frontier. Guards and signs say so.
- Dead ends with a reason: the delta's western reedbeds (fishing, the Drowned Barrow), the Wrackline's eastern tip
  (the Sunken Steps), the Whitewold's far north-west (the Sleeper), the ridges' east valley (starmetal), Stillwater
  Hollow (hidden).

### 2.6 The frontier: the Unwatched
- **Why lawless**: the wardens' beacon chain (the Old Beacon's lore) ends at the Beacon Line, the K/L edge and the
  ridge crest above Beaconhold. Beyond it no hub, no factor, no safe ground, no caravan, no respawn: a death there
  wakes you at the nearest hub behind the line (a long walk back is the price; the gold rule stays today's).
- **Best rewards**: T4 nodes at ~1.5x density, roaming elites at band +3, old-realm ruins with the best caches, the
  rarest curios. Bands mix (50-62 at launch) with no smooth gradient.
- **The line moves**: 6-8 beacon sites stand in the Unwatched. Lit (fuel + flame, by players and adventurers,
  §3 chain 2), a beacon is a hub for a while: safe ring, respawn, caravan stop, a muster point. Monsters come to put
  it out. Lighting rules and numbers belong to the game designer (a follow-up spec); R1 only places the sites.

### 2.7 Hubs
| Hub | Region | Kind | Stations and services (reused) |
|---|---|---|---|
| Brindlehollow | A | capital, start | today's town whole: all stations, the order book, Guild Hall, Trophy Lodge, Tannery, Mason's Yard, Tilled Field; Thistledown Croft outside; the Hollow Stair entrance nearby |
| Sallowmere | B | start village | hearth, workbench, factor, a small field, the ferry master |
| Gullwick | C | start village | hearth, forge, factor, jetty |
| Hollin Cross | E | village | forge, workbench, factor, notice board |
| Lampwright's Landing | D | stilt town | alembic, hearth, factor, notice board |
| Sallowmere Stockade | D | outpost (today's kit) | factor, board, watchfire |
| Saltcote | F | village | hearth, factor (salt), quartermaster |
| Scorchwell Redoubt | G | outpost (today's kit) | factor, board, quartermaster, Steaming Well |
| Harpstead | I | herders' village | tannery, trophy lodge, factor |
| Beaconhold | C/H | wardens' fort | forge, factor, guards the Smokestair; start of the Beacon Line |
| Whitecairn | J | village | hearth, alembic, factor |
| Slagwatch | K | fort | forge, factor, quartermaster |
Every non-capital hub reuses the outpost kit (`OutpostSite`, the factor with its own drifting prices, notice board,
watchfire respawn). Plus 2-4 road camps per region (today's roadcamps) as small rests.

### 2.8 Resources by biome
- **Skill mix by ground** (weights replace today's flat 55/45 logging/mining): forest and old woods favour logging and
  herbs; fens and coasts favour fishing (most water tiles get fishing spots); ash and ridges favour mining; snow mixes
  logging (ironbark) and mining (starmetal), with glimmerwater under ice.
- **Tier by district band** (as today: band tier, 25% one lower). Each family's signature herb and seed also grows
  **one tier early as a rare node** in its own ground (mirewort in the Sallowmere Levels, cinderpepper seeds in the
  Ashen Reach's low districts): a level-locked patch a player sees early and comes back for.
- Crags (Stonewright): fieldstone in A, fenslate in D; later tiers' stones go to G and J (with Stonewright 3+).
- Warrens (trapping) in forest and moor districts; nests and hurlers by family, as today.

### 2.9 Travel network
- **Roads** link every hub along the route graph; signposts at every fork name the next hub and its band.
- **Caravan rides** (fast travel): a hub you have visited is written in its factor's ledger; from any hub you may ride
  the next caravan to another visited hub (a fee, a gold sink; a short ride, ~20-40 s, the screen shows the road). The
  wagon is the realm's real caravan, so it can be ambushed and adventurers ride along. None into the Unwatched except
  to lit beacons.
- **Shortcuts**: realm works (the Scald Ladder first; a ford bridge at Greyford later) built by everyone with
  Stonewright blocks; and **lore paths**, personal ones that a player's gathering lore reveals (e.g. Ironbark lore III
  shows a fallen ironbark spanning a Greyfell gorge; Deep-pool lore III shows stepping stones on a Mirefen channel).
- The ferry and the stairs are crossings, not teleports: they keep the world continuous for pathfinding (§5).

### 2.10 Landmarks and secrets
- Per region: one stone ring, 2-4 ruin fields, 3-6 cairns, lookouts in forests, 3-6 secrets. Every secret has a reason
  (a cache, a lore page, a monster, a resource, a path).
- **Realm-wide secret** grown from today's lore: the bottom stones of the cairns carry the looping old-realm script.
  Rubbings from the cairns of several regions read as one sentence that points to the Threadbridge (the way the
  Hushlands open, later). Stone rings line up along sightlines (the Drowned Shrine's reflection already points at one).
- Hidden places: Stillwater Hollow (follow a warm stream), the Gull Caves (entrance at the waterline), cellars under
  Hollin Keep, the Sunken Steps (an old-realm stair into the sea).

## 3. Loops on the map (owner direction, 2026-12-18)
Each region feeds several loops at once, and no region is self-sufficient: what a hub needs grows somewhere else, so
needs pull players and adventurers along the roads. Factors price local goods cheap and far goods dear (the Outpost 2
rule, generalised to every hub), so the price gap between two hubs is the pull.

| Region | Gathering | Crafting (hub) | Trade (sells / wants) | Combat | Croft & field | Works | Party |
|---|---|---|---|---|---|---|---|
| A Brindle Vale | ● T1 all | ● all stations | order book / everything | ○ | ● croft, field | ● Mason's Yard | ○ Hollow Stair, Old Quarry |
| B Sallowmere Levels | ● fish, herbs | ○ hearth | fish, reeds / tools | ○ | ○ field | | ○ Drowned Barrow |
| C Gullwick Shore | ● fish, ore | ○ forge | fish, cliff ore / herbs | ○ | | | ○ Gull Caves |
| D Mirefen | ● fish, herbs | ● alembic | pike, mirewort / food | ● | ○ moonbarley | ○ fenslate | ● Gulper Wallow, Murkmother |
| E Briarholt | ● timber | ○ forge, bench | oak, hides / potions | ● | | | ● hideouts, Hollin Keep, Mossback |
| F Wrackline | ○ fish, salt | ○ hearth | salt / timber | ○ | | | ● Sunken Steps |
| G Ashen Reach | ● ore, herbs | ○ outpost | cinder, cobalt / food, potions | ● | ● cinderpepper | ● Scald Ladder | ● Cinder Den, Kilnheart |
| H Kilnback Ridges | ● ore | ○ forge | ore / food | ● | | | ● Cinder Notch hold |
| I Greyfell | ○ timber, ore | ● tannery, lodge | hides, trophies / ore | ● | | | ○ Greyford camp |
| J Whitewold | ● T4 | ○ alembic | starmetal, rimebell / food | ● | ● frostgourd | | ● Rime Lair, Pale Shepherd |
| K Clinkerlands | ● T4 ore | ● forge | T4 ore / food, fuel | ● | | | ● slag towers |
| L The Unwatched | ● T4, dense | | none: carry it out | ● best | | ○ beacon fuel | ● beacons |

Three chains a player would follow:
1. **Salt to the front.** Saltcote's salt (F) and Mirefen pike (D) go to a hearth; cinderpepper (seeds from G, grown at
   the croft in A) finishes the dish. Front hubs (Scorchwell, Beaconhold, Slagwatch) pay dear for food, so a cook
   who carries it north earns more than one who sells it in Brindlehollow; the hunters it feeds bring cinder and
   cobalt back south to the capital's forge.
2. **Light the line.** Ashwood logs and a cinder flame from G go up the Cinder Notch to a beacon site in the
   Unwatched. Lit, it is a hub for a while (respawn, caravan stop), so a party can hunt the frontier's best drops
   from it; trophies go to Harpstead's lodge for talismans, which make holding the next beacon easier. Adventurers
   haul fuel too and talk about it.
3. **Mend the Scald.** Fieldstone (A) and fenslate (D) are cut into blocks at the Mason's Yard and carried to the
   Scald Ladder work. When it is built, the G-C road opens for everyone: Gullwick's fish reach Scorchwell sooner, the
   two factors' prices draw together, haulers' lanes shift, and C-start players gain a second way north.

**Parties on the map** (behaviour belongs to population2): every hub has a **muster point** (its watchfire or
notice board) where parties form and adventurers gather before setting out. The plan tags **party sites**: the four
camp kinds, world-boss lairs, guarded crossings (Greyford camp, Cinder Notch, Smokestair), pockets (Hollin Keep, the
Sunken Steps, the Drowned Barrow), frontier beacons, caravan escorts and the Hollow Stair. Routes that reward going
together: long roads carry road-camp ambushes that scale with the band, the ferry takes a party for one fare,
caravans share their pay, beacons need several hands. Numbers for these are the game designer's.

## 4. Deterministic generation

### 4.1 Two passes
- **Macro pass** (`src/game/realm/plan.ts`, once per realm, < 100 ms target): from `RealmConfig` + `src/data/realm2.ts`
  + the seed, build the `RealmPlan`:
  - `regionAt(x, y)`: the cell's region, read at `(x + wx, y + wy)` where `wx, wy` are fbm warps (up to ~48 tiles),
    so borders wander but stay a pure function of the tile.
  - districts: seeded Voronoi sites per region (authored count), ordered by road distance from the region's entry,
    authored sub-bands handed out in that order. `districtAt`, `bandAt` pure.
  - rivers: a polyline through the `=` cells' centres with seeded jitter, smoothed; width 4-8 tiles. Peaks, cliffs
    and the chasm from their cells, edged by noise. Crossings are carved where the plan puts them.
  - roads: the route graph's edges, each laid by a coarse A* over macro cells (1,024 nodes: instant), then jittered
    into a polyline. Junctions become signpost sites.
  - hub stamps: each hub's layout is built once on a scratch block (base terrain of that block, then today's town,
    field, lodge, tannery, croft code run with a `TownFrame` origin instead of `TOWN_X/TOWN_Y`), stored as a stamp
    (tiles, solid, stations). The capital's stamp is 128x128; villages reuse the outpost kit in ~32x32.
  - per-region quotas resolved to chunks: unique places, camps, world-boss lairs, rings, pockets, beacon sites.
- **Chunk pass** (`src/game/realm/chunk.ts`): `chunk(cx, cy)` is a pure function of `(seed, plan, cx, cy,
  genVersion)`, generated on demand, never dependent on neighbours or on generation order. Steps, in order:
  1. base terrain per tile from the family (today's zone switch keyed by family), water by fbm, then plan overlays
     (sea, river, peaks, cliffs, chasm);
  2. roads and bridges: tiles within the road width of a road polyline (bridge over water);
  3. hub stamps that overlap the chunk;
  4. decor by `hash2(x, y)` as today (pure per tile);
  5. connectivity repair: flood the chunk, clear decor until every walkable pocket touches a border portal or a road,
     working only >= 2 tiles inside the border;
  6+. features, each step on its own stream `RNG(hash(seed, cx, cy, step))`: nodes, herbs, spawners (family kinds,
     district band), warrens, nests and hurlers, camps, crags, rings and ruins, cairns and signposts, places, pocket
     entrances, beacon sites. Features keep >= 2 tiles from the chunk border, so border tiles stay steps 1-4 only.
- **The border rule**: border tiles come only from steps 1-4, which are pure per tile, so a chunk can compute its
  neighbours' border tiles without generating them, and two chunks always agree on a shared edge.
- **Exact maths in generation**: only integer hashing (`Math.imul`, shifts), `+ - * /`, `Math.floor`, `Math.sqrt`.
  No `Math.sin/cos/hypot/pow/exp` in plan or chunk code (engines may round them differently; today's road code
  uses them, the new code must not): angles come from hashed unit vectors or lookup tables. A test scans the realm
  modules for the forbidden calls. Same code + same seed + same `genVersion` = the same world in Node and every browser.
- **Adding later**: new feature steps go after the last one, on their own stream, as today. After launch, a change
  that moves terrain bumps `genVersion` and needs a relocation rule (a player or adventurer on a tile that became
  unwalkable moves to the nearest hub of their region).

### 4.2 Authored and procedural
- **Authored** (`src/data/realm2.ts`): the 32-line sketch, regions (name, family, band, role, ground mix, resource
  weights, landmark quotas), districts (count, sub-bands in route order, pockets), hubs (cell, kind, kit, stations),
  crossings (kind, guard), route graph edges, unique place assignments, secret list, sealed flags.
- **Procedural** (seed): exact borders, district shapes, river meanders, road wobble, terrain inside chunks, every
  node, spawner, decor, camp and small landmark position, ring sightlines, cairn rubbings' order.

### 4.3 Today's content in the big world (reuse first)
- Zones become **families**; `zoneAt` returns the family (content lookups unchanged), and a new `bandAt` returns the
  level (district band). Spawner kinds are picked as today (`levelOffset` against `band - bandStart`), so a family's
  roster rises with its band; monster stats already scale by spawner level.
- Brindlehollow, the field, Guild Hall, Lodge, Tannery, Mason's Yard and the croft: the capital stamp (§4.1).
- Sallowmere Stockade and Scorchwell Redoubt: kept as outposts in D and G; the outpost kit becomes the village kit.
- Places: one-off stories stay unique (Drowned Shrine and the Stilt Lantern in D, the Banked Forge and the Old Beacon
  in G, the Sleeper and the Windharp in J, the Lookout, Cairn, Stump and Rootgrubber's den in A), keeping their ids.
  Repeatable kinds (lookouts, cairns, stump caches) get instance ids `<region>_<kind>_<n>`.
- Camps by family (Briar Hideout in E and A's edge, Gulper Wallow in D, Cinder Den in G/H, Rime Lair in J/K); world
  bosses in their family's T2-T4 region (Mossback E, Murkmother D, Kilnheart G, Pale Shepherd J); rifts open in any
  district at its band; caravans and haulers run on route-graph edges between hubs; road camps on roads.
- The Hollow Stair: its entrance near Brindlehollow, unchanged (instanced floors are not part of the map).
- New content later (not R1): 2-3 new monster kinds per region, regional bosses for K and L, T5 for the Hushlands.

## 5. Pathfinding at this scale
- **L2, the route graph** (from the plan, no chunk needed): ~300 nodes (hubs, crossings, junctions, district
  centres), edges with road length. Used for world-map travel, caravans, haulers and the coarse simulation of
  adventurers (time = length / speed, no tiles). Query < 0.2 ms.
- **L1, chunk portals** (HPA-style): each generated chunk lists its border portals (contiguous walkable runs,
  split every 16 tiles; ~4-12 per chunk) and the in-chunk distances between them (one BFS per portal at chunk
  generation, ~1-2 ms, cached with the chunk). Abstract A* over portals inside a window of generated chunks (up to
  7x7 = 448 tiles). Budget: p95 <= 2 ms, <= 3,000 expansions.
- **L0, local A*** (today's `findPath`, tile arrays of a chunk pair, `maxIter` 8,000) refines one abstract leg at a
  time as the mover advances; monsters (leashed chases) use L0 only.
- Long trips: L2 legs, each refined lazily (L1 then L0) while the chunks ahead are generated two chunks before arrival.
- Server budgets: path queries per tick capped (population2 sets the share for adventurers); a failed L1 query falls
  back to the L2 road leg. Today's 9 `findPath` callers keep their signature through `WorldLike`.

## 6. Client loading
- **Terrain streams from the seed**: the client builds `RealmPlan` and generates the gen chunks around the player; no
  terrain crosses the network. Budget: <= 6 ms of generation per frame (steps are sliceable), a prefetch ring of one
  gen chunk ahead of the player (a chunk is 14 s of walking); arriving by caravan generates the 3x3 around the hub
  behind the ride screen. Move generation to a Web Worker only if the measured cost misses the budget.
- **Gen chunk store**: LRU of 7x7 = 49 chunks (~16 kB each, < 1 MB) on the client; the server keeps every chunk it
  generated (1,024 max, ~16 MB).
- **3D** (`world3d.ts`): `ensureTerrain` takes its bounds from the config instead of `MAP_W/MAP_H`; render chunks
  stay 16 tiles. The v0.160.2 rules hold: the cache cap is never smaller than the view (`max(64, inView + 16)`),
  frustum culling, flat stand-ins in the map colours while a chunk builds, a per-frame build budget (~6 ms). The view
  distance does not change with the map size. A horizon ring of flat macro-cell quads (region colours) beyond the
  loaded terrain is optional (technical-artist ticket). Float precision at 2,048 units is fine: no floating origin.
- **2D** (`renderer.ts`): the 16-tile chunk canvases (256 kB each) get the same LRU rule (`max(48, inView + 16)`);
  `minimapBase` stops being one whole-map image.
- **Colour tiles**: each gen chunk yields a 64x64 colour image at generation (the minimap's colours); stand-ins, the
  minimap and the explored parts of the world map are built from them (LRU of ~64, ~1 MB).
- **Minimap**: a 184-tile window around the player, composed from colour tiles; hubs, roads and the band of the
  district you stand in.
- **World map**: three zooms. Realm: regions in their colours and names, the river and barriers, hubs, roads,
  crossings (open or closed), band labels, the Beacon Line. Region: districts and their bands, places found, camps
  seen, visited hubs (caravan targets). Local: colour tiles of explored chunks. Unexplored chunks stay parchment
  under the region outline (you know the land is there, not what is in it). Phone: pinch zoom, tap a hub for its
  card (band, services, ride fee). The solo map UI stays as it is.

## 7. Pacing and density (the map's part)
- **First hour**: a new player wakes at a start hub; districts 1-4 lie within ~300 tiles of it, the T2 hub is 2-4 min
  of road away. By Lv 12-14 the signposts point across a bridge or the ferry to a T2 hub that another start also
  feeds: that is where strangers meet.
- **Bands keep company**: each band has two or three regions, each with three or more districts, so players and
  adventurers of one band spread over a few hubs, not the whole map; front hubs (Scorchwell, Beaconhold, Harpstead,
  Slagwatch) gather the mid and late game.
- **Starts**: three, chosen by the player; the default is the start with the most active players in the last hour
  (population2 may override). Each start hub holds a minimum crowd (population2's number).

## 8. Interface with population2.md (what this spec expects)
The map is pure (seed + plan); population2 asks it, it never asks back at generation time.
- `realm.regions()`: `{ id, name, family, band: [lo, hi], role: 'start'|'band'|'frontier'|'sealed', hubs, neighbours }`.
- `realm.districts(region?)`: `{ id, region, band, centre, areaTiles, nodeKinds, monsterKinds, party: boolean }`.
- `realm.hubs()` / `startHubs()`: `{ id, kind, x, y, region, band, stations, safe, musterX, musterY }`.
- `realm.routes()`: the L2 graph (nodes, edges with length, crossing kind, guard band, open flag);
  `travelTime(a, b, speed)`.
- `realm.bandAt / regionAt / districtAt / safeAt (x, y)`, `nearestHub(x, y)`.
- `realm.sitesFor(activity: 'gather'|'hunt'|'trap'|'party', band, near?)`: districts and anchor tiles for the coarse
  simulation to choose targets without tiles; `regionsForBand(band)`.
- The map expects back, at run time: the **interest set** (player positions and full-detail adventurers) each tick to
  wake and sleep chunks: wake radius = population2's full-detail radius + one gen chunk. Optionally per-region counts
  for the world map's "busy" marks.
- Parties: population2 owns forming and behaviour; the map gives muster points and party sites (§3).

## 9. Data and save impact
- **From the seed** (never saved): terrain, regions, districts, roads, hubs, crossings, every node, spawner, camp,
  landmark, place and secret position. Node and spawner runtime state (charges, respawns, alive counts) lives only in
  awake chunks and is dropped when a chunk sleeps (respawns are <= 75 s today; a sleeping chunk wakes full).
- **Stable ids**: a node or spawner is `chunkId * 256 + localIndex`, stable across sessions; regions, hubs and
  crossings have authored ids; districts are `<region><n>`; place instances `<region>_<kind>_<n>`. All immutable once
  the server launches.
- **Saved by the realm** (server, `realms/<id>/`): `RealmConfig` (`plan`, `seed`, `genVersion`, sizes), works built
  (opened crossings), beacon states (`{ id, litUntil, fuel }`), the existing world-time states (bosses, caravans).
- **Saved per player**: position and region; explored mask (1 bit per gen chunk: 128 bytes); visited hubs (caravan
  ledger); found places and secrets by id (today's pattern); lore paths follow from lore ranks (already saved).
- **Solo**: nothing changes. `RealmConfig.plan = 'solo'` builds today's `World`; no `SAVE_VERSION` bump. The server's
  realm format starts at launch (no migrations). The dev harness (R1.5) never writes the solo save.
- `RealmConfig` gains `plan: 'solo' | 'realm2'`, `genVersion`, and uses `mapW`, `mapH`, `chunk` from server-s1 §10.
  Solo: `{ plan: 'solo', mapW: 200, mapH: 200, chunk: 0 }`. Server: `{ plan: 'realm2', mapW: 2048, mapH: 2048,
  chunk: 64, genVersion: 1 }`.

## 10. R1 tickets (in order, one night each)
| # | Slice (owner) | Done looks like |
|---|---|---|
| R1.0 | `RealmConfig` and `WorldLike` (engine + world-builder): the interface (`tile`, `walkable`, `zoneAt` = family, `bandAt`, `regionAt`, `safeAt`, `findPath`, node and spawner queries by rect); solo `World` implements it; audit the ~70 `ZONES[...]` and 64 `zoneAt` uses (family or band) | simhash unchanged, solo `bandAt` equals today's levels on every tile, all tests and build pass, DOM-free test passes |
| R1.1 | The plan (world-builder): `data/realm2.ts` (sketch, regions, districts, hubs, crossings, routes), `realm/plan.ts` (warped borders, districts and bands by road order, river and road polylines, route graph) | tests: every hub reachable on the route graph; each start touches a T2 two ways; every band has >= 2 regions; bands rise along every edge except authored shortcuts and pockets; plan < 100 ms; golden hash; forbidden-maths scan |
| R1.2 | Chunk terrain (world-builder): steps 1-5, border rule, exact maths | tests: a chunk's bytes are identical whatever the generation order; shared edges agree; every road polyline walkable end to end across chunks; golden hashes of 16 sample chunks; p95 <= 15 ms per chunk in Node |
| R1.3 | Chunk content (world-builder): nodes by biome weights and district tier, herbs and early signature nodes, spawners by family and band, warrens, nests, hurlers, camps, crags, rings, ruins, cairns, signposts; stable ids; hub stamps (capital via `TownFrame`, village kit) | tests: densities per 100 walkable tiles within +-20% of solo's per tier; every node and spawner reachable from a chunk portal; capital stations reachable; ids stable across runs |
| R1.4 | `BigWorld` and pathfinding (engine): chunk store (client LRU, server keeps all), portals, L1/L0, L2 travel, lazy refinement | tests: 1,000 random queries in 7x7 windows: same reachability as plain A*, cost <= 1.15x optimal, p95 <= 2 ms; hub-to-hub L2 times; <= 20 kB per chunk |
| R1.5 | Dev harness (gameplay): `?realm=big` (hidden, dev only, in-memory save) runs `Game` on `BigWorld` at a start hub; monsters and nodes from awake chunks; the sim off or tiny until R2 | headless scenario: walk Brindlehollow -> Hollin Cross by road, fight and gather on the way, no errors; the solo save untouched (test) |
| R1.6 | Streaming 2D and minimap (technical-artist): colour tiles, LRU caps >= view, minimap window, generation budget per frame, prefetch | shots: town and wild in big mode, 2D and phone; 0 rebuild storms at the widest zoom; frame budget kept while walking |
| R1.7 | Streaming 3D (technical-artist): `ensureTerrain` on config bounds, stand-ins from colour tiles, caps, frustum | shots: 3D town, wild, a crossing, a ridge pass, night; steady frame at the widest zoom with 0 rebuilds; memory steady after a 10 min walk |
| R1.8 | World map for a big world (ui-ux): three zooms, fog by explored mask, hubs, roads, crossings, bands, Beacon Line, phone pinch | shots desktop and phone; explored mask persists in the harness; solo map unchanged |
| R1.9 | Places, pockets, bosses, camps and beacon sites into regions (world-builder): unique places once, instance ids, lairs, the Hollow Stair entrance, frontier sites (behaviour later) | every place and pocket reachable by the pathfinder from its region's hub; shots staged at three new places |
Then (R1.10 or R2, game designer first): caravan rides between visited hubs, the Scald Ladder work, beacon lighting.

## 11. Risks, budgets, open questions

### Budgets
| What | Budget |
|---|---|
| Plan build | < 100 ms (Node and browser) |
| Chunk generation | p95 <= 15 ms (Node); client <= 6 ms per frame, sliced |
| Chunk record | <= 20 kB (tiles, solid, district, portals, features) |
| Path query | L2 < 0.2 ms, L1 p95 <= 2 ms, L0 `maxIter` 8,000 |
| Client memory, map side | gen chunks 49 (< 1 MB), colour tiles ~64 (~1 MB), 2D canvases `max(48, inView + 16)` |
| Server memory, map side | all 1,024 chunks ~16 MB |
| Player save, map side | < 1 kB (mask, hubs, position) |

### Risks
- **Thin content over a big land**: ~40 monster kinds and 4 node tiers spread over 12 regions can feel samey. Region
  identity comes from ground, hubs, places, pockets and loops at first; new monsters per region must follow (a
  standing content lane after R1). The Hushlands stay sealed until there is content worth the walk.
- **Refactor reach**: `MAP_W` appears 295 times in 13 files, `.tiles[` 53 times; going through `WorldLike` and
  keeping solo `World` as is limits the blast; the big world only runs behind the dev flag until S2.
- **Engine maths**: one engine rounding a border tile differently would desync client and server; the exact-maths
  rule, its scan test and a server-sent chunk hash check (S2) cover it.
- **Empty roads**: 100x the land with ~100x the adventurers only works if population2 concentrates them near
  players and on roads; the map gives the anchors, the density test is population2's.
- **Walk time**: ~10 min coast to coast; caravan rides and lore paths keep it from becoming a chore.

### Open questions for the Producer
1. Starts: does the player choose among three (recommended, default = busiest), or does the realm pick?
2. The frontier: confirm "lawless" means no safe ground, no factor, no caravan and a wake-up behind the line, with no
   player-versus-player and no item drop (S3 may revisit with the owner's direction).
3. Trade: one order book in the capital plus distance-priced factors at every hub (recommended), or regional books?
4. The croft in a shared realm: one plot per player near their home hub (S3)? R1 keeps a single croft site by the
   capital.
5. Content lane: who owns "2-3 new monster kinds per region" after R1 (world-builder + narrative + technical-artist),
   and at what pace?
6. The Hushlands: opened by a later realm event (the Threadbridge mended), with T5 content: confirm it stays sealed
   at launch.
7. Names: the critic-editor checks every name in §2 for collisions with other games.

## Panel
(pending)

## Panel verdict and Producer decisions (2026-12-18) — these override the sections above
Panel: arpg 3 · newcomer 3 · skiller 3.5 · sim 3.5 · editor 3 (all REWORK, no REJECT) -> **REWORK**. R1.0 (`RealmConfig`,
`WorldLike`, the zone audit) may start now; a world-builder folds the points below into §2-§10 before R1.1.
1. **Launch scope** (editor): the whole 2048² realm is generated, but about 6 regions open at launch with authored
   content (A, B, D, E, G and a frontier stub); the others are visible on the map as sealed, "unwoven" lands that open
   over the first weeks through realm events driven by players and adventurers (this is also the sim critic's
   "map that changes"). The Hushlands stay sealed until a later event. The owner's "x100" stays true in size.
2. **R1 gate** (editor): R1 stops at R1.5 (dev harness) until one real walk from the capital to the first T2 hub is
   fun (Producer judges from shots and a scenario); R1.6-R1.9 follow.
3. **Names** (editor): "The Sunder" and "Whitecairn" are renamed (originality); "Greyford" becomes "Heronford" (too
   close to Greyfell). Borders warp much more than 48 tiles; the Beacon Line is a real chain shown on the map, and it moves.
4. **Frontier** (arpg, sim): a reward tilt (+1 affix tier on drops, a frontier-only currency or set) and a soft cost
   for dying behind the line (a short debuff and a modest gold loss; no item drop, no player-versus-player). A confirm
   prompt before crossing ("No respawn behind the line").
5. **Monsters** (arpg): launch gate per open region: 1 signature monster with one readable mechanic and 1 regional
   elite; regions K and L get a boss before T4 ships. Owner of the lane: world-builder + technical-artist, about 2
   kinds a night. Each pocket drops one signature base or affix pool.
6. **Prices and hauling** (skiller, sim): Q3 = distance-priced factors AND hub-bound orders (goods listed at a hub; the
   capital's book is the deepest). Each chain has a numeric haul-margin rule (a haul between adjacent hubs pays at
   least ~1.3x the same time gathering) checked by a diag line. Needs name the hub where they are filled.
7. **Travel** (skiller): a free ride back to the last hub used after more than a day away; the signpost unlocks the
   first ride to a hub one band above. Pure gatherers reach higher bands through escort contracts.
8. **First hour and readability** (newcomer): the guided goals name a destination (minimap and map pin), roads and
   districts are tinted by danger against the player's level, signposts show bands, elite packs are visible before
   they are in range. Start picker: three cards (one-line identity, live online count, "Recommended: busiest"),
   "I don't mind" takes the busiest, "you can walk or ride to the others later". Hub cards (R1.8): band, services,
   fee, one-tap "Ride here", "Set as destination"; big targets on phones.
9. **People and change** (sim): 2-3 named resident adventurers per hub (home hub, trade, recurring need); at least two
   more activity-driven map changes besides the Scald Ladder and the beacons (a bridge built at a ford by a work, a
   village that gains a station from donations, a road camp lost to monsters).
Open questions answered: 1 the player chooses, default the busiest; 2 lawless as above; 3 hub-bound orders; 4 S3: one
croft plot per player near their home hub; 5 see point 5; 6 the Hushlands stay sealed at launch.
