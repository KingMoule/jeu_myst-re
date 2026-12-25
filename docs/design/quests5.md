# Quests phase 5: round the walls, and the far hand (spec, 2026-12-24, game-designer; judged and cut the same day)

Written against main v0.252.0 (`8bbd0669`). The rules of quests.md, quests3.md and quests4.md hold; text limits are those of
`tests/questtext.test.ts`. Quoted lines here give the idea and the facts: the narrative-designer writes the final words.

**Fantasy.** Early: the people behind the town's counters each have one small thing wrong just outside the walls, and by the
third hour you know them, the ground and your own trades. Late: the light that answered yours is trying to say something.
**Pillars** 3, 1, 5, 6. **Owner priority** 1 (`docs/OWNER.md`): quests that link skills, people and zones, opened by levels or by other
quests, some hard with clear clues, some in many steps, and a lot to do near the starting town.
**Loops** (loops.md): feeds L1, L2, L4, L15; draws on L1, L2, L4, L6, L7, L8, L10.

## 1. What no quest touches yet, and what fills it
| Hole in the shipped quests | Filled by |
|---|---|
| Beasts of the first land: Moss Slime, Boar (in a deed), Mossweaver, Grey Wolf, Snagroot | 1, 5, 8, 9, 10 |
| Places: Button Bowl, Boar Rub, Runaway Rows, Rootgrubber's Wallow; the Knocking Stone in one line of the realm's text | 1, 4, 5; 2 |
| Early trades: mining, stonewright, woodcraft for the market, trophies, leatherwork, field repair | 2, 3, 5, 6, 8, 9 |
| Early goods: Mending Tonic, Braided Snare, Mossweaver Silk, Webmend Salve, Sharing Pasty, Pitch-and-Cord Wrap, a beast's trophy | 1, 3, 6, 9, 10, 11 |
| Late goods: Ironbark Log and Plank, Clearsight Philter, Mending Philter in number | L1, L2, L3, L5 |
| People with one quest: Sabeth, Linus, Hessa, Dunstan | 3, 6, 5, 8 |
| A skill of 60 asked for anywhere; a recipe above skill 53 | L2, L3 |
| A quest that teaches something | 1, 2, 4, 11, L2, L3 |

Still open after this set, on purpose: Ash Golem, Rime Troll and the other late beasts by name (the realm has no Whitewold), a riddle that sends one
round the four sides of the walls, `into: 'lamps'`, `lay` early, `rift`.

## 2. The list
"Both" = solo and realm. "Realm" = the quest names a place or a person solo does not have, so `needsMet` never offers it there.

| Rel. | # | id | Title | Kind | Band | offerAt | Giver (station) | Needs | World |
|---|---|---|---|---|---|---|---|---|---|
| A | 1 | `q_clean_enough` | Clean Enough to Drink | chain, 4 | 2-7 | 2 | apothecary (alembic) | goal `slime` | Realm |
| A | 2 | `q_listen_first` | Listen First | chain, 4 | 2-8 | 1 | smith (forge) | goal `mine` | Both |
| A | 3 | `q_priced_to_go` | Priced to Go | chain, 5 | 4-10 | 3 | trader (market) | `q_listen_first`, Woodcraft 4 | Both |
| A | 4 | `q_nobodys_supper` | Nobody's Supper | chain, 4 | 5-11 | 4 | innkeeper (hearth) | `q_clean_enough`, Cooking 6 | Realm |
| A | 5 | `q_shoulder_high` | Shoulder High | chain, 5 | 6-12 | 6 | cutter (none) | `q_cold_morning` | Realm |
| A | 6 | `q_one_too_many` | One Too Many | chain, 3 | 5-11 | 5 | vault_clerk (vault) | `q_priced_to_go`, goal `gear` | Both |
| B | 8 | `q_second_sack` | The Second Sack | chain, 5 | 8-14 | 7 | sparrer (none) | `q_three_clean`, Leatherwork 1 | Realm |
| B | 9 | `q_slow_to_let_go` | Slow to Let Go | chain, 4 | 9-15 | 8 | gate_wardens (contracts) | Woodcraft 9 | Both |
| B | 10 | `q_mended_twice` | Mended Twice | chain, 5 | 8-14 | 7 | weirkeeper (none) | `q_what_weir_keeps`, Alchemy 8 | Realm |
| B | 11 | `q_next_boots` | The Next Pair of Boots | chain, 5 | 11-17 | 10 | gate_wardens (contracts) | `q_listen_first`, `q_priced_to_go`, `q_slow_to_let_go`, Cooking 10 | Both |
| C | L1 | `q_far_hand` | The Far Hand | riddle, 2 | 60-72 | 60 | gate_wardens (contracts) | `q_light_past_the_wall` | Both |
| C | L2 | `q_enough_for_three` | Enough for Three | chain, 3 | 60-72 | 60 | apothecary (alembic) | L1, one of: Alchemy, Herbalism, Cooking 60 | Both |
| C | L3 | `q_longer_wick` | A Longer Wick | chain, 4 | 60-72 | 60 | smith (forge) | L1, one of: Smithing, Mining, Woodcraft, Logging 60 | Both |
| C | L5 | `q_three_lights` | Three Lights | riddle, 2 | 63-76 | 63 | gate_wardens (contracts) | L2, L3 | Both |

