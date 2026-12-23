# The interface of Brindlehollow (UI/UX designer, 2026-12-22)
For a Sonnet builder. `decisions.md` wins over this file. Read in code at `468d80b4`; nothing here was built or played. Offsets are tiles from the hub's middle, `px` are CSS pixels, zoom 2.5 is the default (40 px a tile, so a 390 px phone sees under 10 tiles across). All of it applies **only where `g.world.town?.(x, y)` returns a plan**: solo and hubs without a plan keep today's clicks and labels.

## 0. Tickets
| # | Slice | Files | After |
|---|---|---|---|
| U1 fingerpost | A | new `src/ui/fingerpost.ts` + `.css`, `src/ui/ui.ts` (help line, `ctxMenu` public), `src/ui/touch.ts` (Places button), `src/main.ts`, `src/game/goalmarker.ts`, `src/game/quests.ts` (`markerSpec`), two lines of `renderer.ts` (§1), new `tests/fingerpost.test.ts` | layout tickets 2, 5 |
| U2 click order | A | new `src/game/townpick.ts`, `src/render/hover.ts`, `src/main.ts`, `src/ui/touch.ts`, `renderer.ts` (badge), new `tests/townpick.test.ts` | U1 (shares `main.ts`), the kit's `hides()` |
| U3 names | A | `src/render/crowdlod.ts`, `src/render/three/buildings3d.ts`, `renderer.ts`, `tests/crowdlod.test.ts`, `tests/stationlabel.test.ts` | U2, the kit merged |
| U4 card | B1 | new `src/ui/townsfolk.ts` + `.css`, `src/ui/ui.ts`, `townpick.ts`, `hover.ts`, `renderer.ts` (plate, scroll), `Game.useSite`, new `tests/residentcard.test.ts` | people.md engine, gameplay 1 |
| U5 slates | B1, tally B2 | new `src/ui/slates.ts`, `src/ui/ui.ts` (`renderContracts`), new `tests/slates.test.ts` | U4, the ground pin (people.md, gameplay 3) |

`renderer.ts` and `buildings3d.ts` are the technical artist's: U1 to U4 touch them only after the kit is merged, one ticket at a time. There is no DOM in our tests: each module splits into a **pure model** (tested) and `html` / `bind` functions (checked by `npm run shot`).

