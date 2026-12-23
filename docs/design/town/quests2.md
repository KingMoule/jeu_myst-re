# Quests of the starting town, second book: "Asked For" (spec, 2026-12-22, game-designer)

Builds on people.md §8-9 (B2: person givers, acts `talk` and `haul`, a stand-in a seat, Pell's weighing) and on the runner as it is. decisions.md wins. Wilf's voice is tagged W, Tib's T. Docs only: nothing here was run in the game. Checked by script on this branch: the item, place, monster, station, goal and recipe ids below exist; no clue, step, nudge or miss line holds a `CLOSED_TALK` word or passes the lengths of `tests/questtext.test.ts`. **[B2]** marks what waits for that slice, **[card]** what waits for ticket T1.

**Fantasy**: the people you have been buying from turn out to want something, and you are the one who can go and look. **Pillars** 1, 3, 5, 6. **Owner priority**: harder quests with clear clues, longer ones that tie the systems together, residents who matter. **Loops** fed: L1, L2, L4, L6, L7, L8, L9, L13, L15; seasons (L12) as a bonus only.

## 1. The eight at a glance
| Id | Title | Giver, and their own reason | Kind | Combat | Gold |
|---|---|---|---|---|---|
| `q_no_name` | No Name on It | **Kit**: a letter that came back twice, and Kit cannot read | riddle | 5-10 | 70 |
| `q_fair_day` | One Fair Day | **Sabeth**: wants to see one hide pass through honest hands from start to end | chain, 6 | 10-18 | 220 |
| `q_old_patient` | A Very Old Patient | **Dorcas**: a patient who cannot come to her, and would sting her | riddle | 12-20 | 130 |
| `q_left_over` | Nothing Left Over | **Linus**: seven small debts, most older than he is, and a ledger he wants closed | chain, 7 | 18-28 | 400 |
| `q_twenty_three` | Twenty-Three | **Ressa**: a cup nobody drinks from, and a guest never thanked | riddle | 22-30 | 240 |
| `q_truer_note` | A Truer Note | **Hilde**: the bell is cracked, she knows, and it may not miss a dusk | chain, 7 | 28-38 | 620 |
| `q_three_answers` | What the Stones Ask | **Pell**: he has the question at last, and bad knees | riddle | 34-44 | 460 |
| `q_tibs_list` | Tib's List | **Wilf and Tib**: she has a list of what lies out there; he will sign it when somebody has seen it | chain, 8 | 36-45 | 760 |

One giver, one quest. No level from 5 to 45 is without one of the eight, and never more than three are in band at once. All one-time.

**Rules kept.** No act of a closed system. **The Undercroft is closed on the realm** (`cuttings.ts` skips chunked worlds): the ticket lists it, it is left out here; the day it opens, Dorcas gets the ninth quest. **Guild deeds send no act**: left out rather than bought. In a chain, an hour only on the last step; the longest forced wait is one day cycle (36 minutes). A season is one branch of an `any`. Goods already owned count wherever a step says *have*, *give* or *hold*. A full mark or a full pot still takes the quest's goods (as in B2's gate quest).

## 2. The riddles
Each: one clue, 3 or 4 facts, every fact readable **again, at any time**. `take` everywhere; `mark: 'zone'` on the riddle step; `guess` where the runner allows it (a named place).

### R1 `q_no_name` (Kit; needs goal `cache`; sites `gw_cache`)
*Kit holds out a letter gone soft at the folds. "No name. Came back. Twice. Midge read it to me. 'Two of the flowers that shut when anybody shouts. Put them in what is left of a tree, where its middle was. Come when they open.' Go? I would."*

| Fact | Words | Where it can be checked |
|---|---|---|
| Dawnpetal x2 | "the flowers that shut when anybody shouts" | item card: "Opens at first light, closes at the first raised voice" |
| Hollow Stump | "what is left of a tree, where its middle was" | the name on its hover and on the map (goal `cache` guarantees it was found), 120 tiles NE |
| Dawn | "when they open" | the same item card, "first light"; the dial's Dawn |

