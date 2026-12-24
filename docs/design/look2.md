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
| shape, brewed and cooked | `bottle` (heals) `flask` (tonics) `jar` `bowl` `plate` `meat` `pie` `cake` |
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
| Coats | `src/render/coat.ts`, `coats.ts` | "c is fur, a is bone" | hand shading of each new creature, frame by frame; land and rank versions for a word | about a third more triangles on a creature |
| Litter | `src/render/litter.ts` | a stamp of 10 x 6 and a weight | drawing each land's ground by hand | chunk painting only (cached) |

Left out on purpose. **Building trims**: the town kit (`three/kit`) is that engine already; it needs art, not a second
engine. **Motion**: `bodylang.ts` poses every body and `world3d.ts` has leaves, smoke, fireflies and rising fish.
**A 3D prop builder**: every sprite is a voxel model already; plants and coats feed it.

**Tools, no browser needed** (each writes a PNG to Read, in a second or two):
`scripts/iconsheet.ts` (icons), `scripts/spritesheet.ts beasts|nature` (creatures, trees, stones, with each model's cost
in corners; 3 corners are a triangle), `scripts/kitpreview.ts` (town houses).

### 2.1 Plants
`grow(kind, v)` gives a sprite's rows; `plantPalette(leaf, bark)` its paints; `variantAt(x, y)` which of the 3 variants
stands on a tile. A crown is a list of `Ball`s `[x, y, rx, ry]`, the ones behind first. Worked example: `CROWNS.oak` with
`leafy`. Callers go through `treeSprite(kind, leaf, trunk, v)`, `rockSprite(rock, ore, depleted, v)`,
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
Check: npx vite-node scripts/spritesheet.ts nature reports/nature.png. No model above 1500 corners. Test: tests/plants.test.ts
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
