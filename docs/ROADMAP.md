# Roadmap (spoilers!)

What is left to do; `docs/OWNER.md` says what matters most. Pick from the top of a section, keep slices small, add ideas at
the bottom of the right section. An item that ships is deleted here (the DEVLOG tells it); what is left of it stays as an
open line. Older shipped items: `docs/archive/roadmap-done.md`. Some lines are old: measure again before you plan on one.

## Next up (high value)
- [ ] The menus' second look ("The Cut", `docs/design/menus-cut.md`): the owner's first impression; a long evening of play in them (tired eyes, night);
  a pass by keyboard alone; the list "Open after the first release" at the foot of that page.
- [ ] The Marchbook (`docs/design/wiki2.md`; release 1 shipped in v0.258.0, release 2 in v0.261.0). Release 3: "What can I make?" with a
  shopping list down to raw goods; price history (the Trading Post keeps two whole hours: a day needs a saved figure); a goal pinned from a trade's level
  table; comparing two pieces, affix pages, pinned notes. Never tried: a long realm session, a real phone, a pass with the keyboard alone.
- [ ] The capstone (`pt_capstone`, the wild lot): sells at 71-74 against a worth of 130 and 77 % / 1 % go to the shop (realm, seeds 1 / 2) even at a rate of 0.0015:
  accepted for release 1. Give it a second use before raising its rate; about 23 goods a seed are over the 40 % line, so look at the glut as a whole.
