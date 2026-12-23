# Realm purse: homes, where the shared realm's savings go

Pillars 1 (living realm), 2 (player-driven economy), 3 (many paths). For the player: what a beginner gathers finds a buyer, money keeps its worth, and
the adventurers have something they save for. The shared realm only (`RealmPop.homes`); solo keeps its own design (`hands2.md`), its saves and its hashes.
Measured with `scripts/realmpurse.ts`: a real host with nobody about, 1,000 adventurers (about 450 online), 5 s steps (3 hours at 1 s gave the same
flows). A seed is the adventurers' dice; the map is the realm's own.

## 1. What was wrong
Seed 7 without homes (11 within 3% of it at 1 and 3 days):

| | gold in (M) | out | all there is | median purse, p90, p99 (k) | richest tenth holds | goods under .45x, over 2.7x worth, of ~115 |
|---|---|---|---|---|---|---|
| 1 day | 25.9 | 12.6 | 15.6 | 1.7, 25, 252 | .83 | 37, 18 |
| 3 days | 94.6 | 57.6 | 39.2 | 1.8, 54, 565 | .88 | 44, 12 |
| 7 days | 283.9 | 217.6 | 68.5 | 2.3, 132, 854 | .85 | 44, 17 |

- **In** (3 days): beasts 62M, the store 32M (24M for goods, a third of it rime shards; 7M for gear). It grows with the adventurers' levels. **Out**:
  upkeep 24M, commissions 11M, tax 11M, deaths 10M, repairs 1M.
- **Where it stops:** fighters spend what they earn (median purse 1.3-1.9k). It ends with gatherers and crafters, who sell and want nothing: the best tenth
  of the gatherers hold over 327k each, of the crafters 140k. Only `upkeep` (silent, 4% an hour) held it back.
- **So a want is missing, not a tax.** The same hole shows in the prices: some 40 goods lie at the store's floor.

## 2. The rules (`src/game/homes.ts`; numbers in `REALM2_POP.homes`)
One who has more than 2,000 gold keeps a home.
1. **The house uses goods.** At the Post, after their own needs, they try 6 goods and bid for at most 3 that go for under 0.6 of their worth: 1.15x what the
   good goes for, never over 0.6 of its worth, for 2% of the purse, 200 units at most. What those bids bring is used up at home, never what they had or gathered.
   Never what a beginner has to buy (`forTheRoad`): of the first two tiers what heals, mending kits, raw fish and bars; and tonics for a fight up to the third.
2. **The cellar and the stove come first.** The first good they try is rime shards (two in three) or cinders.
3. **Work on the house.** Every 4 hours or so, 0.4 of what they have over 2,000 goes to the builders: at most 5,000 the first time, then as much as was put in
   before. 5k in all makes a room of their own, 25k a cottage, 100k a house with a garden, 400k a hall, 1.6M an estate.

Heard: the house's new name is a deed, and its owner says so on the realm's chat wherever they are, at most once in 20 minutes (measured: 1.5-1.9 an hour);
of a bill, or of what they bought, one speaks only near a player. Only from the real event. The player pays none of it.
Ledger: `goldOut.homes`, `matOut.homes`; also new on a shared realm, at worth: `matIn` (`vendor`, `places`, `firstlands`, `ruins`) and `matOut.places`.
Tried (a day, seed 7, gold in for 1 out): rule 1 alone 1.83; 1 and 3 1.24, but the store still bought 130k an hour of goods, most of it shards: hence rule 2.
Not done: more upkeep for the rich (hidden), less gold on beasts (the player earns it too).

## 3. The gate: four fresh seeds, run once
**This table is the first version, before beginners' goods were left alone; what is built now is measured in 3b.**
Bounds written after the prototypes on seeds 7 and 11, before any of these runs, and not changed since (the last
tuning, on 7, 11, 23, 42, gave 1.07-1.08 and 10.3-11.5M). Means of 909, 1010, 1111, 1212 at 72 h, the same seeds without and with homes:

