# The first lands: the ground round Brindlehollow, the welcome, ten quests (world-builder, 2026-12-22)

**Ruled after the critics (2026-12-22)**: what is written here is what is built. First: the fights (§2b), then the places, the people, four quests. Wave 0 is on `feat/z-lands`. **Measured** with a script on the live seed (1122), the server realm's generated ground with the drawn town in it: every tile, node, haunt and place within 176 tiles of the well. Offsets are tiles from the hub's middle (x east, y south), as in `layout.md`. Walking is 4.4 tiles/s; work times are estimates.
**Owner**: the ground near the start full of content for new players; a better welcome, with people; quests that tie skills, people and lands. **Pillars** 1, 3, 5, 6. **Loops** L1, L2, L4, L6, L7, L8, L9, L13, L15.
**Fixed**: the town, its plan and its eight seats; every other town (on hold); the goals as `feat/y-first` words them (they name the residents); the five mysteries stay unanswered; no answer of `quests2.md` is given away.

## 1. What is there today
### The shape of it
| Fact, measured | What a new character feels |
|---|---|
| **No creature within 70 tiles of the well**, on any side. From each gate to the first one: Bridge 18 tiles, Kindling 28, Levels 27, Fell 30, Croft 35 | a belt of pines and nothing else, 4 to 8 seconds, five times over |
| Beyond 70: **a carpet**. 519 slime haunts, 362 boar, 220 kite within 165 tiles, levels 1 to 4 | plenty, and the same three wherever you go. Distance means nothing |
| One wedge breaks it, ESE, round the Hollow Stair: wolves, bandits, snagroots at 12 to 17, from (97,53), 110 tiles out | level 4 ground touches level 14 ground with no warning |
| **Levels 5 to 12 hardly exist**: three haunts within 130 tiles, 25 of 967 within 150 (level 5 and 6 on the north-east rim, 7 of rams at 12 in the wedge). The next ground for them: 151 and more (NE, 5 to 8), 171 (SW, 9 to 12) | from Combat 5 the ground near town has no fight at your size |
| Five named places in all: cairn (75,-16), Lookout (91,57), Stump (83,-87), Bee Tree (-105,63), the Stair (131,47); a stone ring at (85,-12). Rootgrubber is **300** tiles off, NE | East has nearly everything. **North, west and south have no place at all** |
| **Two waters with nobody in them**: a lake 40 tiles wide at (100,-45), 87 tiles from the well, with one shoal on its far side, (127,-61); a great water along the whole south from y = 125 | the best sights near town are blank |
| 4 shoals within 110 tiles, all on the stream at (-36,60) | every new fisher stands in one spot |
| 592 pines, 120 copper veins, 272 dawnpetals, 71 crags within 110 tiles | raw goods are not the problem: **reasons** are |
| Trapping: 70 warrens drawn, closed on the realm. First oak 164 tiles, iron 159, mirewort 165, trout 235 | tier 2 is always elsewhere |

### Minute by minute, by the goal bar (seconds of walking from the numbers above)
| Minute | Goal | Where they go | What they meet | Empty |
|---|---|---|---|---|
| 0-1 | First Timber | well, Croft Gate, the pine at (-4,33): 8 s | pines, copper, a crag, the croft | nobody outside the wall says a word |
| 1-3 | Pest Control | the first slime at (-1,71): 9 s more | nothing between y 48 and 70 | **5 s of pines. Slimes hit back once struck, for next to nothing: the first fight teaches to click, not to move** |
| 3-5 | Trading Post, A Little Coin | back 90 tiles, 20 s | Sabeth, by day | |
| 5-9 | Gone Fishing | Levels Gate, the stream at (-36,60): 16 s | four shoals in a wood | nobody, no sign, no bank |
| 9-20 | Hot Meal, planks, herbs, brew | in town; petals round every gate | Ressa, Dorcas | good |
| 20-40 | Lookout, the sack, seeds, copper to Mining 5 | (91,57), (83,-87): 25 s each way | the first real walk, past level 14 bandits | **from the Lookout nothing near is worth naming** |
| 40-60 | gear, the old boar (300 tiles, 70 s), pinions | NE | kites: **the first telegraph, met at full price** | 70 s of the same three creatures |

### Direction by direction, from the gate outward
| Gate | 0-20 tiles | 20-60 | 60-110 | Verdict |
|---|---|---|---|---|
| Bridge (E) | copper, crags, a road | slimes, then the ring and the cairn | the lake, unseen from Axle Street's road; the wedge | the only side with a story |
| Kindling (NW) | a road that ends at a signpost, (-56,-38) | carpet, camps at 3 and 4 | forest | a dead end, 68 tiles out |
| Levels (SW) | the road, the stream south of it | carpet | Bee Tree, a swamp in the west | a road through, no stop on it |
| Fell (N) | a path that fades | carpet, four camps in a row at y -90 | forest to y -170 | **nothing at all** |
| Croft (S) | pines, the croft | 35 empty tiles | carpet, then the great water | **nothing, and the best view in the Vale** |

**So**: first the fights: six grounds, a creature and a level each, so that distance means something again. Then twelve small places, most of them in the empty belt and on the empty sides; each teaches one thing the first hour now teaches badly or never. No new carpet.

## 2. Twelve places
Rules for all: one click, one thing (`use`), once a `realmDay` where it says *daily*. Per player, nothing to queue for. In bags, not on the ground. The first click takes nothing (§2c). A place never needs a closed system. Names, hovers and words below are the text.

