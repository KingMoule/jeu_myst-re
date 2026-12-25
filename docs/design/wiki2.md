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
- Window: clear of the player frame, the menu and the map, as today (wiki.md 3.1: about 1000 px wide at 1280x720); it grows to 1160 px where the screen has the room.
  Height `min(860px, 100vh - 56px)`. Nav column 176 px. Infobox 264 px, floated right, first in reading order after the title. The page column scrolls; header and nav stay.
- Type: Georgia for the page title and section titles, the interface's Segoe for everything else, prose too, 14 px on 1.55. No drop caps, tilted
  picture, slanted margin or leaf-turn. Section titles have a rule under them. Links: `--brass-hi`, underlined under the pointer.
- **Header**: name (goes to the main page), back, forward, search, close. `/` or Ctrl+F puts the caret in the search while the window is open.
- **Path** over the title: main page > portal > list, each a link. No tabs: a page has one side only. No discussion, edit or history.
- **Contents box**: from three sections up, one numbered line each, foldable, the fold remembered for the session. Never sticky. Under 800 px of window height it starts
  folded, as one line of links.
- **Foot**, in this order: See also (up to 6), one navbox (a second in R2), categories.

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
1. A welcome band: name of the site, "**N pages**, M of them from your own work" (M: the door `yours`), and the search box again, large. (N counts what is there; never "of".)
2. **Portals**: a grid of tiles, icon and word, "What can I make?" first, then one per group above, plus Food and Guides ("What can I make?" is `list.ready`: every recipe ready now, over all benches, with where; when none is, that is said and the ten closest follow). Kiln wares are among them, with the time of a banked batch and no pace: they are
   counted from the bags alone, as the Kiln takes them. No Weapons tile: at 1280x720 nothing sits alone under the fold.
3. **Trades**: the row of skill icons with your level, each a link.
4. Two columns, over the tiles: **New in your copy** (the 5 newest openings, as today's `newly`; what a level brought is one grouped line, "Smithing 12: 3 new pages", from
   `levelNews(g, ups)`, and no toast) and **Close to opening** (today's `closest`, kept; its lines in the words of `leftLine`). An empty box is not drawn; for a newcomer the
   left one is replaced by **Good places to start**: your best trade, Food, the Forge (R2: the first quest).
5. **Page of the day** (`featuredOf`, home.ts), under the tiles and trades, so that these stay over the fold: picture, first sentences, "Read on". One a game day, of the pages behind the door `yours` with a `look` (3.1): a new character has none, and then there is no block.
   Each page draws a number for the day and the highest is shown, so a page that opens at noon changes the choice only when it is the choice.
6. The ferry entry of today, last, as a plain link.

### 2.4 Search
- Suggestions from the first letter, under the box: up to 8 (6 on a phone), each with picture, title and kind ("Food", "Beast of the Greenwood"). Arrows
  and Enter; Enter alone takes the first. The last row, "All results for ...", opens a results page grouped by kind.
- Order: title equal, title begins, a word of it begins, alias, kind word ("food", "vein"). R2 adds Pell's text (today's `said` hits, results page only).
- **Aliases are worked out** (`Entry.alias`, wikiknown.ts): plural and singular; words in any order ("sword copper"); recipe names; the plain good of a resource and the reverse;
  stat words ("heal", "armour") for goods that give them; tier names ("Iron Sword" goes to the Sword page at its Iron row). Beside them one typed table of about 15 **everyday words**
  that lead to a list (`EVERYDAY` in site.ts: boss, potion, monster, bank...); a row is left out while its list is empty.
- Nothing found: "Nothing by that name in your copy." The same words for a thing that exists and is not known. It never confirms.
- **A slip of the finger** (`typo.ts`): when nothing goes by what was typed, names at one slip (two from 8 letters, none under 4) are shown under "Close to it:". Slips: a letter wrong, left out, one too many,
  two the wrong way round. Only over pages this copy has: a thing that exists and is not known answers as one that does not.

### 2.5 List pages
One component for all: a sentence, filter chips (`filterHtml`), the table, headings that sort (a second click reverses; default in bold below). The first column
is always picture and link. A cell the player has not earned is an en dash, and one line under a table that has one says what it stands for (`dashNote`): no tip, a finger has none.
**XP a minute** is worked out at your own level and speed by the game's own time formulas (`perMinute`); above your level it is a dash. Where width is short, plain XP goes first.
**Cost and Profit** (`wikicost.ts`): what the whole quantity would cost bought now, ask by ask from the lowest, the counter in town filling in where it is lower; what the goods sell for after the tax, less that. What
nobody sells is counted at the last hour's price (never under the last ask taken) and its row is marked "short"; "old" where that sale is more than a day gone. Marked rows stand after the others however the list is sorted by
that column. One part without any price: a dash. Gear has a cost and no profit: no two pieces sell alike. A ware of the Kiln is counted as `kilnBank` takes it, pine logs and all. **Profit a minute** is at the bench, at the reader's level. **Sold in the last hour** and not the last day: the Trading Post's
history is whole for two hours only (`HISTORY_KEEP`, market.ts).
**On a phone** a list with columns it has no room for has "Sort by" over it, with every column that sorts; the number the rows go by is then printed under each name.
| Id | Columns (default sort) | Chips |
|---|---|---|
| `list.beasts` | Creature, **Level**, Land, Felled, XP a kill, Worth a kill. By Felled, most first, until two levels are known | by land |
| `list.greats` | Name, Where, **Felled** | |
| `list.food` | Food, **Heals**, Gives, Level to make, Price | Can make, Carried |
| `list.draughts` | Draught, Does, Lasts, **Level to make**, Price | Can make, Carried |
| `list.goods`, `list.materials`, `list.finds` | Good, **Kind**, Comes from, Used for (n known uses), Price, Had | the Trading Post's groups |
| `list.gear.<weapon,offhand,armour,jewel>` | Piece, Slot, **Level to make**, Made at, Damage or Armour, Health | by slot, Can make |
| `list.res.<skill>` | Name, **Level**, Gives, XP, XP a minute, Land, Taken | Can work |
| `list.making.<station>` | Makes, **Level**, Takes, XP a minute, XP, Cost, Profit, Profit a minute, Sold in the last hour | Ready, then its groups (`craftKind`) |
| `list.trades`, `list.lands`, `list.places` | Name, your level / levels / land | |
Categories at the foot of a page are links to a list with its chip already set. There are no other category pages.

### 2.6 Links
- Every name of a known thing is a link, everywhere: cells, infobox, prose, navboxes. A name that is not known is not written (§3), but for one that stands in the player's own record:
  it always prints, without a link while it has no page.
