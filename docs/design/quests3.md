# Quests phase 3: chapter 3 (spec, 2026-12-21, game-designer)

Builds on docs/design/quests.md (its rules hold unless this file says otherwise). Written against main v0.207.0, with
the Q10b fixes assumed merged. Read only: nothing here was run in the game. Facts marked **[check]** were not
verified in code and belong to the build PLAN.

**Fantasy**: the realm's old stories start answering each other, and the player is the one who carries things between
them. **Pillars** 3 (paths feed each other), 1 (a living realm), 5 (endless). **Owner priority**: the quest team
(2026-12-19), linked loops (2026-12-18), content for every stage.

## 1. Audit

### Where the ten authored quests sit
| Stage (Combat) | Quests | Systems they touch |
|---|---|---|
| Early, 6-14 | C4 (8-14), R1 (6-14) | thistlehog snares, Tilled Field, hearth, a board request, camp 1, road camp; the cairn |
| Early-mid, 14-30 | C1 (14-24), R2 (16-26), C5 (16-30) | planks, one adventurer's Need, camp 2, factor stand-in, the Sunk Chest; the shrine; crag, yard, book sale, elite, works |
| Mid, 20-42 | R4 (20-40), R3 (30-40), C2 (30-42) | talismans, stone rings; the Banked Forge, forging; field, alembic, caravan, camp 3, the Old Beacon |
| Late, 44+ | R5 (44-56), C3 (46-62) | the Stair by depth; colossus, cordial, enchanting, the Windharp |
| Repeating | bounties, the week's riddle, season rites | elites; seven places; four errands, all in the Greenwood |

### What they never use (loop IDs of docs/design/loops.md)
- **L9 croft**: garden, hive, coop, smokehouse, gate stall. `homestead.ts` sends no act at all, so a croft bed does not
  even count for C2's pepper, although quests.md §2 says "field or croft".
- **L13 ruins** and their lintel-shards. **L10 sigils** and the three sigil roads of the Stair (L5).
- **L3** beyond plain quills: bait, rare catches, raids on warrens. **L2** Tannery: curing and leather.
- **L11** rifts. **L8** patron gatherings, gifts, the grand contract; adventurers' Needs except one reserved for C1.
- **L14** the factor's board prices and campfire barter. The fourth camp (Rime Lair).
- **L15** guilds, charters, feuds. Still unused after this chapter: a quest cannot promise a guild event on time.

### Gaps by stage
Early 10-18 has nothing after C4 except R1. Late play has two quests, each done once, and no repeating quest of its own.

### Critics' asks still open, and where they are answered
| Ask | Answer here |
|---|---|
| Missed chase uniques go to an "owed" list (arpg, must) | §3 "Owed": derived from finished quests, no saved list |
| Tab naming pass ("Notices") | §5 H9: the tab keeps its name and holds everything that rotates |
| Quest chat lines for notice claims | §5 H8. **Found in this audit**: `src/data/questchat.ts` has no reader in `src/` (only a test reads it), so none of its 65 lines is ever said. Wire it first |
| Rite keepsakes toward the season flourish; the reserved role Need marked on the board; a held bounty slot on a second absence; a richer Sunk Chest | Not in this chapter; they stay on the roadmap |

### Aim
1. Open the four closed doors: croft, Tannery, ruins, sigils. Every new chain crosses three systems no quest has used.
2. Give the late game a weekly quest that changes, pays in loot and never runs out.
3. Two riddles whose words the player can check today, in places they can visit again.

## 2. The quests
Six: two riddles, three chains, one weekly notice. At most one chain per stage (quests.md bloat guard). IDs are final once shipped.

| Id | Title | Kind | Band | Feeds | Draws on |
|---|---|---|---|---|---|
| `q_smoke_first` | Smoke First | chain, 6 steps | 10-18 | L2, L3, L14 | L1, L3, L9, L4 |
| `q_twice_lost` | The Half-Cut Notch | riddle | 18-28 | L13 (places), L4 | L1, L3, L2 or L9 |
| `q_laid_table` | A Table Laid for Strangers | chain, 6 steps | 20-32 | L7, L8, L15 | L9, L2 |
| `q_looping_hand` | The Looping Hand | riddle | 28-40 | L4 | L13 |
| `q_door_below` | The Door Below the Door | chain, 5 steps | 34-46 | L5, L10, L14 | L13, L2 |
| `rq_round` | The Long Round | weekly notice, 3 steps | 46+ | L5, L7, L8 | L2, L10, L11, L13, L14 |

