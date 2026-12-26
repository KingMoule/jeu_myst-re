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

**After the critics** (two readers, trial realms solo and shared). What pulled apart, and what was chosen:
- *Camp parts at 0.25* against *a part is worth 2 gold a tier a kill at most*: the odds win. Camp kinds are met a dozen times an hour, so the cap for them is 9 gold a tier, and it is the hour that is measured (§6).
- *Patterns valued at 1.8 times their goods* against *makers must not bleed gold*: the value stands, with one unsold piece of a pattern at a time a maker.
- *Crews roll camp parts* against *adventurers have a quarter of the odds*: whole odds, but one roll a beast for the whole crew, not one each.
- *Every row must pay a maker* against *the two flux rows*: those stay thin on purpose. They are worth making only while cinders or shards are cheap.

**Five ideas, no more.** They are the whole machine; each wave after the first is rows.
1. **Parts.** Every kind leaves something of its own: rare, named, never needed to play, always wanted by two others.
2. **Finds.** Any harvest may turn up the odd one: about one in fifty, sure in the end.
3. **Tools of the hunt.** A smith's hook in the bags doubles the parts of its country. Hunters feed the smith, the smith feeds the hunters.
4. **Patterns.** Named gear from a part or a find, with one stat always the same. Plain gear stays cheaper, quicker and better for practice.
5. **Odd asks.** One notice in six on the Contract Board wants two or three of something strange, and pays.

