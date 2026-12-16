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

### Restart directions
(none yet: waiting for the owner)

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
- **Machine**: the owner's PC (8 GB RAM, SSD, Ethernet preferred), Windows or Linux, Node 24 LTS, Git.
- **Same origin**: the server serves the client build (`dist/`), `/api/*` (HTTP JSON) and `/ws` (WebSocket). Client
  and server versions therefore always match. The client is in server mode when it is loaded from the server (a
  build-time or origin check); the GitHub Pages build stays solo.
- **Reaching it**: a tunnel provides the public HTTPS address and TLS without opening router ports: Tailscale Funnel
  preferred (stable `*.ts.net` name, no domain to buy), Cloudflare Tunnel with a domain as the alternative.
- **Identity**: invite links carry a secret player key (the owner's admin key creates invites); the key is moved from
  the URL into local storage on first load and sent as a header. No passwords.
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
- **S1, server saves and reports** (1-2 nights): each player's realm is stored on the server (upload the packed or
  gzip state, versioned; refuse an older `savedAt` over a newer one); the client in server mode loads and saves
  through the API behind the storage adapter (phase 0); reports and play data go to the server. Value: no browser size
  limit, play from any device, backups, friends report bugs without an account.
- **S2, living realms**: the server keeps each player's realm running while they are away (headless `Game` in Node,
  coarse tick), so coming back needs no catch-up. One writer at a time: while a client plays, the client owns its
  realm and the server pauses it; when the client leaves (heartbeat timeout), the server resumes it.
- **S3, the shared realm** (the big one): `Game` supports several players (a players map; what is `g.p` today becomes
  the acting player's context; per-player actions, paths and targets; adventurers react to every player; market
  owners by player id). The server runs the authoritative tick; every UI action becomes an intent over the WebSocket
  (one table of intents); the server sends each client what is near it (interest management); the client renders a
  replica with interpolation and predicts its own movement. Spec first (game-designer and engine-programmer), the
  critics panel on what players see (each other, trading between players, chat), then tickets.
- **S4, growth**: the population grows within budget tests run on the server hardware, several realms or zone
  splitting if ever needed.

## Owner setup (when S1 is ready)
The Producer guides the owner in French, process only: the computer, Node and Git, a tunnel account, one setup script
(`server/setup`) that installs the service, the updater and the backups. Easiest: Claude installed on that computer,
so a local session does the setup with them.