- **Steps**: 1 `use gw_cache`, `when` Dawn, r 4, holds 2 `herb_dawnpetal`, `guess`. 2 `talk courier` [B2].
- **Nudges**: (1) "Pick the flower and read its card: it says when it opens, and what shuts it. The tree is a stump, and somebody once hid a sack in it." (2) "2 Dawnpetal, to the Hollow Stump, at Dawn."
- **Misses**: time "The flowers are shut tight. The letter says to come when they open." items "The hollow is empty and waiting. The letter asked for two flowers." place "This is not what is left of a tree. The letter means one with no middle."
- **Goes wrong**: arriving just after Dawn (31 minutes to wait: the miss names the hour, and the flowers keep); picking one flower only.
- **Reward**: 70g, 150 Herbalism xp, small chest (boots). Under the flowers lies a second letter: *For the one who carried this. Can you see the water from where you are?* Kit has you read it twice. **New question**: who by the sea writes to someone who cannot read.

### R2 `q_old_patient` (Dorcas; needs goals `gear`, `brew`; sites `gw_beetree`, `alembic`)
*Dorcas reads from her book of patients. "Very old. Split down the middle, still standing, and hums. Three dressings of what holds a cut closed better than any bandage. Once only. Go at the hour I take my own walk: the whole household is home by then. They sting."*

| Fact | Words | Where it can be checked |
|---|---|---|
| The Bee Tree | "Split down the middle, still standing, and hums" | its hover, "Wild bees hum in a split oak"; 122 tiles SW |
| Mossweaver Silk x3 | "holds a cut closed better than any bandage" | item card, the same words |
| Dusk | "the hour I take my own walk" | she leaves the Alembic for Tailboard Lane every Dusk, and says so on her card ("A short walk, once a day, at this hour") |

- **Steps**: 1 `use gw_beetree`, `when` Dusk, r 4, holds 3 `weaver_silk`, `guess`. 2 `talk apothecary` [B2].
- **Nudges**: (1) "The patient is a tree, and the household has wings. The dressing comes off a spinner in the same woods. Watch when Dorcas leaves her door." (2) "3 Mossweaver Silk, to the Bee Tree, at Dusk. It stands south-west of town, among the pines. 3 Pine Logs in your pack will keep the bees asleep."
- **Misses**: time "Half the household is out. Dorcas named her own hour for a reason." items "The split gapes. She ordered three dressings, and you have not brought them." place "Nothing here hums. Her patient does."
- **Goes wrong**: the tree never found (no goal leads to it: nudge 2 gives the way, true on the realm's map, 105 tiles west and 63 south of the well, pines around it); no pine smoke (stings for 12% of health, never a death: today's rule); the comb already taken today (the click still answers).
- **Reward**: 130g, 300 Alchemy xp, small chest (amulet). From then on her card says how the patient is.

### R3 `q_twenty_three` (Ressa; needs goals `c10`, `cook`; sites `hearth`) [card]
*Ressa, stacking bowls: "Twenty-three cups over my fire. Twenty-two are worn thin. Read the stone by the axle, then turn it over. Bring an empty cup, the kind for when a bell is hung, and something with a golden crust. When the rest are in bed. Who am I setting this place for?"*

| Fact | Words | Where it can be checked |
|---|---|---|
| Hammered Toast-Cup x1 | "an empty cup, the kind for when a bell is hung" | item card: "raised when a barrel is hooped or a bell is hung" (Smithing 12, or the Post) |
| Harvest Pie x1 | "something with a golden crust" | item card: "Root and barley under a golden crust" (Cooking 20, or the Post) |
| Night | "When the rest are in bed" | she alone of the shopfolk keeps her place at Night; the dial |
| the one who was here (`who`) | "Read the stone by the axle, then turn it over" | First Winter Stone, page two: AND ONE WHO WAS HERE [card] |

- **Step**: `talk innkeeper`, extra `one_who_was_here`, `when` Night, r 4, holds both [B2]. Four answers on her card: *The baby. / Old Marrow. / Whoever comes in late. / The one who was here.* A wrong one takes nothing: "No. Theirs is worn thin. Look at the stone again, boots, both sides."
- **Nudges**: (1) "Twenty-two names on the front of the stone. The back has one line more. The cup is a thing, not a drink: smiths beat it out of copper. The crust is a pie's." (2) "A Hammered Toast-Cup and a Harvest Pie, to Mother Ressa at Night. The answer is on the back of the First Winter Stone."
- **Misses**: time "There are still people on the benches. Ask me when they're in bed." items "And what do I set the place with? An empty cup and a crust, I said." some "That's half a place set. One thing more."
- **Goes wrong**: guessing the answer without the stone (allowed, and watched, §7); coming at Dusk, when the Hearth is at its fullest.
- **Reward**: 240g, 500 Cooking xp, reward chest (ring), title "Set a Place", keepsake `ks_spare_hook` "A Twenty-Fourth Hook".
- **Mystery 3 stays open**: she says "That's all any of us know." Journal: *By morning the new cup had been used, washed and hung up. Ressa says it was not her.*

