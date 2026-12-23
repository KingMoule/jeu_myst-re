# R2-live: adventurers on the server's realm (build plan, 2026-12-22, for the launch of the same morning)

The solo sim, at a small population, on the realm's map. Not population2's road (R2.2-R2.9): no compact save, shards,
tiers or density director. Everything is off unless the host calls `startFolk` (`folk` in the server's config).

## 1. What was found (read and measured, 2026-12-22)
- The **scale path** of `Sim` (R2.1: `lod.on`, always true on a realm2 config) already runs on the chunked map: every
  online adventurer takes the offline catch-up's coarse step (`coarseStep`: kills, goods, crafts, trades on the real
  book) once in 120 s. With 240 adventurers, 15 minutes: no error, mean 0.02 ms a tick. It never asks the map anything.
- **What assumes the 200x200 map**: `placeInTown`, `placeArrival` (TOWN_X/Y, `randomTileInZone` without a point: null
  here); `chooseTask`, `updateAgent` and the full `do*` (whole-map node and spawner scans, `station('market')`); rifts
  (`spawners.filter`), world bosses, caravans, raids, Moots, outposts, haulers, homestead guests, road camps, trips and
  place visits (fixed solo places). `world.nodes`, `spawners`, `stations` hold only what woke this session; there is no
  field, warren, board or vendor station. `attack` and the working half of `doGather` ask only for short paths and are
  fine as they are.
- **Asleep** with no player near: monsters, camps, spawners. Node and spawner places of any chunk can be read asleep
  (`big.nodesIn`, `big.spawnersIn`; the server has every chunk in memory).
- **Probe** (`docs/design/r2-live/probe-folk.txt`, `probe-tick.txt`; the code ran, it is the reference for §4): 320
  adventurers (106-110 online), 4 players on four grounds, 18-32 bodies live, 10 minutes: tick mean 0.82 ms, **p95
  0.93 ms**, p99 1.3 ms (before adventurers: p95 1.9 in the first 100 s, monsters filling). 909 path plans, none failed;
  142 real kills. Spikes of 40-300 ms were cold chunks being made: the server warms them all at boot.
- **The market is the danger, not the tick**: the page's mirror sends the whole market each time it changes: 340-460 kB,
  18-38 times a minute, to every player, and 7 ms each time. Hence §6, in the first wave.
- The realm's state document grows to 1.1-1.6 MB (saveJson 13-18 ms, once a minute).

## 2. Rulings
1. **Population 320** (room for 400): 28-60 % are online by the hour, so ~90 in the early morning and ~190 at night.
   `folk: 0` turns it off without a release.
2. **Brain and body.** The brain (gold, goods, xp) is the coarse step, for everyone. The body walks the map. The body's
   errand is drawn with the coarse step's own weights and the step books the body's act, so what one sees is what is paid.
3. **Live** (a player within 64 tiles): tile paths, and at work real blows on real monsters and real charges from real
   nodes; the coarse step then books no act (never paid twice). Farther: a step a second along the roads' polylines, no
   path, no wall (nobody can see it: views end at 56).
4. **Money**: everything passes through the ledger's existing calls. The adventurers, the book and the listings are in the
   realm's one state document, so a restart is all or nothing. No `SAVE_VERSION` bump: `AgentState` does not change.
5. **Errors**: an adventurer's error costs that adventurer an hour offline; a system's error costs that system a minute.
   Neither reaches `tick()`.
6. **Closed tonight** (not ticked, not offered): rifts, world bosses, caravans, raids, Moots, the season's turn and feast,
   the granary, outposts and haulers, croft guests, road camps, rescues, trips, place visits, delves, adventurer parties
   (among themselves and with players), challenges and gifts to players, talking to them. Lines about these are not said.
7. **Must**: needs and contracts by adventurers, guilds among themselves, bonds, loans, merchants' corners, chat, arrivals,
   sessions. **Later** (roadmap, §11): the rest, in population2's order.
8. The solo game does not move by a byte. The page knows nothing of the brain: it is told names, places and doings.

