# The Marchbook, second edition: a reference wiki (game-designer, 2026-12-24)

**Still in force from `wiki.md`**: §1.1 (kinds), §1.3 (thresholds), §2 (the own-record tables), §4 and §8 (Pell's voice), §5 (saves), §6.
**Replaced here**: its rule 2 (now §3 below), §1.2's order, all of §3 (the reading), §7 (build plan).

## 1. Why
**Owner** (priority 6, 2026-12-24): it must look and work like the fan wiki of a big MMO, "a reference site one searches and clicks through, not a book one
reads". **Fantasy**: the best site about the march, open on your second screen, and you are the one filling it in. **Pillars** 3, 4, 6, 7.
**What is wrong today**: a 1000x560 window shows one picture and a section and a half of serif prose. No facts box, table, list or path; what a
player looks up in the middle of a task (where from, what for, what level, what does it take) is in slanted margin notes or nowhere.
**What we take from the model**: its structure and habits only. Never its texts, pictures, logo, name, parchment skin or blue links.
Ours stays dark walnut and brass, from the kit's tokens (`look2-ui.md` §2). Name (the Marchbook) and key (L) do not change.

Five questions decide every template: **where do I get it, what is it for, what do I need, where is it, what does it give.** A page answers
those it can in its first screen (1280x720), before any prose.

## 2. The site
### 2.1 The frame (desktop)
```
+------------------------------------------------------------------------------------------+
| (book) The Marchbook   < >   [ Search the Marchbook...              / ]              [x]  | 44 px
+-------------+----------------------------------------------------------------------------+
| Main page   | Main page > Creatures > The Greenwood                                       |
| CREATURES   | Wolf                                                 +--------------------+ |
|  Beasts     | ----------------------------------------------------| Wolf               | |
|  Great ones | **Wolf** is a beast of the Greenwood. <Pell: look>   |   [picture 132]    | |
| GOODS       |                                                      | Land   Greenwood   | |
|  Food ...   | Contents [hide]                                      | Level  7 and up    | |
| ARMS        |  1 What it has left you   2 Signs of it ...          | Health 214 at 7    | |
| TRADES      |                                                      | Felled 97          | |
| MAKING      | What it has left you                                 | [Mark on map]      | |
| THE LAND    | | Thing | Came | How often | In all | Price |         +--------------------+ |
| GUIDES      | ...                                                                        |
| Recent      | [navbox: Beasts of the Greenwood]   Categories: Beasts | The Greenwood      |
+-------------+----------------------------------------------------------------------------+
```
(The figures in the sketch are examples.)
- Window: `min(1160px, 100vw - 48px)` by `min(860px, 100vh - 56px)`. Nav column 176 px. Infobox 264 px, floated right, first in reading order
  after the title. The page column scrolls; header and nav stay.
- Type: Georgia for the page title and section titles, the interface's Segoe for everything else, prose too, 14 px on 1.55. No drop caps, tilted
  picture, slanted margin or leaf-turn. Section titles have a rule under them. Links: `--brass-hi`, underlined under the pointer.
- **Header**: name (goes to the main page), back, forward, search, close. `/` or Ctrl+F puts the caret in the search while the window is open.
- **Path** over the title: main page > portal > list, each a link. No tabs: a page has one side only. No discussion, edit or history.
- **Contents box**: from three sections up, one numbered line each, foldable, the fold remembered for the session. Never sticky.
- **Foot**, in this order: See also (up to 6, `see` of today), navboxes (at most two), categories.

### 2.2 The navigation column
Entries go to **list pages**, never to single articles (today's column holds every article: that is what lists are for now). An entry shows only when its list
has a page in it; so does a group. No numbers beside them.
| Group | Entries |
|---|---|
| (none) | Main page |
| Creatures | Beasts, Great ones |
| Goods | Food, Draughts and tonics, Materials, Finds, All goods |
| Arms and armour | Weapons, Off hand, Armour, Rings and amulets |
| Trades | the skills, each to its own page |
| Making | one per station the player has a visible recipe for |
| The land | Lands, Places, then resources by trade: Trees, Veins, Waters, Herbs, Crops, Warrens, Crags and clays |
| Guides | R2: Quests, People, Shops, Guides |
| Recent | the last 6 pages read, this session |

### 2.3 The main page
1. A welcome band: name of the site, "**N pages** in <reader>'s copy", and the search box again, large. (N counts what is there; never "of".)
2. **Portals**: a grid of tiles, icon and word, one per group above, plus Food, Weapons and "What can I make?" (the Making list at `Ready`).
3. **Trades**: the row of skill icons with your level, each a link.
4. Two columns: **New in your copy** (the 8 newest openings, as today's `newly`) and **Featured page** (one page a game day, picked by the
   day's number from pages with a `look`; picture, first sentences, "Read on"). An empty box is not drawn; for a newcomer the
   left one is replaced by **Good places to start**: your best trade, Food, the Forge, the first quest (R2).
5. The ferry entry of today, last, as a plain link.

### 2.4 Search
- Suggestions from the first letter, under the box: up to 8 (6 on a phone), each with picture, title and kind ("Food", "Beast of the Greenwood"). Arrows
  and Enter; Enter alone takes the first. The last row, "All results for ...", opens a results page grouped by kind.
- Order: title equal, title begins, a word of it begins, alias, kind word ("food", "vein"), then Pell's text (today's `said` hits, results page only).
- **Aliases are worked out, not typed**: plural and singular; words in any order ("sword copper"); recipe names; the plain good of a resource and the reverse;
  stat words ("heal", "armour") for goods that give them; tier names ("Iron Sword" goes to the Sword page at its Iron row).
- Nothing found: "Nothing by that name in your copy." The same words for a thing that exists and is not known. It never confirms.

### 2.5 List pages
One component for all: a sentence, filter chips (`filterHtml`), the table, headings that sort (a second click reverses; default in bold below). The first column
is always picture and link. A cell the player has not earned is an en dash with the tip "Not noted yet".
| Id | Columns (default sort) | Chips |
|---|---|---|
| `list.beasts` | Creature, **Level**, Land, Habit, Felled | by land |
| `list.greats` | Name, Where, **Felled** | |
| `list.food` | Food, **Heals**, Gives, Level to make, Price | Can make, Carried |
| `list.draughts` | Draught, Does, Lasts, **Level to make**, Price | Can make, Carried |
| `list.goods` | Good, **Kind**, Comes from, Used for (n known uses), Price, Had | the Trading Post's groups |
| `list.gear.<weapon,offhand,armour,jewel>` | Piece, Slot, **Level to make**, Made at, Damage or Armour, Health | by slot, Can make |
| `list.res.<skill>` | Name, **Level**, Gives, XP, Land, Taken | Can work |
| `list.making.<station>` | Makes, **Level**, Takes, XP | Ready, then its groups (`craftKind`) |
| `list.trades`, `list.lands`, `list.places` | Name, your level / levels / land | |
Categories at the foot of a page are links to a list with its chip already set. There are no other category pages.

### 2.6 Links
- Every name of a known thing is a link, everywhere: cells, infobox, prose, navboxes. A name that is not known is not written (§3).
- **Preview**: 250 ms over a link shows a card: picture, title, kind, the infobox's first three facts, the first sentence. For a good, `ui.matTip` as it is.
  Mouse only; a finger follows the link.
- **Navbox**: a foldable band at the foot, a family laid out by rows (Bars: Copper, Iron...; Beasts of the Greenwood), this page in bold, not a link. Known
  names only. Open on a desktop, folded on a phone. Two at most: the thing's own family, then its trade or land.

## 3. What is shown when
### 3.1 Two doors
A thing is **known**, and so has a page, a name and links, by either door.
- **Yours**: open today by your own record (`headOf`). Unchanged: same counters, same thresholds, same news and gilt.
- **Shown**: the game already names it to this player in a window. Then it has a page with its public facts and no prose of Pell's.

| Shown because | Rule in code | What it opens |
|---|---|---|
| it is on a bench's list | `recipeState(g, r) !== 'hidden'` (15 levels ahead; a patron's secret once they know you) | what it makes, all it takes, the gear base |
| the counter sells it | `g.vendorStock()` | the good |
| you hold it | bags, vault, worn | the good, the base |
| your trade will reach it | resource level <= your level + 15, the benches' own reach | the resource and its plain good |
| it is a trade | always | the 16 skill pages |
| quest log, people, systems | R2, §4.8 to §4.11 | their pages |

**Measured** (solo, scratch script): a new character's benches list 82 recipes; with the counter and the resources in reach that names 89 goods and all 16 gear bases, where
today's book has 0 articles. At level 20 in everything 156 goods, from 45 on 181 of 222. So minute 10 gets about a hundred useful pages, and nothing in them is news to the crafting window.

**Quiet pages.** Benches also name strange goods they take (a find, a beast's part, a rare critter's fur) long before one is had: about twenty at level 1. Such a good has a page, since
a player who reads its name on a recipe must be able to look it up: what it is, what it is for. But as long as you neither had nor hold one and no source of it is known (no visible recipe, counter, resource in reach or beast of `sourcesOf`), it is
**quiet**: reached by link, search and "Look it up" only; in no list, navbox, featured page or count of pages. Its Where from is the stub sentence of §3.2. Lists of them would be a checklist of the unfound.

**The Trading Post's list does not count.** It names all 222 goods from the first day, so by the letter it could. But of the 41 the other doors never reach, 24 are the curios, and most of the rest are motes, a rift's ember,
beasts' parts and deep seeds: counting it would add mostly surprises. On those rows "Look it up" is not offered until the good is had.

**Not known, ever, until yours**: a beast or great one not felled, what anything drops, a curio, a unique, a set, a place. And of a quiet good: where it comes from.

**What is shown never goes dark.** Bags empty and a kind of favour can fall, so an id once shown is kept with the reading marks (`hm.book.<name>`, `seen: string[]`), not in the save.
Another browser forgets only what was held and never gathered, made or found; it comes back when held.
Shown pages make no toast, no gilt dot and no "new" line, and do not count toward a land's article (`STEPS.land` counts open ones, as today).

### 3.2 The new rule 2: a stub may be short, it may never point
The old rule ("never show that something is missing") goes for whole pages and stays for contents. A wiki with short pages looks alive; a wiki that hides them looks empty.
- **Allowed**: a stub line at the head of a *shown* page: "This page is a stub. It will grow as you gather, make or find the thing." An en dash for an infobox fact
  that opens at a rank of your own. One plain sentence in three sections a reader expects: What it has left you ("Nothing yet but the coin."), Where from
  ("Nobody has written down where it comes from. The Trading Post deals in it."), Where it is ("Not noted yet.").
- **Never**: the name, picture, number, kind or rarity of an unfound thing; "2 more"; a percentage of completion; an empty row; a locked section's title;
  a red link. A drop table is as long as what fell and says nothing of its length.
- Progress stays in the infobox's last row, in your unit: "Next page of notes: 12 of 15 felled" (`leftLine` of today).

### 3.3 The new rule 1: chances are yours, facts are the game's
What the interface already tells, or a build is planned on (level, heal, effect, recipe, XP, price, health), comes from the tables. **How often a thing falls, and that it
falls at all, comes only from the record**, by `rateLine`. No coded chance, pity or roll range, on any page.

### 3.4 Infobox facts and when they open
| Kind | At once | Later, on the steps that exist |
|---|---|---|
| Beast | picture, land, habit (the hover's own hint), felled, elites felled | rank 2 `ground`: levels, haunts, "Mark on map"; rank 3 `badge`: **health and blow at its lowest level** (new, `monsterStats`), your best count; rank 4: gilt frame |
| Great one | picture, land or "Any rift", felled | |
| Resource | picture, trade, level, gives, XP, land, taken | each perk earned; the next one, as today |
| Good | picture, kind, tier, heals or effect and time, sells to the counter for, price now, held (bags and vault) | had in all (`gotCount`, "50 or more" at the cap) |
| Gear base | picture, slot, hand or reach, speed, made at | |
| Trade | icon, your level, XP to the next, best thing you can make or work | |
| Land | levels, pages opened there | |
| Place | land, when found | |
Health and blow are for a plain one of the kind; an elite's are not stated. On the realm they use the realm's floor (`levelFloor`), like the level line.
Pell's sections keep their thresholds and headings and stand as ordinary sections. While the words load, everything else is already on the page.

## 4. The templates
Order is fixed; a section with nothing to say is left out, but for the three of §3.2. **Lead** = one worked-out sentence with the title in bold, then Pell's `look` (yours) or the good's `desc`.
Number columns are right-aligned. `P1/P2/P3`: columns kept at every width / from 420 px / from 560 px of the page column.

### 4.1 Beast, great one (R1)
Lead: "**Wolf** is a beast of the Greenwood." Sections: What it has left you, From its elites, Arms and armour, Signs of it, Where it is, How it lives, What is said of it, The last word.
- **What it has left you**: "97 felled, about 7 g each." then Thing (P1), Came (P1: "41 of 97", under the sample "3 times"), How often (P2: "about 2 in 5", else a dash), In all (P3), Price (P2).
  Most often first; sortable from 8 rows. Uniques and sets first, gilt. Finds from before the count are ordinary rows, Came: "before you counted".
- **Arms and armour**: Base, Pieces. **Where it is**: Land, Levels, Haunts, [Mark on map].
- Navbox: beasts of that land. Great ones: no Where table, "How it comes" first.

### 4.2 Resource (R1)
Lead: "**Copper Vein** is a vein worked with Mining from level 1. It gives [Copper Ore]." Sections: What it gives (Thing, Came, How often, In all, Price: plain good first,
finds as they came), Where to look, What your hands know (perks earned and the next: Harvests, What it does), How it grows, What people make of it, The last word. Navbox: that trade's resources.

### 4.3 Good (R1)
Lead: "**Copper Bar** is made at the Forge from Smithing 1. It is used in 9 things you know of."
1. **Where from**: From (P1: resource, station, counter, beast, Trading Post), How (P1: "Mined", "Made", "Sold at 14 g", "Left by it", "Asked from 12 g"), Level (P2), Came to you (P2).
   A beast's row only from `sourcesOf`; the Trading Post's row only when somebody is selling now.
2. **How it is made**: per recipe a box: takes (chips with have and need, `needsHtml`), gives, station, level, XP, seconds, [Go to it] where the game already offers the way.
3. **What it is for**: Makes (P1), Level (P1), Where (P2), Takes (P2), XP (P3). All recipes not hidden; nearest your level first; 10 rows, then "Show all".
4. **Trade**: price now, lowest ask, highest bid, sold in the last hour. Real orders only. 5. A word on it (at its threshold). Navbox: its Trading Post group.

### 4.4 Gear base (R1)
One page per base (16), not per tier: "Iron Sword" is a row and a redirect. Sections: **By metal** (or wood, leather): Piece, Level, Takes, Item level at your skill, Damage / Armour / Health
as a Common piece at that item level. **Named patterns**: talismans and patterns, same columns and what they do (packs have no base: they are rows of the Making lists). Then "How quality works" (three lines, a link to its guide in R2). Navbox: the slot's bases.
Rows only for recipes not hidden. Bases never sold, made or held have no page. Numbers come from the base part of `makeItem`, pulled out as a pure function (ticket A).

### 4.5 Trade, with its level table (R1; exists nowhere in the game today)
Lead: "**Smithing** is worked at the Forge. You stand at level 12." Sections: Pell's `look`; **What each level opens**: Level, Opens (links, grouped on one line per level), Kind; your own level is a marked
rule across the table, rows to level + 15, then the sentence "The table goes on as you do."; How it is begun; What it feeds (trades that take its goods); Works of your hands; The craft; Those who do it; The last word.
Rows: recipes, resources, plots, snares and bait, kiln wares. 120 levels are not promised: a level that opens nothing has no row.

### 4.6 Land, place (R1)
Land: Creatures (as `list.beasts`), What grows and lies there (as `list.res`), Places found, then Pell. Place: its text, land, "Mark on map" where today's page has it. **Towns: the starting town only, in R2.**

### 4.7 Station (R1, as a list page)
`list.making.<station>` with a two-line head: the trade, where it stands ("Forge, in town").

### 4.8 Quest (R2)
Source: `questbookLists`, nothing else. Quests offered, active or done have a page; others do not exist. Infobox: giver, land, level, state, time left. Sections: Details (start, needs, things to bring: current step only), Steps (done ones struck, the current
one, never the next), Hints already opened, Rewards (`rewardBits`; what was really paid, once done), The story (`journal`, when done). Rotating notices have no page.

### 4.9 Person (R2)
The townsfolk and waysiders met. Infobox: picture, trade, where, hours. Sections: what they answer to, what they sell or teach, quests known from them, standing. On the solo game, those who exist there.
### 4.10 Shop (R2)
Stock: Thing, Price, You hold. Then what they buy. The counter first; then each selling townsperson.
### 4.11 Guide (R2, six in R1 if the words are ready)
How a system works, 80 to 150 words and one table, opened when the window or event it explains has been met. First six, open from the start: The Trading Post, Item quality and item level, Mending, Resting and offline time, Levels
and trades, The Marchbook itself. Later: rifts, contracts, camps, great ones, seasons, the croft, the Stair, parties, guilds, realm events. No coded odds.
### 4.12 Unique and set (R2)
Only those had. From the record, worn, bags, vault. Power text, lore, "Left by". A set page names its had pieces only and says nothing of a count.

**By value**: goods, resources, trades, gear and lists answer the five questions many times an hour: R1. Quests, people and shops answer "where now", which the questbook and the fingerpost half do: R2.

## 5. Ways in
| From | Mouse | Finger | Release |
|---|---|---|---|
| good, gear, recipe row, market row, skill row | right click > "Look it up"; L | long press > same | R1 |
| foe, node, warren, place in the world | right click > "Look it up"; L | long press | R1 (right click is new) |
| anywhere | L with nothing under it: main page | the menu's entry | today |
| skills window | the book button: the trade's page, at its level table | same | R1 |
| quest row, person, realm map label, [item] in chat | right click; L | long press | R2 |
- "Read about it" becomes "Look it up". A menu with one line only is still a menu: a right click never opens the window by surprise.
- The world menu of a town (`menuWorld`, two or more hits) gains the line at its end; it does not lose any.
- On a thing not known: L opens the main page with "No page on that yet." and right click offers nothing.
- The window does not stop the game, as today.

## 6. Data, speed, saves, phone
- **One door in code.** `known(g, seen)` gives every page the reader may see; lists, search, navboxes, links, previews and counts read it and nothing else. Page builders write a name only through `ref(id)`, which
  gives null for what is not known and the row is dropped. So honesty is a property of one function, and testable at the level of data, before any html.
```ts
type Door = 'yours' | 'shown';
type PageKind = ArticleKind | 'gear' | 'list' | 'guide';           // R2: 'quest' | 'person' | 'shop' | 'unique' | 'set'
interface Entry { id: string; kind: PageKind; key: string; title: string; under: string; door: Door; quiet?: boolean; cats: string[]; alias: string[] }
interface Ref { id: string; text: string; row?: string }            // row: the line of a table to scroll to
type Cell = string | number | null | Ref | Ref[] | { chips: Need[] } | { act: 'mark' | 'goto'; arg: string };
interface Col { key: string; title: string; num?: boolean; p?: 1 | 2 | 3 }
interface Table { id: string; cols: Col[]; rows: { id?: string; cells: Cell[]; gilt?: boolean; lit?: boolean }[]; sort?: string; first?: number }
interface Section { id: string; title: string; words?: SectionId; text?: string; table?: Table; stub?: string }
interface Page { entry: Entry; crumbs: Ref[]; picture: Picture; facts: { label: string; value: Cell }[]; lead: string; stub?: string; sections: Section[]; nav: { title: string; rows: { label: string; refs: Ref[] }[] }[]; see: Ref[] }
```
- `openArticles`, `article`, `articleOf` keep their meaning (news, tips, tests use them). New beside them: `known`, `page(g, id)`, `pageOf(g, what)`, `listPage(g, id)`.
- **Speed**: `known` once per dirty flag (today's `bookDirty` events, plus `inv` and level-ups, only while the window is open or for a lookup), under 3 ms at level 45; a page under 5 ms; a redraw at most once a second, scroll, focus,
  sort and folds kept. Closed, the window costs nothing. Words stay in their lazy chunk; the page builder may live there too if the main chunk grows by more than 15 KB.
- **Saves**: none touched, no version bump, both simulation hashes unchanged. Browser storage: `seen` (§3.1).
- **Solo and realm**: everything is read from what the client already has. Prices: `avgPrice` and the orders the market window uses. Rows refused by `rowListed` or `shutHere` do not exist here either. A field the realm client lacks gives a dash, never a zero.
- **Phone** (under 700 px): full sheet. Header: menu, title, search, close. The menu opens the nav column as a drawer; search is a full sheet with its suggestions. Infobox full width under the title, facts in two
  columns; contents box folded; P1 columns (P2 from 420 px); no table scrolls the page sideways; navboxes folded; targets 44 px; back is the header's arrow, and the phone's own.
- **Keyboard**: Alt+arrows, Escape (clears the search, then closes), Tab through links in order, arrows in suggestions. Tables are real `table`, `th scope`, `aria-sort`.

## 7. Adventurers and economy
They keep no copy and nobody talks of the wiki: chat comes from real events only. They are in it through the market: every price, ask and "sold in the last hour" is theirs. **No faucet, no sink, no ledger line**; the diag must be identical before and after.

## 8. Releases
- **R1, tonight**: the frame, main page, search, lists, previews, navboxes, both doors, and templates 4.1 to 4.7. At first sight it is a wiki. Cut in this order if time runs short: guides (4.11), featured page, second navbox, sorting on small tables. Never cut:
  infobox, tables, search, lists, trade level table, phone.
- **R2**: quests, people, the starting town, shops, uniques and sets, guides, the ways in marked R2.
- **R3**: comparing two pieces, "what can I make with what I hold", affix pages (those seen), price history on a good's page, notes pinned by the player (needs a small optional saved field: decide then).

## 9. Tickets for R1
A first, alone (it fixes the types of §6). Then B, C, D and E in parallel, C and D on A's fixtures. F last.
| | Role | Work | Files |
|---|---|---|---|
| A | gameplay | the types; `known`, `pageOf`, `ref`; move `recipeState`, `AHEAD`, the made and used maps out of the UI (re-exported there); pull the base numbers out of `makeItem` with the same draws; a fixture page of each kind | new `src/game/wikiknown.ts`, `src/game/wikitypes.ts`, `src/game/recipebook.ts`; `src/ui/kit/links.ts`, `src/game/loot.ts`; `tests/wikiknown.test.ts` |
| B | gameplay | builders of every page and list of 4.1 to 4.7 and their tables | new `src/game/wikipages.ts`, `src/game/wikilists.ts`; `src/data/wikinav.ts` (nav, portals, list columns); `tests/wikipages.test.ts` |
| C | ui-ux | frame, nav, main page, header search and suggestions, history, phone, css. Replaces the class `Marchbook` with the same public methods (`open(id, missing)`, `back`, `forward`, `close`, `render`, `isOpen`, `at`) | `src/ui/wiki.ts`, `src/ui/wiki.css`, new `src/ui/wiki/{shell,search,home}.ts` |
| D | ui-ux | the page and table renderer: infobox, contents, tables, sort, navbox, stub, preview card. Pure html functions | new `src/ui/wiki/{page,table,preview}.ts`, `src/ui/wiki/page.css` |
| E | narrative | lead patterns per kind, list sentences, stub and empty lines, nav and portal words, six guides. Existing Pell texts are not rewritten | new `src/data/wiki/site.ts`, `src/data/wiki/guides.ts` |
| F | ui-ux | the ways in of §5, joining C and D to B, `seen` in the reading marks; the honesty test on the new pages; the Marchbook in the standard shots | `src/ui/wikiways.ts`, `src/ui/wikinews.ts`, `src/ui/ui.ts`, `src/main.ts`, `scripts/` (shots), `tests/wiki*.test.ts` |
Tests that import `pageHtml`, `contentsHtml`, `homeHtml` or `search` from `src/ui/wiki` (`wikihonest`, `wikiui`, `beastpanel`) move to the new functions in F; what they assert stays, but for §3.2 and §3.3.

## 10. Acceptance
1. **Honest**: after 1, 4, 30 and 300 kills of every kind, no page, list, navbox, suggestion, result, preview or alias holds the name of a good, unique, set, place or beast outside `known`, and no list, navbox or count holds a quiet one. `known` minus the own record is exactly the doors of §3.1, checked
   against the crafting window's rows and the counter's stock. No `\d%` and no coded chance: doubling a drop's chance changes no page until it has fallen more.
2. **Nothing closes**: every article open on the test saves in v0.252.0 is open, with the same sections; a good shown, then sold, keeps its page.
3. **Newcomer**: a new character has 90 pages or more without the quiet ones, every nav entry shown leads to a list with a row, "copper" finds its bar and vein, and three clicks at most lead from the main page to what a bench needs.
4. **Old character** (level 45, 300 kills a kind): the first screen of a beast, a good, a resource and a trade at 1280x720 shows title, lead, infobox and the start of a table.
5. Every page in `known` builds without an empty heading, `undefined`, `NaN` or a dead link; a new row in the tables (monster, material, recipe) gets a page with no code.
6. 390x844: no sideways scroll, no text under 12 px, targets 44 px. Solo and realm both; the realm client asks the server for nothing new.
7. Simulation hashes, save size and `npm run build` unchanged but for the bundle budget of §6.
**Watch after release**: reports with "wiki", "book" or "find"; whether players still ask where a thing comes from. There is no telemetry on page views, and none is added.
**Out of scope**: other towns, editing, discussion, anything public on the web, coded odds, rewriting Pell, new thresholds or counters.
