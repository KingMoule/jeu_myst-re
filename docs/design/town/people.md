# The people of Brindlehollow: uses, days, rules (game designer, 2026-12-22)

Second version, after the critics, corrected against slice A as built by ticket P1 (2026-12-22): `decisions.md` wins over this file, `ui.md` rules the card and the slates, `voice.md` the words, `layout.md` the spots. **Part I (§1-7) is slice B1**, to build now. **Part II (§8-10) is slice B2.**
**Fantasy**: I come back from the road with full bags, and the town knows me. **Pillars** 1 (a living realm), 2 (prices), 3 (paths feed each other), 6 (my time). **Owner**: "NPCs that are useful or will be useful for quests". **Loops**: draws on L1, L2, L4, L7, L8; feeds L1, L2, L4, L7, L8, L9.
**Read and measured** on a headless realm at v0.214.3 (320 adventurers, 133 online, one player standing by the well for an hour; then half an hour in the Vale). One run each, seed 7: orders of size, not promises. The numbers of §3 are from before slice A (the counters' line, the walk round the walls): P8 measures main again first.

**The one idea**: each resident answers *one question a player has on every visit*, from real state, with a button that does it. **The rule that keeps it honest (B2)**: a **state** (a price, an empty shelf, your own gear) may be told at any time; an **act** only when a body somebody could see did it at that counter.

# Part I. Slice B1
## 1. What a resident is
| Rule | Value |
|---|---|
| Not an adventurer | never in `s.agents`, the roster, leaderboards, guilds, the book, the world chat; no level, health, gear or purse; cannot be hurt, invited or whispered to |
| At a glance | trade clothes, the **tool in hand, never a weapon**; walks at 2.2 tiles/s (adventurers 4), never runs; stays inside the walls. Plate: a name with a space, the trade under it, no bar. The scroll shows at every zoom, even when names do not |
| One click | walk up; their card: the question printed, one line, at most 3 rows with a button each, then "Open the Forge" (`ui.md` §4). A click on a door opens the station at once, as today |
| The slate | the same rows in the station's own panel, at every hour. Kit's directions and the wardens' beasts are on the **Contract Board** (`ui.md` §5): nobody walks 48 tiles or waits for dawn |
| Homes | a click on a home names whose it is, from `seats.<seat>.home` |
| How many | 7 seats, 8 bodies in B1; Pell in B2; 15 seats at most (18 bodies). A seat gets a body the day it gets a use |

Code name `Townsfolk`, ids `tf_<seat>`, immutable. A seat (`SeatId`: `trader`, `vault_clerk`, `apothecary`, `smith`, `gate_wardens`, `courier`, `innkeeper`) is not a body: the plan's `seats` are keyed by body, the same word but for the wardens, `gate_warden_1` (Wilf) and `gate_warden_2` (Tib). `station` is a `Station.id` (`vault`, `contracts`), not a hub service (`bank`, `board`). **Not** `ResidentDef`: `data/realm2.ts` uses that word for authored adventurers.

## 2. The cast
Ressa, Pell, Haldric, Wynna, the wardens and Hilde are patrons (or theirs) who already post on the realm's board, with standing per player: the card shows it, and **they take their own notices by hand**. Patrons' gatherings are closed there: no line may lean on one.

| Seat | Question, and the answer | Button | Fed by | Loops | Later hook |
|---|---|---|---|---|---|
| **Trader**, Sabeth Crane | *What should I sell?* The 3 stacks in your bags with the most to gain: best bid, how many it takes, against the shop's price. **For crafters**: under a raw good, `as 6 Iron Bars: 198g` when a recipe you know makes it worth 10% more (product's bid less tax, other inputs at the lowest ask). The crafter's row walks the depth of the book (every bar and every bought input at its own price, tax off; only as many as the book takes). Leaves out what your quests want, what a notice or a Need wants **if bags and Vault can fill it**, and your **belt** (below) | Sell at the bid | book, history, your bags, your recipes | L7, L1, L2 | the Fair Day |
| **Vault clerk**, Linus Thrupp | *What do I already have that somebody wants?* Notices, Needs and quest steps your Vault and bags can fill now | Fetch it | board, Needs, quests, Vault | L8, L7, L2 | the box with no name (§9) |
| **Apothecary**, Dorcas Venn | *Am I ready to leave?* Up to 10 healing draughts and 10 meals fit for your level, **counted in bags and Vault, every meal of the game** (she buys only her own): count, total, then yes. A short purse buys what it covers, draughts first | Fill my belt | asks, the day's fair price (§6), your bags | L4, L2, L7, L1 | the green lamp |
| **Smith**, Hilde Toll | *What should I wear next?* Your weakest slot, the best piece for it you can pay for, the one you can make | Show it / Make it; Repair all | gear, durability, listings, recipes | L4, L2, L7 | the cracked bell |
| **Gate wardens**, Wilf and Tib | *What is out there?* Named beasts of the open lands: up, fallen, due back (last 10 minutes only), direction, distance. More than 5 levels over you: `Too strong for you yet` in red, and a warning in place of the call (the pin stays) | Pin the way | regional elites' timers | L4, L15 | the gate that sticks (§9) |
| **Courier**, Kit Arley | *Where do I find it?* The nearest open grounds that have a good (what your current goal lacks comes first, then quests, notices and recipes), by road, with their level. Grounds more than 5 levels over you are marked and come last | Pin the way | the plan's districts and nodes, roads | L1, L4 | the long way round (§9) |
| **Innkeeper**, Mother Ressa | *What's in the pot?* The common pot (§6) | Put in / Eat | what was really put in, by whom | L1, L9, L4 | the twenty-third cup |

**The belt**: up to 10 of the best fitting draughts and 10 of the best fitting meals in your bags (fitting: your tier, one below, or higher). Sabeth, Ressa and the marks' `Give` leave them alone. What your quests and your current goal need is never offered as a gift.

**Tools (for `kit.md` §6; `TradeTool` in `src/data/townsfolk.ts`, one a body)**: Sabeth scales; Linus keys; Dorcas pestle; Hilde hammer; Wilf lantern; Tib book (the tally, chalked); Kit satchel; Ressa ladle; Pell book. Later: Haldric hammer in wood colours; Nan hoe; Odile book (her catalogue); Una plumb line; Wynna lamp pole; Abel lantern, unlit; the three children nothing. `cane` is not needed: Gunnel has no body.