## 3. The brain on the realm (`src/game/sim.ts`, W1.1)
`people`, `folk`, `mirrored`, `onFolkError` and the seams stand (kernel). Build:
- `realmUpdate(dt)`, each line a part run by `part(name, fn)`, in this order:
  `replies` (the reply-queue loop of `update`, moved to a shared private method that both call); `sessions` (the scaled
  branch's wheel); `arrivals` (below); `guilds` (`this.guilds.update(dt)`); `market`, every 5 s like `update`'s block:
  `expireOrders` with the beliefs' correction, `marketChatter`, `bondChatter`, `ties.update`, `merchants.tick`,
  `tickContracts` + `emit('contracts')`, `agentsTakeContracts(g, r, 0.006, true)`, `needsTick(g, 5, true)`; `idle` (the
  idle chatter); `steps` (`farTick`); `history` (`g.history.tick()`). Nothing else of `update`.
- `part(name, fn)`: rests until `now + 60` after a throw (a Map name -> time), and calls `onFolkError(name, e)` once per
  `name + message` (a Set, cleared at 200). `sessions` and `steps` guard each adventurer inside: `setOnline(a, false)`,
  `schedule(a, now + 3600)`, `onFolkError('adventurer', e)` by the same rule. Restore `this.quiet` in a `finally`.
- `arrivals`: as in `update`, but the place is `folk.home(a)` and the wanderer's line says
  `${a.name} has entered the realm for the first time, a seasoned wanderer sighted in ${g.world.placeName!(a.x, a.y)}.`
  `placeArrival` returns 0 at once when `folk` is set, having placed them at home.
- `farTick`: `this.quiet = !(this.folk && this.folk.live(a))` around each step (no folk: true, as today).
- `coarseStep`: with `folk`: skip `delveCoarse`; when `folk.working(a)` skip `abstractAct`, otherwise
  `abstractAct(a, step, this.folk.act(a))`. `abstractAct(a, dt, force?: Act)`: draw `roll` as today, then the two
  branch tests become `force ? force === 'fight' : roll < fightW` and `force ? force === 'craft' : roll < fightW + craftW`;
  `force === 'gather'` falls through to the farm, trap and gather branches. 'trade', 'idle', undefined: as today.
- `chat()`: with `folk`, a line that matches `CLOSED_TALK` (`src/data/realmclosed.ts`, W1.5) is drawn again, at most 4
  times, then not said.
- `liveFight(a, rt, m, dt)` = `attack`, `liveGather(a, rt, dt)` = `doGather` (only ever called with a charged `rt.node`),
  `liveEat(a)` = `agentEat`: public one-line doors for §4. `runtimeOf(a)`: `runtime`.
- `mirrorAgents(list)`: `mirrored = true`; `g.s.agents = list`; `index`, `names`, `order`, `grid` and `onl` rebuilt from
  it (`onlOps` emptied); `rt` entries of ids that are gone are deleted.
- `src/game/parties.ts`: `inviteAgent` and `askToJoin` begin with `if (this.sim.folk) return this.res('none', '', CLOSED_PARTY);`.

## 4. The bodies (`src/game/realm/folk.ts`, W2.1 then W3.1; reference `r2-live/probe-folk.txt`, class `FolkP`)
Keep the probe's structure and numbers; clean code, no `any`, and these differences:
- **Order**: `tick` = prune (every 10 s: bodies of who is not online), `company` (every 15 s), then the loop over
  `sim.online()`: once a second each (slot `i % 20`): errand if none, or if `a.deaths !== body.deaths`; near test (LIVE_R /
  LIVE_OUT, hysteresis); far step; `sim.grid.move(a)`. Every tick for live ones: `liveStep`. Each adventurer in a try: on a
  throw drop the body, put them at `home`, `sim.onFolkError?.('body', e)`.
- **act()**: the body's act when 'fight', 'gather' or 'craft', else undefined. **working()**: live, phase 'work', act
  'fight' or 'gather'. W2.1 leaves `working` false and live workers standing at their spot; W3.1 turns both on.
- **Errand**: weights exactly `abstractAct`'s fightW and craftW. After a fight or gather errand 35 % 'trade'; else 8 %
  'idle'. Neither shifts the weights of the others: the roll among fight, craft and gather is drawn after them.
  Grounds: beside a player (60 %, not over CROWD) else a district of a woven land, not a pocket, with
  `band[0] <= cl + 2 && band[1] >= cl - 6`, the nearest three by straight distance to choose from; none: the woven
  district whose band is nearest. Spots only from `spawnersIn` / `nodesIn` (level from cl-8 to cl+1, never kind
  'elite'); craft: the station site of the recipe's trade in the capital (`big.sitesIn` of its square, kind 'station',
  read once in the constructor; refs forge, workbench, hearth, alembic, lodge, tannery, picked at random); trade: ref
  'market'; else the yard. `a.task = { kind: act, until }` with a finite `until`, no `ref`.
  (Everyone starts from the capital: with no market elsewhere, that is where the realm's trade is.)
- **company()**: for each player (`g.roster`, position `charOf`), outside a hub (`!world.inTown`): when fewer than COMPANY
  bodies are within LIVE_R, the nearest (by distance) online adventurer who is not live, not already sent there and within
  -4..+8 levels of the band at that spot takes a fight errand (gather if no spawner fits) on ground 20-60 tiles from
  them. One per player per call.
- **Far**: 4 tiles/s along `way`; **live**: `findPathLocal(…, 3000, 16)` in hops of at most 36 tiles, PLANS_PER_TICK for
  everyone; three failures: another errand. Turning live: the nearest walkable tile within 6, none: stay far (unseen).
- **W3.1, fight**: every 1.5 s the nearest monster within 10 tiles: not dead, boss or elite, level <= cl + 2, its target
  null or them, nobody of `g.byRef` in its `contrib`, no player within 5 tiles of it. `sim.liveFight` each tick. No
  monster for 10 s: a walk to a tile within 6 of the spot. Health under 35 % and nothing to eat: a 'trade' errand.
  **gather**: nodes within 14 tiles that yield `yields`, charged, not any player's `rt.action.node`; `approachTile`, a
  path, then `sim.liveGather`. **trade**: on arrival at the market `sim.tradeAtPost(a)` once (it is heard).
  A target or node is dropped when dead, when the errand ends or when they stop being live.
- Rolls: `folk.r` only. Loops over monsters only in the 1.5 s look.

## 5. The wire and the page (`folkwire.ts`, `net/folkview.ts`, W1.4). Shapes: `folkkit.ts`
- **FolkEncoder.diff(all, whole)**: candidates `sim.grid.near(p.x, p.y, VIEW_LEAVE + 8)`, online, `folk.live(a)`, on both
  axes within VIEW_R (known ones VIEW_LEAVE). New: `a` row (n = Number(id.slice(1)); weapon base and rarity, helm from
  gear). Known and changed (position in 1/Q, hp %, doing, to): `u` row; beyond NEAR_R every other call. Gone: `d`. `whole`
  forgets what was sent; `all` puts every known one in `u` and sets `all: 1`. Nothing to say: null (but `all` always says).
  Doing: rt.target alive 2 (`to` its id); rt.node and no path 3 (`to` y * mapW + x); rt.path 1; body at work on craft or
  trade 4; else 0. Until W2.1 nobody is live: no rows.
- **FolkView**: `apply` keeps per n the add row's look and the last two positions with their times (as RealmView's
  monsters: ax, ay, at, bx, by, bt); `all`: who is not named is dropped. `step`: for each, the ghost of `g.sim.byId('a' +
  n)` (made on the spot if the list has not named them yet) gets x, y by the monsters' `lerpAt` rule, hp = % of
  `g.sim.stats(ghost).maxHp`, look, gear, `rt.path` (doing 1: `[[floor(bx), floor(by)]]`, else []), `rt.target`
  (`g.monsters` by id or null), `rt.node` (`g.world.nodeOn` or null), and for 2 `rt.timer` counts down and restarts at
  `stats.atkInterval`. Those dropped go to OFF. No allocation for who stands still.
