# Hollowmarch home server

The game's own server (plan: `docs/SERVER.md`, spec: `docs/design/server-s1.md`). Today (S1.0) it serves the client
build on one address and answers `/status` and `/api/health`. It uses Node's built-in modules only.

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
`saveVersionsKeep`, `publicUrl`); relative paths in it are relative to the file. The data and backup folders must be
outside this folder (updates replace it). Secrets never go in the repo.

## Files

- `main.ts` entry point (config, start, clean stop on Ctrl+C, SIGTERM, Ctrl+Break and an IPC `shutdown` message)
- `config.ts` config loading and validation
- `app.ts` the HTTP server (`startServer`, used in-process by `tests/server*.test.ts`)
- `static.ts` the client build: MIME types, SPA fallback, no path traversal
- `api.ts` `/status` and `/api/*`
- `storage.ts` the data folder: atomic gzip documents with their last versions, `server.json`, and `server.lock`
  (one server per data folder: a second one, in another terminal or as the service, refuses to start)

Build: `npm run server:build` (typecheck with `tsconfig.server.json`, then `vite build --config vite.server.config.ts`
into `dist-server/`; it never touches `dist/`).