### 1.1 The rules (wave 1 builds them; the format is the programmer's section)
| Rule | Value |
|---|---|
| Part, odds a paid kill | tier 1-2 0.06, tier 3 0.05, tier 4 0.045 unless the row says otherwise; quantity 1. **Kinds met only in camps: 0.25, Dry 10** (a dozen such kills an hour, not hundreds), so the rule of 2 gold a tier a kill becomes 9 for them |
| Bad luck | a count a good, kept with the player (`dry`, optional, mended on load): at the row's **Dry** number the next one is sure, then back to 0. A quest that waits on a good halves its Dry |
| Elites, camp leaders | three times the odds (today's rule for later rows), and count 5 for Dry |
| A share of a kill | odds and count by weight, as today's rows |
| Tool in the bags | doubles the odds of parts from beasts of its family (`zone` 1 to 4). Each part taken has 1 chance in 20 to use the tool up (some 20 parts, 10 of them extra: worth two and a half times its price): "Your Paring Hook has done its work." |
| Find | rolled after a harvest, a catch or a reaped row, beside the curio, whatever the aim. Tier 1-2: 1 in 45, Dry 110. Rows 1 in 8, Dry 20. Warrens 1 in 12 a catch, Dry 30 |
| Adventurers | parts at a **quarter** of the odds, finds at the row's own rate, unless the row says otherwise (`agents`). No Dry count. Tools double theirs too |
| **Crews and camps** | nobody hunts a camp's own kinds while the player is away, so their parts would never reach the market. When a camp is cleared by adventurers, now or in the coarse catch-up, **each of its beasts rolls its part once, at the player's odds, for one of the crew** picked by share. A camp a player shared in: the player rolls their kills as always, the crew's roll covers only the beasts they felled |
| Gated finds | a find may ask a skill level (`level` on its source): below it no roll and no count. Trapping: Hog Truffle 8, Peat Nut 22, Fox's Larder 34, Rimeowl Pellet 50. Cultivation: Gourd Snow 46. Nothing is named beforehand; on reaching the level, one line: "Your snares reach a little deeper than they did." (rows: "You see more in a row than you did.") |
| Rows worth making | what comes out is worth at least 1.3 times what goes in. Makers stop at 80% of the sale, so a row under 1.25 is never made |
| **Own dice** | every new roll draws from a stream of its own (realm seed, who, good, running count), never `g.r` or `sim.r`: the next wave moves no old die |
| Pattern | the base and tier of its row, item level as any crafted piece (`craftedIlvl`), Uncommon at least; its first affix is the row's stat, at a talisman's strength (`virtueStrength`: 30% at the row's level, whole 20 levels above). Kept by Reforge, like a leather's `grain`. It is **not** a talisman (`virtue`): the stone rings do not open to it. Named as the row says |
| Lists | new goods stay out of the sim's random picks (`NO_ROLL`, `NO_START_ROLL`), new recipes out of the makers' four-row shortlist (`stockPlan`): §1.2 |
| `realm` rows | goods of the shared realm's own kinds, and rows that need them, are not listed in the solo game. The other way round, a new good whose every source is closed on the realm joins `absentGoods`, read off the tables, and so do rows, asks and quests that need it |

### 1.2 What the adventurers do
- **Hunters** sell parts, unless a maker's bid or their own craft wants one. They carry the tool of the country they hunt (§ wants of each wave).
- **Makers** do not stock for patterns by the shortlist (it crowded out smelting once, monster-lore.md §4.5). Instead each crafter keeps **one piece in mind**: the pattern they can make whose goods are cheapest today against its value. **A pattern's value is 1.8 times the worth of what goes in** (new goods and old alike at their table worth), not the sale price of a plain piece. They bid for the parts and finds at up to 80% of that value, shared by worth, one set at a time; older goods they buy as they always do, at about their worth. Made, they wear it if it is better, else list it at its value, and the price comes down as any listing's. **No second piece of a pattern while one of theirs is unsold**: a pattern nobody buys costs its maker once. The same slot serves the consumable rows, one time in three. (Wave 4's steady goods do not use this slot: §5.1.)
- **Everybody** buys what §"wants" lists, only when one is on sale or their purse is five times its price, never above 1.5 times its worth, and uses it up as they do today's (tonics at a hunt's start, food in it, bait on the line).
- **They say so**, on the real thing only (bank in §2.7), at most one such line in 150 s.

### 1.3 What it must not do
A part never replaces a kind's trade good: hides, essence, cinders and shards keep their rows. No new food, tonic, hone or kit beats today's best of its tier in strength; it is cheaper, longer, or does what none did (walking speed, evasion). No row makes money over the shop counter (35% of worth). No row takes a rare thing the player cannot get again.

### 1.4 The four waves
| Wave | Levels | Goods | Rows | What the player notices |
|---|---|---|---|---|
| **1 A Use for the Whole Beast** | 1-29 | 45 | 46 + 2 wares | a wolf leaves a ruff, the pine leaves a bow, a hook doubles it all |
| **2 Ash and Snow** | 30-60 | 46 | 54 + 2 wares | the same up north, and a real hunger for cinders and shards |
| **3 Names Worth Saying** | all | 24 | 30 | every boss leaves its own thing; a lure calls an elite when *you* choose |
| **4 Long Afternoons** | 8-58 | 20 | 35 + 2 wares, 12 aims | new steady work at nearly every node, a use for the second curio, motes that add up |

**Each skill, each band** (W = the wave that brings something new)
| Skill | 1-14 | 15-29 | 30-44 | 45+ |
|---|---|---|---|---|
| Combat | W1 parts, hook | W1 parts, gaff | W2, W3 | W2, W3 |
| Logging, Mining, Fishing, Herbalism | W1 (W4 mining, herbs) | W1 (W4 mining, herbs) | W2, W4 | W2, W4 |
| Cultivation, Trapping | W1 (trapping at 8) | W1 (22) | W2 (37) | W2 (52) |
| Smithing, Woodcraft, Leatherwork, Talismanry | W1 | W1, W3, W4 | W2, W3, W4 | W2, W3, W4 |
| Cooking, Alchemy | W1 | W1 | W2, W4 | W2, W4 |
| Stonewright | W1 | W1 | W2 | W2, W4 |
| Kilncraft | W1 (13) | W1 (26) | W2 (31), W4 (38) | W2 (46), W4 (54) |
| Enchanting | W4 (8) | W4 (18, 28) | W4 (35) | W4 (50) |

**How to read the tables.** Icon: the emoji (`icon`), the icon kit's word (`look`, look2.md §1), the colour (`color`). Text: the good's `desc`, word for word. Hint: the motto of the good's article **once it has been found**, and shown nowhere before (wiki.md §2.3: nothing not yet found is named, drawn or hinted at). In a row, `2 a + 1 b` is what goes in. All rows make one unless said. "Realm" marks a `realm` row.

---

## 2. Wave 1: A Use for the Whole Beast (levels 1 to 29)
### 2.1 Parts
| Id | Name | T | Worth | Beast, odds, Dry | Icon | Text | Hint |
|---|---|---|---|---|---|---|---|
| `pt_slimepip` | Slime Pip | 1 | 8 | moss_slime 0.05, 50 | 🟢 `orb:flesh+moss` #7fcf5a | The seed at the middle of a Moss Slime. Everything else was only the wet around it. It stays warm for days. | The one hard thing in a soft beast. |
| `pt_boartusk` | Thornback Tusk | 1 | 12 | boar 0.06, 42 | 🦷 `horn:bone` #e6dcc0 | Worn to a chisel on one side. A boar sharpens it on the same root all its life. | It sharpens this on the same root all its life. |
| `pt_wolfruff` | Wolf's Ruff | 1 | 14 | wolf 0.06, 42 | 🧣 `lock` #a8a8b0 | The thick of the neck, where the wind goes to give up. | The warmest part of it, and the last the wind gets to. |
| `pt_milktooth` | Whelp's Milk-Tooth | 1 | 10 | thicket_whelp (camps) 0.12, 20 | 🦷 `fang` #f4efdf | It would have lost it by spring. Small, and sharper than it has any right to be. | Small, white, and due to fall out by spring. |
| `pt_hedgetoken` | Hedge Token | 1 | 12 | bandit 0.07, 36 | 🪙 `coin/leaf` #c98a52 | Copper, stamped with a leaf. Hedge bandits pay each other in these, and cheat at that too. | What bandits pay other bandits with. |
| `pt_walkingknot` | Walking Knot | 1 | 16 | snagroot 0.06, 42 | 🪵 `root:wood+moss` #8a6a42 | A knot of root still trying to go somewhere. Leave it on a table and it is nearer the door by morning. | Put it down and it is not where you put it. |
| `pt_browplate` | Stonebrow Plate | 1 | 14 | Realm: stonebrow_ram 0.06, 42 | 🪨 `block:bone+crack` #b8b0a0 | A slab off a ram's forehead, dented by everything it ever disagreed with. | It keeps its arguments on the front of its head. |
| `pt_shellrim` | Snapper Shell-Rim | 1 | 13 | Realm: reedback_snapper 0.06, 42 | 🐚 `shell` #7d8a4a | The rim of a Reedback's shell. It rings dull, holds water, and does not know how to break. | The part it pulls everything else behind. |
| `pt_shinglespine` | Shingle Spine | 1 | 11 | Realm: shingle_urchin 0.07, 36 | 📍 `claw:bone` #7a5486 | As long as a finger and barbed the wrong way. The sea sharpens them for nothing. | One of many, and one is plenty in a foot. |
| `pt_toadstone` | Toadstone | 2 | 24 | toad 0.06, 42 | 🟤 `stone/ring` #a89a5a | A pebble it kept under its tongue, for company. Worn smooth by years of not saying anything. | It holds this in its mouth and will not discuss it. |
| `pt_unblinking` | Unblinking Eye | 2 | 30 | lurker 0.06, 42 | 👁️ `eye:glass` #9fe0a0 | Not an eye, quite: a bead of bog-glass that does an eye's work. It has never missed anything. | It watched you the whole way in with this. |
| `pt_nametin` | Husk's Name-Tin | 2 | 26 | husk 0.07, 36 | 🏷️ `sigil:metal/cross` #b0a88a | A tin tag, a name scratched on it, a hole for string. Somebody wore it so they could be sent home. | Somebody wanted to be sent home. |
| `pt_gulletstone` | Gullet Stone | 2 | 26 | mud_gulper (camps) 0.25, 10 | 🪨 `egg:stone` #6f6a55 | It swallows stones to grind its supper. After a few years the supper has ground the stone. | It chews with this, lower down than you would think. |
| `pt_springsinew` | Spring Sinew | 2 | 28 | fen_leaper (camps) 0.25, 10 | 🧵 `skein` #d8c8a0 | The long cord out of a Leaper's thigh. Tie it down before you turn your back on it. | What throws it at you. |
| `pt_tendingmoss` | Tending Moss | 2 | 26 | fen_tender (camps) 0.25, 10 | 🌿 `sprig+moss` #8fc878 | It creeps toward warmth and closes over whatever is torn. It does not mind whose. | It uses this on its friends. You could too. |
| `pt_hollintine` | Hollin Tine | 2 | 30 | Realm: hollin_stag 0.06, 42 | 🦌 `horn:bone+moss` #cdb48a | One point off a great rack, hard as horn and light as a promise. Holly grows on it, rootless. | It has more of these than it needs, and would argue. |
| `pt_lampdust` | Lampmoth Dust | 2 | 28 | Realm: lampmoth 0.06, 42 | ✨ `pouch:cloth/star` #ffe08a | Off the wing, where the light comes from. It shines brightest when it is lost. | It leaves this on your fingers, and your fingers glow. |

Old Rootgrubber, the one time he is woken, also leaves 2 `pt_boartusk`; Peatmaw 1 `pt_gulletstone`. (Bramblekite, Mossweaver and Siltcoil have goods of their own already.)

### 2.2 Finds
Adventurers: 1 in 160 a harvest (nodes), 1 in 40 a row reaped, 1 in 45 a catch; Windbent Limb, Verdigris Bloom and Storm-Killed Oak **1 in 400** (they fell pines and dig copper all day), Heart Flint **1 in 80** (few of them quarry). *(24 Dec: moved by a quarter after the gate, see "Wave 1 through the gate".)*
| Id | Name | T | Worth | Where | Icon | Text | Hint |
|---|---|---|---|---|---|---|---|
| `fd_windbent` | Windbent Limb | 1 | 12 | tree_pine | 🪃 `horn:wood` #c09a62 | A limb the wind has been bending for thirty years. It is a bow already. It only wants telling. | Some pine boughs grow up stubborn. |
| `fd_verdigris` | Verdigris Bloom | 1 | 12 | rock_copper | 🟩 `flower:metal` #5fb89a | Copper that flowered in the dark. The green comes off on everything you own. | Copper goes to flower where nobody looks. |
| `fd_shoalroe` | Shoal Roe | 1 | 9 | fish_minnow | 🟠 `seeds:flesh` #f0a050 | A spoonful of tomorrow's minnows. They pop, if you are not careful, and if you are. | The shallows keep their savings somewhere. |
| `fd_latebud` | Late Bud | 1 | 11 | herb_dawnpetal | 🌷 `bell:petal` #f0c8a0 | A dawnpetal that never opened. All of its morning is still inside. | Not every dawnpetal gets up. |
| `fd_heartflint` | Heart Flint | 1 | 12 | crag_field | 🔺 `shard:stone+crack` #4a4a52 | A black heart in a plain grey stone. Knock it once and it has an edge; knock it twice and so has your thumb. | Plain stones hide a sharp thought, now and then. |
| `fd_rootrunner` | Hearthroot Runner | 1 | 10 | crop_hearthroot, reaped: 1 in 4, Dry 10 | 🧶 `skein:bark` #b06a4a | A runner as long as a room and as thin as string. It is string. Field hands have never bought any. | What the crop does when it wants to be elsewhere. |
| `fd_hogtruffle` | Hog Truffle | 1 | 14 | warren_thistlehog, Trapping 8 | 🍄 `mushroom:bark` #5a4032 | Dug up by a thistlehog and hardly chewed. It smells like the whole wood in one breath. | A thistlehog digs for more than safety. |
| `fd_stormoak` | Storm-Killed Oak | 2 | 26 | tree_oak | ⚡ `log/bolt` #6a4a34 | The lightning went down it and never came out. Hold it on a damp evening and your hair lifts. | Something once struck a tree and stayed. |
| `fd_ironrose` | Iron Rose | 2 | 28 | rock_iron | 🌹 `flower:metal` #7c5a5a | Thin dark blades of ore, grown into a flower with nobody there to see. It cuts like one, too. | Ore has one tender habit. |
| `fd_caddis` | Caddis Jewel | 2 | 26 | fish_trout | 💎 `gem+gilt` #c8b45a | A river grub's house: gold flecks and garnets, glued up by something the size of a fingernail. | Under the stones of the run, someone small is building. |
| `fd_sundew` | Mire Sundew | 2 | 24 | herb_mirewort | 🌺 `sprig:petal/drop` #d85a6a | A red leaf that closes on your thumb and thinks about it. | Mirewort has a neighbour that bites. |
| `fd_fernslate` | Fern Slate | 2 | 26 | crag_slate | 🌿 `block:stone/leaf` #5a6a72 | Split the slate and there is a fern in it, every leaf. Nothing like it grows in the fen now. | Some stone is an old book. Open the right page. |
| `fd_peatnut` | Peat Nut | 2 | 24 | warren_mirevole, Trapping 22 | 🌰 `seeds:wood` #6a4a2a | Buried by a mirevole and forgotten for a hundred years. Sweet as smoke. | Voles hide more than they remember. |
| `fd_moonmalt` | Moon-Sprouted Barley | 2 | 22 | crop_moonbarley, reaped | 🌾 `grain/moon` #e8e0b8 | It sprouted in the ear on a bright night, all by itself. A brewer would call it halfway done. | On a bright enough night, the crop cannot wait. |

### 2.3 Tools and made goods
| Id | Name | T | Worth | What it does | Icon | Text |
|---|---|---|---|---|---|---|
| `tool_paringhook` | Paring Hook | 1 | 60 | tool, family 1 | 🪝 `hook:metal` #c98a52 | Tusk for a grip, flint for a bite. Carry it, and the beasts of woods and shore leave twice as many parts worth having. It wears out in the end. |
| `tool_reedgaff` | Reed Gaff | 2 | 120 | tool, family 2 | 🪝 `hook:wood` #8a9a62 | Long enough that you need not get in after it. Carry it, and the beasts of the fen leave twice as many parts worth having. It wears out in the end. |
| `pot_restless` | Restless Draught | 1 | 44 | buff moveSpeed 8, 600 s | 🧪 `flask/wave` #b8c87a | Shavings of a knot that would rather be elsewhere. For ten minutes, so would you. |
| `pot_sundew` | Sundew Philter | 2 | 84 | buff evasion 6, 600 s | 🧪 `flask/eye` #e06a7a | You flinch before you know why, and you are right to. |
| `pot_smallale` | Vale Small Ale | 2 | 40 | buff regen 8, 600 s | 🍺 `cup:wood/drop` #d8a850 | Too weak to sing on, strong enough to stand up again. |
| `food_truffleroot` | Truffled Hearthroot | 1 | 19 | heal 75 | 🍠 `bowl/leaf` #b0603a | One truffle, shaved thin, and the whole pot thinks it is a feast. Restores health. |
| `food_roecake` | Roe Cakes | 1 | 17 | heal 80 | 🍘 `cake` #f0b060 | Perch and roe, patted flat and fried until they pop. Restores health. |
| `food_voleparcel` | Peat-Nut Parcel | 2 | 37 | heal 150 | 🥟 `pie:leaf` #7a6a3a | Haunch and nut, wrapped in a leaf and forgotten in the ashes on purpose. Restores health. |
| `hone_flint` | Flint Hone | 1 | 30 | edge 6, 480 s | 🪨 `hone/bolt` #5a5a64 | A flint set in fieldstone. It draws a thin, spiteful edge: +6% damage for 8 minutes, twice that against elites and bosses. |
| `cup_ferntile` | Fern Tile | 2 | 130 | buff xpGain 5, 1200 s; its button says "Study" | 🔲 `tile/leaf+gilt` #6a7a82 | A leaf older than the fen, framed in slate. Look at it a while, and small things begin to seem worth learning. |
| `snare_rootcord` | Rootcord Snare | 1 | 60 | snare kit: speed 1.3, cap 13, uses 45, rare 1.1 | 🪤 `snare:bark` #a87a52 | A limb that wants to be straight and a cord that will not let it. Set it at a warren: fills 30% faster and holds 13 catches. Wears out after 45. |
| `bait_peatmash` | Peat-Nut Mash | 2 | 22 | bait: catches 5, extra 0.42, rare 3.5 | 🥣 `bowl:crust` #6a4a32 | It smells of last autumn. Baits a snare for 5 catches: often an extra good, and rare critters come far more often. |
| `ware_pocketstove` | Pocket Stove | 1 | 13 | buff gatherSpeed 8, 600 s; button "Light" | 🏺 `jar:clay/flame` #c4683f | A clay box the size of a fist, with a slime's warm pip shut up inside. Hands that are warm work faster. |
| `ware_fenlamp` | Fen Lamp | 2 | 32 | buff evasion 4, 900 s; button "Light" | 🏮 `lamp:clay` #a8d0b0 | Blue clay, and a smear of musk that glows when it is frightened. If it flares, move. |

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
| `pat_tendergloves` | tannery, leatherwork 23 | 2 leather_miretan + 2 pt_tendingmoss | lth_gloves 2, "Tender's Gloves" | regen | 215, 3.4 |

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
| `tan_wrap_ruff` | tannery, leatherwork 10 | 1 pt_wolfruff + 2 resin_pine | 1 kit_mend_0 | 44, 2.2 | Wind a ruff wrap |
| `brew_rimguard` | Realm: alembic, alchemy 11 | 1 pt_shellrim + 2 herb_dawnpetal | 1 pot_quillguard | 60, 2.4 | Simmer a shell-rim tonic |
| `brew_latehand` | alembic, alchemy 11 | 1 fd_latebud + 1 herb_dawnpetal | 1 pot_swift | 40, 2.4 | Steep a late bud |
| `wood_snare_spine` | Realm: workbench, woodcraft 7 | 1 plank_pine + 1 pt_shinglespine | 1 snare_braided | 42, 2.2 | Barb a snare with a spine |
| `mason_hone_brow` | Realm: yard, stonewright 12 | 1 blk_field + 2 pt_browplate | 2 hone_flint | 54, 2.4 | Split a brow-plate hone |
| `cook_roecake` | hearth, cooking 13 | 1 fd_shoalroe + 2 fish_perch | 2 food_roecake | 60, 2 | Fry roe cakes |
| `cook_roecake_egg` | hearth, cooking 13 | 1 fd_shoalroe + 1 croft_egg + 1 fish_perch | 2 food_roecake | 60, 2 | Bind roe cakes with an egg |
| `brew_restless` | alembic, alchemy 13 | 1 pt_walkingknot + 1 fd_latebud + 1 herb_dawnpetal | 1 pot_restless | 74, 2.6 | Brew a restless draught |
| `brew_restless_bud` | alembic, alchemy 11 | 2 fd_latebud + 2 herb_dawnpetal | 1 pot_restless | 58, 2.6 | Steep late buds twice |
| `wood_snare_rootcord` | workbench, woodcraft 14 | 1 fd_windbent + 2 fd_rootrunner + 1 pt_milktooth | 1 snare_rootcord | 76, 2.4 | Bend a rootcord snare |
| `mason_hone_glass` | yard, stonewright 13 | 1 sn_kilnglass + 2 blk_field | 3 hone_flint | 70, 2.4 | Bed kilnglass in fieldstone |
| `cook_peatmash` | hearth, cooking 18 | 1 fd_peatnut + 3 crop_hearthroot | 3 bait_peatmash | 60, 2 | Pound a peat-nut mash |
| `mason_hone_gullet` | yard, stonewright 21 | 1 blk_slate + 1 pt_gulletstone + 1 hide | 2 hone_slate | 120, 2.6 | Cut hones on a gullet stone |
| `brew_tendingmoss` | alembic, alchemy 21 | 1 pt_tendingmoss + 2 herb_mirewort | 2 pot_heal_2 | 90, 2.4 | Steep tending moss |
| `cook_voleparcel` | hearth, cooking 24 | 1 trap_mirevole + 1 fd_peatnut + 1 herb_mirewort | 2 food_voleparcel | 120, 2.4 | Fold peat-nut parcels |
| `brew_sundew` | alembic, alchemy 24 | 1 fd_sundew + 1 pt_toadstone + 1 herb_mirewort | 1 pot_sundew | 125, 2.8 | Press a sundew philter |
| `forge_kit_rose` | forge, smithing 24 | 1 fd_ironrose + 1 bar_iron + 2 hide | 2 kit_mend_1 | 150, 2.6 | Break an iron rose for rivets |
| `smelt_rose` | forge, smithing 22 | 1 fd_ironrose + 2 ore_iron | 2 bar_iron | 60, 2.6 | Melt an iron rose down |
| `cook_smallale` | hearth, cooking 26 | 1 fd_moonmalt + 2 crop_moonbarley | 2 pot_smallale | 130, 3 | Draw off a small ale |
| `mason_ferntile` | yard, stonewright 26 | 2 fd_fernslate + 1 blk_slate | 1 cup_ferntile | 170, 3 | Frame a fern |

**Why nobody made the hook** in the trials (worked out on paper, not yet tried again): it took 38 g of goods for a tool worth 48, a hair under the 80% a maker stops at, so any day copper stood above its worth no smith had it in mind; and the few Heart Flints went to the quarrymen's own hones, whose row paid better. Now it is worth 60 (its 10 extra tusks and ruffs are worth 120), a smith can bid 15 for the flint against the mason's 13, and flints come twice as often.
**Changed**: `brew_rootmend` makes **2** `pot_heal_1` (it lost value: 23 in, 16 out).
**Kiln** (`WARES`): `ware_pocketstove`, level 13, 16 clay_red + 3 pt_slimepip, orange, 50 s, xp 56, bank 6. `ware_fenlamp`, level 26, 8 clay_blue + 1 trap_lanternmusk + 4 resin_pine, straw, 60 s, xp 100, bank 8. (The musk has one use today.)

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
- Nudge 1: `The tusk comes off a Thornback Boar, once in a while, and tougher boars part with one more often. The flint hides in a Fieldstone Crag. Keep at it: neither can hide for ever.`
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
- **In**: an hour's hunt gains 8% in tiers 1-2 bare-handed, 17% with the tool, before the tool's cost (some 3%). Gathering gains 5 to 7% in finds. No new coin but the shop's 35% on what nobody buys.
- **Out**: parts, bars, planks, leathers and herbs into gear worn and mended; the odd ask's pay stands in the place of a plain ask, not on top. Two quests: 470 gold once a player, for about 230 of goods.
- **Prices that should move**: hides, copper and iron bars, slate blocks up a little (new buyers); essence and herbs not at all. Musk and silver quills off the floor.

### 2.9 The pouch (ships with wave 1)
Wave 1 brings some 25 new stacks to bags of 40 to 48. So parts and finds take no room.
- **What goes in**: every good whose entry has a `beast`, `find` or `boss` source: parts, finds, later trophies. Worked out from the book (`pouched(id)` in `itembook.ts`), never listed. Not tools, not made goods, not a trade good. Curios join in wave 4, when they get a use. A stack holds 1,000 and kinds are not counted.
- **How it is got**: free, with the first part or find: "You tie a pouch to your belt. Parts and finds go in it, and take no room in your bags." (Once: `p.stats.pouch`.) Nothing to buy, sew or learn. Adventurers need none.
- **How it is built**: it is **the tail of the same list**. A pouched stack is an entry of `p.inv` behind the last bag slot, marked `pouch: 1`. So `countMat` and `removeMat`, and with them crafting, quests, odd asks, the Trading Post, barter and the shop, read it without a line changed; the shared realm runs the same functions, and its wire already sends the whole list when its length changes.

| File | Change |
|---|---|
| `data/items.ts` | `InvEntry`: `pouch?: 1` on a material |
| `game/inventory.ts` | `bagSize(inv)`: entries that are not pouched. `addMat(inv, id, qty, bag = true)`: a pouched good joins its stack or is pushed at the end, never into a slot; `canAddMat` the same. `clearSlot(inv, i)`: a pouched entry is spliced out, any other set to null; `removeMat` uses it |
| the Vault's three `addMat(p.stash, ...)` (`game.ts` two, `kiln.ts` one) | pass `false`: the Vault has no pouch, a stack there takes a slot as ever |
| `game.ts` `stashDeposit`, `stashDepositQuiet`, `playerops.ts` `destroySlot` | `clearSlot`. "Deposit materials" leaves the pouch alone; a click on one stack still stores it |
| `playerops.ts` `sortBags` | sorts the bags as today, then the pouch by land and name, behind them |
| `leatherwork.ts`, the two tannery lines of `ui.ts`, the message in `game.ts` | `bagSize(inv)` for `inv.length`; new slots go in before the pouch |
| `ui.ts`, Bags | under the grid, when there is anything in it, a line "Pouch" and its stacks in the same cells (`data-i` is the place in the list, so every click, menu and drag works). No empty cells, no count of kinds |

- **Tests** (`tests/pouch.test.ts`): full bags still take a ruff; a row, a quest hand-over, an odd ask, a sale and a barter take from it; the last of a stack leaves no hole; a satchel sewn with a full pouch gives eight slots; sort keeps it behind; store and take back; save and load; the same on the realm, seen by the page. No old save holds a part, so nothing is migrated.

### 2.10 Tickets
| Ticket | Who | Files | What |
|---|---|---|---|
| 1f | gameplay-programmer | §2.9's files | the pouch, before 1b goes live |
| 1a | gameplay-programmer | the format, `src/game/*` hooks | §1.1, §1.2: parts and Dry, finds, tools, patterns, odd asks, wants, own dice |
| 1b | data-clerk | the goods and rows, in the programmer's format | §2.1 to §2.5 as they stand |
| 1c | data-clerk | `questitems.ts`, the chat bank | §2.6, §2.7, word for word |
| 1d | technical-artist | `src/render/icons/shapes.ts` | nothing left to draw: the kit has `hook`, `lock`, `lamp`, `tile`, `key` and `crown` now |
| 1e | qa-tester | tests | below |

**Tests**: every id in a row exists; every good has a source and two uses (a row, an ask, a quest or its own effect); no row makes less than it takes, none over 1.9 times; nothing gains over the counter; a part is sure at its Dry number, and the count survives a save; a tool doubles and wears out; an old save loads with none of the new fields; a pattern always has its stat and keeps it through Reforge; an adventurer finds, sells, buys and makes one of each family within two simulated days; the dice of the old rows do not move when a row is added; no `realm` row shows in solo; questtext.test.ts passes.

---

## 3. Wave 2: Ash and Snow (levels 30 to 60)
Same machine, rows only. Cinders and rime shards lie on the shop's floor today (16 and 32 for a worth of 45 and 90): ten rows here burn them, and two of those (`smelt_flux_3`, `smelt_flux_4`) beat plain smelting **only while the shard costs less than one ore**, so they eat the glut and stop by themselves.
### 3.1 Parts
| Id | Name | T | Worth | Beast, odds, Dry | Icon | Text | Hint |
|---|---|---|---|---|---|---|---|
| `pt_impwick` | Imp's Wick | 3 | 55 | imp 0.05, 50 | 🕯️ `tail:cloth+ember` #e8a050 | The bit in the middle that stays lit. Pinch it and it goes out. Look away and it does not. | Every flame is standing on something. |
| `pt_houndcoal` | Hound-Coal | 3 | 60 | kindlehound (camps) 0.25, 10 | 🔥 `stone+ember` #5a4640 | A coal it carried under its tongue all its life. It was fond of it. Do not sniff. | It carries this in its mouth and will not fetch it. |
| `pt_skulkpouch` | Skulk's Cheek-Pouch | 3 | 55 | ember_skulk (camps) 0.25, 10 | 👝 `pouch:leather+ember` #8a4438 | Stretched, scorched, and full of somebody else's pepper. | Where the peppers go. |
| `pt_keptstone` | Heaver's Favourite | 3 | 62 | slagheaver (camps) 0.25, 10 | 🪨 `orb:stone+crack` #8a7466 | It throws every stone it owns but this one. It fits the hand as if somebody had asked it to. | The one it never throws. |
| `pt_moleclaw` | Digging Claw | 3 | 64 | cinder_mole (camps) 0.25, 10 | 🐾 `claw+ember` #6a564c | Broad as a trowel, and it has been through worse than you have. | Broad as a trowel, and never clean. |
| `pt_clinkerheart` | Clinker Heart | 3 | 75 | golem 0.05, 50 | 🫀 `heart:stone+ember` #6e6862 | Grey, glassy, and warm in the middle. It ticks as it cools, and it never quite cools. | Something in there is ticking. |
| `pt_knottedbraid` | Knotted Braid | 3 | 62 | raider 0.05, 50 | 🪢 `skein:cloth+soot` #a0522d | One knot for each place they burned. This one had begun to run out of braid. | They keep count, and not on paper. |
| `pt_shedtail` | Shed Tail | 3 | 60 | Realm: ashrunner 0.05, 50 | 🦎 `tail:scale+ember` #57484c | It left this so that you would look at it. You did. It is still trying to run. | Let go of by its owner, on purpose. |
| `pt_heldbreath` | Held Breath | 4 | 125 | wraith 0.045, 56 | 💨 `orb:glass+frost` #cfeaff | A breath somebody took and never let out, frozen round as a marble. Do not open it indoors. | Somebody drew this in and never gave it back. |
| `pt_twinspark` | Twin Spark | 4 | 120 | hoarwisp 0.045, 56 | ✨ `mote+frost+spark` #7fb4e6 | Two lights that were one light. Part them and each leans toward the other, sulking. | It is of two minds, and here they both are. |
| `pt_rimeknuckle` | Frozen Knuckle | 4 | 140 | troll 0.045, 56 | 👊 `bone+frost` #8fb6c9 | The size of a loaf. It still wants to be part of a fist. | One of eight, and all of them have met somebody. |
| `pt_whitemask` | White Mask | 4 | 130 | drift_lurker (camps) 0.25, 10 | 🎭 `hide:fur+frost` #eef4f8 | The fur of its face, flat and blank as a field of snow. That was the last thing a good many hares saw. | You looked straight at this and saw a snowfield. |
| `pt_oldsnowball` | Old Snowball | 4 | 125 | snowheaver (camps) 0.25, 10 | ⚪ `stone+frost` #dfe8ee | Packed so hard, for so many winters, that it has forgotten how to melt. | It was saving this one. |
| `pt_bulwarkplate` | Bulwark Plate | 4 | 140 | rime_bulwark (camps) 0.25, 10 | 🛡️ `block:stone+frost` #7d97a8 | Ice over stone over ice. The dents are all on the outside. | Knock on it. Nobody comes. |
| `pt_quietpaw` | Quiet Paw | 4 | 140 | stalker 0.045, 56 | 🐾 `claw:fur+frost` #dbe2e6 | Drop it on a stone floor. Listen. Drop it again, if you like. | It weighs as much as a boot and makes no sound at all. |

Sootshell keeps its scute as its own thing: a second use once lifted that good to five times its worth (monster-lore.md §4.5), so none is added.

### 3.2 Finds
Tier 3: 1 in 50, Dry 125. Tier 4: 1 in 55, Dry 140. Rows and warrens as in wave 1. Adventurers: nodes 1 in 180, rows 1 in 45, catches 1 in 50. **Parts at tier 4**: Held Breath, Twin Spark, Frozen Knuckle and Quiet Paw 0.004 a kill for an adventurer (their four beasts are hunted all day long).
| Id | Name | T | Worth | Where | Icon | Text | Hint |
|---|---|---|---|---|---|---|---|
| `fd_emberknot` | Ember Knot | 3 | 60 | tree_ash | 🪵 `log+ember` #a89884 | A knot that caught fire once, inside the tree, and kept it to itself. | Ashwood remembers a fire or two. |
| `fd_bluedrip` | Blue Drip | 3 | 62 | rock_cobalt | 💧 `crystal/drop` #4a7ad0 | A thousand years of one slow drop. It rings if you flick it, so do not flick it. | Behind some cobalt, one bead has been falling for ages. |
| `fd_pikejaw` | Old Pike's Jaw | 3 | 58 | fish_pike | 🦷 `fang:bone+moss` #c8c4a0 | Seven old hooks in it, none of them yours. It still closes if you press here. Do not press here. | The deep pool has one that got away from everybody. |
| `fd_thistlewool` | Thistle Wool | 3 | 55 | herb_emberthistle | ☁️ `skein:cloth` #f0d8c0 | Down so light that it falls upward, and it will not burn. The thistle saw to that. | Some of them go to fluff, and the fluff goes up. |
| `fd_palepepper` | Pale Cinderpepper | 3 | 60 | crop_cinderpepper, reaped | 🌶️ `horn:petal` #f6ecd0 | White, because the red has gone inside to be with the heat. | One in a row turns the wrong colour, and means it. |
| `fd_foxlarder` | Fox's Larder | 3 | 62 | warren_smoulderfox, Trapping 34 | 🍖 `meat+soot` #9a5a40 | A joint of something, buried by a Smoulderfox and smoked by the ground it was buried in. | It never eats the best bit first. |
| `fd_ringingwood` | Ringing Wood | 4 | 125 | tree_iron | 🔔 `log:metal/wave` #7a6a72 | Struck, it gives a note. Struck twice, it gives the same note, which is more than most bells can say. | Knock on enough ironbark and one of them answers. |
| `fd_starseed` | Star Seed | 4 | 135 | rock_star | 🌟 `seeds:metal+spark` #c8b8ff | A black grain from the middle of a fallen star. Everything near it leans in a little. | The sky plants things too. |
| `fd_nightpearl` | Night Pearl | 4 | 120 | fish_glow | 🫧 `orb:gem` #3a5a8a | Dark all day. After sunset it remembers the fish. | Not everything in that water shines by day. |
| `fd_mutebell` | Mute Bell | 4 | 120 | herb_rimebell | 🔕 `bell:petal+frost` #b8c0e0 | A rimebell that never rang. Hold it up and the wind goes quiet, waiting its turn. | In every patch there is one that listens. |
| `fd_gourdsnow` | Gourd Snow | 4 | 125 | crop_frostgourd, reaped, Cultivation 46 | 🍧 `bowl:leaf+frost` #a8d8d0 | Cut it open and it is full of snow, clean and sweet, from no winter you were here for. | Some of them keep a little winter back. |
| `fd_owlpellet` | Rimeowl Pellet | 4 | 120 | warren_rimeowl, Trapping 50 | 🥚 `egg:fur` #8a8078 | Fur, bones, one brass button and a speck of light. An owl does not apologise for its supper. | What an owl cannot use, it returns. |

### 3.3 Tools and made goods
| Id | Name | T | Worth | What it does | Icon | Text |
|---|---|---|---|---|---|---|
| `tool_ashtongs` | Ash Tongs | 3 | 300 | tool, family 3 | 🗜️ `hook:metal+ember` #5a7ab0 | Long blue jaws, so your hands need not. Carry them, and the beasts of the ash leave twice as many parts worth having. They wear out in the end. |
| `tool_rimesaw` | Rime Saw | 4 | 640 | tool, family 4 | 🪚 `hook:metal+frost` #c0b4e8 | Starmetal teeth, set in a knuckle. Carry it, and the beasts of the snow leave twice as many parts worth having. It wears out in the end. |
| `pot_downwind` | Downwind Tonic | 3 | 120 | buff moveSpeed 10, 600 s | 🧪 `flask/wave` #f0c8a0 | You go where the wind is going, only sooner. |
| `pot_skulkstep` | Skulkstep Draught | 3 | 155 | buff evasion 8, 600 s | 🧪 `flask/eye` #a04a38 | Something swings at you. You find that you had already left. |
| `pot_whitemask` | Blank-Face Philter | 4 | 270 | buff evasion 10, 600 s | 🧪 `flask/moon+frost` #eaf2f6 | For ten minutes you have the sort of face that eyes slide off. |
| `pot_quietstep` | Quietfoot Philter | 4 | 285 | buff moveSpeed 12, 900 s | 🧪 `flask/hand+frost` #b8c4d0 | The snow does not creak. It would like to, and it cannot find you. |
| `food_larderstew` | Larder Stew | 3 | 80 | heal 300 | 🍲 `bowl/flame` #9a5a40 | A fox chose the meat and buried it with care. You only added water and an apology. Restores health. |
| `food_pepperpike` | Peppered Fillet | 3 | 74 | heal 270 | 🍽️ `plate` #f0e0b0 | It bites back, which in a fish is only fair. Restores health. |
| `food_longbroth` | Long Broth | 4 | 160 | heal 460 | 🍲 `bowl+frost` #d8c070 | Two days on the coals, and nobody was allowed to stir it but the one who started it. Restores health. |
| `food_gourdice` | Gourd Ice | 4 | 140 | buff regen 18, 1200 s; button "Eat" | 🍨 `cup:glass+frost` #c0ece4 | Snow, honey and a pinch of salt. It mends you from the inside, slowly, and your teeth never. |
| `salt_rime` | Rime Salt | 4 | 50 | goes into larders and tanpits | 🧂 `pouch:cloth/flake` #e4f0f4 | Rime shards, boiled down on a flat stone until only the cold is left. |
| `brick_slow` | Slow Brick | 3 | 52 | buff regen 14, 900 s; button "Warm" | 🧱 `block:clay+ember` #7a5248 | Cinders pressed between slates. Put it in your coat. Take it out again before you sit down. |
| `hone_drip` | Blue-Drip Hone | 3 | 62 | edge 8, 900 s | 🪨 `hone/drop` #4a7ad0 | It weeps a little as it works. +8% damage for 15 minutes, twice that against elites and bosses. |
| `hone_star` | Star-Seed Hone | 4 | 130 | edge 10, 600 s | 🪨 `hone/star` #b0a0e8 | The edge leans toward whatever it is pointed at. +10% damage for 10 minutes, twice that against elites and bosses. |
| `cup_snowtile` | Winter Tile | 4 | 170 | buff xpGain 7, 2400 s; button "Study" | 🔲 `tile/flake+gilt` #a8bcc8 | A slate with a slice of old snowball let into it. You can count the winters, like rings. |
| `snare_owlwire` | Owlwire Snare | 4 | 490 | snare kit: speed 1.7, cap 18, uses 70, rare 1.7 | 🪤 `snare:metal+frost` #a8c8e0 | Down, ironbark and one half of a quarrel between two sparks. Set it at a warren: fills 70% faster and holds 18 catches. Wears out after 70. |
| `bait_pelletmash` | Pellet Mash | 4 | 70 | bait: catches 7, extra 0.55, rare 6 | 🥣 `bowl:crust+frost` #9aa89a | It smells like the end of somebody's supper. Baits a snare for 7 catches: usually an extra good, and rare critters come far more often. |
| `ware_coalpot` | Coal Pot | 3 | 44 | buff gatherSpeed 14, 900 s; button "Light" | 🏺 `jar:clay/flame+ember` #6a84a0 | A hound's own coal in a blue clay pot. It warms your hands and growls at strangers. |
| `ware_snowlamp` | Snow Lamp | 4 | 66 | buff evasion 7, 1200 s; button "Light" | 🏮 `lamp:clay+frost` #9cc4e8 | Half a spark in blue clay. It leans toward its other half, and away from trouble. |

`snare_owlwire` and `bait_pelletmash` go at the end of their lists.

### 3.4 Patterns
| Id | Bench, skill, level | In | Makes | Sure stat | XP, s |
|---|---|---|---|---|---|
| `pat_wickstaff` | workbench, woodcraft 38 | 2 plank_ash + 2 pt_impwick + 1 fd_emberknot | staff 3, "Wicklight Staff" | dmgPct | 350, 3.6 |
| `pat_clawgauntlets` | forge, smithing 39 | 2 bar_cobalt + 2 pt_moleclaw | gauntlets 3, "Mole-Claw Gauntlets" | gatherYield | 370, 3.6 |
| `pat_coalgloves` | tannery, leatherwork 40 | 2 leather_smoke + 2 pt_houndcoal | lth_gloves 3, "Hound-Coal Gloves" | atkSpeed | 370, 3.6 |
| `pat_jawbow` | workbench, woodcraft 41 | 2 plank_ash + 1 fd_pikejaw + 1 fd_thistlewool | bow 3, "Pike-Jaw Bow" | crit | 350, 3.6 |
| `pat_braidsword` | forge, smithing 41 | 2 bar_cobalt + 2 pt_knottedbraid + 1 fd_bluedrip | sword 3, "Braidcutter" | lifeOnHit | 380, 3.6 |
| `pat_heavershield` | workbench, woodcraft 43 | 3 plank_ash + 2 pt_keptstone | shield 3, "Heaver's Shield" | hp | 510, 3.6 |
| `pat_clinkercuirass` | forge, smithing 43 | 4 bar_cobalt + 1 pt_clinkerheart + 2 cinder | cuirass 3, "Clinker Cuirass" | armor | 730, 3.8 |
| `pat_woolhood` | tannery, leatherwork 43 | 2 leather_smoke + 2 fd_thistlewool | lth_hood 3, "Thistlewool Hood" | xpGain | 370, 3.6 |
| `pat_bulwarkhelm` | forge, smithing 53 | 2 bar_star + 2 pt_bulwarkplate | helm 4, "Bulwark Helm" | hp | 730, 3.8 |
| `pat_ringbow` | workbench, woodcraft 53 | 2 plank_iron + 1 fd_ringingwood + 1 frost_shard | bow 4, "Ringing Bow" | atkSpeed | 680, 3.8 |
| `pat_maskhood` | tannery, leatherwork 53 | 2 leather_rime + 1 pt_whitemask + 1 fd_owlpellet | lth_hood 4, "White-Mask Hood" | magicFind | 730, 3.8 |
| `pat_starsword` | forge, smithing 55 | 2 bar_star + 1 fd_starseed + 1 pt_twinspark | sword 4, "Seedstar" | crit | 740, 3.8 |
| `pat_breathstaff` | workbench, woodcraft 56 | 2 plank_iron + 2 pt_heldbreath | staff 4, "Held-Breath Staff" | critDmg | 690, 3.8 |
| `pat_quietboots` | tannery, leatherwork 56 | 3 leather_rime + 2 pt_quietpaw | lth_boots 4, "Quiet Treads" | gatherSpeed | 1080, 3.8 |
| `pat_knucklegreaves` | forge, smithing 58 | 3 bar_star + 2 pt_rimeknuckle | greaves 4, "Knuckle Greaves" | armor | 1080, 3.8 |
| `pat_bulwarkshield` | workbench, woodcraft 58 | 3 plank_iron + 2 pt_bulwarkplate + 1 frost_shard | shield 4, "Bulwark Shield" | armor | 1010, 3.8 |
| `pat_snowcuirass` | forge, smithing 49 | 4 bar_star + 1 pt_oldsnowball | cuirass 4, "Many-Winters Cuirass" | hp | 1280, 3.8 |
| `pat_pearljerkin` | tannery, leatherwork 50 | 4 leather_rime + 1 fd_nightpearl | lth_jerkin 4, "Nightwater Jerkin" | gatherYield | 1270, 3.8 |

| Id | Name | Base, tier, level | In | Virtue | XP | Trophy line |
|---|---|---|---|---|---|---|
| `tal_wick` | Wick Locket | amulet 3, 33 | 2 pt_impwick + 1 ore_cobalt | goldFind | 380 | Two wicks in one locket: by that light, coins have nowhere to hide. |
| `tal_digger` | Digger's Band | ring 3, 38 | 1 pt_moleclaw + 1 pt_skulkpouch + 1 ore_cobalt | gatherSpeed | 430 | A claw for digging and a pouch for keeping: your hands know the order of things. |
| `tal_shedtail` | Shed-Tail Pendant | Realm: amulet 3, 41 | 2 pt_shedtail + 1 ore_cobalt | moveSpeed | 460 | Two tails, both still running. You only have to keep up. |
| `tal_twinspark` | Twin-Spark Band | ring 4, 50 | 2 pt_twinspark + 1 ore_star | crit | 800 | Two sparks that will not be parted: they meet where you strike. |
| `tal_pellet` | Pellet Locket | amulet 4, 53 | 2 fd_owlpellet + 1 frost_shard + 1 ore_star | xpGain | 840 | What the owl could not use, you can. |
| `tal_nightpearl` | Night-Pearl Band | ring 4, 50 | 2 fd_nightpearl + 1 ore_star | regen | 800 | Two pearls that shine for nobody: they keep the light for you. |
| `tal_knuckle` | Knuckle Pendant | amulet 4, 59 | 2 pt_rimeknuckle + 1 ore_star | dmgPct | 920 | Two knuckles on a chain: it is as if somebody large agreed with you. |

### 3.5 Other rows
| Id | Bench, skill, level | In | Out | XP, s | Label |
|---|---|---|---|---|---|
| `mason_slowbrick` | yard, stonewright 30 | 2 cinder + 1 blk_slate | 3 brick_slow | 140, 2.8 | Press slow bricks |
| `forge_ashtongs` | forge, smithing 33 | 1 bar_cobalt + 1 pt_moleclaw + 1 fd_bluedrip | 1 tool_ashtongs | 260, 3 | Forge ash tongs |
| `mason_hone_drip` | yard, stonewright 33 | 1 blk_slate + 1 fd_bluedrip | 2 hone_drip | 150, 2.6 | Set blue-drip hones |
| `brew_downwind` | alembic, alchemy 33 | 1 fd_thistlewool + 1 herb_emberthistle | 1 pot_downwind | 150, 2.8 | Steep thistle wool |
| `brew_downwind_tail` | Realm: alembic, alchemy 33 | 1 pt_shedtail + 1 herb_emberthistle | 1 pot_downwind | 150, 2.8 | Steep a shed tail |
| `cook_larderstew` | hearth, cooking 34 | 1 fd_foxlarder + 2 fish_pike + 2 crop_hearthroot | 2 food_larderstew | 180, 2.6 | Stew a fox's larder |
| `wood_emberboard` | workbench, woodcraft 36 | 1 fd_emberknot + 1 log_ash | 2 plank_ash | 130, 2.4 | Split an ember knot |
| `smelt_flux_3` | forge, smithing 36 | 3 ore_cobalt + 1 cinder | 2 bar_cobalt | 150, 3 | Smelt cobalt over a cinder |
| `tan_cure_coal` | tannery, leatherwork 36 | 3 hide + 1 pt_houndcoal | 2 leather_smoke | 125, 2.4 | Smoke hides over a hound-coal |
| `brew_skulkstep` | alembic, alchemy 37 | 1 pt_skulkpouch + 2 herb_emberthistle | 1 pot_skulkstep | 200, 2.8 | Boil a cheek-pouch |
| `cook_pepperpike` | hearth, cooking 38 | 1 fd_palepepper + 2 fish_pike | 2 food_pepperpike | 190, 2.6 | Pepper a pike white |
| `mason_kit_kept` | yard, stonewright 38 | 1 pt_keptstone + 1 plank_ash | 3 kit_mend_3 | 190, 2.8 | Break up a favourite stone |
| `brew_wickwrath` | alembic, alchemy 40 | 1 pt_impwick + 2 herb_emberthistle + 1 cinder | 2 pot_wrath | 260, 3 | Draw wrathroot through a wick |
| `mason_hone_clinker` | yard, stonewright 42 | 1 pt_clinkerheart + 1 blk_slate + 1 cinder | 3 hone_drip | 230, 2.8 | Cut hones from a clinker heart |
| `brew_rimesalt` | alembic, alchemy 45 | 2 frost_shard + 1 blk_field | 5 salt_rime | 260, 3 | Boil down rime salt |
| `cook_saltglow` | hearth, cooking 46 | 3 fish_glow + 1 salt_rime | 4 food_glow | 290, 3 | Salt a catch of glowfin |
| `mason_snowtile` | yard, stonewright 47 | 1 pt_oldsnowball + 3 blk_slate | 2 cup_snowtile | 330, 3 | Let a snowball into slate |
| `wood_snowtile` | workbench, woodcraft 40 | 1 pt_oldsnowball + 1 blk_slate + 1 plank_ash | 2 cup_snowtile | 290, 3 | Frame a snowball in ash |
| `ench_snowtile` | circle, enchanting 34 | 1 pt_oldsnowball + 2 blk_slate + 1 mote_bright | 2 cup_snowtile | 260, 3 | Talk a snowball flat *(with wave 4: the Circle makes no goods before)* |
| `cook_longbroth` | hearth, cooking 45 | 2 fish_glow + 1 crop_frostgourd + 1 salt_rime | 2 food_longbroth | 330, 3.2 | Keep a long broth |
| `cook_longbroth_knuckle` | hearth, cooking 45 | 1 pt_rimeknuckle + 1 fish_glow + 1 salt_rime | 2 food_longbroth | 310, 3.2 | Boil a frozen knuckle |
| `brew_breathheal` | alembic, alchemy 48 | 1 pt_heldbreath + 2 herb_rimebell | 2 pot_heal_4 | 340, 3 | Let out a held breath |
| `forge_rimesaw` | forge, smithing 46 | 1 bar_star + 1 pt_rimeknuckle + 1 fd_ringingwood | 1 tool_rimesaw | 520, 3.2 | Forge a rime saw |
| `wood_rimesaw` | workbench, woodcraft 46 | 1 plank_iron + 1 bar_star + 1 pt_rimeknuckle | 1 tool_rimesaw | 480, 3.2 | Frame a rime saw |
| `tan_cure_salt` | tannery, leatherwork 49 | 4 hide + 2 salt_rime + 1 log_ash | 2 leather_rime | 240, 2.6 | Salt-cure hides |
| `cook_pelletmash` | hearth, cooking 50 | 1 fd_owlpellet + 1 crop_frostgourd | 4 bait_pelletmash | 300, 2.6 | Pound a pellet mash |
| `wood_ringplank` | workbench, woodcraft 51 | 1 fd_ringingwood + 1 log_iron | 2 plank_iron | 270, 2.6 | Saw ringing wood |
| `brew_whitemask` | alembic, alchemy 51 | 1 pt_whitemask + 1 herb_rimebell | 1 pot_whitemask | 340, 3 | Render a white mask |
| `brew_whitemask_pearl` | alembic, alchemy 47 | 1 fd_nightpearl + 1 herb_rimebell | 1 pot_whitemask | 310, 3 | Steep a pearl by day |
| `brew_mutesage` | alembic, alchemy 48 | 1 fd_mutebell + 2 herb_rimebell + 2 essence | 2 pot_sage | 300, 2.8 | Steep a mute bell |
| `cook_gourdice` | hearth, cooking 46 | 1 fd_gourdsnow + 2 honeycomb + 2 salt_rime | 3 food_gourdice | 350, 2.6 | Churn gourd ice |
| `cook_gourdice_plain` | hearth, cooking 46 | 1 fd_gourdsnow + 2 crop_moonbarley + 2 salt_rime | 3 food_gourdice | 350, 2.6 | Churn gourd ice on barley sugar |
| `smelt_flux_4` | forge, smithing 52 | 3 ore_star + 1 frost_shard | 2 bar_star | 300, 3 | Quench starmetal in rime |
| `mason_hone_star` | yard, stonewright 54 | 1 fd_starseed + 2 blk_slate | 2 hone_star | 360, 2.8 | Set star-seed hones |
| `forge_hone_star` | forge, smithing 50 | 1 fd_starseed + 1 ore_star | 2 hone_star | 330, 2.8 | Set a star seed in starmetal |
| `brew_quietstep` | alembic, alchemy 50 | 1 pt_quietpaw + 1 herb_rimebell | 1 pot_quietstep | 370, 3 | Simmer a quiet paw |
| `wood_snare_owlwire` | workbench, woodcraft 51 | 1 plank_iron + 1 pt_twinspark + 1 trap_rimedown | 1 snare_owlwire | 560, 3.2 | String an owlwire snare |

**Kiln**: `ware_coalpot`, level 31, 16 clay_blue + 2 pt_houndcoal, straw, 60 s, xp 130, bank 8. `ware_snowlamp`, level 46, 16 clay_blue + 2 pt_twinspark, straw, 70 s, xp 210, bank 10.

### 3.6 Odd asks, wants, quests
| Good | Who, skill | The notice's reason |
|---|---|---|
| pt_knottedbraid | wardens, combat | to read which roads they mean to burn |
| pt_houndcoal | ressa, combat | the back room will not stay warm |
| pt_shedtail (realm) | wynna, combat | to see whether it stops |
| fd_pikejaw | quartermaster, fishing | to settle a bet |
| fd_foxlarder | ressa, trapping | nobody else is to know where from |
| fd_emberknot | haldric, logging | for a stool that is warm in the morning |
| pt_oldsnowball | pell, combat | to be dated |
| fd_mutebell | bellfounders, herbalism | to tune by |
| fd_gourdsnow | wynna, cultivation | for a fever |
| fd_nightpearl | pell, fishing | for reading after the lamps are out |
| fd_palepepper | ressa, cultivation | for a guest who complained |

**Wants**: `tool_ashtongs` fighters 32-46, purse 1,500. `tool_rimesaw` fighters from 47, purse 3,000. `pot_downwind` hunters and casuals 30-46, purse 900. `pot_skulkstep` fighters 32-48, purse 1,200. `pot_whitemask` fighters from 47, purse 2,200. `pot_quietstep` hunters from 47, purse 2,400. `food_larderstew` 2 and `food_pepperpike` 2, fighters 32-48, purse 700, one visit in three each. `food_longbroth` 2, fighters from 46, purse 1,300. `food_gourdice` fighters from 48, purse 1,500. `brick_slow` 2, fighters and gatherers from 28, purse 450 (the great eater of cinders). `hone_drip` hunters 28-46, purse 700. `hone_star` hunters from 47, purse 1,500. `cup_snowtile` total level 140, purse 3,000. `snare_owlwire` Trapping from 48. `bait_pelletmash` 2, Trapping from 45. `ware_coalpot` gatherers from 30, purse 400. `ware_snowlamp` fighters from 46, purse 700. `salt_rime` as an input only.

`q_fire_that_keeps`, chain. Title "A Fire That Keeps". Giver `{ person: 'innkeeper', station: 'hearth' }`, found "Found at the Hearth, with Mother Ressa". Zones 0, 3. Band 30-42, offerAt 30. Gloss: "Mother Ressa: keeper of the town's inn.", C.
- Clue: `"There is a room at the back I do not let," says Ressa. "It is cold in there in June. I have tried logs, and I have tried singing. Somebody told me of bricks that do not know the fire is out. And a coal with a temper, to mind them. Bring me those, and I will let the room."`
- Nudge 1: `Cinder Cores and a Slate Block go to the Mason's Yard and come back as bricks. The coal is carried by something on four legs that burns, in the camps of the Ashen Reach.`
- Nudge 2: `Press 3 Slow Bricks at the Mason's Yard: 2 Cinder Cores and 1 Slate Block. Kindlehounds carry Hound-Coal. Hand Mother Ressa the bricks, then the coal, at the Hearth.`

| Step | sys | Goal | Mark |
|---|---|---|---|
| Press 3 Slow Bricks. | yard | act craft brick_slow 3 | station yard |
| Take a Hound-Coal from a Kindlehound. | combat | have pt_houndcoal 1 | zone |
| Hand Ressa the 3 Slow Bricks. | adventurers | act give brick_slow 3, extra innkeeper | station hearth |
| Hand Ressa the Hound-Coal. | adventurers | act give pt_houndcoal 1, extra innkeeper | station hearth |

- Reward: 620 gold, stonewright 1,600, combat 900, chest. Journal: `The back room is let. The guest is a carter with a bad hip, who asked for one night and is still there. He says something under the hearthstone growls at him when he snores, and that he has never slept so well.`

`q_breath_let_go`, chain, **solo until the snow opens on the realm**. Title "A Breath Let Go". Giver `{ person: 'apothecary', station: 'alembic' }`, found "Found at the Alembic, with Dorcas Venn". Zones 0, 4. Band 46-60, offerAt 46. Gloss: "Dorcas Venn: the town's apothecary.", C.
- Clue: `Dorcas does not look up. "My brother went up the Whitewold in the bad year. They say the cold keeps a last breath, and that wraiths hoard them. I do not need to know whose. Bring one down. And a rimebell that never rang, to hold beside it. I would like it to be quiet."`
- Nudge 1: `Frost Wraiths keep what they took. The flower grows where rimebells grow, one among many: pick on, and it cannot hide for ever.`
- Nudge 2: `Take 1 Held Breath from a Frost Wraith and find 1 Mute Bell in the Rimebell Clusters. Hand Dorcas the bell first, then the breath, at the Alembic.`

| Step | sys | Goal | Mark |
|---|---|---|---|
| Bring down a Held Breath. | combat | have pt_heldbreath 1 | zone |
| Find a Mute Bell among the rimebells. | herbs | have fd_mutebell 1 | zone |
| Hand Dorcas the Mute Bell. | adventurers | act give fd_mutebell 1, extra apothecary | station alembic |
| Hand Dorcas the Held Breath. | adventurers | act give pt_heldbreath 1, extra apothecary | station alembic |

- Reward: 1,100 gold, alchemy 4,200, combat 2,400, chest, title "Breathbearer". Journal: `She opened it by the window. It took no longer than a breath does. The bell did not ring. Dorcas put both hands on the sill for a while, and then she asked whether you had eaten.`

### 3.7 Economy
- **In**: an hour's hunt gains 7% at tier 3 and 6% at tier 4 bare-handed, twice that with the tool.
- **Out**: a slow brick burns two thirds of a cinder; with the flux, the wick and the hones the tier should eat a third of the cinders now sold to the counter. Rime shards go the same way by salt and flux, but far fewer of them.
- **Prices that should move**: cinder 16 to 24-34. **Rime shards: no promise.** The trials did not bear out a rise, and they may well stay near the shop's floor (32 g). The rows make them useful, not dear; what would lift them is fewer of them, and that is a balance pass of its own. Cobalt ore must stay above 70% of today: the flux saves one ore in four. If it falls, raise `smelt_flux_3` to 2 cinders before anything else. Bars -8% at most.

### 3.8 Tickets
2a data-clerk: §3.1, §3.2, §3.3. 2b data-clerk: §3.4, §3.5, kiln, asks, wants. 2c data-clerk: the two quests. 2d qa-tester: wave 1's tests run over the new rows (they read the tables), plus the gate of §6. No new code. Files as wave 1.

---

## 4. Wave 3: Names Worth Saying (every level)
Whoever has a name should leave something with it. **Trophies** (`tr_`) are rolled **for each player with a fair share of the kill**, own dice, own Dry count, beside today's loot, which does not change. Adventurers in the crew have a quarter of the odds from camp leaders and named beasts, and **a tenth from world bosses, rift guardians and Stair wardens** (scores of them come to each).
**Two uses each, always**: a row of its own below, and **the re-carve**: any trophy may be carved into a talisman at the Trophy Lodge as a fang or a horn is today (`RECARVE_TROPHIES`): tier 1 0.10, tier 2 0.15, tier 3 0.22, tier 4 0.30. The horn (0.40) stays the best.
### 4.1 Trophies
| Id | Name | T | Worth | Who, odds, Dry | Icon | Text | Hint |
|---|---|---|---|---|---|---|---|
| `tr_captainplume` | Captain's Plume | 1 | 55 | Briar Captain (camp, zone 1) 0.20, 9 | 🪶 `feather+gilt` #6a9a3a | Green, and far too good for the hat it came off. He had it brushed every morning by somebody who hated him. | It was on the hat. The hat is gone. |
| `tr_coppertooth` | Copper Tooth | 1 | 60 | Realm: wat_coppersmile 0.35, 5 | 🦷 `fang:metal+gilt` #d98a4a | One of eleven. He paid for each with somebody else's kettle. | He smiled, and you saw how he spent it. |
| `tr_clatterclaw` | Clatter Claw | 1 | 60 | Realm: old_clatterjack 0.35, 5 | 🦀 `claw:scale+gilt` #c8583a | It opens and shuts by itself for a day or so. After that it only does it when you are not looking. | You heard this before you saw him. |
| `tr_hookedlip` | Hook-Scarred Lip | 1 | 60 | Realm: gristlejaw 0.35, 5 | 🪝 `hide:scale+gilt` #6a8478 | Nineteen hooks have been through it. The twentieth was a sword. | Every angler on the Levels has left something here. |
| `tr_bogkey` | Bog Warden's Key | 2 | 95 | Bog Warden (camp, zone 2) 0.20, 9 | 🗝️ `key:metal+moss` #7f8f5a | It opens a door that sank before your grandmother was born. He was still guarding it. | He was guarding something. He had forgotten what. |
| `tr_mantlesod` | Mantle Sod | 2 | 130 | wb_mossback 0.50, 3 | 🌱 `block:leaf+moss+gilt` #6f9a4a | A square of turf off his shoulder. It has its own daisies, and one very confused beetle. | A piece of the hill that got up. |
| `tr_briarpelt` | Briar Pelt | 2 | 125 | Realm: hackthorn 0.35, 5 | 🐻 `hide+moss+gilt` #6a4a34 | More thorn than bear by now. Fold it carefully. Then find something for your hands. | He grew into the hedge, or it grew into him. |
| `tr_drumskin` | Drum Skin | 2 | 120 | Realm: thrumgill 0.35, 5 | 🥁 `roll:leather+gilt` #4f8f7e | From his throat. Tap it and frogs stop, for miles, to hear what he wants. | When this stops, so does the whole fen. |
| `tr_thumbring` | Warlord's Thumb-Ring | 3 | 160 | Ash Warlord (camp, zone 3) 0.20, 9 | 💍 `ring:metal+ember` #c86a3a | Big enough for a wrist. It is still too hot to put down and too heavy to keep holding. | He pointed with it. People went. |
| `tr_siltcrown` | Silt Crown | 3 | 190 | wb_murkmother 0.50, 3 | 👑 `crown:bone+moss` #b8a860 | Eel bone, reed and river gold, all grown together. It drips. It has been out of the water for a week. | She was a queen of something, and wore it. |
| `tr_stairseal` | Stair Seal | 3 | 150 | a Stair warden, any depth from 5, 0.20, 9 | 🔘 `sigil:stone/rune+gilt` #8a8aa0 | Round, flat, stamped with a stair that goes down on both sides. | It let some people pass, once. |
| `tr_bannerscrap` | Banner Scrap | 3 | 200 | Realm: ashbanner_vell 0.35, 5 | 🚩 `roll:cloth/flame+gilt` #d8482e | A yard of red cloth. Hang it up and somebody down the street stands a little straighter. | They followed this, and she only carried it. |
| `tr_frozenbeard` | Frozen Beard | 4 | 260 | Old Rimeback (camp, zone 4) 0.20, 9 | 🧔 `lock+frost+gilt` #d8e8f4 | Two winters' worth, in one piece. There is a spoon in it. | He never cut it, and you did, rather. |
| `tr_bankedcoal` | Banked Coal | 4 | 270 | wb_kilnheart 0.50, 3 | 🌋 `ember+gilt+spark` #ff8a3d | It has been burning since before there was anybody to be warm. It is in no hurry about you. | The last thing in there still lit. |
| `tr_lostlamb` | Uncounted Lamb | 4 | 300 | wb_shepherd 0.50, 3 | 🐑 `orb:fur+frost+gilt` #f0f6fa | A lamb of snow, as long as your thumb. It was one of hers. It would like to be counted. | There was always one more than she thought. |
| `tr_mawtooth` | Hungering Tooth | 4 | 280 | The Hungering Maw 0.40, 4 | 🦷 `fang:bone+blood+glow` #ff7fd8 | Leave it by a loaf and see. | It is not finished. |
| `tr_secondstep` | Second Footprint | 4 | 280 | Veyr, Who Walks Twice 0.40, 4 | 👣 `shard:glass/moon+glow` #8a7dff | A footprint, whole, and thin as a pane. It fits your boot. It fitted your boot before you tried. | There were two of these for every one it made. |
| `tr_unmadehand` | Unfinished Hand | 4 | 280 | Gorrath the Unmade 0.40, 4 | ✋ `stone/hand+ember+glow` #a87448 | Three fingers and the idea of a fourth. | Somebody stopped halfway through him. |
| `tr_reedbone` | Reed of Bone | 4 | 280 | Sister Hollowbone 0.40, 4 | 🦴 `bone+blood+glow` #efe8d8 | A finger bone with five neat holes. The tune is in there already. You only add the breath. | She hummed through this. |
| `tr_clapper` | Cracked Clapper | 4 | 280 | The Ninth Bell 0.40, 4 | 🔔 `bell:metal+crack+glow` #7aa0c0 | There were eight before it. Nobody will say what happens at ten. | It rang, and you are still here, so keep this. |

### 4.2 Lures
A lure is used outdoors: the nearest ordinary beast of its family within 8 tiles, that nobody else is fighting, turns into an **elite** on the spot (`applyElite`), with a name, a glow and a grudge against you. All an elite gives, it gives. None near: nothing is used, and the game says so. One lure in ten minutes a player; never a camp leader, a named beast, or a beast of the Stair or a rift. An elite so called counts as any other for quests and notes.
| Id | Name | T | Worth | What it does | Icon | Text |
|---|---|---|---|---|---|---|
| `lure_scentrag` | Scent Rag | 1 | 48 | lure, family 1 | 🧣 `roll:cloth+blood` #b0a08a | Smells of a wolf that has been insulted. Wave it in the woods, and the proudest thing that hears of it will come and see. |
| `lure_bogbell` | Bog Bell | 2 | 130 | lure, family 2 | 🔔 `bell:metal+moss` #8a9a6a | It makes no sound above the water. Ring it at the fen's edge, and the proudest thing below will come and see. |
| `lure_cindercake` | Cinder Cake | 3 | 155 | lure, family 3 | 🍥 `cake:crust+ember` #a04a2a | Nobody should eat this. Set it down in the ash, and the proudest thing about will take it as an invitation. |
| `lure_whitehorn` | White Horn | 4 | 260 | lure, family 4 | 📯 `horn:bone+frost` #e4ecf2 | One low note. Everything in the snow knows it, and the proudest of them will answer. |

### 4.3 Patterns
| Id | Bench, skill, level | In | Makes | Sure stat | XP, s |
|---|---|---|---|---|---|
| `pat_clattershield` | Realm: workbench, woodcraft 12 | 3 plank_pine + 1 tr_clatterclaw | shield 1, "Clatterjack Shield" | armor | 120, 3.4 |
| `pat_lipgloves` | Realm: tannery, leatherwork 13 | 2 leather_barktan + 1 tr_hookedlip | lth_gloves 1, "Gristlejaw Gloves" | critDmg | 120, 3.4 |
| `pat_bogkeygreaves` | forge, smithing 26 | 3 bar_iron + 1 tr_bogkey | greaves 2, "Bog Warden's Greaves" | gatherYield | 360, 3.6 |
| `pat_mantlejerkin` | tannery, leatherwork 28 | 4 leather_miretan + 1 tr_mantlesod | lth_jerkin 2, "Mantle of Sod" | regen | 430, 3.6 |
| `pat_briarjerkin` | Realm: tannery, leatherwork 28 | 4 leather_miretan + 1 tr_briarpelt | lth_jerkin 2, "Hackthorn Jerkin" | armor | 430, 3.6 |
| `pat_siltcrown` | forge, smithing 40 | 2 bar_cobalt + 1 tr_siltcrown | helm 3, "Crown of Silt" | magicFind | 460, 3.8 |
| `pat_sealshield` | workbench, woodcraft 40 | 3 plank_ash + 1 tr_stairseal + 1 warden_shard | shield 3, "Stairward Shield" | hp | 560, 3.8 |
| `pat_bannerstaff` | Realm: workbench, woodcraft 44 | 2 plank_ash + 1 tr_bannerscrap | staff 3, "Ashbanner Staff" | critDmg | 460, 3.8 |
| `pat_mawaxe` | forge, smithing 48 | 3 bar_star + 1 tr_mawtooth | axe 4, "The Hungering Axe" | lifeOnHit | 1060, 4 |
| `pat_stepboots` | tannery, leatherwork 48 | 3 leather_rime + 1 tr_secondstep | lth_boots 4, "Twice-Walked Treads" | magicFind | 1060, 4 |
| `pat_beardhood` | tannery, leatherwork 50 | 2 leather_rime + 1 tr_frozenbeard | lth_hood 4, "Rimeback Hood" | regen | 750, 4 |
| `pat_coalstaff` | workbench, woodcraft 49 | 2 plank_iron + 1 tr_bankedcoal | staff 4, "Banked Staff" | dmgPct | 740, 4 |
| `pat_handgauntlets` | forge, smithing 49 | 2 bar_star + 1 tr_unmadehand | gauntlets 4, "Unmade Gauntlets" | dmgPct | 770, 4 |
| `pat_reedbow` | workbench, woodcraft 50 | 2 plank_iron + 1 tr_reedbone | bow 4, "Hollowbone Bow" | critDmg | 740, 4 |

| Id | Name | Base, tier, level | In | Virtue | XP | Trophy line |
|---|---|---|---|---|---|---|
| `tal_coppersmile` | Coppersmile Band | Realm: ring 1, 12 | 1 tr_coppertooth + 1 ore_copper | goldFind | 130 | One tooth of eleven, set in copper: it still grins at a purse. |
| `tal_plume` | Captain's Pendant | amulet 1, 14 | 1 tr_captainplume + 1 ore_copper | critDmg | 140 | A plume brushed daily by somebody who hated him: it knows where to hurt. |
| `tal_drumskin` | Drumskin Pendant | Realm: amulet 2, 29 | 1 tr_drumskin + 2 essence + 1 ore_iron | dmgPct | 380 | A scrap of the old beat: your arm keeps time with it. |
| `tal_thumbring` | Warlord's Band | ring 3, 42 | 1 tr_thumbring + 1 ore_cobalt | dmgPct | 520 | Cut down to fit a finger. It still points. |
| `tal_clapper` | Ninth-Bell Band | ring 4, 48 | 1 tr_clapper + 2 ore_star | atkSpeed | 900 | Bell-metal hung between two falls of starmetal: each blow comes in just ahead of its own echo. |
| `tal_lostlamb` | Lamb Locket | amulet 4, 51 | 1 tr_lostlamb + 2 frost_shard + 1 ore_star | hp | 930 | Something small to look after: you find you are harder to put down. |

### 4.4 Other rows
| Id | Bench, skill, level | In | Out | XP, s | Label |
|---|---|---|---|---|---|
| `tan_scentrag` | tannery, leatherwork 13 | 1 pt_wolfruff + 1 pt_boartusk + 1 herb_dawnpetal | 1 lure_scentrag | 70, 2.4 | Rub up a scent rag |
| `tan_scentrag_brow` | Realm: tannery, leatherwork 13 | 1 pt_browplate + 1 pt_milktooth + 1 hide | 1 lure_scentrag | 70, 2.4 | Rub up a rag with ram and whelp |
| `forge_bogbell` | forge, smithing 26 | 1 bar_iron + 1 pt_gulletstone + 1 essence | 1 lure_bogbell | 190, 2.8 | Cast a bog bell |
| `forge_bogbell_tin` | forge, smithing 28 | 1 bar_iron + 1 pt_unblinking + 1 essence | 1 lure_bogbell | 200, 2.8 | Cast a bog bell round an eye |
| `forge_kit_fang` | forge, smithing 29 | 1 champion_fang + 1 bar_iron | 4 kit_mend_1 | 210, 2.8 | Rivet with a champion's fang |
| `mason_hone_fang` | yard, stonewright 29 | 1 champion_fang + 1 blk_slate | 4 hone_burl | 170, 2.6 | Set a champion's fang in slate |
| `cook_cindercake` | hearth, cooking 36 | 2 crop_cinderpepper + 2 cinder + 1 pt_houndcoal | 2 lure_cindercake | 240, 2.8 | Bake cinder cakes |
| `cook_cindercake_fox` | hearth, cooking 36 | 1 fd_foxlarder + 2 crop_cinderpepper + 2 cinder | 2 lure_cindercake | 240, 2.8 | Bake a fox's larder black |
| `brew_hornwrath` | alembic, alchemy 44 | 1 tyrant_horn + 2 herb_emberthistle | 5 pot_wrath | 420, 3.2 | Shave a tyrant's horn |
| `wood_whitehorn` | workbench, woodcraft 50 | 2 frost_shard + 1 pt_quietpaw + 1 log_iron | 2 lure_whitehorn | 520, 3.2 | Bore white horns |
| `forge_sigil_ember` | forge, smithing 54 | 1 rift_ember + 3 warden_shard | 2 sigil_gilt | 700, 3.6 | Strike sigils over a rift's ember |

### 4.5 Asks, wants, quests
**Odd asks**: none for trophies: a named thing is sold, worn or carved. **Collectors instead**: once a real day the Trading Post's Sabeth has a line for one trophy the player has held before (`dry` shows it): "Two would-be captains are bidding for a plume." She pays 1.3 times its worth, once.
**Wants**: a maker of means (crafters and merchants, total level from 110, purse 6,000, one visit in three) keeps one of each tier 4 trophy over the workbench. Any adventurer who wears a talisman of the trophy's tier bids up to its worth to re-carve it, purse six times that. `lure_scentrag` fighters 10-22, purse 300; `lure_bogbell` 20-34, purse 800; `lure_cindercake` 32-46, purse 1,100; `lure_whitehorn` from 47, purse 2,000: hunters and the bold only, one an outing, and only at more than 70% health.
**Words**: a trophy: `{boss} is down, and I have the {trophy}. I am going to be unbearable about this` / `they let me carry the {trophy} home. it is looking at me`. A lure: `rang the {lure}. something answered. it has a NAME` / `who uses a {lure} at dusk. me, apparently`.

`q_captains_plume`, chain. Title "The Captain's Plume". Giver `{ person: 'gate_wardens', station: 'contracts' }`, found "Found at the Contract Board, with Wilf and Tib". Zones 0, 1. Band 12-24, offerAt 12. Gloss: "Camp leader: the strongest one in a monster camp, by the banner.", "Kit Arley: the town's courier.", C.
- Clue: `"He writes to us," says Wilf. "The Briar Captain. Rude letters, lovely hand." Tib shows one. "And he signs with a feather. We would like the feather. Not to keep. We would like to write back."`
- Nudge 1: `Briar Hideouts lie in the Greenwood, under a green banner. Take company if you have any. The plume does not always survive the hat, but it will not hide for ever.`
- Nudge 2: `Clear Briar Hideouts until the Captain leaves a Captain's Plume. Rub up a Scent Rag at the Tannery for practice. Then hand the plume to Kit at the Contract Board: the answer is written.`

| Step | sys | Goal | Mark |
|---|---|---|---|
| Rub up a Scent Rag at the Tannery. | tannery | act craft lure_scentrag 1 | station tannery |
| Clear a Briar Hideout. | combat | act camp camp_1 1 | zone |
| Take the Captain's Plume. | combat | have tr_captainplume 1 | zone |
| Hand Kit the Captain's Plume. | adventurers | act give tr_captainplume 1, extra courier | station contracts |

- Reward: 260 gold, combat 700, leatherwork 420, small chest. Journal: `The answer was two words long, and it took Wilf and Tib all evening. Kit left it on a stump. In the morning the stump was gone. There has been no letter since, and Tib admits that he misses them.`

`q_three_for_the_rail`, chain. Title "Three for the Rail". Giver `{ person: 'smith', station: 'forge' }`, found "Found at the Forge, with Hilde Toll". Zones 0, 2. Band 22-34, offerAt 22. Gloss: "Elite: a stronger beast with a name and a glow.", "Hilde Toll: the town's smith.", C.
- Clue: `"Anybody can wait for a proud beast to come by," says Hilde. "My mother called hers. She had a bell with no tongue in it, and three fangs on that rail to show for it. The rail is still up." It is. It is quite bare. "The bell went in with her."`
- Nudge 1: `The bell is cast at the Forge. Something in the Mirefen swallows the stone that goes in it. Use the bell near an ordinary beast of the fen, and be ready.`
- Nudge 2: `Cast a Bog Bell: 1 Iron Bar, 1 Gullet Stone, 1 Dim Essence. Use it in the Mirefen to call an elite, and beat it. It leaves a Champion Fang. Bring that to Hilde.`

| Step | sys | Goal | Mark |
|---|---|---|---|
| Cast a Bog Bell at the Forge. | forge | act craft lure_bogbell 1 | station forge |
| Ring it in the Mirefen, and beat what comes. | combat | act kill lured 1 | zone |
| Bring home a Champion Fang. | combat | have champion_fang 1 | zone |
| Hand Hilde the Champion Fang. | adventurers | act give champion_fang 1, extra smith | station forge |

- `act kill` gets one new id, `lured`: an elite the player called. (Add it to the text lint's known ids.)
- **The fang is sure once.** An elite leaves its fang about one time in three, so the step could have cost three bells. While this quest stands at its second step, the elite the player called leaves its fang for certain; that kill closes the step, so it cannot be had again, and every later call rolls as any elite does. The rolled fang is not given on top of the sure one. A fang the player had before counts for the third step, as any good does.
- Reward: 520 gold, smithing 1,300, combat 900, chest. Journal: `The fang is on the rail. Hilde hung it herself, a little to the left, so there is room. "Two more and it is a set," she said, and went back to hitting something.`

### 4.6 Economy
- **In**: a lure costs 40 to 60% of what its elite is worth, so an hour of calling (six) beats an hour of hunting by about 15% and burns three parts of others' work. World bosses pay a player some 65 to 150 g more by the crown, rifts some 110 g by the tooth; an adventurer a fifth of that.
- **Out**: trophies end in one talisman or one piece; horns, fangs and embers each get another mouth. No boss's own piece asks for a second rare thing: the trophy is the price. The heartstone keeps its cordial and nothing new.
- **Prices that should move**: champion fang +15%, tyrant horn +20 to 40%, heartstone and rift ember none.

### 4.7 Tickets
3a gameplay-programmer: trophies by share (world boss, rift, camp, Stair, named beast), re-carve rows, lures, Sabeth's collectors, `act kill lured`. 3b data-clerk: §4.1 to §4.4. 3c data-clerk: words, quests. 3d technical-artist: a two-second flare on a lured beast (`Renderer.onGround` ring, the elite's colour). 3e qa-tester: every named thing leaves its own; two players at one boss each roll; a lure never takes a leader, a named beast or somebody else's fight; ten-minute wait survives a reload; an adventurer uses each lure in ten simulated days.

---

## 5. Wave 4: Long Afternoons and Odd Drawers (levels 8 to 58)
Two halves. **Long afternoons**: new steady work at the nodes that had none for fourteen levels. **Odd drawers**: the things nobody knew what to do with (the second Sapbound Beetle, the Lanternvole Musk, a sack of Faint Motes) get somewhere to go.
### 5.1 Steady goods (aims at nodes that stand already, `AIMS`)
| Id | Name | T | Worth | Node, skill level, XP, s | Icon | Text |
|---|---|---|---|---|---|---|
| `ore_ochre` | Vale Ochre | 1 | 8 | rock_copper, mining 8, 20, 4 | 🟧 `ore:clay` #d08a3a | Yellow earth from between the copper. It gets on your hands, your bread and your friends. |
| `ore_lead` | Soft Lead | 2 | 18 | rock_iron, mining 21, 45, 4 | ⬜ `ore:metal` #8a90a0 | Heavy, dull and obliging. You can sign it with a thumbnail. |
| `ore_vitriol` | Blue Vitriol | 3 | 36 | rock_cobalt, mining 37, 88, 4 | 🔷 `crystal` #3a9ad8 | Pretty as a jewel, and it will take the skin off your tongue. Somebody found that out for you. |
| `ore_skyslag` | Sky Slag | 4 | 76 | rock_star, mining 48, 165, 4.2 | 🌑 `ore:glass+spark` #6a5a8a | The crust off a fallen star, all bubbles. It is lighter than it looks, and it looks surprised. |
| `root_dawnpetal` | Dawnpetal Root | 1 | 8 | herb_dawnpetal, herbalism 8, 18, 3.6 | 🥕 `root:petal` #e0b878 | The part that stays in bed. Milder than the flower, and there is more of it. |
| `stalk_mirewort` | Mirewort Stalk | 2 | 17 | herb_mirewort, herbalism 21, 42, 3.6 | 🎋 `skein:leaf` #7a9a58 | Strip the leaves and there is cord inside, bitter and tough. |
| `sap_ember` | Emberthistle Sap | 3 | 36 | herb_emberthistle, herbalism 37, 86, 3.8 | 🫙 `jar:liquid+ember` #e87a3a | It runs orange and sets like glue, and it will not hold still while it is warm. |
| `dew_rimebell` | Rimebell Dew | 4 | 74 | herb_rimebell, herbalism 48, 163, 4 | 💧 `bottle:liquid+frost` #a8c8f8 | One drop from each bell, before the wind gets up. It rings very faintly in the bottle. |
| `bark_char` | Ashwood Char | 3 | 32 | tree_ash, logging 37, 80, 3.9 | ⬛ `log:crust+soot` #6a6460 | Black, crisp and squeaky. It writes, it filters, and it will not come out of a shirt. |
| `gum_ironbark` | Ironbark Gum | 4 | 68 | tree_iron, logging 48, 152, 4.1 | 🟫 `stone:wax+gilt` #9a4a3a | It oozes one tear a week and sets like a grudge. |
| `fish_tench` | Raw Doctor Tench | 3 | 28 | fish_pike, fishing 37, 74, 3.8 | 🐟 `fish+soot` #7a8a3a | Other fish are said to rub against it when they are poorly. Nobody has asked the tench. |
| `fish_glasseel` | Raw Glass Eel | 4 | 60 | fish_glow, fishing 48, 142, 4 | 🐍 `tail:glass` #c8e8f0 | You can read a page through it, if it will keep still, and if you have something to read. |

Each is worth 5 to 12% more a minute than the node's first good (longer swing, better thing), and the same XP an hour within 5%. No gear or water of its own. Adventurers go after them as they do today's aims, from two levels above, and **bid for them by today's rule** (`aimBids`, kilnfolk.ts: each row at a maker's level asks for a few batches at up to what the good leaves them), not by the one piece in mind. That is the difference between 68 and 4,684 lying unsold in the trial.

### 5.2 Made goods and tools
| Id | Name | T | Worth | What it does | Icon | Text |
|---|---|---|---|---|---|---|
| `food_glasseel` | Salted Glass Eel | 4 | 130 | heal 440 | 🍽️ `plate:glass+frost` #c8e8f0 | It turns white in the pan, as if it had only now noticed you. Restores health. |
| `tool_dressedfly` | Dressed Fly | 2 | 120 | tool: doubles **finds** at every water | 🪰 `feather:cloth+gilt` #a86a9a | Feather, quill and a caddis jewel. Carry it, and the odd things of the water come up twice as often. It wears out in the end. |
| `tool_loupe` | Bluedrop Loupe | 3 | 250 | tool: doubles **finds** at every vein and crag | 🔍 `eye:metal+gilt` #4a8ad8 | Hold a stone up to it, and the stone stops pretending. Carry it, and the odd things in rock turn up twice as often. It wears out in the end. |
| `charm_motelamp` | Mote Lamp | 2 | 72 | buff ward 9, 900 s; button "Light" | 🏮 `lamp+glow` #c8b8f0 | A pinch of motes under glass, or stuck to a sundew, bumping gently. Nothing quite likes to hit you while they are watching. |
| `charm_bluelamp` | Blue Mote Lamp | 3 | 145 | buff ward 12, 1200 s; button "Light" | 🏮 `lamp+glow+spark` #5aa8f0 | The vitriol turns them blue and makes them stern. |
| `charm_longlamp` | Evening Lamp | 4 | 310 | buff ward 15, 2400 s; button "Light" | 🏮 `lamp+glow+gilt` #f0e0ff | Something bright, with a drop of dew to drink or a pearl for company. It will last the evening. |
| `ware_crucible_vitriol` | Vitriol Crucible | 3 | 48 | 1 for a big smelt | 🏺 `cup:clay+frost` #3a8ab8 | Blue clay with blue vitriol fired into it. Cobalt lets go of the walls, and thanks you by weighing more. |
| `ware_flask_sky` | Sky-Glazed Flask | 4 | 64 | 1 for a big brew | 🏺 `bottle:clay+spark` #7a6ab0 | Glazed with the crust of a star. What is brewed in it settles, and stays settled. |

The two finding tools use the tools' rule on finds: 1 chance in 20 to wear out at each find made. They do nothing to parts.

### 5.3 The Runestone Circle learns five things (Enchanting)
**Unpicking a curio.** A curio whose like is already on the player's shelf may be unpicked at the Circle. The game never offers the last one, nor one the shelf wants. An operation, not a recipe, and done at once, as breaking gear down is: it is a clearing-out, one press a curio, and a wait would only add clicks.
| Enchanting | Curio | Gives | XP |
|---|---|---|---|
| 8 | tier 1 | 3 Faint Motes | 40 |
| 18 | tier 2 | 2 Bright Motes | 90 |
| 28 | tier 3 | 4 Bright Motes | 180 |
| 45 | tier 4 | 1 Radiant Mote, 2 Bright Motes | 380 |

Adventurers of Enchanting 8 and more buy any curio that is on sale under 80% of what it gives, one a visit, and unpick it: "unpicked a {curio} at the Circle. sorry, small wonder".

**Condensing and lamps** (recipes; station: the Circle's id; skill enchanting).
| Id | Bench, skill, level | In | Out | XP, s | Label |
|---|---|---|---|---|---|
| `ench_condense_bright` | circle, enchanting 14 | 3 mote_faint | 1 mote_bright | 30, 1.8 | Press faint motes together |
| `ench_motelamp` | circle, enchanting 18 | 3 mote_faint + 1 ware_flask_glazed | 1 charm_motelamp | 95, 2.6 | Bottle a pinch of motes |
| `ench_motelamp_sundew` | circle, enchanting 18 | 3 mote_faint + 1 fd_sundew | 1 charm_motelamp | 85, 2.6 | Stick motes to a sundew |
| `ench_condense_radiant` | circle, enchanting 33 | 4 mote_bright | 1 mote_radiant | 130, 2.4 | Press bright motes together |
| `ench_bluelamp` | circle, enchanting 35 | 2 mote_bright + 1 ore_vitriol | 1 charm_bluelamp | 230, 2.8 | Feed motes on vitriol |
| `ench_longlamp` | circle, enchanting 48 | 1 mote_radiant + 1 dew_rimebell | 1 charm_longlamp | 480, 3.2 | Give a mote a drink |
| `ench_longlamp_pearl` | circle, enchanting 44 | 1 fd_nightpearl + 3 mote_bright | 1 charm_longlamp | 400, 3.2 | Wake a night pearl |

### 5.4 Patterns, for four rare things with one use today
| Id | Bench, skill, level | In | Makes | Sure stat | XP, s |
|---|---|---|---|---|---|
| `pat_muskhood` | tannery, leatherwork 29 | 2 leather_miretan + 1 trap_lanternmusk | lth_hood 2, "Lanternvole Hood" | magicFind | 260, 3.6 |

| Id | Name | Base, tier, level | In | Virtue | XP | Trophy line |
|---|---|---|---|---|---|---|
| `tal_glowring` | Glowring Band | ring 3, 36 | 2 crop_undercap + 1 ore_cobalt | regen | 410 | Undercap thread wound on cobalt: it goes on growing, and takes you with it. |
| `tal_ashtail` | Ashveil Band | ring 4, 49 | 1 trap_ashtail + 1 ore_star | lifeOnHit | 800 | A tail that was never where you struck: now you are not either, quite. |
| `tal_hushwing` | Hushwing Pendant | amulet 4, 58 | 1 trap_hushfeather + 1 ore_star | moveSpeed | 1000 | The feather makes no sound, and by and by neither do you. |

### 5.5 Other rows
| Id | Bench, skill, level | In | Out | XP, s | Label |
|---|---|---|---|---|---|
| `brew_dawnroot` | alembic, alchemy 9 | 2 root_dawnpetal + 1 herb_dawnpetal | 2 pot_heal_1 | 34, 2.2 | Simmer dawnpetal root |
| `cook_dawnroot` | hearth, cooking 10 | 1 root_dawnpetal + 2 fish_perch | 2 food_rootstew | 40, 2 | Stew perch with dawnpetal root |
| `tan_cure_ochre` | tannery, leatherwork 10 | 2 hide + 1 ore_ochre | 2 leather_barktan | 30, 2.2 | Rub hides with ochre |
| `smelt_ochre` | forge, smithing 10 | 4 ore_copper + 1 ore_ochre | 3 bar_copper | 27, 2.8 | Flux copper with ochre |
| `brew_stalk` | alembic, alchemy 22 | 3 stalk_mirewort + 1 hide | 2 pot_bark | 75, 2.6 | Boil mirewort stalks |
| `mason_hone_lead` | yard, stonewright 23 | 2 blk_slate + 1 ore_lead | 2 hone_burl | 88, 2.6 | Bed a hone in lead |
| `smelt_lead` | forge, smithing 23 | 4 ore_iron + 1 ore_lead | 3 bar_iron | 70, 2.8 | Flux iron with lead |
| `wood_dressedfly` | workbench, woodcraft 28 | 2 kite_pinion + 1 trap_silverquill + 1 fd_caddis | 1 tool_dressedfly | 180, 2.8 | Dress a fly |
| `wood_dressedfly_ruff` | workbench, woodcraft 24 | 3 fd_caddis + 1 pt_wolfruff | 1 tool_dressedfly | 150, 2.8 | Dress a fly in wolf's ruff |
| `cook_eggbarbel` | hearth, cooking 29 | 2 fish_barbel + 1 croft_egg | 2 food_barbel | 80, 2.2 | Coat a barbel in egg |
| `cook_undercap` | hearth, cooking 36 | 1 crop_undercap + 2 fish_pike + 1 herb_mirewort | 2 food_larderstew | 180, 2.6 | Stew undercaps with pike |
| `cook_tenchpepper` | hearth, cooking 39 | 2 fish_tench + 1 crop_cinderpepper | 2 food_pepperpike | 190, 2.6 | Pepper a tench |
| `brew_sapward` | alembic, alchemy 39 | 1 sap_ember + 4 trap_quill | 1 pot_ward | 185, 2.8 | Set quills in ember sap |
| `brew_charheal` | alembic, alchemy 39 | 1 bark_char + 1 herb_emberthistle | 1 pot_heal_3 | 120, 2.4 | Strain an elixir through char |
| `smelt_cru_3` | forge, smithing 39 | 8 ore_cobalt + 1 ware_crucible_vitriol | 6 bar_cobalt | 470, 6.4 | Smelt cobalt in a vitriol crucible |
| `tan_cure_vitriol` | tannery, leatherwork 41 | 5 hide + 1 ore_vitriol | 2 leather_smoke | 135, 2.4 | Cure hides blue |
| `cook_tenchsap` | hearth, cooking 42 | 2 fish_tench + 1 sap_ember | 2 food_pepperpike | 195, 2.6 | Glaze a tench |
| `forge_loupe` | forge, smithing 42 | 1 bar_cobalt + 1 fd_bluedrip + 1 mote_bright | 1 tool_loupe | 330, 3 | Set a blue drip in cobalt |
| `brew_gloomheal` | alembic, alchemy 46 | 1 crop_gloomroot + 2 herb_rimebell | 2 pot_heal_4 | 230, 2.8 | Press a gloomroot |
| `wood_snare_gum` | workbench, woodcraft 49 | 1 gum_ironbark + 1 plank_ash + 1 trap_emberpelt | 1 snare_emberwire | 320, 3 | Bind a snare with ironbark gum |
| `mason_hone_sky` | yard, stonewright 52 | 2 ore_skyslag + 1 blk_slate | 2 hone_star | 250, 2.8 | Cut a hone of sky slag |
| `tan_cure_gum` | tannery, leatherwork 49 | 3 hide + 1 gum_ironbark + 1 frost_shard | 2 leather_rime | 235, 2.6 | Cure hides in ironbark gum |
| `brew_dewheal` | alembic, alchemy 49 | 2 dew_rimebell + 1 herb_rimebell | 2 pot_heal_4 | 240, 2.8 | Fill a philter with dew |
| `cook_glasseel` | hearth, cooking 49 | 2 fish_glasseel + 1 salt_rime | 2 food_glasseel | 330, 2.8 | Salt a glass eel |
| `cook_glasseel_bell` | hearth, cooking 48 | 2 fish_glasseel + 1 herb_rimebell | 2 food_glasseel | 320, 2.8 | Steam a glass eel over rimebell |
| `forge_kit_sky` | forge, smithing 49 | 1 ore_skyslag + 1 plank_ash | 4 kit_mend_3 | 270, 2.8 | Pack a kit with sky slag |
| `smelt_sky` | forge, smithing 48 | 4 ore_star + 1 ore_skyslag | 3 bar_star | 330, 3 | Flux starmetal with sky slag |
| `cook_eelgourd` | hearth, cooking 55 | 2 fish_glasseel + 1 crop_frostgourd | 1 food_gourdfeast | 400, 3 | Roast eel in a frostgourd |
| `brew_flask_4` | alembic, alchemy 55 | 8 herb_rimebell + 1 ware_flask_sky | 5 pot_heal_4 | 1250, 6 | Brew a sky-glazed flask full |

The pepper row takes any fish worth the pepper: the tench goes to the Peppered Fillet of wave 2 and gets no dish of its own.
**Kiln**: `ware_crucible_vitriol`, level 38, 16 clay_blue + 4 ore_vitriol, straw, 60 s, xp 170, bank 8. `ware_flask_sky`, level 54, 8 clay_blue + 4 ore_skyslag, straw, 70 s, xp 260, bank 10.
**Changed**: `forge_relic_gloam` gives **2** Gloam Sigils (it lost value: 186 in, 165 out) and takes 2 iron bars.

### 5.6 Odd asks, wants, quests
| Good | Who, skill | The notice's reason |
|---|---|---|
| ore_ochre | pell, mining | the red line in the ledger has run out |
| ore_lead | haldric, mining | for a roof that a jackdaw has been at |
| bark_char | wynna, logging | to clear a well |
| fish_tench | wynna, fishing | for company, she says, and not for supper |
| stalk_mirewort | quartermaster, herbalism | for rope that rats will not eat |

(These five are plain goods: ask 6 to 12 of them.)
**Wants**: `food_glasseel` 2, fighters from 48, purse 1,200, one in two. `tool_dressedfly` Fishing from 20, purse 700. `tool_loupe` Mining or Stonewright from 30, purse 1,400. `charm_motelamp` fighters 18-34, purse 700. `charm_bluelamp` fighters 34-48, purse 1,400. `charm_longlamp` fighters from 50, purse 3,000. `ware_crucible_vitriol` and `ware_flask_sky` as today's crucibles and flasks (`wantWares`).

`q_roof_and_ledger`, chain. Title "Lead for the Roof". Giver `{ person: 'registrar', station: 'guildhall' }`, found "Found at Highside, with Archivist Pell". Zones 0, 2. Band 21-32, offerAt 21. Gloss: "Archivist Pell: keeper of the town's records.", C.
- Clue: `"A jackdaw has been at the roof," says Pell, "and it has begun to rain on the year of the two floods. I find that much." There is a bucket on the desk. "Lead, please, for the hole. Ochre, for the lines that ran. I would like those people to stay where they were written."`
- Nudge 1: `Both come out of rock you may know already. Look at what a vein can be worked for: copper has the yellow earth in it, and iron has the soft grey metal.`
- Nudge 2: `Work a Copper Vein for 4 Vale Ochre (Mining 8) and an Iron Vein for 6 Soft Lead (Mining 21), or buy them at the Trading Post. Hand Archivist Pell the lead, then the ochre.`

| Step | sys | Goal | Mark |
|---|---|---|---|
| Bring home 6 Soft Lead. | mining | have ore_lead 6 | zone |
| Bring home 4 Vale Ochre. | mining | have ore_ochre 4 | zone |
| Hand Pell the 6 Soft Lead. | adventurers | act give ore_lead 6, extra registrar | station guildhall |
| Hand Pell the 4 Vale Ochre. | adventurers | act give ore_ochre 4, extra registrar | station guildhall |

- Reward: 340 gold, mining 1,100, chest. Journal: `The roof is sound. Pell wrote the two floods again in ochre, every name, and read them to the bucket to be sure. The jackdaw has a nest in the bucket now. It has been entered in the ledger, under tenants.`

`q_second_drawer`, chain. Title "The Second Drawer". Giver `{ person: 'vault_clerk', station: 'vault' }`, found "Found at the Vault, with Linus Thrupp". Zones 0. Band 16-60, offerAt 16. Needs skill enchanting 14. Gloss: "Linus Thrupp: clerk of the Vault.", C.
- Clue: `Linus Thrupp slides out a drawer full of grey dust that hums. "Faint motes. People leave them. They are too small to spend and too pretty to throw away. I am told that three will make one, if somebody presses hard. I should so like to close this drawer."`
- Nudge 1: `Break old gear at the Runestone Circle for motes, or buy them. The Circle can press faint ones together, and bottle a few besides, in the right flask.`
- Nudge 2: `At the Runestone Circle, press 3 Faint Motes into a Bright Mote, twice. Then bottle a Mote Lamp: 3 Faint Motes and 1 Glazed Flask. Hand Linus the lamp at the Vault.`

| Step | sys | Goal | Mark |
|---|---|---|---|
| Press faint motes into 2 Bright Motes. | enchanting | act craft mote_bright 2 | station of the Circle |
| Bottle a Mote Lamp. | enchanting | act craft charm_motelamp 1 | station of the Circle |
| Hand Linus the Mote Lamp. | adventurers | act give charm_motelamp 1, extra vault_clerk | station vault |

- `charm_motelamp` needs Enchanting 18: the quest's own need is 14, so the card says "Enchanting 18" by the second step until then.
- Reward: 300 gold, enchanting 900, small chest. Journal: `The drawer is shut. The lamp stands on the counter, and Linus has taken to counting by it after hours. He says the motes hum when a sum is wrong. He has started leaving some wrong, for the company.`

### 5.7 Economy
- **In**: steady goods bring no coin, only other goods; a gatherer with two choices at a node sells the scarcer. **Out**: motes gain two sinks and one source (curios), so radiant motes must hold 85% of today's price; if not, condensing takes 5 bright, not 4.
- **Prices that should move**: base ores -5% at most (fewer miners at the first good, four ores and a flux for three bars). Lanternvole Musk, Ashveil Tail, Hushwing Feather +10 to 25%.
- Curios find a floor near 80% of their motes; today's collector stays the better buyer for the first of a kind.

### 5.8 Tickets
4a data-clerk: §5.1, §5.2, §5.4, §5.5, kiln, asks, wants. 4b gameplay-programmer: the 12 aims' rows in `aimBids`, curios in the pouch, unpicking, `circle` as a recipe station, finding tools. 4c ui-ux-designer: the Circle's two new lists; the player's last curio is never in the first. 4d data-clerk: quests. 4e qa-tester: a curio not on the shelf can't be unpicked; the aims' XP and gold an hour against §5.1; `scripts/balance.ts` for motes.

---

## 6. How we would know a wave failed
Measured after each wave with `scripts/dropbench.ts`, `DIAG=1` and `scripts/items.ts`, 24 seeds, means, against the commit before it. **Bold: do not release.** The rest: tune within a day, at most 25% a number.
| Measure | Failed when | First thing to turn |
|---|---|---|
| **Old staples**: essence 14 to 45 g; copper, iron, cobalt ore, rimebell, hide | under 70% of before | the row that replaced them |
| **Coin in**: gold off beasts and over the counter | more than 5% above before | what is sold over the counter, then its worth |
| **An hour in any land** at market prices, and an hour of camps | more than 15% above before without a tool, 25% with | part odds, camps first |
| **Smelting**: bars made by adventurers a day | under 90% of before (patterns crowded it out once) | the one-piece-in-mind rule |
| **Old dice**: solo and core hashes with the new tables emptied | any move at all | the new rolls' own stream |
| **Dry**: longest wait for any part or find, in kills or harvests | above its Dry number, ever | a bug |
| **Pace**: sim tick and catch-up | over 5% slower | wants checked on a turn, not each tick |
| Parts and finds sold over the counter by adventurers | over 40% of a good after two days | an ask or a want more |
| A new good's price | under 50% or over 250% of its worth for two days | its use, then its odds |
| Patterns | one makes over a third of a skill's pieces in its band, or fewer than 1 in 30 | the parts it takes |
| Tools | fewer than one hunter in ten carries one, or more than eight in ten | its price, then its wear |
| Buffs | a new tonic pushes an old one of its tier under half its sales | its length, never its strength |
| Lures | an hour of calling beats an hour of hunting by over 25% | the lure's parts |
| Odd asks | under half filled in their time | the number asked |
| Cinder | still under 22 g after wave 2 | `brick_slow` 3 cinders |
| Camp parts | none on the market two days after a wave | the crews' roll |
| Patterns, for makers | more than one in three listed pieces lies unsold for two days | 1.8, down to 1.6 |
| Bags | made goods and tools alone fill a player's bag in under 40 minutes of play | what the pouch takes |
| The player | nobody makes a pattern in their first five hours; quests taken and dropped over 30% | odds for the first of each kind: Dry halved |

**What the lead should watch by eye**: does one evening at level 10 give a moment when the player looks up? One part by 20 minutes, one find by 30, the first hook by the hour.

## 7. Out of scope
New stations or skills; new beasts; anything in a town but its people's words; the sealed lands; set pieces; fuel for the hearths; selling parts by contract to other players. Tier 3 and 4 stone (the Stonewright's next chapter: skills-next.md).

## How items are managed (gameplay-programmer)
**One entry says everything about an item.** It stands on a shelf of the item book, `src/data/book/`; the game's
tables are fed from it (`src/data/itembook.ts`, whose types say what each field means). Nothing else is written by hand:

| The entry says | and this follows |
|---|---|
| `id name icon look tier worth color desc group` | the good, its picture, its place at the Trading Post |
| `heal`, `buff` (+ `verb`: its button's word), `mend`, `edge` | what using it does; adventurers use it so too |
| `from` | who leaves it, where it turns up, what one may aim for, which boss, the shop |
| `made`, `fired` | its rows at a bench, or at the Kiln |
| `tool`, `snare`, `bait` | doubles the parts of a land family; set at a warren |
| `wanted` | which adventurers buy it to use, at what levels and purse |
| `ask` | the board's odd ask |
| `hint`, `tale` | the motto and the paragraph of its article (wiki.md §6), once found |

A shelf has four lists: `goods` (above), `patterns` (named gear with one sure stat), `talismans` (as in `talismans.ts`) and `rows`
(another way to make a good that exists, old or new). **Quests** stay words: `src/data/questitems.ts`. A realm-only beast needs no
mark: what only it leaves, and every row that needs it, is not listed solo, and the other way round on the realm.

**The files**, three a wave, so that two hands never share one (N is the wave):
| File | Holds | From this document |
|---|---|---|
| `wNraw.ts` | `goods`: parts, finds, trophies, steady goods, each with its `ask` | §2.1, 2.2, 2.6 · §3.1, 3.2, 3.6 · §4.1 · §5.1, 5.6 |
| `wNmade.ts` | `goods`: tools, draughts, food, wares, each with its own rows, firing and `wanted` | §2.3, 2.5, 2.6 · §3.3, 3.5, 3.6 · §4.2, 4.4, 4.5 · §5.2, 5.5, 5.6 |
| `wNgear.ts` | `patterns`, `talismans`, and the `rows` that make an **older** good | §2.4, 2.5 · §3.4, 3.5 · §4.3, 4.4 · §5.4, 5.5 |

A file alone fails the rules' tests while the goods it takes are in one not typed yet: run them when the wave's three are in.

### To add an item
1. Copy the nearest entry below to the **end** of its list in its file. Type the values; never rename or move a released id.
2. `npx vite-node scripts/iconsheet.ts '<look><color>' reports/mine.png` shows the picture. No two items may share one.
3. `npx vitest run tests/itemrules.test.ts tests/itembook.test.ts tests/icons.test.ts`. What fails names the item and what is wrong.
4. `npx vite-node scripts/items.ts --good pt_wolfruff` prints its links; without `--good`, the whole audit.
5. `npx vite-node scripts/simhash.ts --old` must still print main's hash: the game without the book has not moved. The plain hash
   does move with every entry (adventurers trade it): say so, and give the new one. An **older** row that is changed is put back in
   `scripts/lib/nobook.ts`, or `--old` is no longer the game before.
6. `npx vite-node scripts/itemgate.ts` (about a minute; `--realm` for the shared one; `--out`, then `--compare new.json old.json`, several seeds joined
   by commas) says what adventurers really did with it: rows a day, what lay unsold or went to the shop, and what moved among the older goods.

### The worked example: a part, a tool, a pattern, a second row
```ts
// w1raw.ts
export const W1_RAW: Shelf = {
  goods: [
    { // a PART: §2.1's row, column by column ("wolf 0.06, 42" is beast, odds, Dry; the ask is from §2.6)
      id: 'pt_wolfruff', name: "Wolf's Ruff", tier: 1, worth: 14, icon: '🧣', look: 'lock', color: '#a8a8b0', group: 'Monster parts',
      desc: 'The thick of the neck, where the wind goes to give up.',
      hint: 'The warmest part of it, and the last the wind gets to.',
      from: [{ beast: 'wolf', odds: 0.06, dry: 42 }],
      ask: { patron: 'quartermaster', skill: 'combat', why: 'for the men on the north wall' },
    },
  ],
};
// w1made.ts
export const W1_MADE: Shelf = {
  goods: [
    { // a MADE good, here a TOOL: its row (§2.5) is inside it, its buyers are from "Wants"
      id: 'tool_paringhook', name: 'Paring Hook', tier: 1, worth: 60, icon: '🪝', look: 'hook:metal', color: '#c98a52', group: 'Tools',
      desc: 'Tusk for a grip, flint for a bite. Carry it, and the beasts of woods and shore leave twice as many parts worth having. It wears out in the end.',
      tool: 1,
      made: [{ id: 'forge_paringhook', skill: 'smithing', level: 9, in: { bar_copper: 1, pt_boartusk: 1, fd_heartflint: 1 }, xp: 70, time: 2.8, name: 'Forge a paring hook' }],
      wanted: { who: ['fighters'], skill: 'combat', from: 8, to: 22, purse: 250 },
    },
  ],
};
// w1gear.ts
export const W1_GEAR: Shelf = {
  patterns: [ // named gear: the bench follows from the skill
    { id: 'pat_ruffhood', name: 'Wolfruff Hood', skill: 'leatherwork', level: 12, in: { leather_barktan: 2, pt_wolfruff: 1, fd_rootrunner: 1 }, base: 'lth_hood', tier: 1, stat: 'regen', xp: 100, time: 3.4 },
  ],
  rows: [ // one more way to make a good that exists; `n` when it makes several
    { id: 'tan_wrap_ruff', skill: 'leatherwork', level: 10, in: { pt_wolfruff: 1, resin_pine: 1, fd_rootrunner: 1 }, out: 'kit_mend_0', xp: 44, time: 2.2, name: 'Wind a ruff wrap' },
  ],
};
```
**The other sources** (one `from` may hold several):
```ts
{ find: 'tree_pine' }                    // a find; also 'crag_field', 'crop_hearthroot', 'warren_thistlehog'. Odds, dry and adventurers' rate are §1.1's unless written; from tier 3 write odds and dry
{ find: 'warren_thistlehog', level: 8 }  // only from Trapping 8 (the skill that works there)
{ beast: 'mud_gulper', odds: 0.25, dry: 10 }                   // a kind met only in camps; `agents: 0.1` on any source is an adventurer's own rate
{ beast: 'gw_rootgrubber', odds: 1, qty: [2, 2] }              // sure, two of them; 'mf_peatmaw' likewise
{ node: 'rock_copper', level: 8, xp: 20, time: 4 }             // steady work: an aim at that node
{ boss: 'wb_mossback', odds: 0.35, dry: 5 }                    // also 'rift' (any), 'rift:The Hungering Maw', 'camp:1' (its cache), 'warden' with `depth: 5`
{ shop: 40 }                             // never under its worth
```
**The other uses**: `buff: { stat: 'moveSpeed', value: 8, dur: 600 }`, `verb: 'Light'`; `mend: { pct, bestPct, best }`; `edge: { value, dur }`;
`snare: { speed: 1.3, cap: 13, uses: 45, rare: 1.1 }`; `bait: { catches: 5, extra: 0.42, rare: 3.5 }`;
`fired: { level: 13, clay: { clay_red: 12, pt_slimepip: 6 }, colour: 'orange', hold: 50, xp: 56, bank: 6 }`.
**`wanted`**: `who` is any of `fighters hunters casuals gatherers makers` (left out: anybody); `skill` may be `'total'` (levels added up);
`keep: 2` how many; `oneIn: 3` one visit in three; `instead: 'food_fenjerky'` the older good it replaces that visit.
**`group`**: a heading of `src/ui/marketgroups.ts`, or `'Finds'`, `'Tools'`. Parts go under `Monster parts`, boss things under `Trophies`.

### What the rules hold (`scripts/lib/bookrules.ts`, `tests/itemrules.test.ts`)
Every good, old or new, has a source, a use beside the counter, an emoji and a place at the Trading Post. A new one also has a `look` the kit draws, two
uses if it is a part or a find, a hint if it is found, and a buyer if it is used up. No row makes under 1.05
times what it takes, or over 1.9 (under 1.25 adventurers leave it to players: the audit says which). No part is worth over 2 gold a tier a kill, its odds counted (9 for a kind met only in camps). What the kill of an elite met only in
camps brings, its part taken as sure (coin, goods and part, gear left out), is at most twice what the land's other elites bring (lead's decision, 24 December;
the highest is the Rime Bulwark, x1.6): `tests/itemrules.test.ts`. No aim pays over twice its node's plain good. Nothing had for
coin alone sells for more over the counter, and no ring of rows breeds goods. Old offenders are named in `KNOWN`; nothing joins them.

### How it runs
- **Own dice** (`src/game/bookdrops.ts`): a chance is a hash of the realm's seed, who, their running count and the row. A new entry
  moves no old roll. Misses are kept in `PlayerState.dry` (optional, mended on load; no save version).
- **The record** (wiki.md §2.1): parts and spoils fall through `dropLoot` while the kill is recorded; a find goes through
  `noteFind` in `bookdrops.ts`, whose body is the one line the two branches' merge fills in. No hint is shown for a good not found.
- **Adventurers** (`src/game/bookfolk.ts`, `bookgear.ts`): by rule, never by name. They come by parts and finds and sell them; a maker
  keeps one row in mind for two hours, drawn by their own hash among those that leave them a fifth, more often what others bid for and what
  they hold the key of; bids up to 80% of its value (a pattern's: 1.8 times its goods, `PATTERN_VALUE`), makes it as soon as all is in the
  bag, wears it or lists it; whoever `wanted` names buys and uses. A row fed by a steady good and nothing rare goes through `aimBids`.
  A crew that clears a camp rolls each beast's part once, at the player's odds (`crewParts`). On the shared realm a hunter far from
  every player meets the realm's own kinds and the camps' among a land's kills (`farParts`: one in seven and one in fifty of them each), and everywhere the first beast of all, which they outgrow.
  Where a row makes goods and its key lies about under its worth, a maker buys four sets at once (`SETS`): a glut gets worked up.
- **The pouch** (`src/game/inventory.ts`): what has a `beast`, `find` or `boss` source goes behind the last bag slot by itself (§2.9).
- **Tests of the format** use a made-up shelf with one of everything, `tests/fixtures/bookshelf.ts`: a new field gets an entry there.
- `tests/before-kiln.ts` closes the book as well, for tests with pins older than it.

### Wave 1 through the gate (24 December)
`scripts/itemgate.ts`, against the same game with the book shut. Solo: six seeds, two days after one of warming up (measured before the last
small changes of rates). Realm: 1000 adventurers, three seeds, eight hours after four.

| | Realm | Solo |
|---|---|---|
| Coin in (limit 1.05) | x1.005 | x0.96 |
| Bars made (limit 0.90) | x1.02 | x1.01 |
| Rows made by adventurers | 40 of 46 | 28 of 37 (three seeds) |
| Patterns' pieces unsold for two days | none (a run too short to tell) | none |
| The save | x1.06 | x1.07 |

**The processor.** Against the old code without the book, both run at the same moment (24 h of catch-up, or 3 h of the realm with 1000): the realm x1.02 and
x0.99 (two seeds, before the last small cuts); **solo catch-up x1.07**, the average of four seeds (x1.11, x1.09, x1.04, x1.04). That is over the 1.05 line and was accepted by the lead
for this wave only: it is paid once, at a return, not each frame, and much of it is trade that was not there before. **Waves 2 to 4 together must not pass
x1.10 against the old code.** (The order book finds an order by its id, averages read plain columns, the makers' sums and the pieces on the board are
worked out once: none of it moves a roll.)

**A new character**, three hours by a script (half at beasts, a kill a minute; half at trees, copper, minnows and petals): a first part at 23 minutes in the
median run (83 in the unluckiest tenth), a first find at 8, some 290 g of worth, seven kinds, no bag slot taken.

**Rows no adventurer makes, and why.** `mason_ferntile`, `mason_hone_gullet`: Stonewright 26 and 21, which nobody has yet in a young realm; `mason_hone_glass`: four or
five masons are good enough, and kilnglass is a season's. `cook_roecake_egg`: eggs come from a player's own coop. `tal_mistpearl`: the pearls come in one season only.
`tal_silverspine`: it takes two Silver Quills, too rare and too dear. All are the player's to make. Solo, `brew_tendingmoss`, `brew_restless` and `pat_knotstaff` too: their parts
come a few a day. The three wares and the framed fern are bought (some 25 bids stand for each) and only a player fires a kiln.
**For wave 2**: a second, commoner use for Silver Quills; somebody who digs slate.

**What was changed after the first runs**
| What | From | To |
|---|---|---|
| Adventurers' rate: Windbent Limb, Verdigris Bloom, Storm-Killed Oak | 1 in 400 | 1 in 530 |
| Late Bud, Iron Rose, Sundew | 1 in 160 | 1 in 210 |
| Shoal Roe, Caddis | 1 in 45 | 1 in 60 |
| Hog Truffle, Peat Nut (asked for at twice their worth) | 1 in 45 | 1 in 36 |
| Moonmalt (the same) | 1 in 40 | 1 in 32 |
| Toadstone, Wolf's Ruff, Unblinking Eye | 0.015 a kill | 0.0113 |
| Hedge Token | 0.0175 | 0.0131 |
| Far hunters on the realm: its own kinds, the camps' kinds, the first beast | nothing | 0.15, 0.02 and 0.05 of a land's kills |
| A maker's purchase when a row's key good lies under 0.9 of its worth | one set | four |

**Still loose** (not one of the bold lines): of Caddis, Late Bud, Shoal Roe, Windbent Limb and Toadstone, half or more still goes to the shop on the realm, at 0.3 to 0.4 of
their worth. Another quarter less is allowed tomorrow, or a second use in wave 2.

### Wave 2 through the gate (24 December)
Beside `origin/main` at v0.253.1, same seeds (7, 11, 13) and hours, the means; 160 adventurers alone, 1000 on the realm.

| | Solo, 48 h counted | Realm of 1000, 4 h counted |
|---|---|---|
| Coin in (limit 1.05) | x0.989 | x0.995 |
| Bars made (limit 0.90) | x1.00 | x1.07 |
| Gold out | x0.987 | x1.012 |
| Save | x1.045 | x1.048 |
| Rows made by adventurers | 74 of 99 | 88 of 110 |
| **Processor** (limit 1.10 for waves 2 to 4) | **x1.08** (0.92, 1.16, 1.06, 1.19) | **x1.00** (0.99, 1.05, 0.98) |

**How far to trust the processor's number.** With other work on the PC, one build and one seed gave 0.25 to 0.37 s an hour of the realm. One pair a seed said x1.157 alone
(1.24, 1.06, 1.19); pairs run three times over, in turn, on seeds 7, 11, 13 and 17 said x1.08 on each seed's least (in the table) and x1.05 on its middle one; six seeds before the
last changes, x1.066. Take the least of three runs in turn, never one pair. Next to nothing is left under 1.10 for waves 3 and 4: they need the cost brought down first.

**A first cut, measured alone on the cloud's machine (26 December, this branch).** Solo catch-up of 24 h, process time, least of three in turn, ms, before and after: seed 7 5969 and 5708, seed 11 6617 and 6864,
seed 13 6218 and 5779: x0.976 in the mean, one seed the wrong way, and runs of one build differ by up to 22 %. Not proven, so not released; the rolls are the same. Cheaper looks at the book are not
enough: the next cut is in how often adventurers look at it, or in `driftBeliefs`.

**What was changed to get here.** Whoever had a bid standing for a good of the book to use bid for it again at each visit (`bookWants`); no more. Adventurers find Gourd Snow at
1 in 28 and an Owl Pellet at 1 in 30. The two rows of Gourd Ice at Cooking 46, in threes; the Rimesaw at Smithing 46, and a second row of it at Woodcraft 46. Two new rows:
`wood_snowtile` (Woodcraft 40) for the Winter Tile, which only high Stonewrights made, and `brew_whitemask_pearl` (Alchemy 47), a use for the Night Pearl. Camp-only elites: a whole kill
brings at most x1.6 an ordinary elite's of its level (the Rime Bulwark), under the x2 allowed, so no number was moved; `tests/itemrules.test.ts` holds it.

**Who trades what.** Over eight solo realms of 30 days every good of the book changed hands in seven; in the eighth only Gourd Ice did not (its plain row stood at Cooking 47 then). The thinnest,
in trades over the 30 days: Gourd Ice 0 to 15, Winter Tile 5 to 14, Owlwire Snare 2 to 19, Owl Pellet 2 to 24, Pellet Mash 4 to 20.

**Rows no adventurer made in those runs**, and why that is right: the Stonewright's from 38 up (nobody, or one or two, has the level; the Winter Tile has its other row), and leather, plate and talisman
rows at 49 and over (a handful are able, and the pattern must be found). `cook_gourdice` is the second way to a good whose other row is made.
`brew_restless`, `brew_latehand` and `pat_knotstaff` are made in some realms and not in others. Two rows of wave 1 were made in no run at all though many have the level: `cook_roecake_egg`
(its other row is made) and `tal_mistpearl`. All of them are the player's to make.

**Still to watch**: skills' xp in the short run counted here. Solo: Talismanry x0.67, Enchanting x0.72, Leatherwork x0.77, others x0.83 and over; the realm's four hours: Trapping x0.43,
Enchanting and Talismanry x0.56. Hands go to the new goods first; a longer run is what would tell whether it lasts.

**Last touches (24 December).** Three seeds of the realm again (7, 11, 13), before and after.
- *Sealed lands.* What only a sealed land has (`notAsked`, `src/game/bookfolk.ts`) is asked of nobody: no notice, no wish. It reads the realm's plan at each posting, so a land that is unsealed
  counts from that moment with nothing to change (`tests/sealedlands.test.ts` opens them one by one). Adventurers bring it and trade it as before. The solo game has every land open.
  Today: the seven parts of family 4's beasts and what is made of nothing else (`tool_rimesaw`, `pot_quietstep`, `cup_snowtile`, `snare_owlwire`).
- *Loose goods.* A good of the book made of older goods only (Rime Salt, the Flint Hone, the Slow Brick) needs nothing rare to be made, so it was made without end by whoever held its inputs for other work.
  Now nobody makes more of one while a batch of theirs is in the bag or on the book. Rime Salt, the three seeds' mean: made 1500 to 1160, sold to the shop 1636 to 0, price 0.49 of its worth to 0.86,
  on offer 236 to 39. Coin in x1.014 of `main` at v0.253.1, bars x1.09, save x1.050; 87 of 110 rows made (88 before; no row lost or won was made more than 66 times in the three runs).
  Solo, four seeds with v0.256.0 merged in: made 339 to 26 a run, sold to the shop 214 to 0, price about its worth; 76 of 99 rows made (74 before).
- *Finds and the rows that take them.* A find opens at the level of the first row that uses it, not after: Fox's Larder at Trapping 34 (was 37), Rimeowl Pellet at 50 (52), Gourd Snow at Cultivation 46 (52);
  the plain row of Gourd Ice moved from Cooking 45 to 46, beside the other.

### The save's diet (A and B built in v0.251.0; C to E are a plan)
**The limits** (lead's decision, 24 December): the exported form may weigh up to 1,000,000 characters, as it is a file and not what the browser stores; with waves 1
and 2, A and B it is 845,000 to 866,000 over days 12 to 24. The stored form keeps its 600,000: it is 434,000 to 439,000.
Per adventurer the exported form's line is the same one over the 160 of a grown realm: 6,250 (5,300 was the old 850,000; 5,281 here, 5,379 on GitHub's Node 22).

**The first finding: the 850k is not what a player's browser holds.** `tests/savediet.test.ts` weighs `saveJson`, the form of an exported save and of the server's documents. The
game stores `storedJson` (`saveGame`), whose rows are shorter. One realm (seed 1216, 160 adventurers, steps of an hour), in thousands of packed units (two characters each):

| | Exported form, day 24 (most, days 12 to 24) | **Stored form**, day 24 (most) |
|---|---|---|
| No book | 727 (748) | 443 (448) |
| Wave 1 | 795 (808) | 477 (488) |
| Waves 1 and 2 | 845 (857) | 510 (518) |
| All four | **930 (935)** | **552 (559)** |

**Where the stored bytes go**, all four waves, day 24 (without the book in brackets):
| Part | Units | |
|---|---|---|
| Beliefs | 75 (43) | three characters for each of 312 goods, 160 times |
| The economy's snapshots | 80 (47), of them 63 (35) prices | 100 snapshots, a number for every good that ever traded; six prices in ten are those of the snapshot before |
| Bags | 54 (37) | every good written by name |
| Price series, worn gear, deeds | 49, 87, 41 (31, 89, 40) | |

**Ways to shrink them** (stored form, all four waves)
| | Way | Saves | Lost | On load |
|---|---|---|---|---|
| A | Snapshot prices as text: a mark for "as in the one before", else three characters, as a belief's. A snapshot with a price of over four digits (92 prices of 25,795) keeps its row | 31k | nothing | the same |
| B | Bags as pairs of numbers, a good by its place in `matKeys`, as `vend` is already | 35k | nothing | the same |
| C | A belief of any good that is still its worth: a hole, and a mask of the goods written | 6k | nothing | the same |
| D | Beliefs in two characters (steps of a two-thousandth) | 25k | the fourth digit | nearly the same |
| E | A belief kept only where it is over 5% from the realm's median | 58k | three beliefs in four | another realm: who buys and who sells is decided by just those differences |

Fewer snapshots of quiet goods is what A does, without losing a chart.

**Recommended: A and B, in the stored form only.** 552k comes down to some 486k with all four waves: near what wave 1 weighs now. The test weighs the stored form with a lower
line of its own (600k), and the exported one under the lead's 1,000,000 (above).
- **Migration**: none, and no new `SAVE_VERSION`. Each goes into a new optional field beside the old one, left empty, as `memRows` and `histRows` do; `migrate()` reads both. An older
  build would find empty bags: it must be told as `memRows` is (the old field is mended, the rows are handed on), with a test of its own.
- **Reference hashes**: untouched, both. They are taken from the state, never from a save, and A and B give back the same state. The old saves' pins (s33 to s35b) weigh `saveJson`,
  so that form must not change: another reason to leave it alone. D and E would leave the hashes alone too, but not a game that is loaded again.
- **If the exported form itself must stay under 850k** with four waves, it takes 85k off 935k: A and B there (some 66k) are not enough, beliefs as text (61k more) would do; but every
  pin of an old save would have to be taken anew. Not advised.
- Size of the work: `src/game/save.ts` only, two encoders and two decoders, a file of tests like `tests/histrows.test.ts`.

### Room for waves 3 and 4 (not built)
| Need | Where it goes |
|---|---|
| trophies (§4.1) | ready: `boss`, or `beast` for a named one of the realm |
| re-carving a trophy | a field `recarve: 0.1` on the entry, read by `RECARVE_TROPHIES` (`game/talismanry.ts`) |
| a lure (§4.2) | `lure: 1` to `4`, beside `tool`; the calling itself is a new small module |
| finding tools (§5.2) | `tool` takes a second form, `{ finds: 'water' }` or `{ finds: 'rock' }`; doubled in `playerFinds` and `agentFinds` |
| rows at the Circle (§5.3) | `skill: 'enchanting'` with one line in `STATION` (itembook.ts) and the station in `recipes.ts` |
| unpicking a curio | an operation of the Circle, not an entry |
