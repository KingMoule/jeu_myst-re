# Home server S3: the shared realm (spec, pre-production 2026-12-19)

Game designer with the engine lens. Team only (spoiler zone). Builds on `server/realm.ts` (`RealmHost`, its `TODO(S3)`),
`src/game/realm/wire.ts` (`ViewEncoder`), `src/net/realmview.ts`, `src/game/game.ts`, and on population2.md (§7 Party
2.0 "S3", §8 scopes, R2.9 `setPlayers` / `areaEntities` / `drainEvents`) and map2.md (no PvP, one croft plot per player).

## 1. Fantasy, pillars, priority
Friends meet in one living realm: they see each other on the road in their own gear, group up with each other and with
adventurers, hand goods over, talk by area, party or whisper, and the adventurers know them by name. Pillar 1 first
(players are part of the crowd the sim reacts to), then 2 (players trade with each other through the same book), 3
(co-op pays: groups of players and adventurers), 6 (nothing lost to a crash or a race). Owner priorities: the home
server (docs/SERVER.md S3) and the 2026-12-18 directions (parties that work, much more chat, linked loops). Loops (loops.md):
feeds L7 market (player orders by id, exchange) and the party/social loops; draws on every loop through the actor
context. **The co-op rule**: players never harm each other; they compete only through challenges (§4.6).

## 2. What `g.p` is today (measured on main, v0.188.1)
`Game` is written for one player: `get p()` is `s.player`, and 17 runtime fields on `Game` belong to that player
(`path, action, cooldowns, buffs, potionCdUntil, stats, atkTimer, eatTimer, lastHurt, invuln, moving, face, speed,
openStation, keys, delve, teleSrc` and the xp-drop pair). In `game.ts`: 225 `this.p` reads, 177 runtime-field uses,
30 `'player'` refs. By what they do (p / runtime / ref):

| Category | Methods | Uses |
|---|---|---|
| Combat | monsterStrike, hitMonster, killMonster, rewardPlayerKill, dropLoot, heal/hurtPlayer, playerDie, use/castAbility, nearestMonster, playerHit, spawnBoss, updateMonsters | 40 / 43 / 17 |
| Movement and the action loop | update, updatePlayer, walkTo, clickWorld, clickAgent, followWorld, worldTick | 22 / 93 / 3 |
| Gathering | startGather, playerGatherTime | 5 / 4 / 0 |
| Crafting | craftStart, maxCraftable, vaultInReach, craftHave, takeCraftMat, recarveTalisman, finishCraft | 32 / 4 / 1 |
| Sites | useSite | 14 / 13 / 0 |
| Consumables | eat, drink, useConsumable, tickTonics, quickDrink, quickEat | 24 / 6 / 0 |
| Panel ops (bags, stash, gear, vendor) and pickUp | equip, stash*, buy/sellVendor, pickUp... | 59 / 2 / 2 |
| UI-only | zoneName, renameStashTab, stashSort, flushXpDrops floaters | ~13 / 5 / 0 |
| Market ownership | credit, giveMat, giveItem (+ `Order.owner`, `Listing.seller`) | 6 / 0 / 3 |
| Progress | level, recalc, addXp, checkGoals | ~10 / 7 / 2 |
| Sim reactions to the player | reactToPlayerLevel, reactToPlayerDrop, onAgentKill gate | 3 calls |

Beyond `game.ts`: 594 player reads in 47 other `src/game` modules (homestead 47, parties 36, dungeon 29, goals 26,
places 24) and 347 `'player'` refs, ~185 of them in social sim modules (parties 80, guilds 26, gatherings 14, sim 12,
bonds 12, charters 10, feuds 8, delveallies 7, ties, favors, hunters 5 each). 33 module runtimes are `WeakMap<Game>`:
about a third are the player's (attune, sets, travel, lore, dungeon `pending`, delveallies, homestead, croftguests,
allies), the rest the realm's. The 265 reads in `src/ui`, `src/render`, `main.ts` do **not** change: a client's `Game` holds
one player, its own; other players reach it as view entities.

## 3. The engine refactor
**The actor.** `game/actor.ts`: `Actor { id, ref, ch: PlayerState, mine: PlayerWorld, rt: the 17 runtime fields }`.
`Game` gains `players: Map<string, Actor>` (join order), `actor` (the acting one) and `withActor(a, fn)`. The 17 fields
and `p` become getters/setters onto `this.actor` (`withActor` also points `s.player` at `a.ch`, as S2's `swapPlayer`
does), so the ~400 existing uses compile and behave unchanged; they are converted where they must read *another*
player. Solo: one actor, ref `'player'`, always acting. Server: refs `p:<n>` (`n` a public number per character,
never its key or document id), plus S2's keeper as the acting actor outside player phases.
**The phased tick** (solo order kept exactly): realm pre-phase (`time`, ids) → per actor: timers, tonics, edge,
`updatePlayer` (movement, actions, pick-ups) → realm: `updateMonsters`, instances, `worldTick` (sim, camps...),
filters → per actor: goals, regen, xp drops. On the server, intents and path pieces apply per actor before it all.
**Safety net**: a `g.p` read in a realm phase on the server sees the keeper (far, never awake: "nothing happens", never
a crash) and bumps `strayP` in `/status`; QA hunts it to zero. `isPlayerRef(r)`, `actorOf(r)`, `refOf(a)` replace every
`=== 'player'`. Module runtimes keyed by the player move to `WeakMap<Actor>`.
**Per-player world state** (`PlayerWorld`, saved in the player document; in solo `mine(g)` returns the GameState's own
objects, so the solo save and `SAVE_VERSION` never change):

| Per player | Realm-wide |
|---|---|
| `PlayerState` whole; places found/seen, cairn day, omens; outposts seen/found; ruin search days, dry count, moon boon; explored mask; goals; contracts rep, taken, byPlayer, grands; works `mine`; rivalry and loan; season keepsakes and flair; homestead (one plot each, map2); sponsored cargo; mailbox; play data (`tele`); intros | time, rng, idSeq; agents; book (orders, listings, history, tax); ledger; contracts board and grand; guilds, corners, granary orders; camps, world boss and kill log, season turn and festival; chronicle, history; places' stones, outpost tally and ports, works laid and marks, ruin pickers; **mailboxes of offline players** |

Ruin searches become per player (each player may search a ruin once per realm day; adventurers' picks stay realm-wide
flavour). Goals and the guided onboarding are per player.
**Market owners by player id.** `Order.owner` / `Listing.seller` hold the ref; `credit`, `giveMat`, `giveItem` route
through `actorOf`; an offline owner's gold, goods and items land in the realm-held mailbox for that ref (at most 200
entries per ref; beyond, the oldest material entries merge), merged into the character in the same turn as the join
with one toast ("Your sell orders filled while you were away: +340g"). Ledger tags unchanged, plus faucets per active
player per hour in `/status` (numbers only); per-player play data on the actor.
**Combat and loot.** Monsters target any actor or adventurer (aggro, assists and contributions by ref); `hurt`, `heal`,
`die`, respawn per actor. Rewards: one player contributing keeps today's rule exactly (killer or ≥ 30 %, adventurers'
help included), so grouping with adventurers never pays less than soloing. With two or more players on one kill, each
with ≥ 5 % of the damage (or a partymate within 14 tiles) is paid `w = min(1, 1.2 x share)` of XP, gold and drop
chances, where `share` is their damage over the players' damage plus **half** the adventurers' (a pair at 50/50 earns
0.6 each: groups get +20 % per head, never x n). Adventurers keep their own sim rewards as today. Gear and uniques are
**personal**: each paid player rolls their own (bad-luck count `+= w`), dropped as `GroundLoot { owner }` visible and
takeable only by its owner for its whole life; gold too. A rare-or-better personal drop still makes a moment for the
group: a party line ("Mara found ...") and `reactToPlayerDrop` for partymates and adventurers near. Elites and bosses
gain +50 % / +70 % health per extra engaged player (cap 5), and every paid player gets their own guaranteed roll.
Nothing is ever taken by tagging. S3.14 checks the faucet: gold and XP per head per hour with 2 and 4 players ≤ 1.2x
solo (`scripts/balance.ts` with actors).
**Instances.** The Hollow Stair swaps `g.world` today. S3 makes it per party: `actor.where` is the overworld or a run;
the per-actor phase swaps the run's world, monsters and loot in, the same swap `delveTick` already does for the
overworld. Until S3.12 the server keeps the Stair's mouth closed.