**Rules for every step**
- Branches of an `any` carry the **same n**, because a step has one shared counter (`run.c`). One exception is safe: a
  single longer branch beside branches of n = 1. `onAct` tests the matched branch's own n, and an n = 1 branch ends the
  step at once, so nothing can leak from one to the other. The card's count needs a fix for it (**H11**).
- Never ask the player to hold a good that the place itself takes on use. The act fires after `usePlace`, so the Bee
  Tree's 3 Pine Logs or the Stilt Lantern's Mirewort would be gone before the check.
- A fact must be readable **again**, not only once. Place lore and one-time tales are shown on the first visit only, so
  they never carry a fact alone.

**Shared behaviour**
- *Offline*: quest acts come from the player. Snares, crops, combs and eggs grow while away and count when taken. Raids,
  rifts and colossi of an absence do not count. The exception is a stall sale (Q3 step 4).
- *Server*: state is per player. Nothing below is a race unless it says so.
- *Save*: no new field and no `SAVE_VERSION` bump. Runs use `quests.a`, done quests `d`, the weekly cycle `rc`.
- *Abandon*: progress is shelved as today; goods already spent stay spent.

### Q1 `q_smoke_first`, Smoke First (chain, early)
Found line: "Found at the Bee Tree". Giver `{place:'gw_beetree'}`; needs goals `snare`, `tan`; sites `gw_beetree`, `hearth`, `tannery`.
Ask (draft): *"The honey-hunter who scratched this bark lost his pouch to the damp and his snares to raiders. SMOKE
FIRST, he cut here, and he knew why. Bait a line the way he did, cure him a hide, trade for news at a fire, and bring his tree the patch."*

| # | Step | Goal | Mark |
|---|---|---|---|
| 1 | Mash 2 Hearthroot Mash at the Hearth, or buy them | any: `craft bait_rootmash` 2 / `buy bait_rootmash` 2 `book` | hearth |
| 2 | Drive raiders off a warren, or take 8 Thistlehog Quills or one Silverspine Quill | any: `raid` 1 (**H4**) / `gather trap_quill` 8 / `gather trap_silverquill` 1 / `buy trap_silverquill` 1 `book` | none |
| 3 | Cure 4 Barktan Leather at the Tannery | `craft leather_barktan` 4 | tannery |
| 4 | Stitch a leather hood or gloves | any: `craft lth_hood` 1 / `craft lth_gloves` 1 | tannery |
| 5 | Trade with a camper at a road camp fire | any: `sell` 1 `barter` / `buy` 1 `barter` | none |
| 6 | Bring a Barktan Leather to the Bee Tree | `use gw_beetree` 1; `where` r 4; holds and takes `leather_barktan` 1 | spot |

- **Why bait first**: mash brings extra quills and makes the rare catch 2.5 times likelier. Two mashes give the rare one only about
  34% of the time, and a raid is one warren in four zones for 5 minutes, so 8 plain quills is the road that always works.
- **No hour on step 6**: Q2 ships beside it and already ends on goods carried to a place at Dawn.
- **Misses**: (step 6) items "The pouch wants a
  patch. Bring a piece of Barktan."; place "Wrong tree. This one does not hum." Barter needs a camper willing to trade;
  fires burn every night, so step 5 waits at most one day cycle (36 min) for a fire.
- **Adventurers**: they already answer raids and say so (`RAID_LINES`), and campers already speak after a barter. No new behaviour.
- **Reward**: 180g, 300 Trapping xp, 300 Leatherwork xp, reward chest with *Old Wren's Patient Hands* (`u_old_wren`) at
  3%, title "Smokehand". **Why it matters**: the first gathering unique, at the level where a player picks a trade.
- **Server**: a raid pays each defender with a fair share, so each of them gets the act.

### Q2 `q_twice_lost`, The Half-Cut Notch (riddle, early-mid)
Found line: "Found at the Stilt Lantern". Giver `{place:'mf_lantern'}`; needs goals `ferryman`, `lantern`; sites `mf_lantern`, `mf_skiff`, `mf_shrine`.
Clue (draft): *Scratched under the lamp: "The last notch is the ferryman's, and only half cut. Bring his boat what this lamp
drinks, and a bite that keeps for ever, when the day is new. Then somebody can finish it."*
The clue and the title no longer say "bell", "her" or "lost": all three belong to the Drowned Shrine (the ferryman's note calls the bell-stone
"her", and its line is "twice for the lost"). The id keeps the word, and players never see it.

