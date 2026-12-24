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
| `boss` | 4 colossi (`wb_`), 5 rift bosses (`rb_`, new keys), `gw_den` Old Rootgrubber, `mf_pool` Peatmaw | 11 | first kill paid | paid kills |
| `res` | 24 kinds of `ALL_LORES`; 4 crags, 2 clays (new) | 30 | first harvest | harvests (`p.lore.n`; crags and clays: a new count, no perks) |
| `skill` | `SkillId` | 16 | first xp in it | **the skill's level**, crafts and Combat too |
| `item` | `MAT` id | about 220, more tonight | first time it is got by one's own hands: fallen, gathered, grown, made | how many got that way |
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

- `felled[R] = [kills, coin]`; `spoils[R][id] = [times, how many in all, which kill first]`. `id`: a good, a gear base, a unique. **Times** counts kills (harvests) that gave it at least once.
- **Everything that falls is recorded**, gear of any base too: a kind's favour for boots now shows by itself, in a pile of boots.
- **A shared kill** is one kill for each player it paid, at whatever share. The rate is then what *this* player got for their fights, which is what the owner asked for. No kill unpaid is recorded.
- **Hoarwisp's halves**: the kill is counted once, whole; what the halves leave goes to the same record.
- Elites' second table shows once one has been felled: "From its elites and captains (6 felled)".

### 2.2 What is shown
Heading, then "**97 felled. About 7 g each.**", then goods, most often first; then **Arms and armour** in one line by base ("19 pieces: boots 6, greaves 4, helms 2"), named uniques and sets each on a gilt line of their own.
| The sample | A row says |
|---|---|
| under 25 kills, or had fewer than 3 times | "3 times" (once, twice, 3 times), nothing more |
| 25 kills and 3 times | "41 times, 58 in all" and in words: "**about 2 in 5**" (`oddsWords` on the observed rate; over 1: "more than one a kill") |
| under the table, 40 kills since the last new row | "Nothing new from it in 52." True, useful, and it promises nothing either way |
| no row yet | "Nothing yet but the coin." |

The first of each says when: "first from your 31st". A new row is lit until the page has been read.
**No percentage, no "of N", no odds from the tables, at any rank.** Not on tooltips, quests, or the ground.

### 2.3 What goes, and what the ranks give instead
Gone: dark boxes and shapes, "seldom" at Practised, coded odds at Seasoned, everything named at Steeped, unique's odds, the Unfound view, a curio's silhouette, odds and pity in the harvest tips.
Instead a rank gives **words and use**: 1 its trick, 2 its ground, its usual levels and "Mark on map", 3 its card may be pinned to the hovered foe ("41 hides in 97"), 4 the last word and the gilt. Gathering perks do not change at all.
- `DROP_HINTS` and the item book's `hint` are not lost: once the player *has* the thing, its hint is the motto at the head of its article. The sentence that was a riddle reads as a remark.
- **Hearsay**: adventurers still say what they found, on the real event, in chat, where a player can remember it. The book writes down nothing it is told: `noteHearsay` goes, told names in `beastSeen` are dropped on load. A rumour is the realm's; the page is yours.
- "Known to favour it" on empty slots goes. "From: ..." on goods stays, read from the record.

## 6. One entry
**A new row in a game table is a whole article already**: title, picture, table, ground, links and lands come from data. Words are one entry in one file:
```ts
// src/data/wiki/beasts.ts   (bosses.ts, resources.ts, skills.ts, lands.ts, items.ts alike)
export const BEAST_WORDS: Words = {
  wolf: {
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
- **A new monster**: its `MONSTER` row, and one entry in `wiki/beasts.ts`. A new resource, skill or boss likewise. A test names every beast, boss, resource, skill and land whose five sections are not written, and every link that leads nowhere.
- The words are **loaded when the book is first opened** (a dynamic import, its own chunk): the game's start and the server never carry them.
