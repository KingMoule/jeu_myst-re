# The people of Brindlehollow: uses, days, rules (game designer, 2026-12-22)

Second version, after the critics: `decisions.md` wins over this file, `ui.md` rules the card and the slates, `voice.md` the words, `layout.md` the spots. **Part I (§1-7) is slice B1**, to build now. **Part II (§8-10) is slice B2.**
**Fantasy**: I come back from the road with full bags, and the town knows me. **Pillars** 1 (a living realm), 2 (prices), 3 (paths feed each other), 6 (my time). **Owner**: "NPCs that are useful or will be useful for quests". **Loops**: draws on L1, L2, L4, L7, L8; feeds L1, L2, L4, L7, L8, L9.
**Read and measured** on a headless realm at v0.214.3 (320 adventurers, 133 online, one player standing by the well for an hour; then half an hour in the Vale). One run each, seed 7: orders of size, not promises. **[check]** = assumed.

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

Code name `Townsfolk`, ids `tf_<seat>`, seat keys as in the plan's `seats` (`trader`, `vault_clerk`, `apothecary`, `smith`, `gate_wardens` with two bodies, `courier`, `innkeeper`), immutable. **Not** `ResidentDef`: `data/realm2.ts` uses that word for authored adventurers.

## 2. The cast
Ressa, Pell, Haldric, Wynna, the wardens and Hilde are patrons (or theirs) who already post on the realm's board, with standing per player: the card shows it, and **they take their own notices by hand**. Patrons' gatherings are closed there: no line may lean on one.

| Seat | Question, and the answer | Button | Fed by | Loops | Later hook |
|---|---|---|---|---|---|
| **Trader**, Sabeth Crane | *What should I sell?* The 3 stacks in your bags with the most to gain: best bid, how many it takes, against the shop's price. **For crafters**: under a raw good, `as 6 Iron Bars: 198g` when a recipe you know makes it worth 10% more (product's bid less tax, other inputs at the lowest ask). Leaves out what your quests or a notice want | Sell at the bid | book, history, your bags, your recipes | L7, L1, L2 | the Fair Day |
| **Vault clerk**, Linus Thrupp | *What do I already have that somebody wants?* Notices, Needs and quest steps your Vault and bags can fill now | Fetch it | board, Needs, quests, Vault | L8, L7, L2 | the box with no name (§9) |
| **Apothecary**, Dorcas Venn | *Am I ready to leave?* Up to 10 healing draughts and 10 meals fit for your level: count, total, then yes | Fill my belt | asks, the day's fair price (§6), your bags | L4, L2, L7, L1 | the green lamp |
| **Smith**, Hilde Toll | *What should I wear next?* Your weakest slot, the best piece for it you can pay for, the one you can make | Show it / Make it; Repair all | gear, durability, listings, recipes | L4, L2, L7 | the cracked bell |
| **Gate wardens**, Dunstan and Tib | *What is out there?* Named beasts of the open lands: up, fallen, due back (last 10 minutes only), direction, distance | Pin the way | regional elites' timers | L4, L15 | the gate that sticks (§9) |
| **Courier**, Kit Arley | *Where do I find it?* The nearest open grounds that have a good (what your quests, notices and recipes lack comes first), by road, with their level | Pin the way | the plan's districts and nodes, roads | L1, L4 | the long way round (§9) |
| **Innkeeper**, Mother Ressa | *What's in the pot?* The common pot (§6) | Put in / Eat | what was really put in, by whom | L1, L9, L4 | the twenty-third cup |

**Tools (for `kit.md` §6)**: Sabeth scales; Linus keys; Dorcas pestle; Hilde hammer; Dunstan lantern; Tib book (the tally, chalked); Kit satchel; Ressa ladle; Pell book. Later: Haldric hammer in wood colours; Nan hoe; Odile book (her catalogue); Una plumb line; Wynna lamp pole; Abel lantern, unlit; the three children nothing. `cane` is not needed: Gunnel has no body.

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

