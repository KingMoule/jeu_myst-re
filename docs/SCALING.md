# Scaling plan (owner request, 2026-12-16)

The owner asked how everything holds up if they share the game with friends, the world keeps growing and the number of
simulated adventurers keeps growing. This is the plan. Phase 0 is groundwork that also helps solo play, so it ships now.
Phases 1 and 2 wait for owner decisions (sharing, the shared world is still parked: docs/ROADMAP.md "Parked").

## Where we stand (measured 2026-12-16, headless, seed 7, after the realm is forged)

| Adventurers | live update (game + sim) | offline catch-up, 8 h away | save (raw / packed) |
|---|---|---|---|
| 160 (today's cap) | 0.24 ms/frame | 0.8 s | 2.3 M / 1.1 M chars |
| 320 | 0.30 ms | 1.7 s | 3.8 M / 1.9 M |
| 640 | 0.32 ms | 3.8 s | 6.7 M / 3.4 M |
| 1280 | 0.37 ms | 8.5 s | 12.3 M / 6.1 M |

- The live sim is cheap and barely grows: only a slice of the realm is online at once.
- **Saves** grow linearly, ~9.5 k chars per adventurer (beliefs ~4 kB each, gear, deeds), plus the market's price
  history and the realm's snapshots, which also grow with the realm's age (~+0.1 M chars a day). Browser local storage
  holds ~5.2 M UTF-16 units per site: packed saves (v0.159.1) fit ~1000 adventurers today, and less as realms age.
- **Offline catch-up** grows with adventurers x time away: at 1280, a week away would take about 3 minutes.
- **Rendering** grows with what is on screen (Perf 3x/4x work: ~45-50 fps in the busy 3D scene with today's crowd).
- The world map is generated from the seed, not saved: a bigger map costs generation time and pathfinding, not save.

## Phase 0: a realm core that scales (now, solo play benefits)
1. **Bounded state** (roadmap FIRST item): ring buffers for price history and snapshots; compact adventurers (beliefs
   quantized or kept only for goods they trade; derived fields not saved). Target: < 3 k chars per adventurer and a
   30-day realm under ~2 M packed units. Budget tests in CI.
2. **Storage**: saves in IndexedDB (large quota), gzip with `CompressionStream` for periodic saves; a packed
   local-storage copy stays as the synchronous unload path and the fallback.
3. **Catch-up that scales**: simulate long absences by cohorts (adventurers grouped by level and trade, outcomes drawn
   per cohort, then spread back), time-budgeted, and off the main thread (Web Worker) so the page stays responsive.
   Target: one week away with 1000 adventurers under 10 s.
4. **Crowd rendering**: level of detail for distant adventurers (fewer voxels, no tag beyond a radius), a cap on
   per-frame label work, instancing kept. Grow the population only when the busy scene holds 60 fps on a mid laptop.
5. **Realm core stays portable**: `src/game` has no DOM access (today only `save.ts` touches local storage: keep it
   behind a storage adapter), stays deterministic for a seed, and its state is plain JSON. The same core must be able
   to run in a Web Worker and on a server. A test enforces it.
6. **Budget tests**: live update with 1000 adventurers, catch-up of 24 h with 500, a 30-day save's packed size. The
   population cap (`REALM_CAP`) only rises when all budgets pass.

## Phase 1: friends, each in their own realm (needs only the owner's OK to share the link)
- Works today: each friend gets a private realm in their browser, no cost. Gaps: bug reports need a GitHub account (a
  no-account report path needs a tiny server: the same Cloudflare setup as phase 2); progress lives in one browser
  (the backup code is the only transfer); weak phones need the quality settings.

## Phase 2: one shared realm (option A, parked until the owner says go)
- **Authority**: the realm core runs in a Cloudflare Durable Object (one per realm). Clients send intents (move,
  attack, gather, craft, trade); the server sends deltas of what is near each player (interest management) over
  WebSockets. The solo game stays; a solo character can be imported.
- **Cost control**: the realm runs while someone is connected and catches up on wake (the catch-up from phase 0), so
  an idle realm costs nothing. Live sim cost is tiny (table above); a realm of friends fits a small plan.
- **Persistence**: realm snapshots in the Durable Object's storage every few minutes plus on idle, compacted; player
  profiles keyed by an invite code (no passwords for a circle of friends).
- **Economy**: one shared order book; adventurer counts and faucets tuned to the number of real players.
- **Growth beyond friends**: several realms (shards), then zones split across objects; moderation and chat filters.
- Owner setup first: a Cloudflare account and two GitHub secrets (see docs/ROADMAP.md "Parked").
