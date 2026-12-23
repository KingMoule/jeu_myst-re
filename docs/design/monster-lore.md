# Monster lore and revised drops (game-designer, 2026-12-22)

Critics 4, 3 and 3.5 of 5; the lead's rulings are written in, and wave 0 is built (branch feat/z-beast). Figures: a data dump and a two-day
offline run of the solo realm, seeds 7 and 11, then the sim critic's on 7, 11 and 23.
**Two releases.** **A**: the pages and the discovery (waves 0 to 2); no price, drop or adventurer moves, both solo hashes stay. **B**: the new rows, `lean`, `carry` and
the recipes, alone, later, through a gate (§4.5). **Asleep until B**: favoured gear (no kind has a `lean`), the uniques' roll and box (no `carry`), hearsay
(threshold 0), the elites' rule (§3.1), hints for rows still to come. The page is whole without them: a box exists only for what a kind has, no heading or line speaks of an absent thing.
**Pillars** 4, 1, 3, 6. **Owner**: "a lore for monsters, so the player discovers bit by bit what each can drop, instead of a wiki", and "review the loot tables so all the content has a place".
**The fantasy**: you keep a hunter's notes. A page opens at the first kill, fills with what you saw yourself, what a hunter told you and what you
overheard. After an hour with a beast you know it better than any wiki, and it shows.

## 1. Audit
### 1.1 Every kind today
42 kinds: 30 solo, 12 of the realm. **Level, place, coin, drops and chances of each are the left columns of §3.5** (one table, not two). Worth = goods a kill at base value. Every kind also rolls gear: 20% (16% when passive), any base alike.
Realm lands also hold their family's solo kinds (A C E F: Greenwood; B D: Mirefen; G H K: Ashen Reach; I J L: Whitewold). The six named beasts
(wat_coppersmile, old_clatterjack, gristlejaw 14; hackthorn, thrumgill 30; ashbanner_vell 46) drop two common goods and no thing of their own.
Outside the table: rift bosses (rift_ember, tyrant_horn .3), world bosses (wb_heartstone, tyrant_horn .3), elites (4% of spawns: two gear pieces, every
row at twice its most, champion_fang .35, a unique 1%, a set piece 2.5%), the places' own foes (journal of the places, left alone).

### 1.2 Content with no monster source, or no use
| What | State | Verdict |
|---|---|---|
| 14 of 152 materials fall from beasts | four kinds of the Reach drop the very same row, and every kind of the Whitewold leads with the same shard | the real fault: nothing to tell one beast from the next |
| hide, 25 recipes | from 27 to 50 only a camp's mole gives it, yet each of the four leathers wants 3 | hides for tiers 3-4 |
| trap goods (quill, haunch, fox pelt) | asked for at the price ceiling, 155-549 bids unfilled | a beast source each, small |
| ores, logs, herbs, fish, crops, seeds | gatherers only | a player's find on a beast that would have eaten or worn it (`own`, §3.1) |
| mote_bright | salvage only, asked for | the pale things |
| coil_skin, soot_scute, weaver_silk | one recipe each | a second (§3.4) |
| nine uniques of the general pool, three sets | from any elite, any level: no hunt has a goal | each unique gets a carrier (§3.3); sets stay loose |
| curios, honey, eggs, cuttings, relics, seasonal goods, splinters, sigils, camp and place uniques, keepsakes | each has one home and a story | **stay exclusive**: a beast source would spoil them |
| mote_faint, mote_radiant, snare_braided, trap_rimedown | piling up or cheap | no new common source |

### 1.3 What nobody wants (mean price over two hours, after two days, base value first)
| Good | Base | Seed 7 | Seed 11 | Reading |
|---|---|---|---|---|
| cinder | 45 | 15.9 | 15.9 | **at the shop's floor**: 10 kinds drop it, 4 recipes take it |
| frost_shard | 90 | 32.1 | 32.1 | **at the floor**: 7 kinds, 3 recipes |
| soot_scute | 40 | 17.7 (204 unsold) | 14.8 | at the floor |
| hide / essence | 7 / 20 | 20.6 / 59.3 | 20.8 / 66.2 | at the ceiling, 700 and 150 bids open |
| coil_skin / weaver_silk | 22 / 8 | 63.5 / 22.2 | 62.4 / 24.5 | at the ceiling |

A golem (1,977 health) "worth" 34 g sells for 12, and the Ashen Raider and Hedge Bandit are the worst pay for a blow in their lands. The high zones feel empty *and* flood the shop with what nobody uses.

