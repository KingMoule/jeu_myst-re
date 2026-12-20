# S2.4: the homestead's, guild's and party's panels as server ops

Roadmap: docs/ROADMAP.md "S2.4", first clause only (homestead, guild, party). Out of scope: the vendor station in the
realm's hubs, the market's history window, binary frames. Builds on S2.3 (docs/SERVER.md "S2.3": `src/game/ops.ts`,
`src/game/playerops.ts`, the client's `remoteOp`, the server's `RealmHost.op`; the `quest*` ops of v0.191.0 are the
closest worked example). Owner: gameplay-programmer (plan and review).

## Why
On the home server (`?realm=server`) these three panels still change the client's own state: the guard puts the
character back within a second, but the croft, the guilds and the parties the client changed stay changed locally, and
nothing reaches the server. After S2.4 every action of those panels is a named op that the server checks and runs on
its Game, and the panels read the server's state back (the guilds, and a small "social view": the party, its offer).

## Decisions (read these first)
1. **Solo never changes.** Every panel calls `act(g, op, ...)`, a plain call in the solo game (same function, same
   order, same events). No sim, economy or save change: simhash core `fdf3b886`, default `dbe55701`, solo world
   `db97bceb` stay. No `GameState` shape change, no `SAVE_VERSION` bump. `game.ts` is not touched.
2. **The croft needs the player at the croft** (`OpDef.near = nearCroft`, checked by the server with `at` in `opAt`).
   The realm's map has no croft yet (src/game/realm/harness.ts `croft: null`), so every `home*` op (and `storeMat`,
   `swapWall`) answers `range` in the realm until S3.5 brings each player's homestead. That is intended.
3. **Guild founding and joining are `solo` in the realm** (`guildFound`, `guildAccept`): the realm's guilds know the
   player as the seat `'player'`, whoever sits in it, and the membership is saved in the realm's document, so a guild
   founded by one player would pass to the next who joins. S3.2 (a ref per character) flips `solo` off. The other guild
   ops are real ops (in the realm they answer the game's own refusal: the seat is in no guild).
4. **The seat is freed when its player changes** (`freeSeat` in `RealmHost.swapPlayer`): it leaves its party and drops
   the party and guild offers made to it. Parties are runtime only, so nothing is saved.
5. **The server's ack rule** (server/realm.ts `runOp`): an `ok()` that answers `'said'` while the game toasted
   nothing becomes `refused`, *keeping* `msg` (before: a `msg` kept it `said`, so the client showed nothing). The
   client then toasts the game's words. `buyFromVendor`'s `said` (it toasts) is unchanged.
6. **What the client reads in the realm**: the realm's `guilds` (mirrored like `market`; the client's `Guilds` indexes
   rebuilt on arrival), and `social` (src/game/socialview.ts): the player's party frame view + make-up, the party offer
   as the invite card shows it, names and total levels for the guild tab. The client has no adventurers of its own
   (they are not on the wire before S3), so the server sends these already worked out. The homestead is not mirrored
   (there is none in the realm: S3.5).
7. **New argument kind `mat`**: a material id this build knows (`hasOwnProperty` on `MAT`), so a hostile `constructor`
   can never reach a homestead table. Struct, upgrade, decoration ids and hall lines are `enum:` kinds made from the
   data (`oneOf`).

## Build plan

### §0 The skeleton (committed, do not redo)
- `src/game/ops.ts`: `OpDef.near`, `opAt` checks it, the `mat` kind, helpers `said`, `errText`, `partyAns`,
  `PARTY_SENT`, `oneOf`; **every** S2.4 op registered (tables below); `storeMat`/`swapWall` got `near: nearCroft`.
- `src/game/socialops.ts` (complete): `partyAccept`, `partyDecline`, `guildAccept`, `guildDecline`, `guildLeave`,
  `freeSeat`.
- `src/game/socialview.ts`: types `InviteView` (moved from ui/partyapi.ts), `PartyMirror`, `SocialView`; `socialOf`,
  `setSocial`, `inviteView` complete; `socialView`, `applySocial` stubs (W1.5).