| Fact | Words in the clue | Where the player can check it, today |
|---|---|---|
| place: The Ferryman's Skiff | "his boat" | The clue names the ferryman, and his is the only boat among the named places. The `ferryman` goal guarantees it was found: it is on the map and its hover shows its name |
| item: Mirewort x2 | "what this lamp drinks" | The lit lantern's hover names it, in both its states (**H12**), and the giver is the lantern itself. The item card adds that it "drinks the damp" |
| item: Fenland Jerky x1 | "a bite that keeps for ever" | The item card says "keeps for ever", the clue's own words |
| part: Dawn | "when the day is new" | The dial's Dawn; the week's riddles use the same phrase for it |

- **Step**: `use mf_skiff` 1; `where` r 4; `when` Dawn; holds and takes both goods; mark `zone`. The spent skiff still
  takes a click (`usePlace` answers `done`) and that click fires the act.
- **Nudges**: (1) "The ferryman's boat never left the bank. The lamp's oil is a bitter marsh leaf, and the bite is smoked
  meat." (2) "2 Mirewort and a Fenland Jerky, to the Ferryman's Skiff at Dawn."
- **Misses**: items "Bare boards. The lamp asked for two things."; some "The boat rocks once. One thing is still
  missing."; time "The water is flat and silent. It is not the hour he left."; place "Not here. The clue asks for his boat."
- **A wrong place answers** (**H11**). Today `onAct` skips any `use` on another id, so a guess at the shrine meets silence. While a riddle's
  step asks for a `use` at a named place or a ruin, a `use` of another named place with **all** its goods in the bags shows
  `miss.place`. Without the goods nothing is said, so ordinary visits stay quiet. Q4 and the week's riddle gain it too.
- **The beat** (**H13**): the moment the riddle is solved, the shrine's bell rings twice across the fen: a sound cue, and one realm line,
  "Far across the fen, the Drowned Shrine's bell rings twice." It comes from the real solve event (`quest` `ready`, this id). The
  shrine's own text promised it: once for the living, twice for the lost.
- **Adventurers**: Fenland Jerky is on the post and at the smokehouse, so a buyer meets real sellers. The claim line (H8) is their only comment.
- **Reward**: 280g, reward chest (boots) with *Hearthstride* (`u_hearthstride`) at 5%, title "Ferryman's Friend".
  **Why it matters**: move speed as the map opens up. The lore fits: "always in a hurry to get home".

### Q3 `q_laid_table`, A Table Laid for Strangers (chain, mid)
Found line: "Found at the Contract Board". Giver `{board:true}`; needs goal `skep` (it implies the claim, a building and the garden); sites `hearth`.
Ask (draft): *"A notice in a neat hand: Thistledown used to feed whoever came by. Grow it, bake it, leave the garden's spare at
the gate, take something to a neighbour, and keep a plate for someone you do not know."*

| # | Step | Goal | Mark |
|---|---|---|---|
| 1 | Harvest 6 Moonbarley, from your garden or the Tilled Field | `harvest crop_moonbarley` 6 (**H1** for the garden) | field |
| 2 | Take 8 honeycombs from your hive | `harvest honeycomb` 8 (**H1**) | none |
| 3 | Bake 4 Honeycakes at the Hearth | `cook food_honeycake` 4 | hearth |
| 4 | Sell 4 of your croft's goods (crops, combs, eggs) from your gate stall | `sell` 4 `stall` (**H1**) | none |
| 5 | Bring a gift to a patron's gathering, or fill an adventurer's Need | any: `give` 1 `gathering` / `contract` 1 `need` | none |
| 6 | Share 3 Honeycakes with {guest} | role: `give food_honeycake` 3, `role` or `cook`, eaten on the spot (**H14**) | none |

- **Waiting**: 4 Honeycakes use 8 combs. They take at most 80 minutes, less with sown beds, and fill offline (the hive holds 12). The stall refuses
  Honeycakes (`STALL_EXTRA`), so step 4 asks for raw goods. A gathering comes every 90 to 180
  minutes, too long to wait for, hence the Need branch.
- **Misses**: no timed or held step. A full bag refuses the harvest and sends no act. No adventurer in band: the cook stands in for the guest.
- **Adventurers**: they are the customers (`stallSale`: a real buyer, real purse, existing line and notice), the
  gathering's other guests, the poster of the Need, and the guest.
- **The guest eats here** (**H14**). Today every served role holder walks to Sallowmere and gets the deed "Laid ... into ... at Sallowmere"
  (`roleServed`, `usedTick`): right for C1's planks, the only role so far, and wrong for a cake. A new `RoleDef` flag `eats` skips the walk: the goods leave
  the guest's bag at once, with the deed "Shared 3 Honeycakes with {p}" and lines of its own for thanks and eating.
- **Offline**: coarse stall sales are real sales to real adventurers and count. They land in the away report, with no
  toast. The PLAN must confirm the act is safe inside `catchUp` (caravans already send one from their coarse path).