**The decision.** A *town body* is live **and** its errand's spot is inside the outline. Its step no longer does counter work: it **owes** it, step by step, and pays at the counter. Same dice tables, same step length, same number of steps: only the moment and the place move.

| Act | Town body | Far body, or live in the wilds |
|---|---|---|
| **Craft** (errand `craft`) | the bench is chosen by the recipe they would make (`pickRecipe`), not at random. Steps while walking are owed and booked on arrival, one by one; at the bench, booked as today. Only crafts **of the station they stand at** may be told; the step's other crafts are booked, silent | as today, silent |
| **Trade** (`tradeAtPost`) | owed; paid on arrival at the Post, at least once (today's arrival trade), at most 3 at a time. Owing after a bench or a rest, they pass by the Post before they leave | as today, every other step, silent |
| **Repair** | **for every adventurer, far or live: on arrival in town**, any piece under 75%, at the Forge as their first stop (as the solo town does). Out of the step, but for a net under 35% | the same rule on arrival, silent; so a player's presence changes nothing |
| **Give and eat** (new, §5-6) | on arrival at the Hearth, the Forge, the Post or the gate | never |
| The step's own act for one who trades or rests | owed; booked when they leave town, at most 3 kept. Nobody hunts, wears out or dies while standing in the square | as today, silent |
| Upkeep, mending kits, ties, sessions, guilds | as today | as today |

- **Stops**: an errand in town has its counter and at most two more (Forge if worn, Hearth, a mark, Post if owing), 8 to 15 s each, 3 people at a counter (`layout.md` ticket 6). Benches keep their 120 to 420 s.
- **Nothing is lost**: what is still owed when an adventurer logs off, dies, stops being live or throws an error is booked at once, silent.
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

A `gave` or `mark` row comes from P5's functions, called at the counter. Falls by a real blow are **rare** (none in 90 minutes measured), so Dorcas's "several fell to one beast" goes, and Ressa's "someone fell" will be a rare treat. States need no row: prices, empty shelves, `heads` at the Hearth, guild chests, camps, season, hour. Your own last act (repair, brew, sale) is remembered by your page until you reload.

## 4. Their day
The town's day is 36 minutes of wall clock (`render/daylight.ts`): Dawn 4.7, Day 17.6, Dusk 5.4, Night 8.3. Spots are the plan's `seats` (offsets from the middle).

| Seat | Dawn and Day | Dusk: one errand, then supper | Night | Greyrun (rain) |
|---|---|---|---|---|
| Sabeth | among the stalls (-12,-2) | carries her scales to the Vault (-8,-13) | home | (-12,-3), under the Post's eave |
| Linus | the Vault's step (-12,-14) | **tries the locks**: Vault, Post, General Goods, Forge | home | (-13,-14) |
| Dorcas | the Alembic (13,-12) | walks to the green lamp (-13,26) | home | (14,-13) |
| Hilde | Bell Yard (14,-2) | listens to the bell (18,-3), then the Hearth | home | (14,-3) |
| Dunstan and Tib | Bridge Gate (44,-2), (44,2) | Levels Gate, one lantern | **on watch**, Bridge Gate | (47,-1), (45,-1) |
| Kit | Cartmarket, Axle Street, Well Square, a third of the day each | the Hearth, first there | home | (-18,-3) |
| Ressa | the Hearth's door (-5,15) | the same, counting heads | **up late** | the same |

- **Hours never close a service**; the longest wait for a face is 8.3 minutes. Each starts 0-40 s late (hash of the seat). Home = indoors: not drawn, not clickable, the window lit.
- **Events that move them** in B1: the first Dusk of a season, all at Well Square; a mark or a Waystone course finished, the Dusks of that `realmDay` beside it. Nothing else.

## 5. The town remembers (B5)
Three shared marks. Nobody is told to mend them: they are seen broken, and their keeper's card has a fourth, thin row, `The gate's hinges: 14 of 48 bars`, `Give`.

| Mark | Keeper, at | Takes | Whole at | First day | What everybody sees: broken / worn / sound |
|---|---|---|---|---|---|
| `gate`, the Bridge Gate's hinges | Hilde, the Forge | Iron Bar (36 g) | 48 bars (1,728 g) | 0, broken | the leaf hangs from one hinge, propped by a beam / both hang, rusty, one ajar / straight, new iron bands |
| `awnings`, the stalls | Sabeth, the Post | Rough Hide (7 g) | 120 hides (840 g) | 40, worn | bare poles / patched and faded / whole, in colour |
| `lamps`, the street lamps | the wardens, Bridge Gate or the Contract Board | Tallow Taper (18 g) | 60 tapers (1,080 g) | 20, worn | lamps at services only burn / two in three / all 33 (the green one always: it is not the town's) |

| Rule | Value |
|---|---|
| Looks | sound from two thirds of whole, worn below; **broken exists only before the first mending** |
| Wear | 1/30 of whole per `realmDay()` **on which at least one player was in the realm**. Whole to worn in 10 such days, to the floor (one third) in 20; never lower. A realm nobody visits does not wear, and no one player's absence is counted, named or mentioned |
| Players | any quantity, up to what is missing. 10 standing per 100 g of goods with its patron: Bellfounders (gate), Quartermaster (awnings), Wall Wardens (lamps). A notice for the same goods gives as much standing **and** gold, so a mark is a gift, not a farm. Whole takes nothing |
| Adventurers | town bodies at that counter: 2 hides or 1 taper from their own bags (74 and 30 of 542 arrivals carry some); 2 bars bought off the book at 1.25 x average or less, by those with 600 g or more (none carries 6 bars). At most **a third** of a first mending, then at most **half** of each day's wear. So a living town slows the wear, and only players mend |
| Names | the first mending keeps up to 8 names, most given first, players and adventurers alike, read on a hover of the thing |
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
| Where is she? | `whereIs(town, seat, wallMs, season)`: pure, from the plan's spots and one A* path per leg on the plan's own cells, kept after the first ask. Server and page run it: **0 bytes, 0 work a tick** |
| Whose clock? | the server's: `welcome` gains `wall`; the page keeps the difference and `g.wallClock()` uses it. (Today a wrong PC clock shows another hour than the realm judges.) |
| `gs.town`, shared, frozen, made at most once a minute (news and pot at once) | `beasts` [id, 0/1/2], `pot` [points, last 5 givers], `marks` [points, stage, names], `heads`, `news`, `fair`; `grounds` {good: up to 3 [district, x, y, band]} in the snapshot only (~2.5 kB). Target: under 60 B/s a player |
| Saved with the realm | `GameState.town?: { pot: { pts, by }, marks: { [id]: { pts, first?, names, npc } }, day, seen?, fair }`, under 1.5 kB. Saved per player: `PlayerState.town?: { bowl: day }`. Optional, with defaults: no `SAVE_VERSION` bump, `sanitizeTown` on load, an old-save test. **Not saved**: places, hours, lines, answers, news, what is owed (paid before each save) |
| Daily | always `realmDay(g.now)`: 86,400 s of the realm's own time, which is real time while the server runs; the page says how long is left |
| Two players, one resident | each their own card; shared goods go to the first op, the last bowl too |
| Errors | a throw in the pot, the marks or a card rests it a minute (`part`) |
| Solo, hubs without a plan | nothing |

**Tickets.** Slice A is merged first (its `folk.ts`, `game.ts`, `server/realm.ts` and `renderer.ts` included). No two tickets of a wave share a file. Every ticket: `npm run build`, its own tests, both views start.

| # | Wave | Title | Who | Files |
|---|---|---|---|---|
| P1 | 1 | Skeleton | **specialist** (gameplay) | new `src/data/townsfolk.ts`, `src/game/townkit.ts`, `src/game/townanswers.ts` (index), `src/game/realm/folkkit.ts` (types), stubs of every new file below with its `it.todo` tests |
| P2 | 2 | Where they are | builder | `src/game/realm/townsfolk.ts`, `tests/townwhere.test.ts` |
| P3 | 2 | Answers: trade | builder | `src/game/townanswers/trade.ts`, `tests/townanswers-trade.test.ts` |
| P4 | 2 | Answers: gear and road | builder | `src/game/townanswers/gear.ts`, `.../road.ts`, `tests/townanswers-gear.test.ts` |
| P5 | 2 | Pot, marks, fair price | builder | `src/game/townwork.ts`, `tests/townwork.test.ts` |
| P6 | 2 | A pin on a ground | builder | `src/game/realm/guide.ts`, `tests/guidepin.test.ts` |
| P7 | 2 | The words | data-clerk | `src/data/townlines.ts`, `src/game/townvoice.ts`, `tests/townlines.test.ts` |
| P8 | 3 | **Acts at the counter** | **specialist** (gameplay) | `src/game/sim.ts`, `src/game/realm/folk.ts`, `src/game/realm/folkkit.ts`, `tests/townacts.test.ts` |
| P9 | 3 | Save, wire, clock | **specialist** (engine) | `src/game/state.ts`, `src/game/save.ts`, `src/game/realm/townview.ts`, `src/game/realm/wire.ts`, `src/net/realmview.ts`, `server/viewer.ts`, `server/realm.ts`, `server/realmws.ts`, `server/realmdocs.ts`, `tests/townwire.test.ts` |
| P10 | 3 | Ops and the click | builder, reviewed by gameplay | `src/game/ops.ts`, `src/game/game.ts`, `tests/townops.test.ts` |
| P11 | 3 | Bodies and three marks drawn | technical artist, then builders | `src/render/weapons.ts`, `src/render/sprites.ts`, new `src/render/townsfolk.ts`, the kit's gate, awning and lamp files |
| U4 | 4 | The card, plates, scroll, home names | builder (`ui.md`) | as `ui.md`; it alone edits `renderer.ts` |
| U5 | 5 | The slates | builder (`ui.md`) | as `ui.md` |
| P12 | 5 | The town lived in | builder, then `qa-tester` | `tests/townlife.test.ts` |

**P1.** `TOWNSFOLK: Record<Seat, { id, name, trade, question, bodies: string[] /* keys of plan.seats */, tool: HeldKind, station: Station['id'], patron? }>`; `MARKS: Record<MarkId, { mat, whole, start, seat, patron }>`; types `TownSave`, `TownWire`, `NewsRow`, `CardModel` and `CardRow` (`ui.md` §4), `Owed { craft; trade; self }` in steps; the new members of `FolkLink` (`folkkit.ts`, optional until P8), `news: NewsRow[]` among them; `townAnswer(g, seat, now): CardModel`, one stub a seat. One worked example: Linus's rows, with its test.
**P2.** `whereIs(town, key, wallMs, season): { x, y, moving, home: boolean }`; `seatNear(town, x, y, r, wallMs, season): Seat | null`. *Tests*: 36 minutes at 1 Hz in the four seasons: every spot walkable and inside the wall, never a door or stand tile, no jump except in or out of a home; the same answer in any order of asking; everyone back at work one minute into Day.
**P3.** Sabeth (order by gain over the shop's price; the crafter's sub-row; quest and notice goods left out), Linus (Vault + bags, commissions of others never listed). *Tests*: bids 5, 9, 2: order, quantity, total; ore against bars above, below and at the 10% line, and with a recipe not yet known: no sub-row; 6 bars wanted with 4 + 2: listed, with 5: not.
**P4.** Hilde, Dorcas, wardens, Kit, Ressa. *Tests*: an empty slot comes first; nothing dearer than the purse is offered; an ask over any of the three ceilings is never counted; an empty book: an honest line, no button; every ground Kit names holds the good in a **woven** land (Greyfell's nodes, 294 tiles off, are unreachable); a beast row never holds a time.
**P5.** `potGive`, `potEat(save, who: 'player' | 'folk', day)`, `markGive(save, id, n, name, folk: boolean): number`, `markWear(save, day)`, `stageOf(id, pts)`, `fairStep(save, avg)`. Pure, no `Game`. *Tests*: adventurers never bring the pot under 20 bowls, nor eat without giving; two bowls in a day refused, given the next; the gate from 0 to 48 with adventurers trying all the time: 16 theirs at most; 10 played days: worn, 40: still the floor; 40 days without a player: unchanged; whole takes 0.
**P6.** `setGround(at: { x, y, name } | null)`; hub targets as today; the pin ends within 6 tiles. *Tests*: leads by road; replaced, removed; another player's is untouched.
**P7.** `voice.md`'s table typed as rows by seat, trigger and rung; `lineFor(seat, facts, hash, last3)`. *Tests*: 95 characters at most once filled; no template matches `CLOSED_TALK`; every trigger is a state, a news kind of §3 or your own act; nothing true: null (a nod).
**P8. The delicate one.** `FolkLink` gains `holds(a): boolean` (a town body not yet at the counter that act needs) and `owe(a, kind)`; `Sim` gains `benchFor(a): Station['id'] | null` and `payOwed(a, kind, n)`; `Body` gains `owed`, `stops`, `at?: Station['id']`. In `coarseStep`, with `folk` only: act, trade and repair go by §3's table; the 0.5 roll for trade stays where it is. `craftOnce` and `craftMany` tell `folk` the station, which writes news when it is `body.at` and the body is live. `agentDie` (live blows) writes `fall`; `abstractAct`'s death writes nothing. Gifts go through P5. A named beast's fall comes from the `act` event (`kill`, `regional`). *Tests*: six hours, three seeds, with a player by the well and with none, against main: crafts and repair gold within 10% on average, Post visits within 15%; no town body dies, wears or gains fight xp while in town; a town body on its way to a counter crafts, trades and repairs nothing; a forced coarse death, craft and repair of a far body leave `news` empty; a rare piece made at the Workbench by somebody standing at the Forge tells nothing; log-off, error and walking away pay what is owed, once; solo's simhash unchanged.
**P9.** As the table above. *Tests*: an old realm save loads, and saves without `town` until first use; a restart keeps pot, marks, names, fair; the page's clock 2 hours wrong: the same `whereIs` as the server within 0.1 tile; 16 clients for 10 minutes: under 60 B/s each, tick p95 + 0.02 ms at most; no key names another player's bowl or bags.
**P10.** Seats are looked for after a door tile and **before** a front row (Linus and Ressa stand on one). Ops `townSell`, `townFetch`, `townBelt { total }`, `townRepair`, `potGive`, `potEat`, `markGive`, all `at` the person or the station, 4.5 tiles. *Tests*: each op from the card, and from the slate at Night with everyone home; 4.6 tiles from both: `range`; a total that rose is refused, nothing taken; the last bowl to one of two in the same tick; selling and buying create no gold.
**P11.** Within README 7's budget; stages swap without a shader compiled in play. **P12.** One hour, player by the well: at least 20 repairs at the Forge, 40 `gave` and 3 `craft` rows; no news row without a body within 3 tiles of its counter at that moment; no resident silent for lack of a state line; diag prices within today's band.

**Watch after release** (card opened, button used, by seat): a button used by under 1 visitor in 4, or a seat not reopened within 3 days, is changed or loses its body. Draught and meal prices up at most 25%. The gate mended within two weeks, or its number halves.

# Part II. Slice B2
## 8. Supper, tally, parcels, Pell
| Thing | Rule | Numbers |
|---|---|---|
| **Supper at dusk (B11)** | when Dusk begins, adventurers in town who gave since the last supper walk to the Hearth, 12 at most, and eat their bowl there. A minute in, Ressa reads the names, two to a bubble, three bubbles at most (a player's name too: they gave in public). **The evening shows the pot**: 20 bowls or more, all tables lit and full; 5 to 19, half; under 5, two people, one lamp, and one line without reproach | a player who gave and is within 10 tiles gets the day's bowl for 40 minutes instead of 20. No new cost: the same pot, the same bowls |
| **The tally** (wardens; on the board too) | 12 kills of one beast of your level (cl -5 to +1) that haunts an open land | 4 g x Combat level + 10 standing. One a `realmDay()`, two kept. `goldIn.tally`, the only faucet: 80 g a day at level 20 |
| **Parcels (B7)** | a **named adventurer** at Kit's side pays the fee when they hand it over; it is escrow, saved with the parcel, paid to who delivers, given back after a `realmDay()`. At most 3 waiting, first come. Return bags: half fee, from an adventurer too | 10 g + 0.08 g a road tile (Hollin Cross 41, Scorchwell 83, Gullwick 152). Senders own 600 g or more: a third of arrivals. Three a `realmDay()` a player; only through lands within 5 levels. **No gold from nothing** |
| **Pell** | *Am I close?* For a running riddle you name a place, an hour, a thing: how many are right, never which | first of the `realmDay()` free, then 2 Dim Essence (`matOut.weigh`) |

Saved in B2: `town.parcels`, `town.supper` (givers since the last), `PlayerState.town.{ tally, parcel, weigh }`.
**Runner, additive**: `Giver = { person: seat }`; acts `talk` (seat; extra = the answer or choice made on the card) and `haul` (hub); a `STAND_INS` row a seat, so `give ... extra: '<seat>'` works; `Fact.kind: 'who'`. **Bug to fix first, whatever happens to B2**: `siteExists` (`game/quests.ts`, about line 205) looks among *awake* chunks only, so on the realm a quest whose place is over ~120 tiles off is never offered. It must ask `realmPlace`.

## 9. Three quests from the hooks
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
| 2 | **Who charges the toll?** *"He takes coin both ways and gives you the same look for it: all teeth, and the colour of a new kettle."* Tell the wardens a name from their own board | `talk gate_wardens` extra `wat_coppersmile`; a wrong name: "D: Not him. T: He'd have eaten the coin." | L15 |
| 3 | Have 6 Iron Bars: dug and smelted, bought, **or already yours** | `have bar_iron` 6 | L1, L2, L7 |
| 4 | Hand them to Hilde. **They go into the gate's hinges** (§5), with your name | `give bar_iron` 6 `smith` | L2 |
| 5 | Lay 10 Fieldstone Blocks on the Brindle Waystone (a finished work still takes your stone) | `lay blk_field` 10 | L6 |
| 6 | Bring down the toll-taker (level 14, 147 tiles out; the board says when) | `kill wat_coppersmile` `regional` | L4 |
| 7 | Two watchmen, one lantern, no supper: 2 Hearthroot Stews, at Night | `talk gate_wardens`, Night, takes `food_rootstew` 2 | L9 |

Longest forced wait 30 minutes. 334 g of goods taken; **reward** 340 g, 600 Smithing xp, chest (off-hand), keepsake "Old Hinge", title "Friend of the Gate". If the gate is whole, Hilde keeps the bars for its next wear: the step always closes.

### Weekly: `rq_wayround`, "The Long Way Round" (giver Kit), after two weeks of parcel data
One near road and one far each week, the player's choice: carry Kit's bag (`haul`), find a good there or buy it, bring it to a resident. Near (90 g): Sallowmere, 12 Raw Minnow, Ressa's pot; Hollin Cross, 10 Oak Log, Hilde. Far (200 g): Lampwright's Landing, 6 Mirewort, Dorcas; Scorchwell, 3 Cinder Core, Hilde. Small chest, xp in the good's skill.

## 10. B2: order and acceptance
Order: `siteExists`; tally and parcels; the runner's acts; supper; Pell with `q_light_owed`; `q_gate_sticks`; the weekly. Its tickets are cut once B1 has run a week.
Acceptance: twelve credited kills pay once, ten days away leave two tallies; a parcel's fee leaves the sender's purse once and reaches the carrier once, through death, restart, expiry and a sender gone for good; the realm's gold is the same before and after 100 parcels; Pell's payload never holds a fact, and every combination of a three-fact riddle gives the right count; at Dusk only givers sit, none without a gift is named, a pot of 0 is a thin evening and nobody is blamed; both choices of `q_light_owed` pay the same; bars owned before step 3 count.
**Out of scope**: rides, shops with their own stock, homes one can enter, the solo town.
