# Linked loops (map and missing links, 2026-12-19)

Owner request 2026-12-18: "link the game's systems and loops to each other". Pillar 3 (many paths that feed each
other), with 5 (economy) and 4 (adventurers). This file is the reference map: **every new spec names, in its section 1,
the loop IDs below that it feeds and draws on** (e.g. "Feeds L3, L9; draws on L1, L6"), and the critics panel checks it.
A feature that feeds nothing but itself is a closed loop and needs a reason.

## 1. Today's loops (grounded in src/data, src/game at v0.162.0)
| ID | System (files) | Draws on | Feeds |
|---|---|---|---|
| L1 | Gathering: logging, mining, fishing, herbalism (data/items NODE_DEFS, game/lore) | nodes, seasons (L12 yield + seasonal mat) | every station (L2), contracts (L8), market (L7); lore curios -> croft shelf (L9), collector gold |
| L2 | Stations: forge, workbench, hearth, alembic, runestones, lodge, tannery, yard (data/recipes, enchanting, talismanry, leatherwork) | L1 mats, hides/trophies (L4), crops (L9), heartstone (L11), ruin_relic (L13), warden_shard (L10) | gear and food for combat (L4), bigger bags, contracts (L8), market (L7), croft structures (L9) |
| L3 | Trapping (game/trapping, raids) | warrens, bait (L9/L2) | hides and catches -> tannery, hearth, smokehouse; raids -> combat (L4) |
| L4 | Combat and loot: zones, camps, elites, sets/uniques, attunements, repair (game/loot, camps, elites, sets, repair) | gear (L2), tonics, hones (L6), food | gold faucet, drops, trophies (talismanry), hides, motes (salvage -> enchanting), repair gold sink |
| L5 | Hollow Stair (game/dungeon, delveallies) | gear, sigils (L2 forge) | depth records, loot, warden_shard -> **only** sigils back into L5 (a closed loop) |
| L6 | Stonewright and works (game/works, hones; data/works: 2 works) | crag nodes, binders (logs, hides) | hones -> L4; blocks -> market and works; work effects -> travel and watchfire rest |
| L7 | Market and adventurer economy (game/market, sim beliefs, merchants corners, callings) | everything sellable | prices -> agent callings and task choice, contracts' pay, factor quotes (L14) |
| L8 | Contracts, patrons, gatherings (game/contracts, gatherings) | raw and simple crafted goods (L1, L2) | gold + skill xp, patron standing, gifts bought on the post (L7) |
| L9 | Croft and Cultivation (game/farming, granary, homestead, croftguests) | seeds, planks/bars/hides/trophies, gold | crops -> hearth/alembic, granary orders (sink), smokehouse food -> post, stall sales, Homefire xp |
| L10 | (inside L5) warden splinters -> sigils -> richer descents | L5 | L5 |
| L11 | World bosses, rifts (game/worldboss, sim rifts) | adventurers' combat | heartstone -> alembic (heartbeat cordial), embers -> enchanting, chat and chronicle |
| L12 | Seasons (game/seasons) | world clock | gather yield, a restless monster family, price beliefs, granary seasonal call |
| L13 | Ruins and stone rings (game/ruins, ruinwalks) | exploration, the moon | ruin_relic -> forge sigil, alembic draught; coin |
| L14 | Outposts, factor, caravans, haulers (game/outpost, factor, caravans, haulers, roadcamps) | town goods, ash goods, escorts (L4) | a second price board, guard pay, plunder on the road, camp barter, camp tales |
| L15 | Social: parties, guilds and charters, bonds, favors, feuds, travel (game/parties, guilds, charters, bonds) | agents' deeds in L1/L2/L4 | charter purses, bonds, escorts, rescues, chat |

**What the map shows.** The raw-to-gear spine (L1 -> L2 -> L4) is dense. The loose ends: (a) world events (L11, camp
clears, raids, plunder) change chat and loot but never what the realm *needs*; (b) durability (L4) only sinks gold,
so crafters never sell upkeep; (c) the Hollow Stair (L5/L10) feeds only itself; (d) works (L6) only take blocks from
masons, their effects only touch travel and rest, never a gathering loop; (e) gold-rich adventurers cannot fund
public building, so blocks have little market pull.

## 2. Missing links (one session each, data-driven, placeable in any region)
Each reads its region from data (a zone or settlement id), never from today's ring layout.