There is no 7 and no L4 (cut on the critics' word); the numbers of the others stay.

```
Dorcas 1 - Ressa 4                                 Hessa q_cold_morning - 5
Hilde 2 - Sabeth 3 - Linus 6                       Dunstan q_three_clean - 8
        2, 3 \                                     Marten q_what_weir_keeps - 10
Wardens    9 - 11 The Next Pair of Boots

                       / Dorcas L2 (a sign for the Clearsight Philter) \
Wardens L1 (two signs) - Hilde L3 (a sign for star iron) --------------- L5 Three Lights (three signs read alone)
```
**Two lanes**, so that at most about three new offers stand at Combat 5: water and supper (1, then 4), and the counters (2, then 3, then 6). 5 stands apart and
waits for Combat 6. None is `early`: the first-land chains keep the first minutes. L2 and L3 run in any order.

**How they end.** Something uncanny ends 3, 5, 11, L1 and L5, and nothing else. 2, 4, 6 and 10 end on a person doing something; 1, 8, 9 end plainly.
**Something seen after** each quest of A, with no new art: another plate line at the bowl (1), the rows (4) and the rub (5) once done; a page of names on
the forge's door (2), the market's (3) and the vault's (6). Plates and pages of names are the realm's: solo has 2, 3 and 6 without the page.

**The facts stand in the text of the step that needs them**, not only in a nudge: where, what level the beasts are, what a good is made of.

## 3. The early quests
"Counts" is the goal in the engine's words. "Burnt" (section 8) is base value taken from the player. Beasts' levels are those of their first haunt.

**1. Clean Enough to Drink** (Dorcas). *Cares*: she draws her water at the bowl on Fell Gate's side, and slimes sit in it. She doses, never pleads.
| Step | Counts | sys, mark |
|---|---|---|
| Fell 6 Moss Slimes | `kill moss_slime` 6 | combat, zone |
| Wash the Button Bowl, north of town out of Fell Gate | `use fl_bowl` 1 | place, zone |
| Brew 2 Mending Tonics | `brew pot_heal_1` 2 | alembic, station |
| Give Dorcas 1; the other is yours | `give pot_heal_1` 1 to `apothecary` | alembic, station |

- *Clue*: first the slimes, then the bowl, then the bottle, in that order, "or you'll be washing it twice". Fair: every step is named.
- *In the steps*: 1 north of town out of Fell Gate, levels 1 to 2 (they stand near the bowl too); 2 a bowl washed already today still counts (E2); 3 two Dawnpetal each.
- *Reward*: 30 g, Combat 110, Alchemy 110, recipe `quest_long_pour`. *Ending*, plain: she drinks a cup of it, writes the day on the label, corks yours.
- *After*: the bowl's plate has another line; Dorcas drinks from the bowl in her `_done` line.

**2. Listen First** (Hilde). *Cares*: her anvil has rung flat since the floor under it settled. She hears it before she sees it.
| Step | Counts | sys, mark |
|---|---|---|
| Have 8 Copper Ore | `have ore_copper` 8 | mining, node |
| Dress 4 Fieldstone Blocks at the Mason's Yard | `craft blk_field` 4 | yard, station |
| Smelt 4 Copper Bars | `craft bar_copper` 4 | forge, station |
| Give Hilde 2 Copper Bars, with the 4 blocks to set under the anvil | `give bar_copper` 2 to `smith`, holding 4 `blk_field`, take | forge, station |

- *Clue*: "Two of the four ring true. Bring me those. The blocks go under." The text tells that any two do: she picks. Fair: no hidden choice.
- *In the steps*: 1 the 8 ore are the 4 bars of step 3, so ore already in the bags counts; 2 the blocks take 8 Fieldstone, cut from the grey crags; 3 two ore each.
  On the realm step 1 adds the Knocking Stone out of Bridge Gate: knock, and it raps back where the fullest vein is (`REALM_WORDS`).
- *Miss (items)*: bars but no blocks: "It will still rock."
- *Reward*: 60 g, Mining 160, Smithing 160, Stonewright 120, recipe `quest_two_heat`. *Ending*, a person: Hilde sets the blocks herself, strikes once, listens to
  the end of it, and moves her stool back to where it stood before the floor went.
- *After*: a page of names on the forge's door; Hilde's `_done` line names the player's stones.

**3. Priced to Go** (Sabeth). *Cares*: a number is only true once somebody pays it, and something takes the twine from under her stall at night.
| Step | Counts | sys, mark |
|---|---|---|
| Saw 6 Pine Planks | `craft plank_pine` 6 | workbench, station |
| Sell 4 on the Trading Post, to whoever asks | `sell plank_pine` 4, `book` | market, station |
| Buy anything there with what it made you | `buy` 1, `book` | market, station |
| Make or find 1 Braided Snare | `have snare_braided` 1 | trapping, none |
| Give it to Sabeth, for under the stall | `give snare_braided` 1 to `trader` | market, station |

- *Clue*: number first: "Four planks. Ask what the last one went for, then ask one less." Fair: that is how the book fills.
- *In the steps*: 1 two Pine Logs each; 4 the recipe, at the Workbench: 1 Pine Plank and 3 Kite Pinions (Woodcraft 4), or 3 Thistlehog Quills in their place
  (Woodcraft 6); or buy one on the Trading Post.
- *Reward*: 70 g, Woodcraft 220, Trapping 120, small chest (slot `hands`). *Ending*, uncanny: the snare was sprung by morning. In it, a fair price in coins
  nobody strikes. *After*: a page of names on the market's door; Sabeth's `_done` line; the bow under her counter stays "not for sale".

**4. Nobody's Supper** (Ressa). *Cares*: she counts heads; hearthroot grows by the road in rows no one planted, and she will not cook it without
putting something back.
| Step | Counts | sys, mark |
|---|---|---|
| Pull some Hearthroot at the Runaway Rows, out of Croft Gate | `use fl_rows` 1, `pull` | field, zone |
| Put a seed back, the same day | `use fl_rows` 1, `seed` | field, zone |
| Simmer 2 Hearthroot Stews | `cook food_rootstew` 2 | hearth, station |
| Put 5 Hearthroot in the common pot, and 1 stew for Ressa to taste | `give crop_hearthroot` 5 to `innkeeper`, `into: 'pot'`, holding 1 `food_rootstew`, take | hearth, station |

- *Clue*: "Take, then give, before the light goes."
- *In the steps*: 1 "carry 1 Hearthroot Seed; General Goods sells them", before pulling; 2 a day missed means pulling again tomorrow; 3 the two stews take
  3 Hearthroot and 1 Minnow, so with the pot it is 8 Hearthroot in all, and one pull gives 2 to 5: the rest comes from another day's rows, one's own field or
  the Trading Post; 4 keep 1 stew for her.
- *Reward*: 80 g, Cooking 260, Cultivation 120, keepsake `ks_second_spoon` (its gloss: a keepsake hangs on a croft's wall), recipe `quest_stretched_pot`.
- *Ending*, a person: Ressa tastes, says nothing, reaches past you for the salt box, puts it back, and writes something in her own book. Who sows the rows
  is never answered. *After*: the rows' plate has another line; the pot names the giver (existing).

**5. Shoulder High** (Hessa). *Cares*: the rub has a second polish line, higher than any boar, and she cuts alone out there.
| Step | Counts | sys, mark |
|---|---|---|
| Read the Boar Rub, west of town | `use fl_rub` 1 | place, zone |
| Fell 8 Thornback Boars | `kill boar` 8 | combat, zone |
| Go to Rootgrubber's Wallow and wake what snores there, or see that it is gone | `use gw_den` 1 | place, zone |
| Cure 2 Barktan Leather | `craft leather_barktan` 2 | tannery, station |
| Give them to Hessa, for a shoulder pad | `give leather_barktan` 2 to `cutter` | logging, none |

- *Clue*: "One line's a boar. The other's a bigger boar, or it's not a boar." Fair: the wallow is marked.
- *In the steps*: 1 out of Kindling Gate; 2 west of town, levels 3 to 4; 3 waking him is enough, nobody has to win: he is level 7, bring food; an empty
  wallow counts too, so whoever did it already loses nothing; 4 the two pieces are one cure: 3 Rough Hide and 1 Pine Log.
- *Reward*: 70 g, Combat 420, Leatherwork 160, small chest (slot `chest`). *Ending*, uncanny: Rootgrubber stood lower than the line.
- *After*: the rub's plate has another line, and the word one gets for reading its highest marks changes too (today it hints at Rootgrubber, which this quest
  has just ruled out); Hessa's `_done` line: she leans on the rub now, and fits it.

**6. One Too Many** (Linus). *Cares*: his shelf of oddments holds one more than his list, and he would sooner add an entry than admit it.
| Step | Counts | sys, mark |
|---|---|---|
| Have one beast's trophy: Slime Pip, Whelp's Milk-Tooth, Thornback Tusk, Hedge Token or Walking Knot | `any` of `have pt_slimepip / pt_milktooth / pt_boartusk / pt_hedgetoken / pt_walkingknot` 1 | talismans, none |
| Give Linus 3 Pine Planks for a longer shelf | `give plank_pine` 3 to `vault_clerk` | market, station |
| Give him the trophy | `any` of `give` the same five, 1, to `vault_clerk` | market, station |

- *Clue*: he counts, doubts, counts: "Eleven on the list. Twelve on the shelf. Bring me a twelfth." Fair: five kinds do, found or bought; at 5 to 12%
  each that is 10 to 20 beasts of any sort, and step 1 completes at once for a player who kept one.
- *In the steps*: 1 the five by name, and that beasts drop them now and then or the Trading Post has one; 2 two Pine Logs each; 3 the button and his card name
  the trophy that goes. Gloss: "Trophy: a keepable piece of a beast. The Trophy Lodge works them into talismans."
- *Reward*: 75 g, Talismanry 180, Combat 200, keepsake `ks_blank_label`. *Ending*, a person: Linus sets it on the new end of the shelf, counts, gets twelve,
  and rules a line under the list. Then he takes the label off the thing he could never place and gives you that, blank.
- *After*: a page of names on the vault's door. `SysIcon` has no vault: the scales (`market`) stand for it, with the mark on the vault.

**8. The Second Sack** (Dunstan). *Cares*: his `q_three_clean_done` line already says he is sewing one. Nobody should wait their turn to be hit.
| Step | Counts | sys, mark |
|---|---|---|
| Fell 6 Grey Wolves, past Bridge Gate and north | `kill wolf` 6 | combat, zone |
| Cure 6 Barktan Leather | `craft leather_barktan` 6 | tannery, station |
| Bring Dunstan 4 of them, and 6 Rough Hide to stuff it | `give leather_barktan` 4 to `sparrer`, holding 6 `hide`, take | tannery, none |
| Six clean dodges at the Swinging Sack; the new one is hanging beside it | `use fl_sack` 1, `clean6` | combat, zone |
| Tell Dunstan how it swings | `talk sparrer` 1 | adventurers, none |

- *In the steps*: 1 levels 7 to 9; 2 three Rough Hide and 1 Pine Log cure two pieces, so 9 hides and 3 logs; 3 six more hides; 4 says that he has hung the new sack.
- *Reward*: 160 g, Combat 700, Leatherwork 300, small chest (slot `legs`), title "Swings Back". *Ending*, plain: two can be hit at once now, and one has.
- *After, seen*: a second sack hangs at the ring for this player (section 5, E4). It is scenery: the drill and its numbers do not change.

**9. Slow to Let Go** (Wilf and Tib). *Cares*: Snagroots have come up by the south road, and a cart was held by the wheel all night. Wilf states, Tib corrects.
| Step | Counts | sys, mark |
|---|---|---|
| Fell 5 Snagroots | `kill snagroot` 5 | combat, zone |
| Bind 1 Pitch-and-Cord Wrap | `craft kit_mend_0` 1 | workbench, station |
| Saw 6 Pine Planks | `craft plank_pine` 6 | workbench, station |
| Give the wardens the wrap, with the 6 planks, for the cart | `give kit_mend_0` 1 to `gate_wardens`, holding 6 `plank_pine`, take | contracts, station |

- *Clue*: they stand still until touched, and hit hard and slowly: "Step out when it lifts." Fair: true of the beast.
- *In the steps*: 1 levels 8 to 12 on the realm, south beyond Levels Gate, 9 to 14 in solo's Greenwood; 2 the wrap takes 2 Pine Resin, 1 Rough Hide and
  1 Pine Plank, at Woodcraft 9, and resin is a cut of its own from a pine, at Logging 6; 3 those 6 are besides the wrap's.
- *Reward*: 190 g, Combat 900, Woodcraft 380, chest (small, slot `offhand`). *Ending*, plain: the cart left by the south road the same evening, wheel and all.

**10. Mended Twice** (Marten). *Cares*: his net has a hole each morning, cut and not torn. He weaves while he talks and never finishes a sentence about it.
| Step | Counts | sys, mark |
|---|---|---|
| Fell 4 Mossweavers, in the north-west thicket | `kill mossweaver` 4 | combat, zone |
| Have 6 Mossweaver Silk | `have weaver_silk` 6 | trapping, none |
| Brew 1 Webmend Salve | `brew pot_webmend` 1 | alembic, station |
| Net 6 Minnows while it is his turn to mend | `gather fish_minnow` 6 | fishing, node |
| Give him 4 silk, and the salve for his hands | `give weaver_silk` 4 to `weirkeeper`, holding 1 `pot_webmend`, take | fishing, none |

- *In the steps*: 1 levels 6 to 8; 2 "2 for the salve, 4 for the net", exactly what steps 3 and 5 use; 3 the salve takes 2 silk and 1 Dawnpetal.
- *Reward*: 130 g, Combat 600, Alchemy 260, Fishing 260, small chest (slot `feet`). *Ending*, a person: Marten finishes his sentence. It was a short one.

**11. The Next Pair of Boots** (Wilf and Tib). *Cares*: Tib's packed bag by the gate is for whoever comes next, and it has been robbed for good causes until it is
flat. The player, helped by six counters, fills it for somebody else.
| Step | Counts | sys, mark |
|---|---|---|
| Have 3 Mending Tonics | `have pot_heal_1` 3 | alembic, none |
| Have 1 Fieldstone Hone | `have hone_field` 1 | hones, none |
| Bake 2 Sharing Pasties | `cook gift_pasty` 2 | hearth, station |
| Give the wardens a Pitch-and-Cord Wrap, with the tonics and the hone, for the bag | `give kit_mend_0` 1 to `gate_wardens`, holding 3 `pot_heal_1`, 1 `hone_field`, take | contracts, station |
| Share the 2 pasties with {role}, who looks new at this | role step, `eats: true`: `any` [`give gift_pasty` 2 `role`, `give gift_pasty` 2 `cook`] | adventurers, none |

- *In the steps*: 2 a Fieldstone Block and a Pine Log, at the Mason's Yard (Stonewright 4); 3 two Minnows and 1 Hearthroot each; 4 the wrap's recipe again.
- *Role*: `standIn: 'cook'`, no `like`, `why` under 40 characters ("on the road since before first light"). As in `q_laid_table`, the holder eats on the spot,
  thanks the player and the deed is noted. With nobody online in band, Ressa's counter takes them.
- *Reward*: 260 g, Combat 1,200, Cooking 420, chest (slot any), title "Old Boots", keepsake `ks_bag_strap`, recipe `quest_wardens_wrap`.
- *Ending*, uncanny: the bag is full, buckled and by the gate. In the morning it has moved to the other side of it. *After*: Tib's `_done` line says the bag has gone out
  once since, and come back.

## 4. The late thread: the far hand
Planned later by another agent (release C); this section is what it builds from. Follows `q_light_past_the_wall`: the player's lamp on the lookout was
answered. It never says who answers, and touches none of the town's open questions (Candle Row, the 23rd cup, the green lamp, the walled gate). Every
required good can be made on the realm's own land: no frost goods, glowfin or rift goods anywhere below.

**A code one learns to read.** The lights speak in signs, and the thread teaches them one quest at a time. The player's Questbook keeps each (the journal
of the quest that taught it), and L5 asks to read three at once with nobody's help:
| Sign | Means | Taught by |
|---|---|---|
| Long | the strongest thing that mends: a Mending Philter | L1, Tib's card |
| Short | the hardest wood there is: an Ironbark Log | L1, Tib's card |
| Flicker | what one sees by: a Clearsight Philter | L2's ending: Dorcas writes it on Tib's card |
| Slow | star iron: a Starmetal Bar | L3's ending: Hilde scratches it on the same card |

