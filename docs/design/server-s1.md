# Home server S1: technical spec (engine-programmer, 2026-12-18)

The build plan for the home server's first stage, and the decisions S2 and S3 depend on. The plan and the owner's
decisions are in `docs/SERVER.md` ("Two machines", "Fresh start", "Restart directions"); this spec refines it and
wins where they differ on technical detail. Every S1 ticket below is a night-sized slice.

Ground rules that every ticket keeps:
- **Node built-ins only in S1** (`node:http`, `fs`, `path`, `zlib`, `crypto`, `child_process`, `os`). `ws` arrives
  with S2 (the only planned server dependency; see the open questions). The client bundle never changes because of
  the server except where a ticket says "client".
- **The solo game is untouched**: the GitHub Pages build is the same `dist/` and stays solo.
- **Portable**: Windows 10 (the test PC) now, an unknown OS later. Every path comes from the config; scripts are Node
  (`.ts` built into `dist-server/`), never shell-only.
- **Spoiler-free** outputs: `/status`, log lines and GitHub issue titles carry numbers and generic words only; game
  data travels encoded (`HMR1:`).

## 1. Module layout (`server/`)

Each module is a file (or a folder when it grows) with one job. Other modules use only the interface listed.

| Module | Job | Interface used by others | Ticket |
|---|---|---|---|
| `config.ts` | defaults < JSON file < env; validation | `loadConfig(opts) -> { config, file, warnings }`, `ServerConfig`, `isInside(parent, child)` | S1.0 |
| `app.ts` (http) | the `http.Server`, routing, headers, limits, start/stop lines | `startServer(config, { log, now, deps }) -> ServerApp { port, url, close(reason) }` | S1.0 |
| `static.ts` | serves `dist/`: MIME, SPA fallback, traversal guard, server-mode meta | `serveStatic(req, res, root, pathname)`, `resolveStatic(root, path)` | S1.0, S1.3 |
| `api.ts` | `/status`, `/api/*` routing table, JSON helpers, body reading | `sendJson`, `apiError(res, status, code)`, `readJson(req, limit)`, route table | S1.0+ |
| `limits.ts` | token buckets, body caps, connection caps | `bucket(key, cost) -> { ok, retryInS }` | S1.2 |
| `auth.ts` | admin key, player keys, invites, revoke | `authPlayer(req) -> Player \| null`, `isAdmin(req)`, `createInvite(label)`, `revoke(id)`, `rekey(id)` | S1.2 |
| `storage.ts` | atomic gzip JSON files, versions, data-folder lock | `writeDoc(rel, obj)`, `readDoc(rel) -> { doc, rev, from: 'current' \| 'version' }`, `lockData()` | S1.1 |
| `backup.ts` | nightly and pre-update backups, retention, manifests | `backupNow(reason) -> { dir, files, bytes }`, `scheduleBackups()` | S1.5 |
| `move.ts` (CLI) | export/import of the data folder for the machine move | `exportData(file)`, `importData(file, { dryRun })` | S1.5 |
| `reports.ts` | `/api/report`, outbox, GitHub forwarding, server errors | `enqueue(kind, payload)`, `startForwarder(token)` | S1.4 |
| `status.ts` | the `/status` body from every module's counters | `statusBody(ctx)`; modules expose `stats()` | S1.0, S1.6 |
| `log.ts` | one-line logs to stdout and a rotated file | `log(line)`, `logError(err)` | S1.6 |
| `run.ts` (supervisor) | starts the server child, restarts it, runs the updater | CLI only | S1.7 |
| `updater.ts` | pull, check CI, build, switch, health check, roll back | `checkForUpdate(runner) -> Outcome` (runner injected) | S1.7 |
| `setup.ts` (CLI) | first-time layout, config, admin key, service files | CLI only | S1.8 |
| `admin.ts` (CLI) | invites, revoke, list, via the local admin API | CLI only (`npm run server:admin -- invite "label"`) | S1.2 |
| `ws.ts` | `/ws` upgrade, envelope, handshake, sessions | S2 (section 9) | S2 |
| `realm.ts` | the authoritative `Game` in Node, tick loop, saves | S2 (section 10) | S2 |
| `main.ts` | entry: config, start, signals, IPC `shutdown` | — | S1.0 |

Tests start `startServer` in-process; anything slow or external (clock, GitHub, git, npm, the file system's failure
points) is injected through `deps` so tests never touch the network or the real home folder.

## 2. Config

One optional JSON file plus environment overrides (`server/config.ts`, built in S1.0):

| Key | Env | Default | Notes |
|---|---|---|---|
| `host` | `HM_HOST` | `127.0.0.1` | loopback only: the tunnel connects locally, no open port |
| `port` | `HM_PORT` | `8787` | 0 = any free port (tests); 80, 443 and 5173 are refused |
| `dataDir` | `HM_DATA_DIR` | `<home>/hollowmarch-server/data` | refused inside the app folder (updates replace it) |
| `buildDir` | `HM_BUILD_DIR` | `<app>/dist` | the client build served |
| `backupDir` | `HM_BACKUP_DIR` | `<home>/hollowmarch-server/backups` | refused inside the app folder |
| `backupKeep` | `HM_BACKUP_KEEP` | `14` | nightly backups kept |
| `saveVersionsKeep` | `HM_SAVE_KEEP` | `5` | previous versions kept per saved file |
| `publicUrl` | `HM_PUBLIC_URL` | empty | the tunnel's https address, used in invite links |

Added by later tickets (same rules): `mode` (`test` \| `service`, S1.6), `backupAt` (`"04:30"` local, S1.5),
`backupMirrorDir` (S1.5), `maxHeapMB` (512 test / 1536 service, S1.6), `diskBudgetMB` (5000, S1.6),
`trustProxy` (false, S1.2, done), `repo` (`KingMoule/jeu_myst-re`, S1.4/S1.7), `updateEveryMin` (5, S1.7).

- The file is `--config <path>`, else `HM_CONFIG`, else `<home>/hollowmarch-server/config.json` if it exists.
  Relative paths in the file are relative to the file; in the environment, to the working folder.
- `<home>` is `os.homedir()` of the account running the server; `<app>` is the folder holding `server/` or
  `dist-server/`. No other path appears in code.
- Unknown keys are warnings (a rolled-back build must start with a newer config); bad values are errors (exit 2).
- Secrets are never config values: they are files in `<dataDir>/secrets/` (section 5).

## 3. HTTP

