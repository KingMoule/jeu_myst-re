# Home server (owner decision, 2026-12-16)

The owner will run a computer at home, on 24/7, as the game's server: storage moves off the browser, the realm keeps
living while players are away, friends can join. It replaces the Cloudflare plan (option A). Build it in stages; each
stage ships something useful on its own. Order: the phase 0 foundations in docs/SCALING.md first (bounded state,
budget tests and a DOM-free core, crowd rendering), then S1.

## Fresh start (owner decision, 2026-12-16)
The server launches with **no data carried over**: no import of solo saves or characters, a new start for everyone.
The owner will give directions for this restart: record them in "Restart directions" below (in the owner's words,
translated to English) as soon as they arrive, and build the server's first realm to follow them. Until the launch,
the browser solo game keeps its saves and its compatibility rules unless those directions say otherwise. The server's
own save format starts at its launch: no migrations from older saves are needed there.

### Restart directions (owner, 2026-12-16, translated)
1. "Now that we have a good base and room on the server, we restart everything but MUCH bigger, around x100 for the
   size of the map and the number of bots."
2. "We still want a good density of bots around the real players."
3. "The simulated bots must follow the players' pace: no level-110 bots while players are level 6. It is fine for them
   to get ahead, but not too far."
4. "Work the map so it is not just concentric rings of difficulty. Look at how the maps of WoW or OSRS are made for
   inspiration." (Inspiration only: study how those worlds are structured, copy nothing: no names, places, shapes,
   lore or mechanics. The critics panel's editor checks this.)

### More directions (owner, 2026-12-18, translated)
> "It would be nice if the different systems / game loops were linked to each other."
> "For the bots: add a lot more chat text in the chat, and make the party system functional."

What they mean for the plan: map2.md ties the loops together on the map (each region feeds several loops, needs pull
people along routes, hubs where loops meet); population2.md makes adventurers the glue between loops (cross-loop
needs and goals), makes the chat much busier and more varied (still only from real sim events, with per-area caps),
and makes the player's party with adventurers really work (audit + design), with a "now" subset for the current game.

### Map direction restated (owner, 2026-12-19, translated)
> "For the map, we said we would start from zero to make a map that looks like a *real* world, a bit more organic,
> instead of concentric circles."

What it means: Map 2.0 is a new map from zero, not today's map enlarged. Geography comes first and reads like a real
place (coasts with bays and capes, long ridges, rivers running downhill through valleys to lakes and the sea, marshes in
basins, biomes following elevation and moisture); region borders follow rivers, ridges, coasts and forest edges; no
concentric layout and no radial difficulty anywhere (bands follow routes and geography). R1.1 ships a map image and a
critic judges "does this look like a real, organic world?" before R1.2.

### Quests (owner, 2026-12-19, translated)
> "We'll also put a team of agents on adding quests (and a questbook) after the intro quests. Some must be
> complicated, with clear clues in the description; others must be complicated and multi-step, and link the
> different systems."

What it means: a quest engine and a Questbook that open after the guided goals, riddles whose clues are fair and
solvable, chains whose every step crosses a different system, and rotating notices that adventurers also chase. It
works in the solo game now and in Realm 2.0 (per-player quest state, quests gated by the places a realm has). Spec and
tickets Q1a-Q10: `docs/design/quests.md`.

## Realm 2.0: what the directions mean (the Producer's reading)
- **Scale**: the server's realm is ~10x wider and taller than today's 200x200 map (~2000x2000 tiles, ~100x the area)
  and holds ~100x today's population cap (~16,000 adventurers). Sizes live in a `RealmConfig`; the solo browser game
  keeps today's config and keeps working.
- **Density**: adventurers gather where real players are and where their level fits: around each player there are at
  least as many adventurers as today. Measured by a test (adventurers within N tiles of each player).
- **Simulation level of detail**: full simulation near players (what they can see and meet), a coarse simulation
  elsewhere (travel along roads, gathering and fighting by rates, trade through aggregate orders), dormant when
  offline. Budget tests with 16,000 adventurers on the server tick.
