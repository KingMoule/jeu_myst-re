# The Marchbook: the game's own encyclopedia (game-designer, 2026-12-23)

Takes in the gathering lore (`data/lore.ts`, `game/lore.ts`, `ui/lore.ts`) and the monster notes (monster-lore.md; this page replaces its §2.3, §2.4 and §2.7).
**The fantasy.** Archivist Pell has spent his life on a book about everything in the march, and he has hardly left his desk. You have a copy with
empty pages. He supplies the prose, you supply the going there. After a season it is the best book in the realm, and half of it is in your hand.
**Pillars** 3, 4, 6, 7. **Owner**: "a kind of Wikipedia for our game", opened bit by bit at thresholds; drop tables built only from what this player got.
**Three rules above all others**
1. **The words are Pell's, the numbers are yours.** What an article counts, it counts from the player's own record. No coded chance is ever shown.
2. **Never a gap that points.** Nothing not yet found is named, drawn, counted or hinted at: no silhouette, no "2 more", no "complete". No count of blanks either: a count is the coded table's length.
3. **Everything opens by itself**, and everything opened stays open.

## 1. The articles
### 1.1 Which
An article's id is `<kind>.<key>`. **The list is worked out from the game's tables**, so a new row there is a new article (§6).
| Kind | Key | How many | It exists for the player | What moves it on |
|---|---|---|---|---|
| `beast` | `MONSTER` id | 42 | first paid kill | marks, as today (`p.beasts`: 1 a kill, 5 an elite or a camp's captain) |
| `boss` | 4 colossi (`wb_`), 5 rift guardians (`rb_`, new keys), the Stair's wardens (`stair_warden`), `gw_den` Old Rootgrubber, `mf_pool` Peatmaw | 12 | first kill paid | paid kills |
| `res` | 24 kinds of `ALL_LORES`; 2 crags (`crag_field`, `crag_slate`) and 2 clays (`CLAYS` ids), new | 28 | first harvest | harvests (`p.lore.n`; crags and clays: `felled`, §2.1, never `lore.n`, which would give them perks) |
| `skill` | `SkillId` | 16 | first xp in it | **the skill's level**, crafts and Combat too |
| `item` | `MAT` id | about 220, more tonight | first time it is got by one's own hands: fallen, gathered, grown, made | how many got that way (`p.got`, stops at the last threshold) |
| `land` | `ZONES` 1 to 4 | 4 | first other article of that land | how many articles of that land are open |
| `place` | `PLACES`, `FIRST_LANDS`, `REALM2_PLACES` ids with a `PLACE_LORE` text | about 25 | when found (`places` save, as today) | nothing: one page, the text that exists |

- **Why a craft is earned by its level**: it is saved already, it counts every piece made, it works for old saves and on the shared realm, and it moves at a pace the player knows. What was *made* is told by the item articles, which fill as things are made: that is the craft's drop table.
- **Not tonight**: people (nothing saves that you met one, and their cards speak), named uniques (they stand in the tables of what left them), the Stair, adventurers.

### 1.2 The sections
Five written sections, the same five names in the data for every kind; what they are headed differs. Between them stand the parts worked out from data. In reading order:
| | `look` (no heading) | worked out | `signs` | `life` | worked out | `tale` | `truth` |
|---|---|---|---|---|---|---|---|
| beast | how it strikes you; then its trick and the answer | **What it has left you** (§2) | Signs of it | How it lives | **Its ground**: land, camp, nearest hunt with "Mark on map" | What is said of it | The last word |
| boss | | **What it has left you** | How it comes | What it was | when you last fought it | What is said of it | The last word |
| res | | **What it has given you**; **What your hands know** (rank and perks) | Where to look | How it grows / How it lies | **What it goes into** | What people make of it | The last word |
| skill | | **Your standing** (level, xp, what is next); **Works of your hands** (goods made or gathered, linked) | How it is begun | The craft | shelf row, once a curio of it is found | Those who do it | The last word |
| item | its `desc`, and its hint as the motto | **Where you had it**; **What it goes into** (rows of a skill whose level the player has) | | | | A word on it (optional) | |
| land | | **Met there**, **Gathered there**, **Found there**: links to the open articles | The way in | How it came to be | | What is said of it | The last word |
| place | `PLACE_LORE` | its land | | | | | |

A section with no words written does not exist: no heading, no threshold, nothing said.

### 1.3 When each opens
Ranks (Acquainted, Practised, Seasoned, Steeped) keep their thresholds, perks and quests; the written sections fall **on and between** them.
| Kind (unit) | look | signs | rank 2: ground, coin | life | rank 3 | tale | truth, rank 4 |
|---|---|---|---|---|---|---|---|
| beast, common (marks) | 1 | 5 | 15 | 35 | 60 | 120 | **200** |
| beast, quick | 1 | 5 | 15 | 35 | 60 | 80 | **100** |
| beast, camp | 1 | 3 | 8 | 18 | 30 | 60 | **100** |
| beast, named | 1 | 2 | 3 | 5 | 8 | 13 | **20** |
| boss (kills) | 1 | 2 | | 3 | | 6 | **12** |

| Kind (unit) | look | signs | rank 1 perk | life | rank 2 | tale | rank 3 | truth, rank 4 |
|---|---|---|---|---|---|---|---|---|
| res, nodes (harvests) | 1 | 10 | 30 | 80 | 150 | 300 | 500 | **1,500** |
| res, crops | 1 | 3 | 8 | 18 | 30 | 60 | 90 | **240** |
| res, warrens | 1 | 10 | 25 | 60 | 100 | 200 | 300 | **800** |
| res, crags and clays (no perks) | 1 | 10 | | 40 | | 120 | | **400** |
| skill (level) | first xp | 5 | | 15 | | 30 | | **60** |
| land (open articles of it) | 1 | 3 | | 6 | | 10 | | **15** |
| item, common / rare (got) | 1 / 1 | | | | | 50 / 5 | | |

- **Rare** items: curios, critters, and every good of the item book whose sources are only `beast`, `find` or `boss`.
- **The pace.** A newcomer's first half hour: about 12 articles and 20 sections. An evening at one thing: a section every ten minutes or so. The last word on a common beast is an evening's hunt, on a node a week's trade, on a skill level 60, on a colossus a dozen of its wakings.
- **What a last word is worth**: Pell's one secret about the thing (never a number, never a drop), a gilt edge round the picture and a gilt mark in the contents. No power: nobody should have to read, or grind a wolf to 200, to be strong.
- **The next one is shown**, as a bar under the title: "The next section opens at 35. You are at 22." It promises prose, never a thing.

## 2. What it has left you
### 2.1 The record
Kept per player from the kill itself: the coin and each thing that **fell for this player** (at the fall, not the pick-up, so full bags lose nothing). `R` = record key.
| Record | Key |
|---|---|
| a kind's ordinary beasts | `wolf` |
| its elites, and the captains it leads camps with | `wolf*` (their odds are others: one table for both would lie about each) |
| a boss | `wb_mossback`, `rb_maw`, `gw_den`, `mf_pool` |
| a camp's cache (it stands in the article of the camp's land) | `camp1` to `camp4` |
| a node, crop, warren, crag | its `res` key: finds, curios, rare critters, anything beside the plain good |

