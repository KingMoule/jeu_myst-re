# Look 2, the interface: one kit, then every window dressed from it

> The look described here was replaced on 2026-12-25 by `menus-cut.md` ("The Cut"). What stays true: one kit, one file per panel, lists grouped and searched.

Owner: ui-ux-designer (LOOK team, night of 2026-12-23). Item pictures are the icon kit's (`look2.md`).
Built on `feat/j-ui`: the kit (§2), one file per panel (§3.1), the crafting stations as the worked example (§4). The
rest is §5: tickets a Sonnet builder can take without a design question.

**To dress a panel**: read §2 and §3, open `src/ui/panels/crafting.ts` beside your file, run `npm run shot -- --views kit`.

## 1. What was wrong, worst first (read on 50 pictures, desktop and phone)
1. **Lists do not hold more items.** Recipes, goods and bags were one flat run in data order: no groups, no filter, no
   search. The forge alone has 40 rows at level 48, and the ITEMS team adds to every list.
2. **What is out of reach shouted louder than what can be done.** A locked recipe had three dead buttons and text faded
   under reading contrast; the one row that could be made looked the same.
3. **No tooltip said what a thing is for**, and only beasts were named as a source.
4. **Windows looked unfinished beside the HUD.** The HUD has a brass inlay, the windows were flat black boxes with a
   title floating in them: no header, no edge, text of the world showing through.
5. **Every panel had its own row, box, tab and empty state** (inline styles, `<br>`, grey sentences).
6. **Phones**: 40 px targets, cells of 42 px, a station and the bags sharing the screen when only one is needed, tabs
   leaving one orphan on a second line.
7. **The keyboard could not reach the bags** (cells were bare `div`s), and any redraw lost the focus.
8. The solo map is a bare picture with 9 px names; the character sheet is nine empty dashed boxes; the profile and the
   realm window are walls of small text; dialogs had a white browser ring.

## 2. The kit
Look: `src/ui/kit/kit.css`. Markup: `src/ui/kit/kit.ts`. Links: `kit/links.ts`. Held things: `kit/holdings.ts`. All
states on one sheet: `kit/sheet.ts` (`npm run shot -- --views kit`; it is in no build). Load order: kit.css, style.css, a
panel's css; each may override the one before.

### 2.1 Colours and grounds (tokens; never a hex in a panel's css, a test looks)
| Token | For |
|---|---|
| `--ground` | a window's own ground; also behind anything sticky |
| `--well`, `--well-edge` | what holds a thing: cell, plate, groove, input |
| `--wood-hi`, `--wood` | the header band |
| `--line` | between rows and parts |
| `--lit` | over a row: going on now, or pointed at |
| `--brass`, `--brass-hi` | edges; lead words in a tooltip (`.k-lead`) |
| `--gold` | titles, the chosen, coin. Nothing else is gold |
| `--text`, `--soft`, `--dim` | to read; second to read; asides only (never the reason something fails) |
| `--green`, `--red`, `--amber` | good, short, soon: always with a word, a sign or a number beside it |
| `--r1` to `--r5`, `--r-uq`, `--r-st` | rarity, and only rarity |

Sizes: `--fs-*`, `--sp-*` as before. Titles are Georgia (`.title`), everything else Segoe. `--hit` is 28 px, 44 under a finger.