### R4 `q_three_answers` (Pell [B2]; needs goal `disenchant`; sites `runestone`)
*Pell, over a rubbing: "They do ask. Note: I had it upside down for thirty years. 'Bring to the ring where old steel is let go: one that flickers, one that hums, one that remembers. Then put a word of your own on something you wear.' I would go myself. Note: knees."*

| Fact | Words | Where it can be checked |
|---|---|---|
| Runestone Circle | "the ring where old steel is let go" | the only place that breaks gear down: its panel, and the goal "Unmaking", which names it |
| Faint Mote | "one that flickers" | item card: "A flicker of the craft that once held a piece of gear together" |
| Bright Mote | "one that hums" | item card: "Hums against your palm" |
| Radiant Mote | "one that remembers" | item card: "It remembers being a legend" |

- **Steps**: 1 `use runestone`, r 5, holds one of each (no hour: four facts are enough). 2 any: `enchant inscribe` 1 / `enchant reforge` 1 / `enchant ascend` 1. 3 `talk registrar`.
- **Nudges**: (1) "Steel is let go where you break it. What it leaves behind comes in several sorts, and each one's card says what it does." (2) "A Faint, a Bright and a Radiant Mote, to the Runestone Circle. Then inscribe, reforge or ascend one piece of your gear there."
- **Misses**: items "The stones wait. They asked for three things, and you hold none of them." some "The stones take no notice yet. Three things, and no two alike." place "Not here. The line speaks of a ring."
- **Goes wrong**: no Radiant Mote (150g at base value on the Post, where enchanters already bid for them, or break fine gear). `guess` needs a named place, so a wrong *place* is silent here: Pell's weighing is the answer.
- **Reward**: 460g, 900 Enchanting xp, reward chest, title "Asked and Answered", keepsake `ks_fourth_rubbing` "The Fourth Rubbing". The word on your own gear is the answer they wanted. Pell will not say how one of the names on his rubbing is spelled.

### Stuck? The same ladder for all four, no wiki
1. **The clue uses the cards' words**: every fact mirrors a card or a name the player can open now. 2. **A near miss answers**: the right place with the wrong hour or goods says which; a wrong named place with the right goods says so (R1, R2). 3. **The residents answer as they always do**: Kit pins the nearest ground of a good, Linus says what in your Vault a step wants; the Post sells most of the goods and none is a must-buy. 4. **Pell weighs** a guess [B2]: how many are right, never which; one a day free. 5. **Nudge 1 at 20 minutes, nudge 2 at 60** of play with it running, and the second is the whole solution. The worst case is an hour of ordinary play.

## 3. The chains
### C1 `q_fair_day`, One Fair Day (Sabeth; needs goals `gear`, `tan`; sites `market`, `tannery`, `contracts`)
*"Six. That is how many hides make a fair test. I'd like to follow them all the way through, once, with nobody cheated. Buy them, cure them, sell what you can, and take nothing you wouldn't say out loud."*

| # | Step (as the card says it) | Goal | Loop |
|---|---|---|---|
| 1 | Buy 6 Rough Hide on the Trading Post, or bring down 6 Thornback Boars. | any: `buy hide` 6 `book` / `kill boar` 6 | L7, L4 |
| 2 | Cure 4 Barktan Leather at the Tannery. | `craft leather_barktan` 4 (6 hides, 2 pine) | L2 |
| 3 | Sell 2 Barktan Leather on the Trading Post, to whoever asks. | `sell leather_barktan` 2 `book` | L7 |
| 4 | Answer one notice on the Contract Board. | any: `contract` 1 `request` / 1 `need` / 1 `gear` | L8 |
| 5 | Bring down Gristlejaw, who sinks the hide boats, or take a parcel to Sallowmere by road. | any: `kill gristlejaw` 1 `regional` / `haul sallowmere` 1 [B2] | L4, L15 |
| 6 | Give Sabeth 10 Rough Hide for the stalls' awnings. | `give hide` 10 `trader` [B2] | L15 |

