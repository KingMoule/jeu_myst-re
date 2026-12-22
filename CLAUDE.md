# Hollowmarch — instructions for Claude (autonomous development)

## Session start
After the cloud concurrency guard, before switching branches or assigning work, read
`docs/CODEX_HANDOFF.md` and follow its acknowledgement step. Keep it internal. Repeat on the
updated checkout if the handoff ID changed. See `docs/WORKFLOW.md` for the studio rules.

## The owner's rules (non-negotiable)
- This is a **mystery game** for the repo owner. **Never reveal game content, mechanics, plans or changes to the owner**
  in chat, PR descriptions meant for them, questions, or task lists. When talking to the owner (in French), only talk
  about process: "a new update is live", the URL, what setup you need from them. Repo files (docs/, src/) are the
  spoiler zone; the owner has agreed not to read them.
- The game text/UI is in **English**.
- The game never ends. Keep iterating: deepen systems, add horizontal content, keep the simulated MMO alive.
- Draw inspiration from the owner's tastes (ARPG loot like Diablo/PoE/Grim Dawn, OSRS/Melvor skilling, WoW, survival &
  crafting, colony/economy sims) **without copying** any existing game's mechanics, names, characters or art.
- Token budget is limited: prefer small, high-value vertical slices per session. Don't rewrite what works.
  Expensive models decide and judge, cheap ones build: **docs/WORKFLOW.md** (read it at the start of every session).

## Stack
- TypeScript + Vite, Canvas 2D + Three.js (the 3D view; the only runtime dep). `npm run dev`, `npm test` (vitest), `npm run build`.
- Deployed to GitHub Pages by `.github/workflows/deploy.yml` on every push to `main` (tests must pass).
- Live URL: https://kingmoule.github.io/jeu_myst-re/

## Architecture (src/)
- `core/` rng (seeded mulberry32 + noise), util.
- `data/` pure data: skills + XP curve, items/materials/affixes/nodes, monsters/zones, recipes, names/chat lines.
- `game/state.ts` the **saved** state types (`GameState`) + stat formulas. Anything in GameState is persisted.
- `game/world.ts` deterministic world gen from `WORLD_SEED` (map, town, nodes, spawners), A* pathfinding.
- `game/game.ts` `Game`: player, monsters, combat, loot, crafting, vendor, goals, events (`on/emit`).
- `game/sim.ts` `Sim`: the simulated players (agents): sessions, utility-ish task choice, gathering, fighting,
  crafting, trading (belief-based pricing), chat (always triggered by real sim events), rifts, and `catchUp()` —
  the coarse offline simulation used when the player returns.
- `game/market.ts` order book (price-time priority, resting price, tax) + gear listings.
- `game/save.ts` save/load/migrations/export. `game/goals.ts` guided onboarding goals.
- `render/` procedural pixel-art sprites (string matrices) + renderer (chunk-cached terrain, y-sorted entities).
  `render/three/` the 3D view (default): voxel models built from the sprites, height-shaped terrain, water, 3D houses.
  See "Graphics" below.
- `ui/` DOM UI (panels, market, crafting, tooltips, chat).
- `server/` (S1 in progress, owner decision 2026-12-16): the home server, see `docs/SERVER.md` and the build spec
  `docs/design/server-s1.md` (tickets S1.1-S1.8). `npm run server` runs it on port 8787; its own build and tsconfig. `src/game` must stay DOM-free
  so the same realm core runs in Node.

## Graphics (owner request, 2026-12-14: a polished, modern 3D look that keeps the game's general look)
- The game renders in 3D by default (`render/three/world3d.ts`, WebGL under the 2D canvas). Classic 2D stays available
  (`settings.classic2d`, `?2d` in the URL) and is the automatic fallback without WebGL: **both must keep working**.
- Anything standing in the world must be drawn with `Renderer.drawSprite`: in 3D every sprite canvas becomes an instanced
  voxel model automatically (`three/voxel.ts`). Raw `ctx` drawing of standing things floats as a flat overlay in 3D.
- Ground marks (rings, telegraphs, stair props) go through `Renderer.onGround` (or the 3D decal ctx for modules), so
  feet and walls cover them. Names, bars, text and effects stay 2D overlays placed with `worldToScreen(x, y, h)`.
- Light of the day: `render/daylight.ts` (cosmetic day/night on the wall clock). Pin it with
  `window.__renderer.dayOverride = 0.8` (night) when testing; `npm run shot` has a `night` view.
- New stations get a 3D house wearing their 2D facade; anything that is not a house needs a case in
  `three/buildings3d.ts`. Buildings fade while the player is behind them.
- Cloud sessions cannot look at the screen: keep visual changes small and safe there; bigger visual work is best done
  in a local `/dev` session (browser preview). Ideas are in the roadmap's Graphics section.

## Save compatibility (players keep playing during development!)
- Bump `SAVE_VERSION` in `state.ts` and add a migration in `save.ts` `migrations[oldVersion]` whenever the saved
  shape changes in a way defaults can't cover. Never edit released migrations. `migrate()` also fills missing fields.