- **Reward**: 420g, 700 Cultivation xp, 500 Cooking xp, reward chest, keepsake `ks_table_card` "Place Card", title
  "Good Neighbour". **Why it matters**: it teaches the stall and the hive as income at the level the croft can pay.
- **Server**: `homestead` is realm-wide until S3.5. **Do not offer Q3 on the server before S3.5.** Who gets a Need: the first to fill it, as today. Also blocked there by `dropOrphanNeeds` (see Risks).

### Q4 `q_looping_hand`, The Looping Hand (riddle, mid)
Found line: "Found at the Wayfarer's Cairn". Giver `{place:'gw_cairn'}`; needs goals `cairn`, `embers`; sites `gw_cairn`.
Clue (draft): *Archivist Pell has pinned a note under a stone: "I can read one line of the looping script at last. 'We cut
our names over every door. Bring back a piece of one, its letters still sharp, to the pillars that outlived us, as the day closes.'"*

| Fact | Words in the clue | Where the player can check it, today |
|---|---|---|
| item: Graven Lintel-Shard | "a piece of one, its letters still sharp" | The item card: "from the doorway of an older realm, its script still sharp". The collection list shows it under "Old-realm ruins" |
| place: Old-realm ruins | "the pillars that outlived us" | Broken pillars stand at every ruin, and the hover names it "Old-realm ruins". Four stand: two in the Mirefen, two in the Ashen Reach. Any of them is right |
| part: Dusk | "as the day closes" | The dial's Dusk; the week's riddles use the same phrase for it |

- **Step**: `use ruin` 1 (**H2**); `when` Dusk; holds and takes 1 `ruin_relic`; mark `zone` (zones 2, 3). H2 fires on **any** click
  within reach, also at a ruin already searched today by the player or an adventurer, so the answer never depends on who came first.
- **Getting a shard**: searches only. The post is a false hint: adventurers find about 0.12 a day between them (`AGENT_DAILY` 2 x 6%), and
  crafters already bid about 172g for each. So while this step is running and the player carries no shard, `searchRuin` **guarantees** one once
  `dry` is 3 or more (**H2**): the fourth search at worst, one or two days, and at once for a player already on a dry streak. The
  roll itself is not redrawn, only its answer is set to a find.
- **Nudges**: (1) "The older realm built with pillars, and some still stand in the fen and the ash. A piece of a doorway
  turns up under them now and then." (2) "A Graven Lintel-Shard, to any Old-realm ruins at Dusk. Keep searching ruins: one turns up."
- **Misses**: items "The pillars wait. They have no door left to read."; time "The cut letters lie flat in this light. They want a low, red sun."; place "No door ever stood here. Look for broken pillars."
  A stone ring gives no answer (nothing is clicked there): nudge 1 must separate pillars from standing stones.
- **Adventurers**: they walk to ruins, search them, and bid for shards at the post. The hover's "Picked over by {name}" is real.
- **Reward**: 460g, reward chest (shield) with *Cairnward* (`u_cairnward`) at 5%, title "Reader of Stones".
  **Why it matters**: a last-stand shield just before the Whitewold. A bow or staff user gets a plain good shield at worst (question in §6).

### Q5 `q_door_below`, The Door Below the Door (chain, mid-late)
Found line: "Found at the Banked Forge". Giver `{place:'ar_forge'}`; needs goals `embers`, `stair`, `outpost`; sites `ar_forge`, `forge`, `scorch_factor`.
Ask (draft): *"The embers show Edda selling a door. Not the wood: the way through. Find what is left of its frame, learn
what the Reach pays for such things, cut the key again, and walk where it opens. Then tell the fire what was behind it."*

| # | Step | Goal | Mark |
|---|---|---|---|
| 1 | Search 2 Old-realm ruins | `search ruin` 2 | zone |
| 2 | Sell 6 goods across the Factor's Counter at Scorchwell | `sell` 6 `factor` | factor |
| 3 | Carve a Gloam Sigil at the Forge, or buy one | any: `craft sigil_gloam` 1 / `buy sigil_gloam` 1 `book` | forge |
| 4 | Walk 3 floors of the Gloamwell Deeps | `delve gloamwell` 3 | none |
| 5 | At Night, give 4 Cinder Cores to the Banked Forge | `use ar_forge` 1; `where` r 4; `when` Night; holds and takes `cinder` 4 | spot |

- **Failure cases**: a ruin already picked over today counts for nothing in step 1; with four ruins and at most two taken
  by adventurers a day (`AGENT_DAILY`) the player finds two, or two more tomorrow. The factor's purse can be empty: the counter says so and
  refills. Dying on the Stair keeps the floors already walked, but the sigil is spent: a new one is needed.
