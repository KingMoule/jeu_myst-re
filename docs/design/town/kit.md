# The town kit: buildings, ground and edges made of parts

Technical artist, 2026-12-22; `decisions.md` wins over it. **Built** on `feat/town-kit`: every building type, the yards, gates, edges and most props (`src/render/three/kit/`), the ground (`townsurface.ts`, `townground.ts`), and the whole town drawn from its plan (`kit/dress.ts`, `kittown.ts`). The realm names its `towns` (terrain ticket 5): the capital stands on the real map, in both views and on the minimap. **M**: measured, **E**: estimated.

**The idea.** One picture sheet holds every wall, roof, door and window; a building is a short function that cuts its parts out of it with a tint per corner; the whole town (houses, walls, props) is welded into one body. A house costs vertices, never a draw call or a texture.

**Pictures** (`C:/Users/da_sw/AppData/Local/Temp/claude/s/192463101648/scratchpad/townkit/`)

| File | Shows |
|---|---|
| **`town-far`, `town-square`, `town-south`, `town-gate`, `town-night`, `town-night-south`, `town-port`, `town-axle`, `town-2d`** | **the whole plan in the game's own view: judge these** |
| `core-street` | the first built street |
| (study, before the rulings) `plan-all`, `plan-heart` (zoom 1.25), `plan-south`, `plan-night` | the plan of `layout.md`, built with the kit |
| `day-near`, `day-mid`, `day-far`, `night-mid`, `night-street` | the first study: types side by side, curved streets, one green lamp |
| `porthole` | the player behind a two-storey row |
| `regions` | four lands from the same functions: stilts and thatch, turf on drystone, tarred boards, red logs under snow |
| `raised` | a terrace with real height, view only |
| `residents`, `residents-2d`, `classic` | residents beside adventurers in both views; the same buildings in `?2d`; `base-far` is today's town |
The study's faults (lawn, castle wall, loud kerbs, blue slate everywhere) are ruled on and gone from the core. **To look at a type without a browser**: `npx vite-node scripts/kitpreview.ts <type> out.png`.

## 1. Building types
Twelve types, all built; each file under `types/` holds its ceiling and `tests/kit.test.ts` holds it to that (inn 1450, market 1460, house 1150, others 420-1000). Heights in tiles. **Hides** = tiles of ground lost to sight behind the back wall (M: anything at least 1.3 tiles wide; stacks and turrets hide a strip one tile wide).

| Type | Footprint | Height, storeys | Told apart in 3D by | In `?2d` by | Suits | Vertices, + glow (M) | Hides (M) |
|---|---|---|---|---|---|---|---|
| `cottage` | 3-5 x 4 | 2.2, 1 | low, eaves to the street, one end hipped | wide low roof, one door | homes, bakehouse, hut | **354-480**, +96 | 1.2 |
| `row` | 3-4 x 4-5 | 3-4.2, 1/1.5/2 | gable to the street; joined, a saw-edge of gables | the saw-edge | homes, narrow shops | **306-762**, +126 | 1.5 / 2.1 / 2.7 |
| `house` | 4-6 x 4-5 | 2.6-3.6, 1/1.5/2 | long roof with dormers, a big end stack; adds: awning, glass gable, roof lantern, hoist | dormers, awning | shop, Alembic, Records, Lamp-House, stores | **312-1068**, +276 | 1.45 / 2.0 / 2.65 |
| `hall` | 7-11 x 5-7 | 3-5, 1/2 | hipped roof, gabled porch in the middle, banners, ridge turret | porch and banners | Guild Hall, Vault, Lodge | 594-714, +186 | 1.7 / 2.8-3.0 |
| `inn` | 8 x 5 | 4.4, 2 | L shape: gabled head, long wing with a gallery and outside stairs over a yard | gallery, stairs | Hearth | 1314-1374, +336 | 2.96 |
| `market` | 7-9 x 6 | 4.7, 2 | stands on arches with stalls in them, clock turret | dark arches, two awnings | Trading Post | at most 1460, +216 | 2.85 |
| `forge` | 8 x 5 | 3.6, 1 | half house, half open bay with the fire in front of the roof, thick stack | the fire | Forge | 948, +72 | 2.7 |
| `shed` | 5-7 x 4-5 | 2.1, 1 | a roof on posts, no walls, goods under the front edge | posts and gaps | Workbench, Mason's Yard, stable | 714, 0 | 2.0 |
| `barn` | 5-7 x 4-5 | 2-2.6, 1/1.5 | broken roof, tall cross-braced doors, hoist | round-shouldered gable | carts, granary | 534, +60 | 2.1 / 2.7 |
| `loft` | 7 x 5 | 2.6, 1 | low tarred shed, slatted upper wall, hides on racks beside it, vats | racks | Tannery | 900 E | 2.2 E |
| `tower` | 3 x 3 | 5, 3 | taller than wide, boarded top floor, pointed slate roof, no door | height | Bridge Gate only (A2) | 640 E | at most 4.4 |
| `gatehouse` | 3-4 x 4 | 3.6, 1.5/2 | a keeper's house of two-kinds stone, boarded above, grey-brown slate, a lamp towards the way | plain house, brindled foot | beside the gates | 720 E | 2.4 / 3 E |