### Same origin, and how the client knows it is on the server
One origin serves `dist/`, `/status`, `/api/*` and later `/ws`, so client and server always come from the same build.
The server (S1.3) inserts `<meta name="hm-server" content="1">` before `</head>` when it serves `index.html` (one
string insert, cached by the file's mtime). The client (`src/main.ts`, not `src/game`) is in server mode when that
meta tag is present: the GitHub Pages build serves the same `dist/` without it, so it stays solo with no build flag and
no extra request. `?solo` on the server's address forces solo mode (debugging).

### As built (S1.3, vNEXT): server mode and saves on the server
- **The tag**: every answer that is the build's root `index.html` (`/`, `/index.html`, SPA fallbacks) gets
  `<meta name="hm-server" content="1">` before `</head>` (`injectServerMeta`, cached by path, mtime and size;
  `Content-Length` matches; `no-cache`). The file on disk never carries it, so `dist/` on GitHub Pages stays solo.
- **The client** (`src/net/server.ts`, imported by `src/main.ts` only; `src/game` stays DOM-free):
  `connectServer(env)` returns null when the tag is absent (no request, no storage read, the address untouched) or
  with `?solo`. Otherwise a `#k=` part of the fragment is removed with `history.replaceState` (valid or not; other
  fragment parts stay) and a valid key goes to `localStorage['hollowmarch.server.key']`. `api()` sends `X-HM-Key`,
  `cache: no-store`, a 30 s timeout. The env (page, storage, fetch, clock, timers) is injected, so tests run without a
  browser.
- **The save document** `players/<id>`: `{ format: 1, savedAt, packed }`, its rev is the storage rev. `packed` holds
  the save's text as `unpackSave` reads it: the client sends the plain `saveJson` text (about 1.1 bytes a character on
  the wire, against 1.5 for the local UTF-16 packing), built once per save for both copies (`saveGame(s, sink)`).
  The server runs one save operation per player at a time (the rev check and the write never interleave), caches the
  current rev, answers 409 with `{ rev, savedAt }`, spends the save bucket (1 per 10 s, burst 2) before reading the
  body, and caps it at 4 MB. Replaced copies stay in `players/<id>.versions/` (`saveVersionsKeep`).
- **Which copy wins at load**: `localStorage['hollowmarch.server.sync'] = { rev }` records the server rev the local copy
  descends from (written with every local save). Server unreachable: the local copy (a notice; saves are retried on the
  usual cadence). 401: the local copy, saves stay on the device. No save yet (`rev: null`; not a 404, which a browser
  would log as a console error on every first visit): the local copy, sent with `baseRev: null`. Same
  rev and a newer local `savedAt`: the local copy (progress that never reached the server). Otherwise the server's
  copy (a newer rev written by another device beats an older lineage; a notice when the local copy looked newer).
  `savedAt` alone never decides across lineages: a forgotten tab keeps refreshing it without any progress.
