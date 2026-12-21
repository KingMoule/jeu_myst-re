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
| `q_twice_lost` | Twice for the Lost | riddle | 18-28 | L13 (places), L4 | L1, L3, L2 or L9 |
| `q_laid_table` | A Table Laid for Strangers | chain, 6 steps | 20-32 | L7, L8, L15 | L9, L2 |
| `q_looping_hand` | The Looping Hand | riddle | 28-40 | L13, L4 | L13 or L7 |
| `q_door_below` | The Door Below the Door | chain, 6 steps | 34-46 | L5, L10, L14 | L13, L2, L11 |
| `rq_round` | The Long Round | weekly notice, 3 steps | 46+ | L5, L7, L8 | L2, L10, L11, L13, L14 |

**Rules for every step**
- All branches of an `any` carry the **same n**: a step has one shared counter (`run.c`), so a cheaper branch would let
  one event of the dear branch finish it.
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
Ask (draft): *"The honey-hunter who scratched this bark lost his pouch to the damp and his snares to raiders. Bait a line
the way he did, cure him a hide, trade for news at a fire, and come back when the bees are slow."*

| # | Step | Goal | Mark |
|---|---|---|---|
| 1 | Mash 2 Hearthroot Mash at the Hearth, or buy them | any: `craft bait_rootmash` 2 / `buy bait_rootmash` 2 `book` | hearth |
| 2 | Drive raiders off a warren, or get a Silverspine Quill | any: `raid` 1 (**H4**) / `gather trap_silverquill` 1 / `buy trap_silverquill` 1 `book` | none |
| 3 | Cure 4 Barktan Leather at the Tannery | `craft leather_barktan` 4 | tannery |
| 4 | Stitch a leather hood or gloves | any: `craft lth_hood` 1 / `craft lth_gloves` 1 | tannery |
| 5 | Trade with a camper at a road camp fire | any: `sell` 1 `barter` / `buy` 1 `barter` | none |
| 6 | At Dawn, bring a Barktan Leather to the Bee Tree | `use gw_beetree` 1; `where` r 4; `when` Dawn; holds and takes `leather_barktan` 1 | spot |

- **Why bait first**: mash multiplies the rare catch by 2.5, so step 1 is the honest way into step 2.
- **Misses**: time (step 6) "The bees are wide awake. They are slowest when the day is new."; items "The pouch wants a
  patch. Bring a piece of Barktan."; place "Wrong tree. This one does not hum." Barter needs a camper willing to trade;
  fires burn every night, so step 5 waits at most one day cycle (36 min) for a fire.
- **Adventurers**: they already answer raids and say so (`RAID_LINES`), and campers already speak after a barter. No new behaviour.
- **Reward**: 180g, 300 Trapping xp, 300 Leatherwork xp, reward chest with *Old Wren's Patient Hands* (`u_old_wren`) at
  3%, title "Smokehand". **Why it matters**: the first gathering unique, at the level where a player picks a trade.
- **Server**: a raid pays each defender with a fair share, so each of them gets the act.

### Q2 `q_twice_lost`, Twice for the Lost (riddle, early-mid)
Found line: "Found at the Stilt Lantern". Giver `{place:'mf_lantern'}`; needs goals `ferryman`, `lantern`; sites `mf_lantern`, `mf_skiff`.
Clue (draft): *Scratched under the lamp: "One notch is only half cut. He went to free the bell, and left his boat on the
bank. Bring her what this lamp drinks, and a bite that keeps for ever, when the day is new. Then he will know the way home."*

| Fact | Words in the clue | Where the player can check it, today |
|---|---|---|
| place: The Ferryman's Skiff | "left his boat on the bank" | The only boat among the named places. The `ferryman` goal guarantees it was found: it is on the map and its hover shows its name |
| item: Mirewort x2 | "what this lamp drinks" | The player fed this lamp Mirewort to light it (goal `lantern`; its hint names the herb, but whether a finished goal can be re-read is **[check]**). The item card says it "drinks the damp" |
| item: Fenland Jerky x1 | "a bite that keeps for ever" | The item card says "keeps for ever", the clue's own words |
| part: Dawn | "when the day is new" | The dial's Dawn; the week's riddles use the same phrase for it |

- **Step**: `use mf_skiff` 1; `where` r 4; `when` Dawn; holds and takes both goods; mark `zone`. The spent skiff still
  takes a click (`usePlace` answers `done`) and that click fires the act.
