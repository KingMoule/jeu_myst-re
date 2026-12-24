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