- **Pacing**: the realm starts from zero for everyone, adventurers included (a spread of low levels, no veterans). A
  pace governor ties adventurers' progress to the real players': a bounded lead over the leading active players (the
  game designer sets the margin, e.g. a few levels early on, a share of the level later), never a level 110 next to
  a level 6. Gear, materials and market tiers follow the same ceiling.
- **Map 2.0, regions instead of rings** (principles drawn from how large online and old-school RPG worlds are laid
  out, not their content):
  - several regions with their own biome, identity, settlements and story, split by natural barriers (ranges,
    rivers, sea, chasms) crossed at passes, bridges, fords and ferries, often guarded;
  - several starting areas and many hubs (a capital, towns, villages, camps) instead of one central town;
  - difficulty follows routes and pockets: level bands laid along branching paths, two or more places per band,
    dangerous pockets inside calm regions (a cave, a ruined keep) and calm valleys inside dangerous ones, a lawless
    frontier with the best rewards;
  - resources by biome and terrain (ore in the mountains, timber in forests, fish by water), tiered within each biome;
  - a travel network: roads and signposts, fast travel unlocked by visiting, shortcuts unlocked by skills or deeds;
  - landmarks and secrets everywhere, caves and dungeons under the surface, a world map that reads at a glance.
- **Tech**: the world is generated in two passes, a macro layout (regions, barriers, roads, hubs, level bands) then
  chunks (e.g. 64x64 tiles) generated lazily and deterministically from the seed; hierarchical pathfinding (a graph of
  chunks and roads, then local A*); clients load the chunks around them. Today's generator takes ~0.36 s for 200x200:
  a whole 2000x2000 map generated at once would take tens of seconds, hence chunks. Adventurer state must be compact
  (target < 3 kB each: 16,000 of them in under ~50 MB).

## Two machines (owner decision, 2026-12-16)
The owner will **first run the server on the current PC** (the one that runs the local dev sessions: Windows 10, the
Vite dev server on port 5173, Claude Code) **to test it**, and **once everything works, move it to another computer**
that will be dedicated to serving the game **and a few other things** of the owner's. What that asks of S1:
- **Portable from day one**: every path comes from one config (data folder, build folder, port, backup target), no
  machine-specific path in code; the server and its scripts run on Windows (the test PC) and must also run on the
  final machine (its OS is not known yet: ask the owner when the move comes; keep scripts cross-platform, Node
  scripts rather than shell-only ones).
