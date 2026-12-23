# Hollowmarch home server

The game's own server (plan: `docs/SERVER.md`, spec: `docs/design/server-s1.md`). Today it serves the client
build on one address, answers `/status`, `/api/health` and `/api/me`, keeps its data folder, invites players, keeps
each player's game (`/api/save`), files players' reports and its own errors as GitHub issues (`/api/report`), makes
backups and moves to another machine. A supervisor runs it, restarts it after a crash and updates it from `main`
(only commits whose CI passed), and `npm run server:setup` prepares a machine.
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

`npm run server` runs the build of this checkout, without the supervisor: handy for a quick look. The supervised
server (below) uses the same data folder by default; only one of them can run at a time (the second one refuses).

## Setup (`npm run server:setup`)

```
npm run server:build
npm run server:setup -- --dry-run      # says what it would do, writes nothing
npm run server:setup                   # test mode, port 8787, nothing installed at boot
```

Options: `--mode test|service`, `--port <n>`, `--service` (install the service file), `--home <folder>` (another
home than the account's, for tests). Setup checks Node (24 or newer) and Git, makes
`<home>/hollowmarch-server/` with `config.json` (the folders in it are relative to the file; an existing config is
kept), `data/` (and the admin key, never printed), `releases/`, `logs/`, `backups/`, copies this build's supervisor
into `supervisor/` and writes the service file for the OS into `service/`:
- **Windows**: a Task Scheduler task (`service/hollowmarch-server.xml`). Test mode: at the owner's logon, in a visible
  window, below normal priority; `--service` installs it (no admin rights needed). Service mode: at startup, whether
  anyone is logged on or not; setup prints the one command to run in an administrator terminal
  (`schtasks /Create /TN "Hollowmarch server" /XML "<file>" /F`). Both restart a failed supervisor every minute.
- **Linux**: a systemd user unit; `--service` copies it to `~/.config/systemd/user/` and enables it; once,
  `sudo loginctl enable-linger <account>` starts it at boot before anyone logs in.
- **macOS**: a launchd agent (`~/Library/LaunchAgents/com.hollowmarch.server.plist` with `--service`).
Running setup again is safe: it keeps the config and the key, and refreshes the supervisor copy.

## The supervisor and updates

`node <home>/hollowmarch-server/supervisor/dist-server/run.js --config <home>/hollowmarch-server/config.json` (setup
prints the exact line; the service runs the same). It:
- runs the current release's server (`releases/<commit>/dist-server/main.js`, serving that release's `dist/`) and
  stops it cleanly (the server saves first); Ctrl+C or the service's stop does the same;
- restarts it after a crash (1 s, 2 s, 5 s, 15 s, 60 s); after 5 crashes in 10 minutes it stays down until an update
  or a restart;
- every `updateEveryMin` (5): fetches `main` into its own clone (`repo/`, never a development checkout). When `main`
  moved, it asks GitHub whether the **deploy workflow succeeded on a push to `main` of this repo for that exact
  commit**; only then it builds it into `releases/<commit>` (`npm ci`, `npm run build`, `npm run server:build`, then
  the dev tools are pruned) while the old server keeps serving. Then: stop, pre-update backup, switch, start, health
  check (`/api/health`, and `/status` showing the new version, within 60 s). On failure it goes back to the previous
  release and never tries that commit again. Three releases are kept (`releasesKeep`).
- If a rolled-back release finds data newer than it reads, the pre-update backup is restored (the newer folder is
  moved aside, never deleted) and the release starts again.
