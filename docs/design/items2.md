# Items 2: everything wants something (game-designer, 2026-12-23)

Built on the programmer's audit (`npx vite-node scripts/items.ts`: 177 goods, 167 recipes, 42 kinds of beast) and on
monster-lore.md, loops.md, skills-next.md. **Every value below is final: type it, ask nothing.** The lead may cut rows; nobody adds any.

## 1. Intent
**The fantasy.** You put a wolf down and something is left that only a wolf leaves. A smith wants it, a tanner wants it, Kit
wants it round the neck. You split a pine and there is a limb in it that has been a bow for thirty years and only needs telling.
**Pillars** 3 (paths feed each other), 4 (loot that matters), 2, 1. **Owner**: items at every level that tie beasts, gathering, crafts and quests.
**Loops** (loops.md): draws on L1, L3, L4, L5, L11; feeds L2, L4, L7, L8, L9.

**What the audit says, and the answer**
| Today | Answer |
|---|---|
| 34 of 42 kinds of beast have no good of their own; four world bosses share one stone, five rift bosses one ember | **parts** (`pt_`) and **trophies** (`tr_`): one a kind, one a boss |
| Mining, Herbalism, Cultivation, Trapping: nothing new for 14 levels at a time | **finds** (`fd_`) at every node, warren and row; steady goods in wave 4 |
| Smithing 24-30, Leatherwork 9-15 and 23-30, Talismanry 8-15 and 24-30, Stonewright 4-15 and after 25: empty | **patterns**: named gear with one sure stat, placed exactly there |
| 43 recipes take nothing from another skill | no row here takes from fewer than two; most take from three |
| 99 goods no quest names; 24 curios only for a shelf; cinder and rime shards at the shop's floor | odd asks on the board, eight quests, old goods first in line for new rows |

**Five ideas, no more.** They are the whole machine; each wave after the first is rows.
1. **Parts.** Every kind leaves something of its own: rare, named, never needed to play, always wanted by two others.
2. **Finds.** Any harvest may turn up the odd one: about one in fifty, sure in the end.
3. **Tools of the hunt.** A smith's hook in the bags doubles the parts of its country. Hunters feed the smith, the smith feeds the hunters.
4. **Patterns.** Named gear from a part or a find, with one stat always the same. Plain gear stays cheaper, quicker and better for practice.
5. **Odd asks.** One notice in six on the Contract Board wants two or three of something strange, and pays.