- **A testing mode on the dev PC**: started and stopped on demand (`npm run server`, no service installed at boot
  unless the owner asks), its own port (default 8787, configurable, never 5173 or 80/443), its own data folder outside
  the repo, light on CPU and memory while the owner plays and develops on the same PC. The tunnel is optional while
  testing (localhost first, then a tunnel for a friend's test).
- **A move procedure**: `server/move` (or a documented checklist in `server/README.md`): stop cleanly (save), export
  the data folder with a manifest and checksums, install on the new machine (Node, Git, `server/setup`), import and
  verify the checksums, re-point the tunnel (same public address if the tunnel allows it, so invite links keep
  working), then retire the test install. A dry run of the export/import belongs in the tests.
- **Sharing the final machine**: the game server must coexist with the owner's other services: no exclusive ports,
  a dedicated unprivileged account, bounded memory and disk (budget tests, backup retention), and it never assumes
  it owns the machine (no system-wide changes beyond its own service).
- **Owner setup** below happens twice: a light setup on the current PC for the tests (a local session with the owner
  is the easiest), then the full setup (service at boot, updater, nightly backups) on the final machine.

## Principles
- **The solo game keeps working**: the GitHub Pages build stays a browser-only game. Nothing on the server is required
  to play solo, and a server outage never blocks the solo game.
- **One codebase**: `src/game` (the realm core) runs in the browser and in Node, unchanged. Server code lives in
  `server/`, built with `vite build --ssr` into `dist-server/` and run with plain `node`. Server-only dependencies are
  allowed but kept minimal (`ws` for WebSockets); the client bundle still has Three.js as its only runtime dependency.
- **The server is the source of truth for anything it stores.** The browser keeps only the player's key and caches.
- **Spoiler-free toward the owner**: the status page, issue titles and anything they might read show numbers and
  generic words only; game data travels encoded (the `HMR1:` format of player reports).
- **Secure by default**: no open ports at home, a dedicated unprivileged account, every write needs a valid key, input
  validated and rate-limited.

## Architecture
The technical spec (modules, config, routes, the `/ws` protocol, storage, operations, the S1 tickets):
`docs/design/server-s1.md`.
- **Machine**: first the owner's current PC for testing (Windows 10), then a dedicated computer shared with a few of
  the owner's other services (see "Two machines"); 8 GB RAM, SSD, Ethernet preferred, Node 24 LTS, Git.
- **Same origin**: the server serves the client build (`dist/`), `/api/*` (HTTP JSON) and `/ws` (WebSocket). Client
  and server versions therefore always match. The client is in server mode when it is loaded from the server (the
  server adds a `hm-server` meta tag to `index.html`, so both serve the same `dist/`); the GitHub Pages build stays
  solo. The server listens on loopback only, port 8787 by default.
- **Reaching it**: a tunnel provides the public HTTPS address and TLS without opening router ports: Tailscale Funnel
  preferred (stable `*.ts.net` name, no domain to buy), Cloudflare Tunnel with a domain as the alternative.
- **Identity**: invite links carry a secret player key (the owner's admin key creates invites); the key rides in the
  link's fragment (`#k=`, never sent to a server or a log), is moved into local storage on first load and sent as a
  header; the server stores only key hashes. No passwords.
- **Storage**: start with files (gzip JSON, write to a temp file then rename, keep the last N versions per player and
  per realm); move to `node:sqlite` only if files become a bottleneck. Nightly backup of the data folder, 14 days kept,
  optionally copied to a second disk or a cloud folder.
- **Updates**: a pull-based updater, never a GitHub self-hosted runner (public repo: forks could run code at home).
  Every 5 minutes: if `origin/main` moved and that commit's deploy workflow succeeded, fetch, `npm ci`, build into a
  new folder, stop the server cleanly (it saves first), switch, start, health-check, and roll back to the previous
  build if the check fails.
- **Seeing it from the dev loop** (cloud sessions cannot reach the house): `/status` (version, uptime, realms, players
  online, tick cost); server errors and player reports are forwarded as GitHub issues (generic titles, encoded bodies,
  labels `server-report` / `player-report`) with a fine-grained token stored only on the server (issues: write on this
  repo). `scripts/report.ts` decodes both. Players need no GitHub account.

## Stages
Order: phase 0 foundations (docs/SCALING.md) -> S1 -> pre-production of Realm 2.0 (specs and critics, can run beside
S1) -> R1/R2 -> S2 -> S3 -> launch (fresh start).
- **S1, the server itself** (1-2 nights): serves the client, `/api`, `/ws`; invite keys; data folder with atomic gzip
  writes, versions and nightly backups; reports and play data from players, forwarded as encoded GitHub issues;
  `/status`; the pull-based updater with rollback; `server/setup`. The client's solo mode is untouched.
- **Pre-production**: specs for Map 2.0 (world-builder + game-designer: `docs/design/map2.md`) and Population 2.0
  (game-designer + engine-programmer: level of detail, pace governor, density: `docs/design/population2.md`), each
  through the critics panel (the editor checks that nothing is copied).
- **R1, Map 2.0**: `RealmConfig`, the macro layout and chunked generation, hierarchical pathfinding, chunk loading in
  the client (3D and 2D), the world map UI for a big world. Solo config unchanged.
- **R2, Population 2.0**: compact adventurers, simulation level of detail, the pace governor, density, budget tests at
  16,000 adventurers.
- **S2, the realm runs on the server**: the authoritative `Game` in Node with the big config; the client becomes a
  view (intents up, nearby state down, interpolation, its own movement predicted); one player at a time first.
- **S3, the shared realm**: `Game` supports several players (players map; what is `g.p` today becomes the acting
  player's context; per-player actions, paths and targets; adventurers react to every player; market owners by
  player id); interest management per player; the critics panel on what players see (each other, trading, chat).
- **Launch**: a fresh start for everyone (no data carried over), then **S4, growth**: more players, bigger
  population within budget tests on the server hardware, zones split across processes if ever needed.

## S2.1: the realm in the server (behind a flag)
- **Flag**: `"realm": true` in the config file or `HM_REALM=1`; **off by default** (the owner's test server runs
  without it and never loads the game code). `server/realm.ts`, loaded only when the flag is on.
- **Boot**: after the server listens (health checks and `/status` answer meanwhile, `realm.state: booting` with the
  chunks warmed so far): the realm's saved state, the plan in that state (~1 s), every chunk's record and portals in
  ~50 ms slices (~6-9 s), then one `Game` on the Realm 2.0 map (`realm2Realm()`) over a `RealmGameWorld` that keeps
  every chunk (no byte budget). The log says `realm realm2: ready in N s (...)` with the heap and rss.
- **Tick**: 20 Hz on the server's clock (`REALM_HZ`), late steps beyond 10 dropped, not replayed. The awake area
  follows the players' positions (`RealmGameWorld.interest`); with nobody in, nothing is awake (the realm's time still
  runs: timers come due). Budgets: path intents (`walk`) are planned and refined piece by piece until `PATH_BUDGET_MS`
  (4 ms) is spent, the rest wait a tick; cold chunks are made one a tick beyond the ones under the players.
- **`/status`**: `tick` becomes the realm's (`hz`, `meanMs`, `p50Ms`, `p95Ms`, `maxMs`, `overruns`, `ticks`,
  `dropped`, `awakeChunks`, `monsters`) and a `realm` block appears (state, boot, chunks, players, realm time, saves,
  paths). Numbers and fixed words only.