- **Misses** (step 5): time "By day the coals only glow. Edda told her stories after dark."; items "The fire wants feeding: four Cinder Cores."; place "This fire is not hers."
- **Adventurers**: delvers buy and break the same sigils, smiths carve them when the post runs short, and haulers move the
  factor's prices. The player's sales visibly tip the factor's board.
- **Reward**: 720g, 1200 Smithing xp, reward chest that may pay an **owed** unique (§3), keepsake `ks_lintel_rubbing`
  "Lintel Rubbing", title "Doorwright". **Why it matters**: it teaches the sigil roads that Q6 then asks for every week.
- **Server**: ruin searches are per player in S3.3b.

### Q6 `rq_round`, The Long Round (weekly notice, late)
Found line: "Posted on the Contract Board, new each week". Offered from Combat 46, needs goal `stair`. It runs in `notices.ts` beside
`rq_week`, with the same cycle (`weekIndex`) and `rc.rq_round`. A run keeps the round of the week it was taken in.

Each week draws one **road** (make the key, then walk it) and one **hand** (what the realm gets out of it):

| Road | Step 1, make or buy (`book`) | Step 2, walk it | xp |
|---|---|---|---|
| `thorn` | Thornwake Sigil 1 (`craft sigil_thorn`) | `delve thornwake` 4, `from` depth 10 (**H15**) | Smithing |
| `gilt` | Gilded Sigil 1 (`craft sigil_gilt`) | `delve gildsepulchre` 4, `from` depth 10 (**H15**) | Smithing |
| `rime` | Frostgourd Roast 2 (`cook food_gourdfeast`) | `camp camp_4` 2 | Cooking |
| `giant` | Thornveil Draught 2 (`brew pot_ward`) | any: `boss` 2 / `rift` 2 (**H3**) | Alchemy |

| Hand | Step 3 |
|---|---|
| `need` | Fill 2 adventurers' Needs: `contract` 2 `need` |
| `factor` | Sell 10 goods to the factor at Scorchwell: `sell` 10 `factor` |
| `ruins` | Search 2 Old-realm ruins: `search ruin` 2 |
| `wagon` | Bring a caravan home: `caravan` 1 |

- **Why these keys**: every key must be on the post, so that "buy" is real. Adventurers brew and use Thornveil. They never brew the Undercroft
  Tonic (`UNDERCROFT_RECIPES`), and for the player it needs a cutting from depth 8 and the Shade Cover.
- **Depth 10**: without it, four floors from the top of the Stair would do. A sigil run may start at the player's checkpoint, so only
  a player who has not reached depth 10 walks further.
- **The draw**: every row gets a score, FNV-1a of `seed|rq_round|week|row id`; the highest wins. Last week's road is left
  out, compared with its raw winner, so there is no chain of look-backs. No rng is drawn.
- **Adding rows later** (new camps, sigils, regions) changes few weeks. But a release can change the week that is
  running, so the PLAN must freeze it: new rows carry `since: <week>` and are ignored before it.
- **Reward**: no gold. Xp in the road's skill, **10% of its next level, at least 1500** (about 5,000 at 46), and one reward chest `{ owed: true, follow: true }` (§3). No title or keepsake:
  those are for things done once. The xp is worked out in `noticeDef` from the
  player's level now, outside the week's cached def, so the card and the claim agree and `Reward` keeps its shape.
- **Misses**: no timed or held step. A round left undone costs nothing; next week posts another.
- **Never finished**: 16 combinations, a new one each week, and each new region adds rows rather than a new quest.
- **Adventurers**: delves, camps and rifts already speak, so the round adds **no line**. The card shows the last adventurer seen on the week's road: "Last on
  this road: {name}". Saved deeds cannot tell this (8 are kept, and a depth record replaces the sigil's deed), so the name is stamped at runtime
  where it happens (**H16**): `agentDelve` (that sigil, alive, depth 10+), `clearCamp` (Rime Lair winners), `rewardAgentKill` with
  `boss` set (rifts and colossi). After a reload the line stays empty until the next one. Nobody is drawn to the road, so the sim does not move.
- **Offline**: the week turns on world time. A round taken before the turn is still payable, as with the riddle.
- **Server**: same round for everyone, a reward for each player, no first and no winner.

## 3. Rewards, economy, balance

### Owed uniques (answers the arpg must-have)
- **Owed** = every chase unique (with `chaseBy` families) of a quest in `quests.d` whose chest had a chase, minus uniques
  the player has now (worn, bags, vault). Derived at claim, so **no list is saved** and past misses count at once.
  This replaces the roadmap's "list in `quests.pity`": `pity` is a saved number, and a list would need a new shape.
