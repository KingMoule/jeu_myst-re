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
| B | 7 | `q_shell_side_out` | chain, 5 | 34-44 | 31 | Dorcas | Alchemy 34, quest 4 |
| B | 8 | `q_cold_note` | riddle, hard | 44-56 | 41 | Kit | quest 1 |
| B | 9 | `q_star_under_hammer` | chain, 4 | 46-56 | 43 | Hilde | Smithing 45, quest 6 |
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

## 4. Release B (text to ship; built after A)
`cond` uses the engine's own step kinds; **N1** `{ lore: [monster, rank] }` is new (§5). Each row has its giver's one-line gloss first, as in A.

### 7. The Shell Side Out
```yaml
id: q_shell_side_out
found: "Found at the Alembic, with Dorcas Venn"
clue: "Dorcas has a burnt sleeve. 'It walks through its own smoke and never blisters. Learn how it lives. Bring home the plates and render them down. One dose on yourself first, that is only manners. Then three for the gate, in flasks that keep things in, when the wardens' day ends.'"
nudge1: "In the Ashen Reach something carries its own chimney on its back. Your notes keep a page for each beast, under Skills, Lore, Beasts. Its plates render down at the Alembic, and the card of the plate says what for."
nudge2: "Be Practised in Sootshell lore: 15 kills in all. 2 Sootshell Scutes and 1 Emberthistle make 1 Emberhide Salve: brew 4, keep 3. Hand the wardens 3, with 2 Glazed Flasks in your bags, at Dusk."
step1: "Learn the Sootshell: be Practised in its lore."
step2: "Brew 4 Emberhide Salves: one for you, 3 for the gate."
step3: "Rub one in, somewhere in the Ashen Reach. Keep 3."
step4: "Break a camp in the Ashen Reach."
step5: "Hand the wardens 3 Emberhide Salves, with 2 Glazed Flasks, as their day ends."
miss.time: "The wardens are on their feet until the light goes. Dorcas said when their day ends."
miss.items: "The whole gate can smell it. Dorcas said flasks that keep things in, 2 of them."
journal: "Tib held a hand over the brazier, and then would not stop talking about it. Wilf has written 'shell side out' on the jar. Dorcas has cut the burnt sleeve off and calls it a pattern."
```
1 `{ lore: ['sootshell', 2] }`; 2 `brew pot_emberhide` 4; 3 `quaff pot_emberhide` 1, where zone 3; 4 `camp camp_3` 1; 5 `give pot_emberhide` 3 `gate_wardens`, `when` Dusk, `holding` 2 ware_flask_glazed, `take`. Reward 640g, Alchemy 1400, chest, title "Shell Side Out".

### 8. The Cold Note
```yaml
id: q_cold_note
found: "Found at the Contract Board, with Kit Arley"
clue: "Kit holds a letter. 'For you. No name, but it's you. Midge read it me. Listen: You let a feather go. It came to us. Go back to where you opened your hand, as the day closes, with a thing that rings by itself when the wind is cold. We would like to know somebody is still there.'"
nudge1: "Your journal keeps what became of the feather, and where you stood. The thing that rings is a flower: read the cards of the herbs from the coldest ground. The Kilnback Ridges grow it, and so does the Whitewold."
nudge2: "Take 1 Rimebell up the Old Lookout at Dusk."
step1: "Answer the letter, from where the feather flew."
miss.time: "The air is still and it makes no sound. The letter said as the day closes."
miss.items: "The right place, and nothing to ring. The letter asks for a thing that rings by itself."
miss.place: "One dull clink. The feather never flew from here."
journal: "It rang once from the Old Lookout, thin and clear. You waited. Then, a long way north, past where any road goes, something small rang back. You told Kit. Kit said 'Again,' four times."
```
`use gw_lookout`, r 4, Dusk, 1 herb_rimebell, `take`, `guess`, mark zone. Facts: Rimebell ("rings by itself when the wind is cold"), The Old Lookout ("where you opened your hand"), Dusk ("as the day closes"). Reward 620g, Herbalism 1200, chest slots [amulet, ring], title "Heard Far Off".

### 9. Star Under the Hammer
```yaml
id: q_star_under_hammer
found: "Found at the Forge, with Hilde Toll"
clue: "'You can pour stars now,' says Hilde. 'So pour some. It fell from very far away and it is not grateful. Listen to it. Then put it next to something that hits back, out where the ash is, and bring me 2 bars. I have a thing to finish that my mother started.'"
nudge1: "Starmetal lies in the coldest land and in the east of the Kilnback Ridges, or on the Trading Post for a price. Something that hits back has a name of its own."
nudge2: "Hold 8 Starmetal Ore, smelt 4 Starmetal Bars and keep 2 for Hilde. Fell 1 elite in the Ashen Reach or the Kilnback Ridges, then hand her the 2 bars."
gloss: "Elite: a named monster with a special trait, tougher than its kin."
step1: "Hold 8 Starmetal Ore, mined or bought."
step2: "Smelt 4 Starmetal Bars. Keep 2 for Hilde."
step3: "Fell an elite in the ash country."
step4: "Hand Hilde 2 Starmetal Bars."
miss.place: "A good fight, and the wrong ground. Hilde said out where the ash is."
journal: "It is a lamp hook. Forty years on the shelf with one arm missing, because her mother would not finish it in iron. Hilde quenched the second arm, tapped it, listened, and said it only wanted somewhere to hang."
```
1 `have ore_star` 8; 2 `craft bar_star` 4; 3 `kill` 1 `elite`, where zone 3 (the Ridges are that family on the realm); 4 `give bar_star` 2 `smith`. Reward 900g, Smithing 1800, chest. Solo wording of hint 2: "in the Ashen Reach" alone.