| | without | with | bound | |
|---|---|---|---|---|
| gold in for 1 out, 24-72 h | 1.52 | 1.07 | 1.2 | holds |
| all the gold there is | 38.2M | 10.6M | half | holds |
| goods under .45x worth | 44.5 | 8.8 | 15 | holds |
| goods over 2.7x | 9.8 | 13.5 | 20 | holds, but worse |
| the store's gold for goods, an hour | 359k | 23k | 40% | holds |
| richest tenth holds | .86 | .65 | .75 | holds |
| median purse | 2,189 | 2,081 | not lower | **misses by 5%** (seeds: 2.04-2.32k without, 1.95-2.26k with) |
| gathering an hour, levels 5, 20, 50 | 752, 2,212, 32.8k | 1,197, 3,130, 33.2k | not lower (5, 20) | holds |
| 8 meals and 2 draughts, x worth, levels 5, 20, 50 | .34, .34, 2.94 | .59, .54, 3.09 | 1, 1, 1.1x without | holds |
| a piece of gear (median asked), levels 5, 20, 50 | 53, 161, 433 | 80, 176, 371 | none | |

The miss is small beside the spread of the seeds and is not tuned away. A beginner pays 0.59 of worth where it was 0.34: dearer, though they earn 59% more.
**A week** (seed 7): 15.0M in all against 68.5M, 1.02 gold in for 1 out over days 6 and 7, median 2.4k, p99 95k, 9 goods at the bottom, 20 at the top.

## 3b. After QA: beginners' goods left alone
With homes, QA found shelves of a beginner's goods empty more often. The rule above was tuned on seed 1010, then run on two more fresh seeds, 1313 and 1414, with and without homes:

| (1313, 1414) | without | with | bound | |
|---|---|---|---|---|
| gold in for 1 out, 0-24 h | 2.07, 2.12 | 1.39, 1.35 | none | |
| gold in for 1 out, 24-72 h | 1.54, 1.52 | 1.06, 1.06 | 1.2 | holds |
| all the gold there is, 72 h | 39.9M, 38.2M | 11.7M, 10.9M | half | holds |
| goods under .45x worth | 44, 42 | 19, 19 | 15 | **misses**: 13 of the 19 are the goods left alone, which stay cheap |
| goods over 2.7x | 10, 9 | 17, 12 | 20 | holds |
| the store's gold for goods, an hour | 360k, 358k | 58k, 65k | 40% | holds |
| richest tenth holds | .88, .86 | .64, .62 | .75 | holds |
| median purse | 2,037, 2,087 | 2,151, 2,115 | not lower | holds |
| gathering an hour, level 5; 20 | 721, 741; 2,205, 2,295 | 1,007, 1,147; 2,761, 2,975 | not lower | holds |
| meals and draughts, x worth, levels 5, 20; 50 | .34, .34; 3.09, 2.97 | .34, .34; 3.13, 3.11 | 1; 1.1x without | holds |

**Shelves**: % of 72 hours' minutes with nothing for sale at all (in brackets: too few at 1.5x worth or less), without and with homes:

| | 1313 | 1414 |
|---|---|---|
| minnow, grilled minnow | 0 (0) and 0 (0); 2 (7) and 1 (5) | 0 (0) and 0 (0); 3 (6) and 1 (2) |
| smoked trout | 4 (15) and 3 (12) | 2 (11) and 2 (10) |
| mending tonic; draught | 1 (1) and 1 (2); 1 (2) and 1 (3) | 1 (1) and 1 (1); 3 (4) and 4 (6) |
| kit_mend_1 | 3 (3) and 5 (5) | 2 (2) and 2 (2) |
| **kit_mend_2** | **0 (0) and 80 (80)** | **0 (0) and 77 (77)** |
| bar_iron | 13 (38) and 15 (73) | 16 (64) and 17 (75) |
| pot_quillguard | 4 (11) and 6 (19) | 4 (12) and 4 (14) |
| pot_wrath | 19 (19) and 39 (64) | 29 (54) and 28 (72) |
| plank_pine (not left alone) | 0 (1) and 7 (12) | 1 (1) and 7 (12) |

