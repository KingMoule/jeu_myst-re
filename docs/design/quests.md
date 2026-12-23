# Quests and the Questbook (spec, pre-production 2026-12-19, revised after the panel)

Owner request (2026-12-19, translated): "Put a team of agents on adding quests (and a questbook) after the intro quests.
Some must be complicated, with clear clues in the description; others must be complicated and multi-step, and link the
different systems." Longer than the usual 80 lines: it is a program (engine, UI, three kinds of content, sim hooks),
built in two phases (§8): a player-facing chapter 1 first, rotating notices and adventurer play second.

## 1. Fantasy, pillars, priority, loops
**Fantasy**: "The realm keeps secrets, and I can work them out." A line cut into a lookout rail, a drowned shrine that
asks for three things, a long errand for the stockade that sends you from the woods to the bench, to a builder you can
see working, to a camp, to the market, to a chest nobody else knows about. Later, adventurers chase the same bounties,
solve the week's riddle before you, and say so at the campfire.
**Pillars**: 3 (many paths: every chain crosses systems), 1 (adventurers play roles, compete, gossip), 6 (clear goals
after the guided path, bounded waits, nothing lost by abandoning), 5 (endless: rotating riddles, bounties, rites).
**Priority** (docs/SESSION_PROTOCOL.md): owner request 2026-12-19, on top of priority 1 (content at every stage) and the
2026-12-18 linked-loops request. **Loops** (docs/design/loops.md): feeds L1, L2, L4, L5, L7, L8, L9, L13, L14, L15;
draws on all of them. Quests route between loops and are never a loop of their own: every quest touches at least two
loops and every chain at least five (lint).

## 2. The quest model (pure data in `src/data/quests.ts`, runner in `src/game/quests.ts`)
A quest is a `QuestDef`, distinct from the adventurers' `GuildQuest` in guilds.ts. There are three kinds: `riddle`
(work out where, when and with what), `chain` (one step per system) and `rite` (repeatable, from the notices, §3c).
```ts
interface QuestDef {
  id: string;                 // 'q_red_hour': a content id, immutable once released
  kind: 'riddle' | 'chain' | 'rite';
  title: string; giver: Giver;          // { place } | { station } | { factor } | { tale } | { board }
  band: [number, number];     // combat levels it is written for (shown as "Level 6-14"; offered from band[0]-3)
  needs?: { quests?: string[]; goals?: string[]; skill?: [SkillId, number] };
  sites?: string[];           // place/station ids it uses: not offered in a realm that lacks one (Realm 2.0 safe)
  clue?: string; nudges?: [string, string]; facts?: Fact[];   // riddles (§3a rules; facts feed the lint)
  steps: StepDef[]; reward: Reward; journal: string;          // journal: the epilogue for the Journal tab
}
interface StepDef {
  text: string; sys: SysIcon; // objective line; the system icon shown while the step is still ahead
  goal: Cond;                 // an act counter, a state check, or any-of (many paths)
  when?: { part?: DayPart[]; season?: string; fullMoon?: true };
  where?: { site?: string; zone?: number; land?: string; r?: number };
  holding?: { id: string; qty: number }[]; take?: true;   // checked (and taken) when the goal fires
  role?: RoleDef;             // an adventurer plays a part (§4), always with a fallback
  miss?: string[];            // near-miss lines (right place, wrong time or items)
  mark?: GoalTargetSpec | 'zone' | 'none';
}
type Cond = { act: ActKind; id?: string; n: number } | { have: string; n: number } | { level: [SkillId, number] }
  | { depth: number } | { found: string } | { any: Cond[] };
```
**The act bus**: one method, `Game.act(kind, id?, n = 1, extra?)`, which emits `'act'`. Each act is a one-line hook
where the player already does the thing. The name `deeds` is not used because adventurers already have their own. Acts
are the player's alone, and in S3 they carry the acting player's id.
- Kinds: `kill` (`extra` marks an elite, a camp leader or a regional), `camp`, `boss`, `gather`, `craft`, `cook`,
  `brew`, `eat`, `quaff`, `use` (place or station), `search`, `lay`, `delve`, `buy`, `sell`, `contract`, `caravan`,
  `give`, `plant`, `harvest`, `enchant`, `carve` and `party`.
- `buy` and `sell` count trades on the book only, never the General Goods vendor.

**The runner** offers a quest when its needs are met and its sites exist.
- Functions: `ensureQuests`, `offer`, `accept`, `abandon` (progress is kept, the quest goes back to Available),
  `onAct`, `tickQuests` (1 Hz state checks) and `claim`.
- Load is small: only the current step of each of at most 8 active quests listens.
- A step whose goal already holds when it starts completes at once, so an old save is never asked to redo a one-time
  deed.
- The runner draws no rng. Picks (such as a role) hash the seed, the quest id and the accept time over the sorted
  agents.

**Coexistence with the guided goals** (must-have, tested in Q1 and Q2):
- The Questbook stays hidden until goal `gear` is done. It then opens with a one-time welcome page: "The guided goals
  carry on in the goal bar. Quests are extra roads; take them when you like."
- While guided goals remain, the HUD goal slot and the goal marker belong to the guided goal. A pinned quest shows as a
  second line ("Quest: ...", tap to open the book) and has no marker. Accepting a quest never pins it automatically.
- Once every guided goal is done, the pin takes the slot and the marker. There is never more than one marker.
- No quest asks for a guided goal's deed as is. A quest that uses the same place adds a condition (a time, items) and
  `needs` that goal done (for example R1 needs `cairn`).

**Saved state** sits on `PlayerState`, per player for S3, and is made on the first accept.
- Shape: `quests?: { v: 1; a: Record<id, { s; c; t; who? }>; d: string[]; j: string[]; pin?; title?; titles: string[];
  seen: string[]; rc: Record<pool, cycle>; pity: number }`.
