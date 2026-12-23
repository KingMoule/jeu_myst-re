# Map 2.0: the Realm 2.0 world (spec, pre-production 2026-12-18, reworked after the panel)

World-builder spec (game-designer lens) for the server's fresh-start realm (docs/SERVER.md "Realm 2.0"). Map only;
adventurers, pacing numbers and parties are `docs/design/population2.md` (its interface is §8). The solo game keeps
today's 200x200 map, untouched, through `RealmConfig` (server-s1.md §10).

## 1. Fantasy, pillars, priority
The server realm is the whole March: thirteen lands with their own ground, people, hubs and story, split by a river,
ridges, cliffs and a chasm. All are generated at launch (the owner's "x100" holds in size), but six are **woven**
(open); the rest lie **unwoven** under a pale haze and open one by one over the first month through works players and
adventurers fill together. Players climb branching roads, meet in the middle bands and push past the Beacon Line, a
moving chain of lit beacons beyond which no one keeps the peace. Pillars 1 (a realm that changes), 2 (goods cheap
where they grow, orders bound to hubs), 3 (every land feeds every loop), 5 (lands open without moving the map), 6
(rides, a free ride home after time away). **Originality** (critic-editor): only the structure comes from big online
and skilling worlds (lands, several starts, bands on branching routes, guarded crossings, a frontier, unlockable
travel); names grow from our lore (the wardens' beacons and tallies, the lampwright, the Windharp herders, the cairn
script, the weave that frayed at the Ravel); lands open through works, never a calendar or a purchase; rides use the
realm's real caravans; dying past the line costs a little gold and nerve, never items; no player-versus-player.

## 2. The macro layout

### 2.1 Scale and units
- 2048x2048 tiles (~105x today's area) in 32x32 **gen chunks** of 64x64 tiles; one macro cell = one gen chunk.
  Walking 4.4 tiles/s: Brindlehollow to Hollin Cross ~2.5 min, to Scorchwell ~6 min, coast to coast ~10 min.
- **Regions** (13: 6 woven at launch, 6 unwoven, 1 sealed for later) -> **districts** (4-6 per region, ~65, each about
  today's whole map). A district carries a sub-band; bands rise along roads, not radius.

### 2.2 The sketch (1 character = one 64x64 macro cell, north up; land borders warp by up to ~160 tiles, §4.1)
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
10   ~~IIIIIIIIII=H*H*HHH*HH*HHHH*HH~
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
Legend: `~` sea; `=` the Sallowrun (deep river); `^` peaks (the Fell in row 14, the Kilnback Ridges in rows 9 and
11); `!` the Scald (cliffs); `#` the Ravel (chasm); `+` open crossing; `x` closed crossing; `*` beacon site. Hubs: `1`
Brindlehollow, `2` Sallowmere, `3` Gullwick, `4` Hollin Cross, `5` Lampwright's Landing, `6` Saltcote, `7`
Scorchwell Redoubt, `8` Harpstead, `9` Beaconhold, `w` Rimegarth, `n` Slagwatch, `t` Sallowmere Stockade. Pockets:
`h` the Hollow Stair, `q` the Old Quarry, `k` Hollin Keep, `g` the Gull Caves, `b` the Drowned Barrow, `u` the Sunken
Steps, `v` Stillwater Hollow. A marker cell belongs to the region of most of its four neighbours. The sketch **is the
data** (`data/realm2.ts`, §4.1); the woven lands and the opening order are data too (§2.7), not drawn in it.

### 2.3 Regions
| Region | Role, band | Launch | Family, ground | Resources (tier by band) | Landmarks and pockets |
|---|---|---|---|---|---|
| A Brindle Vale | start, capital, 1-12 | woven | forest; meadows, old woods | pine, copper, minnow, dawnpetal; fieldstone | lookout, cairns, stump caches, a ring; Old Quarry (16-22); the Hollow Stair |
| B Sallowmere Levels | start, 1-12 | woven | fen, low and wet; the delta | minnow, trout, dawnpetal, early mirewort | stilt lanterns, a skiff, a drowned shrine; the Drowned Barrow (14-20) |
| C Gullwick Shore | start, 1-12 | opens 1st | forest + coast: heath, cliffs | minnow, trout, cliff copper and iron | lookouts, wrecks, cairns; the Gull Caves (15-20) |
| D Mirefen | T2, 13-28 | woven | fen | trout, pike, mirewort, island oak; fenslate | the Stilt Lantern, the Drowned Shrine; Murkmother's deep |
| E Briarholt | T2, 13-28 | woven | forest, deep and tangled | oak, iron, mirewort; warrens | bandit hideouts, Old Mossback's grove; Hollin Keep (30-36) |
| F Wrackline | T2, 13-28 | opens 2nd | forest + coast: salt flats | trout, pike, salt, iron | salt pans, wrecks; the Sunken Steps (32-40) |
| G Ashen Reach | T3, 27-44 | woven | ash, smouldering hills | ashwood, cobalt, emberthistle, cinderpepper seeds | the Banked Forge, the Old Beacon (root of the line), Cinder Dens; Kilnheart |
| H Kilnback Ridges | launch frontier, 40-52 | woven, past the line | ash + snow, one long ridge valley | iron, cobalt, starmetal east; nodes x1.5 | 5 beacon sites, miners' cuts, old-realm ruins |
| I Greyfell | T3, 27-44 | opens 3rd | snow (light): upland moor | ashwood, iron, trout, rimebell (late) | herders' folds, cairns, a ring; the Heronford camp |
| J Whitewold | T4, 43-62 | opens 5th | snow | ironbark, starmetal, glimmerwater, rimebell | the Sleeper and his pages, the Windharp; the Pale Shepherd |
| K Clinkerlands | T4, 43-62 | opens 4th | ash, slag fields | cobalt, starmetal, ashwood | slag towers; Stillwater Hollow (calm, 20-26) |
| L The Unwatched | deep frontier, 50-62 | opens 6th | snow + ash, ruins | every T4 node, x1.5 | 6-8 beacon sites, ruins, roaming elites |
| M The Hushlands | sealed, future 60-90 | a later event | terrain only until opened | none | the Threadbridge (broken) |

Tiers follow today's content (T1 1-14, T2 13-28, T3 27-44, T4 43-62, T5+ later). "Family" is today's zone key (1
forest, 2 fen, 3 ash, 4 snow) for monsters, nodes, herbs, decor, camps, nests and bosses; levels come from the district
band. Districts are authored per region in route order (count and sub-bands, e.g. A: 1-4 by the hub, 4-8 east bank,
8-12 under the Fell, pocket 16-22) on seeded Voronoi cells (§4.1). A **pocket** breaks the band rule: a dangerous cave
in a calm land, or Stillwater Hollow, a warm calm valley where hurt travellers rest and rare herbs grow.

### 2.4 Barriers and crossings
| Barrier | Crossing | Kind | Joins | Guard | Launch |
|---|---|---|---|---|---|
| the Sallowrun | Brindle Bridge (12,18) | stone bridge | A-E | none (start road) | open |
| the Sallowrun | Old Span (12,21) | old-realm bridge | A-D/E | none | open |
| the Sallowrun | Ferryman's Bell (11,24) | ferry: two jetties | B-D | none | open |
| the Sallowrun | Heronford (12,12) | ford: shallow, slow tiles | I-G | a camp at 30 holds the far bank | with I |
| the Sallowrun | Hoarbridge (12,5) | high bridge | J-K | a Rime Lair at its west end | with J |
| the Fell | Fellstair (7,14) | cut stair | A-I | warden sign "the moor is hard ground" below Lv 24 | with I |
| Kilnback Ridges | Cinder Notch (16,9-11) | pass, south half G-H, north half H-K | G-H-K | a Cinder Den in the south notch | south open, north with K |
| Kilnback Ridges | Smokestair (25,11; 24,9) | stair, south C-H, north H-L | C-H-L | Beaconhold's wardens | south with C, north with L |
| the Scald | Scald Ladder (23,14) | a Stonewright work | G-C | opens for everyone when built | work after C |
| the Ravel | Threadbridge (26,4) | broken old-realm bridge | L-M | future content | sealed |

### 2.5 The route graph (bands along branching routes)
```
J·5 (43-62) ===== Hoarbridge ==== K·4 (43-62) ----------- L·6 (50-62) ==x Threadbridge== M (later)
 |                                |  Cinder Notch, north  |  Smokestair, north
 |                                H (40-52) frontier -----+== Smokestair, south == C·1 (Beaconhold)
 |                                |  Cinder Notch, south
I·3 (27-44) ===== Heronford ===== G (27-44) . . x Scald Ladder (a work, after C·1) . . C·1
 |  Fellstair                     |
A (1-12) start ==Brindle Bridge== E (13-28) . . Shore Road (threshold) . . . . . . . . C·1 start
 |  == Old Span ==                |
B (1-12) start ===== Ferry ====== D (13-28) . . causeway (threshold) . . F·2 (13-28) --- C·1
```
`·n`: unwoven at launch, opens n-th (§2.7); `. .`: closed until a threshold or work is done; Old Span: A to D and E.
Every start touches the next band two ways (B reaches E through A or D); both launch T2 hubs are fed by both starts,
so strangers **meet at the T2 hubs**. Two or more lands per band once all are woven; at launch T3 is G alone, its
districts giving population2 its ">= 2 places per band". Dangerous shortcuts on purpose, with guards and signs: the
Fellstair (A up to the T3 moor), the Smokestair (C into the frontier). Dead ends with a reason: the delta's reedbeds
(the Drowned Barrow), the Wrackline's tip (the Sunken Steps), the Whitewold's north-west (the Sleeper), the ridges'
east valley (starmetal, the last beacon site), Stillwater Hollow (hidden).

### 2.6 The frontier and the Beacon Line
- **The line is a chain.** Each beacon site has a fixed place in an authored chain (`after`: the site before it) and
  counts only while lit and **linked** (the site before it is lit); a linked beacon is a hub for a while (safe ring,
  respawn, caravan stop, muster point). The **Beacon Line** runs through the last linked site of each branch; the
  world map draws it live (lit links glow, a doused link leaves a gap, the land past it is hatched). It moves forward
  when the realm lights the next site, back when monsters put one out.
- **At launch** the root is the Old Beacon in G and the chain climbs the Cinder Notch into the Kilnback Ridges (H), the
  **launch frontier**: a ~1,100-tile ridge valley with 5 sites (`*`), bands 40-52 rising east but mixed (+-3 per
  district), T3-T4 nodes. With K and L the chain goes on north and up the Smokestair; Beaconhold becomes a second root.
- **Past the line**: no factor, no caravan, no respawn. A death wakes you at the last linked site or nearest hub,
  **Shaken** (10 min: -10% damage and movement) and 5% lighter in carried gold (at most 50 x level; ledger
  `frontier_death`, a sink). No item drop, no player-versus-player. A **confirm prompt** first: "Past the Beacon
  Line: no respawn, no caravan, and a death costs a little gold. [Go on] [Turn back]" ("Don't ask again today").
- **Reward tilt**: nodes x1.5, roaming elites at band +3, affixes rolled one tier higher, the best ruin caches. Elites,
  beacon defence and caches give **Watch Tallies** (bound, after the wardens' tallies on the beacon plinths), spent at
  the line's quartermaster (Scorchwell at launch) on a frontier-only set (`sets.ts`) and fuel.
- **Lighting** takes fuel (ashwood, a cinder flame from G) and several hands; Ridge Snuffers (§2.12) and raids douse
  sites. Fuel, burn time and raids are the game designer's (a follow-up spec); R1 places sites and chain order.

### 2.7 Unwoven lands and the order they open in
An unwoven land is generated like any other, so weaving it in never moves the map. The world map shows it as faded
parchment with its name, outline and threshold progress; a pale haze stands at its **thresholds** (the crossings and
roads into it) and turns walkers back ("The road fades into the haze."); its route edges are closed to pathfinding,
caravans and the sim. A **threshold work** weaves it in: authored goods (blocks, planks, bars, food for the crews)
plus one **deed** (break the camp holding the threshold, or hold the line), filled by players and adventurers
together; masons, haulers and fighters take its needs (§3.2), and every delivery is a real transfer, never minted.
**Rules**: one land at a time, in the order below; none finishes before its `notBefore` realm day; works are sized so
adventurers alone would fill one by about twice that day, so players set the pace; a land's signature monster and
elite must have shipped (§2.12). Progress shows on every board, 50% and 90% are announced, contributors are named in
chat. **Opening**: the haze lifts in a sweep, roads and hubs light up on the map, residents arrive by caravan.

| # | Land | Threshold | Work and deed | notBefore |
|---|---|---|---|---|
| 1 | C Gullwick Shore (third start) | the Shore Road, E's east edge | fieldstone blocks, oak planks; break the Briar Hideout on the road | day 3 |
| 2 | F Wrackline | the causeway at D's east edge | slate blocks, oak planks, pike for the crews; drain a Gulper Wallow | day 7 |
| 3 | I Greyfell | the Fellstair (Heronford opens with it) | fieldstone blocks to recut the stair; break the far-bank camp | day 12 |
| 4 | K Clinkerlands | the Cinder Notch, north mouth | iron and cobalt bars for a gate; hold the Notch site linked for 2 h | day 18 |
| 5 | J Whitewold | Hoarbridge, and the I-J moor road | ashwood planks, cobalt bars; break the Rime Lair at Hoarbridge | day 24 |
| 6 | L The Unwatched | the Smokestair, north | every H site linked at once | day 30 |
| - | M The Hushlands | the Threadbridge | a later realm event (the cairn sentence read, the bridge mended), T5 | later |

C's opening also opens the Smokestair's south half, Beaconhold and the Scald Ladder work. The data stays general
(`seal: { order, notBefore, thresholds, work, deed }` per region): a later realm can pick other lands and orders.

### 2.8 Hubs
| Hub | Region | Kind | Stations and services (reused) | Residents: trade, recurring need at this hub |
|---|---|---|---|---|
| Brindlehollow | A | capital, start | today's town whole (all stations, the deepest book, Guild Hall, Lodge, Tannery, Mason's Yard, field); Thistledown Croft; the Hollow Stair nearby | Pellmund: mason, fenslate; SaltyKettle: cook, pike; Ivewyn: merchant, hauls to Scorchwell |
| Sallowmere | B | start village | hearth, workbench, factor, a small field, the ferry master | Fenric: fisher, copper tools; LilPebble: newcomer, an escort to the Drowned Barrow |
| Hollin Cross | E | village | forge, workbench, factor, board; a donation slot for an alembic (§3.3) | Corvash: smith, iron ore; SneakyBadger: trapper, mending draughts |
| Lampwright's Landing | D | stilt town | alembic, hearth, factor, board | Syliel: alchemist, dawnpetal; Dunthas: pike fisher, bait |
| Sallowmere Stockade | D | outpost (today's kit) | factor, board, watchfire | IronGoose: fighter, food; Halka: gatherer, an escort into the deep fen |
| Scorchwell Redoubt | G | outpost (today's kit) | factor, board, the line's quartermaster, Steaming Well | Torgar: fighter, food; Quinelle: beacon-keeper, ashwood; GrimSpoon: cook, pike |
| Gullwick | C | start village | hearth, forge, factor, jetty | when C opens |
| Saltcote | F | village | hearth, factor (salt), quartermaster | when F opens |
| Harpstead | I | herders' village | tannery, trophy lodge, factor | when I opens |
| Beaconhold | C/H | wardens' fort | forge, factor, guards the Smokestair; a root of the line | when C opens |
| Rimegarth | J | village | hearth, alembic, factor | when J opens |
| Slagwatch | K | fort | forge, factor, quartermaster | when K opens |

Non-capital hubs reuse the outpost kit (`OutpostSite`: factor, board, watchfire respawn) with a **muster point** at
the watchfire; 2-4 road camps per region. Residents are authored adventurers with this home hub (working names).

### 2.9 Resources by biome
- **Skill mix by ground** (replaces the flat 55/45 logging/mining): forests favour logging and herbs, fens and coasts
  fishing, ash and ridges mining; snow mixes ironbark, starmetal and glimmerwater. **Tier by district band** (25% one
  lower, as today); each family's signature herb and seed also grows **one tier early as a rare node** in its ground.
- Crags: fieldstone in A, fenslate in D, later ones in G, J. Warrens in forest and moor; nests, hurlers by family.

### 2.10 Travel network
- **Roads** link the hubs along the route graph, with **band signposts** at every fork (§7). **Caravan rides**: a
  visited hub is written in its factor's ledger; from any hub you may ride to a written hub (a fee, a sink; ~20-40 s).
  It is a real caravan: ambushes happen, adventurers ride along. Past the line, only to linked beacons.
- **Welcome back**: after more than a day away (24 h since the last logout), the first ride to the last hub you used
  (traded, crafted, rode or rested at) is free, from wherever you stand. **Signpost rides**: reading a band signpost
  unlocks one ride (usual fee) to the hub it names one band above your highest written hub, before you go there.
- **Escort contracts**: a gatherer whose site lies a band above their combat level posts an escort (population2 need
  4); fighters, a party or the player walk them there and back for pay. A pure gatherer player hires one at the board.
- **Shortcuts**: works (§3.3) and personal **lore paths** (Ironbark lore III: a fallen ironbark over a Greyfell
  gorge; Deep-pool lore III: stepping stones on a Mirefen channel). The ferry and stairs are crossings, not teleports.

### 2.11 Landmarks and secrets
- Per region: a stone ring, 2-4 ruin fields, 3-6 cairns, forest lookouts, 3-6 secrets, each with a reason (a cache, a
  lore page, a monster, a resource, a path). Hidden places: Stillwater Hollow (follow a warm stream), the Gull Caves
  (at the waterline), cellars under Hollin Keep, the Sunken Steps (an old-realm stair into the sea).
- **Realm-wide secret**: the cairns' bottom stones carry the looping old-realm script; rubbings from several regions
  read as one sentence pointing to the Threadbridge (the Hushlands' way, later). Stone rings line up on sightlines.

### 2.12 Monsters: the gate per land
Each woven land has **one signature monster** (a regular kind of its family, one readable mechanic, one new material
for an existing recipe line) and **one regional elite** (unique, named, roams one district at band top +2, respawns
~30 min, visible from ~40 tiles); each pocket has a **signature drop**. Adventurers hunt them and boast of the elites.

| Land | Signature monster: mechanic | Regional elite: mechanic | Pocket: signature drop |
|---|---|---|---|
| A | **Stonebrow Ram**, Headlong: paws while a line marks its path (1.5 s), charges, stuns itself 2 s on rock or trunk | **Wat Coppersmile**, hedge captain, Rally Horn: at half health a horn call (1.5 s); two Hedge Bandits join unless a hit breaks it | Old Quarry: Quarrier's Maul (two-hand base) |
| B | **Reedback Snapper**, Shell-up: at every 22% of its health lost (not per hit, so fast weapons are not punished; it creaks first) it shuts its shell (a glint, 3 s): -80% damage taken, no bite | **Gristlejaw**, delta pike, Bank Lunge: ripples ring a bank spot (1.5 s), then it bursts out there (a quarry dead, gone or safe by then: it just surfaces). Its signature: The Undertooth (`u_undertooth`) | Drowned Barrow: Barrowtide pool (rings, amulets: life per hit, regen) |
| D | **Lampmoth**, Dust Ring: it drifts back (1.4 s) shedding a ring of dust, then the dust slows anyone in it by 50% for 3 s, but for the pool of light under its lamp: keep up with it, or get out | **Thrumgill**, drumming newt, Drum Pulse: throat swells (2 s), a pulse rolls out 5 tiles and throws you back; trunks and rocks stop it; every third sounds twice | (Murkmother keeps the boss drops) |
| E | **Hollin Stag**, Antler Sweep: head down (1 s, an arc in front), then a 120° sweep; stand behind | **Hackthorn**, briar bear, Thorn Coat: bristles (1 s flash), then 3 s when melee hits prick back | Hollin Keep: Keepward Shield (shield base) |
| G | **Ashrunner**, salamander, Ring of Fire: it runs a marked circle round you (1.6 s) that burns when it closes; stand in its way to trip it, never chase (a plain burning trail is the Kindlehound's) | **Ashbanner Vell**, raider warlord, Ash Banner: plants a banner (1 s); she and raiders under it take half; stand at its foot (1.4 s) to pull it down, or draw her away | (Kilnheart keeps the boss drops) |
| H | **Ridge Snuffer**, Douse: at a beacon or watchfire it channels 4 s under a grey column; a hit breaks it, or the flame loses a quarter of its fuel | **the Lamp-Eater**, troll with a stolen brazier, Brazier Spin: winds up (1.5 s, a ring), spins fire, reels 2 s | ruin caches: Watch Tallies |
| C | **Shingle Urchin**, Spine Volley: curls (1.2 s) while 4 spokes light, one through you, then spines fly down them; every third, a second set fills the gaps 0.8 s later | **Old Clatterjack**, tide crab, Breaker: drums (1.6 s) while a band lights from your side, a wave sweeps it; shelter in the dry lee behind his shell; every third, the backwash rolls back | Gull Caves: Gullbone Bow |
| F I J K L | written before each land opens | | Sunken Steps: Deepstep pool (evasion, movement); Stillwater Hollow: a calm herb |

**Gate and lane**: these six pairs ship before the server launches, no land opens without its pair, and K and L need a
boss before T4 opens. Owner: world-builder (data, behaviours) + technical-artist (models), words by the narrative
designer; ~2 kinds a night from now, A and E first (the R1.5 walk). Region-tagged: solo spawners ignore them.

## 3. Loops on the map (owner direction, 2026-12-18)
Each hub needs what grows elsewhere, so needs pull everyone along the roads (rows C, F, I-L join when woven).

| Region | Gathering | Crafting (hub) | Trade (sells / wants) | Combat | Croft & field | Works | Party |
|---|---|---|---|---|---|---|---|
| A Brindle Vale | ● T1 all | ● all stations | deepest book / everything | ○ | ● croft, field | ● Mason's Yard | ○ Hollow Stair, Old Quarry |
| B Sallowmere Levels | ● fish, herbs | ○ hearth | fish, reeds / tools | ○ | ○ field | | ○ Drowned Barrow |
| C Gullwick Shore | ● fish, ore | ○ forge | fish, cliff ore / herbs | ○ | | | ○ Gull Caves |
| D Mirefen | ● fish, herbs | ● alembic | pike, mirewort / food | ● | ○ moonbarley | ○ fenslate | ● Gulper Wallow, Murkmother |
| E Briarholt | ● timber | ○ forge, bench | oak, hides / potions | ● | | ● Shore Road | ● hideouts, Hollin Keep, Mossback |
| F Wrackline | ○ fish, salt | ○ hearth | salt / timber | ○ | | | ● Sunken Steps |
| G Ashen Reach | ● ore, herbs | ○ outpost | cinder, cobalt / food, potions | ● | ● cinderpepper | ● Scald Ladder | ● Cinder Den, Kilnheart |
| H Kilnback Ridges | ● ore, dense | | none: carry it out | ● best at launch | | ● beacon fuel | ● beacons, the Lamp-Eater |
| I Greyfell | ○ timber, ore | ● tannery, lodge | hides, trophies / ore | ● | | ○ Heronford bridge | ○ Heronford camp |
| J Whitewold | ● T4 | ○ alembic | starmetal, rimebell / food | ● | ● frostgourd | | ● Rime Lair, Pale Shepherd |
| K Clinkerlands | ● T4 ore | ● forge | T4 ore / food, fuel | ● | | | ● slag towers |
| L The Unwatched | ● T4, dense | | none: carry it out | ● best | | ○ beacon fuel | ● beacons |

### 3.1 Three chains at launch
1. **Food to the front**: minnow and Mirefen pike go to a hearth, cinderpepper (seeds from G, grown at A's croft)
   finishes the dish; Scorchwell and linked beacons pay dear for food; the hunters it feeds bring cinder and cobalt
   back to the capital's forge (Saltcote's salt joins with F). Legs: Sallowmere, the Landing -> Brindlehollow (fish);
   Brindlehollow -> Hollin Cross -> Scorchwell (meals); Scorchwell -> Brindlehollow (cinder).
2. **Light the line**: ashwood and a cinder flame go up the Cinder Notch to the next site, a hub a party then hunts
   from; trophies feed the capital's lodge (talismans to hold the next site), Watch Tallies come back. Adventurers
   haul fuel too. Legs: Scorchwell -> the Notch site, then site to site.
3. **Weave the next land**: blocks from the Mason's Yard (fieldstone, fenslate) and oak planks go to the open
   threshold (the Shore Road first), later other works. Legs: the Landing -> Brindlehollow -> Hollin Cross.

### 3.2 Prices, orders and needs
- **Distance-priced factors**: a factor quotes `resting price x m`, `m` = 0.80 where the good grows, rising with road
  minutes to the nearest woven hub that yields it, up to 1.60; outpost2's price walk, easing and purse stay.
- **Hub-bound orders**: an order belongs to the hub where it was placed (a sell order's goods wait in that hub's stash;
  a buy order is filled by goods delivered there). Every book can be read from anywhere: prices travel, goods do not.
  The capital's book is the deepest. **Needs name their hub** (population2 §6): "6 x Raw Pike at Scorchwell Redoubt",
  on the board, in the whisper and as a map pin; threshold works and donation slots post needs the same way.
- **Haul-margin rule**: on every chain leg between adjacent hubs, a 20-unit load bought at one factor and sold at the
  other (tax and price walk included), over road time + 1 min of trading, earns at least **1.3x** the gold per minute
  of gathering that good at the leg's band; `m`'s slope is tuned until all pass. Diag (`DIAG=1`,
  tests/diag.test.ts): one line per leg, e.g. `haul food landing->brindlehollow pike x1.42`; < 1.3 fails, > 2.5 warns.

### 3.3 Parties and changes on the map
- **Party sites** (behaviour is population2's): camps, world-boss lairs, guarded crossings (Heronford camp, Cinder
  Notch, Smokestair), pockets, beacon sites, threshold deeds, caravan escorts, the Hollow Stair. Long roads carry
  ambushes scaled to the band, the ferry takes a party for one fare, caravans share pay, beacons need several hands.
- **The map changes** (besides thresholds and the line; each realm-saved, announced, drawn on the world map):
  1. **The Scald Ladder** (after C): built, it opens G-C, Gullwick's fish reach Scorchwell sooner, prices draw together.
  2. **The Heronford bridge** (after I): the ford's slow tiles become a bridge, and caravans run G-I.
  3. **A station by donation**: gold and goods given at Hollin Cross's board add an alembic (potions at the T2 front);
     any village can carry one such slot (data); adventurers donate through their needs.
  4. **A road camp lost**: a road camp whose district goes unhunted for a realm day becomes a raider camp of its
     family; caravans detour or are ambushed more, adventurers talk of it, and a party that breaks it restores it.

## 4. Deterministic generation

### 4.1 Two passes
**R1.1 geography first (2026-12-19)**: the ground comes from `realm/geo.ts` (R1.1a); the lands are found in it by
`realm/lands.ts` (R1.1b: feature-cost cells merged on the sketch's topology, feature mapping in its header); R1.1c
wires the plan below onto them. The sketch places lands and says what lies between them; it is not their shape.
- **Macro pass** (`realm/plan.ts`, once per realm, < 100 ms): `RealmConfig` + `data/realm2.ts` + seed -> `RealmPlan`:
  - `regionAt(x, y)`: the cell's region read at `(x + wx, y + wy)`, fbm warps up to ~160 tiles on land-to-land
    borders, fading to 0 within 2 cells of a hub and 1 of a crossing; barriers stay unwarped (~24-tile edge noise):
    borders wander far, but no hub or crossing changes region and no tile jumps a barrier. Pure per tile.
  - districts: seeded Voronoi sites per region, sorted by road distance from the entry, authored sub-bands in that
    order; `districtAt`, `bandAt` pure. Rivers: a polyline through the `=` cells, seeded jitter (~40 tiles), 4-8 tiles
    wide; peaks, cliffs and the chasm from their cells, edged by noise; crossings carved where the plan puts them.
  - roads: route-graph edges laid by a coarse A* over macro cells (1,024 nodes), jittered into polylines; junctions
    become signpost sites; edges carry `open` (closed at unwoven thresholds and unbuilt works).
  - hub stamps: built once on a scratch block (today's town, field, lodge, tannery and croft code with a `TownFrame`
    origin instead of `TOWN_X/TOWN_Y`), stored as tiles, solid, stations; capital 128x128, villages ~32x32.
  - per-region quotas resolved to chunks: unique places, camps, lairs, rings, pockets, beacon and threshold sites.
- **Chunk pass** (`src/game/realm/chunk.ts`): `chunk(cx, cy)` is a pure function of `(seed, plan, cx, cy,
  genVersion)`, on demand, independent of neighbours and order; woven state is not an input. Steps: 1. base terrain
  per tile from the family (today's zone switch), water by fbm, plan overlays (sea, river, peaks, cliffs, chasm);
  2. roads and bridges within the road width of a polyline; 3. hub stamps; 4. decor by `hash2(x, y)`; 5. connectivity
  repair (clear decor until every walkable pocket touches a border portal or a road, >= 2 tiles inside the border);
  6+. features, each on its own stream `RNG(hash(seed, cx, cy, step))`: nodes, herbs, spawners (family kinds, district
  band, signature kinds by region), warrens, nests, hurlers, camps, crags, rings, ruins, cairns, band signposts,
  places, pocket entrances, beacon and threshold sites, all >= 2 tiles from the chunk border.
  Last, the **verges** (content.ts `clearVerges`): no haunt of a kind that attacks on sight within 4 tiles of a road (11%
  of them; herds and regional elites stay), so a road is travelled and a step off it is wild.
- **The border rule**: border tiles come only from steps 1-4, pure per tile, so two chunks always agree on a shared
  edge without generating each other. **Exact maths**: integer hashing (`Math.imul`, shifts), `+ - * /`, `Math.floor`,
  `Math.sqrt` only; no `Math.sin/cos/hypot/pow/exp` in plan or chunk code (tables; a test scans for them): same code,
  seed and `genVersion` give the same world in Node and every browser.
- **Adding later**: new feature steps go after the last one, on their own stream; after launch a terrain change bumps
  `genVersion` with a relocation rule (to the region's nearest hub). The Hushlands' content is such a step.

### 4.2 Authored and procedural
- **Authored** (`src/data/realm2.ts`): the sketch; regions (name, family, band, role, ground mix, resource weights,
  quotas, `seal`); districts; hubs (cell, kind, stations, residents, donation slot); crossings; route edges; the beacon
  chain; threshold works; unique places; secrets. **Procedural** (seed): borders, district shapes, meanders, road
  wobble, terrain, and the position of every node, spawner, decor, camp and small landmark.

### 4.3 Today's content in the big world (reuse first)
- Zones become **families** (`zoneAt` returns the family, `bandAt` the district band; spawner kinds picked as
  today by `levelOffset` against `band - bandStart`). The capital stamp carries today's town, field, halls and croft;
  the Stockade and Scorchwell stay outposts. One-off places keep their ids (the Drowned Shrine and the Stilt Lantern in
  D, the Banked Forge and the Old Beacon in G, the Sleeper and the Windharp in J, the Lookout, Cairn, Stump and
  Rootgrubber's den in A); repeatable kinds get `<region>_<kind>_<n>`. Camps and world bosses by family and region
  (Mossback E, Murkmother D, Kilnheart G, Pale Shepherd J); rifts in woven districts; the Hollow Stair unchanged.

## 5. Pathfinding at this scale
- **L2, the route graph** (from the plan): ~300 nodes (hubs, crossings, junctions, district centres, beacon sites),
  edges with road length and `open`; world-map travel, caravans, haulers and the coarse sim; < 0.2 ms. **L1, chunk
  portals** (HPA-style): border portals per chunk (walkable runs split every 16 tiles) with cached in-chunk distances;
  abstract A* over up to 7x7 chunks, p95 <= 2 ms, <= 3,000 expansions. Unwoven thresholds are a runtime mask.
- **A player's far walk is a journey** (`planPath`): past L0's reach, between two places within 8 tiles of roads, it
  follows the road (unless 1.6x longer), and every piece keeps 9 tiles from a camp's banner, except the camp the walker
  starts in or goes to, or where no way round is close by. Road and detours together add at most 0.6 of the distance; a
  walk of fewer than 40 steps goes straight where the player points. Bodies and monsters are not led so.
- **L0, local A*** (today's `findPath`, a chunk pair, `maxIter` 8,000) refines one leg at a time; monsters use L0 only.
  Long trips: L2 legs refined lazily while chunks ahead generate. Server: path queries per tick capped (population2
  sets the share); a failed L1 query falls back to the L2 road leg. The 9 `findPath` callers go through `WorldLike`.

## 6. Client loading
- **Terrain streams from the seed**: the client builds `RealmPlan` and generates gen chunks around the player; only
  realm states cross the network (woven lands, beacons, works). <= 6 ms of generation per frame, a prefetch ring one
  gen chunk ahead (14 s of walking), a caravan arrival generates the hub's 3x3 behind the ride screen; a Web Worker
  only if measured cost misses the budget. Stores: client LRU of 49 gen chunks (~16 kB each); server keeps all
  (1,024, ~16 MB); each gen chunk yields a 64x64 colour tile (LRU ~64) for stand-ins, minimap and world map.
- **3D** (`world3d.ts`): `ensureTerrain` bounds from the config; v0.160.2 rules hold (cache cap `max(64, inView + 16)`,
  frustum culling, flat stand-ins, ~6 ms build budget); no floating origin. **2D**: chunk canvases under `max(48,
  inView + 16)`; `minimapBase` stops being one whole-map image. Technical-artist: threshold haze, optional horizon ring.
- **Minimap** (184-tile window): hubs, danger-tinted roads (§7), the district's band, elite marks, a goal arrow.
  **World map**, three zooms: regions (unwoven ones faded, with threshold progress), barriers, hubs, tinted roads,
  crossings, bands, the live Beacon Line; districts, places, camps and elites seen, written hubs; explored colour
  tiles, the rest parchment. **Hub cards**: band, services, ride fee, residents' open needs, "Ride here" (written or
  signpost-unlocked), "Set as destination"; >= 44 px targets, pinch zoom on phones. Solo map unchanged.

## 7. First hour, pacing and readability
- **Start picker** (first login): one card per woven start (Brindlehollow, the capital with every station;
  Sallowmere, the fishers' village on the delta; Gullwick when C opens) with a one-line identity, the live online count
  and "Recommended: busiest" on the busiest. "I don't mind" takes the busiest; the footer reads "You can walk or ride
  to the others later." Each start holds a minimum crowd (population2's number).
- **First hour**: districts 1-4 lie within ~300 tiles of the start hub, the T2 hubs 2-4 min of road away; by Lv 12-14
  the signposts point across a bridge or the ferry to a T2 hub both starts feed, where strangers meet.
- **Goals name a destination** (hub, place or district): a world-map pin and a minimap arrow, as a hub card's "Set as
  destination" does. **Danger tint** against the player's level on roads, districts and signposts: calm (band top <=
  level), fair (within ~5 above), hard (band floor > level + 5), hatched past the line.
- **Band signposts** at every fork: the next hub, its band ("Lv 13-28"), minutes of road, the tint; reading one unlocks
  its signpost ride (§2.10). **Visible elites**: a minimap mark and name plate from ~40 tiles, outside aggro range.
- **Bands keep company**: each band has a few lands of three or more districts; front hubs (Scorchwell at launch, then
  Beaconhold, Harpstead, Slagwatch) gather the mid and late game.

## 8. Interface with population2.md (what this spec expects)
The map is pure (seed + plan) plus a few realm states; population2 asks it, never the reverse at generation time.
- `realm.regions()`: `{ id, name, family, band, role: 'start'|'band'|'frontier'|'sealed', woven, order, hubs,
  neighbours }`; `realm.districts(region?)`: `{ id, region, band, centre, areaTiles, nodeKinds, monsterKinds, party }`.
- `realm.hubs()` / `startHubs()`: `{ id, kind, x, y, region, band, stations, safe, woven, musterX, musterY, residents:
  [{ name, archetype, trade, need }] }`; `realm.routes()`: the L2 graph (length, crossing kind, guard band, `open`),
  `travelTime(a, b, speed)`, `routeBetween(a, b)`, `pointAlong(leg, dist)`.
- `realm.bandAt / regionAt / districtAt / safeAt / pastLine (x, y)`, `nearestHub(x, y)`; `realm.sitesFor(activity:
  'gather'|'hunt'|'trap'|'party'|'escort', band, near?)`, `regionsForBand(band)` (woven lands only).
- `realm.line()`: beacon sites `{ id, x, y, after, lit, linked }`; `realm.works()`: thresholds, the Scald Ladder, the
  Heronford bridge and donation slots with goods wanted and progress, so masons, haulers and fighters post needs.
- Every need names its hub (`hub` id). The map expects back each tick the **interest set** (players and full-detail
  adventurers; wake radius = population2's full-detail radius + one gen chunk) and contributions to works and beacons.

## 9. Data and save impact
- **From the seed** (never saved): terrain, regions, districts, roads, hubs, crossings, and the position of every node,
  spawner, camp, landmark, place, beacon site and secret. Node and spawner runtime state lives in awake chunks only
  (a chunk wakes full). **Stable ids**: node or spawner `chunkId * 256 + localIndex`; authored ids for regions, hubs,
  crossings, beacon sites, works, residents and elites; districts `<region><n>`; places `<region>_<kind>_<n>`.
- **Saved by the realm** (`realms/<id>/`): `RealmConfig` (`plan`, `seed`, `genVersion`, sizes); works and thresholds
  (`{ id, given, deed, doneAt }`, woven lands follow); beacons (`{ id, litUntil, fuel }`); donation slots; road camps
  (`{ id, overrunAt }`); elite respawns; today's world-time states (bosses, caravans).
- **Saved per player**: position and region; explored mask (128 bytes); written hubs and signpost rides; last hub used
  and last logout (welcome-back ride); found places and secrets; the Shaken debuff's end; Watch Tallies.
- **Solo**: nothing changes (`plan: 'solo'` builds today's `World`, no `SAVE_VERSION` bump, the harness never writes
  the solo save). `RealmConfig` (R1.0) carries `plan`, `genVersion`: solo `{ plan: 'solo', mapW: 200, mapH: 200, chunk: 0 }`,
  server `{ plan: 'realm2', mapW: 2048, mapH: 2048, chunk: 64, genVersion: 1 }` (server-s1 §10).

## 10. R1 tickets (in order, one night each)
| # | Slice (owner) | Done looks like |
|---|---|---|
| R1.0 | **Done in v0.164.0** (engine-programmer; the audit is docs/design/r1-audit.md); scope as specified: `RealmConfig` and `WorldLike` (engine + world-builder): the interface (`tile`, `walkable`, `zoneAt` = family, `bandAt`, `regionAt`, `safeAt`, `findPath`, node and spawner queries by rect); solo `World` implements it; audit the ~70 `ZONES[...]` and 64 `zoneAt` uses (family or band) | simhash unchanged, solo `bandAt` equals today's levels on every tile, all tests and build pass, DOM-free test passes |
| R1.1 | The plan (world-builder): `data/realm2.ts` (sketch, regions with `seal`, districts, hubs and residents, crossings, routes, beacon chain, threshold works), `realm/plan.ts` (warped borders, districts and bands by road order, river and road polylines, route graph with `open`) | every woven hub reachable on open edges; each woven start touches a T2 two ways; all hubs reachable once all is woven; bands rise along every edge except shortcuts and pockets; warps never move a hub or crossing out of its region nor a tile across a barrier; every beacon site chains back to a root (the Old Beacon, later Beaconhold); plan < 100 ms; golden hash; forbidden-maths scan |
| R1.2 | Chunk terrain (world-builder): steps 1-5, border rule, exact maths | a chunk's bytes identical whatever the generation order and woven state; shared edges agree; every road walkable end to end; golden hashes of 16 chunks; p95 <= 15 ms per chunk in Node |
| R1.3 | Chunk content (world-builder): nodes by biome and district tier, early signature nodes, spawners by family, band and region, warrens, nests, hurlers, camps, crags, rings, ruins, cairns, band signposts, beacon and threshold sites; stable ids; hub stamps | densities per 100 walkable tiles within +-20% of solo's per tier (x1.5 past the line); every node and spawner reachable from a portal; capital stations reachable; ids stable |
| R1.4 | `BigWorld` and pathfinding (engine): chunk store, portals, L1/L0, L2 on open edges, threshold mask, lazy refinement | 1,000 random queries in 7x7 windows: same reachability as plain A*, cost <= 1.15x, p95 <= 2 ms; hub-to-hub L2 times; no path through an unwoven threshold; <= 20 kB per chunk |
| R1.5 | Dev harness (gameplay): `?realm=big` (hidden, dev only, in-memory save) runs `Game` on `BigWorld` at a start hub; monsters and nodes from awake chunks; the sim off or tiny until R2 | headless scenario: walk Brindlehollow -> Hollin Cross by road, fight and gather on the way, no errors; the solo save untouched (test) |
| **Gate** | **R1 stops here** until "a fun walk from the capital to the first T2 hub" is shown; the Producer judges from shots and the scenario | the walk passes band signposts, the bridge, a road camp, A's and E's signature monsters and an elite seen before it is in range (§2.12), with a goal pin (a dev overlay is fine) |
| R1.6 | Streaming 2D and minimap (technical-artist): colour tiles, LRU caps >= view, minimap with danger tint, elite marks and goal arrow, budget per frame, prefetch | shots: town and wild in big mode, 2D and phone; 0 rebuild storms at the widest zoom; frame budget kept while walking |
| R1.7 | Streaming 3D (technical-artist): `ensureTerrain` on config bounds, stand-ins from colour tiles, caps, frustum, threshold haze | shots: town, wild, a crossing, a ridge pass, a threshold, night; steady frame at the widest zoom; memory steady after a 10 min walk |
| R1.8 | World map for a big world (ui-ux): three zooms, fog by explored mask, hubs and hub cards, danger-tinted roads, crossings, bands, unwoven lands with progress, the Beacon Line chain, phone pinch | shots desktop and phone; mask persists in the harness; hub card targets >= 44 px; solo map unchanged |
| R1.9 | Places, pockets, bosses, camps, beacon and threshold sites into regions (world-builder): unique places once, instance ids, lairs, the Hollow Stair entrance | every place and pocket reachable from its region's hub once woven; shots staged at three new places |

**Content lane** (parallel from now, §2.12): A's and E's pairs before the gate. **Then** (R1.10 or R2, game designer
first): caravan, welcome-back and signpost rides; thresholds and the opening order; beacon lighting with the frontier
cost, tilt and prompt; the start picker; distance-priced factors and hub-bound orders with the haul diag (an economy
spec); residents and escorts (population2 R2.5, N7); the Scald Ladder, the Heronford bridge, donations, lost camps.

## 11. Risks, budgets, open questions
**Budgets**: plan < 100 ms; chunk p95 <= 15 ms (Node), client <= 6 ms per frame; chunk record <= 20 kB; L2 < 0.2 ms,
L1 p95 <= 2 ms, L0 `maxIter` 8,000; client ~2 MB; server ~16 MB for all 1,024 chunks; player save < 1 kB map side.

**Risks**: *thin content over a big land* (six woven lands and the monster gate keep identity ahead of size; the
lane's ~2 kinds a night bounds how fast lands open, so `notBefore` days may slip); *opening pace* (too fast empties the
starts, too slow stalls the T3 crowd: works sized for "adventurers alone by 2x `notBefore`", the announcements and a
contributions diag let the Producer retune); *refactor reach* (`MAP_W` 295 times in 13 files, `.tiles[` 53 times:
`WorldLike` and an untouched solo `World` limit it, the big world stays behind the dev flag until S2); *engine maths*
(a border tile rounded differently desyncs client and server: the exact-maths rule, its scan and an S2 chunk hash;
stronger warps add no maths); *empty roads* (population2 concentrates adventurers near players and on roads); *walk
time* (~10 min coast to coast; rides and lore paths keep it from a chore).

**Open questions for the Producer**
1. The start picker shows two cards at launch (A, B), a third when C opens (day 3 at the earliest). Keep, or weave C
   at launch (seven lands) so three cards show from day one?
2. The launch frontier is the Kilnback Ridges at 40-52, the only land above 44 until K opens (day 18 at the earliest).
3. Signature monsters are region-tagged: should some also reach the solo zones, or stay server-only?

## Panel history
2026-12-18: panel REWORK (arpg 3, newcomer 3, skiller 3.5, sim 3.5, editor 3). The Producer's nine decisions (1 launch
scope, 2 the R1 gate, 3 names and borders, 4 frontier, 5 monsters, 6 prices and hauling, 7 travel, 8 first hour, 9
residents and map changes) and the answered questions (the player picks the start; S3 gives one croft plot per player
near their home hub) are folded into §1-§11. Verdicts and notes: docs/CRITICS.md.

**Producer answers (2026-12-19).** 1: the three starts are part of the owner's direction, so C opens at launch (seven
lands; C's monster pair joins the launch gate with A and E). 2: confirmed, the Kilnback Ridges are the only land above
44 until K opens. 3: no; the new monsters belong to Realm 2.0, the solo game keeps its own roster.

**Owner direction restated (2026-12-19), a hard requirement:** a new map from zero that looks like a real, organic world,
never concentric circles. Geography first (coasts, ridges, rivers downhill to lakes and sea, basins, biomes by elevation
and moisture); the macro sketch only places the lands, it is not their shape; borders follow natural features; no
radial term in band, region or danger maths. Gate: R1.1's map image passes a critic's "real, organic world?" check.
