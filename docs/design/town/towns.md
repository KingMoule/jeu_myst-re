# The other towns: eleven hubs, eleven identities

World-builder, 2026-12-22. Reads with `README.md` (decisions), `map2.md` §2.8 and `layout.md` (the `TownPlan` format).
Ground facts below were read from the plan on the server's seed (1122): biome shares within 48 tiles, water, heights,
the side each road enters by. Numbers for rewards are proposals for the game designer; residents' names belong to `voice.md`.

## 0. What the real ground says (and the sketch did not)

| Hub (kind, land, band) | Ground within 48 tiles | Water, slope | Roads come in from | Neighbours |
|---|---|---|---|---|
| Hollin Cross (village, E, 13-17) | forest 53%, marsh 22%, thicket 15% | river 20 S and NW | N, NE, E only: nothing W or S | capital 1.6 min |
| Sallowmere (start, B, 1-4) | marsh 40%, meadow 20%, reeds 15% | lake 16-40 N to NE, mere 22 S, dry W | N, SE | the Drowned Barrow, 58 SE |
| Gullwick (start, C, 1-4) | heath 49%, meadow 23%, beach 14% | falls S to a strand (15-40), river mouth 22 W | N, SW, S | the Gull Caves, 47 SE; Beaconhold 98 tiles N |
| Sallowmere Stockade (outpost, D, 13-17) | bog 52%, marsh 40% | flat black bog on every side | E, SW | the Landing 1.4 min |
| Lampwright's Landing (village, D, 16-20) | woods 49%, bog 22%, sea 14% | open sea from 26 W, river NE | N, SE | the causeway to F, 229 NE |
| Scorchwell Redoubt (outpost, G, 30-34) | cinder 73%, ash 26% | a high saddle, lava pools round it | W, N | the Cinder Notch, 122 NE |
| Beaconhold (fort, C, 1-4) | heath 76%, meadow 20% | bare hill, still rising N | N, S, W, E: a true crossroads | the Smokestair, 160 N |
| Saltcote (village, F, 17-22) | salt flat 51%, scrub 36% | brine lakes 16 S and 40 W | N | the Sunken Steps, 114 SE |
| Harpstead (village, I, 27-31) | marsh 35%, moor 20%, river 19% | foot of the Fell: cliffs S and E, river W | N, E | the Fellstair, 124 E |
| Slagwatch (fort, K, 47-52) | slag 45%, lake 15%, sea 14% | a neck of land: sea 30 N, bay 14 S | E, NE only | Stillwater Hollow, 76 E |
| Rimegarth (village, J, 43-47) | pinewood 78%, frost 15% | frozen lakes N, falls W | N, S, SE | Harpstead 1.5 min |

- **Seven are woven today** (the first seven rows); the last four sit in F, I, K and J and open in that order.
- **The 3D ground is flat.** Elevation exists in the plan but `groundHeight` (`three/water.ts`) only knows tile kinds. A
  terrace or a mound must be faked (a facing wall and steps) or needs real height: §4, need 1.
- **`HubDef.size` must not change**: `lands.ts` places hubs by it, so a new size moves the town. A plan carries its own
  extent, and safe ground becomes the plan's outline + 3 tiles (today it is a square: 16 tiles each way, 12 at outposts).
- **Chunk lines**: a yard station must stand whole inside one chunk's ring today, so 6-tile bands stay free of them. A
  plan puts a street, a slip or a yard on the line instead of fighting it (done in §5 for the first two).

## 1. The method: from a land to a town

Answer in order, one sentence each. An answer that would fit another town is not an answer yet.