## 2. Monster lore
### 2.1 What is reused
`LORE_RANK_NAMES` (Unversed, Acquainted, Practised, Seasoned, Steeped), `LORE_COLOR`, the ◆ pips, `loreProgress(n, at)`, the `.skill.lore` row, the `.lore-unk` silhouette,
the All / In progress / Unfound buttons, the toast, line and sound of `announceRank`. The Lore tab gets two halves on top: **Harvests** | **Beasts**. No new window, no new hotkey.

### 2.2 Marks and ranks
A **mark** is one paid kill of the kind (solo, or your share in a group). An elite of it, or a camp's leader, is worth 5; a hoarwisp's half 0; a named beast 1.
Nothing else gives one: no book, no tally, no trick. Counting stops at Steeped, so nothing more is saved or sent.

| Rank | Ordinary | Nothing left hidden | Camp-only | Named beast | News |
|---|---|---|---|---|---|
| Acquainted | 1 | 1 | 1 | 1 | toast "📜 A new page in your notes: Siltcoil." |
| Practised | 15 | 15 | 8 | 3 | toast "📜 Siltcoil: Practised. You know where it lives now." |
| Seasoned | 60 | 60 | 30 | 8 | toast "... You know its goods by name.", `levelup` sound |
| Steeped | 200 | **100** | 100 | 20 | toast "... Nothing about it is news to you.", `levelup` sound |

"Nothing left hidden" at Seasoned: no row under 5% and no unique, by **release B's** tables: the eleven kinds of `QUICK_STUDY`. Written down so that nobody falls back a rank when B lands.

### 2.3 What each rank shows
| | On the page |
|---|---|
| **Unversed** (never killed) | The kind is not named: each land ends with "2 more kinds you have not met". On the ground its name, level and trick are shown as today |
| **Acquainted** | Picture, name, levels, **habits** (one line), its **trick** and the answer. One box a good: a black silhouette until seen. **The gear it favours** (one piece or two): the slot's silhouette. **Its unique**, when it carries one: the slot's silhouette with a gold edge |
| **Practised** | **Where it lives**: land, camp or haunt; in the realm the nearest district with "Mark on map". Under each good **how often, in words**: often (40% or more), now and then (15-39%), seldom (5-14%), rarely (under 5%). Its usual coin |
| **Seasoned** | Every good of 5% or more is named, seen or not, with **the odds in words** ("about 1 in 3") and how many (1-2). Its gear named. Goods under 5% stay dark, now with a hint ("Something it swallowed whole, long ago"). The unique: its hint and "Only its elites carry it" (a named beast: "It carries this itself") |
| **Steeped** | Everything named, the unique too, with its odds **as they stand today** (§2.5). No percentage anywhere, at any rank |

