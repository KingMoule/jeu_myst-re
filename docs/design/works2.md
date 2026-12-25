# The season's work: a common work that never runs out

Status: judged by the panel on 24 Dec (editor REWORK 3.5, sim GREENLIGHT 3, skiller GREENLIGHT 3.5), amended and cleared to build. Measured on
main v0.254.1 and v0.256.0 (solo, headless). Figures marked (est.) are guesses.

## Panel, 24 Dec: how each ruling was handled
| ruling | where |
|---|---|
| 1. A raising lifts no line above 60%; only hands crown | 3.4 |
| 2. A stage reached waits, goes up at the end of a raising, and stands until the turn; wear moves the xp and the bars only | 3.3, 7 |
| 3. The crew is never cut; six adventurers join the residents at Dusk; "Call them for Dusk" puts my name down | 3.4, 10 |
| 4. The season's opening festival first, then the work; the Stack is the town kiln's chimney; no tonics; the realm's page stays silent | 3.1, 3.7 |
| 5. Points 1/2/4/8, made goods double; stone in tiers 1 and 2 only | 3.2 |
| 6. One ribbon a season, gilded at 100 marks if crowned, present or not; no board; "Last load" | 3.5, 7 |
| 7. Wage of a hand, heaps, moving details, tonics cut; shared scaffold and foundations: **7 drawings** instead of 16 | 7 |
| 8. Share of a purse 2 to 10% by person; realm gifts of 3 at most; quieter chat; 150 givers on the realm's second day | 3.6, 5, 6 |
| 9. Gate on units for sale; metal line run | 4, 5 |
| 10. Roadmap: "The works run out" is answered, "Purses inflate" stays open | 4, 12 |

One rule was added to make ruling 2 hold: **a stage that waits brings the crew even with an empty chest** (3.4). Few purses pass 5,000 in a
young world (90% are under 5.4k at 6 h), and without it nothing would ever go up there.

## 1. What and why
**Fantasy.** Something big always stands half-made beside the Mason's Yard. The whole realm feeds it, and when the crew hoists what
waited on the ground, some of it is mine and I am holding a rope.

- Pillars 1 (living realm), 2 (economy), 6 (respect for time). Owner: content at every stage, linked systems, a deeper economy with the
  adventurers inside it. Critics' lines answered: the works run out, adventurers do things together. Purses inflate: helped, not closed.