- **Ghosts** (`roster`): an AgentState with only what is told: xp combat = `xpForLevel(level)`, the rest of `total` spread
  evenly over the other skills; gold, kills, deepest, personality, online; bag, beliefs, bonds empty; `task.kind` = act;
  gear by `makeItem(new RNG(1), base, 0, 1, rarity)`; a known id keeps its object. Then `g.sim.mirrorAgents(list)`. Same
  `rows` object as last time: nothing to do.
- **The list on the server** (`gs.folk`, `server/viewer.ts`, W1.2): `RosterRow[]`, in realm order, frozen, made once per 60 s
  of game time for everyone (a WeakMap by Game); only when `g.sim.folk`. ~22 kB whole, then by rows (§6).
- **Other players** (built with the traffic fix): `fk` rows with n = -(the number of their ref `p:<n>`), with or without
  adventurers in the realm. Told: every actor of `g.roster` in view but the viewer and whoever is in the Stair (a viewer
  in the Stair is told of none). **Grace**: one whose connection was just lost is told like any other, with no mark: their
  character stands there and can be hurt. Their look is the figure their own page draws; a new weapon, piece of armour,
  shield or level sends the add row again. The page keeps them out of `g.s.agents`, `Sim`'s index and grid:
  `othersOf(g)` (`net/folkview.ts`) lists them for the renderer alone, so nothing counts them, and a click on one walks there.
