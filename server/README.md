# Hollowmarch home server

The game's own server (plan: `docs/SERVER.md`, spec: `docs/design/server-s1.md`). Today it serves the client
build on one address, answers `/status`, `/api/health` and `/api/me`, keeps its data folder, invites players, keeps
each player's game (`/api/save`), files players' reports and its own errors as GitHub issues (`/api/report`), makes
backups and moves to another machine.
It uses Node's built-in modules only.

## Run it on this PC (test mode)

Needs Node 22 or newer and the repo's dev dependencies.

```
npm ci
npm run server
```

`npm run server` builds the client (`dist/`) and the server (`dist-server/`), then starts it. Open
http://localhost:8787 to play from it, http://localhost:8787/status for the numbers. After a first build,
`npm run server:start` starts it again without rebuilding.

**Stop it**: Ctrl+C in its terminal (it closes open requests, then exits). It runs only while that terminal is open:
nothing is installed at boot in test mode.

## Invite players (admin CLI)

With the server running, on the same machine:

```
npm run server:admin -- invite "Alex"     # prints the invite link: send it privately, it is the player's key
npm run server:admin -- players           # id, label, created, last seen, revoked
npm run server:admin -- revoke p_xxxxxxxxxx
npm run server:admin -- rekey p_xxxxxxxxxx  # a new link for a lost or leaked one (the old one stops working)
```