| # | Id, name | Gate, spot, from the well | Do | Learn | Come back for | Ties |
|---|---|---|---|---|---|---|
| 1 | `fl_gauge` **The Back-Load Gauge** | Kindling (-54,-32), 63, by the road | leave a load of 10 Pine Log, or 20: *Light Load*, +8% walking for 15 or 30 minutes | what a boon is; goods have uses beyond the shop | daily; before any long walk | Logging; Hessa; "what you could carry on your back paid no toll" (voice.md §2) |
| 2 | `fl_weir` **The Withy Weir** | Levels (-36,58), 68, on the stream | set 1 Fieldstone in its gap; from the next Dawn on, lift 4 Raw Minnow; the gap stands open again | the realm works while you are away; the day has parts | daily lift | Fishing, Stonewright, Cooking; Marten |
| 3 | `fl_sack` **The Swinging Sack** | Bridge (63,-19), 66 | stand in the chalk; a ring shows, step out of it, step back. Clean swings in a row count | **the telegraph**, for free: a hit costs nothing but the count | 3 in a row: *Light Feet*, evasion +4 for 10 minutes, daily. The realm's best run is chalked on the post, with its name | Combat; kites, Rootgrubber, every later beast; Dunstan |
| 4 | `fl_bowl` **The Button Bowl** | Fell (4,-60), 60, the only thing north | wash the silt: one lost thing | slimes swallow what people drop, and come here to be rid of it | daily, one of the table below | slimes; Odile's curios; quest 8 |
| 5 | `fl_knock` **The Knocking Stone** | Bridge (56,-45), 72, among crags | knock: it names and pins the fullest vein and crag within 40 tiles, true at that moment | nodes hold charges, and fill again | any time you mine; no limit | Mining, Stonewright; Hilde |
| 6 | `fl_rub` **The Boar Rub** | Kindling (-74,-6), 74, the only thing west | **v1: read the tusk marks: it pins the wallow, no more.** v2: or leave 1 Hearthroot Mash: a boar of **your** level, 4 to 9, comes to it | where the old boar sleeps; later, that creatures come if you know what they want | v2: daily boar, 3 Rough Hide for sure | Cultivation to Cooking to Combat to Leather; the highest mark is Rootgrubber's; his wallow is 40 tiles on, (-112,4) |
| 7 | `fl_rows` **The Runaway Rows** | Croft (6,60), 60, between the wall and the first slime | pull 2 Hearthroot; put 1 seed back and tomorrow there is 1 more, 5 at most. Take without giving and it falls back to 2 | a crop pays whoever replants | daily, and it grows | Cultivation; Nan's row "that walked"; Ressa's stew |
| 8 | `fl_plank` **The Long Plank** | Bridge (82,-45), 93, the lake's west bank, 3 tiles off the Fellstair road | sit at its end; or drop 1 Grilled Minnow: something takes it, never seen | the lake has shoals: four new ones | daily; the 7th gift leaves **Grandsire's Lure** (the curio, once), later 7ths a Raw Trout | Fishing; Marten; the ledger of curios |
| 9 | `fl_thorn` **The Lost-and-Found Thorn** | Levels (-66,29), 72, by the Levels road | six pegs, each with a real good: hang one of equal or higher base value, take one | what adventurers carry; what a thing is worth | the pegs are the realm's, shared: they change as players and passers-by swap | trade; Sabeth |
| 10 | `fl_hut` **The Toll-Keeper's Hut** | Bridge (124,34), 129, by the trail | pay 1 gold: your mark goes under OUT. Bring down 5 of what hunts there, come back unhurt by death: your mark goes under BACK | **the edge of hard ground**, said aloud, with its level | daily bet: 2 Mending Tonic. The board counts everyone's OUT and BACK | Combat 10+; mystery 5's own arithmetic, unexplained; the wardens |
| 11 | `fl_shingle` **The Far Shingle** | Croft (28,132), 135, where the ground stops | look out; comb the tide line | the realm is bigger than its land | daily find; at Dusk, lights over the water | Kit, who has never seen water; Fishing: two new shoals |
| 12 | `fl_bed` **The Shy Bed** | Fell (20,-109), 111 | at Dawn, stand still 5 seconds on its flat stone: 3 Dawnpetal, one twin-headed now and then | the hours matter; flowers shut when you run | each day's first Dawn you can make | Herbalism; Dorcas |

**Extra ground**: 4 `fish_minnow` shoals, on water beside a reached bank: (84,-43), (90,-47), (78,-38), (79,-32) on the lake. None in the south (the shingle brings its own, v2). They also give the kiln's clay cuts (`skills-next.md`) four more sites within 102 tiles.

### 2b. The first fights (built in wave 0: `data/firstlands.ts` FIRST_HAUNTS, `realm/firsthaunts.ts`)
In a circle, every common or nest haunt **keeps its tile** and takes the row's kind. Its level climbs from the first number on the town's side to the last on the far side. Of a kind that attacks on sight, 1 haunt in 3 stays (a hash of its idx). After `placeContent`, before `clearVerges`; no stream, nothing else moves.
| Kind | From the well | r | Levels | Fights as | On sight |
|---|---|---|---|---|---|
| Moss Slime | (0,82), outside Croft Gate | 22 | 1-2 | pairs | no |
| Thornback Boar | (-80,-6), round the Rub | 20 | 3-4 | pairs | no |
| Bramblekite | (95,-12), past the Sack and the cairn | 22 | 3-5 | pairs, **the first ring** | no |
| Stonebrow Ram | (125,-95) | 26 | 5-7 | alone, a charge | yes |
| Mossweaver | (-80,-78) | 18 | 6-8 | pairs, webs | yes |
| Grey Wolf | (48,-130) | 22 | 7-9 | pairs | yes |
| Snagroot | the south past 120 tiles: (-56,142) r 22, (-10,142) r 22, (33,141) r 20 | | 8-12 | pairs, roots | no |
- **One truth**: `RealmPlan.wildAt(x, y)` gives a tile's level and shown band. The haunts, `dangerAt`, `bandAt`, the HUD, the minimap's hatching, the realm map (a chip a circle, zoomed in) and a district's signpost all read it. Only the hub's own land is touched: on another seed a circle that reaches a neighbour's land leaves it alone.
- **The Hollow Stair by depth**: in its pocket, level = 17 - 12 x min(1, distance to its middle / 32), rounded: 5 at the rim, 17 at the mouth; shown with a level each side. Kinds stay; the land's own ram stops at 12, its band's top. Its camps stand 2 over their ground, 17 at most; the named elite stays.
- **Old Rootgrubber's wallow** is at a fixed (-112,4), or the nearest open ground (24 tiles at most). His first-kill piece is a **weapon of the kind the player fights with**, never plain.
- **To watch (ticket K)**: starting gear, no food, never stepping aside, 6 fights each: Combat 1 beats the slime 6 of 6 and the boar 1 of 6; Combat 3 the boar 5 of 6, the kite 3 of 6; Combat 5 the kite 5 of 6, but falls in 6 of 6 to wolves, weavers and snagroots. Gear and the ring's lesson must carry them.