- Feeds L1 (xp of the season's gathering skill), L7 (demand for glutted raws, coin out), L15 (names, a crew one sees). Draws on L1, L2,
  L4 (hides), L9 (crops), L12 (the season).
- **Nearest neighbour**, as the panel saw it: a public building that every hand feeds and that gives everyone a boon for a while, in a
  well-known MMO. **What is ours is the crew you call and the purse's share**: the coin of the rich is not a score, it becomes people who
  walk over and hoist in front of you, and nothing goes up without them. A builder short of time protects these two first.

**In one paragraph.** Each season (3 days) has its own work. It takes four sorts of goods, any tier. The crew uses half of what lies there
every 12 hours, so it always wants more. How full it is gives everybody a little xp in the season's gathering skill. When it is full enough for
the next stage, that stage waits, ready to raise, until a crew hoists it; then it stands for the rest of the season. Adventurers keep the goods at
about 60% by themselves; only players bring it to its crown. Rich adventurers pay a share of their purse into its chest, and the chest pays the crew.

## 2. The player's evening
**Level 5, two minutes to a quarter of an hour**
1. By the Mason's Yard stands a scaffold with the lower half of a bent-wood arch. Its badge: "The Green Arch, 2 of 3. Last load: Maren."
2. The Yard's window opens on it. First my marks: "0 marks. The ribbon at 25." Below, four bars (Wood 61%, Herbs 60%, Hides 44%, Food 58%).
3. "Everyone gathers wood with +6% xp while the crew has goods."
4. My 14 pine logs, 5 hides and 6 minnows light up. One button, "Give what you can spare": +25 marks, the bars move.
5. "Sapwake ribbon earned." It took one trip to the pines, and it is mine for good.
6. The badge now says "Last load:" and my name. An adventurer passing the Post sees the same.
7. The chest holds 11,000 gold, "a share from 8 heavy purses". I am asked for no gold.
8. "Call the crew" is lit. I press it. Six adventurers drop what they do and walk over. I take a rope with one click.
9. They hoist, dust flies. "Held a rope with six others: +10 marks." One of them says so in chat.
10. I go back to logging at +6% xp. A week away costs me nothing: the ribbon stays and another work stands.

**Level 60, an hour**
1. I come back after two days. The Cinder Stack stands where I crowned the Arch; my Sapwake ribbon was gilded while I was away.
2. It is at stage 2. Metal is lowest at 38%: hardly a bar is for sale at the Post, so few give them. That is my trade.
3. Points double with each tier, and again for made goods: a star bar is 16, a copper bar 2, a pine log 1.
4. I smelt 20 cobalt bars and give them: +160. Metal jumps from 38% to 91%, further than the adventurers ever bring it.
5. The whole stands at 68%. Thirty oak planks fill the wood line, eight slate blocks do the rest: 80%.
6. "The crown is ready to raise. Last load:" and my name. Nothing changes on the scaffold yet: it waits for the crew.
7. I call them. On the realm the button reads "Call them for Dusk, 11 min"; it puts my name down, and I may leave.
8. At Dusk the residents and six adventurers haul the top up, and the scaffold comes down. The realm hears whose load it was.
9. Everyone mines at +10% xp. I mine through that hour, and so do they. I have 330 marks: my ribbon is gilded.
10. By morning the crew has used up the goods and the xp is back at +6%. The Stack still stands crowned, until the season's end.

## 3. Rules and numbers
### 3.1 The four works (ids immutable once shipped)
| id | season, skill | name | lines | what one sees at the crown |
|---|---|---|---|---|
| `tw_green_arch` | sapwake, logging | The Green Arch | wood, herb, hide, food | bent poles, lashings, leaves and blossom |
| `tw_cinder_stack` | cinderwane, mining | The Cinder Stack | stone, metal, wood, food | a square chimney, a glowing throat |
| `tw_slip_hull` | greyrun, fishing | The Slipway Hull | metal, wood, hide, food | ribs, planking, a mast with a pennant |
| `tw_long_tent` | stillwhite, herbalism | The Long Tent | hide, wood, stone, food | poles, hides, lanterns |

The Cinder Stack is **the new chimney of the town kiln**, the one that The Banking of Coals feeds. Its description says so in one sentence, without
saying where the kiln stands (solo: in the Yard; realm: its own plot).

### 3.2 Goods
| line | goods taken | raw, tier 1/2/3/4 | made, tier 1/2/3/4 |
|---|---|---|---|
| wood | `log_*`, `plank_*` | 1 / 2 / 4 / 8 | 2 / 4 / 8 / 16 |
| stone | `st_*`, `blk_*` (**tiers 1 and 2 exist, no more**) | 1 / 2 | 2 / 4 |
| metal | `bar_*` | | 2 / 4 / 8 / 16 |
| hide | `hide`, `leather_*` | 1 (one tier) | 2 / 4 / 8 / 16 |
| herb | `herb_*` | 1 / 2 / 4 / 8 | |
| food | `fish_*`, `crop_*`, `food_*` | 1 / 2 / 4 / 8 | 2 / 4 / 8 / 16 |

Written out as id lists in the data (generated once from these prefixes, only ids that exist, tiers 1 to 4), so a later good never slips in by its name.

### 3.3 Fill, the crew's use, stages
- A line is full at **300** points, the whole at **1,200**. A full line takes nothing more; an op takes only what fits and leaves the rest in the bags.
- The crew uses it up: `pts * 2^(-(now - at) / 12 h)`, computed when read. No tick, no cost. The words are always "the crew uses it up", never "wears away".
- **Ready.** The whole reaches **25 / 50 / 80%**: stage 1 / 2 / 3 is ready (`ready = max(ready, that)`). It stays ready even if the goods run down again.
- **Raised.** Only the end of a raising raises, and **one stage each time**: `raised = min(ready, raised + 1)`. With goods for two, the second waits
  and the crew comes again soon (3.4): the player sees two raisings, never a jump. `raised` never falls before the turn: what was hoisted stands.
- **The boon** follows the goods: +3% xp from 10% of the whole, +6% from 35%, +10% from 65%, never above the stage raised (1 / 2 / 3). In the
  season's gathering skill, for every player and adventurer. No gold, no yield, nothing saved for it.
- The crown needs 960 of 1,200 and adventurers stop at 720: **240 points by hand**, on two lines at least (a line has 120 left above 60%).

### 3.4 The chest and the raisings
- Chest: gold paid in by adventurers (3.6). It pays nobody back; a raising spends all of it. The gold leaves the realm when it goes in.
- A raising is due **every 4 h**. It is held if the chest has **500** or more, **or if a stage is ready**. A player at the work may **call the crew** on the same
  condition, **1 h** after the last one. Otherwise the button is grey and says why ("The crew rests, 40 min").
- Crew: `min(12, 4 + floor(chest / 5000))`. It lasts **4 minutes**. At its end one stage is raised, and each line gains **24** points **but is never lifted above
  60%** (180); a line already higher is left alone. So calls alone never crown it.
- If goods for a second stage were in before that lift, the next raising is due at once: on the realm at the very next Dusk, without the hour's
  rest; solo as soon as the crew has rested (`next` is brought forward, nothing new is saved). A stage the lift itself made ready waits its 4 h.
- **Take a rope**: one click within 4 tiles while it lasts, no goods, 10 marks, once per raising.
- **On the realm** a raising falls on the next Dusk (36 minutes at most). The town's residents come, and **up to six adventurers already in town** join them
  (not a guest of the supper, not in a fight, not out with a player). The button reads **"Call them for Dusk"**, shows the minutes left, and puts my name
  down; pressed by a second player, it adds theirs. Every name down gets the rope's 10 marks at the end, **even if they have left**. Name and rope count once together.
- Nobody there: the raising happens all the same. A raising missed costs nothing.

### 3.5 The player's marks
- 1 point given = 1 mark. A rope, or a name put down for Dusk = 10. No gold is asked, no gold is ever paid out, no goods come back.
- **One ribbon a season, at 25 marks**, kept for good. It is **gilded** for everyone who has **100 marks** in a season whose work was crowned, in the game
  or not: at once if the crown goes up while they are in, otherwise when they next come in. The order does not matter (marks first or crown first).
- Marks start again with each work. Ribbons are counted by season name: "Sapwake ribbon x3, 1 gilded". Four rows at most, for ever.
- No board of givers. **"Last load: X"** stands on the badge; the crown's line and the Chronicle name who brought the load that made the crown ready.

### 3.6 Adventurers (all at the Post, in `tradeAtPost`, on screen and off, solo and realm)
At most once per **2 h** each (runtime only, not saved), **without a die**, so nothing else in the sim shifts by a roll:
1. **Goods.** The emptiest line under **60%** first. From the bag, the lowest tier they hold more than 6 of: half of what is over 6, **6 at most; 3 at most on the
   realm**, where there are many more of them.
2. **Or buy.** Nothing to spare and 1,500 gold or more: up to 6 (realm 3) of a line's good off the book, at no more than 1.2 x base.
3. **Coin.** Of what they hold above **5,000**, a share that is theirs for life: `0.02 + 0.08 * hash2(number of the id, 0, 7177)`, **2 to 10%**, 6% on average.
   Realm: a sixth of that share (0.3 to 1.7%), 500 gold at most, because homes already do this work there (docs/design/realm-purse.md).

They stop at 60% of a line: they keep the work alive and never crown it.

### 3.7 When a work begins and ends
- **Solo: when the season's festival closes** (6 h after the turn). Until then last season's work stands and is still fed, with its own skill and marks. In one line:
  `workIndex = seasonIndex(now - FEST_LEN)`. If the festival's goal was met (`FestivalSave.ok`, same `idx`), every line starts at **25%** and stage 1 is ready.
  The line: "What was left of the pile went to the first stakes." Goal missed: it starts at 0, and nothing is said about it.
- **Realm: at the turn** (`seasonIndex(now)`), at 0. The realm's page hides the season's turn and its festival (`src/ui/seasons.ts`, `g.sim.mirrored`). So there the line names the
  work only ("The Cinder Stack is staked out by the Mason's Yard. It wants stone, metal, wood and food."), and the window shows no countdown and
  no word of season's end or festival. In solo the window may say "stands 1 d 4 h more".
- **A stage whose goods are all in goes up with the turn** (`raiseAtTurn`): every one that waits, at once, with no crew and one line (the crown's, or the last
  stage's). Names that were down get their 10 marks. The ribbon is gilded as after any crown: at once in the game, on the return for who was away.
  Live, during a catch-up, solo and realm alike. Goods given before the turn are never lost to the clock.
- The old work leaves one row in the Chronicle ("The Slipway Hull was crowned; the last load was Maren's"). Its scaffold, chest and marks go with it. Stage 0
  says "Staked out. It wants its first load."; no warning, no red, no "failed".

## 4. What was measured
Prototype of 3.3, 3.4 and 3.6 wrapped around `tradeAtPost`; no player. `catchUp` in 2 h steps, 72 h.
**First pass** (Green Arch, 6% for all, points 1/2/3/4, raisings not capped):

| 72 h | seed 7 off | on | seed 11 off | on | seed 23 off (6 h steps) | on |
|---|---|---|---|---|---|---|
| gold in | 13.66M | 13.06M (x0.96) | 12.76M | 11.82M (x0.93) | 13.41M | 13.37M (x1.00) |
| gold out | 6.13M | 7.72M (**x1.26**) | 5.46M | 6.21M (**x1.14**) | 6.06M | 7.43M (**x1.23**) |
| of it the chest | | 2.39M | | 2.21M | | 2.57M |
| median purse | 17.6k | 12.8k | 15.8k | 10.9k | 9.5k | 8.4k |
| all purses | 4.99M | 3.18M | 5.34M | 3.64M | 5.16M | 3.73M |

**Second pass, the metal line** (Cinder Stack, the rules of this version: points 1/2/4/8 and double, shares of 2 to 10%, raisings capped at 60%;
not in the prototype: the crew that comes for a waiting stage, the start after the festival, the bars smelted):

| 72 h | seed 7 off | on | seed 11 off | on |
|---|---|---|---|---|
| gold in | 13.66M | 13.32M (x0.98) | 12.76M | 12.29M (x0.96) |
| gold out | 6.13M | 7.57M (**x1.23**) | 5.46M | 6.56M (**x1.20**) |
| of it the chest | | 2.30M | | 2.17M |
| median purse | 17.6k | 17.6k | 15.8k | 11.3k |
| all purses | 4.99M | 3.71M (x0.74) | 5.34M | 3.77M (x0.71) |
| all purses, hour 48 to 72 | +52% | +47% | +63% | +46% |
| bars for sale at 6 / 24 / 48 / 72 h | 16 / 0 / 0 / 0 | 27 / 0 / 0 / 0 | 0 / 11 / 0 / 0 | 0 / 0 / 0 / 0 |
| wood, stone, food for sale at 72 h | 894, 46, 520 | 802, 355, 1,872 | 568, 156, 402 | 2,202, 246, 344 |

- **The metal line fills from bags, not from the Post**, where bars are missing with or without the work: 50% and 61% (seed 7), 14% and 41% (seed 11) at 6 h and
  24 h, then 54 to 56%. 107 to 135 bars in 72 h. So a gate on bars for sale would say nothing: section 5 counts bars smelted instead.
- **The whole reaches 50% by hour 6 to 8 and then sits at 50 to 63%, never near 80%.** 16 and 17 raisings, 152 of about 160 adventurers gave, about 530
  gifts, 2,070 and 2,110 units.
- **Stone may be the good that feels it**: fieldstone at 72 h went from .75 to 2.57 of base on seed 7, and from .49 to .39 on seed 11; one of the two old
  works that also want it had 75 points instead of 116 on seed 7 and as many as before on seed 11. Two seeds do not settle it: section 5 has a row and a remedy for each.
- **The Slipway Hull**, seed 7: gold in x0.95, out x1.22, chest 2.25M, all purses 3.87M (x0.78), 156 givers, 133 bars, 827 hides, whole at 51 to 63% from hour 8. Fieldstone
  stood at 1.62 of base there although the Hull asks for none, so part of the rise above is chance.

**What it does not do.** It slows the rise of purses; it does not stop it. With it, all purses together still grew by 31% (Arch) and 47% (Stack) from hour 48 to hour
72 on seed 7, against 52% without it. **"Purses inflate" stays open**; more belongs to upkeep bands (hands2.md), not here. The realm was **not** measured.

## 5. Economy
- Faucets: none, in gold or goods.
- Sinks: ledger `out` **`season`** (the chest); `ledgerGoods('out', 'season', mat, n)` for goods, at base value (about 20k in 72 h: small).
- Realm: the chest takes about 270k a day against some 19M a day out, about 1% (est.).

**Gate** (five seeds, 72 h, `SEASON_WORK` off against on, mean of the seeds, **once per work**: the script forces the season):
| | bound |
|---|---|
| gold in | at most x1.05 |
| gold out | x1.10 to x1.45 |
| all purses, 72 h | at most x0.90 of off |
| median purse, 6 h | within 15% of off, never under 600 |
| **units for sale at the Post**, by family asked (wood, stone, food, herb), mean of the 2 h samples from hour 24 | at least x0.70 of off |
| units for sale, metal and hide | reported, no bound: off is already 0 to 16 bars and 0 to 10 hides |
| bars smelted and leather tanned by adventurers, 72 h | at least x0.95 of off |
| price of fieldstone, 72 h | reported; above 2 x base on the mean, the adventurers' mark for stone goes from 60 to 45% |
| the four old works, points at 72 h | reported; below x0.70 of off, an adventurer gives to an old work first |
| whole, from hour 24, no player | 50 to 65%, stage 2 raised, **never 3** |
| catch-up time ("processor") | at most x1.05 |
| save, packed | at most +1.2k characters |
| realm (`scripts/realmpurse.ts`, 72 h, seed 7) | gold in per 1 out within .03 of off; homes' share of out within 5% |
| realm, second day | **at least 150 different givers** |

**Rulings (after the first run).**
- A row that compares stocks or purses between seeds (units on sale, all purses, median purse) is judged on the **median of the per-seed ratios**, not on the totals: one glutted seed moves a total. `seasongate.ts` prints both.
- Catch-up time is judged on **alternated repeats** of one seed (`--seeds 7,7,7`, then `--table rows.jsonl,repeats.jsonl`): a single run a side moves by about 15%.

**Measured** (T7, seeds 7 11 23 31 47, 72 h, tree `39ed26aa`; on/off, "total / per-seed median" where two are given; ** = the judged one):

| row | Cinder Stack | Slipway Hull | Green Arch | Long Tent | verdict |
|---|---|---|---|---|---|
| gold in | 1.03 | 1.01 | 1.03 | 1.03 | pass |
| gold out (chest 2.4 to 2.5M) | 1.20 | 1.21 | 1.19 | 1.24 | pass |
| all purses, 72 h | .75 / **.78** | .75 / **.75** | .76 / **.77** | .77 / **.76** | pass |
| median purse, 6 h | 1.07 / **1.08** | 1.06 / **1.20** | 1.05 / **1.13** | 1.16 / **1.09** | **FAIL Hull**, accepted |
| on sale: wood | .98 / **.95** | .98 / **1.04** | .36 / **.66** | .86 / **.90** | **FAIL Arch**, accepted |
| on sale: stone | 1.01 / **.93** | not asked | not asked | .99 / **.99** | pass |
| on sale: food | .98 / **1.00** | .92 / **.91** | .99 / **.96** | .98 / **.97** | pass |
| on sale: herb | not asked | not asked | .91 / **.83** | not asked | pass |
| on sale: metal (reported) | .67 / 1.21 | .20 / .12 | not asked | not asked | - |
| on sale: hide (reported) | not asked | .88 / .97 | 1.07 / 2.95 | 1.53 / 2.00 | - |
| bars smelted | .97 | 1.02 | .99 | 1.00 | pass |
| leather tanned | .96 | 1.01 | .96 | 1.13 | pass |
| fieldstone on, x base | .50 | .53 | .65 | .87 | pass |
| old works, points | 1.01 | 1.06 | .98 | .96 | pass |
| whole from 24 h (raised 2, never 3 in all 20) | .58 | .57 | .60 | .60 | pass |
| catch-up, processor | .90 | 1.01 | 1.03 (repeats **.98**) | 1.04 | pass |
| save, season's fields | 100 chars | 99 | 101 | 102 | pass |
| metal line, % at 72 h | 46 to 54 | 45 to 51 | - | - | reported |

**Both FAIL rows are accepted by the lead for this release.** Five seeds cannot decide them (Green Arch wood: per-seed ratios from .16 to 1.43; Hull median purse: .77 to 1.42); gold in, gold out and the whole pass; and a change of a number moves gold in by about its own bound. No number changed, no other statistic taken. To be measured again on ten seeds or more (`docs/ROADMAP.md`, Economy health).

Outliers, with what is known of their cause:
- Green Arch wood, seeds 23 and 47: with the switch off, logs pile up unsold at the Post (7,235 and 9,956 units, the other seeds 1,230 to 1,516); with it on they do not (1,142 and 2,401), ratios .16 and .24. Adventurers give and buy what would have piled up; which of the two does more is not traced. The other ratios are .66, .93 and 1.43, so the median is .66 and the row still fails (.75 was median on over median off, another figure).
- Long Tent median purse, seed 7: 654 off, 1,331 on (2.04). Cause not traced; the other ratios are .77 to 1.21.

Trials for the two failing rows (the work named, `on` side only, no number changed): Green Arch with `AGENT_LINE` .50: wood .83, whole .506, bars .95, gold in 1.03 (all pass, the last two closely). Slipway Hull with `BUY_CAP` 1.0: median purse 1.08 (pass, gold in 1.00). Neither has been run on the other three works. Also tried on Green Arch wood (median): `AGENT_LINE` .45 .76 (whole .46, fails), `BUY_CAP` .8 .61, `GIVE_KEEP` 24 .59; on Hull purse: `BUY_GOLD` 3000 1.26.

**Realm** (48 h, 1,000 folk, seeds 7 and 11, tree `336b402d`, off to on): gold in per 1 out 1.163 to 1.157 and 1.192 to 1.179; homes' share of out .421 to .411 and .411 to .412; chest 1.04% and .94% of out, 31k and 28k a raising; givers on day two 557 and 596; 12 raisings in 48 h, 6 adventurers in each; whole .60 from hour 24, stages 1 and 2 raised within the first hour, never 3. All pass. Tick 7.31 to 8.25 ms and 6.86 to 7.68 ms (reported, one run a side, no bound).

**One stage per raising** (tree `76810eb6`, `--stages`: the four works, seeds 7 and 11, switch on, run to an hour past the turn). No player: stage 1 up at h 4, stage 2 between h 5 and 12, never 3. The crown with the goods in at h 25: up at the next raising (h 25 to 28). At h 71 with the crew called: up at h 71, 8 runs of 8. At h 70 with no call: **missed**, 8 of 8; the last raising that comes by itself begins at h 68 or 69, so goods left after it without a call miss the turn (the last 3 to 4 h of 72). By the code the same 4 h tail stood before this change, a call closes it, and no number removes it (only a raising at the turn would: code). Realm, seed 7, 48 h: stage 1 in hour 1, stage 2 in hour 2, never 3; 13 raisings, 6 adventurers in each; gold in per 1 out 1.153 (off 1.163), pass; givers on day two 595. The realm's turn is past a 48 h run: by the code, with a name down the crown misses only if the goods land after the last Dusk the crew can use (36 to 72 min). **Since then** a stage that waits goes up at the turn itself (3.7), so none of these is missed any more; `--stages` was not run again.

## 6. What adventurers say (each from a real event, through `director.allow`, `Prio.Need` as `masonSay`)
| event | when | variables | lines |
|---|---|---|---|
| `gave` | a gift of 4 units or more; on the realm 3 | n, good, work | 8 |
| `bought` | bought off the book for it | n, good, work | 4 |
| `wage` | 500 gold or more into the chest, **one line in 20 minutes at most** in solo; from 100 on the realm | gold, work | 6 |
| `crew` | took part in a raising, at its end | n (crew), work | 8 |
| `crowned` | stage 3 raised; speaker: one of the crew | work, player (whose load made it ready) | 6 |
| `beside` | the player took a rope beside them | player, work | 5 |

Also `recordDeed` for a raising. System lines: a stage ready, the crown, a new work (one wording for solo, one for the realm, 3.7). None of the words of `CLOSED_TALK`
in any line, solo or realm. A line picks its wording by `hash2`, never by the sim's stream.

## 7. What is seen
- **Where.** `seasonSite(g)`, one function for sim, 3D, 2D and sound. Solo: searched near the Yard as `workSites` does, 2 tiles clear on each
  side, not on the Waystone's tile. Realm: town tile **[20, 5]**, open yard ground 9 tiles south of the Yard's door. Not solid: no path changes.
  `workSites` caches its first answer and the realm's lists fill as chunks wake: this site must not go through that cache.
- **Seven drawings** (`render/seasonlooks.ts`, string matrices on one 26 x 30 footprint, `half` 5 to 7; voxels in 3D, sprites in 2D, from the same rows):
  3 shared (**stakes** and string, **foundations**, **scaffold**) and 4 **tops**, one per season.
  | stage raised | drawn |
  |---|---|
  | 0 | stakes |
  | 1 | foundations + scaffold |
  | 2 | foundations + scaffold + the lower half of the top (the same rows, cut in code) |
  | 3 | foundations + the whole top; the scaffold is gone |

  So a top must read in its lower half too (ribs, poles, courses). Only `raised` moves the drawing, never the goods.
- **Ready to raise**: the badge says so and carries a small mark; the drawing does not change.
- **Raising.** Crew in a ring facing it, two ropes from its top to the nearest two, `workPuff` every few seconds, a hammering sound that already
  exists; the new stage appears at its end, in front of whoever is there.
- **Badge** within 6 tiles: name, "2 of 3", "Ready to raise", "Last load: X". While a crew raises, one line only: "The Slipway Hull, raising now".
- **Window**, from the top: my marks and ribbon, the four bars, the boon, the one main button, single goods, crew and chest. **Phone:** bars in two columns.

## 8. Saves and the wire
- `WorksSave.season?: { idx, at, pts: number[4], ready, raised, chest, next, lastRaise, last?: string, by?: string, called?: Ref[], raise?: { at, until, crew: string[], ropes: Ref[] } }`.
  `last` = who brought the last load, `by` = whose load made the crown ready (names, 24 characters at most). `called` and `ropes` hold 32 refs at most.
- `WorksSave.crowns?: number[]`: the work indexes crowned, last 20. It settles gilding for those who were away (longer than 60 days: not gilded; decided).
- The player's: `WorksSave.own?: { idx, marks, ribbon?: 1 | 2, ribbons: Record<season id, [earned, gilded]> }`; `PlayerWorld.works` becomes `Pick<WorksSave, 'mine' | 'own'>`.
  A name down whose player is gone: the realm adds the marks to their stored `PlayerWorld`, as other late thanks do; if that record is not loaded, on their return.
- Optional all; `ensureWorks` / `ensureOwnWorks` mend them (bad numbers to 0, `raised` at most 3 and `ready` at least `raised`, unknown season dropped, `at` in the future to now). No
  `SAVE_VERSION` bump. An old save gets the current work at stage 0. The four old works, their blocks, marks and quests stay as they are.
- Wire: `s.works` already travels. The realm sends `season` without `called`, `ropes` and any other ref, plus one flag `down` (my name is down), and `own` as theirs.
  `realmdocs.ts` moves `own` with the character; the solo world's `season` and `crowns` are not carried over.
- Ops: `giveSeason()` (raw goods of tiers 1 and 2 in the bags that a line still has room for), `giveSeasonGood(id, qty)`, `callCrew()`, `takeRope()`.
- **Pins.** `SEASON_WORK = { solo: true, realm: true }` in the data. Off: no branch taken, no field written. `tests/before-works2.ts` turns both
  off and is imported first by every test whose recorded hash moves. No pin is recorded again.

## 9. Build plan: three waves, eight tickets
Each file belongs to one ticket. The only files met twice are the new ones that T1 creates empty and one later ticket fills.

### Wave 0, alone: T1 skeleton (`gameplay-programmer`), about 60 minutes
Creates: `src/data/seasonwork.ts` (complete: numbers of section 3, works, goods lists, `SEASON_WORK`), `tests/before-works2.ts`, and with all signatures but empty bodies
`src/data/seasonworktext.ts`, `src/game/seasonwork.ts`, `src/game/raising.ts`, `src/game/worksite.ts` (this one complete), `src/game/realm/duskcrew.ts`, `src/render/seasonlooks.ts`,
`src/render/raisinglooks.ts`, `src/ui/seasonwork.ts` and its CSS file. Save types and mending in `works.ts`, `state.ts`, `actor.ts` (complete). **And every shared hook:**
- `sim.ts`: `seasonGive(g, a, rt)` right after `this.benefactor(a)`; `seasonXp(g, skill)` in `addXp`; `raisingCall` after `gatheringCall` in `chooseTask`;
  `raisingAct` beside `GATHER_REF`; `raisingTick(g, absent)` in the market tick and in `catchUp`, solo and realm.
- `game.ts` `addXp`: `* seasonXp(this, skill)`. `ops.ts`: the four ops. `ui/panels/crafting.ts`: `seasonWorkHtml` / `bindSeasonWork` above the old works.
- `renderer.ts` and the 3D view: one call each to `drawSeasonWork(host, g)` and `drawRaising(host, g)`.
- Realm: `realm/townview.ts` calls `duskRaising(g, at)` as a Dusk begins (after `holdSupper`) and asks `raisingSpot(g, at)` in `gatherAt` (after the season's first day and the Waystone,
  before a mended mark); `realm/folkkit.ts` gets `raise?(n, until, tiles): string[]` beside `sup`; `server/viewer.ts` sends `seasonFor(works, ref)`; `server/realmdocs.ts` moves `own`.

Signatures: `workIndex(g)`, `seasonWork(g): { def, pts, fill, ready, raised, boon, chest, last?, raise? } | null`, `giveGoods(g, who, mat, n): number`, `payChest(g, a, gold): number`,
`seasonXp(g, skill): number`, `addMarks(g, ref, n)`, `endRaising(g)` (rules of 3.4), `mySeasonWork(g): { marks, ribbon, ribbons, down }`; in `raising.ts` `canCall(g): { ok, why, wait }`, `callCrew(g)`,
`takeRope(g)`, `raising(g)`, `raisingTick(g, absent)`.
**Done when** typecheck passes and all old tests are green with the switch on and empty bodies.

**As built by T1 (24 Dec), where it differs from the text above and from section 8. This wins.**
- **New file `src/game/seasonsave.ts` (complete):** the save types, `seasonOn(g)` (the switch), `seasonSave(g)`, all mending, and `seasonWire(season, ref)`, which `server/viewer.ts` calls.
  It stands in for `seasonFor` (viewer.ts already has one of that name) and is in place from the first build, so no other player's ref can leave the server.
- **No flag `down` on the wire.** `called` and `raise.ropes` hold the page's own ref (`'player'`) if that player is in them, nobody else's. So one reading,
  `called.includes(refOf(g))`, holds on the page, on the server and in solo; `mySeasonWork(g).down` is that reading.
- **`WorksSave.owed?: [ref, idx, marks][]`** (64 at most; realm only, never sent): marks for a name down whose player is gone, paid as they are back, over the turn too.
- **`seasonWorkTick(g, absent)`** (T2) runs before `raisingTick` in the same two places: it begins the work, turns it, settles ribbons and what is owed. **`seasonWorkStories(g, since)`** (T2) is the
  Chronicle's row.
- **`beginRaising(g, crew, at, until)`** in raising.ts (complete) is the one way a raising begins, solo and at Dusk: it empties the chest, sets `next`, and turns the names down into the first ropes.
- **The site is a thing to click** (9 tiles from the Yard's door on the realm): `seasonSiteUnder` in `Game.useSite`, `clickIntent` and the hover. You walk there; on arrival
  `ropeOnArrival(g)` (T5) takes a rope, or the Yard's window opens. While a season's work stands, `Game.nearStation('yard')` is true at the site too, so all of that window works from there (blocks, crafts, the solo Kiln tab). The ops ask `nearSeasonWork(g)` (the Yard's door or the site) and `atSeasonSite(g)` for the rope.
- **`spareGoods(g)`** (T2) is what "Give what you can spare" names before the click (T4). `SeasonWorkView.left`: solo only, seconds until the next work.
- Drawing is `drawSeasonWork(g, host, inView, badge)` / `drawRaising(...)`, one call in `renderer.ts` for both views (as `roadCampDrawables`); the 3D view needs none of its own.
- `raisingSpot(g, at)` is asked 5 s **before** the Dusk, `duskRaising(g, at)` as it begins: the first answers whether a raising will be held. `nextDusk(g)` gives the button its minutes.
- Words of a refused op: `SEASON_REFUSED` in `seasonworktext.ts`, read by `ops.ts`.
- Not done: counters of their own for section 12's play data; the ledger's `season`, `crowns` and `own` tell it.

### Wave 1, four in parallel
| ticket | who | files | does |
|---|---|---|---|
| T2 rules | `builder` | `src/game/seasonwork.ts`, `tests/seasonwork.test.ts` | 3.2 to 3.7 but the crew: gifts, use, ready and raised, boon, marks, ribbon and gilding, begin and end, `seasonGive`, `endRaising` |
| T3 look | `technical-artist` | `src/render/seasonlooks.ts`, `tests/seasonlooks.test.ts` | section 7: seven drawings, the four stages, the badge |
| T4 window and words | `ui-ux-designer` | `src/ui/seasonwork.ts`, its CSS, `src/data/seasonworktext.ts`, `tests/seasonwork-ui.test.ts` | section 7's window and phone, "Give what you can spare" (names what it takes before the click; made goods and tiers 3 and 4 only by their own buttons), section 6's lines, four descriptions, system lines in both wordings |
| T5 crew | `gameplay-programmer` | `src/game/raising.ts`, `src/render/raisinglooks.ts`, `tests/raising.test.ts` | solo: due, called, nearest free adventurers walk, ring, end, coarse form; `canCall`, `callCrew` (on the realm: put the name down), `takeRope`; ropes and dust |

T5 needs no body of T2: its tests set the state by hand and mock nothing but `endRaising`. With three builders, T3 goes to whoever ends first.

### Wave 2, three in parallel
| ticket | who | files | does |
|---|---|---|---|
| T6 realm | `gameplay-programmer` | `src/game/realm/duskcrew.ts`, `src/game/realm/folk.ts`, `tests/seasonwork-realm.test.ts` | `duskRaising`, `raisingSpot`; `raise` in folk.ts on the pattern of `sup`; names down and marks for those who left |
| T7 gate | `builder` | `scripts/seasongate.ts` | section 5's table, pass or fail, five seeds, the Stack and the Hull first; reports, changes no number |
| T8 QA | `qa-tester` | none | old save, both views, phone, two players on the realm over a Dusk, one hour live in solo, pins |

The lead tunes from T7's figures: the coin's share (mean 6%) may move between 4 and 8, the adventurers' mark for one line between 45 and 60%.

### Tests to write
1. (T2) 72 h of use in one step equals 72 steps of 1 h. The whole falls to 5%: `raised` stays, the boon is gone; back to 65% with the crown raised: +10%.
2. (T2) Points of 3.2 for a pine log, a star bar, a slate block; a full line takes nothing and the bags keep the rest.
3. (T2) `endRaising`: a line at 150 goes to 174, at 170 to 180, at 250 stays 250. Fifty calls in a row never make stage 3 ready. Two stages ready: one goes up, the other is due next.
4. (T2) No player, 24 h of `catchUp`: every line at most 60%, stage 2, never 3. Same seed twice: same hash.
5. (T2) An adventurer with 4,999 gold pays nothing; the same one always pays the same share, between 2 and 10%; not again within 2 h.
6. (T2) Solo: during the festival the old work is fed; at its close the new one begins at 25% if `ok`, at 0 if not. Realm: at the turn, at 0. Away for four seasons: no error.
7. (T2) 100 marks then the crown, the crown then 100 marks, 100 marks then away over the crown and the turn: gilded each time, once.
8. (T5) Held with an empty chest if a stage is ready, refused if neither; called twice within the hour: refused; the rope counts once.
9. (T1) Load a save without the fields, one with broken fields, one from the pins. Switch off: `simhash` as main.
10. (T6) Name down, then gone: 10 marks at the end, once. No other ref leaves the server. Six adventurers at most, none of the supper's guests. Site drawn after a cold arrival.
11. (T4, T6) No line matches `CLOSED_TALK`; the realm's window and system line hold no word of season's end or festival and no countdown.

## 10. Half-size version
Kept in every case: the crew and its call, the purse's share, the four sorts of goods, the boon, the ribbon.
Dropped, in this order: (1) the lower half of the top at stage 2 (scaffold only: same seven drawings, less to check); (2) the gilding (the ribbon alone, `crowns` saved all the same so that
it can be given later); (3) buying off the book; (4) the realm: `SEASON_WORK.realm = false`, solo ships tonight and T6 the next night. With all four: T1 to T5 and T7, two waves.

## 11. Decided, and why
- **Fed, not repaired.** Wearing down the four finished works would take back what players were told is "for good".
- **A boon that follows the goods, a drawing that follows the crew.** The one gives a reason to come back tomorrow, the other keeps what I did in sight.
- **Boon thresholds at 10 / 35 / 65%, below the marks for ready.** A crown so lasts at least 3.6 h, with no extra state to save.
- **In solo the last work is still fed during the festival**, instead of closing it for 6 h: one line of code, and nobody finds a shut window.
- **Ribbon at 25 marks**, the first trip of a new player. The gilded one asks for an evening and for a realm that crowned.
- **Coin only from adventurers.** Asking the player for gold was a toll without a choice in it.
- **The realm's share stays small** (a sixth): the panel asked for variety between people, not for a second homes tax.
- **xp as the effect**, not yield or gold: more yield would press raws that are already cheap.
- **Adventurers stop at 60%.** At 100% the player would not matter; at 0% an empty realm would look dead.
- **No die.** Cheap, the same on every machine, and the old pins need one switch only.

## 12. Doubts, and what to watch
- **Riskiest guess: that 60% feels like an invitation.** The crown asks for 240 points by hand: 15 star bars, 30 cobalt bars, 60 oak planks or a long evening at
  level 5. If players never crown, lower stage 3 to 75% before touching anything else. If one veteran crowns every season alone in five minutes, raise
  the whole, not the points.
- Stone is the thin line: tiers 1 and 2 only, and the old works want it too (section 4). Watch its price in the Stack's and the Tent's seasons.
- The realm: how many adventurers stand in town at Dusk is unknown; with fewer than six the residents carry it. The realm's share is an estimate.
- Cheap goods bought in bulk are the cheapest marks. That is wanted while raws are glutted; above 70% of all points, halve a good's points after 60 of it in a day.
- Play data: ribbons and gilded ones per season, crowns per season, crews called, names down at Dusk, ledger `season`, all purses at 72 h.
- **Roadmap lines for the lead:** check off "The works run out"; keep "Purses inflate" open with "the season's work takes a share of heavy purses; solo purses still grew 31 to 47% from hour 48 to 72".
- Out of scope: other towns, upkeep bands, hands2.md, any change to the four old works, trading ribbons.