**No two neighbours alike.** Every building draws these from its own seed; the plan can fix any of them.

| Varies | Range | Rule |
|---|---|---|
| Storeys, footprint | from the plot | neighbours in a row never share both |
| Ridge, roof end | along or across the street (`turn`); gable, half hip, hip; pitch +-8% | ridges alternate in a row |
| Wall | 5 stuffs below x 5 above x 6 tints | upper and lower differ, except in log and dressed stone |
| Chimney, front | smoke only where someone lives or cooks; door left, middle or right; 3 doors; 3 shutters; box, step or bench | never the neighbour's door side |
| Adds | services: awning, counter, hanging sign. Any: hood, lantern, hoist, glass, bench, planter, ivy, stores | **a home that asks for a service's add does not get it** (A6, tested) |
| Roof | value +-4%, two mended patches | **a street of homes shares one roof hue**; trades keep their own; **blue is the Vault's, limed cream one house's** (A3, tested) |

### A type for every plot of `layout.md` §3 (M: all drawn in the study)
| Type | Plots |
|---|---|
| `cottage` | a, h (thatch), k (plank, workshop end), l, r (thatch), s, t (b, f and 5 are dropped, A1) |
| `row` | i, j, m, n, o; v, x (joined to u); 2, 3 |
| `house` | S (awning), A and R (glass), O (hoist), w (lantern), u (**the limed roof**, `LOOKS.limewash`), q (school, long), 1, 4 |
| `hall` | G (2 storeys, banners), V (2, dressed stone, no banners), L (1, logs) |
| others | H `inn`; M `market`; F `forge`; Y, W, y `shed`; c, d `barn`; T `loft`; e, g, p `gatehouse`; z `tower` |

### The two things the plan depends on
**1. Heights: hold.** `hides()` gives the tiles hidden behind a building; `tests/kit.test.ts` holds every type to 2 / 3 / 5 (one storey / above / tower). Ruled: z is 0.3 lower and one tile south, so p's door shows. The forge's ticket keeps it at 2, so the apothecary's spot shows. `layout.md`'s checker should call `hides()` with the real plots.

**2. The south sides: the roofs carry it, the yards only half.** Judge by `plan-south`.
- Roofs do: gables, dormers, stacks with smoke, mended patches and a change of ridge make Tailboard Lane's south side a skyline, not a blank.
- Yards help **only where there is depth**. A roof hides the first 1.5-3 tiles behind it. Behind H-j there are 4-5 tiles, and the washing, wood and beds show. Behind l-o there is one row of grass: nothing can be seen there, and the street meets the roof edge directly.
- **Ask of the plan**: 2 tiles more behind l-o and u-x, or accept roof against street. It works, but it is the plainest edge in the town.

## 2. Sides, backs, and a player behind a house
| Seen | Built as |
|---|---|
| South wall | everything: door, windows, sign, awning, step, lamp |
| East and west walls | same stuff and frame, one window; a sliver at the screen's edges, nothing at its middle |
| North wall | **not built**: never seen. Its roof slope is, foreshortened |
| Door not to the south | possible (`turn` 0-3 turns the whole frame), told by what shows: a worn path round the corner, a lamp, a sign on a post, a porch roof. The plan has none: keep it so in the capital |

**Is fading enough? No, for three reasons.** A joined row is one body, so it would fade whole; a faded house needs its own draw call and a rewrite of its part of the town's body; and with two rows in the way you see through one into the next.

