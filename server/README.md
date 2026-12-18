# Hollowmarch home server

The game's own server (plan: `docs/SERVER.md`, spec: `docs/design/server-s1.md`). Today (S1.2) it serves the client
build on one address, answers `/status`, `/api/health` and `/api/me`, keeps its data folder and invites players.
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

## Where things live

| What | Default | Change with |
|---|---|---|
| Port | 8787 on 127.0.0.1 only (never 5173, 80 or 443) | `HM_PORT`, `HM_HOST` |
| Data (realms, players, secrets) | `<home>/hollowmarch-server/data` (on Windows `C:\Users\<you>\hollowmarch-server\data`) | `HM_DATA_DIR` |
| Backups | `<home>/hollowmarch-server/backups`, 14 kept | `HM_BACKUP_DIR`, `HM_BACKUP_KEEP` |
| Client build served | `dist/` of this folder | `HM_BUILD_DIR` |
| Config file (optional) | `<home>/hollowmarch-server/config.json` | `--config <file>` or `HM_CONFIG` |

Precedence: defaults, then the config file, then environment variables. The config file is JSON with the same keys
as `ServerConfig` in `server/config.ts` (`port`, `host`, `dataDir`, `buildDir`, `backupDir`, `backupKeep`,
`saveVersionsKeep`, `publicUrl`, `trustProxy`); relative paths in it are relative to the file. The data and backup folders must be
outside this folder (updates replace it). Secrets never go in the repo.

## Files

- `main.ts` entry point (config, start, clean stop on Ctrl+C, SIGTERM, Ctrl+Break and an IPC `shutdown` message)
- `config.ts` config loading and validation
- `app.ts` the HTTP server (`startServer`, used in-process by `tests/server*.test.ts`)
- `static.ts` the client build: MIME types, SPA fallback, no path traversal
- `api.ts` `/status` and `/api/*`
- `auth.ts` the admin key, players, invites, revoke/rekey; `limits.ts` rate limits and body caps
- `admin.ts` the admin CLI (`npm run server:admin`)
- `storage.ts` the data folder: atomic gzip documents with their last versions, `server.json`, and `server.lock`
  (one server per data folder: a second one, in another terminal or as the service, refuses to start)

Build: `npm run server:build` (typecheck with `tsconfig.server.json`, then `vite build --config vite.server.config.ts`
into `dist-server/`; it never touches `dist/`).
