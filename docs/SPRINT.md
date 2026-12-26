# Sprint board

Tonight's plan, shared by the hourly sessions (`docs/SESSION_PROTOCOL.md` "A night is one sprint"). The first session of a
night replaces everything below the acknowledgements. Older boards: git history.

ACK P5-e01077f | reviewed by the local and the cloud lead | accepted: town art v1 kept whole, FPS round two rebased on it | open: save stalls and the DIFFERENT restart at high --folk (server QA), 1440p, physical phones, a listening pass, two devices through an interrupted restore

## Tonight (Dec 25 -> 26)
No player report open. Main green at v0.264.3. No new note from Codex (ID above still current).
| Goal | Role | State |
|---|---|---|
| The wild, release 2, slice 1: the posted hunt | gameplay-programmer | done (23:34), with the row below in the release after v0.264.4 |
| Quests on the realm name and mark their place; the reeds are safe to answer | gameplay-programmer | done (23:34) |
| Polish: what the critics left in the menus, the keyboard alone | ui-ux-designer | done, v0.264.4 |
| QA: the season's turn, owed marks, picking through a house, a hunt since v0.259.0 | qa-tester | done, v0.264.4 |
| Performance or adventurers: the processor cost of the item book in solo | engine-programmer | built (1:36), no gain proven: `feat/n26-bookcpu` 2d88e7ca waits for a quiet machine |
| Adventurers: solo wishes only for goods solo has (new hashes) | gameplay-programmer | done (1:36), in the release after v0.265.1 |
| The Cairnback by 3D night | technical-artist | done (1:36), v0.265.1 |
| The posted hunt on a trial home server in a page; its fight with a player who can be hurt | qa-tester | done (1:36), v0.265.1; "Collect" not yet pressed in a page |
| The wild, release 2, second slice: the Filchbrock's find and second hole | gameplay-programmer | done (1:36), in the release after v0.265.1 |
| QA: v0.264.4 to v0.266.0, "Collect" pressed in a page | qa-tester | done (2:34), v0.266.1 |
| Polish: whole rows above "More", the book's empty strip, the keyboard on every recipe | ui-ux-designer | done (2:34), v0.266.1 |
| The wild, release 2: the Three-Door Sett and the Miscounted Row | world-builder | done (2:34), in the release after v0.266.1 |
| QA: v0.267.0, two pages at the new places; a woken beast that never went home | qa-tester | done (3:34), v0.267.1 |
| Adventurers: realm wishes only for goods the realm has | gameplay-programmer | done (3:34), v0.267.1 |
| Polish: two pale beasts by 3D night, key tips that leave in a fight | technical-artist, ui-ux-designer | done (3:34), v0.267.1 |
| First lands, second night: the Toll-Keeper's Hut and its quest | world-builder | done (3:34), in the release after v0.267.1 |
| QA: v0.268.0; a warning short of the hut, two lost marks | qa-tester | done (4:34), v0.268.1 |
| Polish: the places' cards | ui-ux-designer | done (4:34), v0.268.1 |
| The wild, release 2: the Slagyoke | gameplay-programmer, technical-artist | done (4:34), in the release after v0.268.1 |
| First lands: the Lost-and-Found Thorn and its quest; the goal box's countdown | gameplay-programmer, narrative-designer, technical-artist | done (5:34), in the release after v0.269.0 |
| QA: v0.269.0, the hut on a live page | qa-tester | done (5:34), in the release after v0.269.0 |
| Beasts that stick behind one tile | engine-programmer | built (5:34), set aside: `feat/n30-stuck` b09a8661, a walk of solo got deadly (roadmap) |
| QA: v0.270.0; a tree that climbed until it shut, tapers offered with the quest set aside | qa-tester | done (6:34), in the release after v0.270.0 |
| Polish: the book's gap beside the box at 1280, realm hints that name the right land, the Thorn's pictures capped | lead | done (6:34), in the release after v0.270.0 |
| Playtest of the night by three critics; their must-haves, the Thorn that only climbed, the realm's words | lead, critics | done (7:34), in the release after v0.270.1 |
| QA: the same release | qa-tester | done (7:34) |

Lessons: a change to how every beast walks is judged by who dies on the roads, not by the adventurers' deaths alone. The affected tests of `prepare` do not show it: run the walks (`quietrun`, `firstwalks`, `firsthalfhour`) by name. what a card shows by a day's roll must be asked on a real page of a server too: the page's player and the server's have different refs. a quest is not done until its steps were pressed in a page once. A new row on a realm's board moves the two host pins (`server-s36-pins`, `server-s36b-pins`): run them early. Five agents on four cores: long tests time out and timings say nothing; keep speed work for a session with little beside it.

## Next
The night is over. Shipped: v0.264.4 to the release after v0.270.1 (the wild's release 2, two first lands with their quests, polish). Slipped: the processor cost of the item book (`feat/n26-bookcpu`, wants a quiet machine) and the beasts that stick (`feat/n30-stuck`,
wants a decision: roadmap). Main findings of the critics: the night's additions were mostly for the player, with adventurers as spectators; nothing is hunted between 29 and 39. For the next night: that hunt first, then performance (none released tonight), the owner's impression of the menus,
what is left of the first lands. Check a roadmap line against the code before ticketing it. A new good or a new table of goods: run `itembook` and `itemrules` before the pull request; a new beast behaviour: `chatlately` and `townwire` (v0.269.0 failed there).