- Size: at most 8 active quests, under 2 kB when everything is done (a test checks it).
- Realm: `GameState.questRealm?: { first: Record<id, string> }` (phase 2: the first solver of a week's riddle).

**Save version**: `SAVE_VERSION` goes from 1 to 2 with `migrations[1]`.
- For saves past `gear`, the migration creates `player.quests` (the book opens with its welcome page). It fills `j`
  with the places the player has already read.
- Fixture `tests/fixtures/save-v1-quests.json`, a real packed v0.188 save. The test loads it and checks that `quests`
  is made and nothing else changes. Save, load, save must be byte-identical.
- If another branch bumps the version at the same time, the Producer assigns the number.

## 3. Kinds and authored examples (final text by the narrative designer)
**(a) Riddles.** A lint test enforces these fairness rules.
1. Every clue encodes 2 or 3 facts, each of a kind the game shows:
   - a place name (map, hover);
   - a day part (the HUD dial);
   - a season (the season chip);
   - the moon (the dial's tooltip says "Full moon in N days"; Q2 adds it);
   - an item name exactly as its tooltip gives it.
2. **Bounded waits.** Every timed step's window recurs within 40 minutes: day parts come round every 36 minutes. A
   rarer window (the full moon, a season) is only ever a bonus or an `any` branch, never the only way through. A
   timed step shows "Dusk in 12 min" on its card. A chain never puts a timed step before its last two steps.
3. **Near-miss lines.** The right place at the wrong time, or without the items, answers with a `miss` line ("The
   stones are only grey. Not in the plain light of day."). A guess is never met with silence.
4. **Two nudges.** They unlock after 20 and 60 minutes of play with the riddle active. In phase 2 they also unlock at
   once when an adventurer who solved it tells it at a campfire. The second nudge names one fact outright.
5. **Markers.** The marker shows only the zone until the place has been found. When a riddle starts, its clue pops up
   once as a card with an "Open Questbook" button.

Riddles:
- **R1 `q_red_hour` "The Red Hour"** (Level 6-14, Greenwood; needs `cairn`).
  - Opener: climbing the Old Lookout. Clue: *Cut into the lookout's rail: "Wayfarers leave a stone for the road. Leave
    yours when the sky turns red, not in the plain light of day, and the road will remember your name."*
  - Facts: Wayfarer's Cairn, Dusk. Step: use the cairn at Dusk; it counts even if today's stone is already laid.
  - Reward: 80 g, journal, the title *Roadfriend*.
- **R2 `q_drowned_asks` "What the Drowned One Asks"** (Level 16-26, Mirefen).
  - Opener: the first reed clearing at the Drowned Shrine. Clue: *"Bring me a green thing from the water's edge, a
    silver thing from the deepest pool, and a handful of the dark the Lurkers leave behind. Come when the sun has
    gone and the town's windows are lit."*
  - Facts: Mirewort, Raw Pike, Dim Essence, Night. Step: use the shrine at Night holding all three, which are taken.
    Miss lines cover none of the items, some of them, and daylight.
  - Reward: 260 g, a reward chest (amulet or ring), journal.
- Chapter 2 riddles:
  - **R3 `q_threefold` "The Threefold Edge"** (30-40). The Banked Forge's embers say: *"Copper for the heart, iron for
    the spine, cobalt for the edge. Quench all three where the fire has never gone out."* Use the forge holding one bar
    of each, then finish the Threefold Blank at a town Forge. The reward chest holds a weapon of the player's family.
  - **R4 `q_ring_company` "Company for the Stones"** (20-40). An adventurer's camp tale: *"The old rings get lonely. When
    the moon is up, stand in one wearing something you carved yourself from a beast you hunted."* Any Night works; a
    full moon doubles the Moonlit Vigil boon.
  - **R5 `q_sleepers_count` "The Sleeper's Count"** (44-56). The Sleeper's letter: *"I hid my brother's ring beneath the
    town, down the old stair. Count the floors so: the days I walked, times the dogs that came home."* His pages say
    "Day four" and "three of the dogs came home". The ring lies under a loose flagstone at Hollow Stair depth 12, and
    nudge 2 says "12".

**(b) Chains.** Each step touches a different system, shown in brackets.
- Future steps show only their icon, so the road ahead is visible without spoilers.
- `any` keeps many paths open (brew it or buy it).
- Goods a step takes are checked only at that step. Spending them earlier just means getting them again.
- **Role fallback.** A role is held for its whole step, not only at accept. If the adventurer leaves, is busy for 10
  minutes or dies, another adventurer in band takes it. If none can, a stand-in townsperson does. Every role step also
  has an `any` branch with a plain deed, and the lint asserts it.
- **C4 `q_bread_bristles` "Bread and Bristles"** (Level 8-14, Brindlehollow), the book's first page. None of its steps
  repeats a guided goal.
  1. [trapping] Bring 4 Thistlehog Quills from your snares.
  2. [field] Harvest 3 Hearthroot; it grows while you are away.
  3. [hearth] Simmer 2 Hearthroot Stews.
  4. [contracts] Fill one Contract Board request.
  5. [camp] Clear the Briar Hideout.
  6. [party + camp tales] Sit at a lit road camp with an adventurer in your party, or with any adventurer sitting up
     there.
  - Reward: 150 g, Cooking xp, the title *Good Company*.
- **C1 `q_palisade` "Stakes Against the Silt"** (Level 14-24; giver: the factor at Sallowmere Stockade).
  1. [logging] Fell 12 Oak Logs.
  2. [workbench] Saw 8 Oak Planks.
  3. [adventurers] Give the planks to {builder}, a real adventurer at the stockade whose Need is posted for them
     (needs.ts), or to the factor (fallback).
  4. [camp] Clear the Gulper Wallow.
  5. [market] Buy 3 Mending Draughts on the Trading Post and hand them to the factor.
  6. [place secret] Open the Sunk Chest under the Stilt Lantern's stilts at Night.
  - Reward: 450 g, a reward chest, the keepsake *Palisade Nail*, the title *Stakewright*.
- Chapter 2 chains:
  - **C5 `q_masons_debt` "The Mason's Debt"** (16-30). Cut 10 Fenslate [crag], then dress 4 Slate Blocks [yard], then
    sell 2 on the book [market], then kill an elite while a Slate Hone's edge is up [hones + elites], then lay 4 blocks
    on any work [works]. Last, read the Brindle Waystone's plaque at Dusk [place].
  - **C2 `q_kiln_letters` "Letters for the Kiln"** (30-42). Harvest 4 Cinderpepper [field or croft], then brew 2
    Pepperfire Tonics or buy them [alembic or market], then walk a trade caravan home [caravans], then defeat the Ash
    Warlord of a Cinder Den [camp leader]. Last, tend the Old Beacon at Dusk carrying the tonics [place].
  - **C3 `q_borrowed_beat` "A Borrowed Heartbeat"** (46+).
    1. Share in a colossus kill [world boss].
    2. Brew a Heartbeat Cordial or buy one [alembic or market].
    3. Give it to {friend} [adventurers]: the adventurer near your level who fell most recently, or any adventurer in
       band who is laid up at the Hearth.
    4. Reach depth 15 of the Hollow Stair [dungeon].
    5. Strengthen a piece of gear with Radiant Motes [enchanting].
    6. Listen at the Windharp at Dawn with {friend} or any partymate [place + party].
    - Reward: the title *Kindly Hand*.

**Rewards** feed other loops and stay within the power curve.
- **Reward chests** (`waycache` in code): one rolled item.
  - Item level: the top of the band, with a rarity floor of rare (epic from Level 30).
  - The floor is never below the rarity of the player's equipped item in that slot.
- **Unique odds** (the quest's tied unique, from `data/uniques.ts` with `minIlvl` within the band):
  - chances: C1 3%, C2 5%, C3 10%;
  - shared pity: +5% for each chain finished without a unique (`quests.pity`).
  - As built (Q5): the pity counts every chase chest opened without its unique, capped at 30% in all. Chase items:
    C1 Bramblecoat 3%, R2 The Grieving Lantern 3% (amulet or ring chest); decided for Q9: R3 Mournspike (blades) or
    Whisperwillow (bows) and a new staff unique, R5 a new quest-only ring (the Sleeper's brother's) at 10%. C4 and R1
    give a small chest (rare floor, no chase item).
  - A miss is not a loss: a missed unique is owed (`owedUniques`, worked out from the claimed quests and what the player
    holds, never saved, so old saves have it too). The Long Round's chest pays one at its shown odds; any other chase
    chest that misses its own unique, and the first piece of any bounty, get one 5% roll for one that their item level
    allows (`rollOwed`). A chest that pays one settles the pity, a bounty leaves it alone.
- **Keepsakes** hang on the croft's trophy wall like trophies (+1% xp each).
  - Q5 adds a fourth wall level, the Keepsake Gallery (10 slots; Ironbark planks, Starmetal bars and gold), so the wall
    has room.
  - Mounted pieces can be swapped freely from the wall's list.
  - The Journal shows every keepsake earned, mounted or not.
- **Titles** show on the profile and in party greetings.
- **Gold**: about 15 minutes of the band's earnings.

**(c) Rotating notices (phase 2).**
- **Where they show**: a "Notices" tab on the Contract Board. Contracts stay goods for coin; notices are deeds. The
  book's Available tab lists the live notices and points to the board.
- **Schedule**: a pure function of world time and the seed. Nothing is saved until a notice is claimed.
- **Bounties `rq_bounty`**: per band, one bounty every realm half-day on a named elite, camp leader or regional that
  adventurers also hunt.
  - The notice gives the target one affix from the elite list, so each fight reads differently.
  - The first kill opens a 10-minute share window: everyone who dealt damage is paid.
  - Pay: 30 x the band's top level in gold, plus a rare-floor roll. A kill without dying adds a second roll.
- **The week's riddle `rq_week`**:
  - It is built from authored templates (place x condition x item, each slot with fair phrasing), using only places
    this realm has.
  - The first solver goes in the Chronicle.
- **Season rites `rq_season`**: one 3-step rite per season (4 in all). For example, the Sapwake: gather 3 Sapgold
  Beads, then brew a Sapwake Tonic, then take comb at the Bee Tree carrying a Tallow Taper.
  - The clue: "bring the bees a little light when the trunks run loud".
  - Reward: the season's keepsake, plus a keepsake toward the season's flourish (seasons.ts).
- **Absence**: nothing fails while you are away.
  - A notice that ends just leaves the board.
  - A late solve of the week's riddle or a rite still pays the base reward; only the first-solver mention is lost.
  - Notices claimed during `catchUp()` read "Claimed by Wren" in the book.

## 4. Simulated adventurers (every line from a real event, through the chat director)
| They... | How (real sim event) | What the player sees |
|---|---|---|
| play roles (phase 1) | C1's builder: a real agent with a real Need; uses what they get; fallback chain (§3b) | the builder walks to the stockade, thanks you in chat |
| compete (phase 2) | bounty targets pull agents in band; first kill claims, share window | "Wren took the bounty on the Bog Warden." |
| solve (phase 2) | explorer-trait agents may solve the week's riddle: they walk there at the right time | Chronicle "first solved by Corin"; his camp tales then give nudge 1 |
| help | party members' kills, gathers and camp clears count for the player's step | progress ticks while a partymate fights |
| gossip | a claim, title or keepsake is a chat-director cause (one line per area) | a friend (bonds) remarks on it |
Lines (narrative): claims, solves, tale nudges, title remarks, role thanks. About 60 lines with personality variants.

## 5. Progression placement (solo zones / Realm 2.0 lands, map2 §2.3)
| Stage | Levels | Solo | Realm 2.0 | Chapter 1 | Chapter 2 and phase 2 |
|---|---|---|---|---|---|
| After goal `gear` | 8-14 | Greenwood, town | A, B, C | C4, R1 | bounties T1, rites |
| Middle | 14-30 | Mirefen, stockade, Yard | D, E, F | C1, R2 | C5, R4, bounties T2 |
| Upper | 30-44 | Ashen Reach | G | (notices) | C2, R3, bounties T3 |
| Late, endless | 44+ | Whitewold, Stair 12+, colossi | H, the frontier | (notices) | R5, C3, week's riddle |
Later chapters add 2-3 quests per stage, at most one chain per stage per release (bloat guard).

## 6. Economy
**Faucets**:
- quest gold (ledger `in: quest`);
- reward-chest gear;
- keepsakes (xp, capped by wall slots).

**Sinks**:
- goods taken by steps (`matOut.quest`, at base value);
- gold paid to sim sellers in market steps (circulation).

**Rules**:
- Each chain takes goods worth at least half its gold.
- Bounties are the only repeating gold: at most 5% of the band's hourly earnings per realm day (balance.ts).

**After Q5 and Q7, the diag shows**:
- `quest` in and `matOut.quest`;
- adventurers' bounty income under 3% of their total.

## 7. Risks
- **Bloat**: one module and one data file. No new currency. Two loops at least (lint). Chapter 1 is four quests.
- **Obscure clues**: the fairness lint, near-miss lines and nudges. The editor critic reads every chapter.
- **Waiting**: bounded windows (§3a rule 2) and countdowns on cards.
- **Stalled chains**: the role fallback with a lint.
- **Save size**: under 2 kB per player (test).
- **Determinism**: the runner draws no rng and the act bus only listens. Q1-Q6 keep `simhash --core` equal to main (a
  passive player never accepts a quest). Q7 and Q8 change it on purpose and record the new hash.
- **Wall clock**: day parts and the moon come from the wall clock (daylight.ts, ruins.ts); tests inject `nowMs`.
- **SAVE_VERSION race**: the Producer assigns the number.
- **Realm 2.0**: the `sites` gate keeps a quest out of a realm without its places. In S3, acts route per player.

## 8. Tickets (one night each; phase 2 starts after chapter 1 ships and a critics playtest)
**Phase 1, chapter 1.** Q1a comes first. Q1b, Q2, Q3 and Q4 can then run in parallel. Q5 follows, then Q6.
- **Q1a engine core (gameplay-programmer)**: the runner, the act bus with the existing hooks only (`kill`, `camp`,
  `gather`, `craft`, `cook`, `harvest`, `use` in `game.ts`, `farming.ts`, `places.ts`), state checks, save v2 and the
  fixture, and C4's data with draft text.
  - Files: `src/game/quests.ts`, `src/data/quests.ts`, `state.ts`, `save.ts`, plus the hooks above.
  - Done: `tests/quests.test.ts` plays C4's first three steps headless. Pass/fail gates: a new character has no book
    before `gear`, the v1 fixture loads, and `simhash --core` equals main.
- **Q1b more acts and roles (gameplay-programmer)**: `contract`, `buy`/`sell` (book only), `give`, `party`, `caravan`,
  `lay`, `delve`, `enchant`, `carve`, `boss`, `search`, plus roles with their fallback.
  - Files: one-line hooks in `contracts.ts`, `market.ts`, `parties.ts`, `caravans.ts`, `works.ts`, `dungeon.ts`,
    `enchanting.ts`, `talismanry.ts`, `worldboss.ts`, `ruins.ts`; roles in `quests.ts` and `needs.ts`.
  - Done: C4 plays end to end headless; a role reassigns when its adventurer leaves.
- **Q2 questbook (ui-ux-designer)**: `src/ui/questbook.ts` (new), `ui.ts` (menu entry, the "Quest:" second line,
  coexistence), `menusheet.ts` (a "!" badge only for new offers), `style.css`, `goalmarker.ts` (`questTarget`, one
  marker), `dayhud.ts` (moon tooltip).
  - Tabs: Active, Available (when empty: "Clues and errands turn up here as you explore."), Done, and Journal. The
    Journal tab is not called Lore, because Skills already has a Lore tab.
  - Card: title, giver, "Level 6-14", the clue box, steps (done struck through, current as `3/8` with a countdown,
    future as icons), rewards, Pin and Abandon.
  - Riddle start card with an "Open Questbook" button.
  - Phone: a full sheet. Tabs as a segmented row. Folded cards show title, current step and Pin; the clue appears only
    when the card is unfolded. Buttons are 44 px.
  - Done: `tests/questbook.test.ts` on a pure `questbookModel(g)`, a coexistence test, and shots read on desktop and
    phone, in 3D and `?2d`.
- **Q3 chapter 1 text (narrative-designer)**: C4, C1, R1 and R2 (text, clues, nudges, miss lines, journal, role
  lines), plus the lint `tests/questtext.test.ts`.
  - The lint checks: facts appear in the clue or in nudge 2; display names exist; at least two loops per quest; role
    steps have a fallback; timed windows are at most 40 minutes.
- **Q4 the Sunk Chest (world-builder)**: a chest by the Stilt Lantern that only a player on that step can see.
  - It is placed by a new last world-gen step on its own stream, so nothing else moves. Realm 2.0 places it by place id.
  - Files: `data/places.ts`, `game/places.ts`, `render/places.ts`, `game/world.ts`.
  - Done: every older site keeps its tile; the chest is reachable; it is drawn with `drawSprite` (3D voxel).
- **Q5 rewards and C1 (gameplay-programmer)**: reward chests (`loot.ts`), unique pity, keepsakes, the fourth wall level
  and swapping (`data/homestead.ts`, `game/homestead.ts`), titles, ledger lines, and C1's data.
  - Done: C1 plays headless on a seeded realm with a real builder. DIAG shows `quest` and `matOut.quest`. A reward
    chest never rolls below the equipped slot's rarity.
- **Q6 QA chapter 1 (qa-tester)**: every chapter 1 quest end to end; abandon and resume; a crop step finished offline;
  the save size; both views and phone; the old fixture. PASS or FAIL.

**Phase 2.**
- **Q7 bounties and sims (gameplay-programmer)**: `src/game/questboard.ts`, `src/data/questboard.ts`, the pull in
  `sim.ts`, causes in `chatdirector.ts`.
  - Done: a 2-day catch-up where an agent claims a bounty with a line tied to the kill; the share window pays the
    player; a new simhash is recorded.
- **Q8 week's riddle and rites (gameplay-programmer)**: templates, agent solves, camp-tale nudges (`camptales.ts`),
  Chronicle lines (`chronicle.ts`).
  - Done: an agent solves the riddle in a seeded realm, and its nudge appears only afterwards; a late player solve
    still pays.
- **Q9 chapter 2 (narrative-designer, then world-builder)**: text for R3, R4, R5, C5, C2 and C3; the 4 rites; the
  riddle templates; about 60 chat lines; the loose flagstone prop at Stair depth 12 (`dungeon.ts`).
  - Done: the lint passes, and `scripts/chatrate.ts` stays within caps.
- **Q10 QA phase 2 (qa-tester)**: notices, absence, sim lines tied to events, simhash recorded. PASS or FAIL.

## 9. Acceptance, watch, out of scope
**Acceptance**:
- The done criteria in §8.
- A new character sees no Questbook before goal `gear`.
- A v0.188 save past `gear` opens the book with C4 and keeps every goal.
- The guided goal keeps the slot and the marker until the guided path is done.

**Watch**:
- quests accepted vs finished per band;
- riddle time to solve and nudge use (a riddle most players solve only after nudge 2 gets rewritten);
- bounty claims, player vs adventurers.

**Out of scope**:
- voiced givers;
- quest-only zones;
- branching dialogue;
- sharing quest progress between players (S3).

## Q7 rework (2026-12-20, gameplay-programmer)
The branch passed QA but failed 4 tests of the full suite. Mechanisms, measured:
- **qa20** (a rescuer's task is `bounty` while the player is below): the rescue ended (the player went down the
  stair), the freed rescuer chose a task, and `bountyCall` sat second in `chooseTask` with no cap: the only online
  adventurer of the band answered within 2 s (keenness 0.35 per choice).
- **qa-recent2** (no escorts after the catch-up), **outpost2_haulers** (+141 g against a bound of 0), **economy**
  (`rift_ember` never traded in 30 days): no live pull at all in these runs. `bountyCoarse` drew its dice from the
  realm's stream (`sim.r`: one chance per online adventurer of each band, per slot), and `bountySlot` clamps
  negative times to slot 0, so even a 30-minute catch-up of a new realm "hunted" slot 0. Every catch-up therefore ran a
  different realm afterwards (seed 4242: a world boss holding 14 adventurers while the caravan rolled; at the haulers'
  seed a monster-gold pickup and different repairs).
- Also found: two kinds had no spawner (`mud_gulper`, `kindlehound`), so a third of T2/T3 notices had no live target.

Decisions:
- **Order**: the pull comes after the realm's events in `chooseTask` (world boss, caravan, raid, camp, gathering,
  ruin walk, rift). A notice is a fight choice, never an override.
- **Cap** (`bountyRoom`): a band's hunt holds at most one in eight of its online adventurers (Combat 8+), and at
  most 3, live (hunters at once, counted each second) and offline (the slot's party). A band under 8 online is never
  pulled. Measured live (seed 4242, 61 online, targets kept alive for an hour): 2.5 hunters on average (4%), at most 5.
- **No poaching**: never an adventurer whose task still carries a job mark (rescue, escort, haul, camp, role), nor
  one whose hunt just ran out (it goes back to its own life for at least one choice). Offline the same rule.
- **Offline dice**: the coarse hunt uses the slot's own rng (`slotRng`); `sim.r` is untouched. A slot is hunted
  once a quarter of it has passed, computed without the clamp.
- **Pay (§8 holds)**: 22 x the band's top level (308 / 616 / 968 g), about 10% under the fair value of the same
  elite's own drop at that level for every kind (coin x3 + mats x2 + its two pieces: 381-1268 g, `itemValue`); a
  sharer gets half. The rare-floor roll and the clean-kill roll stay (the arpg must-have). Tested.
- **Bounties 4 (2026-12-23)**: band `t4` (Whitewold: `wraith`, `troll`, `stalker`; 22 x 62 = 1364 g base, 78-86% of
  fair value), `BOUNTY_LOG` 12. The affix weighs the pay (`BOUNTY_AFFIX`: gold x0.8-1.1, spoil's rarity bonus 0.3-1.5,
  both averaging 1; the best paid notice still stays under the fair value) and the claimer's line may speak of it.
- **Kinds**: T2 `toad` for `mud_gulper`, T3 `imp` for `kindlehound` (unreleased, so no ID rule applies).
- **Save**: `GameState.bounties` is optional and `ensureBounties` fills it: old saves need no migration.
- **Simhash** (recorded here): main v0.197.0 full 72292be3 / `--core` 18357dc4; with Q7 full
  a41ef37c684298803d2e4e03488acbbc4de79140, `--core` aae76c6ac2e9d0d1ad05f0b03d99e50e0e57f98e. Core moves too: the
  save gains `bounties` (claims), adventurers are paid (their market play shifts: 941 -> 1001 orders), and the live
  pull changes two minutes of task choices.
- **DIAG** (24 h + 20 min): bounty 9.8 k of 2.55 M gold in (0.38%, under §6's 3%); total in 2.55 M vs main 2.54 M.

## Critics
Greenlight panel (2026-12-19): all four critics voted REWORK.

| Critic | Score | Must-have | How it was handled |
|---|---|---|---|
| editor | 3.5 | Ship only the C4, R1, R2, C1 slice first; make the gates pass/fail in Q1 | Phases in §8. Q1 is split into Q1a and Q1b, and Q1a carries the gates. Later quests move to chapter 2. C3 is renamed "A Borrowed Heartbeat" (title *Kindly Hand*). Every role step has an `any` fallback. |
| newcomer | 3 | A written rule for how the book, the guided goals and the single slot and marker coexist | §2 coexistence rule, tested in Q1a and Q2. C4 reworked so it repeats no guided goal. A riddle start card. A "!" badge for new offers only. An empty-tab line. "Level N-M" and "reward chest" replace jargon. The clue appears only on unfolded cards on the phone. R5's nudge 2 says "12". |
| skiller | 4 | Every timed step has a bounded wait, with an `any` branch when its window is longer | §3a rule 2 (40-minute cap, the moon and seasons only as bonus or `any`), a countdown on cards, no timed step early in a chain. R4 accepts any Night. A role fallback paragraph. An absence paragraph for notices. Q6 tests an offline step. |
| arpg | 3 | Fix the trophy cap before any keepsake ships | Fourth wall level (10 slots) and free swapping in Q5; the Journal lists keepsakes. Reward chests never roll below the equipped slot's rarity. Unique odds on C1, C2 and C3 with a shared pity. Bounty affixes, a share window and a clean-kill roll. |

Decision: the Producer's (re-panel optional; every must-have is answered above).

### Re-panel (2026-12-19, Producer): GREENLIGHT
- critic-newcomer 4 (was 3), critic-arpg 4 (was 3); editor 3.5 and skiller 4 stand. Build from Q1a. Must-haves folded
  into tickets (they do not block):
  - **Q1a + Q2**: a save already past `gear` with guided goals open: define the welcome page and the "Quest:" second
    line; phone shot with goal slot + "Quest:" line + "!" badge together, no crowding.
  - **Q3**: every card says where it starts ("Found at the Old Lookout") and the marker's zone; a one-line plain gloss
    for jargon (elite, camp leader, regional, Need; "waycache" shown only as "reward chest"); checked by the
    `questtext.test.ts` lint.
  - **Q2**: feedback on every quest event (step tick, step done, claim: toast or HUD flash), a visible Claim button,
    the pinned step's system icon and count on the HUD line.
  - **Q5**: chests roll as an upgrade (weapon family and armour type; reroll once on a same-base, same-affix result);
    C4 and R1 get a small chest or a rare-floor roll; pity 3/5/10 % +5 % per chain finished without a unique, cap 30 %,
    reset on a unique, shown in the Journal ("the realm stirs"); decide a chase item for R2, R3, R5.
  - **Q7**: bounty pay never better than the same elite's normal drop (check in balance.ts), scales with affix count
    or adds an affix-themed drop; the affix and its telegraph on the nameplate.

## Q10b fixes (2026-12-21, gameplay-programmer)
The Q10 QA left seven defects as `it.fails` (D1-D7). D5 was already fixed on main (its test is a plain `it` again).
Every edit below was tried together on this branch before the plan was written: typecheck clean, the named test files
green, both simhashes equal to main's. It was then taken out again: the swarm builds it. No new saved field, no
`SAVE_VERSION` bump, no rng.

### Rulings
- **D1, enchanting's act**: `extra` is the **dearest mote spent** (Radiant, then Bright, then Faint), as data/quests.ts
  already documents, never the last cost line. Only a success counts (the step says "Strengthen"); a failed Ascend does
  not.
- **D2 and D3, finished works**: **a finished work still takes the player's own stone, for their mark on the plaque.**
  - The blocks are destroyed as ever (ledger `matOut.works`), count in `mine` (at most the work's total) and send the
    `lay` act. The work does not change: `laid`, the courses and the effect stay. At most 10 blocks a go, so a late
    "All" click never burns a full bag. There is no lifetime cap: a player who already gave plenty must still be able
    to finish C5.
  - The realm keeps its pillar: adventurers build at their own pace and really finish things. The player is never shut
    out by it. One rule serves C5 step 5, First Course, and any later quest that lays blocks.
  - Rejected: *adventurers leave the last blocks to the player* (the realm waits on one person, an absent player blocks
    everyone's bonus, the market and the hash move); *bigger or repeating courses* (only delays the lockout, and
    "for good" was promised); *an `any` branch in C5* (does not help D3, and turns "lay" into another errand); *ticking
    the goal off when the work is finished* (pays for nothing done, and skips teaching the Yard).
  - Text: C5 step 5 named Sallowmere, but blocks are only laid at the Mason's Yard, and its marker pointed at the
    Mirefen. Both are corrected (W1.4). The C5 clue stays.
- **D4, the first solver**: noted **when the riddle is answered**, and only in the riddle's own week. The line is said
  at the claim, if the realm's book holds the player's name for that week. A late answer pays the base reward and
  notes nothing. Rejected: comparing weeks at the claim. A player who answers in time and claims after the week turns
  would lose the mention, and an adventurer could take it in between.
- **D6, seen notices**: `seen` names a notice **with its cycle** (`rq_week_12`, `rt_sapwake_40`), one entry a notice
  (earlier cycles go). The form fits the saved id rule, so older clients keep it. The bare id an older save holds no
  longer counts: the riddle posted at the update shows its card once more, which is harmless.
- **D7, notices on the realm server**: two causes, both needed.
  1. *The ops.* The kinds `quest` and `quests` also accept a notice id. There are exactly five: `rq_week` and the four
     `rt_<season>` rites. See the table.
  2. *The riddle itself.* In a chunked realm `world.places` holds only the awake chunks, so the week's riddle depended
     on where somebody stood when it was first asked for. Measured: weeks 0-4 all at the Wayfarer's Cairn from the
     start hub, all at the Drowned Shrine from there. Server and client could disagree on the answer, and a server
     restart could change a running riddle. The riddle is now drawn from every place of the realm, asleep or not.
     A notice's `sites` use the same realm-wide look. **Authored quests keep the awake-only look**: offering them realm
     wide would put C1 on offer in a realm that has no factor to finish it with (see "Later").
     *(Changed 2026-12-22: REALM_CLOSED_QUESTS holds C1 back now, so authored quests ask the realm's plan too, `siteOpen`.)*

| Op | Arguments | Server checks (all before anything changes) |
|---|---|---|
| `questAccept` | one id | own key of `QUEST` or a notice id, else `bad`; then the runner: posted now, `needs`, level, place in the realm, not done this cycle, at most 8 running, else `refused` with its words |
| `questAbandon` | one id | same id check; it must be running |
| `questPin` | one id or none | same id check; it must be running or ready |
| `questClaim` | one id | same id check; it must be ready. Pays once: the run is removed and `rc` holds the cycle |
| `questHandOver` | one id | same id check; no notice has a stand-in, so always `refused` |
| `questSeen` | a list | at most 32 ids, no repeats, each id checked; saves at most one entry a notice (`seen` stays under its cap of 256). A well-formed list always answers done, also when nothing was new (it answered `refused`, which toasted "That did not work." on closing the book) |

Names an object has of its own (`constructor`, `__proto__`) are refused: every lookup is by own key. An extra argument
is refused. The socket's own limits hold (16 kB a message, 20 intents a second). The client sends ids only: the week,
the answer, the pay and the first solver are all the server's.

### Build plan (exact edits)
**§1 D1** `src/game/enchanting.ts`. Above `/** Highest rarity Ascend can reach`:
```ts
/** Motes, dearest first: what the act bus says an operation spent (data/quests.ts ActKind). */
const DEAREST = ['mote_radiant', 'mote_bright', 'mote_faint'];
```
In `playerEnchant`, the `g.act` line becomes:
```ts
  // the dearest mote spent (an Ascend's cost may end on Faint Motes or a Rift Ember)
  if (res.ok) g.act('enchant', op, 1, DEAREST.find((id) => cost.some((c) => c.id === id)));
```

**§2 D4 and D6** `src/game/quests.ts`. Replace `addSeen` (and its comment) by:
```ts
/** An offer's name in `seen`: a notice carries its cycle (`rq_week_12`), so the next week's riddle is a fresh offer. */
const seenKey = (g: Game, id: string): string => (isNotice(id) ? `${id}_${noticeCycle(id, g.now)}` : id);
/** Has the book shown this offer (a notice: the one posted now)? */
export const offerSeen = (g: Game, id: string): boolean => !!g.p.quests?.seen.includes(seenKey(g, id));
/**
 * An offer seen in the book: `seen` is a set, kept sorted (one order keeps the saved bytes stable). A notice keeps one
 * entry: its earlier cycles (and the bare id older saves wrote) go.
 */
function addSeen(g: Game, q: QuestSave, id: string) {
  const key = seenKey(g, id);
  if (q.seen.includes(key)) return;
  if (key !== id) q.seen = q.seen.filter((x) => x !== id && !(x.startsWith(`${id}_`) && /^\d+$/.test(x.slice(id.length + 1))));
  if (q.seen.length >= QUEST_CAPS.seen) return;
  let i = q.seen.length;
  while (i > 0 && q.seen[i - 1] > key) i--;
  q.seen.splice(i, 0, key);
}
```
- Its two callers (`accept`, `markSeen`) pass `g` first. `newOffers` filters on `!offerSeen(g, d.id)`; `questView`'s
  `fresh` is `status === 'available' && !offerSeen(g, id)`.
- `finishStep`, first lines inside `if (run.s >= def.steps.length) {`:
```ts
    // the first solver is whoever answers first, in the riddle's own week (§3c: a late answer only pays)
    if (id === WEEK_ID && weekIndex(run.t) === weekIndex(g.now)) noteSolve(g, weekIndex(run.t), g.p.name, false);
```
- `claim`, the `if (id === WEEK_ID && noteSolve(...)) g.system(...)` line becomes (same words said):
```ts
    const first = id === WEEK_ID ? g.s.questRealm?.first?.[`w${weekIndex(acceptedAt)}`] : undefined;
    if (first && !first.agent && first.by === g.p.name) g.system(`You are the first in the realm to answer this week's riddle.`, QUEST_COLOR);
```
`src/ui/questbook.ts`, `freshRiddle`: drop the `seen` line, test `!offerSeen(g, d.id)`, import `offerSeen`.

**§3 D7, the realm's places.** `src/game/worldlike.ts`, last member of `GameWorld`, after `lairOf`:
```ts
  /**
   * A chunked realm only (Q10b): where the place `id` (data/places.ts) stands, its chunk awake or not; null: this realm
   * has none. Its anchor, close by and free to ask; `exact`: its own tile (its chunk is made on the first ask).
   */
  placeSpot?(id: string, exact?: boolean): { x: number; y: number } | null;
```
`src/game/realm/harness.ts`, class `RealmGameWorld`, just above `siteById`:
```ts
  /** Q10b: where a place stands, its chunk awake or not (`exact`: its own tile, its chunk made on the first ask). */
  placeSpot(id: string, exact = false): { x: number; y: number } | null {
    const a = PLACE[id] ? realmAnchor(this.big.plan, id) : undefined;
    if (!a) return null;
    const s = exact ? this.siteById(id) : null;
    return s ? { x: s.x, y: s.y } : { x: a.x, y: a.y };
  }
```
`src/game/notices.ts`: `isNotice` becomes the first line below, and `realmPlace` follows it:
```ts
export const isNotice = (id: string): boolean => id === WEEK_ID || Object.prototype.hasOwnProperty.call(RITE, id);

/**
 * Where a place stands in this realm (null: it has none), the same for everyone at any time: the realm above while the
 * player is down the Hollow Stair, and in a chunked realm the places of sleeping chunks too (`world.places` holds only
 * the awake ones there). `exact`: its own tile, not just its neighbourhood.
 */
export function realmPlace(g: Game, id: string, exact = false): { x: number; y: number } | null {
  const w = g.delve ? g.delve.over.world : g.world;
  return w.placeSpot ? w.placeSpot(id, exact) : ((w.places ?? []).find((p) => p.id === id) ?? null);
}
```
In `weekRiddle`, three edits and nothing else: the `sites` filter tests `PLACE[s.place] && realmPlace(g, s.place)`;
`const at = realmPlace(g, site.place, true)!;`; `zones: [(g.delve ? g.delve.over.world : g.world).zoneAt(at.x, at.y)],`.
(Solo gives the same riddles as before. It also mends a week that turned while the player was below: the riddle was
kept as "none" until a reload.)

**§4 Text** (exact, nothing else changes on these lines):
- `src/data/quests.ts`, `q_masons_debt` step 5: `text: "Lay 4 Slate Blocks on the Fen Footing, from the Mason's Yard. Finished or not, it takes your stone."`
  and `mark: { station: 'yard' }` (was `'zone'`).
- `src/game/goals.ts`, `firstcourse` hint, last sentence: `Every finished course helps everyone, for good, and even a finished work takes your stone.`

**§5 D2 and D3** `src/game/works.ts`, above `deliverBlocks`:
```ts
/** Most blocks a finished work takes from the player at a time (a late "All" click never burns a full bag). */
export const MARK_MAX = 10;

/**
 * Q10b: a finished work still takes the player's own stone, for their mark on the plaque: no quest or goal is closed by
 * what the adventurers built. The blocks are destroyed as ever (ledger `matOut.works`) and count as the player's
 * (`mine`, at most the work's total); the work itself (`laid`, courses, effect) does not change. Returns `k`.
 */
function layMark(g: Game, def: WorkDef, k: number): number {
  const w = save(g.s);
  w.mine[def.id] = Math.min(workTotal(def), (w.mine[def.id] ?? 0) + k);
  const L = (g.s.ledger.matOut ??= {});
  L.works = (L.works ?? 0) + k * (MAT[def.block]?.baseValue ?? 0);
  g.emit('works', def.id);
  return k;
}
```
In `deliverBlocks`: delete the `if (coursesDone(g.s, id) >= 3) return ...` line; replace the `const r = lay(...)` line by
the two below; then use `laid` wherever the rest of the function used `r.laid`.
```ts
  const k = Math.min(n, have);
  const laid = coursesDone(g.s, id) >= 3 ? layMark(g, def, Math.min(k, MARK_MAX)) : lay(g, def, k, 'player').laid;
```
`src/ui/works.ts`: the finished line reads `Finished, for good. It still takes your stone, for your mark on the plaque.`;
`btn` is disabled only when `have < 1`; the "All" button is left out when `done >= 3` (1 and 10 stay).

**§6 D7, the ops.** `src/game/ops.ts`: import `isNotice` from `./notices`;
`isQuest` is `typeof v === 'string' && (Object.prototype.hasOwnProperty.call(QUEST, v) || isNotice(v))`; `questSeen` gets
`ok: () => null`; the `quest` line of the ArgKind comment says "a quest id this build knows, or a rotating notice's".
`src/game/quests.ts`: import `realmPlace` from `./notices`; the last line of `needsMet` becomes (`siteExists` stays):
```ts
  // (a notice is the whole realm's: its place counts wherever the player is, a chunked realm's sleeping ones too)
  return !def.sites || def.sites.every((s) => (isNotice(def.id) ? !!realmPlace(g, s) : siteExists(g, s)));
```

### Swarm tickets
Tests run as `HM_TEST_WORKERS=2 npx vitest run <files>`, one builder at a time on the owner's PC. A ticket that turns an
`it.fails` into `it` also rewrites the comment above it in one line ("fixed in Q10b: <the rule>").
```
Swarm ticket Q10b-W1.1 · builder
Worktree: C:/dev/wt-q10-qa (shared: no commit) · Plan: docs/design/quests.md "Q10b fixes" §1
Files (only these): src/game/enchanting.ts, tests/qa_q10_chapter2.test.ts
Do: the two edits of §1. In the test file, D1 only: `it.fails` -> `it`.
Tests: tests/qa_q10_chapter2.test.ts tests/enchanting.test.ts tests/qa_0434.test.ts
Done when: D1 passes as a plain `it`; D2 and D3 are still `it.fails` and green; the other two files pass.

Swarm ticket Q10b-W1.2 · builder
Worktree: C:/dev/wt-q10-qa (shared: no commit) · Plan: docs/design/quests.md "Q10b fixes" §2
Files (only these): src/game/quests.ts, src/ui/questbook.ts, tests/qa_q10_notices.test.ts
Do: the edits of §2 (not §6). In the test file: D4 and D6 `it.fails` -> `it`; fill the three `it.todo` "Q10b" lines
  (each says its scenario; reuse the file's book, weekAt, intoWeek, clickPlace, sys, reload).
Tests: tests/qa_q10_notices.test.ts tests/notices.test.ts tests/quests.test.ts tests/questbook.test.ts
  tests/questroles.test.ts tests/qa_q10.test.ts
Done when: D4 and D6 pass as plain `it`, no todo is left in the file, and the other files pass unchanged.

Swarm ticket Q10b-W1.3 · builder
Worktree: C:/dev/wt-q10-qa (shared: no commit) · Plan: docs/design/quests.md "Q10b fixes" §3
Files (only these): src/game/worldlike.ts, src/game/realm/harness.ts, src/game/notices.ts, tests/qa_q10_realm.test.ts
Do: the edits of §3. Fill the `it.todo` lines of tests/qa_q10_realm.test.ts (its `mk` helper is written). Leave the
  last one, marked W2.2, as a todo.
Tests: tests/qa_q10_realm.test.ts tests/notices.test.ts tests/qa_q10_notices.test.ts tests/realm2places.test.ts
Done when: two chunked games, one at the hub and one at the shrine, have equal riddles for weeks 0-23; the rest passes.

Swarm ticket Q10b-W1.4 · data-clerk
Worktree: C:/dev/wt-q10-qa (shared: no commit) · Plan: docs/design/quests.md "Q10b fixes" §4
Files (only these): src/data/quests.ts, src/game/goals.ts
Do: the two text edits and the one `mark` edit of §4, copied exactly.
Tests: tests/questtext.test.ts tests/questchap2.test.ts tests/zonemark.test.ts
Done when: the three files pass and `git diff` shows exactly one changed line in each source file.

Swarm ticket Q10b-W2.1 · builder (after wave 1)
Worktree: C:/dev/wt-q10-qa (shared: no commit) · Plan: docs/design/quests.md "Q10b fixes" §5
Files (only these): src/game/works.ts, src/ui/works.ts, tests/works.test.ts, tests/qa_q10_chapter2.test.ts
Do: the edits of §5. tests/works.test.ts: in "the wrong block or a finished work takes nothing", the last
  deliverBlocks(..., 3) now returns 3 (rename the test "the wrong block takes nothing; the total is never passed; a
  finished work still takes the player's stone"), and fill the `it.todo` "Q10b". D2 and D3: `it.fails` -> `it`.
Tests: tests/works.test.ts tests/qa_q10_chapter2.test.ts tests/benefactors.test.ts tests/questroles.test.ts
  tests/workstages.test.ts
Done when: D2 and D3 pass as plain `it`, no todo is left in works.test.ts, and the other files pass unchanged.

Swarm ticket Q10b-W2.2 · builder (after wave 1)
Worktree: C:/dev/wt-q10-qa (shared: no commit) · Plan: docs/design/quests.md "Q10b fixes" §6 and the op table
Files (only these): src/game/ops.ts, src/game/quests.ts, tests/qa_q10_server.test.ts, tests/qa_q10_realm.test.ts
Do: the edits of §6. D7: `it.fails` -> `it`. Fill the `it.todo` "Q10b" of the server file and the last one (W2.2) of
  the realm file.
Tests: tests/qa_q10_server.test.ts tests/qa_q10_realm.test.ts tests/server-realmops.test.ts tests/quests.test.ts
Done when: D7 passes as a plain `it`, no todo is left in either file, and the other files pass unchanged.
```
W1.3, W2.1 and W2.2 touch 4 files (a test file rides along); each ticket is under 80 new lines.

### Checks after the wave
After each wave, `npm run typecheck`. After wave 2, one after the other (`test-runner`, in the worktree):
```
npm run typecheck
HM_TEST_WORKERS=2 npx vitest run tests/qa_q10_chapter2.test.ts tests/qa_q10_notices.test.ts tests/qa_q10_server.test.ts tests/qa_q10_realm.test.ts tests/qa_q10.test.ts tests/works.test.ts tests/benefactors.test.ts tests/workstages.test.ts tests/notices.test.ts tests/quests.test.ts tests/questbook.test.ts tests/questtext.test.ts tests/questchap2.test.ts tests/questroles.test.ts tests/zonemark.test.ts tests/enchanting.test.ts tests/qa_0434.test.ts tests/qa_0934.test.ts tests/server-realmops.test.ts tests/realm2places.test.ts tests/realm2harness.test.ts
npx vite-node scripts/simhash.ts
npx vite-node scripts/simhash.ts --core
npm run build
npm run server:build
```
- `grep -rn "it\.fails\|it\.todo" tests/qa_q10*.ts tests/works.test.ts` finds nothing.
- **Simhash: no fix is expected to change it.** main v0.205.1: full `01db52c185ff4f9231f4851a8f3d45ffde274237`,
  `--core` `98775d57314816ffea689d683b4eb420e626b75a`. The hash runs a passive player: D1-D4 and D6 need a player's act,
  and solo riddles (which adventurers do solve in it) are the same as before. A changed hash is a bug in §3, not a new
  baseline. If main has moved, compare with main's own values that day.
- No DIAG run: no adventurer behaves differently. The one new sink is the player's own blocks.
- `shot-checker`: the Mason's Yard panel with both works finished and 4 Slate Blocks in the bags, desktop and phone:
  the finished line does not overflow, buttons 1 and 10 only.
- **QA gate: yes** (server ops, a saved list's contents, a rule of the works). Ask for: the op table with hostile
  shapes, a v0.205 save with bare ids in `seen`, and a server restart in mid-riddle.

### Later (not in these tickets)
- The realm server's map has no Tilled Field and no Contract Board, so C4 is never on offer there. C4 is what every
  notice needs, so until those stations stand (or C4 is done) a new server character sees no notice at all.
- In a chunked realm, authored quests are offered only while their place's chunk is awake, and C1 has no factor to
  finish with. Both want a per-realm look at the quests before the server opens.
- When the chunked realm gets adventurers (R2), a riddle seeker's walk to a far place needs a road trip: `Sim.walk`
  searches at most 6000 tiles.