- **Nudges**: (1) "The ferryman's boat never left the fen. The lamp's oil is a bitter marsh leaf, and the bite is smoked
  meat." (2) "2 Mirewort and a Fenland Jerky, to the Ferryman's Skiff at Dawn."
- **Misses**: items "Bare boards. She was promised something."; some "The boat rocks once. One thing is still
  missing."; time "The water is flat and silent. It is not the hour he left."; place "Another shore, another boat. His lies in the fen."
- **Adventurers**: Fenland Jerky is on the post and at the smokehouse, so a buyer meets real sellers. The claim line (H8) is their only comment.
- **Reward**: 280g, reward chest (boots) with *Hearthstride* (`u_hearthstride`) at 5%, title "Ferryman's Friend".
  **Why it matters**: move speed as the map opens up. The lore fits: "always in a hurry to get home".

### Q3 `q_laid_table`, A Table Laid for Strangers (chain, mid)
Found line: "Found at the Contract Board". Giver `{board:true}`; needs goal `skep` (it implies the claim, a building and the garden); sites `hearth`.
Ask (draft): *"A notice in a neat hand: Thistledown used to feed whoever came by. Grow it, bake it, put some out by the
gate, take something to a neighbour, and keep a plate for someone you do not know."*

| # | Step | Goal | Mark |
|---|---|---|---|
| 1 | Harvest 6 Moonbarley, from your garden or the Tilled Field | `harvest crop_moonbarley` 6 (**H1** for the garden) | field |
| 2 | Take 6 honeycombs from your hive | `harvest honeycomb` 6 (**H1**) | none |
| 3 | Bake 4 Honeycakes at the Hearth | `cook food_honeycake` 4 | hearth |
| 4 | Sell 6 goods from your gate stall | `sell` 6 `stall` (**H1**) | none |
| 5 | Bring a gift to a patron's gathering, or fill an adventurer's Need | any: `give` 1 `gathering` / `contract` 1 `need` | none |
| 6 | Share 3 Honeycakes with {guest} | role: `give food_honeycake` 3, `role` or `cook` (as C3) | role |

- **Waiting**: 6 combs take at most an hour, faster with sown beds, and fill offline. A gathering comes every 90 to 180
  minutes, too long to wait for, hence the Need branch.
- **Misses**: no timed or held step. A full bag refuses the harvest and sends no act. No adventurer in band: the cook stands in for the guest.
- **Adventurers**: they are the customers (`stallSale`: a real buyer, real purse, existing line and notice), the
  gathering's other guests, the poster of the Need, and the guest, who thanks the player and keeps the deed (`roleServed`).
- **Offline**: coarse stall sales are real sales to real adventurers and count. They land in the away report, with no
  toast. The PLAN must confirm the act is safe inside `catchUp` (caravans already send one from their coarse path).
- **Reward**: 420g, 700 Cultivation xp, 500 Cooking xp, reward chest, keepsake `ks_table_card` "Place Card", title
  "Good Neighbour". **Why it matters**: it teaches the stall and the hive as income at the level the croft can pay.
- **Server**: `homestead` is realm-wide until S3.5. **Do not offer Q3 on the server before S3.5.** Who gets a Need: the first to fill it, as today.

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
- **Getting a shard**: 6% a search, +3.5% each dry one, or about 150g on the post when one is for sale. Nudge 2 says both.
- **Nudges**: (1) "The older realm built with pillars, and some still stand in the fen and the ash. A piece of a doorway
  turns up under them now and then." (2) "A Graven Lintel-Shard, to any Old-realm ruins at Dusk. Search ruins for one, or look on the Trading Post."
- **Misses**: items "The pillars wait. They have no door left to read."; time "The cut letters lie flat in this light. They want a low, red sun."
  A stone ring gives no answer (nothing is clicked there): nudge 1 must separate pillars from standing stones.
- **Adventurers**: they walk to ruins, search them and sell their shards. The hover's "Picked over by {name}" is real.
- **Reward**: 460g, reward chest (shield) with *Cairnward* (`u_cairnward`) at 5%, title "Reader of Stones".
  **Why it matters**: a last-stand shield just before the Whitewold. A bow or staff user gets a plain good shield at worst (question 3).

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
| 5 | Take a share in a Rift guardian or a colossus | any: `rift` 1 (**H3**) / `boss` 1 | none |
| 6 | At Night, give 4 Cinder Cores to the Banked Forge | `use ar_forge` 1; `where` r 4; `when` Night; holds and takes `cinder` 4 | spot |