**The porthole** (built, and open too for somebody within a house's own footprint: `kit/material.ts`; seen in `porthole.png`): a round opening of 1.7 tiles about the player, cut in the kit's material by a dotted edge. The wall and roof there are simply not drawn.

| | Fading today | Porthole |
|---|---|---|
| Draw calls while hidden | the house's own meshes, back for the while | 0 |
| Buffers rewritten | yes | none: two uniforms |
| A row, a tower behind a house | whole / layered | same opening |
| Shaders | see-through twin of each look | the one program, warmed at load |

Rules: it opens over 0.15 s when the player is hidden (today's `hidesPlayer` test, per building); it cuts only what stands in front; names, the player's ring and the click marker stay on top; it never opens for others (their names show already). A hovered door or resident behind a roof keeps its label. The house's shadow stays whole. `?2d` keeps today's fade.

`Material.clone()` drops shader hooks and the town's merge clones its materials: the kit's material re-applies them in its own `clone` (tested).

## 3. Ground
Built: `src/render/townsurface.ts` (pure, tested). Painted once into the chunk's picture, in the art's own 2-pixel blocks. **Nothing per frame.** Names are the plan's `Ground`; `own` and `water` are left to the land.

| Surface | Look | Edge |
|---|---|---|
| `sett`, `steps` | large grey slabs in courses; Ledger Steps are plain setts, a shadow line a tread (A11) | kerb |
| `cobble` | small stones, one size, tones that vary by under 12% (tested): a plain street from afar | kerb |
| `gutter`, `plank` | dressed stone, darker; boards across the way | kerb |
| `gravel`, `earth` | pale speckle; packed brown with two ruts along a street's line | ragged |
| `yard` | paler packed earth, straw trodden in | ragged |
| `worn`, `bed`, `grass` | grass rubbed thin; tilled rows; calmer than the wild's | feathered |

| Detail | How |
|---|---|
| Shapes | **streets are curves** with a width each (`smoothLine`, distance to the line): smooth at any angle. Yards, squares and greens are votes of the four nearest tiles |
| Which wins | the harder surface, in the order of `SURFACES`; the gutter runs over any street. It is drawn as one smooth line through its tiles, from the well or the house it comes from. Setts and steps are the plan's own tiles, square, never a stroke. A cobbled street ends round only where it runs into another; it is cut straight against other paving and loses its stones one by one in soft ground. A path through grass has grass between its ruts; open earth has cart ruts of its own |
| Kerb | **one dark block, never a pale rim** (A11, tested), only where hard meets soft. A drain down streets of 4 tiles or more |
| Lawn | none between houses (A1): plots own the ground to their neighbours as `yard`; `grass` only in the Slack, Nobody's Garden and at the wall's foot |
| Lived in | yards get grass patches, tracks a door wide, stones, planks, straw; weeds grow at the foot of houses and wall. Outside the wall's foot the land's own ground |
| Time | about 4 ms a chunk, worst 10.5 (M, browser) |

## 4. Edges, props, greenery, night
| Edge | Built as | Vertices |
|---|---|---|
| `wall` (**built**, A2) | follows any line of points: 1.1-1.4 high, two kinds of stone, uneven top under a coping, patches of newer stone and boards. No battlements, no walk, no towers | **15 a tile (M)**; was about 43 |
| Gates | plain openings: `gateposts`, a lamp, a sign. Bridge Gate alone has its two `tower`s | 420 a pair, at most |
| `hedge`, `stakes`, `bank`, `drystone` | the same function, another section | at most 24 a tile |

| Props | Vertices |
|---|---|
| `yard`, `garden`, `washing` (**built**) | 84-306, 96-288, 90-114 (M); the study's garden was 2,550-4,740 |
| `axle` (A5) | upright, broken, 3.5 tiles to the hub, the wheel 2.1 across: the landmark. At most 480 |
| `fingerpost` (A9), `well`, `stone`, `seat`, `board` | at most 220, 420, 200, 130, 420 |
| `stall`, `cart`, `trough`, `pen` | at most 420, 420, 120, 160 |

**Greenery**: trees, bushes, flowers and tufts are the game's own sprites. New: climbing plants (flat cells on a wall, 12 vertices), planters, a hedge edge, one big tree on a green. No tufts on worked ground.

**What `voice.md` asks**
| Ask | Answer |
|---|---|
| Walls of two stones | yes: `brindle`, one band of the sheet, dark squared blocks among pale ones. For the town wall, the well and the oldest ground floors only, or it stops meaning anything |
| The green-gold lamp | yes: a tint on one lamp's glass, glow and light. No new light |
| Things to read | the piece is in the town (stone, plaque, slate, toll plate, notice board); **the words open on a card**. Dropped: words legible in the 3D picture, and the stone's back as something seen (the camera never turns): it is the card's second page |

**Night**
| | Rule |
|---|---|
| Windows | by use. Inn: all, all night. Trades: ground floor until late. Homes: 1-2 panes, each house out at its own hour. Barns, sheds, halls: dark, one lamp at the door |
| Lamps | every 10-12 tiles on main streets, 16-20 on lanes, both sides of gates, one per service door. The plan's 33 + 1 fits |
| Real light | today's four nearest lamps. Others are a glow on the ground, in the town's merge |
| Dark on purpose | the Slack, Nosebag Lane, the wall's foot, the Rinse, Highside's edges |

## 5. The regional dial
A land is one `KitLook` and a list of allowed types and adds. Same functions, same sheet.

| Dial | Values |
|---|---|
| Wall below / above | plaster, plank, log, rubble, brindle, ashlar, brick; later withy, hide, clinker, iron plate, salt brick, slag glass, charred |
| Roof | shingle, slate, pantile, thatch, turf; later oak shake, lead, hide |
| Pitch, foundation | 0.55 (dry, windy) to 1.3 (snow); stone plinth 0.15-0.5, none, stilts 0.3-1.2 with a deck and steps |
| Tints | wall x3, roof x2, beam, stone, trim, lamp glass |
| Openings, edge | shutter colour, round or square heads; `wall`, `hedge`, `stakes`, `bank`, `drystone`, none, per stretch |
| Landmark | one hand-made body, merged with the rest: at most 3,000 vertices |

A new stuff is one more band painted in the sheet: nothing per house, nothing per frame. If the sheet fills up, it grows by a second column (E: +5.6 MB).

**Against the eleven sheets of `towns.md`**: the dial covers their materials, roofs, stilts, edges, lamp tints and landmark slots. **It cannot serve** (each needs its own ticket): Gullwick's hull roofs; Rimegarth's single horseshoe roof and see-through ice; moving parts (wind-pumps, stamp mill); the Hollin's great crown; the Stockade's tents. Extent and safe outline are the plan's (`safe`).

### Raised ground: the verdict
**Real height, for the view only, in steps.** The game keeps its flat map; the plan's `levels` gives each tile a height (0.35-0.42 tile a step, three steps at most), and each edge must be a facing wall or steps. A prototype works (`raised.png`): the terrain already draws a bridge as a raised block, and one function gives the ground's height to everything that stands.

| | Real height, view only | Facing wall and steps |
|---|---|---|
| Feet, names, lamps | right (tried) | on the flat: a wall you walk above without rising |
| Shadows, rings, clicks | shades and ground marks lie at one height, and a click must be read from the highest level down (the riskiest part): **to do** | nothing |
| Water, `?2d`, pathfinding | no lift beside water; `?2d` draws the facing wall's band only; paths and server untouched if facing-wall tiles are solid | the same |
| Cost | one table read per standing thing; one specialist ticket and QA | one edge kind |
| Risk | marks split across a step; a terrace that rises to the south hides its own foot | looks like a kerb |

The fallback is enough for five of the seven that ask. **Only Gullwick needs real height**; Beaconhold gains by it. Decide before Gullwick. **The capital does not depend on it**: Highside gets drawn steps, low flanking walls and plinths of 0.5.

## 6. Residents (asked by `people.md`)
`residents.png` and `residents-2d.png`: seven of the cast by the looks of `voice.md` §3, beside the player and two adventurers.

| Mark | Built from | Cost |
|---|---|---|
| **Clothes** (not asked, but they do most of the work) | rows laid over the adventurers' own body matrix: apron, robe, coat, skirt; cap, straw hat, wide hat, scarf, bun. No armour, no helmet | one sprite each |
| **Trade tool**, never a weapon | new kinds in `HELD_DEFS`, drawn by `weaponOverlay`: hammer, ladle, scales, hoe, lamp pole, book, keys; to add: plumb line, cane, satchel, pestle, lantern for the wardens | one small model each |
| **Name plate** | `nameTag`: name with a space in it, trade in place of the level, colour of its own, no bar, kept before the crowd's names. The study's cream sits too near the player's gold: use a pale sage | none beyond a name |
| **Scroll** over the head | a cached 11 x 9 picture placed with `worldToScreen`, for this player only, bobbing slowly | one small image |

Measured at zoom 1.25: seven residents and two more adventurers with their tools added 17 models and **no draw call** (84 with and without). Children: the same figure at scale 0.75. Names are hidden below zoom 1.6 today: the scroll must show at every zoom.

Built (P11): `src/render/townsfolk.ts` (`Renderer.residents`: `on`, `list` with each body's x, y, `top`, face; `stages` and `clock` by hand for tests) and `src/render/townmarks.ts` (stages, which lamps burn). A new mark: give its body a `mark` in `dress.ts`, read `opt.stage` in its kit file; both views rebuild that body alone. The supper (B2-15): `src/render/supper.ts`, in the yard at `meet.hearth_yard`; `Renderer.residents.supper.look` by hand for tests.

## 7. Costs
**The study** (RTX 5070, 1920 x 1080, zoom 1.25, whole plan, three runs each, noisy): 84 draw calls against 90; GPU median 1.14, 1.34, 1.10 ms against 1.00, 1.09, 1.13 (**+11%**, allowed +20%). Frame times are **not measured again** with the core, which has fewer vertices:

| | Study (M) | Core |
|---|---|---|
| Sheet | 96 ms, a canvas | **15 ms** (M), a pixel buffer: works in a worker and in tests |
| Garden | 2,550-4,740 | **96-288** (M) |
| Yard | 666-1,740 | **84-306** (M) |
| Wall, a tile | about 43 with towers | **15** (M) |
| The whole town | 75,816 | about 40,000 E |
| Building one body | 0.35 ms | 0.01-0.11 ms (M, warm); 11 ms for the very first, with the sheet |
| Memory | | sheet 5.6 MB with its smaller copies, for all towns |

The stage of `core-street`: 29 bodies, 10,416 vertices, 31 draw calls for the whole view.
**On the real map** (v0.214.3 against the town, forty adventurers in the square, four runs of a minute each, taken in turns): night median 3.0 and 3.1 ms, longest 18.7 and 18.2; day 2.8 and 3.0, longest 12.3 and 12.8. The longest frames are the realm's tick and the collector in both, not the drawing. No shader is compiled in play (the terrain's shadow casters have a stand-in: this town has no raised block near it to compile theirs on arrival); the first build adds about 0.15 s. **Not measured**: a weak card and a phone.

## 8. For the programmers
```ts
// src/render/three/kit/kit.ts      no WebGL: numbers only. Parts are methods of Kit
buildKit(spec: KitSpec, w: number, h: number): Kit      // .vertices .glowVertices .smoke .hides() .top()
hides(spec, w, h): number                               // tiles hidden behind it
behind(depth, bx, by, w, h, x, y): boolean              // is (x, y) hidden by a body of that depth?
edgeRun(line: readonly XY[], edge: Edge, look: KitLook, seed?): Kit
interface KitSpec { type; look; seed; turn?; service?; opt?: { storeys?; door?; add?; mark? } }
interface KitDef { build?: KitBuilder; max: number; sizes: [w, h][]; hides: { [storeys]: number } }
type KitBuilder = (k: Kit, W: number, D: number, rnd: Rnd, spec: KitSpec) => void
// kit/looks.ts      LOOKS, homeLook(name, n): neighbours differ, the street's roof hue stays
// kit/material.ts   kitMaterial(), kitMesh(k, x, z, mat), movePort(hidden, dt, sx, sy, depth, pxPerTile, height)
// townsurface.ts    paintTownGround(rgba, px, tx, ty, ground: TownGround): boolean; smoothLine(points)
// kit2d.ts          flatKit(k, w, h): the same body drawn flat for ?2d, cut-outs respected
```
| Rule for a type's file | Why |
|---|---|
| Copy `cottage`, `row` or `house`. Fill `build`; keep the stub's doc, `max`, `sizes`, `hides` | until then the type draws as a plain house, so nothing waits for anything |
| Only `rnd` for chance; only tints from the look; no new cell, band or part | one sheet, one hand. A missing part is a question to the technical artist |
| Service adds need no `if`: `awning`, `counter`, `sign` draw nothing on a home | A6 |
| Look at it: `npx vite-node scripts/kitpreview.ts <type> out.png` | no browser, no graphics card |
| `npx vitest run tests/kit.test.ts` covers the type as soon as `build` exists: vertices between 55% and 100% of `max`, `hides`, sound numbers, seeds | no test to write |

## 9. What I would not do
| Not | Why |
|---|---|
| A painted canvas per facade, as today | 44 pictures to paint and pack for each town; the sheet serves every town |
| A light per window or per lamp; see-through houses in a dense town | every light costs every pixel; §2 |
| Houses at 45 degrees, or a camera that turns | the sheet's pixels would swim; north walls would have to exist |
| Moving parts on every house | smoke is instanced already; a sign that swings is not worth its own mesh |

## 10. Tickets
**S**: a Sonnet `builder` can take it by copying the three types. **TA**: the technical artist. **Wave 1**: K1-K11, G1. **Wave 2**: G2, W1. **Wave 3**: W2, W3. Files in one wave are disjoint: nobody edits `kit.ts`, `sheet.ts`, `looks.ts`, any `index.ts` or `tests/kit.test.ts` (all stubs are registered). Paths from `src/render/three/kit/`. Ceilings here win over §1's study numbers. "Kit test" is the row above. **Look**: the comment at the top of the stub is the brief, with §1 and §4. Every S ticket ends with its preview read by the TA.

| # | Files | Interface | Look | Ceiling | Tests | Who |
|---|---|---|---|---|---|---|
| K1-K11, G1, G2, W1 | **done**: types, props, edges; `townground.ts`; `renderer.ts` `paintChunked`; `dress.ts`, `kittown.ts`, `world3d.ts` | - | - | - | `kit`, `kitedges`, `kittown`, `townground`, `townsurface` | - |
| K12 heaps | `props/stock.ts` | `KitBuilder` | briefs in the stubs: bell, lumber, stones, vats. Until then their place stays empty | 260, 200, 220, 180 | kit test | S |
| W2 classic view | `../../renderer.ts` (`drawBuilding`, `litWindows`), `../../kit2d.ts` | `dressTown(plan)` then `flatKit`, a canvas a body, cached; gates, wall and yards too; stations with a `plot` skip today's facade. **Lands with ticket 5**, or homes are missing in `?2d` | as 3D, no shadows | nothing per frame | `tests/kit2d.test.ts` (new); `?2d` shots | S, TA reads the shots |
| W3 labels, clicks | with the interface owner | roof name and the brass plate of its trade (towncraft.ts `CUTS`) over `k.top()`, built; A9, A10 | today's | - | theirs | not kit |

**How the town is drawn.** `dressTown(plan)` gives every body (looks by service, name, type, then quarter; yards behind houses where the ground is free; a garden on each bed; gates between the two ends of the wall). `KitTown` builds 2 ms a frame from 70 tiles away, or at once on arrival, and merges by parts of 40 tiles. M: 36,261 vertices, 6 to 8 meshes, 84-98 draw calls at zoom 1.25 against 75-89 (+10-12%); walking in and across, no frame over 15 ms (14 without). **Graphics time** against v0.214.3 (RTX 5070, 1920 x 1000, zoom 1.25, best quality, uncapped, four rounds taking turns, median of medians): walking across 1.37 to 1.44 ms (+6%), square 1.02 to 1.18 (+16%), south 1.26 to 1.39 (+10%), walking at night 1.49 to 1.62 (+9%); allowed +20%. Draw calls 95 to 102, 79 to 88, 89 to 98, 98 to 105 (+7 to 11%, allowed +15%). Rounds differ by up to a third: read the sign, not the digit. Weak cards: not measured.

**Ticket 5, as built**: `GameWorld.towns = [{ plan, x, y }]` (hub's middle), `Station.plot` (services and homes; not `ledger`, `runestone`, `field`), `gates`, and `inWalls(x, y)` for the goal arrow (`inTown` stays the safe ground: the game's rules read it). What blocks in a town (plots, wall, props) is plain ground with the solid decor `prop`, never `T.WALL`, so no view raises rock there and nothing walks differently; colour tiles paint it brown. Paving the plan lays beyond a gate shows the road's earth where it ends. A gate gets great leaves only where the plan has solid props of kind `leaf` under them; `dressTown(plan, mended)` puts a sagging one right.