### 1.1 The rules (wave 1 builds them; the format is the programmer's section)
| Rule | Value |
|---|---|
| Part, odds a paid kill | tier 1-2 0.06, tier 3 0.05, tier 4 0.045 unless the row says otherwise; quantity 1 |
| Bad luck | a count a good, kept with the player (`dry`, optional, mended on load): at the row's **Dry** number the next one is sure, then back to 0. A quest that waits on a good halves its Dry |
| Elites, camp leaders | three times the odds (today's rule for later rows), and count 5 for Dry |
| A share of a kill | odds and count by weight, as today's rows |
| Tool in the bags | doubles the odds of parts from beasts of its family (`zone` 1 to 4). Each part taken has 1 chance in 8 to use the tool up: "Your Paring Hook has done its work." |
| Find | rolled after a harvest, a catch or a reaped row, beside the curio, whatever the aim. Tier 1-2: 1 in 45, Dry 110. Rows 1 in 8, Dry 20. Warrens 1 in 12 a catch, Dry 30 |
| Adventurers | parts at a **quarter** of the odds, finds at the row's own rate. No Dry count. Tools double theirs too |
| **Own dice** | every new roll draws from a stream of its own (realm seed, who, good, running count), never `g.r` or `sim.r`: the next wave moves no old die |
| Pattern | the base and tier of its row, item level as any crafted piece (`craftedIlvl`), Uncommon at least; its first affix is the row's stat, at a talisman's strength (`virtueStrength`: 30% at the row's level, whole 20 levels above). Kept by Reforge, like a leather's `grain`. It is **not** a talisman (`virtue`): the stone rings do not open to it. Named as the row says |
| Lists | new goods stay out of the sim's random picks (`NO_ROLL`, `NO_START_ROLL`), new recipes out of the makers' four-row shortlist (`stockPlan`): §1.2 |
| `realm` rows | goods of the shared realm's own kinds, and rows that need them, are not listed in the solo game |

### 1.2 What the adventurers do
- **Hunters** sell parts, unless a maker's bid or their own craft wants one. They carry the tool of the country they hunt (§ wants of each wave).
- **Makers** do not stock for patterns by the shortlist (it crowded out smelting once, monster-lore.md §4.5). Instead each crafter keeps **one piece in mind**: the pattern of their best craft skill they can make whose parts are cheapest against what such a piece sells for; they bid for its parts and finds, at most 80% of that price shared by worth, one set at a time. Made, they wear it if it is better, else list it. The same slot serves the consumable rows, one in three visits.
- **Everybody** buys what §"wants" lists, only when one is on sale or their purse is five times its price, never above 1.5 times its worth, and uses it up as they do today's (tonics at a hunt's start, food in it, bait on the line).
- **They say so**, on the real thing only (bank in §2.7), at most one such line in 150 s.

### 1.3 What it must not do
A part never replaces a kind's trade good: hides, essence, cinders and shards keep their rows. No new food, tonic, hone or kit beats today's best of its tier in strength; it is cheaper, longer, or does what none did (walking speed, evasion). No row makes money over the shop counter (35% of worth). No row takes a rare thing the player cannot get again.

### 1.4 The four waves
| Wave | Levels | Goods | Rows | What the player notices |
|---|---|---|---|---|
| **1 A Use for the Whole Beast** | 1-29 | 45 | 49 + 2 wares | a wolf leaves a ruff, the pine leaves a bow, a hook doubles it all |
| **2 Ash and Snow** | 30-60 | 48 | 48 + 2 wares | the same up north, and a real hunger for cinders and shards |
| **3 Names Worth Saying** | all | 24 | 29 | every boss leaves its own thing; a lure calls an elite when *you* choose |
| **4 Long Afternoons** | 6-59 | 23 | 41 + 2 wares | new steady work at every node, a use for the second curio, motes that add up |

**Each skill, each band** (W = the wave that brings something new)
| Skill | 1-14 | 15-29 | 30-44 | 45+ |
|---|---|---|---|---|
| Combat | W1 parts, hook | W1 parts, gaff | W2, W3 | W2, W3 |
| Logging, Mining, Fishing, Herbalism | W1 (W4 mining, herbs) | W1 (W4) | W2, W4 | W2, W4 |
| Cultivation, Trapping | W1 | W1 | W2 | W2 |
| Smithing, Woodcraft, Leatherwork, Talismanry | W1 | W1, W3 | W2, W3, W4 | W2, W3, W4 |
| Cooking, Alchemy | W1 | W1 | W2, W4 | W2, W4 |
| Stonewright | W1 | W1 | W2 | W2, W4 |
| Kilncraft | W1 (13) | W1 (26) | W2 (31), W4 (38) | W2 (46), W4 (54) |
| Enchanting | W4 (8) | W4 (18, 28) | W4 (35) | W4 (50) |

**How to read the tables.** Icon: the emoji (`icon`), the icon kit's word (`look`, look2.md §1), the colour (`color`). Text: the good's `desc`, word for word. Hint: its `DROP_HINTS` line, shown in the notes before the good is seen. In a row, `2 a + 1 b` is what goes in. All rows make one unless said. "Realm" marks a `realm` row.

---

## 2. Wave 1: A Use for the Whole Beast (levels 1 to 29)
### 2.1 Parts
| Id | Name | T | Worth | Beast, odds, Dry | Icon | Text | Hint |
|---|---|---|---|---|---|---|---|
| `pt_slimepip` | Slime Pip | 1 | 8 | moss_slime 0.05, 50 | 🟢 `orb:flesh+moss` #7fcf5a | The seed at the middle of a Moss Slime. Everything else was only the wet around it. It stays warm for days. | The one hard thing in a soft beast. |
| `pt_boartusk` | Thornback Tusk | 1 | 12 | boar 0.06, 42 | 🦷 `horn:bone` #e6dcc0 | Worn to a chisel on one side. A boar sharpens it on the same root all its life. | It sharpens this on the same root all its life. |
| `pt_wolfruff` | Wolf's Ruff | 1 | 14 | wolf 0.06, 42 | 🧣 `hide:fur` #a8a8b0 | The thick of the neck, where the wind goes to give up. | The warmest part of it, and the last the wind gets to. |
| `pt_milktooth` | Whelp's Milk-Tooth | 1 | 10 | thicket_whelp 0.06, 42 | 🦷 `fang` #f4efdf | It would have lost it by spring. Small, and sharper than it has any right to be. | Small, white, and due to fall out by spring. |
| `pt_hedgetoken` | Hedge Token | 1 | 12 | bandit 0.07, 36 | 🪙 `coin/leaf` #c98a52 | Copper, stamped with a leaf. Hedge bandits pay each other in these, and cheat at that too. | What bandits pay other bandits with. |
| `pt_walkingknot` | Walking Knot | 1 | 16 | snagroot 0.06, 42 | 🪵 `root:wood+moss` #8a6a42 | A knot of root still trying to go somewhere. Leave it on a table and it is nearer the door by morning. | Put it down and it is not where you put it. |
| `pt_browplate` | Stonebrow Plate | 1 | 14 | Realm: stonebrow_ram 0.06, 42 | 🪨 `block:bone+crack` #b8b0a0 | A slab off a ram's forehead, dented by everything it ever disagreed with. | It keeps its arguments on the front of its head. |
| `pt_shellrim` | Snapper Shell-Rim | 1 | 13 | Realm: reedback_snapper 0.06, 42 | 🐚 `shell` #7d8a4a | The rim of a Reedback's shell. It rings dull, holds water, and does not know how to break. | The part it pulls everything else behind. |
| `pt_shinglespine` | Shingle Spine | 1 | 11 | Realm: shingle_urchin 0.07, 36 | 📍 `claw:bone` #7a5486 | As long as a finger and barbed the wrong way. The sea sharpens them for nothing. | One of many, and one is plenty in a foot. |
| `pt_toadstone` | Toadstone | 2 | 24 | toad 0.06, 42 | 🟤 `stone/ring` #a89a5a | A pebble it kept under its tongue, for company. Worn smooth by years of not saying anything. | It holds this in its mouth and will not discuss it. |
| `pt_unblinking` | Unblinking Eye | 2 | 30 | lurker 0.06, 42 | 👁️ `eye:glass` #9fe0a0 | Not an eye, quite: a bead of bog-glass that does an eye's work. It has never missed anything. | It watched you the whole way in with this. |
| `pt_nametin` | Husk's Name-Tin | 2 | 26 | husk 0.07, 36 | 🏷️ `sigil:metal/cross` #b0a88a | A tin tag, a name scratched on it, a hole for string. Somebody wore it so they could be sent home. | Somebody wanted to be sent home. |
| `pt_gulletstone` | Gullet Stone | 2 | 26 | mud_gulper 0.06, 42 | 🪨 `egg:stone` #6f6a55 | It swallows stones to grind its supper. After a few years the supper has ground the stone. | It chews with this, lower down than you would think. |
| `pt_springsinew` | Spring Sinew | 2 | 28 | fen_leaper 0.06, 42 | 🧵 `skein` #d8c8a0 | The long cord out of a Leaper's thigh. Tie it down before you turn your back on it. | What throws it at you. |
| `pt_tendingmoss` | Tending Moss | 2 | 26 | fen_tender 0.06, 42 | 🌿 `sprig+moss` #8fc878 | It creeps toward warmth and closes over whatever is torn. It does not mind whose. | It uses this on its friends. You could too. |
| `pt_hollintine` | Hollin Tine | 2 | 30 | Realm: hollin_stag 0.06, 42 | 🦌 `horn:bone+moss` #cdb48a | One point off a great rack, hard as horn and light as a promise. Holly grows on it, rootless. | It has more of these than it needs, and would argue. |
| `pt_lampdust` | Lampmoth Dust | 2 | 28 | Realm: lampmoth 0.06, 42 | ✨ `pouch:cloth/star` #ffe08a | Off the wing, where the light comes from. It shines brightest when it is lost. | It leaves this on your fingers, and your fingers glow. |

Old Rootgrubber, the one time he is woken, also leaves 2 `pt_boartusk`; Peatmaw 1 `pt_gulletstone`. (Bramblekite, Mossweaver and Siltcoil have goods of their own already.)

### 2.2 Finds
Adventurers: 1 in 160 a harvest (nodes), 1 in 40 a row reaped, 1 in 45 a catch.
| Id | Name | T | Worth | Where | Icon | Text | Hint |
|---|---|---|---|---|---|---|---|
| `fd_windbent` | Windbent Limb | 1 | 12 | tree_pine | 🪃 `horn:wood` #c09a62 | A limb the wind has been bending for thirty years. It is a bow already. It only wants telling. | Some pine boughs grow up stubborn. |
| `fd_verdigris` | Verdigris Bloom | 1 | 12 | rock_copper | 🟩 `flower:metal` #5fb89a | Copper that flowered in the dark. The green comes off on everything you own. | Copper goes to flower where nobody looks. |
| `fd_shoalroe` | Shoal Roe | 1 | 9 | fish_minnow | 🟠 `seeds:flesh` #f0a050 | A spoonful of tomorrow's minnows. They pop, if you are not careful, and if you are. | The shallows keep their savings somewhere. |
| `fd_latebud` | Late Bud | 1 | 11 | herb_dawnpetal | 🌷 `bell:petal` #f0c8a0 | A dawnpetal that never opened. All of its morning is still inside. | Not every dawnpetal gets up. |
| `fd_heartflint` | Heart Flint | 1 | 12 | crag_field | 🔺 `shard:stone+crack` #4a4a52 | A black heart in a plain grey stone. Knock it once and it has an edge; knock it twice and so has your thumb. | Plain stones have hearts, now and then. |
| `fd_rootrunner` | Hearthroot Runner | 1 | 10 | crop_hearthroot, reaped | 🧶 `skein:bark` #b06a4a | A runner as long as a room and as thin as string. It is string. Field hands have never bought any. | What a hearthroot does when it wants to be elsewhere. |
| `fd_hogtruffle` | Hog Truffle | 1 | 14 | warren_thistlehog | 🍄 `mushroom:bark` #5a4032 | Dug up by a thistlehog and hardly chewed. It smells like the whole wood in one breath. | A thistlehog digs for more than safety. |
| `fd_stormoak` | Storm-Killed Oak | 2 | 26 | tree_oak | ⚡ `log/bolt` #6a4a34 | The lightning went down it and never came out. Hold it on a damp evening and your hair lifts. | Something once struck an oak and stayed. |
| `fd_ironrose` | Iron Rose | 2 | 28 | rock_iron | 🌹 `flower:metal` #7c5a5a | Thin dark blades of ore, grown into a flower with nobody there to see. It cuts like one, too. | Iron has one tender habit. |
| `fd_caddis` | Caddis Jewel | 2 | 26 | fish_trout | 💎 `gem+gilt` #c8b45a | A river grub's house: gold flecks and garnets, glued up by something the size of a fingernail. | Under the stones of the run, someone small is building. |
| `fd_sundew` | Mire Sundew | 2 | 24 | herb_mirewort | 🌺 `sprig:petal/drop` #d85a6a | A red leaf that closes on your thumb and thinks about it. | Mirewort has a neighbour that bites. |
| `fd_fernslate` | Fern Slate | 2 | 26 | crag_slate | 🌿 `block:stone/leaf` #5a6a72 | Split the slate and there is a fern in it, every leaf. Nothing like it grows in the fen now. | Slate is an old book. Open the right page. |
| `fd_peatnut` | Peat Nut | 2 | 24 | warren_mirevole | 🌰 `seeds:wood` #6a4a2a | Buried by a mirevole and forgotten for a hundred years. Sweet as smoke. | Voles hide more than they remember. |
| `fd_moonmalt` | Moon-Sprouted Barley | 2 | 22 | crop_moonbarley, reaped | 🌾 `grain/moon` #e8e0b8 | It sprouted in the ear on a bright night, all by itself. A brewer would call it halfway done. | On a bright enough night, barley cannot wait. |

### 2.3 Tools and made goods
| Id | Name | T | Worth | What it does | Icon | Text |
|---|---|---|---|---|---|---|
| `tool_paringhook` | Paring Hook | 1 | 48 | tool, family 1 | 🪝 `hook:metal` #c98a52 | Tusk for a grip, flint for a bite. Carry it, and the beasts of woods and shore leave twice as many parts worth having. It wears out in the end. |
| `tool_reedgaff` | Reed Gaff | 2 | 100 | tool, family 2 | 🪝 `hook:wood` #8a9a62 | Long enough that you need not get in after it. Carry it, and the beasts of the fen leave twice as many parts worth having. It wears out in the end. |
| `pot_restless` | Restless Draught | 1 | 44 | buff moveSpeed 8, 600 s | 🧪 `flask/wave` #b8c87a | Shavings of a knot that would rather be elsewhere. For ten minutes, so would you. |
| `pot_sundew` | Sundew Philter | 2 | 76 | buff evasion 6, 600 s | 🧪 `flask/eye` #e06a7a | You flinch before you know why, and you are right to. |
| `pot_smallale` | Vale Small Ale | 2 | 40 | buff regen 8, 600 s | 🍺 `cup:wood/drop` #d8a850 | Too weak to sing on, strong enough to stand up again. |
| `food_truffleroot` | Truffled Hearthroot | 1 | 19 | heal 75 | 🍠 `bowl/leaf` #b0603a | One truffle, shaved thin, and the whole pot thinks it is a feast. Restores health. |
| `food_roecake` | Roe Cakes | 1 | 17 | heal 80 | 🍘 `cake` #f0b060 | Perch and roe, patted flat and fried until they pop. Restores health. |
| `food_voleparcel` | Peat-Nut Parcel | 2 | 37 | heal 150 | 🥟 `pie:leaf` #7a6a3a | Haunch and nut, wrapped in a leaf and forgotten in the ashes on purpose. Restores health. |
| `hone_flint` | Flint Hone | 1 | 30 | edge 6, 480 s | 🪨 `hone/bolt` #5a5a64 | A flint set in fieldstone. It draws a thin, spiteful edge: +6% damage for 8 minutes, twice that against elites and bosses. |
| `cup_ferntile` | Fern Tile | 2 | 130 | buff xpGain 5, 1200 s; its button says "Study" | 🔲 `sigil:stone/leaf+gilt` #6a7a82 | A leaf older than the fen, framed in slate. Look at it a while, and small things begin to seem worth learning. |
| `snare_rootcord` | Rootcord Snare | 1 | 54 | snare kit: speed 1.3, cap 13, uses 45, rare 1.1 | 🪤 `snare:bark` #a87a52 | A limb that wants to be straight and a cord that will not let it. Set it at a warren: fills 30% faster and holds 13 catches. Wears out after 45. |
| `bait_peatmash` | Peat-Nut Mash | 2 | 22 | bait: catches 5, extra 0.42, rare 3.5 | 🥣 `bowl:crust` #6a4a32 | It smells of last autumn. Baits a snare for 5 catches: often an extra good, and rare critters come far more often. |
| `ware_pocketstove` | Pocket Stove | 1 | 13 | buff gatherSpeed 8, 600 s; button "Light" | 🏺 `jar:clay/flame` #c4683f | A clay box the size of a fist, with a slime's warm pip shut up inside. Hands that are warm work faster. |
| `ware_fenlamp` | Fen Lamp | 2 | 32 | buff evasion 4, 900 s; button "Light" | 🏮 `candle:clay/drop` #a8d0b0 | Blue clay, and a smear of musk that glows when it is frightened. If it flares, move. |

New `SNARE_KITS` and `BAITS` entries go at the **end** of their lists (they are read by place).

### 2.4 Patterns (named gear, one sure stat)
| Id | Bench, skill, level | In | Makes | Sure stat | XP, s |
|---|---|---|---|---|---|
| `pat_windbow` | workbench, woodcraft 10 | 2 plank_pine + 1 fd_windbent + 1 fd_rootrunner | bow 1, "Windbent Bow" | atkSpeed | 80, 3.4 |
| `pat_rimbuckler` | Realm: workbench, woodcraft 11 | 2 plank_pine + 2 pt_shellrim | shield 1, "Reedback Buckler" | hp | 90, 3.4 |
| `pat_tuskaxe` | forge, smithing 11 | 3 bar_copper + 2 pt_boartusk | axe 1, "Tuskbeard Axe" | critDmg | 120, 3.4 |
| `pat_ruffhood` | tannery, leatherwork 12 | 2 leather_barktan + 1 pt_wolfruff + 1 fd_rootrunner | lth_hood 1, "Wolfruff Hood" | regen | 100, 3.4 |
| `pat_knotstaff` | workbench, woodcraft 13 | 2 plank_pine + 2 pt_walkingknot | staff 1, "Walking-Knot Staff" | dmgPct | 95, 3.4 |
| `pat_browshield` | Realm: workbench, woodcraft 14 | 2 plank_pine + 2 pt_browplate | shield 1, "Stonebrow Shield" | armor | 100, 3.4 |
| `pat_tokenhelm` | forge, smithing 14 | 2 bar_copper + 2 pt_hedgetoken + 1 fd_verdigris | helm 1, "Hedge-King's Helm" | goldFind | 115, 3.4 |
| `pat_cobbleshield` | workbench, woodcraft 24 | 3 plank_oak + 2 pt_gulletstone | shield 2, "Cobbled Shield" | armor | 290, 3.4 |
| `pat_tincuirass` | forge, smithing 25 | 4 bar_iron + 3 pt_nametin | cuirass 2, "Hundred-Name Cuirass" | hp | 430, 3.6 |
| `pat_springbow` | workbench, woodcraft 26 | 2 plank_oak + 1 pt_springsinew + 1 fd_stormoak | bow 2, "Leaper's Bow" | critDmg | 230, 3.4 |
| `pat_toadtreads` | tannery, leatherwork 26 | 3 leather_miretan + 1 pt_toadstone + 1 fd_sundew | lth_boots 2, "Fenwalker's Treads" | gatherSpeed | 310, 3.4 |
| `pat_rosesword` | forge, smithing 27 | 2 bar_iron + 1 fd_ironrose + 1 fd_caddis | sword 2, "Iron Rose" | crit | 250, 3.4 |
| `pat_stormstaff` | workbench, woodcraft 28 | 1 plank_oak + 2 fd_stormoak + 1 pt_unblinking | staff 2, "Storm-Killed Staff" | dmgPct | 250, 3.4 |

Talismans (rows of `TALISMANS`, station lodge, 3 s): the stat is their **virtue**.
| Id | Name | Base, tier, level | In | Virtue | XP | Trophy line |
|---|---|---|---|---|---|---|
| `tal_shingle` | Shingle Band | Realm: ring 1, 10 | 2 pt_shinglespine + 1 ore_copper | lifeOnHit | 85 | Two spines bent round raw copper: it takes a little back each time. |
| `tal_milktooth` | Milk-Tooth Band | ring 1, 11 | 2 pt_milktooth + 1 ore_copper | crit | 90 | A whelp's first teeth in raw copper: small bites, well placed. |
| `tal_greeneye` | Green Eye Locket | amulet 1, 13 | 1 fd_verdigris + 1 pt_slimepip + 1 ore_copper | regen | 100 | A warm pip under a green bloom: it keeps a small life going, and now that life is yours. |
| `tal_silverspine` | Silverspine Pendant | amulet 2, 17 | 2 trap_silverquill + 1 ore_iron | crit | 190 | Two silver quills crossed on iron: they ring when there is an opening. |
| `tal_toadstone` | Toadstone Band | ring 2, 22 | 2 pt_toadstone + 1 ore_iron | goldFind | 220 | Two toadstones, kept for company: coins seem to want some too. |
| `tal_lampmoth` | Lampmoth Locket | Realm: amulet 2, 23 | 2 pt_lampdust + 1 ore_iron | xpGain | 230 | Wing-dust under glass-clear horn: you see the lesson before it lands. |
| `tal_hollintine` | Hollin Pendant | Realm: amulet 2, 25 | 2 pt_hollintine + 1 ore_iron | moveSpeed | 250 | Two tines, still pointing at the next hill. |
| `tal_mistpearl` | Mistpearl Band | ring 2, 26 | 2 sn_mistpearl + 1 ore_iron | regen | 260 | Two pearls the Greyrun left: always damp, always mending. |
| `tal_caddis` | Caddis Pendant | amulet 2, 27 | 2 fd_caddis + 1 pt_unblinking + 1 ore_iron | magicFind | 290 | A grub's jewels round an eye that misses nothing: neither will you. |

### 2.5 Other rows
| Id | Bench, skill, level | In | Out | XP, s | Label |
|---|---|---|---|---|---|
| `forge_paringhook` | forge, smithing 9 | 1 bar_copper + 1 pt_boartusk + 1 fd_heartflint | 1 tool_paringhook | 70, 2.8 | Forge a paring hook |
| `wood_reedgaff` | workbench, woodcraft 23 | 1 plank_oak + 1 pt_springsinew + 1 fd_stormoak | 1 tool_reedgaff | 160, 2.8 | Haft a reed gaff |
| `wood_gaff_tine` | Realm: workbench, woodcraft 23 | 1 plank_oak + 1 pt_hollintine + 1 fd_stormoak | 1 tool_reedgaff | 160, 2.8 | Haft a gaff on a hollin tine |
| `cook_roemash` | hearth, cooking 9 | 1 fd_shoalroe + 1 crop_hearthroot | 3 bait_rootmash | 30, 1.8 | Stretch a mash with roe |
| `cook_truffleroot` | hearth, cooking 9 | 2 crop_hearthroot + 1 fd_hogtruffle | 2 food_truffleroot | 48, 2 | Shave a truffle over hearthroot |
| `mason_hone_flint` | yard, stonewright 9 | 1 blk_field + 1 fd_heartflint | 1 hone_flint | 46, 2.4 | Set a flint hone |
| `tan_wrap_ruff` | tannery, leatherwork 10 | 1 pt_wolfruff + 1 resin_pine + 1 fd_rootrunner | 1 kit_mend_0 | 44, 2.2 | Wind a ruff wrap |
| `brew_rimguard` | Realm: alembic, alchemy 11 | 1 pt_shellrim + 2 herb_dawnpetal | 1 pot_quillguard | 60, 2.4 | Simmer a shell-rim tonic |
| `brew_latehand` | alembic, alchemy 11 | 1 fd_latebud + 1 herb_dawnpetal | 1 pot_swift | 40, 2.4 | Steep a late bud |
| `wood_snare_spine` | Realm: workbench, woodcraft 7 | 1 plank_pine + 1 pt_shinglespine + 1 fd_rootrunner | 1 snare_braided | 42, 2.2 | Barb a snare with a spine |
| `mason_hone_brow` | Realm: yard, stonewright 12 | 1 blk_field + 1 pt_browplate | 1 hone_flint | 54, 2.4 | Split a brow-plate hone |
| `cook_roecake` | hearth, cooking 13 | 1 fd_shoalroe + 2 fish_perch + 1 pt_slimepip | 2 food_roecake | 60, 2 | Fry roe cakes |
| `cook_roecake_egg` | hearth, cooking 13 | 1 fd_shoalroe + 1 croft_egg + 1 fish_perch | 2 food_roecake | 60, 2 | Bind roe cakes with an egg |
| `brew_restless` | alembic, alchemy 13 | 1 pt_walkingknot + 1 fd_latebud + 1 herb_dawnpetal | 1 pot_restless | 74, 2.6 | Brew a restless draught |
| `wood_snare_rootcord` | workbench, woodcraft 14 | 1 fd_windbent + 2 fd_rootrunner + 1 pt_milktooth | 1 snare_rootcord | 76, 2.4 | Bend a rootcord snare |
| `wood_taper_wax` | workbench, woodcraft 14 | 2 beeswax + 1 log_pine | 2 gift_taper | 50, 1.8 | Roll wax tapers |
| `mason_hone_glass` | yard, stonewright 13 | 1 sn_kilnglass + 1 blk_field | 2 hone_flint | 70, 2.4 | Bed kilnglass in fieldstone |
| `cook_peatmash` | hearth, cooking 18 | 1 fd_peatnut + 2 crop_hearthroot | 2 bait_peatmash | 60, 2 | Pound a peat-nut mash |
| `mason_hone_gullet` | yard, stonewright 21 | 1 blk_slate + 1 pt_gulletstone + 1 hide | 2 hone_slate | 120, 2.6 | Cut hones on a gullet stone |
| `cook_maltpie` | hearth, cooking 21 | 1 fd_moonmalt + 1 crop_moonbarley | 1 food_harvestpie | 100, 2.2 | Bake a malt-crust pie |
| `brew_tendingmoss` | alembic, alchemy 21 | 1 pt_tendingmoss + 2 herb_mirewort | 2 pot_heal_2 | 90, 2.4 | Steep tending moss |
| `cook_voleparcel` | hearth, cooking 24 | 1 trap_mirevole + 1 fd_peatnut + 1 herb_mirewort | 2 food_voleparcel | 120, 2.4 | Fold peat-nut parcels |
| `brew_sundew` | alembic, alchemy 24 | 1 fd_sundew + 1 pt_toadstone + 1 herb_mirewort | 1 pot_sundew | 125, 2.8 | Press a sundew philter |
| `forge_kit_rose` | forge, smithing 24 | 1 fd_ironrose + 1 bar_iron + 2 hide | 2 kit_mend_1 | 150, 2.6 | Break an iron rose for rivets |
| `tan_kit_moss` | tannery, leatherwork 24 | 1 leather_miretan + 1 pt_tendingmoss + 1 hide | 2 kit_mend_2 | 140, 2.6 | Line a roll with tending moss |
| `cook_smallale` | hearth, cooking 26 | 1 fd_moonmalt + 2 crop_moonbarley | 2 pot_smallale | 130, 3 | Draw off a small ale |
| `mason_ferntile` | yard, stonewright 26 | 3 fd_fernslate + 1 blk_slate | 1 cup_ferntile | 170, 3 | Frame a fern |

**Changed**: `brew_rootmend` makes **2** `pot_heal_1` (it lost value: 23 in, 16 out).
**Kiln** (`WARES`): `ware_pocketstove`, level 13, 12 clay_red + 6 pt_slimepip, orange, 50 s, xp 56, bank 6. `ware_fenlamp`, level 26, 8 clay_blue + 1 trap_lanternmusk + 4 resin_pine, straw, 60 s, xp 100, bank 8. (The musk has one use today.)

### 2.6 Odd asks, wants, quests
**Odd asks** (`ODD_ASKS`): when the board pins a notice, one in six (own dice) is one of these, for the Combat band of its players: 2 or 3 of the good (3 to 6 when worth under 12), at today's pay (1.2 to 1.45 times), today's xp (half the good's worth each, in the skill named), standing as today. One open at a time. Adventurers fill them too.
| Good | Who, skill | The notice's reason |
|---|---|---|
| pt_hedgetoken | wardens, combat | to count how many are out there |
| pt_walkingknot | haldric, combat | for a barrel that comes when it is called |
| pt_slimepip | wynna, combat | to keep a lamp's oil from freezing |
| pt_wolfruff | quartermaster, combat | for the men on the north wall |
| fd_windbent | haldric, logging | for hoops that are round already |
| fd_verdigris | pell, mining | for green ink |
| fd_hogtruffle | ressa, trapping | and no questions about the soup |
| pt_shellrim (realm) | ressa, combat | for bowls the drovers cannot break |
| pt_nametin | pell, combat | to be read out, and written down |
| pt_tendingmoss | wynna, combat | for a burn that will not close |
| pt_lampdust (realm) | wynna, combat | to light the lamp nobody can reach |
| fd_ironrose | bellfounders, mining | for the lip of a new bell |
| fd_fernslate | pell, stonewright | for a book with no other copies |
| fd_moonmalt | ressa, cultivation | before the brewer hears of it |

**Wants** (who buys one, and when): `tool_paringhook` fighters 8-22, purse 250. `tool_reedgaff` fighters 20-34, purse 600. `pot_restless` hunters and casuals 8-24, purse 300. `pot_sundew` fighters 20-36, purse 700. `pot_smallale` anybody of total level 30, purse 250. `food_truffleroot` 2, fighters under 16, purse 90. `food_roecake` 2, fighters 8-22, purse 150. `food_voleparcel` 2, fighters 18-32, purse 300, one visit in three in place of jerky. `hone_flint` hunters 10-20, purse 400, when one is on sale, in place of the fieldstone one. `cup_ferntile` gatherers and crafters of total level 60, purse 1,200. `snare_rootcord` Trapping 8-15. `bait_peatmash` 3, Trapping 15-29. `ware_pocketstove` gatherers, purse 120. `ware_fenlamp` fighters 16-32, purse 350.

**Two quests** (`src/data/questitems.ts`, spread into `QUESTS` as `WEB_QUESTS` is; `C` is the usual `CHEST_LINE`)

`q_hook_by_the_door`, chain. Title "The Hook by the Door". Giver `{ person: 'smith', station: 'forge' }`, found "Found at the Forge, with Hilde Toll". Zones 0, 1. Band 6-14, offerAt 6. Needs skill smithing 9. Gloss: "Hilde Toll: the town's smith.", "Kit Arley: the town's courier.", C.
- Clue: `Hilde nods at a bare nail by the door. "There was a hook on that. It takes a tusk or a ruff off a beast and leaves it fit to use. You swing, I skin, that was the arrangement, and then my knees went. Make your own. Then find Kit something warm for the neck."`
- Nudge 1: `A tusk comes off a Thornback Boar, and your notes on boars say so once you have seen one. The flint hides in a Fieldstone Crag. Keep at it: neither can hide for ever.`
- Nudge 2: `1 Copper Bar, 1 Thornback Tusk and 1 Heart Flint make a Paring Hook at the Forge. Carry it while you hunt Grey Wolves for a Wolf's Ruff, then stand by the Contract Board and hand it to Kit from this book.`

| Step | sys | Goal | Mark |
|---|---|---|---|
| Take a Thornback Tusk from a boar. | combat | have pt_boartusk 1 | zone |
| Find a Heart Flint in a Fieldstone Crag. | crag | have fd_heartflint 1 | zone |
| Forge a Paring Hook. | forge | act craft tool_paringhook 1 | station forge |
| Take a Wolf's Ruff, and hand it to Kit. | adventurers | act give pt_wolfruff 1, extra courier | station contracts |

- Reward: 90 gold, smithing 260, small chest. Journal: `The nail by Hilde's door is still bare. She says she likes it that way, it gives people ideas. Kit has not taken the ruff off since, indoors or out, and answers to "wolf".`

`q_names_in_tin`, chain. Title "Names in Tin". Giver `{ person: 'registrar', station: 'guildhall' }`, found "Found at Highside, with Archivist Pell". Zones 0, 2. Band 19-29, offerAt 19. Gloss: "Archivist Pell: keeper of the town's records.", C.
- Clue: `Pell turns a tin tag to the light. "Husks wear these. Somebody scratched a name on each, so that its owner could be sent home, and then nobody was sent. I cannot send them. I can read them out, and cut them where rain will not reach. Four, if you can bear it. And slate."`
- Nudge 1: `Rotting Husks walk the Mirefen, and one in a while still has its tag. An elite is three times as likely to. The slate must be dressed square: the Mason's Yard does that, or the Trading Post sells it.`
- Nudge 2: `Gather 4 Husk's Name-Tins and 2 Slate Blocks. Hand Archivist Pell the blocks first, then the tins, standing where the guilds sign in.`
- Gloss also: "Elite: a stronger beast with a name and a glow."

| Step | sys | Goal | Mark |
|---|---|---|---|
| Bring home 4 Husk's Name-Tins. | combat | have pt_nametin 4 | zone |
| Have 2 Slate Blocks ready to cut. | yard | have blk_slate 2 | station yard |
| Hand Pell the 2 Slate Blocks. | adventurers | act give blk_slate 2, extra registrar | station guildhall |
| Hand Pell the 4 Name-Tins. | adventurers | act give pt_nametin 4, extra registrar | station guildhall |

- Reward: 380 gold, stonewright 700, combat 500, chest, title "Reader of Tins". Journal: `Pell read them out from the top of the stairs, to nobody. By the third name the street had stopped to listen. The fourth had sold ribbons. An old man at the back took off his hat, and put his hand on the slate.`

### 2.7 Words (adventurers, on the real thing only)
- A part found: `a {part}, off a {beast}. somebody will want that` / `finally got a {part}. {beast} number I stopped counting` / `{part}! straight to the Trading Post before I grow fond of it` / `do smiths still ask for a {part}? asking for a friend. the friend is me`
- A find: `split one open and there was a {find} in it` / `{find}, just lying there. well, not lying. I had to work for it` / `my gran had a {find} on the shelf. now I have two`
- A pattern made: `made a {gear} today. it has a look about it` / `{gear}, done. do not ask what is in the grip`
- A tool worn out: `there goes my {tool}. it had a good run` / `{tool} finally gave up. so did my thumb, nearly`

### 2.8 Economy
- **In**: an hour's hunt gains 8% in tiers 1-2 bare-handed, 17% with the tool, before the tool's cost (some 5%). Gathering gains 5 to 7% in finds. No new coin but the shop's 35% on what nobody buys.
- **Out**: parts, bars, planks, leathers and herbs into gear worn and mended; the odd ask's pay stands in the place of a plain ask, not on top. Two quests: 470 gold once a player, for about 230 of goods.
- **Prices that should move**: hides, copper and iron bars, slate blocks up a little (new buyers); essence and herbs not at all. Musk and silver quills off the floor.

### 2.9 Tickets
| Ticket | Who | Files | What |
|---|---|---|---|
| 1a | gameplay-programmer | the format, `src/game/*` hooks | §1.1, §1.2: parts and Dry, finds, tools, patterns, odd asks, wants, own dice |
| 1b | data-clerk | the goods and rows, in the programmer's format | §2.1 to §2.5 as they stand |
| 1c | data-clerk | `questitems.ts`, the chat bank | §2.6, §2.7, word for word |
| 1d | technical-artist | `src/render/icons/shapes.ts` | the shapes the kit lacks (last section); until then the emoji stands in |
| 1e | qa-tester | tests | below |

**Tests**: every id in a row exists; every good has a source and two uses (a row, an ask, a quest or its own effect); no row makes less than it takes, none over 1.9 times; nothing gains over the counter; a part is sure at its Dry number, and the count survives a save; a tool doubles and wears out; an old save loads with none of the new fields; a pattern always has its stat and keeps it through Reforge; an adventurer finds, sells, buys and makes one of each family within two simulated days; the dice of the old rows do not move when a row is added; no `realm` row shows in solo; questtext.test.ts passes.

---

## Shapes the icon kit lacks
- `hook`: a curved blade or barb on a straight grip, point up right (default material `metal`; a tool's grip takes the row's colour). For the tools of the hunt.