- Content IDs (materials, bases, nodes, monsters, recipes) are **immutable** once released. Add, don't rename.
- World gen may change; the player is moved to town if their tile becomes unwalkable.
- Add a test with an old-save fixture when you write a migration.

## Development loop (each session)
1. Fetch origin. Fast-forward only on a clean main checkout. **Player reports first:** `npx vite-node scripts/report.ts` lists open GitHub issues labelled
   `player-report` (sent from the in-game 🐞 button / Settings); `npx vite-node scripts/report.ts <n>` decodes one's game
   data into a digest (errors, gear, time split, xp/h, kills, deaths, economy). Fix bugs before anything else; use
   balance reports and `npx vite-node scripts/balance.ts [days] [seed]` (simulated adventurers) for tuning. Close a
   fixed issue with a spoiler-free comment ("Fixed in vX.Y.Z"). Then read `docs/ROADMAP.md` (pick the top unchecked item, or the most valuable small one) and the latest
   entries of `docs/DEVLOG.md`.
2. Create a branch `feat/<short-name>`. Implement a small vertical slice. Keep it fun, readable, original.
3. `npm run build` must pass, and the tests your change touches: `npx vitest run --changed origin/main` (add the
   scenario tests of the systems you touched). The full `npm test` runs on GitHub for every PR and gates the merge, so
   do not run it again on the owner's PC (several agents at once pinned it at 100% CPU, 2026-12-19). Never bump
   package.json by hand before testing: a changed package.json makes `--changed` run every file (the release script bumps after). For gameplay/visual changes, look at the game: the dev server in the
   browser (preview tools) locally, or `npm run shot` (headless screenshots into `shots/`, then Read the PNGs) —
   check for console/page errors.
   Every session also ships polish (graphics, UI/UX, general look): see "Polish lane" in docs/SESSION_PROTOCOL.md.
4. If the economy changed, run `DIAG=1 npx vitest run tests/diag.test.ts` and sanity-check prices/gold flows.
5. Update `docs/ROADMAP.md` (check off / add ideas) and append a short entry to `docs/DEVLOG.md`.
6. Leave the version bump to the release script (minor for features, patch for fixes). Add 0-2 teaser lines for it to
   `src/data/news.ts` (the owner reads them in the game after an update; rules at the top of that file).
7. Release with `node scripts/release.mjs all <minor|patch> <word>` (steps 6's version and the `vNEXT` entries are
   set by it; it rebases, checks, opens the PR with a generic title, waits for CI, squash-merges), then
   `node scripts/release.mjs deploy` to see the deploy workflow publish it.
8. Never break the live game: if unsure, keep the change behind a small flag or leave it for next session.

## Ways a dev iteration starts
- Recurring cloud scheduled task "Mystery game - nightly dev sessions": every hour at :30 from 23:30 to 7:30
  (America/Toronto), NIGHT mode (2026-12-15: the owner asked for nights only again after a 24/7 period).
- `/dev [hint]` in a local session in this folder — `.claude/skills/dev/SKILL.md` (local, can test in the browser).
- `/dev-cloud` — starts the cloud scheduled task immediately (`.claude/skills/dev-cloud/SKILL.md`).
Cloud sessions follow `docs/SESSION_PROTOCOL.md` (concurrency guard, SINGLE/NIGHT modes, parallel subagents).
The work is split like a game studio in three tiers (owner decisions, 2026-12-15 and 2026-12-20; `docs/WORKFLOW.md`):
the lead session is the orchestrator (Opus 5.6, high effort; owner decision 2026-12-21, Fable 5.2 before); the role subagents in `.claude/agents/` (game designer, gameplay
programmer, world builder, narrative designer, technical artist, UI/UX designer, sound designer, engine programmer,
QA tester, live-ops; Opus 5.6, high effort) decide the architecture and judge the result, with a critics panel
(`critic-*`); swarms of Sonnet 5.6 / Haiku executors (`builder`, `data-clerk`) build from their plans and others do the
chores (`test-runner`, `shot-checker`, `scribe`, `release-clerk`, `janitor`, `report-digester`). Roles and pipeline:
`docs/TEAM.md`; the night's board is `docs/SPRINT.md`, feature specs live in `docs/design/`.
All of them follow the loop above and must stay spoiler-free toward the owner.

## Design pillars
1. **A living realm** — simulated adventurers are the heart: they must visibly gather, fight, trade, craft, chat and
   react to the player and to world events. Every chat line or announcement comes from a real sim event.
2. **Player-driven economy** — prices come from agents' beliefs and the order book; track faucets/sinks in the ledger.
3. **Many paths to power** — combat, gathering, crafting and trading all progress the character and feed each other.
4. **Loot that matters** — rarity tiers, affixes, crafted vs dropped gear, bad-luck protection.
5. **Endless** — horizontal content first (new zones, skills, systems), then vertical (higher tiers, prestige-like
   loops) — never a final boss that "ends" the game.
6. **Respect the player's time** — the world keeps living offline; no punishment for absence; clear goals.
7. **Polished and modern** — constant improvement of the graphics, the UI/UX and the general look (owner request),
   refining the game's own look rather than replacing it.