- **Goes wrong**: nobody bids at your price (the order rests on the book and counts when it fills); Gristlejaw is down (30 minutes at most: the wardens say when) or too strong at 10 (level 14, 209 tiles SW): then what his boats cannot carry goes by road, 506 tiles through easy land, and a bag always waits (§6b).
- **Reward**: 220g, 400 Leatherwork xp, small chest (gloves), title "Fair Dealer". **Seen by others**: your name on the awnings' mark, and the canvas itself when it is whole.
- **Her end**: she writes what you paid and what you got, side by side. "Not even. Closer than most." She was a boot once; she says it here, and nowhere else.

### C2 `q_left_over`, Nothing Left Over (Linus; needs goal `firstcourse`; sites `vault`, `field`, `yard`, `hearth`)
*"Seven. Seven lines still open, and most of them are older than me. Small things. A parcel, a few measures, some stone. I counted them twice. Would you carry them? I'd do it. I'd never stop checking."*

| # | Step | Goal | Loop |
|---|---|---|---|
| 1 | Carry one of Kit's parcels to Hollin Cross. | `haul hollin_cross` 1 [B2] | L15 |
| 2 | Search one of the old-realm ruins for a boundary mark. | `search ruin` 1 | L13 |
| 3 | Have 6 Moonbarley in your bags: grown, bought, or already yours. | `have crop_moonbarley` 6 | L9, L7 |
| 4 | Give Ressa 6 Moonbarley: the Hearth was never paid for its second winter. | `give crop_moonbarley` 6 `innkeeper` [B2] | L15 |
| 5 | Lay 4 Slate Blocks on the Fen Footing, from the Mason's Yard. | `lay blk_slate` 4 (dress them or buy them) | L6, L2 |
| 6 | Fill one adventurer's Need: somebody has waited long enough. | `contract` 1 `need` | L8 |
| 7 | At Dusk, tell Linus it is done, while he tries his locks. | `talk vault_clerk` 1, `when` Dusk [B2] | hours |

