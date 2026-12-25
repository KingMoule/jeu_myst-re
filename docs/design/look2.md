# Look 2: engines for the art

Owner: technical-artist (LOOK team, night of 2026-12-23). Panels and HUD are planned apart, in `look2-ui.md`.

## 1. The icon kit (built)

Every item used to show an emoji: another firm's drawing, different on each computer, and one `⚗` for twenty tonics.
Now an item's picture is **put together from words**: a shape, a material, a mark, an accent, and the item's own `color`.

### For the ITEMS team: how to ask for an icon

Add one optional field to the row, `look` (on `MaterialDef` and `BaseDef`: `look?: string;`, never saved). Keep `icon`:
the emoji still stands in chat lines, toasts and tooltips of plain text.

```ts
{ id: 'x', name: '...', icon: '🦷', look: 'fang/drop+ember', tier: 3, baseValue: 45, color: '#d8c8a0', desc: '...' }
```

A look is `shape[:material][/mark][+accent][+accent][~#hex]`, in that order; only the shape is needed.

| Word | One of |
| --- | --- |
| shape, raw | `log` `plank` `ore` `stone` `gem` `crystal` `shard` `hide` `roll` `fang` `horn` `bone` `claw` `feather` `tail` `lock` (hair, wool, a beard) `shell` `heart` `eye` `skein` |
| shape, made | `bar` `block` `sigil` `ring` `coin` `cup` `candle` `snare` `hone` `hook` `kit` `pouch` `scroll` `lamp` `tile` `key` `crown` |
| shape, grown and caught | `fish` `flower` `sprig` `bell` `seeds` `root` `grain` `mushroom` `egg` `comb` |
| shape, brewed and cooked | `bottle` (heals) `phial` (gathers faster) `squat` (armour, ward) `spire` (damage) `globe` (experience) `eared` (mends over time) `salve` (rubbed in) `flask` (a tonic that fits none of these) `jar` `bowl` `plate` `meat` `pie` `cake` |
| shape, uncanny | `mote` `orb` `ember` |
| `:material` | `metal` `wood` `bark` `stone` `gem` `glass` `liquid` `leather` `fur` `cloth` `bone` `leaf` `petal` `flesh` `scale` `crust` `clay` `wax` `paper` `glow` (a shape has its own; say it only to change it: `hide:scale` is a snake's, `heart:gem` a golem's) |
| `/mark` | `drop` `flame` `leaf` `star` `eye` `skull` `sun` `moon` `cross` `bolt` `rune` `ring` `fang` `wave` `flake` `shield` `hand` `crown` (best on `flask` `bottle` `sigil` `coin` `block` `pouch` `jar` `shard` `fang` `roll`) |
| `+accent` | `ember` (coals on its foot) `frost` `moss` `gilt` (bound in gold) `glow` (light for an outline) `spark` (two small stars) `crack` `blood` `soot` |
| `~#hex` | the mark's own colour; without it the mark is cut into the thing |

Rules of thumb. **Colour is where it comes from** (the monster's, the land's), **shape is what it is**, **mark is what
it does**, **accent is how rare or strange**. Commons carry no accent; `+glow` and `+spark` are kept for what a player
should stop for (boss drops, tier 5). Two items of one family differ by colour or mark, never by name alone. `color` is
six digits (`#rrggbb`), not near-black: the outline is dark already.

Leave `look` out and the item still gets a picture from its emoji (`src/render/icons/looks.ts`). Look at yours before
you commit; no browser needed, one second:

```
npx vite-node scripts/iconsheet.ts 'fang/drop+ember#d8c8a0' 'hide:scale+frost#a6e4ff' reports/mine.png
npx vite-node scripts/iconsheet.ts items reports/all.png     # every item, and the ids still without a picture
```

`tests/icons.test.ts` fails on a look that is not in the kit and on two items with the same picture. A shape you miss:
name it in your report, LOOK draws it (one matrix).

### A picture for named gear