| # | Question | Gives |
|---|---|---|
| 1 | What does the **name** already promise? | the one-sentence identity |
| 2 | What does the **ground** forbid? (read the real one: water, slope, where the roads really enter) | the shape; which side is empty |
| 3 | What do they **live from**, and where is it done? | the biggest open space (never a default square), the sound |
| 4 | What lies around in heaps? They **build** with that. | walls, roofs, palette, foundations |
| 5 | What do they **fear**? | the edge (hedge, stakes, gate, dark street), the light at night, the custom |
| 6 | What do they **lack** and who brings it? | the trade, the door strangers use, a hook to another town |
| 7 | Who **passes through**, and why do they stop? | where services stand, the reason to return |
| 8 | What is here that is **nowhere else**? One thing. | the landmark, visible from the road before the first house |

Rules: the landmark shows from ~30 tiles; at most three dominant materials and one accent colour; services keep their
station, id and roof mark (`ART_DIRECTION.md`), only the body changes; watchfire, factor and board within 15 tiles of
where a rider arrives; a custom must be something a player can **do**, or that shows real state. Then fill a row of §3:
two towns may share two cells, never three.

## 2. The sheets

Sketches: about 1 character = 3 tiles across, 5 down, north up. `#` building, `=` street, `~` water, `^` rock, `%` bog,
`-` planks, a capital = the place no other town has. Hollin Cross and Sallowmere are drawn larger in §5.
### Hollin Cross • *the crossroads the forest is taking back* (E, plan 48 x 36)
- **Ground, shape**: a cross with two live arms and two dead ones: the roads W and S are swallowed by holly. Homes on them still face a road that is gone. **Afar, night**: one huge holly, dark even in winter, over steep mossy gables. At night red lanterns hang in it like berries.
- **Built of**: oak logs, shake roofs green with moss, stone sills; a clipped holly hedge for a wall. Near-black green, oak brown, berry red.
- **Only here**: **the Evergrudge**, tree and signpost at once: a board for each road, showing its real state (camp held, wagon out, wagon due). **Sound**: axes near and far, wood pigeons, cart wheels on roots. **Trade**: oak, hides; lacks potions (its alembic is a donation work). **Custom**: *pay the hedge*: whoever passes cuts one branch. A realm count: cut enough in a day and the dead arms show a few more stones.
- **Seats**: hedge-warden (the day's cut), wagon-caller (what leaves next, who wants company), charcoal burner (buys logs, tells of bandit smoke).
- **Return**: leave from here, with company, knowing the road. **Hook**: the milestone on the dead S arm counts miles to a town no map has; the same mason's mark stands on **Slagwatch**'s gate.
### Sallowmere • *the village that is still growing: its walls are alive* (B, plan 52 x 32)
- **Ground, shape**: a crescent on a dyke, its hollow side to the water, its back to the only dry meadow. **Afar, night**: a row of fat pollard willow heads between thatches low as haystacks. At night rush-lights float on little rafts along the slip.
- **Built of**: living willow woven into walls, mud daub, deep reed thatch, brushwood footings. Straw gold, silver green, mud brown.
- **Only here**: **the Willow Walk**, a tunnel of living withies: each newcomer's cutting is planted there. **Sound**: frogs, dry reeds, creaking withies. **Trade**: fish, reeds, baskets; lacks metal tools (copper) and stone of any kind. **Custom**: *plant your withy* on the first day. It grows by real days, also while you are away, and is drawn to its owner only.
- **Seats**: basket-weaver (fish traps, bait), dyke-reeve (what the water did, where the pike moved), ferry master.
- **Return**: your own tree, and the best early fishing. **Hook**: the oldest willow is a cutting itself; its parent grows where no willow can, in **Rimegarth**.
```
 GULLWICK                        STOCKADE                       LAMPWRIGHT'S LANDING
     # === ##                      %%%%%%%%%%%%%%                 ~~~~~   # #    # =
   ##  ==  #   #                 %%% !!!#!!!  %%%====             ~#-~-#--#--#   ==
  # ====## ==                   %% !##  =###!!====%%              ~~~|~~~|~~~|   =##
   ##   ======  #               % !#  F ====  !%%%%%              L--------------==###
  ~~=#K==   ##==              ====!!===  ## !!!%%%%               ~~~|~~~|~~|~    = #
  ~~---   .....=               %%%% !!!#  !!! %%%%                ~#-~#--#~~#%%   ==
  ~~--~ .strand.=              %%%%%  !!!!!  %%%%%                ~~~~   #  %%%%   ==
```
### Gullwick • *a town that slides down the heath into its boats* (C, plan 44 x 46, open to the SW)
- **Ground, shape**: a fan of three terraces, narrow at the heath gate (N), wide at the bottom, opening on the river mouth and the strand. **Afar, night**: upturned hulls for roofs, black, in tiers, and the tall boat-hoist. From the water at night: a lamp in every seaward window, stacked like stairs.
- **Built of**: tarred clinker boards, limewash, hull roofs, shingle footings. Black and white, one loud colour a door: the colour of that family's boat.
- **Only here**: **the Keel House**: the hearth burns under one whole ship turned over, ribs for rafters. **Sound**: surf, gulls, halyards on masts. **Trade**: fish, cliff copper and iron; lacks herbs, bread, wood. **Custom**: *the gulls eat first*: throw them the first fish of the day; where they gather is a real shoal.
- **Seats**: tide-reader (next low water), boatwright (jetty, planks), net-mender (bait, nets).
- **Return**: **the tide**, on the realm clock (about 12 minutes low in 48): it bares the strand, its pools and the short way to the Gull Caves. **Hook**: the Keel House is half a ship; the other half lies off **Saltcote**.
### Sallowmere Stockade • *stakes driven into a bog, that took root* (D, plan 32 x 26)
- **Ground, shape**: a lopsided island of brushwood and mud, two log roads floating to it. No street: one trodden loop between tents. **Afar, night**: a ring of spikes with leaves on them, a smoke that never stops. At night one low fire throws the stakes' shadows far over the bog.
- **Built of**: raw sharpened trunks, hides on poles, peat stacks. Bark, moss, wet black. It is Sallowmere's poor cousin: raw where that one is woven.
- **Only here**: **the Unlet Fire** ("nobody has let it go out"): a tally post counts the real days it has burned. **Sound**: newts drumming under the logs, peat hissing. **Trade**: reeds, mirewort, hides; lacks food and **dry wood**. **Custom**: *a log before a word*: feed the fire first. The realm's logs of the day set how well resting heals here.
- **Seats**: fire-keeper, reed-cutter captain (who is out, from real parties), log-roader (which path is under water, which camp is held).
- **Return**: the nearest bed to the deep fen; Murkmother's hunters muster here. **Hook**: one stake will not root; pulled up, it is an old lamp pole, and the lamp under it is warm. Its maker's mark is the **Landing**'s.
### Lampwright's Landing • *a hundred lamps so that nobody walks into the sea* (D, plan 54 x 34, half on water)
- **Ground, shape**: a fishbone: one long boardwalk from the last firm ground out over the water, houses on ribs, no two ribs alike. **Afar, night**: thin poles, strung lamps, one fat kiln chimney. At night the brightest town of the realm, twice: the water doubles it.
- **Built of**: sea-grey oak on stilts, fenslate roofs, rope rails. Slate blue, driftwood grey, lamp gold.
- **Only here**: **the Lampworks** at the root, and **the Late Lamp** (`L`) at the very end, kept for whoever is still out. **Sound**: water under boards, glass chimes. **Trade**: pike, mirewort, lamps; lacks grain, dawnpetal, clear glass. **Custom**: *the lighting*: each dusk the lamplighter walks out and the lamps come on behind them, one by one. Walk along and light one.
- **Seats**: lampwright (fills your lantern: a fen buff, once a day), pike-smoker, channel pilot (reads the fog: where the lampmoths swarm tonight).
- **Return**: alembic, pike, a filled lantern before any fen trip. **Hook**: the Late Lamp's blue pane never soots and nobody can make another; its glass came from **Slagwatch**.
```
 SCORCHWELL                       BEACONHOLD                     SALTCOTE
        , ,  A                          =                             =
     ^^#### ^                     ######=##T#                     Y # ==  # Y
   ^## ##  ##^                    #  ========#                     ## == ##
 ====  = W  ###>                  # =#########                  __|___==__#__|_Y
  =======  ###>                  ===#======#===                 |__|__|=|__|___|
   ^## ## ##^                     #########= #                  ~|___|_=_|__S_|
     ^^###  ^                     #==========#                  ~~|__|___|_|~~
        , ,                       ###=#######                    ~~~~~  ~~~~~~
```
### Scorchwell Redoubt • *a town dug in round the only water for miles, pointed at the enemy* (G, plan 36 x 26)
- **Ground, shape**: an arrowhead aimed NE at the Cinder Notch, open at the back where the road comes in. Buildings sunk to the eaves in ash banks. **Afar, night**: by day a white column of steam above low black angles. At night the town glows from below, through its grates.
- **Built of**: fieldstone, charred timber, ash heaped on the roofs. Soot, rust, bone. (Extends today's Scorchwell looks and lore.)
- **Only here**: **the Steam Hall** round the Steaming Well (`W`): kitchen, laundry and bath in one cloud. **Sound**: hiss, a deep gurgle before each blow, iron shutters. **Trade**: cinder, cobalt, scutes; lacks food, potions, news. **Custom**: *boots off at the well*: nobody asks how the ridge went before your feet are in the water.
- **Seats**: well-warden (rest buff), quartermaster of the line, letter-reader (the week's needs of the front, from real orders).
- **Return**: the line's quartermaster, fuel for beacons, the muster for the ridges. **Hook**: the well cools a hair each year; the same water runs in Stillwater Hollow, below **Slagwatch**.
### Beaconhold • *a road that must pass three gates* (C, plan 34 x 38)
- **Ground, shape**: a Z: the road up to the Smokestair is made to turn twice inside the walls, a gate at each turn. The E and W roads meet it outside. **Afar, night**: one tall square tower (`T`), seen from Gullwick's strand. At night one high fire, and streets kept dark so that eyes stay good.
- **Built of**: pale dressed fieldstone, lead roofs, oak gates. Chalk grey, warden blue, no other colour. The only town with a true wall.
- **Only here**: **the Tally Wall**: a notch for each one who goes past the line, struck off when they come home (real state, players and adventurers). **Sound**: a horn on the hour, boots, a flag. **Trade**: order, escorts, bars; lacks ashwood, cobalt, everything one eats. **Custom**: *cut your notch* before the stair, *strike it* on return.
- **Seats**: tally-keeper, gate captain (today's patrol up the stair), farrier-smith.
- **Return**: the patrol, tallies, the view of the line from the tower. **Hook**: one notch is forty winters old and freshly cut every spring; the hand that cuts it lives in **Harpstead**.
### Saltcote • *a quilt of shallow water with a few dry seams to live on* (F, plan 50 x 38)
- **Ground, shape**: a patchwork of brine pans, no two the same size, houses on the banks between. The only town whose middle is water you may not walk in. **Afar, night**: wind-pumps (`Y`) turning over a flat white land, cones of salt. At night low driftwood fires burn green and blue: the salt does it.
- **Built of**: salt brick, ribs and planks from wrecks, sailcloth. White, rust, the pink of old brine.
- **Only here**: **the White Store** (`S`): a long hall with walls of salt, where nothing ever spoils. **Sound**: rakes, sails, brine trickling. **Trade**: salt; lacks timber, sweet water, shade. **Custom**: *never step over a rake*: pick it up, draw one stroke, set it down.
- **Seats**: pan-master (rents you a pan), pump-wright (wind, planks), wrecker (what the last storm brought).
- **Return**: **your pan**: fill it, leave, rake it hours later; salt keeps food and sells inland. **Hook**: ten sacks a year go to **Rimegarth**, paid in advance by nobody alive, "for the wall".
```
 HARPSTEAD                        SLAGWATCH                      RIMEGARTH
    \   =   /   Y                  ~~~~~~~~~~~~~~~~                   ~ i i ~
  ()  \ = / ()    ^                   . i #|i  .                   #############
 ~  #  \=/  #  Y  ^^                   i## |#=======               ##  ,,,,,  ##
 ~  ()  =  ()  ^^^^                  # ==  G=====                   #  ,GGG,  #
 ~~  #  ==#     ===                   i##==|# i                     ##  ,,,  ###
  ~  ()  H  () ^^^^                    P # |i                          = ,,  ##
 ~~~   ^^^^^^^^^^^^                 ~~~~~~~~~~~~~~~                  ==      # ==
```
### Harpstead • *a place you find by ear* (I, plan 48 x 40)
- **Ground, shape**: a funnel: two long drystone walls bring the flocks down from the moor to a scatter of oval folds under the cliff. No street but the drove. **Afar, night**: humps of turf one takes for hills, and thin crooked posts on the rocks (`Y`). At night almost nothing: ember slits. One follows the sound.
- **Built of**: turf on drystone, antler, hide, wool-stuffed doors. Moor green, peat, undyed wool.
- **Only here**: **the Harp Hall** (`H`): strings from the cliff to its roof; the whole hall is the sounding box. **Sound**: the harp is the town: its chord follows the realm's hour, the bells of the flocks under it. **Trade**: hides, wool, trophies; lacks iron (and wire), timber, grain. **Custom**: *take a note*: each guest is given a string and hears it as they come in.
- **Seats**: harp-tuner, drove-mistress (calls the evening drive), antler-carver (trophies).
- **Return**: tannery and lodge; **the evening drive**: walk the flock home together, for hides. **Hook**: on still nights the harp plays a note none of its strings holds; the answer comes from the broken Windharp above **Rimegarth**.
### Slagwatch • *a cork in the neck of the world* (K, plan 40 x 42)
- **Ground, shape**: one thick wall across a strip of land, from the sea to the bay, one gate (`G`) facing E. The town leans on its safe side; nothing stands before it. **Afar, night**: a crooked rank of chimneys (`i`), never two of a height, one always smoking. At night dark, then a pour, and the sky goes orange for a breath.
- **Built of**: blocks of slag glass, iron plate, riveted seams. Bottle green, verdigris, black.
- **Only here**: **the Watchglass**: a lens of clear slag taller than a man, turned on the Unwatched. **Sound**: a stamp mill, slow as a heart; it stops before each pour. **Trade**: starmetal, cobalt, glass; lacks food, ashwood, sleep. **Custom**: *the first one goes back*: a smith's first bar of the day is thrown to the pour (`P`).
- **Seats**: pour-master (when the next one is), lens-keeper (where the elites walk now), rivet-wife (repairs).
- **Return**: **the pour** (a few minutes each hour: metal worked then comes out better) and the lens. **Hook**: letters rise in the cooling slag, the looping script of the cairns: someone melted bells here. One was **Sallowmere**'s.
### Rimegarth • *one long house wrapped round a garden* (J, plan 40 x 34)
- **Ground, shape**: a horseshoe with its back to the N wind: every home shares its walls with the next, one can cross town without going out. **Afar, night**: a single steep roof like a hull in the snow, seven smokes. At night the garden's ice roof glows from inside, and ice lanterns mark the way in.
- **Built of**: ironbark logs, tar, panes of clear ice. Dark red wood, snow, small shutters painted by whoever sleeps behind them.
- **Only here**: **the Underglass** (`G`): a green garden under a roof of ice: frostgourds, rimebell. **Sound**: hush; then a roof lets go of its snow. A kettle. **Trade**: rimebell, frostgourd, furs; lacks food, emberthistle, salt. **Custom**: *the unlatched door*: one door is never locked and a bowl is always full. Eat; leave something for the next (a real shared bowl).
- **Seats**: garden-mother (a bed under the glass), snow-guide (which way is open), bowl-keeper.
- **Return**: a garden bed, and to leave **warmed through** (cold ground slows less, for a while). **Hook**: a willow grows in the garden, in the snow: a withy from **Sallowmere**, planted by someone who said they would be back.

## 3. The proof that they differ

| Hub | Shape | Silhouette | Material | Colour | Light | Sound | Reason to return |
|---|---|---|---|---|---|---|---|
| Hollin Cross | cross, two arms dead | one giant holly | oak logs, hedge | dark green, berry red | red lanterns in a tree | axes, wheels | leave with company |
| Sallowmere | crescent on a dyke | pollards, haystack thatch | living willow, reed | straw, silver green | rush-lights afloat | frogs, reeds | your own willow |
| Gullwick | fan of terraces | hull roofs, boat-hoist | tarred boards, limewash | black, white, loud doors | stacked window lamps | surf, gulls | the tide |
| Stockade | lopsided island | leafing spikes | raw trunks, hide, peat | bark, moss | one low fire, long shadows | drumming newts | the bed nearest the deep fen |
| the Landing | fishbone on water | poles, kiln | grey stilts, slate | slate blue, gold | a hundred lamps, doubled | water, glass chimes | a filled lantern |
| Scorchwell | arrowhead, sunk | steam column | charred timber, ash | soot, rust | glow from below | hiss, shutters | the front's stores |
| Beaconhold | Z through three gates | one square tower | pale dressed stone, lead | chalk, warden blue | one high fire, dark streets | horn, boots | patrol and tallies |
| Saltcote | patchwork of pans | wind-pumps, white cones | salt brick, wreck wood | white, rust, pink | green-blue driftwood fires | rakes, sails | your salt pan |
| Harpstead | funnel and scattered folds | turf humps, harp posts | turf, drystone, antler | moor green, peat | ember slits, near dark | wind harp, bells | the evening drive |
| Slagwatch | bar across a neck | crooked chimneys | slag glass, iron | bottle green, verdigris | dark, then the pour | stamp mill | the pour, the lens |
| Rimegarth | horseshoe house | one long steep roof | ironbark, ice panes | dark red, snow | lit ice from inside | hush, sliding snow | a garden bed |

Closest pairs, checked: Stockade and Beaconhold (one fire each: low with shadows, high over dark streets); Stockade and
Sallowmere (willow both: raw, woven); Saltcote's pan, Rimegarth's bed and Sallowmere's tree (all wait for you: goods,
herbs, a keepsake; if one must go, the bed becomes shared). The capital keeps the mixed streets and every trade: **no
other town may have a paved market square**. Hooks link each hub to another one, and none gives before its slice ships.

## 4. What they need beyond the capital's kit and plan

| # | Need | Used by | Notes |
|---|---|---|---|
| 1 | **Raised ground**: height a plan may give to its own tiles, with facing walls and steps | 7: Gullwick, Beaconhold, Scorchwell (banks), Stockade (mound), Sallowmere (dyke), Harpstead, Saltcote (banks) | engine: view only (walking stays flat); steps of ~0.35, feet, shadows, clicks and decals must follow; `?2d` draws the facing wall. **Fallback**: the facing wall alone |
| 2 | **An edge that is not a wall**: hedge, stakes, bank, drystone, or nothing | 7: Hollin, Sallowmere, Stockade, Gullwick, Saltcote, Harpstead, Rimegarth | the plan's outline takes a style per stretch; open stretches allowed |
| 3 | **Local skins**: walls, roof and trim per hub for the same stations | 11 | `lookOf` already takes `site_station` keys; add roof patterns (thatch, shake, slate, turf, hull) to the one shared atlas |
| 4 | **Plan extent and safe outline** apart from `HubDef.size` | 11 | data and `safeAt`; without it nothing larger than the 32 square is safe |
| 5 | **Water by plan**: dig a slip or a pan, plank ways over water, stilts under a house | 5: the Landing, Sallowmere, Saltcote, Gullwick (jetty), Stockade (log roads) | `T.WATER` and `T.BRIDGE` exist; new: posts under a floor, a house on bridge tiles |
| 6 | **A landmark slot**: one large single model per town, merged, fades like a house | 11 | the Evergrudge, Keel House, tower, lens... one ticket each |
| 7 | **Lights by site**: colour and place of the town's lamps | 11 | same halo batch, a tint per site, no new light source |
| 8 | **A sound bed by hub** (two layers, one event) | 11 | sound designer; Harpstead's is the biggest |
| 9 | **A realm clock value** the server and clients read alike: tide, pour, drive, lighting | 4 | a pure function of realm time: nothing on the wire |
| 10 | **A small count per hub**, kept by the realm: hedge, logs, bowl, days burned, notches | 5 | one number a hub and a day; notches show names already public |
| 11 | Joined roofs, ice panes, moving parts (pumps, stamps, sails), smoke tint | 3-4 | last towns only |

## 5. The order

First what players reach first and what is woven; then what the last town just paid for; the four sealed lands last, each
**ready before its land opens**. If a threshold work passes half on the live realm, that land's town jumps the queue.

| # | Town | Why here | New needs it pays for | Size (swarm tickets) |
|---|---|---|---|---|
| 1 | **Hollin Cross** | the first other town for everyone from the capital (1.6 min); dry flat ground: proves the format cheaply | 2 (hedge), 3, 4, 6, 7, 8 | M: 8-9 |
| 2 | **Sallowmere** | a start: the first minute of some players | 5 (slip, planks), thatch, withies; dyke by fallback or need 1 | M-L: 10 |
| 3 | Stockade | small, close, reuses 2 almost whole | stakes, log roads, 10 | S: 5 |
| 4 | Gullwick | the third start; decides need 1 for good | 1, 9 (tide), hull roof | L: 12 |
| 5 | Lampwright's Landing | the best night picture of the realm; wants everything 2-4 learned about water | stilts, 9 (lighting) | L: 11 |
| 6 | Beaconhold | 98 tiles from Gullwick: the pair must contrast, so soon after | walls and gates (capital's kit), tower, notches | M: 8 |
| 7 | Scorchwell | already has a look and a lore; its players are fewer and older | ash banks (1), steam | M: 7 |
| 8 | Saltcote | land F opens first | pans, pumps, the player's pan | L: 11 |
| 9 | Harpstead | land I, second | turf, folds, the harp's sound, the drive | M: 9 |
| 10 | Slagwatch | land K, third | slag glass, pour, lens | L: 11 |
| 11 | Rimegarth | land J, fourth | joined roof, ice garden | L: 11 |

Each town ships alone: plan, skins, landmark, light, sound, two or three seats, its custom. Its hook is seeded as words
only when the quest behind it is planned. A small hub holds 12-16 buildings, fewer than the capital: same budgets.

### First: Hollin Cross (48 x 36; 1 character = 2 tiles, the hub's middle where the streets cross)
```
t tt  t hh==hh  t tt t      Real ground: forest all round, marsh E, river 20 S. Live roads: N, NE, E.
tt t hhh..==..hhh t  t t    Chunk lines: along y = 0 (so only the E-W street is there) and 16 tiles E (so
t  hhoo...==..KKK.h  ===    the wagon yard is there, open ground, no station).
 thh.oo...==..KKK..h==      T  the Evergrudge, 3 x 3 trunk, crown over ~9 tiles, faded over a player beneath it;
t h.IIII..==..B....==h t       a road board on each face; four red lanterns. The N road parts round it
tth.IIII..==.TT...==.h      *  watchfire: respawn, muster      B  board      K  factor, first on the way in
 hh.IIII.===.TT..==..hh     I  the Wayhouse, 8 x 6: the largest, two floors, gallery to the yard; charcoal
th........=====.==....h        burner's stacks behind it
::::::::==============      F  forge: its door still faces the dead W arm; ore cart outside
::::::::================    W  workbench: open sawpit on its E side
th........==......=====     A  the alembic's plot: a bare footing with a sign until the work is done, then the house
th.FFFF...::.*.WWW...h      o  homes, 5: two abandoned (shutters down, holly on the roof), on the S stub
 h.FFFF...::...WWW...ht     :  dead arms: road stones under bramble, 12 and 16 tiles, end in the thicket;
thh.......::.........h t       the milestone stands at the end of the S one
 th.oo.AA.::..ooo....hh     h  holly hedge, 2 thick, clipped inside, wild outside; two gaps (N, E), no gates
t hhoo.AA.::..ooo..hh  t    Walk: factor, board, tree and fire within 12 tiles of one another.
 t t hhhhh::hhhhhhh tt      Tickets: plan data; hedge edge; log and shake skin; the Evergrudge; road boards (state);
                            dead arms and stumps; Wayhouse; lights and sound; seats and the day's cut (count).
```
### Second: Sallowmere (52 x 32; 1 character = 2 tiles, the hub's middle at the `*`)
```
,,,,,,,,,,,//,,~~~~~~~~~~~    Real ground: lake N to NE, marsh E, mere S, dry meadow W. Roads: N, SE.
,,,,,Y,,,,//,Y~~~~~~~~~~""    Chunk line 8 tiles E of the middle: that is the slip, water, no station on it.
,,,,,,ooo//,FFF--~~~~~""""    /  the dyke lane: beaten earth, 3 wide, bends the whole way
,,,,,,ooo/,,FFF~~~~~~"""""    ~  the slip: dug 6 wide, ties the lake to the mere; floating rush-lights
,,,Y,,,,//,,,,,~~~~"""""""    -  plank ways: three, 2 wide, the only ways E      F  ferry master, jetty
,,,,HHHH/..VVV,~~~~""ww"""    H  hearth: the big thatch, 8 x 6, smoke through the reeds
,,,,HHHH/..VVV,~~~~""ww"""    V  vendor      K  factor      B  board      W  workbench, basket yard
,,,,HHHH/..B..,-----wwww""    w  the Long Weir: woven fences in the shallows, traps; fishing spot beside it
,,,,,,,//....*,~~~~""ww"""    G  the Willow Walk: 14 tiles of living tunnel, off the lane; a player's own
,,GGGG,/..KKK,,~~~~"""""""       withy shows at its mouth, only to them
,,G,,Y,//.KKK,,~~~~"""""""    f  the small field: E, over the planks, on drained ground
,,GGGG,,//,,,,,-----ffff""    o  homes: 4, no two alike, doors to the lane, a punt behind each
,,,,ooo,,//,WWW~~~~~ffff""    Y  old pollards: 6, two on the N way in, seen before any roof
,,,,ooo,,,//WWW-----//"""     Edge: none. The dyke bank on the water side, a woven knee-high fence on the W.
,,,,,,Y,,,,/////~~~"""//""    Walk: a new player starts at the fire: vendor, factor, hearth within 12 tiles.
,,,,,,,,oo,,,,~~~~~""""//"    Tickets: plan data; slip and planks; withy and thatch skin; pollards; dyke edge; weir;
                              Willow Walk; own withy (days since planting, one saved number); light; sound and seats.
```
Both keep today's stations and ids (Sallowmere: hearth, workbench, field, ferry, vendor; Hollin: forge, workbench, the
donation slot; each the factor, board and watchfire). **Open for the build plan**: need 1 (real height or facing walls:
decide before Sallowmere's dyke, at the latest before Gullwick) and need 4 (before anything).
