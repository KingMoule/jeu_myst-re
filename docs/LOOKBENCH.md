# The look bench

How graphics work is judged here: the same pictures of everything the game draws, before and after a change; numbers
where a machine can tell; a judge's marks for the rest. Dev only, never in the players' build.

## Use
1. Before you touch anything: `npm run look -- --out before` (everything, about a minute and a half) or one family,
   `--only creatures` (under a minute). Families: creatures, characters, nature, buildings, lands, scenes, hours,
   motion, icons, panels, map.
2. Make the change.
3. `npm run look -- --out after --against before` (the same `--only`). **Read `shots/look/after/changed-*.png` first**: only
   what changed, before on the left, after on the right, with the measures that moved. Then the whole sheets around it.
   A thing on that list that you did not mean to change is a defect.
4. Judge (the grid below) and keep the marks: `npm run look -- --out after --score 3,2,3,3,2,3 --note "what changed"` adds a
   line to `docs/look/history.md`. Marks go up only for something you can point at on a sheet.

`--view 3d` or `2d` runs one view; `--out` and `--against` also take a folder (another worktree's `shots/look/baseline`). It uses port 5230: one run at a time on a PC, behind `bash scripts/slot.sh --browser-alone`. Add a subject in
`scripts/lib/look/families.ts`; a new creature, icon, adventurer class or plot of the town is picked up by itself. After a
change of the realm's ground: `npx --no-install vite-node scripts/lib/look/findspots.ts` (where each land is looked at), then a new baseline.

## Why two runs can be compared
The page's clock and dice are pinned, the game's loop is held, and the bench draws each frame itself with the camera, hour,
wind and season set by hand. Two runs of one build change nothing: every cell on a
`changed-*` sheet is the change's own work. Figures stand on their own land's real ground, without names, bars, vignette or lantern.

## The hours
`--only hours` is the family for light: nine hours from night to the last light (`HOURS`, stage.ts), and at each the things a
player looks for (beasts, people, two drops, two nodes) on the ground of a green, a fen, an ash and a snow land, then dawn
and dusk through the seasons and the lands as wholes. The run prints an "Hour by hour" table: the middle `edge` and the share
of outline `lost`, by view, hour and land, `before > after` with `--against`. An hour that lost where another gained is
there at once: a change of light is judged on all of it, never on the hour one had in mind.

## What is measured, and how far to trust it
On the sheets: `e` and `l` under each figure. All of it, by cell, in `look.json`. Colour differences are in OKLab x 100.

| Measure | What it says | Trust |
| --- | --- | --- |
| `edge` (e) | the middle difference between a figure and the ground, across its outline | under 9 it is hard to see, over 15 it is plain |
| `lost` (l) | share of the outline with a difference under 9; `night...` the same at night | agrees with the eye; over 40% is a defect. A small figure moves by 15 points with the ground under it |
| same outline, twins | two silhouettes that cover each other by 90%; twins share their colours too | good on creatures, plants and icons |
| `flat` | share of the 12 px blocks with nothing in them | good on water, bare ground and roofs, noise under a tile; a boss escapes it, its pixels being nearly blocks |
| picture hardly changes as it walks | the walk's frames against each other | true of the drawing; the kind may still hop or float |
| bigger pixels | a creature drawn larger than the ground's pixels | plain to the eye from 1.5 times up |
| colours of its own | share of a figure in colours no other of its family wears | a hint only: a thing may be meant to stand out |
| `wound`, `thrown` (motion) | share of the outline that moved from rest to drawn back, and from there to the blow landed | under 20% the strike looks like standing. each moment is staged on the same spot, so a body that does not move reads 0 (checked in both views) |
| `bright` (light) | a scene's mean lightness, and hours darker than the night | agrees with the eye |
| `warm`, `hues` (hours) | a picture's mean from blue (below 0) to yellow, and how far its colours stand from their own mean | `hues` falls under a veil of one colour; compare one land with itself, not two lands |
| ms, calls, triangles | the middle of 20 frames, the card waited for, alone on the PC | calls and triangles exact; compare ms only between runs on one PC |

Dropped, for disagreeing with the eye: twins among buildings (a green roof and a brown one were "the same"). The machine does
not see taste, charm, animation in motion or a picture that says the wrong thing: that is what the marks are for.

## The marks
Fill them while the sheets are open, for the family you worked on or for the whole game; half marks are not used. 0 is
broken, 1 is worse than 2, 3 is decent and forgettable, 5 is something one would show a friend.

| | A 2 looks like | A 4 looks like |
| --- | --- | --- |
| Readability | one has to look for the figure; `lost` over 40% on several; kinds are told by their name tag | every figure is found at once, by day and by night; danger, a harvest and a friend are told apart at a glance |
| Silhouette | a dome or a box; two kinds share an outline; a recolour passes for a new thing | each is known from its black shape alone, and leans or reaches in its own way |
| Light | even everywhere, or murk with no source; dusk and night hide the ground | one light with a direction; warm pools against cool shade; the hour is told without a clock |
| Detail | large faces of one colour, or noise spread evenly; seams and straight borders | large, middle and small shapes; the detail sits where one looks, the rest stays calm |
| Motion | slides, or swaps two frames; a strike looks like standing | weight and a wind-up, a blow that lands, cloth, leaves and water that follow |
| Coherence | pixel sizes, palettes or outlines mixed; letters of the system font beside drawn art; 3D and 2D tell two stories | everything could stand in one picture; both views and the phone show the same world |

Blows are on the `motion` sheets, moment by moment (rows: what a person holds, then creatures). For every other
movement watch the thing in the game (`npm run dev`) or stage it with `npm run shot -- --eval`.
