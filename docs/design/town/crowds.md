# A crowd for every town (game designer, 2026-12-22): slice D, first ticket (D2, D3)

**The build plan below waits for the owner's go** (`decisions.md`, "Owner's order"): on paper only until they have tried the starting town. Only C2 exists. R1 to R6 are ruled: yes.
`decisions.md` wins over this file; `towns.md` says what each town is, `people.md` what a town body does (P8 is built first).
**Fantasy**: I walk into Hollin Cross and people live there; one of them has just come from the town I left, and knows what I did.
**Pillars** 1, 2, 3, 6. **Owner**: every town its own identity, tied to its land; linked systems. **Loops**: draws on L1, L4, L7, L8; feeds L4, L7, L8, L15.

**In one paragraph.** An adventurer gets a **home town** by level, craft and guild (derived, nothing saved) and does town work in the **nearest town that offers it**. The market stays **one book**. What differs from town to town is *who is there, who lacks what, where you wake and who sets out*: notices belong to a town, death wakes you at the nearest fire you know, at Hollin Cross you see **who leaves for where**, and people you once helped **know you**.

## 1. What is true today (read and measured)
Probe: `crowds-probe.txt`, 320 adventurers, 130-143 online, one hour after 20 minutes of warming up. The capital and Hollin Cross on two to four seeds, the other towns on one: orders of size, not promises.

| Fact | Number |
|---|---|
| Everybody's bench, Post, bed and waking place is the capital | 26 people there at any moment; Hollin Cross 1.7, every other town 0 to 0.2 |
| Briarholt (E) already holds the most people of any land | 37 to 52 of 133 online, and nowhere near to go but the capital |
| Time spent on the road | 43% of an adventurer's day |
| All seven other towns have a board, a Factor's Post on the same book, and a watchfire | before C2 the watchfire did nothing on the realm: `respawnPoint` answered the capital, 4.6 minutes from the Landing |
| Notices: 6 on the board for the whole realm, all "at the Brindlehollow board" | 16 to 30 posted in 80 minutes; may be filled from any board |

**The real limits.**
| Limit | Value | What it means |
|---|---|---|
| Live bodies | everyone within 64 tiles of a player; **no cap** (`liveCap` 1200 is read by nothing) | a crowded town is a choice of ours, not the engine's |
| A counter | 3 served, 3 in line, the rest at a meeting spot | a town with 2 benches and a Post shows 9 at work at most |
| Drawing | names: 24 on a desktop, about 8 on a phone; plain bodies past 18 tiles; slice A is accepted with 40 in the square | 20 is comfortable, 40 is the ceiling |
| Tick | 0.6 ms, p95 0.9 with one player. **Worst case**, all 134 bodies live at once: 1.6 ms, p95 8.4 (budget 10) | 16 players in 16 places fit, without much to spare |
| **People** | about 130 online for eight towns and seven lands; by the clock's rule 90 in the early morning, 190 at the evening's peak | **the real limit**: a crowd is moved, not made |

## 2. Who lives where
**Home** = the best ticket among the towns open to their Combat level. A town holds as many tickets as its weight; a ticket's value is an integer hash of (adventurer, town, ticket number). When a level opens or closes a town, only those whose best ticket was there move.

| Town | Combat | Weight | Lives there for | Homes, of 345 | In town today, a player there | With homes and the call: median at 130 online / at 90 | *Wanted* |
|---|---|---|---|---|---|---|---|
| Brindlehollow | all | 4 | every bench, the Vault, the halls; **masons always** (the only Yard) | 150 | 26 (90: 18) | 18 / 14 | 24 |
| Sallowmere | 1-14 | 2 | the Levels' first grounds, Hearth | 19 | 0 | 8 / 7 | 8 |
| Gullwick | 1-12 | 2 | cliff copper, Forge | 17 | 0 | 3 to 5 / 4 | 6 |
| Hollin Cross | 11-30 | 3 | oak, iron, Forge and Workbench; four lands next door | 47 | 2 | 8 / 7 | 10 |
| Sallowmere Stockade | 13-24 | 2 | the deep fen's edge | 24 | 0 | 3 / 2 | 4 |
| Lampwright's Landing | 15-32 | 2 | mirewort, Alembic | 34 | 0 | 7 / 7 | 8 |
| Scorchwell Redoubt | 26-46 | 3 | cobalt, the ash hills | 43 | 0 | 4 / 3 | 6 |
| Beaconhold | 38 and up | 2 | the way to the Ridges, Forge | 13 | 0 | 3 / 4 | 5 |

