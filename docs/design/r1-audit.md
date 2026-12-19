# R1 audit: `ZONES[...]` and `zoneAt` (R1.0, 2026-12-18)

Every use in `src/` at R1.0's commit, grouped by what it means, with the R1.x step that replaces it. Counted by line
(a line like `ZONES[w.zoneAt(x, y)].name` counts once): **124 lines** (71 with `ZONES[`, 69 with `zoneAt`, some
both), the definitions in `world.ts` left out. Solo keeps every one of them as is: in solo the zones are the families,
the bands and the regions at once (`World.bandAt` = the zone's levels, `World.regionAt` = the zone), so saved zone ids
(rift, caravans, charters, guild quests, world-boss kills) stay valid without a save change.

| Group | Lines | Meaning | Replacement |
|---|---|---|---|
| family | 23 | which monsters, nodes, herbs; the ground's look and sound | keep `zoneAt` (= family, map2 §4.3); R1.3 chunk content picks kinds by family; "spawners of this zone" filters become `spawnersIn(rect)` + family (R1.4) |
| band | 19 | difficulty and levels | `bandAt(x, y)` (district sub-band, R1.1 plan); level-to-zone pickers become `regionsForBand(level)` (R1.1) |
| region | 64 | place identity: names in text, "where am I", quest and trip targets | `regionAt(x, y)` + the plan's region names (R1.1): a `regionName(id)` helper, mostly one-line swaps (R1.5) |
| ring | 18 | distance from town: "zone 0 is the town", "the next zone outward" | town tests become `hubAt` / `safeAt` (R1.1 hubs); "outward" becomes route-graph neighbours (R1.1 `routes()`) |

## family (23)
- Spawner and node lookups by zone: `game/caravans.ts:513,710,711,720,919,920,1095`, `game/raids.ts:94`,
  `game/sim.ts:1180`, `game/worldboss.ts:134`, `game/places.ts:361` (cobalt veins of the Ashen Reach).
- Wander near a spawner inside its zone (`randomTileInZone`): `game/game.ts:540`, `game/sim.ts:1906`.
- World gen spacing by zone: `game/world.ts:837`, `game/roadcamps.ts:201`.
- Look and sound by zone: `main.ts:260` (ambience), `render/renderer.ts:1975` (crystal tint),
  `render/three/water.ts:133,137,138,143,146` (a `zoneAt` callback), `render/three/world3d.ts:1411`.
- R1.3/R1.4: content lookups stay; `randomTileInZone` (solo-only, 12 uses) needs a family + radius form on BigWorld.

## band (19)
- World gen levels (zone band interpolated by ring radius): `game/world.ts:385` (`dangerAt`), `746`, `861`, `1858`,
  `1877`, `2254`. R1.3: the district band replaces the ring interpolation.
- Monster and boss levels from a zone's min/max: `game/camps.ts:110`, `game/sim.ts:1187,2595,2599,2626`,
  `game/worldboss.ts:139`, `game/caravans.ts:481`, `game/places.ts:1178`.
- Level to zone (which zone suits a level): `game/sim.ts:566`, `game/roadcamps.ts:1225`, `game/travel.ts:405`,
  `game/charters.ts:197`, `game/guilds.ts:486`. R1.1: `regionsForBand(level)` / `sitesFor(activity, band)`.

## region (64)
- Zone names in announcements, chat and deeds: `game/allies.ts:251,296`, `game/camps.ts:261,291`,
  `game/camptales.ts:100,330`, `game/caravans.ts:244,638,744,1025,1079,1097`, `game/chronicle.ts:277,278`,
  `game/hunters.ts:178,220`, `game/parties.ts:681,1014`, `game/places.ts:743`, `game/raids.ts:109`,
  `game/ruinwalks.ts:185,211,242`, `game/sim.ts:1194,1195,1198,1214,1298`, `game/worldboss.ts:196,216,231,334,364`.
- "Where am I" (HUD, profile, play data): `game/game.ts:1869`, `game/profile.ts:78,206`, `game/telemetry.ts:161,323`,
  `ui/ui.ts:536,557,949,950`, `ui/worldboss.ts:23,29,38,41,45`.
- Quest, goal and trip targets (a zone id kept and compared): `game/charters.ts:79,240,244`,
  `game/guilds.ts:119,549,554`, `game/sim.ts:1902`, `game/goals.ts:45` (reach the Mirefen),
  `game/places.ts:326` (adventurers in the Greenwood), `game/travel.ts:124,126,212,213,216,218,300,406`.
- R1.1: region ids from the plan; saved targets keep the zone id in solo (`regionAt` = zone), the server's realm
  starts with region ids (no migration).

## ring (18)
- `zoneAt(...) === 0`, "in town" (13): `game/allies.ts:182,233,276`, `game/caravans.ts:273,329,355,371,760`,
  `game/hunters.ts:113,160`, `game/roadcamps.ts:511,520`; `<= 1`, "near town": `game/works.ts:91` (road bonus).
  R1.1: `hubAt(x, y)` (or `safeAt`) and the hub's band.
- "The next zone outward" and the town as the centre: `render/signposts.ts:21,22,23,24`, `game/sim.ts:1178` (a rift
  opens one zone in or out from the player). R1.1: route-graph neighbours (signposts name the next hub and its band).
- Not counted here but the same meaning: `TOWN_X/TOWN_Y` distances in world gen and `dangerAt`'s ring term, and
  `inTown` (17 uses): R1.1 hubs, R1.3 the capital stamp.

## The interface (R1.0)
`WorldLike` (`src/game/worldlike.ts`): `seed`, `mapW`, `mapH`, `inBounds`, `tile`, `walkable`, `zoneAt` (family),
`bandAt`, `regionAt`, `safeAt`, `dangerAt`, `findPath`, `approachTile`, `nodeOn`, `nodesIn`, `spawnersIn`; `World`
implements it. `RealmConfig` (`src/game/realm.ts`): `soloRealm(seed)`, `buildWorld(cfg)`; `Game` takes one (third
argument), solo by default. Routed through the interface now: the click and hover node lookups (`game.ts`,
`renderer.ts`), `signpostWays`, the caravans' `isRoad`. Left on `World` with `TODO(R1.x)`: `Game.world`, and the
helpers that read solo lists or flat arrays (`stations`, `decor`, `places`, `camps`, `warrens`, `tiles`, `zone`,
`reach`, `idx`, `randomTileInZone`, `MAP_W`/`MAP_H` loops) in caravans, croftlane, dungeon, outpost, places,
roadcamps, signposts, grass, world3d and workstages.