### 2c. Without a mouse
- Within 4 tiles the nearest first land shows its name and its line, on every device (`landNear`, `landPlate`).
- A place that takes goods or gold, or has two acts (gauge, weir, rows; later plank, thorn, hut), opens a small card (`landCard`): a button an act, its cost and its gain said, and why not when it cannot be pressed. The button sends the op `landAct`. **Nothing is taken by the first tap.** The others (sack, bowl, knock, rub) are free and do their one act at the click.

### 2d. The first walks (built: `data/firstwalks.ts`, `game/firstwalks.ts`, `realm/firstwalks.ts`, world.ts step 31)
The first goals send a Combat 1-2 character to the Lookout, the cairn and the sack. Measured with `scripts/firstroads.ts` (20 walks a place; *careful* fights only what attacks them, *curious* also tries a blade for a minute on the nearest beast, *careless* strikes everything and leaves the road).
| Lived, of 20 | Realm before: careful / curious / careless | Realm after | Solo before | Solo after |
|---|---|---|---|---|
| Old Lookout | 20 / 7 / 0 | 20 / 20 / 2 | 20 / 20 / 0 | 20 / 20 / 2 |
| Wayfarer's Cairn | 19 (3 got there) / 2 / 0 | 20 / 20 / 4 | 20 / 20 / 0 | 20 / 20 / 5 |
| Poacher's Sack | 20 / 9 / 7 | 20 / 20 / 14 | 20 (12 got there) / 15 / 0 | 20 / 20 / 3 |
Who did it, on the realm: Hedge Bandits of the Hollow Stair's rim seven tiles from the Lookout, two Briar Hideouts 11 and 12 tiles from a foot, one five tiles off the only gap home, and named beasts, which hunt whatever their kind does and stay for days. The trees, the vein, the water and the slimes were never a danger.
- **Room**: a camp keeps 18 tiles from a foot and 11 from the ways between them (realm); what hunts keeps 13 and 9 (solo: 12 from a foot; its one near camp stays). What is too near goes a little farther off with its number, kind and size: a camp to the nearest ground that takes it, no nearer the town if it can; a rim hunter deeper into the Stair's ground, at that ground's level; a solo hunter changes places with the nearest boar or kite off the walks, so no spot appears or goes and the road's campsites stay. **Nothing is removed.**
- **At the foot**: young beasts of level 3 at most (solo 4) within 10 tiles; on the realm a boar within 8 (it bolts, and is chased into trouble) gives its place to a slime.
- **No named beast** rises within 18 tiles of a foot or 11 of a way (`calmAt`). The roll is still made, so nobody else's luck changes.
- **Red rags** on stakes stand between a foot and the nearest dens, three a foot at most; within 5 tiles one says what lives past it and its levels.
- **The goal `steel`, "Breaking It In"**, comes between the forge and the Lookout: wear the sword, 12 fights in all, eat with Q. Its arrow means the slimes by the pines. It leaves Combat 2.

### Where each one goes on any seed
Data: `FIRST_LANDS` rows in a new `src/data/firstlands.ts`; ids are content ids. The step (`stampFirstLands`) runs **last in a chunk's content, after `stampCroft`, without a stream**: nothing else moves.
1. Start at `at` (the offset above). It suits when: walkable, reached from a road, off every road and pocket (the hut alone stands in one), 2 tiles free all round (1 for the bank places), 4 tiles or more from a chunk line, 3.5 from a haunt (6 if it is level 10 or more), 8 from a camp, 1 from a node; and its own `by`: `road` within 6 (1, 9, 10), `water` within 4 (2, 8, 11), none for the rest.
2. If not: the nearest tile that does, by rings, 14 tiles at most, in the same chunk. Water places on a seed with no bank there: **not placed**, and what asks for them is not offered (`siteOpen` answers no).
3. All twelve spots above pass rule 1 on 1122 (checked by script).

### Rows (the numbers a clerk types)
| Place | Gives and takes | Words: hover / spent |
|---|---|---|
| gauge | `log_pine` 10 or 20 to nothing; `boon_lightload` moveSpeed 8, 900 s or 1800 s (wave 0 lets a boon carry moveSpeed and evasion) | "Two posts and a notch. Click to leave a load" / "Your back is light already" |
| weir | `st_fieldstone` 1 in; `fish_minnow` 4 out, once a realm day; ready at the next Dawn on the wall clock. A quest that asks may set a second stone, and lift twice in a day | "A gap, and the fish know it. Click to close it" / "Shut. Something is already bumping about in there" |
| sack | a swing every 5 s, ring 1.6 tiles, shown 1.3 s; from the 4th clean one 1.0 s, from the 8th 0.8 s. `boon_lightfeet` evasion 4, 600 s | "Flour, rope, bad intentions. Click to step up" |
| bowl | hash of player and day, no rng: 40% 1-3 `ore_copper`, 25% 6 gold, 20% `seed_hearthroot` 2, 10% `kite_pinion` 1, 5% `cur_coin` | "Slime-smooth, and full of silt. Click to wash it" / "Clean, for now" |
| knock | node charges of the awake chunk: true or silent ("It gives you back a dull sound. Nothing full near here.") | "Rap it, and listen" |
| rub | v1: nothing. v2: `bait_rootmash` 1 in; kind `boar`, level = Combat between 4 and 9, comes from 8 tiles off, sleeps again if you leave (as Rootgrubber); drops as a boar's, plus `hide` to make 3 | "Rubbed smooth to the height of a boar. Click to read it" |
| rows | `crop_hearthroot` 2 to 5; takes `seed_hearthroot` 1 | "Hearthroot, and nobody's field. Click to pull some" / "Leave it to grow" |
| plank | `food_minnow` 1 in; 7th: `cur_lure` once, then `fish_trout` 1 | "Click to sit a while" |
| thorn | tier 1 and 2 materials, base value 3 to 20, one a peg; starts with 2 `log_pine`, `hide`, `ore_copper`, `st_fieldstone`, `herb_dawnpetal`; one swap a player a day | "Six pegs, six things somebody lost. Click to look" |
| hut | 1 gold in (`goldOut.toll`); `pot_heal_1` 2 out | "OUT {n}. BACK {m}. Click to read the board" |
| shingle | hash: 45% `log_pine` 2, 25% `st_fieldstone` 2, 15% `fish_minnow` 2, 12% 8 gold, 3% `cur_holestone` | "The ground gives up here. Click to look out" |
| bed | `herb_dawnpetal` 3; 4% `cur_twinbloom` instead of one | "Shut tight. Come at first light, and come softly" |

