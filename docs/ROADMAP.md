# Roadmap (spoilers!)

Pick from the top. Keep slices small. Check items off and add new ideas at the bottom of the right section.

## Next up (high value)
- [x] Items 2, wave 1 (v0.248.0). - [ ] Wave 2 (feat/j-items2, #452): built; the save must first lose weight (862k of 850k): the diet's plan is in items2.md.
- [ ] Items 2, waves 3-4 (feat/j-items3, with feat/j-itemquests and feat/j-itemdesc3 in): after wave 2, same gate.
- [ ] Look 3 (docs/design/look3.md): S1, N1, S2, P1 shipped with their judgement. Left: G1+G2, ground borders and crags (crag.ts, groundblend.ts wired to nothing yet); dusk in the wild is brown on brown.
- [x] (v0.252.0) No Trout Run node in the solo world: its finds could only be bought there.
- [ ] Eight realm rows of the item book's wave 1 are never made.
- [x] (v0.251.0) A drop's name over a living boss: the click strikes the boss.
- [ ] Items 2, wave 2 (#452): the stored save's diet it waited for has shipped (v0.251.0). The exported form is still over its 850k line with the wave in: decide that line (items2.md "The save's diet") before merging. Hold waves 3-4 until a panel has seen wave 2 played.
- [ ] (critics 2026-12-24; technical-artist) Named gear needs a picture of its own: an optional `look` per pattern (`src/data/book/w1gear.ts`), with the icon kit's marks and accents; worn models stay.
- [ ] (critics 2026-12-24; ui-ux-designer) Drawn icons for the side menu and the attunements: the last system emoji always on screen (`ui.ts`, `panels/character.ts`).
- [ ] (critics 2026-12-24; ui-ux-designer) A tip hides the goal card for up to 9 s: keep the goal's title line above it. Add the Marchbook and a filled pouch to the standard shots.
- [ ] (QA 2026-12-24; engine-programmer) `save.ts` never checks `inv` entries: an unknown good loads, then selling it throws. Mend without losing goods a newer build knows.
- [ ] (spec: docs/design/hands2.md, measured, not greenlit: read its Producer's note first; it covers the next two lines too) (critics 2026-12-23, must-have; game-designer then gameplay-programmer) Scarcity draws hands in solo too: 39-49 of 152 goods sit above 2.7x base and as many under 0.45x after 3 days; the big realm's rule (work goes where goods are dear, `sim.ts` `gatherSkill` and the hunt's pick) only runs with `folk`. Several seeds, economy gate; moves the simhash.
- [ ] (critics 2026-12-23; game-designer) Purses inflate: 13.7M gold in against 6.5M out over 72 h (seed 7), the median purse 1.1k at 6 h, 18.4k at 72 h. Try a steeper upkeep above about 10k.
- [ ] (critics 2026-12-23; game-designer) The works run out: all four stood finished after 3 days on two seeds. A small seasonal repair that keeps their effect, so there is always something to build.
- [ ] Monster lore (docs/design/monster-lore.md): release A (the hunter's notes) shipped in v0.226.0; release B (drop tables, favoured gear, carried uniques, hearsay) after A is live, through its gate (§4.5).
- [ ] **Owner request (2026-12-19): quests and a questbook after the intro goals** (spec: docs/design/quests.md;
  panel REWORK x4, must-haves answered in its "Critics" section; Producer to decide). Some quests complicated with
  clear clues (riddles), some complicated and multi-step across systems (chains), plus rotating notices. Phase 1 =
  chapter 1 (C4, R1, R2, C1); phase 2 after it ships and a critics playtest.
  - [x] Q1a engine core (gameplay-programmer) — v0.189.0: runner (`game/quests.ts`), act bus `Game.act` (kill, camp,
    gather incl. snares, craft/cook/brew, harvest, use: place, station, road camp fire), state checks, SAVE_VERSION 2 +
    v1 fixture, C4 data (draft text); gates hold: no book before goal `gear`, fixture loads, `simhash --core` equal.
  - [x] Q1b more acts and roles (gameplay-programmer) — v0.192.0: every act kind hooked (contract, buy/sell with venue,
    give, party, caravan, lay, delve, enchant, carve, boss, search, eat, quaff, plant); `Cond.extra`; roles (RoleDef:
    hashed pick, reserved Need, reassign on death/leaving/10 min away, stand-in at their station with a "Hand over"
    card button); C4, R1, R2, C1 (to the Sunk Chest) headless. Open: mark the reserved Need on the board; when 'zone'
    marks get a marker, C1's role step should point at the Contract Board while an adventurer holds it.
  - [x] Q2 questbook UI (ui-ux-designer) — v0.191.0: `ui/questbook.ts` (J / menu entry, tabs Active/Available/Done/
    Journal, cards with found line, zones, clue, hints, glosses, steps ahead as icons, countdowns, Claim), welcome
    page, "!" badge, riddle card, toasts on every quest event, "Quest:" HUD line + one marker (`markerSpec`), moon on
    the dial's hover, phone bottom sheet with folded cards. Quest ops in S2.3's OPS table. 'zone' marks got a marker in v0.195.0.
  - [x] Q3 chapter 1 text (narrative-designer) — v0.190.1: C4, R1, R2, C1 final text (found line, zones, glosses, clues,
    nudges, miss lines, journal); fairness lint tests/questtext.test.ts; steps waiting on Q1b/Q4 hooks carry `hook` flags.
  - [x] Q4 the Sunk Chest (world-builder) — v0.192.1: `HIDDEN` things (data/places.ts), not places: the chest lies at the
    Stilt Lantern's foot (solo world gen step 29, no stream, no tile changed; Realm 2.0 content step 21 by the lantern's
    piece, site kind 'hidden'); seen only on C1's last step (dark mud by day with the miss line, the chest at Night),
    click, hover, voxel sprite. C1 plays to the claim headless. Open: a richer 3D model (tilted lid, water) for the
    technical artist; reuse `HIDDEN` for Q9's loose flagstone if the Stair floor gets a host.
  - [x] Q5 rewards and C1 (gameplay-programmer) — v0.193.0: reward chests rolled as an upgrade (`game/questrewards.ts`:
    weakest slot, worn weapon family and armour kind, top of the band +6 max, rare/epic floor and never below the worn
    rarity, one reroll on a same-base same-affix roll; small chests for C4 and R1), chase uniques (C1 Bramblecoat 3%,
    R2 The Grieving Lantern 3%) with the shared pity (+5% a miss, 30% cap, reset on a unique; "the realm stirs" in the
    Journal), own rng stream per claim; keepsakes (`KEEPSAKES`, C1's Palisade Nail) on the trophy wall with a 4th
    stage (Keepsake Gallery, 10 hooks) and swapping (op `swapWall`); worn quest titles under the name (one title at a
    time with the patrons'); ledger `goldIn.quest` + `gearIn.quest`. Open: chase items for R3 (Mournspike for blades,
    Whisperwillow for bows, a new staff unique) and R5 (a new quest-only ring, the Sleeper's brother's) in Q9; a
    chat-director cause for claims and keepsakes (Q7).
  - [x] Q6 QA chapter 1 (qa-tester) — v0.193.1: every quest end to end, abandon/resume (C1 with a role), offline crop step, save size, views, phone, the realm server path (`tests/questch1.test.ts`); fixed a realm leave/join race.
  - [x] Q7 (phase 2) bounties and adventurer competition (gameplay-programmer) — v0.199.0: notices with an affixed target per band, a bounded adventurer pull, offline claims on their own dice, the Notices tab.
  - [x] Q7 follow-up: a returning player usually finds the current notice already claimed offline (gameplay-programmer) — v0.200.0: the catch-up never claims the slot the return lands in, and live hunters wait `BOUNTY_HOLD` (10 min of play) before they are pulled to it.
  - [x] (v0.223.0: the tab is "Timed", bounties, contracts and Needs each keep their own word) Q7 follow-up: the tab name "Notices" sits close to Q8's notices and the contract board's notices; consider one naming pass (ui-ux-designer + narrative-designer).
  - [ ] Q7 follow-up: vendor gold leaned 3-9% lower on three seeds with bounties (within the drift of a control run); watch it in the next balance pass.
  - [ ] Q7 follow-up: the catch-up skips a held slot even after the hold expired, so a second absence ending in the same slot never claims it offline; fixing it moves the simhash.
  - [x] S3 follow-up: bounty claims are credited through the kill hook once (gameplay-programmer) — v0.200.0: with two or more players on the target each paid player (`killPayees`) gets the bounty (killer) or the sharer cut; `bounty` is out of the wire's monster extra.
  - [ ] The reference simhash pins are now full 561797cbb7b5af0e8b9f7d631e33394bb04bf466 and `--core` a064b48f29fdcfb3ad62b447bc655f8160aa9b1b (the Q7 hold moved them on purpose; v0.199.0 main printed c2f3ef01cf16bf53d6544835cf368a3b59f0dc6b / 06770a2e22d093051b9fa6d1e389ca756e89f31f, not the older pins); the needs-gather hook (v0.204.0) keeps both: rechecked, no adventurer holds a gatherable inputs Need in its 2 live minutes).
  - [x] Q8 (phase 2) the week's riddle and season rites (gameplay-programmer) — v0.195.0: `game/notices.ts` (riddle per
    realm week from the templates by hash, rites per season, `defOf`, `rc` per cycle, agent solves + coarse offline,
    camp-tale nudge after a solve, Chronicle story, `questRealm.first`). Open: rite keepsakes toward the flourish,
    questchat lines for notice claims (the riddle card's weekly re-show: done in Q10b). (`questRealm` is validated in `migrate` since v0.200.0.)
  - [x] Q11 quests phase 3, chapter 3 (spec: docs/design/quests3.md): slices A, B and C done.
  - [x] Quests Q11a (chapter 3, slice A): "Smoke First" and "The Half-Cut Notch"; adventurers speak of the player's quests (taken, claimed), notices included; a riddle's wrong place answers; the lit lantern names its oil. The shrine's bell (`questBell`) included. — v0.208.0
  - [x] v0.209.0 — Quests Q11b (slice B): "The Long Round" and "The Looping Hand", owed uniques (docs/design/quests3.md §5).
  - [ ] Quest chat, second step: `QUEST_CLAIM_EXTRA` (a title, keepsake or unique just paid) in place of some claim lines; a small guard against repeats; the `step` and `ready` lines if the channel has room.
  - [ ] Quests: let `q_drowned_asks` and `q_threefold` answer a wrong place too (`guess`), once their `miss.place` lines are rewritten to be read anywhere.
  - [ ] Server S3: when a raid pays each defender through `withActor`, check that the `raid` act goes with it.
  - [ ] Server: play "Smoke First" and "The Half-Cut Notch" by real clicks once the realm has their places.
  - [x] v0.210.0 — Quests Q11c (chapter 3, slice C): "The Door Below the Door" and "A Table Laid for Strangers"; the croft's harvest, hive, eggs and gate stall count for quests, also while away; hints on errands; a unique listed for sale is not owed.
  - [x] (v0.228.0) The Long Round: a fifth road and a fifth hand (rows with `since`, drawn from a realm's week 3).
  - [x] (v0.214.0) Questbook: the claim toast of the week's riddle reads the new week's reward when an old one is claimed late (the chat line is right).
  - [ ] Server: post the Long Round once the chunked realm has Scorchwell and its caravans.
  - [ ] Questbook: should Available leave the notices to their own tab (quests3.md H9)? Ask after players have used the new tab.
  - [ ] Q11b follow-up (game-designer rules): the round's card gives no price hint for a sigil it asks for; a bid near worth never fills (QA: 1.2x never, 1.5x 22 of 50 weeks, 1.8x always).
  - [ ] Q11b follow-up: the ruins hover "back in Nh" may put riddle solvers off clicking.
  - [x] Q11b follow-up: a unique the player has listed for sale still shows as owed on reward cards (Q11c).
  - [x] Server S3.5b: give `croftOwner` (src/game/homestead.ts) the player whose croft it is; quests need no other change (docs/design/quests3c-build.md §3).
  - [ ] Quests (game-designer): should the Long Round's card hint at what its sigil costs at the Trading Post?
  - [ ] Quests: watch how many players open the second hint of The Door Below the Door before its last step; if most do, start an errand's clock at the step the hints are for.
  - [ ] Quests: the Journal's "Owed to you" could say from which level a chest can pay (QA Q11c).
  - [ ] Q9 (phase 2) chapter 2 (narrative-designer, then world-builder): R3, R4, R5, C5, C2, C3, rites, riddle
    templates, ~60 chat lines, the Stair flagstone prop.
    - [x] Q9 part 1 text and data (narrative-designer) — v0.194.0: the six quests in `data/quests.ts`, the 4 rites and the
      week's riddle templates (`data/questrites.ts`), 65 chat lines (`data/questchat.ts`), two quest-only uniques
      (Cobaltbough staff, Fenn's Tally ring), 4 keepsakes, R3's chase by weapon family. Steps flagged for part 2:
      R4 step 2 `q9ring` (a hook for standing in an old stone ring after dark) and R5 step 2 `q9prop` (the loose
      flagstone on Stair depth 12, hidden id `dg_flagstone`; the pages' tally text is `SLEEPER_TALLY` in data/places.ts).
    - [x] Q9 part 2 (world-builder) — v0.194.0: R4's ring hook (`use ring` within any stone ring at Night, a talisman
      worn; a full moon gives the Moonlit Vigil twice as long), R5's loose flagstone (`dg_flagstone`, DELVE_HIDDEN, on
      every Hollow Stair floor 12, no rng) and the Sleeper's tally on his pages while R5 runs. No step is flagged now.
  - [x] Q10 (phase 2) QA (qa-tester) — v0.199.1: `tests/qa_q10.test.ts` (9 scenarios on Q7, Q8, chapter 2); fixed damaged-save crashes in `ensureBounties`/`claimOf` and a lost-solve bug for an array `questRealm.first`.
  - [x] Q10 follow-up: `bounties` and `questRealm` are only repaired lazily on read; validate both in `migrate` like the other optional realm saves. — v0.200.1
  - [x] Q10 follow-up: the S3.1b QA pins (attune2 "tiers 4 and 5", qa6 "level thresholds") were not done: `Game.r` is seeded from `Date.now` (game.ts:490) and `newGame` stamps `created`/`savedAt`; pin with a mocked `Date.now` in their helpers. — v0.200.1
  - [x] Q10b fix the phase 2 defects found by the Q10 QA pass (D1-D7; D5 was already fixed on main) — v0.207.1: enchant acts name the dearest mote, finished works still take the player's blocks, the first solver is noted on answering, seen notices carry their cycle, the realm server takes notices; QA gate PASS.
  - [x] Q10b follow-up: the realm server's map has no Tilled Field or Contract Board, so C4, and with it every notice, is never offered to new server characters. — v0.211.0: the capital has both.
  - [ ] Q10b follow-up: chunked realm: authored quests are offered only near awake places, and C1 has no factor to finish with there.
  - [ ] Q10b follow-up: chunked realm: riddle seekers need road trips (R2).
  - [x] Q10b follow-up (S3.5): `works.mine` is realm-wide; make it per player. — v0.209.1: done in S3.5a (on the live server it shows once S3.6 splits the player document).
  - [ ] Q10b follow-up, QA not covered: two live clients (the server takes one player at a time), a real phone.
- [x] v0.159.1 — HOTFIX (owner lost progress, 2026-12-16): saves had stopped. A realm ~2 days old makes a ~2.6 M-char
  save; the save + its backup, stored raw (2 bytes a char in Chrome once any emoji or dash is in the state), passed
  the browser's ~10 MiB local-storage cap, `setItem` threw, `saveGame` only logged it: every later save failed
  silently, so a reload went back to the frozen save. Fix: packed saves (half the room), the backup gives way when
  space is short, a failed save warns the player (toast) and lands in the play data. tests/savespace.test.ts.
- [x] v0.160.1 — Save diet (engine-programmer): price history keeps what is read (2 h, at least 80 trades), economy
  snapshots thin with age (100 kept, about a week of charts, flows folded forward), beliefs and snapshot prices saved
  as number lists. A 6-day realm 3.09 -> 1.37 M chars (packed 1.54 -> 0.68 M); a 30-day realm flat at 0.65 M packed.
  Behaviour identical (`simhash --core` equals main). New: `scripts/savesize.ts`, `simhash --core/--away/--live`.
- [x] v0.161.0 — **Owner request (2026-12-18): "what changed while you were away"** (ui-ux-designer): after an update a
  returning player reads a short panel of teaser lines (`src/data/news.ts`, 0-2 per release, tone rules at its top;
  at most 6 shown, "+N earlier changes"), once the welcome back is read, never for a new character; the seen version
  is its own local-storage key (save's `lastVersion` as the fallback); Esc or the button records it; Settings has
  "What's new". Releases keep it fed (docs/SESSION_PROTOCOL.md step 5.2). tests/news.test.ts.
- [ ] (v0.165.0: N3 shipped; v0.169.0: N4 gold split, own loot rolls, recap; next: saved party (save bump), a recap card, leader loot rules; also the frame's "walking back" mark, more Stair room for big parties, pause the walk-back timer below, a coarse offline party model) **Owner request (2026-12-18): parties that really work** (gameplay-programmer + qa-tester; ui-ux-designer for
  the party frame): audit the player's party with adventurers end to end (invite and join, following, fighting
  together, roles, loot and xp sharing, party chat, leaving, offline catch-up) with headless scenarios; fix what is
  broken or hollow first. The design for the big realm is in population2.md (its "now" tickets go here).
- [ ] (v0.163.0: N6 chat director shipped; v0.178.0: threads about the player, elite and charter lines budgeted; v0.182.0: big sales, rare crafts and partymates' deeds as causes; v0.201.0: buyer-side lines, `chat.dropped` in the diag; next: an onlooker answering a bargain, a party probe in chatrate, "a {rarity}" -> an/a in older banks, guild and feud says through the director; route other systems' lines through it, event-checked bond threads, a reply bank by relation, threads to the player) **Owner request (2026-12-18): much more adventurer chat** (narrative-designer + gameplay-programmer): bigger
  and more varied template banks per sim event kind and personality, replies and short conversations between
  adventurers and toward the player, per-area rate caps; every line still from a real sim event. Measure lines per
  minute around the player before and after.
- [ ] **Owner request (2026-12-18): linked loops** (game-designer): a loops map of the current game (which system
  feeds which) and the 3-5 missing links worth building; each new feature names the loops it feeds and draws on.
  (spec: docs/design/loops.md)
  - [x] (v0.176.0) ML1 Aftermath orders (gameplay-programmer + narrative-designer): world boss falls, camp clears and plunders post
    crafted-goods orders at the nearest settlement's Contract Board for a few hours (src/data/aftermath.ts,
    src/game/aftermath.ts, a hook in game/contracts.ts). Next: an aftermath board at the stockade, a narrative pass
    on the lines, a toast when an order matches the player's bags, a ledger sub-line for aftermath gold.
  - [x] (v0.170.0) ML2 Mending kits (gameplay-programmer): forge/tannery/yard kits restore durability in the wilds, adventurers buy
    them on the post; gold repair stays (data/items.ts, data/recipes.ts, game/repair.ts, sim repairGear, one UI line).
  - [x] (v0.225.0) ML4 Working works (gameplay-programmer + world-builder): works take fittings (planks/bars) and get gathering
    effects (regrowth, snare fill) in their zone; a mill-race and a warren fence (data/works.ts, game/works.ts, hooks).
  - [ ] ML4 follow-ups: (v0.228.1: measured again, slate does reach the fence: 8 of 8 seeds in 3 days away; no mason is Stonewright 15 on the first day, and 30 live minutes on one seed laid none, cause unknown); seed 4242 starts no hauler trip in 10 minutes (cause unknown). (v0.228.0: the fence's wire and the mill-race's looks.)
  - [ ] Economy (game-designer): miretan leather hardly trades (3-20 lots in 30 days on v0.223.0, sometimes none): the hands that cure it use it themselves.
  - [x] (v0.175.0) ML5 Benefactors (gameplay-programmer): gold-rich non-masons and guild banks buy blocks off the book and lay them
    on the lowest open course, capped per day (game/works.ts, data/works.ts chat). Next: benefactor marks on the
    plaque, a Chronicle line when gifts finish a course, slate-block supply so tier-2 works draw gifts.
  - [x] Town slice A: the starting town rebuilt from a drawn plan (docs/design/town/) — v0.215.0: ground, walls, gates, services, homes, the building kit, streets for adventurers, the fingerpost.
  - [x] Town slice B1: the first residents (docs/design/town/people.md; voice.md) (v0.216.0).
  - [ ] Residents, follow-ups: patrons do not take notices by hand (needs an op); the wardens' red crests look like toy soldiers (plain steel); too many objects with feelings in the lines; Sabeth in the Trading Post goal; `worn again` marks untested; no line when `MARK_LINES` lacks one; a Waystone course finished that day is forgotten after a restart.
  - [x] Town sound and first frames (v0.217.0). Next: realm generation blocks 1.0-1.3 s behind the loading bar; on a phone the town sound was not run.
  - [x] Town slice B2: supper at dusk, tally, parcels, Pell (people.md Part II) (v0.218.0). Left: the supper's drawing costs 0.1-0.3 ms (cache it), quests in 2D and by touch not played by hand.
  - [x] Town quests 2: eight quests given by the residents, four riddles and four chains (docs/design/town/quests2.md) (v0.219.0).
  - [ ] **ON HOLD (owner, 2026-12-22): do not start before the owner has tried the starting town.** Town slice D: the other towns, one at a time (towns.md, decisions.md D1-D7); the first ticket is a crowd per hub.
  - [x] Town: adventurers at the meeting spots have something to do (P8, `render/pastimes.ts`).
  - [ ] Talk and rest, follow-ups: lines for buying and selling are the ones most repeated now; at Dusk the smith's hammer can cover a supper guest's face in 2D; seats at night by the linen and sawyers' benches not looked at.
  - [ ] Falls, follow-up: an adventurer struck down from above 45% health does not fall on the realm, other players never do (the page cannot tell a death from a leaving: the wire could say it). The ember skulk is dark on the ash at night, the stalker pale on snow by day: a lit edge.
  - [ ] Realm, low priority: on seed 2 the river covers the croft gate (13,42 from the hub), so no path home. Every realm runs on seed 1122, where it is fine; `tests/townwalk.test.ts` keeps it as `it.fails`.
  - [x] ML3 slice 2 (v0.214.0): adventurers find, raise, brew and trade the Undercroft goods (docs/design/ml3-cuttings2.md; what is not in it: its last section).
  - [ ] ML3 slice 2 follow-ups (QA): (v0.223.0: both kept for the Stair by those who go deep; every cutting raised; brewers wait out a glut); watch the rimebell price (3.4x worth on two seeds, 2.6x before); open the demand on the shared realm with its Stair.
  - [x] ML3 Undercroft cuttings (gameplay-programmer + technical-artist): deep Hollow Stair floors drop cuttings that
    grow in a shaded croft bed and feed two new recipes (data/crops, items, recipes, homestead; dungeon, farming). —
    v0.205.0, player-side slice (simhash unchanged). Follow-ups: adventurers who delve find and sell spare cuttings on the
    post (move UNDERCROFT_MATS / UNDERCROFT_RECIPES into MATERIALS / RECIPES, simhash moves on purpose); the
    two crop sprites; a goal or chat line on the
    first cutting; the Lantern Stew / tonic in delvers' kit.
- [ ] (v0.221.1: worn gear as rows; v0.225.0: beliefs, vend and spec as rows, 3.8 kB raw an adventurer; v0.228.1: the price series as rows; v0.230.0: adventurers' orders as rows; next: deeds 8.8% of the packed save, xp 5.5%, bags 4.3%) Save diet 2 (engine-programmer): a compact item format (affix pairs, zero fields left out, rounded durability)
  to bring an adventurer under 3 kB (now ~5.1 k, gear 2.2 k); round live trade times in the save; a committed
  fixture test with a real packed v0.159.1 save; time-aware middle labels on the thinned economy charts; live-ops:
  the play-data market digest now covers ~2 h of trades.
- [x] (v0.169.1) Scale 3 (phase 0, engine-programmer + qa-tester): budget tests (live update with 1000 adventurers, 24 h
  catch-up with 500, a 30-day save's packed size), and a test that `src/game` stays DOM-free (storage behind an
  adapter). `REALM_CAP` rises only when every budget passes.
- [x] (v0.184.0: names within 16 tiles, 24 per frame nearest first, plainer far bodies; next: skip queueing past the cap, a cap for monster labels and bars in crowded wilds, a cheaper far body model in 3D, keep the open profile's tag) Scale 4 (phase 0, technical-artist): crowd level of detail in 3D (distant adventurers simpler, no tag beyond a
  radius, capped label work per frame).
- [x] v0.160.10 — pinned (Producer): the file's clock is fixed at 2026-12-18 12:00 UTC. Still open for gameplay: why the
  factor's home listing is empty at some wall-clock hours (it failed at 20:20 and 23:50 UTC on Dec 18, passed at 22:00);
  check that this is intended behaviour, not a hole in the caravan's return.
- [x] v0.162.1 — (the listing sells out to sim buyers within the 3 s at some hours: intended; the test accepts a grown purse) ~~qa-tester: flaky test 2~~ (seen 2026-12-18 by an engine-programmer, every run of one session; passed at 15:23
  the same day on main): tests/caravans4.test.ts "caravan turn restocks the factor" got 0 orders listed. The game
  reads the wall clock: pin the test's clock (time of day, day of week, season) so it cannot depend on when it runs.
- [x] v0.162.1 — (stub narrowed to the roll after the harvest's sfx; the CI cause was never reproduced; the `sim.r` stub near line 236 may need the same) **qa-tester: flaky test** (blocked the v0.159.1 hotfix deploy once, 2026-12-16 19:06 UTC; passed on re-run and
  locally): tests/attune2.test.ts "Steady Swing speeds up real harvests and Light Touch spares charges" got
  `expected 2 to be 1` on CI. Its stub `g.r.chance = (p) => p === 0.25` also says yes to any other 25 % roll in the
  harvest (gather yield + lore `yieldPct`, set powers, the season's rolls...): find which one reaches 0.25 on CI (order
  or worker dependent state?) and pin the test so it only answers Light Touch's roll.
- [ ] **Home server S1** (owner said go, 2026-12-16; docs/SERVER.md "Stages"; after the FIRST item and Scale 3):
  `server/` (Node, `vite build --ssr`, `ws` only) serving the client build, `/api`, `/ws`; invite keys; data folder
  (atomic gzip writes, versions, nightly backups); player reports and play data to the server, forwarded as encoded
  GitHub issues; `/status`; pull-based updater with rollback; `server/setup` (Windows and Linux). Tests with an
  in-process server (bad key, rate limit, atomic writes, update rollback). Spec first: docs/design/server-s1.md.
  - [x] v0.160.3 — S1.0 (engine-programmer): the spec (docs/design/server-s1.md, tickets S1.1-S1.8) and the skeleton:
    `server/` on Node built-ins (config file + env, `dist/` served same-origin with a traversal guard, `/status`,
    `/api/health`, clean stop), its own build (`npm run server`, `dist-server/`, `tsconfig.server.json`), and a test
    that `src/game` stays DOM-free.
  - [x] v0.160.4 — S1.1 (engine-programmer): storage (`server/storage.ts`): atomic gzip JSON documents with N versions,
    fallback to the newest good version, Windows rename retries, `server.json` format guard, one server per data
    folder (`server.lock`); CI runs `npm run typecheck` and `npm run server:build`; the DOM-free guard knows bare
    browser globals.
  - [x] v0.160.4 — S1.2 (engine-programmer): identity and limits: admin key, players index (key hashes only), invite
    links with the key in `#k=`, `X-HM-Key` + `GET /api/me`, revoke/rekey, token buckets (429 + `Retry-After`), body
    caps (413/415), admin API on a local pipe/socket only (refused through a proxy), `npm run server:admin`.
  - [x] v0.160.5 — S1.5 (engine-programmer): backups (`server/backup.ts`: manifest with sha256 per file, retention,
    mirror, nightly in service mode, `backupNow(ctx, 'update')` for S1.7, `npm run server:backup`) and the machine
    move (`server/move.ts`: `npm run server:move -- export <file.hmx|folder>` from a stopped server, secrets included;
    `import <src> [--dry-run] [--force]` checks every byte first; a backup folder imports too, as the restore).
  - [x] v0.160.5 — S1.6 (engine-programmer): ops basics: full `/status` (state, mode, heap, saves, backups, disk, errors,
    tick placeholder), `logs/server.log` rotated by size and count, test mode (lower priority, no background job,
    512 MB heap flag in the npm scripts) and service mode (nightly backup), disk budget warning.
  - [x] v0.160.6 — S1.3 (engine-programmer): client server mode: the server tags `index.html`, the client (`src/net/`)
    moves the `#k=` key to storage and saves to `GET/PUT /api/save` too (revs, 409 between devices, 4 MB cap, one
    write per 10 s), falling back to the device's copy; the Pages build is unchanged (no tag, no request).
  - [x] v0.160.6 — S1.4 (engine-programmer): reports through the server: `POST /api/report` into an outbox, a GitHub
    forwarder (generic titles, `HMR1:` bodies, labels `player-report`/`server-report`, retries with backoff, 5 issues
    a day, duplicates dropped, long blocks continued in comments), server errors filed the same way without machine
    paths; the report form sends to the server in server mode; `scripts/report.ts` reads both kinds.
  - [x] v0.160.7 — S1.7 (engine-programmer): the supervisor (`server/run.ts`): the server as an IPC child, clean stop,
    crash restarts with backoff (5 in 10 min: down), and the pull-based updater (`server/updater.ts`): bare clone,
    `main` only, the deploy workflow's success on a push to `main` for the exact SHA, build into `releases/<sha>`,
    stop + pre-update backup + switch + health check, rollback and bad SHAs, 3 releases kept, data format guard
    (restore after a rollback). Fake CI only in test mode on a local origin. End to end on this PC with a local origin.
  - [x] v0.160.7 — S1.8 (engine-programmer): `npm run server:setup` (Node 24+/Git checks, folders, config with relative
    folders, admin key never printed, the supervisor copied, Windows task / systemd user unit / launchd agent, nothing
    at boot without `--service`, next steps), `server/README.md` checklists (test PC, final machine, the move).
  - [x] v0.160.7 — S1.x guard (engine-programmer, small): a test on the `dist-server/` layout (entries at its root, shared chunks
    named `[name]-[hash].js`, not under `assets/`): a Vite change there made the server look for the client in the
    wrong folder once (caught by hand in S1.2).
  - [ ] S1.x follow-ups (engine-programmer): compress the save upload (`CompressionStream`) or skip unchanged copies;
    after a 409, keep the losing local copy as a one-time backup (or offer a choice) instead of dropping it at the next
    load; make up a missed nightly backup at start; `server:move verify <backup>`; streaming export for big realm saves;
    file the disk-budget warning and error lines as server reports; at the launch wipe, clear server-mode local copies
    so an old device does not upload itself again; supervisor: notice a newer supervisor in the current release and
    say so (it is refreshed by setup today), file a crash loop as a server report at the next start, roll back
    automatically when a fresh release crash-loops within its first hour; a Windows check of the task XML with
    `schtasks` on the final machine.
  - [ ] Producer with the owner (process only, at test time): the GitHub token file and the `server-report` label, one
    real report filed from the test PC.
- [x] v0.160.10 — Realm 2.0 pre-production: `docs/design/map2.md` (world-builder; panel REWORK, decisions folded in by the rework) and `docs/design/population2.md` (game-designer; panel GREENLIGHT with must-haves). Panel in
  docs/CRITICS.md.
- [x] docs 2026-12-19 — **map2 rework** (world-builder, before R1.1): the panel's points folded into map2 §1-§11 (launch scope ~6 open
  regions, renames, frontier, monster quota, hub-bound prices, travel rules, first hour, residents, map changes).
- [ ] **NOW tickets N1-N7** (population2.md §13 plus its panel must-haves; these come before other content picks):
  N1 Party 2.0 core (gameplay) [x] v0.162.0 · N2 invite and party frame, phone-first (ui-ux) [x] v0.162.0 (minimal) · N3 shared goals and formation ·
  N4 rewards, saved party, partymate memory · N5 chat bank 1 (narrative, ~300 lines) [x] v0.162.0 · N6 chat director (threads from
  real causes, caps, chat tabs and density setting) · N7 Needs v1 on the contracts board [x] v0.166.0.
  - [x] v0.166.0 — N7 (gameplay): `game/needs.ts`, adventurers' needs as the Contract Board's third source of notices
    (`ContractsState.needs`, optional). Kinds built: gear (commission for an outgrown piece), supplies (food or
    draughts the vendor and the book cannot cover), inputs (a crafter's missing input, from `craftInputWants`),
    (stone dropped: crags are cut with Stonewright itself, so masons never lack it). Paid poster -> filler (a transfer, ledger-neutral), +10% every 20 min to 2x, a
    shortage line (chat + board), every need names its hub (v1: the town board), filled by adventurers (goods in
    the bag, or a crafter forging the commission) and the player (thanks whisper with a real detail, +5 opinion).
    Left for later: escort (allies.ts escorts paid) and haul needs, outpost hubs, gatherers' task utility pulled by
    a need's pay, party invites and patron contracts that mirror unfilled needs.
  - [x] v0.204.0 — Needs follow-up (sim critic): a crafter with the skill but not the inputs goes to gather them
    (`game/needgather.ts`: their own open inputs Need, raw or one recipe down, adds `NEED_GATHER_PULL` 0.3 to the
    gather weight of `Sim.chooseTask` and sends doGather to the nearest node of that material; runtime only, catch-up
    untouched). Open: the offline catch-up could do the same coarsely; filling another poster's Need by gathering.
  - [x] v0.162.0 — N2 (minimal, ui-ux): `ui/partyapi.ts` adapter (the one place that names the core's calls and
    events), invite card (Accept/Decline 44 px, 30 s countdown bar, goal in plain words, never over a dialog or the
    goals), refusal and confirmation toasts, party frame (role, leader star, HP bar, row menu Make leader / Kick,
    Leave; one "Party 3/5" chip on phones), profile card "Invite to party" / "Ask to join", ◆ legend (help, Realm list).
    Left for later: role picker, sharing options, end summary toast, invite from the social list / chat name / world
    tap, a "Join a party" guided goal.
- [ ] Realm 2.0 R1, Map 2.0 (R1.0 done v0.164.0: `RealmConfig`, `WorldLike`, audit in docs/design/r1-audit.md; R1.5+ next; gate at R1.5, see map2's panel): macro layout + lazy deterministic chunks,
  hierarchical pathfinding, chunk loading in the client (3D and 2D), the world map for a big world. Solo unchanged.
  R1.1 is rebuilt geography first (owner direction 2026-12-19: a real world; the land-first plan of realm2/r11-base
  read as a designed grid), in three passes:
  - [x] R1.1a geography (v0.172.1): `game/realm/geo.ts` `realm2Geo(seed)`, no lands in it: a warped-noise continent
    (gulfs, a bay, capes, islets, clear of the frame), branching ranges, a great valley, climate (west wind, rain
    shadow, latitude and lapse rate, a deep-heat field), rivers and lakes by priority flood; `realm2map.ts --geo`.
  - [x] R1.1b lands from the geography (v0.174.1): `game/realm/lands.ts` `realm2Lands(seed)`: 56 cells grown with feature
    costs (crests, rivers, coasts dear to cross), merged to the 13 lands by a scored search on the sketch topology
    (who borders whom and over which feature, order, sizes, families, gentle starts, §2.1), crossings on their
    features, districts in road order, pockets; `REALM2_SEED` 26 pinned by `scripts/realm2seed.ts` (the only one of
    1,131 seeds passing every hard constraint); `realm2map.ts --lands`.
  - [x] R1.1 critic fixes v0.185.2 (editor 4/5 on R1.1b): no ruled rivers or borders (rolled plains, winding flats, a bent
    great valley, wobbled cell growth, wandering tile borders), an off-centre continent in an uneven sea with south and
    east bays and low ridges in far plains (land share 55% -> 50%), a look per land (`RealmLands.biomeAt`: reeds, bog,
    thicket, salt flats, ash, cinders, slag, frost); `REALM2_SEED` 1122 (the only pass of 1,171 seeds).
  - [x] R1.1c v0.185.2 — the plan API wired on the geography and lands (old grid generator deleted, API kept): roads by
    A* on the 8-tile grid (valleys, banks and saddles cheap; barriers only at crossings; narrow fords only), smoothed
    and swayed by a shared ground field (no run over ~64 tiles straight, slope cap 0.015); the route graph and travel
    times (length + climb) come from them; one cached core per (seed, genVersion), `warmRealm2` for server boot (cold
    ~1.3 s, cached ~1 ms); `realm2map.ts --plan`.
  - [x] R1.1d v0.185.3 — a chunk's district labels computed once per process and cached (`chunkLabels`, 4 kB a chunk);
    river lookups cut to 16-tile squares (same results, the geo/lands/plan goldens hold): cold chunk p95 ~110 -> ~55 ms.
  - [x] R1.2 v0.185.3 — chunk terrain (`game/realm/chunk.ts` `realm2Chunk`): steps 1-6 (ground by land look, water and
    depth, barrier rock with gaps at crossings, roads with bridges, fords and the ferry's jetties, placeholder hub
    stamps, decor, connectivity repair, nodes by look and band with ids `chunkId*256+n`), the border rule, exact maths;
    `RealmChunkWorld` (WorldLike over lazy chunks; findPath plain L0 A*, spawners empty until R1.3);
    `scripts/realm2chunk.ts` draws chunks. Warm p95 ~7 ms, cold ~55 ms. Left for R1.3: spawners, crags, warrens,
    nests, camps, rings, ruins, cairns, signposts, beacon and threshold sites, hub buildings, node densities vs solo.
  - [x] R1.3 v0.185.4 — chunk content (`game/realm/content.ts`, steps 7-16 after R1.2's, each on the chunk's own stream):
    node rates per tier from the solo world (x1.5 in the frontier lands, none sealed; the family's own herb one tier
    early), hub stations in the stamps' house blocks (doors) and yard props, signposts at forks and crossings, the
    beacon sites, the works at crossings, a ring, 2-4 ruins and 3-6 cairns per land at realm-picked anchors (glades),
    crags in A and D, warrens, camps, spawners by family and level with each land's signature monster, nests, hurlers,
    the regional elites in each land's deepest district; ids `chunkId*256+n` per list or authored; `spawnersIn`.
    Densities within 0.87-1.05 of solo's per tier over all 1,024 chunks (`scripts/realm2density.ts`). Terrain bytes
    unchanged (chunk goldens re-pinned for nodes and pieces). Left: real hub buildings (villages have 0-2 house blocks,
    most services stand as yard props), guards at the guarded crossings, unique places and pockets (R1.9), camps' kinds
    by family in camps.ts on the big world (R1.5).
  - [x] R1.4 v0.185.5 — `BigWorld` (`game/realm/bigworld.ts`, WorldLike in full, R1.3's spawners and content included;
    `buildRealmWorld(realm2Realm())` once the module is imported, so the solo bundle never carries it): chunk store
    (`chunkstore.ts`: bit-packed records, 9.7 kB a chunk, max 13 kB with portals; LRU byte budget, awake set, lazy,
    boot `warmUp` 8.3 s for all 1,024 chunks with portals, progress log); hierarchical paths (`pathfind.ts`: L0 tiles,
    L1 portals with lookahead refinement, L2 open roads, lazy `planPath`); unwoven lands masked (not walkable, roads
    closed) and re-opened by `weave`. 1,000 queries in 7x7 windows: same reachability as A*, cost max 1.07x, L1 p95
    ~1 ms; L2 p95 < 0.05 ms. `scripts/realm2warm.ts`. Left: server wiring (S2), a per-tick path budget (R2), lighter
    live state in the densest awake chunks (up to ~30 kB with 130 nodes and 80 spawners live).
  - [x] R1.5 v0.185.6 — the dev harness: `?realm=big` (hidden, dev only) runs `Game` on the organic map at Brindlehollow.
    `Game.world` is a `GameWorld` (worldlike.ts: WorldLike + the furniture lists; `World` implements it; the solo map's
    flat arrays behind `soloMap`, which the solo-only passes guard with). `realm/harness.ts` `RealmGameWorld`: the
    chunks within 80 tiles of the player awake (cold ones one a tick, all at boot), their nodes, decor, hub stations
    and spawner copies (session-stable indices); the sim and the solo map's systems off (`Game.chunked`); an in-memory
    save (`memoryOnly`); lazy chunk (167 kB, the solo bundle +5 kB). Renderers: world bounds, LRU of 2D canvases,
    a 192-tile minimap window, houses as hubs are found, water following the camera. Test: the walk to Hollin Cross by
    road (fights, harvests, no death), sleep/wake, the solo save untouched. Left for R1.6/R1.7: chunk generation off the
    frame (a cold chunk is ~55 ms, one a tick), colour tiles, shore foam, lava pools, grass and contact shade from
    chunk content, stand-ins; for R1.9: camps, warrens, rings, ruins, signposts and beacons from R1.3's sites.
  - [x] gate walk prep v0.185.8 — the R1 gate's walk on `?realm=big` (gameplay-programmer): a dev goal pin (the first T2
    hub by road, Hollin Cross: an arrow round the player along the road, the hub and its band, tiles left by L2), R1.3's
    signposts standing (decor) with a plate (their place, then the hub each way with its band), elites and signposts
    marked from 40 tiles (edge chips: every regional elite, the nearest rolled one, two signposts), R1.3's camps run by
    camps.ts (awake only, empty while asleep), regional elites spawn named. `tests/realm2gate.test.ts`: the walk passes
    the bridge signpost, the Brindle Bridge, 4 road camps, A's ram and E's stag (side trips), far elites; Hackthorn shows
    at 39 tiles. Gate still needs (content, world-builder): signature monsters and a regional elite ON the road (rams
    are 177 tiles off it, stags 136, the elites 500+); fewer rolled elites in big mode (one spawn in 25 = dozens in 40
    tiles); a pin and marks pass by the UI/UX designer.
  - [x] gate content v0.185.9 (world-builder) — `content.ts`: a signature monster also lives where its band fits a
    district's by 2+ levels (share 0.2 where the district opens below its band, level clamped into both), so A's ram
    grazes the A1 district by the Brindle Bridge (13 tiles from the walker) and E's stag the E1 road into Hollin Cross
    (2.5 tiles); start districts (1-4) and hub squares stay clean. Regional elites anchor 26-34 tiles off a main road
    (16+ off any road or trail) in their land's higher districts, a start road first: Wat Coppersmile by the Hollow
    Stair, 30 tiles off the capital road (seen at 39.8, never nearer than 31); they return 30 min after death
    (`REGIONAL_RESPAWN`, kept through a chunk's sleep). Rolled elites 1 spawn in 80 on chunked realms (within 40 tiles of
    the road, 3 seeds: mean 3.75 -> 2.0 in sight, max 9 -> 6; a 40-tile disc holds ~160 monsters, so 1 in 200 would be
    needed for "one at a time"); passive herds of 2. The walk passes with no side trips. Left: a regional elite's
    name tag wears the rolled elites' colour (renderer); a UI pass on pin and chips.
  - [x] R1.6 + R1.7 v0.186.0 (technical-artist) — client streaming on `?realm=big`, 2D, minimap and 3D. Generation off
    the frame: `chunkstore.ts` `packChunk` (pure) + `ChunkStore.adopt`; a worker (`render/realmworker.ts`, its own plan)
    makes the chunks and coarse colour tiles from the plan's looks; `render/realmstream.ts` asks for the awake ring, a
    ring 64 tiles ahead of the player's motion and the view (2 whole chunks in flight, adopted within 3 ms a frame);
    the harness's `coldPerTick` is 0 while it feeds (only the chunk underfoot is ever made on the main thread); store
    budget 2 MB. `render/realmlooks.ts`: each land look its own shade of the ground (reeds, bog, salt, ash, cinders,
    slag, frost, heath...) in 2D and on the 3D ground, colour tiles (1 px a tile). 2D: canvases built within 4 ms a
    frame, colour-tile stand-ins, LRU cap >= view + 32. Minimap from colour tiles: danger hatching by band against the
    level (calm, fair amber, hard red), unwoven lands veiled, elite diamonds, the goal pin's hub flag or rim arrow.
    3D: `chunkReady` gating, stand-ins from the colour tiles, contact shade and grass tufts from chunk content; the
    threshold haze painted on unwoven ground (2D and 3D); a regional elite's name tag and bar in its own colour. Walking the capital road at 10 tiles/s, widest zoom: 2D
    worst frame 79 -> 21 ms (15 -> 0 over 33 ms), ground painted through ImageData; 3D unchanged (one ~85 ms GPU frame,
    also before). Left: shore foam and water depth for chunked worlds (a windowed shore field made off the frame), lava
    pools, a moving 3D haze, the 3D hitches at ride speed (texture uploads), the harness's spawner copies grow with the
    walk (~100 B each).
  - [x] R1.8 v0.187.0 (ui-ux) — the big world's world map (`ui/realmmap.ts`, lazy with the realm; the solo map unchanged):
    three zooms (Realm, Land, Local) with buttons, wheel, drag, double-click and a two-finger pinch; a parchment base
    from the plan alone (`ui/realmmapdata.ts`: a 256 x 256 field built in 5 ms slices at boot, coasts, land and district
    borders by marching squares, rivers, ridges), the explored mask (`game/realm/explored.ts`, 128 bytes,
    `GameState.realm2.explored`, optional, realm-only) lifting the fog onto the chunks' colour tiles (an atlas kept as
    they stream); roads tinted by danger (closed dashed), districts' band chips, crossings, hubs, unwoven lands in their
    haze with their work's turn and progress (`setWorkProgress`: the realm's state, 0 until the server keeps it), the
    frontier hatched past the Beacon Line and the line's chain (linked glow, lit cut-off, cold gaps); camps, places and
    regional elites seen; names placed by priority, never over one another. Cards: hub (band and danger, road minutes,
    services, residents' needs, "Set as destination" moving the goal pin, "Ride here" disabled until rides exist),
    crossing, land (its work's goods and deed), beacon. Phone: full screen, 44 px targets, the key folded, cards as a
    bottom sheet. Left: rides and written hubs (map2 §2.10, the ride button), the explored mask on the server (S2),
    real work progress (the realm's works state), districts named, a technical-artist pass on the parchment.
- [ ] Realm 2.0 content lane (world-builder + technical-artist, ~2 kinds a night): the signature monster and regional
  elite of each launch land (map2 §2.12), A, C and E first (before the R1.5 gate), then B, D, G and the frontier stub H.
  (This item fell out of the ROADMAP in v0.172.1's R1.1 rewrite; restored with land C.)
  - [x] v0.171.1 — land A's pair (world-builder): the Stonebrow Ram (`stonebrow_ram`, behaviour `charge`: paws 1.5 s over
    a lit line through its quarry, runs it, stunned 2 s when the line ends on a rock or trunk) and Wat Coppersmile
    (`wat_coppersmile`, hedge captain, regional elite Lv 14, behaviour `rally`: at half health a 1.5 s horn call, two
    Hedge Bandits come unless blows worth 6% of his health break it; one retry under 25%, two calls a fight at most;
    every third ram charge runs 15% faster). Data in `REALM2_MONSTERS` (region 'A', band), spawned by
    `spawnRealm2` (game/regionals.ts) for R1.3; the solo game never meets them. Left: A's new material for a recipe
    line (map2 §2.12), elite marks from ~40 tiles (R1.6), a technical-artist pass on the two models (ram done v0.180.0; next: a darker horn accent in its data).
  - [x] v0.174.2 — land C's pair (world-builder; map2 §2.12 left C's row to be written, so the names and tricks are new):
    the Shingle Urchin (`shingle_urchin`, band 4-12, behaviour `volley`: curls 1.2 s while 4 spokes light round it, one
    through its quarry, then looses spines down each, 1.3x; every third volley a second set turned into the gaps looses
    0.8 s later) and Old Clatterjack (`old_clatterjack`, tide crab, regional elite Lv 14, behaviour `surge`: drums 1.6 s
    while a 7-wide band lights from his quarry's side, then a wave rolls through, 1.5x, except in the dry lee behind
    his shell or clear to the side; every third wave the backwash rolls back 0.6 s after: change sides). Left: C's
    new material for a recipe line, the hint wording and a lore line for why the crab's drumming raises a wave on
    the heath (narrative designer), a technical-artist pass on the two models with a 3D foam crest on the wave
    front. Critic fixes: the first wave of a fight hits 1.3x (repeats 1.5x), the echo spokes wear bright dashes, the
    backwash's band starts empty.
  - [x] v0.179.0 — land E's pair (world-builder; restored here, it had no line): the Hollin Stag (`hollin_stag`, band
    16-28, behaviour `sweep`: head down 1 s while a 120° arc lights toward its quarry, then one sweep, 1.4x; stand
    behind) and Hackthorn (`hackthorn`, briar bear, regional elite Lv 30, behaviour `thorns`: bristles 1 s, then a 3 s
    coat that pricks close blows back, 0.6x). Both placed in E's chunks by R1.3 (stag as E's signature in districts from
    Lv 16, Hackthorn in E's deepest district).
  - [x] v0.185.7 — land E's pair, critic lessons (world-builder): every third sweep of a fight the stag rears and swings
    wide (200°, +0.5 tile, head down 1.25 s: the flanks are no shelter, behind still is); every third coat of a fight
    Hackthorn's thorns burst as it falls (a warm 3.4-tile ring faint from the bristling, filling over the coat's last
    second, 0.8x once); a pale gauge of the coat's time left. Left: E's material for a recipe line, the wind-up glow on
    the bear during a burst (renderer.ts), Hackthorn lore lines, a fresh critic pass (ARPG + newcomer) on E's pair.
  - [x] v0.202.0, v0.203.0 — land B's pair (world-builder): the Reedback Snapper (`reedback_snapper`, band 4-12, behaviour
    `shellup`: a creak on the 2nd blow, shut 3 s after the 3rd (blows glance 0.2x), every third shutting ends in a snap,
    a 1.9-tile ring, 1.5x; step out). v0.203.0: B's regional elite Gristlejaw (`gristlejaw`, delta pike, Lv 14, behaviour `lunge`: it sinks, ripples ring
    its quarry's spot 1.5 s, it bursts out there; a gentler first lunge, every third wide). v0.203.1: own shapes ('snapper': shut
    and jaw-open frames; 'pike': a burst frame). Left: a home-distance check before a dive, shots of the rings in 3D and 2D,
    the sunk pike's mound as a fin in the water, B's material for a recipe line, a narrative pass on the hint and floats.
  - [x] (v0.223.0) QA12 follow-up (land B): Gristlejaw bursts at its quarry's old spot even after the quarry died or recalled to town (the burst is empty, but it lands far from home); consider dropping a dive whose quarry is gone or in a safe spot at burst time. Shell glances and DoT ticks: check whether a damage-over-time tick counts as a blow toward a shutting once DoTs reach Realm 2.0 monsters.
  - [x] v0.180.0 — Polish: sprite pass on the stag, the briar bear, the urchin and the ram (voxel models follow).
    Next: a glow on spine and thorn tips during wind-ups, deeper antler tines in 3D.
- [ ] Realm 2.0 specs still to write (game-designer): threshold works and the opening order of the unwoven lands; beacon
  lighting and the frontier; the economy across hubs (distance-priced factors, hub-bound orders, the haul-margin diag);
  residents and escorts (with population2 N7 and R2.5).
- [ ] technical-artist: the beacon chain on the world map (after R1.8); a moving 3D threshold haze (v0.186.0 paints a
  static veil on unwoven ground).
- [ ] Realm 2.0 R2, Population 2.0: compact adventurers (< 3 kB), simulation level of detail, pace governor,
  density test, budget tests at 16,000 adventurers.
  - [x] v0.190.2 — R2.1 (engine-programmer): scale scaffolding behind `RealmConfig.pop.lod.on` (solo untouched, core simhash
    fdf3b886 = main's): online list in realm order, session timer wheel, name counts, adventurer grid on the S1 cells, every
    online adventurer T2 (round-robin coarse steps), a mid-wave start; per-adventurer realm scans removed (book sides
    sorted, batch cancels, live-only systems walk `live()`). 16,000 at 9,600 online: tick p95 2.2-2.7 ms; seeding 0.8 s.
    Left for R2.2/R2.6: heap (~40 kB an adventurer, scavenges of 3-8 ms) and the book's size (~110k orders: each
    removal still shifts the array; caps in R2.6).
  - [x] R2-live — v0.211.0: 320 adventurers (`folk`) live on the server's realm with errands, real fights and gathering in view, and a market sent by rows (docs/design/r2-live.md).
  - [ ] R2-live 2: adventurers' parties, with players too.
  - [ ] R2-live 2: rifts and bosses at their lairs.
  - [ ] R2-live 2: season turns and feasts.
  - [ ] R2-live 2: hubs beyond the capital as homes, once they have a market or factor (every hub has a Factor's Post since v0.211.0).
  - [ ] R2-live 2: a richer adventurer profile card on the page.
  - [x] v0.223.0 — A realm of many (r2-live.md §13): `folk` 800 growing to 1,000, room in the town, work follows dear goods. Left: gold in 2-3 x gold out, a use for low logs, shards and cinders.
  - [ ] R2-live: the state document's save (1.6-2 MB) is a hitch of tens of ms once a minute (R2.8's shards); trade is by courier (later: at a counter only); levels run 1-68 from the first day (no pace governor).
- [ ] Home server S2: the realm runs on the server (authoritative `Game` in Node, big config); the client becomes a
  view (intents, nearby state, interpolation, predicted movement); one player first.
  - [x] v0.186.1 — S2.1 (engine-programmer): the realm on the server behind a flag (`realm` / `HM_REALM=1`, off by
    default): boot after listening with the sliced warm-up, a 20 Hz authoritative `Game` whose awake area follows the
    players' points, path and chunk budgets per tick, `/status` tick and realm blocks, `realms/<id>/state` and
    `players/<pid>` with versions and migration hooks, `scripts/realmhost.ts`.
  - [x] v0.188.0 — S2.2 (engine-programmer): `/ws` behind the realm flag (one-use tickets from `POST /api/session`, our
    own RFC 6455 subset, one player at a time, newest tab wins), validated intents (walk, attack, gather, loot, use a
    site, ability, consumable, stop; 20/s), nearby state at 10 Hz (`wire.ts`: monsters in 1/16 tiles with behaviour
    state, loot, events, sites, node charges; keyframes every 5 s; ~9 kB/s in a dense area), the client's view
    (`?realm=server`: world from the seed, monsters 100 ms behind, own walk predicted), `scripts/realmshot.mjs`.
  - [x] v0.190.0 — S2.3 (engine-programmer): the panels through the server (`src/game/ops.ts`: ~60 named ops, the
    panels' inline mutations moved to `src/game/playerops.ts`; the server checks shapes, slots still holding what the
    client saw, station range and the Game's own checks, acks with a reason; a burst of duplicates spends once), the
    client's adapter (`remoteOp`, Game methods replaced on the instance, a "Sending…" mark, refusal toasts, a guard
    that puts back local changes), the realm's GameState mirrored (`gs`: season, world boss, market, contracts, rift,
    explored mask; chat backlog), live plan changes (`applyPlan`, terrain redrawn), a click's walk predicted, a unique
    name at first join, the explored mask saved with the character.
  - [x] v0.196.0 — S2.4a: homestead, guild and party panels as ops (37 `home*`/`guild*`/`party*` ops, per-player `social` view)
  - [ ] S2.4 (the rest; v0.211.0: the capital has its vendor, Contract Board, runestones, ledger and field, every hub a Contract Board and a Factor's Post): a
    vendor station in the realm's hubs (world-builder: vendor ops answer `range` there); the market's history as a
    window in the mirror once R2's adventurers trade; binary frames only if measurements ask.
  - [ ] S2.4 follow-up: S2.3 ops taking a plain `id` (`setOnShelf`, `plant`, `storeMat`, ...) move to the `mat` / fixed-list argument kinds.
  - [x] v0.197.1 — S2.4 follow-up (realm only): `src/ui/partyui.ts` shows "now leads the party" before the server answers; wait for the ack. Done: the party frame toasts a new leader or a kick only once the mirrored party shows it (`PendingConfirm` in `src/ui/partyapi.ts`).
  - [ ] S2.4 follow-up: `freeSeat` (`src/game/socialops.ts`) also clears `Parties.saidNo` / `snubbed` for the next player (S3).
  - [ ] S2.4 follow-up: watch the mirror's bytes per player in `/status` at R2 scale (send only the player's guild and the standings if it jumps).