- **Failure cases**: a ruin already picked over today counts for nothing in step 1; with four ruins and at most two taken
  by adventurers a day (`AGENT_DAILY`) the player finds two, or two more tomorrow. The factor's purse can be empty: the counter says so and
  refills. Dying on the Stair keeps the floors already walked, but the sigil is spent: a new one is needed. A rift opens every 15 to 25 minutes and stays 8.
- **Misses** (step 6): time "By day the coals only glow. Edda told her stories after dark."; items "The fire wants feeding: four Cinder Cores."; place "This fire is not hers."
- **Adventurers**: delvers buy and break the same sigils, smiths carve them when the post runs short, haulers move the
  factor's prices, and rift fighters rally. The player's sales visibly tip the factor's board.
- **Reward**: 720g, 1200 Smithing xp, reward chest that may pay an **owed** unique (§3), keepsake `ks_lintel_rubbing`
  "Lintel Rubbing", title "Doorwright". **Why it matters**: it teaches the sigil roads that Q6 then asks for every week.
- **Server**: a rift or colossus share is per fighter over the existing threshold. Ruin searches are per player in S3.3b.

### Q6 `rq_round`, The Long Round (weekly notice, late)
Found line: "Posted on the Contract Board, new each week". Offered from Combat 46, needs goal `stair`. It runs in `notices.ts` beside
`rq_week`, with the same cycle (`weekIndex`) and `rc.rq_round`. A run keeps the round of the week it was taken in.

Each week draws one **road** (make the key, then walk it) and one **hand** (what the realm gets out of it):

| Road | Step 1, make or buy (`book`) | Step 2, walk it | xp |
|---|---|---|---|
| `thorn` | Thornwake Sigil 1 (`craft sigil_thorn`) | `delve thornwake` 4 | Smithing |
| `gilt` | Gilded Sigil 1 (`craft sigil_gilt`) | `delve gildsepulchre` 4 | Smithing |
| `rime` | Frostgourd Roast 2 (`cook food_gourdfeast`) | `camp camp_4` 2 | Cooking |
| `giant` | Undercroft Tonic 1 (`brew pot_undercap`) | any: `boss` 2 / `rift` 2 (**H3**) | Alchemy |

| Hand | Step 3 |
|---|---|
| `need` | Fill 2 adventurers' Needs: `contract` 2 `need` |
| `factor` | Sell 10 goods to the factor at Scorchwell: `sell` 10 `factor` |
| `ruins` | Search 2 Old-realm ruins: `search ruin` 2 |
| `wagon` | Bring a caravan home: `caravan` 1 |

- **The draw**: every row gets a score, FNV-1a of `seed|rq_round|week|row id`; the highest wins. Last week's road is left
  out, compared with its raw winner, so there is no chain of look-backs. No rng is drawn.
- **Adding rows later** (new camps, sigils, regions) changes few weeks. But a release can change the week that is
  running, so the PLAN must freeze it: new rows carry `since: <week>` and are ignored before it.
- **Reward**: no gold. 1500 xp in the road's skill and one reward chest `{ owed: true, follow: true }` (§3). No title or keepsake:
  those are for things done once.
- **Misses**: no timed or held step. A round left undone costs nothing; next week posts another.
- **Never finished**: 16 combinations, a new one each week, and each new region adds rows rather than a new quest.
- **Adventurers**: when one really does the week's road (comes back from that sigil's floors, clears a Rime Lair, takes a boss or
  rift share), the deed the sim already records may bring one line through the chat director, at most one an hour in the realm. The
  notice card shows the latest such name from saved deeds. No pull on their choices: they do these things already, and the sim stays equal.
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
- Text on the Journal tab, under "the realm stirs": the owed uniques by name, so the player knows what to hope for.

### Chest level
`follow: true` sets the item level to the player's Combat level, never above `depthIlvl(deepest)`, and never below 48 (the floor wins for a player who has barely delved). Today a
chest stops at its band's top + 6, which would be stale past level 68. The Stair stays the source of the best level: above 48 the chest never beats the player's own deepest floor.