**L1. The Far Hand** (Wilf and Tib). *Cares*: the light has started to blink, and Tib found the wardens' old card of signs. *Clue*: "Long is what mends: the strongest you have
bottles for. Short is what burns: the wood with bark as hard as plate. As many as it shows, so many it wants. Leave it on the rail."
| Step | Counts | Details |
|---|---|---|
| Watch the north from the Old Lookout, at Night | `use gw_lookout`, when Night | `said`: "Long. Long. Short. Then dark, and the same again." |
| Leave on the rail what it asked for, at Night | `use gw_lookout`, when Night, holding 2 `pot_heal_4`, 1 `log_iron`, take | `guess`; no `mark` hint of the goods |

- *Fair*: two longs and one short is said word for word; "strongest that mends" is the Mending Philter (the top healing draught), and "hard as plate" is what the
  Ironbark Log's own card says ("Bark as hard as plate."). The journal keeps the pattern. Miss `time`: "It only speaks at Night." Miss `some`: "Some of it is right. Count again." Miss `items`: the card's rule again.
  Nudge 1: longs are bottles, shorts are logs. Nudge 2: the full answer.
- *Reward*: 900 g, Alchemy 1,600, Logging 1,600. *Ending*, uncanny: at first light the rail is empty and has been wiped.

**L2. Enough for Three** (Dorcas). *Cares*: she reads "long, long" as a dose for two, and the wardens saw it change to three.
| Step | Counts |
|---|---|
| Have 12 Rimebell | `have herb_rimebell` 12 (picked, bought or owned: the quest opens to a cook who cannot pick it) |
| Have 3 Clearsight Philters: brewed, bought or already yours | `have pot_sage` 3 |
| Give Dorcas the 3 philters, with 2 Glazed Flasks | `give pot_sage` 3 to `apothecary`, holding 2 `ware_flask_glazed`, take |

- *Reward*: 1,500 g, Alchemy 2,400, Herbalism 1,800, recipe `quest_third_dose`. *Ending*, a person: she has watched too, from her own step, and says so by
  writing one more sign on Tib's card: the flicker, and what it asks for. The journal keeps it.

**L3. A Longer Wick** (Hilde). *Cares*: the far flame gutters: she can see it in the timing. Short wick, poor bracket. She cannot stand poor work, near or far.
| Step | Counts |
|---|---|
| Have 5 Starmetal Bars | `have bar_star` 5 |
| Have 3 Ironbark Planks | `have plank_iron` 3 |
| Warm the bars at the Banked Forge, with all 5 on you | `use ar_forge` 1, holding 5 `bar_star` (not taken) |
| Give Hilde 4 of them, and the 3 planks | `give bar_star` 4 to `smith`, holding 3 `plank_iron`, take |

- *Clue*: "Not at my fire. At one that was never let go out." Fair: the Banked Forge's own text says it; the step names it all the same. A click counts even after the day's reading.
- *Reward*: 2,000 g, Smithing 2,800, Woodcraft 1,800, recipe `quest_far_pour`. *Ending*, a person: she takes Tib's card off its nail, scratches the slow sign on it
  with a rivet, writes "star iron" under it, and hangs it back level. The journal keeps it.

**L5. Three Lights** (Wilf and Tib). *Cares*: Tib has the lamp trimmed and will not climb. "It's you it knows." A riddle: nobody reads this one for you.
| Step | Counts | Details |
|---|---|---|
| Watch the north from the Old Lookout, at Night | `use gw_lookout`, when Night | `said`, a message in three signs: "Slow. Then flicker, flicker. Then short, short, short. Then dark, and the same again." |
| Set out on the rail what it asked for, and trim your lamp, at Night | `use gw_lookout`, when Night, holding 1 `bar_star`, 2 `pot_sage`, 3 `log_iron`, take | `guess: true` |

- *Fair*: each sign was taught in words by L1, L2 or L3, and stands in the journal. Miss `some`: "Some of it is right. Count again." Miss `items`: "Tib's card has all three
  signs on it now." Nudge 1: which card holds which sign. Nudge 2: the full answer.
- *Said at the end*: "Long. Long. Then a wait you could lose a season in. And past it, smaller, a third light, and it is not answering you. It is answering the second."
- *Reward*: 1,700 g, Combat 3,000, Alchemy 1,600, chest `{ owed: true }`, title "Third Light", keepsake `ks_card_of_signs`. *Ending*, uncanny: the third light. The journal may
  add the tracks in the ash past the last trees, coming this way, "that stopped. They did not turn."
- *After, seen*: from Dusk to Dawn the lookout's view shows a further, smaller light, and its view line changes (E5). The thread stops there, open.
- **For C's planner**: `guess` belongs to riddles, hence the kind. The fairness lint (`questtext.test.ts`, `factStep`) reads the first step with a time or goods, which is the
  watching here and in L1: it has to read the `guess` step when there is one. L5 has three goods, an hour and a place, one fact over the lint's four: the place is
  given away by step 1, so leave `where` out of step 2 (the `use` names it) and let the lint pass it by, rather than raise the four.

