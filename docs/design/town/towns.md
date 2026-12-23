# The other towns: the style guide

World-builder, 2026-12-22, second version: **settled**, after the panel. `decisions.md` wins over this file; `kit.md` says what can be drawn, `crowds.md` who is there.
**Nothing here is built until the owner has tried the starting town and says so.** Then: C0's measure and the crowd first (D2), then one town at a time.
How to use it: a town's sheet (§3) fixes its look for good; its plan is drawn when its turn comes, except Hollin Cross (§6).

## 1. What the real ground says (server seed 1122)
| Hub (kind, land, level) | Ground within 48 tiles | Water, slope (tiles from the middle) | Roads come in from | Its services, besides factor, board, watchfire |
|---|---|---|---|---|
| Hollin Cross (village, E, 13-17) | forest 53%, marsh 22%, thicket 15% | river 20 S and NW | N, NE, E; none W or S | forge, workbench, the alembic's donation plot |
| Sallowmere (village, B, 1-4) | marsh 40%, meadow 20%, reeds 15% | lake 16-40 N to NE, mere 22 S, dry W | N, SE | hearth, workbench, field, ferry, vendor |
| Gullwick (village, C, 1-4) | heath 49%, meadow 23%, beach 14% | falls S to a strand (15-40), river mouth 22 W | N, SW, S | hearth, forge, jetty, vendor |
| Sallowmere Stockade (outpost, D, 13-17) | bog 52%, marsh 40% | flat black bog all round | E, SW | none |
| Lampwright's Landing (village, D, 16-20) | woods 49%, bog 22%, sea 14% | open sea from 26 W, river NE | N, SE | alembic, hearth |
| Scorchwell Redoubt (outpost, G, 30-34) | cinder 73%, ash 26% | a high saddle, lava pools round it | W, N | quartermaster, well |
| Beaconhold (fort, C, 1-4) | heath 76%, meadow 20% | bare hill, rising N to the Smokestair (160) | N, S, W, E | forge |
| Saltcote (village, F, 17-22) | salt flat 51%, scrub 36% | brine lakes 16 S and 40 W | N | hearth, quartermaster |
| Harpstead (village, I, 27-31) | marsh 35%, moor 20%, river 19% | under the Fell's cliffs (S, E), river W | N, E | tannery, lodge |
| Slagwatch (fort, K, 47-52) | slag 45%, lake 15%, sea 14% | a neck of land: sea 30 N, bay 14 S | E, NE | forge, quartermaster |
| Rimegarth (village, J, 43-47) | pinewood 78%, frost 15% | frozen lakes N, falls W | N, S, SE | hearth, alembic |

The first seven are open; Saltcote, Harpstead, Slagwatch and Rimegarth wait for their land. Every player begins in the capital: no other town is "a start" today. Gullwick and Beaconhold stand 98 tiles apart and are the pair that must contrast most. `HubDef.size` places hubs and never changes; extent and safe ground are the plan's.