- A chest with `owed: true` rolls 5% plus the shared pity (+5% a miss, 30% cap). On a hit it pays one owed unique, picked by the
  chest's own rng. With nothing owed it is a plain chest and leaves the pity alone.
- **Pace**: from zero pity the odds run 5, 10, 15, 20, 25, 30, 30%: about 5.6 chests a unique on average. After this chapter 11 uniques can be owed, so
  a weekly player has roughly a year of goals, and each chapter adds more.
- A unique sold or lost is owed again. That is meant: nobody is locked out, and one chest a week cannot be farmed.
- Shown on the Journal tab, under "the realm stirs", and on the round's card: each owed unique by **name**, with its lore line under it. A name is a goal for week ten.

### Chest level
`follow: true` sets the item level to the player's Combat level, never above `depthIlvl(deepest)`, and never below 48 (the floor wins for a player who has barely delved). Today a
chest stops at its band's top + 6, which would be stale past level 68. The Stair stays the source of the best level: above 48 the chest never beats the player's own deepest floor.

### Numbers against the ledger
| Quest | Gold (`goldIn.quest`) | Goods made and used up, or given (base value) | Chest at band top (mean `itemValue`) |
|---|---|---|---|
| Q1 | 180 | about 90: mash 14, Barktan 64, pine | rare 18: about 400 |
| Q2 | 280 | 72 | rare 28: about 600 |
| Q3 | 420 | about 200: 4 Honeycakes 184, a gift | epic 32: about 1450 |
| Q4 | 460 | 150 | epic 40: about 1800 |
| Q5 | 720 | 345: sigil 165, cinder 180 | epic 46: about 2050 |
| Q6, weekly | 0 | 210 to 520 | epic 48-65: about 2100 to 2700 |

(Chest means: 400 random drop bases per level and rarity through `makeItem` and `itemValue`, one seed, in a scratch script. They are fair
values, not vendor gold.)
- One-off gold is 2,060g in all, against 3,900g for chapter 2. **Bounties, riddle and rites stay the only repeating gold.**
- Chains should use goods worth half their gold. Q1, Q3 and Q5 sit at it or just under; factor and stall sales are transfers and are not counted.
- **Nothing obsolete**: one epic a week is far below a week's drops. Tannery, Forge and Hearth gear is asked for, not replaced. Sigils,
  tonics and Frostgourd gain a steady buyer; the diag should show sigil and `ruin_relic` prices within 25% of before.
- **The shard guarantee** could be farmed by leaving Q4 open and selling each find. The cap is about one shard a day (four searches), some 150g: accepted, and
  watched through `ruin_relic` sales per player.

## 4. Hooks and other changes needed
All small. No act kind is renamed; two are new (`rift`, `raid`).

| # | Change | File (owner) |
|---|---|---|
| H1 | `harvestBed` sends `harvest` (crop); `takeHoney` and `collectEggs` send `harvest` (`honeycomb`, `croft_egg`); `stallSale` sends `sell` (good, n, `stall`) for the croft's owner. Side effect, wanted: a garden pepper counts for C2 | `src/game/homestead.ts` |
| H2 | A click within reach of a ruin sends `use ruin`, searched or not. `search ruin` keeps meaning a real search. Q4's guaranteed shard in `searchRuin` | `src/game/ruins.ts` |
| H3 | New kind `rift`, sent beside `stats.rifts++`. Not `boss`: C3's bare `boss` step must stay a colossus | `src/game/sim.ts` |
| H4 | New kind `raid`, sent beside `stats.raids++` | `src/game/raids.ts` |
| H5 | `ChestSpec.owed`, `ChestSpec.follow`; the owed set; the Journal line's data | `src/data/quests.ts`, `src/game/questrewards.ts` |
| H6 | The Long Round: rows, the draw, and its place in `isNotice`, `noticeCycle`, `noticeDef`, `noticePosted`, `postedNotices` | new `src/data/questround.ts`, `src/game/notices.ts` |
| H7 | `SysIcon` croft, tannery, ruins, rift, and `SYS_NAME` words | `src/data/quests.ts`, `src/ui/questbook.ts` |
| H8 | The reader for the quest chat bank, built like `ChatDirector.bought()`: it draws from the host's `side` rng, only **reads** the shared budgets and never writes `lastChat` (`aboutPlayer` does, so it is not the model). `accept` and `claim` only, one line each, 60 s between two in an area. The bank's step, ready and nudge lines stay unused for now | new `src/game/questtalk.ts`, `src/game/chatdirector.ts`, one call in `src/game/game.ts` |
| H9 | Tab naming: "Notices" keeps its name and holds all that rotates (bounties, riddle, rite, round); "Available" keeps authored quests only | `src/ui/questbook.ts` |
| H10 | The lint: quest list, the two kinds, `use ruin` and "Old-realm ruins" as a place fact, croft goods; a ruin case in the headless driver | `tests/questtext.test.ts` |
| H11 | A riddle's wrong place answers (Q2); `stepCount` shows the longest act branch when an `any` has unequal n (today it would show "1/1" after one quill) | `src/game/quests.ts` |
| H12 | The lit lantern's hover names Mirewort: `spent` "It burns Mirewort, low and steady. Trim it again tomorrow", and the trim line "Click to trim the Mirewort wick for Lampwright's Path" | `src/data/places.ts`, `src/render/places.ts` |
| H13 | The bell: a new cue on `quest` `ready` of `q_twice_lost` (`hookQuestCues` must read the id the event already carries), and the realm line | `src/audio/sfx.ts`, `src/audio/questcues.ts`, `src/game/questtalk.ts` |
| H14 | `RoleDef.eats` and its lines | `src/data/quests.ts`, `src/game/quests.ts` |
| H15 | `from` on an act condition: a `delve` counts only at that depth or deeper (the act already carries the depth) | `src/data/quests.ts`, `src/game/quests.ts` |
| H16 | The round's runtime stamp | new `src/game/roundseen.ts`, one line each in `dungeon.ts`, `camps.ts`, `sim.ts` |

