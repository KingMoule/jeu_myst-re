# New skill: Stonewright (spec, pre-production 2026-12-16)

## 1. Fantasy, pillar, priority
Cut stone from the realm's crags, dress it square in a yard of chisels and dust, and leave your mark on something
everyone walks past: a waystone on the road, a stone footing under the fen stockade, a watchtower over the ash hills.
The realm visibly gets built, by the player and the adventurers together, and stays built. Pillars: 3 (many paths:
hones feed combat, blocks feed the market), 1 (consequences in the living world), 5 (works have courses that keep
rising). Owner priorities 1 (a new skill) and 4 (adventurers building together). It answers the roadmap's "Housing?"
line without overlapping the croft (Homestead): this is public building, not a home.

## 2. How it plays (builds on gathering nodes in data/items.ts, recipes.ts, game/outpost.ts, game/caravans.ts)
- **Quarry.** New crag nodes in every zone, worked with Stonewright itself (one skill cuts and dresses, as Talismanry
  owns its trophies). Same node rules as other gathering (charges, regrowth, lore later).
- **Dress.** At the Mason's Yard (new station outside the east gate): 2 raw stone -> 1 block; 1 block + a binder ->
  1 hone. Kind `crafting` in `SKILLS`.
- **Hones (combat path).** Use to put an edge on the weapon: +damage % for 8 min, an "edge" slot separate from
  alchemy tonics (so `pot_wrath` users still want it, but a hone alone is weaker than the matching tonic).
- **Works (the sink and the spectacle).** Six fixed sites, each with 3 courses (visible stages: footing, wall, crown).
  A course needs N blocks of its tier, pooled realm-wide: the player and adventurers deliver at the site's plinth.
  A finished course changes the model in the world and turns on its effect for everyone (sim included). A plaque
  names the top three contributors per course (the player can be one). Courses never decay; once all 3 are done
  the work is finished for good. New works arrive with new zones (endless, horizontal).
- **Goal**: "First Course": deliver 10 blocks to the Brindle Waystone.

