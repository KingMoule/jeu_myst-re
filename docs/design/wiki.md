# The Marchbook: the game's own encyclopedia (game-designer, 2026-12-23)

> **Second edition: `wiki2.md` (2026-12-24).** Still in force here: §1.1, §1.3, §2, §4, §5, §6, §8. Replaced there: rule 2 below (a page may be a
> stub; an unfound thing is still never named or counted), rule 1's reach (chances are yours, plain facts are the game's), the order in §1.2,
> all of §3 and the build plan of §7. §7 stays as the record of what v0.247.0 built.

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
| `boss` (Rootgrubber, beaten once in a life: his whole page at the first) | 4 colossi (`wb_`), 5 rift guardians (`rb_`, new keys), the Stair's wardens (`stair_warden`), `gw_den` Old Rootgrubber, `mf_pool` Peatmaw | 12 | first kill paid | paid kills |
| `res` | 24 kinds of `ALL_LORES`; 2 crags (`crag_field`, `crag_slate`) and 2 clays (`CLAYS` ids), new | 28 | first harvest | harvests (`p.lore.n`; crags and clays: `spoils[key].n`, §2.1, never `lore.n`, which would give them perks) |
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
| boss | | **What it has left you** | How it comes | What it was | | What is said of it | The last word |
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
- **The next one is shown**, as a bar under the title: "The next section opens at 35 marks. You are at 22. A kill is one mark, an elite is 5." It promises prose, never a thing.

## 2. What it has left you
### 2.1 The record
Kept per player from the kill itself: the coin, and each thing that **fell for this player** (at the fall, not the pick-up, so full bags lose nothing). Built: `src/game/spoils.ts`, `PlayerState.spoils`, read through `spoilsOf`, `spoilKinds`, `fellFrom`; its header comment is the rule. In short:
- **Everything that falls is recorded**, gear of any base too: a kind's favour for boots now shows by itself, in a pile of boots.
- **A shared kill** is one kill for each player it paid, at whatever share: the rate is what *this* player got for their fights. An unpaid kill is not recorded.
- **Elites have a table of their own** under the first ("From its elites, 6 felled"): their odds are others, and one table would lie about both. A camp's captain counts with its kind. A named beast is a kind.
- **Bosses**: each colossus, each of the five rift guardians, the Stair's wardens (one record, whatever wears the part), Rootgrubber and the Peatmaw. Everything given for the kill counts, a colossus' extra pieces too.
- **Camps**: each beast in its own record. The cache by the banner, a bounty's pay and a raid's reward are nobody's fall: in no table.
- **Times** are kills, not pieces; a hoarwisp and its halves are one kill. No rate passes one in one.
- **Harvests keep the same record** (new, ticket H), by `res` key: `n` harvests, and what turned up *beside* the plain good: finds, curios, critters, seeds. So a tree's table is built like a wolf's.
- **Goods** need only a count: `PlayerState.got[id]`, capped at the article's last threshold (50, rare 5).

### 2.2 What is shown
Heading, then "**97 felled. About 7 g each.**", then goods, most often first; then **Arms and armour** in one line by base ("19 pieces: boots 6, greaves 4, helms 2"), named uniques and sets each on a gilt line of their own, before the gear.
| The sample | A row says |
|---|---|
| under 25 kills, or had fewer than 3 times | "3 times" (once, twice, 3 times); the heading has the kills |
| 25 kills and 3 times | the raw count and the words, always both: "**41 of 97, about 2 in 5**", and small, "58 in all" when it comes in more than ones. (`oddsWords` on the observed rate) |
| no row yet | "Nothing yet but the coin." |

A new row is lit until the page has been read.
**No percentage, no count of what is still to find, no odds from the tables, at any rank.** ("Of 97" is kills, never kinds of thing.) Not on tooltips, quests, or the ground.

### 2.3 What goes, and what the ranks give instead
Gone: dark boxes and shapes, "seldom" at Practised, coded odds at Seasoned, everything named at Steeped, unique's odds, the Unfound view, a curio's silhouette, odds and pity in the harvest tips, "2 more kinds you have not met".
Instead a rank gives **words and use**: 1 its trick, 2 its ground, its usual levels and "Mark on map", 3 the line under a hovered foe adds your own best count ("Hide, 41 of 97"), 4 the last word and the gilt. Gathering perks do not change at all; the article lists those earned and the next one.
- `DROP_HINTS` and the item book's `hint` are not lost: once the player *has* the thing, its hint is the motto at the head of its article. The sentence that was a riddle reads as a remark.
- **Hearsay**: adventurers still say what they found, on the real event, in chat, where a player can remember it. The book writes down nothing it is told: `noteHearsay` goes, told names in `beastSeen` are dropped on load. A rumour is the realm's; the page is yours.
- "Known to favour it" on empty slots goes. "From: ..." on goods stays, read from the record.