A pattern, a talisman, a unique or a set's piece has a picture of its own, in bags, tips, the market, recipes and on the
ground. It costs one word in its row (`data/book/w*gear.ts`, `data/talismans.ts`, `data/uniques.ts`):

    look: 'rosesword~#b8424e'      shape, then the trim's colour (~#hex), then the body's (#hex; else its tier's own metal)

- The outline must tell it from the others of its base; colour alone does not do at 16 pixels. Shapes for it are in
  `render/icons/namedshapes.ts`: whole drawings (`ARMS`), and talismans as `ring` or `cord` + a small head from `CHARMS`
  (`ringfang`, `cordmoth`): a new head is 5 to 7 short lines and gives both.
- `glow`, `frost` and `ember` cover a thin thing: keep them for broad ones. `spark` is safe anywhere.
- A row in a file that you may not touch gets its line in `LOOKS` (`namedlooks.ts`), by id. An id that no row has does nothing.
- See it: `npx vite-node scripts/iconsheet.ts named` (base by base, the plain one first). `tests/icons.test.ts` names a row
  that has no picture and two that are too alike.

### How it works

`src/render/icons/`: `shapes.ts` (which pixel is of which part), `materials.ts` (one colour into six paints, and grain),
`marks.ts`, `kit.ts` (`readLook`, `paintIcon`: light from the top left, volume, grain, mark, accent, outline),
`looks.ts` (who gets what), `png.ts`. No canvas and no page, so Node draws the same pixels. The page side is
`src/ui/maticon.ts`: `matIcon(id)` and `gearIcon(base)` give `<i class="mat-ic ii-<id>">`, whose rule holds the picture
once. Shown at 16 or 32 pixels, never between. Cost in the frame: none (one picture of about 600 bytes per item, made
the first time it is seen).

## 2. The four engines, and what was left out

One idea in all four: **an artist says what a thing IS, the engine works out the pixels**, once, when it is first
painted. Nothing here runs in the frame. Materials, light and accents are one set (`src/render/icons/`), so a hide in a
bag and a hide on a beast are one stuff.

| Engine | File | An artist writes | It saves | It costs |
| --- | --- | --- | --- | --- |
| Icon kit | `src/render/icons/` | a line of words | a 16 x 16 drawing per item (190 items, 140 more tonight) | one 600-byte picture per item, once |
| Plants | `src/render/plants.ts` | a few balls or lines per variant | three shaded trees per kind instead of one flat one | triangles: see "Measured" |
| Coats | `src/render/coat.ts`, `coats.ts` | "c is fur, a is bone" | hand shading of each new creature, frame by frame; land and rank versions for a word | about a third more triangles on a creature, once (its shadow costs its shape only) |
| Litter | `src/render/litter.ts` | a stamp of 10 x 6 and a weight | drawing each land's ground by hand | chunk painting only (cached) |

Left out on purpose. **Building trims**: the town kit (`three/kit`) is that engine already; it needs art, not a second
engine. **Motion**: `bodylang.ts` poses every body and `world3d.ts` has leaves, smoke, fireflies and rising fish.
**A 3D prop builder**: every sprite is a voxel model already; plants and coats feed it.

**Tools, no browser needed** (each writes a PNG to Read, in a second or two):
`scripts/iconsheet.ts` (icons), `scripts/spritesheet.ts beasts|nature` (creatures, trees, stones, with each model's cost
in triangles, view and shadow together), `scripts/kitpreview.ts` (town houses).

### 2.1 Plants
`grow(kind, v)` gives a sprite's rows; `plantPalette(leaf, bark)` its paints; `variantAt(x, y)` which of the 3 variants
stands on a tile. A crown is two or three `Mass`es `[x0, x1, y0, y1]`, the ones behind first: a broad flat lit top and a dark
underside, since in 3D every small step of an outline is a rib. Worked example: `CROWNS.oak` with `leafy`; `conifer` for
tiers. `tests/plants.test.ts` holds each kind of tree to an outline of its own. Callers go through `treeSprite(kind, leaf, trunk, v)`, `rockSprite(rock, ore, depleted, v)`,
`smallSprite('bush', color, v)`. Letters: `k d g G L` leaf from dark to light, `s t T` wood, `k d r R H` stone, `q o O` a
vein, `W` snow.

### 2.2 Coats
`fromMatrix(..., flip, coat)` and `paintMatrix(..., flip, coat)` take a `Coat`: `{ mats: { letter: material }, accents?,
seed? }`. A letter without a material stays flat: eyes, flame, glass. Worked example: `COATS.wolf`. The colour a letter
has in the palette stays the middle of its shades, so a coat never changes what colour a thing is.

### 2.3 Litter
`STAMPS` (rows and a palette of 2 or 3 tones), `LANDS` (per land: the share of tiles that carry something, and weights),
`paintLitter` called once per ground chunk by both views. Worked example: `LANDS.woods`. A stamp must be QUIET: tones
near the ground's, no outline, no white, nothing that looks like loot.

## 3. Build plan

Every ticket: worktree `C:/dev/wt-j-gfx`, edit only the files named, no commit by the builder, typecheck clean, the
named tests pass (through `slot.sh`), and **Read the PNG of the sheet named** before reporting. Drawing rule for every
matrix: rows of equal width, at most 14 x 14 for icons, one readable silhouette first, then at most three cuts. If a
shape cannot be told at 16 pixels, make it simpler, not finer. No game's or brand's design is copied.

### Wave 1 (four builders at once; no file is shared)

```
L1 Gear icons · files: src/render/icons/gearshapes.ts
Draw, after the worked `sword`, one shape for each base and name it in GEAR_LOOKS (base id -> look):
  axe        greataxe held like the sword: haft (c) corner to corner, one broad crescent blade (a) upper right, its edge raised (A)
  bow        a bow stave (a, wood) bulging to the upper left, string (c, cord) straight between its tips, grip (b, strap) mid stave
  staff      a staff (a, wood) corner to corner, its head a claw round a round stone (b, gem)
  shield     a round-topped shield (a, wood) filling the frame: two plank joins cut (0), an iron rim (b, iron), a boss (c, brass)
  helm       a domed helm (a, metal) seen from the front three quarters: a ridge raised (A), eye slit cut (0), brass brow band (b)
  cuirass    a breastplate (a, metal): neck hole and arm holes empty, two raised plates (A), belt (b, strap) with buckle (c, brass)
  greaves    a pair of leg plates (a, metal), knees raised (A), a gap between the legs, straps (b, strap)
  gauntlets  one gauntlet (a, metal), fingers up, three finger joins cut (0), a flared cuff (b, strap)
  boots      a pair of armoured boots (a, metal), toes to the left, the back one a little higher, soles (b, dark)
  amulet     a cord (b, cord) in a loop, a drop pendant (a, gem) in a brass setting (c, brass)
  lth_hood   a hood (a, leather) open at the front, its inside dark (b, dark), a stitched hem (c, cord)
  lth_jerkin a sleeveless jerkin (a, leather), laced down the middle (b, cord), two stitched seams cut (0)
  lth_gloves a pair of gloves (a, leather), the back one half hidden, cuffs (b, cord)
  lth_boots  a pair of soft boots (a, leather), toes to the left, cuffs turned down (b, fur)
  ring       no new shape: 'ring'
Metal pieces read as metal without colour: at least one raised run and one cut run each.
Check: npx vite-node scripts/iconsheet.ts items reports/gear.png (gear is the last row). Tests: tests/icons.test.ts
Accept: each of the 16 is named right by someone who sees only the picture; no two of one slot alike.
```
```
L2 Odd icons · files: src/render/icons/oddshapes.ts
After the worked `gourd`, draw and name in ODD_LOOKS (item id -> look):
  pepper  a long bent pod (a, flesh), stalk (c, green)            crop_cinderpepper 'pepper', cur_warmpod 'pepper+glow'
  beetle  a beetle from above (a, scale) in a bead of resin (b, wax) cur_sapbeetle 'beetle'
  nut     a round nut with a cap (a, metal; cap b, haft)          cur_bellnut 'nut'
  lure    a small carved fish (a, wood), hook under it (b, iron), scrap of line (c, cord)   cur_lure 'lure'
  snail   a spiral shell (a, scale), three turns cut (0), no body  cur_mireshell 'snail'
  doll    a little person of root, arms folded (a, crust), leaf hair (c, green)   cur_rootdoll 'doll'
  wreath  a crown of quills (a, bone), points outward, bound (b, cord)   cur_quillcrown 'wreath'
  lump    two wet lumps of clay (a, clay), a thumb print cut       clay_red 'lump', clay_blue 'lump'
  bream   a deep-bodied fish facing left (a, scale; eye b, dark)   fish_bream 'bream', fish_perch 'bream+moss'
  crock   a wide stew pot with two ears and a lid (a, clay; steam d, linen)   food_eelcrock 'crock', food_breamcrock 'crock+moss'
  crucible a thick cup with a pouring lip, glowing inside (a, clay; b, fire)  ware_crucible 'crucible', ware_crucible_blue 'crucible'
Check: npx vite-node scripts/iconsheet.ts items reports/odd.png lists no "no picture yet" but gear. Tests: tests/icons.test.ts
```
```
L3 Ground of the other lands · files: src/render/litter.ts, scripts/groundsheet.ts (new)
groundsheet.ts: for each look in LANDS a 12 x 6 tile patch: every tile filled with lookTileColor(look, its main ground),
each 2 x 2 block shaded by the grain of a hash (+-6%), then paintLitter with a small ctx that writes into the pixels; PNG x3
(scripts/lib/kitpng.ts png). Then add to STAMPS and LANDS:
  steppe     0.16: pebbles 2, straw (dry stalks lying one way, two tones of the ground's own yellow) 4, twig 1
  scrub      0.18: pebbles 3, twig 3, straw 2
  forest     0.26: leaves 3, twig 2, fern (a small flat frond, two greens) 3, caps (three tiny brown mushrooms) 1
  thicket    0.26: fern 4, leaves 3, caps 1        pinewood 0.24: needles (scattered 1 x 2 rust-brown) 5, cone 2, twig 1
  heath      0.22: heather (small mauve tufts, two muted tones) 5, pebbles 1     moor 0.18: heather 2, pebbles 2, straw 2
  marsh      0.22: duckweed (scattered pale green dots) 4, reedstub 2, puddle (a flat 8 x 3 darker patch, one light pixel) 2
  bog        0.22: puddle 3, bones (two short pale-brown sticks and a dot) 1, twig 2     reeds 0.2: reedstub 4, puddle 2
  beach      0.14: shells (three pale specks and a curl) 3, wrack (a dark green-brown strand) 2, pebbles 2
  dunes      0.12: ripple (two broken lines one shade darker) 5, bones 1     saltflat 0.16: cracks (a forked line, one shade darker) 5
  ash        0.18: cinders (dark specks, one dull red) 4, cracks 3, bones 1   cinder 0.2: cinders 4, cracks 3    slag 0.2: cracks 3, cinders 3
  snow       0.1: tracks (a line of small paired dents) 2, drift (a soft 9 x 3 blue-grey crescent) 4   frost 0.12: cracks 3 (in pale blue), drift 2
  tundra     0.18: pebbles 3, lichen (a flat grey-green ring) 3, drift 1     rock 0.18: pebbles 4, cracks 2, lichen 2
Where a stamp needs another land's tones, give it a second name (cracks, cracksIce).
Tests (new, tests/litter.test.ts): every stamp fits 12 x 10 and uses only its palette's letters; same tile, same answer;
share of 4000 tiles within 0.03 of `share`; nothing on roads, floors, water, lava; every stamp stays inside its tile.
Accept: at arm's length each patch still reads as plain ground; no stamp could be taken for loot.
```
```
L4 Standing small things · files: src/render/plants.ts, scripts/lib/nature.ts
Add kinds to `grow` (3 variants each), all with the shading letters already there:
  stump    12 x 6: a cut trunk, rings on its top (T, t), bark below (s, t), roots spread      rubble 14 x 6: 3 to 5 broken stones, each with its lit top (R) and dark foot (d)
  reed     10 x 12: 5 to 7 blades leaning two ways, two with brown heads (t)                  fern  12 x 7: 5 arched fronds from one point
  flower   8 x 8: 3 blooms (o, O) on thin stems (d) over a tuft of leaves (g, G)             crystal 11 x 12: 3 to 5 leaning prisms, left face G, right face d, edge L
  crag     16 x 13: bedded stone in 3 or 4 stepped layers, a dark seam (k) under each, ledges lit (H), moss (g) at the foot
Export nothing else; the technical artist wires them into sprites.ts.
Check: npx vite-node scripts/spritesheet.ts nature reports/nature.png. No model above 1500 corners (3 corners are a triangle; since 2026-12-24 the sheet counts triangles). Test: tests/plants.test.ts
(new): rows of equal width, letters all in plantPalette, three variants all different, `grow` twice gives the same.
```

### Wave 2 (after wave 1 is reviewed; again no shared file)

```
L5 Things on the ground · files: src/render/dropsprite.ts (new), src/render/renderer.ts (the loot loop only)
dropSprite(entry): a mat -> its look (lookOf, paintIcon, its color), gear -> GEAR_LOOKS and GEAR_TINT by tier, as a canvas
whose pixels are registered like fromMatrix's (sprites.ts: export a `keepPixels(canvas, ImageData)`; the outline's pixels at
alpha 230, so the 3D view drops them), memoized by id and tier; null when it has no look. In the loot loop: `dropSprite(l.entry)
?? lootSprite(color)`, scale 0.62, both branches. Beams, names and glow stay as they are.
Accept: in 3D and in 2D a dropped log, ore, fang and sword are known from the ground at zoom 2; rarity still reads first.
```
```
L6 People in their stuffs · files: src/render/figures.ts, tests/figures.test.ts
Give paintMatrix (line of `spr = paintMatrix(...)`) a coat worked out from the figure once: hair letters h H j 'fur'; tunic t T
c u U 'cloth'; M W m and P Q R, G, K, B 'metal' or 'leather' as pieceOf says (>= LEATHER is leather); z Z x 'cloth'; skin and
face (s e v) and hands stay flat. No accents. Measure with spritesheet-style corners: a dressed figure at most +35%; if it
is more, drop the grain on hair and cloth first.
Accept: a plated and a leather-clad figure differ at a glance; faces unchanged; npm run prof busy within 3% of before.
```
```
L7 Champions wear their nature · files: src/render/coats.ts, src/render/sprites.ts, src/render/renderer.ts (drawMonster's one call)
monsterSprite takes a last optional `mark` (string); its coat then gets the accent, and the cache key ends with it. In coats.ts
MARK: hardened gilt, vampiric blood, frenzied soot, volatile ember, warded glow, swift none; an elite wears its FIRST mod's.
Accept: spritesheet with a boar under each mark: five clearly different boars, still boars. The aura stays.
```
```
L8 Props in their stuffs · files: src/render/props.ts, src/render/places.ts
Pass a coat to each fromMatrix: posts, planks and roofs 'wood', stones and plinths 'stone', iron 'iron'-like letters 'metal', cloth
'cloth', flames and lit glass left out. Menhirs and shrines also `accents: ['moss']`. No matrix changes.
Accept: before and after sheets; no colour shifts hue, no lamp or flame changes; corners at most +40% a model.
```
```
L9 Icons everywhere · files: the src/ui files that write `MAT[x].icon` or `BASE[x].icon` into html (AFTER the interface wave)
Replace by matIcon(x) or gearIcon(base, tier). Never in a title, an aria-label, a toast, a chat line or textContent (hotbar.ts:116).
Accept: grep leaves only those; tests of each touched panel pass.
```

## 4. The art waves

Ranked by the look bench's first pass (its numbers in brackets; the list is `look-weakest.md` of 2026-12-23). What each
family gains, best first:

| Family | Gains | Ticket |
| --- | --- | --- |
| Icons (2) | every good and every piece of gear drawn, in the bags, the panels and on the ground | built; L1 L2 L5 L9 |
| Nature (1, 3, 4, 14, 18, 19, 22, 25) | woods taller than people, three shapes, all sizes, no rows; stones likewise; then the small plants, the lands' own trees, places that stand out | built; L4 L10 L8 |
| Ground (5, 20, 7, 15) | each land's litter; grass of each land; rounder borders; rubble at the foot of a cliff | L3 L11 L15 |
| Creatures (8, 9, 10, 12, 13) | shaded stuffs (built); an edge that tells them from their ground; steps and strikes for every kind; four world bosses of their own | L7 L12 L13 L14 |
| Water (6) | a colour for each climate, shallows that show the bed | L16 |
| Buildings (16, 17; the starting town only) | dark roofs get a lit ridge and an edge; the Guild Hall and the Vault are lit at night | L17 |
| Light (11) | what can be gathered is found at night | L18 |
| Characters (21) | people in their stuffs; blades with an edge, bows with a string | L6 L19 |
| Interface (23, 24) | `look2-ui.md`; the icon kit draws its slot shapes | with the interface plan |

renderer.ts, sprites.ts and world3d.ts are named by several tickets: **one ticket at a time on each**, in this order.

### Wave 3

```
L10 Each land's own trees · files: src/render/plants.ts, src/render/sprites.ts, src/render/renderer.ts (drawTree, drawDecor)
1. Wire L4's kinds into treeSprite('stump'), rockSprite(depleted), cragSprite, smallSprite('reed' | 'flower' | 'crystal') with
   a last argument v = 0, and pass variantAt(x, y) at their calls. Delete the matrices they replace.
2. plants.ts `WOODS: Partial<Record<LookName, readonly [kind: PlantKind, leaf: string, bark: string, weight: number][]>>` and
   `woodAt(look, x, y)`: used by drawDecor for 'tree' only ('pine' stays a pine). meadow: oak #4d8a34/#5a3a22 5, birch
   #7f9f42/#cfc8b8 3. woods, forest: oak #3a7a2e/#5a3a22 7, birch #6f9440/#cfc8b8 1. marsh, bog, reeds: willow #66803f/#5a4630 1.
   heath, moor: birch #8a8f4a/#c4bdb0 2, oak #5f6f3a/#54402e 1. A look not listed: oak as today. Solo: soloLook(zoneAt).
3. The bush takes its land's leaf: woods #3f7a35, meadow #4f8a3a, heath #75596a, marsh and bog #5b6b3a, saltflat #8f9470,
   dunes #8a8a4a, ash and cinder #6a5a48 (dry), tundra #6b7a5c. Table in plants.ts.
4. Ashwood (TREE_LOOK.tree_ash): leaf #c9c3a4, bark #4f463e (it was lost on grey ground).
Accept: bench nature and lands-3d: no two neighbours of a wood alike; no plant neon on a dull land; "lost" of tree_ash < 40%.
```
```
L11 Grass of each land · files: src/render/three/grass.ts, src/render/three/world3d.ts (tuftGround only), tests/grass.test.ts
Tufts are already keyed by a kind (TUFT_*, TUFT_TIPS). Add kinds, so that no colour is worked out while placing:
  TUFT_HEATH 5 #8f7a92 (heath, moor)   TUFT_BOG 6 #7c8050 (marsh, bog, reeds)   TUFT_COLD 7 #9aa88c (tundra, snow, frost)
  TUFT_STRAW 8 #c2b268 (steppe, dunes, saltflat)
and `TUFT_TALL = [1, 1, 1, 1, 1, 0.7, 1.1, 0.7, 1.35]`, a height by kind. tuftKind(t, look?) : grass and dark grass take the kind of the
look when it has one, else as today. World3d.tuftGround passes the look of the tile; tuftMask (solo) uses soloLook(zone).
Tufts gather: at valueNoise(x / 5, y / 5, 641) < 0.42 a tile keeps none, elsewhere its density is x 1.6 (tuftCount's argument).
Same mesh, same draw call, no allocation per tuft. Tests: each look's kind; over 80 x 80 tiles the total is within 8% of before.
Accept: lands-3d-day: purple heath carries dull mauve tufts, mud olive ones; clearings show; no land has more tufts than before.
```
```
L12 An edge against the ground · files: src/render/coat.ts, src/render/coats.ts
Coat gains `rim?: number`: added to the light `v` of every pixel with an open side (before rounding), and the lowest paint
is allowed there whatever the material. Set: wraith, wisp, ram on snow kinds -2.4 with mats `glow` for the body (dark blue edge
on snow); toad, leaper, newt, bog, gulper, tender +1.6 (pale edge on mud) and their `a` accent 'glow'. Nothing else.
Accept: bench creatures: lost by day under 35% for Frost Wraith, Hoarwisp, Mire Toad, Fen Leaper, Bog Lurker, Drumming Newt;
each keeps its own hue.
```
```
L13 Steps and strikes for every kind · files: src/render/strides.ts (new), src/render/sprites.ts, src/render/renderer.ts (drawMonster)
Pure functions on rows (flip-free: every creature faces right):
  step(rows, side)  the lowest 3 rows: on the half `side` (0 left, 1 right; the split is the middle of the solid columns) every
                    solid run moves 1 pixel forward and its last row is removed (a raised foot); the other half moves 1 back
  gather(rows)      the body (all but the lowest 2 rows) one pixel lower: the row above the legs is dropped
  lunge(rows)       rows of the upper 60% move forward by 0, 1 or 2 pixels (2 at the top third), the lowest 3 stay; the frame
                    is 2 wider so that nothing is cut
sprites.ts: a look with one picture, or two that differ by under 6% of their pixels, gets frames 1 = step(0), 2 = gather, and
frame 8 = lunge(frame 0) for every look without a strike of its own. Slime, wraith, wisp, moth: gather and lunge only.
renderer.ts: draw frame 8 for 0.16 s after `walk.blow`, unless posed() says otherwise.
Tests (tests/strides.test.ts): same number of legs' pixels within 4; widths equal; no row lost but those named.
Accept: spritesheet with frames 0, 1, 2, 8 of every look: feet alternate, a strike leans in; nothing torn apart.
```

### Wave 4

```
L14 Four world bosses (technical artist, not a builder) · files: src/render/bossrows.ts (new), src/render/sprites.ts
One 26 x 22 matrix each, two frames, own coats: Old Mossback, a walking hill: turf and three small trees on a shell of
stone, a low blunt head. Murkmother Vessa, a tall eel-necked matron of silt: reed crown, two long arms trailing in the mud.
Kilnheart, a brick kiln on four squat legs, its mouth the fire, cracks lit. The Pale Shepherd, a stooped cloak of snow with a
crook taller than itself, no face. LOOKS maps the four ids; `shape` in the data stays.
Accept: four silhouettes known as black shapes; lost under 35% on their own ground.
```
```
L15 The foot of a cliff · files: src/render/debris2d.ts (new), src/render/renderer.ts (chunkSteps, one line after paintLitter)
On open ground tiles whose north neighbour is a cliff or a rock wall: a band 5 pixels deep of rubble (blocks of 2 x 2 and 1 x 1 in
three tones of that wall's colour, density 0.7 at the wall to 0.1 at its end, seeded by the tile), and a 2-pixel dark line where
they meet. Never on a floor, a road or in the town. Accept: chunk time +3% at most; lands-3d H and L lose their ruled line.
```
```
L16 Water of each climate · files: src/render/three/world3d.ts (the water uniforms and the waterField call), src/render/three/water.ts
The shader already mixes shallow to deep and has a murky and a cold climate, in the field's G and B. Two steps:
1. Colours: uShallow #4f9aa0, uDeep #24566f (was #1b4678, the saturated blue), uMurkShallow #6d7a48, uMurkDeep #34432f,
   uColdShallow #9cc8d6, uColdDeep #3f6f8c.
2. The field's unused A carries a third climate, `ashen` (ash, cinder, slag; solo zone 3), blurred like the others; new uniforms
   uAshShallow #8a7a68, uAshDeep #3b3230, mixed after cold. In a chunked realm the climate comes from the tile's look:
   murky = marsh, bog, reeds; cold = snow, frost, tundra; ashen as above.
Not a new pass, not a new texture. Extend tests/water.test.ts (or the file that tests waterField): one case per climate and its fade.
Accept: water-3d: four waters told apart, the bed seen at every shore; npm run prof, scene busy, unchanged within its own noise.
```
```
L17 Roofs and great windows of the starting town · files: src/render/three/kit/looks.ts, src/render/three/kit/types/hall.ts
Read docs/ART_DIRECTION.md and docs/design/town/decisions.md first: hues stay, only their lightness moves.
1. looks.ts roofC: tannery #47392f -> #6a5140, lodge #4d3828 -> #73543a, barn #66503c -> #7d6248, downwind #655444 -> #786450.
2. hall.ts: the two window rows and the porch window pass `lit` for one window in three (`(i + (y > 1 ? 1 : 0)) % 3 === 0`), the side
   windows stay dark. A lit window adds 24 vertices of pane and 6 of halo: at most 6 lit a house.
Accept: buildings-3d night: Guild Hall and Vault glow, less than an inn; day: every dark roof shows its courses at noon.
kit.test.ts and kittown.test.ts pass (raise a vertex limit only by what the panes add).
```
```
L18 Found in the dark · files: src/render/nightglint.ts, src/render/renderer.ts (drawNodeModel)
The faint night glint creatures have, for nodes within 7 tiles of the player that can be gathered now: tint x (1 + 0.35 * night), and
one small glint every 3 s, offset by the tile. Not for decor. Accept: plants-3d-night: nodes lost under 60%; no node glows by day.
Since: reach 7 to 11 tiles, 0.35 to 0.7 by the thing's darkness (`foundMost`), foes in 3D at 0.6 of it; and the lit edge is shared out by
`VoxelOpts.edge` (ore and bodies 1, herbs 0.8, trees to fell and stones 0.5, wild trees 0.1; of a low sun's edge the square of it).
```
```
L19 Blades and bows · files: src/render/weapons.ts
sword 5 -> 7 wide with a lit edge (l), a dark fuller (d) and a real guard; axe head with a pale edge (e) and a dark back; bow: the
stave two pixels thick, tips curled, its string (s) drawn 2 pixels clear of the grip. grip, tip, rest and arc keep their meaning
(tests/weapons.test.ts). Coats: metal, wood, cord. Accept: at zoom 2 a bow is a bow from the front and from behind.
```

After each wave: the lead reviews the diff against its Accept lines, then the look bench is run once (`npm run look -- --only
<family> --out after --against before`) and its marks noted. A wave that costs more than 3% of frame time in the busy scene
is cut back before it ships.

## 5. Measured
2026-12-23, on a PC shared with other agents (so times are only good against each other, taken minutes apart), plants, coats,
litter and icons together against the commit before them (b3635bee):

| | before | after |
| --- | --- | --- |
| `prof --scene busy --cpu 4`, frame, two runs | 117, 108 ms | 101, 85 ms (no loss seen; the machine's load moved more than the change) |
| render's share of it | 78, 72 ms | 66, 59 ms |
| busy scene, draw calls | 73, 75 | 89, 88 |
| busy scene, triangles | 349,000 | 537,000 to 550,000 |
| a wood (zone 1), draw calls and triangles | 55, 309,000 | 73, 458,000 |
| painting one ground chunk, best of 12, with litter off and on | 13.5, 12.9 ms | 11.3, 12.4 ms (no cost seen) |

That cost was given back on 2026-12-24 (below).

### 5.1 The models after the art (2026-12-24), and the budget
What a voxel model costs now (`three/voxel.ts`, `three/mixed.ts`):
- **Only what the camera can see is drawn.** It looks down from the south and never turns, so an upright model has no back and
  no underside. `World3D.turned` with a yaw keeps every face and costs about twice as much: for things that really turn.
- **The shadow is a second part of the same mesh, merged by shape alone.** A change of colour cuts the seen faces, never the
  shadow's, so shading a thing pixel by pixel is paid once.
- **Contact shading near the ground no longer cuts a face per row.**
- **A model drawn 16 times or fewer shares one draw call** (it was 4), foliage in a second one. Variants and coats of a
  kind therefore cost hardly any calls.

Walking into lands never seen, processor slowed 4 times, 700 frames, one run each (live, art, now): middle 23, 29, 24 ms; the
dearest in a hundred 127, 141, 146; worst 214, 211, 237. A new land still costs a hitch, as it does live: building the models
is not what makes it (about 0.2 ms each).

A colour atlas was weighed and left out: at the edge of a face, smoothed edges would not give the same pixels.

Draw calls and triangles are exact. "live" is what was live before tonight's art, "art" the art alone, "now" with the above
(measured before the last art came in; the far zooms again after it, in the second table). RTX 5070, 1280 x 720.

| Scene | Draw calls: live, art, now | Triangles (thousands) | Card, ms, middle of 5 rounds on a shared PC |
| --- | --- | --- | --- |
| busy square | 72, 94, **38** | 301, 428, **232** | 1.9, 2.6, 2.0 |
| busy square, far zoom | 121, 159, **81** | 698, 1141, **574** | 3.3, 4.2, 3.1 |
| a wood | 59, 89, **43** | 310, 479, **280** | 1.5, 2.4, 1.7 |
| a wood, far zoom | 99, 151, **91** | 611, 1076, **543** | 2.7, 3.5, 2.6 |
| town | 60, 82, **38** | 209, 326, **188** | 2.0, 2.1, 1.7 |
| town, far zoom | 111, 149, **79** | 609, 1041, **531** | 3.0, 4.0, 2.9 |

The branch as it ships against v0.245.0, far zoom, **the whole frame with the processor slowed 4 times**, no other browser running:

| Scene | Draw calls | Triangles (thousands) | Run 1, in turn, ms | Run 3, shuffled, ms |
| --- | --- | --- | --- | --- |
| busy square | 124 > 81 | 698 > 571 | 36.7, 40.4 > 37.4, 37.2 | 26.7, 28.9 > 28.8, 26.3 |
| a wood | 101 > 95 | 612 > 529 | 28.1, 25.6 > 29.9, 30.0 | 23.6, 23.7 > 24.8, 24.3 |
| town | 113 > 81 | 609 > 528 | 21.5, 21.6 > 21.1, 22.8 | not run |

Two pages of each build; each number is the middle of 15 rounds (run 1) or 24 (run 3). A second run of the wood, 9 rounds in a fixed
order, gave 27.3 > 25.4. So the wood came out 11% over, 7% under and 4% over: level with live as far as this PC can tell, for
in run 3 one live page differed from the other by up to 11%. In the wood the card took 6 to 10% longer (slowed run: 7.8 > 8.7 ms).

**Two traps in the frame's bookkeeping**, found on the way: what a thing of the land looks like is worked out once and kept
(`Renderer.decorItem`), never each frame; and hundreds of instances go straight into the buffers (`MixedBatch.add`,
`World3D.instance`), not through three.js's checked setters. Compare times only in shuffled order, with live against itself as a
control (`x4` rounds of one build differ by 10 to 20%).

Thinning tried in the wood, far zoom, for a day it is needed (10 pairs each, the control itself read 5% under, so only the first three
say anything): no flowers, reeds and bushes, 17% less frame time; no wind on what grows, 14%; no grass tufts, 11%; one shape a
kind, nothing on the processor.

With the picture drawn by the processor (SwiftShader, a stand-in for a very weak card; live, art, now, before the last art): busy square 345, 354, 334 ms; a wood
from afar 408, 481, 428 ms. That last one is still 5% over live. Triangles are no longer why: leaving out every model saves
125 ms of it, and halving their triangles saved 53. It is probably the pixels that the fuller crowns cover.

**What to watch from here is pixels covered, not triangles**: large models that overlap each other, see-through sheets, and
things that receive shadows.

**Same pixels, nearly.** Between "art" and "now" 16 to 550 of 921,600 pixels differ, up to about 60 steps of 255, mostly under 30, in specks of 20 pixels at most.
Three causes were found: a longer face bends in the wind as one straight piece (in still
air the count falls by a third to a half in woods and wilds); where two models lie at exactly the same depth, rounding decides which shows; and the edge of a shadow moves by a texel.

**Budget for later art**, at the far zoom (1.25) with the busy square: at most **100 draw calls and 700,000 triangles**; at
the usual zoom 60 calls and 300,000. One model, by `spritesheet.ts`: creatures up to 750 triangles, trees up to 900 (the most there are
today: a husk 742, a willow 858).