- **While playing**: a copy goes at most every 10 s (the newest waits); a tab whose world time has not moved since the
  last copy taken sends nothing (hidden tabs). 409: this tab stops sending, keeps saving on the device (on its old
  lineage, so the next load takes the server's copy) and repeats a notice every minute. 401 and 413 stop with a
  notice; 429 waits `retryInS`; a network error gives one notice, and another when saving works again. Nothing is
  sent on `beforeunload` (a keepalive request caps bodies at 64 KB): the hidden-tab save covers most closes and the
  same-rev rule sends the rest at the next load.
- **Delete character** marks the sync record `wiped`: the next load starts a new character whose first save replaces
  the server's copy (kept as a version). Restoring a backup code saves locally on the current lineage, so it wins.
- Client bundle: +4.6 KB minified, +1.9 KB gzip.

### Static files (S1.0, done)
- GET and HEAD only (405 otherwise). MIME table in `static.ts`; unknown extensions are `application/octet-stream`;
  `X-Content-Type-Options: nosniff` everywhere.
- SPA-safe fallbacks: a path without an extension that is not a file gets `index.html` (app routes, invite links); a
  missing path with an extension is a plain 404, never HTML in place of a script. No build at all: 503 with a hint.
- Cache: `/assets/*` (Vite's hashed names) `public, max-age=31536000, immutable`; everything else `no-cache`, so an
  update reaches players on their next load.
- Traversal guard: decode once (400 on bad encoding or NUL), refuse any `..` segment and any `:` (drive letters,
  alternate data streams) with 403, refuse dotfiles and Windows device names (`con`, `nul`, `com1`...) with 404,
  resolve under the root and check containment, then `realpath` both and check again (symlinks). Only regular files.

### Routes and JSON shapes
Success bodies have `ok: true`; errors are `{ "ok": false, "error": "<code>", "retryInS"?: n }` with the HTTP status.
Every `/api` response is `application/json` and `Cache-Control: no-store`. Unknown `/api/*` (and `/ws` before S2):
404 `not_found`. Keys travel in headers: `X-HM-Key` (player), `X-HM-Admin` (admin).

| Route | Auth | Request | Response | Ticket |
|---|---|---|---|---|
| `GET /status` | none | — | see below | S1.0, S1.6 |
| `GET /api/health` | none | — | `{ ok: true }` | S1.0 |
| `GET /api/me` | player | — | `{ ok, player: { id, label, realm, createdAt } }` | S1.2 |
| `POST /api/admin/invites` | admin | `{ label: string }` (1-24 printable chars) | `{ ok, player: { id, label }, link }` | S1.2 |
| `GET /api/admin/players` | admin | — | `{ ok, players: [{ id, label, createdAt, revoked, lastSeenAgoS }] }` | S1.2 |
| `POST /api/admin/players/:id/revoke` | admin | — | `{ ok }` | S1.2 |
| `POST /api/admin/players/:id/rekey` | admin | — | `{ ok, link }` | S1.2 |
| `GET /api/save` | player | — | `{ ok, rev, savedAt, packed }` (all three `null`: no save yet) | S1.3 |
| `PUT /api/save` | player | `{ baseRev: number \| null, savedAt: number, packed: string }` | `{ ok, rev }`, 409 `conflict` with `{ rev, savedAt }` | S1.3 |
| `POST /api/report` | player | `{ kind: 'player-report' \| 'play-data' \| 'client-error', data: 'HMR1:...' }` (the note rides inside `data`) | 202 `{ ok, id }` | S1.4 |
| `POST /api/session` | player | — | `{ ok, ticket, expiresInS: 30 }` (one-use `/ws` ticket) | S2 |

`GET /status` (public, numbers only, `no-store`):
```json
{ "ok": true, "version": "0.161.0", "uptimeS": 3600, "memMB": { "rss": 61.2, "heapUsed": 22.0 },
  "state": "running", "players": { "total": 3, "online": 1 },
  "saves": { "lastAgoS": 42, "lastMs": 18, "failures": 0 },
  "backups": { "lastAgoS": 7200, "kept": 14 }, "disk": { "dataMB": 12.4, "backupsMB": 80.2 },
  "reports": { "queued": 0, "sentToday": 1 },
  "realms": 1, "tick": { "hz": 20, "p50Ms": 3.1, "p95Ms": 7.9, "overruns": 0 } }
```
S1.0 has the first four keys; each ticket adds its own block (`state` is `starting`, `catching-up`, `running` or
`stopping`; `tick` and `realms` come with S2). Labels and ids never appear in `/status`.

### Errors, limits and rate limiting
| Code | Status | When |
|---|---|---|
| `bad_request` | 400 | malformed JSON, failed validation (the response names the field, never echoes input) |
| `unauthorized` | 401 | missing, malformed, unknown or revoked key |
| `forbidden` | 403 | an admin call that carries a proxy header (S1.2) |
| `not_found` / `no_save` | 404 | unknown route or id / no save yet |
| `method_not_allowed` | 405 | with `Allow` |
| `conflict` | 409 | save `baseRev` is not the current rev (two devices) |
| `too_large` | 413 | body over the route's cap (checked on `Content-Length` and while streaming) |
| `unsupported_media` | 415 | a body that is not `application/json` |
| `rate_limited` | 429 | bucket empty, with `Retry-After` and `retryInS` |
| `internal` | 500 | logged with an id, details never sent |
| `unavailable` | 503 | `starting`, `catching-up` or `stopping` |

Limits (S1.0 has the first five): request target 2 KB (414); headers 10 s and 64 max; request 30 s; keep-alive 5 s;
256 connections. Bodies: 64 KB default, `/api/report` 512 KB, `/api/save` 4 MB (a packed save is well under 1 M chars
today). JSON is parsed only after the size check; validators are hand-written per route (types, lengths, ranges,
no extra keys).

Rate limiting (`limits.ts`, S1.2): token buckets in memory, keyed by player id after auth, else by client address
(behind the tunnel every request comes from loopback: with `trustProxy` the first `X-Forwarded-For` hop is used).
Defaults: API 5/s burst 20 per player; failed auth 10 per minute per address; admin 2/s; `PUT /api/save` 1 per 10 s
per player; reports 6 per hour per player and 50 per day in all; the whole server 200 requests/s (then 503).

## 4. The `/ws` protocol (design for S2 and S3, nothing built in S1)

- **Transport**: one WebSocket per tab at `/ws`, JSON text frames first (binary deltas only if measurements ask).
  Incoming messages over 16 KB close the socket (1009); a client whose outgoing buffer passes 1 MB is dropped
  (slow consumer). Heartbeat: the server pings every 15 s, closes after 45 s of silence; the client reconnects with
  backoff 1, 2, 4... 30 s and gets a fresh snapshot.
- **Auth without a key in the URL**: the client calls `POST /api/session` with `X-HM-Key`, then opens
  `/ws?t=<ticket>` (one use, 30 s). Browsers cannot set headers on a WebSocket; a ticket keeps the key out of URLs
  and logs.
- **Envelope**: `{ "t": "<type>", "s"?: seq, "d"?: payload }`. `t` is a short type name, `s` the client's sequence
  number on intents (acknowledged by the server).
- **Handshake**: client `hello { proto: 1, build: "<__APP_VERSION__>" }`; the server answers
  `welcome { proto, build, realm, playerId, tickHz, sendHz, serverTime, config: RealmConfig summary }` or
  `bye { reason }` and closes. Reasons: `update` (build differs: the client reloads the page, which brings the
  server's build: same origin), `proto`, `revoked`, `full`, `starting` (with `retryInS`), `elsewhere` (the same
  player opened another tab: the newest wins). Client and server builds must match exactly; `proto` exists for test
  clients and tools.
- **Intents up** (the client never sends state, only what the player wants; the server runs them through the same
  `Game` methods the UI calls today and validates range, cooldowns and ownership):
  `move { x, y }` (a target tile; the server paths), `act { kind, id }` (attack, gather, talk, open...),
  `op { name, args }` (craft, buy, sell, equip, list, vault... one name per existing UI action), `chat { text }`
  (280 chars), `ping { t }`. 20 intents/s, burst 40; over that they are dropped and counted.
  The server answers `ack { s, ok, err? }` (or folds acks into the next delta).
- **State down**: `snap { tick, me, ents, area, world }` on join and after a resync; then `delta { tick, base, me?,
  add?, upd?, del?, ev? }` at `sendHz`. `me` is the player's own full state (inventory, skills, quests) on snap and
  patches after; `ents` are entities in the player's area: compact arrays `[id, kind, x, y, look, state]`; `upd` sends
  only changed fields (`[id, mask, ...values]`); `ev` carries one-shot events (chat lines, hits, loot, effects).
  A client that misses a base asks `resync`.
- **Rates**: the realm ticks at 20 Hz (`dt` 0.05 s, configurable); deltas go out at 10 Hz. The client interpolates
  other entities 100 ms in the past and predicts its own walking along the path the server confirmed (snap back if
  the server's position differs by more than a tile).
- **Map**: chunks are deterministic from the seed and `RealmConfig` (R1), so the client generates the chunks it
  needs itself; the server only sends `tiles { cx, cy, changes }` for tiles that differ from generation (dug, built).
- **Interest management by area**: entities live in a spatial hash of cells (32x32 tiles). A player's area is the
  cells within a radius of ~48 tiles (about one zoomed-out screen plus a margin), with hysteresis (leave at +8) so
  edge entities do not flicker. Each send builds the area's set, diffs it with the last one sent (`add`/`del`) and
  sends changed fields only. Chat has its own scopes (say: area; zone; realm).
- **How many players one realm handles**: one realm is one Node process on one core. Design target: 16 players
  online at once, tested with 32 scripted clients; `maxPlayersOnline` (32) answers `bye full` beyond. Budget per
  player per send: ~100 entities in view x ~12 bytes of changes = ~1-2 KB, so ~15 KB/s per player and ~0.5 MB/s for
  32 players: well within a home upload. Server CPU per player: < 0.2 ms per send for the area diff. More than that
  is S4 (zones split across processes).

## 5. Identity (S1.2)

- **Admin key**: 32 random bytes, `hma_` + base64url, in `<dataDir>/secrets/admin.key` (created by `server/setup`, or
  at first start if missing and then printed once). Compared with `timingSafeEqual`. POSIX mode 0600; on Windows the
  data folder sits in the account's home, whose ACL already limits it. The admin CLI (`server/admin.ts`) reads it and
  calls the local admin API; admin calls that carry any `X-Forwarded-*` header (they came through the tunnel) are
  refused, so the admin API only works from the machine itself.
- **Player keys**: 32 random bytes, `hm1_` + 43 base64url characters, checked with `^hm1_[A-Za-z0-9_-]{43}$` before
  anything else. The server stores only `sha256(key)` (a leaked data folder or backup holds no usable key) and keeps
  a `Map<hash, player>` in memory.
- **Invite links** carry the key in the fragment: `https://<publicUrl>/#k=hm1_...`. A fragment is never sent to a
  server, never in a log, never in a `Referer` (and the server sends `Referrer-Policy: no-referrer` anyway).
- **First load** (client, server mode): a `#k=` in the address is checked against the pattern, stored in
  `localStorage['hollowmarch.server.key']` and removed from the address with `history.replaceState`. Every `/api` call
  sends it as `X-HM-Key`. The same link opened on a second device signs that device in too.
- **Revoke and rekey**: revoke marks `revokedAt`, drops the hash from the map and (S2) closes the player's sockets
  with `bye revoked`; rekey makes a new key and link for a lost or leaked link (the old one stops working).
- `players/index.json.gz`: `{ format: 1, players: [{ id: "p_<10 base32>", label, keyHash, realm: "main",
  createdAt, revokedAt?, lastSeenAt }] }`. Labels are for the admin only and never shown in `/status`.

### As built (S1.2, vNEXT)
**How the admin API tells the local admin from tunnelled traffic.** The tunnel (Tailscale Funnel or cloudflared)
runs on the same machine and connects to `127.0.0.1:<port>`, so on the public port a visitor from the internet and a
process on the machine look the same: both come from loopback. Headers cannot settle it alone: whether a tunnel adds
`X-Forwarded-For` (or keeps or rewrites `Host`) depends on the tunnel and its version, and a missing header proves
nothing. So the admin API is **not on the public port at all**: it listens on a separate local IPC endpoint, a named
pipe on Windows (`\\.\pipe\hollowmarch-admin-<16 hex of sha256(dataDir)>`) and a Unix socket elsewhere
(`<dataDir>/admin.sock`, mode 0600; in the temp folder when that path is too long for a socket). The tunnel forwards
TCP to one port and cannot reach a pipe or a socket, and the endpoint is derived from the data folder, so the CLI finds
it from the same config. Three layers:
1. Admin routes exist only on that endpoint, and it serves nothing else; on the public port they are plain 404
   `not_found`, even with the admin key.
2. An admin call carrying any proxy header (`X-Forwarded-*`, `Forwarded`, `Via`, `X-Real-IP`, `True-Client-IP`,
   `CF-*`, `Tailscale-*`, `X-Envoy-*`) is refused with 403 `forbidden`: only a local process relaying traffic could
   send one there.
3. The admin key in `X-HM-Admin` (sha256 digests compared with `timingSafeEqual`); failed tries spend the failed-auth
   bucket, admin calls are limited to 2/s (burst 5).
A Windows named pipe can be opened over SMB by an account with credentials on the machine: the admin key still
guards it, and the key file sits in the server account's home.

Other refinements:
- The admin key made at first start is **never printed**: the log names the file, and the CLI reads the file.
- Player keys: the in-memory map is keyed by `sha256(key)` (a lookup's timing tells nothing about the key), then the
  digests are compared with `timingSafeEqual`. Duplicate `X-HM-Key` headers (joined with a comma) fail the pattern.
- A failed key check spends the address's failed-auth bucket only (401, then 429 once empty): a valid key never waits
  behind someone else's bad keys, which matters because behind the tunnel every visitor shares the loopback address
  unless `trustProxy` is on. `trustProxy` (`HM_TRUST_PROXY`, `true`/`false`) only picks the address that anonymous
  limits use (first `X-Forwarded-For` hop); it never affects admin checks.
- `rekey` also lifts a revoke (the way back in). `lastSeenAt` changes in memory at most once a minute and is written
  with the next index write and at stop.
- `/status` gains `players: { total, online }`: players with a working key, and those seen in the last 5 minutes (S2:
  connected sockets). Numbers only.
- `readJson(req, limit)`: `application/json` (any charset) or 415; `Content-Length` over the cap is 413 before reading
  a byte; while streaming the count is checked again (413 with `Connection: close`, the rest is never read); JSON is
  parsed after that (400 `bad_request` with `field`). Route validators reject unknown keys.
- The whole public server: 200 requests/s, burst 400, then 503 `unavailable` with `Retry-After`.
- Admin CLI: `npm run server:admin -- invite "<label>" | players | revoke <id> | rekey <id>` (`dist-server/admin.js`,
  built with the server; shared code is emitted beside the entries so `config.ts` still finds the app folder).

## 6. Storage (S1.1)

```
<dataDir>/
  server.json              { format: 1, createdAt, realms: ["main"] }  data layout version
  server.lock              { pid, startedAt, host }: one server per data folder
  secrets/admin.key        secrets/github.token (optional)
  players/index.json.gz
  players/<id>.json.gz     per-player document (S1.3: the save; S3: the character in the shared realm)
  realms/<realmId>/realm.json.gz
  <any doc>.versions/<rev>.json.gz    the previous N versions of that doc
  reports/outbox/*.json    reports/failed/*.json
  logs/server-YYYY-MM-DD.log
  tmp/                     temp files (same volume, so rename is atomic)
```
- **Write** (`writeDoc`): `JSON.stringify` -> gzip (async `zlib.gzip`, off the event loop) -> write to
  `tmp/<name>.<pid>.<rand>` -> `fsync` -> copy the current file into `<doc>.versions/<rev>.json.gz` -> `rename` the
  temp file over the current one -> prune versions beyond `saveVersionsKeep`. The current file is never missing or
  half-written: a crash leaves either the old or the new one. On Windows `rename` can fail with `EPERM`/`EBUSY`
  while an antivirus or indexer holds the file: retry 10 times (20 ms doubling to 500 ms), then report.
- **Integrity**: gzip's CRC-32 and length catch a damaged file; each doc carries `{ format, rev, savedAt }`. On read,
  a doc that fails to gunzip or parse is skipped for the newest good version (logged, and filed as a server report).
  Checksums (sha256) belong to backups and exports, where files cross disks and machines.
- **Lock**: `server.lock` is created with `wx`; a lock whose pid is not alive is taken over. The test server and the
  service (or two terminals) never write the same folder.
- **Why files**: a few dozen documents written every minute or less; `node:sqlite` only if files become a
  bottleneck (SERVER.md).
- **As built (S1.1, vNEXT)**, refinements: a document is named without extension (`players/index`,
  `realms/main/realm`; lowercase segments matching `^[a-z0-9][a-z0-9_-]*(/[a-z0-9][a-z0-9_-]*)*$`, so no name holds
  a dot, `..` or `tmp/`); its file is `<name>.json.gz` and its versions `<name>.versions/<rev>.json.gz`. The file holds
  the envelope `{ format: 1, rev, savedAt, doc }` (the document keeps its own `format` inside `doc`). Writes to one
  document run one at a time in call order. A damaged current file is not kept as a version: the next write replaces
  it with a rev above every earlier one. `tmp/` is emptied at start once the lock is held. `server.json` with a newer
  `format` than the build reads stops the start (the S1.7 format guard's first half). The lock holds
  `{ pid, startedAt, host, id }`: a lock from another host (a copied or synced folder) is refused with a hint, an
  unreadable lock younger than 5 s is refused (another server is writing it), and `release()` removes only its own
  lock (`id`). Directory fsync after the rename where the OS allows it (not Windows). Interface:
  `openStorage({ dataDir, saveVersionsKeep }, deps) -> { readDoc, writeDoc, close, stats }`; `startServer` opens it
  first (a second server on the same folder fails before listening) and closes it last.

## 7. Backups, export and import (S1.5)

- **Nightly backup** at `backupAt` (local time) and **before every update**: flush pending saves, then copy the
  current files (not `.versions`, not `tmp`, not `secrets`) into `<backupDir>/<YYYY-MM-DD>T<HHmm>-<reason>/` with a
  `manifest.json` `{ format: 1, createdAt, version, files: [{ path, bytes, sha256 }] }`. Files are replaced only by
  rename, so a copy never reads half a file. Keep `backupKeep` nightly and the last 3 pre-update backups; copy to
  `backupMirrorDir` too when set (second disk or a synced folder). `npm run server:backup` takes one by hand.
- **Export** (`npm run server:move -- export <file>`; the server must be stopped: the lock is free): one `.hmx` file
  = the line `HMX1`, a JSON header line `{ format, createdAt, version, files: [{ path, bytes, sha256 }], sha256 }`,
  then the files' bytes in order. Secrets are not exported: the new machine's setup makes a new admin key and asks
  for the token again; player keys survive because only their hashes are data.
- **Import** (`... import <file> [--dry-run]`): check the magic, the header, every path against
  `^[a-z0-9][a-z0-9._-]*(/[a-z0-9][a-z0-9._-]*)*$` (no `..`, no absolute path, no backslash), every size and checksum,
  and the total; the dry run stops there and prints a summary (files, bytes, version). A real import needs an empty or
  absent data folder, writes into `<dataDir>.importing/` and renames it into place at the end.
- Tests: an export/import round trip in temp folders (byte-identical), a flipped byte, a truncated file, a path with
  `..`, and the dry run writing nothing.
- **As built (S1.5, vNEXT)**, refinements:
  - **Secrets travel with the move** (Producer, ticket 1218-4; this replaces "secrets are not exported" above): the
    export carries `secrets/admin.key` and `secrets/github.token`, so the admin CLI and the forwarder work on the new
    machine at once. The `.hmx` file is created with mode 0600, folder exports and imports write `secrets/` as 0700
    with 0600 files (POSIX; on Windows the account's home ACL applies), and the CLI says to carry the file privately
    and delete it after the import. Backups never hold secrets (they may be mirrored to a synced folder).
  - Modules: `backup.ts` (`backupNow(ctx, reason)` with reason `nightly` | `update` | `manual`: S1.7 calls
    `backupNow(ctx, 'update')`; `listData`, `listBackups`, `pruneBackups`, `nextRun`, `scheduleDaily`), `move.ts`
    (`exportData(dataDir, target, o)`, `importData(dataDir, src, { dryRun, force })`, `MoveError`), and one CLI entry
    `datacli.ts` (`npm run server:backup` = `datacli.js backup`, `npm run server:move -- export|import ...`).
  - One layout for a backup and a folder export: `manifest.json` (`{ format: 1, kind: 'backup' | 'export',
    createdAt, version, reason?, files }`) beside `data/<files>`. `export <target>` writes an `.hmx` file when the
    name ends in `.hmx`, else a folder (absent or empty). `import` takes either, so **restoring a backup is
    `server:move import <backup folder>`** (no secrets in it: the server makes a new admin key at start). The `.hmx`
    header is the manifest plus `sha256` of all file bytes in order; the file must be exactly header + files long
    (truncated or trailing bytes are refused). No extra gzip layer: the documents are already gzip.
  - Never copied: `server.lock`, `tmp/`, `logs/`, `admin.sock`; backups also leave out `secrets/` and the
    `.versions` folders (the move takes them). A name an archive cannot hold (uppercase, `Thumbs.DB`) is skipped and
    counted, never exported under another name. Import refuses also duplicate paths (case-insensitive), `server.lock`,
    `tmp/`, `logs/`, an archive without `server.json`, and a `server.json` format newer than the build.
  - Export takes the data lock (a running server makes it refuse with "stop the server"), hashes every file, then
    writes them while checking each again. Import checks everything first (nothing is written, not even a folder,
    by `--dry-run` or on any refusal), then reads and checks every file again while writing `<dataDir>.importing/`,
    and renames it into place. A data folder holding anything needs `--force`, which takes its lock (refused while a
    server runs there) and moves it aside to `<dataDir>.replaced-<stamp>`: never deleted.
  - Backups: write into `<backupDir>/.partial-<rand>/`, then rename to `<YYYY-MM-DD>T<HHmm>-<reason>[-n]` (local
    time; `-2`... for several in one minute). Retention: the newest `backupKeep` nightly and manual backups, the last 3
    pre-update ones; half-made folders older than an hour are removed; other folders are never touched. The mirror
    (`backupMirrorDir`) gets the same folder (checked against the manifest while copied) and the same retention; a
    failed mirror is logged and does not fail the backup. `npm run server:backup` works while the server runs (files
    are only replaced by rename); the server's own backups flush pending saves first.
  - Service mode runs the nightly backup at `backupAt` (local wall-clock time, also across daylight-saving changes).
    A nightly missed while the machine was off is not made up at start (later, if the final machine sleeps).

## 8. Reports and play data (S1.4)

- `POST /api/report` stores the report in `reports/outbox/` (202) and a forwarder posts it as a GitHub issue with a
  fine-grained token (`secrets/github.token`: Issues read/write on this repo only). Title: generic (`Player report`,
  `Play data`, `Server report`); body: version, kind, the player's note and the `HMR1:` block, all inside the encoded
  payload where they could carry content; labels `player-report` / `server-report`. Players need no GitHub account.
- One report at a time; network errors retry with backoff (1 min to 1 h); a 4xx other than 429 moves it to
  `reports/failed/`. Without a token the outbox just fills (bounded: oldest dropped beyond 200 files).
- Server errors: `uncaughtException` and `unhandledRejection` are logged and queued as `server-report` with
  `{ version, stack, count, firstAt, lastAt }`, deduplicated by stack hash per day, at most 5 issues a day. After an
  uncaught exception the process exits (1) and the supervisor restarts it.
- Client (server mode): the report button posts to `/api/report` instead of opening GitHub's new-issue page.
- `scripts/report.ts` lists and decodes `server-report` issues too.

### As built (S1.4, vNEXT)
- **Route**: `POST /api/report` takes `{ kind, data }` only: `data` must match `^HMR[01]:[A-Za-z0-9+/=]+$` (512 KB
  cap). The player's words travel **inside** the encoded block (the report form adds `note` to the report object
  before encoding), so the server never handles game text in clear and the issue cannot show any; the spec's `note`
  key was dropped. Buckets: 6 an hour per player (spent before the body is read), 50 a day in all (after
  validation). 202 `{ ok, id }`; the same kind and data again (queued, or filed that day) returns the first one.
- **Outbox** (`server/reports.ts`): one JSON file per report in `reports/outbox/` (written through `tmp/` and renamed),
  named `<15-digit ms>-<id>.json` so they sort by age; at most 200 (the oldest dropped, logged). `reports/state.json`
  keeps the UTC day, the issues filed that day and their keys, so a crash loop cannot file more than the cap.
- **Forwarder**: one report at a time on unref'd timers (5 s after start, at once after a new report, 2 s between
  issues, the next retry time otherwise, 10 min while there is no token, the next UTC day once capped). Issue: title
  `Player report` / `Play data` / `Client error` / `Server report`; label `player-report` for the first three,
  `server-report` for server errors; body `Filed by the home server.`, `---`, `Version <v> · <kind> · <UTC time>` and
  the block in a `<details>`. GitHub refuses bodies over 65,536 characters: a longer block ends the body and goes on
  in comments of 60,000 characters (base64 only, so `decodeBlock` reads body and comments joined with newlines); the
  issue and the comments sent so far are remembered, so a retry resumes without filing twice. Retries: no answer,
  401, 403, 429 and 5xx (backoff 1 min doubling to 1 h, or `Retry-After` when longer; 401/403 wait for a working
  token); any other 4xx moves the file to `reports/failed/`. At most 5 issues a UTC day in all; the rest wait.
- **Token**: `secrets/github.token` (a fine-grained token, `^[A-Za-z0-9_]{20,255}$`), read at each attempt so it can
  be added without a restart; it only goes into the `Authorization` header, never into a log or a file of ours.
  `repo` (`HM_REPO`, default `KingMoule/jeu_myst-re`) joined the config.
- **Server errors**: a 500 inside a route, `unhandledRejection` (logged, the process goes on) and `uncaughtException`
  (written synchronously, then exit 1) are queued as `server-report` with `{ app: 'hollowmarch-server', v, stack,
  count, firstAt, lastAt }`, encoded when sent. The stack loses every machine path (they name the account's home):
  only file names and positions stay. Deduplicated by the stack's hash: repeats raise the queued one's count; once
  filed, the same stack is dropped for the rest of the UTC day. Same 5-a-day cap.
- **Client**: in server mode the report form says the report goes to the developer and sends it with `X-HM-Key`
  (`sendReportsTo`, set by main.ts); without the tag it opens GitHub's page exactly as before.
- **`scripts/report.ts`** lists open issues of both labels; decoding lives in `scripts/reportdecode.ts`: a server error
  prints its summary and stack, a play-data block prints the player's note (when filed by the server) then the digest.
- `/status` gains `reports: { queued, sentToday, failed }` (numbers only).

## 9. Status and logs (S1.6)

`/status` as in section 3. Logs: one line per start, stop, update, backup, error; never keys, labels or game
content; written to stdout and `logs/server-YYYY-MM-DD.log`, 14 days kept, 10 MB cap per file.

**As built (S1.6, vNEXT)**:
- `/status` blocks (all numbers, booleans, null or fixed words; from `ops.ts` through `ApiContext.statusExtra`):
  `state` (`running` | `stopping`), `mode` (`test` | `service`), `heapMB { limit, cap }` (the process's V8 limit and
  the configured cap), `saves { lastAgoS, lastMs, failures, damaged }` (storage counters), `backups { lastAgoS, kept,
  failures, nextInS }` (`nextInS` null in test mode), `disk { dataMB, backupsMB, budgetMB, over }`, `errors { count,
  lastAgoS }` (log lines starting with `error`), `tick { hz, p50Ms, p95Ms, overruns }` (zeros until S2). S1.4 adds
  its `reports` block the same way. Disk numbers are measured at start, after each backup, and when `/status` is
  read more than a minute after the last measure (never on a timer in test mode).
- Log (`log.ts`): stdout and `<dataDir>/logs/server.log`, **rotated by size** (`logMaxMB`, 10) into `server.1.log`
  .. `server.<logKeep-1>.log` (`logKeep`, 5 files with the current one), replacing the dated files above. Lines are
  written synchronously (rare, ordered, survive an exit right after an error). A scrubber masks key-shaped tokens
  (`hm?_...`) and long opaque tokens, flattens line breaks and cuts lines at 400 characters, as a second defence.
- Modes (`mode`, `HM_MODE`): **test** (default) lowers the process priority (`os.setPriority`, below normal) and runs
  no background job; **service** runs the nightly backup. Heap cap: `npm run server` and `server:start` launch
  `node --max-old-space-size=512`; the supervisor (S1.7) passes `heapCapMB(config)` (`maxHeapMB`, or 512 test /
  1536 service). A process whose V8 limit is more than 384 MB above the cap logs a warning (V8 adds about 200 MB of
  young generation to the flag).
- Disk budget (`diskBudgetMB`, 5000): past it, one warning line (`warning: the data folder is ... MB`) and
  `/status.disk.over: true`; one line again when back under. Filing it as a server report is S1.4's to add.
- New config keys: `mode`, `backupAt`, `backupMirrorDir`, `maxHeapMB` (0 = by mode), `diskBudgetMB`, `logMaxMB`,
  `logKeep` (env `HM_MODE`, `HM_BACKUP_AT`, `HM_BACKUP_MIRROR_DIR`, `HM_MAX_HEAP_MB`, `HM_DISK_BUDGET_MB`,
  `HM_LOG_MAX_MB`, `HM_LOG_KEEP`). The backup and mirror folders may not overlap the data folder.
- Measured idle in test mode (built server, Windows 10, Node 24, 30 s, no client connected): 0.03 s of CPU
  (0.1 % of one core), working set 55 MB (heap used 8 MB, V8 limit 704 MB with the 512 MB flag), priority
  BelowNormal.

## 10. The authoritative realm in Node (S2, design only)

- **DOM-free core**: `src/game` and everything it imports stay free of `document`, `window`, `navigator` and
  packages (test `tests/domfree.test.ts`, S1.0). The one browser storage use left is `save.ts`'s storage functions:
  Scale 3 puts them behind a storage adapter before S2 imports `save.ts` in Node. The server's typecheck
  (`tsconfig.server.json`, no DOM lib) will then compile `src/game` too and catch any regression.
- **Tick loop** (`realm.ts`): fixed step `dt = 1 / tickHz` (20 Hz). Each tick: apply queued intents, `game.update(dt)`
  (which runs the `Sim`), every second tick build and send deltas. Scheduled with `setTimeout` to the next deadline
  (drift-corrected). Budget: p95 tick <= 10 ms on the final machine (20 % of one core), measured into `/status`.
  Behind by more than 250 ms: run at most 5 catch-up steps per wake, drop the rest and count an overrun (the realm
  slows rather than spirals). Wall time enters only here: the core keeps its seeded rng and gets time as `dt`.
- **When the realm saves**: every 60 s, on clean shutdown (signal or IPC, before exit), before an update, and
  shortly after rare events (debounced 5 s). The snapshot is taken between ticks; gzip and the write run off the
  event loop. Today `saveJson` costs ~16 ms for 160 adventurers (1.4 M chars); at ~16,000 compact adventurers the
  string alone is tens of MB, so the realm save must be split into parts written round-robin (world and market,
  players, adventurer shards of ~1,000) with a per-tick slice under ~5 ms. The shard design belongs to
  `docs/design/population2.md` and needs measurements (open question).
- **Catch-up after a restart**: load the realm, `away = now - savedAt`. Up to 10 minutes: run normal ticks as fast as
  possible; longer: the coarse `Sim.catchUp(seconds)` then normal ticks. `/status` shows `catching-up` and `/ws`
  answers `bye starting` until done. Running 24/7, this covers updates (~1 min) and outages only.
- **`RealmConfig`**: one object picks the realm's size and rules: `{ id, seed, mapW, mapH, chunk, popCap,
  lod: { fullRadius, coarseHz }, pace: { ... } }`. The solo browser game keeps today's values (200x200,
  `REALM_CAP` 160); the server's realm uses Realm 2.0 (~2000x2000, ~16,000 adventurers, level of detail, the pace
  governor). The map is specified in `docs/design/map2.md` and the population in `docs/design/population2.md`
  (Realm 2.0 pre-production); this spec only reserves `realms/<id>/` and the player's `realm` field.
- **Players** (S3): `Game` gains a players map; what is `g.p` today becomes the acting player's context (SERVER.md
  "S3"). Player documents live in `players/<id>.json.gz`, the realm in `realms/<id>/`.

## 11. Operations

### Test mode on this PC (now)
`npm ci` then `npm run server` (builds client and server, starts in the terminal); Ctrl+C stops it; nothing installed
at boot. Defaults keep it light: loopback only, port 8787, data in `<home>/hollowmarch-server/`, no updater, no
backup schedule (by hand), and from S1.6 `mode: "test"`: process priority below normal (`os.setPriority`) and a
512 MB heap cap, so the owner can play and develop on the same PC. The tunnel is optional: localhost first, then a
tunnel for a friend's test.

### The final machine (after the move)
```
<home of the 'hollowmarch' account>/hollowmarch-server/
  config.json   data/   backups/   logs/
  repo/                 a clone used only to fetch
  builds/<sha>/         one folder per build (a git worktree with dist/ and dist-server/)
  current.txt           sha of the running build   previous.txt
```
- **Supervisor** (`run.ts`, started by the OS service): starts `node --max-old-space-size=<maxHeapMB>
  builds/<current>/dist-server/main.js` with an IPC channel, restarts it after a crash (backoff; 5 crashes in 10 min
  -> stays down and files a server report), and asks it to stop with the IPC `shutdown` message (on Windows a parent
  cannot send a catchable signal; S1.0's `main.ts` already handles that message).
- **Updater** (inside the supervisor, every `updateEveryMin`): `git fetch origin main`; when the sha moved, ask
  GitHub's public API whether the deploy workflow succeeded on that sha (unauthenticated, 12 calls an hour); if so:
  `git worktree add builds/<sha>`, `npm ci`, `npm run build`, `npm run server:build`; take a pre-update backup; stop
  the server (it saves); write `previous.txt` and `current.txt`; start; health check (`/api/health` and
  `/status.version` equal to the build's version within 60 s). On failure: stop, switch back, start the previous
  build, mark the sha bad (no retry until a newer one), file a server report. Keep 3 builds. **Never a GitHub
  self-hosted runner**: the repo is public, a fork's pull request could run code at home; pulling only commits that
  passed CI on `main` keeps the trust root on `main`.
- **Data format changes**: `server.json.format` says which layout the data has. A build that raises it migrates at
  start, after the pre-update backup; a rollback to an older build that finds a newer format restores that backup
  (losing only the minutes since the update) instead of starting on data it cannot read.
- **Service at boot** (`server/setup`, S1.8; setup never elevates itself, it prints the one admin command):
  Windows: a scheduled task "at startup" running the supervisor as a standard local user; Linux: a systemd unit
  (`User=hollowmarch`, `Restart=on-failure`, `MemoryMax`, `ProtectSystem=strict`, `ReadWritePaths=` the server
  home); macOS: a LaunchDaemon with `UserName`. The service is one line: `node <...>/dist-server/run.js`.
- **Tunnel**: Tailscale Funnel preferred (`tailscale funnel --bg 8787` gives `https://<machine>.<tailnet>.ts.net`;
  WebSockets pass; no router port). Set `publicUrl` to it. Cloudflare Tunnel with a domain is the alternative. The
  tunnel is its own service, installed by the owner, not by our setup.
- **The move** (`server/README.md` checklist, S1.8): stop the service; `server:move export`; install Node, Git and the
  tunnel on the new machine; `server/setup`; `server:move import --dry-run`, then `import`; start; check `/status`;
  give the new machine the old machine's Tailscale name (after removing the old one) so the same address and every
  invite link keep working; retire the test install.
- **Sharing the final machine**: one configurable port on loopback, one folder, one service account, a bounded heap,
  a disk budget (`/status.disk`, a server report past `diskBudgetMB`), rotated logs, backup retention. No global npm
  installs, no firewall or PATH changes, nothing outside its folder and its service.

### As built (S1.7 and S1.8, vNEXT)
Refinements of the plan above (this wins where they differ):
- **Layout**: `<home>/hollowmarch-server/{config.json, data/, backups/, releases/, repo/, logs/, supervisor/, service/}`.
  `releases/<sha>/` replaces `builds/<sha>/`; `releases/state.json` (`{ format, current, previous, bad[], attempts,
  updateBackup: { dir, from, to }, updatedAt }`) replaces `current.txt`/`previous.txt`; `releases/server.lock` keeps
  one supervisor per home. `repo/` is a **bare** clone (`git init --bare`, fetch only). New config keys (same rules
  as the others): `updateEveryMin` (5, 0 = off), `updateOrigin` (empty = `https://github.com/<repo>.git`; else an
  https address or an absolute folder, never an option or another git transport), `releasesDir`, `releasesKeep` (3,
  2..20), `repoDir`, `runLogDir` (outside the app folder, not overlapping the data folder).
- **The supervisor runs from a copy**: setup copies its own `dist-server/*.js` into `supervisor/dist-server/`; the
  service runs `node supervisor/dist-server/run.js --config <home>/config.json`. Releases update the server, not the
  supervisor: it is refreshed by running setup again (from a checkout or from `releases/<sha>/dist-server/setup.js`)
  and restarting it. A self-updating supervisor would put the updater's own trust root in each release; deliberate
  updates keep it stable (follow-up: notice a newer supervisor and say so).
- **Child protocol** (`main.ts`): under IPC the server sends `{ event: 'listening', url, version, pid }` once it
  serves, stops on `disconnect` (a crashed supervisor never leaves a server holding the port and the data lock),
  exits `EXIT_DATA_NEWER` (3) on a data folder newer than it reads (`DataFormatError` in storage) and `EXIT_CONFIG`
  (2) on a config error. A `shutdown` message while a signal already stops it no longer forces the exit (both get
  Ctrl+C in a terminal). The child runs `node --max-old-space-size=<heapCapMB> releases/<sha>/dist-server/main.js
  --config <file>` with `HM_BUILD_DIR=releases/<sha>/dist`, so a release always serves its own client.
- **Updater order**: fetch `+refs/heads/main:refs/remotes/origin/main` (no tags) -> `rev-parse --verify` -> the SHA
  must match `^[0-9a-f]{40}$` -> skip when current or bad -> CI check -> build while the old server serves
  (`git worktree add --detach`, `npm ci --include=dev`, `npm run build`, `npm run server:build`, `npm prune
  --omit=dev`, then `release.json`; a folder without it is unfinished and removed) -> **stop, then the pre-update
  backup** (after the stop rather than before it: the server has saved everything, so a restore loses nothing) ->
  write the state -> start -> health (`listening` within 30 s, then `/api/health` ok and `/status` `{ version, state:
  'running' }` within 60 s, polled every second). Failure: stop, mark bad, back to the previous release (with the
  data guard), remove the bad build. No previous release (first install): marked bad, nothing runs until a newer
  commit. A build failure leaves the server untouched; 3 failures of one commit mark it bad (an npm hiccup should not
  skip a commit). A stop during a health check puts `current` back to the known-good release.
- **CI check**: `GET /repos/<repo>/actions/workflows/deploy.yml/runs?head_sha=<sha>&branch=main&event=push`; a run
  counts only with the exact `head_sha`, `head_branch` main, `event` push, the deploy workflow's path, and both
  `repository` and `head_repository` equal to `repo` (no fork). Any successful run -> success; none yet or one still
  running -> pending; all ended otherwise (cancelled included) -> failed; no answer -> unknown. The token in
  `secrets/github.token` is sent when present and dropped on 401/403 (public data needs none; 12 calls an hour at
  most while a commit is pending).
- **Commands**: `spawn` with argument arrays and `shell: false` only; npm runs as `node <npm-cli.js>` found next to
  the running Node (Windows refuses to spawn `npm.cmd` without a shell); `npm_*` variables of a parent `npm run` are
  dropped and `GIT_TERMINAL_PROMPT=0`; a timeout or a stop kills the whole tree (`taskkill /T` on Windows, the
  process group elsewhere). Test mode runs builds below normal priority.
- **Crashes**: restart after 1, 2, 5, 15, 60 s (consecutive); 5 crashes in 10 minutes -> down until an update
  succeeds or the supervisor restarts. Filing that as a server report is a follow-up (the server is down then).
- **Data format guard**: when a release exits with `EXIT_DATA_NEWER` and `updateBackup.from` is that release (a
  rollback), the backup is restored with `importData(..., { force: true })` (the newer folder moved aside), the
  secrets copied back from it (backups hold none), `updateBackup` cleared (one restore only), and the release started
  again. Otherwise it stays down with an error line.
- **Fake CI for the end-to-end test**: `HM_UPDATE_FAKE_CI=pass` (environment only) is accepted only in test mode with
  `updateOrigin` a local folder; otherwise the supervisor refuses to start.
- **Setup** (`setup.ts`): `--dry-run`, `--service`, `--mode`, `--port`, `--home`. config.json gets `mode`, `port`,
  `publicUrl`, `updateEveryMin` and the folders **relative to the file** (so every reader of that config uses that
  home: caught by the end-to-end run, where defaults fell back to the running account's home). Service files:
  Windows Task Scheduler XML in UTF-16 (test: logon trigger, interactive, priority 7, installable without admin;
  service: boot trigger, S4U, priority 5, one admin `schtasks /Create` printed), restart on failure every minute;
  Linux systemd **user** unit (`KillMode=mixed`, `Restart=on-failure`, `MemoryMax` = heap + 1.5 GB for builds, no
  `NODE_ENV`, plus `loginctl enable-linger` printed); macOS launchd agent (`KeepAlive` on failure).
- **Layout guard**: `scripts/serverlayout.mjs` runs at the end of `npm run server:build` (CI, local and every release
  build): the five entries at the root, every other script named `[name]-[hash].js`, no folder.

## 12. Security checklist
- No open ports: loopback only; the tunnel dials out.
- An unprivileged account on the final machine; the server never asks for admin rights.
- Every write needs a valid key; keys only in headers or fragments; only hashes stored; admin API local only.
- Input validation per route (types, lengths, ranges, no unknown keys); bodies capped before parsing; one-use
  `/ws` tickets; WebSocket message caps (S2).
- Size and rate limits as in section 3; connection cap; timeouts.
- Path traversal: static files as in section 3; data paths built only from validated ids (`p_[a-z2-7]{10}`, realm
  `[a-z0-9-]{1,24}`), never from raw input; import paths checked against a strict pattern.
- Secrets never in the repo, never in logs, never in exports; the GitHub token has one permission on one repo.
- Headers: `nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: SAMEORIGIN` (S1.0); a CSP once the client's
  needs are listed.
- Updates only from `main` commits that passed CI; npm installs from the lockfile (`npm ci`).

## 13. Testing strategy
- In-process server on port 0 with temp folders for build, data and backups (`tests/server*.test.ts`); real HTTP
  through `fetch`, and raw `http.request` where the path must not be normalised (traversal tests).
- Injected clock for rate limits, backup schedules and `uptimeS`; injected GitHub client (records calls, can fail);
  injected command runner for the updater (fake `git`, `npm`, health checks that pass or fail -> rollback asserted);
  injected file-system failure points for storage (a "crash" between steps leaves a readable doc).
- Never the real home folder: tests always pass `home` and explicit paths to `loadConfig`.
- S2: a scripted WebSocket test client (Node's built-in `WebSocket`) for handshake, version mismatch, intents, area
  enter/leave; budget tests for the tick at the server's population.
- Server files are typechecked by `tsconfig.server.json` (`npm run server:build`, `npm run typecheck`); the client
  `tsc` excludes `tests/server*.test.ts` so client code never sees Node types.

## 14. S1 tickets (in order)

| # | Slice | Done looks like |
|---|---|---|
| S1.0 | Skeleton (done, vNEXT): config, static serving, `/status`, `/api/health`, clean stop, separate build, DOM-free guard | `npm run server` serves the game on :8787; 14 server tests; client bundle and simhash unchanged |
| S1.1 | Storage (done, vNEXT): `writeDoc`/`readDoc`, versions, data lock, Windows rename retries, `server.json`; CI typecheck + server build; DOM-free guard on bare globals | tests: round trip, N versions kept, fallback to the newest good version after a corrupted current file, injected crash between steps leaves a readable doc, second server on the same folder refused |
| S1.2 | Identity and limits (done, vNEXT): admin key, players index, invites, `X-HM-Key`, `/api/me`, revoke/rekey, token buckets, body caps, `readJson`, admin CLI | tests: 401 on missing/bad/revoked key, 429 with `Retry-After`, 413, 415, admin refused through `X-Forwarded-For`, keys stored hashed only |
| S1.3 | Client server mode (done, vNEXT): meta injection, `#k=` to storage, `X-HM-Key` helper, `GET/PUT /api/save` (the browser realm saved on the server, versions, 409 between two devices) | Pages build unchanged (bundle check), on the server a new device with the link continues the same game; tests for meta, save conflict and size cap |
| S1.4 | Reports (done, vNEXT): `/api/report`, outbox, GitHub forwarder, server errors, client report button in server mode, `scripts/report.ts` | tests with a fake GitHub: titles generic, body encoded, retries, caps, dedupe; one real issue filed from the test PC by the Producer |
| S1.5 | Backups and the move (done, vNEXT): nightly + pre-update backups with manifests, retention, mirror, `server:backup`, `server:move export/import --dry-run` | tests: round trip byte-identical, flipped byte, truncated file, `..` path, dry run writes nothing, retention prunes |
| S1.6 | Ops basics (done, vNEXT): full `/status`, log file and rotation, `mode` test/service (priority, heap cap), disk budget | `/status` shape test with every block; log lines spoiler-free; test mode measured idle (CPU ~0, RSS reported) |
| S1.7 | Supervisor and updater (done, vNEXT): `run.ts`, IPC stop, crash restart, pull + CI check + build + switch + health check + rollback, build retention, format guard | tests with a fake runner: success, failed build, failed health check -> rollback, bad sha not retried, newer data format -> backup restored |
| S1.8 | Setup and move guide (done, vNEXT): `server/setup.ts` (checks Node/Git, makes the layout, config, admin key, service file for the OS, prints next steps), README checklists for test PC, final machine and move | setup dry run in a temp home in tests; the Producer walks the owner through the test-PC setup |

## 15. Open questions for the Producer
1. **S1.3 server saves**: the fresh start drops everything at launch, so server-stored browser saves only serve the
   tests (identity, storage, limits, two devices, end to end) and the owner's friends' early tries. Keep S1.3, or go
   from S1.2 straight to S2's realm documents?
2. **`ws` or our own**: SERVER.md allows `ws` (mature, small). A built-in RFC 6455 subset (~250 lines, text frames
   only, no compression) would keep zero dependencies but is ours to secure. This spec assumes `ws` for S2.
3. **CI**: add `npm run server:build` to the deploy workflow so a broken server build never reaches `main` (the
   updater would refuse it anyway)? Costs seconds; a server type error would then block a client hotfix.
4. **Realm save at 16,000 adventurers**: the shard design and its consistency (trades across shards) need
   measurements; it should land in `docs/design/population2.md` before S2.
5. **Final machine OS** and whether it already runs Tailscale: ask the owner when the move comes (process only).
6. **Server reports as issues**: default caps (5 a day, deduped) to keep the issue list readable: enough?
7. **Admin tools**: CLI only (local session or terminal), no admin page. Fine for the Producer?

### Producer decisions (2026-12-18)
1. **Keep S1.3**, kept small: the owner tests the server on this PC before the launch, so saves on the server are what
   that test plays; it also exercises identity, storage and limits end to end. No migration work: the launch wipes it.
2. **`ws`** for S2 (server-only dependency, already allowed by SERVER.md). We do not write our own WebSocket layer.
3. **CI**: yes, in S1.1 add `npm run typecheck` (it covers `tsconfig.server.json`) and `npm run server:build` to the
   deploy workflow's test job. Main must stay healthy as a whole; a server type error is fixed like any other.
4. Agreed: the realm save in parts goes into `docs/design/population2.md`, with measurements, before S2.
5. Agreed: ask the owner (process only) when the move comes.
6. Agreed: 5 a day, deduplicated; raise it only if a real problem gets lost.
7. Agreed: CLI only for S1; an admin page is not needed while the Producer runs the server with the owner.
Also: the DOM-free guard should learn bare browser globals (`addEventListener`, `requestAnimationFrame`, `location`,
`alert`...) in S1.1.