- Logs: `logs/supervisor.log` (rotated like the server's) and `logs/build-<commit>.log` (the last 10).
No pull request, fork or other branch ever runs here: there is no GitHub runner at home, the supervisor pulls.
The supervisor itself is updated by running setup again (from the current release:
`node <home>/hollowmarch-server/releases/<commit>/dist-server/setup.js`), then restarting it.

**Testing the updater without GitHub** (developers only): `updateOrigin` set to a local bare clone, test mode, and
the environment variable `HM_UPDATE_FAKE_CI=pass` skip the CI check. The supervisor refuses to start with that
variable in service mode or with an origin on GitHub, and it is never read from `config.json`.

## Checklists

Process steps only. Paths: `<hm>` is `<home>/hollowmarch-server` (on Windows `C:\Users\<account>\hollowmarch-server`).

**A. Test on the current PC (Windows 10)**
1. In the repo: `npm ci`, then `npm run server:build`.
2. `npm run server:setup -- --dry-run`, read it, then `npm run server:setup` (test mode, nothing at boot).
3. Start the supervisor with the line setup printed, in a terminal. The first start fetches `main`, waits for its CI,
   builds it (a few minutes, at low priority) and starts it.
4. Open http://localhost:8787/status: the version is the latest one on `main`.
5. Invite a player with the admin line setup printed; open the link in a browser.
6. Optional: a tunnel for a friend's test (`tailscale funnel --bg 8787`, then `publicUrl` in `<hm>/config.json` and a
   restart); the GitHub token file (see "Reports to GitHub").
7. Stop: Ctrl+C in that terminal. To start it with the session: `npm run server:setup -- --service`; to remove that
   task: `schtasks /Delete /TN "Hollowmarch server" /F`.

**B. The final machine**
1. A standard account for the server (not an administrator), Node 24 LTS, Git, and the tunnel (Tailscale).
2. As that account: `git clone https://github.com/KingMoule/jeu_myst-re.git hm-setup`, then in it `npm ci` and
   `npm run server:build`.
3. Moving from the test PC? Import the data now (C, steps 3-4), before setup.
4. `npm run server:setup -- --mode service --dry-run`, then `npm run server:setup -- --mode service --service`.
   Windows: run the one admin command it prints. Linux: `sudo loginctl enable-linger <account>` once.
5. Start the service (or restart the machine), wait for the first build, check http://localhost:8787/status and
   `<hm>/logs/supervisor.log`.
6. `tailscale funnel --bg 8787`; put the https address in `publicUrl` (`<hm>/config.json`); restart the service.
7. The token file if it did not come with an import. The `hm-setup` clone can be deleted: the supervisor keeps its own.

**C. The move (test PC -> final machine)**
1. Old machine: stop the supervisor (Ctrl+C, or end the task), then
   `node <hm>/supervisor/dist-server/datacli.js move export <somewhere>/hollowmarch.hmx --config <hm>/config.json`
   (from a checkout: `npm run server:move -- export ...`). It refuses while a server runs on the data folder. The
   file holds everything, **the admin key and the GitHub token included**: carry it privately (USB stick, not a
   public share), delete it after the import.
2. New machine: B steps 1-2.
3. `npm run server:move -- import <path>/hollowmarch.hmx --dry-run`: every file's size and sha256 and the total are
   checked, nothing is written.
4. `npm run server:move -- import <path>/hollowmarch.hmx`: checked again, written to `<data>.importing/`, renamed into
   place (a data folder holding files is refused unless `--force`, which moves it aside, never deletes it).
5. B steps 4-7: setup keeps the imported admin key. Check `/status` (players count) and that an old invite link works.
6. The address: in Tailscale, remove the old machine and give the new one its name, so the same https address and
   every invite link keep working (or set the new address as `publicUrl` and send new links).
7. Retire the test install on the old PC: delete the task if installed, then the `hollowmarch-server` folder.
Any mismatch (a flipped byte, a cut file, a path outside the data folder) refuses the whole import before anything is
written.

## Invite players (admin CLI)

With the server running, on the same machine:

