# Hollowmarch — project instructions for every coding agent

One source for all tools: Codex reads this file directly, Claude Code through the import in `CLAUDE.md`. Keep it under
150 lines: facts and rules that every task needs. A rule for one area goes to `.claude/rules/` (loaded with the files it
names); a procedure goes to `docs/` or a skill.

## Read only what the task needs
- Before drawing or changing the look or the UI: `.claude/rules/graphics.md`, then `docs/ART_DIRECTION.md`.
- Tasks offered to Codex: `docs/CODEX_TASKS.md`. Notes between the tools: `docs/CODEX_HANDOFF.md`.
- `docs/ROADMAP.md` and `docs/DEVLOG.md` are very long: search them, never read them whole (newest DEVLOG entry last).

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
  See `.claude/rules/graphics.md`.
- `ui/` DOM UI (panels, market, crafting, tooltips, chat).
- `server/` (S1 in progress, owner decision 2026-12-16): the home server, see `docs/SERVER.md` and the build spec
  `docs/design/server-s1.md` (tickets S1.1-S1.8). `npm run server` runs it on port 8787; its own build and tsconfig. `src/game` must stay DOM-free
  so the same realm core runs in Node.

## Save compatibility (players keep playing during development!)
- Bump `SAVE_VERSION` in `state.ts` and add a migration in `save.ts` `migrations[oldVersion]` whenever the saved
  shape changes in a way defaults can't cover. Never edit released migrations. `migrate()` also fills missing fields.
- Content IDs (materials, bases, nodes, monsters, recipes) are **immutable** once released. Add, don't rename.
- World gen may change; the player is moved to town if their tile becomes unwalkable.
- Add a test with an old-save fixture when you write a migration.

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