### 2.2 The pieces
| Piece | Write | Rule |
|---|---|---|
| Window | `.panel.frame` (or `ui.modal`) | brass rail, corner caps, opaque ground. On a phone: a sheet, rail along its top |
| Header | `headHtml({ crest, title, sub, pct })` in the `h2` or `ui.stationShell(title, body)` | crest = the menu's or fingerpost's own sign. `sub`: one fact, under 40 letters. `pct`: only a window that trains a skill |
| Section | `sectHtml(title, n)` | from two groups up; `n` counts what is under it. In a long list it is sticky (`--ground` behind) |
| Row | `rowHtml({ pic, name, small, right, acts, tip, data, state, press })` | `press`: the whole row is pressed (then `bindCells` its list). `pic`: a cell for an item, an icon (gets a plate) for the rest. `small`: one line, or chips. `right`: one number or tag. `acts`: at most three, the main one `.primary` and last |
| Out of reach | `state: 'locked'` + `tagHtml('Lv 15', 'lock')` | **no button that cannot be pressed**: the tag or the red chip says why. (A button may rest, disabled, when the row can still be pressed another way: 5 when there are 3) |
| Pointed at | `state: 'nd-reserved'` | a goal, a card or a quest leads here |
| Chips | `needsHtml([{ id, need, have, vault, tip }])` | "have/need name". A tick or a red edge says it without the colour |
| Tag | `tagHtml(text, '' / 'lock' / 'gold')` | a word or two. `gold`: a privilege |
| Cell | `goodCell(id, qty, o)`, `gearCell(item, o)`, `plainCell`, `emptyCell` | tier or item level top left, count bottom right, pips for rarity. `press: true` if a click does something, then `bindCells(grid)` |
| Cell states | `state: 'sel' / 'off' / 'hint'` | chosen / not looked for / a reason to look |
| Tabs | `.tabs2` | other contents of the same window. At most five; short words |
| Choices | `filterHtml(attr, choices, on, find)` | the same contents, fewer. From 8 rows; the search box from 24 |
| Bar | `.bar` (`--fill`), `.bar.thin`, `runBar(at, of)` | words only in the thick one. `runBar` moves by itself: never redraw a panel for a bar |
| Card | `.card` | a group with its own title and its own rules (a contract, a guild) |
| Nothing | `emptyHtml(icon, text, act)` | says what is not there in under 8 words, and gives the way out when there is one |
| Tooltip | `tipHtml({ cell, name, color, sub, parts, keys })` | what it is, what it does, how it compares, where from and what for, worth, keys: in this order |
| Buttons | `button`, `.primary`, `.danger`, `.on`, `.small` | one `.primary` in a row, one in a dialog's foot, at the right |

### 2.3 Links: where from, what for
`linksOf(g, id)` gives `beasts` (known to this player), `made` and `uses` (recipes on a list they can see), and
`linksHtml` the two lines every good's tooltip has. **It is the only door.** When the data gains an index (loot tables,
nodes, asks), it is read in `links.ts` and every tooltip follows. Nothing is told before the player may know it.

### 2.4 Pictures
`goodIcon(id)` and `gearIcon(base, tier, name)` in kit.ts are the only door to an item's picture (`MAT[id].icon` is for plain text).
A drawn icon is shown at 16 px (chips, text) or 32 (cells, plates), never between.