- **What they wear** (`worn.ts`): the add row's last number packs the tier and leather of each piece, the rarity of helm,
  chest and shield. A change in view sends the row in full again, for adventurers as for players; the page keeps the ghost
  and its walk. Missing (an older server): the page guesses as before. Not read by an older page.

## 6. The market by parts (`server/marketwire.ts`, `server/viewer.ts`, `net/marketview.ts`, W1.2)
- `marketParts(g, me)`: `{ 'mo.<mat>': [[id, owner, 0 buy | 1 sell, price, qty, created], …] in book order, 'mh.<mat>':
  the last 60 [t, p, q], 'ml.<id & 15>': the Listing objects of that bucket }`. Made at most once per second of game time
  for everyone (WeakMap by Game): a part whose JSON is as before **stays the same frozen array**. A material seen before
  and now without orders: an empty frozen array.
  For `me`: a part whose JSON holds `"<me>"` is replaced by its `asPlayer` copy, frozen, cached per (part, me) in a WeakMap.
- `mirrorFor`: with `g.sim.folk`: `market` loses `orders`, `listings`, `history` (sent as `[]`, `[]`, `{}`), the parts and
  `folk` are added after the `asPlayer` loop. Without folk: byte for byte as today (its tests stay).
- `ViewEncoder.mirrorDiff` skips a frozen part it has already sent without reading it (kernel).
- **By rows** (ruling after W1.2, whose whole parts cost 10.8 kB/s a player): a snapshot sends every list whole; after it,
  a changed list goes as `{ d: keys gone, u: rows new or changed }` against the one last sent to that view (`partChange`,
  `takeGs` in `wire.ts`; a row's key is its first field, or a listing's `id`). Whole again when keys are not in rising
  order or the change is no shorter. It compares the viewer's own copies, so nothing leaves that the whole part did not
  show. A missed message is a gap: the page asks for a snapshot, as ever. Parts are copies: a listing is written in place.
  Measured, 320 adventurers: 2.0 kB/s a player, the market 0.6 of it. The same rows serve `gs.folk`.