- **Persistence** (storage's atomic gzip writes): `realms/<id>/state` (woven lands, built works, lit beacons; regional
  elites' and camps' timers keyed by the realm's own ids; the rng; the realm's `GameState` without a player: ruins,
  cairns, places, the clock) and `realms/<id>/players/<pid>` (the character and its position). Every 60 s, before a
  backup, on a player leaving and on close. Versions `v` with `REALM_MIGRATIONS` / `PLAYER_MIGRATIONS`; a newer
  document is refused (the realm stays `failed`, the file untouched).
- **Run it**: `npm run build && npm run server:build`, then `HM_REALM=1 node --max-old-space-size=512
  dist-server/main.js` (another port: `HM_PORT`). Headless: `npx vite-node scripts/realmhost.ts [--minutes 5]` boots,
  walks a character down the road, prints the tick cost, memory and a restart check.
- **Not yet**: the view protocol over `/ws` (S2.2), several players (S3: `RealmHost` keeps a players map; `Game.p` is
  the one acting player for now, see the TODOs in `server/realm.ts`).

### Before the realm is switched on
**Before the realm is switched on** (S3.6a, once per server): stop the server and copy its whole data folder somewhere safe: `npm run server:move -- export <new empty folder>`. That copy holds the admin key: keep it private.
Then switch the realm on. If the folder holds a realm from an earlier version, its first start turns it into the new format (version 2); this is one-way: an older build refuses it, and goes on only with that copy. The old realm
documents also stay in `realms/<id>/v1/`; never delete them. The first start is right when the log says `realm realm2: ready`. If it says `failed to boot`, nobody can play in the realm but the saved files are left as they were:
start once more; if it comes back, put the copy back (`npm run server:move -- import <that folder> --force`: the present folder is moved aside, not deleted) or ask for help with the log. While the server runs, copy the data
only with `npm run server:backup`, never by hand: a hand copy can hold two moments.

**Crofts** (since vNEXT, S3.5b): going back to a build older than this one drops every player's croft at its first save, so copy the data folder first (`npm run server:move -- export <new empty folder>`).

**Turning it on**: the owner puts `"realm": true` in `<home>/hollowmarch-server/config.json` and restarts the server.
Starting takes about ten seconds, and a page already open waits for it (3 minutes at most). From then on an invite link
opens the realm; the old game stays at `?realm=off`. `"folk"` (or `HM_FOLK`) sets how many adventurers live in the
realm: 320 by default, 0 (none) to 400.

## S2.2: one player plays the server's realm (behind the same flag)
As built at S2.2. Since vNEXT: 16 players, and the server's page opens the realm without `?realm=server` (`?realm=off`: the
page's own game).
- **Without the flag nothing changes**: no `upgrade` handler, `/ws` and `/api/session` stay 404s, the client never
  leaves solo or S1 server mode. With it, `server/realmws.ts` (lazy, like the realm) adds both.