## 3. Content and numbers (IDs immutable once shipped)
Skill `stonewright` (icon 🧱). Nodes / raw / block / hone, tier, level, base value:
| T | Lvl | node | raw (value) | block (value) | hone, binder, effect |
|---|---|---|---|---|---|
| 1 | 1 | `crag_field` | `st_fieldstone` (3) | `blk_field` (9) | `hone_field`, log_pine, +5% |
| 2 | 15 | `crag_slate` | `st_fenslate` (9) | `blk_slate` (24) | `hone_slate`, hide, +7% |
| 3 | 30 | `crag_scoria` | `st_scoria` (22) | `blk_scoria` (55) | `hone_scoria`, cinder, +9% |
| 4 | 45 | `crag_rime` | `st_rimestone` (48) | `blk_rime` (115) | `hone_rime`, frost_shard, +11% |
Raw stone is priced under the same tier's ore (5/13/30/66) because it is plentiful; a block is 2 raw plus labour.
Hone bonuses sit about a third under the tonics so stacking both is a choice, not a must. XP per action like Mining's
curve at the same tier; dressing gives 1.5x a cut.
Works (`wk_*`), tier, blocks per course (40 / 80 / 140 x tier factor 1, 0.8, 0.6, 0.5), effect per course:
- `wk_brindle_way` (T1, town road): road move speed +4/+7/+10% in the Greenwood. First work, the onboarding one.
- `wk_fen_footing` (T2, Sallowmere): watchfire rest x2 -> x2.2/x2.4/x2.6.
- `wk_fen_causeway` (T2, Mirefen road): caravans +5/10/15% speed on that turn (fewer ambush rolls).
- `wk_ash_tower` (T3, Scorchwell if Outpost 2 ships, else the Ashen Reach road fork): ambush telegraph +1/+2/+3 s.
- `wk_ash_cairns` (T3): +3/6/9% Stonewright speed realm-wide (the masons' own reward).
- `wk_rime_beacon` (T4, Whitewold edge): night vision ring in the Whitewold +10/20/30%.

## 4. Simulated adventurers
- A `mason` interest weight (like trappers): ~15% of agents. They quarry their tier, dress at the yard, deliver 60% of
  blocks to the lowest-filled work of their tier and sell the rest (and hones) on the book with belief pricing.
  Fighters buy hones before elite camps and world bosses (real demand).
- Expected pace: a T1 course fills in ~2-4 real hours with no player; a player doubles that pace. Coarse catch-up
  credits deliveries offline (the world keeps building while the player is away).
- Lines (real events only): course finished ("The Brindle Waystone has its second course. My mark's on the plaque!"),
  delivery, hone applied before a camp, a plaque shout-out when the player tops it ("{player} hauled half that wall.").
  Hover tag: "Dressing stone at the Mason's Yard", "Laying blocks at the Fen Footing".

## 5. Economy
Faucets: raw stone (gathering), vendor sales at base value (small, tier-capped like ores). Sinks: works destroy blocks
(the main sink: 6 works x 3 courses x up to 140 blocks), hones are consumed, binders (logs, hides, cinder, rime shards)
gain a new demand. Ledger tags `works` (blocks destroyed, value), `hone` (used). Diag after release: block prices settle
between 0.9x and 1.6x base while a course is open; hide and cinder prices up less than 10%; works complete at the paced
rate above in a 7-day `balance.ts`; gold per agent-hour within +-3%.

## 6. Save impact
`skills.stonewright` XP: new key filled to 0 by `migrate()` (check the SkillXp fill path; Trapping set the precedent).
New optional `GameState.works?: { laid: Record<workId, number>; marks: Record<workId, [name, n][]> }`, normalised by an
`ensureWorks` (unknown ids dropped, counts clamped to the course totals). `edge?: { id, until }` on the player buffs.
No `SAVE_VERSION` bump. Old-save test: a pre-Stonewright save loads with XP 0 and no works.

## 7. Tickets (one session each)
1. **gameplay-programmer**: skill, nodes, materials, recipes, hones + edge buff (`data/skills.ts`, `data/items.ts`,
   `data/recipes.ts`, `game/game.ts` buff hook, `save.ts`). Tests `stonewright.test.ts`.
2. **world-builder** (parallel with 1): crag placement per zone (own RNG stream), Mason's Yard station, work sites and
   plinths (`game/world.ts`, `data/places.ts`); crag sprites and yard facade (`render/`, `three/buildings3d.ts`).
3. **gameplay-programmer** (after 1+2): works: delivery, courses, effects, plaques (`game/works.ts`, `data/works.ts`,
   effect hooks in outpost/caravans/movement). Tests `works.test.ts`.
4. **gameplay-programmer** (after 3): sim masons, hone buyers, coarse catch-up (`game/sim.ts` hook, `game/works.ts`).
5. **technical-artist** (after 3): three course stages per work as sprites/voxel models, dust puff on a laid course.
6. **narrative-designer** (any time): skill desc, item descs, plaque text, chat lines (`data/works.ts` lines block).
7. **ui-ux-designer** (after 3): work panel (course bar, plaque, your share), map pins, phone layout (`ui/`).

## 8. Acceptance, watch, scope
Tests: a cut needs the level; 2 raw -> 1 block; the hone buff applies, expires, does not stack with itself but stacks
with a tonic; a delivery fills a course and overflow carries to the next; a finished course's effect is on for the
player and agents and survives save/load; plaque ranks are stable; 8 h catch-up delivers blocks without exceeding the
course totals; old save loads. Watch: Stonewright level spread at day 3, share of blocks from the player vs the sim,
hone uses per hour by fighters. Out of scope: player houses, free placement of buildings, demolition, stone gear.

## Panel
Greenlight 2026-12-16 (06:34 UTC session): critic-editor GREENLIGHT 4, critic-skiller REWORK 3.5, critic-sim GREENLIGHT
4.5 (avg 4.0, no reject) → **GREENLIGHT**, launch scope cut to T1–T2. Acceptance criteria from the panel:
- Launch T1 and T2 stone only, and two works (`wk_brindle_way`, `wk_fen_footing`); the rest follow (editor).
- A solo player finishes the "First Course" goal in one session and sees the stage-1 model change in the world; a
  finished course survives save/load (editor, skiller). A per-player share bar on each work.
- Hones are worth buying (elites/bosses edge or priced under tonics) and the sim shows real hone purchases (sim).
- Course pace 2–4 h per T1 course in the diag; delivery tests (overflow carry, 8 h catch-up never past course totals);
  a roadmap line for works after the first six or repeatable upkeep courses (sim).
