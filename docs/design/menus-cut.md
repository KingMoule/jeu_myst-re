# The Cut: the voice of every menu (chosen 2026-12-25)

The owner's order: the menus looked generic; one distinct artistic voice for all of them, computers only. Three directions were built on real windows and
judged by four critics; this one won because nobody could take it for another game, and a crop of any window is enough to know it. This page is the law
for every window; `tests/cutlaws.test.ts` holds what a machine can hold. Scenes of every window: `scripts/lib/uiscenes.mjs`; cost to open: `scripts/menucost.mjs`.

**The idea.** Every menu is a relief print pulled by the realm's own printers: one black, one or two flat inks, and the slip between them. At rest a
colour sits out of register with its black; what you point at snaps into it.

## Laws (after the critics)
1. **Ink takes a third of a window at most**: head, silhouette, chosen row. Lists and text lie on soot or chalk. Nothing is a full field of bright colour
   but the bag, whose grid is black. At night no window is the brightest thing on the screen.
2. **Spikes only where the thing itself is spiky** (fire, sack's neck, bark). Every other edge is a calm, slightly crooked knife line. The gouges of a plain
   edge follow the brindle of Brindlehollow's walls (broad slanted strokes in groups), never random nicks, never loose ticks beside an edge.
   Fire is brick and ember orange with yellow, in few broad tongues; never red, black and white alone.
3. **The big figure is the one you came for**: how many can be made, the current price, the free slots, the level being trained. One per window, or one per
   row at the right. Set in Cut Block. Everything else is quiet.
4. **One row speaks.** Buttons of a row (1 / 5 / All) print only on the row pointed at or focused, always at the same place; the others show their
   figure. A row that cannot be done says why there, in words ("Need 1 Iron Rose"), and keeps a clear mark when chosen. Every row has one height.
5. **Progress is the thick mark**: one long cut that fills towards the next level, "39.1K / 46.6K to 45" beside it. The level out of 120 is at most a thin line.
6. **Rarity by visible area**: common none, uncommon a corner, rare half the cell, epic the whole cell, legendary and above the whole cell and a chalk cut
   edge that nothing else has. The nicks stay, for who does not see the colour. At 320 px wide the best thing is found first.
7. **One number a cell**: the count on a small soot plate at the lower right. Item level or tier top left on gear only, smaller and quieter.
8. **Nothing covers what keeps you alive.** Health, the action bar and the goal's words draw above every sheet and stay whole; a window starts below
   the hero slab; a silhouette is clamped to the safe area (hero slab, menu column, action bar) at 1280x720 and at 125 %. A window covers a piece of the
   HUD whole or not at all, never through a line of text.
9. **Tooltip**: about 280 px wide, beside the window, never over the hero at the middle. The change in power stands large in its head, with an arrow; the
   comparison has its own band; affixes have their own mark and ink.
10. **What can be pressed looks it**: the same X on a black block (28 px or more) at the top right of every window; a thin cut under each filter; a slab for
    a button. What cannot be pressed is no slab.
11. **The made thing pays**: the plate takes the ink of its rarity for 150 to 200 ms, the name stays under it until the next one. Epic and above fill the plate.
    Nothing ever waits for a movement. All of it stops with reduced motion.
12. **Reading**: long text on chalk, 14 px Cut Line, 1.45 of line, at most 75 letters a line, no Cut Block below the title. Tables: 26 to 28 px rows, heads
    that stay, figures aligned. 4.5:1 everywhere. No text under 13 px.
13. **A drawn silhouette is for the windows opened every day** (bags, skills, character, map, questbook, Marchbook, stations, market, vault, realm). The rest gets
    the plain crooked sheet, a block title and one ink. That keeps the loud shapes special.
14. Kept out: B's textures and pixel letters, C's painted band. No gradient, glow, blur, rounded corner, thin gold line or serif.

Letters: *Cut Block* and *Cut Line* go through `scripts/font.ts` (`src/ui/font/`), so that they have accents and a true bold; nothing is made in the page.

## To make or redo a window
1. *With nothing to do*: every window already has the crooked sheet, the block title, one ink, the close block, rows, filters,
   fields and tooltips (`kit/kit.css`, tokens in its head). Give it `--print` (its ink) and `--print2` in its own panel css.
2. *A drawn silhouette* (everyday windows only): `cut/sheets/<window>.ts`, 20 to 40 lines on `knife.ts` (black under, ink,
   black over; `brindle` is the one mark a plain edge carries), listed in `cut/sheets.ts`; its `vars(w, h)` hands the css the
   measures it must follow (`--fire`, `--anvil`, `--list`, `--title`). What it needs else goes in `panels/<window>.css`.
3. *Room*: a station takes `--w` (its width) and `--over` (how far the drawing stands out over the top); `--safe-t`, `--safe-b` and
   `--hud-b` are where the HUD ends, `cut/safe.ts` writes the last one. A cut window is never clipped: put a `.cut-scroll` in it.
4. *Pieces*: `headHtml` with `way` (level trained, thick mark, figures), `.k-fig` (the big figure), `.k-aside` (a row's quiet
   words), `tipHtml` with `big` (a gear's power step), `placeBeside` puts the slip beside the window on its own.
5. *Rules learnt*: what cannot be pressed is not printed as a slab, never faded; a coloured name is a slip under black letters;
   a dense list is quiet Cut Line, its chosen row runs into the plate beside it; ink under small words is darkened.
6. *Check* 1280x720, 1920x1080, scale 125 %, day and night, and every text's contrast (4.5:1, 13 px; counts on cells: by eye).
7. *Speed*: no `:has()` on what changes often, `content-visibility` on long lists, only `transform` and `opacity` move in the player's frame.
8. *More below*: `kit/more.ts` stops a scrolling sheet on a whole row, never on a heading alone, and puts the "More" tab on its foot; nothing to do but use the kit's sheets.
   What stands side by side (a box beside a table) stops each on its own row, by a step in the cut.
9. *Rows out of reach* still take the keyboard (`Row.stop`): one stop for Tab, the arrows walk them all, Enter does nothing there and the reason is read out.

## What it is bad at
Loud when three windows are open: the ink stays under a third of each. Coloured words are lost on ink: meaning goes to weight, place or a mark.
Silhouettes take 20 to 60 px around a window. So one sheet stands in the middle at a time (character, skills, realm, questbook): opening one closes the other,
and a station, or the bags beside a person's card, wait hidden until it goes. No window covers another's title at 1280x720.

## Open after the first release
- At 125 %: the profile's gear and the vault's three buttons are under the fold.
- The solo map: the goal's slip can cover part of a land's name. A long word in a narrow row ends in "…".
- The yard: the season's work, unfolded, pushes the crafts a screen down at 1280x720.
- Never proven by a still: movement (the sack opens, a row snaps, the made piece lands), and a long evening of play.
- The ARPG critic, after the second look: at 125 % the gear market shows only three listings at 1280x720.
- At 125 %, ten long recipes scroll their plate in the forge.