## 5. Engine: small pieces, no change to the save
- **E1 `Recipe.quest?: string`** (A), a recipe a finished quest teaches, like `patron?`. `playerKnowsRecipe` gets a `PlayerWorld`, which has no quest book: an optional
  third argument holds the finished quest ids, missing means not taught. `knowsRecipe(g, r)` (`src/game/contracts.ts`) asks it for the game's own player, and every
  caller with a `Game` uses that. The rows stand in `QUEST_RECIPES`, joined into `PLAYER_RECIPES` only, never into `RECIPES`: adventurers never meet one, so nothing
  that picks a recipe for them needs a guard. At its station a taught recipe is off the list until its quest is taken, a locked row with the quest's name while it runs, and
  open once done. Refused by the game itself: "Dorcas teaches this: Clean Enough to Drink." Reward line: "Teaches: Long-Poured Tonic (Alchemy 2)". `src/game/wiki.ts`
  is the wiki team's: they use `knowsRecipe`.
- **E2 The bowl counts when asked** (A): a bowl washed already today can be washed again while a quest asks for it. It counts and **gives nothing** ("Clean already.
  You go round it once more"). Without it, 1 can cost a player a day.
- **Seen after** (A): `FirstLand.after` (`src/data/firstlands.ts`), the plate's line once a quest is done; and the forge, the market and the vault each get a second
  card, a page of names (`src/data/towncards.ts`), so a station's window lists every card of its door, not the first alone.
- **E4 The second sack** (B): a check like `lampHung`, on `q_second_sack` past its 3rd step or done, read by `src/render/firstlands.ts` and its 3D counterpart. Per player, drawn only.
- **E3 `needs.oneOf?: [SkillId, number][]`** (C): any one of these. Two lines in `shortOf`: if none is met, it returns the one closest, so the "Not yet" line needs no UI work; `gates()` clears `oneOf` with `skill` and `skills` when it tests the rest.
  Why: a hard Alchemy 60 or Smithing 60 would shut the thread to a player who took another road (pillar 3).
- **E5 The third light** (C): the same check on `q_three_lights`; `LOOKOUT_VIEW` gains `third`, shown in place of `north`; one more small glow in `lookoutSprite` and in `renderer.ts:3972`.

No new step kind: `use`, `give`, `have`, `any`, `role` and `holding` cover the set.

**Taught recipes.** All make existing goods with fewer inputs (3 for 2, as the patrons' rows do), so no new item or art. Skill experience is a little above the two plain crafts replaced, per patron precedent.
| id | Name (idea) | Taught by | Station, skill | In | Out | xp, seconds |
|---|---|---|---|---|---|---|
| `quest_long_pour` | Long-Poured Tonic | 1 | alembic, Alchemy 2 | 3 `herb_dawnpetal` | 2 `pot_heal_1` | 34, 3.0 |
| `quest_two_heat` | Two-Heat Copper | 2 | forge, Smithing 2 | 3 `ore_copper` | 2 `bar_copper` | 30, 3.0 |
| `quest_stretched_pot` | A Pot That Stretches | 4 | hearth, Cooking 6 | 4 `crop_hearthroot`, 1 `fish_minnow` | 3 `food_rootstew` | 46, 2.7 |
| `quest_wardens_wrap` | Wardens' Wrap | 11 | workbench, Woodcraft 9 | 3 `resin_pine`, 1 `hide`, 1 `plank_pine` | 2 `kit_mend_0` | 92, 3.3 |
| `quest_third_dose` | The Third Dose | L2 | alembic, Alchemy 60 | 3 `herb_rimebell` | 2 `pot_heal_4` | 390 |
| `quest_far_pour` | Far Pour | L3 | forge, Smithing 60 | 3 `ore_star` | 2 `bar_star` | 340 |
Each is usable the day it is earned: the level is one the quest itself asks for or pays (2 pays 216 Smithing in all, which brings a smith who has done nothing else to level
2). Craft time is that of the two plain crafts together, less 25%. The last two are the first recipes above skill 53.

**Keepsakes** (`src/data/homestead.ts`, +1% experience each when mounted, as the others): `ks_second_spoon` Second Spoon (4), `ks_blank_label` Blank Shelf Label (6),
`ks_bag_strap` Tib's Spare Strap (11), `ks_card_of_signs` Card of Signs (L5). Four more points in total, spread from hour two to Combat 63.

## 6. Solo, the realm and `REALM_WORDS`
- **Realm only** (1, 4, 5, 8, 10): `sites` with the first land named, so solo never offers them; 5, 8 and 10 have givers without a station as well. `zones: [0, 1]`.
  Text says gates and directions of the realm; no `REALM_WORDS` row needed.
- **Both** (2, 3, 6, 9, 11, L1, L2, L3, L5): givers have a station, hand-overs are `give`, never `talk` or `choices` (those need a resident body, which solo lacks). First gloss line says who the giver is.
- `REALM_WORDS` rows (same goals, sites and rewards): 2 (step 1: the Knocking Stone out of Bridge Gate tells where the fullest vein is), 9 (Snagroots stand south, beyond Levels
  Gate; solo says the Greenwood), L2 (Rimebell grows in the Kilnback Ridges; solo: the Whitewold), L3 (star ore and ironbark: the Ridges; solo: the Whitewold; the forge is out of Scorchwell).
- `REALM_CLOSED_QUESTS` does not change. `CLOSED_TALK` words stay out of every line.
- On the realm "Combat 60+" means a land that tops at 52: that is why no late step names a beast, and why the gates are skills.
- `WEB_THREADS` gains, with A: `['q_clean_enough', 'q_nobodys_supper']`, `['q_listen_first', 'q_priced_to_go', 'q_one_too_many']`, `['q_cold_morning', 'q_shoulder_high']`; with B:
  `['q_three_clean', 'q_second_sack']`, `['q_what_weir_keeps', 'q_mended_twice']`, `['q_slow_to_let_go', 'q_next_boots']`; with C: `['q_light_past_the_wall', 'q_far_hand', 'q_enough_for_three']`,
  `['q_far_hand', 'q_longer_wick', 'q_three_lights']`.

## 7. Adventurers
- **Take part**: they buy the player's planks (3), one eats the pasties and says thanks (11). Their own trade in Copper, hides, silk, Star Ore and Philters is what lets a player buy instead of make.
- **Talk**, only from real events: each quest gets a `chatlately.ts` `QUEST` entry (fired by a player's real finish): 2 one-liners with `{p}` and two two-part exchanges, as every quest has. Example of the idea: "{p} hung a second sack at the ring. Now I can be hit
  from both sides." Generic hints in `questchat.ts`: 2 for each of 1 and L1, never the answer.
- **Do not learn** the taught recipes. It keeps their economy and the simhash where they are, and the recipe stays the player's.

## 8. Economy
| # | Gold | Burnt (base value) | Share |
|---|---|---|---|
| 1 | 30 | 16 | 53% |
| 2 | 60 | 64 | 107% |
| 3 | 70 | 36, plus market tax | 51% |
| 4 | 80 | 44 | 55% |
| 5 | 70 | 32 | 46% |
| 6 | 75 | 30 + about 10 | 53% |
| 8 | 160 | 64 + 42 | 66% |
| 9 | 190 | 38 + 60 | 52% |
| 10 | 130 | 32 + 30 | 48% |
| 11 | 260 | 38 + 48 + 18 + 40 | 55% |
| **Early** | **1,125** | **642** | 57% |
| L1 | 900 | 380 + 58 | 49% |
| L2 | 1,500 | 780 + 44 | 55% |
| L3 | 2,000 | 720 + 450 | 58% |
| L5 | 1,700 | 180 + 520 + 174 | 51% |
| **Late** | **6,100** | **3,306** | 54% |

- **Reasoning**: gold follows the shipped rows (25 to 170 early, 1,500 for the thread before). Every quest burns at least 45% of what it pays. Early experience is
  a third to three quarters of a level at the band's low end (a level costs 497 at 3, 1,097 at 5, 2,368 at 8, 3,450 at 10). Late, 2 to 4% of a level (81,700 at 60) for each skill, above what the deed itself pays.
- **Faucet**: once per player, 1,125 g over the first hours and 6,100 g late, ledger `in.quest`. **Sinks**: the goods above; stew greens go to `matOut.pot`.
- **Ledger and diag**: diag does not move (no agent behaviour changes, simhash equal). In play data, `in.quest` rises by at most 1,125 g for a new player.
- **Taught recipes** save a third of the raw goods for one player. Watch bar and philter prices on the realm; if a taught good falls over 20% in a week, cut its output, never take the recipe away.

## 9. Releases and tickets
Each release ships alone, in this order. **A**: quests 1 to 6, E1, E2, what is seen after. **B**: quests 8 to 11, E4 (needs A: E1, and quest 11 needs 2 and 3). **C**: L1, L2, L3, L5, E3, E5,
planned by another agent from sections 4 to 8 (needs A). The tickets of A and B stand in `## Build plan` at the end. World-builder: nothing to place.

## 10. Acceptance and tests
1. `questtext`, `questlines`, `questpeople`, `questrewards`, `questweb`, `questlands`, `questholds`, `questtalk`, `questroles`, `questeats` green with the new rows; no limit raised.
2. `questvale.test.ts`: each of 1 to 6 played to its claim (`questvale2.test.ts`: 8 to 11), headless; the Both ones in solo and on the realm; the Realm ones never offered in solo.
3. The bowl, washed already today, still counts for 1, and gives its goods once a day only.
4. A taught recipe is refused before the claim with a line naming the quest, works after it, and works after a save and a reload; an old save with none of it loads. No adventurer ever crafts one.
5. 6 completes with each of the five trophies. 5 completes on an empty wallow. 4: a seed not put back the same day can be done the next.
6. `questfar.test.ts`: L1 refuses 1 philter, 2 logs in place of 1 missing philter, and Day, each with its own miss line; accepts the answer at Night. L2 and L3 open with any one of their skills at 60 and stay "Not yet" with the closest one named. L5 is refused with any one sign misread.
7. The second sack and the third light show for the player who earned them and for nobody else, in 2D and 3D.
8. simhash and diag unchanged against main.

**Watch after release**: how many offers stand at Combat 5 (aim: three); share of new players who take 1 to 3 in the first hour; the longest-held step (expected: the trophy in 6, the snare in 3, the seed in 4); L1 solved with 0, 1 or 2 nudges (aim: half
without the second); how many ever reach a skill of 60; the realm price of Mending Philters after L1 and L2.
**Out of scope**: other towns, new places, items, beasts or step kinds; adventurers learning taught recipes; any answer to the town's open questions; a sequel to L5.

## Build plan
Releases A and B, then C. Every decision is taken here; a ticket that finds one missing stops and says so. Swarm agents share the worktree, touch only the files
of their ticket and do not commit: the lead commits a wave once it is checked.

### What stands already (the skeleton)
| Piece | Where |
|---|---|
| Rows 1 to 6, joined last in `QUESTS`, playable, with draft words | `src/data/questvale.ts` |
| Rows 8 to 11, whole, with draft words, **not joined** (the text lint reads them already) | `src/data/questvale2.ts` |
| E1: `Recipe.quest`, `QUEST_RECIPES` (3 rows), `taughtName` | `src/data/recipes.ts` |
| E1: `Reward.teaches`, `taughtLine(quest)`, `REALM_WORDS` of 2 and 9 | `src/data/quests.ts` |
| E1: `playerKnowsRecipe(s, r, done?)`, `knowsRecipe(g, r)`; an adventurer never knows one | `src/game/contracts.ts` |
| E1: the refusal in `craftStart`; the row, its tag and tooltip; the links; the townsfolk's answers; the reward line | `src/game/game.ts`, `src/ui/panels/crafting.ts`, `src/ui/kit/links.ts`, `src/game/townanswers/*`, `src/ui/questbook.ts` |
| E2 and the plates' other line: `FirstLand.after`, `afterQuest`, `plateLine` | `src/data/firstlands.ts`, `src/game/firstlands/{common,daily,rub}.ts` |
| Three pages of names, and a button for each card of a door | `src/data/towncards.ts`, `src/ui/towncard.ts` |
| Hand-over button that names the trophy, on the card of the resident | `src/game/townanswers/quests.ts` |
| Keepsakes of 4 and 6, threads of A | `src/data/homestead.ts`, `src/data/questweb.ts` |
| Draft lines of A for the residents and Hessa, the talk of the town, the hints of 1 | `src/data/{townlines,waysidelines,chatlately,questchat}.ts` |
| Two players on the realm, for tests | `tests/landkit.ts` (taken out of `tests/questlands.test.ts`, which uses it) |
| **The worked example**: quest 1 played whole, with E1, E2 and its plate | `tests/questvale.test.ts` |
| Named `it.todo` for the rest | `tests/questvale.test.ts`, `questvale-solo.test.ts`, `questteach.test.ts`, `questvale2.test.ts` |

Interfaces, final:
```ts
interface Recipe { quest?: string }                 // taught by finishing this quest; only in QUEST_RECIPES
interface Reward { teaches?: string }               // a QUEST_RECIPES id whose `quest` is this quest
taughtName(id): string                              // "Long-Poured Tonic (Alchemy 2)"
taughtLine(quest): string                           // "Dorcas teaches this: Clean Enough to Drink."
knowsRecipe(g: Game, r: Recipe): boolean            // what every caller with a Game asks
interface FirstLand { after?: { quest: string; line: string; read?: string } }
secondSack(g: Game): boolean                        // release B, src/game/places.ts
```
Nothing new is saved: a taught recipe, a plate's line and the second sack are all read from the finished quests (`PlayerState.quests.d`).

### Release A, wave 1 (all at once: no file in common)
**A1 · narrative-designer · every word of A and B.** Files: the texts of `src/data/questvale.ts` and `questvale2.ts`; the six groups marked "Round the walls" and the six `_done` rows of the same quests in
`src/data/townlines.ts` and `waysidelines.ts`; the six rows in `src/data/chatlately.ts`; `q_clean_enough` in `src/data/questchat.ts`; `title`, `act` and `head` of
`anvil_blocks`, `stall_snare`, `oddment_shelf` in `src/data/towncards.ts`; the three `after` in `src/data/firstlands.ts`; the two rows of `REALM_WORDS` in `src/data/quests.ts`;
the names of `QUEST_RECIPES`; the two keepsake names. The rows of B for the residents and the talk go to a new file `docs/design/quests5-words.md`, as code ready to paste
(a resident's line for a quest not yet in the game fails `fl-lines`): B1 pastes them and deletes the file. Ids, numbers, goals, `sys`, `mark`, order and counts do not change.
The slots, their facts and limits: "The words" below. Done when `questtext`, `townlines`, `fl-lines`, `chatlately`, `questweb`, `towncards` are green with no limit raised.

**A2 · builder · 2, 3 and 6 on the realm.** File: new `tests/questvale-counters.test.ts` (head and `vi.mock` as `questvale.test.ts`; take its two `it.todo` of 2 and 3 and the one of 6
along: the lead deletes them there). In the manner of the worked example, two players:
- *2*: `give('ore_copper', 8)` before `begin`: Wick is at step 1 on the next tick, Bryn, with 7, is not until the 8th. `give` 8 `st_fieldstone`, `craft('blk_field', 4)`; `craft('bar_copper', 4)`.
  Put the blocks away: the hand-over is refused with the `miss.items` toast, and bars and blocks are as they were. With the blocks: 2 bars and 4 blocks go. `claims`. Then
  `craft('bar_copper', 1, 'quest_two_heat')` with 3 ore at Smithing 2 gives 2 bars; at Smithing 1 it is refused with "Requires Smithing 2".
- *3*: Wick sells 2 planks into an adventurer's standing order and 2 by a listing that Bryn buys; 2 sold to General Goods in between count for nothing. Any one good bought on the book
  counts, bought from the other player too. Wick makes the snare from 3 `kite_pinion`, Bryn is given one. The snare goes. The chest holds a piece for `hands`.
- *6*: a table of the five trophies: with each alone in the bags, step 1 is done on the next tick and the Questbook's hand-over at step 3 takes that one. With `pt_boartusk` and `pt_slimepip`
  both there, the button's text names one, and it is the one that goes. 3 planks go at step 2. The keepsake is earned.
- *Names*: after each claim, `thanks` of the card holds the player's name (as `tests/towncards.test.ts` reads it), and `doorHtml` of forge, market and vault has one button more than before.

**A3 · builder · 4 and 5 on the realm.** File: new `tests/questvale-road.test.ts` (same head; it takes the two `it.todo` of 4 and 5).
- *4*: pull at the Rows with 1 `seed_hearthroot`; Wick puts the seed back at once. Bryn has none, `hour('Day', 1)`: the seed counts for nothing until he has pulled again, then it does. Stews:
  3 `crop_hearthroot` and 1 `fish_minnow` make both. 5 `crop_hearthroot` and no stew: refused with the miss line, nothing taken. With it: both go, and the common pot holds 5 more. `claims`.
  Next day the plate's line is `after.line`. The keepsake is earned; `quest_stretched_pot` gives 3 stews.
- *5*: read the Rub (`visit('fl_rub')`): the toast is one of the two of today. `hunt('boar', 8, 'fl_rub')`. Wick wakes Rootgrubber and walks away: step 3 counts, no kill. For Bryn the wallow is empty
  (`gw_den` used today): it counts. 3 `hide` and 1 `log_pine` make the 2 leather; `press('cutter', id)`. `claims`. Then the Rub's plate is `after.line` and reading it says `after.read`.

**A4 · builder · solo.** File: `tests/questvale-solo.test.ts`: write its three `it.todo` as they are worded, with `hero`, `reload`, `standAt` of `questkit.ts` and the ops
`questAccept`, `questHandOver`, `questClaim`. After each claim: gold and experience are those of the row, and `knowsRecipe` is true for 2.

**A5 · builder · what the page shows.** Files: `tests/questteach.test.ts` (its `it.todo`, as worded, in the manner of `tests/uikit.test.ts` and `tests/questbook.test.ts`), and `src/ui/towncard.css`: `.tc-door` lays
its buttons in a row that wraps, `display: flex; flex-wrap: wrap; gap: 6px`. The level in the texts come from the row, never typed.

### Release A, wave 2
**A6 · shot-checker.** Realm and solo, 3D, classic 2D and phone: the card of 1 with its reward line; the Alembic's list with the taught row hidden, locked and open; the forge's window with two card
buttons; the plates of bowl, rows and rub before and after; the hand-over button of 6. No page error, no clipped text.
**A7 · qa-tester.** The branch, with weight on E1 (an old save, a refused op sent by hand to the server), the bowl (goods once a day only), and the market steps of 3.

### Release B, wave 1
**B1 · data-clerk · the rows in.** In this order:
1. `src/data/quests.ts`: import `VALE2_QUESTS`; after `...VALE_QUESTS,` add `...whenKiln(VALE2_QUESTS),` (9 and 11 need `kit_mend_0`, which exists with the Kiln).
2. `src/data/recipes.ts`, last in `QUEST_RECIPES`: `{ id: 'quest_wardens_wrap', station: 'workbench', skill: 'woodcraft', level: 9, xp: 92, time: 3.3, inputs: [{ id: 'resin_pine', qty: 3 }, { id: 'hide', qty: 1 },
   { id: 'plank_pine', qty: 1 }], outMat: { id: 'kit_mend_0', qty: 2 }, name: "Wardens' Wrap", quest: 'q_next_boots' }`, the row wrapped in `...whenKiln([...])`.
3. `src/data/homestead.ts`, last in `KEEPSAKES`: `{ id: 'ks_bag_strap', name: "Tib's Spare Strap", icon: '🎗️', quest: 'q_next_boots', how: 'Finish the quest "The Next Pair of Boots".' }`.
4. `src/data/questweb.ts`, last in `WEB_THREADS`: `['q_three_clean', 'q_second_sack']`, `['q_what_weir_keeps', 'q_mended_twice']`, `['q_slow_to_let_go', 'q_next_boots']`.
5. The rows of `docs/design/quests5-words.md` into `townlines.ts`, `waysidelines.ts`, `chatlately.ts`; delete the file
   (a `_done` line after the seat's last rung 2 `_done`, the other two in the "Round the walls" group).
6. Lists in tests: the four ids after `q_one_too_many` in `questtext`; `['q_slow_to_let_go', 'gate_wardens'], ['q_next_boots', 'gate_wardens']` in `townlines`; 14 → 18 in `chatlately`; `VALE2_QUESTS` beside
   `VALE_QUESTS` in `questlines` and in `server-s35b-open`; `TOWN_BOOK` in `quests.test.ts` moves by what the ids of 8 and 10 and the title of 8 take (measure it, say it in the comment); where a quest pays in no chest,
   `questch1` lists it; the offers of `questbook`, `qa_q11a` and `realmfar` gain an id only where the quest is truly on offer there; the first test of `questvale2.test.ts` now expects the four in `QUESTS`. Any other list that names all quests, keepsakes or recipes: add the new ids in order, change no other value.

**B2 · builder · E4, the second sack.** Files: `src/game/places.ts`, `src/render/firstlands.ts`, `tests/fl-looks.test.ts`.
- `places.ts`, under `lampHung`: `export function secondSack(g: Game): boolean`: `q_second_sack` is in `d`, or runs with `s >= 3` (claimed or not). No quest book: false.
- `firstlands.ts`: `sackRows(k: number, two = false)`. With `two`, before the first sack is drawn (so it hangs behind) and after the arm: a cord `p(28, 5, 1, 8, 'C')` and the stamp at (24, 13)
  `['..rrrr..', '.vVVVVv.', 'vVVVVVVv', 'vVkVVkVv', 'vVVVVVVv', 'vVVVVVVv', 'vVVkkVVv', 'vVkVVkVv', '.vVVVVv.', '..vvvv..']`: hide, not flour, smaller, and it scowls too. It does not swing.
- `LAND_LOOKS.sack` gains `'-2b'`, `'-1b'`, `'0b'`, `'1b'` (`sackRows(k, true)`); `lookOf`, case `'sack'`: the same key with `b` when `secondSack(g)`. The canvas stays 40 x 38, so the plate, the ring and the
  3D model (built from the same picture) need nothing. `drawSprite` serves both views: no change in `renderer.ts`.
- Tests: `secondSack` false without a book, at step 2, true at step 3, once claimable and once done; `landSprite` gives a `b` picture then and the plain one otherwise. The fake `g` of
  `fl-looks.test.ts` gets `p: {}`. The drill, `sackSwing` and `SACK` do not change.

**B3 · builder · 8 and 10 on the realm.** File: new `tests/questvale2-road.test.ts` (takes the two `it.todo`). Fit `q_three_clean` and `q_what_weir_keeps` as done (`fit` does it from `needs`).
- *8*: `hunt('wolf', 6, ...)` round the place nearest the wolves' lairs (Bridge Gate and north); 9 `hide` and 3 `log_pine` make 6 leather; 4 leather with 5 `hide` are refused with the miss line, with 6 both go;
  the drill as `questlands.test.ts` does it for `q_three_clean` (`swings(6)`, a hit costs the count); `press('sparrer', id)`. Title "Swings Back".
- *10*: `hunt('mossweaver', 4, ...)`; 6 `weaver_silk`; the salve takes 2 and 1 `herb_dawnpetal`, 4 are left, so no more silk is ever needed; without the salve refused; 6 minnows by `gather`.

**B4 · builder · 9 and 11, both worlds.** Files: new `tests/questvale2-wardens.test.ts` (realm) and `tests/questvale2-solo.test.ts` (it takes the solo `it.todo`).
- *9*: the realm's step 1 reads "south beyond Levels Gate", solo's "in the Greenwood". `craft('kit_mend_0', 1)` uses the plank sawn for it, then `craft('plank_pine', 6)`. With one of the six put away the hand-over is refused with the
  miss line and nothing is taken; with 6 the wrap and the 6 go.
- *11*: 3 tonics and a hone in the bags at the start count at once. Wrap with 3 tonics and no hone: the `miss.some` line; with neither: `miss.items`; nothing taken. An adventurer in band online holds the role, eats and
  thanks (as `q_laid_table` in `tests/questroles.test.ts`); nobody online: the `alone` text, and the cook takes both. `quest_wardens_wrap` refused before, works after, and after a reload.

### Release B, wave 2
**B5 · shot-checker**: the ring with two sacks in 3D, 2D and phone, at rest and struck; the cards of 8 to 11. **B6 · qa-tester**: the branch, with weight on the role step alone and in company, and the save of a player who is
between steps 3 and 5 of 8.

### The words (ticket A1)
Voices: `docs/design/town/voice.md`. Dorcas doses, dry, counts. Hilde hears. Sabeth prices. Ressa feeds and says little. Hessa is kind and looks at the trees. Linus counts and doubts. Dunstan is humble about flour. Marten does not finish a
sentence. Wilf states, Tib corrects. Everything about a quest that a player needs is in section 3 and in the text of the current step; those facts stay in the step, however it is worded.
| Slot, for each of the ten quests | Limit |
|---|---|
| `title` | 32 characters |
| `clue` | 280, the giver speaking, in quotes |
| `gloss`, each line | 100, "Term: what it is." with a capital and a full stop; the chest, a keepsake and "trophy" keep theirs; solo's quests (2, 3, 6, 9, 11) open with who the giver is |
| `steps[].text` | 100. A step with a level range keeps it in this form: (Lv 7-9). A `give` step names the taker (Dorcas, Hilde, Sabeth, Ressa, Hessa, Linus, Dunstan, "the wardens", Marten) |
| `miss.items`, `miss.some` | 130. It names what is missing; where there is more than one good, `some` too (11 only) |
| 11's `role`: `why`, `alone` | 40 and 100; the step's text keeps `{newcomer}`, `alone` says "the cook" |
| `journal` | over 40, up to 220: the ending of section 3. Uncanny in 3, 5, 11 alone |
| `reward.title` | 32 ("Swings Back", "Old Boots") |

| Slot, elsewhere | Limit and facts |
|---|---|
| `REALM_WORDS` of 2, step 1 | 100. Have 8 Copper Ore; the Knocking Stone, out of Bridge Gate, raps back where the fullest vein is |
| `REALM_WORDS` of 9, step 1 | 100. 5 Snagroots, Lv 8-12, south beyond Levels Gate; step out when one lifts its roots |
| Resident's lines, each quest: `_ask`, `_end`, `_done` at the giver | 95 characters, three sentences. `_ask` before it is taken, `_end` just claimed: one line, no `/` or `*`. `_done`: two lines split by ` / `, at most one ending in `*`. The wardens: `W: ... T: ...`, 48 a head. {player} counts as 16. A bank runs by rung: `_done` (rung 2) stands after the seat's other `_done` lines, never above a rung 1 line. No two lines of a waysider begin with the same word, no two of anybody with the same two |
| Facts of the `_done` lines | 1 she drinks from the bowl; 2 the player's stones; 3 the snare is not for sale; 4 a seed back for every pull; 5 Hessa leans on the rub and fits it; 6 twelve and twelve; 8 two can be hit at once; 9 the cart; 10 his sentence; 11 the bag has gone out once since, and come back |
| Talk of the town, `chatlately.ts` `QUEST`, each quest | 2 lines with `{p}`, and two exchanges `A ...|B ...`; 190 filled; says that it was done and by whom, never how. Never: lookout, glazed, flask, whitewold, silver, straw, sootshell, beehive, stump, oak, philter, starmetal, dusk, "night,", crucible, salve, hook |
| Hints of 1, `questchat.ts`: `accept` 2, `claim` 2 | 120, lower case, slot `{p}` only |
| Pages of names: `title`, `act`, `head` for 2, 3, 6 | as their neighbours; `head` in capitals, over the players' names. 2: the blocks under the anvil; 3: a snare that is not for sale; 6: the shelf's twelfth |
| Plates: `after.line` at the bowl, the rub, the rows | 60; it ends with what a click does, as `hint` does. Seen only while there is something to do there |
| `after.read` at the rub | 130: bark to a boar's height, a bare patch well above it, and nothing in the wallow that tall |
| Recipe names | 24: Long-Poured Tonic, Two-Heat Copper, Stretched Pot, Wardens' Wrap |
| Keepsake names | 24: Second Spoon, Blank Shelf Label, Tib's Spare Strap |

Hessa and Marten stand outside the walls and their lines have more limits (`tests/fl-lines.test.ts`): no "!"; none of level, quest, click, tap, server,
xp, soon, later; no year, month, week, day count, hours, minutes, season or yesterday; no rain, mist, frost, snow, ice.

No em or en dash, no symbol, no emoji, no double space in any of them; plain English that a beginner reads once.

### Acceptance
Section 10, points 1 to 5, 7 (the sack) and 8, and: `npm run typecheck` and `npm run build` green; `scripts/simhash.ts` full and `--core` equal to main; no `it.todo` left in the files of a release when it ships.

### Release C: what stands already (the skeleton)
| Piece | Where |
|---|---|
| The four rows whole, words drafted, not yet in `QUESTS` | `src/data/questfar.ts` (`FAR_QUESTS`) |
| E3 whole: `needs.oneOf`, the closest one named while none is met, cleared by `gates()` | `src/data/quests.ts`, `src/game/quests.ts` (`shortOf`) |
| `fit` gives the first skill of `oneOf`; the item audit knows the table | `tests/landkit.ts`, `scripts/lib/itemgraph.ts` |
| The lint reads the four rows | `tests/questtext.test.ts` |
| Worked example: the gate of L2 and L3, and L1 played whole; the rest is `it.todo` | `tests/questfar-solo.test.ts` |

**`guess` against the chain check**: only riddles guess (L1 and L5 are riddles, L2 and L3 chains without it), so both checks stand as they are; the lint takes the `guess` step for the one that carries the
facts, and lets a `use` go without `where` only when the step's own words name the place. The place is then given, not guessed: four facts stay the ceiling, and `miss.place` answers a player who tries elsewhere.

**Threads against `questweb.test.ts`**: a new thread begins at the quest it branches from, which already stands in another. The test sorts a thread by its last quest, not its first, and asks that no quest *follows* in two threads.

Interfaces, final:
```ts
needs?: { ...; oneOf?: [SkillId, number][] }            // data/quests.ts: any one of these levels will do
export function thirdLight(g: Game): boolean;            // game/places.ts: q_three_lights in `d`, or run with s >= its steps
LOOKOUT_VIEW.third: string;                              // data/places.ts: said in place of `north`
lookoutSprite(lamp: 0 | 1 | 2 | 3)                       // render/places.ts: 3 = lit, and the third light's bead
export const lookoutBead: () => HTMLCanvasElement;       // render/places.ts: the bead alone, for 3D
```

### Release C, wave 1 (all at once: no file in common)
**C1 · data-clerk · the rows in.** In this order:
1. `src/data/quests.ts`: import `FAR_QUESTS`; after `...whenKiln(VALE2_QUESTS),` add `...whenKiln(FAR_QUESTS),` (Glazed Flasks come from the Kiln). Last in `REALM_WORDS`, under the comment
   `// (no Whitewold there yet: Rimebell and star ore lie in the Kilnback Ridges, and the Banked Forge out of Scorchwell)`:
   `q_enough_for_three: { steps: { 0: 'Have 12 Rimebell, from the coldest ground of the Kilnback Ridges: pick it (Herbalism 45) or buy it.' } },` and `q_longer_wick: { steps: {
   0: 'Have 5 Starmetal Bars. The ore is in the Kilnback Ridges, or on the Trading Post.', 2: 'Warm the 5 Starmetal Bars at the Banked Forge, out of Scorchwell Redoubt. You keep them.' } },`.
   Then delete the line of `tests/questfar-solo.test.ts` that says so, with its comment and import (C4 leaves the head of that file alone), and the "Not in QUESTS yet" sentence at the head of `questfar.ts`.
2. `src/data/recipes.ts`, last in `QUEST_RECIPES`, in one `...whenKiln([...])`:
   `{ id: 'quest_third_dose', station: 'alembic', skill: 'alchemy', level: 60, xp: 390, time: 3.0, inputs: [{ id: 'herb_rimebell', qty: 3 }], outMat: { id: 'pot_heal_4', qty: 2 }, name: 'The Third Dose', quest: 'q_enough_for_three' }`,
   `{ id: 'quest_far_pour', station: 'forge', skill: 'smithing', level: 60, xp: 340, time: 3.0, inputs: [{ id: 'ore_star', qty: 3 }], outMat: { id: 'bar_star', qty: 2 }, name: 'Far Pour', quest: 'q_longer_wick' }`.
3. `src/data/homestead.ts`, last in `KEEPSAKES`: `{ id: 'ks_card_of_signs', name: 'Card of Signs', icon: '🗂️', quest: 'q_three_lights', how: 'Finish the quest "Three Lights".' }`.
4. `src/data/questweb.ts`, last in `WEB_THREADS`: `['q_light_past_the_wall', 'q_far_hand', 'q_enough_for_three']`, `['q_far_hand', 'q_longer_wick', 'q_three_lights']`. In `tests/questweb.test.ts`, first test of "the rows":
   both filters ask `web.has(ids.at(-1)!)`, and the uniqueness line becomes `const after = WEB_THREADS.flatMap((ids) => ids.slice(1)); expect(new Set(after).size).toBe(after.length);`, with the reason in its comment. Nothing else there moves.
5. The words of "Release C: the words" below into `townlines.ts` (each `_done` after the seat's last rung 2 `_done`), `chatlately.ts`, `questchat.ts`.
6. Lists in tests: the four ids after `q_next_boots` in `questtext`; `['q_far_hand', 'gate_wardens'], ['q_enough_for_three', 'apothecary'], ['q_longer_wick', 'smith'], ['q_three_lights', 'gate_wardens']` in `townlines`;
   18 → 22 in `chatlately`; `FAR_QUESTS` beside `VALE2_QUESTS` in `questlines` and `server-s35b-open`; `q_far_hand`, `q_enough_for_three`, `q_longer_wick` in the list of `questch1` that pays no chest. In the solo book test of `quests.test.ts`:
   combat 63, alchemy 60, smithing 60. Its 2,048 bytes do not move: over it, stop and say by how much. `TOWN_BOOK` (839) counts only givers without a station, so it should not move: measure it and say so. Any other list that names all quests,
   keepsakes or recipes: add the new ids in order, change no other value.

Done when these are green: `questtext questwrong questlines questrewards questweb qa_questweb chatlately townlines questteach questvale questvale2 quests questch1 questbook qa_q11a realmfar server-s35b-open weigh itembook itemrules` and `npm run typecheck`.

**C2 · builder · E5, the third light.** Files: `src/data/places.ts`, `src/game/places.ts`, `src/render/places.ts`, `src/render/renderer.ts`, new `tests/thirdlight.test.ts`.
- `data/places.ts`, after `north`: `third: 'Far north, a small light answers yours. Past it a smaller one answers that, and never looks your way.',`.
- `game/places.ts`, under `secondSack`, in its shape: `thirdLight(g)` with `q_three_lights`, in `d` or run with `s >= QUEST[id]?.steps.length`. In the lookout's view: `out.push(thirdLight(g) ? LOOKOUT_VIEW.third : LOOKOUT_VIEW.north)`.
- `render/places.ts`: `export const LOOKOUT_BEAD = ['s', 'g'];` and `lookoutBead = () => fromMatrix('place:lookoutbead', LOOKOUT_BEAD, LAMP_PAL[1])`. `lookoutLampRows(bead = false)`: with it, column 3 of rows 6 and 7 (inside the left post, under the
  eaves) is `s` and `g`. `lookoutSprite(lamp)`: key as now, `lookoutLampRows(lamp === 3)`, palette `LAMP_PAL[Math.min(lamp, 2) - 1]`. `placeSprite`: `lampHung(g) ? (lampLit(g) ? (thirdLight(g) ? 3 : 2) : 1) : 0`. By day there is no bead.
- `renderer.ts`: in `lookoutLight`, after the glow, when `thirdLight(this.g)`: a second glow and **no** second real light (`three.lamp`): `x + 0.5 - 0.375`, the same `by`, height `(LOOKOUT_LIFT.deck + 4.5) / 16`, radius
  `this.scale * (0.5 + 0.35 * this.night) * dim`, `dim = 0.9 + Math.sin(this.t * 1.7 + x) * 0.08` (slower than the lamp: it answers another), the lamp's colour, `k: 0.3 + 0.4 * this.night`. Where the 3D lamp is hung, when `thirdLight(this.g) && lampLit(this.g)`:
  `three.turned(lookoutBead(), cx - 6 * PX, by + D, (LOOKOUT_LIFT.deck + 4) * PX, 0, 1, 1, tint, LOOKOUT_FACE)`.
- Test, in the manner of the second sack's in `fl-looks.test.ts` (same stub of `document`, fake `g`): `thirdLight` false without a book, at step 1, true at step 2 and once done; the sprite at Night and at Day, with the lamp alone and with both; 3 has the size of 2 and other pixels.
  With a real solo `Game`: the view at Night says `north` before, `third` after, never both, and neither by Day.

**C3 · builder · the realm.** File: new `tests/questfar.test.ts` (head and `vi.mock` as `questvale2-wardens.test.ts`, `realm('hm-qfr-')`; two players each time; `begin`, `fit`, `claims` of `landkit.ts`). It is green once C1 is in. Quote no word of a row: read it from `QUEST`.
- *L1*: Wick answers by Night. Bryn's errors, each with its own line, nothing taken: at Day `miss.time`; 1 philter `miss.items`; 1 philter and 2 logs `miss.some`; all goods at another named place `miss.place`. One's answer moves nothing in the other's book.
- *L2*: step 1's text names the Kilnback Ridges. 12 `herb_rimebell` in the bags, picked or given. 3 `pot_sage`, one brewed, two given. `press('apothecary', id)` without the flasks: `miss.items`, nothing taken; with 2 `ware_flask_glazed`: all go.
  `quest_third_dose` is refused before the claim with the line that names the quest, makes 2 `pot_heal_4` from 3 `herb_rimebell` after it, and after `restart()`.
- *L3*: 5 `bar_star`, 3 `plank_iron`. Reading the embers first, then the forge again for the quest: it counts, and the 5 bars stay. With 4 bars: `miss.items`. `press('smith', id)`: 4 bars and 3 planks go, one bar stays. `quest_far_pour` as above, 3 `ore_star` to 2 `bar_star`.
- *L5*: the watch, then each sign misread in turn (2 bars and no philter; 1 philter; 2 logs): refused with `items` or `some`, nothing taken. Then 1 `bar_star`, 2 `pot_sage`, 3 `log_iron`. `claims`: owed chest, title, keepsake. `thirdLight` is true for Wick and false for Bryn.
- *Nobody else learns it*: no adventurer's recipe list holds either taught id (as `questvale.test.ts` checks it).

**C4 · builder · solo.** File: `tests/questfar-solo.test.ts`: its four `it.todo`, as worded, with its own `ready` and `claims`; `goTo` and `make` as in `questvale2-solo.test.ts`. Goods are put in the bags; the 12 Rimebell are put in the bags. The "Not yet" one: `gates(g)` with
Herbalism 40 and Cooking 55 names Cooking 60 alone; with Cooking 60 the quest is on offer and has no gate. If the forge's second click on a day already read does not count, stop and say so: that is a finding, not a test to bend.

### Release C, wave 2
**C5 · narrative-designer**: every word of C, in place (`questfar.ts`, and the slots listed below); ids, numbers, goals, `via` and counts do not change. **C6 · shot-checker**: the lookout at Night with the lamp alone and with both lights, and by Day, in 3D, 2D and phone;
the cards of the four; the Alembic's and the Forge's lists before and after. **C7 · qa-tester**: the branch, with weight on the `use` steps at the lookout (watch and answer are two acts), the goods taken once, and a save between the steps of each.

### Release C: the words
Limits as in the table of release A. Drafted, checked against the limits, open to the writer. In `questfar.ts`, for each of the four: `title`, `clue`, `gloss`, both `nudges` (L1, L5), each step's `text`, `miss`, `said`, `journal`; the title "Third Light". In C1: three
`REALM_WORDS`, two recipe names, the keepsake. In C2: `LOOKOUT_VIEW.third`. L2's journal must keep "Flicker: a Clearsight Philter" and L3's "Slow: a Starmetal Bar", L1's both of its signs: the second nudge of L5 aside, they are all a player has. Nobody but the player ever says they saw the third light.
```ts
// townlines.ts, gate_wardens
    q_far_hand_ask: r(1, '', "W: That light's blinking. T: It's not blinking. It's talking.", true),
    q_far_hand_end: r(1, '', "W: You left it on the rail? T: He's been up. The rail's been wiped."),
    q_three_lights_ask: r(1, '', "W: The card's full now. T: And the lamp's trimmed. I'm not climbing.", true),
    q_three_lights_end: r(1, '', "W: Three. I counted. T: He did. He's gone very quiet."),
    q_far_hand_done: r(2, '', "W: Somebody up there is tidy. T: He's wiped our rail twice since. In case. / W: I'd shake that hand. T: You'd salute it first."),
    q_three_lights_done: r(2, '', "W: Two for us to wave at. T: And one that isn't looking. We wave anyway. / W: Those tracks stopped. T: They didn't turn, though. We looked."),
// townlines.ts, apothecary
    q_enough_for_three_ask: r(1, '', "Count with me, {player}. Long, long. And now one more long. I don't like the third.", true),
    q_enough_for_three_end: r(1, '', "Packed for three, once a day, with food. I had to leave the name blank."),
    q_enough_for_three_done: r(2, '', "My step faces north, {player}. I chose it for the morning light. I say so, anyway. / No flasks back yet. Patients never return the flasks. I find that a comfort.*"),
// townlines.ts, smith
    q_longer_wick_ask: r(1, '', "Watch that far light with me, {player}. There. It stumbles. That's a poor bracket.", true),
    q_longer_wick_end: r(1, '', "Level. That card hung crooked for a week, and nobody else could hear it."),
    q_longer_wick_done: r(2, '', "It doesn't stumble now, that light. I sleep on the other side again. / Good bracket, that. I'll never see it up close, and I still know it's level.*"),
// chatlately.ts, QUEST
  q_far_hand: quest(["{p} left something out for whoever is up north. it was gone by morning", 'whoever is out there has manners. they tidied up after {p}'], ['A somebody took what {p} left out|B a fox?|A foxes do not wipe the rail', 'A did {p} see who came for it?|B nobody did|A that is worse, somehow']),
  q_enough_for_three: quest(['the apothecary made up three doses for somebody she has never met. {p} did the running', "{p} brought her the flowers and she counted out three. she would not say three of whom"], ['A who is ill up north?|B nobody knows. {p} helped pack for them|A and if they are not ill?|B then they have three spare', 'A {p} has been up in the cold, picking flowers|B how sweet|A for medicine|B still sweet']),
  q_longer_wick: quest(['{p} and the smith mended a lamp that is not even ours', 'the smith was cross with a light. an actual light. {p} sorted it out'], ['A the smith is humming again|B {p} brought her what she wanted|A what was it?|B something very far away, done properly', 'A can you fix a lamp from here?|B {p} and the smith did|A how?|B she glared at it, mostly']),
  q_three_lights: quest(['the wardens say it is three lights now. {p} says so too. I only ever count two', 'I asked {p} how many lights there are. {p} said three, and then went indoors'], ['A {p} says there is a third one|B a third what?|A I did not like to ask', 'A is three better than two?|B ask {p}|A I did. {p} said it depends who they are looking at']),
// questchat.ts, beside q_clean_enough
  q_far_hand: {
    accept: ['the wardens found some old card, and now {p} is learning to read it', '{p} is off to watch a light blink. somebody has to'],
    claim: ['gz {p}. somebody out there said thank you, more or less', '{p} left something for the light, and the light came and got it'],
  },
```

### Release C: acceptance
Section 10, points 1, 4, 6, 7 (the third light) and 8, and as above: `npm run typecheck` and `npm run build` green, `scripts/simhash.ts` full and `--core` equal to main, no `it.todo` left in `questfar-solo.test.ts`.