## 3. The reading
### 3.1 The page: two hands
Not a form, not a card in a tooltip: **a window of its own**, and two hands on every page. **Pell's column** is the prose on the game's warm ground, some 60 letters a line, 15 px on 1.6, headings in small capitals. **Your margin** runs beside it in the notes' colour (`LORE_COLOR`), a little slanted: the table, the counts, the ground, the rank. He writes, you annotate. No boxed fact sheet at the top right, no rows of blue links.
- Top: the picture (the thing as it stands in the world, as if pasted in), the name, a line under it ("A beast of the Greenwood. Level 7 and up."), the rank's pips, and a bar: "The next section opens at 35 marks. You are at 22. A kill is one mark, an elite is 5."
- Then the order of §1.2. A section opened since the last reading has a gilt initial and "new" by its heading until the page is left.
- Foot: "See also", up to six open articles, worked out, never written; under it the pages before and after this one on its shelf (the reader's own, so no gap shows). A leaf comes in from the side it is turned from.
- A list of names over 14 is folded at 12 ("Read on down the list").
- The window stands clear of the side menu, the map and the player's own frame: one may walk and read.
### 3.2 The links (dotted underline; one that is not open is plain text)
beast and boss to land and to each good in the table · good to every record it stands in, to the resource it comes from, to the skill and goods of each row shown · resource to skill, land, goods · skill to resources met and goods made · land to all of its own · and `[[...]]` in the words. Back and forward, 30 pages deep.
### 3.3 The contents
Left on desktop, 220 px: **Creatures** (by land), **The great ones**, **What is dug and grown** (by trade), **Trades**, **Goods** (by the Trading Post's groups), **Lands and places**. Open articles only, folded by group, a gilt dot on what has something new. An empty group is not listed. No totals but "Your copy holds 41 articles."
**The first page**, when nothing was asked for: *Newly opened*, the last eight, one row an article; *Close to opening*, the three articles nearest their next section ("Grey Wolf: up to 4 more kills", "Pine Tree: 4 more harvests"), so there is always a small next goal; the ferryman's box (today's button in the Lore tab).
**Search**, on top: names of open articles, then the words of open sections. Nothing found, whatever was typed: "Your copy has nothing under that name."
### 3.4 The ways in
| From | How |
|---|---|
| anywhere | **L**, or "Marchbook" in the side menu (phones: the menu sheet), a gilt dot on it while something is unread |
| a foe, node, crop, warren or place under the mouse | **L** opens its article. A foe, node or good without one: the first page, which says "Your copy has no page on that yet". A place not found is nothing under the mouse: it must not show by an answer |
| a good under the mouse (bags, vault, market, a recipe) | **L**; its tip ends with "L: read about it" when there is an article |
| a good, right-click or long press | "Read about it" in its menu |
| a foe or node, phones | long press, when it has an article (`TouchHooks.longWorld`) |
| Skills panel | the Lore tab becomes "Open the Marchbook"; each skill's row has a small book button |
| the toast of a new section | a click opens it there |

**News** is worked out on the player's own page by comparing what is open with a moment ago (at most every 2 s), so solo and the realm do the same: "📖 Grey Wolf: Signs of it", one toast in 20 s at most, the rest only light the dot. Rank toasts stay; a section that opens with a rank adds none. Goods never toast. A last word has the `levelup` sound.
**Phone**: a full sheet; contents and article are two screens with a back arrow; the margin's notes stand between the sections as slips the full width; rows 44 px. On its side: the contents beside the first page, the notes in their margin. **Keyboard**: links and contents are buttons, Escape closes, focus goes to the title of the page opened.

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

## 5. Saves and the shared realm
- `spoils` and `got`: optional, made on first use, mended by `migrate`. **No SAVE_VERSION bump.** A new game holds neither.
- **Nothing earned is lost.** Marks, lore counts, curios, perks, the shelf and `beastDry` stay. So on the first day an old player's beasts, resources, skills and lands stand open as far as they have come.
- **Old notes of drops** (`beastSeen`, the numbers): "Had before you began to count: Hide, Coil Skin" under the table, until it falls again and becomes a row; rates are over the new count alone. `beastSeen` is read, no longer written; told names go. `adoptBeasts` still credits marks, but no longer guesses drops from the coded chances.
- **Goods**, once, when `got` is missing (`adoptGoods`, beside `adoptBeasts`: solo at the start, on a realm in `addActor`): 1 for each good in the bags, the vault and on the shelf, each curio found, each good in `beastSeen`; what `tele` says was crafted, up to the cap.
- **Bosses** begin at none (nothing says which were felled), but Rootgrubber and the Peatmaw, if `places` has them found: one kill.
- **What has been read** is the reader's, not the character's: `localStorage` `hm.book.<name>`. Missing: everything open counts as read, so nobody comes back to three hundred gilt dots.
- **Realm**: the server writes the record for the acting player and the fields reach the page with the others; the page works everything out from them and redraws on `spoils`, `got`, `lore`, `beasts`, `xp`. A changed field is sent whole, hence the cap on `got`.
- **Adventurers** keep no books: their finds are said in chat, as today. No ledger entry, price or roll changes: **both solo hashes must stay**.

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

## 7. Build plan
A ticket touches its files only. The hooks in `src/game` stand in ITEMS' files: a line or two each, agreed by the lead and merged with care.
### 7.1 Interfaces (ticket S; everything else builds on them)
```ts
// src/data/wikidefs.ts (pure): SectionId, ArticleWords, Words (§6), and
export type ArticleKind = 'beast' | 'boss' | 'res' | 'skill' | 'item' | 'land' | 'place';
export interface Step { at: number; what: SectionId | 'ground' | 'perk' | 'badge' }
export const STEPS: Record<string, readonly Step[]>;  // §1.3, a row each: common, quick, camp, named, boss, node, crop, warren, plain (crags, clays), skill, land, item, rare, place
export const HEADINGS: Record<ArticleKind, Partial<Record<SectionId, string>>>;  // §1.2
export const BOSSES: readonly { key: string; record: string; name: string; land?: number }[];  // the twelve; record: its key in `spoils`
export const RATE = { kills: 25, times: 3 };
export function rateLine(times: number, kills: number): string;  // §2.2: "3 times" or "41 of 97, about 2 in 5"
// src/game/wiki.ts (DOM-free; reads only)
export interface Line { text: string; link?: string; mark?: string }  // mark: a kind, for "Mark on map"
export interface Note { after: 'look' | 'life'; title: string; lines: Line[] }
export interface ArticleHead { id: string; kind: ArticleKind; key: string; name: string; group: string; have: number; steps: readonly Step[] }
export interface ArticleView extends ArticleHead {
  under: string; color?: string; unit: string; rank?: number;
  motto?: string; opening?: string;  // an item's hint and desc, a place's text; a beast's trick is a Note
  spoils?: Spoils;                   // spoils.ts, as it is
  notes: Note[]; see: string[];
}
export function openArticles(g: Game): ArticleHead[];
export function article(g: Game, id: string): ArticleView | null;  // null: not open for this player
export function articleOf(g: Game, what: { mob?: string; boss?: string; node?: string; mat?: string; place?: string; skill?: string }): string | null;  // null too when it is not open
```
The page leaves out a step whose words do not exist; "next" is the first step left above `have`.
### 7.2 Tickets
| Ticket | Wave | Who | Files | What |
|---|---|---|---|---|
| **R** (under way) | 0 | gameplay-programmer | `src/game/spoils.ts` and its hooks (`game.ts`, `behaviors.ts`, `save.ts`, `state.ts`), `tests/spoils.test.ts` | §2.1; a record for each rift guardian |
| **S** | 0 | gameplay-programmer | `src/data/wikidefs.ts` (whole), `src/game/wiki.ts` (signatures, returning nothing), `src/data/wiki/index.ts`, `items.ts` (empty) | §7.1. `index.ts` merges the ten words files; a file not written yet is an empty `WORDS` |
| **H** | 1 | gameplay-programmer | `src/game/beastlore.ts`, `src/data/beastlore.ts`, `src/game/lore.ts`, `spoils.ts`, `game.ts`, `farming.ts`, `trapping.ts`, `kiln.ts`, `sim.ts`, `elites.ts`, `regionals.ts`, `state.ts`, `save.ts`; `tests/beastlore`, `beasthooks`, `beasthearsay` | what R has not already done of: harvests in the record; `got` and `adoptGoods`; the page of dark boxes (`beastPage`, `boxOf`, `named`, `favouring`), `noteDrop` and `noteHearsay` go; `sourcesOf` reads `fellFrom`; `beastBadge` adds the best row at Seasoned ("Hide, 41 of 97"); kept as they are: marks, ranks, `rollCarried`, `beastDry`, quests' `lore` condition, hunts |
| **G** | 1 | builder | `src/game/wiki.ts`, `tests/wiki.test.ts` | the bodies, from §1, §2.2, §3.2. Reads `p.got ?? {}`: works before H is in |
| **U** | 1 | ui-ux-designer | `src/ui/wiki.ts`, `src/ui/wiki.css`, `tests/wikiui.test.ts` | §3.1 to §3.3, on a fixture of three views (a beast at 22 marks, a good, a skill). `class Marchbook { open(id?), back(), close(), render() }`; words by `import('../data/wiki')`, a quiet line while they load |
| **N** | 1 | builder | `src/ui/wikinews.ts`, `tests/wikinews.test.ts` | News and what has been read: `diff(before, now)`, the 2 s and 20 s rules, a storage that may be missing or broken |
| **A, B, C** | 1 | three writers | §8 | §4, §8 |
| **T** | 1 | builder | `tests/wikiwords.test.ts` | §4's never-list, lengths (a fifth either way), every link leads to an id of §8, all five sections of each |
| **X** | 2 | builder | `src/ui/ui.ts`, `src/main.ts`, `src/ui/lore.ts`, `src/ui/beastlore.ts` and `.css`, `src/net/realmview.ts`; `tests/beastpanel`, `beastui`, `beasttext`, `beastwhole`, `qa_beasts`, `qa_beasts_b`, `gathering2`, `gathering3` | §3.4; the Lore tab and the Beasts half out (`sourcesLine` moves to `wiki.ts`' words); tests of dark boxes and coded odds are replaced by those of §7.3, not relaxed. The goal hint "see the Lore tab" (`goals.ts`, one line, ITEMS) |
| **E** | 2 | narrative-designer | `src/data/wiki/*` | reads everything once, in one voice; cuts repeats across articles |
| **Q** | 3 | qa-tester, shot-checker | none | §7.3; shots: first page, wolf at 1, 22 and 200, a node, a trade, a good, on desktop, phone and `?2d` |

`game.ts` is R's in wave 0 and H's in wave 1: never two hands on it at once, ITEMS' branch included.
**Clock**: wave 0 by 00:15, wave 1 by 02:15, wave 2 by 03:45, wave 3 and mends by 05:15. **If late**, leave out in this order: search in the words, *Close to opening*, `tale` of the resources, the harvests' record. Never: the kills' record, old players' credit, the rule of no gaps.
### 7.3 Accepted when
1. 300 kills of every kind on a real seed: no view, no text of the page and no search names a good that has not fallen. The same with a told name in `beastSeen`.
2. The rate is the record's: with a row's chance doubled in a test, words change only as the record does. At 24 kills, or 2 times, none.
3. Two players on one kill: each record holds what fell to them. An elite goes to its own table. A hoarwisp and its halves are one.
4. A v0.244.0 save (500 wolves, five curios) opens as far as its marks, keeps its perks, shows its old finds as had before; loaded twice, the same. A new game's save has neither field.
5. A new game's first kill opens an article, the toast says so, its click opens it, and two sections more come within 15 kills.
6. A kind added in a test by its `MONSTER` row alone reads whole, with no empty heading.
7. `spoils` of a player with everything stays under 40 KB. Both solo hashes unchanged. The main bundle grows by less than 25 KB: the words are in a chunk of their own.

**To watch**: how many open the book after the first day, and from where; whether 25 kills is too few for a rate that people then repeat in chat.
**Not in this version**: people, uniques of their own, the Stair's floors, camps' caches, books found in the world, a reader's own notes in the margin (the page is made for them: the first thing to add).
**For ITEMS**: the Hint column of items2.md is now read *after* the first find, as the motto of the good's article; no text changes, only "shown in the notes before the good is seen" does. Their parts and finds must fall through `dropLoot` while `fallen` is set, or call the harvest's `noteFind`, to enter the record. `tale?` joins `ItemEntry` when they have a free hand.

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
