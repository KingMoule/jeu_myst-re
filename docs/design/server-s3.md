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
   **First slice, built (L2)**: a line to everyone in the realm and `/w Name text` (`chat { x, w? }`, `RealmHost.talk`, `realm/talk.ts`), cleaned and
   signed by the server, shown as plain text (`ui/playerline.ts`: no place names, items or clicks), 1 per 2 s with 4 at once, one "Slow down"; in
   memory only (the last 40 lines), in no log. `/mute` and `/unmute` are the page's own list. The Game never hears a line. Left for S3.9: `say`,
   `region` and `party`, the scope chip and tabs, block, the name that opens a card, adventurers who hear and answer.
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
  goods add up per kind and gold is one number, so nothing else grows. Fills made while away are kept in order (`AwayMail.fills`, at
  most 64) and count for the running quest steps at the join.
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

## Build plan S3.4b: the Contract Board by player (gameplay, 2026-12-21)
**Decision: split again.** **S3.4b (this branch)**: the board (requests, commissions, the Moot's order, gear orders, standing,
needs, gatherings). **S3.4c (its own PLAN, rules closed in §7)**: caravans (guards' shares, the sponsored wagon and its goods,
`sponsorUnsold`). Why, measured on a full prototype: the board alone is ~350 changed `src` lines (152 of them kernel); caravans touch ~40
more sites in one other file and a second money route (a sponsor's cargo on the book, sold while they are away). Together they pass
the 400 lines one gate should judge, and they share no file but `game.ts`. Until S3.4c a sponsored wagon is still the acting player's.
Stacked on S3.4a (5e99a60): patterns P1-P4 ("Build plan S3.3" §2) and R1-R6 ("Build plan S3.1b" §5) apply.

**§1 Invariants, pinned before the first edit** (8f744cd; all equal on the kernel, and on the prototype with every W1 text applied):
- `tests/s34b-save.test.ts`, a scripted solo session on the v1 fixture: requests as a stranger, tiers, a secret, a cooled rival, titles;
  60 board ticks with commissions, gear orders and adventurers taking some; the Moot's order over two weeks; needs (goods, gear, a
  poster who cannot pay, quest roles', a shortage); seven gatherings (the player's, an adventurer's, nobody's); a reload. `LEDGER` (every
  faucet and sink, the coin supply), `SCRIPT` (contracts, purse, bags, xp, adventurers' standing and bonds, every line and toast), `LIVE`
  (`S34B_LIVE=1`: the whole save, every line and the ledger after 2 h away and 3 live minutes). `S34B_LOG=<file>` writes the lines: diff
  two of them to find what moved. `tests/s34-save.test.ts` (`S34_LIVE=1`) holds too.
- simhash full `01db52c185ff4f9231f4851a8f3d45ffde274237`, `--core` `98775d57314816ffea689d683b4eb420e626b75a`, unchanged since S3.4a.
- No `SAVE_VERSION` bump. New optional fields, never made in a solo game: `Contract.to`, `Need.to`, `Gathering.repBy`,
  `GatheringLog.who`, `AwayMail.rep`; `NeedLog.you` may hold a ref; `Gathering.sponsorName` is also kept for a player other than the solo one.
- With a keeper: zero stray reads from the five files over 1,200 ticks, coin drift 0 (measured on the prototype).

**§2 The fields.** `contracts` joins `PlayerWorldKey` **whole** (P2: the board's fields are read on `g.s`; in a joiner's own record they are
dead defaults). `PlayerWorld` is now `Partial<Pick<GameState, PlayerWorldKey>>`: write through `contractsOf(mine(g))`, read `w.contracts?.x`.
| Field of `contracts` | Side | Why |
|---|---|---|
| `open`, `nextId`, `nextAt`, `gear`, `gearNextId`, `gearNextAt`, `needs`, `aftermath*`, `fulfilled` | realm | one board, one schedule |
| `gathering`, `gatherNextAt`, `gatherNextId`, `gatherLog`, `gatherings`, `agentSponsorAt`, `agentSponsored` | realm | one gathering at a time |
| `rep`, `title`, `rivalLost`, `byPlayer`, `gearDone`, `grandsDone`, `gatherGifts`, `sponsored` | player | what the townsfolk think of *them* |
| `grand` | both: the realm's is the week's lines; a player's copy holds their `got` and `done` (`grandOf`) | the same order for all, filled by each |
| `sponsorAt` | player | their own wait; adventurers wait after every player's |
| `Contract.to`, `Need.to` | realm | whose commission or quest role's Need (missing: the solo player's) |
| `Gathering.repGiven` / `repBy[ref]` | realm | gift standing toward the cap: the solo player's / everyone else's |

**§3 The shared rules (closed)**
- **One request, gear order or need, two players**: first in the tick's order takes it, paid by their own standing and perks; the
  other gets `gone` and keeps their goods.
- **Commissions** go to one player: the id picks them round the players in the game, that player's standing decides if and what. Only
  they see it, fill it or are told of it. **The board keeps 3 to 5 notices up for whoever sees the fewest** (`noticesSeen`), so
  nobody's commission takes another's place (measured: 16 Honoured players, at most 12 notices in all, never under 3 seen).
- **Gear orders**: the band follows the best standing of a player in the game (P4).
- **The Moot's order**: the same lines for all; each delivers their own and is paid in full. Per head the reward is solo's.
- **Standing, titles, rivals, secrets, perks**: each player's own. A quest title takes off its wearer's patron title only.
- **Needs**: the poster pays whoever fills it and warms to that ref. A **quest role's** Need belongs to the player of the quest: the
  same quest may hang twice, for two players; neither can fill or take down the other's.
- **Gatherings**: one at a time, for all. Everybody near is greeted, has their own 12 gifts, their own standing cap, their own thanks.
  One guest of honour: the most generous, player or adventurer. The sponsor is thanked for every guest but themselves.
  After a player's gathering that player and the adventurers wait 4 h, other players do not (each pays the full fee, a sink).
- **A player who is away** (left the game): their commission stays, unseen by others, until it expires; it does not count against
  the others' notices. Their role's Need stays until `expiresAt`, then comes down and the quest hands the role on when they are back.
  Honour and the sponsor's thanks wait in `market.away[ref].rep` and are given at the join, once, with one line. Nothing else was
  earned by not being there (gifts and pay are always on the spot).
- **Who hears what**: `event` lines are the realm's, said once, by name ("to Bryn"); "you" only when one player is in the game (solo's
  words). What is a player's own (a pay, a tier, thanks, "A toast to you") is a toast or system line said as them. The "soon" toast goes to
  everyone. An absent player is named if they sponsored it, else "an absent wayfarer". Every line still comes from its real event.

**§4 Every reader and writer** (A = a player acts, R = realm phase, J = join, V = view)
| Site | Phase | Rule | By |
|---|---|---|---|
| contracts.ts `tickContracts`, `makeContract`, `tickGear`, `makeGearContract` (from sim.ts, live and offline) | R | take the players (`g.roster`; default: the solo one) | kernel |
| aftermath.ts `postAftermath`: is the board full | R | `noticesSeen` | kernel |
| contracts.ts `repOf` ... `playerXp`, `hasPerk`, `playerTitle`, `addRep` (11 signatures) | A, V | take a `PlayerWorld` (`g.s` is one: ui.ts unchanged) | kernel |
| game.ts `craftStart` | A | `playerKnowsRecipe(mine(g), r)` | kernel |
| mail.ts `awayRep`, `collectAway`; contracts.ts `playerRepFor` | R; J | standing by ref, now or at the join | kernel |
| contracts.ts `playerHandIn`, `playerGearHandIn`, `grandDeliver`, `playerRep`, `setPlayerTitle` | A | `mine(g)`, `isFor`, `grandOf` | W1.1 |
| contracts.ts `agentHandIn`, `agentsTakeContracts`, `agentGearHandIn`, `agentJewelHandIn` | R | unchanged (skip `forYou`) | - |
| gatherings.ts `tickGatherings` arrivals, `announce`, `closeGathering`, `sponsorName` | R (announce: A too) | `eachPlayer`; by ref | W1.2 |
| gatherings.ts `playerGive`, `playerGiftRep`, `sponsorBlock`, `sponsorGathering`; `maybeAgentSponsor` | A; R | `mine(g)`, `repBy`; P4 `someMine` | W1.2 |
| needs.ts `playerFill`, role Needs, `needsTick`; quests.ts roles, `dropOrphanNeeds`, `wearTitle` | A; R; A2 | ref on the Need and in the log; own only | W1.3 |
| intros.ts, quests.ts `shownTitle`, renderer, ui.ts, questbook.ts, needsboard.ts | V | left: a client's Game holds one player | S3.7 |