Food, draughts and the first kit are mended. **The second kit, iron bars and wrathroot are not** (3c). The second kit
comes and goes by the realm's luck: on seed 1010 it was the realm without homes that had none. Leaving its leather alone too was tried for a day: 69% on 1313, 1% on 1414; not kept.
All consumables left alone, at any tier: 28 goods at the bottom on seed 1010 against 21; not kept.

## 3c. The second kit, traced
On the base with Kilncraft open. Not its makers and not its leather: 2,000-3,400 are made a day, with homes or without, and **nobody asks for it** (0-13 sold a day, no bids). A maker sends a good to the
store once they believe it is worth no more than 1.05x the store's price (.35 of worth). Without homes that belief happened to freeze at .39, so a few always lay unsold at the Post; with homes it froze at .36.
**Rule 4** (`shelfWants`): where there are homes, a beginner's good is not sold to the store while fewer than 5 of it are for sale at the Post; it is put up there. Fresh seeds, 24 h, without and with homes:

| | 1515 | 1616 | target | |
|---|---|---|---|---|
| kit_mend_2, minutes with none | 46%, 0% | 0%, 0% | not more often | holds |
| kit_mend_1, minutes with none | 12%, 13% | 4%, 6% | none | |
| bar_iron, price x worth | 1.07, 1.19 (1.12x) | 1.12, 1.15 (1.03x) | 1.3x | holds (in the last 6 hours 1.21x, 1.30x) |
| pot_wrath, price x worth | .77, 1.09 (1.41x) | .56, .78 (1.41x) | 1.3x | **misses** |
| gold in for 1 out | 2.11, 1.40 | 2.06, 1.37 | none | |
| goods under .45x worth | 44, 27 | 44, 25 | none at 24 h | |

Wrathroot: as many are made and sold as without homes (within 10%), at about its worth. Leaving emberthistle and cinders alone too was run on the same two seeds: 1.63x and 1.27x, so what it is made of is not
the cause; not kept. Likely more fighters with the gold to bid for it; not traced.

## 4. A realm that already runs
(First version; not run again. A beginner's basket no longer climbs: houses do not bid for it. Logs, ores and herbs still do.)
Seed 7's third day, opened with homes. All the gold: 39.2M, 39.1M after an hour, 38.1M after 6, 28.2M after 24; the median purse 1.8k to 2.6k. The basket of a level 5 goes from
.34 of its worth to .50 in the first hour, .59 at 6 h: the savings are spent over days, but **cheap goods do climb within the first hours** (without the 1.15x, .59 in the first hour).
`AgentState.home` is optional and mended on load: no `SAVE_VERSION` bump.

**Tick** (20 Hz, one realm hour from the same saved state, nobody near, 6 runs each, alternating): p95 1.11 ms without, 1.07 ms with; p99 2.7 and 2.5: no
difference to be seen. (A first set of two each, run while the PC was busy with other work, read 1.13 and 1.57 and was replaced by this one.)

## 5. Watch, and what is left
- Watch: the price of wrathroot, the shelves of 3b and 3c, goods "always bought out", what beginners pay, the high tail. Digest: `goldOut.homes` should be the largest line out, about two fifths of it.
- Not measured: a realm with players trading in it (one stood in town for 8 h, for the chat); a week on more than one seed; a second realm hour of old states on other seeds.
- Left: high-level food and draughts at 3x worth (with and without homes: too few cooks and brewers of that level); trap goods and curios at the top; a house nobody can see (a row on
  the profile, once the realm's profiles open). The beasts' gold still grows with levels: past a week the house takes up what comes, it does not lower it.