## 4. What players see and do together
0. **A friend's first minutes** (invite link): the start picker names the inviter ("Kael invited you: Brindlehollow")
   with that start preselected and "N wayfarers online" on each start card; the friend arrives at the inviter's start,
   the inviter gets a toast "Mara has arrived at Brindlehollow" and a map pin. The guided goals open as in solo, with one
   new early goal "Find your friend" (walk within 8 tiles of the inviter, or of any wayfarer if the inviter is
   offline; a pin and the friend's region on their list row). Ambient adventurer lines stay muted until the first
   guided goal is done (population2 panel §6); player lines are never muted.
1. **Each other**: real players are drawn with their own gear (`drawSprite`, so 3D voxels for free). Their name plate
   has its own **shape**, not only colour: a knot mark and an outlined plate (adventurers: plain text); hover or tap
   the knot: "A wayfarer: a real player". Tap or click a player: a card (a bottom sheet on phones) with name, levels,
   equipped gear (read-only tooltips), party and guild, recent deeds; buttons ≥ 44 px in this order: Whisper, Invite,
   Exchange, then "More" (Mute, Block, Report; Challenge once S3.15 ships). The Social list gains "Wayfarers online" (name,
   region, level; tap: the card). Arrivals and departures: one system line for friends and partymates only.
2. **Parties** (population2 §7 S3 and its panel point 7, carried over whole): mixed groups of players and adventurers,
   at most 5; a player may lead; one pending invite per player, an Accept/Decline toast ≥ 44 px with a 30 s countdown
   and the goal in plain words; every decline as a toast and a chat line with its reason; an invite from a muted or
   blocked player is dropped and its sender sees "No answer"; a one-chip frame on phones that expands; the leader's
   goal drives adventurers; members' frames reach every member at any distance; party chat scope; loot as §3 plus
   Party 2.0's opt-in shared materials; summary at the end.
3. **Trade**: the book is shared (player orders and listings fill against players and adventurers alike), and the
   **Exchange**, a handclasp: two players within 4 tiles open it from the card (farther: the button is greyed and says
   "Stand next to them (4 tiles)"); both sprites turn to face each other. Two columns, "You offer" / "They offer", the
   partner's side filling live. What each offers leaves their bags into escrow at once; any change clears both
   confirmations and locks Confirm for 3 s ("They changed the offer. Confirm in 3..2..1"); both confirm → one in-tick
   swap. Gold handed over pays the book's tax rate at the swap (ledger `xchg_tax`), so the book's sink is not
   bypassed; goods are untaxed. A leave, death, distance > 8 tiles, full bags (checked before the swap) or 60 s idle
   cancels, returns escrow and names the reason in a toast and a chat line. A done deal is a deed on both profiles
   ("Traded with Kael at Brindlehollow"), and adventurers near may remark on it (§5).
4. **Chat**: `say` (players whose view holds the speaker, 48 tiles), `region`, `realm` (trade and announcements), `party`,
   `whisper` (to a public number or name). 200 chars, 1 line per 2 s (burst 4; beyond: a "Slow down" toast, never a
   silent drop), control characters stripped, shown as text only. The input shows its scope as a tappable chip (`/s`,
   `/p`, `/w name`). The decided chat tabs (All, Party, Trade, Whispers) with unread badges and the Quiet / Normal /
   Busy density setting (phones default to Quiet) ship with it: **player lines are always shown, highlighted, never
   thinned by density**; a name in chat opens the card. Mute and block per character (a blocked player's lines,
   invites and exchanges never reach you). Player lines have **their own budget** and never use the adventurers' area
   budget; adventurers within 24 tiles of a `say` hear it, and one adventurer reply per player line is exempt from
   the area cap.
5. **Adventurers in view** (after R2.9): T0 adventurers within 48 tiles of each player, from `sim.areaEntities`.
6. **Players against players: no harm, ever** (map2 §1; the owner leans co-op). No open-world fighting, no friendly
   fire, no loot from players. Competition goes through the game's own challenges (ties.ts): a **hunting contest** and a
   **gathering race** between two players or two parties (30 min, counted by the server, voided by absence), and a
   **sparring bout** by consent at a hub's muster point: only the two can strike each other, the bout ends when one
   falls to 30 % health (no death, wear or item stake), an optional wager of at most 10 % of the poorer purse held in
   the muster purse (escrow through `xfer`). Results go to both profiles' bouts and the chronicle when notable. Post-launch (S3.15).

## 5. How adventurers react to real players
Every reaction comes from a real event; caps are per player so a crowd of friends never starves one of them.
- **Knowing them**: bonds keyed by ref (up to 4 player bonds per adventurer beyond its 12); a warm-bonded adventurer
  greets a player who arrives within 24 tiles (once per pair per 30 min); rivals challenge each player on their own
  3 h gap; loans per player.
- **Talking about them**: `talkAboutPlayer(cause, actor)` (level, drop, elite, a big sale, a contest won, a party
  formed by two wayfarers) is said in the speaker's area and heard by the players near it, naming the actor; each
  player keeps population2's "≥ 1 line every 3 min addressed to or about you in a hub" and ≤ 1 need whisper per 10 min.
- **Remembering the absent**: for 24 h after a wayfarer logs off, adventurers who saw their last deeds may still talk
  of them in hubs ("Mara cleared the camp at dusk"), at most 1 line per hub per 10 min: a small realm of friends never
  feels empty while they sleep.
- **Gathering round them**: places with players draw adventurers (population2 §5 `+0.6 log(1 + players)`); a sparring
  bout or an exchange at a hub draws onlookers who comment on the result.
- **Grouping**: "Seeking company" and invites work for each player; adventurers in a mixed party answer the party's
  lines by intent and banter on its real events.
- **Pace**: the governor reads every active player (population2 §4 anchors already take a list).

## 6. Interest management and the bandwidth budget
Each socket has its own `ViewEncoder` on its actor (S2.2's, with `near()` and `me` on the actor, not `g.p`):
`me` as today; monsters within 48 tiles (kept to 56); **other players** `pa` [n, name, X, Y, hp, maxHp, level, look,
flags] / `pu` masked (position, health, face, action kind and target) / `pd`; adventurers (R2.9) as population2 §11;
loot that is free or the player's own (never another's personal loot); visuals (floaters, effects, projectiles) by
position, and owner-only ones (xp drops, own toasts) by owner; events routed to the actor that was acting when they
were emitted, realm phases broadcast by scope; party frames (hp, level, region, coarse spot) at 2 Hz for members out
of view; sites and node charges as today. Sends are staggered: half the sockets on even ticks, half on odd.

| Per player at 10 Hz | Hub at peak | Wild fight |
|---|---|---|
| me + events + chat | 1.5 kB/s | 1.5 kB/s |
| monsters | 1 | 9 (S2.2 measured 8.9-10.8 with everything) |
| adventurers T0 (~60 / ~16 in view) | 5 | 1.5 |
| other players (15 / 3) | 1.5 | 0.3 |
| keyframes, amortised | 1.5 | 1.5 |
| **total** | **~10.5** | **~14** |

**Budget**: ≤ 16 kB/s mean and ≤ 32 kB/s p95 per player, a keyframe ≤ 24 kB; 16 players ≤ 256 kB/s (~2 Mbit/s) mean,
≤ 512 kB/s peak: well inside a home upload. Server: encoding ≤ 0.25 ms per player per send (≤ 2 ms per tick with the
stagger); the whole tick p95 ≤ 10 ms with 16 players (S1 §10), R2's ~4 ms included. Dispersed players wake up to 16
rings of chunks (~1,200 monsters each): idle monsters (no target, no player within 32 tiles) step every 4th tick,
staggered (S3.6 measures first). `maxPlayers` 16 by default (`bye full` beyond), tested with 32 scripted clients.

## 7. Security and anti-cheat
- **Authority**: the server owns every number; clients send intents only (S2.2), each run in its sender's actor
  context: reach (48 tiles of *that* actor), own bags only, the Game's own cooldowns and levels. Other players' bags,
  stash and gold never leave the server; inspect shows equipped gear only.
- **Races**: one thread, so a tick is atomic. Intents queue and apply at the next tick in arrival order, validated
  *when applied* (a loot two players reach together goes to the first; a listing bought and cancelled in one tick: the
  second gets `gone`). Join and leave of one character are serialised by a per-character lock, and a leave keeps the
  actor until its save resolves, so a quick rejoin never reads an older document. A newer tab drops the old socket's
  queued intents before it joins.
- **Dupes**: no item or gold moves between holders except through `xfer(from, to, gold, mats, items)`, which appends
  `{seq, ...}` to `realms/<id>/journal` (the players' half of population2 R2.8, built now: players must never dupe).
  The journal is flushed (fsync) before an exchange is acknowledged and every second otherwise; every document stores
  the `seq` it was written at; boot replays the missing halves; a unique item id found in two holders at boot is kept
  only where the journal says it went, and logged `repair`. Escrow on offer means a bag can never be both offered and
  used. Tests crash between every pair of writes.
- **Limits**: chat 1 per 2 s, exchange and party invites 1 per 10 s per target, inspect 1 per s, all intents 20/s (S2.2);
  over them: dropped and counted in `/status`. Players pass through each other (no body blocking); monsters leash home.
- **Admin**: revoking a key closes its socket at once (S1.2); the owner's realm is invite-only, so moderation is mute,
  block, "Report" on the card's More menu (a count and the reported public number in the server's log and `/status`,
  for the Producer only; no game text leaves), and revoke.

## 8. Tickets (17, in order; one night each; role, files, done)
- **S3.1a engine**: `game/actor.ts`, `Game.players/actor/withActor`, the 17 fields and `p` forwarded. Files `game.ts`,
  `actor.ts`, `tests/actor.test.ts`. Done: simhash equal (`--expect`), every test green, two actors on the solo map
  keep their own paths, actions and cooldowns.
- **S3.1b engine**: the phased tick, the keeper, `strayP`; the audit of the 33 runtimes (player or realm) as a table in
  the ticket's report. Files `game.ts`, `actor.ts`. Done: simhash equal; two actors walk, fight and regen independently.
- **S3.2 gameplay**: refs and combat per actor (§3: targets, contributions, `w`, personal loot, scaled elites and bosses).
  Files `game.ts` combat, `behaviors.ts`, `elites.ts`, `worldboss.ts`, `loot.ts`. Done: simhash equal; two-actor kills
  pay by share; one's loot invisible to the other; one dying leaves the other's state untouched.
- **S3.3 gameplay**: `PlayerWorld` part 1: places, ruins (per player), outposts, explored, goals, lore, attune, sets,
  travel. Done: solo old-save fixture loads byte-equal, simhash equal; two actors find and search independently.
- **S3.4 gameplay**: economy by player id (owners, routing, realm mailboxes, per-player play data), contracts per player.
  Files `market.ts`, `contracts.ts`, `needs.ts`, `game.ts` plumbing. Done: an order fills while its owner is away and
  is paid on join with its toast; money supply conserved with two actors trading on the book; faucets per active
  player per hour reported; the diag's per-head gold within ±15 % of solo.
- **S3.5 gameplay**: `PlayerWorld` part 2: works `mine`, rivalry, loans, season keepsakes, homestead, sponsored cargo.
  Done: as S3.3.
- **S3.6 engine** (after S2.3): `RealmHost` with many actors (per-character lock, intents per actor, path jobs per actor,
  events by actor), player document v2 (character + `PlayerWorld`), `maxPlayers`, idle monster stepping,
  `scripts/realmload.ts` (N scripted clients). Files `server/realm.ts`, `server/realmws.ts`, `realm/harness.ts`. Done:
  16 clients (8 apart, 8 together) tick p95 ≤ 10 ms; save and restore of 16 players.
- **S3.7 engine**: interest per actor (§6), other players in the client (`realmview.ts`, name plates). Files `wire.ts`,
  `realmview.ts`. Done: two headless clients see each other move and fight; §6 numbers with 16 clients.
- **S3.8 engine + gameplay**: the journal (`server/journal.ts`) and the Exchange (`game/exchange.ts`, intent `xchg`).
  Done: dupe suite (crash between writes, leave, death, reconnect, double confirm, full bags); conservation exact.
- **S3.9 gameplay**: chat between players (§4.4; `sim.onPlayerChat(actor, scope, text)` heard nearby; the players'
  own budget; director per listener). Files `sim.ts` chat part, `chatdirector.ts`, `wire.ts`. Done: scope, rate ("Slow
  down"), mute, block tests; adventurer lines per minute round a player unchanged while two players talk.
- **S3.10 gameplay**: mixed parties (§4.2). Files `parties.ts`, `partyshare.ts`. Done: two players and two adventurers
  hunt, split, summarise; invites, declines with reasons, leader hand-over.
- **S3.11 gameplay**: adventurers react to every player (§5); on the solo map with two actors first, on the server once
  R2.9 feeds `setPlayers`. Files `sim.ts` reactions, `bonds.ts`, `ties.ts`, `favors.ts`. Done: caps per player hold
  with 4 actors in town for 30 min; every line traced to its event.
- **S3.12 engine**: instances (§3): the Stair per party. Files `dungeon.ts`, `delveallies.ts`, `game.ts`. Done: two
  parties on different floors at once; the overworld unaffected.
- **S3.13a ui-ux**: first join and identity (§4.0-4.1): the inviter on the start picker, "Find your friend", plates with
  the knot and its legend, the player card (bottom sheet on phones), the wayfarers list. Files `src/ui/*` (not chat).
  Done: shots desktop and phone, both views; a scripted first join from an invite link.
- **S3.13b ui-ux**: the Exchange window, chat tabs, scope chip, density and highlighted player lines, the party frame
  with players and its phone chip (§4.2-4.4). Done: shots desktop and phone, both views; every cancel reason shown.
- **S3.14 qa**: soak, 16 clients for 2 h realm time; dupe hunt; `strayP` 0; budgets; the faucet check of §3 with 1, 2
  and 4 actors (≤ 1.2x solo per head, else tune the boss and elite health steps); critic playtest (sim, newcomer).
- **S3.15 gameplay** (after launch): challenges between players (§4.6).

## 9. Order, risks, launch
**Order with R2**: S3.1a-S3.5 run on the solo map in tests and can start now, beside S2.3 and R2.1-R2.3, never on the
same night as a ticket that edits the same files (R2.2's solo save bump and S3.3-S3.5 both touch `state.ts`). S3.6-S3.7
after S2.3. S3.11 on the server after R2.9. **Before the launch**: R1 to R1.9, R2.1-R2.5 and R2.9 (adventurers on the
server), S2.3, S3.1a-S3.14. The launch is a fresh start: no solo character is imported (docs/SERVER.md).
**Risks**: the sweep touches every system (facade first, `strayP`, two-actor tests per module, simhash pinned per
ticket); solo and server drift (solo keeps `'player'`: both paths tested); dispersed players over budget (idle
monster stepping, measured in S3.6); dupes (journal, escrow, crash tests); the Stair (closed until S3.12); file
collisions with R2 (scheduling above).
**Watch after launch**: `/status` tick p95 and `strayP`; bytes per player; exchanges and `repair` lines; parties with
two or more players; chat lines per player per minute; bouts and contests.
**Out of scope**: importing solo characters, sending goods by post to an offline player, player guilds of their own, zones across processes (S4).

## Critics
Greenlight panel, 2026-12-19: **sim 4 GREENLIGHT · editor 4 GREENLIGHT (light rework) · newcomer 3 REWORK**, average
3.7, no REJECT. Every must-have and fix is folded into the sections above:
- **sim** (must-have: mixed parties pay at least as well as soloing): adventurers count at half weight in `share` and
  one player keeps today's rule (§3); a party line and reactions on personal drops (§3); Exchange gold taxed at the
  book's rate, faucets per head in `/status` and the diag (§3, §4.3, S3.4); the away-fills toast (§3); players' own
  chat budget, one exempt adventurer reply (§4.4, S3.9); the absent remembered for 24 h (§5).
- **editor** (must-have: split S3.1): S3.1a / S3.1b and S3.13a / S3.13b (§8, 17 tickets); the Exchange as a handclasp
  that leaves a deed and draws onlookers, the wager's "muster purse" (§4.3, §4.6); Report for the Producer only (§7);
  the faucet check with 1, 2, 4 actors (§3, S3.14); mailbox cap 200 per ref (§3); no solo import (§9).
- **newcomer** (must-have: a first-join section): §4.0 (inviter on the start picker, arrival toast for the inviter,
  "Find your friend", ambient lines muted until the first goal); plates with their own shape and a knot legend, a
  bottom-sheet card with 44 px buttons in a set order (§4.1); population2's party UI rules carried over (§4.2); the
  Exchange's two columns, countdown, greyed button and named cancel reasons (§4.3); chat tabs, density, highlighted
  player lines, scope chip, "Slow down" (§4.4, in S3.9's done and S3.13b).

## Build plan S3.1a: the actor kernel (engine, 2026-12-20)
**Decision: a facade, one BUILD, no swarm.** The 17 fields (plus the xp-drop pair) become accessors on `Game` that
forward to the acting actor, so not one of the ~400 call sites moves in S3.1a: they keep compiling and behaving as
before, and are converted only where a later ticket needs *another* player (S3.2+). With no call site to move, nothing
repetitive is left to slice; the kernel and its tests (~300 lines, 3 files) were built and committed as one piece.
**Files**: `src/game/actor.ts` (new), `src/game/game.ts` (fields -> accessors, constructor, `withActor`, `addActor`,
`removeActor`), `tests/actor.test.ts` (new). No other file; `server/*`, `ops.ts`, `playerops.ts` untouched (S2.4 free).
**Shapes** (actor.ts):
- `Actor { readonly id; readonly ref: Ref; ch: PlayerState; mine: PlayerWorld; rt: ActorRuntime }`, `makeActor`.
- `ActorRuntime`: `path, action, cooldowns, buffs, potionCdUntil, stats, atkTimer, eatTimer, lastHurt, invuln, moving,
  face, speed, openStation, keys, delve, teleSrc, xpDrops, xpDropIn` (`RUNTIME_KEYS`, same order); `newRuntime()` holds
  exactly the old field initialisers (`stats` filled by the actor's first `recalc`).
- `PlayerWorld = Pick<GameState, PlayerWorldKey>` with `PlayerWorldKey = never` today: S3.3 and S3.5 widen the key
  union (places, ruins, goals...). Solo `mine` is `g.s` itself, so the solo save and `SAVE_VERSION` never change.
- `SOLO_REF = 'player'` (id and ref of the solo actor); `charOf(g, a)`.
**Game**: `players: Map<id, Actor>` (join order), `actor` (acting). The constructor makes the solo actor first, before
`recalc` and `restoreDelveSave`. `withActor(a, fn)`: same actor -> just `fn()` (solo: zero cost); else saves
`prev.ch = s.player`, sets `actor = a`, `s.player = a.ch`, runs `fn`, and in `finally` writes `a.ch = s.player` back and
restores `prev`. Nests; returns `fn`'s value. `addActor(id, ref, ch, mine = s)` (recalc inside `withActor`; a taken id
throws); `removeActor(id)` (never the acting one; monsters set on its ref drop it). Nothing ticks a second actor yet.
**Invariants a reviewer checks**:
1. `g.p` still reads `s.player`. While an actor acts, `s.player` is the truth: the S2 realm host (`swapPlayer`) and the
   client's realm view assign `s.player` directly, and `withActor` adopts that swap at every switch. Read a character
   through `charOf(g, a)`, never `a.ch` of the acting actor.
2. No own field on `Game` may carry a `RUNTIME_KEYS` name: with ES2022 define semantics it would hide the accessor
   (the test checks `Object.keys(g)`).
3. The realm is shared: `s`, `world`, monsters, loot, floaters, the sim and `r` never change hands in `withActor`.
4. Kept on `Game` (realm or S3.1b's call): `goalTick`, `questTick` (per actor in the phased tick), `teleSample`,
   `remoteOp`, `chat`, `floaters`. `delve` is per actor, but the Stair still swaps `g.world` for everyone (S3.12).
**Tests** (`tests/actor.test.ts`, 7): solo shape; every runtime key forwarded both ways and never shadowed; `withActor`
switch / return / throw / nesting / same-actor; a direct `s.player` swap adopted; `addActor` stats and taken id,
`removeActor` target release and refusal; **two actors on the solo map walk to their own targets** (paths, actions)
**and keep their own Second Wind cooldown and heal**; an idle second actor leaves the solo realm byte-equal over
600 ticks.
**Acceptance**: typecheck (client + server tsconfig), the actor test, affected tests green; simhash equal to main.
Note: the hashes pinned in the S3 brief (`--core` fdf3b886, full dbe55701) are v0.189's; main at ae66285 prints
`--core` 18357dc44c8c5b97744c30944854edb337c8c7df and full 72292be38637f26a4bf3a11eab830d84737b4e0d (use them
with `--expect`), and the branch prints the same. Solo world hash db97bceb: no world gen touched
(tests/realmconfig.test.ts).
**What S3.1b and later can swarm** (not S3.1a): once S3.1b defines `isPlayerRef`, `actorOf`, `refOf` and the keeper,
the ~347 `'player'` refs in ~47 modules and the player-keyed `WeakMap<Game>` runtimes (attune, sets, travel, lore,
dungeon `pending`, delveallies, homestead, croftguests, allies) are a file-disjoint mechanical sweep: one builder
ticket per 1-3 modules, simhash `--expect` as each ticket's done line. That sweep must wait for S2.4 to merge where it
touches `ops.ts` / `playerops.ts`.

## Build plan S3.1b: the phased tick, the keeper, the ref sweep (engine, 2026-12-20)
**Decision**: the kernel (helpers, phased tick, keeper, `strayP`, the R4 routes in `game.ts`) is one BUILD, committed with
one worked example per sweep pattern; the two mechanical sweeps (`'player'` literals, player-keyed `WeakMap<Game>`)
are swarm tickets (§7). Solo, every helper is exactly `'player'` / `=== 'player'`, so no sweep choice can change the
solo game: simhash pins typos, the two-actor tests pin the choices.
**§1 Files (kernel)**: `src/game/actor.ts` (helpers, `KEEPER_ID`/`KEEPER_REF`), `src/game/game.ts` (phases, keeper, strays,
R4 routes, 6 R1 lines), `server/realm.ts` (`strayP` in the `/status` realm block, 2 lines, away from S2.4's hunks),
worked examples in `attune.ts` (R1, W) and `chronicle.ts` (R2, R3); tests `tests/s31b-tick.test.ts` (new, 14),
`tests/actor.test.ts` (its `step` is now `g.update`).
**§2 The phased tick** (`Game.update`). Realm phases run once, as the keeper if there is one, else as the acting
(primary) actor; per-actor phases run every player of `players` in join order, each through `withActor` (the acting one
directly). With one player and no keeper the statements run in exactly their old order.
| Phase | Kind | Does |
|---|---|---|
| R0 | realm | `bindIds`, `s.time += dt` |
| A1 | actor | `playSeconds`, `invuln`, `eatTimer`, `tickTonics`, `tickEdge`, `updatePlayer` (movement, pick-ups, actions) |
| R1 | realm | `updateMonsters`, `delveTick` (stair interactions + the global world swap until S3.12), `worldTick` if not below |
| A2 | actor | on the 2 s goal tick `checkGoals`; on the 1 s quest tick `tickQuests` (timers stay on `Game`: one clock) |
| R2 | realm | on the quest tick `noticesTick`; the dead monsters and spent loot leave |
| A3 | actor | regen (`restMul`/`homeRestMul`/`campRestMul`), `flushXpDrops` |
| R3 | realm | floaters, projectiles, fx age; `teleTick` (its player half becomes per actor in S3.4) |
Intents and path pieces (S3.6) apply per actor before R0. Events: a listener runs synchronously inside `emit`, so
`g.actor` at that moment is the emitting actor: S3.6 routes by it; the solo UI has one actor and needs no filter.
**§3 The keeper's rule**. `g.useKeeper(ch)` (once per Game): an `Actor` with `KEEPER_ID`/`KEEPER_REF` (`'~keeper'`: not a
player ref, not an adventurer id `a<n>`), never in `players` nor `byRef` (`actorOf` never finds it), a character parked
where nothing is awake. With a keeper every realm phase runs as it: a stray `g.p` sees the keeper (nothing happens,
never a crash; `refOf` gives `'~keeper'`, which nothing pays or targets). No keeper (solo; S2's one-player host until
S3.6 calls `useKeeper`): the primary actor acts in the realm phases, as before. `withActor(a)` inside a realm phase
names a player on purpose: no strays inside. `withActor` refuses an actor not in `players` (removed, never added),
except the keeper; `addActor` refuses a taken ref, a non-player ref and the keeper's id.
**§4 What `strayP` counts**: every read or write of `g.p`, of a runtime accessor (`g.stats`, `g.path`... via `art()`), and
every `refOf`/`isMe` call, made while a realm phase runs (keeper or not), since the Game was made. Not counted: reads
outside `update` (UI, ops), inside `withActor(player)`, `g.s.player` read directly (§5 R6), the keeper's own recalc.
`g.onStray` (QA: `console.trace`) fires on each. Solo today: ~158 per tick (2.93 M over the bench's 18,600 ticks): the
sweep's and S3.2-S3.12's remaining work; S3.14 asserts 0 with a keeper. `/status` realm block: `strayP`.
**§5 Sweep rules** (each site gets exactly one; `g` is whatever Game is in scope: `g`, `this.g`, `this`):
- **R1 value**: `'player'` given or stored as *who acts* (an argument to `credit`, `giveMat`, `giveItem`, `hitMonster`,
  `adjustBond`, `affinity`, `placeOrder`, `listItem`, `buyListing`, `onTrade`, `xpBoost`, `goldMult`, `guildOf`,
  `repairMult`, `addOffer`...; `m.target = 'player'`; `.push('player')`; a field value `sponsor: 'player'`; a default
  parameter typed `Ref`): `refOf(g)`. It may be hoisted (`const me = refOf(g)`) inside one function with no `withActor`
  between. Worked example: `attune.ts` `attuneAfterHit`/`attuneOnKill`.
- **R2 identity** (**the default when unsure**): a test whose true arm reads or changes *the acting player* (`g.p`, a
  runtime field, a toast/float/say/whisper to the player, pays them, clears *their* targets, *their* party, guild,
  orders): `x === 'player'` -> `isMe(g, x)`, `!==` -> `!isMe(g, x)`; `list.includes('player')` -> `list.includes(refOf(g))`.
  Worked example: `chronicle.ts` `nameOf`.
- **R3 kind**: a test that only sorts a ref by kind so the code can treat adventurers (`sim.byId`, `a.bonds`, an
  adventurer-only filter, the TTL of adventurers' orders) and whose true arm touches no player's state:
  `x === 'player'` -> `isPlayerRef(x)`; `!==` -> `!isPlayerRef(x)`; `filter((m) => m !== 'player')` ->
  `filter((m) => !isPlayerRef(m))`; `includes('player')` -> `some(isPlayerRef)`. Worked example: `chronicle.ts` bouts.
- R2 vs R3, settled in the review: a test that *keeps every player in or out* of an adventurers' process (guild bank
  spending, auto-built halls, pruning, the party slots and lookups, adventurer-only loops, stragglers kept while any
  player is their target) is R3, because R2 would drop the other players there; a test about *my* membership, target,
  leadership or leaving stays R2. Hoisting `const me = refOf(g)` above an `if` only adds stray counts: allowed.
- **R4 route** (kernel only, done): a branch that pays or tells the player a ref names: `const pa = actorOf(g, x); if (pa)
  g.withActor(pa, () => ...)`. `Game.credit`, `giveMat`, `giveItem`, the settlement's `onTrade` acts. Swarm: never.
- **R5 keys**: a record keyed by refs read or written at the literal key `player` (`G.by.player`, `f.by.player`,
  `{ ...by, player: v }`): `G.by[refOf(g)]`, `{ ...by, [refOf(g)]: v }`.
- **R6 leave as is**: type unions (`Ref = 'player' | string`), the sentinels listed per ticket (a parameter typed
  `'player' | AgentState` or `'player' | string` meaning "the player, not an adventurer": its type, default, its
  `=== 'player'` tests and the call sites passing it stay), comments, game text, `SOLO_REF`, and `s.player` /
  `g.s.player` reads (functions taking a `GameState`: S3.3/S3.4 sum per player). A site with no Game in scope that
  is not R3: leave it and name it in the report (file:line).
- **W runtime**: a `WeakMap<Game, T>` the audit (§6) marks *actor*: `WeakMap<Actor, T>` (`import { type Actor } from
  './actor'`), every `.get(g)/.set(g, ..)/.has(g)/.delete(g)` keyed by `g.actor`. Worked example: `attune.ts` `runtime`.
- Imports: `import { isMe, isPlayerRef, refOf } from './actor';` (only what is used). No other change in a swept file.
**§6 Audit of the per-Game runtimes** (36 `WeakMap<Game>` in `src/game`, the spec counted 33; plus `ui/partyui` kits,
client-side, stays). *actor* = the acting player's own, swept now (W); *realm* = the realm's, stays keyed by Game;
*split* = a realm runtime holding one per-player field, moved by the named ticket.
| Runtime | Class | Note |
|---|---|---|
| attune `runtime` | actor | done (worked example) |
| sets `runtimes`, dungeon `pending`, delveallies `invited` `asked` `trail`, ruins `ringSeen`, quests `WATCH` `USED` | actor | swept (W2.2, W2.6) |
| allies, camps, camptales `RUMOURS`, dungeon `simClock`, gatherings `RNGS` `BIDS` `SRNGS`, haulers, lore, needs `streams`, notices `CACHE` `SEEK`, outpost, raids, roadcamps, ruinwalks, seasons (solo's offline note), travel (adventurers' trips, not the player's), works `OWED`, worldboss | realm | stay |
| hunters | realm | rescues of "the player": each rescue gains a ward ref (S3.11) |
| ruins `moonSeen` | realm | the announcement; the ring boon per actor moves to A-phases (S3.3) |
| caravans | split | `sponsorAt` per player (S3.4/S3.5, sponsored cargo) |
| places | split | `warnAt`, `nextOmenNote` per player (S3.3) |
| camptales `RUNTIME` | split | `pin` (a tale's map pin) per player (S3.11) |
| homestead, croftguests | decide in S3.5 | one croft per player (map2): the croft's state per actor, the rng streams and visits realm |
GameWorld/GameState-keyed caches (routes, sites, palettes, explored) are the map's: unaffected.
**§7 Tests**: `tests/s31b-tick.test.ts`: helpers solo and two actors; refusals; listener sees the emitting actor; phase
order (A per actor in join order, R once as the primary); solo strays counted; two actors walk, fight their own
monsters and regen on their own; keeper acts in R phases, strays counted and hooked, none between ticks, none inside
`withActor(player)`; keeper + two players 60 s without a crash; R4 credit/giveMat to a named and an offline ref; R1 in
`game.ts` (pick-up pays its picker); R2 chronicle; W + R1 attune (riposte per actor, cleave in the striker's name).
Swarm tickets add no test: solo behaviour is pinned by simhash and each ticket's named tests, the rule choice by the
review (§5 decides every site); two-actor behaviour per system is S3.2-S3.12's done lines.
**§8 Acceptance** (kernel and every wave): `npm run typecheck`; the named tests with `HM_TEST_WORKERS=2`; `npx vite-node
scripts/simhash.ts --core --expect 18357dc44c8c5b97744c30944854edb337c8c7df` and `npx vite-node scripts/simhash.ts
--expect 72292be38637f26a4bf3a11eab830d84737b4e0d`; `npm run build` (the wave's test-runner). Kernel measured: tick
0.2094 -> 0.2112 ms median (node bench, 6 h catch-up, 3 x 3000 ticks, within noise); prof busy cpu 4: update 1.82 ->
1.81 ms. Releasable cuts: **A** the kernel (this commit); **B** waves 1-3 (any wave alone also leaves main green and the
hash equal); **C** wave 4 after S2.4 merges and the branch is rebased (`guilds.ts`, `playerops.ts`). Out of the sweep:
`game.ts` combat (`monsterStrike` ... `rewardPlayerKill`, `pickUp` aside, `playerHit`, `nearestMonster`,
`updateMonsters`: S3.2), `realm/wire.ts` (`me` per viewer: S3.7), `src/ui`, `src/render`, `src/net`, `server/*`.
**§9 Swarm waves** (full ticket texts: the PLAN report; line numbers at 4a45dab). Keeps = literals that stay (R6).
| Ticket | Agent | Files | Notes |
|---|---|---|---|
| W1.1 | builder | parties.ts | 81 literals; keep 109 (comment); `Ref = 'player'` defaults -> `refOf(this.g)` |
| W1.2 | builder | sim.ts, bonds.ts | 12 + 12; keep sim 1185 (comment) |
| W1.3 | builder | behaviors.ts, hunters.ts, elites.ts | 11 + 5 + 1 |
| W1.4 | builder | gatherings.ts, seasons.ts | 14 + 14 (R5: gatherings `G.by.player`, seasons `f.by.player`); keep gatherings 30 32 37, seasons 58 136 139 150 151 |
| W1.5 | builder | caravans.ts, roadcamps.ts, camps.ts | 10 + 10 + 3 |
| W1.6 | data-clerk | places.ts, enchanting.ts, granary.ts | 13 x R1, listed |
| W2.1 | builder | charters.ts, feuds.ts | 10 (+ R5 at 349) + 8 |
| W2.2 | builder | delveallies.ts, dungeon.ts, quests.ts | 7 + 1 + 1; W: `invited` `asked` `trail`, `pending`, `WATCH` `USED` (`simClock` stays) |
| W2.3 | builder | ties.ts, favors.ts, needs.ts | 5 + 5 + 3 |
| W2.4 | builder | worldboss.ts, raids.ts, campbarter.ts | 5 + 2 + 5 |
| W2.5 | builder | homestead.ts, croftguests.ts, contracts.ts | 6 + 1 + 5; their runtimes stay (S3.5) |
| W2.6 | data-clerk | sets.ts, ruins.ts, lore.ts | 7 x R1 listed; W: sets `runtimes`, ruins `ringSeen` (`moonSeen` stays) |
| W3.1 | data-clerk | repair.ts, questrewards.ts, profile.ts | 4 x R1 listed |
| W3.2 | data-clerk | market.ts, partyshare.ts, factor.ts | market 2 x R3, partyshare R2 + R1, factor 1 x R1; keep factor 183 189 190 241 242 |
| W4.1 | builder | guilds.ts, playerops.ts | after S2.4 merges and the branch is rebased; keep guilds 28 30 62 (comments) |
Review (2026-12-20): ACCEPT; the engine also swept S2.4's `ops.ts` (party ops: R1), `socialops.ts` `freeSeat` (R1) and
`socialview.ts` (view R1, names R2), gave `playerGiftRoom(G, me = SOLO_REF)` its ref, set sim's undercut else-branch to
R3, and left caravans' `bank`/`playerShare` (`k === 'player'`, one `pDmg` pool on the saved caravan) for S3.4.
Not swept: works.ts (all keeps: `lay`'s sentinel), state.ts and world.ts (comments), game.ts (S3.2), wire.ts (S3.7).

## Build plan S3.2: refs and combat per actor (gameplay, 2026-12-20)
**Decision**: one branch, no split. The subtle part (game.ts's combat hot path, the share formula, the behaviours'
quarry and the elite hook's signature) is a BUILD by the gameplay programmer, committed as the skeleton with one worked
example test; four modules and the kernel's tests are one swarm wave (§6). **Invariant: solo play is byte-identical**:
one actor, ref `'player'`, no keeper. Every new rule reduces to the old statement when the game holds one player
(same rng draws in the same order); both pins hold on the skeleton (`--core` 18357dc4..., full 72292be3...).
**§1 Files**: kernel (done) `src/game/shares.ts` (new), `src/game/game.ts`, `src/game/behaviors.ts` (`behaviorTick`'s
signature, ambush and root waking), `src/game/elites.ts` (signature only), `tests/s32-combat.test.ts` (worked example),
`tests/s31b-tick.test.ts` (its pick-up test drops b's own loot). Wave 1: `behaviors.ts`, `elites.ts`, `worldboss.ts`,
`sim.ts` (`onRiftBossKilled` only), five `tests/s32-*.test.ts`. `loot.ts` needs nothing: it only makes items.
**§2 Shapes**. Nothing saved changes, no `SAVE_VERSION` bump. Runtime only:
- `Monster.scaledFor?: number` (players it is grown for; absent = 1), `Monster.baseHp?: number` (its health before).
- `GroundLoot.owner?: Ref`: set only by `dropLoot` when `Game.lootOwner()` gives one (never solo).
- `Game.roster: Actor[]`: `players` in join order as an array (no iterator in hot loops), kept by the constructor,
  `addActor`, `removeActor`. `Payee { a: Actor; w: number }` (shares.ts). Saved values that may now hold a `p:<n>`
  ref or a fraction: `s.rift.contrib` keys, `s.rift.bossMaxHp`, `PlayerState.pity` (`+= w`): all plain numbers.
**§3 Behaviour (kernel, done)**.
- **Refs**: `posOf(ref)`: any player in `byRef` -> `charOf` (solo: `g.p`). `monsterStrike`, the monsters' attack,
  `hitMonster` route a player ref to that player with `withActor` (sweep rule R4) at the function's door; inside,
  `mine = src === actor.ref && isPlayerRef(src)` replaces `src === 'player'` (a player who left strikes as a stranger:
  no stats, no pay). Every `'player'` literal of game.ts is gone but `type Ref` and `seasonalGather`'s sentinel (R6).
- **Targets**: `engageable(a, m)`: `a.rt.invuln <= 0`, not on safe or quiet ground, `m.level <= combat level + 12` (the
  old `canEngage`, for any player, read without acting as them). `quarry(m, r)`: the nearest engageable player within
  `r`, ties to the earlier joiner. Idle aggressive monsters target `quarry(m, aggro)`; ambushers spring on
  `quarry(m, AMBUSH_RANGE)`, sleeping roots wake on `quarry(m, WAKE_R)`, their brush-past wake loops `roster`.
  `behaviorTick(g, m, dt)` lost its `canSpring` closure (one allocation per monster per tick less).
- **Blows on players**: a monster's blow lands as its target player (`takenMul(ref)`, `powerOnHurt`); a boss's quake
  then hurts every player within 3 tiles (`forPlayersNear`, join order). `playerDie` frees only the monsters set on
  the dying player's ref; nothing of another player changes.
- **Contributions and shares** (`killPayees(g, m, killer, allyKill)`, a fresh array per kill, contribution order):
  players *on* the kill = player refs with a contribution entry who are in the game. **0 or 1**: today's rule, `w = 1`:
  the one player is paid if killer, or `contrib > 0.3 x maxHp`, or `allyKill` (none on it: the killer if a player, else
  `allyKill` pays the acting player). **2 or more**: `total` = all finite positive contributions; `pool` = players'
  damage (present or not) + 0.5 x everyone else's; each present player with `v >= 0.05 x total` is paid
  `w = min(1, 1.2 x v / pool)`. The killing blow earns nothing more. Examples: 50/50 -> 0.6 each; 50/50 with an
  adventurer at 100 -> 0.4 each; 90/10 -> 1 and 0.12; 97/3 -> 1 and nothing.
- **Pay**: `killMonster` runs, for each payee as them: `teleKill`, `rewardPlayerKill(m, 0, w)`, `powerOnKill`,
  `attuneOnKill`, `act('kill')`; then the realm hooks: delve (`credited = pay.length > 0`), `onEliteDeath(g, m,
  killer, pay)`, raid, camp, place (each payee as them with `true`, or once with `false`), `onAgentKill` when the
  killer is not a player ref, `parties.onKill`. Every player on it hears `sfx kill`. `rewardPlayerKill(m, bonus, w)`:
  kills +1, XP `m.xp x w`, gold `x w`, every chance through `scaleChance(c, w)` (a sure drop, `c >= 1`, stays sure:
  each paid player rolls their own, so a boss's three gear rolls and its special stay whole), `pity += w`.
- **Personal loot**: `lootOwner()` = the acting player's ref when the game holds two players or more (or a keeper) and
  no realm phase runs; otherwise undefined (solo: always). So a payee's kill loot, elite spoils, a cache they open are
  theirs; loot dropped by the realm (monsters, camps, raids, caravans in a realm phase) is free. `canTake(l, ref)`:
  owner undefined or equal. `pickUp`, the auto pick-up loop and `clickWorld`'s loot search skip loot one cannot take,
  for its whole life (180 s).
- **Scaled elites and bosses**: on a player's first blow (`!m.contrib.has(src)`) on `m.elite || m.boss` (rift and
  world bosses) while `roster.length > 1`: `n` = present players with an entry + the striker, at most 5;
  `maxHp = round(baseHp x (1 + step x (n - 1)))`, step 0.5 elites, 0.7 bosses; `hp` grows by the same amount (damage
  taken stays); never lowered while it fights; a leash or a give-up of a non-boss calls `unscale` (back to `baseHp`)
  before it heals, and so does a grown non-boss with no target once no player of its fight is left (`fightGoesOn`:
  one in the game, with an entry, alive, within 13 tiles of its home), its contributions cleared as at a leash. A rift boss's saved bar (`s.rift.bossMaxHp`) follows. No change with one player.
- **Hot paths**: `quarry` is O(players) per idle aggressive monster per tick, allocation-free over `roster`; routing
  allocates one closure per blow landed (not per frame); solo, `withActor` on the acting actor in a realm phase only
  flips the stray flag.
**§4 Wave 1 behaviour, decided per site** (solo stays exact in each: one player = the old statement):
- elites.ts `onEliteDeath`: volatile burst `forPlayersNear(g, m.x, m.y, 2.5, () => g.hurtPlayer(dmg, m.level, m.name))`
  instead of the `g.p` test (agents' loop unchanged); then `for (const { a } of pay) g.withActor(a, () => { ...the old
  "if (playerCredited)" body, unchanged... })`; delete `playerCredited` and the TODO.
- worldboss.ts: the telegraph's `near` list pushes `charOf(g, a)` for every `a` of `g.roster` with `!a.rt.delve` and
  within 9 tiles (in roster order, before the agents); a telegraph's hit loops `g.roster` the same way (radius `t.r`)
  and hurts each with `g.withActor(a, () => g.hurtPlayer(...same args...))`. `onWorldBossDeath`: `nameOf(id)` =
  `actorOf(g, id)` ? `charOf(g, pa).name` : adventurer's name ?? 'a stranger'; in `contributors.forEach`, a present
  player (`actorOf`) runs the old `isMe` body inside `g.withActor(pa, ...)`, a ref that `isPlayerRef` but is gone gets
  nothing, an adventurer as before; the "did not deal enough damage" line: for each `[id]` of `ranked` with
  `actorOf(g, id)` and no contributor entry with that id, `g.withActor(pa, () => g.say(...same text...))`. Drop
  unused imports (`isMe`, `refOf`).
- sim.ts `onRiftBossKilled` (only this function): top line name `actorOf` ? `charOf(this.g, pa).name` : adventurer ??
  '?'; the loop: a present player with `share >= 0.03`: `this.g.withActor(pa, () => { rifts++; rewardPlayerKill(m,
  Math.min(1.5, share * 2)); checkGoals(); })` (weight 1: the rift has its own share rule); a gone player ref:
  nothing; an adventurer: as before.
- behaviors.ts: `victims` pushes `a.ref` for every `a` of `g.roster` whose `charOf` position passes `test`, before the
  delve/agents part; export `victims` and `caught` (tests). New local `floatOnPlayer(g, ref, text, color): boolean`
  (`g.byRef.get(ref)`; float at `charOf` x, y - 1.3, big; true if it floated). `caught`: float the catch text with it,
  else `g.sim.caught?.(...)`. The six `if (isMe(g, x)) g.float(g.p.x, g.p.y - 1.3, T, C, true)` sites ('Bowled over!',
  'Spined!', 'Swept!', 'Swept aside!', 'Thorns!', 'Pricked!') -> `floatOnPlayer(g, x, T, C)`. 'It splits!':
  `isPlayerRef(killer)`. The swoop give-up (`m.hp = m.maxHp; m.contrib.clear()`): `if (m.scaledFor !== undefined)
  unscale(m)` first. Imports: `charOf, isPlayerRef` from './actor', `unscale` from './shares'; drop `isMe`, `refOf`.
**§5 Tests**: the five `tests/s32-*.test.ts` files' `it.todo` lines are the scenarios (two players on the solo map,
`addActor` as in `tests/s31b-tick.test.ts`); the worked example is `tests/s32-combat.test.ts` "two players at 50/50".
Staging hints: elites `applyElite(m, ['volatile'], 'X the Kindled')` on a plain monster; world boss `spawnWorldBoss(g,
slot, leavesAt)` and `wbRuntime(g)`; rift `g.s.rift.active = true`, `g.spawnBoss(...)`, contributions in
`g.s.rift.contrib`, then `g.sim.onRiftBossKilled(m)`. Solo regressions: the named files in §7.
**§6 Swarm wave 1** (file-disjoint; game.ts in none): W1.1 behaviors · W1.2 elites · W1.3 worldboss · W1.4 sim rift ·
W1.5 kernel tests (texts in the PLAN report). A kernel bug a W1.5 test finds goes back to the gameplay programmer
(HANDBACK with the failing assertion), never fixed in game.ts by the builder.
**§7 Checks after the wave** (test-runner, `HM_TEST_WORKERS=2`, never the full suite, never `--changed`: game.ts
changed): `npm run typecheck`; `npx vitest run tests/s32-combat.test.ts tests/s32-behaviors.test.ts
tests/s32-elites.test.ts tests/s32-worldboss.test.ts tests/s32-rift.test.ts tests/actor.test.ts
tests/s31b-tick.test.ts tests/qa_s31b.test.ts tests/qa_s31b_server.test.ts tests/elites.test.ts
tests/worldboss.test.ts tests/monsters2.test.ts tests/monsters3.test.ts tests/monsters4.test.ts tests/monsters5.test.ts
tests/monsters51.test.ts tests/monsters6.test.ts tests/monsters7.test.ts tests/behaviorfx.test.ts tests/hurlers3.test.ts
tests/scenarios.test.ts tests/party4.test.ts tests/parties.test.ts tests/delve2.test.ts tests/dungeon.test.ts
tests/sets.test.ts tests/attune2.test.ts tests/realm2mons.test.ts tests/camptales.test.ts`; both simhash pins
(`--core --expect 18357dc44c8c5b97744c30944854edb337c8c7df`, `--expect 72292be38637f26a4bf3a11eab830d84737b4e0d`);
`npm run build`. **QA attacks** (qa-tester): two-actor scenarios (a pair, then three, on one elite, a rift boss, a world
boss: pay, owners, growth, a leash mid-fight; one dies mid-fight; one leaves mid-fight and the kill still pays the
other; a cleave or thorn in the other's name); personal loot never taken by the other through pick-up, click, the
`loot` action or the S2 host's `loot` intent; save bytes: a solo save written before and after a 10 min fight is
identical in shape (no `owner`, no new keys), `pity` fractional only with two players; tick cost: `quarry` with 1 and 4
players over the solo map's monsters (node bench as in S3.1b §8, the median within noise for 1 player).
**§8 Scope guard (S3.3+)**: places' first kill (`gw_den` marked on the shared save: the first payee has it) -> S3.3;
per-player play data (`teleHit`, `teleKill`, `teleHurt`, `teleDeath` write the shared `tele`) -> S3.4; the encoder's
loot filter (`ViewEncoder.lootDiff` skips `!canTake(l, viewer ref)`) and the S2 host's `loot` intent check -> S3.6 /
S3.7 (`pickUp` already refuses); parties: roles' `dmgMul`/`takenMul`, `parties.onKill`'s own crediting, `mateOwnRolls`
and the party gold cut per player, the "partymate within 14 tiles" eligibility, the party line on a personal rare drop
-> S3.10; reactions naming the right player (`reactToPlayerElite`, `reactToPlayerDrop`, hunters' rescues) -> S3.11;
the Stair (`allyKill`, `onDelveKill`, `victims`' and `posOf`'s delve branches, `quietGround`'s delve test) -> S3.12;
the faucet check with 1, 2, 4 actors and the health steps' tuning -> S3.14.

## Build plan S3.3: `PlayerWorld` part 1 (gameplay, 2026-12-20)
**Decision: split by system.** **S3.3a (this branch)**: ruins (per player) and the moon's boon, outposts, explored,
goals, lore, attune, sets, travel. **S3.3b (its own branch and PLAN)**: places. Why: places.ts (1,470 lines) mixes in one
save and one runtime the player's finds, the realm's cairn stones, realm events with per-player halves (omens) and a
realm monster woken by one player (Old Rootgrubber, with S3.2's first-kill follow-up); that is a kernel of its own,
and the other eight systems are small. S3.3a's code is the kernel (done, committed); the swarm writes the tests.
**Invariant (checked on the skeleton)**: solo play and the solo save are byte-identical: one actor, `mine === g.s`,
every per-player half runs at its old place in the tick. No `state.ts` change, no `SAVE_VERSION` bump. Pins:
`--core` 18357dc4..., full 72292be3... (both equal on the skeleton); `tests/s33-save.test.ts` pins the v1 fixture's
bytes after load (bd9333c8) and after a scripted session over ruins, the moon, Sallowmere and a minute of play (305c8e98),
both printed by main at v0.198.0 before any change.

**§1 Shape** (actor.ts, done). `PlayerWorldKey = 'ruins' | 'outpost' | 'realm2'` (S3.3b adds `'places'`, S3.5 its keys);
`PlayerWorld = Pick<GameState, PlayerWorldKey>`, every field optional. A key moves **whole**: the solo actor's `mine` is
the GameState itself (its objects are the storage, so the save keeps its shape); a joiner gets `newPlayerWorld()` (`{}`,
`addActor`'s default now; S3.6 passes the saved one); the keeper gets its own `{}` (a stray write lands there, never in
the realm). Realm-wide fields that live inside a moved key (`ruins.by` and the days adventurers write in `ruins.d`,
`outpost.tally`, `outpost.ports`) are always read and written on `g.s` (solo the same object); in a joiner's own object
they are dead defaults (`tally: 0`). Helpers: `mine(g)` (the acting player's; a stray in a realm phase, like `refOf`),
`someMine(g, test)` (any player in the game, read without acting: no stray), `Game.eachPlayer(fn)` (each player in join
order as the acting one, from inside a realm phase, at the solo statement's place).
**§2 The patterns** (worked example: outpost.ts + caravans.ts):
- **P1 player field**: `g.s.<key>` / `ensureX(g.s)` in code acting for the player -> `mine(g).<key>` / `ensureX(mine(g))`;
  `ensureX(s: Pick<GameState, '<key>'>)`.
- **P2 realm field inside a moved key**: unchanged, on `g.s`.
- **P3 split tick**: a per-frame system called from `worldTick` (a realm phase) keeps its realm half there (throttle,
  announcement; the old `g.delve` gate becomes `g.roster.every((a) => a.rt.delve)`, the same value solo) and runs its
  player half with `g.eachPlayer(() => half(g))`, whose `g.delve` gate is the acting player's.
  Gates: `everyBelow(g)` (actor.ts, allocation-free) in every realm half; outpost.ts has two: `site(g)` (the acting
  player's `g.delve`) only in the player halves (`restMul`, `respawnPoint`, `outpostLook`), `realmSite(g)` in the realm
  ones (`outpostTick`'s throttle, `outpostSimTick`, `sendToStockade`, `outpostVisitAct`, `outpostTrade`,
  `outpostTradeAct`, `outpostHaunts`) (fix from W1.5's keeper test: 301 strays from `outpostSimTick`).
- **P4 realm reader of a player's flag**: `someMine(g, (w) => ...)` (solo: the player's flag).
**§3 Per system (closed)**:
| System | Moves behind the player | Stays realm | A joiner starts with | Done in |
|---|---|---|---|---|
| ruins | `ruins.d` (their searches), `dry`, `n`, `relics`, `moon` | `ruins.by`, the adventurers' days (ruinwalks.ts untouched), `moonSeen` (the moonrise line, once) | nothing searched, no boon | kernel: `ruinSearched`, `searchRuin`, `moonTick` P3, boon, `ringQuestTick` |
| outposts | `outpost.seen`, `found` | `tally`, `ports` (factor.ts), the runtime | nothing seen | kernel: `outpostSeen/Found`, `outpostTick` P3, `outpostFoundByAny`; caravans `toScorch`/`quietScorch` P4 |
| explored | `realm2.explored` | - | an empty mask (or their saved one) | kernel: `Game.exploreHere` per player; `markExplored`/`exploredMask` take a `PlayerWorld` |
| goals | nothing: `goalsDone` is on `PlayerState`, `checkGoals` runs per actor in A2 (S3.1b) | the 2 s goal clock | no goals done | tests only. Goal checks on `g.s.homestead` / `g.s.works.mine` follow S3.5; on `placeFound` etc. S3.3b |
| lore | nothing: `PlayerState.lore` | the lore runtime (adventurers' streams) | no lore | tests only. The shelf (`s.homestead.shelf` in `loreTuning`/`setComplete`) follows S3.5 |
| attune | nothing: `PlayerState.attune`/`gattune`, runtime per actor (S3.1b) | - | no picks | tests only |
| sets | nothing: powers from the actor's own equip, runtime per actor (S3.1b) | - | - | tests only |
| travel | nothing: adventurers' trips only (S3.1b audit) | all | - | no change, no test |
Ruin rule, decided: a player searches each ruin once per realm day; an adventurer's pick closes it only for the solo
(first) actor, whose `d` is the realm's (today's rule); a joiner's never. Two players searching one ruin the same day
roll the same find (pure roll of seed, site, day) with their own dry streak. Ledger `ruins` counts every search.
**§4 Swarm (one wave, tests only; the code is in)**: W1.1 `tests/s33-ruins.test.ts` · W1.2 `tests/s33-explored.test.ts` ·
W1.3 `tests/s33-player.test.ts` · W1.4 `tests/s33-outpost.test.ts` (its worked example stays) · W1.5
`tests/s33-keeper.test.ts`. Each fills its file's `it.todo` lines (the scenario is the todo's text), setup as
`tests/s33-outpost.test.ts`. A failing assertion that points at `src/` is a HANDBACK to the gameplay programmer with
the assertion and its values: builders change no file under `src/`.
**§5 Checks after the wave** (test-runner, `HM_TEST_WORKERS=2`, one vitest process, never the full suite, never
`--changed`: game.ts changed): `npm run typecheck`; `npx vitest run tests/s33-save.test.ts tests/s33-outpost.test.ts
tests/s33-ruins.test.ts tests/s33-explored.test.ts tests/s33-player.test.ts tests/s33-keeper.test.ts tests/actor.test.ts
tests/s31b-tick.test.ts tests/qa_s31b.test.ts tests/qa_s31b_server.test.ts tests/s32-combat.test.ts tests/qa_s32.test.ts
tests/s32-behaviors.test.ts tests/s32-elites.test.ts tests/s32-worldboss.test.ts tests/s32-rift.test.ts tests/outpost.test.ts tests/outpost2.test.ts tests/outpost2_trade.test.ts tests/outpost2_haulers.test.ts
tests/qa_outpost2_walk.test.ts tests/ruins.test.ts tests/landmarks.test.ts tests/landmarks4.test.ts
tests/questchap2.test.ts tests/questtext.test.ts tests/questroles.test.ts tests/caravans.test.ts tests/caravans2.test.ts
tests/caravans3.test.ts tests/caravans4.test.ts tests/realm2map.test.ts tests/server-realm.test.ts
tests/server-realmops.test.ts tests/goalmarker.test.ts tests/domfree.test.ts`; then `npx vitest run
tests/realm2places.test.ts -t "through the harness"`; both pins (`npx vite-node scripts/simhash.ts --core --expect
18357dc44c8c5b97744c30944854edb337c8c7df`, `npx vite-node scripts/simhash.ts --expect
72292be38637f26a4bf3a11eab830d84737b4e0d`); `npm run build`. Measured on the skeleton: all green, both pins equal.
**QA attacks**: two and three actors: the same ruin, the same day, in every order, with and without an adventurer's pick
first; the full moon with players in and out of rings and one below the Stair; Sallowmere and Scorchwell found by the
second actor only (caravans' road, respawn point, the goal); a joiner with a saved `PlayerWorld` (found, searched,
explored); a keeper + players for 10 min of realm time with `g.onStray` filtered to ruins/outpost/explored frames (0);
the solo save: the fixture test plus an old save of each shape (`ruins`, `outpost` absent / present / damaged) loaded
and saved without new keys; `addActor`'s new default (a fresh world) against every S3.1b/S3.2 test that adds a player.
**§6 Left for later (named)**: **S3.3b** places: `'places'` joins the key; per player `found`, `seen`, `d` (cairn, hive,
shrine, forge, harp, lantern days), `n`, `ss`, `om`; realm `stones`; `PlacesRuntime` split: realm (`r`, `check`, `boar`
+ new `boarBy` (the waker's ref), visits, chat, `done`, `coarse`, `omenLog`, `omenCheck`, new `omenKeys` site -> key,
seeded from every actor's saved `om`) and per actor (`WeakMap<Actor>`: `warnAt`, `nextOmenNote`, `omens`); `placesTick`
P3 (seen pins and the boar's sleep by its waker per player; omens: a new threat near a place starts each player's omen,
then the realm half once: log, the adventurer's deed and line; passing and expiry per player); `onPlaceFoeDeath` per
payee marks each payee's own first kill (closes S3.2 §8's follow-up); other readers: `quests.ts` journal (P1),
`homestead.ts trophyEarned` (takes the character's world with S3.5), `save.ts` migrations untouched. **S3.5**:
`homestead`, `works.mine` and the goals and lore shelf reading them. **S3.6**: the player document carries the
`PlayerWorld` (repaired by the `ensureX` of each present key at join); the realm document keeps only the realm halves
(`ruins.by` and adventurers' days, `outpost.tally`/`ports`, `places.stones`); `swapPlayer`'s `g.s.realm2` swap goes:
each actor brings its own `mine`. **Unassigned**: `intros` (UI-only, client-side: likely never needs moving; S3.13a
decides).

## Build plan S3.3b: places (gameplay, 2026-12-21)
**Decision**: the subtle part is a kernel (done, committed): the omens' realm / player split, the two runtimes, the
hook's new signature. The rest of `src` is one builder ticket (one file holds it all: places.ts), then five test
tickets in parallel (§7). Stacked on S3.3a (`feat/s33-playerworld`): the patterns P1-P4 of "Build plan S3.3" §2 apply.
**Invariant**: solo play and the solo save are byte-identical; no `state.ts` change, no `SAVE_VERSION` bump. Pins taken
before the first edit: simhash full `01db52c185ff4f9231f4851a8f3d45ffde274237`, `--core`
`98775d57314816ffea689d683b4eb420e626b75a` (main v0.205.1, S3.3a neutral); `tests/s33b-save.test.ts` (every kind of place
over four days, omens, a reload, the boar three ways: `places`, tonics and every line and event), and with
`S33B_LIVE=1` the whole save after three live minutes of visits. All equal on the skeleton and with W1.1's text below.

**§1 The fields** (`'places'` joins `PlayerWorldKey`; the key moves whole, solo `mine(g).places === g.s.places`):
| Field | Side | Why |
|---|---|---|
| `found`, `seen` | player | finds and map pins drive their goals, journal, sprites and one-off rewards |
| `d` (cairn, shrine, forge, beacon, harp, lantern, hive) | player | "once a realm day" is a promise to each player; one player's visit must not spend another's |
| `n` (story stages) | player | a story is told to the one who does its work; a joiner starts it from the first line |
| `ss` (seasonal offerings) | player | one gift per player per turn of the season |
| `om` (unread omens: `mark`, `kept`, `endAt`) | player | read once each; `mark`/`kept` compare that player's own rifts and colossi |
| `stones` | **realm** (`g.s.places.stones`) | one cairn, everybody's stones; a joiner's own `stones` is a dead 0 |
| runtime `r`, `check`, `nextVisitAt`, `nextWildAt`, `nextChatAt`, `done`, `coarse`, counters, `omenCheck`, `omenLog` | realm | adventurers, the Chronicle, one clock and one rng stream |
| runtime `boar`, new `boarBy` (the waker's ref) | realm | one Rootgrubber in the world |
| runtime `omens` (now `{ key, endAt }` per place) | realm | which event the realm already answered |
| runtime `warnAt`, `nextOmenNote`, `omens` (full) | player: `PlayerPlaces`, `WeakMap<Actor>` | their click, their chat, their omen |

**§2 The kernel (done)**: actor.ts the key; places.ts `ensurePlaces(s: Pick<PlayerWorld, 'places'>)`, `playerPlaces(g)`,
`PlacesRuntime.omens/boarBy`, `placesTick` (P3) with `seePlaces`, `omenAge`, `omenDue`, `omensTick`, `agePlayerOmens`,
`startOmen` (player half), `realmOmen` (realm half), `placeOmen`, `saveOmens`, `onPlaceFoeDeath(g, m, pay: Payee[])` with
`firstBoar`; game.ts `killMonster` passes `pay` (**game.ts is finished: no ticket touches it**). 116 lines of code.

**§3 Every reader and writer** (phase: A = a player acts, R = realm phase, V = view, i.e. render/ui as the client's actor):
| Site | Phase | Side | New form | By |
|---|---|---|---|---|
| places.ts `placeStage` `placeFound` `placeSeen` `cairnDoneToday` `usedToday` (so `pagesFound` `beaconLit` `harpWhole` `lanternLit` `placeSpent` `lookoutView`) | A, V | player | `mine(g).places` | W1.1 |
| places.ts `cairnStones` | A, V | realm | unchanged | - |
| places.ts `usePlace` (all kinds, `useBeacon` `useHarp` `useLantern` `useHive` through its `save`), `seasonGift`, `lookAtRealmSite`, `readOmen` | A | player; the cairn's `stones++` realm | `ensurePlaces(mine(g))`; `layStones(g)` | W1.1 |
| places.ts `placesTick` / `seePlaces` | R / per player | player | P3, `everyBelow`, `eachPlayer` | kernel |
| places.ts `omensTick`, `agePlayerOmens`, `startOmen`, `realmOmen`, `saveOmens`, `placeOmen`, `omenReady` | R, per player, V | split | §4 | kernel |
| places.ts the boar's sleep in `placesTick` | R | realm | `settleBoar` | W1.1 |
| places.ts `wakeRootgrubber`, `rootgrubber` | A; A, V | realm | `boarBy = refOf(g)`; unchanged | kernel |
| places.ts `onPlaceFoeDeath` / `firstBoar` | R or A / per payee | split | §4 | kernel + W1.1 |
| places.ts `placesSimTick` | R (sim) | realm | gate `everyBelow(g)` | W1.1 |
| places.ts `placeVisitAct` | R (sim) | realm; lit / cold lines read players' stages | `layStones(g)`; `stageByAny` (P4) | W1.1 |
| places.ts `placesCoarse`, `placeStories` | offline; R (chronicle) | realm | `layStones(g, n)`; unchanged | W1.1 |
| quests.ts `tickQuests` (journal) | A2 | player | `mine(g).places?.found` | W1.1 |
| quests.ts `stateHolds`, `stepCount`; goals.ts checks; ui/chatplaces, ui/realmmap; render/places, renderer | A2; V | player | none (through the accessors) | - |
| save.ts `migrate` (`ensurePlaces(raw)`), migration 1 | load | the solo document | none (never edit a released migration) | - |
| homestead.ts `trophyEarned` ('tusk') | A, V | player, but the croft is still the realm's `g.s.homestead` | left on `s.places` | S3.5 |
| server/realm.ts `siteState`, net/realmview.ts `sites.places` | host, client | both halves in one object | §5 | S3.6, S3.7 |

**§4 The shared rules (closed)**
- **Cairn stones**: each player lays one stone per realm day (every land's cairn shares that day, as today); every stone,
  a player's, an adventurer's or the offline ones, raises the one count on `g.s`. The toast says the realm's count.
- **Omens**: a threat (rift, colossus) within 24 tiles of a landmark starts, for each player above ground, their own omen
  (their lore line by their own `seen` / distance / 20 s quiet, their `mark`); then **once** the realm's half: the log for
  the Chronicle, the nearest adventurer's deed and line. The realm keeps its own `{ key, endAt }` per place and runs the
  same two pure functions (`omenAge`, `omenDue`), so it answers with nobody's omen (a claimed, late or missing one)
  mattering; solo the two run in lockstep (same seed from `om`, same tick, same rule). A player who joins, or comes up from
  the Stair, while the threat is abroad gets theirs then; one who is below when it ends sees it pass when they are back
  (today's solo rule). Realm keys are seeded at the first tick from every present player's `om`, the latest per place.
- **Old Rootgrubber**: one at a time. Any player whose own `gw_den` is not found may wake him; while he is awake another's
  click does nothing (as today). The under-level warning is per player. *His players* = the waker and whoever has a
  contribution entry on him. He goes back to sleep when none of them is alive, above ground and within `SLEEP_RANGE`
  (24) of the wallow; each of them present hears it. A bystander or an adventurer never keeps him awake.
- **First kills**: every payee of `killPayees` runs `firstBoar` as themselves: the first time, `gw_den` found, the 30 gold
  and a sure gear roll of their own (`lootOwner`), their goal. A payee who has him already gets the kill's pay only. His
  players who are not paid and have not found him hear "fell to someone else's blade" and can wake him again.
- **An adventurer's visit** changes the realm only: a stone, a comb in their own bags, a deed, a line. It never marks a
  player's find, day or stage. Their "lit / cold" line follows the best stage any player *in the game* has.
**§5 Client, wire, server**: nothing yet. Solo and the S2 host hold one actor whose `mine` is `g.s`, so `siteState()`
still sends one whole object. **S3.6**: the player document carries `places` without `stones`, the realm document
`{ stones }` only; `ensurePlaces` repairs both; `siteState` becomes per viewer: `{ ...viewer.mine.places, stones }`.
**S3.7**: the client never ticks places, and `playerPlaces` reads `om` once per actor: when `sites.places` arrives the
view must drop that cache (a `resetPlayerPlaces(g)` of one line, added there); `rootgrubber(g)` on the client needs the
boar as a monster in view. The solo map's omens do not run on a chunked realm before R2 (no rift, no colossus).

**§6 Skeleton and tests**: `tests/s33b-kit.ts` (staging, no builder edits it), `tests/s33b-omens.test.ts` (first test: the
**worked example**), `-finds`, `-realm`, `-boar`, `-keeper` (`it.todo` titles are the scenarios), `tests/s33b-save.test.ts`
(the pins, done). On the skeleton everything compiles and the pins hold; two-player finds are right only after W1.1.

**§7 Swarm tickets** (all `builder` = Sonnet; nothing here is bulk enough for a data-clerk)
```
Swarm ticket S3.3b-W1.1 · builder
Worktree: C:\dev\wt-s33b-places (shared: no commit) · Plan: docs/design/server-s3.md "Build plan S3.3b" §3, §4
Files (only these): src/game/places.ts, src/game/quests.ts
Do, in places.ts (search the quoted text; nothing else in the file changes):
 1. Import from './actor': charOf, everyBelow, mine, refOf, someMine, type Actor, type PlayerWorld.
 2. placeStage: `stageIn(mine(g), id)`; below it add
      const stageIn = (w: PlayerWorld, id: string): number => w.places?.n?.[id] ?? 0;
      /** Has any player in the game brought a place's story to `stage` (what an adventurer standing there sees)? */
      const stageByAny = (g: Game, id: string, stage: number): boolean => someMine(g, (w) => stageIn(w, id) >= stage);
 3. placeFound, placeSeen, cairnDoneToday, usedToday: `g.s.places` -> `mine(g).places`. cairnStones stays on g.s; below it:
      /** The realm lays `n` more stones on the cairn: how many it has now. */
      function layStones(g: Game, n = 1): number {
        const p = ensurePlaces(g.s);
        p.stones += n;
        return p.stones;
      }
 4. usePlace, lookAtRealmSite, readOmen, firstBoar: `ensurePlaces(g.s)` -> `ensurePlaces(mine(g))` (4 sites).
    usePlace case 'cairn': `save.stones++;` -> `const stones = layStones(g);`, the toast's `${save.stones} now` -> `${stones} now`.
 5. placesTick: everything after `omensTick(g, rt, force);` (from the line marked W1.1) -> `settleBoar(g, rt);`, and after it:
      /** Is `a` one of the awake Old Rootgrubber's players: who woke him, or who has struck him? */
      const boarPlayer = (rt: PlacesRuntime, m: Monster, a: Actor): boolean => a.ref === rt.boarBy || m.contrib.has(a.ref);

      /** Realm: once none of his players is alive, above ground and within SLEEP_RANGE of the wallow, he goes back to sleep. */
      function settleBoar(g: Game, rt: PlacesRuntime) {
        if (rt.boar?.dead) rt.boar = null;
        const m = rt.boar;
        const den = m && placeSite(g, 'gw_den');
        if (!m || !den) return;
        for (const a of g.roster) {
          if (a.rt.delve || !boarPlayer(rt, m, a)) continue;
          const c = charOf(g, a);
          if (c.hp > 0 && dist(c.x, c.y, den.x + 0.5, den.y + 0.5) <= SLEEP_RANGE) return;
        }
        // they walked off (or woke up in town): it lumbers back into the wallow to sleep it off
        m.dead = true;
        rt.boar = null;
        for (const a of g.roster) if (boarPlayer(rt, m, a)) g.withActor(a, () => g.system(<the old line and colour, unchanged>));
      }
 6. onPlaceFoeDeath: the `// W1.1` comment and the `if (!pay.length)` line ->
      // his other players (not paid, their first kill still to come) hear of it
      if (!rt) return;
      for (const a of g.roster) {
        if (!boarPlayer(rt, m, a) || pay.some((p) => p.a === a)) continue;
        g.withActor(a, () => {
          if (!placeFound(g, 'gw_den')) g.system(<the old line and colour, unchanged>);
        });
      }
 7. placesSimTick: `g.sim.isQuiet || g.delve` -> `g.sim.isQuiet || everyBelow(g)`.
 8. placeVisitAct: the cairn's `const save = ensurePlaces(g.s); save.stones++;` -> `const stones = layStones(g);`, its line's
    `n: save.stones` -> `n: stones`; `beaconLit(g) ?` -> `stageByAny(g, 'ar_beacon', BEACON_LIT) ?`, `harpWhole(g) ?` ->
    `stageByAny(g, 'ww_harp', HARP_STAGES) ?`, `lanternLit(g) ?` -> `stageByAny(g, 'mf_lantern', LANTERN_STAGES) ?`.
 9. placesCoarse: `ensurePlaces(g.s).stones += n;` -> `layStones(g, n);`.
Do, in quests.ts: tickQuests `const found = g.s.places?.found;` -> `const found = mine(g).places?.found;`; import `mine`.
Never change the order of statements or of any rng draw (rt.r, g.r): a failing pin is a HANDBACK, never a re-pin.
Tests: none to write. Run S33B_LIVE=1 HM_TEST_WORKERS=2 npx vitest run tests/s33b-save.test.ts tests/s33b-omens.test.ts
  tests/firsthours2.test.ts tests/firsthours4.test.ts tests/firsthours5.test.ts tests/firsthours6.test.ts tests/quests.test.ts
Done when: they pass; `npx tsc --noEmit` is clean; grep "g\.s\.places" in places.ts gives one code line (cairnStones) and
  "ensurePlaces(g\.s)" one (layStones); no "W1.1" left in src.
```
Wave 2 (after W1.1 is committed; five tickets in parallel, one test file each). Common to all five: *Worktree as above, no
commit. Files: only the one named; never `src/`, never `tests/s33b-kit.ts`. Turn each `it.todo` into a test of the same title
that asserts everything the title says; copy the shape of the worked example (`tests/s33b-omens.test.ts`, first test) and
stage with the kit. Texts and numbers come from `src/data/places.ts` imports, never typed again. A failing assertion that
points at `src/` or a title you cannot stage is a HANDBACK with the assertion and its values. Tests: `HM_TEST_WORKERS=2 npx
vitest run <your file>`. Done when: no `it.todo` left in the file, all pass twice in a row, `npx tsc --noEmit` clean for it.*
```
Swarm ticket S3.3b-W2.1 · builder · Files: tests/s33b-finds.test.ts (11) · Plan §1, §4
  Hints: goods and coin: compare charOf(g, x).gold and countMat(charOf(g, x).inv, id) before and after; checks: GOALS.find(...)!.check(g)
  inside as(); inSeason: copy the helper of tests/firsthours4.test.ts; next day: g.s.time += RUIN_DAY (src/game/ruins.ts).
Swarm ticket S3.3b-W2.2 · builder · Files: tests/s33b-realm.test.ts (6) · Plan §4 "Cairn stones", "An adventurer's visit"
  Hints: to repeat a visit: rt.done.delete(w.id); rt.nextChatAt = 0; g.sim.rt.get(w.id)!.path = []; set w.task again; the
  witness stands on a tile next to the place (the player's standBy spot); collector: (g.sim as any).queueLine = (_n, t) => out.push(t).
Swarm ticket S3.3b-W2.3 · builder · Files: tests/s33b-omens.test.ts (10; its first test stays as it is) · Plan §4 "Omens"
  Hints: always placesTick(g, true); time moves by g.s.time += n; "goes below": b.rt.delve = {} as never, back: = null.
Swarm ticket S3.3b-W2.4 · builder · Files: tests/s33b-boar.test.ts (10) · Plan §4 "Old Rootgrubber", "First kills"
  Hints: combat level: charOf(g, x).xp.combat = 9000; half each: m.contrib.set(ref, m.maxHp / 2) for both, m.hp = 1, then
  g.hitMonster(m, 1e6, a.ref); under 5%: set b's entry to 0.03 x maxHp and a's to 0.97 x; off: put(g, x, den.x + SLEEP_RANGE + 2, den.y).
Swarm ticket S3.3b-W2.5 · builder · Files: tests/s33b-keeper.test.ts (4) · Plan §3
  Hints: copy the onStray collector of tests/s33-keeper.test.ts; b wakes the boar with as(g, b, ...) before the updates and is then
  put by the cairn; the realm-phase kill: (g as any).inRealm(() => g.hitMonster(rootgrubber(g)!, 1e6, g.s.agents[0].id), 0).
```
**§8 Checks after the wave** (test-runner, one vitest process at a time, never the full suite, never `--changed`, never port
8787). After W1.1 and again after wave 2:
1. `npm run typecheck`
2. `S33B_LIVE=1 HM_TEST_WORKERS=2 npx vitest run tests/s33b-save.test.ts tests/s33b-omens.test.ts tests/s33b-finds.test.ts
   tests/s33b-realm.test.ts tests/s33b-boar.test.ts tests/s33b-keeper.test.ts tests/s33-save.test.ts tests/s33-keeper.test.ts
   tests/s33-ruins.test.ts tests/s33-outpost.test.ts tests/s33-explored.test.ts tests/s33-player.test.ts tests/qa_s33.test.ts
   tests/s32-combat.test.ts tests/s32-elites.test.ts tests/qa_s32.test.ts tests/actor.test.ts tests/s31b-tick.test.ts
   tests/qa_s31b.test.ts tests/qa_s31b_server.test.ts tests/firsthours2.test.ts tests/firsthours3.test.ts
   tests/firsthours4.test.ts tests/firsthours5.test.ts tests/firsthours6.test.ts tests/quests.test.ts tests/questch1.test.ts
   tests/questchap2.test.ts tests/questrewards.test.ts tests/questroles.test.ts tests/questtext.test.ts tests/goalmarker.test.ts
   tests/sunkchest.test.ts tests/tipplace.test.ts tests/roadcamps.test.ts tests/monsters6.test.ts tests/qa-1134.test.ts
   tests/realm2places.test.ts tests/savediet.test.ts tests/server-realm.test.ts tests/server-realmops.test.ts
   tests/domfree.test.ts`
3. `npx vite-node scripts/simhash.ts --expect 01db52c185ff4f9231f4851a8f3d45ffde274237`
4. `npx vite-node scripts/simhash.ts --core --expect 98775d57314816ffea689d683b4eb420e626b75a`
5. `npm run build` · 6. `npm run server:build`
If the branch is rebased on a main whose own simhash moved, take 3 and 4 (and `LIVE` in s33b-save) from that main first.
**QA attacks**: three players joining, leaving and going below in every order around one omen and one boar; the waker leaves
in the tick he dies; a solo save of each shape (`places` absent, without `n`/`ss`/`om`, damaged) loaded, played, saved
without new keys; a joiner with a saved world whose `om` names a threat still abroad; 10 min with a keeper, 0 strays.
**§9 Risks and what is left**: `everyBelow` is true when the game holds *no* player, so visits, omens (and S3.3a's stockade)
stop on an empty server: S3.6 decides, with one change in actor.ts. `removeActor` drops the runtime half only: the omens
already live in `mine.places.om` at every change. An offline player's lit beacon reads "cold" in adventurers' lines until
they join. `places` ledger gold now grows per player (each has their one-offs): S3.14's faucet check covers it.
'tusk' on the trophy wall follows S3.5.

## Build plan S3.4a: the market by player (gameplay, 2026-12-21)
**Decision: split.** **S3.4a (this branch)**: who owns an order and a listing, who is paid and told, the mail of a player who
is away, mailboxes, the coin supply, play data (`tele`) per player. **S3.4b (its own PLAN)**: contracts and needs per player
(standing, titles, commissions, the Moot's order, gatherings) and caravan shares. Why: the market is one flow (order -> fill ->
pay -> tell) that one QA gate can judge; `contracts` mixes board and player in one object read by some 40 sites, the client's
panels among them, and needs its own kernel (a commission addressed to a player). S3.4b's rules are closed in §7.
Stacked on S3.3b: patterns P1-P4 ("Build plan S3.3" §2) and R1-R6 ("Build plan S3.1b" §5) apply.

**§1 Invariants, pinned before the first edit** (1898179; all equal on the kernel and with the texts of W1.1-W1.3 applied):
- `tests/s34-save.test.ts`, a scripted solo session on the v1 fixture (orders that fill at once, rest, fill in parts, are
  cancelled; gear listed, sold, taken down, bought; full bags, the mailbox; a request, a gear order, the Moot's order, a need, a
  jewel bought off the player; a fight, a hurt; a snapshot; a reload). `LEDGER`: every faucet and sink, the tax, the coin
  supply, in plain numbers; `SCRIPT`: market, contracts, purse, bags, xp, counters, play data and every line and toast; `LIVE`
  (`S34_LIVE=1`): the whole save, every line and the ledger after 2 h away and 3 live minutes of adventurers trading.
- simhash full `01db52c185ff4f9231f4851a8f3d45ffde274237`, `--core` `98775d57314816ffea689d683b4eb420e626b75a` (main v0.205.1;
  the hash holds the ledger of 54 h). v0.205.2 changed `src/ui` and `src/render` only.
- No `SAVE_VERSION` bump. `MarketState.away` is optional and never made in a solo game.
- With a keeper: zero stray reads from the market's code over 1,200 ticks (prototype: 0; coin drift 3e-10).

**§2 The fields**
| Field | Side | Why |
|---|---|---|
| `market.orders`, `listings`, `history`, `nextId`, `taxCollected` | realm | one book, one price, one tax for all; `owner` / `seller` hold a ref |
| `market.mailbox` | player: `mailboxOf(g)` = `g.s.market.mailbox` for the actor whose `mine` is `g.s` (solo), else `mine.mailbox` | goods that did not fit in *their* bags; saved with them |
| new `market.away[ref]: AwayMail` | realm | what came for a player who is not in the game, and in how many sales |
| `ledger` | realm | tags unchanged; one trade, one tax |
| `tele.p` | player: `tele(mine(g)).p` | their time, xp, gold, kills: the faucet per head is read off it (S3.6 `/status`) |
| `tele.b`, `errors`, `sessions`, `away` | realm, on `g.s` | the adventurers' half; dead defaults in a joiner's own |

**§3 The shared rules (closed)**
- **Ownership**: the ref on the order or listing, for good. Only its owner cancels or delists. No self trading goes by ref:
  one's own resting orders are skipped; two players trade like any two traders.
- **A player who leaves** keeps their orders and listings on the book: players' orders never expire (as today), nobody else can
  take them down, adventurers and players fill them live and offline. Coin, goods and gear they are owed go to `away[ref]`. A
  character that is deleted: S3.6 (§8).
- **They join**: `addActor` hands `away[ref]` over in the same turn, as them: the entry is taken off the realm first, then
  gold to the purse (earned now, each sale one of theirs), goods and gear to the bags, the rest to their mailbox, and one
  toast. At most `AWAY_GEAR` (200) pieces of gear are kept per ref, past it a piece comes as its vendor price (ledger `vendor`);
  goods add up per kind and gold is one number, so nothing else grows. Quests do not count fills made while away.
- **In the game, wherever they stand**: paid at once, as in solo (purse; bags, then mailbox).
- **Tax and ledger**: the seller's net is what is mailed; the tax was taken at the fill. `away`, mailboxes and all purses in the
  game are in `moneySupply(s, g)`; a purse outside the game is not. Nothing is written to the ledger when mail is handed over.
- **Who hears what**: "X bought your [...]" and "Sold: ..." go to the seller if they are in the game (`tellSeller`), whoever
  buys, an adventurer or another player; an absent seller gets only the toast at their join. A resting material order fills
  silently, as today.
- **Adventurers' feelings**: a fill warms the adventurer to the ref they traded with; the undercut and the rival's price look at
  the ask's owner. All by ref, also while that player is away.
- **The Chronicle** names any player in the game; an absent one is "an absent wayfarer".
- **One request, two players**: first in the tick's order takes it; the second gets `gone` and loses nothing (holds already).

**§4 Every reader and writer** (A = a player acts, R = realm phase, V = view)
| Site | Phase | Rule | By |
|---|---|---|---|
| game.ts `credit`, `giveMat`, `giveItem` | A, R | in the game: `withActor` (as before); an absent player's ref: `awayGold/Mat/Item` | kernel |
| game.ts `finishCraft` overflow | A | `mailMat` -> `mailboxOf` | kernel |
| game.ts `addActor` | join | `collectAway` as the joiner | kernel |
| history.ts `moneySupply`, `takeSnapshot`, `History.tick` | R, V | optional `g`: all players' purses and mailboxes; the client keeps `moneySupply(g.s)` | kernel |
| market.ts (all) | A, R | unchanged: owners are strings, player refs never expire | - |
| playerops.ts `claimMailbox`; `buyGearListing`; the rest | A | `mailboxOf(g)`; tells a player seller; unchanged | W1.3 |
| bonds.ts `onTrade`, `onPlayerUndercut`, `rivalPrice` | R (A at a campfire) | by the ref on the order | W1.1 |
| sim.ts `tradeAtPost`: undercut, gear bought; contracts.ts `agentJewelHandIn` | R | by the ref; `tellSeller` | W1.1 |
| chronicle.ts `nameOf`, `baseline`, treasury line | R | any player by name; `moneySupply(s, g)` | W1.3 |
| telemetry.ts player hooks, `teleTick`, `snapPlayer`; their calls in game.ts, questrewards.ts | A; R -> per player | `mine(g)`; P3 | W1.2 |
| telemetry.ts `buildReport`, main.ts `tele(g.s)` | V | the client's one player | - |
| caravans.ts `sponsorUnsold` (`g.s.market.mailbox`), `sponsorSale`, `bank` / `playerShare` | R | left | S3.4b, S3.5 |
| ui.ts market panel, main.ts welcome report (`'player'`, `m.mailbox`) | V | left: a client's Game holds one player | S3.7 |

**§5 Kernel (done)**: `src/game/mail.ts`, types in `state.ts`, `PlayerWorld.mailbox` and the `tele` key in `actor.ts`, the pay
routes and the join in `game.ts`, the supply in `history.ts` (106 lines of code). Tests: `tests/s34-kit.ts` (no builder edits
it), `tests/s34-away.test.ts` (its first test is the **worked example**), `-book`, `-player`, `-keeper` (`it.todo` titles are the
scenarios). `tests/actor.test.ts` "an idle second actor" now leaves `supply` out: a second purse is real coin.
**Client, wire, server now**: nothing. The S2 host's one player has the ref `player` and `mine === g.s`: same mirror, same bytes.

**§6 Swarm tickets** (all `builder`). Shared files: **game.ts: W1.2** (nine one-word edits, nothing else) · **sim.ts: W1.1** ·
**market.ts, mail.ts, history.ts, state.ts, actor.ts: nobody** · **ROADMAP: the scribe**. Wave 1 is three tickets in parallel: while
siblings are at work `npx tsc --noEmit` may name *their* files; yours must be clean.
Common to wave 1: *Worktree: C:\dev\wt-s34-economy (shared: no commit). Replace exactly the quoted text (each occurs once
unless said); nothing else in the file changes, no statement or rng draw is reordered. Tests: none to write. A failing pin
is a HANDBACK with its output, never a re-pin.*
```
Swarm ticket S3.4a-W1.1 · builder · Plan: docs/design/server-s3.md "Build plan S3.4a" §3, §4
Files (only these): src/game/bonds.ts, src/game/sim.ts, src/game/contracts.ts
Do, bonds.ts:
 1. import: { isMe, isPlayerRef, refOf } -> { isPlayerRef, refOf }
 2. onTrade, its two `else if` lines ->
      // (S3.4a: any player, in the game or not: their orders trade while they are away)
      else if (b && isPlayerRef(seller)) adjustBond(b, seller, BOND.trade);
      else if (s && isPlayerRef(buyer)) adjustBond(s, buyer, BOND.trade);
 3. onPlayerUndercut and its comment ->
      /** An agent saw player `ref`'s ask well under its own belief while trying to sell the same thing. */
      onPlayerUndercut(a: AgentState, ref: Ref) {
        adjustBond(a, ref, BOND.playerUndercut);
      }
 4. rivalPrice, first line ->
      if (!ask || !isPlayerRef(ask.owner) || affinity(a, ask.owner) > RIVAL) return price;
Do, sim.ts:
 1. import: { actorOf, charOf, isMe, isPlayerRef, refOf } -> { actorOf, charOf, isPlayerRef, refOf }, and below it
      import { tellSeller } from './mail';
 2. `if (isMe(this.g, ask.owner) && ask.price < belief * 0.9) this.bonds.onPlayerUndercut(a);` ->
    `if (isPlayerRef(ask.owner) && ask.price < belief * 0.9) this.bonds.onPlayerUndercut(a, ask.owner);`
 3. the gear shopping: the four lines from `if (isMe(g, l.seller)) {` to `} else if (l.price >= BIG_SALE && !this.quiet) {` ->
      if (!tellSeller(g, l, a.name) && l.price >= BIG_SALE && !this.quiet) {
Do, contracts.ts:
 1. import: { isMe, refOf } -> { refOf }, and below it: import { tellSeller } from './mail';
 2. agentJewelHandIn: the whole block `if (isMe(g, l.seller)) { ... }` (say and toast, 4 lines) ->
      tellSeller(g, l, a.name, ` to fill an order for ${gc.patron}`);
Run: S34_LIVE=1 HM_TEST_WORKERS=2 npx vitest run tests/s34-save.test.ts tests/s34-away.test.ts tests/bonds.test.ts
  tests/bonds2.test.ts tests/contracts4.test.ts tests/merchants.test.ts
Done when: they pass; no `isMe` left in the three files; tsc names none of them.

Swarm ticket S3.4a-W1.2 · builder · Plan: docs/design/server-s3.md "Build plan S3.4a" §2, §4
Files (only these): src/game/telemetry.ts, src/game/game.ts, src/game/questrewards.ts
Do, telemetry.ts:
 1. above `import type { Game, Monster } from './game';` add: import { mine } from './actor';
 2. `export function tele(s: GameState): TeleSave {` -> `export function tele(s: Pick<GameState, 'tele'>): TeleSave {`
 3. just above `const add = (t: Tally, ...` add
      /** S3.4a: the acting player's own play data (solo: the save's). The adventurers' (`b`), errors and time away are the realm's. */
      const mineP = (g: Game) => tele(mine(g)).p;
 4. teleTick becomes the two functions below; the lines between `add(T.p.time...` and the snapPlayer line stay as they are and
    its last line `sampleAgents(g, T, false);` goes:
      export function teleTick(g: Game, dt: number) {
        g.eachPlayer(() => telePlayer(g, dt));
        sampleAgents(g, tele(g.s), false);
      }

      /** The acting player's half of teleTick. */
      function telePlayer(g: Game, dt: number) {
        const T = tele(mine(g));
        <add(T.p.time, activityOf(g), dt) ... if (!last || ...) snapPlayer(g, T); unchanged>
      }
 5. snapPlayer's default `T = tele(g.s)` -> `T = tele(mine(g))`
 6. teleHit and teleKill: `const T = tele(g.s).p;` -> `const T = mineP(g);` (2 sites)
 7. teleXp, teleGold, teleHurt, teleDeath, teleUse, teleCraft, teleGather, teleLoot: first parameter `s: GameState` -> `g: Game`,
    `tele(s).p` -> `mineP(g)`. The teleAgent* functions, sampleAgents, snapRealm, teleError, buildReport, teleCaughtUp: unchanged.
Do, game.ts: the nine calls teleGold, teleXp, teleLoot, teleHurt, teleDeath, teleUse (2), teleCraft, teleGather: `(this.s, ` -> `(this, `.
Do, questrewards.ts: `teleLoot(g.s, item.rarity)` -> `teleLoot(g, item.rarity)`.
Run: S34_LIVE=1 HM_TEST_WORKERS=2 npx vitest run tests/s34-save.test.ts tests/telemetry.test.ts tests/actor.test.ts
  tests/s31b-tick.test.ts tests/s33-keeper.test.ts tests/questrewards.test.ts
Done when: they pass; grep "tele[A-Z][a-z]*(this\.s" in game.ts finds nothing; tsc names none of the three.

Swarm ticket S3.4a-W1.3 · builder · Plan: docs/design/server-s3.md "Build plan S3.4a" §3, §4
Files (only these): src/game/playerops.ts, src/game/chronicle.ts
Do, playerops.ts:
 1. below the './inventory' import: import { mailboxOf, tellSeller } from './mail';
 2. buyGearListing, below `if (got) g.act('buy', ...);`: if (got && !isMe(g, got.seller)) tellSeller(g, got, g.p.name);
 3. claimMailbox: `const mb = g.s.market.mailbox;` -> `const mb = mailboxOf(g);`
Do, chronicle.ts:
 1. import: { isMe, isPlayerRef } -> { actorOf, charOf, isPlayerRef }
 2. the comment `// S3.1b sweep, worked examples: ...` and the `const nameOf = ...` line ->
      /** Who traded: any player in the game by name (S3.4a: never read as the acting one, trades happen in realm phases). */
      function nameOf(g: Game, id: string): string {
        const pa = actorOf(g, id);
        if (pa) return charOf(g, pa).name;
        return isPlayerRef(id) ? 'an absent wayfarer' : g.sim.byId(id)?.name ?? 'a departed stranger';
      }
 3. `function baseline(s: GameState): Baseline {` -> `function baseline(g: Game): Baseline {` with a new first line `const s = g.s;`;
    its three calls `baseline(s)` -> `baseline(g)`; both `moneySupply(s)` -> `moneySupply(s, g)`
Run: S34_LIVE=1 HM_TEST_WORKERS=2 npx vitest run tests/s34-save.test.ts tests/s34-away.test.ts tests/chronicle.test.ts
  tests/scenarios.test.ts tests/server-realmops.test.ts
Done when: they pass; no `isMe` in chronicle.ts, no `g.s.market.mailbox` in playerops.ts; tsc names neither file.
```
Wave 2 (after wave 1 is checked and committed; four tickets in parallel, one test file each). Common: *Worktree as above, no
commit. Files: only the one named; never `src/`, never a kit. Turn each `it.todo` into a test of the same title that asserts
everything the title says; copy the worked example (`tests/s34-away.test.ts`, first test) and stage with tests/s33b-kit.ts and
tests/s34-kit.ts. `b` is `second(g)` (ref `p:Bryn`), `a` is `g.actor`; act as b through `as(g, b, ...)`, read a character with
`charOf`; call `clearBook` for the goods of the test first; take `drift(g)` after all staging (`purse` and `stock` make coin).
Rates, caps and names come from imports (MARKET_TAX, LISTING_TAX, AWAY_GEAR, BOND, MAT). An assertion that fails because of
`src/`, or a title you cannot stage, is a HANDBACK with the assertion and its values. Tests: `HM_TEST_WORKERS=2 npx vitest run
<your file>`. Done when: no `it.todo` left, all pass twice in a row, tsc clean for the file.*
```
Swarm ticket S3.4a-W2.1 · builder · Files: tests/s34-book.test.ts (10) · Plan §3
  Hints: gear: makeItem(new RNG(3), 'sword', 1, 9, 2) through g.giveItem(ref, it), then listGear(g, slot, price) as its owner;
  a request: if g.s.contracts.open is empty, g.update(5) once; purse(g, x, 0, { [c.mat]: c.qty }) for both. A third player:
  second(g, 'Cara'). The Chronicle's bigTrade keeps the biggest by price x quantity.
Swarm ticket S3.4a-W2.2 · builder · Files: tests/s34-away.test.ts (9; its first test stays as it is) · Plan §3 "A player who leaves", "They join"
  Hints: full bags: fillBags(g, b) before leave(g, b); the damaged entry is assigned to g.s.market.away with a cast; for
  expireOrders look only at orders of the staged good (clearBook first).
Swarm ticket S3.4a-W2.3 · builder · Files: tests/s34-player.test.ts (8) · Plan §2
  Hints: a monster for b: g.monsters.find((m) => !m.dead && !m.boss && !m.elite), b.rt.invuln = 1e9; play data of b appears at the
  first update or hook; away['p:Cara'] is assigned by hand: { gold: 7, mats: {}, items: [], sales: 1 }.
Swarm ticket S3.4a-W2.4 · builder · Files: tests/s34-keeper.test.ts (5) · Plan §1, §3
  Hints: stage: withKeeper(), bargains(g, a), bargains(g, b), then heard(g) and d0 = drift(g); each tick i: if i % 10 === 0
  tradeAtPost(g, i / 10); g.update(0.1). leave(g, b) and rejoin give a new Actor for b: keep the new one. Collect strays as
  tests/s33b-keeper.test.ts does (Error.stackTraceLimit = 60, restored after). Tests 1 and 2 share one run (a module-level
  function called once); give both a 120 s timeout. Realm phase calls: inRealm(g, () => ...). The ring order: the `order`
  shape of tests/s34-save.test.ts with base 'ring'; empty g.s.market.listings first; stock(w, 5000).
```

**§7 Rules closed now for S3.4b** (its PLAN starts here)
- **The board is one**: requests, gear orders, needs and gatherings are the realm's; first come, first served.
- **Per player**: `rep`, `title`, `rivalLost`, `byPlayer`, `gearDone`, `grandsDone`, `gatherGifts`, `sponsorAt`, `sponsored`, the pay
  and xp bonuses, trade secrets. `contracts` joins `PlayerWorldKey` whole; the board's fields are read on `g.s` (P2).
- **Commissions** (`forYou`) get the ref they are for; the id picks the player round the roster (one player: today's draw); only
  they see and fill them. A gear order's band follows the best standing of a player in the game (P4).
- **The Moot's order**: the week's lines are the same for all, `got` and `done` are each player's own: nobody's delivery
  closes another's order and the reward per head is solo's.
- **Needs**: the log's `you` becomes the filler's ref. **Gatherings**: honours and thanks per player ref in `by` / `came`.
- **Caravans**: `pDmg` and `pNear` by ref; each player at or over `MIN_SHARE` is paid on their own share, as in solo.

**§8 Client, wire and server, for later.** **S3.6**: the player document carries `PlayerWorld` with `mailbox` and `tele` (repair both at
join); the realm document `market` with `away` and no `mailbox`; save the character *after* `addActor` (it may have been paid)
and in the same write as the realm, until the journal (S3.8) covers a crash between the two; orders and listings left under
the ref `player` by the S2 realm must be given their owner's `p:<n>` or cancelled at the first boot; a deleted character's
orders are cancelled and its `away` entry dropped; a cap on resting orders per player; `/status` faucets per active player per
hour from each `tele.p.gold`. **S3.7**: the `market` mirror per viewer: the viewer's ref -> `player` on orders and listings,
`mailbox` = theirs, **never `away`**.

**§9 Checks after the wave** (test-runner, one vitest process at a time, `HM_TEST_WORKERS=2`, never the full suite, never
`--changed`, never port 8787). After wave 1 and again after wave 2:
1. `npm run typecheck`
2. `S34_LIVE=1 S33B_LIVE=1 HM_TEST_WORKERS=2 npx vitest run tests/s34-save.test.ts tests/s34-away.test.ts tests/s34-book.test.ts
   tests/s34-player.test.ts tests/s34-keeper.test.ts tests/s33b-save.test.ts tests/s33b-keeper.test.ts tests/s33-save.test.ts
   tests/s33-keeper.test.ts tests/s33-outpost.test.ts tests/qa_s33.test.ts tests/s32-combat.test.ts tests/qa_s32.test.ts
   tests/actor.test.ts tests/s31b-tick.test.ts tests/qa_s31b.test.ts tests/qa_s31b_server.test.ts tests/telemetry.test.ts
   tests/economy.test.ts tests/econ5.test.ts tests/merchants.test.ts tests/scenarios.test.ts tests/bonds.test.ts
   tests/bonds2.test.ts tests/bonds3.test.ts tests/bonds4.test.ts tests/chronicle.test.ts tests/contracts3.test.ts
   tests/contracts4.test.ts tests/contracts7.test.ts tests/needs.test.ts tests/caravans3.test.ts tests/caravans4.test.ts
   tests/campertrade.test.ts tests/outpost2_trade.test.ts tests/questrewards.test.ts tests/questbook.test.ts tests/qa5.test.ts
   tests/qa7.test.ts tests/qa14.test.ts tests/qa15.test.ts tests/qa16.test.ts tests/savediet.test.ts tests/server-realm.test.ts
   tests/server-realmops.test.ts tests/domfree.test.ts` (about 2 min)
3. `npx vite-node scripts/simhash.ts --expect 01db52c185ff4f9231f4851a8f3d45ffde274237`
4. `npx vite-node scripts/simhash.ts --core --expect 98775d57314816ffea689d683b4eb420e626b75a`
5. `DIAG=1 HM_TEST_WORKERS=2 npx vitest run tests/diag.test.ts`: report the lines `gold total`, `ledger`, `agent gold`. Its seed is the
   clock, so runs differ; the proof of equality is 2-4, this is a sanity check. Three runs before the sweep gave: gold total 1.09-1.25
   M, tax 194-277 k, median 2.2-2.7 k, vendor share 31-38 %, no `NaN`, no new ledger tag. Report anything outside by a third.
6. `npm run build` · 7. `npm run server:build`
If the branch is rebased on a main whose own simhash moved, take 3, 4 and `LIVE` from that main first.
**QA attacks**: three players trading round in one tick, one leaving between two fills of the same order; a leave and a rejoin
in one tick, twice; the realm saved between a fill and the join, loaded, joined (paid once); a joiner with full bags and 200
pieces waiting; an absent player's cheap ask bought by a player; coin drift over 10 min with a keeper, two players and joins;
a solo save of each shape (`tele` absent, damaged; an empty mailbox) loaded, played, saved without new keys.

**§10 Risks and what is left**: a crash between the realm's save and the player's can pay twice or never: S3.6's order of
writes, then S3.8's journal. An absent player's orders hold their price for good: a stale cheap ask is a bargain for others (as a
solo player's is over a long absence). Adventurers' bonds to players share the 12-bond cap until S3.11. The Chronicle's lines
about *the* player (`pKills`, `pGold`...) still read the acting one: S3.11.