**§5 Kernel (done)**: 82 lines of code over seven files, `src/game/contracts.ts` most of it: `contractsOf`, `isFor`, `noticesSeen`, `grandOf`,
`playerRepFor`, the posting functions; `awayRep` and the join in `mail.ts`; two calls in `sim.ts`, one in `game.ts`. **Client, wire, server
now**: nothing (the S2 host's one player has the ref `player` and `mine === g.s`: same mirror, same bytes).
**§6 Tests**: `tests/s34b-kit.ts` (no builder edits it), `tests/s34b-board.test.ts` (its first test is the **worked example**), `-needs`,
`-gather`, `-keeper` (`it.todo` titles are the scenarios), `-save` (the pins, done).

**Swarm tickets** (all `builder`). Shared files: **contracts.ts: W1.1** · **game.ts, sim.ts, mail.ts, actor.ts, state.ts, aftermath.ts:
nobody (kernel, finished)** · **caravans.ts: nobody (S3.4c)** · **ROADMAP: the scribe**. Wave 1 is three tickets in parallel; each compiles
alone on the kernel.
Common to wave 1: *Worktree: C:\dev\wt-s34b-boards (shared: no commit). In a block, lines with `-` go, lines with `+` come, the others only
show the place (the file's own indentation is as printed after the mark). Every quoted text occurs exactly once; an edit without a block is
a part of a line. Nothing else in the file changes, no statement or rng draw is reordered. Tests: none to write; run one vitest process at
a time. A failing pin is a HANDBACK with its output, never a re-pin (while a
sibling is typing, a test may fail to load *their* file: run it again once).*
```
Swarm ticket S3.4b-W1.1 · builder · Plan: docs/design/server-s3.md "Build plan S3.4b" §2, §3
Files (only these): src/game/contracts.ts
Do, contracts.ts:
 1. `if (!c || c.expiresAt <= s.time) return 'gone';` ->
      `if (!c || !isFor(c, refOf(g)) || c.expiresAt <= s.time) return 'gone';`
 2. `const gold = playerReward(s, c);` -> `const gold = playerReward(mine(g), c);`
 3. `s.contracts.byPlayer++;` -> `contractsOf(mine(g)).byPlayer++;`
 4. `const xp = playerXp(s, c.patron, c.xp);` -> `const xp = playerXp(mine(g), c.patron, c.xp);`
 5. `const gc = s.contracts.grand;` -> `const gc = grandOf(g);`
 6.
   -   s.contracts.grandsDone = (s.contracts.grandsDone ?? 0) + 1;
   +   const own = contractsOf(mine(g));
   +   own.grandsDone = (own.grandsDone ?? 0) + 1;
 7. `for (const p of PATRONS) addRep(s, p.id, gc.rep);` -> `for (const p of PATRONS) addRep(mine(g), p.id, gc.rep);`
 8.
   -   const up = addRep(g.s, patron.id, pts);
   +   const w = mine(g);
   +   const own = contractsOf(w);
   +   const up = addRep(w, patron.id, pts);
 9. `!hasPerk(g.s, patron.id, 'calm') ? coolRival(g.s.contracts.rep ?? {}, rival.id, pts)` ->
      `!hasPerk(w, patron.id, 'calm') ? coolRival(own.rep ?? {}, rival.id, pts)`
 10. `g.s.contracts.rivalLost = (g.s.contracts.rivalLost ?? 0) + lost;` -> `own.rivalLost = (own.rivalLost ?? 0) + lost;`
 11.
   -     const C = g.s.contracts;
   -     if (C.title === undefined) C.title = patron.id;
   +     if (own.title === undefined) own.title = patron.id;
 12. `${C.title === patron.id ?` -> `${own.title === patron.id ?`
 13. `const gold = playerGearReward(s, gc);` -> `const gold = playerGearReward(mine(g), gc);`
 14.
   -   s.contracts.gearDone = (s.contracts.gearDone ?? 0) + 1;
   +   const own = contractsOf(mine(g));
   +   own.gearDone = (own.gearDone ?? 0) + 1;
 15. `const xp = playerXp(s, gc.patron, gc.xp);` -> `const xp = playerXp(mine(g), gc.patron, gc.xp);`
 16. `!earnedTitles(g.s).some(` -> `!earnedTitles(mine(g)).some(`
 17. `g.s.contracts.title = patronId;` -> `contractsOf(mine(g)).title = patronId;`
Run: S34B_LIVE=1 HM_TEST_WORKERS=2 npx vitest run tests/s34b-save.test.ts tests/contracts.test.ts tests/contracts2.test.ts
  tests/contracts3.test.ts tests/contracts4.test.ts tests/contracts7.test.ts tests/qa10.test.ts
Done when: they pass; grep "[^.]s\.contracts\.\(rep\|title\|byPlayer\|gearDone\|grandsDone\|rivalLost\)" finds nothing; tsc names no contracts.ts.

Swarm ticket S3.4b-W1.2 · builder · Plan: docs/design/server-s3.md "Build plan S3.4b" §2, §3 "Gatherings"
Files (only these): src/game/gatherings.ts
Do:
 1. `agentRepOf, hasPerk, playerRep,` -> `agentRepOf, contractsOf, hasPerk, playerRep, playerRepFor,`
 2. `import { SOLO_REF, isMe, isPlayerRef, refOf } from './actor';` ->
      `import { SOLO_REF, actorOf, charOf, isPlayerRef, mine, refOf, someMine, type PlayerWorld } from './actor';`
 3.
       repGiven?: number;
   +   /** S3.4b: the same for every other player, by ref (`repGiven` is the solo player's: `giftRepOf`). */
   +   repBy?: Record<string, number>;
 4.
   -   /** The player came. */
   +   /** The solo player came. */
       you?: boolean;
   +   /** S3.4b: the other players who came, by ref. */
   +   who?: string[];
 5. `g.toast(`${k.icon} ${cap(P.name)}: the ${k.name} soon`, k.color);` ->
      `g.eachPlayer(() => g.toast(`${k.icon} ${cap(P.name)}: the ${k.name} soon`, k.color));`
 6.
   -   if (!quiet && !g.delve && !O.came.includes(refOf(g)) && dist(g.p.x, g.p.y, O.x + 0.5, O.y + 0.5) <= 5) playerArrives(g, O);
   +   if (!quiet)
   +     g.eachPlayer(() => {
   +       if (!g.delve && !O.came.includes(refOf(g)) && dist(g.p.x, g.p.y, O.x + 0.5, O.y + 0.5) <= 5) playerArrives(g, O);
   +     });
 7. `/** Who paid for this gathering, by name (the player's or an adventurer's), or undefined. */` ->
      `/** Who paid for this gathering, by name (a player's or an adventurer's, in the realm or not), or undefined. */`
 8.
   -   if (isMe(g, G.sponsor)) return g.p.name;
   -   return g.sim.byId(G.sponsor)?.name ?? G.sponsorName;
   +   const pa = actorOf(g, G.sponsor);
   +   return pa ? charOf(g, pa).name : g.sim.byId(G.sponsor)?.name ?? G.sponsorName;
 9.
       let top: string | undefined;
   -   if (ranked.length && P) {
   -     const [id] = ranked[0];
   -     if (isMe(g, id)) {
   -       top = g.p.name;
   -       playerRep(g, P.name, GATHER_HONOUR_REP);
   +   const id = ranked[0]?.[0];
   +   const pt = actorOf(g, id);
   +   if (id && P) {
   +     if (isPlayerRef(id)) {
   +       top = pt ? charOf(g, pt).name : (id === G.sponsor && G.sponsorName) || 'an absent wayfarer';
   +       playerRepFor(g, id, P.name, GATHER_HONOUR_REP);
         } else {
 10.
   -   if (isMe(g, G.sponsor) && P) {
   -     const pts = SPONSOR_REP + Math.min(SPONSOR_GUEST_REP, G.came.filter((x) => !isMe(g, x)).length);
   -     playerRep(g, P.name, pts);
   -     if (!quiet) g.toast(`${k.icon} ${cap(P.name)} thanks you for sponsoring the ${k.name} (+${pts} standing)`, k.color);
   +   if (G.sponsor && isPlayerRef(G.sponsor) && P) {
   +     const pts = SPONSOR_REP + Math.min(SPONSOR_GUEST_REP, G.came.filter((x) => x !== G.sponsor).length);
   +     playerRepFor(g, G.sponsor, P.name, pts);
   +     const ps = actorOf(g, G.sponsor);
   +     if (!quiet && ps) g.withActor(ps, () => g.toast(`${k.icon} ${cap(P.name)} thanks you for sponsoring the ${k.name} (+${pts} standing)`, k.color));
 11.
   -   C.gatherLog!.unshift({ t: Math.round(g.now), patron: G.patron, guests: G.came.length, gifts, ...(top ? { top } : {}), ...(G.came.includes(refOf(g)) ? { you: true } : {}), ...(sponsor ? { sponsor } : {}) });
   +   const who = G.came.filter((x) => x !== SOLO_REF && isPlayerRef(x));
   +   C.gatherLog!.unshift({ t: Math.round(g.now), patron: G.patron, guests: G.came.length, gifts, ...(top ? { top } : {}), ...(G.came.includes(SOLO_REF) ? { you: true } : {}), ...(sponsor ? { sponsor } : {}), ...(who.length ? { who } : {}) });
 12.
       if (!quiet && P) {
   +     // (said once for everyone: "you" only when nobody else is there to read it; else a toast of their own)
   +     const alone = g.roster.length === 1;
         g.say('', `${k.icon} The ${k.name} ends:
 13. `to ${top === g.p.name ? 'you' : top}, the most` -> `to ${pt && alone ? 'you' : top}, the most`
 14.
   -     if (top && top !== g.p.name) {
   -       const a = g.s.agents.find((x) => x.name === top);
   +     if (pt && !alone) g.withActor(pt, () => g.toast(`${k.icon} A toast to you, the most generous guest (+${GATHER_HONOUR_REP} standing)`, k.color));
   +     if (id && !isPlayerRef(id)) {
   +       const a = g.sim.byId(id);
           if (a?.online
 15.
   + /** Gift standing player `me` earned at this gathering so far (before the host perk). */
   + const giftRepOf = (G: Gathering, me: string): number => (me === SOLO_REF ? G.repGiven : G.repBy?.[me]) ?? 0;
   + 
     /** Standing the player's next `q` units would earn (per-gathering cap and host perk included). */
   - export function playerGiftRep(s: GameState, G: Gathering, mat: string, q: number): number {
   -   const left = Math.max(0, GATHER_REP_CAP - (G.repGiven ?? 0));
   + export function playerGiftRep(s: PlayerWorld, G: Gathering, mat: string, q: number, me: string = SOLO_REF): number {
   +   const left = Math.max(0, GATHER_REP_CAP - giftRepOf(G, me));
 16. `export function playerGiftThanks(s: GameState,` -> `export function playerGiftThanks(s: PlayerWorld,`
 17. `const rep = playerGiftRep(s, G, mat, q);` -> `const rep = playerGiftRep(mine(g), G, mat, q, refOf(g));`
 18. `const gold = playerGiftThanks(s, G, mat, q);` -> `const gold = playerGiftThanks(mine(g), G, mat, q);`
 19.
   -   G.repGiven = (G.repGiven ?? 0) + giftRep(mat, q, G);
   -   s.contracts.gatherGifts = (s.contracts.gatherGifts ?? 0) + q;
   +   const total = giftRepOf(G, refOf(g)) + giftRep(mat, q, G);
   +   if (refOf(g) === SOLO_REF) G.repGiven = total;
   +   else (G.repBy ??= {})[refOf(g)] = total;
   +   const own = contractsOf(mine(g));
   +   own.gatherGifts = (own.gatherGifts ?? 0) + q;
 20.
   +       if (G.repBy !== undefined && (!G.repBy || typeof G.repBy !== 'object' || Array.isArray(G.repBy))) delete G.repBy;
   +       for (const id of Object.keys(G.repBy ?? {})) if (!(Number.isFinite(G.repBy[id]) && G.repBy[id] >= 0)) delete G.repBy[id];
           if (G.sponsor !== undefined && typeof G.sponsor !== 'string') delete G.sponsor;
 21. `if (repTier(repOf(s, patronId)) < SPONSOR_TIER)` -> `if (repTier(repOf(mine(g), patronId)) < SPONSOR_TIER)`
 22. `const wait = sponsorWait(s);` -> `const wait = sponsorWait(s, mine(g));`
 23.
   - /** World seconds left before anyone (the player or an adventurer) may sponsor again: the cooldown is shared. */
   - export function sponsorWait(s: GameState): number {
   + /** World seconds left before the player of `w` may sponsor (again): since their own last one, or an adventurer's. */
   + export function sponsorWait(s: GameState, w: PlayerWorld = s): number {
       const C = s.contracts;
   -   const at = Math.max(Number.isFinite(C.sponsorAt) ? C.sponsorAt! : -Infinity, Number.isFinite(C.agentSponsorAt) ? C.agentSponsorAt! : -Infinity);
   +   const own = w.contracts?.sponsorAt;
   +   const at = Math.max(Number.isFinite(own) ? own! : -Infinity, Number.isFinite(C.agentSponsorAt) ? C.agentSponsorAt! : -Infinity);
 24. `ends: now + GATHER_LEAD + GATHER_LEN, by: {}, came: [], sponsor: refOf(g) };` ->
      `ends: now + GATHER_LEAD + GATHER_LEN, by: {}, came: [], sponsor: refOf(g), ...(refOf(g) === SOLO_REF ? {} : { sponsorName: g.p.name }) };`
 25.
   -   C.sponsorAt = now;
   -   C.sponsored = (C.sponsored ?? 0) + 1;
   +   const own = contractsOf(mine(g));
   +   own.sponsorAt = now;
   +   own.sponsored = (own.sponsored ?? 0) + 1;
 26.
   -   if (currentGathering(s) || sponsorWait(s) > 0) return null;
   +   // (adventurers wait after any player's gathering, and after their own even with no player in the game)
   +   if (currentGathering(s) || sponsorWait(s, {}) > 0 || someMine(g, (w) => sponsorWait(s, w) > 0)) return null;
Run: S34B_LIVE=1 HM_TEST_WORKERS=2 npx vitest run tests/s34b-save.test.ts tests/contracts5.test.ts tests/contracts6.test.ts
  tests/contracts7.test.ts tests/gathering2.test.ts tests/gathering3.test.ts tests/qa13.test.ts tests/qa14.test.ts tests/qa16.test.ts
Done when: they pass; no `isMe` in the file; `g.p` is read only in playerGive, sponsorBlock, sponsorGathering and the eachPlayer of
  tickGatherings; tsc names no gatherings.ts.

Swarm ticket S3.4b-W1.3 · builder · Plan: docs/design/server-s3.md "Build plan S3.4b" §2, §3 "Needs"
Files (only these): src/game/needs.ts, src/game/quests.ts
Do, needs.ts:
 1. `import { isPlayerRef, refOf } from './actor';` -> `import { SOLO_REF, actorOf, isPlayerRef, refOf } from './actor';`
 2.
       q?: string;
   +   /** S3.4b: whose quest it is, by ref; missing: the solo player's (`isReserved`, `roleNeed`). */
   +   to?: string;
     }
 3.
   -   you?: boolean;
   +   /** A player filled it: true for the solo player, else their ref (S3.4b). */
   +   you?: true | string;
 4. `by: string, gold: number, you: boolean) {` -> `by: string, gold: number, you?: true | string) {`
 5. `...(you ? { you: true } : {}) });` -> `...(you ? { you } : {}) });`
 6. `logFill(N, n, g.now, c.name, gold, false);` -> `logFill(N, n, g.now, c.name, gold);`
 7.
   + /** Is this quest role's Need another player's? (Then only they may fill it, and only their quest takes it down.) */
   + const isReserved = (n: Need, me: string): boolean => !!n.q && (n.to ?? SOLO_REF) !== me;
   + 
     /** Can the player fill it from their bags right now? */
 8.
   -   if (!n || !poster || (!n.q && n.expiresAt <= g.now)) return 'gone';
   +   const me = refOf(g);
   +   if (!n || !poster || isReserved(n, me) || (!n.q && n.expiresAt <= g.now)) return 'gone';
 9. `const gold = payOut(g, n, poster, refOf(g));` -> `const gold = payOut(g, n, poster, me);`
 10. `logFill(N, n, g.now, g.p.name, gold, true);` -> `logFill(N, n, g.now, g.p.name, gold, me === SOLO_REF ? true : me);`
 11. `adjustBond(poster, refOf(g), PLAYER_BOND);` -> `adjustBond(poster, me, PLAYER_BOND);`
 12.
   -     if (n.q && a) continue;
   +     // (a quest role's stays while its player is in the game; an absent player's runs out like any other)
   +     if (n.q && a && (now < n.expiresAt || actorOf(g, n.to ?? SOLO_REF))) continue;
 13. `expiresAt: g.now + NEED_LIFE, q: quest };` ->
      `expiresAt: g.now + NEED_LIFE, q: quest, ...(refOf(g) === SOLO_REF ? {} : { to: refOf(g) }) };`
 14.
   - /** The reserved Need a quest role has on the board, if any. */
   - export function roleNeed(s: GameState, quest: string): Need | undefined {
   -   return s.contracts.needs?.open.find((n) => n.q === quest);
   + /** The reserved Need a quest role of player `me` (a ref; the UI's own player by default) has on the board, if any. */
   + export function roleNeed(s: GameState, quest: string, me: string = SOLO_REF): Need | undefined {
   +   return s.contracts.needs?.open.find((n) => n.q === quest && !isReserved(n, me));
 15. `/** Take a quest role's reserved Need down (` -> `/** Take the acting player's quest role's reserved Need down (`
 16. `const i = N.open.findIndex((n) => n.q === quest);` ->
      `const i = N.open.findIndex((n) => n.q === quest && !isReserved(n, refOf(g)));`
 17.
   -           // the board's room (a quest role's reserved Need is not counted: at most one per quest)
   -           if (n.q) return !roles.has(n.q) && !!roles.add(n.q);
   +           if (n.to !== undefined && (!n.q || !isPlayerRef(n.to))) delete n.to;
   +           // the board's room (a quest role's reserved Need is not counted: at most one per quest and player)
   +           const role = `${n.q}|${n.to ?? ''}`;
   +           if (n.q) return !roles.has(role) && !!roles.add(role);
Do, quests.ts:
 1. `import { mine, refOf, type Actor } from './actor';` -> `import { SOLO_REF, mine, refOf, type Actor } from './actor';`
 2. `? roleNeed(g.s, qid) : undefined;` -> `? roleNeed(g.s, qid, refOf(g)) : undefined;`
 3. `?.act === 'give' && roleNeed(g.s, qid)) return` -> `?.act === 'give' && roleNeed(g.s, qid, refOf(g))) return`
 4.
   -     if (!n.q) continue;
   +     if (!n.q || (n.to ?? SOLO_REF) !== refOf(g)) continue; // (another player's role is theirs to judge)
         const run
 5.
   -   if (q.title && g.s.contracts.title) g.s.contracts.title = '';
   +   const C = mine(g).contracts;
   +   if (q.title && C?.title) C.title = '';
Run: S34B_LIVE=1 HM_TEST_WORKERS=2 npx vitest run tests/s34b-save.test.ts tests/needs.test.ts tests/needgather.test.ts tests/quests.test.ts
  tests/questroles.test.ts tests/questch1.test.ts tests/questbook.test.ts
Done when: they pass; every roleNeed( call in quests.ts has three arguments; tsc names neither file.
```
Wave 2 (after wave 1 is checked and committed; four tickets in parallel, one test file each). Common: *Worktree as above, no commit.
Files: only the one named; never `src/`, never a kit. Turn each `it.todo` into a test of the same title that asserts everything the title
says; copy the shape of the worked example (`tests/s34b-board.test.ts`, first test) and stage with tests/s33b-kit.ts, tests/s34-kit.ts
and tests/s34b-kit.ts. `a` is `g.actor` (ref `player`, name Wick), `b` is `second(g)` (ref `p:Bryn`); act as b through `as(g, b, ...)`, read a
character with `charOf`, a record with `x.mine.contracts`; what the realm does goes in `inRealm(g, ...)`. Caps, rates and texts come from imports
(GATHER_*, SPONSOR_*, REP_TIERS, PLAYER_BOND, WEEK), never typed again. An assertion that fails because of `src/`, or a title you cannot
stage, is a HANDBACK with the assertion and its values. Tests: `HM_TEST_WORKERS=2 npx vitest run <your file>`. Done when: no `it.todo` left,
all pass twice in a row, tsc clean for the file.*
```
Swarm ticket S3.4b-W2.1 · builder · Files: tests/s34b-board.test.ts (12; its first test stays as it is) · Plan §2, §3
  Hints: goods and gold: purse(g, x, 0, { hide: 5 }), then countMat(charOf(g, x).inv, 'hide'); the ledger: g.s.ledger.goldIn.contracts ?? 0,
  before and after; the Moot: inRealm(g, () => tickContracts(g.s, g.roster)) makes the realm's order, purse(g, x, 0, <its lines>) before
  grandDeliver; quest titles: (charOf(g, b).quests ??= { a: {}, d: [], titles: [] } as never).titles.push('Of the Road'); a player Trusted or
  Honoured: standing(b, { <patron id>: 140 or 400 }); away from every station: put(g, b, 1.5, 1.5); leave gives the document, rejoin
  a new Actor: use the new one; a's place when "a is given b's standing": a new fresh() game, standing(g2.actor, ...), no roster argument.
Swarm ticket S3.4b-W2.2 · builder · Files: tests/s34b-needs.test.ts (7) · Plan §3 "Needs", "A player who is away"
  Hints: pin(g, w) sets w.gold = 5000: call it before drift(g); role needs: w.gold = 5000, then as(g, b, () => postRoleNeed(g, w, 'q', 'hide', 4,
  'the drums')); the tick: inRealm(g, () => needsTick(g, 5, false, new RNG(5))) and look only at the staged need's id; bonds:
  w.bonds?.[ref] ?? 0; agentFill(g, new RNG(5), n, false) with one online adventurer who holds the goods; sanitizeNeeds takes { contracts:
  { needs } } from a JSON copy.
Swarm ticket S3.4b-W2.3 · builder · Files: tests/s34b-gather.test.ts (12) · Plan §3 "Gatherings", "A player who is away", "Who hears what"
  Hints: gather(g, patron) for one nobody paid, sponsor(g, b, patron) for b's; goTo, gatherTick, endIt; gifts: purse(g, x, 0, { fish_trout: 12 }),
  then as(g, x, () => playerGive(g, 'fish_trout')) at ressa's; set the standing after gatherTick (arriving earns some) or compare before and after;
  heard(g) after the staging gives { ref, text }; below the Stair: b.rt.delve = {} as never; a rich adventurer: gold 9000, online, patronRep
  { ressa: 200 }, every other one offline; "most": G.by[ref] = 50 is allowed; the damaged entry is put in g.s.market.away with a cast.
Swarm ticket S3.4b-W2.4 · builder · Files: tests/s34b-keeper.test.ts (3) · Plan §1
  Hints: withKeeper() gives { g, a, b, k }; stage: every patron 400 for a and b, gather(g, 'pell') with G.ends = g.now + 80 and both there (goTo),
  request, pin, one role need each, g.s.contracts.aftermathAt = 0 and inRealm(g, () => postAftermath(g, 'boss', 1, 'the Colossus')); then d0 =
  drift(g). Strays: as longRun of tests/s34-keeper.test.ts, with /game[\\/](contracts|needs|gatherings|aftermath|mail)\.ts/ (stackTraceLimit = 60,
  restored after). Tests 1 and 2 share one run (a module-level function called once); 120 s timeout each. Test 3: sponsor(g, b, 'ressa'), G.ends =
  g.now + 40, leave(g, b) at tick 200, rejoin at tick 600 of 900, rt.invuln = 1e9 on the new Actor. Coin drift: |x| < 1e-6.
```

**§7 Rules closed now for S3.4c** (caravans; its PLAN starts here; pins of its own first: a guarded trip of each road, turned back, plundered,
coarse; a sponsored wagon delivered, sold, unsold, lost, returned after a reload)
- **Shares**: `pNear` and `pDmg` become records by ref (runtime only, nothing saved). Time beside the wagon: every player alive, above ground
  and within `ESCORT_RANGE`. `playerShare(cv, ref)`, the solo ref by default (ui/caravan.ts stays as it is).
- **Pay at the gate**: every ref at or over `MIN_SHARE` on its own share, as in solo: those in the game in join order, then the absent ones.
  Gold, goods and the rare find go by ref (`credit`, `giveMat`, `giveItem`), so an absent guard's wait in `market.away`; the counter and the
  quest act are only for those in the game. Shares are not split between players: per head it is solo's faucet.
- **The wagon is the realm's**: one at a time, gate `everyBelow`; the muster toast goes to all, the ambush, axle, turn and loss toasts to
  each player near; the crates burst if any player is near; `guardsNear` counts every player.
- **Sponsorship**: `Sponsorship.by` and `sponsorCargo.by` (missing: solo) name the payer; `sponsorCargo` stays on `g.s` (one wagon) and the
  drovers' rest (`sponsorAt`) is the realm's, so it leaves S3.5's list. "Your caravan is still on the road" only to its sponsor.
- **The cargo on the book**: owner `sponsor` for the solo player (as saved today), `sponsor:<ref>` for another; `credit` and `giveMat` in
  game.ts route both to `sponsorSale` / `sponsorUnsold`, which pay **by ref**: the purse or the away mail; unsold crates to *their* mailbox
  (`mailMat` as them), never the realm's. An absent sponsor learns of a loss by one line at the join.

**§8 Client, wire and server, for later.** **S3.6**: the player document carries `contracts` (the player's fields and `grand`), repaired at the
join with `sanitizeContracts3/4/5({ time: <the realm's clock>, contracts })` (without `time` a sponsor's wait would read 0); the realm
document keeps the board's fields, `grand` as the week's lines with `got` 0, and no `rep`, `title` or counts; no actor's `mine` is then
`g.s`; commissions, role Needs and `sponsor: 'player'` left by the S2 realm get their owner's `p:<n>` or come down at the first boot; a
deleted character's too. Chat routing: `event`, `trade` and `world` lines are for everyone, whoever was acting; `system` lines and toasts for
the acting player. **S3.7**: the `contracts` mirror per viewer: the realm's board with the viewer's own fields over it (`rep`, `title`,
`rivalLost`, `byPlayer`, `gearDone`, `grandsDone`, `gatherGifts`, `sponsorAt`, `sponsored`, `grand`); `open` filtered with `isFor`, role Needs to
the viewer's own; the viewer's ref -> `player` in `by`, `came`, `sponsor`, `to` and `NeedLog.you` (another player's `you` dropped), their
`repBy` entry -> `repGiven`; other players' names for `sponsor` (`sponsorName`); **never another player's standing**.

**§9 Checks after the wave** (test-runner, one vitest process at a time, `HM_TEST_WORKERS=2` or 1 while another worktree tests, never the full
suite, never `--changed`, never port 8787). After wave 1 and again after wave 2:
1. `npm run typecheck`
2. `S34B_LIVE=1 S34_LIVE=1 S33B_LIVE=1 HM_TEST_WORKERS=2 npx vitest run tests/s34b-save.test.ts tests/s34b-board.test.ts
   tests/s34b-needs.test.ts tests/s34b-gather.test.ts tests/s34b-keeper.test.ts tests/s34-save.test.ts tests/s34-away.test.ts
   tests/s34-book.test.ts tests/s34-player.test.ts tests/s34-keeper.test.ts tests/s33b-save.test.ts tests/s33b-keeper.test.ts
   tests/s33-save.test.ts tests/s33-keeper.test.ts tests/actor.test.ts tests/s31b-tick.test.ts tests/contracts.test.ts
   tests/contracts2.test.ts tests/contracts3.test.ts tests/contracts4.test.ts tests/contracts5.test.ts tests/contracts6.test.ts
   tests/contracts7.test.ts tests/gathering2.test.ts tests/gathering3.test.ts tests/aftermath.test.ts tests/needs.test.ts
   tests/needgather.test.ts tests/quests.test.ts tests/questch1.test.ts tests/questchap2.test.ts tests/questroles.test.ts
   tests/questrewards.test.ts tests/questbook.test.ts tests/questtext.test.ts tests/chronicle.test.ts tests/caravans3.test.ts
   tests/caravans4.test.ts tests/economy.test.ts tests/scenarios.test.ts tests/qa5.test.ts tests/qa10.test.ts tests/qa13.test.ts
   tests/qa14.test.ts tests/qa16.test.ts tests/qa_0934.test.ts tests/savediet.test.ts tests/server-realm.test.ts
   tests/server-realmops.test.ts tests/domfree.test.ts` (allow 10 min: run it in the background)
3. `npx vite-node scripts/simhash.ts --expect 01db52c185ff4f9231f4851a8f3d45ffde274237`
4. `npx vite-node scripts/simhash.ts --core --expect 98775d57314816ffea689d683b4eb420e626b75a`
5. `DIAG=1 HM_TEST_WORKERS=2 npx vitest run tests/diag.test.ts`: report `gold total`, `ledger` (above all `contracts`, `sponsorship`, `sponsorship
   (adventurers)`), `agent gold` and the needs digest. Its seed is the clock, so runs differ; the proof of equality is 2-4. Compare with
   S3.4a's figures ("Build plan S3.4a" §9.5): anything outside by a third, a `NaN` or a new ledger tag is reported.
6. `npm run build` · 7. `npm run server:build`
If the branch is rebased on a main whose own simhash moved, take 3, 4 and the three `LIVE` pins from that main first.
**QA attacks**: three players joining and leaving in every order round one commission and one gathering, the sponsor leaving in the tick it
ends; a leave and a rejoin twice in one tick after the honour (paid once); the realm saved between the end and the join, loaded, joined;
the same quest role for two players, one of them absent past its `expiresAt`; a Moot's week rolling over while one player is away with
half of it delivered; 10 min with a keeper and two players, `g.onStray` filtered to the five files; a solo save of each shape (`contracts`
without `rep`, `needs`, `gatherLog`; damaged ones; a commission and a gathering in progress) loaded, played, saved without a new key.

**§10 Risks and what is left**: contracts gold grows with the players (each has their own Moot reward and gifts): by design per head, watched
by S3.14's faucet check. The board can hold up to about 12 notices with 16 players. An adventurer's whispered thanks for a need is
queued by the realm: who hears it is S3.9/S3.11's. Between S3.4b and S3.4c a second player's guard work and sponsored wagon still go to
whoever acts in the realm phase: two-player realms are not live before S3.6, so nobody meets it.
Roadmap lines for the scribe (S3.4's entries; nothing else):
- `[x] S3.4b (gameplay): one Contract Board for several players: standing, titles, commissions, the Moot's order, needs and gatherings per
  player; honours and thanks wait for an absent player.` (once released)
- `[ ] S3.4c (gameplay): caravans by player: guards' shares by ref, absent guards paid at the join, the sponsored wagon and its goods on the
  book by owner, unsold crates to their owner's mailbox (rules: docs/design/server-s3.md "Build plan S3.4b" §7).` (replaces the
  "S3.4 follow-up" line)
- in S3.5's line, drop `sponsored cargo` (S3.4c).
- `[ ] S3.6 also: the split of contracts between the realm's and the player's document, and chat routing by kind ("Build plan S3.4b" §8).`

## Build plan S3.4c: caravans by player (gameplay, 2026-12-21)
**Decision: one step, no split.** ~250 changed `src` lines (kernel 111 of code, one swarm ticket ~95), one file (`caravans.ts`) for the
swarm, one QA gate. It closes S3.4. The rules are those of "Build plan S3.4b" §7; what this plan adds to them is marked *(new)*.
Stacked on S3.4b's QA tip (2dbcb69): patterns P1-P4 ("Build plan S3.3" §2) and R1-R6 ("Build plan S3.1b" §5) apply.

**§0 Ruling (QA S3.4b, low): the adventurers' wait after a player's gathering lapsed when its sponsor left.** Fixed, in this kernel. The
player's own wait stays on their record; the realm's record keeps when a player other than the solo one last sponsored
(`contracts.guestSponsorAt`, never made solo, repaired like `sponsorAt`), and `maybeAgentSponsor` now reads the realm's record only. The
`it.fails` of `tests/qa_s34b.test.ts` is a plain test (the sponsor gone, the realm saved, then the wait over).

**§1 Invariants, pinned before the first edit** (060934e; all equal on the kernel, and on the prototype with every W1.1 text applied):
- `tests/s34c-save.test.ts`, a scripted solo session on the v1 fixture: a guarded trip of each road (a cracked axle, the factor's shelves,
  a rare find, a guard who only comes at the gate), turned back, plundered near and far, five trips resolved coarsely; the caravan
  board's refusals and choices; ten sponsored wagons (delivered, sold in part, unsold, lost before and after unloading, turned back,
  coarse both ways, given back after a reload). `LEDGER` (every faucet and sink, the coin supply), `SCRIPT` (purse, bags, mailbox, counters,
  crates on the book, adventurers, every line and toast), `LIVE` (`S34C_LIVE=1`: the whole save, every line and the ledger after 2 h away and
  3 live minutes beside a wagon). `S34C_LOG=<file>` writes the lines: diff two of them to find what moved.
- simhash full `01db52c185ff4f9231f4851a8f3d45ffde274237`, `--core` `98775d57314816ffea689d683b4eb420e626b75a`, main's.
- No `SAVE_VERSION` bump. New optional fields, never made in a solo game: `sponsorCargo.by`, `AwayMail.notes`, `AwayMail.stats`,
  `contracts.guestSponsorAt`, and the book's owner `sponsor:<ref>`. The solo player's crates keep the owner `sponsor`.
- With a keeper: zero stray reads from `caravans.ts` and `mail.ts` over 1,200 ticks, coin drift 3e-11 (measured on the prototype).

**§2 The fields**
| Field | Side | Why |
|---|---|---|
| the live `Caravan`, `CaravanRuntime` (slot cursor, `sponsorAt`, counts) | realm, runtime only | one wagon at a time; the drovers' rest is the drovers' |
| `Caravan.pNear`, `pDmg` | realm, runtime: records by ref | each guard's own part (`playerShare(cv, ref)`) |
| `Sponsorship.by`; `g.s.sponsorCargo.by` | realm | who paid (missing: the solo player) |
| orders on the book owned by `sponsorOwner(ref)` | realm | whose crates: `sponsorOf(owner)` gives the ref back |
| `stats.caravans`, `sponsored`, `sponsorGold` | player (in their character) | through `countFor`, now or at their join |
| `market.away[ref].notes`, `.stats` *(new)* | realm | what was said and counted for an absent player |

**§3 The shared rules (closed)**
- **Two players guard one wagon**: each has their own share, their seconds beside it over its seconds on the road plus their part of all
  the damage its raiders took. Shares are not split: at or over `MIN_SHARE` each is paid as in solo (gold, goods, the odds of a rare
  find with their own magic find), those in the game in join order, then the absent.
- **A guard who left before it arrives** keeps the share they had (it thins out as the wagon rolls on; back in time, it grows again). Their
  gold, goods and find wait in `market.away[ref]`, with one line for the join. *(new)* Their counter goes up too (solo's offline pay counts
  it); the quest act is only for those in the game.
- **One sponsored wagon at a time, for all.** The first op of a tick has it; the other is refused before anything is paid. "Your caravan is
  still on the road" to its sponsor, "The drovers are out" to the others. After it everybody waits (`SPONSOR_WAIT`).
- **The cargo is its sponsor's**: 80% of each sale to them by ref, unsold crates to **their** mailbox, never the realm's; away, gold and crates
  wait. Turned back, or the realm stopped on the way: the crates go back to them. Another player's crates are ordinary asks for a second
  sponsor; only one's own are left out of one's board.
- **A sponsor who is away** *(new)*: every end of their wagon (delivered, turned back, lost, unsold crates) is one line at the join, not only a
  loss; the counters come with it. At most `AWAY_NOTES` lines wait, the oldest go first. With such a line, the join's toast says "Waiting
  for you" instead of "Your orders filled".
- **Who hears what**: `event` lines are the realm's, said once; a sponsored muster names the sponsor, "on your coin" only when nobody else
  is in the game. The muster toast goes to everyone (the sponsor's says "Your"), the brush, the pack, the axle, the turn and the crates to
  each player within `HEAR` of the wagon and above ground. Pay, a find and a wagon's end are said to their player alone. Every line
  still comes from its real event (texts: `CARAVAN_SAID`, `src/data/caravans.ts`); the adventurers' lines do not change.
- **The realm's gates**: a wagon musters unless every player is below the Stair (`everyBelow`, P3). The crates burst if any player is near, free
  for all. The gate line and the wagon's tag count every guard beside it.

**§4 Every reader and writer** (A = a player acts, R = realm phase, J = join, V = view)
| Site | Phase | Rule | By |
|---|---|---|---|
| caravans.ts `liveCaravan` (seconds), `bank`, `playerShare`, `telegraph`; new `shareRefs`, `onGuard`, `playersNear`, `toastNear` | R; V | by ref, the roster without acting | kernel |
| caravans.ts `sponsorSale`, `sponsorUnsold`; new `sponsorOwner`, `sponsorOf` | R, A | by ref, now or in the mail | kernel |
| game.ts `credit`, `giveMat` (an owner `sponsorOf` knows), `posOf` (the wagon's: no acting player read) | R, A | R4 | kernel |
| mail.ts `tellFor`, `countFor`; `sound`, `collectAway` | R; J | notes, counters | kernel |
| gatherings.ts `sponsorGathering`, `maybeAgentSponsor`, `sanitizeContracts5` | A; R; load | §0 | kernel |
| caravans.ts `caravanTick`, `ambush`, `turnBack`, `crackAxle`, `plunder`, `arrive`, `coarseTrip` (from sim.ts `catchUp`) | R | P3; every player near; `shareRefs` | W1.1 |
| caravans.ts `startCaravan` | R, A | `eachPlayer`; the sponsor by name | W1.1 |
| caravans.ts `caravanRuntime` (the first call after a load), `unload`, `sponsorDelivered`, `sponsorReturned`, `sponsorLost` | R | `by` | W1.1 |
| caravans.ts `cargoChoices`, `sponsorBlock`, `sponsorCaravan`, `sponsorOnBook` | A, V | `refOf(g)` | W1.1 |
| caravans.ts `caravanLabel`, `guardsNear`; ui/caravan.ts, renderer.ts, ui.ts, main.ts | V | `guardsNear` counts all; the rest left: a client's Game holds one player | W1.1; S3.7 |
| `toScorch`, `nextCaravan`, `scorchQuiet`, `caravanCall`, `keepEscorts`, `drawIn`, `drovers`, `caravanStories`, camptales.ts, chronicle.ts, factor.ts | R | unchanged: no player read (or P4 since S3.3a) | - |

**§5 Kernel (done)**: 111 lines of code over seven files (`caravans.ts`, `mail.ts`, `data/caravans.ts` most of it). It also names what the tests would
have had to type: `CARAVAN_SAID` (every line a player is told), `HEAR` (tiles), `sharePay` (a share's part of the pay), `AWAY_NOTES`. Between
the kernel and W1.1 a second player's pay still goes to whoever acts: the branch is not releasable before W1.1.
**Client, wire, server now**: nothing (the S2 host's one player has the ref `player`: same bytes).
**§6 Tests**: `tests/s34c-kit.ts` (no builder edits it), `tests/s34c-guards.test.ts` (its first test is the **worked example**), `-mail`, `-sponsor`,
`-keeper` (`it.todo` titles are the scenarios; each risky staging was tried on the prototype), `-save` (the pins, done).

**Swarm tickets** (all `builder`). Shared files: **caravans.ts: W1.1** · **game.ts, sim.ts, mail.ts, state.ts, contracts.ts, gatherings.ts,
data/caravans.ts: nobody (kernel, finished)** · **ui/caravan.ts, ui.ts: nobody (S3.7)** · **ROADMAP: the scribe**. Wave 1 is two tickets in parallel
(W1.2 needs the kernel only).
```
Swarm ticket S3.4c-W1.1 · builder
Worktree: C:\dev\wt-s34c-caravans (shared: no commit) · Plan: docs/design/server-s3.md "Build plan S3.4c" §3, §4
Files (only these): src/game/caravans.ts
Do: the 30 edits below, in any order. In a block, lines with `-` go, lines with `+` come, the others only show the place (the file's own
  indentation is as printed two characters after the mark). Every quoted text occurs exactly once in the file as it is now; an edit without
  a block is a part of a line. Nothing else in the file changes; no statement or rng draw is reordered.
 1. `import { SOLO_REF, actorOf, charOf, isPlayerRef, refOf, type Actor } from './actor';` ->
      `import { SOLO_REF, actorOf, charOf, everyBelow, isPlayerRef, refOf, type Actor } from './actor';`
 2.
   -       if (sc && typeof sc === 'object' && MAT[sc.mat] && Number.isFinite(sc.qty) && sc.qty >= 1) sponsorReturned(g, { mat: sc.mat, qty: Math.floor(sc.qty) }, true);
   +       if (sc && typeof sc === 'object' && MAT[sc.mat] && Number.isFinite(sc.qty) && sc.qty >= 1) sponsorReturned(g, { mat: sc.mat, qty: Math.floor(sc.qty) }, isPlayerRef(sc.by) ? sc.by : undefined, true);
 3.
       if (cv) return liveCaravan(g, rt, cv, dt);
   -   if (g.delve) return;
   +   if (everyBelow(g)) return;
 4.
         cv.cargo = { mat: sponsor.mat, qty: sponsor.qty };
   -     g.say('', `A ${CARAVAN_NAME} is mustering at the gate on your coin, bound for ${where} with ${sponsor.qty} ${MAT[sponsor.mat].name}. Guards wanted! (Level ${level})`, 'event', CARAVAN_COLOR);
   -     g.toast(`Your caravan musters at the gate, bound for ${where}.`, CARAVAN_COLOR);
   +     const by = sponsor.by ?? SOLO_REF;
   +     const ps = actorOf(g, by);
   +     // (said once for everyone: "your" only when nobody else is there to read it)
   +     const whose = ps && g.roster.length > 1 ? `${charOf(g, ps).name}'s` : 'your';
   +     g.say('', `A ${CARAVAN_NAME} is mustering at the gate on ${whose} coin, bound for ${where} with ${sponsor.qty} ${MAT[sponsor.mat].name}. Guards wanted! (Level ${level})`, 'event', CARAVAN_COLOR);
   +     g.eachPlayer(() => g.toast(CARAVAN_SAID.muster(where, refOf(g) === by), CARAVAN_COLOR));
 5.
   -     g.toast(`A caravan musters at the gate, bound for ${where}.`, CARAVAN_COLOR);
   +     g.eachPlayer(() => g.toast(CARAVAN_SAID.muster(where), CARAVAN_COLOR));
 6.
   -   const p = g.p;
   -   if (!g.delve && dist(p.x, p.y, cv.x, cv.y) < 14) g.toast(`Raiders on the caravan! ${plural(def.name)} from the brush.`, '#ff9a6a');
   +   toastNear(g, cv, HEAR.raiders, CARAVAN_SAID.raiders(plural(def.name)), '#ff9a6a');
 7.
   -   const p = g.p;
   -   if (!g.delve && dist(p.x, p.y, cv.x, cv.y) < 16) g.toast('The caravan turns back! Get it home.', AMBUSH_COLOR);
   +   toastNear(g, cv, HEAR.turn, CARAVAN_SAID.turn, AMBUSH_COLOR);
 8.
   -   const p = g.p;
   -   if (!g.delve && dist(p.x, p.y, cv.x, cv.y) < 20) g.toast('Cracked axle! Hold the ring round the wagon while the drovers mend it.', AXLE_COLOR);
   +   toastNear(g, cv, HEAR.brush, CARAVAN_SAID.axle, AXLE_COLOR);
 9.
   -   const p = g.p;
   -   const playerHere = !g.delve && p.hp > 0 && dist(p.x, p.y, cv.x, cv.y) <= ESCORT_RANGE;
   -   const n = guards.length + (playerHere ? 1 : 0);
   +   const n = guards.length + g.roster.filter((a) => onGuard(g, a, cv)).length;
 10. `if (cv.sponsor && cv.cargo) sponsorReturned(g, cv.cargo);` ->
      `if (cv.sponsor && cv.cargo) sponsorReturned(g, cv.cargo, cv.sponsor.by);`
 11.
   -   // the player's part: time beside it on the road and their share of the raiders' damage (wherever they stand now)
   -   const share = playerShare(cv);
   -   if (share >= MIN_SHARE) {
   -     const gold = Math.max(1, Math.round(pay * (0.25 + 0.75 * share) * g.r.range(0.9, 1.1)));
   -     g.credit(refOf(g), gold, 'caravan');
   +   // each player's part: time beside it on the road and their share of the raiders' damage (wherever they stand now; one
   +   // who has left the game finds it all as they join)
   +   for (const ref of shareRefs(g, cv)) {
   +     const share = playerShare(cv, ref);
   +     if (share < MIN_SHARE) continue;
   +     const pa = actorOf(g, ref);
   +     const gold = Math.max(1, Math.round(sharePay(pay, share) * g.r.range(0.9, 1.1)));
   +     g.credit(ref, gold, 'caravan');
         g.ledger('in', 'caravan', gold);
   -     if (qty) g.giveMat(refOf(g), good, qty);
   -     if (!cv.turned) (g.p.stats.caravans = (g.p.stats.caravans ?? 0) + 1), g.act('caravan', cv.dest);
   -     const pct = Math.round(share * 100);
   -     g.say('', `The caravan master pays you ${gold}g${qty ? ` and ${qty} ${MAT[good].name}` : ''} for your guard (your share: ${pct}%).`, 'loot', CARAVAN_COLOR);
   -     g.toast(cv.turned ? `Caravan brought home! +${gold}g` : `Caravan home safe! +${gold}g`, CARAVAN_COLOR);
   +     if (qty) g.giveMat(ref, good, qty);
   +     if (!cv.turned) countFor(g, ref, 'caravans', 1);
   +     if (pa) g.withActor(pa, () => paidLines(g, cv, gold, qty ? `${qty} ${MAT[good].name}` : '', share));
   +     else tellFor(g, ref, CARAVAN_SAID.paidAway(gold, share));
         if (!cv.turned && g.r.chance(0.03 + 0.07 * share)) {
   -       const it = rareFind(g.r, cv.level + 2, g.stats.magicFind);
   -       g.giveItem(refOf(g), it);
   -       g.say('', `...and presses a ${it.name} into your hands: "Found it in a crate nobody claimed."`, 'loot', CARAVAN_COLOR);
   +       const it = rareFind(g.r, cv.level + 2, pa ? pa.rt.stats.magicFind : 0);
   +       g.giveItem(ref, it);
   +       if (pa) g.withActor(pa, () => g.say('', CARAVAN_SAID.find(it.name), 'loot', CARAVAN_COLOR));
         }
   -     g.emit('gold');
   +     if (pa) g.withActor(pa, () => g.emit('gold'));
       }
 12.
   + /** The acting player has their pay for a trip: their quest hears of a trip brought home, and they are told. */
   + function paidLines(g: Game, cv: Caravan, gold: number, goods: string, share: number) {
   +   if (!cv.turned) g.act('caravan', cv.dest);
   +   g.say('', CARAVAN_SAID.paid(gold, goods, share), 'loot', CARAVAN_COLOR);
   +   g.toast(CARAVAN_SAID.home(gold, cv.turned), CARAVAN_COLOR);
   + }
   + 
     function arrive(g: Game, rt: CaravanRuntime, cv: Caravan) {
 13.
   -   const p = g.p;
   -   if (!g.delve && dist(p.x, p.y, cv.x, cv.y) < 16) {
   +   const [first] = playersNear(g, cv, HEAR.crates);
   +   if (first) {
         for (let k = 0; k < crates; k++) {
           const id = spill[k % spill.length];
   -       g.dropLoot(cv.x + g.r.range(-1.2, 1.2), cv.y + g.r.range(-1, 1), { kind: 'mat', id, qty: g.r.int(1, 2) }, 0);
   +       const x = cv.x + g.r.range(-1.2, 1.2);
   +       const y = cv.y + g.r.range(-1, 1);
   +       // (a crate that would land where nobody can walk lies at the first one's feet)
   +       const at = g.world.walkable(Math.floor(x), Math.floor(y)) ? { x, y } : charOf(g, first);
   +       g.dropLoot(at.x, at.y, { kind: 'mat', id, qty: g.r.int(1, 2) }, 0);
         }
   -     g.toast('The caravan is lost! Its crates lie on the road.', '#ff7a5a');
   +     toastNear(g, cv, HEAR.crates, CARAVAN_SAID.crates, '#ff7a5a');
       }
   -   if (cv.sponsor) sponsorLost(g, !!cv.cargo, false);
   +   if (cv.sponsor) sponsorLost(g, !!cv.cargo, cv.sponsor.by);
 14. `if (cv?.sponsor) sponsorLost(g, !!cv.cargo, true);` ->
      `if (cv?.sponsor) sponsorLost(g, !!cv.cargo, cv.sponsor.by, true);`
 15. `if (turned && cv?.sponsor && cv.cargo) sponsorReturned(g, cv.cargo, true);` ->
      `if (turned && cv?.sponsor && cv.cargo) sponsorReturned(g, cv.cargo, cv.sponsor.by, true);`
 16.
   -   // a trip the player was guarding when they stepped away still pays their share
   -   const share = cv ? playerShare(cv) : 0;
   -   if (share >= MIN_SHARE) {
   -     const gold = Math.max(1, Math.round(pay * (0.25 + 0.75 * share)));
   -     g.credit(refOf(g), gold, 'caravan');
   +   // a trip players were guarding when they stepped away still pays each their share
   +   for (const ref of cv ? shareRefs(g, cv) : []) {
   +     const share = playerShare(cv!, ref);
   +     if (share < MIN_SHARE) continue;
   +     const pa = actorOf(g, ref);
   +     const gold = Math.max(1, Math.round(sharePay(pay, share)));
   +     g.credit(ref, gold, 'caravan');
         g.ledger('in', 'caravan', gold);
   -     if (!turned) (g.p.stats.caravans = (g.p.stats.caravans ?? 0) + 1), g.act('caravan', cv!.dest);
   -     g.system(`While you were away, the caravan you guarded made it home: the master left you ${gold}g (your share: ${Math.round(share * 100)}%).`, CARAVAN_COLOR);
   +     if (!turned) countFor(g, ref, 'caravans', 1);
   +     if (!turned && pa) g.withActor(pa, () => g.act('caravan', cv!.dest));
   +     tellFor(g, ref, CARAVAN_SAID.paidAway(gold, share), CARAVAN_COLOR);
       }
     }
 17. `listGoods(g, c.mat, c.qty, SPONSOR_REF, sp.price)` ->
      `listGoods(g, c.mat, c.qty, sponsorOwner(sp.by ?? SOLO_REF), sp.price)`
 18. `listGoods(g, cv.cargo.mat, cv.cargo.qty, SPONSOR_REF, sp.price)` ->
      `listGoods(g, cv.cargo.mat, cv.cargo.qty, sponsorOwner(sp.by ?? SOLO_REF), sp.price)`
 19. `/** Guards walking with the wagon (the player counted when beside it). */` ->
      `/** Guards walking with the wagon (each player counted when beside it). */`
 20. ` + (!g.delve && dist(g.p.x, g.p.y, cv.x, cv.y) < ESCORT_RANGE ? 1 : 0);` ->
      ` + playersNear(g, cv, ESCORT_RANGE).length;`
 21.
       const fee = sponsorFee();
   +   const own = sponsorOwner(refOf(g));
       const m = g.s.market;
 22. `bestAsk(m, o.mat, SPONSOR_REF)` ->
      `bestAsk(m, o.mat, own)`
 23. `x.price <= cap && x.owner !== SPONSOR_REF)` ->
      `x.price <= cap && x.owner !== own)`
 24. `if (rt.cv) return rt.cv.sponsor ? 'Your caravan is still on the road.'` ->
      `if (rt.cv) return rt.cv.sponsor && (rt.cv.sponsor.by ?? SOLO_REF) === refOf(g) ? 'Your caravan is still on the road.'`
 25.
       let back = 0;
       let got = 0;
   +   const me = refOf(g);
   +   const own = sponsorOwner(me);
   +   const by = me === SOLO_REF ? {} : { by: me };
       const s: Settlement = {
   -     credit: (o, gold, reason) => (o === SPONSOR_REF ? (back += gold) : g.settlement.credit(o, gold, reason)),
   -     giveMat: (o, m, q) => (o === SPONSOR_REF ? void (got += q) : g.settlement.giveMat(o, m, q)),
   +     credit: (o, gold, reason) => (o === own ? (back += gold) : g.settlement.credit(o, gold, reason)),
   +     giveMat: (o, m, q) => (o === own ? void (got += q) : g.settlement.giveMat(o, m, q)),
 26. `placeOrder(g.s.market, s, g.now, SPONSOR_REF, 'buy', mat, c.cap, c.qty, false);` ->
      `placeOrder(g.s.market, s, g.now, own, 'buy', mat, c.cap, c.qty, false);`
 27. `{ mat, qty: got, fee, cost, price: c.price });` ->
      `{ mat, qty: got, fee, cost, price: c.price, ...by });`
 28. `g.s.sponsorCargo = { mat, qty: got };` ->
      `g.s.sponsorCargo = { mat, qty: got, ...by };`
 29.
   + // (the three ends of a sponsored wagon, told to the player who paid, `by`: now, or as they join if they have left the game)
   + 
     /** The sponsored cargo went up on the factor's book. */
     function sponsorDelivered(g: Game, sp: Sponsorship, n: number, away = false) {
       delete g.s.sponsorCargo;
   -   g.p.stats.sponsored = (g.p.stats.sponsored ?? 0) + 1;
   -   g.system(
   -     `${away ? 'While you were away, your' : 'Your'} caravan reached ${OUTPOST_SHORT}: ${n} ${MAT[sp.mat].name} go up on the factor's book at ${fmtG(sp.price)}. You get ${Math.round(SPONSOR_SHARE * 100)}% of each sale; unsold crates come back to your mailbox.`,
   -     CARAVAN_COLOR,
   -   );
   -   g.toast(`Your cargo reached ${OUTPOST_SHORT}!`, CARAVAN_COLOR);
   +   const by = sp.by ?? SOLO_REF;
   +   const pa = actorOf(g, by);
   +   countFor(g, by, 'sponsored', 1);
   +   tellFor(g, by, CARAVAN_SAID.delivered(away || !pa, OUTPOST_SHORT, `${n} ${MAT[sp.mat].name}`, fmtG(sp.price), SPONSOR_SHARE), CARAVAN_COLOR);
   +   if (pa) g.withActor(pa, () => g.toast(CARAVAN_SAID.reached(OUTPOST_SHORT), CARAVAN_COLOR));
     }
   
   - /** A sponsored wagon turned back with its cargo: the goods come home to the player. */
   - function sponsorReturned(g: Game, c: { mat: string; qty: number }, away = false) {
   + /** A sponsored wagon turned back with its cargo: the goods come home to the player who paid. */
   + function sponsorReturned(g: Game, c: { mat: string; qty: number }, by: Ref = SOLO_REF, away = false) {
       delete g.s.sponsorCargo;
   -   g.giveMat(refOf(g), c.mat, c.qty);
   -   g.system(`${away ? 'While you were away, your' : 'Your'} caravan turned back short of ${OUTPOST_SHORT}: its ${c.qty} ${MAT[c.mat].name} are yours again (the drovers keep their fee).`, CARAVAN_COLOR);
   +   g.giveMat(by, c.mat, c.qty);
   +   tellFor(g, by, CARAVAN_SAID.returned(away || !actorOf(g, by), OUTPOST_SHORT, `${c.qty} ${MAT[c.mat].name}`), CARAVAN_COLOR);
     }
   
   - /** A sponsored wagon was plundered. */
   - function sponsorLost(g: Game, cargo: boolean, away: boolean) {
   + /** A sponsored wagon was plundered (`cargo`: before it unloaded). */
   + function sponsorLost(g: Game, cargo: boolean, by: Ref = SOLO_REF, away = false) {
       delete g.s.sponsorCargo;
   -   g.system(`${away ? 'While you were away, your' : 'Your'} caravan was plundered${cargo ? ': its cargo and the fee are lost.' : ". The fee is lost, but your goods were already on the factor's book."}`, AMBUSH_COLOR);
   +   tellFor(g, by, CARAVAN_SAID.lost(away || !actorOf(g, by), cargo), AMBUSH_COLOR);
     }
 30.
   - /** The player's sponsored goods still on the book (units, by material). */
   + /** The acting player's sponsored goods still on the book (units, by material). */
     export function sponsorOnBook(g: Game): { mat: string; qty: number; price: number }[] {
   -   return g.s.market.orders.filter((o) => o.owner === SPONSOR_REF && o.side === 'sell').map((o) => ({ mat: o.mat, qty: o.qty, price: o.price }));
   +   const own = sponsorOwner(refOf(g));
   +   return g.s.market.orders.filter((o) => o.owner === own && o.side === 'sell').map((o) => ({ mat: o.mat, qty: o.qty, price: o.price }));
Tests: none to write. Run: S34C_LIVE=1 HM_TEST_WORKERS=1 npx vitest run tests/s34c-save.test.ts tests/s34c-guards.test.ts
  tests/caravans.test.ts tests/caravans2.test.ts tests/caravans3.test.ts tests/caravans4.test.ts
  A failing pin is a HANDBACK with its output, never a re-pin.
Done when: they pass; `npx tsc --noEmit` names no caravans.ts; grep "g\.p\b\|g\.delve" in the file finds lines of sponsorBlock and
  sponsorCaravan only; grep "SPONSOR_REF" finds only the four lines where it is defined, sponsorOwner and sponsorOf.

Swarm ticket S3.4c-W1.2 · builder
Worktree: C:\dev\wt-s34c-caravans (shared: no commit) · Plan: docs/design/server-s3.md "Build plan S3.4c" §3 "A sponsor who is away"
Files (only these): tests/s34c-mail.test.ts (9)
Do: turn each it.todo into a test of the same title that asserts everything the title says (never src/, never a kit).
  Copy the shape of tests/s34c-guards.test.ts, first test. `a` is g.actor (ref 'player'), `b` is second(g) (ref 'p:Bryn'); purse(g, x, 0) first.
  Hints: heard(g) after the staging gives { ref, text } of every line and toast; realm phases: inRealm(g, () => tellFor(g, b.ref, ...)); leave
  gives the document, rejoin a new Actor: use the new one; sales: inRealm(g, () => g.credit(sponsorOwner(b.ref), 100, 'market sale')); crates:
  g.giveMat(sponsorOwner(b.ref), 'hide', 7); drift(g) before and after, toBeCloseTo(100, 6); a market sale for b away: g.credit(b.ref, 100,
  'market sale'); damaged entries: g.s.market.away = { [b.ref]: { gold: 0, mats: {}, items: [], sales: 0, notes: ... } } as never, then rejoin.
  Imports: tellFor, countFor, AWAY_NOTES (src/game/mail), sponsorOwner, sponsorOf, SPONSOR_REF, SPONSOR_SHARE, CARAVAN_REF, SCORCH_CV_REF
  (src/game/caravans), CARAVAN_SAID (src/data/caravans), OUTPOST_SHORT (src/data/outpost); SEED, as, heard (./s33b-kit). No number or text
  that has an export is typed again.
Tests: HM_TEST_WORKERS=1 npx vitest run tests/s34c-mail.test.ts · Done when: no it.todo left, it passes twice in a row, tsc clean for the file.
  An assertion that fails because of src/, or a title you cannot stage, is a HANDBACK with the assertion and its values.
```
Wave 2 (after wave 1 is checked and committed; three tickets in parallel, one test file each). *Common: worktree as above, no commit. Files: only
the one named; never `src/`, never a kit. Each `it.todo` becomes a test of the same title that asserts everything the title says; shape: the first test
of `tests/s34c-guards.test.ts`; staging: tests/s33b-kit.ts, tests/s34-kit.ts, tests/s34c-kit.ts. `a` is `g.actor` (ref `player`, name Wick), `b` `second(g)`
(`p:Bryn`), `c` `second(g, 'Corin')`; act as b through `as(g, b, ...)`, read a character with `charOf`; `heard(g)` after the staging. Rates, texts and
distances come from imports (`CARAVAN_SAID`, `HEAR`, `sharePay`, `guardPay`, `MIN_SHARE`, `SPONSOR_*`, `MARKET_TAX`), never typed again. HANDBACK, tests and
"done when" as W1.2, on your own file.*
```
Swarm ticket S3.4c-W2.1 · builder · Files: tests/s34c-guards.test.ts (12; its first test stays as it is) · Plan §3
  Hints: three() stages. The gate: cv = wagon(g); nearHome(cv, 2); walked(cv, [...]); then tick(g) until activeCaravan(g) is null (20 ticks are
  enough). Forced dice: const spy = vi.spyOn(g.sim.r, 'chance').mockReturnValue(true) (or g.r), spy.mockRestore() right after the ticks. The brush:
  cv.phase = 'out'; const i = cv.ambushes[0] - TELE_LEAD; Object.assign(cv, { i, x: cv.route[i][0] + 0.5, y: cv.route[i][1] + 0.5, sprung: 0 }); each
  tick beside(g, a, cv), beside(g, b, cv, HEAR.raiders + 1); stop once cv.raiders.length. The muster by the clock: rt.done = slot - 1, g.s.time =
  slotStart(g.s.seed, slot) - 0.1, one tick(g). Loot of a wagon: g.loot.slice(<length before>); its owner is undefined. walkable: replace
  g.world.walkable on the object (as any) for the one tick, then put it back. Gear: charOf(g, x).inv entries of kind 'item'.
Swarm ticket S3.4c-W2.2 · builder · Files: tests/s34c-sponsor.test.ts (11) · Plan §3 "One sponsored wagon", "The cargo", "A sponsor who is away"
  Hints: a fresh() game, second(g), noAgents(g), purse(g, x, 0) for each, found(a, b), stockPost(g); then d0 = drift(g) and cv = send(g, b) (send gives
  b 5,000 gold of new coin; so does buyCargo 10,000 to its buyer). Delivered: nearEnd(cv); roll(g, cv, [], (c) => c.phase === 'trade'). Lost: cv.hp =
  0; tick(g). Before a second wagon: the first one over, then stockPost(g) again (it also lifts the drovers' rest). "Alone in the game": a fresh
  game without second(g), g.actor sends. Out of the way: off(g, b). Loaded: new Game(migrate(JSON.parse(saveJson(g.s))), SEED), b's document from
  leave(g, b) before saving, rejoin(h, doc). Coarse: inRealm(g, () => caravanCoarse(g)) with g.sim.r.chance forced. The board: send(g, a, 0.1). what =
  `${n} ${MAT[mat].name}`; the price in CARAVAN_SAID.delivered is `${cv.sponsor!.price}g`.
Swarm ticket S3.4c-W2.3 · builder · Files: tests/s34c-keeper.test.ts (4) · Plan §1
  Hints: withKeeper() gives { g, a, b, k }; purse both 0, found(a, b), stockPost(g), said = heard(g), cv = send(g, b); cv.sprung = 0; d0 = drift(g).
  Each tick: beside(g, a, cv) (and b, 1 tile, until 300), g.update(0.1). At 700, with the first still out: cv.hp = 0; g.update(0.1); then cv = wagon(g, 1).
  At 800: nearHome(cv, 2); walked(cv, [[a, 1], [b, 0.5]]). rt.invuln = 1e9 on b's new Actor. Strays: `watch` of tests/s34b-keeper.test.ts with
  /game[\\/](caravans|mail)\.ts/. Tests 1 and 2 share one run (a module-level function called once); 120 s timeout each. Test 3: 600 ticks, b leaving
  at 200, back at 500. Test 4: leave(g, b) first, g.sim.catchUp(7200), then rejoin and read what b hears.
```

**§7 Client, wire and server, for later.** **S3.5**: nothing of the caravans is left to it. **S3.6**: at the first boot of a realm that had one S2
player, `sponsorCargo` without `by` and the crates owned by `sponsor` get their player's `p:<n>` (`by`; `sponsor:p:<n>`), like orders owned by
`player`; a deleted character's crates come down and their `market.away` entry goes; `notes` are plain text in the realm's document (escaped by
the chat, as every line). A player inside their reconnect grace is still in the game: only a real leave starts the mail. An empty realm
musters no wagon (`everyBelow` with no player), one already out rolls on. **S3.7**: the wagon on the wire per viewer: its place, health, phase,
telegraph and axle for everyone near; the viewer's own share as one number (never the others' records); `sponsor` only for its sponsor
(`cv.sponsor` makes ui/caravan.ts say "Your caravan"), the viewer's `sponsor:<ref>` crates as `sponsor`; "guards" counts players from
`guardsNear`. **S3.12**: `posOf` still reads the acting player's Stair run for every other ref; the world swap below is global until then.

**§8 Checks after the wave** (test-runner, one vitest process at a time, `HM_TEST_WORKERS=1`, never the full suite, never `--changed`, never port
8787). After wave 1 and again after wave 2:
1. `npm run typecheck`
2. `S34C_LIVE=1 S34B_LIVE=1 S34_LIVE=1 S33B_LIVE=1 HM_TEST_WORKERS=1 npx vitest run tests/s34c-save.test.ts tests/s34c-guards.test.ts
   tests/s34c-mail.test.ts tests/s34c-sponsor.test.ts tests/s34c-keeper.test.ts tests/caravans.test.ts tests/caravans2.test.ts
   tests/caravans3.test.ts tests/caravans4.test.ts tests/s34b-save.test.ts tests/s34b-gather.test.ts tests/s34b-keeper.test.ts
   tests/qa_s34b.test.ts tests/s34-save.test.ts tests/s34-away.test.ts tests/s34-book.test.ts tests/s34-player.test.ts
   tests/s34-keeper.test.ts tests/qa_s34.test.ts tests/s33b-save.test.ts tests/s33-save.test.ts tests/s33-outpost.test.ts
   tests/s33-keeper.test.ts tests/qa_s33.test.ts tests/actor.test.ts tests/s31b-tick.test.ts tests/contracts6.test.ts
   tests/contracts7.test.ts tests/aftermath.test.ts tests/camptales.test.ts tests/chronicle.test.ts tests/questroles.test.ts
   tests/questtext.test.ts tests/economy.test.ts tests/scenarios.test.ts tests/qa14.test.ts tests/qa16.test.ts tests/qa-1334.test.ts
   tests/qa-recent2.test.ts tests/qa_0434.test.ts tests/savediet.test.ts tests/emoji.test.ts tests/domfree.test.ts
   tests/server-realm.test.ts tests/server-realmops.test.ts` (allow 15 min: run it in the background)
3. `npx vite-node scripts/simhash.ts --expect 01db52c185ff4f9231f4851a8f3d45ffde274237`
4. `npx vite-node scripts/simhash.ts --core --expect 98775d57314816ffea689d683b4eb420e626b75a`
5. `DIAG=1 HM_TEST_WORKERS=1 npx vitest run tests/diag.test.ts`: report `gold total`, `agent gold` and the `ledger`, above all `caravan`, `caravan trade`,
   `caravan goods` and `caravan fee`. Its seed is the clock, so runs differ; the proof of equality is 2-4. Compare with S3.4a's figures ("Build plan
   S3.4a" §9.5): anything outside by a third, a `NaN` or a new ledger tag is reported.
6. `npm run build` · 7. `npm run server:build`
If the branch is rebased on a main whose own simhash moved, take 3, 4 and the four `LIVE` pins from that main first.
**QA attacks**: three players leaving, joining and saving in every order round one arrival, one sponsored wagon's unloading and its expiry; the
sponsor who is also a guard, away for both; a leave and a rejoin twice in one tick after the pay (paid once); the realm stopped in each phase of
a sponsored wagon (never both the crates on the book and given back); two sponsors in one tick; players called `constructor` or `sponsor`; a
random three-player script over the ops with coin against the ledger at each step; 10 min with a keeper, `g.onStray` filtered to the two files;
solo saves with crates on the book and `sponsorCargo` in each shape, loaded, played, saved without a new key.

**§9 Risks and what is left**: guards' pay is a faucet per head: with N players beside every wagon it pays N shares (each at most solo's), by design,
watched by S3.14's faucet check. A player can earn a share from damage alone, wherever they stand, as solo. `AWAY_NOTES` is a cap per player,
not in time: a character who never comes back keeps 12 lines until it is deleted (S3.6). Between S3.4b and this step nobody met the old
behaviour (two-player realms are not live before S3.6). Seen on the way, solo and unchanged: a far-road wagon that turned back is told twice
at the gate ("limps back", then "rolls through the gate ... goods are in town"); a small text fix for a later polish ticket, it moves the pins.
Roadmap lines for the scribe (S3.4's entries; nothing else):
- `[x] S3.4c (gameplay): caravans by player: guards' shares by ref, absent guards and sponsors paid and told at the join, the sponsored wagon and
  its goods on the book by owner, unsold crates to their owner's mailbox.` (once released; with it S3.4 is done: `[x]` its own line too)
- in S3.5's line, drop `sponsored cargo` if S3.4b's scribe has not yet.
- `[ ] S3.6 also: sponsorCargo and crates owned by 'sponsor' get their player's ref at the first boot; a deleted character's crates and mail go
  ("Build plan S3.4c" §7).`
- `[ ] S3.7 also: the wagon per viewer: own share as a number, 'sponsor' only for its sponsor ("Build plan S3.4c" §7).`
- `[ ] Polish: a far-road caravan that turned back says "goods are in town" at the gate (solo text; re-pin s34c-save on purpose).`

## Build plan S3.5: `PlayerWorld` part 2 (gameplay, 2026-12-21)
**Decision: split in two.** **S3.5a (this plan, first)**: the works, rival contests, friends' loans, the festivals with their keepsakes and
flourishes, and the First Course goal. **S3.5b (its own PLAN, its own night)**: the homestead, whole: `homestead.ts` alone is 1,737 lines
with a runtime of its own, and the croft's guests, the lore shelf, four goals, an intro, the wall's trophies ('tusk') and two views read it.
S3.5a goes first: it closes Q10b's open end, it is one file per system, and nothing waits for the homestead (the server's map has no croft yet:
every `home*` op answers `range`). S3.5b's rules are closed in outline in §7. S3.5a is ~260 changed `src` lines (kernel 127 of code).
Stacked on S3.4c (de66350): patterns P1-P4 ("Build plan S3.3" §2) and R1-R6 ("Build plan S3.1b" §5) apply.

**§0 Ruling: `dropOrphanNeeds`.** Nothing to build, in S3.5 or in S3.7. The game side was fixed and tested by S3.4b (quests.ts:683 leaves
a Need alone unless it is the acting player's: `(n.to ?? SOLO_REF) !== refOf(g)`; tests/s34b-needs.test.ts). What is left is not a
view: on the S2 host every character still plays under the one ref `player` (server/realm.ts `swapPlayer`), so to the game they are one
person. It ends when each character gets its `p:<n>`: S3.6 (roadmap line in §9).

**§1 Invariants, pinned before the first edit** (5caa4e1; all equal on the kernel, and on the prototype with every wave 1 text applied):
- `tests/s35-save.test.ts`, a scripted solo session on the v1 fixture: courses finished by the player and by adventurers, the plaque topped, a
  gift, a finished work's stone; contests declined, lapsed, won, lost, drawn, called off; loans declined, lapsed, repaid in parts, late, let
  go, the lender gone; five festivals (short, met by the player, met by adventurers, closed while away), the generosity cap, every flourish
  rule; a reload. `LEDGER`, `SCRIPT` always; `LIVE` with `S35_LIVE=1`. `S35_LOG=<file>` writes the lines: diff two of them.
- simhash full `01db52c185ff4f9231f4851a8f3d45ffde274237`, `--core` `98775d57314816ffea689d683b4eb420e626b75a`.
- No `SAVE_VERSION` bump: every new field is optional and never made in a solo game: a third element on a plaque row, `FestivalSave.warmBy` and
  `.names`, `AwayMail.keepsakes`.
- With a keeper and two players: zero stray reads from works, ties, favors, seasons and mail over 1,200 ticks, a contest, a loan let go and a
  whole festival; coin drift 6e-11 (measured on the prototype).

**§2 The fields** (line numbers: de66350)
| Today | Read and written | Side | Why |
|---|---|---|---|
| `works.laid`, `works.benef`, the courses' effects | works.ts `lay` l.128, `laidOn`, `workValue`, `roadMul` l.91, `footingRest`; sim.ts:2031, outpost.ts:126, renderer | realm | one road, one yard, for everyone |
| `works.marks` (the plaque) | `lay` l.128, `agentLay` l.201, `plaque` l.229 | realm; a player other than the solo one has a row `[name, blocks, ref]` | the stone keeps a mark when its owner is away |
| `works.mine` | l.135, l.168, l.220, l.238; goals.ts:91 | **player** (`myBlocks(g)`; `mine(g).works?.mine`) | Q10b: my quest, my stone |
| `rivalry` | ties.ts l.32, l.278-399; profile.ts:184 | **player**, whole key | their rival, their contest |
| `favor`, and the due clock `Favors.last` | favors.ts l.60-259 | **player**, whole key; the clock per `Actor` (runtime) | their debt |
| `season.idx`, `turns`, `fest` | seasons.ts `turn`, `festivalStep`, `playerOffer` l.388, `agentOffer` | realm; `fest.by` was by ref already | one calendar, one kiln |
| `fest.warm` | `playerGenerous` l.443 | per player: `warm` is the solo player's, `warmBy[ref]` another's | one giver's cap must not use up another's |
| `season.keepsakes`, `season.flair` | `closeFestival` l.596, l.498-525; ui/seasons.ts, renderer.ts:3819 | **player** (`ownSeason(g)`; `mine(g).season`) | what they were handed, what they wear |
A joiner's `works` and `season` hold only their own half: never `ensureWorks` or `ensureSeason` on a joiner's record.

**§3 The shared rules (closed)**
- **Works**: a finished course is told to every player in the game and changes every player's stats. "Hauled the most stone" names the player
  whose mark beats every adventurer's, in the game or away. *Away*: nothing waits and nothing is told; the mark stands, the count travels in
  their document, and their next block brings the row up to that count (also if the plaque's 24 rows had pushed it off).
- **Contests**: one per player. An adventurer's own rest (4 h) already keeps one rival from challenging two people at once. With several
  players the sim's die is the same; the adventurer then challenges the player it holds the coldest grudge against among those free to be
  asked (a tie: who joined first). *Away*: the contest stays in their document and its clock runs. Back in time, it goes on. Back too late, it
  is called off at the join: no gold moves, one line (`CONTEST_OFF`). A lapsed offer goes without a word. As solo's absence, never a loss.
- **Loans**: one per player; the offer goes to the first player in join order, among the adventurer's close friends, who is short of gold. *Away*: the due clock
  stands still (it counts time in the game only, as solo). The lender gone meanwhile: the debt is forgotten and told at the first upkeep back.
- **Festivals**: every player who gave `FEST_MIN` to a festival that met its goal is thanked with `FEST_TONICS` tonics and a keepsake (per head,
  solo's faucet). *Away*: tonics and keepsake wait in `market.away[ref]` with one line (`FEST_SAID.thankedAway`). The realm's closing line is said
  once; it says "You receive" only while one player is alone in the game, else each giver hears it on a line of their own. The Chronicle tells the
  thanks of the three most generous players. Turn, opening and goal are toasted to every player.
- **Whispers**: `Sim.queueLine(..., 'whisper', ref)` speaks to that player only, and to nobody if they left before it is said.

**§4 The kernel** (this branch; 127 lines of code in `src`): actor.ts (types), state.ts (`AwayMail.keepsakes`), mail.ts (`keepsakeFor`, `collectAway`),
game.ts (`giveKeepsake`, the join hook), sim.ts (`queueLine`'s `to`), ties.ts (`onJoin`, `over`), works.ts (`Mark`, `mark`, `rank`, `myBlocks`,
`ensureOwnWorks`, `plaque` and `myShare` by viewer), seasons.ts (`ownSeason`, `ensureOwnSeason`, `FEST_TONICS`), texts (`FEST_SAID`,
`CONTEST_OFF`, `LOAN_GONE`), `tests/s35-kit.ts`, four test files with one worked example each. **seasons.ts must not import mail.ts**: it closes an
import circle through contracts.ts and gatherings.ts and the game does not load (seen); that is why `giveKeepsake` is a `Game` method.
Cost: `ties.update` and the loan offers run every 5 s, off the scale path only: one pass over the players, and one opinion lookup per adventurer
online and player (160 x 16 = 2,560 every 5 s). `challenged` runs on 0.2 % of those. Nothing per tick: `everyBelow` stops at the first
player above ground.

**§5 Wave 1: the systems** (three tickets, file-disjoint, together)
Nobody edits: `actor.ts`, `state.ts`, `mail.ts`, `game.ts`, `sim.ts`, `profile.ts`, `src/data/*`, `server/*`, the kits (`tests/s33b-kit.ts`, `s34-kit.ts`,
`s34c-kit.ts`, `s35-kit.ts`), `tests/s35-save.test.ts`. A pin that moves is a defect of the edit: report it, never re-pin.
How to read the edits, in all three: in any order; in a block, lines with `-` go, lines with `+` come, the others only show the place
(the file's own indentation is as printed two characters after the mark). Every quoted text occurs exactly once in the file as it is now; an
edit without a block is a part of a line, leading spaces included. Nothing else in the files changes; no statement or rng draw is reordered.
```
Swarm ticket S3.5a-W1.1 · builder
Worktree: C:\dev\wt-s35-playerworld2 (shared: no commit) · Plan: docs/design/server-s3.md "Build plan S3.5" §3 "Works", §5
Files (only these): src/game/works.ts, src/ui/works.ts, src/game/goals.ts
Do: the 10 edits.
  **src/game/works.ts**
 1. `import { SOLO_REF, isPlayerRef, mine, refOf, type PlayerWorld } from './actor';` ->
      `import { SOLO_REF, actorOf, charOf, everyBelow, isPlayerRef, mine, refOf, type PlayerWorld } from './actor';`
 2. `  if (!v || g.delve) return 1;` -> `  if (!v || everyBelow(g)) return 1;`
 3.
   -     for (const c of finished) g.system(`The ${def.name}'s ${COURSE_NAMES[c]} is finished: ${def.effect.replace('{v}', String(def.values[c]))}.`, '#e8d8a8');
   -     if (after === 3) g.system(`The ${def.name} stands finished, for good.`, '#ffd27a');
   -     g.recalc();
   +     // (S3.5a: a course works for everyone, so every player is told and has their stats made again)
   +     g.eachPlayer(() => {
   +       for (const c of finished) g.system(`The ${def.name}'s ${COURSE_NAMES[c]} is finished: ${def.effect.replace('{v}', String(def.values[c]))}.`, '#e8d8a8');
   +       if (after === 3) g.system(`The ${def.name} stands finished, for good.`, '#ffd27a');
   +       g.recalc();
   +     });
 4.
   + /** S3.5a: the name of the player, in the game or away, whose mark beats every adventurer's on a work's plaque, if any. */
   + export function toppedBy(g: Game, id: string): string | undefined {
   +   const rows = g.s.works?.marks[id] ?? [];
   +   const best = rows.find((r) => !r[2])?.[1] ?? 0;
   +   const solo = actorOf(g, SOLO_REF);
   +   const n = solo ? g.s.works?.mine[id] ?? 0 : 0;
   +   const away = rows.find((r) => r[2]);
   +   if (away && away[1] > n) return away[1] > best ? away[0] : undefined;
   +   return solo && n > best ? charOf(g, solo).name : undefined;
   + }
   +
     /** Fractional share of blocks owed to the works, per adventurer (runtime only: a reload loses a fraction of a block). */
 5.
   -       // the player tops the plaque: someone notices
   -       const mine = g.s.works?.mine[def.id] ?? 0;
   -       const top = g.s.works?.marks[def.id]?.[0]?.[1] ?? 0;
   -       if (mine > top) say(vars(pick(WORKS_CHAT.topped)).split('{player}').join(g.p.name));
   +       // a player tops the plaque: someone notices
   +       const top = toppedBy(g, def.id);
   +       if (top) say(vars(pick(WORKS_CHAT.topped)).split('{player}').join(top));
  **src/ui/works.ts**
 6.
   + import { mine, refOf } from '../game/actor';
     import type { Game } from '../game/game';
 7. `myShare(g.s, w.id);` -> `myShare(g.s, w.id, mine(g));`
 8.
   -     const marks = plaque(g.s, w.id, g.p.name)
   +     const marks = plaque(g.s, w.id, g.p.name, 3, mine(g), refOf(g))
  **src/game/goals.ts**
 9.
   + import { mine } from './actor';
     import type { Game } from './game';
 10. `check: (g) => (g.s.works?.mine.wk_brindle_way ?? 0) >= 10 }` ->
      `check: (g) => (mine(g).works?.mine.wk_brindle_way ?? 0) >= 10 }`
Run: S35_LIVE=1 HM_TEST_WORKERS=1 npx vitest run tests/s35-save.test.ts tests/s35-works.test.ts tests/s35-keeper.test.ts tests/works.test.ts
  tests/qa_q10b.test.ts
Done when: they pass; grep "g\.s\.works?\.mine" src/game/works.ts shows one line, in toppedBy; tsc names none of the three files.

Swarm ticket S3.5a-W1.2 · builder
Worktree: C:\dev\wt-s35-playerworld2 (shared: no commit) · Plan: docs/design/server-s3.md "Build plan S3.5" §3 "Contests", "Loans", §5
Files (only these): src/game/ties.ts, src/game/favors.ts
Do: the 31 edits.
  **src/game/ties.ts**
 1. `import { mine, refOf } from './actor';` -> `import { mine, refOf, type Actor, type PlayerWorld } from './actor';`
 2. `DuelRecord, GameState, PlayerChallenge` -> `DuelRecord, PlayerChallenge`
 3.
   - export function ensureRivalry(s: GameState): RivalrySave {
   -   const r = (s.rivalry ??= { next: 0 });
   + /** The contests of the player whose world this is (solo: the GameState). */
   + export function ensureRivalry(w: Pick<PlayerWorld, 'rivalry'>): RivalrySave {
   +   const r = (w.rivalry ??= { next: 0 });
 4. `    this.sim.queueLine(from.name, t, this.r.range(delay[0], delay[1]), kind);` ->
      `    this.sim.queueLine(from.name, t, this.r.range(delay[0], delay[1]), kind, kind === 'whisper' ? refOf(this.g) : undefined);`
 5.
   -     if (this.r.chance(0.002)) this.offerPlayer(a);
   +     if (this.r.chance(0.002)) {
   +       const pa = this.challenged(a);
   +       if (pa) this.g.withActor(pa, () => this.offerPlayer(a));
   +     }
 6.
   -     const rv = ensureRivalry(this.g.s);
   -     if (rv.cur?.from === a.id) rv.cur = undefined;
   -     this.favors.onLeave(a.id);
   +     this.g.eachPlayer(() => {
   +       const rv = ensureRivalry(mine(this.g));
   +       if (rv.cur?.from === a.id) rv.cur = undefined;
   +       this.favors.onLeave(a.id);
   +     });
 7.
       // ------------------------------------------------------------ the player
   +   /** S3.5a: whom this adventurer would challenge: of the players who can be asked, the one it holds the coldest grudge against. */
   +   private challenged(a: AgentState): Actor | undefined {
   +     const { roster, now } = this.g;
   +     if (roster.length < 2) return roster[0];
   +     let best: Actor | undefined;
   +     let cold = GRUDGE;
   +     for (const pa of roster) {
   +       const rv = pa.mine.rivalry;
   +       if (rv?.cur || (rv?.next ?? 0) > now || pa.rt.delve) continue;
   +       const v = affinity(a, pa.ref);
   +       if (v < cold || (!best && v === cold)) ((best = pa), (cold = v));
   +     }
   +     return best;
   +   }
   +
   +   /** The acting player's offer or contest. */
       get challenge(): PlayerChallenge | undefined {
   -     return ensureRivalry(this.g.s).cur;
   +     return ensureRivalry(mine(this.g)).cur;
       }
 8. `  /** A rival of the player offers a short` -> `  /** A rival of the acting player offers a short`
 9.
   -     const rv = ensureRivalry(g.s);
   +     const rv = ensureRivalry(mine(g));
         const now = g.now;
 10.
   -     ensureRivalry(this.g.s).cur = undefined;
   +     ensureRivalry(mine(this.g)).cur = undefined;
 11.
   -   /** Live upkeep (every few seconds): offers expire, contests end. */
   +   /** Live upkeep (every few seconds), of each player in the game. */
       update() {
   -     this.favors.update();
   +     this.g.eachPlayer(() => (this.favors.update(), this.updateMine()));
   +   }
   +
   +   /** The acting player's offers expire, their contests end. */
   +   private updateMine() {
         const g = this.g;
   -     const rv = ensureRivalry(g.s);
   +     const rv = ensureRivalry(mine(g));
 12.
       coarseStep() {
   -     this.favors.coarseStep();
   -     const rv = ensureRivalry(this.g.s);
   -     const c = rv.cur;
   -     if (!c) return;
   -     if (!this.sim.byId(c.from) || this.g.now >= (c.start === undefined ? c.expires : c.until ?? 0)) rv.cur = undefined;
   +     this.g.eachPlayer(() => {
   +       this.favors.coarseStep();
   +       const rv = ensureRivalry(mine(this.g));
   +       if (rv.cur && this.over(rv.cur)) rv.cur = undefined;
   +     });
       }
  **src/game/favors.ts**
 13. `import { FAVOR_LINES } from '../data/bonds';` -> `import { FAVOR_LINES, LOAN_GONE } from '../data/bonds';`
 14. `import { refOf } from './actor';` -> `import { mine, refOf, type Actor, type PlayerWorld } from './actor';`
 15. `import type { AgentState, GameState }` -> `import type { AgentState }`
 16.
   - export function ensureFavor(s: GameState): FavorSave {
   -   const f = (s.favor ??= { next: 0 });
   + /** The loan of the player whose world this is (solo: the GameState). */
   + export function ensureFavor(w: Pick<PlayerWorld, 'favor'>): FavorSave {
   +   const f = (w.favor ??= { next: 0 });
 17.
   -   /** World time of the last live update (offline jumps never count toward the due time). */
   -   private last = -1;
   +   /** World time of each player's last live update (offline jumps and time out of the game never count toward the due time). */
   +   private last = new WeakMap<Actor, number>();
 18. `    return ensureFavor(this.g.s).cur;` -> `    return ensureFavor(mine(this.g)).cur;`
 19. `    this.sim.queueLine(a.name, t, this.r.range(0.5, 1.5), 'whisper');` ->
      `    this.sim.queueLine(a.name, t, this.r.range(0.5, 1.5), 'whisper', refOf(this.g));`
 20.
   -   /** A close friend notices the player is short and offers a loan (answered from their profile). */
   +   /** S3.5a: the sim's hook (a realm phase): the first player in join order, among this adventurer's close friends, who gets an offer. */
       maybeOffer(a: AgentState, force = false): boolean {
         const g = this.g;
   -     const f = ensureFavor(g.s);
   +     for (const pa of g.roster) {
   +       if (g.roster.length > 1 && affinity(a, pa.ref) < FAVOR_MIN) continue;
   +       if (g.withActor(pa, () => this.offer(a, force))) return true;
   +     }
   +     return false;
   +   }
   +
   +   /** A close friend notices the acting player is short and offers a loan (answered from their profile). */
   +   offer(a: AgentState, force = false): boolean {
   +     const g = this.g;
   +     const f = ensureFavor(mine(g));
 21.
   -       ensureFavor(g.s).cur = undefined;
   +       ensureFavor(mine(g)).cur = undefined;
 22.
   -     this.last = g.now;
   +     this.last.set(g.actor, g.now);
         this.sim.recordDeed(a, `Lent ${gold}g to ${g.p.name}.`);
 23.
   -     ensureFavor(this.g.s).cur = undefined;
   +     ensureFavor(mine(this.g)).cur = undefined;
 24.
         const g = this.g;
   -     const f = ensureFavor(g.s);
   +     const f = ensureFavor(mine(g));
         const c = f.cur;
         const a = c && this.sim.byId(c.from);
         if (!c || !a || !c.accepted) return 0;
 25. `  /** Live upkeep: offers lapse; the due clock runs only while the player is here. */` ->
      `  /** Live upkeep of the acting player's loan (ties.ts, for each player): offers lapse; the due clock runs only while they are here. */`
 26.
   -     const f = ensureFavor(g.s);
   -     const dt = this.last < 0 ? 0 : Math.max(0, Math.min(30, g.now - this.last));
   -     this.last = g.now;
   +     const f = ensureFavor(mine(g));
   +     const last = this.last.get(g.actor);
   +     const dt = last === undefined ? 0 : Math.max(0, Math.min(30, g.now - last));
   +     this.last.set(g.actor, g.now);
 27. `  /** Offline: nothing counts against the player; unanswered offers simply lapse. */` ->
      `  /** Offline: nothing counts against the acting player; unanswered offers simply lapse. */`
 28.
   -     this.last = -1;
   -     const f = ensureFavor(g.s);
   +     this.last.delete(g.actor);
   +     const f = ensureFavor(mine(g));
 29. `  /** The lender left the realm: the debt goes with them. */` ->
      `  /** The acting player's lender left the realm: the debt goes with them. */`
 30.
   -     const f = ensureFavor(this.g.s);
   +     const f = ensureFavor(mine(this.g));
 31.
   -     if (c.accepted) this.g.system(`${c.name} has left the realm; the ${c.gold}g you owed is forgotten.`, COLOR);
   +     if (c.accepted) this.g.system(LOAN_GONE(c.name, c.gold), COLOR);
Run: S35_LIVE=1 HM_TEST_WORKERS=1 npx vitest run tests/s35-save.test.ts tests/s35-ties.test.ts tests/bonds.test.ts tests/bonds2.test.ts
  tests/bonds3.test.ts tests/bonds4.test.ts
Done when: they pass; grep "ensureRivalry(g\.s\|ensureRivalry(this\.g\.s\|ensureFavor(g\.s\|ensureFavor(this\.g\.s" finds nothing; tsc names neither file.

Swarm ticket S3.5a-W1.3 · builder
Worktree: C:\dev\wt-s35-playerworld2 (shared: no commit) · Plan: docs/design/server-s3.md "Build plan S3.5" §3 "Festivals", §5
Files (only these): src/game/seasons.ts, src/ui/seasons.ts, src/render/renderer.ts
Do: the 27 edits. (`mine` in ui/seasons.ts `festivalHtml` is a local number: leave it.)
  **src/game/seasons.ts**
 1. `import { FEST_LINES, SEASONS,` -> `import { FEST_LINES, FEST_SAID, SEASONS,`
 2. `import type { Game, Monster } from './game';` -> `import type { Game, Monster, Ref } from './game';`
 3. `import { isMe, isPlayerRef, mine, refOf, type PlayerWorld } from './actor';` ->
      `import { SOLO_REF, actorOf, charOf, everyBelow, isPlayerRef, mine, refOf, type PlayerWorld } from './actor';`
 4. `  if (g.delve || m.def.shape !== def.family` -> `  if (everyBelow(g) || m.def.shape !== def.family`
 5.
   -   g.say('', `${def.name}: ${seasonMods(def).join(' · ')}. Lasts ${Math.round(SEASON_LEN / 86400)} days — Realm (R).`, 'system', def.color);
   -   g.toast(`${def.icon} ${def.name} begins`, def.color);
   +   g.eachPlayer(() => {
   +     g.say('', `${def.name}: ${seasonMods(def).join(' · ')}. Lasts ${Math.round(SEASON_LEN / 86400)} days — Realm (R).`, 'system', def.color);
   +     g.toast(`${def.icon} ${def.name} begins`, def.color);
   +   });
 6.
   -   addOffer(f, refOf(g), pts);
   +   const ref = refOf(g);
   +   addOffer(f, ref, pts);
   +   if (ref !== SOLO_REF) (f.names ??= {})[ref] = g.p.name;
 7. `/** The player gave a lot: a few adventurers` ->
      `/** The acting player gave a lot (each player FEST_WARM_MAX times a festival): a few adventurers`
 8.
   -   if (pts < FEST_GENEROUS || (f.warm ?? 0) >= FEST_WARM_MAX) return;
   -   f.warm = (f.warm ?? 0) + 1;
   +   const ref = refOf(g);
   +   const warm = (ref === SOLO_REF ? f.warm : f.warmBy?.[ref]) ?? 0;
   +   if (pts < FEST_GENEROUS || warm >= FEST_WARM_MAX) return;
   +   if (ref === SOLO_REF) f.warm = warm + 1;
   +   else (f.warmBy ??= {})[ref] = warm + 1;
 9.
   + /** S3.5a: who a giver is, by name: a player (in the game or not) or an adventurer. */
   + function giverName(g: Game, f: FestivalSave, id: Ref): string {
   +   const pa = actorOf(g, id);
   +   return pa ? charOf(g, pa).name : g.sim.byId(id)?.name ?? f.names?.[id] ?? 'an absent wayfarer';
   + }
   +
     /** A successful festival toasts its most generous hand; every fellow giver remembers it. */
 10.
   -   const name = isMe(g, topId) ? g.p.name : g.sim.byId(topId)!.name;
   +   const name = giverName(g, f, topId);
 11.
   -   const sv = ensureSeason(g.s);
       const def = currentSeason(g).def;
   -   const fl = (sv.flair ??= { owned: [] });
   +   const fl = (ownSeason(g).flair ??= { owned: [] });
 12. `  if (keepsakesFree(g.s) <= 0) return` -> `  if (keepsakesFree(mine(g)) <= 0) return`
 13.
   -   const fl = ensureSeason(g.s).flair;
   +   const fl = ownSeason(g).flair;
 14.
   -   g.toast(`${def.icon} ${def.fest.name}: offering complete`, def.color);
   +   g.eachPlayer(() => g.toast(`${def.icon} ${def.fest.name}: offering complete`, def.color));
 15.
   -   g.toast(`${def.icon} Festival: ${def.fest.name}`, def.color);
   +   g.eachPlayer(() => g.toast(`${def.icon} Festival: ${def.fest.name}`, def.color));
 16.
   - /** Who gets thanked: top adventurers (by points, at least FEST_MIN) and the player if they gave enough. */
   + /** S3.5a: the players who are thanked, in the game or not: all who gave FEST_MIN or more, most generous first. */
   + export function thankedPlayers(f: FestivalSave): { ref: Ref; pts: number }[] {
   +   return Object.entries(f.by)
   +     .filter(([id, p]) => isPlayerRef(id) && p >= FEST_MIN)
   +     .sort((x, y) => y[1] - x[1])
   +     .map(([ref, pts]) => ({ ref, pts }));
   + }
   +
   + /** Who else gets thanked: top adventurers (by points, at least FEST_MIN). */
 17.
   -   const mine = f.by[refOf(g)] ?? 0;
   +   const thanked = f.ok ? thankedPlayers(f) : [];
   +   const tonic = MAT[def.tonic].name;
 18. `the player gets two and a keepsake` -> `each player who gave enough gets FEST_TONICS and a keepsake`
 19.
   -     if (mine >= FEST_MIN) {
   -       const sv = ensureSeason(g.s);
   -       sv.keepsakes = (sv.keepsakes ?? 0) + 1;
   -       g.giveMat(refOf(g), def.tonic, 2);
   -       stories.push(`Thanks — ${g.p.name} gave ${Math.round(mine)} and was handed a ${def.fest.keepsake} and two ${MAT[def.tonic].name}s.`);
   +     for (const t of thanked) {
   +       g.giveKeepsake(t.ref, FEST_SAID.thankedAway(def.fest.name, def.fest.keepsake, tonic));
   +       g.giveMat(t.ref, def.tonic, FEST_TONICS);
         }
   +     for (const t of thanked.slice(0, 3)) stories.push(`Thanks — ${giverName(g, f, t.ref)} gave ${Math.round(t.pts)} and was handed a ${def.fest.keepsake} and two ${tonic}s.`);
 20.
   -   g.say('', `${def.icon} ${def.fest.name} ends: ${f.ok ? 'the offering was met' : 'the offering fell short'} (${Math.round(f.pts)}/${FEST_GOAL}).${f.ok && mine >= FEST_MIN ? ` You receive a ${def.fest.keepsake} and two ${MAT[def.tonic].name}s — weave it into a flourish (Realm, R).` : ''}`, 'event', def.color);
   +   // the realm's line is said once: it can only speak to "you" while one player is alone in the game
   +   const said = FEST_SAID.thanked(def.fest.keepsake, tonic);
   +   const here = thanked.filter((t) => actorOf(g, t.ref));
   +   const alone = g.roster.length === 1 && here.length === 1;
   +   g.say('', `${def.icon} ${def.fest.name} ends: ${f.ok ? 'the offering was met' : 'the offering fell short'} (${Math.round(f.pts)}/${FEST_GOAL}).${alone ? ` ${said}` : ''}`, 'event', def.color);
   +   if (!alone) for (const t of here) g.withActor(actorOf(g, t.ref)!, () => g.system(said, def.color));
  **src/ui/seasons.ts**
 21.
   + import { mine } from '../game/actor';
     import type { Game } from '../game/game';
 22. `currentSeason, ensureSeason, festivalAt, festivalGoods, festivalTop, offerValue,` ->
      `currentSeason, festivalAt, festivalGoods, festivalTop, offerValue, ownSeason,`
 23. `  const ks = ensureSeason(g.s).keepsakes ?? 0;` -> `  const ks = ownSeason(g).keepsakes ?? 0;`
 24.
   -   const sv = ensureSeason(g.s);
   +   const sv = ownSeason(g);
       const owned = sv.flair?.owned ?? [];
 25. `  const free = keepsakesFree(g.s);` -> `  const free = keepsakesFree(mine(g));`
  **src/render/renderer.ts**
 26.
   + import { mine } from '../game/actor';
     import type { Fx, Game, Monster } from '../game/game';
 27. `    const fl = wornFlourish(g.s);` -> `    const fl = wornFlourish(mine(g));`
Run: S35_LIVE=1 HM_TEST_WORKERS=1 npx vitest run tests/s35-save.test.ts tests/s35-festival.test.ts tests/seasons.test.ts tests/seasons2.test.ts
  tests/seasons3.test.ts tests/qa12.test.ts tests/domfree.test.ts
Done when: they pass; grep "g\.delve\|isMe" src/game/seasons.ts finds nothing; seasons.ts does not import mail.ts; tsc names none of the three files.
```

**§6 Wave 2: the tests** (after wave 1 is judged; four tickets, one file each, together)
Common to the four: turn each `it.todo` into a test of the same title that asserts everything the title says; the first test stays as it is, and
is the shape to copy; never `src/`, never a kit. `a` is `g.actor` (ref `player`), `b` is `second(g)` (ref `p:Bryn`), a third is `second(g, 'Cade')`.
Texts and numbers are imported (`CONTEST_OFF`, `LOAN_GONE`, `FEST_SAID`, `FEST_*`, `OFFER_TTL`, `CONTEST_LEN`, `FAVOR_*`, `workTotal`), never typed. `heard(g)` after the
staging gives `{ ref, text }` of every line and toast. `leave` gives the document, `rejoin` a NEW actor: use the new one. A title that cannot be
made true is a finding: leave the `it.todo`, say what happened. Done when: no `it.todo` left, the file passes twice in a row, tsc is clean.
```
Swarm ticket S3.5a-W2.1 · builder · Files: tests/s35-works.test.ts (8) · Plan §3 "Works"
  Hints: lays(g, x, n) carries and lays; after it, g.p is a again. The goal: GOALS.find((q) => q.id === 'firstcourse')!.check, called inside as(g, x, ...)
  (it reads the acting player). A course: g.s.works!.laid[WAY] = laidOn needed - 2 (courseProgress gives have and need), then lays(g, a, 2); stats made again:
  x.rt.stats is another object. An adventurer's course: stock(w, 0, { blk_field: 20 }), inRealm(g, () => agentLay(g, w, 'blk_field', 10, (t) =>
  said.push(t))); WORKS_CHAT.topped has two forms, both with the player's name. A namesake: w.name = 'Bryn' before agentLay. A finished work:
  laid[WAY] = workTotal(WORK[WAY]); one lay takes at most MARK_MAX. A load: new Game(migrate(JSON.parse(saveJson(g.s))), SEED); staged rows ['X', 3, 'player'] and
  ['Y', 2, 5] lose their third element and ['Z', 'q', 'p:Z'] goes. ensureOwnWorks({ works: { mine: {...} } } as any) works in place.
Swarm ticket S3.5a-W2.2 · builder · Files: tests/s35-ties.test.ts (12) · Plan §3 "Contests", "Loans", "Whispers"
  Hints: feels(g, i, gold, { player: -30, 'p:Bryn': -50 }) stages adventurer i (use 2, 3, 4); a grudge that challenges is GRUDGE (bonds.ts) or colder, a friend who
  lends is FAVOR_MIN or warmer. An offer without dice: as(g, x, () => g.sim.ties.offerPlayer(w, true)), g.sim.ties.favors.offer(f, true). The sim's own choice: vi.spyOn(
  g.sim.ties.r, 'chance').mockImplementation((p) => p === 0.002), inRealm(g, () => g.sim.ties.tick(w)), mockRestore(); w.duelAt = undefined before
  the same adventurer challenges again; loans: inRealm(g, () => g.sim.ties.favors.maybeOffer(f, true)). Their purse: purse(g, x, 5) to be short of gold,
  500 for a wager above 0. Time: upkeep(g, seconds). After a rejoin the first upkeep only starts the due clock: 10 seconds take 5 off `left`. Score:
  charOf(g, x).stats.kills and w.kills. Leaving the realm: inRealm(g, () => (g.sim as unknown as { removeAgent(a: AgentState): void }).removeAgent(w)) (their gold leaves by the
  ledger: compare drift(g)). Whispers: g.on('chat', (m) => m.kind
  === 'whisper' && out.push(g.actor.ref)), then 30 x g.update(0.1).
Swarm ticket S3.5a-W2.3 · builder · Files: tests/s35-festival.test.ts (10) · Plan §3 "Festivals"
  Hints: openFest(g) (its return is the season), offers(g, x, pts) (a multiple of the good's value: read g.s.season!.fest!.by[ref] for the exact points),
  closeFest(g) or closeFest(g, true). FEST_GOAL in one offering meets the goal. Tonics: countMat(charOf(g, x).inv, def.tonic). The closing line:
  text.includes(`${def.fest.name} ends`). Keepsakes: keepsakesFree(x.mine) for a joiner, keepsakesFree(g.s) for a. The toast of the most generous is
  queued: spy on g.sim.queueLine. The Chronicle: g.s.chronicle!.issues[0].stories, thanks start with 'Thanks'. The cap: offers of FEST_GENEROUS;
  g.s.season!.fest!.warm and .warmBy. Flourishes: as(g, x, () => weaveFlourish(g)), wornFlourish(x.mine).
Swarm ticket S3.5a-W2.4 · builder · Files: tests/s35-keeper.test.ts (5) · Plan §1
  Hints: withKeeper() gives { g, a, b, k }; everything under watch(g, ...). Opinions: for each adventurer, adjustBond(w, i % 2 ? a.ref : b.ref, i % 4 < 2 ? -40 :
  45); purse(g, x, 5). To be offered both without waiting: 40 x inRealm(g, () => g.sim.agents.forEach((w) => w.online && g.sim.ties.tick(w))), then as(g, x, ...)
  acceptChallenge() and favors.accept(); if a player got none, offer it as in s35-ties.test.ts. Late, then let go: upkeep(g, FAVOR_DUE + FAVOR_FORGIVE + 10).
  d0 = drift(g) after the last purse or stock. The 1,200 updates run once; timeout 120 s. k.mine stays {}.
```
The orchestrator commits each wave after judging it.

**§7 S3.5b in outline: the homestead** (its PLAN starts here, with pins of its own: claim, every structure, garden, hive, coop, rack, stall sales
and swaps, guests, admirers, the wall and the shelf, live and after an absence)
- **The key `homestead` moves whole** into `PlayerWorldKey`. A plot each: the ground on the map is one place, and each player sees and works their own croft there.
- Readers to move to `mine(g)`: homestead.ts, croftguests.ts, lore.ts:359-430 (the shelf), goals.ts:77, 81, 87, 89, 93, intros.ts:50, quests.ts:855,
  audio/hearing.ts:261, render/homestead.ts:1016, renderer.ts:1539, ui/homestead.ts, ui/questbook.ts:151, ops.ts:195-236, save.ts:146 (solo only).
- **'tusk'** (`trophyEarned`, homestead.ts:689): `s.places` becomes the owner's own (`mine(g).places`); the other trophies read the owner's character.
  Functions that take `GameState` take the owner's world and character: `(w: PlayerWorld, p: PlayerState)`.
- **Runtime** (`HomeRuntime`): the rng stream, visitors on the lane and the chat pace stay the realm's; `stallAt`, `admireAt`, `postAt`, the guest and the reports for the
  return go per actor. An adventurer who walks out visits one player's croft, chosen before they leave: that one gets the gift, the line and the count.
- **Away**: the rack, hive and coop run on the wall clock already, so they need nothing. A stall sells to adventurers only while its owner is in the game; at the join the absence is
  counted once, coarsely, as solo's catch-up does, and told by the reports that exist. Gold from it is an adventurer's gold: never minted.
- Not before the server's map has a croft: a second player's homestead cannot be met in play until then, so S3.5b may slip behind S3.6.

**§8 Client, wire and server, for later. S3.6**: the player document carries `rivalry`, `favor`, `works: { mine }` and `season: { keepsakes, flair }`,
repaired at the join with `ensureOwnWorks`, `ensureOwnSeason` and `sanitizeTies` / `sanitizeFavors({ time, agents, rivalry, favor })` (both read the
realm's clock and adventurers); the realm document keeps the other halves and no `mine`. At the first boot the S2 realm's `works.mine`, keepsakes, contest and loan
become the owner character's, with their row on the plaque; `fest.by.player` and `fest.warm` get their ref. Until then that host has one actor whose
`mine` is `g.s`, and all this stays shared there. A deleted character's plaque rows stay (a name in stone), their `away` entry goes.
**S3.7**: `siteState()` sends `works` and `mirrorState()` sends `season` (server/realm.ts:545-570) from `g.s`: per viewer, `works.mine` theirs, their
own row left out of `marks` (else the client's `plaque` shows it twice) and the refs of the others dropped; `season` with their keepsakes and flair, `fest.by[ref]` -> `player`. The five
buttons of ui/profile.ts call `ties` and `favors` directly: they need ops (accept, decline, lend, refuse, repay). **S3.11**: on the scale path
`ties.tick` never runs, so nobody is challenged or lent gold there. **S3.9**: needs.ts:464, quests.ts:714 and `Sim.whisper`'s answers still whisper without a `to`.

**§9 Checks after each wave** (test-runner, one vitest process at a time, `HM_TEST_WORKERS=1` while another worktree tests, never the full suite,
never `--changed`, never port 8787):
1. `npm run typecheck`
2. `S35_LIVE=1 S34C_LIVE=1 S34B_LIVE=1 S34_LIVE=1 S33B_LIVE=1 HM_TEST_WORKERS=2 npx vitest run tests/s35-save.test.ts tests/s35-works.test.ts
   tests/s35-ties.test.ts tests/s35-festival.test.ts tests/s35-keeper.test.ts tests/s34c-save.test.ts tests/s34c-mail.test.ts tests/s34c-keeper.test.ts
   tests/s34b-save.test.ts tests/s34b-needs.test.ts tests/s34b-keeper.test.ts tests/s34-save.test.ts tests/s34-away.test.ts tests/s34-keeper.test.ts
   tests/s33b-save.test.ts tests/s33b-keeper.test.ts tests/s33-save.test.ts tests/s33-keeper.test.ts tests/actor.test.ts tests/s31b-tick.test.ts
   tests/works.test.ts tests/qa_q10b.test.ts tests/bonds.test.ts tests/bonds2.test.ts tests/bonds3.test.ts tests/bonds4.test.ts
   tests/seasons.test.ts tests/seasons2.test.ts tests/seasons3.test.ts tests/qa12.test.ts tests/chronicle.test.ts tests/economy.test.ts
   tests/scenarios.test.ts tests/savediet.test.ts tests/server-realm.test.ts tests/server-realmops.test.ts tests/domfree.test.ts` (in the background)
3. `npx vite-node scripts/simhash.ts --expect 01db52c185ff4f9231f4851a8f3d45ffde274237`
4. `npx vite-node scripts/simhash.ts --core --expect 98775d57314816ffea689d683b4eb420e626b75a`
5. `DIAG=1 HM_TEST_WORKERS=2 npx vitest run tests/diag.test.ts`, after wave 1 only: no price or gold rule changed, so a `NaN` or a new ledger tag is the finding.
6. `npm run build` · 7. `npm run server:build` · 8. one shot of the Realm panel and the Mason's Yard, no page error (ui and renderer imports moved).
If the branch is rebased on a main whose own simhash moved, take 3, 4 and the `LIVE` pins from that main first.
**QA attacks**: a giver leaving in the tick the festival closes, and rejoining twice (one keepsake); three players and one rival, the challenged one
leaving before the whisper; a loan accepted, then leave and rejoin every 10 s for its whole term (the clock must still reach its end: each join costs up to 5 s of it);
the realm saved with an absent giver, loaded, joined; damaged `marks` rows, `warmBy`, `names`, `keepsakes`; a solo save of each shape loaded, played
and saved without a new key; a player renamed between two lays (one row, the new name).

**Risks and what is left**: tonics and keepsakes are a faucet per giver, by design per head, watched by S3.14. `fest.by` lets one player meet the whole
goal alone, as solo. A plaque full of players shows fewer adventurers (24 rows kept, 3 shown). A player can wait out a lost contest by leaving the game: no gold
moves, as solo's absence allows today; if it is abused, the fix is a rule for S3.6's leave, not a penalty here.
Roadmap lines for the scribe (S3.5's entries; nothing else):
- S3.5's own line becomes: `[ ] S3.5 (gameplay): PlayerWorld part 2, in two steps: S3.5a works, contests, loans, festivals; S3.5b homestead.`
- `[x] S3.5a (gameplay): each player's own blocks on the works (Q10b), contests, loans, festival thanks, keepsakes and flourishes; what an absent
  player earned waits for them.` (once released)
- `[ ] S3.5b (gameplay, own PLAN): the homestead by player, with the lore shelf, the croft goals and the 'tusk' trophy reading the owner's own
  places (rules: docs/design/server-s3.md "Build plan S3.5" §7). May follow S3.6.` (replaces the lines "goal and lore-shelf checks" and "the 'tusk' trophy")
- the Q10b follow-up (`works.mine` per player): `[x]` with S3.5a; on the live server it shows once S3.6 splits the player document.
- `dropOrphanNeeds`: `[x]` in the game since S3.4b; `[ ] S3.6 also: each character its own ref, which ends one player's login dropping another's role Needs;
  the split of works, season, rivalry and favor between the two documents ("Build plan S3.5" §8).`
- `[ ] S3.7 also: works and season per viewer; ops for a contest's and a loan's buttons ("Build plan S3.5" §8).`
- `[ ] S3.9 also: thanks and answers whispered to one player (queueLine's to) in needs, quests and Sim.whisper.`
- `[ ] S3.11 also: contests and loans on the scale path (ties.tick is not run there).`

## Build plan S3.6: the realm host with many players (engine, 2026-12-21)
**Decision: four parts, one night each.** The documents first, with the door still open to one player: they decide whether a crash can lose or double
anything, and everything after stands on them. Then the seats, then the housekeeping, then the load. Each part is releasable alone; the realm flag stays off.
Stacked on S3.5a (a6e1927): P1-P4 ("Build plan S3.3" §2) and R1-R6 ("Build plan S3.1b" §5) apply.

**§1 The state today** (lines: a6e1927)
*What the S2 host does for its one player*: `server/realm.ts` boots the realm (`start` l.328, `realmState` l.404), lets in one player (`join` l.433, "one player
at a time until S3"), and swaps the character under the Game's only actor (`swapPlayer` l.501). Ops and intents: `runOp` l.588, `runIntent` l.636; walks: `walk` l.714,
`pathWork` l.723; the tick: l.754; saves: `save` l.843 every 60 s, at a leave (l.482) and at the close (l.872), `state` and then the player's document. `server/realmws.ts`: ticket and upgrade l.213,
`hello` l.140, `bye full` l.152, one view per socket (`join` l.105), sent from `onTick` l.89; a second device of the same player takes over (`elsewhere`).
*What is per actor already*: runtimes, `withActor` / `addActor` / `removeActor` / `useKeeper` (game.ts l.633-685) and the phased tick (S3.1); targets, shares and
loot by ref (S3.2); ruins, moon, outposts, explored, places (S3.3); orders, mail, standing, commissions, Needs, wagons, `market.away` (S3.4); works, contests, loans, seasons (S3.5a).
*What still assumes one player on the server path*:
| Where | What |
|---|---|
| realm.ts `join`, `swapPlayer`, `player`, `playerId` | one seat; every character plays as `player`, on `g.s`: the second character inherits the first one's orders, mail, standing, debts |
| realm.ts `RealmDoc.world` l.77, `PlayerDoc` l.93 | the player's half (mailbox, ruins, places, contracts...) is in the realm's document; theirs holds only the character and the explored map |
| realm.ts `save` l.843 | two writes with a crash between them: goods on both sides, or on neither (S3.4b §10) |
| realm.ts `join` | a saved world is used unrepaired: a damaged part throws in a realm phase and stops the tick for everyone |
| realm.ts `points` l.419, `listen` l.522, `takeEvents` l.537, `touches`, toasts, `chatTail` l.572 | the acting player, one event list, one counter, one chat |
| realm.ts `runIntent` 'loot', wire.ts `lootDiff` l.495, `flagsOf` l.177 | any loot can be seen and taken; "targets me" is `player` |
| realm.ts `siteState` l.545, `mirrorState` l.556 | `g.s` as it is: with two players, one would read the other's mail and standing |
| realmws.ts `onTick`, `hello`, `MAX_SOCKETS` 16 l.35 | `realm.player`; 16 sockets for 16 seats leaves none for a second device |
| actor.ts `everyBelow` | true for an empty roster; a realm without players is one from S3.6a on |
| camps.ts `campTick` l.223 | the "held again" line read `g.p` in a realm phase (found by the pins) |
| camps.ts `clearCamp` | pays the acting player only (S3.6b) |
| `parties.invite`, `guilds.invite` | one slot for the realm (S3.10) |

**§2 The parts**
| Part | Done when | Tests | Closes (roadmap) |
|---|---|---|---|
| **S3.6a documents and refs** (§4-§8) | each character is `p:<n>` with a world of their own in their own document; the owner's S2 realm comes up as its character with everything they owned; a crash at any step of a save gives back one moment of the realm and of everyone in it; still one seat | the S2 fixture, a crash at every write step of a session, one viewer's wire pinned, `scripts/realmsoak.ts` | S3.6 follow-up `adjustBond`/`addOffer`; loot visibility; own world and `ensureX` at the join; `everyBelow`; QA: the first player leaving; `mailbox`, `tele`, `away`, orders left under `player`; the split of contracts, works, season, rivalry, favor; `sponsorCargo`; `dropOrphanNeeds`; from S3.7: the market, contracts, wagon, works and season per viewer |
| **S3.6b seats** | 16 players in one realm, the 17th gets `bye full`; one player's error, flood or lost connection touches nobody else | 4 real sockets, one hostile; a drop and return within the grace keeps party and cooldowns; an actor that throws is put out and the tick goes on | the first half of S3.6's own line; chat by kind |
| **S3.6c housekeeping** | nothing of a restart, a deleted character or a hoarder is left in the realm | a restart in the middle of a rift; the `it.fails` of qa_s33b becomes `it`; a deletion leaves no ref | the rift boss's own health; answered omens; the far outpost flag; the deleted character; the cap on resting orders; faucets per head |
| **S3.6d load** | 16 scripted clients (8 apart, 8 together): tick p95 at most 10 ms, or the finding that says why | `scripts/realmload.ts`, a save and restart with 16 in, one hour of soak | the second half of S3.6's own line; the roster loops |
**S3.6b's rules, closed**: `MAX_PLAYERS` 16, `MAX_SOCKETS` 48. Chat: each seat has its own tail (event, trade and world lines to all, system lines to the one they are for); today's
tail shows a joiner the last player's lines. Path work in turn, one piece per seat. Each per-actor phase, op and view in its own `try`: ten errors in a row put that
player out (parked and saved), never the realm. A lost connection keeps the seat 15 s (party, cooldowns, action), with the character still in the world; `leave` stays whole and at once.
An idle player is put out only when somebody waits for a seat (10 min without an intent). A revoked key closes its socket. A gameplay ticket: `clearCamp` pays each player who fought.
**S3.6c's rules, closed**: 40 resting orders per player (the game's own `refused` with words); a deletion is an admin command on a character who is not in: orders and listings
cancelled, crates and mail gone, commissions back on the board, name and number kept as a tombstone (a number is never used twice); faucets: each seat's `tele.p.gold`, sums and per hour, no names.
**Moved, with the reason**: the Contract Board station -> world-builder, before go-live (map work). Other players on the wire, interest, bandwidth, the window on the market -> S3.7. Party and
guild invitations per player -> S3.10. Player reads left in the Stair's own code -> S3.12. The journal -> S3.8. The homestead -> S3.5b: add `homestead` to `openPlayer` and `mirrorFor` then.

**§3 The documents** (`server/realmdocs.ts`; under `realms/<id>/`, each write atomic: temp file, then rename, older versions kept)
| Document | Version 2 | Written |
|---|---|---|
| `state` | `v id seed genVersion plan timers rng world` as in version 1, but `world` holds nothing of a player's own; new: `seq` (the save's number), `next` (the next public number), `carry` (the whole document of everyone in the realm, and of those who left and are not on disk yet) | every save, first |
| `players/<pid>` | `v id n seq character saveVersion world`. `world` is their `PlayerWorld`: `mailbox tele ruins outpost places contracts works season rivalry favor realm2`, only the keys they have; `places` without stones | every save, after `state`, from the same moment |
| `names` | `v next who: { pid: { n, name } }` | when a character is new, or its entry changed; before they sit down |
| `damaged/<pid>` | their document as it was read | at a join that had to leave a part out |
| `v1/state`, `v1/names`, `v1/players/<pid>` | the documents of an S2 realm as they were (review) | once, at the boot that splits it, before the split is saved. Nothing removes them |
- **One write is the save.** Everything is serialised in one turn, and `state` carries the realm *and* everyone who may have traded with it. The players' documents that follow are copies.
  At a boot the greater `seq` of the carried and the own document is the character. A crash before the rename of `state`: the last save, for all. After it: this save, for all, whichever documents followed.
- A leave takes the player out in memory at once, parks their document (`seq` + 1) and saves. If the disk fails they stay parked: carried by every save, and given back to them if they return.
- A realm that `failed` writes nothing more: it goes back to its last save as a whole.
- **Refs**: `p:<n>`, never reused; the player id stays in the server. A document that names another character is refused; so is any newer version (nothing is overwritten).
- **The join repairs** (`openPlayer`): `ruins outpost places contracts rivalry favor` and the character go through save.ts `migrate` in a solo-shaped GameState, so a solo migration covers the server's players too;
  the others through their own `ensure`. A part that cannot be repaired is left out, logged and kept in `damaged/`; a character that cannot be read is not let in, and nothing is written over them.
- **From an S2 realm** (`splitV1`, at the boot): what the realm kept for "the player" goes to the character with the most play time (a tie: the lower id): mailbox, standing, commissions, ruins, places, works,
  season, contests, debts, telemetry. Orders, listings, sponsored crates, bonds, marks, guild and rift records read `p:<n>`. Other characters keep character and map. The result is on disk in one write before anyone plays; before it the
  documents are untouched version 1 and the split runs again to the same result. A realm from before v0.190 kept the explored map in `world.realm2`: it goes to the same character. The realm keeps the days on which an *adventurer* had been at a ruin first; those no longer close the ruin to a player.
- **One way**: an S2 build refuses version 2. Copy the data folder before the first start of this build with the flag on (one line for the launch guide). With the flag off no realm document is read or written.
- The next version: add step 2 to the document's `*_MIGRATIONS`, never edit step 1; `tests/fixtures/realm-v1.json` stays, and S3.8 adds a `realm-v2.json` written by this build.

**The windows left open until S3.8's journal**
1. What happened since the last save (at most 60 s) is lost in a crash, for the realm and everyone alike: nothing is doubled, nobody loses against another. An acknowledged op can be among it.
2. Folders put together by hand (a copy made with the Explorer while the server runs, a `state` with newer `players/`, or a damaged newest version of one document): the greater `seq` wins per character, and the two sides may disagree about goods.
3. A name reserved by a character who never got in stays theirs. No goods.

**§4 S3.6a: the pins** (first commit; computed on a6e1927, equal on the kernel and on the finished part)
- `tests/fixtures/realm-v1.json`: a realm the S2 host wrote: Wick, who played, traded, sponsored and searched; Bryn, ten minutes in.
- `tests/server-s36-pins.test.ts`: every message Wick's client is sent over eight scenes (snapshot, rest, Trading Post, ruin, place, fight, walk, coming back), as hashes. `S36_LOG=<file>` writes them out: diff two.
- simhash full `01db52c185ff4f9231f4851a8f3d45ffde274237`, `--core` `98775d57314816ffea689d683b4eb420e626b75a`. No `SAVE_VERSION` bump: no solo field is new.
- Measured on the finished part: the 26 files of §7 step 2 pass (234 tests), both hashes, the soak (60 s, 5 players, 3 seats, 14 restarts: not a coin moved).

**§5 The kernel** (second commit; 128 lines of code without comments)
`server/realmdocs.ts` (shapes, versions, the three migration tables, `refFor`, `OWN_CONTRACTS`; bodies `todo`), `server/seats.ts` whole (`MAX_PLAYERS` = 1, `Seat`, `RealmFull`, `Seats`: the table, the parked, the lock, `carry`),
`server/viewer.ts` (`asPlayer`), game.ts `restKeeper`, actor.ts `everyBelow` (empty realm: false), four skeleton test files with one worked example each.
Three rules a reviewer should hold on to: **between ticks the keeper acts**, so host code that forgets `as(pid, ...)` reads the keeper and never another player; **the lock covers only the way in** (`enter`
runs joins of one character in order; a leave is synchronous in memory, so there is nothing to lock); **a seat and its actor are made in one turn**, so no tick and no save sees half a player.

**§6 The waves**
The texts are in `docs/design/s36a/<ticket>.patch`: exact edits with context, cut from a finished and tested prototype, checked to apply in this order on the kernel and to give that prototype back byte for byte.
In every ticket: `git apply --check` the patch, then `git apply` it, in the worktree; read the result once against the ticket's "Look at". A hunk that does not apply (a restack moved the lines): make that edit by hand from
its context if the `-` lines still stand as printed; if they do not, stop and report the hunk. Change nothing else, re-pin nothing.
Nobody edits: `server/seats.ts`, `src/game/actor.ts`, `src/game/game.ts`, `src/game/save.ts`, `src/game/state.ts`, `tests/server-s36-pins.test.ts`, `tests/fixtures/*`, `docs/*`, `package.json`.

**Wave 1** (three together; the S2 host still runs, every existing test stays green)
```
Swarm ticket S3.6a-W1.1 · builder
Worktree: C:\dev\wt-s36-host (shared: no commit) · Plan: docs/design/server-s3.md "Build plan S3.6" §3, §6
Files (only these): server/realmdocs.ts, server/storage.ts, tests/server-s36-docs.test.ts
Do: apply docs/design/s36a/W1.1.patch. The bodies of realmdocs.ts; `Storage.listDocs(folder)`; the file's seven todo tests.
Look at: `splitV1` checks the shape of all it reads (raw data); `openPlayer` never changes `d`.
Tests: HM_TEST_WORKERS=1 npx vitest run tests/server-s36-docs.test.ts tests/server-storage.test.ts
Done when: both pass; no `todo` left in realmdocs.ts; `npm run typecheck` clean.
```
```
Swarm ticket S3.6a-W1.2 · builder
Worktree: C:\dev\wt-s36-host (shared: no commit) · Plan: docs/design/server-s3.md "Build plan S3.6" §1, §6
Files (only these): server/viewer.ts
Do: apply docs/design/s36a/W1.2.patch: `sitesFor(g)`, `mirrorFor(g)` and their parts.
Look at: read only: nothing in this file assigns to `g`, `g.s` or `g.actor.mine`.
Tests: HM_TEST_WORKERS=1 npx vitest run tests/server-s36-view.test.ts (the example; the rest is W3.1)
Done when: `npm run typecheck` clean.
```
```
Swarm ticket S3.6a-W1.3 · builder
Worktree: C:\dev\wt-s36-host (shared: no commit) · Plan: docs/design/server-s3.md "Build plan S3.6" §1, §6
Files (only these): src/game/realm/wire.ts, src/game/bonds.ts, src/game/seasons.ts, src/game/camps.ts, tests/s36-game.test.ts
Do: apply docs/design/s36a/W1.3.patch: a view's own flag and loot; no bond with and no offering from the keeper; the camp's line to each player near it; two todo tests.
Tests: HM_TEST_WORKERS=1 npx vitest run tests/s36-game.test.ts tests/server-s36-pins.test.ts tests/bonds.test.ts tests/seasons3.test.ts tests/roadcamps.test.ts
  then both simhash (§7, 3 and 4).
Done when: all pass with the pins and hashes as they are.
```
**Wave 2** (alone; the switch. Until wave 3 the older host tests do not compile: expected)
```
Swarm ticket S3.6a-W2.1 · builder
Worktree: C:\dev\wt-s36-host (shared: no commit) · Plan: docs/design/server-s3.md "Build plan S3.6" §3, §5, §6
Files (only these): server/realm.ts, server/realmws.ts, scripts/realmhost.ts, tests/s36-kit.ts
Do: apply docs/design/s36a/W2.1.patch: the host on seats and version 2 documents, one view per seat, the kit's `oneActs` and `wealth`.
Look at: in `writeAll` everything is serialised before the first `await`, and `state` is written first; `leave` has no `await`;
  every read of `g.p`, `g.path`, `g.actor.mine` in realm.ts is inside `withActor` or `as`.
Tests: HM_TEST_WORKERS=1 npx vitest run tests/server-s36-pins.test.ts · npx vite-node scripts/realmhost.ts --minutes 1 --warm none (last line: `restart: realm identical`)
Done when: both as said; `npx tsc --noEmit` clean; `npx tsc -p tsconfig.server.json` names only tests/qa_s24_ops, tests/qa_s33b, tests/server-realm (or their siblings of wave 3).
```
**Wave 3** (three together)
```
Swarm ticket S3.6a-W3.1 · builder
Worktree: C:\dev\wt-s36-host (shared: no commit) · Plan: docs/design/server-s3.md "Build plan S3.6" §3, §6
Files (only these): tests/server-s36-host.test.ts, tests/server-s36-view.test.ts, scripts/realmsoak.ts (new)
Do: apply docs/design/s36a/W3.1.patch: the split, the crash at every step, seats, a failing disk, two viewers; the soak over real sockets (port 0).
Tests: HM_TEST_WORKERS=1 npx vitest run tests/server-s36-host.test.ts tests/server-s36-view.test.ts · npx vite-node scripts/realmsoak.ts --secs 30
Done when: all pass, no todo left, the soak ends with `soak: ok`.
```
```
Swarm ticket S3.6a-W3.2 · data-clerk
Worktree: C:\dev\wt-s36-host (shared: no commit) · Plan: docs/design/server-s3.md "Build plan S3.6" §6
Files (only these): tests/server-realm.test.ts, tests/server-realmops.test.ts, tests/server-realmws.test.ts, tests/qa_s24_ops.test.ts, tests/qa_q10_server.test.ts, tests/qa_q10b.test.ts
Do: apply docs/design/s36a/W3.2.patch: `oneActs(host)`, the ref `p:1` for `player`, a player's own state read from `actor.mine`.
Tests: HM_TEST_WORKERS=1 npx vitest run <the six files> (in the background: about 3 min)
Done when: all pass.
```
```
Swarm ticket S3.6a-W3.3 · data-clerk
Worktree: C:\dev\wt-s36-host (shared: no commit) · Plan: docs/design/server-s3.md "Build plan S3.6" §6
Files (only these): tests/qa_s31b_server.test.ts, tests/qa_s33b.test.ts, tests/qa_s34.test.ts, tests/qa_s34b.test.ts, tests/qa_s34c.test.ts, tests/qa_s35a.test.ts
Do: apply docs/design/s36a/W3.3.patch: the same for each file's "realm host" block. The `it.fails` of qa_s33b stays (S3.6c).
Tests: HM_TEST_WORKERS=1 npx vitest run <the six files> -t "ealm host"
Done when: all pass.
```

**§7 The QA gate** (one process at a time; ports 0 only)
1. `npm run typecheck` · 2. `HM_TEST_WORKERS=1 npx vitest run tests/server-s36-docs.test.ts tests/server-s36-host.test.ts tests/server-s36-view.test.ts tests/server-s36-pins.test.ts tests/s36-game.test.ts
   tests/server-storage.test.ts tests/server-realm.test.ts tests/server-realmops.test.ts tests/server-realmws.test.ts tests/qa_s24_ops.test.ts tests/qa_q10_server.test.ts tests/qa_q10b.test.ts
   tests/qa_s31b_server.test.ts tests/qa_s33b.test.ts tests/qa_s34.test.ts tests/qa_s34b.test.ts tests/qa_s34c.test.ts tests/qa_s35a.test.ts tests/s34b-keeper.test.ts tests/s35-keeper.test.ts
   tests/s33b-keeper.test.ts tests/roadcamps.test.ts tests/bonds.test.ts tests/seasons3.test.ts tests/domfree.test.ts tests/actor.test.ts` (in the background)
3. `npx vite-node scripts/simhash.ts --expect 01db52c185ff4f9231f4851a8f3d45ffde274237`
4. `npx vite-node scripts/simhash.ts --core --expect 98775d57314816ffea689d683b4eb420e626b75a`
5. `npx vite-node scripts/realmsoak.ts --secs 120 --players 5 --seats 3 --seed 7` · 6. `npm run build` · 7. `npm run server:build` · 8. `git diff <base> -- src` shows six files, none of them save.ts or state.ts.
**QA attacks**: CODEX_HANDOFF's open priority: two devices of one character, one write each through a connection cut in the middle, then a restart; a kill (not a close) of the server process while it saves; the fixture with Bryn
joining before Wick; two characters with the same play time; a `names` document missing, or from an older backup; a document renamed to another player's id; a name differing only in capitals; `maxPlayers: 2` with both at one site.

**§8 Risks and what is left**
- The split runs once on the owner's test server when the flag goes on with this build: the copy of the data folder comes first.
- A quick reconnect is a full leave and join until S3.6b's grace: party, cooldowns and the action under way end (the S2 host kept them).
- `state` grows by one document per player in the realm; S3.6d measures it with 16. `mirrorFor` and `asPlayer` stringify each key per viewer about once a second: S3.6d too.
- With one seat, errors in the tick still count against the whole realm (ten in a row: `failed`, back to the last save): S3.6b, before a second player is let in.

**The review of S3.6a** (after the three waves; judged on single-rule mutations of realm.ts, seats.ts, realmdocs.ts, viewer.ts, realmws.ts, wsock.ts, wire.ts, bonds.ts and seasons.ts, one at a time)
- Fixed: the documents from before version 2 were pruned after five saves (now `v1/`, kept for good); an old device that never answers its `bye` could keep the seat of a character whose next device was cut while coming in
  (nobody else could play until a restart); a client that never closes its own side kept the server from stopping, and so from its last save (older than S3.6a); the explored map of a realm from before v0.190.
- `tests/server-s36-review.test.ts` holds a test for each rule no test killed. `tests/fixtures/realm-v0188.json` and `-v0190.json` were written by those versions' own host.
- One mutation is equivalent: the boot raising `seq` over a character's own document (their join does it too, before anything of theirs is written).
- The soak's tick p95 (13 ms) is chunk making: the soak starts with `warm: 'none'` and restarts every few seconds, so its windows are the first ~100 ticks, one new chunk (12-18 ms) in each of about eight. S3.5a's host with one player
  does the same (13.4-13.8 ms). With the server's own full warm-up: p95 1.2 (S3.5a, one player), 1.5 (this, three); after the first 100 ticks 0.5 on both. The save's serialising is 0.2 ms, a join 1-10 ms outside the tick. S3.6d must measure warm.
- `tests/server-s36-pins.test.ts` hashes raw fractions. At the restack, first run it as it is (it must pass on this PC), then: add `import { coarse } from './tzpin';`, make the hash line
  `const hash = (v: unknown) => createHash('sha1').update(coarse(JSON.parse(text(v)))).digest('hex').slice(0, 16);` and the values of `PINS`: snap `1 b9bc006c39bd69b3`, rest `20 39b1f4050f02cc99` (the same), post `95 90660a24389d05fa`,
  ruin `84 8b55c988c3bf8a9e`, place `84 70b7122c7e9627c8`, fight `183 c0443a132b651c68`, walk `61 07e022d5791e9673`, back `41 086db190e22d1769` (recorded before the restack, on the same frames as the old ones).
  `expect(got).toEqual(PINS)` stays; no `pinZone()` (it passes in UTC, Tokyo and Los Angeles).

**§9 Roadmap lines for the scribe** (nothing else)
- S3.6's own line becomes: `[ ] S3.6 (engine), in four parts ("Build plan S3.6" §2): S3.6a documents and refs; S3.6b seats; S3.6c housekeeping; S3.6d load.`
- `[x] S3.6a (engine): one document per character with their own world and number, one atomic save for the realm and everyone in it, an S2 realm split at the boot; one seat still.` (once released), with `[x]` for: the
  `adjustBond` / `addOffer` follow-up; loot visibility; `ensureX` at the join; `everyBelow`; QA the first player leaving (its S3.12 half stays); the split of contracts; `sponsorCargo`; `dropOrphanNeeds`; the Q10b line on the server; S3.7's "market mirror per viewer" line.
- `[ ] S3.6b (engine): 16 seats, bye full, chat per seat and by kind, path work in turn, errors per player, 15 s of grace, idle players, revoked keys; gameplay: clearCamp pays each player who fought.`
- `[ ] S3.6c (engine): the rift boss's own health, answered omens, the far outpost's flag, 40 resting orders per player, deleting a character, faucets per head in /status.` (replaces those lines)
- `[ ] S3.6d (engine): scripts/realmload.ts with 16 clients, idle monster stepping, staggered sends, roster loops if the profile says so.` (replaces the perf line)
- `[ ] S3.10 also: parties.invite and guilds.invite are one slot for the whole realm.` · `[ ] S3.5b also: homestead in the player document (openPlayer) and in the viewer (mirrorFor).`
- With the review: `[ ] S3.6d also: measure with the full warm-up (scripts/realmsoak.ts starts cold: its p95 is chunk making, not players).`
- `[ ] S3.6b also: a connection that vanishes without a close (a phone out of reach) keeps its seat until the ping times out; the grace starts there.`
- With QA: `[ ] S3.6b also: MAX_SOCKETS 48 keeps the cap of 4 per key; a client that floods (over 1,000 messages refused in 10 s) is closed, not only ignored; a character whose document cannot be read hears a last word
  ("your character cannot be opened, tell the host", no retry) in place of "starting" every few seconds, and the log says it once.`
- `[ ] S3.10 also: names that look alike (I and l, O and 0) and the names of the realm's adventurers are refused to a new character (checkName; nobody already named is renamed).`
- `[ ] S3.8 also: a last window, folders put together by hand ("Build plan S3.6" §3, 2).`
- `[ ] Launch guide: the paragraph "Before the realm is switched on" of docs/SERVER.md, step by step with the owner.`

**DEVLOG note**: S3.6a: each character has a document, a number and a world of their own; one atomic save holds the realm and everyone in it, and an S2 realm is split once, its old documents kept.
QA killed the server 112 times and lost nothing beyond the last save. A damaged document now stops the split or that join instead of being replaced; a backup is one moment even while saves go on; one key holds at most 4 sockets.
Still one seat, the flag still off, the solo game unchanged.

**The paragraph for docs/SERVER.md**
> **Before the realm is switched on** (S3.6a, once per server): stop the server and copy its whole data folder somewhere safe: `npm run server:move -- export <new empty folder>`. That copy holds the admin key: keep it private.
> Then switch the realm on. If the folder holds a realm from an earlier version, its first start turns it into the new format (version 2); this is one-way: an older build refuses it, and goes on only with that copy. The old realm
> documents also stay in `realms/<id>/v1/`; never delete them. The first start is right when the log says `realm realm2: ready`. If it says `failed to boot`, nobody can play in the realm but the saved files are left as they were:
> start once more; if it comes back, put the copy back (`npm run server:move -- import <that folder> --force`: the present folder is moved aside, not deleted) or ask for help with the log. While the server runs, copy the data
> only with `npm run server:backup`, never by hand: a hand copy can hold two moments.

## Build plan S3.6b: seats (engine, 2026-12-21)

Up to sixteen players at once: each hears their own chat, walks in turn, keeps their seat through a short cut, and answers for their own errors. Flag off by default as before; saved shapes and `SAVE_VERSION` unchanged;
the solo game unchanged (both simhash). One release, not two: the switch from 1 seat to 16 is one constant, set in the last wave. **If the night ends early, stop after wave 2**: with `MAX_PLAYERS` still 1 the server is correct
(grace, floods, revoked keys, last words all work for one player).

**§1 What the kernel holds** (committed; nobody edits it but W3.2, one constant)
- `src/game/game.ts`: `onActorError`, `guarded`, the `catch` of `withActor`; `say(..., own)` and `ChatMsg.own`. `server/seats.ts`: the constants, `newSeat`, `strike`, `isOut`, `heardBy`, `BrokenCharacter`, `OutReason`.
- `server/realm.ts`: `graceMs`, `idleMs`, `onOut` (declared), `chatTail(pid)`. `server/app.ts`: `deps.realmLimits` (tests: the ping and the silence).
- Pins: `tests/server-s36b-pins.test.ts` (one player on the host), the solo pin of `tests/s36b-camps.test.ts`; `tests/server-s36-pins.test.ts` as it was. **A pin that moves is a defect: report both values, change neither.**

**§2 The rules**
- **Errors.** An error raised while the game has player P act in the middle of other work (P's phase of the tick, a blow dealt to P, P's share of a kill) is P's: it ends there, the work around it goes on.
  While another player's op, intent, view or join has P act, it ends there too and is in the log with P's id, but **strikes nobody**: no client can put another player out. An error of an op, an
  intent or a frame of P's view is P's too, and the op or intent is answered `bad`. An error of the realm's own phases is the realm's (ten ticks in a row: `failed`, as before).
  Ten in a row of one kind put P out: parked and saved as they are, last word `broken`, no join for 60 s (`BENCH_MS`). In ticks, several in one tick are one, and a tick without one starts the count again; an op or an
  intent that works clears its kind; frames that work clear theirs after 10 s of it (`VIEW_CLEAR_MS`); **a snapshot that works clears nothing** (else a view that breaks once a second would reconnect for ever).
  A view that throws closes its socket with `error`, which the page comes back from; after ten the seat is gone, and the next page hears `broken`. One log line per player per 10 s.
  A player is only ever put out between ticks (`showOut`), never inside one.
- **What is not undone**: an op that throws half way keeps what it did before the throw, as in S2. The error ends the work of that player only; it is not a transaction.
- **Chat.** `event`, `trade` and `world` lines are everyone's, whoever set them off; the rest is the acting player's; a line marked `own` is only ever theirs ("You slew...", the seller's receipt, "You claimed..."). Said by the realm: everyone's,
  except a whisper to nobody in particular, which nobody hears. A whisper set off by a player is addressed to them, even when it is said later. A seat keeps its last 40 lines; a newcomer reads the last 40 that everyone heard.
- **Walks.** One piece per player in turn; the budget per tick is the same; whoever was served goes to the end of the queue, and the next tick goes on from there.
- **Connections.** Closed by the page with code 1000: a goodbye, the seat is free at once. Any other end (tab closed, network cut, no pong) keeps the seat `GRACE_MS` (15 s): the character stays in the world, ticks and is saved, and coming
  back is the same character object. A phone that vanishes is noticed when the ping times out (45 to 60 s), and the grace starts there: at most 75 s. A newer device takes over at once, whatever the old one does later.
- **A full realm.** The 17th hears `full`, unless somebody has sent no op or intent for 10 min: the longest idle gives the seat up (`idle`). Pings do not count as being there. Nobody is put out while nobody waits.
- **Last words** (final: the page does not come back by itself): `broken`, `idle`, `flood`, `revoked`, with `full`, `update`, `elsewhere`... as before. `starting` and `error` are not final.
- **Floods.** More than 1,000 messages refused within 10 s on one socket: `flood`, the socket is closed and the seat free at once. (Such a client can come back; its buckets are still empty, so it is closed again at the next 1,000.)
- **Keys.** Once a second of realm time: a revoked player is out, connected or in the grace; a device whose key was replaced (`rekey`) hears `revoked`, and the seat waits for nobody.
- **A character that cannot be opened** (unreadable, newer, another's id, `addActor` throws): `broken`, no retry, one line of the realm's per character and reason; the storage says a damaged document once
  (two lines) until it is whole again: three lines, however often they ask. A disk error (it has a `code`) stays `starting`.
- **Camps** (gameplay). A cleared camp's winners are, as today, those with at least 15 % of all the damage, best first, and the coin and goods are drawn for each in that order. What changes: *every* winner who is a player in the game is paid
  as the acting player is today (a whole cache of their own at the banner that only they can take, a 60 % chance of gear rolled with their own magic find, `stats.camps` + 1, the camp act, toast and line). A winner who has left the game
  is "a stranger" in the line and is paid nothing. The trophy goes to the top fighter only; if they have left, there is none. Solo: the same draws in the same order, the same words: the pin.
  Sixteen players at one camp make at most six caches (15 % each): no more coin than six adventurers would get.

**§3 The swarm.** Every patch was applied in this order on the kernel, typechecked, then taken back. Together they passed the older realm tests, and a throwaway run of real sockets (thrower, flooder, vanished phone, rekey, idle).
Apply with `git apply <patch>`; it must apply cleanly. **If a rule of a test title does not hold, stop and report both values**: never bend the test, never change the patch.

```
Swarm ticket S3.6b-W1.1 · builder
Worktree: C:\dev\wt-s36b-seats (shared: no commit) · Plan: docs/design/server-s3.md "Build plan S3.6b" §2
Files (only these): server/realm.ts
Do: apply docs/design/s36b/W1.1.patch (seats that hear, wait, strike and leave; walks in turn; `drop`, `makeRoom`, `putOut`, `view`). Nothing else.
Tests: npx tsc -p tsconfig.server.json · HM_TEST_WORKERS=1 npx vitest run tests/server-s36b-pins.test.ts tests/server-s36-pins.test.ts tests/server-s36-host.test.ts tests/server-s36-view.test.ts
Done when: all pass with no pin changed.
```
```
Swarm ticket S3.6b-W1.2 · builder
Worktree: C:\dev\wt-s36b-seats (shared: no commit) · Plan: §2 "Camps" and "Chat"
Files (only these): src/game/camps.ts, src/game/elites.ts, src/game/mail.ts, src/game/questboard.ts, src/game/sim.ts, tests/s36b-camps.test.ts
Do: apply docs/design/s36b/W1.2.patch, then write the five `it.todo` of tests/s36b-camps.test.ts under their exact titles. Two players and a keeper: `withKeeper()` of tests/s33b-kit.ts; `clear(g, zone, share)` is in the file: give it the
  refs of `a` and `b`. A drop's owner is `loot.owner`. "Has left": `g.removeActor(b.id)` after the shares are set and before the last blow (write that case without `clear`, member by member).
Look at: src/game/camps.ts `clearCamp`, `dropTrophy`; src/game/game.ts `lootOwner`; tests/monsters4.test.ts (a leader made elite)
Tests: npx tsc --noEmit · HM_TEST_WORKERS=1 npx vitest run tests/s36b-camps.test.ts tests/monsters4.test.ts tests/roadcamps.test.ts tests/domfree.test.ts · npx vite-node scripts/simhash.ts --expect 01db52c185ff4f9231f4851a8f3d45ffde274237 · npx vite-node scripts/simhash.ts --core --expect 98775d57314816ffea689d683b4eb420e626b75a
Done when: no todo left, the solo pin and both hashes unchanged.
```
```
Swarm ticket S3.6b-W1.3 · builder
Worktree: C:\dev\wt-s36b-seats (shared: no commit) · Plan: §2 "Last words", "Connections"
Files (only these): src/net/realmclient.ts, src/net/bye.ts (new), src/main.ts, tests/s36b-client.test.ts
Do: apply docs/design/s36b/W1.3.patch, then write the four `it.todo` of tests/s36b-client.test.ts under their exact titles with the file's `client()`. For "after a snapshot" call `ws.onmessage` with a snap taken from a real encoder, or replace
  `c.view.apply` by a no-op first; a reconnection is an entry in `later`.
Tests: npx tsc --noEmit · HM_TEST_WORKERS=1 npx vitest run tests/s36b-client.test.ts
Done when: no todo left. The words of bye.ts are the plan's: do not reword them.
```
```
Swarm ticket S3.6b-W1.4 · data-clerk
Worktree: C:\dev\wt-s36b-seats (shared: no commit) · Plan: §3
Files (only these): tests/qa_q10_server.test.ts, tests/qa_q10b.test.ts, tests/qa_q11a.test.ts, tests/qa_q11b.test.ts, tests/server-realmws.test.ts, tests/server-realmops.test.ts, tests/server-s36-review.test.ts, scripts/realmkill.ts
Do: apply docs/design/s36b/W1.4.patch: these tests were written for one seat and no grace, and now say so (`maxPlayers: 1, graceMs: 0`); q11a and q11b get `oneActs` (without it they fail since S3.6a: see §5); q10b's flood is 900 messages, under the closing limit.
Tests: npx tsc -p tsconfig.server.json · HM_TEST_WORKERS=1 npx vitest run tests/qa_q11a.test.ts tests/qa_q11b.test.ts -t "realm server" · HM_TEST_WORKERS=1 npx vitest run tests/server-s36-review.test.ts tests/server-realmops.test.ts tests/qa_q10_server.test.ts
Done when: all pass.
```
```
Swarm ticket S3.6b-W1.5 · builder
Worktree: C:\dev\wt-s36b-seats (shared: no commit) · Plan: §2 "Errors"
Files (only these): tests/s36b-guard.test.ts
Do: write the six `it.todo` under their exact titles, on the kernel as it is. `g.guarded = true` before `g.update`, false after, as the host does. A blow: replace `g.hurtPlayer` by one that throws when `g.actor` is the victim, with a monster beside them
  (tests/s33b-kit.ts, `bossNear`, shows how to stage one). The keeper's phase: `g.useKeeper` is done by `withKeeper()`; make `g.sim.update` throw.
Tests: npx tsc --noEmit · HM_TEST_WORKERS=1 npx vitest run tests/s36b-guard.test.ts tests/actor.test.ts
Done when: no todo left.
```
**Wave 2** (after wave 1 is judged)
```
Swarm ticket S3.6b-W2.1 · builder
Worktree: C:\dev\wt-s36b-seats (shared: no commit) · Plan: §2 "Connections", "Floods", "Keys", "Last words"
Files (only these): server/realmws.ts, server/auth.ts, tests/qa_s36a.test.ts
Do: apply docs/design/s36b/W2.1.patch (how a socket ends decides between `leave` and `drop`; floods; keys asked again each second; `auth.holds`; the abuse test now expects the flooder closed at the 1,001st). Nothing else.
Tests: npx tsc -p tsconfig.server.json · HM_TEST_WORKERS=1 npx vitest run tests/server-realmws.test.ts tests/server-realmops.test.ts tests/server-s36-review.test.ts tests/qa_q10b.test.ts tests/server-auth.test.ts tests/server-s36b-ws.test.ts · HM_TEST_WORKERS=1 npx vitest run tests/qa_s36a.test.ts (in the background: about 3 min)
Done when: all pass.
```
```
Swarm ticket S3.6b-W2.2 · builder
Worktree: C:\dev\wt-s36b-seats (shared: no commit) · Plan: §2
Files (only these): tests/server-s36b-seats.test.ts
Do: write the 16 `it.todo` under their exact titles with the file's `two()` (its clock: `w.clock.t += 15_000`, then `w.host.tick()`). An error in a tick: `Object.defineProperty(seat.actor.rt, 'path', { get: () => { throw new Error('bad path'); }, configurable: true })`, `seat` from
  `(host as any).seats.in.get(pid)`; a good tick: put a plain array there again. An op that throws: replace `run` of one entry of `OPS` (src/game/ops.ts) and put it back in `finally`. An unreadable character: write the document with `openStorage` before `open`.
  Goods: `wealth` of tests/s36-kit.ts; an owner's saved files: as tests/server-s36-host.test.ts reads them.
Tests: npx tsc -p tsconfig.server.json · HM_TEST_WORKERS=1 npx vitest run tests/server-s36b-seats.test.ts
Done when: no todo left.
```
**Wave 3** (after wave 2 is judged)
```
Swarm ticket S3.6b-W3.1 · builder
Worktree: C:\dev\wt-s36b-seats (shared: no commit) · Plan: §2
Files (only these): tests/server-s36b-ws.test.ts
Do: write the 15 `it.todo` under their exact titles with the file's helpers (`serve`, `party`, `page`, `phone`, `admin`; delete the `void phone;` line). The realm's clock and the sockets are real time here: wait with `until` and `w.run`, never a bare sleep where something must *have* happened.
  Revoke and rekey: POST /api/admin/players/<id>/revoke and /rekey with body {}; the new key is after `#k=` in the link. Give each file-damaging or restart case its own server and home; close every page at the end of its test.
Tests: npx tsc -p tsconfig.server.json · HM_TEST_WORKERS=1 npx vitest run tests/server-s36b-ws.test.ts (in the background), three times in a row
Done when: no todo left, three runs without a failure.
```
```
Swarm ticket S3.6b-W3.2 · data-clerk
Worktree: C:\dev\wt-s36b-seats (shared: no commit) · Plan: §2
Files (only these): server/seats.ts, scripts/realmsoak.ts
Do: apply docs/design/s36b/W3.2.patch (`MAX_PLAYERS` 16; the soak takes `--grace` and up to 26 players).
Tests: npx tsc -p tsconfig.server.json · npx tsc --noEmit · npx vite-node scripts/realmsoak.ts --secs 40 --players 17 --seats 16 · HM_TEST_WORKERS=1 npx vitest run tests/server-realm.test.ts tests/server-s36-host.test.ts
Done when: `soak: ok` and all pass.
```
Nobody touches: src/game/save.ts, src/game/state.ts, src/game/game.ts, server/realmdocs.ts, server/wsock.ts, the pins. The specialist reviews the whole diff once, after wave 3.

**§4 The QA gate** (one process at a time; port 0 only)
1. `npm run typecheck` · 2. (new) `HM_TEST_WORKERS=1 npx vitest run tests/server-s36b-pins.test.ts tests/server-s36b-seats.test.ts tests/server-s36b-ws.test.ts tests/s36b-guard.test.ts tests/s36b-camps.test.ts tests/s36b-client.test.ts`
3. (older) `HM_TEST_WORKERS=1 npx vitest run tests/server-s36-pins.test.ts tests/server-s36-host.test.ts tests/server-s36-docs.test.ts tests/server-s36-view.test.ts tests/server-s36-review.test.ts tests/s36-game.test.ts tests/server-realm.test.ts
   tests/server-realmops.test.ts tests/server-realmws.test.ts tests/server-auth.test.ts tests/qa_s36a.test.ts tests/qa_s31b_server.test.ts tests/qa_q10_server.test.ts tests/qa_q10b.test.ts tests/qa_q11a.test.ts tests/qa_q11b.test.ts
   tests/monsters4.test.ts tests/roadcamps.test.ts tests/bonds.test.ts tests/actor.test.ts tests/domfree.test.ts tests/s33b-keeper.test.ts tests/s34b-keeper.test.ts tests/s35-keeper.test.ts` (in the background)
4. both simhash commands of W1.2 · 5. `npx vite-node scripts/realmsoak.ts --secs 180 --players 17 --seats 16 --seed 7`, then `--players 5 --seats 2 --grace 0 --seed 8` · 6. `npx vite-node scripts/realmkill.ts` · 7. `npm run build`, `npm run server:build`

| Attack, over real sockets | With | Must hold |
|---|---|---|
| A thrower: one player's phase, op or view throws every time | 2, 4, 16 | out within 12 ticks (tick), 10 ops, 10 frames; the others: a frame every second tick, no bye; `state` running; the thrower's `wealth` unchanged; at most 2 log lines in 10 s |
| A thrower whose error is raised by *another's* deed (a kill they share in) | 2 | the killer is paid and keeps playing; the strike is the thrower's |
| A flooder: 10,000 intents, then again after coming back | 4 | closed at 1,001 refused, each time; the others' ops answered in under 1 s; no tick over budget because of it (`status().paths`, `tickStatus()`) |
| A long walk each, all at once | 16 | nobody waits more than 16 pieces for their first step; path work per tick within `PATH_BUDGET_MS` plus one piece |
| A vanished phone (no pong, no close), server defaults | 2 | in the world 45 to 75 s, then saved and free; never two of them; back from a second phone at any moment of it: at once, the same character |
| Cut in the middle of a trade, back within 15 s and after 15 s | 2, 4 | `wealth` of the folder after a close equals before; one order, not two |
| The 17th, with nobody idle, then with one idle 10 min (`idleMs` short) | 17 | `full`; then the idle one out, saved whole; never 17 players in `status()` |
| Two 17ths at the same moment for one idle seat | 18 | one is in, one hears `full` |
| Two devices of one player swapping 20 times in 10 s | 2 | one seat, never a grace, never a `leave` between |
| Revoke in play, revoke in the grace, rekey in play | 4 | out within 1 s; the character whole; the others untouched |
| Restart with everyone in | 16 | all `closing`; after it every `wealth`, number and name the same |
| Chat: 16 players each sell, get gear, whisper | 16 | nobody reads another's system, loot, whisper or receipt line, live or in the first snapshot |

**§5 Risks, limits, open questions**
- **The riskiest rule** is "an error ends with its player": it swallows an exception in the middle of the simulation. If the blame is wrong, a realm bug hides behind a player, or a player is put out for it. Held by: the keeper's errors
  never swallowed (guard test), the log line that names the player, and the pins (nothing is caught when nothing throws). In the solo game `onActorError` is null and no error is ever caught.
- **On the release tree as it is** (a88c51b), `tests/qa_q11a.test.ts` and `tests/qa_q11b.test.ts` each fail one test in their "through a realm server" block: written for the S2 host, they read `host.game.p` and lack `oneActs`. W1.4 has the fix (a test fault, not the host's).
- `closing` is final for the page: after a server restart or update nobody comes back by themselves. Recommendation: not here; a line for S3.8 (retry with a longer wait).
- A player in the grace can be hit and die, as one standing still. Recommendation: keep it (15 s; the alternative is an escape by pulling the plug).
- A whisper that needs an answer from a player who has left is dropped. The party's and guild's lines said by the realm still go to everyone (S3.10).
- `raids.ts` still pays only the acting player and names the others "a stranger": the same rule as the camps', its own small ticket.
- The bench is in memory: a restart lets a broken character try again at once. Wanted: a new build may have fixed it.

**§6 Roadmap lines for the scribe** (nothing else)
- `[x] S3.6b (engine): ...` with its two "also" lines, once released. · `[ ] S3.6b also (gameplay): a raid driven off pays each player who defended (raids.ts, the rule of the camps in "Build plan S3.6b" §2).`
- `[ ] S3.8 also: pages come back by themselves after a server restart ("closing" is final today).` · `[ ] S3.10 also: party and guild lines said by the realm reach only their members.`

**DEVLOG note**: S3.6b: sixteen seats. Each player hears their own chat, long walks are planned in turn, a cut connection keeps the seat 15 s, an idle player gives theirs up only to somebody waiting.
An error now ends with the player it belongs to: ten in a row put them out, saved, and the realm plays on. Floods, revoked keys and characters that cannot be opened get a clear last word.
A cleared camp pays every player who did their share. The flag is still off; the solo game unchanged.

**The review of S3.6b** (after the three waves)
- **Two titles that did not hold.** The view: the title was wrong (the tenth socket hears `error`, the next page `broken`; a real page goes from one to the other by itself). It hid a real fault: a view that breaks only in its once-a-second
  part never made ten in a row, since the frames between cleared the count, and the page would have come back for ever. The damaged document: the server was wrong; `storage.ts` now says it once.
- **Fixed, found by reading**: (1) A's op that throws while acting as B struck B: a hostile client that finds such an op could put B out. (2) A second socket of a player that never says hello counted as "another device": the first one's
  goodbye, cut or flood left a seat with nobody in it (from S3.6a). (3) `sponsorUnsold` used a value that a swallowed error leaves `undefined`: it would have been the realm's error at every tick. It was the only such use of `withActor`'s value
  (`favors.ts` treats it as no).
- **Interpretations, all kept**: "as if they were there" is a whole cache, not the same dice; the next join is a re-`addActor`; "one piece a tick" with a clock that goes one step a look; "character whole" but for the time played; sockets
  that never say hello fill the 48. The whisper test proves the addressing only: the realm runs no sim yet (R2).
- **Left as it is**: when the realm's own data make *every* player's phase throw, each is put out and may come back after 60 s, and the realm keeps running (with one player it cannot be told from theirs). The sign is several
  "is put out" lines at one second. `[ ] S3.6c also: count the players put out in /status.`
- **Mutations**: 62 single-rule ones on realm.ts, realmws.ts, seats.ts, auth.ts, storage.ts, camps.ts, realmclient.ts, `withActor`, `say` and the `own` lines. Seven gaps closed with tests: coming back counts as being there; the flood's ten seconds;
  a flood while the character loads; a first snapshot that throws; the log speaks again of a document damaged anew; "You slew" and the receipt read by their player only. Three are equivalent: the `touches` of an op that throws
  (realmws.ts touches the view after every op); `s.last` in `onMessage` (wsock.ts reads nothing after its close); `elsewhere` in `end` (a newer device has already marked the older `gone`).

**After the QA of S3.6b** (three minors, fixed)
- **Room is made only for someone who can come in**: `RealmHost.join` makes it (not the socket), after `canEnter` has found a good name or a character that opens. Nobody idle long enough: `full` at once, nothing read.
- **Floating words are private by default**: `Game.float` marks them as the acting player's (`Floater.of`) and the encoder sends them to nobody else. `floatSeen` is for what happens to a body in sight (damage, healing, evaded, what a monster is
  about to do), never for a gain. New code that names coin, goods, gear or xp uses `float`. Toasts and sounds already went to the acting player alone; effects (`addFx`) carry a kind and a size, never a gain.
- **A message nested deeper than 16 (`MAX_DEPTH`) is `bad`** before it is parsed, without a line in the log; a `pong` gives back a number or 0, never the client's own text.

## Build plan S3.5b: a croft each (gameplay, 2026-12-22)
The kernel (§1 to §4) is built on `feat/s35b` and closed by one switch; the waves of §6 are for the swarm. Outline: "Build plan S3.5" §7.

**§1 Where a croft stands: one plot, everyone's own croft on it**
- **Chosen**: one fenced plot (9 x 7, the solo croft's) in the capital's safe yard, outside its south wall, 9 tiles east and 36 south of the hub's middle (`src/game/realm/croftsite.ts`). Each player sees and works *their own* croft there.
- **Why it is the simplest that is safe**: no op names a croft. Every read and write goes through `mine(g)`, the acting player's own world, so there is no id a wrong or hostile client could change to reach another's. The four structure slots
  and the fence always block their tiles, built or not (the solo rule), so the ground is the same for all sixteen: walking, prediction and the adventurers' paths need nothing.
- **Refused**: *sixteen plots* (a public address per croft means a check in every op; sixteen times the ground, solids and light; plots of the absent; and what of the 17th character?). *An instance* (a second world per player: S3.12's work, for the
  Stair; the croft would lose the town, its passers-by and its visitors).
- **The cost**: two players in the yard at once see each other among different buildings. Accepted: the ground agrees. To see another's croft one looks at it on purpose (§3).
- **The map** (`stampCroft`, last step of a chunk, no stream): trees on the plot go; a gathering node on it moves to the nearest open ground *under its own id*; nothing else of the chunk moves, and only chunk (8, 16) changes. No `genVersion` bump
  (a realm document of another one is refused): a player saved on a tile that is now fence is put back on open ground by the join, as after any map change (W2.3 proves it).
- **The switch**: `REALM_OPEN.croft` (`src/data/realmclosed.ts`), `false` until W3. Closed: no plot, no station, chunk bytes as before, every croft op `range`, no new key on the wire. Read when a chunk or a world is made. Tests flip it before they
  make a realm, and put it back.

**§2 What moved, and where** (kernel, built)
| What | Where |
|---|---|
| `homestead`, whole | `PlayerWorldKey`; solo: `g.s.homestead` as ever |
| Functions of a GameState | take the owner's world too, `w: PlayerWorld = s`: `trophyEarned`, `pieceEarned`, `mountedTrophies`, `applyHomestead`, `loreTuning`, `cropTuning`, `warrenTuning`. Only a world: `homeLevel`, `wallSlots`, `shelfSlots`, `shelfOf`, `setComplete`, `completeSets` |
| Dice, chat pace, visitors on their way, whose croft each is off to | one a Game (`HomeRealm`) |
| Next look at the stall and at the decorations, tonight's guest, reports for the return | one a player (`homeRuntime(g)`: the acting player's), by `Actor` |
| `homesteadSimTick`, `homesteadCoarse` | once per owner in the game, who acts (`eachCroft`) |
| A visit, a guest's stop at the stall, a grower's round | one host, picked as they set out: who they are fondest of (`pickHost`; a tie: who joined first). Host gone: the walk ends |
| `croftOwner(g)` (quests, `needs.croft`) | the acting player once they have a croft (solo: always) |

- **One ruling of Q11c changed**: a player *without* a croft who acts can no longer sell from another's stall (`stallSale` answers 0); the crofts' tick still credits the owner. The title in `tests/croftacts.test.ts` says so.
- On the realm's map (`g.chunked`) the sim runs the crofts as its last part (`'crofts'`): the stall and the admirers. Nobody walks out to visit yet, so no guest, gift or visit is counted there. A stall is heard of `STALL_REACH_REALM` = 48 tiles from
  the gate, not 14 (measured, 320 adventurers over 10 min: nobody within 24, 2 to 5 within 32, 5 to 18 within 48).
- **The time without them**: the document says when it was written (`HomesteadSave.left`, realm time, put on the copy by `RealmHost.playerDoc`; never on the live croft, the wire or a solo save). `crofterJoins` (from `Game.addActor`) counts from there
  once, a day at most, as a solo catch-up does; gold comes out of the adventurers' purses. A clock behind `left` counts nothing. Rack, hive, coop and beds run on the wall clock.

**§3 Ops, wire, page** (kernel, built)
- The `home*` ops, `swapWall`, `setOnShelf`, `takeFromShelf`: as they were, on the acting player's croft. `near` is now `atOwnCroft`: at the plot and not looking at another's (else `range`).
- **New op** `homeLook [name?]` (at the plot): look at the croft of a player *in the game*, by name; no name: one's own again. A step away, or their leaving, ends it.
- **Wire** (`mirrorFor`): `gs.homestead`: one's own, whole, absent until the claim. `gs.crofts`: only when the realm has the plot; `null` away from it, else `CroftVisits { owners: string[]; face: CroftFace | null }`.
- **`CroftFace { owner, home: HomesteadSave }`**: levels, upgrades, beds, decorations, stall (goods, price), shelf, what hangs (`wall`), whether a hive and a coop stand. Never the storehouse, the rack, what is ready, the goods in hive or coop, who came, or what was sold.
- **Page**: `mirror()` puts both in place and emits `homestead` when either changed. `mine(g)` is `g.s` there, so every panel already reads one's own croft. For the waves, from `src/game/croftvisit.ts`: `shownCroft(g): { owner: string | null; home: HomesteadSave | undefined }` (what stands on the plot to be seen; `owner` null: one's own), `croftOwners(g): readonly string[]`.

**§4 Save and migration**
- No version bump: `PLAYER_DOC_VERSION` 2, `REALM_DOC_VERSION` 2, `SAVE_VERSION` as it is. A document without `homestead` is a player who has claimed nothing. `throughSave` repairs the key with the solo `ensureHomestead`; one that is no object is left out and named in `lost`
  (the host keeps the document aside). The realm's own document never holds the key.
- Going back to v0.211.0 after W3 would drop crofts at the next save of each player (that build does not know the key). So: no way back past W3 without the backup taken before it.

**§5 What stays closed at first** (after W3, on the realm)
Visits on foot, overnight guests, gifts and growers' rounds (no lane on the realm's map, `croftLane` is empty); barter at the stall; the croft camp; buying from another player's stall; the crofts of players who are not in the game; and
`q_laid_table` unless W3.1's check passes.

**§6 The waves** (file-disjoint inside a wave; one vitest at a time, `HM_TEST_WORKERS=2`; nobody flips the switch in `src/` before W3)

```
Swarm ticket S3.5b-W1.1 · builder · the croft drawn is the one shown
Plan: "Build plan S3.5b" §3
Files: src/render/homestead.ts (croftDrawables only), tests/s35b-draw.test.ts (new)
Do: in croftDrawables replace `const h = g.s.homestead;` by `const shown = shownCroft(g); const h = shown.home;` (import from '../game/croftvisit').
  `mounts`: `shown.owner ? (h.wall ?? []) : mountedTrophies(g.s).map((t) => t.id)`. `guest`: only when `!shown.owner`. The rest of the
  function already reads `h` (decorSpots(h), readyCount(h), h.garden): leave it. No name tag on the ground: whose croft it is stands in the window's title (W1.2).
Tests (tellCroftVisits stages a face on a solo Game): "own croft: the same number of drawables as before"; "a face of a bare croft over one's own built one: pegs, no
  structure"; "back to null: one's own again"; "a face draws no guest".
Run: npm run typecheck; HM_TEST_WORKERS=2 npx vitest run tests/s35b-draw.test.ts tests/homestead.test.ts tests/homestead5.test.ts
Done when: green, and `g.s.homestead` is gone from the file.
```
```
Swarm ticket S3.5b-W1.2 · builder · the croft's window: whose croft, and a visitor's view
Plan: §3
Files: src/ui/homestead.ts, src/ui/style.css (new rules `.croft-who`, `.croft-visit` only, beside the croft panel's), tests/s35b-panel.test.ts (new)
Do: (a) at the head of homesteadHtml, when croftOwners(g).length or shownCroft(g).owner: a row `<div class="croft-who">` with one button per croft: "Your croft" (data-croft="")
  and each owner's name (escaped, data-croft="<name>"), the one shown marked `on`. bindHomestead: a click calls act(g, 'homeLook', name) or act(g, 'homeLook') for one's own.
  (b) when shownCroft(g).owner: under the row only a new `visitHtml(g, face)`: each structure's name and level (or "Not built"), the upgrades, the beds (crop name, or "Empty"), the stall
  (goods, count, price each), how many pieces hang and how many curios are on the shelf. No button but the row's. (c) homesteadTitle while visiting: `${owner}'s croft`.
  English copy exactly as given here. Solo and with nobody else there: the HTML is byte for byte today's.
Tests: "solo: the window's HTML is unchanged" (sha1 taken before the edit); "two owners: three buttons, the shown one on"; "visiting: no data-act or input besides the row";
  "a name with < is escaped"; "a click sends homeLook with the name, 'Your croft' without".
Run: npm run typecheck; HM_TEST_WORKERS=2 npx vitest run tests/s35b-panel.test.ts tests/s24-homestead-ops.test.ts tests/homestead.test.ts
Done when: green; phone width: the row wraps (a shot at 390 px, by shot-checker, with a staged face).
```
```
Swarm ticket S3.5b-W2.1 · builder · the page against a real host
Needs: W1. Plan: §3
Files: tests/server-s35b-page.test.ts (new; pattern: tests/server-s36-view.test.ts and the page kit it uses)
Do: tests only, REALM_OPEN.croft set true before the host opens and false in afterEach. A source fault: report it, do not edit src.
Tests: "a claim by op reaches the page's g.s.homestead, and the page emits 'homestead' once"; "homeLook: shownCroft gives the other's face; one's own g.s.homestead untouched";
  "the other builds while looked at: the face follows"; "a step away: shownCroft is one's own"; "the page's walkable() equals the host's on the plot and 2 tiles round it".
Run: HM_TEST_WORKERS=2 npx vitest run tests/server-s35b-page.test.ts tests/server-s35b-homes.test.ts
```
```
Swarm ticket S3.5b-W2.2 · builder · the stall on a peopled realm
Plan: §2
Files: tests/server-s35b-stall.test.ts (new; pattern: tests/server-r2live.test.ts, `open(dir, { folk: 40 })`)
Do: tests only, the switch as in W2.1. Beliefs and purses may be set on the adventurers; their places too (within 48 tiles of the gate).
Tests: "a stocked stall sells to an adventurer in reach, none beyond it"; "two owners: each is paid for their own goods, coin drift 0 over 20 min"; "leave 6 h of realm time, come back:
  sold once, told once, the purses paid it"; "a restart between leave and join: the same"; "o.errors stays []; status().folk.errors stays 0". Each test its own limit (60 s).
```
```
Swarm ticket S3.5b-W2.3 · builder · a document of v0.211.0, and one saved on the fence
Plan: §1, §4
Files: tests/server-s35b-old.test.ts (new)
Do: tests only. Build the v0.211.0 documents with tests/s36-kit.ts (layOut(v1), open, join both, close, switch closed): that is v0.211.0's shape. Then reopen with the switch true.
Tests: "every key of both player documents and of the realm's is as it was, but for seq, times and play time"; "`wealth` equal"; "a player saved on a tile now fence or slot is on walkable
  ground after the join"; "closed again after a claim (a build without the switch): the croft stays in the document whole, ops answer range". A failing title: report it.
```
```
Swarm ticket S3.5b-W3.1 · builder · open it (last; alone; after the QA of W1 and W2)
Files: src/data/realmclosed.ts, src/game/goals.ts (REALM_CLOSED_GOALS, REALM_HINTS and their comment), src/data/quests.ts (REALM_CLOSED_QUESTS), tests/server-s35b-homes.test.ts,
  tests/l2-folk.test.ts, tests/realm2chunk.test.ts, tests/s35b-open.test.ts (new)
Do: REALM_OPEN.croft = true. Out of REALM_CLOSED_GOALS: claim, raise, kitchen, skep, coop. REALM_HINTS.claim: 'Thistledown Croft, an overgrown plot outside the south wall, has no owner yet. Walk out to
  it and buy the claim (<CLAIM_COST> gold).' CLOSED_TALK: `\bcroft` stays (no adventurer walks there yet). REALM_CLOSED_QUESTS: q_laid_table leaves only if the test below plays it to its end by ops; else it stays, say why.
  The "closed, as shipped" test sets the switch false itself. realm2chunk goldens: none may move (chunk 8,16 is not in the list); one that does: STOP.
Tests: "each of the five goals is met by ops alone on a host"; "q_laid_table by ops on a host, start to claim"; "a new player's goal line goes on past the claim if they skip it".
Run: npm run typecheck; the files above; both simhash commands (unchanged); npm run build; npm run server:build
```

Review of W1 and W2 (2026-12-22): ACCEPT. A visitor's window lists what is built (unbuilt upgrades left out), "Empty" for a bare stall, counts for the wall and the shelf, and names
the hive and the coop (added at the review). 42 rules changed one at a time, all caught, after tests were added for: the face's exact contents, every croft op while looking, looking at oneself,
a looker at one's stall and one's guest being nobody else's, the day's cap, the gate's width. W3.1 as built (`feat/s35b-open`) differs from its ticket twice: `\bcroft` leaves CLOSED_TALK (the filter
also stops the queued lines of real sales at a gate stall, and trade talk of croft eggs); a claim not bought stays the goal shown, as in solo, and holds back no other goal.

**§7 QA attacks** (after W2; on a host with 2 and 16 players)
| Attack | Must hold |
|---|---|
| Every croft op with another's names, indices and goods, visiting or not | the other croft byte for byte the same |
| 16 claims in one tick; 16 stalls for 30 min | drift 0; each paid for their own goods; no tick over budget |
| Look at A while A builds, sells out, leaves, comes back | the face follows or ends; nothing private in any frame (search the raw frames for the storehouse's goods) |
| Leave and join 50 times in a minute with a full stall | no more sold than one absence of the same length |
| Clock set back, realm document older than the player's | nothing counted, nothing lost |

**§8 Risks**
- Realm time stands still while the server is off: an absence spent with the server down counts nothing at the stall. Kept: the same rule as every other realm timer.
- The join runs up to 96 stall looks at once for a day away; each is a draw and a price check (cheap).
- `croftVisitsFor` builds a face at each mirror of a visitor only.

**§9 Roadmap lines for the scribe**
- `[ ] S3.5b waves W1 to W3 ("Build plan S3.5b" §6).` · `[ ] Crofts on the realm, later: a lane from the south gate, so adventurers visit, stay the night and barter at the stall; buying at another player's stall; the crofts of absent players.`

## Build plan S3.6c: housekeeping (engine, 2026-12-22)
Built as "Build plan S3.6" §2 closed it. Here: what was decided on the way, and where that plan did not fit the code.

**§1 What a restart keeps**
- **An open rift.** The plan (and the roadmap line behind it) had the guardian coming back with a grown bar and no health of its own. In today's code it did not come back: a reload closed the rift
  (`Sim.updateRift`, "lost after reload"). Decided: in a shared realm (`g.keeper`) `Sim.riftBack` makes the guardian again from the saved level, and `restoreRiftBoss` (shares.ts) sets its `baseHp`, the number of players it had
  grown for (counted back from the saved bar, 1 to `SCALE_CAP`), its wounds and who dealt them. Nothing new is saved. Solo a reload still ends a rift. The chunked realm the server runs opens no rifts yet: this is ready for the day it does.
- **Answered omens**: `GameState.omens`, `{ [place]: [event, when it passed or 0] }`, written only when the realm is shared (a keeper, or two players); absent when empty; repaired by `ensureRealmOmens`. Solo saves are as before.
- **The far outpost**: `OutpostSave.known` on the realm's `outpost`: ids somebody has walked into, noted by `outpostTick` from each player's own finds. `outpostFoundByAny` reads it first. It gives no player the find. (tests/qa_s33.test.ts pinned the flicker, "flip back when b leaves"; it now asks for the opposite.)

**§2 40 orders** (`PLAYER_ORDERS`, `orderBlocked` in market.ts; a shared realm only)
- Refused: an order of which a part would wait on the book. One that others' orders fill whole goes through at any count. Asked before coin or goods are taken; the op answers `refused` with the words.
- The croft's carter leaves what has no room on the rack and says so. A player already above 40 keeps their orders. A sponsored wagon's crates (`sponsor:<ref>`) do not count. Listings have no cap: not in the closed rules (roadmap line).

**§3 A deleted character** (`npm run server:admin -- delete <id> ["<character name>"]`, `POST /api/admin/players/:id/delete`, on the admin pipe only)
- Refused while they are in, on their way in, or within the grace. Without the exact name the answer says whose character it is, and nothing is done.
- **The register is the deletion**: `NamesDoc.gone: [{ n, name }]` (optional, the version stays 2). It is written first; from then on a document with that `n` is nobody's, wherever it is. Then `forgetPlayer` (src/game/forget.ts), one save, and
  the documents `players/<pid>` and `damaged/<pid>` go with their older versions (`Storage.removeDoc`). A stop after the first write is finished by the next boot, which also forgets every tombstone again (an older `state` may have been put back).
- Orders, crates, listings and mail are cancelled and nobody is paid: their coin leaves by the ledger (`departed`). A wagon of theirs on the road becomes the drovers'. A guild they led passes on. After the named places, a sweep takes
  every key, list entry and field equal to the ref out of the saved realm. Their *name* stays where it was written (plaques, Chronicle).
- The player's key goes on working: they may begin anew, under another name and with another number. `v1/` documents and backups are not touched.

**§4 A newcomer who goes while the realm looks at them**: `RealmHost.join` takes `there()`, asked after the look and before anyone idle is put out. What is left: a connection lost in the few ms between that and the seat costs the idle
player theirs; they were idle for ten minutes and somebody was waiting, so it stays.

**§5 /status**: `out` (broken, idle, revoked, flood; since boot) and `faucets`: players in, their hours, coin `made` (the realm gave it) and `traded` (others paid it), each also per hour played. Lifetime sums of those who are in, so they
move when somebody joins. No names, no reasons: the page is public.

**§6 Roadmap lines for the scribe**
- Check off both S3.6c lines and the S3.6b follow-up on the newcomer's lost socket.
- `[ ] Shared realm: a cap on gear listings per player (S3.6c caps orders only).`