- [ ] The wild, release 2 (docs/design/wild2.md, last chapter; stubs on `feat/n-world-r2`, local, 28ed5496, never pushed: do not delete). Comes after the
  menus. A hunter's review of release 1 (3.5/5): "livelier, not a destination". Wild haunts within 14 tiles of the road: Scorchwell-Slagwatch
  13 of 64, Hollin Cross-Scorchwell 6 of 58, Brindlehollow-Hollin Cross 2 of 91, Gullwick-Beaconhold and Sallowmere-its Stockade none. In this order:
  1. The posted hunt: done. Left: in solo whoever wounded a beast and lost is still paid when another kills it later (mended on the realm; solo's hash would move);
  a hare's spot can be 30 tiles from a hub; what the critics say of it once played.
  2. The Filchbrock's find and its second hole: done. Left: a try on a live server; an archer alone never gets its find (0 %, since release 1), one with a sword 11 % against two holes.
  3. The Slagyoke: done (what it was specced from, the local branch `feat/n-world-r2`, is no longer needed for it). Left: a posted hunt for it (a new row in `HUNT_WAYS` reshuffles the slots, so the postings already up);
  dodging a run saves a swordsman only 9 points of life (`MISS_DOWN`), the tree is the reward; seen in motion on a live realm. 4. The Three-Door Sett and the Miscounted Row: done. Left: a try by two pages on one live server; the site picker knows no side,
  so neither stands towards an empty road; a woken Cairnback pulled over 13 tiles away heals whole; a fit player idling by keeps a beast up and the act shut; another's card does not show that one is up;
  the tenant is easy for a 20 (24 of 24, 3-4.5 s); the row's card needs "More" at 1280 once its rows carry a reason.
- [ ] Low by 3D night still: the golem (edge 10; more light does not help, its outline only rises to the ash's tone: an edge drawn at night only). The snowheaver by DAY (edge 8.7, 52 % lost).
- [ ] Realm words: `q_bread_bristles` still says "the Greenwood", shut on the realm for now. "Briarholt" and "the Briarholt" both occur (`landLabel`, `goalmarker.ts`).
- [ ] Menus, left of v0.266.1 (the book's gap beside the box is closed). At 1280 a table of makings beside the box leaves out Item level.
  Not tried: interface scale 125 %, a real screen reader, stations other than the forge, book pages other than goods.
- [ ] Tests near their limit on a loaded machine: `wild-pilfer` (line 273, 30 s; timed out once in five agents' company), `works` (offline masons), `seasons` (catch-up over several), `wikilistgoods` (15 ms for the list of goods).
- [ ] Items 2: bring the solo processor cost down before waves 3-4 go in. `feat/n26-bookcpu` (2d88e7ca, pushed, not released): exact (all three hashes equal), `wantWares` 10-15 % and `aimRow` 20 % cheaper a call,
  no gain shown on a whole catch-up (busy machine). No hot spot is left in the book. Measure it on a quiet machine, 3 seeds x 3 runs in turn, then release or drop; `driftBeliefs` (5 %) grows with the goods.
- [ ] Items 2: measure the adventurers' craft xp over a longer run (lower in short ones since wave 2).
- [ ] Items 2, waves 3-4 (`feat/j-items3`, quests and texts joined), after a panel has seen wave 2 played. Still open there: realm coin x1.042 on one seed (limit 1.05: run more), processor not
  measured side by side, 53 of 169 realm rows never made; the tests named in `.claude/rules/simulation.md` "What breaks from afar" not run.
- [ ] Potters (`feat/i-potters`, local, C:/dev/wt-i-potters, b5f52242): built, seed 7 fails a normal test, no QA. To settle: eel falls to a
  third of its worth, potters out-earn other crafts, the audit relaxed in `tests/band-kit.ts` may hide a fault, a player
  potter's hourly wage unmeasured, a realm of 200 with bodies not run.
- [ ] Willows and heath birches never grow on the realm (`src/game/realm/chunk.ts`, `decorOf`).
- [ ] Nobody has listened to the sounds of v0.231, v0.241 and v0.244 (local session, or the owner's word).
- [ ] Own work, blows, purse and honours heard (v0.255.1, two slices): a listen (does a long dig or batch tire? is the purse pleasant?); a try on a real phone.
- [ ] Sound, next in worth: `levelup` cannot tell a tenth level passed within one gain (the event names only the level reached); `kill`, `coin` and `loot` fall on the same instant, so the purse, about 5 dB softer than the kill, may be lost under it (not measured).
- [ ] `feat/e-restart` (local, eef6db98): the restart bench compares by the stop's own state; test-only, never released.
- [ ] Look 3 (docs/design/look3.md): S1, N1, S2, P1, G1, G2 shipped with their judgement. Dusk and dawn in the wild done; what still melts there: the 3D fen at dusk is dark brown on brown (the herb, not the husk any more), small drops and ore on the fen in 2D, copper rock at 3D dawn, pale rock on the high rock and snow. Boulders in three shapes, larger near a mountain's foot, and reeds in three kinds done, drawing only. Left: the veil's edge is square on a mountain; boulders the world lays side by side still make short rows (world gen).
- [ ] Eight realm rows of the item book's wave 1 are never made.
- [ ] (spec: docs/design/hands2.md, measured, not greenlit: read its Producer's note first; it covers the next two lines too) (critics 2026-12-23, must-have; game-designer then gameplay-programmer) Scarcity draws hands in solo too: 39-49 of 152 goods sit above 2.7x base and as many under 0.45x after 3 days; the big realm's rule (work goes where goods are dear, `sim.ts` `gatherSkill` and the hunt's pick) only runs with `folk`. Several seeds, economy gate; moves the simhash.
- [ ] (critics 2026-12-23; game-designer) Purses inflate: 13.7M gold in against 6.5M out over 72 h (seed 7), the median purse 1.1k at 6 h, 18.4k at 72 h. Try a steeper upkeep above about 10k.
- [ ] Monster lore (docs/design/monster-lore.md): release A (the hunter's notes) shipped in v0.226.0; release B (drop tables, favoured gear, carried uniques, hearsay) after A is live, through its gate (§4.5).
- [ ] **Owner request (2026-12-19): quests and a questbook after the intro goals** (spec: docs/design/quests.md;
  panel REWORK x4, must-haves answered in its "Critics" section; Producer to decide). Some quests complicated with
  clear clues (riddles), some complicated and multi-step across systems (chains), plus rotating notices. Phase 1 =
  chapter 1 (C4, R1, R2, C1); phase 2 after it ships and a critics playtest.
  - [ ] Q7 follow-up: vendor gold leaned 3-9% lower on three seeds with bounties (within the drift of a control run); watch it in the next balance pass.
  - [ ] Q7 follow-up: the catch-up skips a held slot even after the hold expired, so a second absence ending in the same slot never claims it offline; fixing it moves the simhash.
  - [ ] Quest chat, second step: `QUEST_CLAIM_EXTRA` (a title, keepsake or unique just paid) in place of some claim lines; a small guard against repeats; the `step` and `ready` lines if the channel has room.
  - [ ] Quests: let `q_drowned_asks` and `q_threefold` answer a wrong place too (`guess`), once their `miss.place` lines are rewritten to be read anywhere.
  - [ ] Server S3: when a raid pays each defender through `withActor`, check that the `raid` act goes with it.
  - [ ] Server: play "Smoke First" and "The Half-Cut Notch" by real clicks once the realm has their places.
  - [ ] Server: post the Long Round once the chunked realm has Scorchwell and its caravans.
  - [ ] Questbook: should Available leave the notices to their own tab (quests3.md H9)? Ask after players have used the new tab.
  - [ ] Q11b follow-up (game-designer rules): the round's card gives no price hint for a sigil it asks for; a bid near worth never fills (QA: 1.2x never, 1.5x 22 of 50 weeks, 1.8x always).
  - [ ] Q11b follow-up: the ruins hover "back in Nh" may put riddle solvers off clicking.
  - [ ] Quests (game-designer): should the Long Round's card hint at what its sigil costs at the Trading Post?
  - [ ] Quests: watch how many players open the second hint of The Door Below the Door before its last step; if most do, start an errand's clock at the step the hints are for.
  - [ ] Quests: the Journal's "Owed to you" could say from which level a chest can pay (QA Q11c).
  - [ ] Q9 (phase 2) chapter 2 (narrative-designer, then world-builder): R3, R4, R5, C5, C2, C3, rites, riddle
    templates, ~60 chat lines, the Stair flagstone prop.
  - [ ] Q10b follow-up: chunked realm: authored quests are offered only near awake places, and C1 has no factor to finish with there.
  - [ ] Q10b follow-up: chunked realm: riddle seekers need road trips (R2).
  - [ ] Q10b follow-up, QA not covered: two live clients (the server takes one player at a time), a real phone.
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
  - [ ] ML4 follow-ups: (v0.228.1: measured again, slate does reach the fence: 8 of 8 seeds in 3 days away; no mason is Stonewright 15 on the first day, and 30 live minutes on one seed laid none, cause unknown); seed 4242 starts no hauler trip in 10 minutes (cause unknown). (v0.228.0: the fence's wire and the mill-race's looks.)
  - [ ] Economy (game-designer): miretan leather hardly trades (3-20 lots in 30 days on v0.223.0, sometimes none): the hands that cure it use it themselves.
  - [ ] Residents, follow-ups: patrons do not take notices by hand (needs an op); the wardens' red crests look like toy soldiers (plain steel); too many objects with feelings in the lines; Sabeth in the Trading Post goal; `worn again` marks untested; no line when `MARK_LINES` lacks one; a Waystone course finished that day is forgotten after a restart.
  - [ ] **ON HOLD (owner, 2026-12-22): do not start before the owner has tried the starting town.** Town slice D: the other towns, one at a time (towns.md, decisions.md D1-D7); the first ticket is a crowd per hub.
  - [ ] Talk and rest, follow-ups: still short, the pools of croft guests, curios and feast lines, talks of a beaten rival, adventurers' own kiln firings; at Dusk the smith's hammer can cover a supper guest's face in 2D; seats at night by the linen and sawyers' benches not looked at.
  - [ ] Falls, follow-up: an adventurer struck down from above 45% health does not fall on the realm, other players never do (the page cannot tell a death from a leaving: the wire could say it). The ember skulk is dark on the ash at night, the stalker pale on snow by day: a lit edge.
  - [ ] Realm, low priority: on seed 2 the river covers the croft gate (13,42 from the hub), so no path home. Every realm runs on seed 1122, where it is fine; `tests/townwalk.test.ts` keeps it as `it.fails`.
  - [ ] ML3 slice 2 follow-ups (QA): (v0.223.0: both kept for the Stair by those who go deep; every cutting raised; brewers wait out a glut); watch the rimebell price (3.4x worth on two seeds, 2.6x before); open the demand on the shared realm with its Stair.
- [ ] (v0.221.1: worn gear as rows; v0.225.0: beliefs, vend and spec as rows, 3.8 kB raw an adventurer; v0.228.1: the price series as rows; v0.230.0: adventurers' orders as rows; next: deeds 8.8% of the packed save, xp 5.5%, bags 4.3%) Save diet 2 (engine-programmer): a compact item format (affix pairs, zero fields left out, rounded durability)
  to bring an adventurer under 3 kB (now ~5.1 k, gear 2.2 k); round live trade times in the save; a committed
  fixture test with a real packed v0.159.1 save; time-aware middle labels on the thinned economy charts; live-ops:
  the play-data market digest now covers ~2 h of trades.
- [ ] **Home server S1** (owner said go, 2026-12-16; docs/SERVER.md "Stages"; after the FIRST item and Scale 3):
  `server/` (Node, `vite build --ssr`, `ws` only) serving the client build, `/api`, `/ws`; invite keys; data folder
  (atomic gzip writes, versions, nightly backups); player reports and play data to the server, forwarded as encoded
  GitHub issues; `/status`; pull-based updater with rollback; `server/setup` (Windows and Linux). Tests with an
  in-process server (bad key, rate limit, atomic writes, update rollback). Spec first: docs/design/server-s1.md.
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
- [ ] **NOW tickets N1-N7** (population2.md §13 plus its panel must-haves; these come before other content picks):
  N1 Party 2.0 core (gameplay) [x] v0.162.0 · N2 invite and party frame, phone-first (ui-ux) [x] v0.162.0 (minimal) · N3 shared goals and formation ·
  N4 rewards, saved party, partymate memory · N5 chat bank 1 (narrative, ~300 lines) [x] v0.162.0 · N6 chat director (threads from
  real causes, caps, chat tabs and density setting) · N7 Needs v1 on the contracts board [x] v0.166.0.
- [ ] Realm 2.0 R1, Map 2.0 (R1.0 done v0.164.0: `RealmConfig`, `WorldLike`, audit in docs/design/r1-audit.md; R1.5+ next; gate at R1.5, see map2's panel): macro layout + lazy deterministic chunks,
  hierarchical pathfinding, chunk loading in the client (3D and 2D), the world map for a big world. Solo unchanged.
  R1.1 is rebuilt geography first (owner direction 2026-12-19: a real world; the land-first plan of realm2/r11-base
  read as a designed grid), in three passes:
- [ ] Realm 2.0 content lane (world-builder + technical-artist, ~2 kinds a night): the signature monster and regional
  elite of each launch land (map2 §2.12), A, C and E first (before the R1.5 gate), then B, D, G and the frontier stub H.
  (This item fell out of the ROADMAP in v0.172.1's R1.1 rewrite; restored with land C.)
- [ ] Realm 2.0 specs still to write (game-designer): threshold works and the opening order of the unwoven lands; beacon
  lighting and the frontier; the economy across hubs (distance-priced factors, hub-bound orders, the haul-margin diag);
  residents and escorts (with population2 N7 and R2.5).
- [ ] technical-artist: the beacon chain on the world map (after R1.8); a moving 3D threshold haze (v0.186.0 paints a
  static veil on unwoven ground).
- [ ] Realm 2.0 R2, Population 2.0: compact adventurers (< 3 kB), simulation level of detail, pace governor,
  density test, budget tests at 16,000 adventurers.
  - [ ] R2-live 2: adventurers' parties, with players too.
  - [ ] R2-live 2: rifts and bosses at their lairs.
  - [ ] R2-live 2: season turns and feasts.
  - [ ] R2-live 2: hubs beyond the capital as homes, once they have a market or factor (every hub has a Factor's Post since v0.211.0).
  - [ ] R2-live 2: a richer adventurer profile card on the page.
  - [ ] R2-live: the state document's save (1.6-2 MB) is a hitch of tens of ms once a minute (R2.8's shards); trade is by courier (later: at a counter only); levels run 1-68 from the first day (no pace governor).
- [ ] Home server S2: the realm runs on the server (authoritative `Game` in Node, big config); the client becomes a
  view (intents, nearby state, interpolation, predicted movement); one player first.
  - [ ] S2.4 (the rest; v0.211.0: the capital has its vendor, Contract Board, runestones, ledger and field, every hub a Contract Board and a Factor's Post): a
    vendor station in the realm's hubs (world-builder: vendor ops answer `range` there); the market's history as a
    window in the mirror once R2's adventurers trade; binary frames only if measurements ask.
  - [ ] S2.4 follow-up: S2.3 ops taking a plain `id` (`setOnShelf`, `plant`, `storeMat`, ...) move to the `mat` / fixed-list argument kinds.
  - [ ] S2.4 follow-up: `freeSeat` (`src/game/socialops.ts`) also clears `Parties.saidNo` / `snubbed` for the next player (S3).
  - [ ] S2.4 follow-up: watch the mirror's bytes per player in `/status` at R2 scale (send only the player's guild and the standings if it jumps).
- [ ] Home server S3: the shared realm (several players in `Game`, interest management, critics on what players see).
  (spec: docs/design/server-s3.md; panel 2026-12-19: sim 4, editor 4, newcomer 3 REWORK → must-haves folded in.)
  S3.1a-S3.5 run on the solo map in tests (can start now, never the same night as an R2 ticket on the same files);
  S3.6+ after S2.3; S3.11 on the server after R2.9. Simhash pinned on every ticket; the solo save never changes.
  - [ ] S3.1b follow-up (on main already): on the S2 server a delve `pending` or a quest WATCH can carry over from one character to the next through `swapPlayer`.
  - [ ] S3.1b follow-up (QA): tests/attune2 "tiers 4 and 5..." and tests/qa6 "level thresholds..." build a different Game state on every run (unseeded randomness in their set-up): pin them.
  - [ ] Crofts on the realm, later: a lane from the south gate, so adventurers visit on foot, stay the night and barter at the stall.
  - [ ] Crofts on the realm, later: buying at another player's gate stall.
  - [ ] Crofts on the realm, later: looking in on the croft of a player who is away.
  - [ ] Crofts on the realm: a forward jump of the server's clock fills the hive (12 combs) and the coop again each time. A clock that ignores jumps must be sent to the pages too (they show ripeness by their own), and still count a sleeping machine.
  - [ ] S3.5: goal and lore-shelf checks that read `homestead` or `works.mine`.
  - [ ] S3.5: the 'tusk' trophy (homestead.ts trophyEarned) reads s.places; read the owner's own places when homestead moves into PlayerWorld.
  - [ ] S3.6 (engine), in four parts ("Build plan S3.6" §2): S3.6a documents and refs; S3.6b seats; S3.6c housekeeping; S3.6d load.
  - [ ] S3.6b follow-up: a newcomer whose socket drops mid-check can still cost an idle player their seat.
  - [ ] S3.6c also: `/status` counts the players put out.
  - [ ] S3.6d (engine): scripts/realmload.ts with 16 clients, idle monster stepping, staggered sends, roster loops if the profile says so.
  - [ ] S3.6d also: measure with the full warm-up (scripts/realmsoak.ts starts cold: its p95 is chunk making, not players).
  - [ ] Other players: their card on a click, the outlined plate and its legend (server-s3.md §4.1, S3.13a).
  - [ ] S3.7: playerPlaces caches om once per actor; add resetPlayerPlaces(g) and call it when sites.places arrives.
  - [ ] S3.7 also: works and season per viewer; ops for a contest's and a loan's buttons ("Build plan S3.5" §8).
  - [ ] S3.7: rift and world boss toasts reach only the keeper, not players (older than S3.5; QA S3.5a).
  - [ ] S3.12 QA: a real Stair run with several players.
  - [ ] S3.6 also: each character its own ref, which ends one player's login dropping another's role Needs; the split of works, season, rivalry and favor between the two documents ("Build plan S3.5" §8).
  - [ ] S3.6 also: a player who leaves during a hunting contest and returns after its end has it called off; decide whether a leave settles it ("Build plan S3.5", Risks).
  - [ ] S3.6: the join must replace a list found where season, rivalry or favor should be a record (QA S3.5a).
  - [ ] S3.8 (engine + gameplay): the transfer journal and the Exchange (escrow, 3 s lock, taxed gold); dupe suite.
  - [ ] S3.8 also: the journal covers a crash between the realm's save and the player's (a fill could pay twice or never).
  - [ ] S3.8 also: a last window, folders put together by hand ("Build plan S3.6" §3, 2).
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

## Performance, adventurers, map (older follow-ups)
- [ ] Perf 3k: profile 3D on a machine with a GPU (cloud containers render 3D in software); the mend channel's disc +
  ring as batches; skip the ground-layer upload on frames with no ground marks (texSubImage2D ~3% of a busy 3D frame).
- [ ] Population 4: cap ~200 once a 3D busy view with 160 online holds 60 fps on a mid laptop (spatial hash, Perf 3g).
  Measure it with `npm run prof -- --scene busy --cpu 4` (CDP 4× CPU throttle, ~a mid laptop): v0.121 gives 41.7 fps,
  render 18.3 ms, update 1.9 ms (102 online, quality 3). The render cost is spread thin (2D label overlay ~25%:
  drawImage, flushLabels, outlinedText, textW; sprite memo lookups; instance upkeep; three's setProgram): cap the names
  drawn in a crowd, skip memo lookups for agents whose look did not change, fewer program switches.
- [ ] Adventurers × map 10: a hover tint for stall lookers; growers ask the player for a seed kind they lack; measure
  offline swap rates in balance.ts; the caravans guard-pay test floor scaled by the escort share (not seed-picked).
- [ ] Seasons3 Sapgold run is bimodal (~0.4× or ~1.35× base) over pins: steadier seasonal demand.
- [ ] Monsters 8: monster gold rose ~7% with the outer nesters (catch-up kills them fast): check the faucet; a second
  sink for Siltcoil Skins (they trade at ~35% of base); the smoke bank decal reads pale at night.
- [ ] Monsters 5.3: hurlers in the offline catch-up kills (like the nesters); adventurers step to the open side of a
  split lane; a crack/burst effect where the boulder splits.
- [ ] Map: a larger world with new zones and landmarks (world gen may change; content IDs never).
- [ ] Outpost 2 ticket 4 follow-ups: a 3D ring decal for the axle; sponsors may pick Scorchwell; a 7-day balance run
  with Scorchwell found (purse and `m` curves); restock counts in the realm economy panel.
- [ ] Outpost 2, next: haulers take Notice Board deliveries or escort Scorchwell
  caravans; a `haul` play-data counter; the purse in the realm economy panel; a diag check of the drift band;
  the Notice Board fires from `mNow` > 1.35; Quartermaster; a phone layout for the counter panel; a goal tied to
  finding Scorchwell; the open panel refreshes the drift live; a per-day payout cap? well steam thicker at night.
- [ ] Outpost 2 (spec: docs/design/outpost2.md, greenlit 2026-12-16; first slice: place, factor, drift, purse, haulers): a second outpost (Ashen Reach or Whitewold edge); caravans between settlements (escort events);
  outpost-only goods or a notice board; the factor's prices drifting from town's (haulers profit).
- [ ] Landmarks 5: visual-check vigil-keepers at a ring in 3D/2D; ruin walks in the offline catch-up.

## Parked (do not start until the owner says so)
- The other towns: styles settled in `docs/design/town/towns.md`, waiting for the owner to try the starting town.

## Polish: graphics, UI/UX, general look (every session)
- [ ] First half hour, left out: the Hollow Stair's advice looks at the Combat level only, not at the gear worn; the names of the lands reached (no save
  field records them).
- [ ] (critics) The factor lane as a market signal: offline hauls scale with eligible haulers and a lane cap; a
  Notice Board line when the drift passes 0.85 / 1.2; wounded adventurers near Scorchwell detour to the Steaming Well.
- [ ] Phones: check 3D performance on a real phone (adaptive quality both ways) and pinch zoom.
- [ ] Kilncraft follow-up: the walk to the realm's nearest blue clay (a Combat 12 dies on it: 2 of 2); thin goods; the next aims (skills-next.md §6); `placeOrder` lifting a bid under 0.1 without charging it (game/market.ts).
- [ ] First half hour follow-up: place names and arrows cross buildings; a beast fight at level 2 that is less tight.
- [ ] Sound 8-9 follow-up: a listen, creature calls first, then the ox bell and the kiln's rising and falling notes; a try on a real phone. (Done in Sound 9: caravans, roadside fires, building sites, a lighter set on phones.)
- [ ] Sound 7 follow-up: listen to it in a local session (levels set by offline peak rendering); mirror the riddle's first solver to server clients.
- [ ] Listen to `questBell`, `questSolve` and `questSolveFar` on speakers and a phone (G3 may be thin on small speakers).
- [ ] Sound 6 follow-up: a page-turn for the book's tabs.
- [ ] Sound 6: a listen (add the quest cues: taken, step, done, claimed, hint, bounty bells) in a local session (all Sound 4-5 levels were set by numbers); cloud shadows drifting over the
  ground (technical artist) so the wind gusts can follow them; rain on the 3D view (streaks, darker light) to match
  the drizzle heard; a guest's song could pick up the town's favourite phrase; footfall echo under the Hollow Stair.
- [ ] Big realm: ragged seams between land shades (straight seams between grass shades today).
- [ ] Big realm: shore foam is missing for about 5 s after arriving (also on main before Look 3).
- [ ] Polish: a far-road caravan that turned back says "goods are in town" at the gate (solo text; re-pin s34c-save on purpose).
- [ ] Phone, landscape: the rift and boss banners cover each other when both are up, and the caravan's overlaps them by 14 px.

## Content
- [ ] Dungeon 6.0: more high-smithing agents or another cobalt/star bar source (sigils still swing); visual-check companions in 3D.

- [ ] Contracts 8.0: rivals' gatherings compete for guests; visual-check the sponsor row on mobile; tune agent sponsor rate.
- [ ] Attunements 3.0: agents re-attune when they change weapon/calling; gathering tool durability (none exists yet).
- [ ] Works look follow-ups: move work sites into world gen/places (a road-side anchor, paths kept clear); hover/click a
  site opens the works panel; a night glow on finished works; Fen Footing stage 1 reads as tall as stage 2 in 3D;
  masons seen standing at the Yard while laying (critics).
- [ ] Stonewright 3: map pins and a phone check
  of the works panel (ticket 7); adventurers rolled with Stonewright XP so T2 masons exist (Fen Footing sat at 0 over
  24 h); the Brindle Waystone fills in ~8 h of catch-up (spec 2–4 h per course: lower MASON_LAY_SHARE?); clear the
  Thornback spawners by the Yard on seed 1337; the Yard's 3D walls read as wood; compare with the superseded
  `wip/stonewright2-yard` fixes (campsite margin, Windows-safe emoji) and port what applies; then delete that branch.
- [ ] New skills: Housing? (Cultivation v0.23, Trapping v0.28.)
- [ ] QA 1034 follow-ups: a well-proximity heal test (restMul near the Steaming Well and actual regen); a diag of how
  often the factor purse hits its cap in long play.
- [ ] Perf 4e: the rest of offline trading is per visit (belief drift over 141 goods, the needs list,
  `craftInputWants`): visit-volume cuts need compensation (bigger stock-ups, heavier drift) checked by diag on several
  seeds; batch gear crafts' xp/wear in `abstractAct` (2.7 s); count merged bids expiring on the old order's age.
- [ ] Perf 4e profile (2026-12-20, simhash catch-up ~7.4 s here, runs vary ~15%): `tradeAtPost` 735 ms self (inlined
  `driftBeliefs` ~260 ms over the 141-key `a.beliefs` dictionary per visit, `Object.keys(a.bag/needs)` ~70 ms), `coarseStep`
  326, `abstractAct` 302, `pickRecipe` 217, `craftInputWants` 176, `rewardAgentKill` 165, `catchUpSteps` 144 (copies the
  agent list every step), `priceView` 132, `agentMendKit` ~127 (check the bag for a kit before `lowestDurFrac`: pure, ~1.5%).
  No pure-bookkeeping cut of 5%+ was found: the lead is a typed-array mirror of beliefs (written all over the code) or
  a designed cut of visit volume. Pins on v0.199.0: full c2f3ef01cf16bf53d6544835cf368a3b59f0dc6b, `--core` 06770a2e22d093051b9fa6d1e389ca756e89f31f.
- [ ] Perf 5 (2026-12-24): the tick is cheaper (solo x0.64, realm x0.92), the catch-up is not (up to x1.08 of v0.256.0). Its profile is
  flat: `tradeAtPost` with all it calls is 56 %, its own lines 8 %, nothing else over 4 %. The typed-array beliefs of Perf 4e were built and left out (`feat/n-speed`, 2 to 5 % for 420 lines). What is
  left is fewer offline visits to the post, which alters the dice and needs a balance check. Realm: profile the tick again.
- [ ] Gathering 4 / Perf 4b: catch-up is still ~4 s in simhash (goal ≤3.7 s): the cost is the volume of trading and
  crafting, not per-material loops: profile the offline trade/craft steps themselves.
- [ ] Leatherwork 2: tannages sit at the belief cap (~3× base) at T1–T3 and agents cure ~1,600 times a day: tune agent
  volume or hide supply; more hide sources (monster skins by zone); a quiver or belt line; the Tannery by water on
  seeds that allow it.
- [ ] Homestead 6: a guided goal for decorations and upgrades; hover tags on decorations; a narrative pass on the new
  lines; a visible use of feathers by adventurers (the draught on the book, a want at the stall); on phones, collapse
  Bags when a croft tab opens (the Decorate list sits below the fold); `bonds.ts` `pickGoal` can aim at an input
  nobody sells (feathers, honey, eggs): filter it; more decoration spots when the croft grows in the new world.
- [ ] Talismanry 3: Lodge contracts; patterns from rift embers or festival tokens; fang/horn prices sit near ⅓ of base.
- [ ] Water 3 (v0.230.0: the pools of the Hollow Stair): waterfalls where a
  river drops between heights, if the map ever gets them.
- [ ] Trapping 4.0: Tracker's Draught & Hushwing still rarely trade; raids in offline catch-up?
- [ ] Economy 6: Harvest pie may now trade ~3× base (one diag run); starter draughts still ~1/3 of base.

- [ ] Caravans 4: check the mobile banner on short screens; caravans to a second outpost.
- [ ] Zone 5+ beyond the frost (new tier 5 materials) — only after the systems above.
- [ ] Seasons 4.0: Sapgold still near floor for the first ~6h of a season; more flourish styles; visual-check flourishes on mobile.
- [ ] Observe first-time discovery and hint use on a phone before expanding the repertoire. See docs/CODEX_HANDOFF.md.

## Simulation / MMO feel
- [ ] Parties 5.0: visual-check role glyphs and roll toasts; agents respond to player LFM; dungeon groups with roles.

- [ ] Bonds 5.0: friends lending items (lent gear unsellable, returned on time), goals for houses/guild halls.
- [ ] Merchants 2.0: player-run corners, a Realm panel listing past corners, rivals breaking each other's corners.
- [ ] Low-tier demand: new agents keep arriving and buy starter goods; tune T1 prices.

## Economy health
- [ ] Season's work (docs/design/works2.md §5): two gate rows are FAIL, accepted for this release. Re-measure Green Arch wood on sale and the Slipway Hull's median purse at 6 h on ten seeds or more; then try `AGENT_LINE` .50 (Arch) and `BUY_CAP` 1.0 (Hull) on all four works.
- [ ] Rare top-tier goods (Clearsight Philter, some motes) go untraded in some 30-day realms: add steadier demand.
- [ ] Tools: `release.mjs land` after a hand rebase of an already pushed release branch pushes without a lease (PUSH FAILED) and keeps the old PR title; detect a stale remote release commit and replace it with a lease, then retitle.
- [ ] Revisit vendor floor faucet (largest faucet in v0.1). (v0.183.0: Economy 9 vendor glut for adventurers' dumps,
  vendor share of gold in ~55% -> ~33%; next: a big-purse gold sink tied to crafting or the works, rich demand for rift
  embers and hushwing, a seeded diag so before/after numbers compare.)

## Quality / tech
- [ ] QA: simulate two devices restoring and saving during a connection loss. Confirm revision ownership,
  recovery after a reload and notices on conflict with real browser contexts and a disposable test server.
- [ ] Touch 2.0: verify on real devices; touch-friendly market order entry; haptics-free sound cues.
- [ ] Render perf 7b: measure old against new while another program loads the graphics card (only the ground-layer switch
  was measured there).
- [ ] Render perf 7d: entering the Hollow Stair still holds one frame of about 0.35 s; placing a town (atlas and merge) 5 ms;
  a grass window 3-4 ms.
- [ ] Performance: spatial hash for monsters/agents if counts grow.
- [ ] Sapgold Bead still slides to its vendor floor within a day for some seeds (7, 42): seasonal-goods sinks.
- [ ] Old-save fixture test once SAVE_VERSION is bumped the first time.
- [ ] Tests: pins that hash a long session (s33-save, s33b-save, s34-save, s34b-save and the qa_* whole-save shapes) pass on GitHub today; move them to pinZone()/coarse() (tests/tzpin.ts) when one next fails there.
- [ ] Tests: about 35 test files compare two sessions of one seed without holding g.wallClock (list: git grep -l "same seed\|determinis" -- tests, minus those with wallClock, useFakeTimers or pinZone); hold it when one is next touched.

## Done
- [ ] Guilds 5.0: Guild Hall interior; visual-check the charter card (desktop + mobile); agents-only charter races.
  Nearly done on branch feat/guilds4 (quest chains + guild races, tests/guilds4.test.ts green alone): rebased on
  v0.50.0 it breaks qa14 "offline catch-up with the player in a party" and econ5 "9-day realm" — find why, then ship.
- [ ] Test speed: long catch-up tests (guilds2 old saves, qa4 guilds over time, economy 30 days, qa7 40 days) time
  out under load; shorten their simulated spans or speed up catchUp.
- [ ] Polish: add the remaining station windows (contracts, forge, runestone, field, delve) to the phone shot set; ~~finger-size realm-table name links on touch~~ (v0.197.1: name rows are finger-high on touch); ~~a touch way to see the XP tooltip~~ (v0.177.0: the skills panel shows % to next level in plain view; tap shows tooltips); ~~XP per hour in the skill tooltip~~ (v0.197.1: recent XP per hour and time to the next level); ~~time left on Urgent orders in the Contract Board header~~ (v0.197.1: the header sums up urgent notices and their time left).
- [ ] Tooling: add the remaining station windows to the phone shot set (`scripts/shot.mjs`).
- [ ] UI follow-ups (v0.185.0): (v0.223.0: the event banners have their hint) purpose hints on
  town props, tune the faded chat strip's opacity on bright ground, a shot of the open phone menu sheet.
- [ ] Leapers: every leaper slides off a player who stands still, as a place's own foe does (it may move the simhash).
- [ ] The Keeping Pool, next: adventurers use it (moves the simhash, needs a coarse offline version); a `REALM2_PLACES` row; an Ashen Reach pool with its own bundles.
- [ ] QA 13 follow-up (homestead owner): the stall's "sold while you were away" line lives in memory only; a reload before the first tick loses it (the gold is safe).
- [ ] (critics 2026-12-20, editor) Content lane: solo middle levels (bands t2/t3) until Realm 2.0 has a playable gate; land B stays at its pair.
- [ ] (critics 2026-12-20, arpg) Reedback Snapper: shut the shell on health lost per cycle (or blows at least 2 s apart), not every third blow; Gristlejaw gets one signature drop before R1.3 places it.
- [ ] (QA, v0.218) Cuttings chain: Undercroft tonic and stew stall after 2-3 days of catch-up, ~20 unfilled bids each; the tonic's cap (`UNDERCROFT_CAP`, 322g) is under what its rimebell makes it cost (200-230g for one worth 62). Another herb or a higher worth (game-designer; check more seeds first).
- [ ] Notices: a few words on a bounty's card hinting that a harder affix has a better spoil (ui-ux-designer).
- [ ] Quests 5 (docs/design/quests5.md): releases A, B and C shipped. Watch: 1 or 2 new offers at Combat 5, 3 wanted; Dorcas takes none of the twelve
  Rimebell she asks for; "Far Pour" is the weakest name of the set.
  Still open: Ash Golem, Rime Troll and the other late beasts by name (the realm has no Whitewold), a riddle round the four sides of the walls,
  `into: 'lamps'`, `lay` early, `rift`; the watch list of section 10.
- [ ] First lands, the hut: the BACK toast says the tonics stood on the sill though full bags sent them to the mailbox; the card's levels are typed for the live
  seed; the struck mark's picture is an upright cross (the kit has no slanted strike). Never pressed on a live page: the taper, the claim, the next day.
- [ ] Beasts walk in a straight line and stick behind one solid tile (`updateMonsters`, `game.ts`): at the hut two wolves stand there without a bite, and take the clicks meant for its card.
  Built and set aside: `feat/n30-stuck` (b09a8661, pushed; `game/skirt.ts`, `tests/stuck.test.ts`): one hand on the wall, tick +3 to 5 %, price level within 0.5 % over six worlds, median purse lower in five of six, combat xp a little lower.
  What holds it: ground that was safe only because its beasts stuck. Solo seed 1337, level 15 without armour, town to the quiet run: 10 of 16 die to a husk of 22, none before (`scripts/roadrisk.ts` there; `quietrun` fails, rightly).
  Decide first (game-designer): on the realm only, or a shorter chase round things, or haunts moved off the walks; then measure the walks of the first hours the same way on both worlds. Bosses are left out of it.
- [ ] The Slagyoke on wooded ground: in about 8 of 22 fights at one haunt `planRun` (`game/wild/yoked.ts`) finds no room and the pair fights as two plain beasts: a shorter lane as a fallback? A bow or staff that keeps away loses nothing to it.
- [ ] First lands, next: what is left of the plan (the plank, the shingle, the bed, the rub's boar; `q_other_glove` was meant to follow `q_row_walked` and now follows `q_button_short`); what its "Watch after release" list shows; the lake's far bank.
- [ ] The Thorn (two pegs a night go back to their first goods since the critics' night): watch how many adventurers still find a swap after a few weeks of a live realm. Also: the card's `swap:<id>` picks what to hang when pressed, so a dearer good may go than the one shown if that was sold meanwhile.
- [ ] (critics) A posted hunt for 29-39: three `slagyoke` ways in `HUNT_WAYS` (Hollin Cross, Brindlehollow and Beaconhold, each with Scorchwell; tried on the live seed: levels 31-34, 825-1109 g). `raise` must bring a plain fellow or it never runs,
  `putAway` remove both; the block of three slots becomes four (`tests/wildhunt.test.ts`); fight it at 31-34 first. First item of the next night.
- [ ] The posted hunt: a player who took it and logs off can lose it to an adventurer (`takenBy`, `wildhunt.ts`, looks at who is on only). Decide: count takers who are away too, for an hour or two?
- [ ] (critics) The Slagyoke's chain shows once a fight and dodging pays little: `CHAIN_CD` 7 to 4 AND blows x1.5 on a pair winded by a miss (`yokedTaken`), both or neither: life lost 87 to 82 % for a dodger, 105 to 106 % for one who ignores it (24 fights). Try adventurers and the tree first.
- [ ] (critics) No onlooker speaks when a player swaps at the Thorn or puts a mark at the hut, as they do at the sett and the row (`sim.chatter.saw`).
- [ ] (critics) "Briarholt. everything has thorns, including the shade" (`data/chattown.ts`) was said by three or four people in one short run: more lines in that pool, or a longer rest.
- [ ] First lands (QA): goods given by a place have no ledger line; the solo game also gives the new first-Rootgrubber reward (src/game/places.ts), decide whether it should.
- [ ] Beast drops: read a week of play data (hours by kind, essence price, Undertooth sales) before another change of the rows; the bench is a coarse sieve, use at least eight fresh seeds.
- [ ] Company: open it. Before: the pay gate of §2.5 run again with the one-party rule; a look on screen at the named beast and the board slate, the wardens' card in 2D; a stranger's scratch cuts a pair from 1.30 to 0.60 each (decide); at level 8 only 0-2 of ten have a reason to come.