*Wanted* is a ceiling and the same at every hour: what falls with the number online is how many have a reason to come, so at 90 each town settles at the second figure by itself. The capital at 90 ran with *Wanted* 20, the other towns at 90 with the first version's weights; its rests were capped by those present, a little looser than below. **R1's bar is only just met**: weight 4 gave the capital 15 to 17, and with *Wanted* 24 as well, 17, 18 and 19.

- **Trade**: one ticket more in a town that has the bench of their best craft. **Guild**: a guild has a seat, one of the eight by its id's hash; two tickets more there for members whose level allows it. **Friends** do not count: a home that follows a friend's mood would never be steady; they meet through the guild's seat.
- **Moving house** happens when a level changes the answer: their next town errand goes to the new home (§5). Nobody is moved by an order, and a player's own numbers never count.
- **Waking, logging in, resting**: at home. **Town work**: the town with the shortest way that has the service, home counted at 0.6 of its distance. So a hunter in the Briarholt sells at Hollin Cross even if they live elsewhere. Grounds are chosen as today (the three nearest that suit them): living elsewhere is what spreads them.

**When a player is there**, a watched town **calls its own, and only for a reason**. Every 15 s, for each town with a player within 160 tiles and fewer than *Wanted* in it or coming: up to two of its online residents, not live, within 400 tiles, not called in the last 20 minutes. First who carries fresh news (§5), then who is known to a player there (§5b), then the nearest. Two residents in three have a reason at any moment (24% worn gear, 38% full bags, 53% a craft):

| Reason, from their real state | The errand they are given |
|---|---|
| a piece under 75% | the Forge, or the fire where there is none; then the Post |
| a notice of that town they can fill | its board |
| over 60 goods in their bags | the Post |
| a recipe they can make now, whose bench the town has | that bench |
| none | a rest of 120 to 300 s at a meeting spot, while rests are **under a third** of that town's calls in the last 20 minutes; else nobody comes: a thin honest town beats idle people |

**Nobody walks in, stands, and leaves.** Whoever came live does at least one thing at a counter, or takes a whole rest. They leave because their next errand begins, by the gate that leads to its ground; three at most leave within 10 s, a fourth makes one more stop.
**When nobody is there**, nothing is staged: 5 to 7 people are at Hollin Cross at any moment (probe, player in the capital), they walk, sell and craft in the coarse step as now, notices are pinned and age. What a returning player finds is that state, and what walkers brought (§5).

## 3. The market: one book
| | One book (today) | A book per town | One book, a town's own price on top |
|---|---|---|---|
| Liquidity | 3,800 trades an hour, 95 goods | split by eight | as today |
| Thin goods | 46 of 95 goods trade in fewer than 40 half-minutes an hour, 27 in fewer than 8 | those 46 would see fewer than 5 an hour in each town: a price is then one trade old | as today |
| Players | a listing sells wherever you are | the same good listed eight times, or never sold | a quote to learn per town |
| Adventurers | one belief per good | eight beliefs a good, hauling to be written, `AgentState` grows | a surcharge: a hidden tax or a faucet |
| Wire | the book by parts, once | eight books, or one that changes as you walk | small |

**Recommended: one book, no local price.** Distance already has a cost here, your time; a second one in gold would tax those who walk. Hauling as a trade comes with the caravans, on the closed factor counters. The numbers agree: with homes and nearest towns, over eight pairs of runs, crafts +2%, Post visits -4%, trades -2%, gold in -1%, gold out +9%, and 15 of 16 watched prices within 3% on average (cobalt bars, thin, +7%); time on the road 43% to 35%.