**The rest**: Pell, B2. Then Haldric (*What is worth making?*), Nan (*Who minds my rows?*), Odile (*Would you swap?*, 3 spare curios for one you lack), one at a time, each when the one before is used. Wynna and the children, slice C. Una with the works that need fittings, Abel the day the Stair opens. Josse, Gunnel, Vesper, Mabry Stott: names, no body.

## 3. Only what happened is told
**What the code does today.** Each online adventurer has a body on the map (`realm/folk.ts`) and a book-keeping step every 120 s (`Sim.coarseStep`). Within 64 tiles of a player the body is *live*, and its blows and nodes are real. **Everything done in town is still booked by the step, wherever the body stands**: repairs anywhere under 60% wear, a visit to the Post on every other step even from a swamp, crafts while still walking to the bench, and for a body idling in the square a hunt it may die in. The craft bench is drawn at random; a step's crafts are spread over four benches or more in 6 steps of 10 (31% at the first one).

| In one hour, measured today | Player by the well | Of these, done by live bodies |
|---|---|---|
| Arrivals at a spot in town | 542 (200 to craft, 246 to trade, 95 to rest) | all; 24 bodies stand in town on average |
| Crafts | 10,559 | 7,592 |
| Post visits | 1,638 far + 366 live, **+246 at live arrivals** | 612 |
| Repairs | 36, for 1,692 g | 6 |
| Deaths | 67 (and 25 in the half hour in the Vale) | **0 by a real blow** |

**The decision.** A *town body* is live **and** its errand's spot is inside the outline. Its step no longer does counter work: it **owes** it, step by step, and pays at the counter. Same dice tables, same step length, same number of steps: only the moment and the place move. The same goes for a live body on its way out to a hunt while it is still inside the outline: its step waits until it is through the gate (P8).