- **Goes wrong**: no paid parcel for Hollin Cross waits (Kit always has one of the town's own, no fee: §6b); barley you grow takes 30 minutes and Cultivation 15 (the Post saves both, about 15g each); a ruin picked over today (three stand in the Vale); no slate dressed (Stonewright 15, or the Post).
- **Reward**: 400g, 500 Cultivation and 500 Stonewright xp, reward chest, title "Squared Away", keepsake `ks_closed_line` "A Closed Line". **Seen by others**: your name read at supper (the barley is in the pot), your stone in the footing, one adventurer's real thanks.
- **His end**: he counts. The sum is right. He counts again, and there is one key too many on the ring. **New question**: the box with no name was dusted this morning.

### C3 `q_truer_note`, A Truer Note (Hilde; needs goals `embers`, `disenchant`; sites `forge`, `runestone`)
*"You've an ear. I saw your face at dusk. Don't say it. She's never missed one, so I can't take her down. But I can pour a small one to hang beside her, true, and let her lean on it. I need metal that doesn't lie, and a bellows that doesn't wheeze."*

| # | Step | Goal | Loop |
|---|---|---|---|
| 1 | Mine 6 Cobalt Ore in the Ashen Reach, or buy it on the Trading Post. | any: `gather ore_cobalt` 6 / `buy ore_cobalt` 6 `book` | L1, L7 |
| 2 | Smelt 3 Cobalt Bars at the Forge. | `craft bar_cobalt` 3 | L2 |
| 3 | Make a Slate Hone at the Mason's Yard, or buy one on the Trading Post. | any: `craft hone_slate` 1 / `buy hone_slate` 1 `book` | L2, L7 |
| 4 | A casting bellows wants one huge hide: bring down Hackthorn, or give Hilde 4 Miretan Leather. | any: `kill hackthorn` 1 `regional` (level 30, 753 tiles E) / `give leather_miretan` 4 `smith` [B2] | L4, L2 |
| 5 | Give Hilde something to keep a mould warm: 4 Cinder Core, or 1 Kilnglass Shard. | any: `give cinder` 4 `smith` / `give sn_kilnglass` 1 `smith` [B2] | L4, L12 |
| 6 | Temper a piece of your gear at the Runestone Circle, and listen to it. | `enchant temper` 1 | L2 |
| 7 | At Dusk, bring Hilde 3 Cobalt Bars by the bell, and hear them both. | `talk smith` 1, `when` Dusk, holds and takes 3 `bar_cobalt` [B2] | hours |

- **Goes wrong**: Hackthorn down or too far (the leather is Leatherwork 15: hides, oak and mirewort); the bars sold before step 7 (its miss: "Three bars, true ones. She's waiting."); the hone never used on Hackthorn (the gloss says what its edge is worth against such beasts); his thorns (the gloss: he hurts who strikes him); Kilnglass only in the Cinderwane, cinders always.
- **Reward**: 620g, 1200 Smithing xp, reward chest, title "Good Ear", keepsake `ks_small_clapper` "The First Clapper". **Seen by others**: your name chalked on the bell's frame [card].
- **Her end**: two notes, a hair apart. Nobody else turns round. She asks you never to tell her whether you can hear the crack.

### C4 `q_tibs_list`, Tib's List (Wilf and Tib; needs goals `embers`, `c10`; sites `ar_forge`, `alembic`, `contracts`)
*"W: She has a list. T: He won't sign it. W: Nobody has seen half of it. T: So somebody go and see. W: Then I'd sign. T: You heard him. W: I did not say that. T: He said it."*

Two voices, one lantern: **every step is read by both**, she as she was told it, he as he doubts it; each one done, the pair says one line on their card, and he believes a little more.

| # | Step | Goal | Loop | On their card, once done |
|---|---|---|---|---|
| 1 | Cook 4 Pike Stews, or buy them: pack as if you mean to come back. | any: `cook food_pike` 4 / `buy food_pike` 4 `book` | L2, L7 | W: Four. Sensible. T: He'd have said three. |
| 2 | "A fort with one well." Carry a parcel to the Redoubt in the Ashen Reach. | `haul scorchwell` 1 [B2] | L15 | T: One well? W: I'd have built two. |
| 3 | "Men who wear the ash." Bring down 12 Ashen Raiders. | `kill raider` 12 | L4 | W: Twelve is a lot of men. T: He's impressed. |
| 4 | "A smithy that never went out." Look into the Banked Forge. | `use ar_forge` 1 | L13 | T: Still lit. I told you. W: You did. |
| 5 | "Somebody gives them orders." Defeat the Ash Warlord in a Cinder Den. | `camp camp_3` 1 | L4 | W: Somebody did. T: Did, he says. |
| 6 | Give the wardens 2 Thornveil Draughts, brewed or bought, or 2 Slate Hones. | any: `give pot_ward` 2 `gate_wardens` / `give hone_slate` 2 `gate_wardens` [B2] | L2, L7 | W: For a dull watch? T: For mine. |
| 7 | Answer one notice on the Contract Board: the town still comes first. | any: `contract` 1 `request` / 1 `need` / 1 `gear` | L8 | W: That is the job. T: That's his job. |
| 8 | At Dusk, bring a Tallow Taper to the Levels Gate, and read them the list. | `talk gate_wardens` 1, `when` Dusk, holds and takes 1 `gift_taper` [B2] | hours | the end, below |

- **Goes wrong**: not a brewer (Thornveil is Alchemy 34. Expected on the Post: **90 to 130g each, so about 210g for the two**; an estimate from its base value of 105g and 52g of herbs, not a measure. If none is for sale, two Slate Hones do, about 40g each); the forge's embers already read today (the click still answers); the den cleared by others (held again in ten to fifteen minutes); a death out there costs no progress; looking for them at Bridge Gate (step 8's miss: "Levels Gate, at Dusk. One lantern between the two of them.").
- **Reward**: 760g, 1200 Alchemy xp, reward chest that may pay an **owed** unique, title "Seen It", keepsake `ks_tibs_pencil` "Tib's Pencil". **Seen by others**: the list hangs on the wardens' board, four lines ticked, with your name [card].
- **Their end**: your taper goes in the one lantern, and he signs by its light. "W: You can go, then. T: Tomorrow." Her bag is still packed. He is the one who asks what else is out there. **New question**: the last line of the list is in his hand, and struck out.

## 4. What changes, and who sees it
**"The town writes it down"** (T1, one small thing for all eight). Eight reading cards gain a last page of names: the **fingerpost** (*READ TO KIT BY*), the **Trading Post**'s sign, the **Alembic**'s jar, the **Vault**'s step, the **pot slate**, the **bell's frame**, the **Hall of Records**, the **wardens' board**. A claimed quest writes `town.thanks[quest] = { n, names }`: a count and the last 8 names. No announcement, no bubble: found by those who read walls. Mystery cards (stone, toll plate, green lamp) never get a name.
**Residents remember**: two lines a quest in `townlines.ts`, reply only, for a player who has done it (*Dorcas: "Your patient is humming. Lower. That is good."*).
**Adventurers** do not take these quests; they are what the quests are made of, and speak only from real events: they trade the hides, silk, motes, leather and draughts on the book; the Need of C2 is theirs, with its real thanks; one of them may take Gristlejaw or a den first; the paid parcels are theirs; and they remark on a quest taken or claimed (`questtalk.ts`, today).