## 1. The fingerpost (U1)
- **Opens** from: a click or tap on the post, **at once, from any distance, without walking** (it is a sign; no intent goes to the server); key **F** anywhere inside the outline; on touch, a **Places** button (📍) made in `touch.ts` like the Map button, hidden outside the outline. F outside a planned town: toast `The fingerpost only knows the town.` F does nothing while the chat or a modal is open (today's guards).
- **Component**: `ui.modal(html, bind)`, as `FerryBox` does (`m.classList.add('fingerpost')`, own css file). It already gives the dialog role, the focus trap, Escape and the return of focus. Rows are `.recipe` rows, headings `.title.sect`, the close button `button.x[data-close]` in the `h2`. Opening it first closes an open station (`ui.openStation(null)`).
- Title `Brindlehollow` (the hub's name), sub `Where everything is`. Desktop: 460 px wide, rows 36 px. Phone (`PHONE_Q`): a sheet, `.modal-back:has(.fingerpost) { align-items: flex-end }`, full width, `max-height: calc(72 * var(--vh))`, scrolls, header sticky, rows 52 px, safe-area padding at the foot.
- Row: icon, name, under it `{arrow} {street} · {what for}` in `.dim.fs-xs` (arrow = `arrowFor` of `guide.ts`, from the player to the door, set when the list opens), then one button. **The whole row is the target**; the button carries the focus and `aria-label="Show me: Forge"`.

**Order is fixed** (the hand learns it); never sorted by distance. Name = the station's own name.
| Group | Plan service: icon, street, what for |
|---|---|
| Every day | `market` ⚖ Cartmarket, sell and buy with the realm / `bank` 🔒 Nosebag Lane, store what bags can't hold / `vendor` 🧺 Well Square, sell, repair, basics / `board` 📜 Well Square, work for coin and favour |
| To make things | `forge` 🔨 Bell Yard, smelt ore, forge arms / `workbench` 🏹 Sawyers' Way, planks, bows, shields / `hearth` 🍳 Wagon Row, cook your catch / `alembic` ⚗ Slack Lane, brew draughts / `runestone` ✨ North Street, break and better gear / `tannery` 🧵 Sawyers' Way, leather and packs / `lodge` 🧿 Highside, carve talismans / `mason_yard` 🧱 Axle Street, dress stone, raise works |
| And the rest | `field` 🌱 Slack Lane, sow and reap / `guild_hall` 🛡 Highside, the realm's guilds / `ledger` 🏆 Well Square, who leads in what / `croft` 🏡 Past Croft Gate, a plot of your own |

The street comes from the plot (first letter raised); the props' and the croft's are in this table. A service of the plan missing from the table goes last with 📍 and no "what for". The station is the one whose `x, y` is the plan's door or stand (the croft: id `homestead`).

| State of a row | Shows |
|---|---|
| Open | button `Show me` |
| Current goal or pinned quest points at it (`markerSpec`) | gold left edge (`.nd-reserved`), `Your goal leads here` after the name; stays in its place; takes the first focus and is scrolled into view |
| Being shown | button `Stop` (`.primary`), street line in gold |
| Player within 2.6 tiles of the door | `You are here`, no button |
| Closed (the plan has it, the world has no station there) | row at 55% opacity (`.locked`), `Not open.` in place of "what for", no button, not focusable. No service at all: one line, `The arms are bare. Nobody trades here.` |

- **Keyboard**: focus starts on the goal's row, else the one being shown, else the first open one. Up / Down go through the buttons without wrapping, Home / End, Enter or Space press, Tab as in any modal, Escape or F closes. (Main's key handler sleeps under a modal: handle these on the panel.)
- **"Show me"** closes the list, toasts `Forge: follow the gold arrow.` and sets `pageGoals.way = { station: Station['id'], x, y } | null` (page only, never saved, never sent). `markerSpec` returns it first: `{ key: 'way:forge', spec: { station: 'forge' } }`. So the arrow **is today's goal marker** (chevron over the door, edge arrow with name and distance, gate first for the croft), not `Guide.setTarget`: that one only knows hubs and roads. Renderer: (1) a way shows even when `settings.goalMarker` is off; (2) while it is set, `drawGoalPin` is skipped, or two gold arrows would disagree.
- **It ends** (`way = null`, the goal's own arrow is back within 0.4 s) when: the player is within 2.6 tiles of the door; that station's window opens; `Stop`; another `Show me` replaces it; death, the Stair, or 20 tiles outside the outline. No toast at the end. Put the rule in `wayOver(way, player, inTown20): boolean`, asked 4 times a second by `ui.update`. Help (`ui.help`) gains `F  where everything is, in town`.
- **Tests** (`fingerpostRows(plan, hub, stations, player, marker, way): FpRow[]` is pure): the 16 services once each, in the table's order; the plan and the hub's `services` agree; no croft station: `Not open.`, no action; at the Forge's door: `You are here`; goal `smelt`: the Forge is marked and still fifth; `Show me` then `markerSpec` gives `way:forge`, over a goal and over a pinned quest; `wayOver` true at 2.5 tiles, false at 2.7, true 21 tiles out; `Stop` gives the goal back; a second choice replaces the first; no plan: no rows, F toasts; JSON of the save identical before and after.

## 2. What a click means (U2)
`pickTown(g, wx, wy, o: { three: boolean; pad: number; rows(st: Station): number }): TownHit[]`, best first, DOM-free. `tapWorld` acts on `[0]`; `pickHover` shows `[0]`; both call the same function, so the hover never lies. Empty: today's `clickWorld`.
| # | Hit | Area (tiles) | A click does |
|---|---|---|---|
| 0 | Monster | as today (0.6 in `pickAgent`) | nothing here: returns `[]`, so `clickWorld` attacks |
| 1 | **Service** | its footprint; **the door or stand tile, exactly**; in 3D the rows its roof covers behind it, `rows(st)` = `Math.round(hides())`; boards and the runestone: 1 row behind. Tilled Field: only its stand tile here, people walk on it. Croft: only tiles that block, as today | `g.clickWorld(st.x + 0.5, st.y + 0.5)`: always the door, never the raw point (a raw point on a roof is the ground behind it). The croft: the blocking tile that was clicked (its door is open yard, where a click opens nothing) |
| 2 | **Fingerpost** | x from -0.5 to 1.5, y from -1.5 to 1 round its tile | the list |
| 3 | **Resident** (B) | circle of 0.7 round (x, y - 0.5) (B2: or their scroll). **Their own body goes before a wall they stand in front of** (Linus, Dorcas and Ressa work right under one), never before a door tile or a roof they are behind | their card, by `use` at **their** position |
| 4 | Adventurer or player | circle of 0.55 round (x, y - 0.4), nearest first | profile, as today |
| 5 | **Home** | footprint and roof rows | walk to its door; B adds whose it is |
| 6 | Loot, node, site, other props, a front's other tiles, ground | as today | `clickWorld` |

- **Touch**: circles grow to `max(r, 22 / (16 x zoom))`, 1.1 at most, so 44 px across at any zoom; the post's box grows by the same. **Doors do not grow**: buildings are big enough, and a wider door would eat the people beside it.
- **Roof rows are off** in classic 2D and for a building the player stands behind (it is cut open then): there the ground and people behind it are clickable.
- **One change to today**: a person *standing on the door tile* always gives way, body included. `layout.md` ticket 8 let a click on the body above the tile pick the person; that spot is the door itself on screen, and up to three people queue there.
- **B, a trap in the plan**: Linus (-12,-14) and Ressa (-5,15), and Sabeth and Hilde in the rain, stand **on the front row** of a service, which `useSite` counts as the station (`ty <= by + h`). Server and page must look for a seat before the front row, after the door tile. **They walk**: nobody holds them up (where they are is the same for all); the one who clicked goes after them, and walks along at their pace while the card is open, until they stand, or until a click, a key or closing it. **First time**: beside one, the intro card `Townsfolk` in the goal's slot, once a browser (`FOLK_INTRO`).
- **The person behind**: right-click, or a long press on touch (`touch.ts` sends it as a tap today; new hook `longWorld(x, y): boolean`, true = handled). It opens `ui.ctxMenu` with every hit within 1.2 tiles, in the order above, 6 at most: `Open the Forge`, `Fingerpost`, `Hilde Toll, smith`, `Maelis_77 · Lv 12`. With fewer than two hits, right-click does nothing and a long press is a tap. `ctxMenu` places itself from its real height (`offsetHeight`), not 28 px a row. Nothing urgent depends on it: a resident's every answer is in the station too.
- **Hover label** (`renderer.badge`, one line; services and homes at the door's foot, y + 1.4; the ring stays). Mouse only: on touch nothing may exist only on hover.

| Over | Says |
|---|---|
| Service | `Forge · Bell Yard · click to open`; no plan street: `Contract Board · click to open` |
| Fingerpost | `Fingerpost · click to find your way` |
| Resident | `Hilde Toll, smith · "What should I wear next?"` |
| Adventurer | today's line |
| Home (B; a tap says it as a toast) | `Wilf and Tib live here.` / `Hilde Toll lives here.` / no named resident: `Nobody you know lives here.` In A: no label |

**Tests**: an adventurer on the Forge's door tile, click on tile and on the body: Forge first, adventurer second; the same one two tiles aside: profile; click on the Vault's roof two rows behind: the Vault, and the point sent is its door; the same with the player behind it, or in 2D: not the Vault; adventurer in the field: profile, on its stand: field; a slime on a door: attack; two adventurers 0.3 apart: the nearer; pad at zoom 1.25 is 1.1, at 2.5 is 0.55; Linus at his spot: his card, the Vault's door: the Vault; `pickHover` and `tapWorld` agree on 500 seeded points; solo: byte for byte today's picks.

## 3. Names in a crowded square (U3)
| Zoom | Services, fingerpost | You | Residents, party, target | Other adventurers | Second line (level, trade) |
|---|---|---|---|---|---|
| 3 and more | always | yes | yes | nearest first, up to the cap | all |
| 1.6 to 3 | always | yes | yes | nearest first, up to the cap | residents' trade, party, hovered only |
| under 1.6 | always | no | no (**the scroll still shows**) | no | no |

- **What gives way, first to last**: adventurers' level line, far adventurers, near adventurers, residents' trade, residents, party. Never: services, you, whoever is hovered.
- **Cap by screen**: `crowdCap(w, h) = clamp(round(w * h / 40000), 6, 24)`: 8 names on 390 x 844, 24 on 1920 x 1080. `crowdRoom` takes it as a parameter (default `CROWD_CAP`).
- **Services reserve their room first.** Today their names are painted last, over people's. Before `flushLabels`, push each service label's box into `badgeRoom`: crowd, residents and party then step aside (`fits`). You and the hovered name keep their right to overlap.
- **Never under 11 px, never hidden**: `serviceLabel(name, widthAt, tilesW, zoom): { px, lines }`: today's size if it fits; else shrink to 11 px; else two lines at the space (`Contract` / `Board`), 11 px, centred. Used for planned hubs in both views; `stationLabelPx` stays for the rest. While its door is in view a name is held inside the screen, a building's at the top edge too (`holdName`): a big roof runs past the top at zoom 2.5. Under a HUD panel, the card or the road's chip, it steps out by the shortest way (`clearHud`), unless its door is covered too.
- The edge arrow and its `Pine Tree · 37m` are drawn before service names today and get written over (seen by the Alembic): draw the goal pointer **after** them, its label on the plate of `realmmarks.ts`. A target under a HUD panel (the Forge under the minimap, 1280 wide) counts as out of view: the edge arrow, stopped beside the panel (`covered`).
- Residents: `nameTag`, priority -120 (after party -150, before all others, no fading), pale sage `#c4d6b0`, trade as second line, no bar. Scroll: 22 x 18 px at every zoom, 4 px above the name, or above the head when there is none; it bobs 2 px (still under reduced motion).
- **Tests**: caps for 390 x 844, 768 x 1024, 1920 x 1080 (8, 20, 24); with the 16 services' boxes and 40 adventurers seeded within 8 tiles of the well at 390 x 844, zoom 2.5 and 1.6: no two people's names touch, none but yours touches a service's, at most 8 adventurers named; at zooms 1.25 to 4, every service gets 11 px or more, in `max(its width, 3) + 1` tiles at most; a resident beats a nearer adventurer. **Shots**: `mobile` and 1920 wide at zoom 1.25, 1.6, 2.5 with 40 in the square.

## 4. The resident's card (U4, slice B)
One component for all seats: `class ResidentCard` (`open(seat)`, `close()`, `update(dt)`, as `Profile`), a `#resident.panel.frame` `#profile`'s width, in the left column under the player's frame on desktop (`ui.underFrame`: the map stays free) and the common sheet on phones. Card and profile close each other. It does not open the bags, and closes them where they would lie under it. `ui.closeAll` (Escape) closes it; focus goes to the panel, then Tab through the rows.
Data, from `townanswers.ts` (pure): `CardModel { seat; name; trade; place; question; line: { who?: string; text: string }[]; rows: CardRow[]; quest?: { label; id }; station: Station['id'] }`, `CardRow { id; icon; text; sub?; act?: { label; op; args; cost?: number }; why?: string }`. The UI escapes every string.
Top to bottom, in this order for every seat:
1. `h2.title`: `Hilde Toll`, sub `smith · Bell Yard`, ✕.
2. **The question, always printed**, in Georgia italics, gold: `What should I wear next?` No hover needed.
3. The greeting: one line of `voice.md`, in quotes, `role="status"`. The wardens: two short lines, `Wilf:` and `Tib:`.
4. A quest to give or a step to hand in: one row with the scroll, button `Hear it` / `Hand over` (`.primary`).
5. The answer: at most 3 `.recipe` rows, each with its number and one button (44 px on touch).
6. Foot: `Open the Forge` (plain button, opens the panel).

| State | Shows |
|---|---|
| Action unavailable | button disabled **and the reason written under the row** (`.bad.fs-xs`, tied by `aria-describedby`): `You have 40 gold. This is 62.` / `Your bags are full.` / `Needs Smithing 14. You have 11.` / `Nobody is selling any.` / `Somebody was first. Your goods are still yours.` |
| It costs gold | two steps in place: `Fill my belt · 84g`, then `Pay 84g` and `Not now`. If the price rose: nothing is taken, the new total is shown, step one again. **A gift** (`Give 9`, `Put in`) asks once more in the same button, `Give 9 for free?`: 5 s, or until anything else is pressed; a double click or tap is no yes |
| Done | the row turns to `✓ Sold 12 Copper Ore · 54g`, the greeting to the matching reply, for 4 s, then a fresh answer. Nothing to say: no rows, the honest line, the foot |
| Waiting for the server | the pressed button is disabled; after 5 s `No answer. Try again.` The outcome is the op's own answer (`src/net/opecho.ts`), never guessed: "Sold" only after a yes, and every refusal is written, `That did not work.` at least |
| They answer a quest | a wrong name, answer, hour or hand: their words under the quest row, a gold line beside them, until the next press; never a toast while the card is open (`Game.toast`'s `from`, `ResidentCard.hears`). Taken on, or moved on: `Next: <the step>` in a row of its own while the card is open; a riddle: `The clue is in your Questbook.` |
| More than 4.5 tiles from the person **and** from their station; server restart | the card closes, as a station does |

Redraw once a second, only if the HTML changed, and never while a pointer is down on it (a row must not move under the finger). The rows part is exported: `answerHtml(model)` / `bindAnswer(el, ...)`, and the station's slate uses the same one, so card and slate can never differ.
**Tests** (model and `html` as strings): question present for all 7 seats of B1; at most 3 rows; every disabled button has a visible reason; a name with `<b>` comes out escaped; `Pay` only after step one, and a risen price goes back to it; card rows equal slate rows for each seat; 4.4 tiles from the station and 30 from the person: open, 4.6 from both: closed; wardens give two lines and one card.

## 5. Two slates on the Contract Board (U5, slice B)
Tabs (`.tabs2`, as the Realm panel) under the title: **`Notices`** (today's body, unchanged, always first when one clicks the board), **`Where to find it`**, **`Beasts`** (B2: `Beasts and tally`). One row at 390 px. They work at every hour, whoever is home. Add the tab to the `keepScroll` key. Kit's and the wardens' foot button opens the board on their tab.

**Where to find it** (Kit's answer, `grounds`). Intro: `As Kit tells it, in somebody else's hand. Pick a good.` (Kit cannot write, and never says so.)
- Chips (`button`, 40 px on touch), 8 at most: what your quests, notices and recipes lack, in that order, each `⛏ Iron Ore`. Under them one `select`, `Any other good`, grouped by skill. The first chip is chosen at the start; the choice lasts while the page is open.
- Up to 3 rows, nearest by road first: district; `↘ 392 tiles by road · Lv 13-17`, the band red when more than 5 levels over you; button `Pin the way`, then `Unpin`. The pin is the road guide's, and stays after the panel closes. Toast: `Pinned. Follow the gold arrow.` Nothing lacking: no chips, `You lack nothing just now. Look up any good below.` No open ground: `Nowhere you can walk. Try the Trading Post.`

**Beasts** (the wardens' answer, `beasts`). Intro: `Chalked by the wardens. Tib checks the spelling.`
- One row each: name, `Lv 14 · ↗ 147 tiles by road`, a chip with a word, never colour alone: `Up` (green), `Due back` (amber, last 10 minutes only), `Fallen` (dim). Order: up and within 5 levels, due back, other up, fallen; nearest first inside each. Button `Pin the way`; for a fallen one no button, and `Down for now.` No time is ever given. All fallen: `Nothing with a name out there. Plenty without one.` above the rows.
- **Tally** (B2 only; before that, no trace of it), on top: offered `12 Hedge Bandits · 80g and the wardens' thanks`, `Take the tally`; running: bar and `7 of 12`; done: `Hand it in · 80g` (`.primary`); said for 4 s: `✓ Tally taken · 12 Hedge Bandits`, `✓ 12 Hedge Bandits tallied · 80g`; both kept: `2 tallies waiting`; none left: `The tally is clear. The next is chalked in 5h 12m.`

**Tests**: order of the chips on a state with one quest, one notice and one recipe; the ground rows equal Kit's card; pin, unpin, pin another; a beast that falls loses its button and shows no time; order of five beasts in mixed states; tally offered, 7 of 12, done, paid, none left; tab and scroll kept across a redraw; a click on the board opens `Notices`; B1 build holds no word of the tally.

## 6. The town's reading cards (ticket T1; words: `voice.md` §5, names: `quests2.md` §4)
**What it is.** Somebody walks up to a thing, taps it, and reads what is on it. No list of what can be read, no count, no sound, no picture on the card, nothing over the street until one asks. Solo never loads the words, the card or its css: `main.ts` imports `ui/towncard.ts` behind `g.chunked`; `townpick.ts` asks through `TownReads`.

**What can be read** (`src/data/towncards.ts`: ids, titles, places in the plan, buttons, heads of the names pages; all decided there)
| Kind | Which | One reads it by |
|---|---|---|
| Things in the street | axle, stone, well, toll plate, green lamp, three gate signs, Quiet Street's sign, the garden's gatepost, the bell's frame | a click or tap on the thing |
| Houses that are no service | Lamp-House, Hall of Records, Osgood's, gatehouse (the notice); the tower (the fire-watch board) | the same, roof included. It reads **instead of** walking to the door; the line that said whose it is stands at the card's foot |
| On a service | pot slate, Forge door, Tannery fence, chalk; market sign, Alembic's jar, Vault's step | a small button under the title of that service's window: `Read the pot slate`. **The click on the building stays the service's** |
| The fingerpost | its carving | a button under its list, `Read what is carved up the post`: the list closes, the card opens |

**How one sees that it can be read**
- **Hover**: `The well · click to read`, on today's plate, at the thing's foot. Same order as the click: monster, service, post, resident, adventurer or player, **thing to read**, home. People first: they move on, the thing stays; the menu (right-click, long press) has both.
- **Beside it, for touch and for whoever does not hover**: standing still 0.6 s within 1.6 tiles, the same plate says `The well · tap to read`. One at most, gone with the first step, never with a window or a card open, never again for a card read since the page was opened. The mysteries (stone, toll plate, green lamp) say nothing by themselves: whoever tries them finds.
- No icon, no glow, no mark on the map.

**One card for all** (`TownCard`, `#towncard.panel.frame`): the frame, place, width and variables of the resident's card (left column under the player's frame; the common sheet on phones), its title row and its `✕`. Then the words and nothing else, centred: what is cut or painted in Georgia at 15 px, what one only sees in dim italics. The foot has one button for each page not shown.
- **Pages**: front; back (`Turn it over` / `Turn it back`, or `Look closer` / `Step back`); names (`Read the names`). A press writes the page in place: the frame does not move, the focus goes to the first button of the foot, `aria-live` reads the words.
- **It opens at once, from any distance, without walking**, as the fingerpost: nothing is sent. The same thing clicked again: nothing changes.
- **Walking**: one may walk about with it open. It closes 4 tiles farther off than where it was opened, never within 9 tiles.
- **Never two at once**: it closes the resident's card, the profile and the station's window (the board and its slates with it); each of those, and the fingerpost's list, closes it. The bags close only where they would lie under it (`clearOf`).
- **Keyboard**: focus on the panel (not out of the chat box), Tab to the foot's buttons and `✕`, Enter or Space, Escape closes. The game's own keys go on working: it is no dialog that holds them. Buttons 44 px on touch.
- **390 px**: the sheet is as high as its words; the stone's 22 names in two columns; no line is cut, long ones wrap.

**The page of names.** The head, cut (`READ TO KIT BY`), up to 8 names, newest first, yours in gold; past 8, `And 4 before them.` No date, no rank, no "be the first".
- **Nobody yet**: no button, no page, not a word of it. The four places that hold only names (market sign, jar, step, bell's frame) cannot be read at all then: no hover, no button, no plate. The first claim makes them.
- An open card is written again once a second if its words changed (the pot, a new name).
- **Kept** in `town.thanks[quest] = { n, names }` (`townthanks.ts`; optional, no `SAVE_VERSION`). **Sent** as `TownWire.thanks`: whole on joining, whole again when somebody is added, else nothing; under 1,600 bytes at its fullest.

**No place in the plan** (nothing was moved): the **bench on the Long Wait** and the **toll-token** (nothing to hold in `q_gate_sticks`): `at: null`, words typed, nobody can open them. **No object of their own is drawn** for the fire-watch board (the tower stands for it), the wardens' notice (the gatehouse), Quiet Street's sign (its lamp-post) and the gatepost (the gap in the garden's fence): the card works, the picture is the technical artist's to add; then only `at` changes.

**Tickets** (after this skeleton; T1a and T1b share no file but the test, where each keeps to its own `describe`s)
| # | For | Files | Work |
|---|---|---|---|
| T1w | data-clerk, first | `src/data/towncards.ts` | `sides` of the 18 texts still empty, as the comment over each row says |
| T1a | builder | `src/game/townthanks.ts`; "who is thanked", "the wire" | four bodies; their callers in `save.ts` and `townview.ts` stand |
| T1b | builder, after T1w | `src/ui/towncard.ts`; the other `describe`s | the TODO bodies; their callers stand; `.css` is done |

**Shots, for the review**: the well, the stone (both sides), the pot slate from the Hearth's window, a names page of 8 and of 1, at 1280 x 720 and 390 x 844; `?2d` once.