| Act | Town body | Far body, or live in the wilds |
|---|---|---|
| **Craft** (errand `craft`) | the bench is chosen by the recipe they would make (`pickRecipe`), not at random. Steps while walking are owed and booked on arrival, one by one; at the bench, booked as today. Only crafts **of the station they stand at** may be told; the step's other crafts are booked, silent | as today, silent |
| **Trade** (`tradeAtPost`) | owed; paid on arrival at the Post, at least once (today's arrival trade), at most 3 at a time. Owing after a bench or a rest, they pass by the Post before they leave. In the wilds a step's visit is silent, seen or not | as today, every other step, silent |
| **Repair** | **for every adventurer, far or live: on arrival in town**, any piece under 75%, at the Forge as their first stop (as the solo town does). Out of the step, but for a net under 35% | the same rule on arrival, silent; so a player's presence changes nothing |
| **Give and eat** (new, §5-6) | on arrival at the Hearth, the Forge, the Post or the gate | never |
| The step's own act for one who trades or rests | owed; booked when they leave town, at most 3 kept. Nobody hunts, wears out or dies while standing in the square | as today, silent |
| Upkeep, mending kits, ties, sessions, guilds | as today | as today |

- **Stops**: an errand in town has its counter and at most two more (Forge if worn, Hearth, a mark, Post if owing), 8 to 15 s each. Benches keep their 120 to 420 s.
- **The counters as built** (`folk.ts`): 3 at a counter, 3 more in line for a minute at most, and whoever finds no room does the errand at a meeting spot (`Body.apart`). Such a body **pays what it owes there, at arrival, silent**: it has no `at`, writes no news, gives nothing. Nobody waits longer than today and nothing is lost to a queue. A **crafter** who stands there goes up to the bench as soon as it has a place and nobody is in its line, for what is left of their time (45 s at least), and is then like any other at that counter. A **stop** never waits: no place there, and its business is done unheard as they pass (a gift is tried once more on their way out, then stays in the bag). A trader brings a gift to its counter **before** the Post, or it would be sold; everybody else after their work.
- **Nothing is lost**: what is still owed when an adventurer logs off, dies, stops being live, walks out of the gate or throws an error is booked at once, silent, once. Before the realm's **last** save (a stop) everybody pays (`folk.payAll()`); not before each save: the realm saves every 60 s, and paying each time would leave nothing to do at a counter. A crash loses a step or two of some twenty people, as it loses the last minute of everything.
- **Why the economy should hold** (P8's test decides): crafts and self-chosen acts are the same calls with the same seconds, later by a minute or two. Post visits come out between 2,004 (nobody watching) and 2,250 an hour (today, watched): the extra trades a watching player causes today shrink. Repairs cost in proportion to the wear, so repairing at 75% instead of 60% means more bills (about 58 an hour) of the same total. No new gold, no gold gone.
- Solo is untouched: every branch asks `this.folk` first.

**What reaches the residents**: `gs.town.news`, the last 8 rows of the last 10 minutes, [id, time, kind, names]. Written only by a town body at a counter, a live blow, or a player's own public deed.
| Kind | When | Cap |
|---|---|---|
| `craft` | a rare or better piece at the Forge (Hilde); a draught of tier 3 or more at the Alembic (Dorcas) | one a minute |
| `gave` | something into the pot (Ressa) or to a mark (its keeper) | one per 60 s |
| `beast` | a named beast fallen, by whom | all |
| `fall` | an adventurer killed by a real blow | one per kind of beast per 10 minutes |
| `mark` | a mark mended, or worn again | all |

A gift has one way in for everybody, `giveToTown` (`townnews.ts`): P5's rules, the `gave` row, and when the mark turns `markTurned`: the `mark` row and the realm's one line, whoever gave last. A player's op and an adventurer at the counter both call it, and share the caps. A mark turns **whole** when it is whole for the first time (its givers are named), later when it goes from worn to sound (only the one who gave last is named: the names kept are the first mending's), and **worn** in the minute's tick, which calls `markTurned(g, id, 'worn')`. Falls by a real blow are **rare** (none in 90 minutes measured), so Dorcas's "several fell to one beast" goes, and Ressa's "someone fell" will be a rare treat. States need no row: prices, empty shelves, `heads` at the Hearth, guild chests, camps, season, hour. Your own last act (repair, brew, sale) is remembered by your page until you reload.

## 4. Their day
The town's day is 36 minutes of wall clock (`render/daylight.ts`): Dawn 4.7, Day 17.6, Dusk 5.4, Night 8.3. Spots are the plan's `seats` (offsets from the middle).

| Seat | Dawn and Day | Dusk: one errand, then supper | Night | Greyrun (rain), Day and night watch |
|---|---|---|---|---|
| Sabeth | among the stalls (-12,-2) | carries her scales to the Vault (-8,-13) | home | (-13,-3), under the Post's eave |
| Linus | the Vault's step (-12,-14) | **tries the locks**: Vault, Post, General Goods, Forge | home | (-13,-14) |
| Dorcas | the Alembic (13,-12) | walks to the green lamp (-13,26) | home | (14,-13) |
| Hilde | Bell Yard (14,-2) | listens to the bell (18,-3), then the Hearth | home | (14,-3) |
| Wilf and Tib | Bridge Gate, either side of the gatehouse door (44,-2), (47,-2) | Levels Gate, one lantern | **on watch**, Bridge Gate | (45,-2), (47,-2), under its eave |
| Kit | Cartmarket, Axle Street, Well Square, a third of the day each | the Hearth, first there | Well Square, (-3,0): a newcomer always finds one | (-17,-3) |
| Ressa | the Hearth's door (-5,15) | the same, counting heads | **up late** | the same |

- **Hours never close a service**; the longest wait for a face is 8.3 minutes. Each starts 0-40 s late (hash of the seat, so the wardens go together). Home = indoors: not drawn, not clickable, the window lit.
- Checked on the plan (`tests/townsfolk.test.ts`): every spot is open ground inside the outline, none a door or a stand; the longest walk is 41 s (the wardens). **On a service's front row**: Linus (work, rain, two of his four locks), Dorcas at work, Ressa, and in the rain Sabeth, Hilde and Kit.
- **Events that move them** in B1: the first Dusk of a season, all at Well Square; a mark or a Waystone course finished, the Dusks of that `realmDay` beside it (the Waystone: before the Mason's Yard). Nothing else. The server says so in one field, `gather`, an offset it changes only as a Dusk begins; each stands on their own tile round it.

## 5. The town remembers (B5)
Three shared marks. Nobody is told to mend them: they are seen broken, and their keeper's card has a fourth, thin row, `The gate's hinges: 14 of 48 bars`, `Give`.

| Mark | Keeper, at | Takes | Whole at | First day | What everybody sees: broken / worn / sound |
|---|---|---|---|---|---|
| `gate`, the Bridge Gate's hinges | Hilde, the Forge | Iron Bar (36 g) | 48 bars (1,728 g) | 0, broken | the leaf hangs from one hinge, propped by a beam / both hang, rusty, one ajar / straight, new iron bands |
| `awnings`, the stalls | Sabeth, the Post | Rough Hide (7 g) | 120 hides (840 g) | 40, worn | bare poles / patched and faded / whole, in colour |
| `lamps`, the street lamps | the wardens, Bridge Gate or the Contract Board | Tallow Taper (18 g) | 60 tapers (1,080 g) | 20, worn | lamps at services only burn / two in three / all 33 (the green one always: it is not the town's) |

| Rule | Value |
|---|---|
| Looks | sound above two thirds of whole, worn down to a third, broken under it; **broken exists only before the first mending** |
| Wear | none before the first mending. Then 1/30 of whole per `realmDay()` **on which at least one player was in the realm**. Whole to worn in 10 such days, to the floor (one third) in 20; never lower. A realm nobody visits does not wear, and no one player's absence is counted, named or mentioned |
| Players | any quantity, up to what is missing (never your quests' or current goal's goods, nor your belt). 10 standing per 100 g of goods with its patron: Bellfounders (gate), Quartermaster (awnings), Wall Wardens (lamps). A notice for the same goods gives as much standing **and** gold, so a mark is a gift, not a farm. Whole takes nothing |
| Adventurers | town bodies at that counter: 2 hides or 1 taper from their own bags (74 and 30 of 542 arrivals carry some); 2 bars bought off the book at 1.25 x average or less, by those with 600 g or more (none carries 6 bars). At most **a third** of a first mending, then at most **half** of each day's wear (saved up to a sixth of whole: the gate wears 1.6 bars a day and a gift is 2). So a living town slows the wear, and only players mend |
| Names | the first mending keeps up to 8 names (24 while it lasts), most given first, players and adventurers alike, read on a hover of the thing |
| When it turns | one realm line, one `mark` news row, the look changes for all at once; the keeper and the crowd stand by it that day's Dusks. It gives no power |

## 6. The common pot, and Dorcas's price
**The pot (B4)**: raw fish, crops and plain meals go in at base value; 24 points make a bowl; it holds 40 bowls. A player eats one bowl a `realmDay()`, giver or not: `boon_commonpot`, +3 health a second for 20 minutes. An adventurer with over 12 of a food (222 of 542 arrivals) puts in 2, one time in four, at most once in two hours; **only givers eat**, one bowl a gift, and **only while more than 20 are left**: the lower half is for players. It moves only while somebody is in town to see it. Expected: ~55 gifts and ~30 bowls an hour, from empty to half in about 40 minutes.
**Dorcas's ceiling (B9)**: the book keeps two hours of trades, so a day's average must be kept: `fair[mat]` for the draughts and meals she buys for you (ten or so), moved once a minute towards the last hour's average by 1/1440 of the gap. She never pays over 1.25 x fair, nor over 3 x base value, nor over General Goods. The total is shown first; the op carries it and is refused if it rose.

| Ledger | Size |
|---|---|
| `matOut.pot` | a sink of ~800 g of cheap food an hour at most, against some 290,000 g an hour of income in the realm |
| `matOut.marks` | 3,648 g of goods for the three, first time; then ~120 g a day |
| Gold | **no faucet at all in B1**. Dorcas and Sabeth move real orders, with the book's tax; Hilde's repairs cost what General Goods asks |

| Exploit tried | Answer |
|---|---|
| list a draught at 10,000 g; wash trades to lift the average | the three ceilings; a day's memory: an hour of false trades moves it 4% of the way |
| dump goods on a mark for standing | whole takes nothing; a notice pays better |
| stuff the pot with minnows | a name on the slate, nothing more |
| everyone told to sell the same good | bids are used up as they fill |
| camp beasts by the board | no time is ever given |
| fetch while a rival fills the notice | the goods are in your bags, nothing is lost |

## 7. On the server, and B1's tickets
| Question | Rule |
|---|---|
| Where is she? | `whereIs(town, body, wallMs, season, gather)`: pure, from the plan's spots and the town's own ways (`townways.ts`, already there: no new path search), kept after the first ask. Server and page run it: **0 bytes, 0 work a tick** |
| Whose clock? | the server's: `welcome` gains `wall`; the page keeps the difference and `g.wallClock()` uses it. (Today a wrong PC clock shows another hour than the realm judges.) |
| `gs.town`, shared, frozen, made at most once a minute (news and pot at once) | `TownWire` in `townkit.ts`: `beasts` [id, 0/1/2], `pot` [points, last 5 givers], `marks` [id, points, stage, names], `heads`, `news`, `fair`, `gather`; in the snapshot only (~2.5 kB) `grounds` {good: up to 3 [district, x, y, band, tiles by road]} and `haunts` {beast: [x, y, level, tiles by road]}. **Not `GameState.town`** (another shape): it is never copied into `g.s`; both sides read it with `townWire(g)` and set it with `setTownWire`. Target: under 60 B/s a player |
| Saved with the realm | `GameState.town?: { pot: { pts, by }, marks: { [id]: { pts, first?, names, npc } }, day, fair }` (`TownSave`), under 1.5 kB. Saved per player: `PlayerState.town?: { bowl: day }`. Optional, with defaults: no `SAVE_VERSION` bump, `sanitizeTown` on load, an old-save test. **Not saved**: places, hours, lines, answers, news, what is owed (paid before the last save, at a stop: §3) |
| Daily | always `realmDay(g.now)`: 86,400 s of the realm's own time, which is real time while the server runs; the page says how long is left |
| Two players, one resident | each their own card; shared goods go to the first op, the last bowl too |
| Errors | a throw in the pot, the marks or a card rests it a minute (`part`) |
| Solo, hubs without a plan | nothing |

**Tickets.** Slice A is merged first (its `folk.ts`, `game.ts`, `server/realm.ts` and `renderer.ts` included). No two tickets of a wave share a file. Every ticket: `npm run build`, its own tests, both views start.

| # | Wave | Title | Who | Files |
|---|---|---|---|---|
| P1 | 1 | Skeleton | **specialist** (gameplay) | new `src/data/townsfolk.ts`, `src/game/townkit.ts`, `src/game/townanswers.ts` (index), `src/game/townanswers/common.ts` (shared, done: nobody edits it), `src/data/townlines.ts` (the banks, all typed), `src/game/realm/folkkit.ts`, `worldlike.ts`, `state.ts` (types), stubs of every new file below with its `it.todo` tests |
| P2 | 2 | Where they are | builder | `src/game/realm/townsfolk.ts`, `tests/townwhere.test.ts` |
| P3 | 2 | Answers: trade | builder | `src/game/townanswers/trade.ts` (`sabeth`, `priceEvents`), `tests/townanswers-trade.test.ts` |
| P4 | 2 | Answers: gear and road | builder | `src/game/townanswers/gear.ts`, `.../road.ts`, `tests/townanswers-gear.test.ts` |
| P5 | 2 | Pot, marks, fair price | builder | `src/game/townwork.ts`, `tests/townwork.test.ts` |
| P6 | 2 | A pin on a ground | builder | `src/game/realm/guide.ts`, `tests/guidepin.test.ts` |
| P7 | 2 | The words | builder (it holds the choice of a line) | `src/data/townlines.ts`, `src/game/townvoice.ts`, `tests/townlines.test.ts` |
| P8 | 3 | **Acts at the counter** | **specialist** (gameplay) | `src/game/sim.ts`, `src/game/realm/folk.ts`, `src/game/realm/folkkit.ts`, `tests/townacts.test.ts` |
| P9 | 3 | Save, wire, clock | **specialist** (engine) | `src/game/state.ts`, `src/game/save.ts`, `src/game/realm/townview.ts`, `src/game/realm/wire.ts`, `src/net/realmview.ts`, `server/viewer.ts`, `server/realm.ts`, `server/realmws.ts`, `server/realmdocs.ts`, `tests/townwire.test.ts` |
| P10 | 3 | Ops and the click | builder, reviewed by gameplay | `src/game/ops.ts`, `src/game/game.ts`, `src/game/repair.ts` (`playerRepairAll` asks for General Goods within 3.5 tiles), `tests/townops.test.ts` |
| P11 | 3 | Bodies and three marks drawn | technical artist, then builders | `src/render/weapons.ts`, `src/render/sprites.ts`, new `src/render/townsfolk.ts`, the kit's gate, awning and lamp files |
| U4 | 4 | The card, plates, scroll, home names | builder (`ui.md`) | as `ui.md`; it alone edits `renderer.ts` |
| U5 | 5 | The slates | builder (`ui.md`) | as `ui.md` |
| P12 | 5 | The town lived in | builder, then `qa-tester` | `tests/townlife.test.ts` |

**The skeleton rules wave 2** (P1, done): each function to write stands in its file with its exact rule above it; where a paragraph below is shorter, the comment in the file is the rule. A builder edits the files of its row and nothing else, turns the `it.todo` of its test file into tests, and changes no exported signature.
**P1.** `src/data/townsfolk.ts`: `TOWNSFOLK: Record<SeatId, { id, name, trade, place, question, bodies: { key /* of plan.seats */, name, tool }[], station, patron? }>`, `MARKS`, `POT_TAKES`, `FAIR_MATS`. `src/game/townkit.ts`: `TownSave`, `PlayerTown`, `TownWire`, `NewsRow`, `PriceEvent`, `CardModel` (with `mark?`, a keeper's fourth row, and `facts`, what is true for the words), `CardRow`, `CardOp`, `Owed`, and the numbers. `src/data/townlines.ts`: `LINES[seat][trigger]`, one bank a number of `voice.md`'s table, with the slots a fact must bring. `townAnswer(g, seat, now): CardModel`. Worked example: `linus` in `townanswers/trade.ts`, with its tests.
**P2.** `whereIs(town: Town, key, wallMs, season, gather?, out?): { x, y, moving, fx, fy, home }`, offsets from the hub's middle tile; `seatNear(town, x, y, r, wallMs, season, gather?): SeatId | null`. *Tests*: 36 minutes at 1 Hz in the four seasons: always on open ground inside the outline, standing never on a door or stand tile (they walk over some), no jump except in or out of a home; the same answer in any order of asking; everyone back at work one minute into Day.
**P3.** Sabeth (order by gain over the shop's price; the crafter's sub-row; quest and notice goods left out) and `priceEvents` (what moved, for the bubbles). Linus is done. *Tests*: bids 5, 9, 2: order, quantity, total; ore against bars above, below and at the 10% line, down a thin book, and with a recipe not yet known: no sub-row; a notice bags and Vault cannot fill holds nothing; the belt is left.
*Two rulings (P8, to build)*. **1. Every number is one the action would really give**, so the sub-row reads the depth of the book, as the sale's own number does. For `times` crafts: the product's units are sold down the bids of others, best first, each at its own price less the tax; the units of every other input are bought up the asks of others, cheapest first, each at its own price; nothing is taken from the player's bags or Vault. If the bids do not take all the product, or the asks do not hold all of an input, try fewer crafts (`times - 1`, down to 1), and at none pass the recipe over. The 10% test compares with what the raw goods **of those crafts** bring at the row's `net`; between recipes and numbers of crafts, the largest worth wins, a tie by fewer crafts, then by recipe order. The label says that number: `as 3 Iron Bars: 99g`. *Tests*: bids 30 x 2 and 10 x 5 for a product: six made are worth 2 x 30 + 4 x 10 less tax, never 6 x 30; an input with 3 units on the book: never a number for 4. **2. A good is in `priceEvents` once.** With no sell order left it is `none`, never `up` or `down`: a price nobody can pay today is no news, an empty shelf is. `price` and `was` stay in the event. *Test*: a good that rose and has sold out: one event, `none`.
**P4.** Hilde, Dorcas (`beltPlan`, which P10's op makes again), wardens, Kit, Ressa; `beastRows`, `lacksOf` and `groundRows` are shared with U5. Beasts, their haunts and the grounds are **read from `townWire(g)`**: nothing here asks the map or a road. *Tests*: an empty slot comes first; nothing dearer than the purse is offered (Dorcas: the basket the purse covers, made again the same by the op); an ask over any of the three ceilings is never counted; an empty book: an honest line, no button; a beast row never holds a time.
Hilde offers only what the player can equip now (`equipReq`, as the equip action), bought or made; else no button and the honest line.
A full pot: the give row reads `The pot is full.` and has no button.
**P5.** `newTown` (done), `potGive`, `potEat(save, mine, day)` for a player, `folkPot` for an adventurer (gives, then eats: the only way they eat), `markGive(save, id, n, name, folk, day): number`, `markWear(save, day)` called only while a player is in the realm, `stageOf(id, pts)`, `fairStep(save, avg)`. Pure, no `Game`. *Tests*: adventurers never bring the pot under 20 bowls, nor eat without giving; two bowls in a day refused, given the next; the gate from 0 to 48 with adventurers trying all the time: 16 theirs at most; from whole, 10 played days: worn, 40: still the floor; days without a player: unchanged; whole takes 0.
**P6.** `setGround(at: { x, y, name, band } | null)` on `Guide` (typed in `worldlike.ts`); `pin.ground` marks it, `hub` is ''; hub targets as today, kept under it and back when it ends, within 6 tiles. The pin is the page's own object. *Tests*: leads by road; replaced, removed; two guides never mix.
**P7.** `fill`, `lineFor(seat, facts, hash, last3, player, above?)`, `bubbleFor`, `greet` (the page's memory), `newsFacts`, `priceFacts`, `homeLine`; the two other marks and the homes typed in `townlines.ts`. The banks are typed already, copied by script from `voice.md` and checked. *Tests*: 95 characters at most once filled; no template matches `CLOSED_TALK`; nothing true: null (a nod).
**P8. The delicate one.** `FolkLink` gains `news`, `holds(a, kind): boolean` (a town body not yet at the counter that act needs) and `owe(a, kind)` (typed as optional in the skeleton: drop the `?`); `Sim` gains `benchFor(a): Station['id'] | null` and `payOwed(a, kind, n)`; `Body` gains `owed`, `stops`, `at?: Station['id']`. Today `Folk.benches` keeps only tiles, not which station a counter is: it must. `benchFor` may answer `yard` (a mason's recipe), which `BENCHES` lacks: add it, or a mason's crafts are never at a counter. A body `apart` pays at its spot, silent (§3). "Inside" is `insideTown`, not `inTown` (the safe square). In `coarseStep`, with `folk` only: act, trade and repair go by §3's table; the 0.5 roll for trade stays where it is. `craftOnce` and `craftMany` tell `folk` the station, which writes news when it is `body.at` and the body is live. `agentDie` (live blows) writes `fall`; `abstractAct`'s death writes nothing. Gifts go through P5. A named beast's fall comes from the `act` event (`kill`, `regional`). *Tests*: six hours, three seeds, with a player by the well and with none, against main: crafts and repair gold within 10% on average, Post visits within 15%; no town body dies, wears or gains fight xp while in town; a town body on its way to a counter crafts, trades and repairs nothing; a forced coarse death, craft and repair of a far body leave `news` empty; a rare piece made at the Workbench by somebody standing at the Forge tells nothing; log-off, error and walking away pay what is owed, once; solo's simhash unchanged.
**P9.** As the table above. `src/game/realm/townview.ts` makes `TownWire`: beasts from the regional elites' timers, `grounds` and `haunts` once from the plan and its roads (server only: a page's bundle must not get it), `gather`, `heads`; it calls `markWear` and `fairStep` once a minute, the first only while a player is in. `sanitizeTown` mends a save by `newTown`. *Tests*: every ground named holds the good in a **woven** land (Greyfell's nodes, 294 tiles off, are unreachable); an old realm save loads, and saves without `town` until first use; a restart keeps pot, marks, names, fair; the page's clock 2 hours wrong: the same `whereIs` as the server within 0.1 tile; 16 clients for 10 minutes: under 60 B/s each, tick p95 + 0.02 ms at most; no key names another player's bowl or bags.
**P10.** Seats are looked for (`seatNear`) after a door tile and **before** a front row (§4 lists who stands on one). The boon's row is in `BOONS` already. Ops and their arguments as `CardOp` in `townkit.ts` lists them: `townSell`, `townFetch`, `townBelt`, `townRepair`, `potGive`, `potEat`, `markGive`, all `at` the person or the station, 4.5 tiles. *Tests*: each op from the card, and from the slate at Night with everyone home; 4.6 tiles from both: `range`; a total that rose is refused, nothing taken (`townBelt` [total] and `townRepair` [total] alike; a lower bill is what is paid); the last bowl to one of two in the same tick; selling and buying create no gold.
**P11.** `HeldKind` (`render/weapons.ts`) has weapons and gathering tools only: the eight of `TradeTool` are to add. Within README 7's budget; stages swap without a shader compiled in play. **P12.** One hour, player by the well: at least 20 repairs at the Forge, 40 `gave` and 3 `craft` rows; no news row without a body within 3 tiles of its counter at that moment; no resident silent for lack of a state line; diag prices within today's band.

**Watch after release** (card opened, button used, by seat): a button used by under 1 visitor in 4, or a seat not reopened within 3 days, is changed or loses its body. Draught and meal prices up at most 25%. The gate mended within two weeks, or its number halves.

# Part II. Slice B2
## 8. Supper, tally, parcels, Pell
| Thing | Rule | Numbers |
|---|---|---|
| **Supper at dusk (B11)** | when Dusk begins, adventurers in town who gave since the last supper walk to the Hearth, 12 at most, and sit down there (their bowl is the one they had as they gave: no new cost). A minute in, Ressa reads the names, two to a bubble, three bubbles at most (a player's name too: they gave in public). **The evening shows the pot**: 24 bowls or more (4 over what adventurers leave on their own: it takes a player's gift, QA 2026-12-22), all tables lit and full; 5 to 23, half; under 5, two givers at most, one lamp, and one line without reproach. Nobody who gave nothing ever sits | a player who gave, is within 10 tiles of the door as the names are read and **has not had the day's bowl** gets it for 40 minutes instead of 20 (a Dusk comes every 36 minutes, some 40 a realm day: the realm day holds it, not the Dusk). No new cost: the same pot, the same bowls |
| **The tally** (wardens; on the board too) | 12 kills of one **common kind** (never a named beast) of one of the four nearest that live at your level in an open land; a kill counts from 5 levels under. **Above the open lands**: the tally is of the highest level three kinds still serve (53 today: golems, imps, raiders) and pays by that level, whoever hunts | 4 g x the tally's level + 10 standing: 80 g at 20, 200 at 50, 212 at most. A beast's own gold grows as fast (12 g at 20, 30 at 50), so it is never more of a night's hunting than at 20. One a `realmDay()`, two kept. `goldIn.tally`, the only faucet: 80 g a day at level 20 |
| **Parcels (B7)** | a **named adventurer** at Kit's side pays the fee when they hand it over; it is escrow, saved with the parcel, paid to who delivers, given back after a `realmDay()`. At most 3 waiting, first come. Return bags: half fee, from an adventurer too | 10 g + 0.08 g a road tile (Hollin Cross 41, Scorchwell 83, Gullwick 152). Senders own 600 g or more: a third of arrivals. Three a `realmDay()` a player; only through lands within 5 levels, and when none waits for the easiest hub (Sallowmere, level 8) the next is for it. A bag back is in hand at once and costs nothing to drop. Seven hubs, from 41 to 152 g. **No gold from nothing** |
| **Pell** | *Am I close?* For a running riddle you name a place, an hour, a thing: how many are right, never which | first of the `realmDay()` free, then 2 Dim Essence (`matOut.weigh`) |

Saved in B2: `town.parcels`, `town.sent`, `town.supper` (givers since the last), `town.pot.{ players, day }`, `town.marks[id].last`, `PlayerState.town.{ tally, parcel, weigh }`. All optional: no `SAVE_VERSION` bump. The truth of a parcel is the realm's row alone; the player's record only points at it.
**The pot's slate**: eight names, the players of the realm day first (six kept), then adventurers. **A mark** says who mended it last.
**Runner, additive** (built with the skeleton, `tests/questpeople.test.ts`): `Giver = { person }` (offered only in a realm where they live); act `talk` (whom; extra = the answer) by op `townTalk [person, quest, choice]`, **by the person, not from their station**; act `haul` (hub); a `STAND_INS` row a seat, so `give ... extra: 'smith'` works; `StepDef.into`: the gift goes into a mark or the pot, and what it cannot take the keeper holds, says so, and the step closes; `StepDef.choices`: answers on the card, a wrong one takes nothing (`miss.answer`), `keep` saves it (`QuestSave.ch`), `later` lets it be changed; `needs.choice`; `Fact.kind: 'who'`, somebody of the town or the right one of several answers. **A riddle whose answer is whom to see** (`guess` on a talk) shows no scroll: every resident's card offers to be asked. A `haul` a quest asks for always finds a bag (the town's own, no fee: `questBag`).
(`siteExists` asks the realm's plan since slice A, `world.siteOpen`: a quest whose place is far off is offered.)

## 9. Three quests from the hooks
(`q_light_owed` is typed in `src/data/questtown.ts`; where the two differ, the file is right.)
### Riddles: `q_light_owed`, "A Light Owed" (giver Pell; Combat 10-18), then `q_light_kept`
*"Owed, one light: **rolled, not poured**. To be burned on **the one high place a traveller may climb**, **as the day closes**. Then see **the man who counts everything twice**, **while he is trying his locks**."*
| Fact | Where it can be checked, at any time |
|---|---|
| Tallow Taper | its card: "a slow-burning taper rolled around a pine-pith wick"; the Workbench's "Roll tallow tapers" |
| The Old Lookout | its hover, "Click to climb and look out"; 109 tiles from the well |
| Dusk, twice | the dial; Linus's round, every Dusk |
| Linus | he counts twice, aloud, whenever one speaks to him |

Steps: `use gw_lookout`, Dusk, taking 1 taper; `talk vault_clerk`, Dusk (both fit in one). In the box with no name lies a second receipt, same hand, dated ahead. **The player chooses**: *Leave it in the box*, or *Declare it to Pell*, who writes the debt under the player's name. Both pay 150 g, a small chest (ring), the title "Paid in Light"; *Leave* can be changed any day. Declaring opens the harder one:
`q_light_kept` (Combat 14-20): *"One light more than the town counts. Take **two of what it drinks** to **the one the reed-cutters hung for whoever the fog had**, **when no dry path can be seen**. Then ask **her who measures everything** where she goes **for her health**, and be there before her."* Facts: 2 Mirewort (the lantern's own hover: "It burns Mirewort"), the Stilt Lantern (its lore), Night; then Dorcas, at the green lamp, Dusk. Reward 260 g, chest, keepsake "Green Glass". It opens mystery 4's question, never its answer: who is being lit home.

### Long chain: `q_gate_sticks`, "The Gate That Sticks" (giver the wardens; Combat 14-22; needs goal `firstcourse`)
| # | Step | Goal | Loop |
|---|---|---|---|
| 1 | Drive 10 Hedge Bandits off the Vale's roads. The last one carries a bent toll-token | `kill bandit` 10 | L4 |
| 2 | **Who charges the toll?** *"He takes coin both ways and gives you the same look for it: all teeth, and the colour of a new kettle."* Tell the wardens a name from their own board | `talk gate_wardens` extra `wat_coppersmile`; a wrong name: "W: Not him. T: He'd have eaten the coin." | L15 |
| 3 | Have 6 Iron Bars: dug and smelted, bought, **or already yours** | `have bar_iron` 6 | L1, L2, L7 |
| 4 | Hand them to Hilde. **They go into the gate's hinges** (§5), with your name | `give bar_iron` 6 `smith` | L2 |
| 5 | Lay 10 Fieldstone Blocks on the Brindle Waystone (a finished work still takes your stone) | `lay blk_field` 10 | L6 |
| 6 | Bring down the toll-taker (level 14, 147 tiles out; the board says when) | `kill wat_coppersmile` `regional` | L4 |
| 7 | Two watchmen, one lantern, no supper: 2 Hearthroot Stews, at Night | `talk gate_wardens`, Night, takes `food_rootstew` 2 | L9 |

Longest forced wait 30 minutes. 334 g of goods taken; **reward** 340 g, 600 Smithing xp, chest (off-hand), keepsake "Old Hinge", title "Friend of the Gate". If the gate is whole, Hilde keeps the bars for its next wear: the step always closes.

### Weekly: `rq_wayround`, "The Long Way Round" (giver Kit), after two weeks of parcel data
One near road and one far each week, the player's choice: carry Kit's bag (`haul`), find a good there or buy it, bring it to a resident. Near (90 g): Sallowmere, 12 Raw Minnow, Ressa's pot; Hollin Cross, 10 Oak Log, Hilde. Far (200 g): Lampwright's Landing, 6 Mirewort, Dorcas; Scorchwell, 3 Cinder Core, Hilde. Small chest, xp in the good's skill.

## 10. B2: tickets and acceptance
**The skeleton (B2-0, gameplay) is done**: types, saved shapes and their mending, the runner, the quest row and the scrolls (`townanswers/quests.ts`), `q_light_owed` as the worked example (`data/questtown.ts`, not offered yet), where to hunt and where to carry (`realm/townreach.ts`), the five ops (each refuses until its rule is written), every B2 line, stubs with their rule above each function, `it.todo` tests with their numbers. **The comment in the file is the rule**; where this text is shorter, the comment wins. A builder edits the files of its row and nothing else, turns its `it.todo` into tests, changes no exported signature. Every ticket: `npx tsc --noEmit`, its own test files, `npm run build`; no simulation, no full suite.

| # | Wave | Title | Who | Files |
|---|---|---|---|---|
| B2-1 | 1 | **The tally's rules** | builder | `src/game/tally.ts`, `tests/tally.test.ts` |
| B2-2 | 1, once P8 is merged | The slate, the last mender, a quest's gift told | builder | `src/game/townwork.ts`, `src/game/townnews.ts`, `src/game/quests.ts` (`handOverTo` alone), `src/game/ops.ts` (`putInPot`, `mendMark` alone), `tests/townwork.test.ts` |
| B2-4 | 1 | Parcels | builder | `src/game/parcels.ts`, `tests/parcels.test.ts` |
| B2-5 | 1 | The supper's rules | builder | `src/game/supper.ts`, `tests/supper.test.ts` |
| B2-6 | 1 | Pell's scales | builder | `src/game/weigh.ts`, `tests/weigh.test.ts` |
| B2-7 | 1 | `q_light_kept`, `q_gate_sticks` written | narrative designer | `src/data/questtown.ts` |
| B2-3 | 2, once P8 is merged | The wire and the town's second | **specialist** (engine) | `src/game/realm/townview.ts`, `tests/townwire.test.ts` |
| B2-8 | 2 | The rows and facts: tally, parcel, last mender | builder | `src/game/townanswers/tasks.ts`, `.../road.ts`, `.../common.ts`, `tests/townanswers-tasks.test.ts` |
| B2-10 | 2 | The card: bar, quest row, replies; the scrolls | builder, reviewed by UI/UX | `src/ui/townsfolk.ts`, `src/ui/townsfolk.css`, `src/game/townanswers.ts`, `src/render/townsfolk.ts`, `tests/residentcard.test.ts` |
| B2-11 | 2 | Ressa's bubbles at supper | builder | `src/render/townspeech.ts`, `tests/townspeech.test.ts` |
| B2-12 | 2, once P8 is merged | **Senders at Kit's counter, guests at the Hearth** | **specialist** (gameplay) | `src/game/realm/folk.ts`, `src/game/realm/folkkit.ts`, `tests/townacts.test.ts` |
| B2-9 | 3 | The tally on the board | builder | `src/ui/slates.ts`, `tests/slates.test.ts` |
| B2-13 | 3 | **Pell comes to town** | **specialist** (gameplay) | `src/data/townsfolk.ts`, `src/data/townlines.ts` (`PELL_LINES` becomes `LINES.registrar`), the town's plan (his seat), new `src/game/townanswers/pell.ts`, `src/game/townanswers.ts`, `src/game/realm/townsfolk.ts`, the tests that count seven seats |
| B2-15 | 3 | Pell's body, the Hearth's three evenings | technical artist | `src/render/sprites.ts`, `src/render/weapons.ts`, new `src/render/supper.ts`, one call in `src/render/townsfolk.ts` |
| B2-14 | 4 | The three quests offered | builder | `src/data/quests.ts` (`...TOWN_QUESTS` last in `QUESTS`), `tests/questpeople.test.ts` (each played through), `tests/questtext.test.ts` (its id list) |
| B2-16 | 4 | Pell's three pickers | builder, reviewed by UI/UX | `src/ui/townsfolk.ts`, `src/ui/townsfolk.css`, `tests/residentcard.test.ts` |
| B2-17 | 5 | The town lived in, again | `qa-tester` | `tests/townlife.test.ts` |

**The tally can go live by itself**: B2-1, B2-3, B2-8, B2-10, B2-9 are all it needs (with B2-4 and B2-12 not built, no parcel is ever sent, so no parcel row shows). The weekly `rq_wayround` is cut after two weeks of parcel data; quests2.md after B2-14.

**B2-2.** `potGive(save, mat, n, name, day?)`: with `day` (a player's gift) the name also goes first in `pot.players` (another day: a new list, `pot.day = day`), SLATE_PLAYERS at most; `by` keeps SLATE_NAMES (it was 5: too few for a slate of 8). `slateOf` as its comment says. `markGive` writes `last = name` whenever it takes something. `giveToTown` passes the day for a player, and calls `noteGiver(town, ref, name)` for the pot only: it gains a last, optional parameter `ref` (a player's `refOf(g)`; an adventurer's id, which `folk.ts` passes in B2-12; none: not noted). `handOverTo` gives through `giveToTown` instead of `markGive` and `potGive`; its ledger split stays.
**B2-3.** (1) `readLands` hands every spawner to `huntsFrom` and calls `postsFrom` (its own test shows how: lairs with `kind !== 'elite'` in woven, open districts): `hunts` and `posts` travel as `grounds` and `haunts` do. (2) `pot[1] = slateOf(town, realmDay(g.now))`; a mark gets a fifth part only if it has `last`; `parcels = parcelRows(g)` when there are any. (3) `townTick`, before its early return and at most once a second: `parcelsTick(g, posts)`; its rows enter `seen`. (4) As a Dusk **begins** (not its lead, `duskOf(g).at <= g.now`): `holdSupper`, its answer in `wire.supper` until Night; SUPPER_READ seconds later, once, `serveSupper(g, door)`. A Dusk already past its reading when the server starts is not read. (5) Each of the three under its own rest of a minute after a throw.
**B2-8.** `wardens`: `tallyRow` first, then the beasts, three in all; `kit` the same with `parcelCards` (one row, or two when quests ask for two hubs); `markRow.sub = lastMended`. The facts stand at the head of `tasks.ts`. A first beast too strong is still said first (the order in `townlines.ts` is decided: do not move a line).
**B2-10.** `townAnswer` adds `quest: questFor(g, seat)` when there is one; the card draws it as ui.md §4 item 4, each act through the desk; `CardRow.bar`; `probe` and `succeed` for the five ops, with the replies of `tests/residentcard.test.ts`; scrolls over `scrollsOf(g)`, asked again on the event `quests` and once a second. A row has one button: the pin of a tally shows once it is taken.
**B2-11.** At a slot's first frame, before the silent draw: `supperWords(townWire(g).supper, slot * SPEECH_SLOT, SPEECH_SLOT)`; words and Ressa in earshot: `bubbleFor('innkeeper', words, draw)`, and nobody else speaks in that slot.
**B2-12.** `FolkLink` gains `sup` (supper.ts `SupperFolk`); one arrival at Kit's counter, for any errand, is one call of `sendParcel(g, a, townWire(g).posts ?? [])`. Same tick cost within 3%; `scripts/simhash.ts` unchanged (the solo game has no bodies).
**B2-13.** `SeatId` and `SEATS` gain `registrar` at the end (nothing sorts by it but `draw32`: the order of bubbles changes, not their rules). His seat: home Highside, work [2, -20] below the Hall (a tile aside from every way to a counter; [1, -20] stood on six), rain [9, -24], Dusk [-11, 16], alone (offsets from the hub's middle: check each is open ground, as `tests/townwhere.test.ts` does). His rows: per riddle `weighable`, one row `What do you make of it?` with the last answer (`weigh.said`) as sub; his facts from his bank's comments (`LINES.registrar`). `weighAct` is the pickers' button with its price and `why`, `weighReply` the reply's trigger (both in `pell.ts`, for B2-16).
**B2-15.** `look` 2: every lamp and bench; 1: half; 0: one lamp, two seats, no gloom. Within README 7's budget; nothing before `townWire(g).supper`. The plan has no table by the Hearth today: they are drawn for the evening, on tiles nobody's path needs, and block nothing.
**B2-16.** Three selects (`weighLists`) and `Weigh it`, then `2 of 3` as he says it; the price on the button from the second of the day (`Weigh it · 2 Dim Essences`, `weighAct`).

Acceptance: twelve credited kills pay once, ten days away leave two tallies; a parcel's fee leaves the sender's purse once and reaches the carrier once, through death, restart, expiry and a sender gone for good; the realm's gold is the same before and after 100 parcels; Pell's payload never holds a fact, and every combination of a three-fact riddle gives the right count; at Dusk only givers sit, none without a gift is named, a pot of 0 is a thin evening and nobody is blamed; both choices of `q_light_owed` pay the same; bars owned before step 3 count.
**Out of scope**: rides, shops with their own stock, homes one can enter, the solo town.