## 5. Economy
| | Gold in (`goldIn.quest`) | Goods out at base value (`matOut.quest`, `matOut.marks`, works) |
|---|---|---|
| Four riddles | 900 | 10 + 24 + 94 + 192 = 320 |
| Four chains | 2,000 | 70 + 186 + 426 + 228 = 910 |
| **All eight, once a character** | **2,900** | **1,230**, plus the hone and the enchanting |

A player meets them over 40 levels. At a brisk two a week that is **about 105 g a day for four weeks** (the tally pays 80 a day at level 20), then nothing. Against some 290,000 g an hour of adventurers' income it is noise, and no repeating faucet is added. Five full chests and three small ones. After release: `goldIn.quest` up by well under 1% of all gold in, small new bids for motes and Thornveil, the diag's prices unmoved.

## 6. Missing acts
**None beyond B2.** Used from it: `Giver.person`, `talk`, `haul`, seat stand-ins, `Fact 'who'`. Three clarifications for whoever builds B2, each a few lines: (a) a `Fact 'who'` may be an **answer** of a `talk` step, and a wrong answer takes nothing; (b) `haul` always finds a bag for a hub a running step asks for (the town's own, no fee). Built: Kit's card has a row for each hub asked for, two at most, a paid parcel for it before the town's bag, and the player takes the one they want (`parcelTake [0, hub]`); (c) a `give` to a seat whose mark or pot is full still counts, and says so.
Not bought: guild deeds (one new act, about 30 lines and two tests); the Undercroft (free, the day the realm opens it).

## 7. Build table
Wave 0 is B2, merged. Then, one owner a file, each for one Sonnet builder unless said:
| T | Role | Files | Work | Tests |
|---|---|---|---|---|
| **T1** cards | builder, after a ui-ux PLAN | new `src/data/towncards.ts`, `src/ui/towncard.ts` + `.css`, `src/game/townthanks.ts`; `state.ts` and `save.ts` (optional field), `realm/townview.ts` (wire) | voice.md §5's reading cards, two pages (**I found no ticket that holds them**), and the names page | new `tests/towncards.test.ts`: 22 names, both pages, damaged `thanks` mended, 8 names at most, none on a mystery card, bytes on the wire |
| **T2** rows | data-clerk | `src/data/quests.ts` | the eight rows, words exactly as above | `tests/questtext.test.ts` (id list, fairness lint; `who` as an answer) |
| **T3** walls | data-clerk | `src/data/homestead.ts` | the 5 keepsakes named above | the gallery's own test |
| **T4** voices | narrative-designer, then data-clerk | `src/data/townlines.ts` | each giver's ask, end and two remembering lines; Wilf and Tib's pair a step; Ressa's four answers. 95 characters, 48 a voice for the pair | the bank's lint, `CLOSED_TALK` |
| **T5** hook | builder | `src/game/quests.ts` (one call to `townthanks` at claim), `src/game/townanswers/common.ts` (T4's lines) | small | T6 |
| **T6** scenarios | builder | new `tests/questtown2.test.ts` | each quest end to end on a small chunked realm; every "goes wrong" above | itself |

Waves: T1, T3, T4 together; then T2 and T5; then T6 and QA. No `SAVE_VERSION` bump: `town.thanks` is optional and defaults to empty.

**Acceptance.** Every riddle completes with exactly its facts and no others; every wrong hour, goods or place gives its own line (R4's place excepted); every chain finishes with goods owned beforehand, a full mark, a full pot and a beast down; a wrong answer to Ressa takes nothing; both views and the phone show the cards; each quest survives a restart of the realm at each step; no line holds a closed word.
**Watch after release**: the share who open nudge 2 for each riddle (over half: too dark; under a tenth: too plain); where chains are dropped (C3 step 4 and C4 step 5 first); R3 solved by trying answers (then a wrong one ends the talk for that Night); minutes from accept to claim; the price of a Radiant Mote and of Thornveil.
**Out of scope**: other towns, new places, monsters or items, repeating versions, the Undercroft, guild steps, any answer to the five mysteries, a new sound for the bell.