- [ ] Home server S3: the shared realm (several players in `Game`, interest management, critics on what players see).
  (spec: docs/design/server-s3.md; panel 2026-12-19: sim 4, editor 4, newcomer 3 REWORK → must-haves folded in.)
  S3.1a-S3.5 run on the solo map in tests (can start now, never the same night as an R2 ticket on the same files);
  S3.6+ after S2.3; S3.11 on the server after R2.9. Simhash pinned on every ticket; the solo save never changes.
  - [x] S3.1a (engine): `game/actor.ts`, `Game.players/actor/withActor`, the player's 17 runtime fields and `p` forwarded. — v0.195.1: `Actor`/`ActorRuntime` (19 fields), runtime fields are accessors onto the acting actor, no call site moved; simhash and save bytes identical to main.
  - [x] S3.1b (engine): the phased tick, the keeper, `strayP` in `/status`, audit of the 33 per-Game runtimes. — v0.197.0: `Game.update` in realm and per-player phases, `useKeeper`, `strayP` / `onStray`, ~330 `'player'` literals in 47 modules swept to `refOf` / `isMe` / `isPlayerRef`; simhash identical to main, solo play unchanged.
    Also: `isPlayerRef` / `actorOf` / `refOf`; `withActor` refuses a removed actor; events emitted inside `withActor(b)` still
    reach the solo UI listeners; the delve world swap stays global until S3.12. Then two builder swarms: the ~347 `'player'`
    refs in ~47 modules, and the player-keyed `WeakMap<Game>` runtimes (after S2.4 merges for ops.ts / playerops.ts).
  - [ ] S3.1b follow-up (on main already): on the S2 server a delve `pending` or a quest WATCH can carry over from one character to the next through `swapPlayer`.
  - [ ] S3.1b follow-up (QA): tests/attune2 "tiers 4 and 5..." and tests/qa6 "level thresholds..." build a different Game state on every run (unseeded randomness in their set-up): pin them.
  - [x] S3.2 (gameplay): refs `p:<n>` and combat per actor: targets, shares (`w = min(1, 1.2 x share)`), personal loot,
    elites and bosses scaled by engaged players. — v0.198.0: combat per player (`quarry`, shares, personal loot, +50% elite / +70% boss health per extra player); solo byte-identical.
  - [x] S3.3 (gameplay): `PlayerWorld` part 1: places, ruins per player, outposts, explored, goals, lore, attune, sets, travel. — v0.207.3: done by S3.3a and S3.3b (travel holds adventurers' trips only: no change).
  - [x] S3.3a — v0.206.0: `PlayerWorld` part 1: ruins, moon, outposts, explored (goals, lore, attune and sets checked).
  - [x] S3.3b — v0.207.3: `places` in `PlayerWorld` (finds, days, story stages, omens per player); stones, visits, omen deed and boar body stay the realm's; first kills per payee.
  - [x] S3.3: with two payees the Rootgrubber first-kill flag goes only to the first until places' first kills are per player. — v0.207.3: first kills are per payee.
  - [x] S3.4 (gameplay): economy by player id: order owners, realm mailboxes for offline players, contracts per player. — v0.208.2: done by S3.4a, S3.4b and S3.4c.
    - [x] S3.4a — v0.208.2: the market by player: order owners, fills and mail for an absent player, cancel by owner only.
    - [x] S3.4b — v0.208.2: one Contract Board for several players: standing, titles, commissions, the Moot's order, needs and gatherings per player; honours and thanks wait for an absent player.
    - [x] S3.4c — v0.208.2: caravans by player: guards' shares by ref, absent guards and sponsors paid and told at the join, the sponsored wagon and its goods on the book by owner, unsold crates to their owner's mailbox.
  - [x] v0.209.1 — S3.5a (gameplay): works, contests, loans and festivals by player.
  - [x] v0.213.0 — S3.5b (gameplay; a croft for each player on the realm): homestead, lore shelf, croft goals and the 'tusk' trophy by player (own PLAN; outline in "Build plan S3.5" §7).
  - [x] v0.213.0 — S3.5b also: homestead in the player document (openPlayer) and in the viewer (mirrorFor).
  - [ ] Crofts on the realm, later: a lane from the south gate, so adventurers visit on foot, stay the night and barter at the stall.
  - [ ] Crofts on the realm, later: buying at another player's gate stall.
  - [ ] Crofts on the realm, later: looking in on the croft of a player who is away.
  - [ ] Crofts on the realm: a forward jump of the server's clock fills the hive (12 combs) and the coop again each time. A clock that ignores jumps must be sent to the pages too (they show ripeness by their own), and still count a sleeping machine.
  - [ ] (claimed: local 2026-12-21) S3.5: goal and lore-shelf checks that read `homestead` or `works.mine`.
  - [ ] (claimed: local 2026-12-21) S3.5: the 'tusk' trophy (homestead.ts trophyEarned) reads s.places; read the owner's own places when homestead moves into PlayerWorld.
  - [ ] (claimed: local 2026-12-21) S3.6 (engine), in four parts ("Build plan S3.6" §2): S3.6a documents and refs; S3.6b seats; S3.6c housekeeping; S3.6d load.
  - [x] v0.209.1 — S3.6a (engine): one document per character with their own world and number, one atomic save for the realm and everyone in it, an S2 realm split at the boot; one seat still.
  - [x] S3.6b (engine) — v0.211.0: 16 seats, bye full, chat per seat and by kind, path work in turn, errors per player, 15 s of grace, idle players, revoked keys; clearCamp pays each player who fought.
  - [x] S3.6b also: a connection that vanishes without a close (a phone out of reach) keeps its seat until the ping times out; the grace starts there. — v0.211.0: as described.
  - [x] S3.6b also: MAX_SOCKETS 48 keeps the cap of 4 per key; a client that floods (over 1,000 messages refused in 10 s) is closed, not only ignored; a character whose document cannot be read hears a last word ("your character cannot be opened, tell the host", no retry) in place of "starting" every few seconds, and the log says it once. — v0.211.0: done.
  - [ ] S3.6b follow-up: a newcomer whose socket drops mid-check can still cost an idle player their seat.
  - [ ] S3.6c also: `/status` counts the players put out.
  - [x] (v0.221.0) S3.6c (engine): the rift boss's own health, answered omens, the far outpost's flag, 40 resting orders per player, deleting a character, faucets per head in /status.
  - [ ] S3.6d (engine): scripts/realmload.ts with 16 clients, idle monster stepping, staggered sends, roster loops if the profile says so.
  - [ ] S3.6d also: measure with the full warm-up (scripts/realmsoak.ts starts cold: its p95 is chunk making, not players).
  - [x] v0.209.1 — S3.6 follow-up: `adjustBond` / `addOffer` must drop `KEEPER_REF` before calling `useKeeper` (values written in realm phases would be stored under the keeper).
  - [x] S3.7 (engine): interest per actor, other players on the wire and in the client (≤ 16 kB/s mean per player). — v0.211.0: players see one another, with a mark and their own name colour; 3-8 kB/s a player in rehearsal.
  - [ ] Other players: their card on a click, the outlined plate and its legend (server-s3.md §4.1, S3.13a).
  - [ ] S3.7: playerPlaces caches om once per actor; add resetPlayerPlaces(g) and call it when sites.places arrives.
  - [x] v0.209.1 — S3.7 also: the market mirror per viewer (never `away`); the contracts mirror per viewer: own standing, commissions and role Needs, never another player's standing ("Build plan S3.4b" §8); the wagon per viewer: own share as a number, 'sponsor' only for its sponsor ("Build plan S3.4c" §7).
  - [ ] S3.7 also: works and season per viewer; ops for a contest's and a loan's buttons ("Build plan S3.5" §8).
  - [ ] S3.7: rift and world boss toasts reach only the keeper, not players (older than S3.5; QA S3.5a).
  - [x] v0.209.1 — S3.6/S3.7: loot visibility on the server (`lootDiff` canTake filter, the loot intent).
  - [x] v0.209.1 — S3.6: until the documents are split, the first server actor still uses `g.s` as its own world; apply the `ensureX` repairs to a joiner's saved `PlayerWorld` at join (a damaged `outpost.found` would throw inside `someMine` and stop the tick for everyone).
  - [x] v0.209.1 — S3.6: everyBelow is true with no player in the game, so visits, omens, the boar's sleep and the stockade stop on an empty server; decide, one change in actor.ts.
  - [x] v0.209.1 — S3.6 QA: the first player leaving.
  - [ ] S3.12 QA: a real Stair run with several players.
  - [x] v0.209.1 — S3.6 also: the split of contracts between the realm's and the player's document, and chat routing by kind ("Build plan S3.4b" §8).
  - [x] v0.209.1 — S3.6 also: sponsorCargo and crates owned by 'sponsor' get their player's ref at the first boot ("Build plan S3.4c" §7).
  - [x] `dropOrphanNeeds`: in the game since S3.4b.
  - [ ] S3.6 also: each character its own ref, which ends one player's login dropping another's role Needs; the split of works, season, rivalry and favor between the two documents ("Build plan S3.5" §8).
  - [ ] S3.6 also: a player who leaves during a hunting contest and returns after its end has it called off; decide whether a leave settles it ("Build plan S3.5", Risks).
  - [ ] S3.6: the join must replace a list found where season, rivalry or favor should be a record (QA S3.5a).
  - [x] Before S3.6 goes live: a Contract Board station in the realm's town. — v0.211.0: in the capital and every hub.
  - [ ] S3.8 (engine + gameplay): the transfer journal and the Exchange (escrow, 3 s lock, taxed gold); dupe suite.
  - [ ] S3.8 also: the journal covers a crash between the realm's save and the player's (a fill could pay twice or never).
  - [ ] S3.8 also: a last window, folders put together by hand ("Build plan S3.6" §3, 2).
  - [x] S3.9a: public lines and whispers between players, rate, local mute, hostile text cleaned. — v0.211.0
  - [ ] S3.9b (gameplay): scopes (nearby, guild), block on the server, tabs and density, lines said while a page was away, adventurers' answers, look-alike player names.
  - [ ] S3.9 also: thanks and answers whispered to one player (queueLine's to) in needs, quests and Sim.whisper.
  - [ ] S3.10 (gameplay): mixed parties of players and adventurers.
  - [ ] S3.10: party roles and crediting per player (`parties.onKill`, mates' rolls, gold cut).
  - [ ] S3.10 also: parties.invite and guilds.invite are one slot for the whole realm.
  - [ ] S3.10 also: names that look alike (I and l, O and 0) and the names of the realm's adventurers are refused to a new character (checkName; nobody already named is renamed).
  - [ ] S3.11 (gameplay): adventurers react to every player (per-player caps, bonds, greetings, the absent remembered).
  - [ ] S3.11 follow-up: in bonds `onTrade` and wherever a realm phase pays or bonds "me", use `isPlayerRef(seller)` + the counterpart's own ref.
  - [ ] S3.11 also: the Chronicle's player lines for every player (`pKills`, `pGold`); the 12-bond cap shared by players; gifts by ref (`bonds.maybeGift` reads the keeper).
  - [ ] S3.11 also: contests and loans on the scale path (ties.tick is not run there).
  - [ ] S3.12 (engine): instances: the Hollow Stair per party (closed on the server until then).
  - [ ] S3.12 follow-up: stair interactions read the per-actor `pending` during a realm phase (no stair click is acted on for a second player or under a keeper).
  - [ ] S3.12 also: `killMonster` still reads the acting player's Stair in realm phases (harmless with a keeper).
  - [ ] S3.13a (ui-ux): first join (inviter on the start picker, "Find your friend"), plates and knot legend, player card,
    wayfarers list.
  - [ ] S3.13b (ui-ux): the Exchange window, chat tabs and scope chip, party frame with players, phone layouts.
  - [ ] S3.14 (qa): 2 h soak with 16 clients, dupe hunt, `strayP` 0, budgets, faucet check (≤ 1.2x solo per head),
    critic playtest.
  - [ ] S3.14 follow-up: `scripts/strays.ts` groups stray reads by stack with `onStray` (solo shows ~199 strays a tick today).
  - [ ] S3.14: items per head with two players are about 1.33x solo because elite spoils are not scaled per paid player; tune the health steps.
  - [ ] S3.14: a world boss grown for extra players raises `contributorMin` mid-fight for everyone, adventurers included; base the threshold on its health before growth (`baseHp ?? maxHp`) or check adventurers' world-boss pay with 2 and 4 actors.
  - [ ] S3.14: watch the per-head faucets (guards' pay, Moot rewards and gifts) with many players.
  - [ ] S3.15 (gameplay, after launch): challenges between players (contests, a sparring bout at a muster point).
  - [ ] Launch guide: the paragraph "Before the realm is switched on" of docs/SERVER.md, step by step with the owner.
  - [ ] S3.x: two players who search the same ruin on the same day get the same find (each with their own dry streak): decide whether that is wanted.
  - [ ] S3.x perf: `eachPlayer` allocates a closure per player per call (about 2 per tick on the chunked map); inline if a profile shows it. `ensureOutpost`'s `'time' in s` test is fragile. `intros` has no owner.
- [ ] Launch: fresh start for everyone on the server (owner decision: no data carried over).
- [ ] Scale 1 (after S2, solo play only: the server stores realms; docs/SCALING.md phase 0): saves in IndexedDB with gzip (`CompressionStream`); the
  packed local-storage copy stays as the synchronous unload path and the fallback; old saves move over on load.
- [ ] Scale 2 (after S2, solo play only): catch-up by cohorts for long absences, time-budgeted, in a Web Worker
  (target: a week away with 1000 adventurers under 10 s); same outcomes on average (test against the current path).
- [x] v0.149.0 — Owner request (2026-12-15): in-game bug/feedback reports (🐞, Settings) to prefilled GitHub issues
  (label `player-report`), play data (`GameState.tele`), `scripts/report.ts`, `scripts/balance.ts`.
- [x] v0.149.3 — Reports 2: the 🐞 already sits in the phone menubar (since v0.149.0); a load-aware worker count
  in the vitest config (the full suite times out on a busy machine).
- [x] v0.41.2 — Flaky seasons3 Sapgold test pinned (Math.random + Date.now mocked). Watch for other tests that
  build a realm without pinning both.

## Owner priorities (2026-12-14): see docs/SESSION_PROTOCOL.md "Owner priorities"
- [x] v0.59.0 — Perf 1: `?perf` overlay (F8: fps, worst frame, update/render/ui ms, draws, triangles, counts),
  `BENCH=1 npx vitest run tests/bench.test.ts` (sim cost per step and catch-up per adventurer), greedy-meshed voxel
  models (same surfaces, −58% triangles in town: 456k → 193k), one reused haze object.
  Baseline (dev laptop, 84 adventurers / 33 online): live sim 0.125 ms/step (3.8 µs per online adventurer),
  catch-up 13 ms per adventurer for 6 h away. The sim has lots of headroom for a bigger population.
- [x] v0.64.0 — Perf 2b: each building is a few meshes (solid parts merged with vertex colors, all window panes in one
  mesh, all halos in another): town view 229 → 185 draw calls by day, fewer still at night.
- [x] v0.72.0 — Perf 2c: ~240 → ~57 draw calls in town (render CPU ~6.3 → ~2.4 ms headless): few-of-a-kind models
  (each adventurer's look, held tools) share one `BatchedMesh` (mixed.ts), the town merges into a few meshes
  (townmerge.ts; a fading house gets its own meshes back), roofs share one shingle texture tinted per house.
- [x] v0.83.0 — Perf 2d: house fronts in one padded atlas (atlas.ts; each house keeps its own material for fading and
  window glow), the terrain's wall sides as one shadow-only mesh (1 shadow call, 424 triangles instead of ~4,000),
  without WEBGL_multi_draw only models drawn once go in the mixed batch. Town 57 → 46 calls by day, wild 49 → 44;
  captures pixel-identical (±2 levels).
- [x] v0.67.0 — Population 1: 84 seeded / cap 120, arrivals in level-suited wild zones, seasoned wanderers.
- [x] v0.100.0 — Population 2: cap 120 → 132 (paid for by Perf 3e).
- [x] v0.116.0 — Population 3: realm cap 132 → 160 (paid for by Perf 3f; diag sane, catch-up cost back to the old level).
- [x] v0.133.1 — Perf 3g: matrix sprites build their rows only on a cache miss (`fromMatrix` takes a rows builder, like a
  palette builder): the croft's thickets, the stockade's stakes, the caravan, camp fires and Stair props rebuilt their
  pixel rows every frame (busy scene at 4× throttle: 41.4 → 46 fps, render 18.6 → 17.4 ms).
- [x] v0.144.1 — Perf 3h: name tags with a second line are one atlas copy instead of two; the atlas and text-width caches
  are keyed through maps (no key string per label per frame); each adventurer keeps its own body sprites (no memo walk
  and helm colour string per frame). Busy scene at 4× throttle: ~43–45 → ~46–51 fps. `npm run prof -- --who` takes
  `"(anon):file.ts:line"` for anonymous functions.
- [x] v0.144.2 — Perf 3i: adventurers' lantern light pools at night are one instanced quad batch in 3D (`lightPool`)
  instead of a scaled image painted on the ground-mark canvas each (~1.7% of a busy night frame, gone from the
  profile); same size, colours and blending.
- [x] v0.149.2 — Perf 3j: atlas name tags carry their text widths (textW gone from the busy profile; textW+flushLabels
  9.25 → 8.29 ms/s in classic 2D at 4× throttle); loot-beam, projectile and heal-glow pools in 3D are tinted instanced
  quads like the lanterns (`lightPool` tint) instead of ground-layer paint. Same look.
- [ ] Perf 3k: profile 3D on a machine with a GPU (cloud containers render 3D in software); the mend channel's disc +
  ring as batches; skip the ground-layer upload on frames with no ground marks (texSubImage2D ~3% of a busy 3D frame).
- [ ] Population 4: cap ~200 once a 3D busy view with 160 online holds 60 fps on a mid laptop (spatial hash, Perf 3g).
  Measure it with `npm run prof -- --scene busy --cpu 4` (CDP 4× CPU throttle, ~a mid laptop): v0.121 gives 41.7 fps,
  render 18.3 ms, update 1.9 ms (102 online, quality 3). The render cost is spread thin (2D label overlay ~25%:
  drawImage, flushLabels, outlinedText, textW; sprite memo lookups; instance upkeep; three's setProgram): cap the names
  drawn in a crowd, skip memo lookups for agents whose look did not change, fewer program switches.
- [x] v0.73.0 — Adventurers × monsters 1: a nearby able adventurer comes to the aid of a wounded player in the wilds
  (bond + deed on success, rate-limited, never rivals); a fresh rift rallies up to 3 nearby adventurers at once.
- [x] v0.82.0 — Adventurers × monsters 2: adventurers losing a fight get help from a nearby friendly one; seasoned
  adventurers escort newcomers to dangerous ground (allies.ts, runtime-only, realm-wide gaps).
- [x] v0.113.0 — Adventurers × map 1: long walks get a visible purpose (profile, hover), friends/guildmates set off
  together as a loose column, real-trip chat lines; escorts and aid counted coarsely in the offline catch-up.
- [x] v0.133.0 — Adventurers × map 2: at dusk, adventurers on long roads make camp at fixed campsites beside them
  (campfire with light, bedrolls, sitting and sleeping poses, a cold ring left at dawn); the player rests faster by a
  lit fire (×1.5), known campers greet them, one may share a meal from their own bag; monsters nearby may go for a fire
  at night (campers wake and fight, a passer-by comes to help); friends and guildmates walk the stockade road together.
  Runtime-only; offline catch-up counts nights out coarsely.
- [x] v0.136.0 — Adventurers × map 3: camp tales from real realm events by the fire, a Rumour map pin, sleepers'
  name tags folded into "N asleep by the fire".
- [x] v0.141.0 — Adventurers × map 4: tales send campers toward the place at dawn; campers trade at the fire.
- [x] v0.146.0 — Adventurers × map 5: campfire barter with the campers.
- [x] v0.148.0 — Adventurers × map 6: the croft lane (world gen step 23, no RNG, walkability unchanged) and a croft camp;
  croft visitors walk the roads and the lane both ways and may camp by it at dusk. Runtime only.
- [x] v0.150.0 — Adventurers × map 7: guests waking at the croft camp stop at the gate stall (a real sale if the price
  suits) and walk home down the lane; growers sometimes go by the croft before a farm shift; croft camp raids draw only
  monsters homed within 7 tiles (the site stays put: a larger haunt clearance removed it on two seeds).
- [x] v0.153.0 — Adventurers × map 8: seasoned growers save a few seeds from commons harvests (kept off the market)
  and swap them for gate-stall produce when the price suits (seed to the storehouse, no gold moves); stall guests and
  growers trade through the barter book while the player stands by ("Barter with…" in the croft window).
- [x] v0.159.0 — Adventurers × map 9: offline seed swaps in `stallCoarse` (told on return), a stall swaps tally,
  seasoned growers sow saved seed, clicking a stall looker walks you over and opens the barter.
- [ ] Adventurers × map 10: a hover tint for stall lookers; growers ask the player for a seed kind they lack; measure
  offline swap rates in balance.ts; the caravans guard-pay test floor scaled by the escort share (not seed-picked).
- [ ] Seasons3 Sapgold run is bimodal (~0.4× or ~1.35× base) over pins: steadier seasonal demand.
- [x] v0.63.0 — Monsters 2.0: pack/skittish/ambush behaviours, ~3 respawning camps per wild zone with leaders, caches,
  4 camp-only kinds; adventurer crews clear camps.
- [x] v0.65.0 — Monsters 3.0: shield/mend/burrow behaviours, 3 new camp-only kinds.
- [x] v0.82.0 — Monsters 4.0: elite camp leaders (30%) with 4 camp-only trophy uniques, crews focus menders and flank
  shield-bearers, camps cleared/respawned in the offline catch-up.
- [x] v0.114.0 — Monsters 5.0: leap (Rime Troll, new Fen Leaper) and scorch (Moss Slime, new Kindlehound) behaviours;
  telegraphed ground marks and embers in 3D and 2D (`render/hazards.ts`); adventurers and companions sidestep; camp
  economy unchanged (seeded comparison).
- [x] v0.123.0 — Monsters 5.1: hurl behaviour (new Slagheaver and Snowheaver take a member's place in half the Cinder Den
  and Rime Lair musters, same strength and drops); boulder lanes telegraphed on the ground in 3D and 2D; adventurers
  and companions step out of lanes; Fen Leapers prowl the Hollow Stair at depths 5–12.
- [x] v0.134.0 — Monsters 6: a richer Greenwood bestiary: Bramblekite (bird, swoop: circles out of reach, marks a
  ring, dives; grounded and winded on a miss), Mossweaver (crawler, web: rears, spits a slowing web, bites harder on
  webbed prey), Snagroot (treeling, root: sleeps as a stump, wakes into a closing ring of roots that holds); own haunts
  (world gen step 19, nothing else moves); Kite Pinion → Kitewing Charm (talismanry), Mossweaver Silk → Webmend Salve
  (alchemy); goal "Feathers in the Wind".
- [x] v0.140.0 — Monsters 7: a nesting kind for each outer zone: Siltcoil (Mirefen serpent, drag: a whirl of silt pulls
  you to its jaws, then it snaps; walk out and it gulps silt, winded), Sootshell (Ashen Reach shell, smoke: a marked
  breath, then a choking bank it hides in at half damage), Hoarwisp (Whitewold wisp, split: cracks when hurt, bursts
  into two Lesser Hoarwisps that hunt the killer and melt if left alone). Haunts from world gen step 21 on their own
  stream. Skins carve the Coilgrip Band (attack-speed ring), scutes render a second Emberhide Salve. Snagroots stir for
  a near pass even on quiet ground. Hovering a monster shows how to read its trick.
- [ ] Monsters 8: monster gold rose ~7% with the outer nesters (catch-up kills them fast): check the faucet; a second
  sink for Siltcoil Skins (they trade at ~35% of base); the smoke bank decal reads pale at night.
- [x] v0.151.0 — Monsters 5.2: lone hurler haunts in the open Ashen Reach and Whitewold (world gen step 24, own RNG);
  body-wide boulder lanes that stop before wall corners; elite hurlers split the boulder into a forked second lane.
- [ ] Monsters 5.3: hurlers in the offline catch-up kills (like the nesters); adventurers step to the open side of a
  split lane; a crack/burst effect where the boulder splits.
- [x] v0.62.0 — Catch-up perf: order-book index per material, avgPrice memo (~17% cheaper, identical results).
- [x] v0.66.1 — Perf 3a: order book indexed by owner (re-pricing no longer scans ~2000 orders), belief drift with
  precomputed bounds, gear shopping prices worn gear once per slot. Same results (scripts/simhash.ts hash unchanged),
  48 h catch-up ~5.0 s → ~4.6 s on the dev laptop. Profile: tradeAtPost ~55% (beliefs drift over 121 materials alone
  ~15%), abstractAct ~25%, pickRecipe ~10%.
- [x] v0.66.3 — Perf 3b: the offline catch-up is a generator (`Sim.catchUpSteps`, yields progress per coarse step;
  `catchUp` drains it, identical results). Boot runs it in ~40 ms slices behind a gold progress bar: no more frozen
  page on return (2-day absence: no long task over ~250 ms in the browser pane).
- [x] v0.73.1 — Perf 3c: one shared per-material price view per market instant (`priceView`, only touched materials
  recomputed), craftable recipes cached per adventurer (`knownRecipes`); identical results (simhash unchanged).
- [x] v0.82.0 — Perf 3d (catch-up ~15-20% cheaper, simhash identical): beliefs read/write over 121 materials per visit (~4%), GC from Object.entries in tradeAtPost (~7%),
  gear shopping itemPower per listing (~2%). (The background-tab catch-up is sliced since v0.74.1.)
- [x] v0.83.0 — Perf 3d (rest): recipe base values memoised, adjustBond counts bonds in place instead of building two
  key lists per call (simhash unchanged).
- [x] v0.100.0 — Perf 3e: bonds/merchants one-pass caps, recipe key, memoised offline choices (~8%, simhash same).
- [x] v0.116.0 — Perf 3f: catch-up ~10% cheaper (item durability field kept, level bands in addXp/totalLevel, one book entry per
  material through expiries, typed gear-board snapshot, crafter shopping lists cached, makeItem affix pools), simhash same.
- [x] v0.66.0 — Hover 2.0: hover glows by kind, cursor per click action, pick mirrors the click.
- [x] v0.79.0 — Hover 3.0 (part): a model tinted past white also glows by the excess (`withTintGlow` on the sprite
  materials, instanced and batched): hover tints show on dark models, a hit flash reads at night, lantern glass glows;
  stronger after dark and below ground (`uGlowK` 0.3 → 0.7).
- [x] v0.95.0 — Hover 4.0 (part): a hovered station traces a soft pulsing blue ring on the ground around its house
  (`stationRingRect`, wider in 3D where the house hides its own footprint), in 3D and classic 2D.
- [x] v0.108.0 — Hover 4.1: an online adventurer under the cursor glows a soft green and takes the pointer cursor (a
  click opens their profile); `pickHover` checks adventurers first, like main.ts' tapWorld. 3D and classic 2D.
- [x] v0.109.0 — Hover 4.2: a hovered adventurer shows what they are up to under their feet (`activityText` + "click for
  their profile"), 3D and classic 2D.
- [x] v0.135.3 — QA recent 2: live walks cleared after a mid-session catch-up; scenario tests for Evasion, packs,
  caravans and camps through long absences.
- [x] v0.73.1 — QA follow-ups: overkill no longer counts toward shares; stale camp timers pruned on load.
- [ ] Map: a larger world with new zones and landmarks (world gen may change; content IDs never).
- [x] v0.129.0 — Outpost 1: Sallowmere Stockade, a palisaded camp out in the Mirefen at the end of a new road spur
  (Factor's Post on the town's order book, Sutler's Stall, Cookhouse, watchfire, gate lamps). Safe ground: faster rest
  by the fire, and the place you wake once found if it is nearer. Adventurers walk the road out for stays, hunt nearby,
  trade and rest there, and walk home. Map pin and a "Stakes in the Fen" goal.
- [x] v0.154.0 — Outpost 2, ticket 1: Scorchwell Redoubt, a stone-walled second outpost in the Ashen Reach (world gen
  step 26, no RNG; outpost placement runs from a spec list, Sallowmere unchanged), its road spur, Factor's Counter,
  Notice Board, Quartermaster and a 3D Steaming Well (stations only toast until ticket 2), a fire bowl.
- [x] v0.155.0 — Outpost 2 ticket 2: Scorchwell's Factor's Counter (quotes, `m` drift, purse), seen/found/rest per
  outpost, wake at the nearest found outpost, map markers.
- [x] v0.156.0 — Outpost 2 haulers: adventurers trade at the factor live and offline (`who` parameter).
- [x] v0.158.0 — Outpost 2 ticket 4: the Ashen Reach caravan turn runs to Scorchwell (restock, consign the glut under
  `scorchcv`, sales to the purse), Cracked Axle escort event, silent convoy while unfound.
- [ ] Outpost 2 ticket 4 follow-ups: a 3D ring decal for the axle; sponsors may pick Scorchwell; a 7-day balance run
  with Scorchwell found (purse and `m` curves); restock counts in the realm economy panel.
- [ ] Outpost 2, next: haulers take Notice Board deliveries or escort Scorchwell
  caravans; a `haul` play-data counter; the purse in the realm economy panel; a diag check of the drift band;
  the Notice Board fires from `mNow` > 1.35; Quartermaster; a phone layout for the counter panel; a goal tied to
  finding Scorchwell; the open panel refreshes the drift live; a per-day payout cap? well steam thicker at night.
- [ ] Outpost 2 (spec: docs/design/outpost2.md, greenlit 2026-12-16; first slice: place, factor, drift, purse, haulers): a second outpost (Ashen Reach or Whitewold edge); caravans between settlements (escort events);
  outpost-only goods or a notice board; the factor's prices drifting from town's (haulers profit).
- [x] v0.88.0 — Landmarks 1: signposts at road forks, a ring of standing stones in every wild zone (two in the first),
  broken pillars of an older realm in the marsh and the ashlands. Pure decor (own RNG stream, placed last); solid
  pieces only go down where they keep the open tiles around them linked (`World.keepsLinked`), tested on 3 seeds.
- [x] v0.90.0 — Landmarks 2 (part): standing stones hum after dusk (a pale pulsing glow, 3D motes drifting up);
  hovering a signpost names its ways (back to town, out to the next zone with its level range; `render/signposts.ts`).
  Zone 4's display name became "The Whitewold" (the old one was too close to another game's; the id is unchanged).
- [x] v0.97.1 — QA: signposts kept off nodes/spawners/camps/stations; warded elite shield fix.
- [x] v0.112.0 — Landmarks 3: searchable old-realm ruins (once a realm day per site, rare Graven Lintel-Shard), a
  deterministic moon; on full-moon nights the stone rings glow and grant Moonlit Vigil (+20% XP, 30 min) once per moon.
- [x] v0.126.0 — Landmarks 4: adventurers search the old ruins (≤2 a realm day, sharing each site's daily search with
  the player: "picked over by <name>"), keep vigil in the stone rings on full-moon nights; the Graven Lintel-Shard
  brews a Gravenscript Draught (+10% XP) at the Alembic, adventurers sell found relics and able crafters bid for them.
- [x] v0.130.1 — Landmarks 5a: full-moon glow checked in 3D and 2D; in 3D each ring stone now also sheds a pale light
  (a pooled lamp) on the ring's ground under a full moon (the overlay glow alone barely showed in 3D).
- [ ] Landmarks 5: visual-check vigil-keepers at a ring in 3D/2D; ruin walks in the offline catch-up.

## Parked (owner decision: do NOT start until the owner says so)
- [x] Shared world: unparked 2026-12-16. The owner chose a server on a computer at home (24/7) over Cloudflare:
  docs/SERVER.md, roadmap "Home server" items.

## Polish: graphics, UI/UX, general look (owner request: constant improvement, every session)
- [x] v0.198.1 — Polish: ground edges (ragged borders, lava crust, snow drifts and ice cracks, kerbstones).
- [x] v0.174.0 — Polish: snowfall and swaying see-through trees. The Stillwhite's snow falls as one sheet of soft flakes
  (3D, placed by its vertex shader like the rain, drifting downwind with `windAt`'s gusts, thinner at low adaptive
  quality; classic 2D: one filled path of flakes), on the season's own rule (`snowFalls`: the frost's and the muffled
  ambience's), never below ground; it replaces the old snow particles. The see-through tree ghost sways in step with
  the instanced trees (no pop). Ideas: snow settling on roofs and the ground through the season, breath puffs in the
  cold, footprints in snow tiles.
- [x] v0.151.4 — 3D contact shadows: a faint soft pool at the feet of walkers, monsters, carts and decor (one
  ground-shade batch), so they stay grounded at night, dawn/dusk and quality 0. Floating/flying monsters keep their own.
- [x] v0.154.1 — Station name labels in 3D lie on their own front roof slope; lamp posts bake a contact shade.
- [x] v0.155.3 — Labels 2: non-house labels in 3D (Realm Board overlaps the Forge's wall, Contract Board floats high): lower
  their anchor; shrink or hide names wider than a small roof at the furthest zoom-out; shot the outpost stations.
- [x] Labels 3 (v0.156.1): the Contract Board model looks faded in 3D (the Workbench's fade in front of it?); maybe fade far-zoom
  labels by distance from the player instead of shrinking them.
- [x] v0.167.0 — Labels 4: zoomed out, names, tags and bars far from the player fade away (party, target, hovered units
  and named foes stay; eased, faded ones cost nothing); trees and palisades turn see-through only while they hide the
  feet of the player or their target (both views), houses also over the target's feet (3D). Town and delve walls (terrain
  blocks, 0.7 and 0.55 tiles tall) never cover the feet past the 0.3-tile rule, so they stay as they are.
- [x] v0.171.0 — Polish: rain and cloud shadows. The Greyrun's drizzle falls in the air (3D: one sheet of thin streaks
  placed by its vertex shader, kept in the world, leaning with `windAt`'s gusts, thinner at low adaptive quality;
  classic 2D: one stroked path of light streaks), on the same rule as its sound (`rainFalls` = `rainGain` > 0), never
  below ground; it replaces the old drizzle particles; the existing rain rings stay on water and paving. Large soft
  cloud shadows drift downwind by day (one plane over the view, a tileable noise; fade through dusk; none below ground
  or at quality 0), heavier under the Greyrun's sky. Ideas: clouds in classic 2D (skipped: a full-screen draw per
  frame), wet sheen on paving in the Greyrun, rain hissing on the water as a finer ring, snowflakes as a sheet too.
- [x] v0.140.1 — Character panel: worn gear shows its name in its rarity colour; empty slots dashed and dimmer.
- [x] v0.41.0 — 3D view: voxel models from sprites, height terrain, glossy water, 3D houses, soft shadows, occluder
  fade, ground-mark layer, dungeon torch, adaptive quality; classic 2D as a setting/fallback.
- [x] v0.51.0 — Held items: weapons and gathering tools are pixel sprites (render/weapons.ts) shown as thin voxel models
  rotated around the grip in 3D (World3D.held) and as the same rotated sprite in 2D; axe/pick/sickle per gathering
  skill, the Greataxe shows an axe, rarity tints blades and orbs.
- [x] v0.81.0 — Held items 2.0: motion trails on big swings (one pooled additive ribbon in 3D, trails.ts; a fading
  crescent in classic 2D), a nocked arrow on bows (loosed with the shot), a fishing rod with its line from the tip to a
  bobber (both views); short hex tints (`#ccc`) read right (gathering axes lost a stray blue tint).
- [x] v0.48.0 — Lamps, braziers and banners as voxel props (both views); pooled warm point lights (4 nearest
  the view, off at quality 0) and additive glows; the gate banners wave and mirror.
- [x] v0.55.0 — Day/night cycle (cosmetic, wall clock, 36 min; render/daylight.ts): the sun's colour, strength and
  direction move over the day (long shadows at dawn/dusk), moonlit nights, lamps and their glows grow after dusk, a
  dim lantern around the player at night; classic 2D gets a warm/blue tint with lamps shining through it.
- [x] v0.58.0 — Lit windows at night (additive panes + halo in 3D, glow through the tint in 2D); a sun/moon sky dial on the minimap.
- [x] v0.65.0 — Night 2.0a: chimney smoke (voxel puffs from the forge and hearth chimneys) and fireflies at night
  (unlit blinking particles over the grass, mostly near water); level-up sparks are unlit too.
- [x] v0.66.0 — Night 2.0b: after dusk the player and 7 in 10 adventurers carry a swinging lantern (a voxel model
  tinted to glow in 3D, a sprite in 2D) with a warm pool of light on the ground (decal disc in 3D, deferred glow in 2D).
- [x] v0.74.0 — Night 2.0c (part): pale moths flutter around the lamps nearest the view after dusk (3 per lamp, up to 6
  lamps, `pull` toward a home point in debris.ts; not around lava). Quality 2+.
- [x] v0.76.0 — Night 2.0d (part): lanterns only outside the town walls (the lamp posts light the streets), fading in
  over 2 tiles past the wall (`lanternOutside`).
- [x] v0.91.0 — Night 2.0e (part): with both hands busy (bow, staff, or a tool at work) the lantern hangs from the belt,
  lower and closer in, swinging less (`twoHanded`).
- [x] v0.129.0 — Night 2.0f: other settlements' lamps (Sallowmere Stockade's gate lamps; the croft's firelight, v0.130).
- [x] v0.131.1 — Calm tags: a plain monster wears its name tag only within 7 tiles of the player, when hurt, when after
  the player, or zoomed right in (bosses, elites and leaders unchanged): no more forests of tags over a herd.
- [x] v0.130.2 — Roofs 2: the shared shingle pattern on the game's pixel grid (one texel per sprite pixel; it was 4×
  finer and read as fine stripes), small staggered shingles with seams, each a touch lighter or darker (weathering).
- [x] v0.68.0 — Contact shading (cheap AO): voxel models darken over their lowest 5 pixels (`aoAt`, off for held
  items); ground corners darken by how many of their 4 tiles are walls/rocks/house footprints (`contactShaders`),
  wall faces darken at the foot. Vertex colours only: no extra draw calls, works at every quality level and at night.
- [x] v0.74.0 — Ambient occlusion 2 (part): trees, big rocks and crystals (decor) shade the ground around them at half a
  wall's weight (`contactShaders` weights 2/1, `cornerShade` interpolates).
- [x] v0.98.0 — Ambient occlusion 3: crease shading inside voxel models (corner voxel counts, `CREASE`, exact greedy
  merging), wraiths hover in 3D over a soft shade, resource trees shade the ground (decals queued beneath the ground
  marks, `groundshade.ts`).
- [x] v0.70.0 — Water polish: shore foam in the water shader (per-world shore depth field, water.ts, no extra draw
  call), ripples as pixel rings (one instanced mesh: fishing spots, catches, fish rising), emissive lava with veins,
  warm lights and embers (zone 3), less sky reflection at night. Extras drop at low adaptive quality.
- [x] v0.93.0 — Lava shores: a lake beside a lava pool no longer floods it (corners touching lava stay `LAVA_RIM` above
  the water sheet; the shore foam follows). Names keep clear of badges drawn in the same frame (a camp's name).
- [x] v0.110.0 — Water polish 2: wakes of small rings behind walkers in the shallows and (fainter, high quality) the
  marsh; Greyrun rain rings on the water and puddle rings on roads and paving (`three/weather.ts`; one ripple pool,
  no new draw calls). Still open: lava in the dungeon.
- [x] v0.61.0 — Effects in 3D: voxel particles (one draw call, render/three/debris.ts) for monster deaths (in the
  monster's color, also kills by adventurers), gathering chips (wood, stone and ore, petals, splashes) and level-up
  sparks; classic 2D gets matching chips. Attack lunge shipped in v0.60.0.
- [x] v0.69.0 — Effects in 3D 2: crit sparks (a 'crit' fx from `hitMonster`, unlit voxel sparks in 3D, a star of rays in
  classic 2D); loot beams are real light shafts in 3D (`World3D.beam`, pooled additive tapered tubes with a vertical
  fade, height by rarity) with a pool of their colour on the ground.
- [x] v0.75.0 — Effects in 3D 3: adventurers' gathering chips (each tool landing, at most 6 bursts a second across the
  view), tiny white-gold sparks on normal hits (unlit, where the blow lands), sweep and quake rings drawn on the ground
  layer as true circles (feet, trees and walls cover them).
- [x] v0.76.0 — Effects in 3D 4 (part): projectiles fly at a real height in 3D (the 2D path's lift), bolts and spits
  trail unlit sparks and light the ground under them (a tinted ground disc, no extra lights), heal motes rise as
  green sparks. `World3D.burst(..., splash=false)` for things over the water.
- [x] v0.84.0 — Effects in 3D 5: guard plates spring up on the struck side and sink back, howls ring out as rings of
  amber sparks (with an echo), menders glow and throw arcs of green motes to their patient (heals glow on the ground),
  arrows fly as thin voxel shafts along their flight (`World3D.turned` / `World3D.mote`, render/behaviorfx.ts);
  classic 2D gets rotated arrows and a mend thread. No new draw calls.
- [x] v0.84.0 — Wind: trees, pines, bushes, reeds, flowers, herbs and the logging trees bend in the wind in 3D (a vertex
  sway ∝ height², phase by place, shared gusts `windAt`; `withSway` chains onto the tint glow, shadows sway too via a
  depth material). Rigid in classic 2D (herbs keep their nudge).
- [x] v0.85.0 — Wind 2 (part): in strong gusts oaks near the view shed a leaf now and then (debris particles that
  flutter down with the wind and settle; `leafRate`, oaks bucketed per 8×8 cell), banners flap faster in the gusts
  (both views).
- [x] v0.89.0 — Wind 3: grass tufts on the ground layer that lean with the gusts (3D: voxel clumps per grass/marsh tile
  by hash, straw by the sand, one instanced call, steady lean `uLean` + gusts, by quality; `three/grass.ts`).
- [x] v0.92.0 — Wind 4 (part): grass tufts part around the player's feet (3D: `uPush` in the shared sway shader, strength 0
  for trees, `World3D.parting`; lean away and flatten within 0.6 tile).
- [x] v0.96.0 — Wind 5 (part): adventurers near the player part the grass too (`uPush[FEET]`, 4 walkers: the player
  first, then adventurers within 9 tiles as they are drawn).
- [x] v0.97.0 — Wind 6: falling leaves follow the season (`SEASON_LEAVES`: fresh greens and sap-gold, embers, rain-browns,
  a few pale dry ones) and how many fall (Cinderwane ×1.6 … Stillwhite ×0.35).
- [x] v0.101.0 — Wind 7: the season in the air (3D, `seasonAir`, `SEASON_AIR`): sap-gold motes over the grass in the
  Sapwake, ash flakes drifting down in the Cinderwane, a fine wind-slanted drizzle in the Greyrun, a light windless
  snowfall in the Stillwhite; half as much below high quality, none at quality 0.
- [x] v0.110.0 — Wind 8: a thin rime on grass tiles and tuft tips in the Stillwhite (per-tile `frost` in a shared ground
  shader, `uFrost` in the sway shader), fading over 4 s when the season turns; puddle rings in the Greyrun (above).
- [x] v0.78.0 — Dungeon props in 3D: strapped chests whose lid flips open, stone steps for the way up, a round rune
  gate over the way down (glows once the warden falls), the entrance's standing stones (render/delveprops.ts; holes
  and the seal stay on the ground layer, labels are 2D text). Below ground the carried torch casts the shadows (a
  spotlight; the sun's pass is skipped there, so still one shadow pass); braziers flicker harder and shed embers.
- [x] v0.74.1 — Adaptive quality climbs back: after ~25 s of fast frames it steps up again (at most twice per session,
  so a device on the edge never seesaws; `three/quality.ts`). A tab back from a long background gap (> 10 min) catches
  up in slices behind the "Welcome back" bar instead of one frozen frame.
- [x] v0.135.2 — HUD column: the goal card stacks under the minimap (the season line showed through no more), chat
  top fade, skills how-to as a list.
- [x] v0.172.0 — (critics) Phone HUD: collapse the 8-button menu to one Menu button on phones; an unlock hint on locked hotbar
  slots; dim other adventurers' labels in a crowd and make the player's own name stand out.
- [x] v0.173.0 — (critics) First-visit intros: a one-line goal card and a plain-word subtitle on the panel the first time the
  player nears a new station (Factor, Yard, Croft); place names in chat (Scorchwell) hint where they are.
- [ ] (critics) The factor lane as a market signal: offline hauls scale with eligible haulers and a lane cap; a
  Notice Board line when the drift passes 0.85 / 1.2; wounded adventurers near Scorchwell detour to the Steaming Well.
- [ ] Phones: check 3D performance on a real phone (adaptive quality both ways) and pinch zoom.
- [x] (v0.212.0) Phone: keep toasts clear of the pinned quest card (QA Q11a; ui-ux-designer to rule).
- [x] v0.41.1 — `npm run shot`: headless screenshots + page errors for visual QA (found a first-frame freeze).
- [x] v0.47.0 — Name-tag declutter: priority placement, overlap fade, far labels dim.
- [x] v0.60.0 — Hover feedback: the monster or gathering node a click would hit (same rule as Game.clickWorld)
  pulses brighter, in 3D (instance tint) and 2D (additive redraw).
- [x] v0.60.0 — Combat feel: the player's weapon strikes when a blow actually lands (strike curve from the attack
  timer) and melee steps into it (ranged recoils); melee monsters hop at their target as they hit.
- [x] v0.71.0 — Combat feel 2: monsters recoil from every blow (away from whoever they fight, adventurers' blows too) and
  spring back (`knockCurve`); a crit hits harder and freezes the monster mid-recoil for 70 ms (hit-stop) with a tiny
  camera kick. Purely visual, both views.
- [x] v0.79.0 — Combat feel 3: monsters keel over when they die instead of vanishing (tip back with a lean away from
  the last blow, a small bounce, then sink and fade over 1 s; 3D `World3D.topple`, classic 2D folds the sprite down),
  the player reels away from the striker when hurt, bosses take a third of the push and a crit on one shakes the camera.
- [x] v0.80.0 — Combat feel 4: adventurers keel over too when struck down (their death count rises; the sim sends them
  to town, the body falls where they stood), a boss falls at 0.55× speed in a burst of sparks of its colour with a
  fading light shaft.
- [x] v0.77.0 — UI pass: one type scale and spacing scale (tokens in style.css, no inline px sizes in the TS markup),
  one panel/dialog header (sticky), square close buttons, one button family (primary/danger/small/on), 28px targets
  (40px on touch); fixed the Character panel running off-screen at 720p, the bag grid overflow, station windows over
  the bags, station lists losing their scroll on refresh, the phone market clipping prices. `npm run shot -- --views
  ui` shoots every panel, station and dialog. Icons: no Emoji 13+ (Windows 10 drew them as empty boxes: logs, ore,
  quills, snares, the gold coin…), guarded by tests/emoji.test.ts.
- [x] v0.52.0 — Tooltips: compare with equipped gear (verdict + per-stat ▲/▼), rarity badge, key hints footer.
- [x] v0.82.0 — Tooltips 2: compact comparison, Shift pins the full one; aligned deltas with real minus signs;
  `pickCompareTarget` ready for multi-copy slots (a second ring slot would be a new idea).
- [x] v0.47.0 — HUD feel: sliding HP bar with damage chip, smooth XP bar, low-health vignette pulse.
- [x] v0.49.0 — HUD 2: rate-limited "+N Skill xp" popups (level-up popups already existed).
- [x] v0.49.0 — Onboarding: the current goal points the way (ground ring, chevron, edge arrow with distance; setting).
- [x] v0.102.0 — Phone layout: tables fit 390px, guild list scrolls, bigger touch checkboxes.
- [x] v0.111.0 — Phone layout 2: touch-aware hints (tap/long-press), 360px pass (header sub-lines, crafting rows,
  finger-sized rows), `npm run shot --phone <width>`.
- [x] v0.125.0 — Phone layout 3: vault chambers rename by long-press (touch) or right-click/double-click, the hint
  worded per device; the vault's action row sticks under its grid on phones; the desktop vault window fits its grid.
- [x] v0.131.2 — Phone layout 4: a chart's reference label ("base") goes on the side of its dashed line that the series
  does not cross under it, never over the time labels or off the plot (`refLabelBelow`); forge rows checked at 390px
  (fine since the recipe-row rework).
- [x] v0.86.0 — Interface size: a setting (Auto, 90–150%) zooms the whole DOM UI with CSS `zoom` (ui/uiscale.ts); Auto
  stays 100% up to a 1080p window and grows on 1440p/4K ones (`autoUiScale`). Viewport units in style.css go through
  `--vh`/`--vw`, which undo the zoom; tooltips and the context menu place themselves in the zoomed units.
- [x] v0.87.0 — Rarity without colour: item cells show one pip per rarity step above Common in their top-right corner
  (CSS only; tooltips already name the rarity).
- [x] v0.120.0 — Sound 2: procedural ambience per place (audio/ambience.ts): a gusting bed of filtered brown noise per
  zone (town murmur, Greenwood wind, marsh hush, ash rumble, frost wind, cave hum) and small panned sounds (birds by
  day, crickets/owls at night, frogs, embers, drips below ground, water lapping by shores, a far anvil in town);
  "Ambient sounds of the land" setting; fades out in a hidden tab.
- [x] v0.121.0 — Sound 3: the player's footsteps by ground (`stepKind`: grass, stone, sand, mud, ash, snow, wood; one per
  1.3 tiles walked), the Greyrun's drizzle patters and the Stillwhite's snow muffles the bed, a soft rising figure per
  zone when you cross into it (`ZONE_STINGS`).
- [x] v0.159.2 — Sound 4 (sound-designer): rifts hum and world bosses rumble from afar (duller and panned with
  distance), boss slams boom where they land, crowds murmur, nearby adventurers have footsteps and speak in muffled
  syllables when they really chat, a plucked lute plays original folk phrases by the town hearth at night. Fix: the
  Sound toggle now also silences sounds already playing.
- [x] v0.167.0 — Sound 5 (sound-designer): the Greyrun's drizzle on the roofs inside the walls (softer in the wilds) and
  drops from the eaves; the wind rising in the same gusts the trees and banners show (`windAt`; there are no clouds
  yet), the land's bed swelling with them; the Trading Post bustling as much as it really trades (its last 10 min of
  fills, more on a festival day) with calls, knocks and a clink per real fill; a camp crew's or a raid's fight heard
  from afar; a hearth's fire crackling (the town's, the croft cottage's); tonight's croft guest humming or playing
  the lute; a "Music" setting (lute, songs, zone figures) apart from the ambience. Perf: silent layers are taken down
  after 20 s (the bed too), the hearing scan is skipped while nothing can be heard, the context is suspended in a
  hidden tab, small sounds share one noise buffer, the bed's params are only sent when they move. Boss growl at
  190 Hz for small speakers; the lute carries further (22 tiles). Fix: the drizzle patter only played in the realm's
  first Greyrun (absolute season index).
- [x] Sound 7 (sound-designer) — v0.207.4: the week's riddle solved has its own cue (near and far), a burst and realm news; `questRealm` reaches server clients.
- [ ] Kilncraft follow-up: the walk to the realm's nearest blue clay (a Combat 12 dies on it: 2 of 2); thin goods; the next aims (skills-next.md §6); `placeOrder` lifting a bid under 0.1 without charging it (game/market.ts).
- [ ] First half hour follow-up: key hints taught one at a time in place of the "How to play" wall (src/ui/ui.ts:2250); a Trading Post goal that asks for one real look at a price; place names and arrows cross buildings; slimes hard to see at night; a beast fight at level 2 that is less tight.
- [ ] Sound 8-9 follow-up: a listen, creature calls first, then the ox bell and the kiln's rising and falling notes; a try on a real phone. (Done in Sound 9: caravans, roadside fires, building sites, a lighter set on phones.)
- [ ] Sound 7 follow-up: listen to it in a local session (levels set by offline peak rendering); mirror the riddle's first solver to server clients.
- [ ] Listen to `questBell`, `questSolve` and `questSolveFar` on speakers and a phone (G3 may be thin on small speakers).
- [ ] Sound 6 follow-up: a page-turn for the book's tabs.
- [ ] Sound 6: a listen (add the quest cues: taken, step, done, claimed, hint, bounty bells) in a local session (all Sound 4-5 levels were set by numbers); cloud shadows drifting over the
  ground (technical artist) so the wind gusts can follow them; rain on the 3D view (streaks, darker light) to match
  the drizzle heard; a guest's song could pick up the town's favourite phrase; footfall echo under the Hollow Stair.
- [x] v0.205.2 Lighting: raise daylight bounce on east and west walls while keeping the night palette.
- [x] v0.214.1 — Seven town roof marks, crafted street lamps, road inlay and staggered dusk lighting.
  See ART_DIRECTION.md for the pixel grid, palette, motion and batching rules.
- [x] The dungeon portal ring is a smooth ellipse among pixel art; snap it to the pixel grid. — v0.207.4: the stairwell is pixel art painted into the ground art.
- [ ] Ragged ground borders could also read diagonal neighbours (concave corners stay square). (Look 3: low value)
- [x] Optional: `ICE.crackAmt` 0.3 -> 0.45 if ice cracks read too faint. — v0.207.4: cracks read fine in a local look, kept at 0.3
- [x] (v0.220.0) Dusk: soften the orange on snow (it turns salmon).
- [ ] Big realm: ragged seams between land shades (straight seams between grass shades today).
- [ ] Big realm: shore foam is missing for about 5 s after arriving (also on main before Look 3).
- [x] (v0.220.0) The Warden's seal is still a smooth ellipse among pixel art.
- [ ] Polish: a far-road caravan that turned back says "goods are in town" at the gate (solo text; re-pin s34c-save on purpose).
- [x] (v0.212.0) Chronicle: the headline "…; an absent wayfarer Toasted" needs a capital or a name.
- [x] (v0.214.0) Phone, landscape: the goal card clips its last line (it scrolls); a shorter card there.
- [x] (v0.228.1) Phone: keep the rift and boss banners left of the goal card in landscape; no goal scrolls at 390x844.
- [ ] Phone, landscape: the rift and boss banners cover each other when both are up, and the caravan's overlaps them by 14 px.
- [x] (v0.212.0) Polish: the off-screen quest marker's arrow covers part of its label (QA Q11b, not from that branch).
- [x] (v0.220.0) Polish (3D): the Garland Crown's leaf ring is hidden behind the player's name (also on main; QA S3.5a).



## Content
- [x] v0.34.0 — Dungeon 3.0: warden splinters, sigils as market goods, three sigil biomes, adventurers delve with sigils.
- [x] v0.37.0 — Dungeon 4.0: party delves, agent checkpoints, smiths carve short sigils.
- [x] v0.44.0 — Dungeon 5.0: invite adventurers as delve companions; sigil demand/supply follow price.
- [ ] Dungeon 6.0: more high-smithing agents or another cobalt/star bar source (sigils still swing); visual-check companions in 3D.

- [x] v0.32.0 — Contracts 3.0: gear orders, patron trade-secret recipes, adventurers' own patron standing.
- [x] v0.35.0 — Contracts 4.0: patron titles, jewellery orders brokered by adventurers, patron rivalries.
- [x] v0.43.0 — Contracts 5.0: patron gatherings adventurers attend with gifts, title perks.
- [x] v0.46.0 — Contracts 6.0: player-sponsored gatherings, prized crafted gifts.
- [x] v0.54.0 — Contracts 7.0: adventurers sponsor gatherings (shared cooldown, own ledger sink).
- [ ] Contracts 8.0: rivals' gatherings compete for guests; visual-check the sponsor row on mobile; tune agent sponsor rate.
- [x] v0.31.0 — Attunements 2.0: tiers 4–5 (combat 45/60), gathering trees (Hewer's Lore, Wildwise), adventurers attune.
- [ ] Attunements 3.0: agents re-attune when they change weapon/calling; gathering tool durability (none exists yet).
- [x] v0.152.0 — Stonewright launch: crags (world gen step 25, own stream), Fieldstone/Fenslate, blocks and hones at
  the Workbench, a hone edge (+5/7% damage, doubled vs elites and bosses), masons among the adventurers, fighters buy
  hones.
- [x] Stonewright 2 (v0.157.0, Yard + Brindle Waystone + Fen Footing): the Mason's Yard station and the two shared works (spec); Fieldstone Hone trades at its 3× cap
  (masons rarely sit down to bind: favour the hone when holding block + binder, or bind 2); masons reach T2 within a
  week; a distinct crag look (they read like ore rocks); the edge tooltip uses EDGE_ELITE_MUL.
- [x] v0.158.1 — Stonewright 3 ticket 5: works stand in the world and rise course by course (4 stages), stone dust on
  laid blocks, a name badge near them.
- [ ] Works look follow-ups: move work sites into world gen/places (a road-side anchor, paths kept clear); hover/click a
  site opens the works panel; a night glow on finished works; Fen Footing stage 1 reads as tall as stage 2 in 3D;
  masons seen standing at the Yard while laying (critics).
- [ ] Stonewright 3: map pins and a phone check
  of the works panel (ticket 7); adventurers rolled with Stonewright XP so T2 masons exist (Fen Footing sat at 0 over
  24 h); the Brindle Waystone fills in ~8 h of catch-up (spec 2–4 h per course: lower MASON_LAY_SHARE?); clear the
  Thornback spawners by the Yard on seed 1337; the Yard's 3D walls read as wood; compare with the superseded
  `wip/stonewright2-yard` fixes (campsite margin, Windows-safe emoji) and port what applies; then delete that branch.
- [ ] New skills: Housing? (Cultivation v0.23, Trapping v0.28.)
- [x] v0.135.0 — Gathering 2: every gathering node kind keeps its own lore (4 ranks: speed, double harvests, spared
  charges, curio odds and faster regrowth for that kind only); 16 original curios with bad-luck protection, a curio
  shelf under the croft's trophy wall (a full row of four = +5% speed/xp for that trade), the collector Odile Marrow at
  General Goods (60%, ledger `collector`, the sim's floor for curios); adventurers find, keep and trade curios; Lore
  tab, Curio shelf tab, goal "Knowing the Grain".
- [x] v0.144.0 — Gathering 3: crop and warren lore (ranks tuned to the slower trades, per-kind perks: head start, extra
  crop, seeds back; rarer critters, extra goods, xp), 8 new curios on a third shelf plank with two new set bonuses
  ("Furrow and Sheaf", "Burrow and Roost"); adventurers who farm and trap find and trade them on their own stream.
  Cheaper offline catch-up (exact: partial price-view refresh, cheaper repeat recipe picks, key-list walks; ~3–4%
  faster, simhash unchanged). Fix: a camper who logs off lets go of the road camp.
- [x] v0.155.1 — Perf 4c: offline craft batching (picks 371k → 165k) and merged adventurer orders (book 2.3k → 1.1k);
  scripts/catchupcount.ts counts catch-up volume.
- [ ] QA 1034 follow-ups: a well-proximity heal test (restMul near the Steaming Well and actual regen); a diag of how
  often the factor purse hits its cap in long play.
- [x] Perf 4d (v0.156.2, pure bookkeeping cuts; visit batching reverted): trades (~149k) and ~40k trade visits now dominate catch-up (onTrade, bonds, merchants ~0.9 s): fewer,
  larger offline visits or cheaper bond updates; batch gear crafts' xp/wear bookkeeping; an opt-in pinned-hash check
  for pure optimisations; watch merged bids expiring on the old order's age in balance runs.
- [ ] Perf 4e: the rest of offline trading is per visit (belief drift over 141 goods, the needs list,
  `craftInputWants`): visit-volume cuts need compensation (bigger stock-ups, heavier drift) checked by diag on several
  seeds; batch gear crafts' xp/wear in `abstractAct` (2.7 s); count merged bids expiring on the old order's age.
- [ ] Perf 4e profile (2026-12-20, simhash catch-up ~7.4 s here, runs vary ~15%): `tradeAtPost` 735 ms self (inlined
  `driftBeliefs` ~260 ms over the 141-key `a.beliefs` dictionary per visit, `Object.keys(a.bag/needs)` ~70 ms), `coarseStep`
  326, `abstractAct` 302, `pickRecipe` 217, `craftInputWants` 176, `rewardAgentKill` 165, `catchUpSteps` 144 (copies the
  agent list every step), `priceView` 132, `agentMendKit` ~127 (check the bag for a kit before `lowestDurFrac`: pure, ~1.5%).
  No pure-bookkeeping cut of 5%+ was found: the lead is a typed-array mirror of beliefs (written all over the code) or
  a designed cut of visit volume. Pins on v0.199.0: full c2f3ef01cf16bf53d6544835cf368a3b59f0dc6b, `--core` 06770a2e22d093051b9fa6d1e389ca756e89f31f.
- [ ] Gathering 4 / Perf 4b: catch-up is still ~4 s in simhash (goal ≤3.7 s): the cost is the volume of trading and
  crafting, not per-material loops: profile the offline trade/craft steps themselves. Three of the new curios had no
  trades in a diag run (rich adventurers' wanted-curio bids on rare ones may sit forever: cap their age).
- [x] v0.132.0 — Skills 14 Leatherwork: a Tannery outside the north wall cures hides into four tannages (bark, oak and
  mirewort, smoulderfox pelt in ashwood smoke, rime meltwater under ironbark); light hoods, gloves, treads and jerkins
  keep their cut's grain (crit, double harvest, move speed, and evasion, a new stat only jerkins give); packs grow the
  player's bags 40→72; adventurers tan, stitch and trade; two goals.
- [ ] Leatherwork 2: tannages sit at the belief cap (~3× base) at T1–T3 and agents cure ~1,600 times a day: tune agent
  volume or hide supply; more hide sources (monster skins by zone); a quiver or belt line; the Tannery by water on
  seeds that allow it.
- [x] v0.130.0 — Homestead 1: Thistledown Croft, a fenced plot ~23 tiles from town (world gen step 17, nodes and haunts
  moved out of its way), claimed once for 500g; four structures in three stages each from planks, bars and hides plus
  gold (storehouse; smokehouse that smokes hung catch over real time, capped by its rack, with a carter to the Trading
  Post; cottage with faster rest and a daily Homefire xp boon; trophy wall of real deeds at +1% xp each); friends among
  the adventurers walk out to visit, comment and sometimes leave spare goods; two guided goals after Combat 10; map pin;
  croft window.
- [x] v0.137.0 — Homestead 2: four garden beds (offline growth, Cultivation XP), a gate stall selling to passers-by at
  their belief, Kitchen Garden goal.
- [x] v0.143.0 — Homestead 3: a beehive (honey, beeswax, salve), stall sales told at the post, a guest who stays the night.
- [x] v0.145.0 — Homestead 4: a hen coop (eggs over real time, Hearthroot Bake, goal).
- [x] v0.160.0 — Homestead 5 (gameplay-programmer): Hen Feathers from the coop (offline too; a Featherlight Draught at
  the Alembic, decorations, sold at the gate stall), two croft upgrades (Hen Run, Rain Cistern), five decorations on
  four spots with charm (friends visit more, passers-by stop and comment). Fix: honeycake, hearthroot bake and beeswax
  salve were not craftable (the recipe table was built before they were added).
- [ ] Homestead 6: a guided goal for decorations and upgrades; hover tags on decorations; a narrative pass on the new
  lines; a visible use of feathers by adventurers (the draught on the book, a want at the stall); on phones, collapse
  Bags when a croft tab opens (the Decorate list sits below the fold); `bonds.ts` `pickGoal` can aim at an input
  nobody sells (feathers, honey, eggs): filter it; more decoration spots when the croft grows in the new world.
- [x] v0.124.0 — Skills 13: Talismanry 🧿, the 13th skill. At the new Trophy Lodge outside the west gate, monster trophies
  (hide, essence, cinder cores, rime shards) and trap-line goods, set in raw ore, are carved into rings and amulets
  (8 patterns, tiers 1–4). Every talisman keeps its trophy's virtue: a fixed first affix whose strength grows with
  mastery over the pattern. Never Common; Reforge keeps the virtue. Hunters and artisans train it, buy trophies, and
  wear or sell talismans, offline too. Goals: Trophy Carver and Worn Virtue, after the Old Boar.
- [x] v0.138.0 — Talismanry 2: Champion Fang (elites) and Tyrant Horn (bosses), two stronger patterns, re-carving
  (gold sink, 3 at most).
- [ ] Talismanry 3: Lodge contracts; patterns from rift embers or festival tokens; fang/horn prices sit near ⅓ of base.
- [x] v0.122.0 — First hours 2: four Greenwood places near town (the Old Lookout, Wayfarer's Cairn, a Hollow Stump,
  Rootgrubber's Wallow), adventurers visiting them, nine new early goals slotted into the guided path (sell, plank,
  lookout, cache, seeds, snare, cairn, rootgrubber, stair) with a new `after` field / GOAL_ORDER, goal-marker spots,
  map pins.
- [x] v0.128.0 — First hours 3: a landmark with a small story in each outer zone: the Drowned Shrine (three days of
  reed-clearing → inscription, a pointer to the fen's standing stones, the keeper's box, then a daily Keeper's
  Blessing) and the Ferryman's Skiff in the Mirefen; the Banked Forge in the Ashen Reach (daily embers: a smith's tale,
  real hints, Forgewarmth, her last blade); the Sleeper in the Snow and his three pages in the Whitewold. Two goals;
  adventurer visits; the 3D Old Lookout is now a real tower.
- [x] v0.139.0 — First hours 4: the Old Beacon (Ashen Reach: rake, Ashwood, a Cinder Core → Ember of the Last Beacon,
  then daily watch-smoke that reads real rifts/colossi) and the Windharp (Whitewold: restring over three days → The
  Homeward Note, then a seasonal tune); seasonal lore/offerings/boons at the landmarks (Cinderwane forge, Stillwhite
  cairn, Greyrun shrine); omens when a rift or colossus comes near (coloured glow, pulsing pin, a lore line, witnesses'
  deeds; read after for a boon, a better one if you helped); adventurers' landmark deeds feed the Chronicle; goal "The
  Last Beacon" after Reading the Embers.
- [x] v0.147.0 — First hours 5: lasting omens; the Stilt Lantern in the far Mirefen. (The green tree by the Old Beacon is
  an Oak Tree gathering node, by design.)
- [x] v0.181.0 — First hours 6: the Bee Tree, a wild hive in a Greenwood pine stand, placed by its nearby nodes
  (`PlaceDef.grove`, world gen step 28) so any region can host one; comb, beeswax when smoked, a first-smoke pouch.
  Next: a clearer voxel model for it, lookout and Rootgrubber on grove-style rules, a cooking use for honeycomb below 14.
- [x] v0.118.0 — Water 2 (owner feedback): the water sheet colours itself by depth from the shore field (clear teal
  shallows → deep, nearly opaque blue), pixel-grid swell bands and twinkling light dashes, darker by night, murky green
  in the Mirefen (RG water field, tint blurred over 3 tiles at zone edges); a wet sandy lakebed under the 3D water
  instead of the 2D blue art (no more blue squares on shore slopes); calmer, less mirror-like surface.
- [x] v0.119.0 — Water 2b: caustic light on the lakebed under clear shallows by day (pixel-grid steps); cold water in the
  Whitewold (pale icy shallows, dark slate deep): the water field is RGBA (B = cold).
- [x] v0.119.1 — Water 2c: the water's light dashes take the sun's colour (warm at dusk and dawn, `glintColor`); open
  water past the map's edge is opaque (no seam where the lakebed ends).
- [x] v0.124.1 — Water 2d: small shallow ponds read as water, not as a pale wash over sand (depth curve reaches deep
  colours sooner, a darker lakebed, softer foam).
- [x] v0.129.1 — Water 2e: the sun's glare on water dimmed (it washed a pond under it out to a pale, icy sheet), bluer
  shallows, softer wash lines, more opaque shallows; the lakebed close to the sand again (no dark/pale checkerboard of
  wet and dry shore tiles at night).
- [ ] Water 3 (v0.230.0: the pools of the Hollow Stair): waterfalls where a
  river drops between heights, if the map ever gets them.
- [x] v0.30.0 — Trapping 2.0: crafted snare kits, crop bait, rare critters and two new brews.
- [x] v0.38.0 — Trapping 3.0: warren raids, Hearthroot Mash sink, rare critter goods demand.
- [ ] Trapping 4.0: Tracker's Draught & Hushwing still rarely trade; raids in offline catch-up?
- [x] v0.33.0 — Cultivation 2.0: plot clicks beat calm critters, Hearthroot stew/rootmend, Granary Orders.
- [x] v0.40.0 — Cultivation 3.0: seasonal Granary calls, Granary in the Chronicle, steadier crop prices.
- [x] v0.50.0 — Economy 5: homesteader arrivals (Frostgourd growers), eaten pies/roasts, loss-dish check, starter
  kits, radiant mote demand; the trap-line test no longer depends on a lucky 10-minute window.
- [ ] Economy 6: Harvest pie may now trade ~3× base (one diag run); starter draughts still ~1/3 of base.
- [x] v0.40.1 — seasons3 Sapgold test seeded (sim RNG is time-seeded; it flaked in CI). Sapgold can still dip early in some realms.

- [x] v0.127.0 — Trade caravans: an ox wagon musters at the gate every ~30 world-minutes, rolls a road to a wild
  zone's far end and back, local raider packs ambush it; adventurers rally as guards, guards share zone-scaled pay and
  goods on arrival, a plundered wagon spills crates (`game/caravans.ts`, runtime-only).
- [x] v0.131.0 — Caravans 2: the Mirefen turn of the caravan rotation runs the outpost road to Sallowmere Stockade and
  puts its cargo on the factor's book (fen goods home, new `caravan goods` sink); telegraphed ambushes (the oxen balk,
  the brush stirs in rings, then the pack rises); a hard-pressed wagon turns back for half pay; the player is paid by a
  fair share (time beside it + damage to its raiders); offline catch-up resolves arrivals and plunders; a caravan
  banner while one is near; an optional "Wagon Guard" goal.
- [x] v0.142.0 — Caravans 3: the player sponsors a caravan to the stockade with a market cargo (fee sink, 80% of sales); far-zoom telegraph rings.
- [ ] Caravans 4: check the mobile banner on short screens; caravans to a second outpost.
- [ ] Zone 5+ beyond the frost (new tier 5 materials) — only after the systems above.
- [x] v0.39.0 — Seasons 3.0: festival flourishes, remembered generosity, Sapgold Bead market fix.
- [ ] Seasons 4.0: Sapgold still near floor for the first ~6h of a season; more flourish styles; visual-check flourishes on mobile.
- [x] v0.207.0 — The ferryman’s box in Skills → Lore. Three restorable airs, illustrated river and a personal encore.
- [x] v0.208.1 — Seven scripted play styles. Filter unfinished ranks and unfound curios, keep focus through live
  refreshes, enlarge phone targets and let Escape dismiss a dialog without losing the panel below.
- [ ] Observe first-time discovery and hint use on a phone before expanding the repertoire. See docs/CODEX_HANDOFF.md.


## Simulation / MMO feel
- [x] v0.45.0 — Parties 2.0: 3–4 member groups, elite hunts paced realm-wide, party loot rolls.
- [x] v0.53.0 — Parties 3.0: rare material rolls, party roles (Warden, Mender, Striker), market self-order fix.
- [x] v0.57.0 — Parties 4.0: groups seek the role they lack (LFM calls, held spot, role invites), balanced groups, role glyphs on name tags.
- [ ] Parties 5.0: visual-check role glyphs and roll toasts; agents respond to player LFM; dungeon groups with roles.

- [x] v0.29.0 — Bonds 2.0: grudge challenges (bouts, gathering races, wagers), loans between friends, player hunting contests.
- [x] v0.42.0 — Bonds 3.0: friends' interest-free loans to the player, guild feuds from cross-guild grudges.
- [x] v0.56.0 — Bonds 4.0: guild feud wagers (5% house cut sink), player-led guild challenges, truces.
- [ ] Bonds 5.0: friends lending items (lent gear unsellable, returned on time), goals for houses/guild halls.
- [ ] Merchants 2.0: player-run corners, a Realm panel listing past corners, rivals breaking each other's corners.
- [ ] Low-tier demand: new agents keep arriving and buy starter goods; tune T1 prices.

## Economy health
- [ ] Rare top-tier goods (Clearsight Philter, some motes) go untraded in some 30-day realms: add steadier demand.
- [x] Seedable Sim/Game RNG (v0.12.1).
- [x] R2.1 bench p95: fixed on main by v0.207.2 (docs/CODEX_HANDOFF.md P4); retested after S3.4 in v0.208.2: tip p95 1.40-1.86 ms against base 1.55-2.24 ms, limit 3 ms.
- [x] Tools: `release.mjs` land and checks go through the REST API (`gh api`), so cloud sessions can open and merge PRs.
- [ ] Tools: `release.mjs land` after a hand rebase of an already pushed release branch pushes without a lease (PUSH FAILED) and keeps the old PR title; detect a stale remote release commit and replace it with a lease, then retitle.
- [ ] Revisit vendor floor faucet (largest faucet in v0.1). (v0.183.0: Economy 9 vendor glut for adventurers' dumps,
  vendor share of gold in ~55% -> ~33%; next: a big-purse gold sink tied to crafting or the works, rich demand for rift
  embers and hushwing, a seeded diag so before/after numbers compare.)

## Quality / tech
- [x] v0.205.1 — Phase 1: restore failure handling, recovery, sync acknowledgements, release checks for the
  current SHA, browser regression checks and the studio handoff (docs/QUALITY.md, docs/CODEX_HANDOFF.md).
- [ ] QA: simulate two devices restoring and saving during a connection loss. Confirm revision ownership,
  recovery after a reload and notices on conflict with real browser contexts and a disposable test server.
- [x] v0.110.1 — Flaky bonds2 duel test seeded (its Game RNG followed the clock); seasons2's 30-min live test gets 60 s.
- [x] v0.124.2 — QA: the qa15 determinism flake was the busy-hours curve reading `new Date()` (ignores a pinned
  `Date.now`): wall-clock reads now go through `Game.wallClock` (online wave, moon). tests/qa22.test.ts.
- [x] Mobile/touch support (v0.27).
- [ ] Touch 2.0: verify on real devices; touch-friendly market order entry; haptics-free sound cues.
- [x] v0.34.2 — Tests: generated world cached per seed (deep copies). Keep each test file well under 60s.
- [x] v0.34.2 — QA on granary orders, gear-order ids, adventurer bags (tests/qa10.test.ts).
- [x] v0.94.0 — Render perf 4 (busy square, 100+ adventurers: render CPU 3.7 → 3.0 ms, worst frame 20 → 14.5 ms):
  matrix sprites are painted from pixel data that the voxel builder reuses (no GPU readback stall when a new look
  appears), palettes are worked out only on a cache miss, voxel lookups skip their key string (identity fast path),
  label widths are measured once. New `npm run prof` (CDP profile of a staged scene) and `custom-2d.png` shots.
- [x] v0.103.0 — Render perf 5a: the per-frame sprite builders (humans, trees, rocks, small decor, monsters, held items)
  are memoized on their arguments through nested maps (`memoArgs`): no key string per call. Fixes the snow pines'
  white tips, lost in v0.94.0 when palettes became lazy (`treePalette`). `npm run prof -- --who <fn>` lists callers.
- [x] v0.104.0 — Render perf 5b: name tags are drawn once into a shelf-packed atlas canvas (by font, colour and text) and
  copied with drawImage (`outlinedText`, `ATLAS`): label work in a busy view ~66 → ~49 ms/s. Separate small canvases
  were tried first and cost as much as the text itself (one upload per source).
- [x] v0.105.0 — Perf 3e (follow-up to v0.100.0): recipe picks from a cached best-first order, known recipes by xp band,
  allocation-free tradeAtPost (belief drift, need records, stale listings, listing facts), order book best bid/ask
  cache and index kept on no expiry, avgPrice memo across steps, festival early-out: simhash unchanged, catch-up ~18%
  faster than v0.102.0. Next (3f): the kill path (rewardAgentKill/addXp/makeItem), merchants.onTrade, guilds.coarse.
- [x] v0.106.0 — Render perf 5c: floating combat/xp numbers and station names come from the name-tag atlas too
  (`outlinedText` gained the outline colour).
- [x] v0.107.0 — Render perf 5d: the scene and everything in it that never moves (terrain chunks, model batches, houses,
  the merged town, water, particle and tuft meshes) keep their matrices (`still()`): three.js no longer recomposes
  ~300 objects every frame (updateMatrixWorld ~14 ms/s → out of the top list).
- [x] v0.115.0 — Render perf 6a: grass tufts thin out in steps on wide views (`tuftZoomK`): at the farthest zoom ~766k →
  ~596k triangles (2226 → 754 tufts), unchanged at usual zooms. `npm run prof -- --zoom <z>`.
- [x] v0.117.0 — Render perf 6b: the ground-mark canvas (re-uploaded every frame) was tagged sRGB, which sends its upload
  down the browser's slow conversion path: it was the frame-rate limit everywhere. Untagged, with the colours decoded
  in its shader (`decodeSrgbMap`): headless far zoom 37 → 130 fps, wilds 61 → 138, busy town 98 → 129.
- [x] v0.214.3 — Render perf 6c / 7c: hitches. Shaders compiled ahead (`three/shaderwarm.ts`), chunks built ahead of the view in a
  3 ms budget, towns raised a few houses a frame; zooming out to 1.25: longest frame 58 -> 13 ms.
- [x] v0.214.2 — Render perf 7a: the canvas over the whole view for ground marks is gone (up to 2794x1231, repainted and sent
  every frame): contact shades are one instanced draw, each other mark sits in a small patch (`three/groundlayer.ts`).
  Adaptive quality judges the middle frame and climbs back. `scripts/realmprof.mjs` measures frames and GPU time.
- [ ] Render perf 7b: measure old against new while another program loads the graphics card (only the ground-layer switch
  was measured there).
- [ ] Render perf 7d: entering the Hollow Stair still holds one frame of about 0.35 s; placing a town (atlas and merge) 5 ms;
  a grass window 3-4 ms.
- [ ] Performance: spatial hash for monsters/agents if counts grow.
- [x] v0.207.2 — R2.1 local p95 follow-up. Keep periodic live scans off far agents, speed up large order edits and
  release unused index entries. Manual retention and phone stress probes in docs/QUALITY.md.
- [x] v0.28.1 — QA on snares, festival tallies, pinch zoom (tests/qa8.test.ts).
- [x] v0.31.2 — QA on purses, ties timers, re-attune guards, trap lines (tests/qa9.test.ts).
- [x] v0.41.4 — QA on granary calls, seasons, raids, season-turn catch-up (tests/qa12.test.ts).
- [ ] Sapgold Bead still slides to its vendor floor within a day for some seeds (7, 42): seasonal-goods sinks.
- [x] v0.51.1 — QA on homesteaders, eaten food, starter kits, goal marker (tests/qa15.test.ts).
- [x] v0.57.1 — Seeded item-id counter (`GameState.idSeq`, `it_<n>` ids): same-seed realms are fully identical.
- [ ] Old-save fixture test once SAVE_VERSION is bumped the first time.
- [x] (v0.220.0) `migrate` repairs a damaged market or mailbox (today the readers tolerate it).
- [ ] Tests: pins that hash a long session (s33-save, s33b-save, s34-save, s34b-save and the qa_* whole-save shapes) pass on GitHub today; move them to pinZone()/coarse() (tests/tzpin.ts) when one next fails there.
- [ ] Tests: about 35 test files compare two sessions of one seed without holding g.wallClock (list: git grep -l "same seed\|determinis" -- tests, minus those with wallClock, useFakeTimers or pinZone); hold it when one is next touched.

## Done
- [x] v0.28 — Trapping: warrens in every zone, real-time snares, critter goods feeding alchemy/cooking, agent trap lines.
- [x] v0.27 — Touch play: tap/drag/pinch/long-press, phone bottom-sheet panels, compact HUD.
- [x] v0.26 — Seasons 2.0: season-opening festivals with realm offerings, seasonal tonic demand, restless gold tuned.
- [x] v0.25 — Seasons: four 3-day world-time seasons (boosted harvest, restless monster family, seasonal finds + tonics), agent reactions.
- [x] v0.24 — Callings drift (agents change calling from where their gold comes from) and merchant corners on T1–T3 materials.
- [x] v0.23 — Cultivation: Tilled Field (player + shared plots), 4 real-time crops, seeds at General Goods, 3 crop recipes; agents farm.
- [x] v0.22.1 — QA on attunements, bonds, guild halls/contest; guild tags resolved per adventurer (name clash fixed).
- [x] v0.22 — Guilds 2.0: hall upgrades (4 lines × 3, ledger `guildhall`), weekly Guild Contest with laurels, donations.
- [x] v0.21 — Bonds: agent opinion maps (friends/rivals/player), greetings, gifts, rival undercuts, saving goals (ledger `commissions`).
- [x] v0.20 — Attunements: per-weapon-family 3×2 trees (18 nodes), points from combat level, re-attune gold sink.
- [x] v0.19.1 — QA on vault crafting, checkpoints, biomes, contracts 2.0; agents and broken gear.
- [x] v0.19 — Contracts 2.0: patron reputation tiers, personal commissions (T2–T4 goods, draughts), weekly Grand Contract.
- [x] v0.18 — Hollow Stair biomes (7) + modifiers (7) every 5 depths, checkpoints and a start-depth choice.
- [x] v0.17.1 — QA on guilds, potion quick-slot, long sims; damaged guild saves repaired.
- [x] v0.17 — Vault QoL: town stations draw inputs from the Vault, renamable chambers, drag & drop.
- [x] v0.16 — Guilds: agent-founded guilds with tags, banks, [Guild] chat, Realm › Guilds board; the player can join or found one.
- [x] v0.15.1 — QA on durability/uniques/world bosses (5 fixes).
- [x] v0.12.1 — QA + seedable RNG; catch-up while delving fixed.
- [x] v0.15 — 7 new onboarding goals, potion quick-slot (E), Thornveil Draught + Heartbeat Cordial (heartstone reagent).
- [x] v0.14 — Scheduled world bosses (4 colossi, telegraphed attacks, agents + parties converge, contributor loot + Heartstone).
- [x] v0.13 — Uniques (9, one power each) and 3 item sets with 2-piece/full bonuses; rare drops from elites, delves, rifts.
- [x] v0.12 — Gear durability (wear on death/hits/kills, Broken = no stats) and Repair all at General Goods; agents repair too (ledger `repair`).
- [x] v0.11 — Enchanting: Runestone Circle, disenchant into motes, temper/reforge/inscribe/ascend; agents enchant.
- [x] v0.10 — Economy history charts (Realm › Economy) and the Realm Chronicle news feed.
- [x] v0.9 — The Hollow Stair: endless instanced dungeon floors, wardens, depth-scaled chests, delve leaderboard.
- [x] v0.8 — Adventurer parties: group hunting, elite judgement, [Party] chat, player invites + party frame.
- [x] v0.7 — Herbalism + Alchemy: herb patches per zone, Alembic, healing draughts and timed tonics; agents use them.
- [x] v0.6.1 — Quiet ground near T1 nodes/town gate, coarse offline rifts, market input guards.
- [x] v0.6 — Adventurer profiles (levels, gear, purse bracket, activity, recent deeds) and whispers with replies.
- [x] v0.5.1 — QA: scenario + 30-day economy tests; fixed NaN beliefs, agents in walls, buy rounding leak, ledger gaps.
- [x] v0.5 — Elite monsters: 4% titled champions with 1–2 of 6 modifiers, aura, better loot, announcements.
- [x] v0.4 — Contract Board: townsfolk requests for T1–T2 goods (gold+XP), agents fulfil them too (ledger `contracts`).
- [x] v0.3 — Procedural WebAudio sfx (toggle + volume in Settings) and cryptic new-version banner.
- [x] v0.2 — Vault (town stash): 40-slot chambers, up to 5, unlocked with gold (sink: ledger `vault`).
- [x] v0.1 — world, town, 7 skills, combat with 4 techniques, loot with affixes/rarities, crafting, order-book market,
      gear listings, ~60–90 simulated adventurers with sessions/chat/trading, rifts, goals, offline catch-up,
      save/export.
- [x] v0.36.0 — Guilds 3.0: Guild Hall, shared guild quests, world boss crowns, long-name ellipsis.
- [x] v0.99.0 — Guilds 4.0 (part): guild charters (3-task chains) raced by a rival guild.
- [ ] Guilds 5.0: Guild Hall interior; visual-check the charter card (desktop + mobile); agents-only charter races.
  Nearly done on branch feat/guilds4 (quest chains + guild races, tests/guilds4.test.ts green alone): rebased on
  v0.50.0 it breaks qa14 "offline catch-up with the player in a party" and econ5 "9-day realm" — find why, then ship.
- [x] Agents value durability (v0.19.1): skip broken listings, vendor broken gear, (broken) tag in market.
- [ ] Test speed: long catch-up tests (guilds2 old saves, qa4 guilds over time, economy 30 days, qa7 40 days) time
  out under load; shorten their simulated spans or speed up catchUp.
- [x] v0.151.2 Polish: aria-labels on the icon-only menubar buttons (touch never shows `title`); a full phone pass over every
  dialog with the `ui` view.
- [ ] Polish: add the remaining station windows (contracts, forge, runestone, field, delve) to the phone shot set; ~~finger-size realm-table name links on touch~~ (v0.197.1: name rows are finger-high on touch); ~~a touch way to see the XP tooltip~~ (v0.177.0: the skills panel shows % to next level in plain view; tap shows tooltips); ~~XP per hour in the skill tooltip~~ (v0.197.1: recent XP per hour and time to the next level); ~~time left on Urgent orders in the Contract Board header~~ (v0.197.1: the header sums up urgent notices and their time left).
- [x] v0.199.2 Polish: a tap on a skill row pins it to the health frame (tap again to unpin; session only, not saved).
- [x] v0.205.2 Polish: move the latest toast above phone sheets, including a stacked pair.
- [ ] Tooling: add the remaining station windows to the phone shot set (`scripts/shot.mjs`).
- [ ] UI follow-ups (v0.185.0): (v0.223.0: the event banners have their hint) purpose hints on
  town props, tune the faded chat strip's opacity on bright ground, a shot of the open phone menu sheet.
- [x] (v0.207.4, Sound 7) (critics 2026-12-20, must-have, editor) Q8: a 'solve' sound cue and a toast or flourish when the week's riddle is solved (the player's and an adventurer's).
- [x] (v0.223.0) (critics 2026-12-20, must-have, arpg) Quest chase uniques missed on their one chest go to an "owed" list in `quests.pity`; later chase chests or a bounty's rare roll can pay one.
- [x] (v0.212.0) The Keeping Pool, a place for the middle levels (docs/design/keeping-pool.md).
- [ ] Leapers: every leaper slides off a player who stands still, as a place's own foe does (it may move the simhash).
- [x] (v0.220.0) The Keeping Pool, look: at night in 3D the water beside a lantern reads as a brown disc, not a black hole (technical-artist).
- [ ] The Keeping Pool, next: adventurers use it (moves the simhash, needs a coarse offline version); a `REALM2_PLACES` row; an Ashen Reach pool with its own bundles.
- [x] (v0.220.0) QA 13 follow-up: a rival who leaves the realm during a contest ends it silently (`Ties.onLeave`): give it a line. (v0.214.0: festivals and contests are in the welcome-back report.)
- [ ] QA 13 follow-up (homestead owner): the stall's "sold while you were away" line lives in memory only; a reload before the first tick loses it (the gold is safe).
- [ ] (critics 2026-12-20, editor) Content lane: solo middle levels (bands t2/t3) until Realm 2.0 has a playable gate; land B stays at its pair.
- [ ] (critics 2026-12-20, arpg) Reedback Snapper: shut the shell on health lost per cycle (or blows at least 2 s apart), not every third blow; Gristlejaw gets one signature drop before R1.3 places it.
- [x] (v0.220.0) (critics 2026-12-20, arpg) Bounties: pay and rarity weighted by the target's affix; a t4 band for the frost zone. (editor: no more bookkeeping rules; a short tale on the card from the claimer.)
- [x] (v0.220.0) (critics 2026-12-20, sim) Chat 8: an online seller answers a buyer's "bargain" thanks once (own side rng, behind BUY_AGENT_GAP).
- [x] (v0.212.0) (critics 2026-12-20, editor) The pinned skill on the health frame is saved in settings (survives a reload).
- [x] v0.205.2 Polish (shots 2026-12-20): fit the phone quest card under the minimap and fade complete labels at the viewport edge.
- [ ] (QA, v0.218) Cuttings chain: Undercroft tonic and stew stall after 2-3 days of catch-up, ~20 unfilled bids each; the tonic's cap (`UNDERCROFT_CAP`, 322g) is under what its rimebell makes it cost (200-230g for one worth 62). Another herb or a higher worth (game-designer; check more seeds first).
- [ ] Notices: a few words on a bounty's card hinting that a harder affix has a better spoil (ui-ux-designer).
- [x] (v0.228.0) Graphics: audit the other unlit ground marks for a glow at night in 3D (`render/nightink.ts`).
- [x] (v0.228.1) (QA, v0.228.0) Old Rootgrubber's first hoard was lost by a reload before the pickup: the sure weapon goes into the bags, or the mail (its gold still lies on the ground).
- [x] (v0.227.0) The first lands (docs/design/first-lands.md): fights by size near the town, twelve places, three people outside the walls, four quests.
- [ ] First lands, next: the other six quests of the plan; what its "Watch after release" list shows; the lake's far bank.
- [ ] First lands (QA): goods given by a place have no ledger line; the solo game also gives the new first-Rootgrubber reward (src/game/places.ts), decide whether it should.
- [x] (v0.229.0) Monster lore, release B: goods, favoured gear and carried uniques by kind, hearsay (docs/design/monster-lore.md).
- [ ] Beast drops: read a week of play data (hours by kind, essence price, Undertooth sales) before another change of the rows; the bench is a coarse sieve, use at least eight fresh seeds.
- [x] (v0.229.1) Company on the shared realm (docs/design/realm-parties.md), built and closed.
- [ ] Company: open it. Before: the pay gate of §2.5 run again with the one-party rule; a look on screen at the named beast and the board slate, the wardens' card in 2D; a stranger's scratch cuts a pair from 1.30 to 0.60 each (decide); at level 8 only 0-2 of ten have a reason to come.
