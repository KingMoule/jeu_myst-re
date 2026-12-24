# Hollowmarch — project instructions for every coding agent

One source for all tools: Codex reads this file directly, Claude Code through the import in `CLAUDE.md`. Keep it under
150 lines: facts and rules that every task needs. Where everything else goes: `docs/README.md`.

## Read only what the task needs
- Any work in the repo: `docs/AGENT_RULES.md` (git, the owner's PC, tests, reports).
- Before planning what to build: `docs/OWNER.md` (what the owner wants, and what is on hold).
- Before changing game logic, data, saves, server or tests: `.claude/rules/simulation.md`.
- Before drawing or changing the look or the UI: `.claude/rules/graphics.md`.
- Tasks offered to Codex: `docs/CODEX_TASKS.md`. Notes between the tools: `docs/CODEX_HANDOFF.md`.
- `docs/ROADMAP.md`, `docs/DEVLOG.md` and `docs/SERVER.md` are long: search them, never read them whole (newest DEVLOG
  entry last).

## The owner's rules (non-negotiable)
- This is a **mystery game** for the repo owner. **Never reveal game content, mechanics, plans or changes to the owner**
  in chat, PR descriptions, questions or task lists. Talk to them in French, about process only: "a new update is live",
  the URL, what you need from them. Repo files (docs/, src/) are the spoiler zone; the owner has agreed not to read them.
- The game text and UI are in **English**. The game never ends.
- Draw on the owner's tastes (ARPG loot, skilling, MMO life, survival and crafting, colony and economy sims) **without
  copying** any existing game's mechanics, names, characters or art.
- Usage is limited: slices small enough to release on their own. Don't rewrite what works. No new runtime dependency.

## Stack
- TypeScript + Vite, Canvas 2D + Three.js (the 3D view; the only runtime dep). `npm run dev`, `npm run build`, vitest.
- Deployed to GitHub Pages by `.github/workflows/deploy.yml` on every push to `main` (tests must pass).
- Live URL: https://kingmoule.github.io/jeu_myst-re/

## Architecture (src/)
- `core/` rng (seeded mulberry32 + noise), util.
- `data/` pure data: skills + XP curve, items/materials/affixes/nodes, monsters/zones, recipes, names/chat lines.
  `data/book/` is where an item is described once with all its links (`docs/design/items2.md`).
- `game/state.ts` the **saved** state types (`GameState`) + stat formulas. Anything in GameState is persisted.
- `game/world.ts` deterministic world gen from `WORLD_SEED` (map, town, nodes, spawners), A* pathfinding.
- `game/game.ts` `Game`: player, monsters, combat, loot, crafting, vendor, goals, events (`on/emit`).
- `game/sim.ts` `Sim`: the simulated players (agents): sessions, task choice, gathering, fighting, crafting, trading
  (belief-based pricing), chat, rifts, and `catchUp()`, the coarse offline simulation used when the player returns.
- `game/market.ts` order book (price-time priority, resting price, tax) + gear listings.
- `game/save.ts` save/load/migrations/export. `game/goals.ts` guided onboarding goals.
- `game/realm/` the big world the home server runs (chunks, lands, towns, adventurers near players); `net/` the page's
  side of it. Solo play in the browser uses the small world: a change must hold in both.
- `render/` procedural pixel-art sprites (string matrices) + renderer (chunk-cached terrain, y-sorted entities).
  `render/three/` the 3D view (default): voxel models built from the sprites, height-shaped terrain, water, 3D houses.
- `ui/` DOM UI (panels, market, crafting, tooltips, chat). `audio/` procedural sound.
- `server/` the home server (`docs/SERVER.md`): the same `src/game` core in Node, its own build and tsconfig.

## Save compatibility (players keep playing during development)
Old saves always load and content ids (materials, bases, nodes, monsters, recipes) are **immutable** once released: add,
don't rename. The rules for a changed shape are in `.claude/rules/simulation.md`. World gen may change; a player whose tile
becomes unwalkable is moved to town.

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