### 10. A Light Past the Wall
No block-laying, no camp, no firing step: what the threads taught is asked for as goods already within reach, and the end is one deed at the place where the feather flew and the note rang.
```yaml
id: q_light_past_the_wall
found: "Found at the Contract Board, with Wilf and Tib"
clue: "Wilf has Hilde's hook, Kit's letter and a map with nothing on its top edge. 'Somebody is out there.' Tib: 'So we answer. A lamp, where you heard them. Good glass, star iron to hold it, and something for whoever tends it.' Wilf: 'After dark. A lamp hung by day is only a hook.'"
nudge1: "Each thing they ask for, you have made before: a flask glazed all over, bars that fell from far away. What a healer pours for the worst wounds is new. And you know the place: a feather left from it, and something rang back."
nudge2: "Hand the wardens 3 Mending Philters. Then carry 4 Glazed Flasks and 2 Starmetal Bars up the Old Lookout at Night, and hang the lamp."
gloss: "Elite: a named monster with a special trait, tougher than its kin."
step1: "Brew 3 Mending Philters, or buy them at the Trading Post. Keep 3."
step2: "See that the road is safe: join a party, or fell 3 elites."
step3: "Hand the wardens 3 Mending Philters, for whoever tends the lamp."
step4: "Hold 4 Glazed Flasks, for the lamp's glass. Keep 4."
step5: "Hang the lamp where the feather flew and the note rang, after dark."
miss.time: "The sky is still light. A lamp hung by day is only a hook."
miss.items: "The rail is ready and your hands are empty: 4 flasks for the glass, 2 star bars for the hook."
miss.some: "Half a lamp. It wants 4 flasks glazed all over and 2 bars of star iron."
journal: "Four panes, one hook, a wick as thick as a thumb. You lit it on the Old Lookout and nobody said anything. You had turned to go when, far north, past the edge of the map, somebody lit one too."
```
1 `any` [`brew pot_heal_4` 3, `buy pot_heal_4` 3 `book`]; 2 `any` [`party join` 1, `kill` 3 `elite`]; 3 `give pot_heal_4` 3 `gate_wardens`; 4 `have ware_flask_glazed` 4; 5 `use gw_lookout`, r 4, Night, `holding` 4 ware_flask_glazed + 2 bar_star, `take`. Reward 1300g, Alchemy 1800, Smithing 1200, chest `{ owed: true }`, title "Lamp Past the Wall", keepsake `ks_far_lamp` "The Other Light".
Realm wording while parties are closed there, step 2: "See that the road is safe: fell 3 elites."
**Seen in the world**: the lookout is open ground, not a town, so the lamp can really hang there. Ticket for the technical artist in B: a lit lamp on the lookout's rail at Dusk and Night, for a player who has done the quest (no saved field: the book already knows).

## 5. The engine
- **S1, the solo seam** (A): a `person` giver may carry a `station`. Where nobody lives in the town, the quest is offered from the book and handed over at that station. Only rows that carry it change; the older town quests stay on the realm. Each giver has a one-line gloss ("Kit Arley: the town's courier.").
- **The gate lines** (A): under Available, "Not yet": one line for each thread begun, with the levels its next quest waits for ("Hilde: Kilncraft 22, Combat 18"). A thread is begun once one of its quests is done, or once the player has any experience in the skill its first quest asks for; without that second case nobody would ever be told of quests 2 and 4.
- **N2** (A): a kiln batch of ten sends `craft` with extra `true`; the banked ten of trained hands count.
- **N1** (B): `{ lore: [monster, rank] }`, a state check read once a second like `level`: about 15 lines with the lint and the count.
- Saves: no new field, no `SAVE_VERSION`. Rows come in with `whenKiln`, so pins older than the kiln never see them.

## 6. Adventurers and economy
**Adventurers** listen and remark, on real accepts and claims only (lines in the build file). They do **not** dig clay or fire anything on the kiln branch, so Blue Clay, Glazed Flasks and Blue Crucibles cannot be bought from them: the player digs and fires their own (another player may sell some on the realm). Quests 4 and 6 are therefore a potter's quests through and through, and quest 4 waits for Combat 9 because solo's only blue bank is in the fen. Starmetal and philters (B) are on the book as today.

| # | Gold | Goods used up (base value) | Skill experience: reward, against what the steps pay |
|---|---|---|---|
| 1 | 60 | 6 | Combat 60 |
| 2 | 110 | about 75 | Kilncraft 400 (clay 160, a batch 240 to 300); Cooking 120 |
| 4 | 240 | 22 (riddle) | Kilncraft 900 (a flask batch 608 to 760); Alchemy 300 |
| 6 | 520 | about 480 | Kilncraft 1400 (a true batch 880, clay 416); Smithing 1400 (bars and pouches about 860) |
| 7 | 640 | about 475 | Alchemy 1400 (4 salves 700) |
| 8 | 620 | 62 (riddle) | Herbalism 1200 |
| 9 | 900 | about 530 | Smithing 1800 (4 bars 616) |
| 10 | 1300 | about 1020 | Alchemy 1800, Smithing 1200 (3 philters 528) |

One-off gold: A 930g, B 3,460g; goods burnt about 580g and 2,090g. Every chain burns at least half its gold. Ledger: `goldIn.quest`, `matOut.quest`, `gearIn.quest` (one piece a quest). Prices should not move. Chests: 1 and 2 small, 4 a small ring, 6 and later full ones at the band's top.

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