**ML1 — Aftermath orders** (combat events -> crafting/gathering demand). Owner priority 4 + 5. Feeds L2, L7, L8;
draws on L4, L11, L14. When a world boss falls, a camp is cleared or a caravan is plundered, the nearest settlement
posts 1-2 "aftermath" orders on the Contract Board for a few hours: mend the palisade (planks), re-shoe the drays
(bars), feed the wounded (food), steady nerves (draughts). Paid like contracts with a short premium; adventurers
already fill contracts, so they react; one line per real posting/fill. Data: `AFTERMATH` table in
`src/data/aftermath.ts` (event kind -> good pools by tier, premium, hours). Code: `src/game/aftermath.ts` (subscribe to
the existing events, post through contracts.ts's `open` list with a `from` tag), small hook in `game/contracts.ts`.
Role: gameplay-programmer (+ narrative-designer for the lines, same session, `src/data/aftermath.ts` only).
Done when: a test kills a world boss / clears a camp in a seeded game and sees an aftermath order whose goods are
crafted (not raw), an adventurer fills it inside the window, and the ledger's `contracts` line grows by its pay.

**ML2 — Mending kits** (crafting -> combat upkeep; a material sink beside gold repair). Owner priority 1 + 5. Feeds
L4, L7; draws on L2, L3, L6. Three kits (new mats `kit_mend_1..3`): forge (bar + hide), tannery (cured leather + hide),
yard (a block + a binder). Using one in the wilds restores a share of durability on worn pieces; repair gold stays the
fallback, so nothing is taken away. Adventurers below their repair threshold far from town buy a kit on the post
when cheaper than walking back (their `repairGear` path), so crafters gain a steady buyer. Data: `src/data/items.ts`
mats, `src/data/recipes.ts` three recipes. Code: `src/game/repair.ts` (`useKit`), sim hook in `game/sim.ts`
`repairGear`, button in the bag tooltip (`src/ui/`, one line). Role: gameplay-programmer. Done when: a test uses
a kit on worn gear (durability up, kit gone, ledger `matOut.kits` counted), a seeded 2-day `scripts/balance.ts` run
shows adventurers buying kits on the book and the diag's repair gold still above 60% of before.

**ML3 — Undercroft cuttings** (Hollow Stair -> croft -> alembic/hearth). Owner priority 1. Feeds L9, L2; draws on L5.
Deep floors (depth 8+, odds rising with depth) drop rare spore and root cuttings (`seed_undercap`, `seed_gloomroot`)
that grow only in a croft bed with a shade cover (one new croft upgrade step, planks + warden_shard: L5 meets L9).
Their crops go into two new alembic/hearth recipes worth bringing back down (a delve tonic and a lantern food).
Adventurers who delve sell spare cuttings on the post. Data: `src/data/crops.ts`, `src/data/items.ts`,
`src/data/recipes.ts`, `src/data/homestead.ts`. Code: drop table line in `src/game/dungeon.ts`, bed rule in
`src/game/farming.ts`. Role: gameplay-programmer (+ technical-artist for the two crop sprites, `src/render/` only).
Done when: a seeded delve at depth 10 can drop a cutting, it refuses an unshaded bed and grows in a shaded one, and its
crop crafts the new tonic; an old save loads with no shade cover and no change.
Built (gameplay-programmer, slice 1, player-side only): odds `cuttingChance` 12% at depth 8, +4%/floor, cap 50%, one
hashed roll per credited warden kill (`dungeon.ts cuttingDrop(runSeed, depth)`, no rng drawn); gloomroot 40% of drops
from depth 12. Crops (`SHADE_CROPS`, kept out of `CROPS`): undercap Cult 25, tier 3, 90 min, yield 2-4, seed back 20%;
gloomroot Cult 40, tier 4, 150 min, yield 2-3, seed back 15%. Shade Cover upgrade (`shadecover`): 2500 g, 10 ashwood
planks + 4 warden splinters, Cult 25, shades every garden bed; the Tilled Field refuses cuttings. Recipes
(`UNDERCROFT_RECIPES`, kept out of `RECIPES`): `brew_undercap` (Alchemy 35: 2 undercap + 1 rimebell -> Undercroft
Tonic, ward +16 for 15 min) and `cook_lanternstew` (Cooking 40: 2 gloomroot + 1 glowfin -> Lantern Stew, heals 620).
The six goods sit in `UNDERCROFT_MATS` (in `MAT`, not `MATERIALS`) so the realm's sim and simhash are unchanged; the
adventurer half (delvers selling spare cuttings) moves them into the shared lists in a follow-up.

**ML4 — Working works** (works with fittings, whose effect feeds a gathering loop). Owner priority 1 + 4. Feeds L1,
L3; draws on L6, L2. `WorkDef` gains an optional `fitting` (a second input per course: planks or bars) and an effect
kind beyond travel/rest: `regrow` (nodes of one kind in the work's zone come back faster) or `catch` (warrens nearby
fill faster). First two: a mill-race (fish regrowth, planks) and a warren fence (snare fill, bars). Woodcrafters and
smiths deliver fittings like masons deliver blocks (same plaque). Data: `src/data/works.ts` (two entries, zone id as
`where`). Code: `src/game/works.ts` (fitting delivery, effect query), gather/snare hooks reading `workEffect(kind,
zone)` in `game/game.ts` and `game/trapping.ts`; 3D/2D site prop via the existing works drawing. Role:
gameplay-programmer + world-builder (site placement). Done when: a test fills a course with blocks and fittings and
sees regrowth time in that zone drop by the course's value, and nowhere else.

**ML5 — Benefactors** (gold -> public building; market pull on blocks). Owner priority 4 + 5. Feeds L6, L7; draws
on L7, L15. Now and then a gold-rich adventurer (or a guild bank, as a grant) who is not a mason buys blocks off the
order book for the lowest open course and lays them in their own name (plaque, chat on the real lay). Capped per realm
day, only while the course is unfinished; every coin moves through the book (no new faucet), blocks are destroyed
(the works sink). Code: `src/game/works.ts` (`benefactorTick`, uses market.ts `bestAsk`/`placeOrder`), a line in
`src/data/works.ts` `WORKS_CHAT`. Role: gameplay-programmer. Done when: a seeded sim with block asks on the book and
an open course shows a benefactor buy and lay, the block's average price rises against a run without benefactors,
and gold in circulation is unchanged except tax.

## 3. Economy watch and out of scope
After each link: `DIAG=1 npx vitest run tests/diag.test.ts` should show the new sink (ML2 kits, ML4 fittings, ML5
blocks) and the aftermath pay inside the contracts line (ML1); no faucet above +10% of today's contract gold.
Out of scope: new skills, a new region, party changes (population2.md), anything tied to today's ring layout.
Order of build: ML1, ML2 (both touch the busiest loops), then ML4, ML5, ML3.