## 2. Rules for all eleven
1. **One roof for the whole town.** The capital alone has a roof a trade and a hue a street. Elsewhere every roof, home or service, wears the town's (±4%).
2. **The accent is the services'.** It is on their shutters, cloth or flag and on the landmark, never on a home. The brass roof plate, the name and the counter tell which trade, as in the capital (A6).
3. **No blue roof and no blue accent** (the Vault's, A3); no cream-limed roof. Paved squares, too, are the capital's alone.
4. **One form no other town has** (D1), for at least two buildings in three. The rest may be kit types in the town's look.
5. **One landmark**, higher or brighter than all else, seen from the road before the first door; **one custom** (D5), a thing one *does*, which shows real state and never spoils for those who stay away.
6. **By day the colour tells, at night the outline and the light do.** Measured (13 roofs of the live capital, day and night, carried to these colours; read ±5): at night the roofs of Hollin Cross, Sallowmere, Gullwick, Beaconhold, Harpstead and Slagwatch come within 11 to 17 of their ground, near invisible. So each town's lamps have their own colour, height and spacing, and a pale line (ridge, keel, coping) draws its outline. Every town's pictures are judged at night first.
7. **No roof darker than `#5a4c44`**: the Forge's `#4b4745` is already a black hole at night. Only Saltcote, on pale ground, goes that far. Walls may be darker: windows and doors carry them.
8. Watchfire, factor and board within 15 tiles of where a rider arrives; 12 to 16 buildings, 8 to 10 in an outpost; the capital's budgets.
"Reads" below = colour distance (CIE Lab) of the roof from its ground, day / night; under 10, one does not see it. **Costs**: small, a tint or one band of the sheet; medium, one new type or landmark, a ticket of its own; large, engine work or several specialists. The eleven palettes on the kit's present houses, each on its own ground: `C:/Users/da_sw/AppData/Local/Temp/claude/s/192463101648/scratchpad/towns/sw.png`.

## 3. The sheets
```
HOLLIN CROSS         SALLOWMERE           STOCKADE             THE LANDING          SCORCHWELL           GULLWICK
 hh==hhh  ==           //~~~~~            %%!!!!!%%  ==        ~#-~-#-  # =           ,,/A,                #==##
h# == # h==          #// -~~~~           %!A  # !%==           ~~|~~|~  ==           ,/## #>             # == ##
h  ==T ==h           #/  ~~""            % ! *#  =!%           ~~|~~|~A==##         ==  W ##>>           ##  === #
::::=======          #/*--ww""           ==  ==  #!%           *------====         =====  ##>           ~#A=   =##
h# :: #  h           G/  ~~""            %!# #  !%%            ~~|~~~|~  #           ,\## #>            ~-- ....==
 hh::hhhh             #//--ff            %%!!!!!%%             ~#-~-#~ # ==           ,,\,              ~~-  .strand
BEACONHOLD           SALTCOTE             HARPSTEAD            SLAGWATCH            RIMEGARTH
 ++++++==++A          Y  # =  #           \  =  /  Y           ~~~~~~~~~~~            #########
 +####  ==#+         _|__#=#__|_          o\ = /o   ^          . # i#|               ##,,,,,##
 +  =======+         |_|__=|__|_|         #o\=/ o  ^^           # =##|====           #,,GGG,,#
=+ ==++++++++=       |__|_=_|___|         o #==#====           #  ==A====            ##,,,,,##
 + ==####  +         ~|_|_=__|A|~         o  H  o  ^^           #i ##|#               ## = ##
 ++==+++++++         ~~|__|_|~~~           ^^^^^^^^^           ~~~~~~~~~~~               ==  #==
```
`#` house, `=` street, `~` water, `-` planks, `h` hedge, `!` stakes, `+` high wall, `:` dead road, `|_` pans, `^` cliff, `*` fire or lamp, `Y` pump or harp post, `i` stack, `o` fold, `,` ash or garden; `A` or a lone letter: the landmark. About 4 tiles a character across, 6 down.

### Hollin Cross • *the crossroads the forest is taking back*
- **Land to look**: deep oakwood, so logs and split shakes; the holly that ate two of its four roads gives hedge and accent.
- **House**: the **porch house**: a long log house, gable to the street, its roof running two tiles out over log posts: a room without walls, where companies gather. The biggest is the Wayhouse.
- **Colours**: oak shake `#74502f`, log `#9a6c42`, holly berry `#c23a30`. Reads 40 / 11 on forest green; 52 / 32 from the Stockade, 28 / 18 from the Landing. Near the capital's barns: here it is every roof.
- **Streets, edge**: rutted earth, two dead arms of old setts under bramble; a clipped dark hedge, two gaps, no gate.
- **Night**: red glass lanterns (`#ff7a5a`) hung in the tree like berries; plain warm windows, few, low.
- **Landmark**: **the Stayer**, a holly three houses high, green all year: the one who stays, in the town people leave from.
- **Custom**: *who leaves for where* (`crowds.md` §4): read the road boards on its trunk, and go the same way.
- **First sight**: one black-green crown, red-dotted, over brown gables that all lean towards it.
- **Roles**: road-reader (which land is busy, which beast is up), hedge-warden (oak orders; the milestone on the dead S road that counts miles to a town no map has), charcoal burner (buys logs).
- **Kit lacks**: porch house (medium), the crown and its boards (medium), shake roof, dark hedge tint, red glass (small each).

### Sallowmere • *the village whose walls are still growing*
- **Land to look**: fen and delta: willow that roots wherever it is stuck, reed by the acre, no stone.
- **House**: the **loaf**: round-ended, thatch down to the knee, corner posts of living willow with leafing heads above the eaves.
- **Colours**: reed thatch `#cba548`, withy `#a3a184`, kingfisher `#2f9a98`. Reads 35 / 17 on marsh; 31 / 24 from the Stockade.
- **Streets, edge**: one lane of beaten earth on a dyke, bending along a dug slip of water; planks across. A bank on the water side, a knee-high wattle behind.
- **Night**: rush-lights (`#e4e08a`) on little rafts down the slip: a dotted line on black water. No lamp on land but at the services.
- **Landmark**: **the Willow Walk**: 14 tiles of living tunnel, the way in from the north.
- **Custom**: *plant your withy*: once, by the Walk. It grows by real days, also while you are away; only its owner sees it.
- **First sight**: a row of haystacks along bright water, and a long green back one walks into.
- **Roles**: basket-weaver (traps, bait), dyke-reeve (which water the trout and pike are in), barrow-watcher (the Drowned Barrow, 58 tiles SE; and where the oldest willow was cut from: **Rimegarth**).
- **Kit lacks**: loaf (medium), the Walk (medium), solid withy wall, floating lights, one saved number a player (small each).

### Sallowmere Stockade • *stakes driven into a bog, that took root*
- **Land to look**: black peat with nothing dry: trunks, hides, log rafts. The rough cousin of Sallowmere: raw where that one is woven.
- **House**: the **raft tent**: raw hide over a ridge pole on a deck of logs, the poles crossing above.
- **Colours**: raw hide `#d9c8a6`, bark `#5a4636`, willow leaf `#9cc25a` (a live pole stands before each service). Reads 57 / 34 on bog; 32 / 18 from the Landing.
- **Streets, edge**: log road and trodden peat, one loop; sharpened stakes, some in leaf.
- **Night**: one low fire (`#ff9a3c`), the pale tents nearest it lit from one side. No lamp at all.
- **Landmark**: **the Unlet Fire**: a raised hearth under three tall poles, its smoke never stopping.
- **Custom**: *a log before a word*: give it wood. A post shows the days it has burned and today's logs; it burns higher for them, and never goes out.
- **First sight**: pale tents in a ring of green-tipped spikes, one column of smoke on a black plain.
- **Roles**: fire-keeper (buys logs), reed-cutter captain (who is out in the deep fen), peat-digger (what the bog gives back: a lamp still warm, with the **Landing**'s mark).
- **Kit lacks**: raft tent (medium), leaves on the stakes, the hearth (small each).

### Lampwright's Landing • *a hundred lamps so that nobody walks into the sea*
- **Land to look**: bog behind, sea in front: stilts of drift oak, roofs of fenslate, and light because of the fog.
- **House**: the **lamp loft**: narrow, two storeys on stilts, a glazed lantern room on the ridge.
- **Colours**: fenslate `#76867e`, grey oak `#a39d90`, brass `#d9a03c`. Reads 33 / 21 on woods; a green-grey, never the Vault's blue.
- **Streets, edge**: one boardwalk out over the water, ribs left and right, earth only on shore; no edge but a rope rail.
- **Night**: the brightest town: a gold lamp (`#ffd27a`) every four or five tiles, high and low, each with its streak on the water.
- **Landmark**: **the Lampworks**, at the root of the pier: three storeys, the top one all glass.
- **Custom**: *the Late Lamp*, at the pier's end: fill it with mirewort for those still out; the board beside it says how many are in the Mirefen now.
- **First sight**: thin legs, thin poles, and a glass tower standing in its own reflection.
- **Roles**: lampwright (a filled lantern: the fen's fog buff), channel pilot (where the lampmoths and pike are), pike-smoker. The Late Lamp's green pane nobody can match: it came from **Slagwatch**.
- **Kit lacks**: a town over open water: houses on water tiles, posts, clicks (large); lamp loft (small: `row`, `lift`, `lantern`); Lampworks (medium); streaks (small).

### Scorchwell Redoubt • *a town dug in round the only water for miles*
- **Land to look**: cinder and hot wind: roofs heaped with ash, timber charred on purpose so that it cannot catch.
- **House**: the **dugout**: sunk to the eaves between ash banks, one wide low roof, steps down to the door. (Drawn on the flat: walls 0.6 high, banks round them.)
- **Colours**: rose ash `#a8948a`, char `#3f342e` on fieldstone, ember `#e0622a`. Reads 36 / 22 on cinder; 21 / 11 from Slagwatch, 20 / 15 from Beaconhold, whose walls are gold where these are black. The solo outpost keeps its own look.
- **Streets, edge**: raked cinder; an ash bank shaped as an arrowhead at the Cinder Notch, open behind.
- **Night**: from below: grates at the foot of every wall glow deep orange (`#ff7a35`). Nothing hangs high.
- **Landmark**: **the Steam Hall**: posts and a roof with a hole over the Steaming Well, a white column through it.
- **Custom**: *boots off at the well*: sit with your feet in the water (the well's rest, as built); those just back from the Reach are named there.
- **First sight**: a tall white plume over humps of ash with orange slits.
- **Roles**: well-warden (rest; the well cools a hair a year, and so does Stillwater Hollow, by **Slagwatch**), quartermaster of the line, letter-reader (what the front asks for).
- **Kit lacks**: dugout (medium), ash tint on `bank`, grates, the plume (small each).

### Gullwick • *a town that slides down the heath into its boats*
- **Land to look**: no trees on the heath, wrecks and old boats on the strand: hulls for roofs, and hulls are red below the water line.
- **House**: the **hull house**: a boat keel up on limewashed boards, pointed at both ends, a pale keel along the ridge.
- **Colours**: red lead `#b0432f`, limewash `#e2dccb`, buoy yellow `#e8b52e`. Doors in family colours (`voice.md`). Reads 28 / 11 on heather; 36 / 17 from Beaconhold.
- **Streets, edge**: shingle and plank steps down three terraces, drawn: a facing wall of drystone under each row, the ground itself flat; drystone on the heath side, open to the sea.
- **Night**: a lamp in every front window (`#ffd9a0`), row over row like stairs, and nothing in the streets.
- **Landmark**: **the Keel House**: the hearth, under one whole ship.
- **Custom**: *the gulls eat first*: throw them a fish; they gather over a real fishing spot.
- **First sight**: red boats sailing down a brown hill, white below, the biggest one smoking.
- **Roles**: strand-walker (cliff copper, the Gull Caves 47 tiles SE), boatwright (planks), net-mender (bait; the other half of the Keel House's ship lies off **Saltcote**).
- **Kit lacks**: hull roof (medium), Keel House (medium), terrace walls (small). Real height for the view (D7, large) only if the drawn terraces fail in a picture: the red hulls carry the town.

### Beaconhold • *a road that must pass three gates*
- **Land to look**: a bare hill in the wind: grey-gold stone cut from it and left to weather, nothing that burns, the heather for its flag.
- **House**: the **wall house**: built into the wall's sheltered side, the south, a door and two small windows in the wall's own foot; its flat roof is the wall walk, reached by an outside stair. Nothing stands free but the Tower. The only flat roofs of the realm.
- **Colours**: worn flagstone `#a8965f`, weathered stone `#b7a67c`, heather purple `#8d5aa6`. Reads 27 / 12 on heath, its walls 35 / 17; 36 / 17 from Gullwick, 20 / 15 from Scorchwell. Near Sallowmere's straw (14 / 8), the whole realm away and round where this is square. Wardens here carry purple, not blue.
- **Streets, edge**: cobble, bent twice so that the road to the Smokestair makes a Z; **the only true wall** (D4): 2.2 high, battlements, a walk, three gates.
- **Night**: one high white-gold fire (`#ffe2a8`) and dark streets, so that eyes stay good.
- **Landmark**: **the Tower**, eight tiles, a fire basket on top: seen from Gullwick's strand.
- **Custom**: *cut your notch* before the stair, strike it when you are back: the wall shows how many are past the line now.
- **First sight**: a long weathered wall folded on itself, doors and windows in its foot, people walking on its roofs, one finger of stone with a flame.
- **Roles**: tally-keeper (one notch is forty winters old and freshly cut each spring, by somebody of **Harpstead**), gate captain (what holds the ridge today), smith.
- **Kit lacks**: high wall with its walk and gates (medium), wall house (medium), taller `tower` (small).

### Saltcote • *a quilt of shallow water with a few dry seams*
- **Land to look**: white flats without a tree: bricks of salt, wreck wood from the Wrackline, brine that turns pink.
- **House**: the **mast house**: a square of salt brick, its four roof slopes drawn up to a ship's mast in the middle.
- **Colours**: wreck wood `#5a4c44`, salt `#ece6dc`, brine pink `#d98f92`. Reads 60 / 39: the one town darker than its ground. Walls melt into the flat (11 / 8): wanted, the roofs float.
- **Streets, edge**: planks and packed salt on the banks between pans; no edge, the brine is one.
- **Night**: small driftwood fires on the banks burning pale sea-green (`#9fe8e0`): the salt does it.
- **Landmark**: **the Great Pump**: a wind-pump four houses high, sails set (still at first).
- **Custom**: *never step over a rake*: draw one stroke. All strokes raise the town's one white cone, which never shrinks.
- **First sight**: dark points and a great sail over pink and white squares.
- **Roles**: pan-master (salt for food), pump-wright (planks), wrecker (what the sea brought; ten sacks a year go to **Rimegarth**, paid by nobody alive).
- **Kit lacks**: pans as a ground (medium), the Pump (medium), mast house (small: `spire`), salt brick (small).

### Harpstead • *a place you find by ear*
- **Land to look**: moor without wood under a cliff: turf on field stones, antler, wool, and a wind that never stops.
- **House**: the **twin byre**: two long turf humps side by side, one for people, one for the flock, a stone gable and a low arch on each.
- **Colours**: moor turf `#8f9a4c`, field stone `#b8b2a4`, raw wool `#e9dfc6`. Reads 22 / 11: one takes them for hills until the gables show; 65 / 50 from Rimegarth.
- **Streets, edge**: the drove: trodden grass between two drystone walls that open like a funnel to the N.
- **Night**: dark humps, no window lit; small wool-white lamps (`#f4ead6`) high on the harp posts, few and uneven, like low stars. One comes by the sound.
- **Landmark**: **the Strung House**: strings from tall crooked posts down to its ridge.
- **Custom**: *take a note*: strike the strings once, and that note (yours, drawn from who you are) greets you each time you come in.
- **First sight**: two walls leading the eye to green humps, and thin posts like a broken comb against the cliff.
- **Roles**: harp-tuner (wire wanted; the note no string holds, answered from above **Rimegarth**), drove-mistress (hides), antler-carver (trophies, by the lodge).
- **Kit lacks**: twin byre (medium), Strung House (medium), its sound (medium).

### Slagwatch • *a cork in the neck of the world*
- **Land to look**: slag fields: blocks of bottle-green glass, iron plate gone green in the sea wind.
- **House**: the **stack house**: a block of slag glass with one crooked chimney as wide as a room and twice its height.
- **Colours**: verdigris plate `#4f8272`, slag glass `#3c5a50`, molten `#f08a2e`. Reads 31 / 15 on rust-brown slag; 59 / 42 from Rimegarth.
- **Streets, edge**: clinker, one street; **no wall** (D4): the houses themselves stand shoulder to shoulder from sea to bay, and the road goes under one of them.
- **Night**: windows of slag glass, so they shine green (`#8fe08a`): no other town does; a dull red at the stacks' mouths.
- **Landmark**: **the Watchglass**: a lens taller than a man on an iron frame, turned on the Unwatched.
- **Custom**: *your mould*: leave a bar in it; the stamps finish it while you are gone and it waits for you, however long.
- **First sight**: a rank of crooked stacks, no two of a height, shutting the land from shore to shore.
- **Roles**: pour-master (fuel, bars), lens-keeper (where the elites walk), rivet-smith (letters rise in the cooling slag, the cairns' looping script).
- **Kit lacks**: stack house (medium), Watchglass (medium), green panes, iron plate (small each).

### Rimegarth • *one long house wrapped round a garden*
- **Land to look**: ironbark pinewood under snow: red logs, roofs steep enough to shed, ice cut in panes from the lakes.
- **House**: the **long roof**: every home a length of one roof, straight or corner, bent like a horseshoe with its back to the N.
- **Colours**: snow `#dfe6ea`, ironbark `#7d3b2c`, mustard shutters `#d9a531`. Reads 69 / 52 on pine green: the plainest of all to see.
- **Streets, edge**: trodden snow; heaped snowbanks, open to the S.
- **Night**: the garden's ice roof lit from inside (`#ffe9c0`), the widest light of any town; candles in blocks of ice mark the way in.
- **Landmark**: **the Underglass**, that garden: frostgourd and rimebell under a roof of ice.
- **Custom**: *sow for the next one*: plant a seed, pick what a stranger sowed; each bed bears the name of who planted it, players and adventurers alike.
- **First sight**: one white roof curled round a green glow.
- **Roles**: garden-mother (seeds, rimebell), snow-guide (the ways that are open), brewer (Alembic). A willow grows under the glass, in the snow: a withy from **Sallowmere**.
- **Kit lacks**: the joined roof with corners (large), ice panes, opaque and glowing (medium), trodden snow (small).

## 4. Side by side
| Town | Form | Roof, wall, accent | Edge | Night | Landmark | Custom | Cost |
|---|---|---|---|---|---|---|---|
| Hollin Cross | porch house | brown shake, log, berry red | hedge | red, in a tree | the Stayer | who leaves for where | medium |
| Sallowmere | loaf | straw thatch, withy, kingfisher | dyke, wattle | straw-pale, on water | the Willow Walk | plant your withy | medium |
| the Stockade | raft tent | pale hide, bark, leaf green | leafing stakes | one low fire | the Unlet Fire | a log before a word | small |
| the Landing | lamp loft on stilts | green-grey slate, grey oak, brass | rope, sea | a hundred gold, doubled | the Lampworks | the Late Lamp | large |
| Scorchwell | dugout | rose ash, char, ember | ash bank | orange, from below | the Steam Hall | boots off at the well | medium |
| Gullwick | hull house | red lead, limewash, yellow | drystone, strand | stacked windows | the Keel House | the gulls eat first | medium |
| Beaconhold | wall house, flat | flagstone, grey-gold stone, purple | the true wall | one high fire | the Tower | cut your notch | medium |
| Saltcote | mast house | wreck wood, salt, pink | brine | sea-green, low | the Great Pump | one stroke of the rake | medium |
| Harpstead | twin byre | turf, field stone, raw wool | drystone funnel | small white lamps, high | the Strung House | take a note | medium |
| Slagwatch | stack house | verdigris, slag glass, molten | its own houses | green panes | the Watchglass | your mould | medium |
| Rimegarth | long roof | snow, red log, mustard | snowbanks | a glowing ice roof | the Underglass | sow for the next one | large |

## 5. The order
| # | Town | Reason |
|---|---|---|
| 1 | **Hollin Cross** | 1.6 minutes from the capital, the middle of the open realm (`crowds.md` §4), dry flat ground, nothing large: it proves that a second town can have a face of its own |
| 2, 3 | the two open towns players visit most, **once measured**: C0's count, then two weeks of real visits after the crowd ships | not chosen here on purpose (ruling on `crowds.md`). Gullwick starts with drawn terraces and waits for nothing |
| 4 | **Beaconhold** (D4) | the capital's kit serves it; it needs no water and no height |
| 5-7 | the other open towns, by the same count | the Stockade is cheap at any time; the Landing gains by coming after Sallowmere (water by plan) |
| 8-11 | Saltcote, Harpstead, Slagwatch, Rimegarth | in the order their lands open, each ready before its land; if a threshold work passes half, that town jumps the queue |

Parked, for every town (D5): tide, evening drive, the pour, moving sails and stamps, the hedge to cut. Also shared by all, once: a lamp and pane colour by town (small), roofs' night outline (small), a sound bed by town (small each).

## 6. Hollin Cross, ready to plan (48 x 36; 1 character = 2 tiles; the middle is where the streets cross)
**First ticket, alone: the Stayer and its red lanterns, on the real ground, in a night picture** (zoom 1.25, 3D and `?2d`), read by the editor critic. If the tree does not name the town by itself in the dark, it is redone. No house is built before that.
```
t tt  t hh==hh  t tt t      T  the Stayer, trunk 3 x 3, crown ~9 tiles, with the porthole; a road board each side
tt t hhh..==..hhh t  t t    *  watchfire, muster    B  board    K  factor, first on the way in
t  hhoo...==..KKK.h  ===    I  the Wayhouse, 8 x 6, the largest porch; charcoal stacks behind
 thh.oo...==..KKK..h==      F  forge, facing the dead W road    W  workbench, open sawpit to its E
t h.IIII..==..B....==h t    A  the alembic's plot: a bare footing until the donation work is done
tth.IIII..==.TT...==.h      o  homes, 5; the two on the S stub are shut, holly on their roofs
 hh.IIII.===.TT..==..hh     :  dead roads, 12 and 16 tiles; the milestone ends the S one
th........=====.==....h     h  hedge, 2 thick; gaps N and E
::::::::==============      Chunk lines run along y = 0 and 16 tiles E: a street and the wagon yard lie
::::::::================    on them, no building does.
th........==......=====     Fire, board, factor and tree within 12 tiles of one another; people who set
th.FFFF...::.*.WWW...h      out pass the tree, then leave by the N or the E gap.
 h.FFFF...::...WWW...ht
thh.......::.........h t    Then, about 7 tickets: the plan; porch house; shake roof, hedge tint
 th.oo.AA.::..ooo....hh     (red glass came with the tree); dead roads and milestone; road boards (C8); lights and sound;
t hhoo.AA.::..ooo..hh  t    two residents' seats.
 t t hhhhh::hhhhhhh tt
```
