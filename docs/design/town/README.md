# A real town: master brief (local lead, 2026-12-22)

## The owner's words (translated)
"Polish the starting town so it looks more like a real town, with different buildings, streets, NPCs that are useful or
will be useful for quests, etc. Then think about how to redo the other towns so each has its own identity, tied to its zone."
Earlier, still in force: the world must look organic, like a real one, **no concentric circles**; linked systems;
constant polish; no copying of other games; **no loss of FPS or picture quality** (they just reported low FPS).

## What stands today (the server's realm, v0.214.3)
Pictures: `C:/Users/da_sw/AppData/Local/Temp/claude/s/192463101648/scratchpad/town0/*.png` (day and night, four zooms).
Brindlehollow is a round paved plate, radius 34, inside a round wall with four gaps. No street can be told from a square:
everything is the same grey cobble. Houses are the same box (7-8 x 5) on an 8-tile grid, all facing south, differing by
roof colour; half the blocks are empty. Services are where a formula put them. The people in it are adventurers passing
through; nobody lives there. Code: `src/game/realm/content.ts` (~300-520: `CAPITAL_BLOCKS`, `CAPITAL_YARD`,
`CAPITAL_DECOR`, the hub layout), `chunk.ts` (~275: the hub stamp), `src/data/realm2.ts` (`REALM2_HUBS`),
`src/render/three/buildings3d.ts`, `townmerge.ts`, `src/render/towncraft.ts`, `renderer.ts` (facades).

## Decided (do not reopen; object in one line if you must)
1. **Where**: the capital of the server's realm. The solo map's town keeps its layout (saves and pinned tests); it may
   gain what the shared kit gives for free.
2. **An authored plan, not a formula**: the town is drawn by hand as data (`TownPlan`): an outline that follows the land,
   streets of different widths that bend, more than one square, quarters with a character, plots with buildings of
   different footprints, heights and directions. The generator reads the plan, on any seed, and blends its edge and gates
   into the real ground and the real roads. The same format must serve the other towns later.
3. **It grew**: an old heart, then quarters added around it for reasons one can see (work by the water or the wind, trade
   by the road, homes behind). Someone looking at it should guess its history.
4. **Every service stays**, same ids, names, panels and interactions. The everyday ones (Trading Post, Vault, Forge,
   Workbench, Hearth, vendor, boards) stay within a short walk of the arrival point: no more than today's distance + 20%,
   and a newcomer finds each without the map. A bigger town must not cost the player time.
5. **Residents** are a new kind of person, clearly not adventurers: they have a home, a trade, a place by day and by
   night. Each is **useful at once** (even modestly) and carries a **named hook** for later quests. No empty shells, no
   "coming soon", no invented chatter: what they say comes from real state or real events (design pillar 1).
6. **Shared realm rules**: the server decides, up to 16 players see the same resident in the same spot; cheap on the wire
   and in the tick; nothing personal leaks to another player.
7. **Budgets** (scripts/realmprof.mjs, 1920x1080, against v0.214.3, same spot): at zoom 1.25 in the heart of town, draw
   calls +15% at most, GPU ms +20% at most, longest frame while walking in no worse, no shader compiled in play, load time
   +0.3 s at most. Anything that cannot be batched into the town's merge is not in the kit. Both views (3D and `?2d`).
8. **Names**: content ids are immutable once released. English text. Nothing borrowed from another game.
9. Codex's `docs/ART_DIRECTION.md` (town and street light) is the standing art guide: extend it, do not contradict it.

## The cast's seats (people.md owns what they do, voice.md who they are; same seat names in both)
trader, smith, joiner, innkeeper (Hearth), apothecary (Alembic), vault clerk, registrar (Guild Hall), trophy keeper
(Lodge), tanner, mason, shopkeeper (vendor), field warden, rune warden, gate wardens, lamplighter, courier, old delver,
children. Merge, drop or add a seat with one line of reason.

## Who writes what (one file each, 250 lines at most, tables over prose)
| File | Author | Holds |
| --- | --- | --- |
| `layout.md` | world-builder | the plan of the town, the `TownPlan` format, how it meets the ground and the roads |
| `kit.md` | technical-artist | building types, street surfaces, props, light; what each costs |
| `people.md` | game-designer | what each resident does now, their day, their hook, links to the loops, the rules on the server |
| `voice.md` | narrative-designer | the town's story, names of streets and quarters, the cast, how each speaks |
| `towns.md` | world-builder (second) | the identity of every other hub, from its land |

Then: the critics panel, one build plan (`build.md`), swarms, QA, critics again on the pictures.

## Slices (each one ships alone)
A. Ground, streets, outline, plots and buildings. B. Residents, first useful roles. C. Life and finish (yards, washing,
carts, sounds, small secrets). D. The other towns, one at a time, after `towns.md` is accepted.
