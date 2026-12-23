# Population 2.0: sixteen thousand adventurers (spec, pre-production 2026-12-18)

Game designer with the engine-programmer lens. Team only (spoiler zone). Builds on `game/sim.ts`, `parties.ts`,
`allies.ts`, `hunters.ts`, `delveallies.ts`, `contracts.ts`, `market.ts`, `save.ts`, and on `docs/design/server-s1.md`
§4 (`/ws`) and §10 (realm in Node). Companion spec: `docs/design/map2.md` (world-builder, in parallel; the interface
this spec expects from it is in §11).

## 1. Fantasy, pillar, priority
The realm feels full the way a busy online world does: a crowd at every hub, peers at the player's level on every
road, groups forming around them, a chat that never stops talking about what is really happening, and nobody
absurdly ahead. Pillar 1 (a living realm) first; 2 (economy) through needs and trade; 3 and 6 through parties and
pace. Owner priorities 4 (more adventurers, interacting more) and 3 (performance); the server's restart directions
1-3 (docs/SERVER.md); the owner's directions of 2026-12-18: interconnected loops (§6), much more chat (§8), parties
that really work, with a subset now (§7, §13).

## 2. Measurements (2026-12-18, this PC, headless, seed 7, after a 6 h settle; scratch script, deleted)
Live tick = one `Game.update(0.05)` (20 Hz, the server's rate), monsters included, 2,400 ticks. Coarse step = one
online adventurer in `Sim.catchUp` (step 120 s). Population forced past `REALM_CAP` with `addAgent`.

| Adventurers | online | tick mean / p95 / p99 | 8 h catch-up | µs per coarse step | save raw / packed | `saveJson` | chars each |
|---|---|---|---|---|---|---|---|
| 160 | 71 | 0.27 / 0.49 / 0.81 ms | 0.81 s | 51 | 1.17 M / 0.58 M | 14 ms | 4,650 |
| 320 | 128 | 0.36 / 0.62 / 1.07 | 1.55 s | 51 | 2.02 / 1.01 | 23 | 4,630 |
| 640 | 254 | 0.61 / 1.06 / 1.86 | 3.29 s | 53 | 3.68 / 1.84 | 42 | 4,600 |
| 1,280 | 524 | 1.08 / 1.79 / 3.21 | 6.82 s | 56 | 6.98 / 3.49 | 83 | 4,570 |
| 2,560 | 1,036 | 2.46 / 3.99 / 6.26 | 16.9 s | 68 | 13.5 / 6.77 | 164 | 4,550 |

- **Full detail costs ~2.3 µs per online adventurer per tick (mean), ~6 µs at p99.** At 16,000 (9,600 online at the
  evening peak) everything at full detail would be ~22 ms mean and ~58 ms p99: 2-6x over the 10 ms p95 budget (S1
  §10). Hence level of detail (§3).
- **A coarse step costs 51-68 µs** and grows slowly with the shared order book (1,057 resting orders at 160).
- **Heap**: ~53 kB per adventurer at 1,280 after GC (upper bound: includes market growth). 16,000 x 53 kB = 850 MB:
  too much for a shared 8 GB machine. Target 12 kB (§9).
- **Save**: ~4.6 k chars per adventurer (gear 2.1 k, beliefs 0.7 k, deeds 0.44 k, spec 0.31 k, xp 0.31 k, bag 0.25 k).
  At 16,000: ~74 M chars and ~1 s of `saveJson` in one tick. Hence the compact adventurer and shards (§9).
- **Density today** (160, the player at the town square, 60 samples over 10 min): 39 online adventurers within 32
  tiles, 45 within 48. Twelve random wild tiles: 6.6 within 32, 16.4 within 48 (lowest 1.4).
- **Chat today**: 11.7 adventurer lines per minute, realm-wide, all heard (30 min at the fixed clock: world 324, trade
  7, party 20; 37 online at that hour); `CHAT` holds 35 kinds and 167 lines, the smallest kinds 3 lines each.
- **Trade today** (54 h catch-up, 160): ~2,700 trades and ~740 trade visits per hour realm-wide, i.e. ~39 trades and
  ~10 visits per online adventurer-hour.
- **Realm scans per tick**: `online()` filters the whole list several times a tick (sessions, chatter, parties,
  allies, hunters); the sessions loop copies `[...this.agents]` every tick; `addAgent` checks name uniqueness with
  `.some` (quadratic when seeding 16,000). All fine at 160, all must go (R2.1).

## 3. Simulation level of detail
Every online adventurer is in one tier, set from the real players' positions. Logged-out adventurers are Away.

| Tier | Who | How it runs | Peak count (16 players) | Cost per tick (20 Hz) |
|---|---|---|---|---|
| T0 Live | within 64 tiles of a player (leave at 80), a player's partymates, anyone in a live exchange with a player (trade, rescue, duel, whisper thread), anyone a player-threatening monster targets | today's `updateAgent` every tick | ≤ 1,200 (cap; beyond it the 48-64 band runs at half rate) | 2.3 µs each: ≤ 2.8 ms |
| T1 Near | within 128 tiles of a player (leave at 144) | a plan (task, place, route leg); a coarse step every 15 s, round-robin; position exact along the route | ≤ 4,000 (cap; farthest go to T2) | 4,000 x 60 µs / 15 s: 0.8 ms |
| T2 Far | every other online adventurer | today's coarse step (`abstractAct` family) every 120 s, round-robin; position = a point in their place | ~5,000 | 5,000 x 100 µs / 120 s: 0.2 ms |
| T3 Away | logged out | nothing; a timer wheel wakes them at `toggleAt` | ~6,500-11,500 | O(toggles): < 0.05 ms |

Bookkeeping: tier reassignment every 1 s from the S1 interest cells (32x32) around each player (cost O(cells near
players + adventurers in them), < 0.1 ms); market every 5 s as today (< 0.3 ms); save pages (§9) 4 ms on the ticks that
carry one (§9). **Total ~4 ms mean (8 % of a core), p95 ≤ 10 ms with S2's own work; heap ≤ 600 MB for the realm.**
No player online: no T0 and no T1, so ~0.3 ms per tick. Restart catch-up stays `Sim.catchUp` (30 steps per hour x
~7,000 online x 60 µs ≈ 13 s per hour away), capped at 6 h of realm time.

**Continuity rules.** Promotion never moves anyone: a T1 position is computed exactly from its route leg
(`pointAlong(leg, (now - departAt) x speed)`), so T1 → T0 only builds the `Runtime` (stats, path to the next waypoint)
and keeps task, health and target place. T2 → T1 happens at 128 tiles, out of sight: the adventurer starts from a
seeded point inside their place, which is fine because nobody saw them. A runtime `seenAt` marks adventurers a player
has had in view in the last 10 min; only they need strict continuity: a seen adventurer who drops to T2 keeps their
exact position until their next route leg starts. Demotion T0 → T1 waits for 80 tiles from every player for 10 s,
no live monster on them and no T0 partymate; the current task becomes a plan (same target), health is kept. Nobody's
health or bag resets on a tier change. A fast travel pre-promotes its destination ring to T1 on the cast (one tick
ahead) so the player arrives into a scene already walking. Parties change tier as a unit (§7).

**Mean preservation.** T1 and T2 use the same reward functions as T0 (`rewardAgentKill`, crafts, trades, ledger tags),
with rates tuned so per-capita XP, gold, kills, crafts and trades per hour stay within ±12 % across tiers (test §12).

## 4. The pace governor
Inputs, recomputed every 60 s from player accounts active in the last 14 days (if none: the last values hold):
`Ltop` highest player combat level, `Lmed` median, `Lnew` lowest level among players who joined in the last 7 days
(else the 10th percentile), and per skill `Ptop[s]`.

- **Ceiling**: `C = min(120, Ltop + lead(Ltop))`, `lead(L) = clamp(round(2 + 0.12 L), 3, 12)`: Lv 6 → 9, 20 → 24,
  40 → 47, 60 → 69, 80 → 92. Per skill `C[s] = max(C, Ptop[s] + lead(Ptop[s]))`: adventurers may lead a skill no
  player trains, up to the overall ceiling, and higher only behind a player who is higher in that skill.
- **Target**: each adventurer has a pace quantile `q` (from their seed, not saved). Target combat level
  `T(q)` is piecewise linear through `(0, max(1, Lnew - s))`, `(0.5, Lmed)`, `(0.85, Ltop)`, `(1, C)`, with spread
  `s = max(2, round(0.25 Lmed))` and made non-decreasing. Their other skills target `T` times their personality
  profile (main skills 0.85-1.1, others 0.2-0.7, as `addAgent` rolls them today), each capped by `C[s]`.
- **XP bend** on every XP grant, all tiers: `gap = T - ℓ` (ℓ fractional level). `m = 1` for `3 ≤ gap ≤ 6`;
  catching up `m = min(2, 1 + 0.1 (gap - 6))` above 6; easing `m = 0.4 + 0.2 gap` for `-2 < gap < 3` (0.4 at target,
  0 at target + 2); `m = 0` at `ℓ ≥ C[s]` or `gap ≤ -2`. XP past a cap is not banked. Nobody ever loses a level.
- **Gear, materials, market**: drops and crafts for adventurers are capped at item level `C + 3` and the material tier
  of `C`; recipes above `C[s]` are unknown to them; they never post orders for goods above that tier. Bands above `C`
  stay empty of adventurers (map2's level bands do the rest).
- **Not fake**: when the main skill's `m < 0.5`, task utility shifts away from XP toward what still pays: trading,
  crafting for the book, filling requests and contracts, escorting newcomers, guild errands, gatherings. These are
  real tasks with real lines ("farming coin today", "walking the new ones to the ford"). Level-ups stay real and get
  rarer near the top, as they would.
- **Arrivals** come at level 1-3 in the starts (70 %) or as wanderers at `T(q')` with `q' < 0.6` (never above the
  median): no veterans, ever. At launch everyone is a fresh hand: `Ltop = 1` gives `C = 4`.
- **No player online**: anchors are frozen, everyone converges to at most `T(q) + 2` and stalls there, so the spread
  is kept and nobody runs away. The realm keeps living (sessions, trade, crafting, social life) at the normal online
  wave; a returning player finds peers where they left them.
- **Edge cases**: the top player leaves → `Ltop` falls; adventurers above `C` keep their levels and stall (≤ 2 % of
  the population, falling as they depart). A sprinting player gets 3-12 levels of company ahead, and the catch-up
  boost refills their band within hours.

## 5. Density, distribution, arrivals
Targets per player at the peak of the online wave (scaled by the wave off-peak; today's numbers in brackets):
hub ≥ 40 online adventurers within 48 tiles [45]; wild ground in the player's band ≥ 16 within 48 and ≥ 7 within 32
[16.4, 6.6]; ≥ 8 adventurers within ±3 combat levels of the player within 128 tiles; frontier places at most 0.3x
their band's average (sparse on purpose).

- **Where they live**: every adventurer has a home hub (their login place) and works the places of their band (map2
  hunting grounds, pockets, resource sites by biome, roads). Choice of place = today's task utility plus
  `+0.6 log(1 + players at the place)` (crowds draw crowds: a busy ground, a posted request, a friend there),
  `-0.5` for a frontier unless level ≥ band top, and a full-place penalty beyond `walkable tiles / 150`.
- **Density director** (every 30 s per player): under target for 60 s → up to `target - D` T1/T2 adventurers of the
  band in the region (then adjacent regions) get a plan toward the player's place with a real reason (a contract or
  request posted there, a friend there, an elite reported there). They walk in from beyond 64 tiles: nobody appears
  in view. Logins pick, with p = 0.5, the hub nearest players in their band.
- **Starts**: each start keeps ≥ 40 online adventurers of start-band level at peak: fresh arrivals land there; a
  start below quota gets the next arrivals.
- **Hubs**: services pull everyone back regularly (sell, repair, craft, contracts), so hubs stay lively all day.
- **Growth**: `Ptarget = min(cap, P0 + (cap - P0) x max(open, days / 60))`, `open = clamp((C - 4) / 56, 0, 1)`:
  P0 = 1,600 at launch (~700 online, about 2.5x today's whole realm per start if map2 has four), full 16,000 once the
  ceiling reaches 60 or after 60 days. Arrivals ≤ 600 a day toward `Ptarget`, plus one per departure. Departures
  keep `quitAt` (lifetime 10-60 days in the big config, so faces stay familiar), wealth leaves with them (ledger
  `departure`), arrivals bring starting gold (`arrival`).

## 6. Loops through the population (owner direction, 2026-12-18)
Adventurers are the glue: what one loop needs, another loop's adventurer makes. P produces into, C consumes from,
R posts requests or hires, F fills them.

| Archetype | Hunt | Gather | Craft | Croft | Market | Requests / contracts | Haul | Delve | Works | Party / guild |
|---|---|---|---|---|---|---|---|---|---|---|
| grinder | P drops, gold | | C gear, hones | C food | P/C | R gear, supplies; F escorts, bounties | F escort | P | | leads hunts |
| hunter | P hides, trophies | P traps | P talismans, leather | C food | P | F bounties | | P | | joins |
| gatherer | R escort | P ore, logs, fish, herbs | C tools, bait | | P | R escort; F material requests | | | P stone | rarely |
| crafter | C hides, trophies | C materials | P gear, brews, meals | C crops | P/C | R inputs; F commissions | | | C blocks | guild orders |
| merchant | | C | C/P | C | P/C corners | R hauls; F by buying | P | | | guild bank |
| casual | P | P | | P crops | P | F small requests | | | | joins anything |
| mason | | C stone | P blocks | | P | R stone | | | P | |
| grower | | | C seeds | P crops, eggs, honey | P | F croft goods | | | | |
| hauler | R escort | | | | P/C two prices | F hauls | P | | | hires guards |

**Needs** (new, `game/needs.ts`): each adventurer holds at most 2 open needs, made only from real state, posted as a
request (paid by the poster, a transfer, never minted), visible on the hub's board, in chat, and to the player:

1. Gear: a worn piece under 30 % durability, or 8+ levels below them, and no listing fits → a commission (buy order
   for an item kind and level) → crafters or the player fill it; or the fighter goes to the book.
2. Supplies: food, draughts or hones below a stock line before a hunt or a delve → buy orders → cooks, alchemists.
3. Inputs: a crafter's input unfilled for 20 min (`craftInputWants` exists) → a request "N x mat at P" → gatherers'
   task utility for that material rises with the price; the player sees it on the board.
4. Escort: a gatherer whose resource site lies in a band above their combat level → an escort request → fighters,
   parties or the player take it (`allies.ts` escorts become paid).
5. Stone, croft goods, haul: masons ask for stone, festivals and gatherings for croft goods, merchants for hauls
   between two hubs' prices (outposts).
Chained goals: a need resolved feeds the next (the escorted gatherer sells ore → the crafter's request fills → the
commission is made → the fighter hunts the elite → its trophy is a hunter's talisman input). The player feels the pull
through the board, through whispers from adventurers who know them and see the skill or goods for it (≤ 1 per 10 min),
through party invites that carry a purpose, and through patron contracts that mirror unfilled needs. Diag:
requests posted, filled by sim / by player, median time to fill, gold moved (ledger-neutral).

## 7. Parties (audit, design, scale)
**Audit of today** (`parties.ts`, `allies.ts`, `hunters.ts`, `delveallies.ts`, `ui/partyui.ts`):
1. **Joining is one-way and random.** Only an adventurer leader invites, on a 120-260 s timer, if a group is within 16
   tiles (24 when the player fits a missing role), level within 10, outside safe ground. The player cannot invite
   anyone, ask to join a group they see, or group with friends or guildmates. The only player-made group is the
   Stair's companions (Dungeon 5.0), a second system that knows nothing of parties.
2. **No shared purpose.** Group goals are rift, elite or hunt. Members are forced into `fight` tasks, so when the
   player gathers, crafts, hauls or travels the party trails behind with nothing to do. The player cannot steer it.
3. **Following** works on the surface (re-path every 1.2 s within 3.5 tiles); below ground the party is suspended
   (roles off), members wait above.
4. **Fighting together** works: assists on the player's attackers, passive Warden/Mender/Striker roles. The player's
   role is assigned, never chosen.
5. **Rewards** are thin: 50 % kill XP within 14 tiles; elite gold is split among adventurers only (the player neither
   gets nor gives); claim rolls on notable finds show only as a chat line.
6. **Party chat is a one-way feed** of event lines (formed, recruit, elite, split, down, disband, welcome). Partymates
   never answer the player's party lines: `onPlayerChat` replies come from random online adventurers realm-wide.
7. **Leaving is abrupt**: a member who logs off, dies or changes task leaves at once, mid-fight; below two the party
   disbands.
8. **Nothing persists**: parties are runtime only; a reload or a catch-up (a background tab) disbands every party;
   only bond warmth remembers who grouped with whom.
9. **Scale**: candidates and formation scan `sim.online()`; one `invite`, one `'player'` ref and `g.p`: single player.

**Design (Party 2.0).**
- **Record**: `{ id, leader, members (≤ 5 refs), goal { kind: hunt | elite | rift | delve | gather | escort | haul |
  boss | travel, place?, target? }, loot: 'personal' | 'shared', formedAt, until }`. Saved when a player is in it;
  agent-only parties stay runtime.
- **Player-made**: "Invite to party" on the profile card, the social list, a chat name and a world click or tap;
  "Ask to join" on a group's ◆ marker; a "Seeking company" toggle with a goal: nearby groups or free adventurers who
  fit answer within 30 s. An adventurer accepts by utility (level fit ±8 or the goal's band, how interruptible their
  task is, bond, personality: grinders like hunts, gatherers like gathering trips, crafters like escorts to resource
  sites) and declines with its real reason ("hauling to the ford, sorry", "too rough for me out there").
- **Shared goal**: the leader's goal drives everyone. A player leader's goal follows their activity (fighting → hunt,
  at a node → gathering trip: gatherers work nearby nodes of that skill, fighters guard; descending → the members
  become the Stair companions; rift or world boss → join). An adventurer leader shows its goal in the frame and on the
  map.
- **Moving together**: a loose formation 2-4 tiles around the leader; they take the same fast travel (or walk and catch
  up); they wait outside shops rather than crowd them.
- **Fighting**: today's roles, plus the player's chosen role (if they qualify); members focus the leader's target,
  call pulls and fall back when low.
- **Rewards**: XP share as today; elite gold split among every member, the player included (transfer); materials by
  turns, notable gear by today's claim roll; the player's own drops join the roll only if they set `shared`. A party
  summary when it ends (kills, XP each, finds).
- **Talk**: partymates answer the player's party lines by intent (greeting, ready, wait, go, thanks, questions about
  goal or role), banter on real events (a streak, a near death, a level, a find, a new region), ≤ 1 ambient line per
  20 s per party; replies are immediate.
- **Leaving**: a member's session end waits for the current fight and is announced 30-60 s before ("have to go after
  this one"); a dead member walks back and rejoins if the group is within reach; the leader can kick, hand over the
  lead or disband.
- **Memory**: each adventurer keeps their last 5 partymates (coded deeds) and warms bonds; the player's party survives
  a reload or an absence of up to 10 min; on the server it carries on as a coarse party until `until`, then the player
  gets a summary line.
- **Scale**: a party is one LOD unit (T0 if any member is T0; agent-only far parties are coarse plans with a 1.15x kill
  rate and XP share). Candidates come from the spatial hash (cells within 26 tiles), never a realm scan.
- **S3**: refs become `p:<playerId>`; one pending invite per player; mixed groups of players and adventurers (≤ 5);
  party members' state is sent to each member whatever the distance (frame), party chat has its own scope.

## 8. Chat: volume, variety, scale
Every line still comes from a real sim event; an event that is dropped leaves no line, a line never invents a fact.
**Targets for what one player hears at peak** (off-peak about half): hub 10-16 lines/min, wild ground in band 5-9,
frontier 0-3 (quiet is a feature). At least 35 % of area and region lines belong to a thread (a reply to a line, two
to four turns); in a hub, at least one line every 3 min addressed to the player or answering them, from a real cause
(a bond, a trade, a request, a party). Variety: ≥ 12 templates per common event kind and ≥ 6 per rare kind, with
personality variants; one player never sees the same template twice within 20 min; ≥ 120 distinct templates seen in an
hour of hub play.

**Scopes**: say (the speaker's area: players whose interest cells include it), region (map2 region), trade
(realm-wide, derived from real orders, priority to the player's region and to goods they hold or want), realm
announcements (firsts, legendary finds, world bosses, guild news), party, guild, whisper. T0 speaks in all scopes; T1
in region, trade, party, guild; T2 only through realm announcements, guild lines and whispers to the player, always
about something that happened to them.

**Caps (the chat director, `game/chatdirector.ts`)**: per interest cell group ≤ 1 say line per 4 s; per adventurer
≥ 45 s between ambient lines (was 90; replies exempt up to 3 per thread); per region ≤ 1 line per 6 s; trade ≤ 1 per
20 s; realm ≤ 1 per 30 s. Over budget, a priority picks: addressed to the player > party > thread reply > rare event >
need or trade > ambient. Dropped lines are counted (`chat.dropped` in the diag). Today's realm-wide 5 s gap becomes
these per-area budgets, so a 16,000-adventurer realm talks as much around each player as a small one, not 100x more.

**Writing the volume** (narrative-designer): banks in `src/data/chatbank.ts`, keyed by event kind x personality, with
slots (`{mat} {mob} {place} {hub} {name} {p}`), plus reply banks keyed by event kind x relation (friend, rival,
guildmate, stranger) and party banks by intent. Bank 1 (now): ~300 lines for the 12 most frequent kinds, party talk
and replies. Bank 2 (R2.7): ~400 lines for needs, roads, hubs, regions, arrivals. Total ~1,100 lines (today ~420
across all banks).

**Talk between events (`game/chatter.ts`, 2026-12-22)**: fills the feed up to a rate (`RATE`) with lines and exchanges of two
to four people, each on a fact read at that moment (`Fact`): hour, season, purse, gear, goal, friends and rivals, the book, a
notice, what the body is doing. On a realm `game/chatfolk.ts` adds the town: counter, street, resident near by, pot, marks,
news, gates, roads, lands, regional kinds. Banks: `data/chattalk.ts` (both games), `data/chattown.ts` (the server's alone);
their heads give the format. It also gives the words of every other adventurer line, so that a template rests an hour
(`Words`): **the sim still draws its own line from its own rng, and only the words are replaced** (its draws and what
adventurers do are the same with and without). To hear it: `npx vite-node scripts/chatsample.ts <realm|solo> [hours]`.

## 9. The compact adventurer and the realm save in shards
**Kept per adventurer** (target mean ≤ 1.8 k chars, p95 ≤ 2.5 k, heap ≤ 12 kB): id (short), name, seed, personality
code, x/y (0.1 tile), hp, gold, joined, quitAt, toggleAt, online, plan (place, task code, until, route leg); xp as an
int array in skill order; gear in the compact item format; bag as sparse pairs (≤ 24); beliefs as sparse deviations
(≤ 12 goods, ratio x 100) over a realm price index plus a personal bias from the seed; deeds as codes `[t, code, arg]`
(≤ 6); bonds (≤ 12 pairs); spec, goal, debt, duels, patronRep compacted; needs (≤ 2).
**Derived from the seed, not saved**: look, `q`, sessionLen and gapLen, belief bias. **Runtime only**: stats,
attunements, path, target, lastChat, tier, seenAt.
**Item format** (Save diet 2, roadmap): `[baseIdx, tier, ilvl, rarity, dur(rounded), affix pairs, crafter?, uniqueId?]`;
`dmg/armor/hp/name` recomputed on load. Adventurer-worn dropped gear may use the seed form `[baseIdx, tier, ilvl,
rarity, dur, rollSeed]` (affixes re-rolled from the seed by a pure roll function); it becomes the full form the moment
it leaves the adventurer (listing, trade, gift, claim roll). Estimate: gear 2.1 k → ~0.35 k, beliefs 0.7 k → 0.1 k,
deeds 0.44 k → 0.1 k: ~1.5 k chars, 16,000 x 1.5 k = 24 M chars raw, ~5 MB gzip.

**Shards (S1 open question 4)**: `realms/<id>/world` (time, rng, world deltas, events), `market` (book, listings,
history rings, ledger), `parties`, `agents-00..15` (1,000 adventurers each by id number mod 16), each a gzip file of
pages of 200 adventurers. Encoding costs ~12 ns per char today (164 ms for 13.5 M), so a page of 200 compact
adventurers is ~4 ms: one page every second tick, a full round of 80 pages in ~8 s; world and market every 60 s,
adventurer rounds every 5 min (~5 MB gzip per round, fine for an SSD).
**Consistency**: every transfer between two holders (adventurer, player, market escrow, factor purse, guild bank) goes
through one `xfer(from, to, gold, goods)` that appends `{seq, from, to, gold, goods}` to `journal.ndjson` (flushed every
second; ~76 trades/s at 16,000 is ~5 kB/s). Each page and part stores the journal `seq` it was encoded at. Loading
replays, for each entry, the half whose page was encoded before it. Gold and goods are conserved exactly; an
adventurer's own unsaved gains (kills, XP) since their page are lost on a crash (≤ 5 min); a replay that would go below
zero clamps to 0 and logs `repair`. The journal is cut once every part's `seq` passed it. A clean shutdown writes
everything in one go and empties the journal.

## 10. Economy at scale
- **Volume**: ~39 trades per online adventurer-hour → ~76 trades/s on average (~100 at peak), ~100k resting orders if nothing changes.
  Caps: ≤ 3 open orders per adventurer; ≤ 300 resting per material and side (the worst-priced expire first, with
  today's belief nudge): ≤ ~66k orders, ~6.6 M chars in the market part. Expiry by per-material heaps, not a scan.
- **Beliefs**: event-driven only (a visit or a fill updates the goods traded: ≤ ~200 writes/s); a realm price index
  per material (EMA of fills) replaces 150 floats per adventurer; no per-tick drift loop over all adventurers.
- **Ledger**: same categories, plus `arrival`, `departure`, `repair`; every report per capita (gold per online
  adventurer-hour by source) and per tier, with a money-supply check (adventurers + players + escrow + purses vs
  faucets - sinks). New sinks are not needed: flows scale per capita; stalled adventurers move toward trade (transfers)
  and away from monster gold, so inflation falls when the governor bites.
- **DIAG stays meaningful**: the CI diag keeps the solo config (160). `scripts/realm2.ts` (R2.6) runs the big config
  headless with virtual players and prints per-capita flows, tier split, pace curve, density and chat rates; per-capita
  faucets and sinks must sit within ±15 % of the solo diag.

## 11. Interfaces: server tick, protocol, map
**Tick (S2, `realm.ts`)**: each tick `game.update(dt)` runs T0 fully, the due T1/T2 slices, the session wheel's due
bucket, and every 20th tick the tier reassignment. Sim API for the server: `sim.setPlayers([{ id, x, y, region, level,
skills, online }])` (feeds tiers and anchors), `sim.tierOf(id)`, `sim.areaEntities(cells)` (T0 adventurers in those
cells), `sim.drainEvents(playerId)` (chat and announcements routed by scope), `sim.prewarm(x, y)` (fast travel).
**Protocol (S1 §4)**: only T0 adventurers appear in `ents` rows `[id, kind, x, y, look, state]`; `look` is derived
from the seed, so the client gets the seed once in `add`. The world map gets crowd counts per hub in `area`. Chat
rides `ev` with its scope. Party members are sent to each member whatever the distance.
**Expected from map2.md** (R1): `regions [{ id, biome, band: [min, max], start?, frontier? }]`; `hubs [{ id, kind:
capital | town | village | camp, x, y, region, services }]`; `starts [{ hub, region }]` (several); `places [{ id, kind:
ground | pocket | site | dungeon, region, x, y, radius, band, walkable, skill? }]` with ≥ 2 places per band; a route
graph `edges [{ a, b, len, kind: road | pass | bridge | ford | ferry, band }]` with `routeBetween(a, b)` and
`pointAlong(leg, dist)`; `regionAt / bandAt / chunkOf / walkable(x, y)`; deterministic from seed and `RealmConfig`.
Until R1 lands, R2 runs on the solo map with straight-line legs and today's zones as regions.
**`RealmConfig.pop`**: `{ cap, p0, life: [days, days], lod: { live: 64, liveOut: 80, near: 128, nearOut: 144,
liveCap: 1200, nearCap: 4000, nearStep: 15, farStep: 120 }, pace: { on, leadMin: 3, leadMax: 12, ... } }`. The solo
config: cap 160, LOD off (every online adventurer is T0, as today), pace off.

## 12. Tests and budgets
- **Budget** (`tests/pop2budget.test.ts`): 16,000 adventurers, 16 virtual players in two bands: tick mean ≤ 5 ms and
  p95 ≤ 10 ms on this PC (CI: x3 margin, strict numbers in `scripts/realm2.ts`); heap ≤ 12 kB per adventurer; compact
  save mean ≤ 1.8 k, p95 ≤ 2.5 k chars; a save page ≤ 5 ms; no realm scan per tick (calls to `online()` counted).
- **Density**: 8 virtual players (hub, ground, start, frontier) after 30 min at the baseline hour: the §5 targets.
- **Pace**: scripted players (sprinter 1 → 30 in 2 days, steady, newcomer on day 5, everyone away 7 days): max level ≤
  `C` at every check; ≤ 15 % above `Ltop`; ≥ 8 peers within ±3 of each player; after 7 days away max unchanged and
  median moved ≤ 1.
- **Continuity**: seen adventurers never move more than walking speed x dt + 1 tile across a tier change; health and
  bag unchanged by it.
- **Equivalence**: per-capita XP, gold, kills, crafts, trades per hour in T0, T1 and T2 within ±12 %.
- **Determinism**: same seed and same player inputs → same realm hash after 2 h of the big config; solo `simhash.ts`
  unchanged by R2.1 and R2.3 (LOD off).
- **Shards**: kill mid-round, reload, replay: gold and goods conserved exactly (clamps logged).
- **Chat**: lines heard per player per minute in hub and wilds within §8 targets; thread share ≥ 35 %; no template
  repeat within 20 min; `chat.dropped` reported. **Parties**: invite/ask/accept/decline with reasons, goal follow,
  fight-then-leave, summary, reload keeps the party.

## 13. Tickets
**NOW (the solo game, before Realm 2.0; owner wants these soon; one session each):**
- **N1 gameplay**: Party 2.0 core: `Parties.inviteAgent(id)`, `askToJoin(partyId)`, `kick(ref)`, `setLeader(ref)`
  returning `{ ok, reason }`; acceptance utility with real reasons; size 5; candidates by radius, no realm scan.
  Files `game/parties.ts`, `tests/party2.test.ts`. Done: tests for each path.
- **N2 ui-ux** (parallel with N1 on the API names above): invite on profile card, social list and world click/tap;
  "Ask to join" on ◆ markers; frame with goal line, role picker, kick and lead; summary toast. Files `ui/partyui.ts`,
  `ui/profile.ts`, the social list row in `ui/ui.ts`. Done: screenshots desktop and phone, both views.
- **N3 gameplay** (after N1): shared goals that follow the leader's activity, formation, fast travel follow, members
  join the Stair as companions (bridge in `game/delveallies.ts`), fight-then-leave with a warning (session hook in
  `game/sim.ts`), dead members walk back. Files `parties.ts`, `delveallies.ts`, `sim.ts`. Done: scenario tests.
- **N4 gameplay** (after N3): elite gold split with the player, opt-in shared loot, end summary, the party saved
  (optional `GameState.party`, defaults cover old saves: no version bump; old-save test), last-5 partymates memory.
- **N5 narrative** (parallel): chat bank 1 (~300 lines, §8) in new `data/chatbank.ts`; party intents and banter.
- **N6 gameplay** (after N5's file exists; touches `sim.ts` chat only): the chat director for solo: per-area budget,
  45 s per adventurer, priority, threads of 2-4 turns between adventurers on real events, partymates answer the
  player, repetition guard. New `game/chatdirector.ts`. Done: chat test, town 10-16 lines/min at the baseline hour.
- **N7 gameplay** (parallel with N6, files `game/needs.ts` new + a source type in `contracts.ts`): Needs v1 (gear,
  inputs, escort) as requests on the existing contracts board, paid by the poster, filled by sim and player, chat on
  post and fill. Done: diag shows requests posted/filled per hour, ledger neutral.

**R2 (Realm 2.0, in order, one night each):**
1. **R2.1 engine**: scale scaffolding (online set, session timer wheel, name set, adventurer spatial hash on the S1
   cells, `RealmConfig.pop`). Done: solo simhash unchanged; 16,000 all-T2 adventurers tick p95 ≤ 3 ms.
2. **R2.2 engine**: compact adventurer (Save diet 2 item format, seed-derived fields, sparse beliefs over a price
   index, coded deeds); solo `SAVE_VERSION` bump, migration, old-save fixture. Done: §12 save and heap budgets; solo
   diag within ±10 % before/after.
3. **R2.3 gameplay + engine**: tiers T0-T3, promotion/demotion, T1 route legs, T2 round-robin, parties as units,
   prewarm. Done: continuity, equivalence and budget tests.
4. **R2.4 gameplay** (design here): the pace governor and stall behaviours. Done: pace test.
5. **R2.5 gameplay + world** (needs R1): places, density director, starts quota, growth, arrivals and departures.
   Done: density test.
6. **R2.6 gameplay**: economy at scale (caps, heaps, price index, ledger per capita and tier, money supply,
   `scripts/realm2.ts`). Done: realm2 digest within ±15 % of solo per capita.
7. **R2.7 gameplay + narrative**: chat scopes and budgets at scale, T1/T2 rules, bank 2. Done: chat test at 16,000.
8. **R2.8 engine** (needs S2's realm folder): shards, pages, `xfer` journal, replay. Done: crash test.
9. **R2.9 engine** (with S2): `setPlayers`, `areaEntities`, `drainEvents`, `prewarm`, T0-only `ents`. Done: 16
   scripted clients within S1 §4 budgets.
10. **R2.10 qa**: 24 h realm-time soak with 16 virtual players, big-config determinism hash, all budgets; critic-sim
    playtest.

## 14. Watch after release, out of scope
Watch: `/status` tick p95 and tier counts; per-player density and peers within ±3; adventurer level percentiles vs
`Ltop/Lmed/Lnew`; chat lines heard per minute and `chat.dropped`; requests filled by players; money supply per capita;
party sessions with players (length, size, summaries). Out of scope: zones across processes (S4), cohort catch-up,
regional order books (an economy spec once map2's hubs exist), the map itself (map2), crowd rendering in the client.

## 15. Risks and open questions
- **Risks**: tiers drift apart (equivalence test, per-tier ledger); the governor reads as a wall (stall behaviours,
  catch-up boost); a crowd director that teleports (rule: arrivals walk in from beyond 64 tiles); one realm book at
  76 trades/s prices everything too efficiently, flattening haul margins; the seed-form item needs a pure roll
  function separate from the sim's rng stream; sparse beliefs change solo behaviour (diag gate in R2.2).
- **Q1**: does player "level" for pace mean combat level (assumed) or a total of skills?
- **Q2**: one realm book with hub counters (assumed), or regional books from launch?
- **Q3**: should the online wave follow the owner's local clock (today) or the players' (several time zones)?
- **Q4**: Party 2.0 size 5 (assumed) and default loot `personal` for the player's own drops?
- **Q5**: does map2 give four starts (density numbers assume it) and ≥ 2 places per band?
- **Q6**: NOW tickets N1-N7 before S2 means parties.ts changes twice (solo, then S3 refs): accepted, the API is
  ref-based from N1.

## Panel
(pending)

## Panel verdict and Producer decisions (2026-12-18) — these override the sections above
Panel: arpg 4 GREENLIGHT · editor 4 GREENLIGHT · sim 4 · skiller 3.5 · newcomer 3.5 (REWORK, no REJECT), average 3.8
-> **GREENLIGHT** with these must-haves:
1. **Order: the NOW tickets N1-N7 come first** (they deliver the owner's party and chat wishes in today's game).
   R2 work beyond R2.1-R2.3 waits for R1's "fun walk" gate (map2 panel point 2).
2. **Q1** (skiller, sim): combat level sets the ceiling; the median and newest anchors use a skill-weighted level (max
   of combat and the mean of the best three skills); the per-skill ceiling `C[s]` is the rule, so a crafter main is
   never held to combat.
3. **The anchor** (sim): `Ltop` is a high percentile (90th) of active players, not the maximum, and the ceiling `C`
   rises at most a set amount per day. Floor the spread so at least 8 adventurers sit within ±3 levels of any player,
   and cap one player's weight on the median while fewer than ~5 are active. A few named, slow elders (the 2% above
   `C`) stay as visible figures to look up to.
4. **Q2**: hub-bound orders (map2 point 6). **Q3**: the online-hours wave follows the realm's clock (the owner's time
   zone at first). **Q4**: party size 5; gear and uniques always drop personal (a roll per member, nothing taken from
   the player); materials shared only by opt-in; each member gets a bonus on a boss kill; elites and bosses scale on
   the members' levels. A role payoff (one world-boss mechanic that rewards a mixed party) comes after N1-N4.
5. **Needs** (sim): an unfilled need raises its pay 10% every 20 min up to 2x, with a "shortage" line from the board;
   every need names its hub; N7 adds one whisper from the adventurer who posted the need and shows the board entry.
6. **Chat** (newcomer, sim, editor): threads only from a real cause (bond, trade, request): the 35% is a ceiling, not
   a quota. Before the volume ships: chat tabs or filters (All, Party, Trade, Whispers) with unread badges, lines
   addressed to the player highlighted and held ~20 s, a chat density setting (Quiet / Normal / Busy; phones default
   lower), and ambient lines muted until the first guided goal is done. Ship bank 1 (~300 lines) with the director,
   measure variety and lines per minute, then write bank 2.
7. **Party UI** (newcomer): N2's done-when includes an invite toast with Accept/Decline at least 44 px high, a 30 s
   countdown and the goal in plain words; a compact frame on phones (one chip that expands); every refusal as a toast
   and a chat line with its reason; a legend for the party marker; a "Join a party" guided goal. Start with invite from
   the profile card and "Ask to join"; the role picker and sharing options follow once play shows they matter.
8. **Infrastructure** (editor): the compact adventurer (R2.2) and the tiers (R2.3) are built; shards and the transfer
   journal (R2.8) wait until the population passes ~4,000 (one gzip document with periodic saves covers the launch).