- **Transport**: `server/wsock.ts`, our own RFC 6455 subset on Node built-ins (no `ws` dependency: no install, nothing
  for the updater's `npm ci` to fetch): text frames, fragments, ping/pong, close; incoming messages over 16 kB close
  the socket (1009), as do more than 64 fragments; unmasked or binary frames and empty non-final continuations close it
  (1002), invalid UTF-8 too (1007); a client 1 MB behind is dropped, ping every 15 s, 45 s of silence drops, a socket
  without `hello` in 10 s is closed. `resync` (a whole snapshot) 1/s burst 3, `ping` 2/s burst 5. Swapping in `ws` later only touches `wsock.ts`.
- **Joining**: `POST /api/session` (the invite key in `X-HM-Key`) gives a one-use ticket valid 30 s; `/ws?t=<ticket>`;
  `hello { proto, build }` -> `welcome` + `snap`, or `bye { reason }`: `update`, `proto`, `full` (S2: one player),
  `starting`, `elsewhere` (the same player's newer tab wins), `bad`. A closed socket leaves the realm (saved).
- **Intents up** (`src/game/realm/wire.ts`, `{ t, s, d }`): `walk {x,y}`, `atk {id}`, `gather {x,y}`, `loot {id}`,
  `use {x,y}` (station, ruin, place, warren, fire: `Game.useSite`), `ab {i}`, `item {slot}`, `quaff`, `eat`, `stop`,
  `ping`, `resync`. Shape-checked, 20 a second (burst 40; beyond: dropped and counted), then `RealmHost.intent`: the
  acting player only, targets alive and within 48 tiles, only consumables from the player's own bags; cooldowns,
  levels and reach are the Game's own checks. Each gets `ack { s, ok, err? }`. Never a client number taken as state.
- **State down**: a `ViewEncoder` per socket after every second tick (10 Hz): `me` (position, health, pace, the
  path ahead, action, cooldowns; the character's changed fields, bags slot by slot, after its events), monsters within
  48 tiles (kept to 56) as `add` (kind, look, def overrides, behaviour state) and flat masked `u` updates with
  positions as 1/16-tile changes (beyond 20 tiles every other send), loot, events (floaters, effects, projectiles,
  chat, toasts, sfx, level-ups, the station opened), sites (plan state, camps held, ruins, places, works) and node
  charges. Keyframes every 5 s (`kf`: every monster's absolute position and health, all loot).
- **The client** (`?realm=server`, dev only, on the server's page with a key): `src/net/realmclient.ts` (ticket,
  socket, reconnect 1-30 s with a fresh snapshot) and `src/net/realmview.ts` (`RealmView` keeps the server's state;
  `bindGame` makes a local chunked `Game` its view: world from the seed and the server's plan state, streamed as in
  `?realm=big`; monsters drawn 100 ms behind between two server positions; the player's walk predicted along the
  confirmed path and pulled to the server's spot, snapped beyond 1.5 tiles; clicks, keys, abilities and consumables
  sent as intents). Nothing saved in the browser.
- **A server that stops and starts again**: the page says that the realm is restarting (`bye { closing }`) and asks every 5 s
  at most, after two minutes every 30 s ("still away"), for as long as it is open. A server of another build answers `update`
  (or `proto`): the page opens that build by itself (`src/net/newbuild.ts`), once no box with text in it, focused
  or not, was typed in less than 30 s ago and `/api/health` answers; an unsent chat line and an open report cross the reload in session storage
  (`src/net/typed.ts`, never an invite key). A page that has not joined yet waits the same way: every 2 s, after two minutes every 30 s; one whose own
  code did not all arrive is opened again when the server answers. The page never leaves the same build twice before a page has joined (session storage `hollowmarch.server.left`): if the
  server serves a page of another build than its own, the page stays and asks for a reload by hand. A tab told `elsewhere` stays.
- **Numbers** (one player, warm: none, gate road at combat 30, ~1,200 monsters awake, 240-280 in view): 8.9 kB/s
  walking, 10.8 kB/s fighting; tick mean 0.8 ms, p95 1.1 ms; sending 0.2 ms a tick on average. Built server end to
  end in a headless browser: 2-8 kB/s, no page errors. `node scripts/realmshot.mjs --url ... --key ...`.
- **Not yet** (S2.3, below): the panels' operations through the server; the realm's GameState mirrored; live plan
  changes; a path predicted at the click; several players (S3).

## S2.3: the panels through the server (behind the same flag)
- **Ops** (`src/game/ops.ts`): every state-changing action the panels take is a named op with typed arguments: crafting
  (`craftStart`; stopping is the `stop` intent, `Game.stopAction`), the vendor (`buyFromVendor`, `sellToVendor`,
  `sellCommonGear`, `playerRepairAll`, `sellToCollector`), gear (`equip`, `unequip`, `eat`, `drink`), the bags
  (`sortBags`, `destroySlot`), the vault (`stashDeposit`, `stashWithdraw`, `stashDepositMats`, `stashSort`,
  `renameStashTab`, `buyStashTab`), the Trading Post (`marketBuy`, `marketSell`, `cancelMyOrder`, `listGear`,
  `delistMine`, `buyGearListing`, `claimMailbox`), and the other systems' player actions (attunements, titles,
  contracts and needs hand-ins, gatherings, festival offers and flourishes, enchanting, the factor, barter, caravans,
  the field, the curio shelf and storehouse, the works' blocks, the talisman re-carve). The panels' inline mutations
  moved into `src/game/playerops.ts` (same changes in the same order in the solo game). Solo: `act(g, op, ...)` is a
  plain call and the Game methods are untouched (simhash unchanged).
- **The client adapter**: `bindGame` gives the Game a `remoteOp` (the ops travel as `op { o, a, x }`) and replaces the
  Game methods that are ops on its instance, so the panels call `g.equip(i)` and `act(g, 'marketBuy', ...)` as always.
  The panel gets the op's "on its way" answer at once (`sent`); the outcome comes with the server's patch and events.
  Ops pending show a small "Sending…" mark after 250 ms; a refusal is a toast (the game's own words when it said why).
  Not in the realm yet (`solo`): a delve and inviting allies (refused on the client with a word).
- **The guard**: the character the game shows is a copy of the server's; whatever changes it without the server (a
  panel not routed yet) is put back within a second (`GUARD_EVERY`) and at once after a refusal, counted in
  `stats().reverted`. The client's `checkGoals` is a no-op (the server pays goals).
- **The server** (`RealmHost.op`): the acting player only; the op's name and argument shapes (`opArgs`: bag and vault
  slots in range, ids, positive prices and quantities, enums); `x` (what the bag and vault slots held when the client
  sent it: an item's uid or `m:<mat>`) must still be true, else `moved`; the station within reach where the op needs
  one (`at`: vendor, vault, market, runestone, 4.5 tiles); then the Game's own checks (gold, levels, recipes, the
  crafting station, bags full). Acked `{ s, ok, err?, msg? }`: `range`, `gone`, `gold`, `missing`, `moved`, `bad`,
  `solo`, `said` (the game toasted why), `refused` (nothing changed), and the function's own codes. Ops share the
  intents' bucket (20/s, burst 40). Ops are applied one at a time on the authoritative state, so a burst of duplicates
  spends once; a socket that left (or was replaced by a newer tab) is not in the realm (`not_in`).
- **Mirror** (`gs`, wire.ts `ViewSources`): the realm's GameState the panels read, by key, sent when it changes, at most
  once a second (`MIRROR_EVERY`): `season`, `worldBoss`, `market` (book, listings, mailbox, history), `contracts`,
  `rift`, `realm2` (the explored mask). A snapshot carries all of it and the last 40 chat lines (`ch`). TODO(S3): the
  mailbox and the mask per player; the market's history grows with R2's adventurers (send a window then).
- **Live plan changes**: the plan state in `w.plan` (woven lands, built works, lit beacons) is applied to the client's
  own world (`applyPlan`: works built, the woven set, beacons, the walk mask); the page redraws the terrain
  (`Renderer.dropTerrain`, `World3D.dropTerrain`).
- **Predicted click**: a walk click within 40 tiles starts at once along a path planned on the client
  (`PREDICT_TILES`); the usual corrections wait for the server's path (`PREDICT_WAIT`, 1.2 s), which then takes over.
- **Names**: a new character needs one: `hello { name }`, checked on the server (`checkName`: 2-16 letters, digits,
  spaces, `-`, `_`, with a letter; unique in the realm, case-insensitive: `realms/<id>/names`); else `bye { reason:
  'name', why: name | short | chars | taken }` and the page asks (the name modal with the reason), then connects
  again. A known character keeps theirs.
- **Explored mask**: `GameState.realm2.explored` is the character's: saved in their player document (`explored`), put on
  the Game when they join, taken off when they leave (the realm document never keeps it), mirrored to the client.
- **Numbers**: see the DEVLOG entry. `tests/server-realmops.test.ts`. `scripts/realmshot.mjs` answers the name
  prompt, crafts what it gathered and places and cancels a sell order through the panels' buttons.
- **Not yet**: the realm has no vendor station yet (vendor ops answer `range`); several players (S3). (The
  homestead's, guild's and party's panels: S2.4, below.)

## S2.4: the homestead's, guild's and party's panels through the server (behind the same flag)
Spec: `docs/design/s24-ops.md`. Solo never changes (`act` is a plain call; simhash unchanged; no save change).
- **Ops by family** (`src/game/ops.ts`; the new ones run on the same functions the panels called before): the croft
  (`homeClaim`, `homeRest`, `homeBuild`, `homeUpgrade`, `homeStoreAll`, `homeTake`, `homeHang`, `homeTakeDown`,
  `homeCart`, `homeSow`, `homeSowAll`, `homeHarvest`, `homeHarvestAll`, `homeStock`, `homePrice`, `homeUnstall`,
  `homeHive`, `homeHoney`, `homeCoop`, `homeEggs`, `homeDecor`, `homeDecorMove`); the guild (`guildFound`,
  `guildAccept`, `guildDecline`, `guildLeave`, `guildBuild`, `guildDonate`, `guildDeliver`, `guildWager`); the party
  (`partyAccept`, `partyDecline`, `partyLeave`, `partyInvite`, `partyAsk`, `partyKick`, `partyLead`).
- **`near`**: an op can name where the player must stand beyond the stations of `at` (`OpDef.near`, `opAt`). The
  croft's ops (and `storeMat`, `swapWall`) need the player at their croft. The realm's map has no croft yet, so they
  answer `range` there until S3.5 brings each player's homestead.
- **The `mat` argument kind**: a material id this build knows (own property of the material table), so a hostile id
  such as `constructor` never reaches a homestead table. Struct, upgrade and decoration ids and hall lines are enums
  made from the data.
- **Guild founding and joining are `solo`** in the realm (`guildFound`, `guildAccept`): the realm's guilds know the
  player only as the seat `'player'`, whoever sits in it, and the membership is saved in the realm's document, so a
  guild founded by one player would pass to the next who joins. S3.2 (a ref per character) turns `solo` off. The
  other guild ops are real: with the seat in no guild the game refuses them.
- **Mirror**: `guilds` (the realm's guilds, like `market`; the client rebuilds its `Guilds` indexes on arrival) and
  `social` (`src/game/socialview.ts`: the player's party frame view and make-up, the party offer as the invite card
  shows it, the guild tab's names and total levels). The client has no adventurers of its own before S3, so the
  server sends these worked out. A change of the party or of its offer raises the client's `party` and `partyInvite`
  events. The homestead is not mirrored (there is none in the realm).
- **The seat is freed** when its player changes (`freeSeat`, `RealmHost.swapPlayer`): out of its party, the party
  and guild offers made to it dropped. Parties are runtime only, so nothing is saved.
- **The ack rule** (`runOp`): an answer `said` while the game toasted nothing becomes `refused`, keeping its `msg`, so
  the client toasts the game's words (before, a `msg` kept it `said` and the client showed nothing).
- **Tests**: `tests/server-realmops.test.ts` (12), `tests/s24-*.test.ts` (shapes, refusals, done cases and parity with
  the panels' old calls, op by op).

## Owner setup (when S1 is ready)
The Producer guides the owner in French, process only: the computer, Node and Git, a tunnel account, one setup script
(`server/setup`) that installs the service, the updater and the backups. Easiest: Claude installed on that computer,
so a local session does the setup with them.
