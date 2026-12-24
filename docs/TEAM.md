# The studio: who owns what

The lead session is the orchestrator; how it works with these agents is in `docs/WORKFLOW.md`. All are subagents in
`.claude/agents/`, called with `subagent_type: "<name>"`; their models and effort are set there.

## Roles (plan and review what they own)
| Role | Owns |
|---|---|
| `game-designer` | `docs/design/*` specs, balance numbers in `src/data/*` |
| `gameplay-programmer` | `src/game/*`, feature data, adventurer behaviour, the server's game side |
| `world-builder` | `world.ts`, `game/realm/` lands, places, zones, nodes, monsters |
| `narrative-designer` | names, lore, flavor, chat lines, goal text, UI copy |
| `technical-artist` | `src/render/*`, `render/three/*`, sprites, the look bench |
| `sound-designer` | `src/audio/*`, sound triggers, ambience by place, weather and time |
| `ui-ux-designer` | `src/ui/*`, `style.css`, `index.html`, how onboarding is presented |
| `engine-programmer` | performance, `save.ts` / `state.ts` migrations, `server/`, `src/net/`, `scripts/*`, build |
| `qa-tester` | review verdicts, scenario and regression tests |
| `live-ops` | player-report triage, `docs/design/balance-log.md` |

A piece that two roles own (a new building: world and art) gets one lead role; the other plans its part as a later wave of
the same feature.

## A feature's life
Spec by the game designer (`docs/design/<slug>.md`, a roadmap line `(spec: …)`; keep about three ready ahead) → critics →
the loop of `docs/WORKFLOW.md` → release → player reports and the critics' playtest come back as roadmap lines. Small
fixes, polish and performance work need no spec and no panel.

## Critics panel
Five read-only critics advise the orchestrator. Each judges through one lens and returns a verdict, a score out of 5, up
to three problems with their smallest fix, and one must-have.

| Critic | Lens |
|---|---|
| `critic-editor` | originality (no copying other games), coherence with the game's identity, ambition against cost, polish |
| `critic-arpg` | combat feel, loot excitement, builds, monsters and bosses, power curve |
| `critic-skiller` | progression pacing, skills, gathering and crafting loops, offline progress, the player's time |
| `critic-sim` | simulated adventurers, social life, economy and market, a world that changes |
| `critic-newcomer` | the first minutes, clarity, readability, clicks, feedback, phone |

**When it sits**
- Greenlight: every new spec, and any feature bigger than one session (you write a ten-line pitch if there is no spec).
  `critic-editor` plus the two most relevant lenses, in parallel; `critic-newcomer` whenever the player meets the feature in
  the interface or in the first hour.
- Playtest: at the end of a night, or once three features have shipped since the last one. `critic-newcomer` plus one or two
  lenses that match what shipped, on a worktree of main.
- A balance pass that weakens something players use: one quick take from the matching lens.

**How you decide**
- GREENLIGHT: no REJECT and an average of at least 3.5. The must-haves become acceptance criteria.
- REWORK: anything between. The game designer revises once, then you decide.
- REJECT: two critics reject, or the editor shows that it copies another game. Drop it or rethink it from scratch.
- Playtest: IMPROVE problems become roadmap lines tagged `(critics)`; RETHINK goes to the game designer.
- You may overrule the panel, with the reason written down. Every decision: a `## Panel` section in the spec and one line in
  `docs/CRITICS.md`.