- **Preview**: 250 ms over a link shows a card: picture, title, kind, the infobox's first three facts, the first sentence. For a good, `ui.matTip` as it is.
  Mouse only; a finger follows the link.
- **Navbox**: a foldable band at the foot, a family laid out by rows (Bars: Copper, Iron...; Beasts of the Greenwood), this page in bold, not a link. Known
  names only. Open on a desktop, folded on a phone. The first is the thing's own family; the second (`wikinav.ts`) its trade or its land, and is
  left out when it would only say the first again.

## 3. What is shown when
### 3.1 Three doors
A thing is **known**, and so has a page, a name and links, by one of three doors. In code all of it is `known()` in `src/game/wikiknown.ts`.
- **Yours**: open today by your own record (`headOf`). Unchanged: same counters, same thresholds, same news and gilt.
- **Shown**: the game already names it to this player in a window. Then it has a page with its public facts and no prose of Pell's.
- **Named**: a recipe in sight takes it, no other door opens, and the item book keeps its source a riddle (see below the table).

| Shown because | Rule in code | What it opens |
|---|---|---|
| it is on a bench's list | `recipeState(g, r) !== 'hidden'` (15 levels ahead; a patron's secret once they know you) | what it makes, all it takes, the gear base |
| the counter sells it | `g.vendorStock()` | the good |
| you hold it | bags, vault, worn | the good, the base |
| your trade will reach it | resource level <= your level + 15, the benches' own reach | the resource and its plain good |
| a node you work can be worked for it | `NODE_AIMS` within the chips' own reach (`CATCH_AHEAD`, 13) | the good |
| your kiln will reach it | kiln wares (`WARE_ROWS`) up to 15 levels ahead | the ware |
| the croft gives it | `CROFT_GOODS`: egg, beeswax, honeycomb, feather; crops by the row above | the good |
| a recipe in sight takes it | every input of a recipe not hidden, but for the goods of the door `named` | the good |
| it is a trade | always | the 16 skill pages |
| quest log, people, systems | R2, §4.8 to §4.11 | their pages |

**Measured** (solo, scratch script): a new character's benches list 82 recipes; with the counter and the resources in reach that names 89 goods and all 16 gear bases, where
today's book has 0 articles. At level 20 in everything 156 goods, from 45 on 181 of 222. So minute 10 gets about a hundred useful pages, and nothing in them is news to the crafting window.

**The door `named`.** Benches name some strange goods they take long before one is had. A player who reads such a name must be able to look it up. The door is `named` when no other one opens
**and** the item book gives the good a `hint`, or it is in the Seasons group (`takenDoor`, the one place that decides it). Such a page is reached by link, search and "Look it up" only: it is in no list,
navbox, featured page or count. Any other door promotes it, and it is never kept in `seen`. Its Trading Post row stays when somebody is selling. Everything else a recipe in sight takes is an ordinary `shown` page.

**The Trading Post's list does not count.** It names all 222 goods from the first day, so by the letter it could. But of the 41 the other doors never reach, 24 are the curios, and most of the rest are motes, a rift's ember,
beasts' parts and deep seeds: counting it would add mostly surprises. On those rows "Look it up" is not offered until the good is had.

**Not known, ever, until yours**: a beast or great one not felled, what anything drops, a curio, a unique, a set, a place, a land. And of a good behind `named`: where it comes from.

**What is shown never goes dark.** Bags empty and a kind of favour can fall, so an id once `shown` (never one only `named`) is kept with the reading marks (`hm.book.<name>`, `seen: string[]`), not in the save.
Another browser forgets only what was held and never gathered, made or found; it comes back when held.
Shown pages make no toast, no gilt dot and no "new" line, and do not count toward a land's article (`STEPS.land` counts open ones, as today).