- `src/game/guilds.ts`: `reindex()` public.
- `server/realm.ts`: `mirrorState` sends `guilds` and `social`; `swapPlayer` calls `freeSeat`; the ack rule (Decision 5).
- `src/net/realmview.ts`: `guilds` in `MIRRORED`; after a mirror, `g.sim.guilds.reindex()` and `applySocial`.
- `src/ui/partyapi.ts`: `InviteView` re-exported from the game module; `leave()` routed (worked example).
- `src/ui/homestead.ts`: `#hs-claim` routed (worked example). `src/ui/guildui.ts`: `[data-gdon]` routed (worked example).
- Tests: `tests/s24-opcheck.ts` (helpers `serverCheck`, `verdict`, `parity`), and one worked test per file:
  `s24-homestead-ops` (homeClaim), `s24-guild-ops` (guildDonate), `s24-party-ops` (partyLeave),
  `s24-social-mirror` (inviteView); `it.todo` for the rest, including 3 in `tests/server-realmops.test.ts`.

### §1 Homestead ops (all `near: nearCroft`; run on the croft functions of src/game/homestead.ts)
`ok: said` means: truthy answer = done; else `'said'` (the function toasts its reason; if it did not, the server
answers `refused`). `nowMs` is never an argument: the server's own clock is used.

| op | args | runs | ok | sent | panel call it replaces (src/ui/homestead.ts) |
|---|---|---|---|---|---|
| homeClaim | — | `claimCroft(g)` | said | true | `#hs-claim` (done) |
| homeRest | — | `homefire(g)` | said | true | `#hs-rest` |
| homeBuild | struct id (enum) | `build(g, id)` | said | true | `[data-build]` |
| homeUpgrade | upgrade id (enum) | `buildUpgrade(g, id)` | said | true | `[data-upgrade]` |
| homeStoreAll | — | `storeAll(g)` | said | 0 | `#hs-storeall` |
| homeTake | mat, all | `takeMat(g, id, n)` (null = Infinity) | said | 0 | `[data-take]`: `act(g, 'homeTake', id, n ? +n : Infinity)` |
| homeHang | mat | `hangRack(g, raw)` | said | 0 | `[data-hang]` |
| homeTakeDown | — | `takeDown(g)` | said | 0 | `#hs-take` |
| homeCart | — | `sendToPost(g)` | sold+listed > 0, else said | `{sold:0,listed:0,gold:0}` | `#hs-cart` |
| homeSow | idx, mat | `sowBed(g, i, seed)` | said | true | `[data-sow]` |
| homeSowAll | mat | `sowAll(g, seed)` | said | 0 | `[data-sowall]` |
| homeHarvest | idx | `harvestBed(g, i)` | said | 0 | `[data-harvest]` |
| homeHarvestAll | — | `harvestGarden(g)` | said | 0 | `#hs-harvest` |
| homeStock | mat | `stockStall(g, id)` | said | 0 | `[data-stock]` |
| homePrice | price | `setStallPrice(g, p)` | said | true | `[data-price]`: computes the new price as today, then `act(g, 'homePrice', price)` |
| homeUnstall | — | `clearStall(g)` | said | 0 | `#hs-unstall` |
| homeHive | — | `setupHive(g)` | said | true | `#hs-hive` |
| homeHoney | — | `takeHoney(g)` | said | 0 | `#hs-honey` |
| homeCoop | — | `buildCoop(g)` | said | true | `#hs-coop` |
| homeEggs | — | `collectEggs(g)` | said | 0 | `#hs-eggs` |
| homeDecor | decor id (enum), idx | `placeDecor(g, id, pad)` | said | true | `[data-decor]` |
| homeDecorMove | idx, idx | `moveDecor(g, from, to)` | said | true | `[data-decmove]`: `act(g, 'homeDecorMove', pad, to) && (pad = to)` |