The CLI reads the admin key from `<data>/secrets/admin.key` (made at the first start) and talks to the server through
a local pipe (Windows) or socket (elsewhere) that the tunnel cannot reach: admin actions only work on the machine
itself. The server keeps only hashes of player keys. Invite links use `publicUrl` (the tunnel's address) when set.

## Backups

```
npm run server:backup        # a backup now (fine while the server runs)
```

A backup is a folder `<backups>/<date>T<time>-<reason>/` with `manifest.json` (size and sha256 of every file) and
`data/`: the current documents, without their older versions and **without secrets**. Kept: the newest `backupKeep`
(14) nightly and manual backups and the last 3 pre-update ones. With `backupMirrorDir` set, every backup is copied
there too (another disk or a synced folder). In service mode (`"mode": "service"`) the server makes one every night at
`backupAt` (04:30 local time); test mode makes none on its own.

**Restore one**: stop the server, then `npm run server:move -- import <backup folder> --dry-run`, then the same
without `--dry-run` (add `--force` when the data folder still holds files: the old folder is moved aside to
`<data>.replaced-<stamp>`, never deleted). A backup holds no admin key: the server makes a new one at its next start.

## Move to another machine

1. On the old machine: stop the server (Ctrl+C, or stop the service), then
   `npm run server:move -- export <somewhere>/hollowmarch.hmx` (or an empty folder instead of a `.hmx` name).
   The export refuses while a server runs on the data folder. It holds everything, **the admin key and the GitHub
   token included**: carry it privately (USB stick, not a public share) and delete it once the import is done.
2. On the new machine: install Node and Git, clone the repo, `npm ci`, set the config (data folder, port) if needed.
3. `npm run server:move -- import <path>/hollowmarch.hmx --dry-run`: checks every file's size and sha256 and the
   total, writes nothing, prints what it would import.
4. `npm run server:move -- import <path>/hollowmarch.hmx`: checks again, writes `<data>.importing/`, renames it into
   place. It refuses a data folder that holds files unless `--force` (which moves the old one aside).
5. `npm run server`, then check http://localhost:8787/status and that an invite link still works. Re-point the
   tunnel (same address if possible, so invite links keep working), then retire the old install.

Any mismatch (a flipped byte, a cut file, a path outside the data folder) refuses the whole import before anything
is written.

## Modes, logs and limits

- `"mode": "test"` (default, this PC): lower process priority, no background job, heap capped at 512 MB by the
  npm scripts (`node --max-old-space-size=512`). Measured idle: about 0.1 % of one core, 55 MB of memory.
- `"mode": "service"` (the final machine): nightly backups; the supervisor (later) passes the heap cap (1536 MB, or
  `maxHeapMB`).
- Log: `<data>/logs/server.log`, rotated at `logMaxMB` (10) into `server.1.log`... with `logKeep` (5) files in all.
  Lines hold numbers and paths only, never keys, names or game data.
- Disk budget: past `diskBudgetMB` (5000) for the data folder, a warning line in the log and `disk.over: true` in
  `/status`.
- `/status` (numbers only): version, uptime, memory and heap cap, players, state, mode, saves, backups (last, kept,
  next), disk (data, backups, budget), errors, and the realm tick (zeros until it exists).
## Playing from it (server mode)

The server adds a tag to the page it serves; the game sees it and runs in server mode (the GitHub Pages copy never
has the tag and stays solo). A player opens their invite link once: the key leaves the address bar and stays in that
browser. The game keeps saving on the device as before, and also sends its save to the server (at most every 10 s),
so the same link on a second device continues the same game. When two devices save over each other, the newest save
on the server wins and the other device says so. `http://localhost:8787/?solo` plays solo on the server's address
(debugging).

## Reports to GitHub

In server mode the game's report button sends the report to the server (players need no GitHub account). The server
keeps it in `<data>/reports/outbox/` and files it as an issue on the repo: a generic title (`Player report`,
`Server report`...), the version, and the game data only as an encoded `HMR1:` block (`npx vite-node
scripts/report.ts <n>` decodes it). Its own errors are filed the same way (label `server-report`). At most 5 issues a
day, duplicates dropped; when GitHub cannot be reached the reports wait and are retried.

**The token (process for the Producer; the owner creates it later, with guidance):**
1. The owner, signed in on GitHub: Settings → Developer settings → Personal access tokens → Fine-grained tokens →
   Generate new token. Repository access: only this repo. Permissions: Issues, Read and write (nothing else). An
   expiry date is fine: the server keeps reports until a new token is there.
2. The token goes into one file on the server machine, `<data>/secrets/github.token` (one line, nothing else), never
   into the repo, a chat, a log or the config. The server reads it at each attempt: no restart needed. Without the
   file, reports just wait in the outbox (200 at most).
3. Once, on the repo: create the label `server-report` (`gh label create server-report`) so server errors are
   labelled (`player-report` exists already).
4. Check: file one report from the game on the test PC and read it with `scripts/report.ts`.
A token the server stops accepting (expired, revoked) is logged as `report forward failed (status 401)`; replace
the file.

## Where things live

| What | Default | Change with |
|---|---|---|
| Port | 8787 on 127.0.0.1 only (never 5173, 80 or 443) | `HM_PORT`, `HM_HOST` |
| Data (realms, players, secrets) | `<home>/hollowmarch-server/data` (on Windows `C:\Users\<you>\hollowmarch-server\data`) | `HM_DATA_DIR` |
| Backups | `<home>/hollowmarch-server/backups`, 14 kept | `HM_BACKUP_DIR`, `HM_BACKUP_KEEP` |
| Backup mirror, nightly time | none; 04:30 local (service mode) | `HM_BACKUP_MIRROR_DIR`, `HM_BACKUP_AT` |
| Mode, heap cap, disk budget | `test`; 512 MB (test) / 1536 MB (service); 5000 MB | `HM_MODE`, `HM_MAX_HEAP_MB`, `HM_DISK_BUDGET_MB` |
| Log rotation | 10 MB per file, 5 files | `HM_LOG_MAX_MB`, `HM_LOG_KEEP` |
| Client build served | `dist/` of this folder | `HM_BUILD_DIR` |
| Config file (optional) | `<home>/hollowmarch-server/config.json` | `--config <file>` or `HM_CONFIG` |

Precedence: defaults, then the config file, then environment variables. The config file is JSON with the same keys
as `ServerConfig` in `server/config.ts` (`port`, `host`, `dataDir`, `buildDir`, `backupDir`, `backupKeep`,
`saveVersionsKeep`, `publicUrl`, `trustProxy`, `mode`, `backupAt`, `backupMirrorDir`, `maxHeapMB`, `diskBudgetMB`,
`logMaxMB`, `logKeep`, `repo`); relative paths in it are relative to the file. The data and backup folders must be
outside this folder (updates replace it). Secrets never go in the repo.

## Files

- `main.ts` entry point (config, start, clean stop on Ctrl+C, SIGTERM, Ctrl+Break and an IPC `shutdown` message)
- `config.ts` config loading and validation
- `app.ts` the HTTP server (`startServer`, used in-process by `tests/server*.test.ts`)
- `static.ts` the client build: MIME types, SPA fallback, no path traversal
- `api.ts` `/status` and `/api/*`; `saves.ts` `GET/PUT /api/save` (one document per player, 409 between devices)
- `auth.ts` the admin key, players, invites, revoke/rekey; `limits.ts` rate limits and body caps
- `reports.ts` `POST /api/report`, the outbox, the GitHub forwarder and the server's error reports
- `admin.ts` the admin CLI (`npm run server:admin`)
- `backup.ts` backups: manifest, retention, mirror, the nightly schedule; `move.ts` export/import with checksums;
  `datacli.ts` their CLI (`npm run server:backup`, `npm run server:move`)
- `ops.ts` the `/status` ops blocks, disk budget, error count, test/service mode; `log.ts` the rotated log file
- `storage.ts` the data folder: atomic gzip documents with their last versions, `server.json`, and `server.lock`
  (one server per data folder: a second one, in another terminal or as the service, refuses to start)

Build: `npm run server:build` (typecheck with `tsconfig.server.json`, then `vite build --config vite.server.config.ts`
into `dist-server/`; it never touches `dist/`).