**Purse**: everything done in one day is about 85 g of goods out at base value for 47 g in and an hour's walk; nobody will do all twelve. Level 20's tally alone pays 80. Track as `matOut.firstlands`, `goldOut.toll`.
**The thorn cannot be milked**: base value never falls (so adventurers hang nothing worth over 12, `THORN.folkMost`), one swap a day, no gear, no curio, no gift, no keepsake (built so: ordinary goods a quest also asks for may hang, the starters among them).

### What is drawn
| From pieces that exist | New sprite (becomes a voxel model by `drawSprite`; both views) |
|---|---|
| gauge: `woodpileSprite` between two `postSprite`; bowl: `basinSprite` and `reed` decor; knock: `menhirSprite(1)` on a `crag` glade; rows: field.ts's hearthroot rows and a `stakeSignSprite`; bed: a low `pillarSprite` in dawnpetal nodes; Marten's fire: `campfireSprite`, the sitting pose | **v1**: `weirRows` (open, shut, full), `sackRows` (frame, 3 swings), `rubRows` (the Bee Tree's oak without its split, a pale band). **v2**: `plankRows` (6 x 1), `thornRows` (0 to 6 things on it), `hutRows` (roofless, 3 x 2, a board), `shingleRows` (driftwood and a post) |

The sack's ring goes through `Renderer.onGround` like every telegraph: it must be the **same** ring as the kites'. The shingle's lights at Dusk are five small points on the horizon side, drawn with the fireflies' overlay, not geometry. Map marks: a place shows once seen (7 tiles) or from the Lookout, **as today**: its climb then names seven new corners, not three.

## 3. The welcome: three people outside the walls
Not residents: **waysiders**. They have no counter, no seat in the plan, no station, no mark; they never walk through a gate. Same drawing, same card, same manners as the residents (`voice.md` §3-4 hold: whole sentences, a name with a space, 95 characters at most, nobody boasts of an act that did not happen).

| Person | Where, when | **Shown by doing** (anyone can watch) | Their card: question, rows from real state | Meets the goal |
|---|---|---|---|---|
| **Hessa Loy**, 38, firewood cutter. Rust kirtle, sleeves tied back, hatchet, a frame of logs on her back | outside Croft Gate, between the pines at (-2,39) and (0,41), 6 tiles from the pine the first goal points at; **every hour, a lantern at Night** | sets her feet, three strokes, a log on the frame, the next tree. Beside a player who chops she keeps her own time | *Which one?* The fullest pine near you, **Show me**. Then what your logs are worth: as they are, as planks, as a load on the gauge | **First Timber**; Plank by Plank |
| **Marten Withy**, 61, weir-keeper and basket maker. Reed hat, bare feet, one long pipe never lit | at his fire by the weir, (-37,56), **at every hour** | draws a fish out of a basket, holds it on a stick over the fire, turns it, eats it. Every minute or so | *What does the water give?* The nearest shoal with fish in it. **Swap one**: your Raw Minnow for one he has grilled, once a day | **Gone Fishing**, then Hot Meal: "That is all my fire can do. Ressa's does the rest." |
| **Dunstan Cobb**, 29, once a boot for eleven days. Dented cap, good boots, no sword | by the sack, (62,-17); **every hour, a lantern at Night** | the sack swings, the ring shows, he steps out, he steps back. When you step into the chalk he stops and counts aloud, `One. Two.`, only what is true | *How do I not get hit?* **Step up**. Your run, the best run. And one named thing near you that has a ring: the nearest kites | **Pest Control** (after it), Feathers in the Wind, The Old Boar |

**Lines** (the bank's worked examples; the narrative designer writes the rest):
- Hessa, first chop near her: "That one's ripe. Three good strokes and stand aside." / Five logs in your bag: "Five. That's a fire, or it's three planks at the Workbench."
- Marten, at the fishing goal: "Four quiet spots, all along here. The fish aren't clever. Sit." / A minnow in hand: "Give it here. Watch. Now you know why people cook."
- Dunstan, as you come near after the slimes: "Slimes don't aim. The next thing will. Want to see how it looks first?" / A miss: "That was flour. The next one has tusks."

**Never in the way**
| Rule | Value |
|---|---|
| They speak first only | to a player **at the goal they serve**, within 8 tiles, once a goal (the page remembers), as a bubble only that player's page shows; never after the goal `gear` |
| Never | a window, a pause, an arrow of their own, a goal added, a door blocked. Not solid: you walk through where they stand |
| Somebody who knows | walks past in silence; the card answers if asked, and offers their quest |
| The goals | untouched: same ids, order, words, rewards. The arrow already passes Hessa (to the pine) and ends at Marten (the shoals) |
| No new character sent to die | Dunstan and the hut say levels; nobody points at the wedge below Combat 10 |
| On a phone | one line, one button a card; a bubble never covers the goal bar |

**How they are built.** `src/data/waysiders.ts`: `WaysideId = 'cutter' | 'weirkeeper' | 'sparrer'`, their spots as offsets from their place, a round of poses (`stand`, `chop`, `fish`, `sit`, `step`), at every hour. `waysideAt(g, id)` is a pure function of the wall clock, like `whereIs`: nothing ticks, nothing is sent. `PersonId` becomes `SeatId | WaysideId`, so quests may name them (`giver: { person }`, `talk`, `give` through a `STAND_INS` row); `nearPerson` asks the right one of the two; `nearSeat` for a waysider is the person alone.

## 4. Ten quests
Format and rules of `quests2.md`. One-time. Levels are Combat. `needs` are real gates. A text never uses a `CLOSED_TALK` word ("stairs", "greenwood"...). Clues, steps, nudges and misses keep the lint's lengths.

| Id | Title | Giver, and their own reason | Kind | Lv | Needs | Gold |
|---|---|---|---|---|---|---|
| `q_cold_morning` | Wood for a Cold Morning | **Hessa**: carries for the whole street, and has one back | chain, 4 | 1-4 | goal `chop` | 25 |
| `q_what_weir_keeps` | What the Weir Keeps | **Marten**: his stone went downstream in the spring | chain, 5 | 2-6 | goal `fish` | 35 |
| `q_three_clean` | Three Clean | **Dunstan**: wants to see somebody get further than he did | chain, 5 | 3-8 | goal `slime` | 60 |
| `q_row_walked` | The Row That Walked | found at **the Runaway Rows**: a stake, and a name rubbed out | chain, 6 | 4-9 | goal `seeds` | 70 |
| `q_ringing_ground` | Where the Ground Rings | **Hilde**: somebody told her a stone out there is in tune | chain, 6 | 5-10 | goal `smelt`, Mining 5 | 90 |
| `q_see_water` | Can You See the Water | **Kit**: a question that came by letter, and nobody to ask | riddle | 8-13 | quest `q_no_name` | 120 |
| `q_other_glove` | The Other Glove | **Sabeth**: hung one on the thorn once, and never went back | chain, 6 | 9-15 | quest `q_row_walked`, goal `sell` | 150 |
| `q_button_short` | One Button Short | **Marten**: the water gave him a horn button | **riddle** | 5-11 | quests `q_what_weir_keeps`, `q_three_clean`, goals `cache`, `cairn` | 110 |
| `q_one_gold_down` | Down, One Gold | **Wilf and Tib**: a board that says more went out than came home | **chain, hard, 7** | 14-20 | quest `q_button_short`, goal `c10` | 260 |
| `q_two_waters` | Two Waters, One Table | **Marten**: swears trout and minnow are cousins who do not speak | chain, 7 | 18-25 | quests `q_see_water`, `q_what_weir_keeps`, Fishing 15 | 330 |

**Open from the first minutes.** The Questbook opens with the goal `gear`, far too late for the first three. `QuestDef.early?: true` (new): offered by its person or place before that; taking one opens the book, as `accept` already does, and **never a window**: no welcome page, no panel, only the goal bar's line. `beginner` (`townanswers/common.ts`) reads the goal `gear`, not `bookOpen` (done).

### The chains (first night: `q_cold_morning`, `q_what_weir_keeps`, `q_three_clean`, and the riddle `q_button_short`)
**`q_cold_morning`** (early). *"Twenty doors on my round and one back. Take a load for me, only the one. Then make a plank or two of what's left: Ressa's bench has lost a leg."*
1 `use fl_gauge` 1, extra `load` (the card takes the 10 Pine Log itself; the step asks for no `holding`, or they would be needed twice). 2 `craft plank_pine` 2. 3 `give plank_pine` 2 `innkeeper`. 4 `talk cutter`.
- **Goes wrong**: fewer than 10 logs at the gauge ("Not a load yet. The notch says ten."); Night: nobody goes in; Hessa has a lantern.
- **Reward**: 25g, 60 Logging, 60 Woodcraft xp, **no chest**. She says which tree she will not cut, and does not say why.

**`q_what_weir_keeps`** (early). *"My stone went downstream in the spring, and the gap's as wide as a hand. One new stone and it shuts, and by first light it's holding supper. I'd fetch one. The crags are all uphill."*
1 `gather st_fieldstone` 1. 2 `use fl_weir` 1, extra `stone` (no `holding`, as the gauge). 3 `cook food_minnow` 4 (the shoals are at your feet). 4 `give food_minnow` 2 `gate_wardens`: "They eat standing up. Terrible for a person." 5 **last**, `use fl_weir` 1, extra `lift`, from Dawn on: the weir itself says when, so the step has no `when` (with `Dawn` there, a basket lifted by Day would be refused and its fish gone).
- **Goes wrong**: step 5 before Dawn (36 minutes at most: the plate and the card count them down, and nothing else of the quest waits for it); lifted before the step came round (one more stone, one more Dawn: the card says so); already lifted today (the quest's own lift is always free); grilled fish bought: `cook` wants the act, and minnows are at your feet.
- **Reward**: 35g, 80 Fishing, 60 Cooking, 60 Stonewright xp. **New question**: his stone was not worn away. It was lifted out and set down on the bank, neatly.

**`q_three_clean`** (early). *"Eleven days I went out there, same as you. I never got past the ring. Step up, three clean. Then go and do it to something with feathers, and tell me what it's like."*
1 `use fl_sack` 1, extra `clean3`. 2 `kill bramblekite` 4. 3 `have kite_pinion` 2. 4 `use fl_sack` 1, extra `clean6`. 5 `talk sparrer`.
- **Goes wrong**: hit on the second swing (the count starts again at once; he says what he saw: "You went back in too soon."); a slow phone (the ring is judged by the server at the swing, with 150 ms of grace); no pinion in six kites (the Post has them, about 6g).
- **Reward**: 60g, 200 Combat xp, small chest (boots), title "Light on Their Feet". He buys no sword. He starts on a second sack.

**`q_row_walked`**. *On the stake: "ROW NINE. IF FOUND, KEEP WEEDED." Under it, in another hand: "It has gone off after the boars again."*
1 `use fl_rows` 1, extra `pull`. 2 `plant seed_hearthroot` 2. 3 any: `cook bait_rootmash` 1 / `buy bait_rootmash` 1 `book`. 4 `use fl_rub` 1, extra `mash`. 5 `kill boar` 1, extra `called`. 6 `craft leather_barktan` 2.
- **Goes wrong**: Cooking under 3 (six minnows get there; or buy); the field full (step 2 counts at any plot, the croft's too); walking off from the boar (it goes, the mash is spent once: the quest's next one costs nothing); the boar beaten by a friend (each who struck it counts).
- **Reward**: 70g, 150 Cultivation, 100 Leatherwork xp, small chest (belt or legs). The next day the stake reads ROW TEN.

**`q_ringing_ground`**. *"There's a stone past Bridge Gate that rings when it's struck. So I'm told, by a man who thinks a bucket rings. Go and hit it. Then hit it again when the town's asleep, and tell me the note."*
1 `use fl_knock` 1. 2 `gather ore_copper` 12. 3 `craft bar_copper` 4. 4 any: `craft hone_field` 1 / `buy hone_field` 1 `book`. 5 `use fl_knock` 1, `when` Night, holds 1 `hone_field`. 6 `talk smith`.
- **Goes wrong**: knocking by day at step 5 ("There's a hammer going in town. You can't hear it over that."); the hone used up (its miss says a stone wants something hard, and small); Night is 8 minutes in 36, and the walk is 20 s.
- **Reward**: 90g, 200 Mining, 150 Smithing xp, small chest (helm). The stone gives the bell's note, **true**. She asks you to say it again. She has nothing to add. (Opens the ear for `q_truer_note`, 28.)

**`q_other_glove`**. *"One. One glove, on a thorn, the winter I had no shop. I told myself I'd come back for it rich. See what hangs there now. And take something worth hanging."*
1 `use fl_thorn` 1, extra `swap`. 2 `sell leather_barktan` 4 `book`. 3 `give leather_barktan` 2 `trader`: she cuts it as you watch. 4 `haul hollin_cross` 1: her thread comes by that road. 5 `use fl_thorn` 1, `when` Dusk, holds and takes 1 `gift_taper`. 6 `talk trader`.
- **Goes wrong**: nobody buys at your price (the order rests, counts when it fills); your swap of the day is spent (step 1 counts one made since the quest was taken; step 5 is no swap); Hollin Cross is 326 tiles, level 13-17 at the far end, **by the road**: the gloss says so.
- **Reward**: 150g, 250 Leatherwork xp, small chest (gloves). At dusk a glove hangs there. It is a left. So was hers.

**`q_one_gold_down`** (hard). *"T: The board at the old hut says fourteen out. W: And fewer back. T: Somebody should count again. W: Somebody who comes back. T: He means you. W: I mean somebody careful."*
| # | Step | Goal |
|---|---|---|
| 1 | Pay the gold and put your mark under OUT, at the Toll-Keeper's Hut. | `use fl_hut` 1 `out` |
| 2 | Thin the Grey Wolves that hunt along the trail. | `kill wolf` 8 |
| 3 | Drive off the ones who came for the tolls. | any: `kill bandit` 8 / `kill snagroot` 8 |
| 4 | Come back alive, and put your mark under BACK. | `use fl_hut` 1 `back` |
| 5 | Lay 6 Fieldstone Blocks on the Brindle Waystone, or carry a parcel to Hollin Cross. | any: `lay blk_field` 6 / `haul hollin_cross` 1 |
| 6 | Burn a taper in the hut's empty window while the wardens can see it. | `use fl_hut` 1, `when` Night, takes 1 `gift_taper` |
| 7 | Ask the wardens, that same hour, how many lights they counted. | `talk gate_wardens` 1, `when` Night |
- **Goes wrong**: dying after OUT (the mark is struck through; pay another gold: the kills stay); wolves come in twos, bandits shield (the card says "Lv 7-17. Bring food.": the nearer the Stair, the harder); BACK needs 5 of them **since your OUT**, any kind; Night runs out between 6 and 7 (the walk is 25 s; 7 may be done any Night).
- **Reward**: 260g, 500 Combat xp, reward chest, title "Came Back", keepsake `ks_struck_mark` "A Struck-Out Mark". **Their end**: "T: One light. W: Two." He has the shutters closed. **New question**, never answered here.
- **As built** (wave N, shipped with row 10 of §2; `src/game/firstlands/hut.ts`, `tests/fl-hut.test.ts`, `tests/questhut.test.ts`):
  - The hint says **Lv 5-14**, not 7-17: measured on the live seed 1122 (spawners past the hut, up to where Hollin Cross's ground begins). On seeds 2 and 42 the ground there is softer than it says.
  - No spot suits on seeds 2 and 42 under §2c alone, so the row is marked `sure`: a second pass drops the wish for a road close by, a third looks through the whole chunk; both keep the walkable, reachable and clear-of-haunts parts. The live seed does not use it.
  - "What hunts there" is wolves, bandits and snagroots above ground; what falls while `g.delve` is set does not count.
  - The board starts chalked at OUT 14, BACK 11, and counts everyone's on top (saved with the realm, `places.toll`).
  - BACK pays its 2 tonics once a realm day. A quest that asks for OUT or BACK is never held back by the day.
  - After a struck mark the board wants a fresh 5; the quest's own kill steps keep their count.
  - Step 6 is the act `taper`, a third button on the card, there only while that step is open.

**`q_two_waters`**. *"The Vale's fish and the far side's fish. Never met. Same water, if you follow it. I'd like them on one table before I'm too old to sit at it."*
1 any: `gather fish_trout` 8 / `buy fish_trout` 8 `book` (the nearest shoal is in Briarholt, 235 tiles E). 2 `cook food_trout` 6. 3 `haul lampwrights_landing` 1. 4 any: `gather herb_mirewort` 6 / `buy herb_mirewort` 6 `book`. 5 `give food_trout` 4 `innkeeper`, into the pot. 6 `use fl_plank` 1, `when` Dawn, takes 1 `food_trout`. 7 `talk weirkeeper`.
- **Goes wrong**: the Landing is 823 tiles, level 16-20 (3 minutes and more: the one long walk, and the gloss gives it); the pot full (counts, and says so); the trout eaten on the way (step 6's miss: "Something down there is waiting, and it has had minnow.").
- **Reward**: 330g, 600 Fishing, 300 Cooking xp, reward chest, keepsake `ks_grandsire_scale` "A Scale the Size of a Plate". What takes the trout takes the plate too. In the morning the plate is on the bank, clean.

### The two riddles
**`q_see_water`** (needs goal `cook`; sites `fl_shingle`). *Kit: "The letter asked. Can I see the water? No. Never. You go. Out of Croft Gate, on till the ground gives up. When they light our lamps. Take a thing baked to be broken between neighbours. Leave it. Then tell me. How many lights?"*
| Fact | Words | Checked at |
|---|---|---|
| The Far Shingle | "till the ground gives up" | its hover, the same words; due south, 100 tiles past Croft Gate |
| Dusk | "When they light our lamps" | the lamps, the dial |
| Sharing Pasty | "baked to be broken between neighbours" | its card, the same words (Cooking 10, or the Post, about 20g) |
| Five (`who`, an answer) | "How many lights?" | over the water, any Dusk |
- **Steps**: 1 `use fl_shingle`, `when` Dusk, r 4, holds and takes 1 `gift_pasty`, `guess`. 2 `talk courier`, answers *Three. / Five. / Seven. / None.*: **five**, as step 1 has just shown over the water, and as every Dusk shows again.
- **Nudges**: "Kit has named a gate and an hour. Keep walking until you cannot. The thing to bring is a baker's, and its card says what it is for." / "A Sharing Pasty, to the Far Shingle, due south of Croft Gate, at Dusk. Then count the lights: there are five."
- **Misses**: time "Grey water, grey sky. Kit said when the lamps are lit." items "You have nothing to leave. Kit said something baked, to be broken." place "There is ground on every side of you. Go on until there is not." answer "Kit: No. Look again. It matters."
- **Reward**: 120g, 200 Cooking xp, small chest (amulet), keepsake `ks_dry_shell` "A Dry Shell". Kit asks nothing for a while. Then: "Somebody lights them." **New question**: by Dawn the pasty is gone, and half of another lies there.

**`q_button_short`** (first night; sites `gw_lookout`, `gw_cairn`, `gw_cache`). *Marten: "The water gave me a horn button. Somebody's scratched the back, small. 'One of six. Two held on. One climbed up to see the view. One left the road a stone. One hid where a poacher would. Our coat minds a gate, and has company.' Whose is it?"*
| Fact | Words | Checked at |
|---|---|---|
| The Old Lookout | "climbed up to see the view" | the goal `lookout`; its hover, "climb and look out" |
| Wayfarer's Cairn | "left the road a stone" | the goal `cairn`; its hover, "lay a stone" |
| Hollow Stump | "hid where a poacher would" | the goal `cache`, "The Poacher's Sack" |
| Wilf and Tib (`who`) | "Our coat minds a gate, and has company" | their card, "gate wardens"; the player fed them in `q_what_weir_keeps` |
- **As built, against the first plan**: four facts, the lint's limit, each a place a guided goal has already sent the player to. Out: the Rub, the Knocking Stone and its Night, the Bee Tree, the sack. The lint of `questtext.test.ts` looks a place fact up by name among `PLACE` and the stations alone, so no first land can be a riddle's fact, nor its giver, until it knows `FIRST_LAND`; a riddle found at a place must also be solvable in the solo world, which has no first lands. So Marten gives it, not the Bowl.
- **Steps**, one button each; the next line says where the last one lay: 1 `use gw_lookout`. 2 `use gw_cairn` (counts though the day's stone is laid). 3 `use gw_cache` (counts though it is empty). 4 `talk gate_wardens`, `guess` (every card offers to be asked).
- **The count**: two never came off, Marten's one, three found: six.
- **Nudges and misses**: in `data/questlands.ts`. The first says the player has been to all three, the second names all four.
- **Goes wrong**: another land's cairn ("look at the cairn nearest the town"); asking everybody is allowed and costs nothing.
- **Reward**: 110g, small chest (ring), title "Sharp-Eyed", keepsake `ks_horn_button` "The Sixth Button". He sews on three, there, on watch, and leaves the last loop empty. "That one isn't lost." Tib says nothing, for once. Who scratched the back is never said.

### How they hang together
`q_cold_morning`, `q_what_weir_keeps`, `q_three_clean` (1-8, one a person) → `q_row_walked`, `q_ringing_ground` (4-10, crafts; second night) and `q_button_short` (5-11) → `q_one_gold_down` (14-20) → the wardens' own `q_gate_sticks` (14-22). `q_no_name` → `q_see_water` → `q_two_waters`. `q_row_walked` → `q_other_glove` beside `q_fair_day`. Skills touched: 13 of 15 (not Trapping, closed; not Enchanting, later). Lands: the Vale, Briarholt's edge, Hollin Cross, the Mirefen's Landing: by road, to counters that exist.
**Gold**: 1,250 once a character, over 25 levels; 330 g of goods taken. Beside `quests2.md`'s 2,900 it is small. No repeating faucet.
**Acts**: none new. New **extras** only: `use` with `load`, `stone`, `lift`, `clean3`, `clean6`, `pull`, `mash`, `swap`, `out`, `back`; `kill` with `called`. New `STAND_INS` rows: the three waysiders. New hidden things: none. `early` is a flag of the row.

## 5. Build plan
B2 and quests2 merged (this branch has both), and `feat/y-first` in: it owns `goals.ts` and the beginners' lines, and this plan touches neither.

### Wave 0, one hand: done
| File | Holds |
|---|---|
| `src/data/firstlands.ts` | FIRST_HAUNTS; `FirstLand { id; kind; name; gate; at; by?; clear; hint; spent?; opens: 'card' \| 'act' }`, v1's seven rows, the shoals, every number of the handlers. **Not** in `PLACES` |
| `src/game/realm/firsthaunts.ts`, `firstlands.ts` | §2b; `stampFirstLands`, `firstLandChunk`. `RealmPlan.wildAt`, `groundBandAt`, `firstGrounds` |
| `src/game/firstlands.ts` | `LandHandler { line; acts; run }`, `LAND_HANDLERS`, `landCard`, `landPlate`, `landNear`, `useFirstLand`, op `landAct`. `firstlands/common.ts` for all; **finished**: `weir.ts` (card), `knock.ts` (act); stubs `daily.ts`, `sack.ts`, `rub.ts` |
| `src/data/waysiders.ts`, `src/game/realm/waysiders.ts` | the three, their spots and rounds; `waysideAt`; `residentAt`, `nearSeat`, `nearPerson` know them; `Game.waysideUnder` for the tap |
| seams | `PersonId`, `STAND_INS`, `early`, `beginner`; `placeDef`, `placeSpent`, `placeBadge`, `placeSprite` know the first lands; `render/firstlands.ts` draws them from old pieces; the boons `boon_lightload`, `boon_lightfeet` |
| state | per player `places.d[id]`, `places.n[id]`; realm `places.best`, mended on load. **No `SAVE_VERSION` bump** |

### One night, first version
**In**: the fights (§2b), seven places (the rub a sign), four shoals, the three people, four quests (`q_cold_morning`, `q_what_weir_keeps`, `q_three_clean`, `q_button_short`). **Second night**: the rub's called boar, plank, thorn, hut, shingle, bed, the other six quests.

| Wave | T | Who | Files (nobody shares one) | Work | Test |
|---|---|---|---|---|---|
| 1 | **A** daily places | builder | `game/firstlands/daily.ts` | gauge (`load10`, `load20`, both the extra `load`), bowl (`wash`), rows (`pull`, `seed`; `places.n` 0 is ROWS.least): §2's rows, GAUGE_LOADS, BOWL_FINDS, ROWS; copy `weir.ts` | `tests/fl-daily.test.ts` (its todos) |
| 1 | **B** the sack and the rub | builder, **reviewed by gameplay** | `game/firstlands/sack.ts`, `rub.ts` | a swing at every whole SACK.every seconds of the wall clock; `sackAt(wallMs, run)` gives ring and time for the page and the server alike; the server judges; `places.best`. The rub reads, and adds `gw_den` to `places.seen` | `tests/fl-sack.test.ts`, `fl-rub.test.ts` (their todos) |
| 1 | **D** sprites and bodies | technical-artist, then builder | `render/firstlands.ts`, new `render/waysiders.ts` | §2's v1 column; the three looks, hatchet, stick, lantern (`WaysideAt.lamp`), the five poses on `WaysideAt.t` | `tests/fl-looks.test.ts`: every kind and pose draws, both views |
| 1 | **F** words | narrative-designer, then data-clerk | new `src/data/waysidelines.ts` | the lines, first word only at `WAYSIDERS[id].goals`; facts by name, as townlines.ts | the bank's lint, `CLOSED_TALK`, 95 characters |
| 1 | **G** quest rows | data-clerk | new `src/data/questlands.ts`; one spread each in `quests.ts` and `homestead.ts` (`ks_horn_button`) | the four quests, words from §4; `early` on the first three | `tests/questtext.test.ts`, whose list of place names must read `FIRST_LAND`, and of people `WAYSIDERS` |
| 2 | **H** cards | builder, from the residents' card | new `ui/waysidecard.ts` (+ css), `game/townanswers/wayside.ts` | the person's card (question, rows, quests) and the place's card (`landCard`, a button an act) on one frame; the one bubble | `tests/fl-cards.test.ts`: silent after `gear`, once a goal, phone width, nothing taken by the first tap |
| 2 | **I** seams | builder | `renderer.ts` (bodies in the draw list, the sack's ring through `onGround`, `landNear`'s plate without a hover), `main.ts` (tap: door, person, place; a `card` place opens its card once the player stands by it), `server/realmdocs.ts` (`places.best`) | wires A to H | `server-realmops`, a restart keeps `best` |
| 3 | **J** scenarios | builder | new `tests/questlands.test.ts` | each quest end to end on the realm, each "goes wrong"; an early quest opens no window | itself |
| 3 | **K** first hour | qa-tester, then critic-newcomer | new `tests/fl-walk.test.ts` | `findPath` from every gate to every place; a new character through the goals to `gear`, with and without speaking to anyone: **the same time, plus or minus 5%**; deaths at Combat 1 to 8 on each ground of §2b | itself |

Second night, same shape: L plank, bed and shingle (`daily.ts` grows by rows; the dusk lights with D's artist; the southern shoals); M the thorn (specialist: a shared state, swaps by players **and by live adventurers who pass within 12 tiles**, one each a realm day, their goods really theirs); N the hut (kills since OUT, death strikes the mark, trail warning); O the rub's boar (from 8 tiles off, as `wakeRootgrubber`; `kill` with `called`); P the six quest rows; Q scenarios.

### Pins that move
- Moved in wave 0: `tests/server-s36-pins.test.ts`, parts ruin to back (the hunting grounds alone: without `placeFirstHaunts` the old ones hold).
- Rules that now read the ground's own band: `realm2content` (haunts), `realm2places` (a place with `at`). `realm2harness`: its walker no longer stands still for 30 s under two boars.
- Not moved: the 16 chunk goldens, (8,15) among them; densities; `townroads`; `realm2plan`; `server-s36b-pins`; `townwire`. Checked before a builder's own pins: his place's chunk is no golden.
- `genVersion` stays 1. Server and page must be the same build, as always. Solo: nothing (`--core` and full simhash as they are).
- Whoever stands on a tile that becomes solid: `arrivalSpot`, as today.

### Budgets and acceptance
- A chunk's making +3% at most; 7 sites and 3 bodies are nothing on the wire (one realm row a day changes); no body within 64 tiles, nothing worked out.
- Every spot reached from its gate on 1122; on seeds 2, 42, 1 and 5 at least five of v1's seven stand, and no quest is offered whose place does not.
- Both views, day and night, and the phone: each place read at a glance from 12 tiles. The sack's ring is the kites' ring.
- A silent player loses nothing: no place, person or quest is a condition of a goal.
- critic-newcomer plays the first 20 minutes twice: once greeting everybody, once nobody.

### Watch after release
Share of new characters who use a place in the first hour (aim: over half) and which; sacks tried against first deaths to kites; OUT against BACK; quest starts before `gear`; nudge 2 opened on `q_button_short` (over half: too dark); time from the first tile to `gear`, before and after.

### Risks, and what is cut first
| Risk | Answer |
|---|---|
| **The six grounds stand on 1122's land**; another seed's sea or hard neighbour may take one | a circle only touches the hub's own land; checked on 2 and 42: the rams' ground is lost there, the others stand |
| Too many voices in the first five minutes | each speaks once, at one goal; the critic decides |
| The sack on a poor line | the server judges, 150 ms of grace; the demonstration is worth it even unplayed |
| Two designers want the banks | the shoals here serve the kiln's cuts; the kiln's ticket takes them as they are |
Cut in this order: bed, thorn's adventurers, plank's lure, the best run on the post. **Never cut**: the sack, the weir, the three people, the first three quests.
**Out of scope**: other towns, new monsters, new skills, new goals, warrens, any answer to the five mysteries.