**What makes a town worth a visit instead** (all three small):
1. **Its notices.** A notice hangs in its poster's home town (`Need.hub`, in the save already). Room: 4 in the capital, 2 in each other town. Every board shows its own town's first, then the others with their town's name; **any board still takes any notice at today's pay**. Handed in where it hangs, it pays **15% more, from the poster's purse** (they keep twice the first pay ready; the 600 g ceiling stands). What is wanted follows who lives there: fen draughts at the Landing, food at Scorchwell.
2. **Its fire.** On the realm you wake at the **nearest town whose ground you have explored**, at its muster point; the capital if none. The 10% of gold and the wear stay. Known from the explored mask: nothing saved.
3. **Its people**: who fights near you, who knows you (§5b), who sets out (§4).

## 4. Hollin Cross: who leaves for where (D3)
It is the middle of the open realm: 934 road tiles on average to the six others, 1,193 from the capital. The most people go out from there. So its one custom is **the setting-off**, and needs no party and no caravan.

| Part | Rule |
|---|---|
| **The road boards** (on the great tree; until it is drawn, on its Contract Board) | one a land the roads lead to (the Briarholt itself, the Vale, the Mirefen, the Reach, the Shore): how many adventurers are out there now, and its named beast, up or fallen. Read by the page from `gs.folk` and `gs.town`: no new traffic |
| **Setting out** | up to 3 rows: people in town now whose next errand is **already drawn**, on ground fit for your level (its band from 5 under to 3 over you): `Mara, level 21, after Hedge Bandits, 266 tiles, towards the Mirefen`. **Show me** pins that ground (P6's `setGround`) |
| **What is drawn** | a journey: never one of the 60% of errands `place()` sends beside a player, never ground within 100 tiles of the town |
| **In pairs** | two people whose drawn grounds lie in the same land, ready within 60 s of each other: the first waits at the gate, and they leave side by side. No bond, no shared kill: two real errands |

**Waits for players' feet**: the escort (they wait for you on the road, op `setOff`). Built if, over two weeks, a third of the pins taken from these rows end on their ground. Caravans and parties join when they open.

## 5. What happens in one town and is felt in another
| # | Link | Real event | Seen where |
|---|---|---|---|
| 1 | **Goods walk** | an adventurer who can fill another town's notice no longer fills it from afar: unless their **body** stands in that town, they carry it there by road (within 900 tiles, 15 minutes at most) and fill it on arrival. The goods stay in their bags until then; a player may be first | they leave one town and enter the other; the board there thanks them by name; the shortage ends |
| 2 | **News walks** | a town body that leaves a town with a fresh news row (`beast`, `mark`, a rare `craft`, `fall`; so always something that was seen) and arrives *live* in another within 15 minutes brings it | they say it as they come in: "In from Brindlehollow: Toma mended the gate." It hangs 10 minutes on that town's board. **Your own deed can get there before you** |
| 3 | **Moving house** | a level changed their home | their list of deeds, for good. No news of it |
| 4 | **Setting out** | an errand already drawn | read at Hollin Cross, met again on that ground |

Limits: news one a town each 5 minutes; a town body alone writes (B2). No line gives a reason nobody knows.

## 5b. Regulars: somebody knows you
**What they remember today.** `bonds[player]`, one number (a notice filled +5, a trade +1; it fades 3% at each login; eight people at most): *how much*, never *what*. `deeds`, eight lines of text: only a quest's gift names a player. So the number is reused, and one small list is new, **on the player's side**: `PlayerState.town.known`, 12 rows `[adventurer, kind, what, how many, when, told]`, one an adventurer, the newest event wins (about 0.5 kB; optional, no `SAVE_VERSION`; no other page sees it).

| Real event | Written where it already happens | Said, for instance |
|---|---|---|
| `need`: you filled their notice, or gave a quest's goods | `playerFill`, `roleServed` | "{p}! Those 3 draughts were yours. I have not forgotten." |
| `gear`: they bought your listing, and **still wear it** as they speak | `tellSeller` (you are in the game) | "{p}. Your {item} still turns blades." |
| `fight`: 5 kills of yours within 16 tiles of them live at work, 3 of theirs meanwhile | the kill's credit | "Good hunting with you in the {land}, {p}." |

**The greeting**: you have been 5 s in their **home town**; they stand there live, within 10 tiles, and do not dislike you (bond 0 or more). A whisper, as thanks are today. **One a visit** (a visit ends after 10 minutes outside), one a `realmDay()` from the same person, each event told twice at most, then dropped. Never a word on how long you were away. Material trades do not count: the book hides who sold. It gives nothing, so there is nothing to farm.

## 6. Measured before and after
**Way**: `scripts/crowds.ts` (C0), 20 minutes of warming up then an hour at 130 online, **8 seeds, the player in the capital and at Hollin Cross: 16 pairs** (two runs of one seed differ by 10% in crafts: 16 pairs show a change of about 5%, one run shows nothing). Before = this branch **after P8**, not today. Then the capital, Hollin Cross and Scorchwell **at 90 online**, the number held (sessions take hours to follow the clock). Goods: judged by a basket, and only those with 40 half-minutes of trade in the hour; the others are listed, never judged.

| Measure | Today (4 seeds x 2) | Allowed after |
|---|---|---|
| Crafts an hour; trades | 10,400; 3,790 | mean of pairs within 7%; 5% |
| Gold in; gold out; purses, median | 288,000; 75,000; as C0 finds | within 5%; 12%; 10% |
| Basket of steady goods | | within 5%, no steady good over 20% |
| Time on the road | 43% | 40% or less |
| In a watched town: median, at 130 and at 90 | capital 26 and 18; Hollin Cross 2 | §2's medians less 1; the capital 18 at 130 (if short: *Wanted* 28) |
| Came live and left live having done nothing; called to rest | not counted | nobody; a third at most |
| Notices posted, filled by adventurers, minutes to fill | 16 to 30 in 80 min | posted at most double; filled within 25% per notice, 8 minutes later at most |
| Tick with **16 players**, two in each town (`r2livebench`, 16 views) | not measured (4 players: p95 0.9 ms) | p95 4 ms, worst case 10; under 16 kB/s a player, +3% at most |
| Solo | simhash | the same byte for byte |

**Balance.** No faucet. The 15% is gold between two purses. Waking nearer takes no gold away and gives none; dying to travel costs 10% of the purse and only leads to the *nearest* fire. More time at work (8% more arrivals on grounds in the probe) must not show as gold: the coarse step pays by time already.
**After release**: visits by town and level (a town under 1 visitor in 5 of its band in two weeks needs a better reason, not a bigger crowd); share of notices filled in their own town; pins taken from the setting-out rows, and reached; greetings a visit.
**Not here**: town plans and looks, residents of other towns, caravans, parties, local prices, choosing one's start town, the donation works.

# Build plan
**First**: the owner's go, and P8 merged (`feat/res-p8` rewrites `folk.ts` and `sim.ts`; its `desks`, `stops`, `mendAt` and `tell` are what C4 spreads to every town). `crowds-probe.txt` holds the homes, the nearest town and the call as run above: read it, do not copy its patches. **Release**: C1, C3, C4, C5, C6 together (the crowd of D2); then C7, C8, C10.
No two tickets of a wave share a file. Every ticket: `npm run build`, its own tests, `simhash` unchanged for solo, no `Math.random` or `Date.now`, no realm module imported by a file of the solo bundle (they ask `g.sim.folk`).

| # | Wave | Title | Who | Files |
|---|---|---|---|---|
| C0 | 1 | The measure | builder | new `scripts/crowds.ts`; `scripts/r2livebench.ts` (`--players 16`, two a town) |
| C1 | 1 | Homes | builder | new `src/data/homes.ts`, `src/game/realm/homes.ts`, `tests/crowdhomes.test.ts`; `src/game/realm/folkkit.ts` (types) |
| C2 | 1 | Wake at the nearest fire | built | `feat/crowd-wake` |
| W1 | 1 | The words | **narrative designer** | new `src/data/crowdlines.ts`, `tests/crowdlines.test.ts` |
| C4 | 2 | **Every town's counters, and errands by town** | **specialist** (gameplay) | in `src/game/realm/`: `folk.ts`, `folkkit.ts`, new `hubkit.ts`, stubs of `crowdcall.ts`, `carry.ts`, `setoff.ts`, `regulars.ts`; `src/game/sim.ts`, `tests/crowdtowns.test.ts` |
| C3 | 2 | Notices know their town | builder | `src/game/needs.ts`, `src/ui/needsboard.ts`, `tests/needstown.test.ts` |
| C5 | 3 | The call | builder, reviewed by gameplay | `src/game/realm/crowdcall.ts`, `tests/crowdcall.test.ts` |
| C6 | 3 | **Goods and news that walk** | **specialist** (gameplay) | `src/game/realm/carry.ts`, `src/game/needs.ts`, `src/game/townkit.ts`, `src/game/townvoice.ts`, `tests/crowdcarry.test.ts` |
| C7 | 3 | Setting out, server | builder (no specialist left: C4 draws the errand; no op, no saved state) | `src/game/realm/setoff.ts`, `server/viewer.ts`, `src/net/realmview.ts`, `tests/setoff.test.ts` |
| C8 | 4 | Road boards and setting out, page | builder (layout by the UI designer, half a page first) | new `src/ui/roadboard.ts`, `src/ui/ui.ts` (one call in `renderContracts`), `tests/roadboard.test.ts` |
| C10 | 4 | Regulars | builder, reviewed by gameplay | new `src/game/regulars.ts` (what is written), `src/game/realm/regulars.ts` (the greeting); one call or field each in `src/game/` `townkit.ts`, `save.ts`, `needs.ts`, `quests.ts`, `mail.ts`, `game.ts`; `tests/regulars.test.ts` |
| C9 | 5 | Lived in, and measured | `qa-tester` | `tests/crowdlife.test.ts`; the table of §6 filled in here |

**C0.** The probe's measuring half, its patches left out: `--seeds --at --minutes --online`, one JSON line a run, `--compare a.txt b.txt` prints the mean and spread of the pairs and the steady basket. It also counts, for whoever came live into a town and left it live: counter acts, rests, seconds. Run it on the branch **after P8 and before C4**, at 130 and at 90 online, and keep the file: that is "before".
**C1.** `HOMES: readonly { hub; from; to; weight; wanted }[]` (§2's table). `homeOf(a: { id: string; personality; xp }, guild: string | null, woven: (hub: string) => boolean): string`: value of a ticket = 32-bit integer hash of `id|hub|k`; the highest wins, ties to the table's order; masons `brindlehollow`; a town not woven has no ticket. `FolkLink` gains `hubOf?(a): string` (their home). *Tests*: 2,000 made-up adventurers spread as §2 within 20%; a level up moves only those whose best ticket opened or closed; same answer in any order; nobody lives in an unwoven town; the guild's seat outside a member's band changes nothing.
**W1.** Banks, in `townlines.ts`' form: `carried` (thanks on arrival, 6), `news` by kind (in from {town}, 4 each), `pair` (on leaving together, 4), `known` by event (first and second telling, 6 each, `{p}` in every one), the boards' three captions. 95 characters filled, none matching `CLOSED_TALK`, no cause that no event gave, no word on absence.
**C4. The delicate one.** `hubkit.ts`: `HubKit = { hub: HubInfo; inside(x, y): boolean; desks: Map<Station['id'], Counter>; stalls; meets: Meet[] }`, `readHubs(world): HubKit[]`: what the constructor of `Folk` does for the capital, once a woven hub. Without a drawn plan: `inside` is the safe square, one meeting place, the open ground within 4 of the muster point; `factor` is the Post, `board` a counter too. `Folk.home` answers `homeOf`'s hub; a home that changed since their last errand: `recordDeed(a, 'Moved to {town}.')`, no news, and nothing after a restart. `townFor(a, service)`: straight distance, home at 0.6; `errand` asks it for the bench of P8's `benchFor`, the Post, a rest. P8's town body becomes "inside the hub of its errand". Repair on arrival in **any** town: at its Forge, else by the fire, same cost. The pot, the marks and the residents stay the capital's, as does a bench no nearby town has (Lodge, Tannery, Yard). `drawn(a)` (not `next`: P8 has one): inside Hollin Cross, the ground of their next errand, chosen early from `gatherGround`/`fightGround`, **never `place()`'s beside-a-player branch**, over 100 tiles away; `errand` then uses it. Hooks, called but empty: `call(folk, now)` beside `company`, `onLeave(a, hub): boolean` (false: wait at the gate, 60 s at most), `onArrive(a, hub)`, `greet(folk, now)` once a second, `isKnown(a, hub)`; types for the others: `Body.carry?`, `Body.heard?`, `Body.drawn?`, `FolkLink.carry?(n, a)`. *Tests*: each woven hub has a Post, and three stand at it; no body heads for an unwoven town; a crafter of the Landing brews there and forges at the nearest Forge; 200 draws beside a player: none next to them; P8's own tests still pass; one hour, two seeds: Hollin Cross 4 or more on average with nobody near; an old realm save loads and nobody is lost.
**C3.** A new notice takes `g.sim.folk?.hubOf?.(a) ?? NEED_HUB`; the capital's id stays `'town'`. A `gear` notice hangs in the nearest town to that home which has its recipe's bench. `HUB_NAMES` gains the open towns (`the Hollin Cross board`). Room by town 4 and 2, 18 in all; a full town's poster is passed over. `playerPay(n, now, at?)`: x 1.15 where `at` is its town, under `PLAYER_PAY_MAX`; `playerFill` reads the town the player stands in. The list: this town's, then the others, each with its town and the 15% said. Quest notices as today, no bonus. *Tests*: 1.15 there, 1 elsewhere, 1 for a quest; the poster can always pay it; a save with only `'town'` loads; a hub the build does not know becomes `'town'`; solo boards the same byte for byte.
**C5.** `call(folk, now)` exactly as §2: the order of choice, the table of reasons, the rests' share. The errand is an ordinary one (`send`), its stops P8's. *Tests*, an hour's visit at Hollin Cross, two seeds, at 130 and at 90 online: from empty to 6 within four minutes; **everybody who came live and left live did a counter act or a whole rest**; rests a third of the calls at most; nobody called twice in 20 minutes; never four leaving within 10 s; each leaves by the gate on their way to a ground. **Ten visits of 30 minutes, 10 apart**: the same holds in the tenth. A resident with fresh news is chosen before a nearer one. Nobody at work near another player is called; no player, no call; nobody to call: no error.
**C6.** `agentFill` asks `FolkLink.carry` (`needs.ts` is in the solo bundle). Whoever has a body may fill at once only if it stands **inside the notice's town**, live or far; those are asked first. Otherwise one of the able, never one at live work, takes it as their next errand (`Body.carry`), one carrier a notice, given up 15 minutes after setting out; a gear notice is forged on arrival, at that town's bench, from the inputs carried. No bodies at all (`folk` 0, solo, the offline catch-up): as today. `NewsRow` gains `hub?` (absent: the capital), `from?`, `by?`; 8 rows a town; the residents' `newsFacts` reads only the capital's. *Tests*: over an hour **no notice is filled by somebody whose body is not inside its town**; goods and gold move once, on arrival, or not at all; a player fills it meanwhile: the carrier keeps the goods and says nothing false; with one player, carried news arrives at least once in the hour; no news row without a live arrival; a row is never carried twice to one town; `CLOSED_TALK`.
**C7.** `gs.setoff`, only to players inside Hollin Cross, made once in 5 s for all of them: up to 12 rows `[n, act, what, x, y, lo, hi, tiles, land]` from `drawn`, dropped as they leave; the page keeps the 3 fit for its level. Pairs through `onLeave`, one waits for one. *Tests*: a row's ground is where that person really goes; nobody waits over 60 s, or for somebody who logged off; both arrive in the same land; nothing sent elsewhere; under 100 B/s.
**C8.** Plain rows on the Contract Board at Hollin Cross only, **Show me** and **Clear**, 3D, `?2d`, phone. *Tests*: counts agree with `gs.folk`; nobody out: an honest line; the pin stays when its row goes.
**C10.** `known(g, a, kind, what, n)` writes for the acting player, only where `g.sim.folk`; past 12 rows, the one told most goes, then the oldest. `sanitizeTown` keeps only `bowl` today: it must keep sound rows too. `greet` as §5b, words from W1; `isKnown` answers C5's question. *Tests*: each event writes one row, a material trade none; a visit gives one greeting, a second visit that day another person or nobody; gear sold on is never mentioned; one who moved greets in the new town; one who left the realm is dropped; the second player sees nothing; old saves load, damaged rows go; a greeting does not change the bond.
**C9.** §6's table, 16 pairs, both benches, two players in two towns, an hour at 90 online; then what §6 allows decides: outside a band, the weight or *Wanted* changes first, never a price.