No `HIDDEN` thing, new place, monster or world-gen change. Two keepsakes in `src/data/homestead.ts`.

## 5. Build split

**Slice A: H8 first, then Q1 and Q2.** The chat reader is a ticket of its own and can be released alone: it gives a voice to the ten shipped quests. Then
one early and one early-mid quest, with H4, H7, H11, H12 and H13.
**Slice B: Q6 and Q4**, with H2, H3, H5, H6, H9, H15, H16. This is the late game's slice; do not let it slip behind C.
**Slice C: Q5 and Q3**, with H1 and H14. Q5 after B, since it uses `owed`. Q3 last: solo only until S3.5 and the role Need fix.

**PLAN tickets (tier 1).** Each writes a `## Build plan` for its slice, commits the skeleton, then slices the swarm tickets.
- *gameplay-programmer*, slices A, B, C: act signatures; the actor in `stallSale` on the server; `act` during `catchUp`; the `since` freeze; the owed
  set's exact function; who speaks in H8 (near the player, or bonded).
- *narrative-designer*, before each slice's data wave: final titles, clues, nudges, misses, journals, chat lines, as exact tables.
- *ui-ux-designer*, slice B: H9, the round's card, the owed line in the Journal, phone.

**Swarm tickets in outline.** One owner per shared file per wave.