```
npm run server:admin -- invite "Alex"     # prints the invite link: send it privately, it is the player's key
npm run server:admin -- players           # id, label, created, last seen, revoked
npm run server:admin -- revoke p_xxxxxxxxxx
npm run server:admin -- rekey p_xxxxxxxxxx  # a new link for a lost or leaked one (the old one stops working)
npm run server:admin -- delete p_xxxxxxxxxx # says which character is theirs in the realm; with its name in quotes after the id,
                                            # deletes it for good (not while they play; their key goes on working)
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

## Modes, logs and limits

- `"mode": "test"` (default, this PC): lower process priority, no background job, heap capped at 512 MB by the
  npm scripts (`node --max-old-space-size=512`). Measured idle: about 0.1 % of one core, 55 MB of memory.
- `"mode": "service"` (the final machine): nightly backups; the supervisor passes the heap cap (1536 MB, or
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
on the server wins and the other device says so. That is the page's own game: with the realm on, an invite link opens the
realm instead (up to 16 players) and `?realm=off` gives the page's own game. `http://localhost:8787/?solo` plays solo on the server's address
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
| Updates | every 5 min from `https://github.com/<repo>.git` (0: off) | `HM_UPDATE_EVERY_MIN`, `HM_UPDATE_ORIGIN` |
| Releases, the supervisor's clone, its logs | `<home>/hollowmarch-server/releases` (3 kept), `repo`, `logs` | `HM_RELEASES_DIR`, `HM_RELEASES_KEEP`, `HM_REPO_DIR`, `HM_RUN_LOG_DIR` |
| The realm (S2.1, `realm.ts`) | off | `HM_REALM=1` or `"realm": true` |
| The realm's adventurers (only with the realm) | 800 (0: none, 1000 at most); arrivals fill the realm to a quarter more, and one that began smaller grows to it | `HM_FOLK` or `"folk"` |

Precedence: defaults, then the config file, then environment variables. The config file is JSON with the same keys
as `ServerConfig` in `server/config.ts` (`port`, `host`, `dataDir`, `buildDir`, `backupDir`, `backupKeep`,
`saveVersionsKeep`, `publicUrl`, `trustProxy`, `mode`, `backupAt`, `backupMirrorDir`, `maxHeapMB`, `diskBudgetMB`,
`logMaxMB`, `logKeep`, `repo`, `updateEveryMin`, `updateOrigin`, `releasesDir`, `releasesKeep`, `repoDir`,
`runLogDir`, `realm`); relative paths in it are relative to the file. The data and backup folders must be
outside this folder (updates replace it). Secrets never go in the repo.

## Files

- `main.ts` entry point (config, start, clean stop on Ctrl+C, SIGTERM, Ctrl+Break and an IPC `shutdown` message)
- `config.ts` config loading and validation
- `realm.ts` (S2.1, behind `realm`) the realm host: boot and warm-up, the fixed-rate tick with its budgets, the realm's
  and players' documents under `realms/<id>/`, the `/status` tick and realm blocks
- `app.ts` the HTTP server (`startServer`, used in-process by `tests/server*.test.ts`)
- `static.ts` the client build: MIME types, SPA fallback, no path traversal
- `api.ts` `/status` and `/api/*`; `saves.ts` `GET/PUT /api/save` (one document per player, 409 between devices)
- `auth.ts` the admin key, players, invites, revoke/rekey; `limits.ts` rate limits and body caps
- `reports.ts` `POST /api/report`, the outbox, the GitHub forwarder and the server's error reports
- `admin.ts` the admin CLI (`npm run server:admin`)
- `backup.ts` backups: manifest, retention, mirror, the nightly schedule; `move.ts` export/import with checksums;
  `datacli.ts` their CLI (`npm run server:backup`, `npm run server:move`)
- `ops.ts` the `/status` ops blocks, disk budget, error count, test/service mode; `log.ts` the rotated log file
- `run.ts` the supervisor (`npm run server:run` from a checkout); `updater.ts` its parts: the clone, the CI check,
  release builds, the state file (`releases/state.json`), the pre-update backup and its restore
- `setup.ts` first-time setup and the service files (`npm run server:setup`)
- `storage.ts` the data folder: atomic gzip documents with their last versions, `server.json`, and `server.lock`
  (one server per data folder: a second one, in another terminal or as the service, refuses to start)

Build: `npm run server:build` (typecheck with `tsconfig.server.json`, then `vite build --config vite.server.config.ts`
into `dist-server/`; it never touches `dist/`), then `scripts/serverlayout.mjs` checks the layout: every entry and
shared chunk at the root of `dist-server/` (the server finds the app folder as the parent of its own).