### Numbers against the ledger
| Quest | Gold (`goldIn.quest`) | Goods made and used up, or given (base value) | Chest at band top (mean `itemValue`) |
|---|---|---|---|
| Q1 | 180 | about 90: mash 14, Barktan 64, pine | rare 18: about 400 |
| Q2 | 280 | 72 | rare 28: about 600 |
| Q3 | 420 | about 200: 4 Honeycakes 184, a gift | epic 32: about 1450 |
| Q4 | 460 | 150 (or the shard's price, to an adventurer) | epic 40: about 1800 |
| Q5 | 720 | 345: sigil 165, cinder 180 | epic 46: about 2050 |
| Q6, weekly | 0 | 230 to 520 | epic 48-65: about 2100 to 2700 |

(Chest means: 400 random drop bases per level and rarity through `makeItem` and `itemValue`, one seed, in a scratch script. They are fair
values, not vendor gold.)
- One-off gold is 2,060g in all, against 3,900g for chapter 2. **Bounties, riddle and rites stay the only repeating gold.**
- Chains should use goods worth half their gold. Q1, Q3 and Q5 sit just under or at it; factor and stall sales are transfers and are not counted.
- **Nothing obsolete**: one epic a week is far below a week's drops. Tannery, Forge and Hearth gear is asked for, not replaced. Sigils,
  tonics and Frostgourd gain a steady buyer; the diag should show sigil and `ruin_relic` prices within 25% of before.
- **Risk to watch**: a shard costs an average of several dry searches, and Q4 sends every mid player after one. If the price passes 250g, raise the
  dry step, not the reward.

## 4. Hooks and other changes needed
All small. No act kind is renamed; two are new.

| # | Change | File (owner) |
|---|---|---|
| H1 | `harvestBed` sends `harvest` (crop); `takeHoney` and `collectEggs` send `harvest` (`honeycomb`, `croft_egg`); `stallSale` sends `sell` (good, n, `stall`) for the croft's owner. Side effect, wanted: a garden pepper counts for C2 | `src/game/homestead.ts` |
| H2 | A click within reach of a ruin sends `use ruin`, searched or not. `search ruin` keeps meaning a real search | `src/game/ruins.ts` |
| H3 | New kind `rift`, sent beside `stats.rifts++`. Not `boss`: C3's bare `boss` step must stay a colossus | `src/game/sim.ts` |
| H4 | New kind `raid`, sent beside `stats.raids++` | `src/game/raids.ts` |
| H5 | `ChestSpec.owed`, `ChestSpec.follow`; the owed set; the Journal line's data | `src/data/quests.ts`, `src/game/questrewards.ts` |
| H6 | The Long Round: rows, the draw, and its place in `isNotice`, `noticeCycle`, `noticeDef`, `noticePosted`, `postedNotices` | new `src/data/questround.ts`, `src/game/notices.ts` |
| H7 | `SysIcon` croft, tannery, ruins, rift, and `SYS_NAME` words | `src/data/quests.ts`, `src/ui/questbook.ts` |
| H8 | The reader for the quest chat bank: on the runner's `quest` events, one line through the chat director, from an adventurer near the player or bonded to them. New lines for the six quests and for notice claims | new `src/game/questtalk.ts`, one call in `src/game/game.ts`, `src/data/questchat.ts` |
| H9 | Tab naming: "Notices" keeps its name and holds all that rotates (bounties, riddle, rite, round); "Available" keeps authored quests only | `src/ui/questbook.ts` |
| H10 | The lint: quest list, the two kinds, `use ruin` and "Old-realm ruins" as a place fact, croft goods; a ruin case in the headless driver | `tests/questtext.test.ts` |

No `HIDDEN` thing, place, monster or world-gen change. Two keepsakes in `src/data/homestead.ts`.

## 5. Build split

**Slice A, ships first: Q1 and Q2.** One early, one early-mid. Q2 needs no hook. Q1 works without H4 (its other branches exist) and gains the raid with it.
Slice A also brings H7 and H8, because the missing chat reader affects every shipped quest.
**Slice B: Q6 and Q4**, with H2, H3, H5, H6, H9. This is the late game's slice; do not let it slip behind C.
**Slice C: Q5 and Q3**, with H1. Q5 after B, since it uses `owed`. Q3 last: solo only until S3.5.

**PLAN tickets (tier 1).** Each writes a `## Build plan` for its slice, commits the skeleton, then slices the swarm tickets.
- *gameplay-programmer*, slices A, B, C: act signatures; the actor in `stallSale` on the server; `act` during `catchUp`; the `since` freeze; the owed set's exact function; what the chat reader
  may cost in rng (it must draw from its own stream so that `simhash --core` stays equal).
- *narrative-designer*, before each slice's data wave: final titles, clues, nudges, misses, journals, chat lines, as exact tables.
- *ui-ux-designer*, slice B: H9, the round's card, the owed line in the Journal, phone.

**Swarm tickets in outline.** One owner per shared file per wave; `game.ts` is touched once in all.

| Ticket | Who | Files | Content |
|---|---|---|---|
| A-W1.1 | data-clerk | `src/data/quests.ts` | Q1 and Q2 rows from the tables (icons and kinds are in the skeleton) |
| A-W1.2 | data-clerk | `src/data/questchat.ts` | Lines for Q1, Q2, notice claims |
| A-W1.3 | builder | `src/game/raids.ts`, `tests/raids_act.test.ts` | H4: act for each defender, none for a fled pack |
| A-W1.4 | builder | `src/game/questtalk.ts`, `tests/questtalk.test.ts` | H8: a line on a real event, none without one, the budget holds |
| A-W2.1 | builder | `src/game/game.ts` | The one call for H8 |
| A-W2.2 | builder | `tests/questtext.test.ts` | H10 for Q1 and Q2 |
| A-W2.3 | builder | `tests/questch3a.test.ts` | Q1 by each branch, Q2 with every miss, save and load at every step |
| B-W1.1 | data-clerk | `src/data/quests.ts` | Q4 row |
| B-W1.2 | data-clerk | `src/data/questround.ts` | Roads, hands, texts |
| B-W1.3 | builder | `src/game/ruins.ts`, `tests/ruins_act.test.ts` | H2 |
| B-W1.4 | builder | `src/game/sim.ts`, `tests/rift_act.test.ts` | H3 |
| B-W1.5 | builder | `src/game/questrewards.ts`, `tests/questowed.test.ts` | H5 |
| B-W2.1 | builder | `src/game/notices.ts`, `tests/questround.test.ts` | H6: same draw twice, no road twice running, a late claim pays, one claim a week |
| B-W2.2 | builder | `src/ui/questbook.ts` | H9, round card, owed line |
| B-W2.3 | builder | `tests/questtext.test.ts` | H10 for Q4 and the round's 16 texts |
| C-W1.1 | data-clerk | `src/data/quests.ts` | Q3, Q5 rows |
| C-W1.2 | data-clerk | `src/data/homestead.ts`, `src/data/questchat.ts` | Two keepsakes, the lines |
| C-W1.3 | builder | `src/game/homestead.ts`, `tests/croft_acts.test.ts` | H1, live and offline |
| C-W2.1 | builder | `tests/questch3c.test.ts`, `tests/questtext.test.ts` | Q3, Q5 end to end; the lint |

`src/game/quests.ts` needs no change in the design. If a PLAN finds one, that ticket owns the file alone in its wave. Then QA (qa-tester) and a panel playtest per slice.

**Acceptance**
- Each quest is finished headless by every branch, and each miss line is reached. An old save loads unchanged.
- The quest save stays under 2 kB with everything done. `simhash --core` is equal to main's for slices A and B; slice C's stall act must not move it either.
- Every chat line traces to an event. Both views and phone show the new cards.

**Watch after release**: days from accept to claim for each quest (Q4 and Q5 most), abandon rate by step, share of players at 46+ who claim the round, sigil and shard prices, uniques paid by `owed`.

**Out of scope**: guild and charter quests, new places or monsters, a season-long chapter, shared or party quests, server work.

## 6. Questions for the critics, and risks
1. (newcomer, editor) Q2 leans on the lantern the player lit days ago. Is "what this lamp drinks" fair with only the item card and the goal's hint to re-read, or should the lit lantern's hover name its oil?
2. (skiller) Is a weekly round of three steps right for late play, or should it be shorter and twice a week?
3. (arpg) Q4's chase is a shield. Should a bow or staff user get another item through `chaseBy`, or is `owed` enough?
4. (arpg, skiller) Should the owed list be shown by name, or stay a rumour ("something still waits for you")?
5. (sim) Q6 changes nothing in what adventurers choose. Is seeing their real deeds on the card enough life, or should a few be drawn to the week's road, at the price of a moved sim?

**Risks**
- *Shard scarcity* stalls Q4 on a thin market. Mitigation: pity on searches, the post, and an answer that works at any ruin.
- *The chat reader* adds volume to a busy channel. It goes through the director's budget, with a cap for each quest event.
- *Croft on the server*: Q3 offered too early would share one croft's sales between players. Gate it on S3.5.
- *Files in flight*: S3.4b and S3.5 also touch `homestead.ts`, `ruins.ts` and `sim.ts`. Check the sprint board before opening a wave.
- *Texts here are drafts*, not measured by the lint. The narrative-designer keeps the clue under 280 characters and the step lines under 100.