| Ticket | Who | Files | Content |
|---|---|---|---|
| A1 | builder, alone and first | `src/game/questtalk.ts`, `src/game/chatdirector.ts`, `src/game/game.ts`, `tests/questtalk.test.ts` | H8. The test is reader **on against off** with a quest accepted and claimed: same agents, market and `lastChat` (simhash runs no quests, so it proves nothing here) |
| A2.1 | data-clerk | `src/data/quests.ts` | Q1 and Q2 rows from the tables (icons and kinds are in the skeleton) |
| A2.2 | data-clerk | `src/data/questchat.ts` | Claim lines for Q1, Q2 and notices |
| A2.3 | builder | `src/game/raids.ts`, `tests/raids_act.test.ts` | H4: act for the defending player, none for a fled pack |
| A2.4 | builder | `src/game/quests.ts`, `tests/questwrong.test.ts` | H11: the wrong place speaks only with all goods held; the count with unequal n |
| A2.5 | builder | `src/data/places.ts`, `src/render/places.ts` | H12 |
| A2.6 | sound-designer | `src/audio/sfx.ts`, `src/audio/questcues.ts`, `src/game/questtalk.ts`, `tests/questcues.test.ts` | H13: two strokes, far off; one realm line; nothing on any other quest |
| A3.1 | builder | `tests/questtext.test.ts` | H10 for Q1 and Q2 |
| A3.2 | builder | `tests/questch3a.test.ts` | Q1 by each branch, Q2 with every miss, the shrine guess and the bell, save and load at every step |
| B-W1.1 | data-clerk | `src/data/quests.ts` | Q4 row |
| B-W1.2 | data-clerk | `src/data/questround.ts` | Roads, hands, texts |
| B-W1.3 | builder | `src/game/ruins.ts`, `tests/ruins_act.test.ts` | H2: the act, and the shard at `dry` 3 only while Q4 asks and none is carried |
| B-W1.4 | builder | `src/game/sim.ts`, `tests/rift_act.test.ts` | H3, and H16's line in `rewardAgentKill` |
| B-W1.5 | builder | `src/game/questrewards.ts`, `tests/questowed.test.ts` | H5 |
| B-W1.6 | builder | `src/game/dungeon.ts`, `src/game/camps.ts`, `tests/roundseen.test.ts` | H16 (`roundseen.ts` is in the skeleton) |
| B-W1.7 | builder | `src/game/quests.ts`, `tests/questfrom.test.ts` | H15 |
| B-W2.1 | builder | `src/game/notices.ts`, `tests/questround.test.ts` | H6: same draw twice, no road twice running, a late claim pays, one claim a week, xp by level |
| B-W2.2 | builder | `src/ui/questbook.ts` | H9, round card with the stamped name, owed names and lore |
| B-W2.3 | builder | `tests/questtext.test.ts` | H10 for Q4 and the round's 16 texts |
| C-W1.1 | data-clerk | `src/data/quests.ts` | Q3, Q5 rows |
| C-W1.2 | data-clerk | `src/data/homestead.ts`, `src/data/questchat.ts` | Two keepsakes, the lines |
| C-W1.3 | builder | `src/game/homestead.ts`, `tests/croft_acts.test.ts` | H1, live and offline |
| C-W1.4 | builder | `src/game/quests.ts`, `tests/questeats.test.ts` | H14: no walk, no Sallowmere deed; C1's planks unchanged |
| C-W2.1 | builder | `tests/questch3c.test.ts`, `tests/questtext.test.ts` | Q3, Q5 end to end; the lint |

`src/game/quests.ts` has one owner per slice: A2.4, B-W1.7, C-W1.4. `game.ts` is touched once, in A1. After each slice, QA (qa-tester) and a panel playtest per slice.

**Acceptance**
- Each quest is finished headless by every branch, and each miss line is reached. An old save loads unchanged.
- The quest save stays under 2 kB with everything done. `simhash --core` is equal to main's for every slice.
- Every chat line traces to an event. Both views and phone show the new cards.

**Watch after release**: days from accept to claim for each quest (Q4 and Q5 most), abandon rate by step, share of players at 46+ who claim the round, sigil and shard prices, uniques paid by `owed`.

**Out of scope**: guild and charter quests, new places or monsters, a season-long chapter, shared or party quests, server work.

## 6. Critics (2026-12-21), open question, risks
| Critic | Verdict | What changed |
|---|---|---|
| Editor | REWORK 3.5 | Q2's clue and title no longer point at the shrine; the hover names the oil; a wrong place answers; the bell beat. Q1 lost its Dawn gate and quotes the bark. Q5 lost the rift step. H8 ships first |
| Skiller | REWORK 3.5 | A sure branch in Q1 step 2. Q3 counts match the recipe (8 combs) and a shorter sale (4). The round's `giant` key can be bought, its xp follows the level, sigil floors count from depth 10 |
| Sim | REWORK 3.5 | The guest eats on the spot. The shard is guaranteed and the post hint is gone. H8 cannot move the sim. The round adds no line and stamps real names |

**Ruled**: owed uniques show their name, with the lore line under it (skiller and sim; the editor preferred the lore line alone). The round stays weekly (all three).
Adventurers are not drawn to the round.
**Still open**, for the arpg critic, who has not read this: Q4's chase is a shield. Should a bow or staff user get another item through `chaseBy`, or is `owed` enough?

**Risks**
- *The chat reader* adds volume to a busy channel: accept and claim only, 60 s apart in an area, and it yields to the shared budgets.
- *Croft on the server*: Q3 offered too early would share one croft's sales between players. Gate it on S3.5.
- *Role Needs on the server*: `dropOrphanNeeds` judges every role Need on the board by the acting player's own quests, so it removes other players' Needs. It
  already hits C1. `roleNeed` and `withdrawRoleNeed` also look up by quest id alone, so two players on one quest would share a Need. Fix before Q3 goes on the
  server. The rule "a role Need belongs to its quest's player" (S3.4b) is the right one, but it covers this only if the sweep and both lookups read that owner **[check once merged]**.
- *Files in flight*: S3.4b and S3.5 also touch `homestead.ts`, `ruins.ts` and `sim.ts`. Check the sprint board before opening a wave.
- *Texts here are drafts*, not measured by the lint. The narrative-designer keeps the clue under 280 characters and the step lines under 100.