- On `PlayerState`, all optional: `felled[R] = [kills, coin]`; `spoils[R][id] = [times, how many in all, which kill first]`; `got[id] = n`. `id`: a good, a gear base, a unique. **Times** counts kills (harvests) that gave it at least once.
- **Everything that falls is recorded**, gear of any base too: a kind's favour for boots now shows by itself, in a pile of boots.
- **A shared kill** is one kill for each player it paid, at whatever share. The rate is then what *this* player got for their fights, which is what the owner asked for. No kill unpaid is recorded.
- **Hoarwisp's halves**: the kill is counted once, whole; what the halves leave goes to the same record.
- Elites' second table shows once one has been felled: "From its elites and captains (6 felled)".

### 2.2 What is shown
Heading, then "**97 felled. About 7 g each.**", then goods, most often first; then **Arms and armour** in one line by base ("19 pieces: boots 6, greaves 4, helms 2"), named uniques and sets each on a gilt line of their own.
| The sample | A row says |
|---|---|
| under 25 kills, or had fewer than 3 times | "3 times" (once, twice, 3 times); the heading has the kills |
| 25 kills and 3 times | the raw count and the words, always both: "**41 of 97, about 2 in 5**", and small, "58 in all" when it comes in more than ones. (`oddsWords` on the observed rate; over 1, a hoarwisp's halves: "52 from 40, more than one a kill") |
| under the table, 40 kills since the last new row | "Nothing new from it in 52." True, useful, and it promises nothing either way |
| no row yet | "Nothing yet but the coin." |

The first of each says when: "first from your 31st". A new row is lit until the page has been read.
**No percentage, no count of what is still to find, no odds from the tables, at any rank.** ("Of 97" is kills, never kinds of thing.) Not on tooltips, quests, or the ground.

### 2.3 What goes, and what the ranks give instead
Gone: dark boxes and shapes, "seldom" at Practised, coded odds at Seasoned, everything named at Steeped, unique's odds, the Unfound view, a curio's silhouette, odds and pity in the harvest tips.
Instead a rank gives **words and use**: 1 its trick, 2 its ground, its usual levels and "Mark on map", 3 the line under a hovered foe adds your own best count ("Hide, 41 of 97"), 4 the last word and the gilt. Gathering perks do not change at all.
- `DROP_HINTS` and the item book's `hint` are not lost: once the player *has* the thing, its hint is the motto at the head of its article. The sentence that was a riddle reads as a remark.
- **Hearsay**: adventurers still say what they found, on the real event, in chat, where a player can remember it. The book writes down nothing it is told: `noteHearsay` goes, told names in `beastSeen` are dropped on load. A rumour is the realm's; the page is yours.
- "Known to favour it" on empty slots goes. "From: ..." on goods stays, read from the record.

## 4. How it is written
**The voice.** Archivist Pell, at his desk in Highside: exact, dry, a little vain about it, kinder than he means to be. He reports what others saw and says who is fooling whom. He may quote the people of the town (Hilde Toll on ore, Marten Withy on water, Mother Ressa on anything edible, Hessa Loy on trees, Wilf and Tib on what walks at night), at most one quote an article. Present tense, plain words, at most one joke a section, and the joke is in the fact. Never "you will find", "legend has it", "adventurers", "respawn", or any word of the interface.
| Section | Words | What it does |
|---|---|---|
| `look` | 20-35 | what you would tell a friend who has never seen one |
| `signs` | 30-50 | how to know it is near, or where it stands: ground, sound, tracks, weather. Useful on the next walk. A trade: how it is begun, and by whom |
| `life` | 45-70 | how it lives, grows, lies in the ground, is worked. The body of the article. A boss: what it was. A land: how it came to be |
| `tale` | 35-60 | people: a custom, a quarrel, a price paid, a saying |
| `truth` | 30-50 | what Pell knows and few do; it turns something said above round, and is worth the long way to it. No twist for its own sake |

**The facts a writer may use**: the thing's row in the data and its comment; `BEHAVIOR_HINTS` (data/monsters.ts) and the comment of its behaviour in `game/behaviors.ts`; `HABITS`; the texts of `data/places.ts` and `data/worldbosses.ts`; `docs/design/town/people.md`; a skill's `desc` and its rows. What a beast *does* must be true to the game. Beyond that, a writer may invent customs, sayings and dead people; never a place, a living person, a cause of the world, a mechanic or a promise.
**Never in the words** (a test reads them all)
- a digit, a level, a chance, a price, a duration in the game's terms;
- the name of any good, curio, critter, find, part or unique the thing can give, nor a hint that it gives anything ("what it leaves", "worth the trouble"). Its plain yield may be named: pine at a pine;
- "drop", "loot", "XP", an em dash;
- a colossus, a rift boss, a hidden place or a named beast, anywhere but in its own article. Elsewhere only as a link whose plain text gives nothing away: `[[boss.wb_mossback|something older]]`.

**Links**: two or three an article, `[[beast.wolf|wolves]]`, to ids of §8 only; the sentence must read well when it is plain text.
**Worked out by the game, never written**: levels, lands, nearest hunt, coin, every count and rate, ranks, perks, recipes, prices.

## 6. One entry
**A new row in a game table is a whole article already**: title, picture, table, ground, links and lands come from data. Words are one entry in one file:
```ts
// src/data/wiki/green.ts   (beasts by land: green, fen, ash, snow; then bosses, dug, grown, trades, crafts, items)
import type { Words } from '../wikidefs';
export const WORDS: Words = {
  'beast.wolf': {
    look: 'Grey, lean and never quite alone. ...',       // sections left out do not exist
    signs: '...', life: '...', tale: '...', truth: '...',
  },
};
// src/data/wikidefs.ts
export type SectionId = 'look' | 'signs' | 'life' | 'tale' | 'truth';
export type ArticleWords = Partial<Record<SectionId, string>>;
export type Words = Record<string, ArticleWords>;
```
- **A link in the words** is `[[beast.wolf|wolves]]`. It is a link when that article is open for the reader and plain "wolves" when it is not: words can never give a page away by being underlined.
- **Items need no entry**: an `ItemEntry` (items2.md) has `desc` and `hint`, and that is the article. If the good deserves a paragraph, one optional field there, `tale?: string`, is its "A word on it"; for the old goods it goes in `wiki/items.ts`.
- **A new monster**: its `MONSTER` row, and one entry in its land's file. A new resource, skill or boss likewise. A test names every beast, boss, resource, skill and land whose five sections are not written, and every link that leads nowhere.
- The words are **loaded when the book is first opened** (a dynamic import, its own chunk): the game's start and the server never carry them.

## 8. Writing brief: three lots, no file shared
**`look` of a beast exists** (`HABITS`, else `def.lore` in monsters.ts): copy it into the entry word for word, do not rewrite it; its other four sections are new, and say more than it does. For all others, write all five. 468 new sections, some 20,000 words.
Write an article whole before the next. In one file no two sections of a kind open the same way, no joke comes twice, and no `truth` is "it is lonely". One file, one export `WORDS`, in the order below; strings in single quotes; format §6; the type's import resolves once the skeleton is in. Files are in `src/data/wiki/`.
| Lot | File | Articles | New sections |
|---|---|---|---|
| **A** (160) | `green.ts` | `beast.` moss_slime, boar, wolf, bandit, thicket_whelp, bramblekite, mossweaver, snagroot, stonebrow_ram, shingle_urchin, reedback_snapper, wat_coppersmile, old_clatterjack, gristlejaw | 56 |
| | `fen.ts` | `beast.` toad, lurker, husk, mud_gulper, fen_leaper, siltcoil, fen_tender, hollin_stag, lampmoth, hackthorn, thrumgill | 44 |
| | `bosses.ts` | `boss.` wb_mossback, wb_murkmother, wb_kilnheart, wb_shepherd (data/worldbosses.ts); rb_maw, rb_veyr, rb_gorrath, rb_hollowbone, rb_bell (`RIFT_BOSSES`, in order); gw_den (Old Rootgrubber, data/places.ts), mf_pool (the Peatmaw, data/keepingpool.ts); stair_warden (whatever holds the last room of a floor of the Hollow Stair: a post, not a beast; `DELVE_BIOMES` in game/dungeon.ts) | 60 |
| **B** (148) | `ash.ts` | `beast.` imp, golem, raider, ember_skulk, kindlehound, slagheaver, sootshell, cinder_mole, ashrunner, ashbanner_vell | 40 |
| | `snow.ts` | `beast.` wraith, troll, stalker, drift_lurker, snowheaver, hoarwisp, rime_bulwark | 28 |
| | `grown.ts` | `res.` fish_minnow, fish_trout, fish_pike, fish_glow, herb_dawnpetal, herb_mirewort, herb_emberthistle, herb_rimebell, crop_hearthroot, crop_moonbarley, crop_cinderpepper, crop_frostgourd, warren_thistlehog, warren_mirevole, warren_smoulderfox, warren_rimeowl | 80 |
| **C** (160) | `dug.ts` | `res.` tree_pine, tree_oak, tree_ash, tree_iron, rock_copper, rock_iron, rock_cobalt, rock_star, crag_field, crag_slate, clay_red, clay_blue | 60 |
| | `trades.ts` | `skill.` combat, logging, mining, fishing, herbalism, cultivation, trapping; `land.` 1 Greenwood, 2 Mirefen, 3 Ashen Reach, 4 Whitewold (`ZONES`) | 55 |
| | `crafts.ts` | `skill.` smithing, cooking, woodcraft, alchemy, enchanting, talismanry, leatherwork, stonewright, kilncraft | 45 |

Order inside a lot if time runs out: as listed. `items.ts` starts empty (a `tale` for old goods comes after release). Places need nothing: `PLACE_LORE` is their article.
**The model**, to be matched in tone, not in shape:
> **Grey Wolf.** *Signs of it.* A track like a dog's, but in a straight line: a dog goes and looks at things. If the birds along the wood's edge stop all at once, something has already counted you, and it is worth asking how many of it there are.
> *The last word.* I measured how far the call carries, with a pot, a ladle and a patient boy. It is no distance at all. So a wolf does not keep near its fellows because it is fond of them. It keeps near them because it knows exactly how far it can shout.