### 3.2 The new rule 2: a stub may be short, it may never point
The old rule ("never show that something is missing") goes for whole pages and stays for contents. A wiki with short pages looks alive; a wiki that hides them looks empty.
- **Allowed**: a stub line at the head of a *shown* page. An en dash for an infobox fact that opens at a rank of your own. A stub says what to do next, in three sections a reader expects:
  What it has left you ("Nothing yet but the coin."); Where from ("You have not found where it comes from yet.", then the Trading Post's row, "Asked from 12 g" or "Nobody is selling one now"; if a
  goal this player was given names the source, that goal's own sentence instead, `goalLine`); Where it is ("Not noted yet: up to 11 more kills.", in the words of `leftLine`).
- **Never**: the name, picture, number, kind or rarity of an unfound thing; "2 more"; a percentage of completion; an empty row; a locked section's title;
  a red link. A drop table is as long as what fell and says nothing of its length.
- Progress stays in the infobox's last row, as what is left in your unit: "Next page of notes: up to 3 more kills" (`leftLine`, now in wikikit.ts), never "12 of 15 felled".

### 3.3 The new rule 1: chances are yours, facts are the game's
What the interface already tells, or a build is planned on (level, heal, effect, recipe, XP, price, health), comes from the tables. **How often a thing falls, and that it
falls at all, comes only from the record**, by `rateLine`. No coded chance, pity or roll range, on any page.

### 3.4 Infobox facts and when they open
| Kind | At once | Later, on the steps that exist |
|---|---|---|
| Beast | picture, land, habit (the hover's own hint), felled, elites felled | rank 2 `ground`: levels, haunts, "Mark on map"; rank 3 `badge`: **health and blow at its lowest level** (new, `monsterStats`), your best count; rank 4: gilt frame |
| Great one | picture, land or "Any rift", felled | |
| Resource | picture, trade, level, gives, XP, land, taken, **[Show me the way]** (the goal arrow, `findTarget`; with none in reach, the land only) | each perk earned; the next one, as today |
| Good | picture, kind, tier, heals or effect and time, sells to the counter for, price now, held (bags and vault) | had in all (`gotCount`, "50 or more" at the cap) |
| Gear base | picture, slot, reach, speed, made at ("hand" does not exist in the game: left out) | |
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
- **XP a kill, Worth a kill** (infobox, and columns of the list): the player's own means. XP is what their kills gave, bonuses in it, counted from the day the record holds it (`felled`, two optional numbers;
  spoils.ts `noteXp`). Worth is the coin and the goods that fell at Trading Post prices, from `RATE.kills` kills on; "At least" when something that fell has no price, gear among it.
- Navbox: beasts of that land. Great ones: no Where table, "How it comes" first.

### 4.2 Resource (R1)
Lead: "**Copper Vein** is a vein worked with Mining from level 1. It gives [Copper Ore]." Sections: What it gives (Thing, Came, How often, In all, Price: plain good first, "every time",
finds as they came), **What you can work it for** where the node has catches to choose (Good, Level, XP a minute, XP, Time, Gear; the plain good first), Where to look, What your hands know (perks earned and
the next: Harvests, What it does), How it grows, What people make of it, The last word. Navbox: that trade's resources.

### 4.3 Good (R1)
Lead: "**Copper Bar** is made at the Forge from Smithing 1. It is used in 9 things you know of."
1. **Where from**: From (P1: resource, catch of a node, station, counter, beast, Trading Post), How (P1: "Mined", "Made", "Sold at 14 g", "Left by it", "Asked from 12 g"), Level (P2), Came to you (P2).
   A beast's row only from the record; the Trading Post's row whenever somebody is selling now, on a `named` page too. When it is the only source: "Nobody is selling one now" if so.
2. **How it is made**: per recipe a box: takes (chips with have and need), gives, station, level, XP, what is left to the next level ("23 more to Smithing 13"), seconds, [Go to it] where the game already offers the way.
3. **What it is for**: Makes (P1), Level (P1), Where (P2), Takes (P2), XP (P3). All recipes not hidden; nearest your level first; 10 rows, then "Show all".
4. **Trade**: price now, lowest ask, highest bid, sold in the last hour. Real orders only. 5. A word on it (at its threshold). Navbox: its Trading Post group.

### 4.4 Gear base (R1)
One page per base (16), not per tier: "Iron Sword" is a row and a redirect. Sections: **By metal** (or wood, leather): Piece, Level, Takes, Item level at your skill, Damage / Armour / Health
as a Common piece at that item level. **Named patterns**: talismans and patterns, same columns and what they do (packs have no base: they are rows of the Making lists). Then "How quality works" (three lines, a link to its guide in R2). Navbox: the slot's bases.
Rows only for recipes not hidden. Bases never sold, made or held have no page. Numbers come from the base part of `makeItem`, pulled out as a pure function (ticket A).

### 4.5 Trade, with its level table (R1; exists nowhere in the game today)
Lead: "**Smithing** is worked at the Forge. You stand at level 12." Sections: Pell's `look`; **What each level opens**: Level, Opens (links, grouped on one line per level), Kind; your own level is a marked
rule across the table, rows to level + 15, then "Shown up to 15 levels past your own."; above the table, **what every level gives**, one line per formula (`EACH_LEVEL`: gathering, crafting, item level of gear,
the chance to Ascend); How it is begun; What it feeds (trades that take its goods); Works of your hands; The craft; Those who do it; The last word.
Rows: recipes, resources, catches of a node, kiln wares, plots, snares and bait, the four techniques of Combat, the four works of the runes. 120 levels are not promised: a level that opens nothing has no row.

### 4.6 Land, place (R1)
Land: Creatures (as `list.beasts`), What grows and lies there (as `list.res`), Places found, then Pell. Place: its text, land, "Mark on map" where today's page has it. **Towns: the starting town only, in R2.**

### 4.7 Station (R1, as a list page)
`list.making.<station>` with a head: the trade, where it stands ("Forge, in town"), [Show me the way].

### 4.8 Quest (R2, built)
`src/game/wikiquest.ts`. Quests offered, active or done have a page; others do not exist, and what the board posts for a while has none. Facts: level, land, who gave it (a link once met) or where it was found, how it stands. Sections: the clue, words to
know, Steps (the done ones and the running one: those ahead are neither written nor counted), Hints as far as opened, The reward in every state, from the function the Questbook's card reads (`rewardOf`, `questgives.ts`), and the story once done only.
The goods named in the clue, the steps and the hints are links once they have a page. Its picture is the first of those goods, or else its land. The list `quests` has a Level column and a chip for each state.

### 4.9 Person (R2, built)
`src/game/wikifolk.ts`. The townsfolk and waysiders, in the shared realm alone (nobody stands in the solo town). Met: their window was opened, or a quest of theirs was taken. That is kept with the reading marks (`person.<id>`), as is the counter's.
Facts: trade, where, bench, standing with their patron. Sections: what to ask, what they fetch or take (goods with a page only), what they mend, quests known from them.
### 4.10 Shop (R2, built)
The counter in town, once stood at, in both worlds. Its stock: Thing, Price, Trading Post, You hold. Then what it pays for what the reader holds, dearest pile first.
### 4.11 Guide (R2)
How a system works, 80 to 150 words and one table, opened when the window or event it explains has been met. **R1 has eight** (`src/data/wiki/guides.ts`): the six below, the goals and the vault; a line about what the reader has not met is left out (the door rule). They are linked from the main page, from Where-from and from everyday words in the search. First six, open from the start: The Trading Post, Item quality and item level, Mending, Resting and offline time, Levels
and trades, The Marchbook itself. Later: rifts, contracts, camps, great ones, seasons, the croft, the Stair, parties, guilds, realm events. No coded odds.
### 4.12 Unique and set (R2, built)
`src/game/wikiunique.ts`. Only those had: from the record, worn, bags, vault, and once seen there for good (`unique.<id>`, `set.<id>.<base>` in the reading marks). Power, what it carries (as the best copy held has it), lore, "Who left it". A set page names its had
pieces only and says nothing of a count.

**By value**: goods, resources, trades, gear and lists answer the five questions many times an hour: R1. Quests, people and shops answer "where now", which the questbook and the fingerpost half do: R2.

## 5. Ways in
| From | Mouse | Finger | Release |
|---|---|---|---|
| good, gear, recipe row, market row, skill row | right click > "Look it up"; L | long press > same | R1 |
| foe, node, warren, place in the world | right click > "Look it up"; L | long press | R1 (right click is new) |
| anywhere | L with nothing under it: the last page read this session, at its scroll (the first time, the main page); the site's name in the header leads home | the menu's entry, the same | R1 |
| skills window | the book button: the trade's page, at its level table | same | R1 |
| quest row, person, realm map label, [item] in chat | right click; L | long press | R2 |
- "Read about it" becomes "Look it up". A menu with one line only is still a menu: a right click never opens the window by surprise.
- The world menu of a town (`menuWorld`, two or more hits) gains the line at its end; it does not lose any.
- On a thing not known: L opens the main page with "No page on that yet." and right click offers nothing.
- The window does not stop the game, as today.

## 6. Data, speed, saves, phone
- **One door in code.** `known(g, seen)` gives every page the reader may see; lists, search, navboxes, links, previews and counts read it and nothing else. A name out of the **game's tables** is written only
  through `ref(k, id)`, which gives null for what is not known, and the row is dropped. A name out of the **player's own record** always prints: `own(k, id, text)`, a link when it has a page, else plain text; the
  record never loses a row. So honesty is a property of one function, and testable at the level of data, before any html.
- The types are `src/game/wikitypes.ts` (Door `'yours' | 'shown' | 'named'`, Entry, Ref, Cell, Table, Section, Page, ListPage). A finished page of each kind: `tests/fixtures/wikipages.ts`.
- `openArticles`, `article`, `articleOf` keep their meaning (news, tips, tests use them). New beside them: `known`, `page(g, id)`, `pageOf(g, what)`, `listPage(g, id)`.
- **Speed**: `known` once per dirty flag (today's `bookDirty` events, plus `inv` and level-ups, only while the window is open or for a lookup), under 3 ms at level 45; a page under 5 ms; a redraw at most once a second, scroll, focus,
  sort and folds kept. Closed, the window costs nothing. Words, pages and lists stay out of the main chunk, whose budget is 15 KB more: nothing in it may import `wikiknown`, `wikikit`, `wikirows`, `wikipages`,
  `wikilists` or `src/data/wiki/*` but through `import()`. (Measured after C's frame: main +41 KB, from the static imports in `src/ui/ui.ts`, `src/ui/wikinews.ts` and `src/ui/panels/tips.ts`. To be cut in F.)
- **Saves**: one row grew (`felled`, §4.1), optional, no version bump, both simulation hashes unchanged. Browser storage: `seen` (§3.1).
- **Solo and realm**: everything is read from what the client already has. Prices: `avgPrice` and the orders the market window uses. Rows refused by `rowListed` or `shutHere` do not exist here either. A field the realm client lacks gives a dash, never a zero.
- **Phone** (under 700 px): full sheet. Header: menu, back, search, close; no title. The menu opens the nav column as a drawer; search is a full sheet with its suggestions. Infobox full width under the title, facts in two
  columns; contents box folded; P1 columns (P2 from 420 px); no table scrolls the page sideways; navboxes folded; targets 44 px; back is the header's arrow, and the phone's own.
- **Keyboard**: Alt+arrows, Escape (clears the search, then closes), Tab through links in order, arrows in suggestions. Tables are real `table`, `th scope`, `aria-sort`.

## 7. Adventurers and economy
They keep no copy and nobody talks of the wiki: chat comes from real events only. They are in it through the market: every price, ask and "sold in the last hour" is theirs. **No faucet, no sink, no ledger line**; the diag must be identical before and after.

## 8. Releases
- **R1, tonight**: the frame, main page, search, lists, previews for every kind, "Recent", one navbox, the three doors, and templates 4.1 to 4.7. At first sight it is a wiki. If time runs short, sorting on small tables goes. Never cut:
  infobox, tables, search, lists, trade level table, phone.
- **R2, right after**: the six first guides, featured page, second navbox, search in Pell's text; then quests, people, the starting town, shops, uniques and sets, the ways in marked R2.
- **R3**: comparing two pieces, "what can I make with what I hold", affix pages (those seen), price history on a good's page, notes pinned by the player (needs a small optional saved field: decide then).

## 9. Tickets for R1
A first, alone (it fixes the types of §6). Then B, C, D and E in parallel, C and D on A's fixtures. F last.
| | Role | Work | Files |
|---|---|---|---|
| A | gameplay | **done**: the types; `known`, `pageOf`, `ref`, `levelNews`; the recipe book out of the UI (re-exported there); `baseNumbers` out of `makeItem` with the same draws; shared helpers; the page of a good; a fixture page of each kind | `src/game/{wikiknown,wikitypes,recipebook,wikikit,wikirows,wikigood}.ts`, dispatch `src/game/{wikipages,wikilists}.ts`, `tests/fixtures/{wikipages,wikifield}.ts` |
| B | gameplay | builders of every page and list of 4.1 to 4.7: eight tickets, see Build plan. (No `src/data/wikinav.ts`: nav and portals are `NAV_GROUPS` and `PORTALS` of site.ts with `known.lists`) | one module and one test each |
| C | ui-ux | frame, nav, main page, header search and suggestions, history, phone, css. Replaces the class `Marchbook` with the same public methods (`open(id, missing)`, `back`, `forward`, `close`, `render`, `isOpen`, `at`) | `src/ui/wiki.ts`, `src/ui/wiki.css`, new `src/ui/wiki/{shell,search,home}.ts` |
| D | ui-ux | the page and table renderer: infobox, contents, tables, sort, navbox, stub, preview card. Pure html functions | new `src/ui/wiki/{page,table,preview}.ts`, `src/ui/wiki/page.css` |
| E | narrative | lead patterns per kind, list sentences, stub and empty lines, nav and portal words, everyday words; R2: six guides. Existing Pell texts are not rewritten | new `src/data/wiki/site.ts`, `src/data/wiki/guides.ts` |
| F | ui-ux | the ways in of §5, joining C and D to B, `seen` in the reading marks; the honesty test on the new pages; the Marchbook in the standard shots | `src/ui/wikiways.ts`, `src/ui/wikinews.ts`, `src/ui/ui.ts`, `src/main.ts`, `scripts/` (shots), `tests/wiki*.test.ts` |
Tests that import `pageHtml`, `contentsHtml`, `homeHtml` or `search` from `src/ui/wiki` (`wikihonest`, `wikiui`, `beastpanel`) move to the new functions in F; what they assert stays, but for §3.2 and §3.3.

## 10. Acceptance
1. **Honest**: after 1, 4, 30 and 300 kills of every kind, no page, list, navbox, suggestion, result, preview or alias holds the name of a good, unique, set, place or beast outside `known`, except in rows of the player's own record, where a name without a page prints
   as plain text and the row is never dropped. No list, navbox or count holds an entry of the door `named`. `known` minus the own record is exactly the doors of §3.1, checked
   against the crafting window's rows and the counter's stock. No chance as a `%` (an effect's own "+5% Damage" is a fact) and no coded chance: doubling a drop's chance changes no page until it has fallen more.
2. **Nothing closes**: every article open on the test saves in v0.252.0 is open, with the same sections; a good shown, then sold, keeps its page.
3. **Newcomer**: a new character has 90 pages or more without the `named` ones, every nav entry shown leads to a list with a row, "copper" finds its bar and vein, and three clicks at most lead from the main page to what a bench needs.
4. **Old character** (level 45, 300 kills a kind): the first screen of a beast, a good, a resource and a trade at 1280x720 shows title, lead, infobox and the start of a table.
5. Every page in `known` builds without an empty heading, `undefined`, `NaN` or a dead link; a new row in the tables (monster, material, recipe) gets a page with no code.
6. 390x844: no sideways scroll, no text under 12 px, targets 44 px. Solo and realm both; the realm client asks the server for nothing new.
7. Simulation hashes, save size and `npm run build` unchanged but for the bundle budget of §6.
**Watch after release**: reports with "wiki", "book" or "find"; whether players still ask where a thing comes from. There is no telemetry on page views, and none is added.
**Out of scope**: other towns, editing, discussion, anything public on the web, coded odds, rewriting Pell, new thresholds or counters.

## Build plan
Ticket B, for `builder`s: eight tickets, no file in common, all in one wave. Ticket A is on the branch. The dispatch (`wikipages.ts`, `wikilists.ts`) already calls the eight modules; each is a stub returning null.

### Rules for every ticket
1. **Read first**: `src/game/wikitypes.ts`; `src/game/wikigood.ts` with `tests/wikigood.test.ts` (the worked example, copy its manner); `src/game/wikikit.ts` and `src/game/wikirows.ts` (helpers, all to be used, none rewritten); your page in `tests/fixtures/wikipages.ts`.
2. **Files**: your module and your new test, nothing else. Never `site.ts`, `wikikit.ts`, `wikirows.ts`, `wikiknown.ts`, `wiki.ts`, the dispatch, the fixtures or `tests/wikipages.test.ts`. A word or helper that is missing: say so in the report and leave that row out. No commit: the lead commits the wave and takes the `it.todo` lines out.
3. **Shape from the fixture, words from the constants.** Section ids, column keys, order, `num`, `p`, `sort`, row ids and tags are the fixture's. Every printed word is a constant of `src/data/wiki/site.ts` (`LEAD`, `STUB`, `EMPTY`, `FACTS`, `TITLES`, `COLS`, `NOTES`, `UNDER`, `LISTS`, `CHIPS`...) or `SAY` of wikikit.ts, and may differ from the fixture's text. Where both have a word for one thing, `SAY` wins (it holds the later rulings): `SAY.onward` over `NOTES.onward`, `SAY.notNoted` over `EMPTY.where`, `SAY.noSource` over `EMPTY.from`, `SAY.way` over `ACTS.way`, `leftLine` over `NEXT_NOTES`. No English of your own unless the ticket gives it.
4. **Names**: out of a table of the game, `ref(k, id, {text, row})`, and a null drops the row; out of the player's record, `own(k, id, text)`, never dropped. No name without one of the two.
5. **Null, never zero**: a field the realm's client may lack (`g.p.spoils`, `felled`, `got`, `beasts`, `beastSeen`, `lore`; market history) is read with `?.` and gives null in a cell. A table with a null cell takes `...dashNote(rows)`.
6. No coded chance, pity or roll range on a page. No `Math.random`, no `Date`, no DOM, no import from `src/ui`.
7. `known(g)` once, as given in `k`; `article(g, id)` at most once per page and never in a list; heads by one `openArticles(g)`.
8. **Every page**: `entry: e`; `crumbs(k, list, chip?)`; Pell's sections as `{ id: '<sec>', title: HEADINGS.<kind>.<sec>, words: '<sec>' }`, only when the head's `have` is at the step's `at` (as `tale` in wikigood.ts); `nextFact(head)` last in `facts`; `cats: catsOf(k, e)`; `nav` of `k.listed` entries only (never `named`), the page itself included; `see` at most 6, without what the navbox has; a section with nothing to say is left out, but for the stubs the ticket names.
9. **Every list**: `LISTS[key]` gives title and `lead`; rows are `k.listed` entries of the list (`e.cats` holds `list.x` or `list.x#chip`); `chips` only those with a row, with their count `n`, no "All" (the renderer adds it); `facts: []` and `picture: { kind: 'none', key: '' }` unless said; `crumbs: [HOME]`, plus the parent list where the fixture has one. A list outside `k.lists` is null.
10. **Test** `tests/<module>.test.ts`: the block "every good" of `tests/wikigood.test.ts` for your kinds (five characters, the one without record or market, unknown ids null, median under 5 ms; a list goes through `asPage`), then the scenarios of the ticket. Builds real pages by `page(g, id)` / `listPage(g, id)`.
11. **Checks**, in this order, each as `bash scripts/slot.sh <command> < /dev/null`: `npm run typecheck`; `npx --no-install vitest run tests/<module>.test.ts tests/wikipages.test.ts tests/wikiknown.test.ts`. A failing check of a file that is not yours: report it, do not touch it.

### B0 (done by A): the page of a good
`src/game/wikigood.ts`, `tests/wikigood.test.ts`. Also exported for the others: `sourcesOfGood(g, k, id)` (`rows`, `from`, `next`, `known`), `usesOf(g, k, id)`, `harvested(g, r)`.

### B1: beast and great one
`src/game/wikibeast.ts` (`beastPage`, for the kinds `beast` and `boss`), `tests/wikibeast.test.ts`. Fixtures `wolf`, `boar` (one kill), `mossback`.
- **Beast**, `id = e.key`, `def = MONSTER[id]`, `rank = beastRank(g, id)`, land = `landOf(id)` (a name; its page `land.<def.zone>` only when that zone has this very name, else plain text: the realm's regions have no page). Crumbs `crumbs(k, 'list.beasts', 'land.<zone>')`; picture `{kind:'beast', key:id}`; `gilt` at rank 4; lead `LEAD.beast` with the land by `inLead` (plain when it has no page).
  Facts: Land; Habit `BEHAVIOR_HINTS[def.behavior]`; from rank 2 Levels `levelsOf(def, g.chunked)` and Haunts, else Levels null alone; from rank 3 Health `SAY.health(hp, floor)` and Blow (`dmg`, rounded) from `monsterStats(levelFloor(def, g.chunked), def)`, and Best count `bestOf(g.p, id)` when not empty; Felled; Elites felled when above 0; from rank 2, and only when `townWire(g).hunts?.[id]?.[0]` exists (what `pinHunt` needs), the act `{act:'mark', arg:id, text:ACTS.mark}` under the label `''`; `nextFact`.
  Haunts: as `src/game/wiki.ts` has them, in its order: the camp kinds it belongs to (`CAMP_KINDS`: leader, alt or member), else the hunt's text (`townWire(g).hunts?.[id]?.[0]`, `./townkit`).
  Sections: `left` (`leftBy(g, k, id, 'left')`: `line` as `text`, `table`; with no row, `stub: EMPTY.left` and no table, but no stub when there is gear in the record, and the section left out when then it has no line either); `elites` (`leftBy(g, k, id + '*', 'elites')`, left out when null); `gear` (title `TITLES.arms`; `Left.gear` of both joined by base, counts added; columns `base`, `n`); `signs`; `where` (rank 2 up: one row `land.<zone>`: land, levels, haunts, the act mark or `''` without a hunt; below it `stub: SAY.notNoted(leftLine(head, beastAt(def)[2] - head.have))`, `beastAt` of data/beastlore, and no table); `life`; `tale`; `truth`.
  Nav: `UNDER`-style title "Beasts of the <land>" = `LISTS.beasts.name + ' of ' + midway(land)`, the felled beasts of that land by level floor. See: the land, the first three goods of `left`, one place of the land, two neighbours by level.
- **Great one**, `key = e.key`, record `BOSSES.find(b => b.key === key)`. Crumbs `list.greats`; picture `boss`; Land: `b.land` by `ref` or its name, the Stair's warden (`STAIR_WARDEN`) `DELVE_NAME`, else `FACTS.anyRift` as the value; Felled; `nextFact`. Lead `LEAD.great({title, land, rift})`. Sections `signs`, `left` (record `b.record`), `gear` (as a beast's; the same rule for the stub of `left`), `life`, `tale`, `truth`, titles `HEADINGS.boss`. Nav `LISTS.greats.name`, all known. See: land, first five goods. No level, health or haunts anywhere.
- **Scenarios**: one kill of a Greenwood beast gives the stub, Levels null, no act mark, and `Next` in words of `leftLine`; 60 kills give a table sorted by `-came`, cells "n of n", health and blow equal to `monsterStats` at the floor, gilt when the rank is 4; an elite kill (`fell(g, def, true)`) adds the elites section; a good in the record whose page is unknown prints with `id: ''`; nobody else's beast in the navbox; doubling a drop's chance in `def.drops` (restored after) leaves the page equal; a boss without a land says so.

### B2: resource
`src/game/wikires.ts` (`resPage`), `tests/wikires.test.ts`. Fixture `pine`. `r = RESOURCE[e.key]` (wikiknown.ts).
- Crumbs `crumbs(k, r.list)`; picture `{kind:'res', key:r.key}`; lead `LEAD.res({title, word:r.word, trade, level, gives})`, `gives` = the plain good by `linked`, left out when it has the resource's name. `desc` none. `stub` when the door is not `yours`: `STUB.res({do:RES_DO[r.word], trade, level:r.level, have:g.level(r.skill)})`.
- Facts: Trade `tradeRef`; Level; Gives `ref(k, 'item.' + r.yields)`; XP `xpText(g, r.skill, r.level, r.xp)`; Land (`r.zone`, as `ref(k,'land.N')`, plain name of the zone otherwise; no row when it has no zone); Taken (the head's `have`; 0 without a head); act `wayTo({node: r.key})` under the label `''` (not for crops); `nextFact`.
- Sections: `gives` (`FOUND_COLS`; first row the plain good: `SAY.everyTime`, null, null (the record does not count its pieces), `priceText`; then the rows of `leftBy(g, k, r.key, 'gives')`, sort dropped: plain good stays first); `aims` (title `SAY.aims`, only when `AIM_ROWS` has rows for the node: first row the plain good, then the aims with `ref` known; columns `good`, `level`, `rate` = `perMinute(g, r.skill, level, xp, workSecs(g, r, aim))` and null above your level, `xp`, `time` = `secs(workSecs(...))` or null, `gear` = the aim's gear or `''`; `sort:'level'`, `note: SAY.rateNote`); `signs`; `hands` (perks: `l = LORE_BY_KIND[r.key]`, `at = loreAt(l)`, `rank = loreProgress(loreCount(g.p, r.key), at).rank`; rows r = 1..rank `[at[r], perkLine(l, r)]`, then `[at[rank+1], SAY.next(perkLine(l, rank+1))]` when `rank + 1 < at.length`; a crag or a clay has no `l`: no section); `life`; `tale`; `truth`; titles `HEADINGS.res`.
- Nav: `LISTS[r.list without 'list.'].name`, that list's entries by level. See: the trade, then up to four things made of the plain good (`usesOf`, first by level), the land.
- **Scenarios**: a new character's pine tree is `shown`, with the stub, Taken 0 and the act way; after 40 harvests noted (`noteHarvest`, and the lore count as `tests/wiki.test.ts` sets it) a perk is in `hands` and the next one begins with "Next:"; a node with catches lists only those within reach, rate null for those above the level and a number for the rest; the rate rises with the level; a crop has no act way; in the realm without lore nothing breaks.

### B3: gear base
`src/game/wikigear.ts` (`gearPage`), `tests/wikigear.test.ts`. Fixture `sword`. `b = BASE[e.key]`.
- Recipes: `visibleRows(g).filter(r => r.outGear?.base === b.id)`, by level. **Named** = `talismanOf(r.id) || patternPiece(r.id)`; the others are the tiers (the `tan_*` tannages too, though they carry a grain). A piece is known by its aliases already; row ids are the recipe ids.
- Crumbs `crumbs(k, gearList(b.slot))`; picture `{kind:'gear', key:b.id}`; facts: Slot (`ref` to the list, chip = the slot where the list has chips, text `SLOT_NAMES[slot]`); for a weapon Reach (`${b.range} tiles`, the word is given) and Speed (`secs(b.speed)`: seconds between two blows), left out when the base has none; Made at (`stationRef` of each station, `once`). Lead `LEAD.gear` with the first recipe (station by `inLead`, `SLOT_IS[slot]`); for a base known without a recipe in sight the lead is `${bold(title)} is ${SLOT_IS[slot]}.` (given). `stub` when not `yours` and no piece of the base is worn, in the bags or in the Vault: `STUB.gear` with the first recipe, without one `SAY.notHad`.
- Sections: `metal` (title `byWood` when `b.wood`, `byLeather` when `b.leather`, else `byMetal`; columns `piece` text, `level`, `takes` p2 = `needs(g, r.inputs)`, `ilvl` p3 num, then one of `dmg`/`armor`/`hp` by `mainFigure(b.id)` with its name from `COLS`; values `figures(g, r)`; `note: NOTES.common`; sort `level`); `named` (the same and `does` p2 = `sureStat(r)`: what it always carries, never how much: that is the bench's to say); `quality` (`text: HOW_QUALITY.join('\n')`).
- Nav `LISTS[gearList without 'list.'].name`: bases of that list, by slot order then name. See: the trade(s), the first good of the first tier recipe, the station.
- **Scenarios**: a new character's sword has its copper row with chips have/need equal to the bags; the damage of the page equals `baseNumbers('sword', ilvl, 'common').dmg`; raising Smithing by 10 levels raises item level by 5 at most and never past `craftedIlvl`; a named pattern stands in `named` only, with its stat in words; no `hidden` recipe has a row (compare with `recipeState`); a base without a named pattern has no such section.

### B4: trade
`src/game/wikitrade.ts` (`tradePage`), `tests/wikitrade.test.ts`. Fixture `smithing`. `s = e.key as SkillId`, `lvl = g.level(s)`.
- Crumbs `list.trades`; picture `{kind:'skill', key:s}`; `desc: SKILL_BY_ID[s].desc`; lead `LEAD.trade({title, at:TRADE_AT[s], level:lvl})`; `stub: STUB.trade({do:TRADE_BEGIN[s]})` while its xp is 0. Facts: Your level; `FACTS.toNext` (`levelProgress(g.p.xp[s])`: `need - cur`, no row at `MAX_LEVEL`); Worked at (`COLS.where`: `stationRef` of each station of its recipes; none for a gathering trade); Best you can make (highest `open` recipe with a level at or below yours, `outRef`) or, for a trade without recipes, `FACTS.bestWork` (highest resource within your level, `ref`); `nextFact`. For Where and Best, the kiln's `WARE_ROWS` are kilncraft's recipes: Where is the Kiln, Best you can make the highest ware at or below your level.
- **`levels`** (title `TITLES.opens`, `note: SAY.onward(AHEAD)`). `text`: `EACH_LEVEL_OF[s]` as lines of `EACH_LEVEL`, joined by `\n`; arguments `combat(12, 2)`, `gear(2)`, `enchant(ENCHANT_OP.ascend.level)`; a test compares the first with `computeStats` at two levels. Columns `level` num, `opens` Ref[], `kind` p2; no `sort` (the order is the table's). One row per level and kind, id `<level>.<n>`, levels up to `lvl + AHEAD`, by level then in this order of sources:

| Source | Level | Opens | Kind |
|---|---|---|---|
| recipes of the trade in `visibleRows(g)` | `r.level` | `outRef(k, r)` | `craftKind(r)` |
| `RESOURCES` with `skill === s` | `r.level` | `ref(k, 'res.' + key)` | `SAY.kinds.work` |
| `AIM_ROWS` of a node of the trade | the aim's | `ref(k, 'item.' + id)` | `SAY.kinds.work` |
| `WARE_ROWS`, kilncraft | the ware's | `ref(k, 'item.' + id)` | `SAY.kinds.work` |
| `PLOT_UNLOCKS`, cultivation, those above level 1 | the unlock's | `plain(SAY.plots(n))` | `SAY.kinds.more` |
| `SNARE_UNLOCKS`, trapping, those above level 1 | the unlock's | `plain(SAY.snares(n))` | `SAY.kinds.more` |
| `ABILITIES`, combat | the ability's | `plain(name)` | `SAY.kinds.technique` |
| `ENCHANT_OPS`, enchanting | the operation's | `plain(name)` | `SAY.kinds.rune` |

  A null ref is dropped, a row without one is left out. The marked rule `{id:'you', lit:true, cells:[lvl, NOTES.you(lvl), '']}` stands before the first row whose level is `lvl` or more, last when there is none.
- Sections after it: `signs`; `feeds` (title `TITLES.feeds`; for each other trade with a visible recipe that takes a good this trade makes or gathers: `[tradeRef, Ref[] of those goods, once, at most 6]`, by number of goods; columns `trade`, `with` = `SAY.feedTrade`, `SAY.feedWith`; row id = the skill); `works` (goods of the trade with `gotCount > 0`, made or gathered: `[own(...), count]`, most first, `first: 10`; the count at the last step of `STEPS.item`/`rare` as `OR_MORE`, as in wikigood.ts; then the curios of `setCurios(s)` that are in `g.p.lore?.found`, count `''`; none: `stub: EMPTY.works` for a trade with recipes, else left out); `life`; `tale`; `truth`; titles `HEADINGS.skill`.
- Nav `LISTS.trades.name`: rows "Gathering" and "Making" (these two words are given; a trade is Making when `SKILL_BY_ID[s].kind === 'crafting'`), Combat under Gathering's row label `''` of its own. See: its list `list.res.*` and its stations' lists (kilncraft's: the Kiln), then the first two trades it feeds.
- **Scenarios**: Smithing at 12: every visible smithing recipe is in the table once, none hidden, `you` stands between level 11 and 12; no level above 27; Combat has its four techniques and no resource; Enchanting its four works; Trapping a row for the third set of snares; the mining table names the catches in reach; a new character's trade has the stub; at level 120 no "XP to the next".

### B5: land and place
`src/game/wikiland.ts` (`landPage`, for the kinds `land` and `place`), `tests/wikiland.test.ts`. Fixtures `greenwood`, `lookout`.
- **Land**, `z = ZONES[Number(e.key)]`. Crumbs `list.lands`; picture `{kind:'land', key:e.key}`; `desc: z.desc`; lead `LEAD.land({title, from:z.minLevel, to:z.maxLevel})`; facts Levels "1 to 14", Pages open (`head.have`), `nextFact`. Members come from **the record only**: the links of `article(g, e.id)`'s notes (`links` that begin `beast.`, `boss.`, `res.`, `place.`), so a page merely `shown` is not counted and does not appear.
  Sections: `creatures` (columns `name`, `level` = `knownLevel` or null, `habit` p3, `felled` num; a great one has null level and `''` habit; sort `level`; `dashNote`); `grows` (`name`, `trade`, `level`, `gives` p2, `taken` p2 num = the head's `have`; sort `level`); `places` (`place`); `signs`, `life`, `tale`, `truth` with `HEADINGS.land`. Nav `LISTS.lands.name`. `see: []`.
- **Place**, `PLACE_LORE[e.key]`, land `placeZone(PLACE[e.key])`. Crumbs `list.places`; picture `{kind:'place', key}`; `desc` its lore; lead `LEAD.place({title, land})`; facts Land. No sections. Nav: `LISTS.places.name + ' of ' + midway(land)`, those found there. See: the land. No act mark: today's page has none.
- **Scenarios**: a land opened by the record lists exactly the linked pages, each once; a beast of the land not felled is nowhere on it; a resource only `shown` is not in `grows`; a new character has no land page (`page` null); a place found (as `tests/wiki.test.ts` finds one) has its text, its land, and only found places in the navbox.

### L1: lists of the world
`src/game/wikilistworld.ts` (`worldList`: `list.beasts`, `greats`, `trades`, `lands`, `places`), `tests/wikilistworld.test.ts`. Fixture list `beasts`.
- `beasts`: columns, tags, chips as the fixture; `level` = `knownLevel`; `gilt` at rank 4; `felled` = `g.p.felled?.[id]?.[0]` (the kills themselves, as on the creature's own page and its land's; `g.p.beasts` holds lore marks, where an elite counts five), null when there is no record; `sort` `'-felled'` while fewer than two levels are known, then `'level'`; `dashNote`. Chip `land.N`, name by the zone's.
- `greats`: `name`, `land` titled `COLS.where` (`ref` to the land, `DELVE_NAME`, or `FACTS.anyRift`), `felled` (`haulOf(g.p, b.record)`, null when none); sort `'-felled'`.
- `trades`: `name` (`skill.x`), `level` titled `COLS.yours`; all sixteen, sort `'-level'`. `lands`: `name`, `levels` text "1 to 14", in order of the lands, no sort. `places`: `name`, `land`; sort `'land'`.
- **Scenarios**: one felled kind: sorted by felled; two kinds at rank 2: by level; chip counts add up to the rows; no list of a new character but trades; every row id is the entry's id.

### L2: lists of goods and gear
`src/game/wikilistgoods.ts` (`goodsList`: `list.goods`, `materials`, `finds`, `food`, `draughts`, `gear.weapon`, `gear.offhand`, `gear.armour`, `gear.jewel`), `tests/wikilistgoods.test.ts`. Fixture lists `food`, `weapons`.
- `goods`, `materials`, `finds`: `name` (`COLS.good`), `kind` (`GROUP_OF`), `from` p2 (`COLS.comesFrom`: the first cell of the first row of `sourcesOfGood`, null when `known` is false), `uses` num p3 (`COLS.usedFor`: `usesOf().length`), `price` num, `had` num p3 (`gotCount`, `OR_MORE` at the cap as in wikigood.ts, 0 as null). Sort `kind`; chips the groups in the order of `GROUP_OF`; tags `[group]`. This is the heaviest page: 200 goods must stay under 15 ms (median, level 45); measure `sourcesOfGood` first and, if it is too slow, call it only for the rows and say so.
- `food`: `name`, `heals` num, `gives` p3 (the buff's label by `BUFF_LABELS`, `''` without), `level` p2 = `atLevel` of the visible recipe or null, `price`; sort `'-heals'`; tags `can` (recipe `open`), `carried` (in the bags). `draughts`: `name` (`COLS.draught`), `does` (`COLS.effect`: buff label, or `COLS.heals` + number), `lasts` p3 (`lasting`, `''` without), `level` **num** (`COLS.toMake`), `price`; sort `level`; same tags.
- `gear.*`: one row per visible recipe with a base of the list (`gearList(BASE[base].slot)`), id = recipe id: `name` = `outRef(k, r)`, `slot` p3, `level`, `at` p2 (`stationRef`), then for weapons `dmg` and `hp` p3, off hand and armour `armor` and `hp` p3, jewels `hp` alone: values `figures(g, r)`, 0 as `''`. Sort `level`; chips the slots (only where the list has two or more) and `can`; tags `[slot, 'can'?]`; `note: NOTES.common`.
- **Scenarios**: no `named` good in any of them (`takenDoor`); food and draughts are in `goods` too; `can` equals `recipeState === 'open'`; carrying a trout sets `carried`; chip counts equal the tagged rows; weapons of a new character hold no hidden recipe.

### L3: lists of work
`src/game/wikilistwork.ts` (`workList`: `list.res.*`, `list.making.*`), `tests/wikilistwork.test.ts`. Fixture list `forge`.
- `res.<x>`: `name`, `level`, `gives` (`ref` to the good), `rate` num p2 (`perMinute(g, r.skill, r.level, r.xp, workSecs(g, r))`, null above your level), `xp` num p3, `land` p2, `taken` num p3 (the `have` of its head in one `openArticles(g)`, 0 without: `loreCount` knows no crag or clay); sort `level`; chip `can` titled `CHIPS.work`, tag `can` when `r.level <= g.level(r.skill)`; `note: SAY.rateNote`, and `NOTES.dash` after it when a rate is null. A column that is null in every row (crops and warrens have no rate) is left to the renderer, which drops it. `res.stone` holds two trades: the level cell is the number, the trade shows in the page.
- `making.<station>`: rows `recipesAt(g, st)`, id = recipe id: `makes` = `outRef`, `level`, `takes` p2 `needs`, `rate` p2 (`perMinute(g, r.skill, r.level, r.xp, craftSecs(g, r))`, null above your level), `xp` p3; sort `level`; `note: SAY.makeNote`. Tags `[craftKind(r), 'ready'?]`, ready = state `open` and `g.maxCraftable(r) > 0`; chips `ready` first, then the groups by their lowest level. For the kiln also `WARE_ROWS` within reach (id = the ware's; `takes` its clay, by `needs`; rate null). Head: `picture {kind:'station', key:st}`; facts Trade, `SAY.stands` (`STATION_WHERE[st]`, in the realm `STATION_WHERE_REALM[st]`), `wayTo({station: st})` under `''`; lead `LEAD.station` with the trade by `linked(tradeRef)`.
- **Scenarios**: the rows of the forge are the crafting window's (`recipesAt`), no pack already worn; with the goods of one recipe in the bags exactly those ready are tagged; a locked recipe has a null rate, an open one the number of `r.xp * 60 / craftSecs`; the realm's `stands` differs from solo's where the constants do; trees of a new character: `can` for level 1 only.

### After the wave (the lead)
Typecheck; all `tests/wiki*.test.ts`; `npm run build` (main chunk, see §6); the simulation hashes, full and `--core`, unchanged. Replace the `it.todo` lines of `tests/wikipages.test.ts` by one test: every id of `known(g).entries` and every `known(g).lists` builds, on the five characters. Then F.
- For C: `leftLine` is in wikikit.ts, `src/ui/wiki.ts` still has its own copy. For E: move the words of `SAY` into site.ts and bring the older sentences there in line with §3.2 and §4.5 (rule 3 lists them).
