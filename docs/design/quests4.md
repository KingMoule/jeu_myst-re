# Quests phase 4: the three threads (spec, 2026-12-23, game-designer; revised after the critics panel)

Written against main v0.230.0 and the Kilncraft branch `feat/kiln-open` (`31f39002`), on which release A is built. The rules of
quests.md and quests3.md hold. **Release A is ready to type: rows, code and tests are in `quests4-build.md`.**

**Fantasy**: three townspeople each pull on a thread of their own (a potter's, a healer's, a courier's). What the player learned
for one is asked for again later, harder, until the three meet in one last errand. **Pillars** 3, 1, 5. **Owner priority**: more
quests after the first ones, linking skills, townspeople and zones, opened by levels or by other quests; some hard with clear
hints, some hard and in several steps. **Loops** (loops.md): L1, L2, L4, L6, L8.

## 1. The audit in short
| Hole in the 30 shipped quests | Answered by |
|---|---|
| Realm: nothing from Combat 46 up; nobody is sent to the Kilnback Ridges (40-52, open) | 8, 9, 10 |
| Solo: nothing at 1-5, one quest at 56-62, then the weekly round | 1, 2, 10 |
| `needs.skill` exists and no quest uses it; one quest only waits on another | 2, 4, 6, 7, 8, 9, 10 |
| Nothing for a crafter with low Combat | 2 (from Combat 1), 4 (from 9) |
| Never used: true firing, mending kits, Kite Pinion, Sootshell Scute, beast lore | 1, 6, 7 |

## 2. Releases and threads
```
Kit     1 A Feather's Opinion ...................... 8 The Cold Note .............. \
Ressa   2 A Pot With a Lid ..... Hilde 6 Held to Straw ..... 9 Star Under the Hammer .. 10 A Light Past the Wall
Dorcas  4 Not Even the Smell ....................... 7 The Shell Side Out ......... /
```
| Release | # | id | Kind | Band | From Combat | Giver | Needs |
|---|---|---|---|---|---|---|---|
| **A** | 1 | `q_feathers_opinion` | riddle | 3-10 | 1 | Kit | none |
| **A** | 2 | `q_pot_with_a_lid` | chain, 4 | 4-12 | 1 | Ressa | Kilncraft 4 |
| **A** | 4 | `q_not_even_the_smell` | riddle, hard | 12-24 | 9 | Dorcas | Kilncraft 16 |
| **A** | 6 | `q_held_to_straw` | chain, 5 | 28-38 | 18 | Hilde | Kilncraft 22, quest 2 |
| B | 7 | `q_shell_side_out` | chain, 5 | 36-46 | 37 | Dorcas | Alchemy 34, quest 4 |
| B | 8 | `q_cold_note` | riddle, hard | 44-56 | 41 | Kit | quest 1 |
| B | 9 | `q_star_under_hammer` | chain, 4 | 48-58 | 46 | Hilde | Smithing 45, quest 6 |
| B | 10 | `q_light_past_the_wall` | chain, 5, hardest | 54-66 | 51 | the wardens | quests 7, 8, 9 |

Numbers are kept from the first version: 3 (The Long Row) is cut, too close to `q_left_over`; 5 (the Keeping Pool) is postponed, §7.

## 3. Release A
Full rows and every word: `quests4-build.md` §2. In one line each:
- **1** Kit passes on a carter's tale: let a Kite Pinion go from the Old Lookout at Dawn. The journal names the place and the way it flew (north): quest 8 is solved from there. A hen's feather is told apart in hint 1 and in the empty-handed answer.
- **2** Ressa's stewpot is cracked: dig 16 Red Clay, fire Hearth Crocks, cook something hot, hand her 4. Hilde hears one ring.
- **4** Dorcas's old patient again (the split oak): one breath of it in a Glazed Flask, at Dusk or at Night.
- **6** Hilde wants iron poured from blue clay: a true batch (all ten), 18 Iron Bars, an elite, then 3 Rivet Pouches and 2 crucibles.

**One correction to the brief.** A batch gives eight when the *colour wandered* while the ware was in the fire, not when it is drawn late (`kilnfire.ts`: `off` counts seconds outside the colour, up to the ring; after the ring nothing is lost). My first version had this wrong. Quest 6 now says "all ten. Let the colour wander and it gives eight", and its title follows: Held to Straw.
**Fuel decides it.** At Kilncraft 22, a log thrown each time the fire starts to sink gives ten with Pine or Pitchwood, even three seconds late; with Oak it leaps past straw and gives eight (a script on `fireAt`'s arithmetic, and the played test). Hint 1 says so, and it opens at once after a batch of eight. The first draft of the hint did not, and a player who followed it with Oak would have failed.
**One hole found on the way.** `handOverTo` took the goods first and let the act refuse afterwards: a hand-over at the wrong hour, or without a step's other goods, would have lost them. No shipped quest asks for that; 6, 7 and 10 do. Three lines in the runner's ticket ask first.

## 4. Release B (built: the rows and every word are in `src/data/questweb.ts`, the realm's words in `REALM_WORDS`)
- **7 The Shell Side Out** (Dorcas): be Practised in Sootshell lore (15 marks: a kill is one, an elite five); brew 4 Emberhide Salves; rub one in, in the Ashen Reach; fell 6 Cinder Imps; hand the wardens 3 salves at Dusk with 2 Glazed Flasks. Reward 640g, Alchemy 1400, chest, title "Shell Side Out".
- **8 The Cold Note** (Kit, riddle): 1 Rimebell, up the Old Lookout, at Dusk. The place is told by quest 1's journal. Reward 620g, Herbalism 1200, an amulet or a ring, title "Heard Far Off".
- **9 Star Under the Hammer** (Hilde): hold 8 Starmetal Ore; smelt 4 bars; fell an elite or a camp leader in the ash country; hand her 2 bars. Reward 760g, Smithing 1800, chest.
- **10 A Light Past the Wall** (the wardens): hold 2 Mending Philters; company, or 3 elites or camp leaders; hand over the philters; hold 4 Glazed Flasks; hang the lamp on the Old Lookout at Night (4 flasks, 2 star bars). Reward 1500g, Alchemy 1800, Smithing 1200, a chest of the chest owed, title "Lamp Past the Wall", keepsake "The Other Light".

**Changed since the panel, from measurements** (a plain bot on foot, straight to the ground, magic gear of its level, eight draughts; and duels one against one):
- 7: the camp is out. Its leader is level 34-39 and the bot never beat it at Combat 31, 34 or 37; 6 Cinder Imps take its place (one against one at Combat 31-37: won 12 of 12). The hunt is offered from 37, not 31: at 34 and 37 the bot dies before its fifteenth mark (0 of 8 solo; 1 of 4 at 37 by Scorchwell), at 40 it does half the time (4 of 8). The shipped yardstick, the 12 raiders of `q_tibs_list` (from Combat 33), is no easier for it: 0 of 8 at 33, 1 of 8 at 36, 0 of 4 on the realm. Marks are kept over a death, so the hunt may be several trips.
- 8 from 41: the solo walk for rimebell is done 7 times in 8 at 41. On the realm it is a walk for Combat 47 and up (3 of 4), so there the hint also names the Trading Post (on sale 8 hours in 12).
- 9 from 46, not 43: solo ore 6 of 8 at 43, 7 of 8 at 46. An elite in magic gear is close to an even fight at 43 and safe at 47 (one of level 42: 12 of 12). A camp leader counts too: on the realm one spawn in 80 is an elite. Ore is on sale there 11 hours in 12.
- 10: two philters, held and not only brewed, since one costs about 590g on the Trading Post.
**Where to go** (the realm has no Whitewold yet, and its ash by the town's side is level 40-46): hint 1 there says the Kilnback Ridges for rimebell and starmetal, and the country by Scorchwell Redoubt for the ash (levels 30-35).
**Found in the played test**: at Dusk the realm's wardens stand at the Levels Gate, the far end of the town from their Bridge Gate, and the book sent the player to the wrong one. Hint 2 of quest 7 and the book's "Find the wardens first" now say the Levels Gate at that hour.
**The pay-off**: the lamp hangs on the lookout's rail from the last step on, dark by Day, burning from Dusk to Dawn, in both views, and the view from the top then ends with "a small light answers yours". It is drawn from the player's own book: no saved field, and on the realm each player sees their own lamp.
**Told on the spot**: a step may carry `said`, one line when it is done. Quests 8 and 10 use it, so that the answer from the north comes at the lookout and not only in the journal.

## 5. The engine
- **S1, the solo seam** (A): a `person` giver may carry a `station`. Where nobody lives in the town, the quest is offered from the book and handed over at that station. Only rows that carry it change; the older town quests stay on the realm. Each giver has a one-line gloss ("Kit Arley: the town's courier.").
- **The gate lines** (A): under Available, "Not yet": one line for each thread begun, with the levels its next quest waits for ("Hilde: Kilncraft 22, Combat 18"). A thread is begun once one of its quests is done, or once the player has any experience in the skill its first quest asks for; without that second case nobody would ever be told of quests 2 and 4.
- **N2** (A): a kiln batch of ten sends `craft` with extra `true`; the banked ten of trained hands count.
- **N1** (B): `{ lore: [monster, rank] }`, a state check read once a second like `level`; the book counts its marks ("9 of 15").
- **Company** (B): each adventurer who joins on the realm sends `party join`, as a party does in solo. The step reads "go out in company" by itself once `REALM_OPEN.party` is true.
- Saves: no new field, no `SAVE_VERSION`. Rows come in with `whenKiln`, so pins older than the kiln never see them.

## 6. Adventurers and economy
**Adventurers** listen and remark, on real accepts and claims only (lines in the build file). They do **not** dig clay or fire anything on the kiln branch, so Blue Clay, Glazed Flasks and Blue Crucibles cannot be bought from them: the player digs and fires their own (another player may sell some on the realm). Quests 4 and 6 are therefore a potter's quests through and through, and quest 4 waits for Combat 9 because solo's only blue bank is in the fen. Starmetal and philters (B) are on the book as today.

| # | Gold | Goods used up (base value) | Skill experience: reward, against what the steps pay |
|---|---|---|---|
| 1 | 60 | 6 | Combat 60 |
| 2 | 110 | about 75 | Kilncraft 400 (clay 160, a batch 240 to 300); Cooking 120 |
| 4 | 240 | 22 (riddle) | Kilncraft 900 (a flask batch 608 to 760); Alchemy 300 |
| 6 | 520 | about 480 | Kilncraft 1400 (a true batch 880, clay 416); Smithing 1400 (bars and pouches about 860) |
| 7 | 640 | 516 | Alchemy 1400 (4 salves 700) |
| 8 | 620 | 62 (riddle) | Herbalism 1200 |
| 9 | 760 | 360, and 2 bars kept | Smithing 1800 (4 bars 616) |
| 10 | 1500 | 828 | Alchemy 1800, Smithing 1200 (2 philters 352) |

One-off gold: A 930g, B 3,520g; goods burnt about 580g and 1,770g. Every chain burns at least 45% of its gold. B's experience is 2 to 4% of a level at the level it is offered. Ledger: `goldIn.quest`, `matOut.quest`, `gearIn.quest` (one piece a quest). Prices should not move. Chests: 1 and 2 small, 4 a small ring, 6 and later full ones at the band's top.

## 7. Appendix: What Knows the Rope (quest 5, postponed)
Waits for the ground work of T3: one row for `mf_pool` in `REALM2_PLACES` (land D, from Lampwright's Landing, last in the list), its chunk goldens. Band 16-26, given by the pool. To settle in its own ticket:
- It counts **the ripe haul**, not the Peatmaw's death (somebody else may land the last blow, or it may sink again): `usePool` tells `haul`, and the act carries whether it was ripe.
- The card says **"three real days; hauling early starts it over"** (a realm day is 24 hours of the player's clock).
- Mending the rope is a click on the pool that also sinks whatever is carried: **the quest's step wins the click and sinks nothing**.
- Text kept: "The slate by the water says: 'Keep it dark. Keep it down. Three nights and it knows the rope.' Under that, in newer chalk: 'It does. Use what it kept for you, then mend the rope with something that grips, after dark, when it is not watching.'" (3 Siltcoil Skins, at Night.)

## 8. How each must-have was answered
| Asked | Answer |
|---|---|
| 1 Kit's canon | A carter's tale in one-word sentences; Midge reads quest 8's letter; Kit never read or left |
| 2 Quest 4 against `q_old_patient` | "My very old one"; Dusk and Night; hint 1 "a split oak"; from Combat 9. Both may be done in one visit (tested) |
| 3 Blue clay | Quest 6 step 1 is dug; the bought route is gone; §6 rewritten |
| 4 Ten or eight, keep 2, cook, hen | Done; the cause of eight corrected (§3) |
| 5 Gates shown | The gate lines, build file §1 |
| 6 Givers in solo | First gloss of every row |
| 7 Quests 8, 9, 10 | §4 |
| 8 Skill experience | §6: every reward beats the deed it asks for |

**Watch after release A**: how many take hint 2 on 1 and 4; tries per true batch on 6; whether solo players take quests from a named person without asking who that is.
**Out of scope**: other towns, warrens, rifts, the Stair, caravans, `talk` in solo, the older town quests in solo.