Untouched in the panel: `#hs-barter` (opens the barter window; its trades are S2.3's `barterBuy`/`barterSell`), the
tab buttons, `[data-wallpick]`, `[data-decpad]`, and the S2.3 ops already routed (`swapWall`, `setOnShelf`,
`takeFromShelf`). Drop the imports that become unused (tsconfig has `noUnusedLocals`).

### §2 Guild and party ops
Guild (src/ui/guildui.ts; `G = g.sim.guilds`):

| op | args | runs | answer | sent | solo | panel call it replaces |
|---|---|---|---|---|---|---|
| guildFound | text | `G.found(name)` | errText | null | yes | `go()`: `const err = act(g, 'guildFound', input.value)` |
| guildAccept | — | `guildAccept(g)` | truthy | true | yes | invite card `[data-a]` |
| guildDecline | — | `guildDecline(g)` | truthy | true | | invite card `[data-d]` |
| guildLeave | — | `guildLeave(g)` | truthy | true | | `[data-gleave]` |
| guildBuild | ring\|loft\|bench\|coffer | `G.playerBuild(line)` | errText | null | | `[data-ghall]`: `const err = act(g, 'guildBuild', line)` |
| guildDonate | qty | `G.donate(n)` | truthy | true | | `[data-gdon]` (done) |
| guildDeliver | — | `G.charters.deliver()` | truthy | 0 | | `[data-gcdeliver]` |
| guildWager | — | `G.feuds.acceptWager()` | errText | null | | `[data-gwager]`: `const err = act(g, 'guildWager')` |

`errText`: null = done; a string = `'said'` with the string as `msg` (these do not toast, so the server answers
`refused` + msg and the client toasts it). In the solo game the panel keeps showing the returned words inline, as
today. In `mountGuildUI` the invite card's handlers become `act(g, 'guildAccept')` / `act(g, 'guildDecline')`; the
`G()` reads (`G().invite`) stay.

Party (src/ui/partyapi.ts `PartyApi`; core `P = g.sim.parties`; every answer is a `PartyResult`, `partyAns`: ok = done,
else `'said'` with `reason` as msg; sent `PARTY_SENT` = `{ ok: true, reason: '', code: 'ok' }`):

| op | args | runs | PartyApi method |
|---|---|---|---|
| partyAccept | — | `partyAccept(g)` | `accept()` |
| partyDecline | — | `partyDecline(g)` | `decline()` |
| partyLeave | — | `P.leave('player')` | `leave()` (done) |
| partyInvite | id | `P.inviteAgent(id, 'player')` | `inviteAgent(id)` |
| partyAsk | idx | `P.askToJoin(partyId, 'player')` | `askToJoin(partyId)` |
| partyKick | id | `P.kick(ref, 'player')` | `kick(ref)` |
| partyLead | id | `P.setLeader(ref, 'player')` | `setLeader(ref)` |

### §3 The social view (src/game/socialview.ts)
§3.1 `socialView(g)` (server side; called by `mirrorState` about once a second while a player acts). Exactly:
```ts
const P = g.sim.parties, G = g.sim.guilds;
const v = P.view('player'), pp = P.playerParty;
const party = v && pp ? { ...v, need: pp.need ?? null, balanced: !!pp.balanced } : null;
const names: Record<string, string> = {}, levels: Record<string, number> = {};
for (const gd of G.list) {
  if (gd.leader !== 'player') names[gd.leader] = G.nameOf(gd.leader);
  levels[gd.id] = G.totalLevels(gd);
}
const mine = G.playerGuild;
if (mine) for (const m of mine.members) if (m !== 'player') names[m] = G.nameOf(m);
return { party, invite: inviteView(g), names, levels };
```
No other fields. It allocates (once a second, beside the market's JSON): fine; never call it per frame.

§3.2 `applySocial(g, raw)` (client side; called by realmview's `mirror()` whenever `gs` arrives). Rules:
- `raw` that is not a plain object (null, an array, a number) forgets the view: `setSocial(g, null)`. Otherwise keep it
  (`setSocial(g, raw as SocialView)`); no deeper validation (it comes from our own server).
- Compare with the previous view of that Game (keep the last one: `socialOf(g)` before setting): `partyKey` =
  `JSON.stringify(view?.party ?? null)`, `inviteKey` = `invite ? \`${invite.fromRef}@${invite.expires}\` : ''`.
- If the invite key changed to a non-empty one: `g.emit('partyInvite', inv.from, inv.size, inv.role, inv.goal,
  inv.fromRef, inv.expires)` (the server's own argument order, parties.ts `sendInvite`).
- If the party key or the invite key changed: `g.emit('party')`. Return true in that case, false otherwise.

§3.3 `src/game/guilds.ts` (two methods, nothing else):
- `nameOf(ref)`: `'player'` → the player's name; else the adventurer's name; else, when `socialOf(this.g)` has an own
  property `ref` in `names` (`Object.prototype.hasOwnProperty.call`), that name; else `'?'`.
- `totalLevels(gd)`: when `socialOf(this.g)?.levels` has an own property `gd.id`, return it; else today's count.
In the solo game and on the server `socialOf` is undefined: both behave exactly as before.

### §4 PartyApi (src/ui/partyapi.ts) and the party frame (src/ui/partyui.ts)
- `view()`: `const m = socialOf(this.g); return m ? m.party : this.core.view('player');`
- `invite()`: `m ? m.invite : inviteView(this.g)` (the old body moved to the game module: delete it here).
- New `comp(): { need: PartyRole | null; balanced: boolean }`: from `m.party` when there is a mirror (null/false
  without a party), else from `this.core.playerParty` (null/false without one).
- `accept`, `decline`, `inviteAgent`, `askToJoin`, `kick`, `setLeader`: `return act(this.g, '<op>', ...)` (§2 table).
- `groupOf` stays on the core (adventurer cards are unreachable in the realm before S3).
- partyui.ts, the goal line: `const p = g.sim.parties.playerParty!;` becomes `const p = api.comp();` (the next lines
  read `p.need` and `p.balanced` unchanged). Nothing else in partyui.ts.

### §5 Tests (headless, `HM_TEST_WORKERS=2 npx vitest run <your files>`; never the full suite, never port 8787)
Helpers in `tests/s24-opcheck.ts`: `serverCheck(g, op, rawArgs)` → the args as the server takes them, or
`'bad' | 'range' | 'solo'`; `verdict(op, ret)` → `{ err, msg? }` as the server reads a return (before its toast
rule); `parity(make, op, args, direct)` → `act` on one Game and the old call on a twin: same answer, same `GameState`.
Every op gets, in its family's file: (a) a good shape accepted and at least two bad shapes refused (wrong type, extra
argument; for `mat`: `'constructor'` and an unknown id; for enums: an unknown word); (b) for `home*`: `range` from town
(`croftGame({ at: false })`); (c) one done case with the state change asserted and `verdict` `{ err: null }`; (d) one
refused case with its verdict (`said`, `refused`, or `said` + the words as `msg`); (e) `parity` with the panel's old
call. Copy the worked example of the file. To reach a state (a smokehouse, a ripe bed, combs, a stall, a guild with
a bank, a party), set it up with the module's own functions or by writing the save fields directly (see
tests/homestead*.test.ts, tests/guilds*.test.ts, tests/partyui.test.ts for the existing set-ups); never edit
src/ to make a test pass: hand back instead.

### §6 End-to-end through the server (tests/server-realmops.test.ts, the existing realm and client)
Fill the three `it.todo` and extend the existing "after leaving" test. Use the file's `ask`, `flow`, `same`; a mirror
goes out every 10 sends, so wait with `await flow(24)` before reading mirrored state.
- Croft: `ask(() => act(cg, 'homeClaim'))` → `{ ok: false, err: 'range' }`; `cg.remoteOp!('homeBuild', ['castle'])` →
  `err: 'bad'`; `host.game.s.homestead` undefined; `same()`.
- Guild: `act(cg, 'guildFound', 'Test Hall')` is not sent (no answer comes: call it directly, not through `ask`); a
  toast with `REFUSAL.solo` is seen on `cg` (`cg.on('toast', ...)`), the server has no player guild. Then
  `ask(() => act(cg, 'guildDonate', 100))` → `{ ok: false, err: 'refused' }`; `ask(() => act(cg, 'guildBuild',
  'ring'))` → `{ ok: false, err: 'refused', msg: 'You are not in a guild.' }`. Mirror: add an adventurer on the server
  (`host.game.sim.addAgent(30)`), set `host.game.s.guilds = { list: [{ id: 'g_t', name: 'Test Wardens', tag: 'TW',
  color: '#88aacc', ethos: 'warband', founded: 0, founder: a.id, leader: a.id, members: [a.id], bank: 500, renown: 0
  }], nextId: 2 }`, `await flow(24)`: `cg.s.guilds.list[0].name` is 'Test Wardens', `cg.sim.guilds.nameOf(a.id)` is
  `a.name`, `cg.sim.guilds.guildOf(a.id)?.id` is 'g_t', `cg.sim.guilds.totalLevels(...)` equals the server's.
  Afterwards remove that guild from the server (`host.game.s.guilds.list = []`) so later tests start clean.
- Party: an online adventurer by the player on the server (`addAgent(20)`, `host.game.sim.setOnline(a, true)`,
  position 1-2 tiles from `host.game.p`, `toggleAt = now + 99999`, `task = { kind: 'fight', until: now + 9999 }` as
  tests/partyui.test.ts `fighters` does), `host.game.sim.parties.sendInvite(a)`, `await flow(24)`; with
  `const api = new PartyApi(cg)`: `api.invite()` matches `{ fromRef: a.id, from: a.name }`;
  `ask(() => api.accept())` ok, the server's `playerParty.members` contains `a.id`; after `flow(24)`, `api.view()`'s
  member refs equal the server's `view('player')` refs. Accepting a lone adventurer's offer makes a pair *they* lead
  (`create([a.id, 'player'])`), so: `ask(() => api.setLeader(a.id))` → `{ ok: false, err: 'refused', msg: 'Only the
  party leader can do that.' }`; hand the lead to the player on the server (`P.setLeader('player', a.id)`); then
  `ask(() => api.setLeader(a.id))` ok and `a.id` leads on the server; `ask(() => api.kick(a.id))` → `{ ok: false,
  err: 'refused', msg: 'Only the party leader can do that.' }`;
  `ask(() => api.leave())` ok, the server's `playerParty` null, after `flow(24)` `api.view()` null.
- Seat: in the existing "after leaving" test, before `client.close()`, put the seat in a party on the server (an
  adventurer as above, `sendInvite(a)` then `host.game.sim.parties.acceptInvite()` is true), then set two offers by
  hand: `host.game.sim.parties.invite = { party: null, from: a.id, goal: 'Hunting', expires: host.game.now + 30 }` and
  `host.game.sim.guilds.invite = { guild: <a Guild object like the one above>, expires: host.game.now + 90 }`; after
  `expect(host.player).toBeNull()`: `playerParty` null, `parties.invite` null, `guilds.invite` null. Delete the
  fourth `it.todo` (it lives there now).
Also update docs/SERVER.md: an "S2.4" block after "S2.3" (the ops by family, `near`, the `mat` kind, the solo guild
pair and why, the mirror's `guilds` and `social`, the seat freed, the ack rule), and drop the homestead/guild/party
part of S2.3's "Not yet" line. No game content details beyond what SERVER.md already names.

### §7 Acceptance
- `npm run typecheck` and `npm run build` pass; `HM_TEST_WORKERS=2 npx vitest run --changed origin/main` green.
- Every `it.todo` of the six files filled (none left); every op in §1-§2 has shape, refusal, done and parity coverage.
- `npx vite-node scripts/simhash.ts` (and `--core`, and the solo world) unchanged: fdf3b886 / dbe55701 / db97bceb.
- `git grep -n "claimCroft(g)\|homefire(g)\|G.found(\|G.leave()\|this.core.kick\|this.core.acceptInvite" src/ui` finds
  nothing (every panel action goes through `act`).
- The realm test shows: croft ops `range`, guild founding not sent, party offer → accept → lead → leave through the
  server with both sides agreeing, the seat freed on leave.

## Swarm tickets
Wave 1 (parallel; no shared file): W1.1-W1.5. Wave 2 (after W1 is committed): W2.1. All `builder` (sonnet); no
`data-clerk` ticket (no data rows or text banks). Texts in the PLAN report; the same here for reference:

```
Swarm ticket s24-ops-W1.1 · builder
Worktree: C:\dev\wt-s24-ops (shared: no commit) · Plan: docs/design/s24-ops.md "Build plan" §1, §5
Files (only these): src/ui/homestead.ts, tests/s24-homestead-ops.test.ts
Do: route every handler of bindHomestead in the §1 table through act (copy `#hs-claim`); drop unused imports. Fill
the 7 it.todo of tests/s24-homestead-ops.test.ts (homeRest, homeBuild, homeUpgrade, homeStoreAll+homeTake,
homeHang+homeTakeDown, homeCart, storeMat/swapWall range) per §5, copying the worked test 'homeClaim'.
Tests: tests/s24-homestead-ops.test.ts · Done when: no it.todo left there; `npx tsc --noEmit` clean; that file green
with HM_TEST_WORKERS=2; no `homestead` function is called directly from bindHomestead except through act.
```
```
Swarm ticket s24-ops-W1.2 · builder
Worktree: C:\dev\wt-s24-ops (shared: no commit) · Plan: docs/design/s24-ops.md "Build plan" §1, §5
Files (only these): tests/s24-homestead-yard.test.ts
Do: fill its 8 it.todo (homeSow, homeSowAll, homeHarvest+homeHarvestAll, homeStock+homePrice, homeUnstall,
homeHive+homeHoney, homeCoop+homeEggs, homeDecor+homeDecorMove) per §5; copy tests/s24-homestead-ops.test.ts
'homeClaim' and its croftGame helper (copy it into this file; do not import across test files except s24-opcheck).
Set-ups as in tests/homestead2-5.test.ts. Tests: that file · Done when: no it.todo left; file green with
HM_TEST_WORKERS=2; `npx tsc --noEmit` clean.
```
```
Swarm ticket s24-ops-W1.3 · builder
Worktree: C:\dev\wt-s24-ops (shared: no commit) · Plan: docs/design/s24-ops.md "Build plan" §2 (guild table), §5
Files (only these): src/ui/guildui.ts, tests/s24-guild-ops.test.ts
Do: route bindGuilds' and mountGuildUI's guild actions through act per the §2 guild table (copy `[data-gdon]`);
inline error display unchanged. Fill the 5 it.todo of tests/s24-guild-ops.test.ts per §5 (copy 'guildDonate');
guildFound/guildAccept: serverCheck gives 'solo', and the solo act behaviour + parity are still tested.
Tests: tests/s24-guild-ops.test.ts · Done when: no it.todo left; file green (HM_TEST_WORKERS=2); `npx tsc --noEmit`
clean; guildui.ts calls no Guilds/Charters/Feuds mutator except through act.
```
```
Swarm ticket s24-ops-W1.4 · builder
Worktree: C:\dev\wt-s24-ops (shared: no commit) · Plan: docs/design/s24-ops.md "Build plan" §2 (party table), §4, §5
Files (only these): src/ui/partyapi.ts, src/ui/partyui.ts, tests/s24-party-ops.test.ts
Do: PartyApi per §4 (view/invite/comp read `socialOf`, actions through act: copy `leave()`); the one partyui.ts line
in §4. Fill the 4 it.todo of tests/s24-party-ops.test.ts per §5 (copy 'partyLeave'); the mirror cases use
`setSocial(g, {...})` from src/game/socialview.ts with a hand-made SocialView (do not depend on socialView()).
Tests: tests/s24-party-ops.test.ts, and tests/partyui.test.ts must stay green · Done when: no it.todo left; both
files green (HM_TEST_WORKERS=2); `npx tsc --noEmit` clean.
```
```
Swarm ticket s24-ops-W1.5 · builder
Worktree: C:\dev\wt-s24-ops (shared: no commit) · Plan: docs/design/s24-ops.md "Build plan" §3, §5
Files (only these): src/game/socialview.ts, src/game/guilds.ts, tests/s24-social-mirror.test.ts
Do: socialView (§3.1, exactly that code) and applySocial (§3.2) replacing the stubs; in guilds.ts only nameOf and
totalLevels per §3.3 (import socialOf). Fill the 5 it.todo of tests/s24-social-mirror.test.ts (copy 'inviteView';
guilds: found one with g.sim.guilds.found after g.p.gold = 1e5, or catchUp like tests/guilds.test.ts; events: count
with g.on).
Tests: tests/s24-social-mirror.test.ts, and tests/guilds.test.ts, guilds2, guilds3 must stay green · Done when: no
it.todo left; those files green (HM_TEST_WORKERS=2); `npx tsc --noEmit` clean.
```
```
Swarm ticket s24-ops-W2.1 · builder
Worktree: C:\dev\wt-s24-ops (shared: no commit) · Plan: docs/design/s24-ops.md "Build plan" §6
Files (only these): tests/server-realmops.test.ts, docs/SERVER.md
Do: fill the three S2.4 it.todo and extend the "after leaving" test per §6 (delete the fourth it.todo); the SERVER.md
S2.4 block per §6. If the adventurer leaves the party or goes offline during ticks even with fighters()' settings,
hand back with the failing assertion (do not change src/).
Tests: HM_TEST_WORKERS=2 npx vitest run tests/server-realmops.test.ts (only that file; never port 8787) · Done when:
no it.todo left in that file; the file green twice in a row; `npm run typecheck` clean.
```

## Risks for the review
- The ack rule change (Decision 5) affects released ops with `msg` (`sponsorGathering`, `playerGive`, `playerOffer`,
  `weaveFlourish`, `playerEnchant`): when they refuse without a toast, the client now toasts their words (before:
  nothing). Intended, but watch for a double toast where a function both toasts and returns the same words.
- `social` is resent about once a second while a party member's health changes; `guilds` whenever any guild's renown
  or contest points move. Both are small next to `market` (~5 kB guilds at 160 adventurers); at R2 scale (16k) the
  guild list grows: if `/status` bytes per player jump, send the player's guild and the standings only (S3).
- Party refusals that the core toasts itself (an adventurer's answer) arrive as the forwarded toast; those it does not
  toast come as the ack's `msg`: check no action shows the same words twice in the realm.
- Existing `id` arguments of S2.3 ops that index content tables (`setOnShelf`, `plant`, `storeMat`, ...) still accept
  `constructor`-like ids: a follow-up should move them to `mat`/enum kinds (out of this ticket's scope).