- A snapshot is the whole of `gs`: a key it does not bring is dropped on the page, and with no `folk` the page has nobody.
- `joinMarket(s, gs)`: no part keys: return. Otherwise keep per GameState (WeakMap) the last part objects; when one changed
  or `s.market.orders` is not the array built last time, rebuild: orders of all materials sorted by id, listings by id,
  history per material as `{ t, p, q }`. Assign new arrays (market.ts's index sees a new array).

## 7. The host (`server/realm.ts`, `config.ts`, `app.ts`, W1.3)
- Config `folk` (`HM_FOLK`), an integer 0-1000, **800** by default (320 until §13); read only with `realm`. `RealmOptions.folk?: number`
  (undefined: 0, so every test of today's hosts is unchanged). `app.ts` passes `folk: config.folk` before
  `...opts.deps?.realm`.
- In `start()`, after `this.listen(this.game)` and the rng: `this.people()`: folk 0 or undefined: nothing. Else
  `game.sim.onFolkError = (where, e) => { log(`error: realm ${where}: …`); this.o.onError?.(e); }`, then `startFolk` in a
  try. A throw: `sim.folk = null`; if the state had no agents before, `s.agents = []` and `s.market = newMarket()` when the
  saved market had no orders either; one error line; the realm starts without them. Log
  `realm <id>: <n> adventurers (<online> online)`.
- `game.s.agents` present and folk 0: untouched and saved as they are.
- `status().folk: { all, online, live, errors }` (numbers only).
- Nothing in realmws.ts, seats.ts or auth.ts is needed.

## 8. What the page closes (W2.2)
With `g.sim.mirrored`: the profile card shows name, guild, style, combat, total, purse, doing, kills and nothing it was not
told (no skills, gear, bonds, goal, deeds, challenges, favours; below: `CLOSED_PROFILE`); `renderProfileParty` shows
nothing; the Realm window's Online tab says "Where" from the list (`folkWhere(g, id)`, exported by `net/folkview.ts`) and
hides the group diamonds; the economy tab reads `CLOSED_ECON` in place of its table. `?realm=big&folk=<n>` (dev) calls
`startFolk` after the Game is made: the shots' way to see adventurers without a server.

## 9. Waves (tickets are file-disjoint; builders do not commit; HM_TEST_WORKERS=1, one vitest at a time)
**Wave 1**: W1.5 first (a minute: W1.1 imports it), then the four builders in parallel. *Stop A*: a realm whose market, chat, guilds and leaderboards live; nobody is seen walking.
| Ticket | Agent | Files | Do | Tests |
|---|---|---|---|---|
| W1.1 brain | builder | `src/game/sim.ts`, `src/game/parties.ts`, `tests/r2live-brain.test.ts` | §3 | all todos of its file; simhash both |
| W1.2 market | builder | `server/marketwire.ts` (new), `server/viewer.ts`, `src/net/marketview.ts`, `tests/r2live-market.test.ts` | §6, and `gs.folk` of §5 | all todos; `server-s36-view`, `server-realmops` |
| W1.3 host | builder | `server/realm.ts`, `server/config.ts`, `server/app.ts`, `server/README.md` (one row), `tests/server-r2live.test.ts` | §7 | all todos; `server-config`, `server-realm`, `server-s36-host` |
| W1.4 wire | builder | `src/game/realm/folkwire.ts`, `src/net/folkview.ts`, `tests/r2live-wire.test.ts` | §5 (tests stage `folk.live` and `body` by hand) | all todos; `server-realmws` |
| W1.5 words | data-clerk | `src/data/realmclosed.ts` (new) | the text below, letter for letter | typecheck |

`src/data/realmclosed.ts` (W1.5; W1.1 imports it by these names):
```ts
// R2-live (docs/design/r2-live.md §2, §8): what the shared realm does not offer yet, in its own words.
/** A line of talk about something closed on the realm, or about the solo map's lands, is not said there. */
export const CLOSED_TALK = /\brifts?\b|caravan|\bmoot\b|\bdelv|\bstairs?\b|festival|\bfeast|colossus|world boss|stockade|scorchwell|\braid|granary|mirefen|greenwood|frost wastes|\bcroft|\bparty\b|\blfg\b/i;
export const CLOSED_PARTY = 'The adventurers of this realm keep to their own errands for now.';
export const CLOSED_PROFILE = 'You know them only by sight so far.';
export const CLOSED_ECON = 'The realm\'s bookkeepers have not opened their ledgers yet.';
```
**Wave 2**. *Stop B*: adventurers walk the roads and stand at benches, stalls and grounds.
| Ticket | Agent | Files | Do | Tests |
|---|---|---|---|---|
| W2.1 bodies | builder | `src/game/realm/folk.ts`, `tests/r2live-bodies.test.ts` | §4 without its W3.1 lines | todos marked W2.1 |
| W2.2 page | builder | `src/ui/profile.ts`, `src/ui/partyui.ts`, `src/ui/ui.ts`, `src/ui/realmEcon.ts`, `src/main.ts` (the dev flag) | §8 | `tests/r2live-wire.test.ts` still passes; shots |

**Wave 3**. *Stop C*: they fight and gather for real.
| Ticket | Agent | Files | Do | Tests |
|---|---|---|---|---|
| W3.1 live work | builder | `src/game/realm/folk.ts`, `tests/r2live-bodies.test.ts` | §4's W3.1 lines | todos marked W3.1 |
| W3.2 bench | builder | `scripts/r2livebench.ts` (new) | `probe-tick.txt` on a real `RealmHost` (warm 'all', a data folder in the temp dir, folk 320, 4 players through `join`, no socket): prints tick mean, p95, p99, max after a 60 s settle over 10 minutes, bytes a second of a view (`ViewEncoder` + `mirrorState`), the save's ms and bytes, the wealth before a restart and after | runs under 3 minutes |

**W3.3** (builder, `src/render/renderer.ts` only; other players are on the page, this draws them):
```ts
import { isPlayerRef, mine } from '../game/actor'; // (in place of the import of `mine`)
import { othersOf } from '../net/folkview';
// the list of what stands, inside `if (!g.delve) {`, after the `g.s.agents` line:
      for (const a of othersOf(g)) if (inView(a.x, a.y)) list.push({ y: a.y, f: () => this.drawAgent(a) });
// drawAgent, after `const pc = ...`:
    // another player (net/folkview.ts): never drawn plainer, their name in the players' colour behind a mark
    const mate = !al && isPlayerRef(ag.id);
// `plainBody(…, !!pc || this.hl > 0)` -> `!!pc || mate || this.hl > 0`; `advTagShows(…, !!pc)` -> `!!pc || mate`
// `const rg = …` -> `const rg = al ? undefined : (this.roleGlyph(a.id) ?? (mate ? { t: '❖', c: PLAYER_NAME } : undefined));`
// in nameTag(…): `pc ?? ADV_NAME` -> `pc ?? (mate ? PLAYER_NAME : ADV_NAME)`; `pc ? -150 : 0` -> `pc || mate ? -150 : 0`
```
Shot: two players side by side on a local realm (3D, `?2d`, phone): each sees the other walk, with the mark by the name.

**Nobody touches**: `server/realmws.ts`, `server/seats.ts`, `server/auth.ts` (the seats branch; no need there), `src/game/save.ts`,
`src/game/state.ts`, released migrations, `package.json`, the kernel files' shapes (`folkkit.ts`; `wire.ts`, `realmview.ts`,
`game.ts` are done). `server/realm.ts` changes only where §7 says: the seats branch is rebased in.

## 10. Gate (qa-tester, then the morning)
1. Simhash `01db52c185ff4f9231f4851a8f3d45ffde274237`, core `98775d57314816ffea689d683b4eb420e626b75a`.
2. `npx vitest run` the five r2live files, `pop2scale`, `server-realm`, `server-realmws`, `server-realmops`, `server-s36*`,
   `s36b-*`, `realm2harness`, `realmconfig`; then the full suite on GitHub.
3. `r2livebench`: tick p95 < 10 ms and p99 < 25 ms, 4 players; a view < 25 kB/s; wealth before = after, to the hundredth.
   Longest tick with a save under way: report it; over 120 ms: raise `SAVE_EVERY_S` to 180.
4. A soak of an hour (server on port 0, `realmsoak`): 0 errors in the log, `status().folk.errors` 0, heap flat.
5. Shots at the capital and on the first road, 3D, `?2d`, phone: people walk, none in a wall, names readable, no page error.
6. A chat read of 100 lines: none names a closed thing; each has its sim event (the gate reads the call sites, not the tone).
**Riskiest rule**: never paid twice, never lost over a restart. Tests: `r2live-bodies` "a live fighter…", `server-r2live`
"a restart keeps them" and "a player joins, trades…".

## 11. Risks, and lines for the roadmap
- The state document's save (1.6-2 MB) is a hitch of tens of ms once a minute. R2.8's shards are the cure. Eased since:
  it went over the state three times (into text, back into a copy, into text again); now once, straight into the text that
  is written (`realmText`, `JsonDoc`): 49 ms -> 20 ms on a 2.1 MB document (loaded PC), the file the same. That pass is one
  moment of the realm, so it cannot be cut in slices without the shards: the agents (the bulk) in some 8 documents of their
  own, one written every few seconds, each with the `seq` of its moment, and a load that takes the realm's `seq` as the truth
  for what crosses between them (orders, gold in escrow).
- Trade is by courier: an adventurer's orders reach the book wherever they are (as offline). Later: at a counter only.
- Levels run 1-68 from the first day (as solo): no pace governor. Players near the start meet the low ones: `company`.
- [ ] R2-live 2: adventurers' parties, with players too. [ ] Rifts and bosses at their lairs. [ ] Season turns and feasts.
- [ ] Hubs beyond the capital as homes, once they have a market or factor. [ ] A richer profile card on the page.
- [ ] Other players: their card on a click, the outlined plate and its legend (server-s3.md §4.1, S3.13a).
- [ ] Guilds between players: joining another player's guild, their charters (one per guild), invitations per player.

## 12. Review (2026-12-22, after wave 3)
**Interpretations accepted**: the place is chosen for the act (a realm with nothing of the kind: idle); a fight goes by the
spawners' levels and ignores the district's band; only a live arrival trades at once (the coarse step trades for all).
**Changed**: seconds paid by real blows and nodes come off the next coarse step (`Folk.paid`; a step that fell just after
the work booked those minutes again); crafters stand on any walkable tile within 3 of the bench (all stood on one); the gathering skill lists are
`sim.ts`'s own; `Folk.settle()` (from `startFolk`, before anyone joins) reads the districts and puts everyone online out
on an errand up to 15 minutes old, so the first player meets a realm at work, not a crowd leaving one square.
**"The player" of the sim, with several of them** (the realm's beat acts as the keeper, who is nobody):
| Where | Effect found | Now |
|---|---|---|
| `Guilds.xpBoost` | the bonus was right (it goes by ref); contest points of a player paid while another acts counted from level 0 | by ref |
| `Guilds.nameOf`, `totalLevels` | a player was `?` and level 0 in the realm's own lines, and a player's guild too weak to be joined | any player in the game; a leader who is away by the founder's name |
| `completeQuest` | a player's share was **not paid** when an adventurer (or a friend) did the last deed | `credit` by ref, by mail when away |
| `Feuds.start`, `offerLeft` | a player-led guild's bank was **staked without its leader's yes** | offered to that leader; none between two players' guilds |
| guild talk, quest and feud notices | said to nobody | to each player of the guild (`Guilds.told`) |
| the one guild invitation | never reached anyone; the panel promised it | closed, the panel says to found one |
| charters (one per realm) | never drawn up (`playerGuild` of nobody), shown nowhere | closed until they are kept per guild |
Contracts, needs, bonds, contests and the noticeboard go by ref since S3.5: nothing found.
**Mutations**: 36 single-rule ones over what loses or duplicates value, the closings and privacy: 32 killed at once; three
survivors got tests (who trades on arrival, near or far; what never runs in the boot's catch-up); one is left and harmless
(`liveStep` returning early for a body that just died: the next second gives it a new errand, at home, with nothing in hand).
**Measured** (`scripts/r2livebench.ts`, a real host, every chunk warm, 339 adventurers, 138 online, 50 live, 4 players
walking, 10 minutes): tick mean 1.38, p95 2.04, p99 2.59, max 20 ms; the four views 1.7 ms a send (p99 7.2), 6.4 to
11.7 kB/s a player, 0.23 MB a snapshot; a save under way holds the loop 40 ms at most (document 2.1 MB); wealth before
and after a restart the same to the hundredth.

## 13. A realm of many (after v0.217)
`folk` 800: a new realm begins with 800, arrivals fill it to 1,000 (a quarter more, as before). One that has fewer grows the
same way: an arrival every 5 to 12 minutes (every 10 to 25 once it has 800), six in ten of them seasoned; about seven an
hour, 340 to 800 in three days of running. Nobody is made at once, nobody goes before their time.

Measured with `scripts/folkbench.ts` (four players: the town, the crossroads, two grounds; 8 in the evening; a busy PC, so ±30 %).
| | 320, before | 1,000, before | 1,000, now |
|---|---|---|---|
| Online | 146 | 395 | 417 |
| Tick, mean / p95 / worst (ms) | 1.6 / 2.5 / 17 | 2.4 / 3.6 / 94 | 2.1 / 3.3 / 50 |
| Four views, mean / p95 (ms) | 1.9 / 6.7 | 3.2 / 15 | 2.7 / 12 |
| Heap (MB); boot (s) | 131; 14 | 245; 18 | 204; 18 |
| Save: longest stop (ms); size (MB; packed) | 45; 2.1; 0.5 | 149; 5.7; 1.4 | 118; 5.7; 1.4 |
| A page: first message, packed (kB); then (kB/s) | 68; 4-12 | 125; 6-13 | 125; 6-13 |
| Within 48 tiles in the town; on the screen | 23; 11 | 79; 36 | 42; 20 |
| ...at the crossroads; on the first ground | 14; 6 | 16; 16 | 17; 11 |
| Goods at 2.5 x their worth or more / under 0.42 / between | 59 / 32 / 25 | 63 / 34 / 28 | 32 / 41 / 39 |
| Unfilled bids, at base worth (g) | 503,000 | 1,404,000 | 857,000 |
| Bid for and never sold | 15 goods | 13 | 6 |
| Traded a head and hour (g) | 4,900 | 5,200 | 4,900 |
| Gold in / out a head and hour, the market's tax left out | 2,290 / 590 | 2,220 / 570 | 2,230 / 640 |

- **The town has room** for 48 errands at once (`folk.ts` `TOWN_ROOM`), those on their way included. Whoever comes after
  crafts or rests beside an open road that suits their level, clear of every hub (`wayside`), or goes out again in place of
  a walk to the market (their coarse step trades all the same). The shares of fight, craft and gather do not move.
- **Hands go where goods are dear** (`sim.ts`, only with `folk`; the solo game does not move by a byte): what they gather
  (`gatherSkill`, for the step and the body both), their time in the rows and on trap lines, the beasts they hunt
  (`dropPull`) by their own belief over the good's worth, to the power 1.5; three crafts in four are ones that pay.
- **Nobody bids for what the realm does not have** (`absentGoods`): heartstones, sigils, embers, horns, gifts for gatherings,
  other seasons' finds, and what is made of them. Smiths still buy a few warden splinters and carve sigils for players.
  A system that opens here (delves, world bosses, gatherings, seasons) takes its goods out of that set.
- The gear board holds a quarter as many pieces as there are adventurers (160 at least).
- The save is put into words once (`storage.ts` `Worded`), not copied, read back and written again.
- **Left**: gold in is still two to three times gold out (tax counted) while purses are young (upkeep, 4 % an hour over 500 g, closes it
  at some 30,000 g for each one online); beast gold is six tenths of what comes in. Low logs, shards and cinders still go to the store by the thousand: they
  need a use. The top brews and glowfish stay at their ceiling: few are of that level.