### 2.5 Signs (`src/ui/kit/signs.ts`)
The game's data and its lines keep their emoji, which chat, saves and plain text need. Where they become html, a drawing
takes their place, so that a panel shows one hand and not the system's font.
- `signs(html)` at the one place that writes the html (a toast, the chat, a station's shell, a card): every known emoji
  that shows becomes its drawing. Attributes, options and text fields stay as they are; an unknown emoji stays too.
- `signIcon('🎒')` for a single one; `attuneIcon(node)` and `skillIcon(id)` by id. An item is never a sign: `goodIcon`, `gearIcon`.
- `lineSigns(html)` for a line that names goods (a toast, a chat line): a good's emoji becomes that good's own picture.
- On the canvas (`src/render/signart.ts`): `fillSigned`, `strokeSigned` and `signWidth` write a text with its signs in it (a
  name, a floater, a bubble), `drawSign` puts one alone on the ground. Never `fillText` a line that may carry an emoji.
- `tests/emoji.test.ts` refuses an emoji in the sources that has neither a sign nor a good's picture.
- A new sign is one line of `SIGNS`: a look of the icon kit with its colour at the end (`'🔒': 'padlock#d8a848'`; look at it on the sheet: the kit's `lock` is a tuft of fur). A new
  attunement is one line of `ATTUNE`. A shape that does not exist yet goes to `render/icons/signshapes.ts`.
- Look at them all: `npx --no-install vite-node scripts/iconsheet.ts signs`. `tests/icons.test.ts` refuses two that look the same and an
  attunement without one. 16 pixels in a line, 32 on a menu button, a crest or a plate.
- Typographic marks (✕ ✓ ★ ▲ → ✦) stay letters: they take the colour of their text.

## 3. How a panel is written
1. **One file** `src/ui/panels/<name>.ts`, one css beside it (imported by it). `ui.ts` keeps the shell, the tooltips'
   box, the HUD and one-line delegates: **a panel ticket does not touch it**, nor `style.css`, nor `kit/`.
2. Three parts, in this order: *what is shown* (pure functions of the game to plain data, tested), *its html* (kit
   pieces), *what its buttons do* (`el.querySelectorAll('[data-x]')`, `act(g, ...)`, then `ui.dirty.x = true`).
3. What a panel remembers of its view (tab, choice, search) is a `let view` in its file. Never in the save.
4. A panel that writes its own `innerHTML` does it inside `keepFocus(el, () => { ... })`; `stationShell` already does.
5. A search box: `oninput` sets the view and redraws; `onkeydown` stops everything but Escape (the page's keys walk).
6. The css holds **layout only**: no colour, no font, no size in px for text (`tests/uikit.test.ts` fails on it). If a
   rule of style.css is in the way, override it under the panel's id and list it in your report (ticket C1 removes it).
7. Inline styles go; the words stay as they are. No new sentence about the rules of the game.
8. A `data-*` that a test or `ui.ts` reads keeps its name (`rg "data-xx" src tests` before you drop one).

**Every ticket's acceptance** (plus its own): `npx tsc --noEmit`; its tests; `npm run shot -- --views ui --only <scenes>
--rich`, then the PNGs read on desktop and phone: no page error, nothing cut or overlapping, no sideways scroll at 390 px
(`--phone 360` too), targets of 44 px, the focus ring visible, no list that moves under the pointer on a redraw.

## 4. The worked example: a crafting station (`panels/crafting.ts`)
Groups (gear by where it goes, goods by `MARKET_GROUPS`), choices with counts, a search that also looks at the ingredients,
rows with the made thing in its cell, chips with have/need and what lies in the Vault, buttons only where something can be
made, a running bar for the craft in hand, xp or level at the right, the skill's bar under the header. On a phone the list
takes the room the bags would (the chips already say what is carried). Seven windows use it: Forge, Hearth, Workbench,
Alembic, Trophy Lodge, Tannery, Mason's Yard. The bags' cells are already the kit's, with the keyboard.

## 5. Build plan
**Wave A, B3 and B5 are built and reviewed (2026-12-24).** What the review settled, for the waves to come:
- On a phone a row keeps ONE line (price and buttons beside the name, the name on two lines if it must). Only a crafting
  row gives its buttons a line. A station has half the screen there: words go under the list, never over it.
- A window's most used action is in view at 1366 by 640 without scrolling; a list row is 32 px under a mouse, 44 under a finger.
- An empty slot's picture is one element (`.ch-shape`), so that an emoji is a shape too.
- "Ready" on the Contract Board holds all that can be handed in now: contracts, gear orders and needs.
`builder` (Sonnet), one ticket each. Files never overlap within a wave. "Reads" are for looking only. P = pure functions
to export and test.

### Wave A (nine at once)
**A1 Bags** · `panels/bags.ts`, new `panels/bags.css`, new `tests/bagsview.test.ts` · reads `kit/holdings.ts`
- Over the grid, when 16 or more slots are full: `filterHtml('bk', holdChoices(g.p.inv), view.pick, find)`; the search
  from 24 full. Cells never move: `state: holdOff(e, view.pick, view.find) ? 'off' : ''`. A pick whose kind is gone falls back to ''.
- Foot: coin at the left, `Sort` at the right, on `--ground`, sticky at the bottom of the sheet on a phone.
- Destroy and List dialogs open with the thing itself: `rowHtml` with its cell, name in its rarity's colour, count.
- Accept: `bags,destroy,list,tip-gear,tip-good`. With 40 slots full on 390 px the coin and Sort are in view.

**A2 Vault** · `panels/vault.ts`, new `panels/vault.css` · reads `kit/holdings.ts`
- Header crest 🔒. Cells by `goodCell`/`gearCell` (`press`, `drag`, data `s`), `bindCells`. Choices and search as A1, over the
  open chamber; when a word is typed, each chamber's tab shows how many it holds (`.k-n`).
- Chambers are `.tabs2`; `Open chamber` is alone at the right end, on a phone on its own line. The grid is centred.
- Accept: `station-vault`; drag both ways, click, long-press to rename still work.

**A3 General Goods** · `panels/vendor.ts`, new `panels/vendor.css`
- Three sections: `For sale`, the collector (his name as the section's title, his words under it), `Your gear` (sell Common,
  repair, each a `rowHtml` with 🗑 / 🔧 and one button). Stock rows: cell, name, `MAT.desc` as small print, price at the right, Buy 1, Buy 10.
  A price above the purse is `.bad` and its button rests.
- Accept: `station-vendor`. Prices stand in one column.

**A4 Trading Post** · `panels/market.ts`, new `panels/market.css`, new `tests/marketview.test.ts` · reads `marketgroups.ts`
- Goods list: search box always there; choices `All`, `Carried` (P `marketShown(groups, carried, pick, typed)`), then rows of
  one line (32 px desktop, 44 phone): picture, name, carried count as `.k-n`, price, change with ▲ or ▼. Groups' titles sticky. Keep the list's scroll and `data-mat`.
- Detail: the good's cell and name as a row; asks and bids side by side (also on a phone), depth drawn behind each line
  (`background` linear-gradient to `--w`, set inline: the one inline style allowed); Buy and Sell as two cards, the button `.primary` at the right.
- Equipment: choices by slot, a search, rows (`gearCell`, name, `Lv` tag locked when too high, power, seller small, price, Buy). `data-buyl` on the button; keep the `.recipe` class on the row (a card points at it).
- My orders: two sections of rows; nothing: `emptyHtml`.
- Accept: `station-market,station-market-gear,station-market-mine`. 390 px: no sideways scroll, the good picked comes into view.

**A5 Character** · `panels/character.ts`, new `panels/character.css`
- Worn gear: 3 by 3 of 64 px tiles; an empty slot shows its picture as a dark silhouette (`gearIcon` of a base of that slot,
  `filter: brightness(0) invert(.35)`) over the slot's name. Tiles are `press` cells with `bindCells`.
- Numbers in three small cards side by side, one under another on a phone (P `statCards(g)`): *Strike* (damage a second first, large), *Guard* (health, armour, evasion), *Craft and road* (the optional ones; the card is left out when empty). Deeds in a `<details>` at the bottom.
- Attunement: each tier a line of two choices; chosen `.on`, the other one plain and at rest, a tier not reached `tagHtml('Lv 30', 'lock')` once for the line.
- Accept: `character` with and without `--rich`.

**A6 Skills** · `panels/skills.ts`, new `panels/skills.css`, `skillrow.ts` · tests: `skillrow`, `beastpanel`
- Sections Fighting, Gathering, Crafting from `SKILLS[].kind`; a row is an icon plate, name, percent, level (large, tabular) and a thin bar in the section's `--fill` (red for fighting, green for gathering, amber for crafting: `--red`, `--green`, `--amber`). Pinned: 📌 and a gold edge. The panel stays 330 px wide.
- The how-to becomes a `<details>`, open while the total level is under 40.
- Accept: `skills`; rows of 40 px, 44 under a finger; the focus stays on a pinned row (it does today).

**A7 The realm** · `panels/realm.ts`, new `panels/realm.css`, `seasons.ts`, `worldboss.ts` (its realm part only)
- Season and next world boss are two cards side by side (one under another on a phone), each: picture on a plate, name, time left at the right, its lines as chips where they are effects.
- Online: rows of the table keep their columns; style and place get `--soft`, the player's own line is sticky under the head. Leaderboards: rank 1 to 3 in gold, each board a card, two columns on a phone.
- Tabs: on a phone five in one line, sliding (override `flex-wrap`), the open one scrolled into view.
- Accept: `realm,realm-top,realm-guilds,realm-economy,realm-chronicle`.

**A8 Contract Board** · `panels/contracts.ts`, new `panels/contracts.css`, `needsboard.ts` · tests: `noticeboard`, `s34b-needs`, `slates`, `kilnscreen`
- Order: what can be handed in now first (section `Ready`, counted), then `Contracts` by time left, `Gear orders`, the Moot's card, the gathering's card, the realm's needs, patrons.
- A contract is a `rowHtml`: cell, title, `needsHtml` for the good, small print "for whom · time left", at the right gold over xp, `Deliver` only when it can be. The three long paragraphs move into one `<details>` at the bottom, words unchanged.
- Patrons: a row each, their standing as a thin bar to the next rank.
- Accept: `station-contracts`; the first contract is visible without scrolling on 390 px.

**A9 The runestone** · `enchant.ts`, new `panels/enchant.css` · tests: `enchanting`
- Left the pieces (`gearCell`, `press`, the chosen `.sel`, `bindCells`), right the chosen one as a tooltip's body (`gearTipHead` and its lines) and under it the works as rows with `needsHtml` for motes. Phone: pieces in one sliding line on top.
- Accept: `station-runestone` before and after a click on a piece (`--eval`).

### Wave B (after A is merged)
**B1 HUD and the solo map** · `style.css` (HUD and `#bigmap` rules), `ui.ts` (`layout`, `toggleMap` only) · tests `hudlayout`, `phonehud`, `a11y`
- Minimap: a bezel (inset 2 px `--well`, 1 px `--brass` ring), `N` on a 14 px plate at its top edge, the place's name on a wood band under it. Menu buttons: `.k-crest`'s ground, the key letter on a plate, `.on` while their window is open.
- Solo map: inside a `.modal.frame` with a header (`headHtml`, 🗺, the place the player stands in, close button) and a key of five marks (you, adventurers, places found, rift, caravan: the colours are in `Renderer.drawMinimap`). The canvas keeps its size and its click. The 11 px names are drawn by `renderer.ts`: technical artist, not here.
- Accept: `map`, `--views mobile,classic,town`; HUD boxes keep their outer sizes (measured before and after by `--eval`).

**B2 The croft and the field** · `homestead.ts`, `field.ts`, new `panels/croft.css`. All `.recipe` strings to `rowHtml`, blocks to sections and cards, growth as `.bar.thin`. The outline of the picked decoration: `state: 'nd-reserved'`. Accept: `station-field`, the croft by `--eval`.

**B3 The Lodge, the Tannery, the works** · `lodge.ts`, `tannery.ts`, `works.ts`, `panels/crafting.css`. The opening speech folds to its first sentence with the rest in `<details>`; the three recipe tooltips by `tipHtml`; re-carving as rows. Accept: `station-lodge,station-tannery,station-yard`.

**B4 Guilds, economy, chronicle** · `guildui.ts`, `realmEcon.ts`, new `panels/guild.css`. Cards with titles, members as rows, actions at the right; the economy's five numbers as five plates in a line. Accept: `realm-guilds,realm-economy,realm-chronicle`.

**B5 Profile and party** · `profile.ts`, new `panels/profile.css`, `partyui.ts`. Worn gear as `gearCell`s in a line of nine with tooltips in place of nine cut names; skills as chips; deeds as a list with times in one column. Accept: `profile`, party by `--eval`.

**B6 Links for the new items** · `kit/links.ts`, `panels/tips.ts`, `tests/uikit.test.ts`. **Only once the ITEMS index is merged.** `ItemLinks` gains `nodes: string[]` and `asks: string[]`; lines `From:`, `Made at the …:`, `Used for:`, `Wanted by:`, each through `someOf`. Nothing the player has not met is named (each kind: one test). At most four lines.

**B7 Questbook** · `questbook.ts`, new `panels/quests.css`. Cards on `.card`, steps' needs by `needsHtml`, rewards as cells. Tests: every `quest*` that reads its html.

### Wave C (one at a time)
**C1 The sweep** · `style.css` and every `panels/*.css`. Rules only one panel uses move to its css; rules nothing uses go; the overrides listed in the reports of A and B are folded in. The pictures of `--views ui --rich` before and after are the same.
**C2 The town's cards** · `townsfolk.css`, `towncard.css`, `waysidecard.css`, `fingerpost.css`: tokens in place of hexes, the kit's header. No change of markup.
**C3 The realm's map** · `realmmap.css`: `.modal.frame`'s rail round the parchment, the card and the key on the kit's grounds.

## 6. Who looks
The designer reviews each wave on the pictures (`--views ui --rich`, desktop and phone, beside the last ones), then qa-tester
once per wave: mouse, finger, keyboard, `?2d`, `?realm=big`, 360 px, reduced motion, interface size 80% and 150%.