- **What you have seen fall is named at once**, at any rank, goods, gear and unique alike, and the box says when: **"Your 31st siltcoil"** ("From before your notes" for an old save's). This is the heart of it: the page fills by playing.
- **Hearsay** (from B): a box an adventurer told you of is named in grey, "Wren Tallow had one". Seeing it yourself replaces it.
- **No reward at the top** beyond knowing: no softer blow, no total, no list of the day.

### 2.4 Where it shows
1. **On the ground.** Under a hovered foe, two lines at most: the trick (as today), then `Siltcoil lore · Practised · 22/60`; not met: the realm kinds' `def.lore` line (renderer.ts, it moves to the page as their habits once met), else "Not in your notes yet".
2. **As a thing falls for the first time**: a quiet "New in your notes: Siltcoil Skin" floats over the beast. **The fanfare** (toast `📜 Siltcoil: a first Raw Pike.`, `rare` sound) is only for a unique, and for a good worth at least twice the kind's mean kill (one roll of the row at base value, against coin and goods of a kill at its lowest level). Filled when it **falls**, not when it is picked up: full bags lose nothing.
3. **In the panel**: Skills > Lore > **Beasts**. A row a kind, by land, lowest level first: picture, name, pips, bar, its boxes as small icons, so the dark ones are seen without opening anything. The tip holds the page.
   - **All**, with the intro: "Every beast you fell teaches you its kind. What it leaves is written down as you see it fall; the rest stays dark until you know it better. An elite teaches as much as five."
   - **In progress**: met, not Steeped. Empty: "No page under way. Fell something you have not met."
   - **Unfound**: met kinds with a dark box. Empty: "Nothing dark on the pages you have opened."; with no page at all, "Your notes are empty. The first beast you fell opens a page."
4. **On a good's own tip** (bags, market): "From: Siltcoil, Mossweaver", only kinds on whose page it is named. This replaces the wiki, read from the good to the beast.
5. **On an empty gear slot's tip** (from B): "Known to favour it: Grey Wolf, Fen Leaper", the met kinds on whose page a piece for that slot is named; no line when there is none.

**Phone**: no hover there. The row's tip opens with a tap (touch.ts does it already), rows are 44 px high, boxes wrap, the page scrolls within the sheet. Tapping a foe still attacks; the first blow on a kind shows its lore line under the foe for 4 s. Classic 2D draws the same badges.

### 2.5 The unique a kind carries: players only (from B)
On each **paid elite** of a carrier that is able to hold it (its level + 1 reaches the unique's lowest item level), one more roll beside today's: **1%, and 0.1% more for each such elite of that kind since its last one**. A **named beast**: **3%, and 1% more for each paid kill since**.
Counted per kind, saved, back to 0 when the unique falls from that kind, by this roll or by today's. The elites' general roll (1%, any unique) stays, and the adventurers keep only that one. (On the realm an elite is 1 spawn in 80: the count is what makes the hunt end.)

### 2.6 Saved
```ts
// PlayerState, all optional, made on the first use
beasts?: Record<string, number>; // marks by kind, capped at Steeped
beastSeen?: Record<string, Record<string, number | string>>; // by kind, by good, base or unique: which kill of the kind first gave it (0: before the notes), or who told you
beastDry?: Record<string, number>; // by kind: elites able to hold its unique since the last one
```
- Per player (a realm server keeps it with the character). Bounded by the data: 42 kinds, 8 ids at most each, under 6 KB; unknown kinds and ids dropped on load, counts clamped. **No SAVE_VERSION bump.** The server's `openPlayer` goes through `migrate` (realmdocs.ts `throughSave`), so one `sanitizeBeasts` there serves both. **Checked.**
- Apart, because the wire sends a changed top-level field whole. The number of a kill comes from the play data (`tele.p.kills`, per player), which counts already: nothing new is written on a kill once Steeped.
- **Old saves get credit**: when `beasts` is missing, `adoptBeasts` reads the player's own kill counts (`wolf`, `wolf*` for elites): marks by §2.2; a good counts as seen (0) when kills x chance is 3 or more. One line: "You find you have been keeping notes all along: 14 beasts." No counts, nothing written. A new game writes nothing.

### 2.7 The adventurers
- They roll the same rows (but for `own`, §3.1) and sell what they get: pelts, quills, haunches, cured leather and skins now reach the book from hunters too.
- **They tell** (from B; `BEAST_TUNING.hearsay` is 0 until then, 0.1 in B): a good at 10% or less that is neither `own` nor the kind's first row, falling to an adventurer in a player's sight or party, may be told: `BEAST_LINES`, 12 lines, through a cause of its own in the chat director, on its `side` rng. The line said, the box of each player there who has **met the kind** is named in grey.
- A unique announced to the realm, when it is the one that beast carries, names the beast ("Wren Tallow found Unique [Bramblecoat] on a Siltcoil!"), and fills the box of every player who has met the kind.
- No line says a count or "ever": nothing counts it.

## 3. The tables revised
### 3.1 Rules
1. **The first row is the kind's trade good.** Later rows are its own finds.
2. **`own: true`** (written * below): only players get the row. For what gatherers bring (ore, logs, herbs, fish, crops, seeds, stone) and for bright motes. Tried first with everybody rolling them: 170,000 kills in two days buried the gatherers (cobalt 30.9 to 10.9, iron 21.6 to 5.3, ironbark 114 to 40, glowfin 154 to 72, bright motes 94 to 12). An adventurer's pack is full of the trade good; a player bends down for the rest.
3. **Elites**: the first row at twice its most, as today; the other rows at three times their chance, their usual quantity. Without it every new row would be a sure drop. Named beasts keep today's rule. (`BEAST_TUNING.eliteRow`: 0, today's rule, until B sets 3.)
4. No new material; coin, XP and the number of gear rolls stay.

### 3.2 `lean`: the gear a kind favours
One base or two weigh 3 in its gear roll (1 for the others, rings and amulets 0.5 before the 3): about 20% each instead of 9% (a ring or amulet 12% instead of 5%). As many pieces as before, of the same worth. Each land has a kind for every slot, so "I need boots" becomes "I hunt wolves".

| Greenwood | Mirefen | Ashen Reach | Whitewold |
|---|---|---|---|
| moss_slime ring, amulet | toad helm, cuirass | imp ring, amulet | wraith amulet, staff |
| bramblekite bow | siltcoil bow, gauntlets | kindlehound boots, greaves | hoarwisp ring |
| boar helm, cuirass | lurker ring, amulet | ember_skulk gauntlets, bow | troll sword, axe |
| thicket_whelp, mossweaver gauntlets | fen_leaper boots, greaves | slagheaver helm, axe | drift_lurker boots, gauntlets |
| wolf boots, greaves | mud_gulper shield, gauntlets | cinder_mole gauntlets, staff | snowheaver helm, greaves |
| snagroot staff, axe | fen_tender staff, amulet | sootshell shield, helm | rime_bulwark shield, cuirass |
| bandit sword, shield | husk sword, axe | golem cuirass, shield; raider sword, axe | stalker bow, boots |

Realm: ram helm, shield; snapper shield; urchin ring; lampmoth amulet, staff; stag boots, bow; ashrunner boots, gauntlets.

### 3.3 `carry`: the unique a kind may carry (rolls: §2.5)
| Unique (lowest item level) | Carriers | Named beast, for itself |
|---|---|---|
| Old Wren's Patient Hands (6) | snagroot (Gristlejaw has a signature of its own, the Undertooth, regionals.ts) | |
| Hearthstride (8) | bandit, stalker | Wat Coppersmile |
| The Grieving Lantern (12) | lurker, hoarwisp | Old Clatterjack |
| Mournspike (18) | husk, troll | Thrumgill |
| Bramblecoat (20) | siltcoil (not fen_tender: a camp's members are never elites) | Hackthorn |
| Sliver of the Pale Moon (28) | wraith | |
| Whisperwillow (30) | raider | Ashbanner Vell |
| Cairnward (32) | golem | |
| Crown of the Tallow King (36) | sootshell, snowheaver (its lone ones in the wilds) | |

A test proves that each carrier can hold its unique, in solo and on the realm: elites of it spawn there at `minIlvl - 1` or above.

### 3.4 Two recipes (ids free today; same skill, station and time as the row they stand beside)
| Id | In | Out | Why |
|---|---|---|---|
| `tan_cure_coil` (Leatherwork 15) | 1 coil_skin, 2 hide, 1 log_oak (47 g) | 2 leather_miretan (60) | second use for the skin, and for hides |
| ~~`tan_cure_scute`~~ | 1 soot_scute, 2 hide, 1 log_ash | 2 leather_smoke | **Left out by the gate**: any second use took the scute from the floor (17) to 83-104, because the salve's brewers pay that much once it runs short: an hour in the Reach +27%. A kit made of one did the same |
| `brew_shardphilter` (Alchemy 45) | 1 herb_rimebell, 1 frost_shard (152) | 1 pot_heal_4 (190) | the first real sink for shards |

### 3.5 The rows, old to new (named beasts: rows unchanged); 42 materials fall from beasts instead of 14
"Old", "Lv" (its lowest) and "Gold" (mean coin a kill, unchanged) are today's game: this is also the audit's full table.

| Kind | Lv, where | Gold | Old | New (* players only) | Worth | Reason |
|---|---|---|---|---|---|---|
| moss_slime | 1, **Greenwood**, wild | 2 | essence .04 | essence .04, *herb_dawnpetal .06, *seed_hearthroot .05 | 0.8 > 1.2 | leads a newcomer to the herbs and the rows |
| bramblekite | 3, nests | 3 | kite_pinion .55 x1-2 | kite_pinion .5 x1-2, trap_quill .07 | 5.0 > 4.9 | what it dived on |
| boar | 4, wild | 3 | hide .5 x1-2 | hide .48 x1-2, trap_quill .08 | 5.3 > 5.5 | thornback: it has rubbed on thistlehogs |
| thicket_whelp | 5, camp | 4 | hide .4 | hide .4, *herb_dawnpetal .08 | 2.8 > 3.2 | burrs and petals in its coat |
| mossweaver | 6, nests | 4 | weaver_silk .5 x1-2 | weaver_silk .5 x1-2, kite_pinion .05 | 6.0 > 6.3 | what its web caught |
| wolf | 8, wild | 5 | hide .6 x1-2 | hide .65 x1-2 | 6.3 > 6.8 | **the** hide beast of the start |
| snagroot | 9, nests | 6 | log_pine .6 x1-2, log_oak .15 | log_pine .5 x1-2, log_oak .15, *herb_dawnpetal .12 | 5.3 > 5.3 | what grew on it |
| bandit | 11, wild, camp | 7 | hide .2 | *ore_copper .16 x1-2, leather_barktan .07, food_minnow .1, snare_braided .015 | 1.4 > 3.5 | a thief's pockets, not a skin; was the worst pay |
| toad | 13, **Mirefen**, wild | 8 | hide .4 x1-2 | hide .36 x1-2, *herb_mirewort .05, *fish_trout .05 | 4.2 > 4.8 | what it swallowed |
| siltcoil | 17, water nests | 10 | coil_skin .5, essence .3 x1-2 | coil_skin .46, essence .3 x1-2, *fish_pike .03 | 20.0 > 19.8 | a rare last meal |
| lurker | 18, wild | 11 | essence .35 x1-2 | essence .35 x1-2, *mote_bright .03 | 10.5 > 11.5 | the essence beast, with a gleam |
| fen_leaper | 19, camp, Stair | 12 | essence .35 x1-2 | essence .27 x1-2, hide .18, *herb_mirewort .08 | 10.5 > 10.3 | a beast has a skin |
| mud_gulper | 19, camp | 12 | hide .35 x1-2, essence .15 | hide .3 x1-2, trap_mirevole .16, essence .08 | 6.7 > 7.1 | it eats voles; haunches are asked for |
| fen_tender | 20, camp | 12 | essence .4 x1-2 | essence .28 x1-2, *herb_mirewort .15 x1-2, *mote_bright .01 | 12.0 > 11.4 | a healer keeps herbs |
| husk | 23, wild, camp | 14 | essence .45 x1-2 | essence .37 x1-2, *ore_iron .1 x1-2, *bar_iron .02, *seed_moonbarley .06 | 13.5 > 14.1 | miners and growers who never came home |
| imp | 27, **Ashen Reach**, wild | 16 | cinder .3 | cinder .27, *herb_emberthistle .05, *mote_bright .01 | 13.5 > 13.9 | it nests in thistle |
| kindlehound | 30, camp | 18 | cinder .3 | cinder .26, trap_emberpelt .05 | 13.5 > 13.5 | now and then a smouldering pelt, for the Tannery |
| ember_skulk | 31, camp | 19 | cinder .3 | cinder .24, *crop_cinderpepper .06, *seed_cinderpepper .06 | 13.5 > 13.7 | it robs the pepper rows |
| slagheaver | 31, camp, alone | 19 | cinder .3 | cinder .24, *ore_cobalt .1 | 13.5 > 13.8 | the boulders it breaks |
| cinder_mole | 32, camp | 19 | cinder .35, hide .3 | hide .3 x1-2, cinder .3, *ore_cobalt .05, *ore_iron .05 | 17.9 > 18.8 | the Reach's hides; it digs through veins |
| sootshell | 32, nests | 19 | soot_scute .4, cinder .35 x1-2 | soot_scute .46, cinder .3 x1-2 | 39.6 > 38.6 | its shell first |
| golem | 33, wild | 20 | cinder .5 x1-2 | cinder .46 x1-2, *ore_cobalt .07 x1-2 | 33.8 > 34.2 | stone with ore in it |
| raider | 38, wild, camp | 23 | cinder .25 | cinder .2, leather_smoke .025, food_pike .03, pot_heal_3 .008, *bar_cobalt .008 | 11.3 > 12.9 | a soldier's kit; was the worst pay |
| wraith | 43, **Whitewold**, wild, camp | 26 | frost_shard .3 | frost_shard .27, *herb_rimebell .03, *mote_bright .03 | 27.0 > 27.1 | rimebells open where it passes |
| hoarwisp | 49, nests | 29 | frost_shard .35 x1-2 | frost_shard .32 x1-2, *herb_rimebell .035, *mote_bright .05 | 47.3 > 47.0 | the mote beast: some 10 an hour, no more, or it would replace salvage |
| troll | 50, wild, camp | 30 | frost_shard .5 x1-2 | frost_shard .47 x1-2, *log_iron .08, *fish_glow .03, hide .06 x1-3 | 67.5 > 70.4 | its club, its dinner, its back |
| drift_lurker | 51, camp | 31 | frost_shard .3, hide .4 x1-2 | hide .4 x1-2, frost_shard .3, *fish_glow .04 | 31.2 > 33.2 | it fishes under the ice |
| snowheaver | 51, camp, alone | 31 | frost_shard .3, hide .4 x1-2 | frost_shard .27, hide .35 x1-2, *ore_star .05 | 31.2 > 31.3 | the boulders it breaks |
| rime_bulwark | 52, camp | 31 | frost_shard .45 x1-2 | frost_shard .4 x1-2, *ore_star .06, *bar_star .01 | 60.8 > 59.8 | plated in it |
| stalker | 56, wild | 34 | frost_shard .3, hide .5 x1-3 | hide .44 x1-3, frost_shard .32, essence .07, trap_rimedown .015 | 34.0 > 37.5 | the Whitewold's hides; it hunts owls |
| stonebrow_ram | 4-12, realm A | 5 | hide .6 x1-2 | hide .5 x1-2, *st_fieldstone .3 x1-2 | 6.3 > 6.6 | chips from its brow |
| reedback_snapper | 4-12, realm B | 5 | fish_minnow .4 x1-2, hide .45 | hide .4, fish_minnow .3 x1-2, *herb_dawnpetal .12 | 5.0 > 4.8 | the skin first |
| shingle_urchin | 4-12, realm C | 5 | fish_minnow .5 x1-2, essence .06 | fish_minnow .45 x1-2, trap_quill .2, essence .05 | 3.5 > 4.2 | spines |
| lampmoth | 16-28, realm D | 13 | essence .4 x1-2, weaver_silk .45 x1-2 | weaver_silk .42 x1-2, essence .33 x1-2, *mote_bright .05 | 17.4 > 16.5 | its lamp |
| hollin_stag | 16-28, realm E | 13 | hide .7 x1-2, essence .08 | hide .6 x1-2, *log_oak .2, *herb_mirewort .1 | 8.9 > 9.7 | what hangs in its antlers |
| ashrunner | 30-44, realm G | 22 | cinder .45 x1-2, hide .45 x1-2 | cinder .42 x1-2, hide .38 x1-2, *herb_emberthistle .06 x1-2 | 35.1 > 34.9 | runs through the thistle |

### 3.6 An hour of a player, before and after
**As planned, before the gate.** The Reach and the Whitewold were then retuned (16 rows, the table above holds the final ones): weighed at base value the plan was even, but cinders and shards sell at a third of theirs and ores, bells, pelts and glowfins at twice, so an hour there came to +45% and +48% at market prices.
The final rows keep more of the trade good and make the finds rarer. Measured by the gate: Greenwood +0%, Mirefen +10%, Ashen Reach +12%, Whitewold +11%.

Model: a kill takes 10 s x the kind's health factor + 8 s of walking; elites included (4%, both rules of §3.1); base values; gear left out (unchanged). Mean over the land's kinds.

| Land | Gold/h | Goods/h before | Goods/h after | Total |
|---|---|---|---|---|
| Greenwood | 897 | 995 | 1,090 | +5.0% |
| Mirefen | 2,280 | 2,658 | 2,714 | +1.1% |
| Ashen Reach | 3,858 | 4,314 | 4,365 | +0.6% |
| Whitewold | 5,660 | 8,927 | 8,843 | -0.6% |
| Realm's signature kinds | 2,090 | 2,958 | 2,884 | -1.4% |

Beyond 5% by kind, argued: bandit +27% (+463 g an hour) and raider +9% were the worst pay of their lands; moss_slime +14% is 90 g an hour, in a newcomer's first minutes; thicket_whelp +6% is 101 g an hour. All others are within 5.1%.

**The adventurers' realm**, two days offline, seed 7 / seed 11 (last retouches to siltcoil, stalker and hoarwisp, and the recipes, were not in):
- Coin from beasts plus the shop: 6.65M > 6.82M (+2.7%) / 6.62M > 6.49M (-2.0%). In all purses: 2.95M > 3.07M / 3.22M > 3.29M. **Inside 5%.**
- hide 20.6 > 20.9 / 20.8 > 20.4, its open bids 819 > 159 / 689 > 0. essence 59 > 14 / 66 > 40, from the ceiling to around its base. coil_skin 64 > 59 / 62 > 50.
- **cinder and frost_shard stay at the floor** (16 and 33) though beasts drop about 40% fewer: too few recipes want them. The shard brew is the first answer; if DIAG still shows the floor, a second use for cinders is the next pass's job, not a lower chance.
- **The sim critic's runs** (seeds 7, 11, 23; the nearest to the final rows and recipes): essence 26 to 40, but cobalt 42 > 18 and rimebell 165 > 160, iron 23 > 19 on average: **cobalt is under the gate's 70% there**. Three seeds are few; the gate settles it, and the first thing to look at is the adventurers' time (what they fight or craft instead of mining), since `own` ores never reach them.
- Ores, logs and herbs move as much from seed to seed as from old to new (cobalt 31 > 16 / 31 > 73): no sign of harm to gatherers, no proof of none. DIAG looks again.

## 4. Build plan
**Base**: feat/z-beast (the town's quests, feat/y-regional and the plans merged). In a wave no file belongs to two tickets; a ticket touches its files only.

### 4.1 Wave 0 (built; both hashes unchanged)
- `src/data/monsters.ts`: `DropRow` with `own?`, `MonsterDef.lean?` and `carry?`. No row changed. `src/game/state.ts`: the three fields. `src/game/loot.ts`: `randomDrop(..., lean?)`, done: the same draws with or without it.
- `src/data/beastlore.ts`: scales, `beastAt`, `BEAST_TUNING` (B's two switches), `CARRY_ODDS`, `howOften`, `oddsWords`, all done; `HABITS`, `DROP_HINTS`, `BEAST_LINES`: two worked rows each.
- `src/game/beastlore.ts`: every signature, with what each does in its comment (**the comments are the spec**); `beastRank` and `beastKills` done, the rest inert until A1.
- `tests/beast-fixture.ts`: a page at each rank, nobody's to change. One test file a ticket, its scenarios as `it.todo`. `scripts/dropbench.ts`: the gate's bench.

### 4.2 Release A, wave 1 (five at once)
| Ticket | Who | Files | What |
|---|---|---|---|
| A1 | builder | `src/game/beastlore.ts`, `src/game/save.ts`, `tests/beastlore.test.ts` | The bodies; `sanitizeBeasts(raw.player)` in `migrate`, beside `sanitizeLore` |
| A2 | builder | `src/game/game.ts`, `src/game/elites.ts`, `tests/beasthooks.test.ts` | `noteBeast` in `killMonster` right after `teleKill`; `noteDrop` at each good, gear piece (its `base`) and unique dropped in `rewardPlayerKill` and `onEliteDeath`; `m.def.lean` to `randomDrop` there and in `eliteLoot`; the elites' two rules by `BEAST_TUNING.eliteRow` (0: today's line, same draws); `rollCarried` after today's roll; `adoptBeasts` at a solo start and in `addActor`, never on a realm page |
| A3 | builder | `src/game/sim.ts`, `src/game/chatdirector.ts`, `src/game/partyshare.ts`, `tests/beasthearsay.test.ts` | `rewardAgentKill` takes `DropRow[]` and, last and optional, the `MonsterDef`: `own` rows skipped **before** the draw, `lean` passed on; live, offline and elites. A cause `beastFind` in the director, on the model of `needGather` (reads the budgets, draws on `side`); then `noteHearsay`. `maybeSpecial` takes the def, names the beast when `sp.uniqueId === def.carry`, `noteHearsay(..., true)` |
| A4 | ui-ux-designer | new `src/ui/beastlore.ts`, `src/ui/beastlore.css`, `tests/beastui.test.ts` | From the fixture: `beastTabHtml(lands, page: (kind) => BeastPage \| null, tip, view: LoreView)`, `beastTipHtml(page)`, `sourcesLine(names)`, `favourLine(names)` ('' for none). Pictures: `monsterSprite` (render/sprites.ts). "Mark on map" as `data-beast-mark="<kind>"`, wired by A6 |
| A5 | narrative-designer | `src/data/beastlore.ts` (the words only), `tests/beasttext.test.ts` | 30 habits (the realm's twelve kinds: `HABITS`, else `def.lore`; eight of them have neither yet, so 38 in all), a hint for each of the 42 goods of §3.5 and the nine uniques (never a word of the name), 12 chat lines |

A1, A2 and A3 meet only at the signatures: A2 and A3 test against a mocked `beastlore.ts`.

### 4.3 Release A, wave 2 (after wave 1 is merged)
| Ticket | Who | Files | What |
|---|---|---|---|
| A6 | builder | `src/ui/ui.ts`, `src/ui/lore.ts`, `src/render/renderer.ts`, `src/net/realmview.ts`, `tests/beastpanel.test.ts` | The two halves of the tab; "From:" on goods' tips, the empty slots' tip; `beastBadge` as the second line (in the place of `def.lore`), and the 4 s one at the first blow on phones; "Mark on map" as the tally card does it. **On a realm page the `lore` event is not forwarded** (wire.ts `FORWARD_EVENTS`) and the page has no `tele`: redraw when the player's fields change (realmview.ts `onChange('player')`), and `adoptBeasts` never runs there |
| A7 | qa-tester, shot-checker | - | §4.6; shots: tab on desktop and phone, a page at each rank, badge in 3D and `?2d`, a first drop; the page read with nothing of B on it |

### 4.4 Release B (its own branch and night, after A is live)
| Ticket | Who | Files | What |
|---|---|---|---|
| B1 | data-clerk | `src/data/monsters.ts`, `src/data/recipes.ts`, `src/data/beastlore.ts` (`BEAST_TUNING`: 0.1 and 3), `tests/beastdrops.test.ts`, the old tests below | §3.2 to §3.5 as they stand. **One commit, the only one that moves the solo hash** |
| B2 | test-runner, then game-designer | - | The gate. Over a limit: rows or recipes change, and the gate is run again whole |
| B3 | qa-tester, shot-checker | - | §4.6 again with B awake; a favoured piece, a unique's box, a told box |

**Old tests that change with B1**: `monsters5.test.ts:90`, `monsters51.test.ts:116` (stand-ins had the rows of the kind they replaced: now worth within 15%); `bounties.test.ts:254` (an elite's goods by the new rule); `qa_q11c.test.ts:475` still holds.

### 4.5 The gate of release B
The **final** rows **and** recipes, before (a checkout of release A) and after, with `scripts/dropbench.ts`: 48 h offline on seeds 7, 11, 23, 31, 47, 59, and 2 h live on seed 7; then `--judge before after`.

| Measure | Limit |
|---|---|
| essence | 14 to 45 g on **every** offline seed |
| ore_iron, ore_cobalt, herb_rimebell | 70% of before or more, mean of six |
| ledger `monster gold`, `vendor` | within 5%, mean of six |
| an hour in each land, coin and goods at **market** prices | +15% at most |

The live pair is printed and read, not judged (one seed; before the change essence already ends there at 8 g). Then `DIAG=1 npx vitest run tests/diag.test.ts`, before and after.

**The simhash.** Release A keeps both: core `e5040f99de68f476cbf28cf7b43063331234822c`, full `28f698b9fd709184cbeb910afcb983922213988d`. B1 moves them by data alone: with its commit reverted they are the old ones; the new pair is taken twice and the lead writes it down.

**Run on 2026-12-23** (v0.222.0, final rows, before > after): essence 23 to 37 on the six seeds; iron 25.3 > 22.0, cobalt 38.4 > 43.0, rimebell 163 > 201; monster gold +3.7%, vendor +0.7%; an hour: Greenwood +1.7%, Mirefen +1.6%, Ashen Reach +14.0%, Whitewold +12.5%. **Passed.**
- **Second look, eight seeds never used for tuning** (101 211 307 401 503 601 701 809, on v0.227.0): every mean holds (essence 37.0 > 31.4, iron +12%, cobalt -13%, monster gold -1.0%, vendor -2.7%, an hour +12.2% at most); **one line missed**: essence 46.2 on seed 101 (43.1 before; limit 45). Accepted by the lead: before the change one seed in six misses it too.
- **What had to change**: the scute's recipe went (§3.4); the finds of the Reach and the Whitewold are rarer (§3.6); no more hides than before (at first +23%: the makers cured them instead of smelting, and iron fell by a third); the two recipes sit at the level of the row beside them (15, 45), or they crowd smelting out of a maker's best three.
- **The gate is a coarse sieve**: prices swing by half from seed to seed. On 35 seeds the tables of *before* miss the essence line on 6, and their iron is 18.6, not 25.3. Four near twins of the final rows each missed one line by a little (essence at 46.3, 12.8, 13.6 and 48.0; iron at 69% once); over 12 seeds each, their iron was 16.8 to 20.4. Next time: 24 seeds and means.
- **The shared realm** (800 adventurers, 4 h after 3 h of settling): gold, trade and orders within 3%; no good of the rows runs dry; coil skins are used (104 > 448 an hour) instead of going to the shop. Adventurers choose their hunt by the rows they get, never by a player's own (`dropPull`).
- **Pins recorded before the rows** hold as they were with `tests/before-beasts.ts` imported first (the old tables, the elites' old rule, no lean, no carry): the rows are all that moved them.
- **Not in the gate**: gear. The Undertooth (Gristlejaw, 20% a paid player, back every 30 minutes) is worth some 1,160 at a fair price, 208 at the shop: at most 460 g an hour (83 at the shop) for a player who never misses it.

### 4.6 Tests
The scenarios are the `it.todo` lines of `tests/beastlore`, `beasthooks`, `beasthearsay`, `beastui`, `beasttext` (A) and `beastdrops` (B). Those that carry the feature: no JSON of a page holds the id or name of a dark box, at any rank; a new game saves none of the three fields; an old save gets its credit once; two players on one kill each have their own page; a carrier can hold its unique, in solo and on the realm; adventurers never hold an `own` good.

**Accepted when** a new player's first kill opens a page and tells them so. After ten minutes in the Greenwood they can say what a wolf is good for without leaving the game. No unseen drop is named before its rank anywhere.
**Watch**: prices of cinder, frost_shard, hide, essence, coil_skin against §1.3; ledger `vendor` and `monster gold`; how many players open the Beasts half; ranks reached by hours played; whether Steeped pages cluster on one kind (then it pays too well).
**Not in this version**: books, a reward at the top, marks from tricks or tallies; pages for world bosses, rift bosses and the places' foes; adventurers with pages of their own; trail reading (skills-next.md C); new materials.
**If the night is short**: leave out the empty slots' tip and the 4 s badge. Never the boxes, the first-drop news or the credit for old saves.
