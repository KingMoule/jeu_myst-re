# Build plan Q11b: quests chapter 3, slice B (2026-12-21, gameplay-programmer)

Spec: docs/design/quests3.md (§2 Q4 and Q6, §3, §4 hooks, §5 slice B). Words: docs/design/quests3b-text.md. Where this plan differs from
either, **this plan wins**. Every src and test replacement below was applied once in this worktree, checked (§6 "Already checked"),
then taken out again: type it as is.

## 0. Rulings
| # | Subject | Decision |
|---|---|---|
| 1 | Open word 1: a click says two things (H2) | The writer's order: `searchRuin` sends `use ruin` first, then searches. "Already searched today" is not shown when that click finished the step. A first search never solves the riddle with the shard it has just found: the player clicks once more |
| 2 | Open word 2: the factor's icon | New `SysIcon` `factor` (💰, "Factor's Counter"), in the kernel with `ruins` (🏺) and `rift` (🌀). The factor hand's step says `sys: 'factor'`, not `'market'`: **the one change to the words' data**. Slice C's Q5 uses it |
| 3 | Open word 3: the owed line | Stays as written in slice B. **Slice C**, with `q_door_below`: change "The chest of the Long Round may hold one. The board posts that notice from Combat 46." to `Some reward chests may still hold one: their cards say so.` (`journalHtml`) |
| 4 | Open word 4: the round's chat lines | Orchestrator's ruling: `QUEST_BY_ID.rq_round` stays (the player's own accept and claim, through slice A's reader). No line about the road or who walks it: H16 is on the card only |
| 5 | Open word 5: tests that follow | `questtext`, `questchap2`, and two the writer did not list, found by running: `questwrong` and `qa_q11a` (W2.1) |
| 6 | The riddle's icon | `place`: "Old-realm ruins" would print the answer |
| 7 | The giver | The cairn stays; its note quotes another text. No code |
| 8 | "Collection list", the shield | No code: the goods list of the Trading Post; the chest's slot is `offhand` |
| 9 | "Level 46-99" | `questView().level`: "Level 46+" when the band's top is 99 and its foot above 1, "Any level" when it is 1 (the rites). Every authored quest keeps its text (W1.4) |
| 10 | The factor buys only 23 goods | The hand asks for ten goods of **any** kind (no id), and `factorSell` refuses all but `FACTOR_GOODS`, so nothing off the board can count, or be asked for. Proven by a test (W2.4) |
| 11 | **No road twice running: the spec's rule changed** | "Leave out last week's raw winner" can still repeat a road (raw A, A, B gives B, B). Instead: an **even** week takes the best score; an **odd** week leaves out the winners of both even weeks beside it. No chain of look-backs. Over 20,800 weeks: 0 repeats, each road 25%, each of the 16 pairs 6% (§9) |
| 12 | Rows added later | They need `since` (a week still to come). An odd week judges the week after it with the rows known now, so a release never changes the running week |
| 13 | **Tab H9: the spec's half not taken** | The ticket ("existing tabs unchanged in order and behaviour") wins over "Available keeps authored quests only": Available, Active and Done list the notices as today, and the Notices tab **also** holds all that rotates |
| 14 | Where the round is posted | Only in a realm with Scorchwell (`roundPosted`): the chunked server realm has no outposts yet, so no factor and no caravan. It appears there by itself once it has them. Every solo realm has it |
| 15 | Owed: the mailbox counts as held | A chest paid into full bags lands there |
| 16 | A round set aside in an earlier week | Starts afresh (as `accept` already does), so its card no longer says it resumes (W1.4, all notices) |
| 17 | The claim toast | For the round, skipped: after the claim the def is the posted week's, which may be another road. The chat line says what was paid |
| 18 | Saves | **No `SAVE_VERSION` bump.** New saved values: a run and a cycle under the id `rq_round` in `quests.a` and `quests.rc`, shapes that exist. Missing means "not taken" |

## 1. The hooks
| Hook | Writes | Reads | Where |
|---|---|---|---|
| H2 `use ruin` | `searchRuin`, after the "too far" check: `g.act('use', RUIN_ACT)` for every click | `onAct` (the riddle's step; its `miss` lines) | `src/game/ruins.ts` (W1.2) |
| H2 the shard | `res.relic = true` when `dry >= SHARD_SURE` (3), the running step asks for it and none is carried. The roll is not drawn again | `save.dry` (already saved) | same |
| H3 `rift` | `onRiftBossKilled`, beside `stats.rifts++`, inside the player's `withActor` | the round's `giant` road | `src/game/sim.ts` (W1.5) |
| H15 `from` | none | `actBranch`: the extra, as a number, is `from` or more | `src/game/quests.ts` (W1.4) |
| H6 the round | nothing | `weekIndex(g.now)`, `g.s.seed` | `src/game/longround.ts` (kernel), `src/game/notices.ts` (W2.1) |
| H5 the chest | `quests.pity` (as chase chests) | `owedUniques` | `src/game/questrewards.ts` (kernel, W1.3) |
| H16 the stamp | `seenOnRoad` (runtime `WeakMap`, not saved, not in the simhash) | the card | `src/game/roundseen.ts` (kernel), one line each in `sim.ts`, `dungeon.ts`, `camps.ts` (W1.5) |
| H9 the tab | nothing | all of the above | `src/ui/questbook.ts` (W2.2) |

- **Server path**: `questAccept`, `questClaim` and the rest of `src/game/ops.ts` take any id for which `isQuest` holds, and that asks `isNotice`: W2.1 makes them take `rq_round`. **No edit to ops.ts.** A search already
  runs on the host through `Game`'s `ruin` case, inside `withActor`: the acts land on the right player. The stamp lives in the host's Game, so a server client's card leaves the "last" line out.
- **Offline**: quests do not advance in a catch-up. The stamps do (delves, camps, rifts, colossi). They draw no random number: both simhash values stand.
- **Cost**: `markerSpec` asks for a pinned quest's def every frame, so `longRound` keeps one def per week and builds another only when the xp changes. `owedUniques` runs when a chest opens and when the open book is drawn, never from a tick or the HUD.

## 2. The Long Round
- **Same for all**: seed and week only. **Fair**: a run keeps the round of the week it was taken in, for as long as it takes. **Never twice**: `rc.rq_round` is the week of **acceptance**, written at the claim.
- Taken in week 3 and claimed in week 5 pays week 3's; week 5's can then be taken; week 4's is not owed.
- Xp: `ROUND_XP_SHARE` (10%) of the next level of the road's skill, to the hundred, at least `ROUND_XP_MIN` (1,500). At 46: 5,000; at 60: 8,200. No gold: no new faucet.
- Known and accepted: the xp is read at the claim, at the player's level then.

## 3. Uniques owed
`owedUniques(g)`: every unique that a chest of a **claimed** quest could hold (`chase` and each `chaseBy`), less those worn, in the bags, in the vault or in the mailbox. In claim order, 11 at most. Not saved.
A unique sold or salvaged is owed again: wanted. The round's chest: odds `OWED_ODDS` (5%) plus the shared pity, 30% at most; a hit pays one of those owed (the chest's own rng picks) and settles the pity, a miss adds one; with
nothing owed it is a plain chest and the pity stays. `follow`: item level = Combat, never above the player's deepest floor's, never under `FOLLOW_FLOOR` (48).

## 4. The Notices tab, as built (W2.2)
- **Top to bottom**: one dim line; `Bounties` (today's cards); `This week` (riddle, then round); `This season` (rites). An empty section has no title.
- **A slot** that can be taken, is running or waits for its claim is today's `cardHtml`, with a status line under its head. A done or shut one is a two-line card with no button.
- **Classes**: only ones that exist (`sect title`, `q-card`, `q-head`, `q-name`, `q-next`, `q-sub`, `q-page`, `q-journal`, `q-gloss`, `dim`, `fs-xs`). **`style.css` is not edited.**
- **The phone rule**: `isFolded('')` is `null` on desktop only. Not null: the short words of quests3b-text.md §5, and cards fold as in the other tabs. The road line stays visible on a folded card; the owed list does not.
- No fold-out element: the panel is redrawn on every change and would shut it.

## 5. Waves
Files **nobody** may touch: `tests/questpin12.ts`, `tests/questpin3a.ts`, both pin tests, everything in `tests/fixtures/`, `tests/questkit.ts`, `src/game/ops.ts`, `game.ts`, `save.ts`, `state.ts`, `longround.ts`, `roundseen.ts`,
`src/ui/style.css`, `src/audio/*`, package.json, docs/. If a step seems to need one: stop and report.

**How to read a ticket's diff**: a line with `-` goes, a line with `+` comes, the others show where. Type exactly that, nothing else. The line numbers are the kernel commit's; if they have moved, find the place by its lines. If the lines are not there, stop and report.
Every builder: `npx tsc --noEmit`, and only the test files the ticket names, `HM_TEST_WORKERS=1`, one vitest at a time. No commit of another ticket's files.

| Wave | Ticket | Agent | Files |
|---|---|---|---|
| 1 | W1.1 Rows and lines | `data-clerk` | `src/data/quests.ts`, `src/data/questround.ts`, `src/data/questchat.ts` |
| 1 | W1.2 The click on the ruins | `builder` | `src/game/ruins.ts` |
| 1 | W1.3 The chest that pays | `builder` | `src/game/questrewards.ts` |
| 1 | W1.4 Runner: depth, level, resume | `builder` | `src/game/quests.ts` |
| 1 | W1.5 The rift act and the stamps | `builder` | `src/game/sim.ts`, `src/game/dungeon.ts`, `src/game/camps.ts` |
| 2 | W2.1 Post the round; the four old tests | `builder` | `src/game/notices.ts`, `tests/questtext.test.ts`, `tests/questchap2.test.ts`, `tests/questwrong.test.ts`, `tests/qa_q11a.test.ts` |
| 2 | W2.2 The Notices tab | `builder` | `src/ui/questbook.ts`, new `tests/noticeboard.test.ts` |
| 2 | W2.3 Tests: chest, ruins | `builder` | `tests/questowed.test.ts`, `tests/ruinuse.test.ts` |
| 2 | W2.4 Tests: the draw | `builder` | `tests/longround.test.ts` |
| 3 | W3.1 Tests: acts and stamps | `builder` | `tests/roundseen.test.ts` |
| 3 | W3.2 Tests: slice B played | `builder` | `tests/questch3b.test.ts` |
| 3 | W3.3 Tests: the tab | `builder` | `tests/noticeboard.test.ts` |

Between W1 and W2, `questtext`, `questchap2`, `questwrong` and `qa_q11a` are red: expected (the rows are in, their tests are not).

### W1.1 Rows and lines (`data-clerk`)
Source: docs/design/quests3b-text.md. Copy each block character for character, except where said.
1. `src/data/quests.ts`: the block of **§1** (from `  {` to `  },`, 41 lines) goes at the end of `QUESTS`, after the last row's `  },` (`q_twice_lost`) and before `];`. In the comment above, ` * Chapter 3 (Q11): q_smoke_first (chain), q_twice_lost (riddle).` becomes ` * Chapter 3 (Q11): q_smoke_first (chain), q_twice_lost (riddle), q_looping_hand (riddle).`
2. `src/data/questround.ts`: replace the two last statements (`export const ROUND_ROADS: RoundRoad[] = [];` and `export const ROUND_HANDS: RoundRow[] = [];`) by the block of **§2**, from its line `export const ROUND_ROADS` to its end. Leave the types and `ROUND` above as they are (the block's own top part is already there).
   **One change**: in the hand `factor`, `sys: 'market'` becomes `sys: 'factor'`. The import `import type { StepDef } from './quests';` becomes `import { campActId, type StepDef } from './quests';`
3. `src/data/questchat.ts`, in `QUEST_BY_ID`: the **first** block of **§3** (`q_looping_hand`) goes just before the line `  // ---- Notices (the week's riddle and the season rites, by their notice ids) ----`; the **second** (`rq_round`) just before `  rt_sapwake: {`.
Check: `npx tsc --noEmit` is clean; 4 roads, 4 hands, 20 new chat lines; `git diff --stat` shows these three files. No test to run.

### W1.2 The click on the ruins
`src/game/ruins.ts`
```diff
@@ -3,6 +3,7 @@ import { BOONS } from '../data/items';
 import { RNG } from '../core/rng';
 import { dist, fmtGold } from '../core/util';
 import { DAY_CYCLE_MS, dayPhase, timeOfDay } from '../render/daylight';
+import { countMat } from './inventory';
 import { stepSeeks } from './places';
 import type { Game } from './game';
 import type { GameState } from './state';
@@ -146,21 +147,33 @@ const RUIN_GOODS: Record<number, { id: string; q: [number, number] }[]> = {
   ],
 };
 
-/** Search ruin `i` (the player must be standing by it). */
+/** Q11b: does a running quest ask for a lintel-shard at the ruins (The Looping Hand) while the player carries none? */
+const wantsShard = (g: Game): boolean => stepSeeks(g, 'use', RUIN_ACT) && countMat(g.p.inv, 'ruin_relic') < 1;
+
+/**
+ * Search ruin `i` (the player must be standing by it). The click is a `use` of the ruins first (Q11b), searched today or
+ * not: so whoever came before never bars a riddle's answer, and a shard found by this very search does not answer it.
+ */
 export function searchRuin(g: Game, i: number): 'found' | 'relic' | 'done' | 'far' | 'none' {
   const site = g.world.ruins?.[i];
   if (!site || g.delve) return 'none';
   if (dist(g.p.x, g.p.y, site.x + 0.5, site.y + 0.5) > RUIN_REACH) return 'far';
+  const asked = stepSeeks(g, 'use', RUIN_ACT);
+  g.act('use', RUIN_ACT);
+  const answered = asked && !stepSeeks(g, 'use', RUIN_ACT);
   const save = ensureRuins(mine(g));
   const day = realmDay(g.now);
   const k = ruinKey(site, i);
   if (save.d[k] === day) {
     const h = Math.ceil(untilNextDay(g.now) / 3600);
     const by = save.by?.[k];
-    g.toast(by ? `Already picked over today by ${by}. Come back in ${h}h.` : `You have already searched these ruins today. Come back in ${h}h.`, '#cccccc');
+    // (a click that answered a riddle is not told it came for nothing)
+    if (!answered) g.toast(by ? `Already picked over today by ${by}. Come back in ${h}h.` : `You have already searched these ruins today. Come back in ${h}h.`, '#cccccc');
     return 'done';
   }
   const res = rollRuin(g.s.seed, ruinSeedOf(site, i), day, site.z, save.dry);
+  // the roll is not drawn again: a player whose riddle asks for a shard is only never kept waiting past SHARD_SURE
+  if (save.dry >= SHARD_SURE && wantsShard(g)) res.relic = true;
   save.d[k] = day;
   if (save.by) delete save.by[k];
   save.n++;
@@ -182,7 +195,7 @@ export function searchRuin(g: Game, i: number): 'found' | 'relic' | 'done' | 'fa
     g.emit('sfx', 'pickup');
   }
   g.emit('inv');
-  g.act('search', 'ruin', 1, k);
+  g.act('search', RUIN_ACT, 1, k);
   return res.relic ? 'relic' : 'found';
 }
 
```
Check: `tests/ruins.test.ts tests/s33-ruins.test.ts tests/landmarks4.test.ts tests/realm2places.test.ts tests/questpin3a.test.ts`.

### W1.3 The chest that pays
The odds (`chaseOdds`) are in the kernel already. `depthIlvl` comes from `./dungeon`: used inside functions only, so the import loop is harmless.
`src/game/questrewards.ts`
```diff
@@ -6,6 +6,9 @@
 //   that slot. A roll that would be the worn piece again (same base, same affixes) is rerolled once.
 // - The chase item: a chest with `chase` may hold that unique instead, at its odds plus the shared pity (+5% for each
 //   chase chest opened without a unique, capped at 30% in all, back to 0 on a unique): `PlayerState.quests.pity`.
+// - A chest with `owed` (Q11b, the Long Round) may hold one of the uniques the player is owed (`owedUniques`), at OWED_ODDS
+//   plus the same pity; with nothing owed it is a plain full chest and leaves the pity alone. `follow`: its item level is
+//   the player's Combat level, never above what their deepest floor of the Hollow Stair gives, never below FOLLOW_FLOOR.
 // - Rolls draw only at claim, from their own stream (a hash of the realm seed, the quest, its accept time and the
 //   claim count), never from the game's rng: claiming changes nothing else's dice, and a reload can't reroll a chest.
 // - Every item a chest pays goes in the ledger at its fair value (`gearIn.quest`), next to the gold (`goldIn.quest`).
@@ -14,6 +17,7 @@ import { BASE, BASES, DROP_BASES, SLOTS, type Item, type Rarity, type Slot, type
 import { LEATHER_PATTERNS } from '../data/leather';
 import { UNIQUE, type UniqueDef } from '../data/uniques';
 import { QUEST, type ChestSpec, type QuestDef } from '../data/quests';
+import { depthIlvl } from './dungeon';
 import { itemName, itemValue, makeItem, rollRarity, tierForIlvl } from './loot';
 import { isSpecial, itemColor, itemRarityName, makeUnique } from './sets';
 import { virtueValue } from './talismanry';
@@ -80,7 +84,10 @@ function hash(s: string): number {
 export const chestRng = (g: Game, def: QuestDef, acceptedAt: number, claims: number): RNG => new RNG(hash(`${g.s.seed}|${def.id}|${acceptedAt}|${claims}|chest`));
 
 /** The item level of a quest's chest for this player. */
-export const chestIlvl = (g: Game, def: QuestDef): number => Math.max(def.band[1], Math.min(g.level('combat'), def.band[1] + CHEST_OVER));
+export const chestIlvl = (g: Game, def: QuestDef): number =>
+  chestSpec(def.reward.chest)?.follow
+    ? Math.max(FOLLOW_FLOOR, Math.min(g.level('combat'), depthIlvl(g.p.deepest ?? 0)))
+    : Math.max(def.band[1], Math.min(g.level('combat'), def.band[1] + CHEST_OVER));
 
 /** The slot a chest fills: the weakest worn (an empty slot first, then the lowest rarity, then the lowest item level). */
 function pickSlot(r: RNG, g: Game, slots: readonly Slot[]): Slot {
@@ -149,9 +156,10 @@ export function chestFloor(g: Game, spec: ChestSpec, slot: Slot, ilvl: number):
  */
 export function rollChest(g: Game, r: RNG, def: QuestDef, spec: ChestSpec, q: QuestSave): { item: Item; unique: boolean } {
   const ilvl = chestIlvl(g, def);
-  const chase = spec.chase ? UNIQUE[chaseOf(g, spec)!] ?? UNIQUE[spec.chase] : undefined;
+  const due = spec.owed ? owedUniques(g) : [];
+  const chase = due.length ? r.pick(due) : spec.chase ? UNIQUE[chaseOf(g, spec)!] ?? UNIQUE[spec.chase] : undefined;
   if (chase) {
-    const odds = chaseOdds(spec, q.pity);
+    const odds = chaseOdds(spec, q.pity, due.length);
     if (r.next() < odds) {
       q.pity = 0;
       return { item: makeUnique(r, chase, Math.max(chase.minIlvl, ilvl)), unique: true };
@@ -184,7 +192,7 @@ export function openChest(g: Game, def: QuestDef, acceptedAt: number): Item | nu
   g.p.stats.bestDrop = Math.max(g.p.stats.bestDrop, item.rarity);
   g.giveItem(refOf(g), item);
   const kind = isSpecial(item) ? `a ${itemRarityName(item)} item` : `${itemRarityName(item)} ${BASE[item.base].name}`;
-  g.say('', `Reward chest: ${kind}, [${item.name}]${unique ? '. The realm stirs, and settles.' : ''}`, 'loot', itemColor(item));
+  g.say('', `Reward chest: ${kind}, [${item.name}]${unique ? (spec.owed ? '. The realm pays what it owed you.' : '. The realm stirs, and settles.') : ''}`, 'loot', itemColor(item));
   // (a toast, not a floater: a floater's jitter would draw on the game's dice)
   g.toast(`Reward chest: ${item.name}`, itemColor(item));
   g.emit('sfx', 'loot', item.rarity);
```
Check: `tests/questrewards.test.ts tests/questowed.test.ts tests/questpin12.test.ts tests/questpin3a.test.ts`.

### W1.4 Runner: depth, level, resume
`src/game/quests.ts`
```diff
@@ -317,11 +317,12 @@ function stateHolds(g: Game, c: Cond): boolean {
   return false;
 }
 
-type ActCond = { act: ActKind; id?: string; n: number; extra?: string };
+type ActCond = { act: ActKind; id?: string; n: number; extra?: string; from?: number };
 
 /**
  * The act branch of `c` an act matches (null: none). A branch's `extra` must equal the act's ('role': the adventurer
- * holding the step's role, `who`); without one, any extra does, except the vendor for buy and sell (§2: book only).
+ * holding the step's role, `who`); without one, any extra does, except the vendor for buy and sell (§2: book only). With
+ * `from`, the act's extra is a depth, and only that depth or deeper matches (Q11b H15).
  */
 function actBranch(c: Cond, kind: ActKind, id: string | undefined, extra?: string, who?: string): ActCond | null {
   if ('any' in c) {
@@ -332,6 +333,7 @@ function actBranch(c: Cond, kind: ActKind, id: string | undefined, extra?: strin
     return null;
   }
   if (!('act' in c) || c.act !== kind || (c.id !== undefined && c.id !== id)) return null;
+  if (c.from !== undefined && !(Number(extra) >= c.from)) return null;
   if (c.extra === undefined) return extra === 'vendor' && (kind === 'buy' || kind === 'sell') ? null : c;
   if (c.extra === 'role') return who && who !== STAND_IN && extra === who ? c : null;
   return c.extra === extra ? c : null;
@@ -918,7 +920,7 @@ export interface QuestView {
   title: string;
   kind: QuestDef['kind'];
   status: QuestStatus;
-  /** "Level 8-14". */
+  /** "Level 8-14"; with no top (99), "Level 46+", or "Any level" from 1. */
   level: string;
   giver: QuestDef['giver'];
   clue?: string;
@@ -960,7 +962,7 @@ export function questView(g: Game, id: string): QuestView | null {
     title: def.title,
     kind: def.kind,
     status,
-    level: `Level ${def.band[0]}-${def.band[1]}`,
+    level: def.band[1] < 99 ? `Level ${def.band[0]}-${def.band[1]}` : def.band[0] > 1 ? `Level ${def.band[0]}+` : 'Any level',
     giver: def.giver,
     clue: def.clue,
     nudges: def.nudges ? def.nudges.filter((_, i) => (run?.p ?? 0) >= NUDGE_AT[i]) : [],
@@ -979,7 +981,8 @@ export function questView(g: Game, id: string): QuestView | null {
       v.waitPart = part[0];
     }
   }
-  if (status === 'available' && run?.x) v.resumes = run.s;
+  // (a notice set aside in an earlier week or season starts afresh: `accept`)
+  if (status === 'available' && run?.x && !(isNotice(id) && noticeCycle(id, run.t) !== noticeCycle(id, g.now))) v.resumes = run.s;
   if (status === 'active' && !handOverBlock(g, id)) {
     const h = standInGive(g, id)!;
     v.handOver = `Hand ${qtyName(h.c.id!, h.want)} to ${h.name}`;
```
Check: `tests/quests.test.ts tests/questbook.test.ts tests/qa_q10_notices.test.ts tests/questpin12.test.ts tests/questpin3a.test.ts`.

### W1.5 The rift act and the stamps
`src/game/sim.ts`
```diff
@@ -62,6 +62,7 @@ import { ELITE_FANG, FANG_CHANCE, HORN_DROP } from '../data/talismans';
 import { grainLabel, leatherOf, makeLeather } from './leatherwork';
 import { Merchants } from './merchants';
 import { RUIN_REF, VIGIL_REF, relicWant, ruinWalkAct, ruinWalkCall } from './ruinwalks';
+import { seenOnRoad } from './roundseen';
 import { GATHER_REF, gatheringAct, gatheringCall, gatheringRecipe, gatheringWants, isGatheringGift, tickGatherings } from './gatherings';
 import { GLUT_GEAR, vendorTake } from './vendorglut';
 import { teleAgentCraft, teleAgentDeath, teleAgentKill, teleAgentXp, teleCaughtUp } from './telemetry';
@@ -1353,6 +1354,8 @@ export class Sim {
   rewardAgentKill(a: AgentState, level: number, xp: number, gold: number, drops: { id: string; chance: number; min: number; max: number }[], mobName: string, boss = false, gearMul = 1) {
     a.kills++;
     teleAgentKill(this.g.s, mobName);
+    // (`boss`: a share of a Rift guardian or a colossus, live or in a catch-up)
+    if (boss) seenOnRoad(this.g, 'giant', a.name);
     if ((a.gear.weapon && wearItem(a.gear.weapon, KILL_WEAR)) || wearRandom(this.r, a.gear, HIT_WEAR * 3)) this.restat(a);
     // ML2: a mending kit from the pack when the gear runs low out here (cheaper than the walk back to the smith)
     if (a.bag.kit_mend_1 || a.bag.kit_mend_2 || a.bag.kit_mend_3) this.agentMendKit(a, KIT_LIVE_BELOW);
@@ -1567,6 +1570,7 @@ export class Sim {
         if (share >= 0.03) {
           this.g.withActor(pa, () => {
             this.g.p.stats.rifts++;
+            this.g.act('rift');
             this.g.rewardPlayerKill(m, Math.min(1.5, share * 2));
             this.g.checkGoals();
           });
```

`src/game/dungeon.ts`
```diff
@@ -23,6 +23,7 @@ import { countMat, removeMat } from './inventory';
 import { affinity, FRIEND, RIVAL } from './bonds';
 import { RECIPES, type Recipe } from '../data/recipes';
 import { levelForXp } from '../data/skills';
+import { ROAD_DEPTH, SIGIL_ROAD, seenOnRoad } from './roundseen';
 // TODO(R1.4): Hollow Stair floors are small solo Worlds (instanced, map2.md §4.3); the entrance moves with the capital stamp
 import { MAP_H, MAP_W, TOWN_R, TOWN_X, TOWN_Y, World } from './world';
 import { DELVE_HIDDEN } from '../data/places';
@@ -1029,6 +1030,8 @@ export function agentDelve(g: Game, a: AgentState, r: RNG, companions: AgentStat
   if (out.gold > 0) g.ledger('in', 'delve', out.gold);
   if (item && itemFor) g.sim.receiveItem(itemFor, item);
   const record = res.depth > prevs[0];
+  const road = sd && !res.died && res.depth >= ROAD_DEPTH ? SIGIL_ROAD[sd.id] : undefined;
+  if (road) seenOnRoad(g, road, a.name);
   if (!g.sim.isQuiet) {
     let line: string;
     const reward = (solo: boolean) =>
```

`src/game/camps.ts`
```diff
@@ -11,6 +11,7 @@ import { isMe } from './actor';
 import { applyElite, rollEliteMods } from './elites';
 import { randomDrop } from './loot';
 import { itemColor, makeUnique } from './sets';
+import { ROAD_CAMP_ZONE, seenOnRoad } from './roundseen';
 import { postAftermath } from './aftermath';
 import type { Game, Monster, Ref } from './game';
 import type { AgentState, GameState } from './state';
@@ -340,6 +341,7 @@ function clearCamp(g: Game, i: number, l: CampLive) {
       g.ledger('in', 'camp cache', gold);
       a.bag[k.cache.mat] = (a.bag[k.cache.mat] ?? 0) + qty;
       g.sim.recordDeed(a, `Cleared the ${k.name} in ${zn}.`);
+      if (k.zone === ROAD_CAMP_ZONE) seenOnRoad(g, 'rime', a.name);
       if (a.online) talkers.push(a);
     }
   }
```
Check: `tests/s32-rift.test.ts tests/s32-worldboss.test.ts tests/dungeon.test.ts tests/delve4.test.ts tests/monsters4.test.ts`, then both simhash commands of §6: the values must be the same.

### W2.1 Post the round; the four old tests
`src/game/notices.ts`
```diff
@@ -1,5 +1,6 @@
 // Quests phase 2, Q8 (docs/design/quests.md §3c, §4): the rotating notices the runner (quests.ts) offers beside the
-// authored quests: the week's riddle (`rq_week`) and the season rites (`rt_<season>`).
+// authored quests: the week's riddle (`rq_week`), the season rites (`rt_<season>`) and the late game's weekly Long Round
+// (`rq_round`: longround.ts makes it, this file posts it with the riddle's cycle).
 //
 // - The schedule is a pure function of world time and the seed: nothing is saved until a notice is claimed (the
 //   player's `QuestSave.rc[id]` = the cycle claimed: the week, or the season's index).
@@ -22,6 +23,7 @@ import { MAT } from '../data/items';
 import { dist } from '../core/util';
 import { dayPhase, timeOfDay, type DayPart } from '../render/daylight';
 import { seasonDef, seasonIndex } from './seasons';
+import { ROUND_ID, longRound, roundPosted } from './longround';
 import { startTrip } from './travel';
 
 export const WEEK_ID = 'rq_week';
@@ -39,7 +41,7 @@ const FIRST_CAP = 12;
 const PARTS: DayPart[] = ['Dawn', 'Day', 'Dusk', 'Night'];
 
 /** Is this id a rotating notice (not in QUESTS)? */
-export const isNotice = (id: string): boolean => id === WEEK_ID || Object.prototype.hasOwnProperty.call(RITE, id);
+export const isNotice = (id: string): boolean => id === WEEK_ID || id === ROUND_ID || Object.prototype.hasOwnProperty.call(RITE, id);
 
 /**
  * Where a place stands in this realm (null: it has none), the same for everyone at any time: the realm above while the
@@ -170,28 +172,32 @@ const RITE_DEFS: Record<string, QuestDef> = Object.fromEntries(
 // ---------------------------------------------------------------- the runner's view of notices
 
 /** The cycle a notice belongs to at world time `t` (the week, or the season's index). */
-export const noticeCycle = (id: string, t: number): number => (id === WEEK_ID ? weekIndex(t) : seasonIndex(t));
+export const noticeCycle = (id: string, t: number): number => (id === WEEK_ID || id === ROUND_ID ? weekIndex(t) : seasonIndex(t));
 
 /** The def of a notice: a run's own (the week or season it was taken in), else the one posted now. */
 export function noticeDef(g: Game, id: string, taken?: number): QuestDef | undefined {
   if (id === WEEK_ID) return weekRiddle(g, weekIndex(taken ?? g.now))?.def;
+  if (id === ROUND_ID) return longRound(g, weekIndex(taken ?? g.now))?.def;
   return RITE_DEFS[id];
 }
 
-/** Is the notice posted now (its schedule: the week's riddle always, a rite in its own season)? */
+/** Is the notice posted now (its schedule: the week's riddle and the Long Round always, a rite in its own season)? */
 export function noticePosted(g: Game, id: string): boolean {
   if (id === WEEK_ID) return !!weekRiddle(g, weekIndex(g.now));
+  if (id === ROUND_ID) return roundPosted(g);
   const r = RITE[id];
   return !!r && seasonDef(seasonIndex(g.now)).id === r.season;
 }
 
-/** The notices posted now (the week's riddle, the season's rite). */
+/** The notices posted now (the week's riddle, the season's rite, the Long Round). */
 export function postedNotices(g: Game): QuestDef[] {
   const out: QuestDef[] = [];
   const w = weekRiddle(g, weekIndex(g.now));
   if (w) out.push(w.def);
   const season = seasonDef(seasonIndex(g.now)).id;
   for (const r of RITES) if (r.season === season) out.push(RITE_DEFS[r.id]);
+  const round = roundPosted(g) ? longRound(g, weekIndex(g.now)) : null;
+  if (round) out.push(round.def);
   return out;
 }
 
```

`tests/questtext.test.ts`
```diff
@@ -21,7 +21,7 @@ import { GOAL_ORDER } from '../src/game/goals';
 import { RNG } from '../src/core/rng';
 import { TALISMANS } from '../src/data/talismans';
 import { makeTalisman } from '../src/game/talismanry';
-import { moonTick } from '../src/game/ruins';
+import { RUIN_ACT, moonTick } from '../src/game/ruins';
 import { hiddenSites, searchHidden } from '../src/game/places';
 import { enterDelve, leaveDelve } from '../src/game/dungeon';
 
@@ -29,21 +29,21 @@ const DAY_PARTS: DayPart[] = ['Dawn', 'Day', 'Dusk', 'Night'];
 /** The acts the runner hears today: every kind has its hook (Q1a, Q1b). */
 const LIVE_ACTS = new Set<ActKind>([
   'kill', 'camp', 'boss', 'gather', 'craft', 'cook', 'brew', 'eat', 'quaff', 'use', 'search', 'lay', 'delve', 'buy', 'sell',
-  'contract', 'caravan', 'give', 'plant', 'harvest', 'enchant', 'carve', 'party', 'raid',
+  'contract', 'caravan', 'give', 'plant', 'harvest', 'enchant', 'carve', 'party', 'raid', 'rift',
 ]);
 /** The ids a hook reports, by kind (data/quests.ts ActKind's notes); null: anything the kind's table has. */
 function idKnown(kind: ActKind, id: string): boolean {
   switch (kind) {
     case 'kill': return !!MONSTER[id];
     case 'boss': return !!WORLD_BOSS[id];
-    case 'use': return !!PLACE[id] || stationIds.has(id) || id === 'roadcamp' || id === 'ring';
+    case 'use': return !!PLACE[id] || stationIds.has(id) || id === 'roadcamp' || id === 'ring' || id === RUIN_ACT;
     case 'camp': return /^camp_\d+$/.test(id);
     case 'search': return id === 'ruin' || !!HIDDEN_DEF[id];
     case 'party': return ['join', 'mate', 'roadcamp'].includes(id);
     case 'delve': return DELVE_BIOMES.some((b) => b.id === id);
     case 'enchant': return ['temper', 'reforge', 'inscribe', 'ascend'].includes(id);
     case 'caravan': return ['far', 'stockade', 'scorchwell'].includes(id);
-    case 'raid': return false; // (a raid has no id)
+    case 'raid': case 'rift': return false; // (these have no id)
     default: return !!MAT[id] || !!BASE[id];
   }
 }
@@ -59,15 +59,17 @@ const MAX = { title: 32, step: 100, miss: 130, clue: 280, nudge: 230, journal: 2
 const g0 = new Game(newGame('T', 4242), 4242);
 const stationNames = g0.world.stations.map((s) => s.name);
 const stationIds = new Set<string>(g0.world.stations.map((s) => s.id));
+/** Any old-realm ruins (Q11b): shown by this name on the map, no one place. */
+const RUINS = 'Old-realm ruins';
 const bare = (n: string) => n.replace(/^The /, '').toLowerCase();
 const norm = (s: string) => s.replace(/[\u2018\u2019]/g, "'").toLowerCase();
 
-const placeNames = new Set([...Object.values(PLACE).map((p) => p.name), ...OUTPOSTS.flatMap((o) => [o.name, o.short]), ...stationNames, ...CHAT_PLACES.map((p) => p.name)]);
+const placeNames = new Set([...Object.values(PLACE).map((p) => p.name), ...OUTPOSTS.flatMap((o) => [o.name, o.short]), ...stationNames, ...CHAT_PLACES.map((p) => p.name), RUINS]);
 const itemNames = new Set(Object.values(MAT).map((m) => m.name));
 const seasonNames = new Set(SEASONS.flatMap((s) => [s.name, s.name.replace(/^The /, '')]));
 const placeIdByName = (v: string) => Object.values(PLACE).find((p) => p.name === v)?.id;
 /** A station by its name (the Trophy Lodge); the Hollow Stair is the stair a depth is reached on. */
-const stationIdByName = (v: string) => (v === 'Hollow Stair' ? 'stair' : g0.world.stations.find((s) => s.name === v)?.id);
+const stationIdByName = (v: string) => (v === 'Hollow Stair' ? 'stair' : v === RUINS ? RUIN_ACT : g0.world.stations.find((s) => s.name === v)?.id);
 const matIdByName = (v: string) => Object.values(MAT).find((m) => m.name === v)?.id;
 
 /** Every string a player can read on a quest's card. */
@@ -100,7 +102,7 @@ describe('quest text: every card', () => {
     expect(QUESTS.map((q) => q.id)).toEqual([
       'q_bread_bristles', 'q_red_hour', 'q_drowned_asks', 'q_palisade',
       'q_threefold', 'q_ring_company', 'q_sleepers_count', 'q_masons_debt', 'q_kiln_letters', 'q_borrowed_beat',
-      'q_smoke_first', 'q_twice_lost',
+      'q_smoke_first', 'q_twice_lost', 'q_looping_hand',
     ]);
     expect(new Set(QUESTS.map((q) => q.id)).size).toBe(QUESTS.length);
     for (const d of QUESTS) expect(d.id).toMatch(/^q_[a-z0-9_]+$/);
@@ -182,10 +184,11 @@ describe('quest text: every card', () => {
             if (st.holding.length > 1) expect(st.miss?.some, `${at} miss.some`).toBeTruthy();
           }
           if (st.where?.site && d.kind === 'riddle') expect(st.miss?.place, `${at} miss.place`).toBeTruthy();
-          // Q11: a step that answers a wrong place (`guess`) is a riddle's use of a named place, with goods to tell a guess by
+          // Q11: a step that answers a wrong place (`guess`) is a riddle's use of a named place (or of any old-realm ruins),
+          // with goods to tell a guess by
           if (st.guess) {
             expect(d.kind, `${at} guess`).toBe('riddle');
-            expect('act' in st.goal && st.goal.act === 'use' && !!PLACE[st.goal.id!], `${at} guess: a use at a named place`).toBe(true);
+            expect('act' in st.goal && st.goal.act === 'use' && (!!PLACE[st.goal.id!] || st.goal.id === RUIN_ACT), `${at} guess: a use at a named place`).toBe(true);
             expect(st.holding?.length, `${at} guess: goods`).toBeGreaterThan(0);
           }
         }
@@ -304,8 +307,11 @@ describe('riddle fairness lint', () => {
           if (leaves(st.goal).some((c) => 'depth' in c)) venues.add('stair');
           usedParts.push(...(st.when?.part ?? []));
           usedItems.push(...(st.holding ?? []).map((h) => h.id));
-          // a use step is done at its place; one with no place is done within a ring of standing stones
-          if ('act' in st.goal && st.goal.act === 'use') expect(st.goal.id).toBe(st.where?.site ?? 'ring');
+          // a use step is done at its place; one with no place is done within a ring of standing stones, or at any ruins
+          if ('act' in st.goal && st.goal.act === 'use' && st.goal.id === RUIN_ACT) {
+            asked.add(RUIN_ACT);
+            expect(st.where, 'any ruins: no one place').toBeUndefined();
+          } else if ('act' in st.goal && st.goal.act === 'use') expect(st.goal.id).toBe(st.where?.site ?? 'ring');
         }
         expect(factPlaces.every(Boolean), 'every place fact is a place or a station').toBe(true);
         for (const p of asked) expect(factPlaces, `${p} is asked for but is no fact`).toContain(p);
@@ -386,6 +392,12 @@ describe('riddles are solvable from their facts alone (headless)', () => {
       g.p.y = ring.y + 1.5;
       g.p.equip.amulet = makeTalisman(new RNG(5), TALISMANS[0], d.band[1], 1);
       fire = () => moonTick(g, g.wallClock(), true);
+    } else if ('act' in goal && goal.act === 'use' && goal.id === RUIN_ACT) {
+      // by the first ruins: the act a click on any of them sends (tests/ruinuse.test.ts plays the click)
+      const ruin = g.world.ruins[0];
+      g.p.x = ruin.x + 0.5;
+      g.p.y = ruin.y + 0.5;
+      fire = () => g.act('use', RUIN_ACT);
     } else if ('act' in goal && goal.act === 'use') {
       const site = (g.world.places ?? []).find((p) => p.id === st.where!.site)!;
       expect(site, `${d.id}: the place exists in the realm`).toBeTruthy();
```

`tests/questchap2.test.ts`
```diff
@@ -16,6 +16,7 @@ import { QUESTS } from '../src/data/quests';
 import { RIDDLE_FRAMES, RIDDLE_PARTS, RIDDLE_SITES, RITES, RITE_BY_SEASON, riddleClue, riddleNudges } from '../src/data/questrites';
 import { QUEST_BY_ID, QUEST_CLAIM_EXTRA, QUEST_TALK } from '../src/data/questchat';
 import { WEEK_ID } from '../src/game/notices';
+import { ROUND_ID } from '../src/game/longround';
 import { DAY_CYCLE_MS, type DayPart } from '../src/render/daylight';
 import { rollSpecialDrop } from '../src/game/sets';
 import { accept, claim, questStatus, tickQuests } from '../src/game/quests';
@@ -135,13 +136,13 @@ describe('Q9 chat lines about quests', () => {
     }
   });
   it('tie to events the runner emits, and to quests that exist', () => {
-    const ids = new Set([...QUESTS.map((q) => q.id), WEEK_ID, ...RITES.map((r) => r.id)]);
+    const ids = new Set([...QUESTS.map((q) => q.id), WEEK_ID, ROUND_ID, ...RITES.map((r) => r.id)]);
     for (const id of Object.keys(QUEST_BY_ID)) expect(ids.has(id), id).toBe(true);
     // chapter 2 has a claim line each; riddles with a tale-given hint have nudge lines
     for (const id of ['q_threefold', 'q_ring_company', 'q_sleepers_count', 'q_masons_debt', 'q_kiln_letters', 'q_borrowed_beat']) expect(QUEST_BY_ID[id].claim.length, id).toBeGreaterThanOrEqual(2);
     for (const id of ['q_threefold', 'q_ring_company', 'q_sleepers_count']) expect(QUEST_BY_ID[id].nudge!.length, id).toBeGreaterThanOrEqual(2);
     // chapter 3 and the notices have both; every rite and the week's riddle is there
-    for (const id of ['q_smoke_first', 'q_twice_lost', WEEK_ID, ...RITES.map((r) => r.id)]) for (const k of ['accept', 'claim'] as const) expect(QUEST_BY_ID[id]?.[k]?.length, `${id}.${k}`).toBeGreaterThanOrEqual(4);
+    for (const id of ['q_smoke_first', 'q_twice_lost', 'q_looping_hand', WEEK_ID, ROUND_ID, ...RITES.map((r) => r.id)]) for (const k of ['accept', 'claim'] as const) expect(QUEST_BY_ID[id]?.[k]?.length, `${id}.${k}`).toBeGreaterThanOrEqual(4);
     expect(Object.keys(QUEST_TALK).sort()).toEqual(['accept', 'claim', 'ready', 'step']);
   });
   it('never hand over a riddle\'s answer (no item or place of its facts, no numbers)', () => {
```

`tests/questwrong.test.ts`
```diff
@@ -5,6 +5,7 @@ import { PLACE } from '../src/data/places';
 import { QUEST, QUESTS, type QuestDef } from '../src/data/quests';
 import { addMat, removeMat } from '../src/game/inventory';
 import { WEEK_ID, weekIndex, weekRiddle } from '../src/game/notices';
+import { RUIN_ACT } from '../src/game/ruins';
 import { accept, claim, questView } from '../src/game/quests';
 import { hear, hero, standAt } from './questkit';
 
@@ -85,7 +86,7 @@ describe('a wrong place answers', () => {
     const g = hero(60);
     const week = weekRiddle(g, weekIndex(g.now))!.def;
     for (const st of [...QUESTS, week].flatMap((q) => q.steps).filter((x) => x.guess)) {
-      expect('act' in st.goal && st.goal.act === 'use' && !!PLACE[st.goal.id!], st.text).toBe(true);
+      expect('act' in st.goal && st.goal.act === 'use' && (!!PLACE[st.goal.id!] || st.goal.id === RUIN_ACT), st.text).toBe(true);
       expect(st.holding?.length, st.text).toBeGreaterThan(0);
       expect(st.miss?.place, st.text).toBeTruthy();
     }
```

`tests/qa_q11a.test.ts`
```diff
@@ -38,7 +38,7 @@ import { SEED, clickPlace, hear, hero, reload, setPart } from './questkit';
 
 const Q1 = 'q_smoke_first';
 const Q2 = 'q_twice_lost';
-const CH12 = QUESTS.map((d) => d.id).filter((id) => id !== Q1 && id !== Q2);
+const CH12 = QUESTS.slice(0, 10).map((d) => d.id);
 const miss2 = QUEST[Q2].steps[0].miss!;
 const run = (g: Game, id: string) => g.p.quests!.a[id];
 const book = (g: Game) => JSON.stringify(g.p.quests);
@@ -98,12 +98,12 @@ describe('old and damaged saves', () => {
     }
   });
 
-  it('a save with every quest of chapters 1 and 2 claimed is offered exactly the two (and its notices), once each', () => {
+  it('a save with every quest of chapters 1 and 2 claimed is offered exactly the two and slice B\'s riddle (and its notices), once each', () => {
     const g = hero(60);
     g.p.quests = { v: 1, a: {}, d: [...CH12], j: [], titles: [], seen: [], rc: {}, pity: 2, w: 1 };
     const b = reload(g);
     const notices = postedNotices(b).map((d) => d.id);
-    expect(offer(b).map((d) => d.id).filter((id) => !notices.includes(id))).toEqual([Q1, Q2]);
+    expect(offer(b).map((d) => d.id).filter((id) => !notices.includes(id))).toEqual([Q1, Q2, 'q_looping_hand']);
     expect(b.p.quests!.pity).toBe(2);
   });
 
```
Check: those four test files, `tests/notices.test.ts tests/qa_q10_notices.test.ts tests/questpin12.test.ts tests/questpin3a.test.ts`.

### W2.2 The Notices tab
`src/ui/questbook.ts`
```diff
@@ -1,4 +1,4 @@
-// The Questbook (Quests Q2, docs/design/quests.md §2 and §8): the panel (tabs Active, Available, Done, Journal), the
+// The Questbook (Quests Q2, docs/design/quests.md §2 and §8): the panel (tabs Active, Available, Done, Notices, Journal), the
 // HUD's quest line, the welcome page, the riddle card and the feedback toasts. The runner is game/quests.ts: this file
 // only reads its views and calls its actions (through `questOp`, the realm server's hook).
 //
@@ -8,6 +8,8 @@
 //   gets a second line, "The Questbook is open", and the menu entry a "!" badge until the welcome page is read.
 // - The "!" badge is for the unread welcome page and new offers only.
 // - Every action is a `quest*` op (game/ops.ts): the realm server runs it in `?realm=server`.
+// - The Notices tab (Q11b) holds all that rotates: bounties, the week's riddle and Long Round, the season's rite, each with
+//   the time it has left, taken or not. A notice also keeps its place in Available, Active and Done, like any quest.
 // - Phone: the book is a bottom sheet; cards are folded (title, current step, Pin or Claim) and unfold on a tap to show
 //   the clue and the rest. Buttons are 44 px there.
 import type { Game } from '../game/game';
@@ -15,7 +17,7 @@ import { STAND_IN, bookOpen, defOf, newOffers, offer, offerSeen, questbookLists,
 import { roleNeed } from '../game/needs';
 import { zoneLabel } from '../game/goalmarker';
 import { act } from '../game/ops';
-import { NUDGE_AT, QUEST_WELCOME, type QuestDef, type Reward, type SysIcon } from '../data/quests';
+import { NUDGE_AT, QUEST, QUEST_WELCOME, type QuestDef, type Reward, type SysIcon } from '../data/quests';
 import { PLACE } from '../data/places';
 import { ZONES } from '../data/monsters';
 import { SKILL_BY_ID } from '../data/skills';
@@ -23,7 +25,12 @@ import { escapeHtml } from '../core/util';
 import { KEEPSAKE, KEEPSAKES } from '../data/homestead';
 import { UNIQUE } from '../data/uniques';
 import { keepsakeEarned, mountedTrophies } from '../game/homestead';
-import { PITY_CAP, chaseOdds, chestSpec, pityBonus } from '../game/questrewards';
+import { PITY_CAP, chaseOdds, chestSpec, claimedUniques, owedUniques, pityBonus } from '../game/questrewards';
+import { ROUND_ID, longRound } from '../game/longround';
+import { lastOnRoad } from '../game/roundseen';
+import { WEEK_ID, WEEK_LEN, noticeCycle, noticePosted, weekIndex } from '../game/notices';
+import { seasonAt } from '../game/seasons';
+import { RITES } from '../data/questrites';
 import { currentGoal } from '../game/goalmarker';
 import { liveNotices } from '../game/questboard';
 import { BOUNTY_BAND, BOUNTY_SHARE, articleFor } from '../data/questboard';
@@ -75,21 +82,25 @@ const SYS_NAME: Partial<Record<SysIcon, string>> = {
   dungeon: 'The Hollow Stair',
   enchanting: 'Enchanting',
   talismans: 'Talismans',
+  ruins: 'Old-realm ruins',
+  rift: 'Rifts',
+  factor: "Factor's Counter",
 };
 export const sysName = (s: SysIcon) => SYS_NAME[s] ?? s.charAt(0).toUpperCase() + s.slice(1);
 
 /**
  * A reward as short parts ("150g", "400 Cooking xp", "the title Good Company", "a reward chest"). A chest with a chase
- * item names it and its odds, with the realm's stirring (`pity`, the player's) added.
+ * item names it and its odds, with the realm's stirring (`pity`, the player's) added; one that pays what is owed, its odds
+ * while any unique is (`owed`: how many).
  */
-export function rewardBits(r: Reward, pity = 0): string[] {
+export function rewardBits(r: Reward, pity = 0, owed = 0): string[] {
   const out: string[] = [];
   if (r.gold) out.push(`${r.gold}g`);
   for (const x of r.xp ?? []) out.push(`${x.n} ${SKILL_BY_ID[x.skill]?.name ?? x.skill} xp`);
   const chest = chestSpec(r.chest);
   if (chest) {
-    const odds = chaseOdds(chest, pity);
-    out.push(chest.small ? 'a small reward chest' : odds ? `a reward chest (${Math.round(odds * 100)}% chance of ${chest.chaseBy ? 'a unique for your weapon' : UNIQUE[chest.chase!].name})` : 'a reward chest');
+    const odds = chaseOdds(chest, pity, owed);
+    out.push(chest.small ? 'a small reward chest' : odds ? `a reward chest (${Math.round(odds * 100)}% chance of ${chest.owed ? 'a unique owed to you' : chest.chaseBy ? 'a unique for your weapon' : UNIQUE[chest.chase!].name})` : 'a reward chest');
   }
   if (r.keepsake) out.push(`the keepsake ${KEEPSAKE[r.keepsake]?.name ?? r.keepsake}`);
   if (r.title) out.push(`the title ${r.title}`);
@@ -143,6 +154,15 @@ export interface QuestCard {
   journal: string;
   /** The current step's goods can go to its stand-in here: the button's words (Quests Q1b). */
   handOver?: string;
+  /** The Long Round: its road and hand, who was last seen on the road, what its chest may pay (`withRound`). */
+  round?: { names: string; now: boolean; last: string | null; owed: OwedLine[] };
+  /** On the Notices tab: the time it has left, and the phone's shorter words. */
+  notice?: { line: string; short: string };
+}
+/** A unique owed to the player: its name, and its lore line under it. */
+export interface OwedLine {
+  name: string;
+  lore: string;
 }
 
 /** Every keepsake earned, hung or not (the Journal). */
@@ -191,6 +211,18 @@ export function questCard(g: Game, v: QuestView): QuestCard {
   return c;
 }
 
+/** The Long Round's own lines on its card (any other card comes back as it is). Not in `questCard`: the HUD never needs them. */
+function withRound(g: Game, c: QuestCard, owed: OwedLine[]): QuestCard {
+  if (c.id !== ROUND_ID) return c;
+  const run = g.p.quests?.a[c.id];
+  const week = weekIndex(g.now);
+  const r = longRound(g, run && !run.x ? weekIndex(run.t) : week);
+  if (!r) return c;
+  c.round = { names: `${r.road.label}, then ${r.hand.label}`, now: r.week === week, last: lastOnRoad(g, r.road.id), owed };
+  c.reward = rewardBits(r.def.reward, g.p.quests?.pity ?? 0, owed.length);
+  return c;
+}
+
 /** The HUD's quest line: the pinned quest (or a pointer to the book), and whether it holds the slot. */
 export interface HudQuest {
   /** 'second': a line under the guided goal; 'slot': the goal card is the quest's; 'none'. */
@@ -275,7 +307,8 @@ export const bookBadge = (g: Game): string | null => (bookOpen(g) && (welcomeDue
 /** Everything the book shows (pure; the panel draws it). */
 export function questbookModel(g: Game) {
   const L = questbookLists(g);
-  const card = (v: QuestView) => questCard(g, v);
+  const owed = owedUniques(g).map((u): OwedLine => ({ name: u.name, lore: u.lore }));
+  const card = (v: QuestView) => withRound(g, questCard(g, v), owed);
   const q = g.p.quests;
   const done = L.done.map(card);
   return {
@@ -290,14 +323,59 @@ export function questbookModel(g: Game) {
       worn: q?.title,
       keepsakes: keepsakeList(g),
       stirs: Math.round(pityBonus(q) * 100),
+      // (null until a quest with a unique in its chest is claimed: nothing to explain yet)
+      owed: claimedUniques(g).size ? owed : null,
       pages: done.map((c) => ({ title: c.title, text: c.journal })),
       places: (q?.j ?? []).map((id) => PLACE[id]?.name).filter((x): x is string => !!x),
     },
     hud: hudQuest(g),
     notices: noticeCards(g),
+    board: noticeBoard(g, card),
   };
 }
 
+/** One of the board's notices on the Notices tab: its time left in words, and its card while it can be taken or is running. */
+export interface NoticeSlot {
+  id: string;
+  title: string;
+  rite: boolean;
+  line: string;
+  short: string;
+  card?: QuestCard;
+}
+
+/** Q11b: the week's riddle, the Long Round and the season's rite, posted now or still running from an earlier cycle. */
+export function noticeBoard(g: Game, card: (v: QuestView) => QuestCard): NoticeSlot[] {
+  if (!bookOpen(g)) return [];
+  const out: NoticeSlot[] = [];
+  for (const id of [WEEK_ID, ROUND_ID, ...RITES.map((r) => r.id)]) {
+    const v = questView(g, id);
+    const taken = v?.status === 'active' || v?.status === 'ready';
+    if (!v || (!taken && !noticePosted(g, id))) continue;
+    const rite = id !== WEEK_ID && id !== ROUND_ID;
+    const t = dhm(rite ? seasonAt(g.now).end - g.now : (weekIndex(g.now) + 1) * WEEK_LEN - g.now);
+    let [line, short] = rite ? [`Leaves with the season, in ${t}`, `Leaves in ${t}`] : [`New one in ${t}`, `New one in ${t}`];
+    if (taken)
+      [line, short] =
+        noticeCycle(id, g.p.quests!.a[id].t) === noticeCycle(id, g.now)
+          ? [`Yours until it is done · the board changes in ${t}`, 'Yours to finish']
+          : [`From an earlier ${rite ? 'season' : 'week'} · it still pays`, 'It still pays'];
+    else if (v.status === 'done') [line, short] = [rite ? `Done this season · next rite in ${t}` : `Done this week · next one in ${t}`, `Next one in ${t}`];
+    else if (v.status === 'locked') [line, short] = shutLine(g, defOf(g, id)!);
+    out.push({ id, title: v.title, rite, line, short, card: taken || v.status === 'available' ? card(v) : undefined });
+  }
+  return out;
+}
+
+/** Why a posted notice cannot be taken yet: a quest before it, the Combat level, a guided goal. */
+function shutLine(g: Game, def: QuestDef): [string, string] {
+  const before = def.needs?.quests?.find((x) => !g.p.quests?.d.includes(x));
+  if (before) return [`Opens after "${QUEST[before]?.title ?? before}"`, 'Not open yet'];
+  const cl = def.offerAt ?? def.band[0] - 3;
+  if (g.level('combat') < cl) return [`Opens at Combat ${cl}`, `Opens at Combat ${cl}`];
+  return [def.id === ROUND_ID ? 'Opens once you have been down the Hollow Stair' : 'Not open yet', 'Not open yet'];
+}
+
 /** Quests Q7: the board's live bounties (one per band, this realm half-day), with their claim if any. */
 export function noticeCards(g: Game) {
   return liveNotices(g).map(({ bounty: b, claim: c }) => {
@@ -318,6 +396,8 @@ export function noticeCards(g: Game) {
 }
 export type NoticeCard = ReturnType<typeof noticeCards>[number];
 
+/** Time left with days: "2d 3h", "3h 20m", "20m". */
+const dhm = (s: number) => (s >= 86400 ? `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h` : hm(s));
 const hm = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : `${Math.max(1, Math.round(s / 60))}m`);
 
 export function noticeHtml(n: NoticeCard): string {
@@ -364,6 +444,18 @@ function stepsHtml(c: QuestCard): string {
   return rows.length ? `<ol class="q-steps">${rows.join('')}</ol>` : '';
 }
 
+/** The uniques owed to the player: each name, its lore line under it (the Journal, and the Long Round's card). */
+const owedHtml = (list: readonly OwedLine[]): string => list.map((u) => `<div class="q-page"><b>${esc(u.name)}</b><div class="q-journal">${esc(u.lore)}</div></div>`).join('');
+
+/** Under a card's head: a notice's time left (Notices tab), the Long Round's road and hand and who was last seen on it. */
+function headLines(c: QuestCard, phone: boolean): string {
+  const out: string[] = [];
+  if (c.notice) out.push(`<div class="q-next fs-xs">${esc(phone ? c.notice.short : c.notice.line)}</div>`);
+  if (c.round) out.push(`<div class="q-sub">${!phone && c.round.now ? 'This week: ' : ''}${esc(c.round.names)}</div>`);
+  if (c.round?.last) out.push(`<div class="q-sub dim fs-xs">${phone ? 'Last seen' : 'Last on this road'}: ${esc(c.round.last)}</div>`);
+  return out.join('');
+}
+
 /** A quest card. `folded` (phone): only the title, the current step and the main buttons; null: not foldable (desktop). */
 export function cardHtml(c: QuestCard, folded: boolean | null): string {
   const tag =
@@ -380,7 +472,7 @@ export function cardHtml(c: QuestCard, folded: boolean | null): string {
   const where = [c.found, c.zones.length ? c.zones.join(', ') : ''].filter(Boolean).map(esc).join(' · ');
   const progress = c.status === 'active' ? ` · step ${c.stepNo + 1} of ${c.stepCount}` : c.status === 'available' ? ` · ${c.stepCount} step${c.stepCount > 1 ? 's' : ''}` : '';
   const head = `<div class="q-head" data-qfold="${c.id}"><span class="q-name">${esc(c.title)}</span>${tag}<span class="spacer"></span><span class="q-lvl">${esc(c.level)}</span>${folded !== null ? `<span class="q-fold" aria-hidden="true">${folded ? '▸' : '▾'}</span>` : ''}</div>
-    <div class="q-sub dim fs-xs">${kind}${progress}${where ? ` · ${where}` : ''}</div>`;
+    <div class="q-sub dim fs-xs">${kind}${progress}${where ? ` · ${where}` : ''}</div>${headLines(c, folded !== null)}`;
   // the main buttons
   const btns: string[] = [];
   if (c.status === 'ready') btns.push(`<button class="primary q-claim" data-qa="claim" data-q="${c.id}">Claim reward</button>`);
@@ -410,10 +502,11 @@ export function cardHtml(c: QuestCard, folded: boolean | null): string {
     : '';
   const steps = c.status === 'available' ? aheadOnly(c) : c.status === 'done' ? '' : stepsHtml(c);
   const reward = c.reward.length ? `<div class="q-reward"><span class="dim">Reward:</span> ${c.reward.map(esc).join(' · ')}</div>` : '';
+  const owed = !c.round || c.status === 'done' ? '' : c.round.owed.length ? `<div class="q-gloss">The chest may hold one of these:</div>${owedHtml(c.round.owed)}` : '<div class="q-gloss">Nothing is owed to you now, so the chest holds a piece of gear rolled for your level.</div>';
   const journal = c.status === 'done' ? `<div class="q-journal">${esc(c.journal)}</div>` : '';
   const set = c.status === 'active' ? `<button class="small q-aside" data-qa="abandon" data-q="${c.id}" title="Back to Available. Your progress is kept.">Set aside</button>` : '';
   const acts = btns.length || set ? `<div class="q-acts">${btns.join('')}<span class="spacer"></span>${set}</div>` : '';
-  return `<div class="q-card${c.status === 'ready' ? ' ready' : ''}${c.pinned ? ' pinned' : ''}" data-qcard="${c.id}">${head}${clue}${nudges}${next}${steps}${gloss}${journal}${reward}${acts}</div>`;
+  return `<div class="q-card${c.status === 'ready' ? ' ready' : ''}${c.pinned ? ' pinned' : ''}" data-qcard="${c.id}">${head}${clue}${nudges}${next}${steps}${gloss}${journal}${reward}${owed}${acts}</div>`;
 }
 
 /** An offer's road: the steps as icons only (what each touches, nothing more). */
@@ -425,7 +518,7 @@ const EMPTY: Record<BookTab, string> = {
   active: 'No quest taken yet. Pick one from Available.',
   available: 'Clues and errands turn up here as you explore.',
   done: 'Finished quests are kept here.',
-  notices: 'No notices are posted right now.',
+  notices: "Nothing is pinned up right now. Bounties, the week's riddle, the season's rite and the Long Round are posted here.",
   journal: 'Your journal fills as you finish quests and read the places you find.',
 };
 
@@ -434,6 +527,7 @@ export function welcomeHtml(): string {
     <p>${esc(QUEST_WELCOME)}</p>
     <ul class="q-how">
       <li><b>Available</b>: errands and riddles on offer. Take the ones you like.</li>
+      <li><b>Notices</b>: what comes and goes by the day, the week and the season.</li>
       <li><b>Pin</b> a quest to follow it on screen. Steps ahead show only their icon.</li>
       <li>Riddles are solved by reading the clue: a place, a time of day, the right things in your bags.</li>
       <li>Setting a quest aside keeps your progress.</li>
@@ -453,6 +547,14 @@ function journalHtml(m: QuestbookModel): string {
     );
   if (J.stirs)
     parts.push(`<div class="q-stirs">The realm stirs: your next reward chest that can hold a unique has +${J.stirs}% to hold it (${Math.round(PITY_CAP * 100)}% at most). It settles when one turns up.</div>`);
+  if (J.owed)
+    parts.push(
+      `<div class="sect title">Owed to you</div>${
+        J.owed.length
+          ? `<div class="q-sub dim fs-xs">Uniques from quests you have finished, and do not have now. The chest of the Long Round may hold one. The board posts that notice from Combat 46.</div>${owedHtml(J.owed)}`
+          : '<div class="q-sub dim fs-xs">Nothing is owed to you. If a quest\'s chest comes up without its unique, the unique is kept in mind here.</div>'
+      }`,
+    );
   if (J.keepsakes.length)
     parts.push(
       `<div class="sect title">Keepsakes</div>${J.keepsakes
@@ -471,6 +573,21 @@ export function bookTally(active: readonly { status: string }[]): string {
   return [run ? `${run} running` : '', ready ? `${ready} ready` : ''].filter(Boolean).join(' · ');
 }
 
+/** The Notices tab: bounties, this week's riddle and round, this season's rite. `isFolded` is null on desktop only. */
+function noticesHtml(m: QuestbookModel, isFolded: (id: string) => boolean | null): string {
+  if (!m.notices.length && !m.board.length) return `<div class="q-empty dim">${EMPTY.notices}</div>`;
+  const phone = isFolded('') !== null;
+  const slot = (s: NoticeSlot) =>
+    s.card
+      ? cardHtml({ ...s.card, notice: s }, isFolded(s.id))
+      : `<div class="q-card"><div class="q-head"><span class="q-name">${esc(s.title)}</span></div><div class="q-next dim fs-xs">${esc(phone ? s.short : s.line)}</div></div>`;
+  const part = (title: string, html: string) => (html ? `<div class="sect title">${title}</div>${html}` : '');
+  return `<div class="q-sub dim fs-xs">What the board posts for a while. When one goes, another takes its place.</div>${part('Bounties', m.notices.map(noticeHtml).join(''))}${part(
+    'This week',
+    m.board.filter((s) => !s.rite).map(slot).join(''),
+  )}${part('This season', m.board.filter((s) => s.rite).map(slot).join(''))}`;
+}
+
 export function bookHtml(m: QuestbookModel, tab: BookTab, isFolded: (id: string) => boolean | null): string {
   const close = '<button class="x" data-close aria-label="Close">✕</button>';
   if (m.welcome) return `<h2 class="title">${BOOK_ICON} Questbook${close}</h2>${welcomeHtml()}`;
@@ -481,7 +598,7 @@ export function bookHtml(m: QuestbookModel, tab: BookTab, isFolded: (id: string)
     return `<button role="tab" aria-selected="${tab === t}" data-qt="${t}" class="${tab === t ? 'on' : ''}">${label}${n ? ` <span class="q-cnt">${n}</span>` : ''}${dot}</button>`;
   }).join('');
   const list = tab === 'journal' || tab === 'notices' ? null : m[tab];
-  const body = tab === 'notices' ? (m.notices.length ? m.notices.map(noticeHtml).join('') : `<div class="q-empty dim">${EMPTY.notices}</div>`) : list ? (list.length ? list.map((c) => cardHtml(c, isFolded(c.id))).join('') : `<div class="q-empty dim">${EMPTY[tab]}</div>`) : journalHtml(m);
+  const body = tab === 'notices' ? noticesHtml(m, isFolded) : list ? (list.length ? list.map((c) => cardHtml(c, isFolded(c.id))).join('') : `<div class="q-empty dim">${EMPTY[tab]}</div>`) : journalHtml(m);
   const tally = bookTally(m.active);
   const sub = tally ? `<span class="sub">${tally}</span>` : '';
   return `<h2 class="title">${BOOK_ICON} Questbook${sub}${close}</h2><div class="q-tabs" role="tablist">${tabs}</div><div class="q-body">${body}</div>`;
@@ -574,7 +691,7 @@ export class Questbook {
     if (m.active.some((c) => c.status === 'ready')) return 'active';
     if (m.available.some((c) => c.fresh) && !m.active.some((c) => c.status === 'active')) return 'available';
     // the last tab, unless it is empty: then the first that is not
-    const n: Record<BookTab, number> = { active: m.active.length, available: m.available.length, done: m.done.length, notices: m.notices.length, journal: 1 };
+    const n: Record<BookTab, number> = { active: m.active.length, available: m.available.length, done: m.done.length, notices: m.notices.length + m.board.length, journal: 1 };
     if (n[this.tab]) return this.tab;
     return (['active', 'available', 'done'] as const).find((t) => n[t]) ?? 'active';
   }
@@ -614,6 +731,7 @@ export class Questbook {
     this.lastHtml = html;
     this.el.scrollTop = scroll;
     if (this.tab === 'available') for (const c of m.available) if (c.fresh) this.shownFresh.add(c.id);
+    if (this.tab === 'notices') for (const s of m.board) if (s.card?.fresh) this.shownFresh.add(s.id);
   }
   private lastHtml = '';
 
@@ -707,6 +825,8 @@ export class Questbook {
         this.host.toast(`✔ ${def.title}: every step done. Claim your reward in the Questbook.`, BOOK_COLOR, 4500);
         break;
       case 'claim': {
+        // (once claimed, the round's def is the one posted now, maybe another week's: the chat line has said what was paid)
+        if (id === ROUND_ID) break;
         const bits = rewardBits(def.reward, g.p.quests?.pity ?? 0).filter((b) => !b.includes('reward chest'));
         if (bits.length) this.host.toast(`Reward: ${bits.join(' · ')}`, '#ffd75a', 4000);
         break;
```

New file `tests/noticeboard.test.ts`, whole (leave the `it.todo` lines for W3.3; the file needs W2.1 to pass, so run it once that ticket is done):
```ts
// Q11b: the Notices tab, the round's card and "Owed to you" (src/ui/questbook.ts), as HTML and as a model, headless.
// The words are docs/design/quests3b-text.md §4a and §5. docs/design/quests3b-build.md §4 and §5.
import { describe, expect, it } from 'vitest';
import { longRound } from '../src/game/longround';
import { seenOnRoad } from '../src/game/roundseen';
import type { Game } from '../src/game/game';
import { BOOK_TABS, bookHtml, questbookModel } from '../src/ui/questbook';
import { hero } from './questkit';

const desk = () => null;
const phone = () => false;
const tab = (g: Game, folded: (id: string) => boolean | null = desk) => bookHtml(questbookModel(g), 'notices', folded);
const CH1 = ['q_bread_bristles', 'q_palisade'];
/** Combat `cl`, the first page and a chase quest claimed. */
function reader(cl = 60): Game {
  const g = hero(cl);
  g.p.quests = { v: 1, a: {}, d: [...CH1], j: [], titles: [], seen: [], rc: {}, pity: 0, w: 1 };
  return g;
}

describe('the Notices tab', () => {
  it('the tabs keep their order; the board holds the riddle, the round, then the rite, each with its time left', () => {
    expect(BOOK_TABS.map(([t]) => t)).toEqual(['active', 'available', 'done', 'notices', 'journal']);
    const g = reader();
    const b = questbookModel(g).board;
    expect(b.map((s) => [s.id.slice(0, 3), s.line, s.short, !!s.card])).toEqual([
      ['rq_', 'New one in 7d 0h', 'New one in 7d 0h', true],
      ['rq_', 'New one in 7d 0h', 'New one in 7d 0h', true],
      ['rt_', 'Leaves with the season, in 3d 0h', 'Leaves in 3d 0h', true],
    ]);
    const html = tab(g);
    const heads = ['>Bounties<', '>This week<', '>This season<'].map((h) => html.indexOf(h));
    expect(heads.every((i) => i > 0)).toBe(true);
    expect([...heads].sort((x, y) => x - y)).toEqual(heads);
  });

  it('the round\'s card: this week\'s road and hand, who was last seen there, what its chest may pay, and shorter words on the phone', () => {
    const g = reader();
    const r = longRound(g, 0)!;
    expect(tab(g)).not.toContain('Last on this road');
    seenOnRoad(g, r.road.id, 'Bryn');
    const d = tab(g);
    expect(d).toContain(`This week: ${r.road.label}, then ${r.hand.label}`);
    expect(d).toContain('Last on this road: Bryn');
    expect(d).toContain('a reward chest (5% chance of a unique owed to you)');
    expect(d).toContain('<div class="q-page"><b>Bramblecoat</b><div class="q-journal">Grown, not stitched. It does not like being touched.</div></div>');
    const p = tab(g, phone);
    expect(p).toContain('Last seen: Bryn');
    expect(p).not.toMatch(/This week: |Last on this road/);
  });

  it.todo('every state line of quests3b-text.md §5 for the riddle and the round, desktop and phone: running (this week), running from an earlier week (g.s.time += WEEK_LEN after accept: one slot, the old one), claimed this week (rc = { id: 0 }: a card with no button and no steps, `card` undefined)');
  it.todo('the same for the rite: running from an earlier season (still listed beside this season\'s own), claimed this season');
  it.todo('locked: before "Bread and Bristles" (d: []) the riddle and the rite say `Opens after "Bread and Bristles"` / "Not open yet"; the round at Combat 45 "Opens at Combat 46"; at 46 without the goal `stair` "Opens once you have been down the Hollow Stair"');
  it.todo('times: 2 days 3 hours left prints "2d 3h", 3 h 20 min "3h 20m", 20 min "20m" (set g.s.time)');
  it.todo('Available, Active and Done list the notices as they did: the round is in `available` before it is taken, `active` after, `done` once claimed, and its card there has no time line (`notice` undefined) but has its road line');
  it.todo('nothing posted (book closed, or no bounty and an empty board): the empty text of quests3b-text.md §5; the Welcome page has the new Notices line between Available and Active');
  it.todo('no HTML gets in by a name: seenOnRoad(g, road, "<b>x") is printed escaped');
});

describe('levels', () => {
  it.todo('the round reads "Level 46+", a rite "Any level", every authored quest its "Level a-b" (questView(g, id).level)');
});

describe('what is owed', () => {
  it.todo('the Journal: no "Owed to you" before a chase quest is claimed; its two names and lore lines after q_palisade and q_drowned_asks; the empty text when the uniques are in the bags');
  it.todo('the round\'s card with nothing owed: "a reward chest" alone, and "Nothing is owed to you now, ..."; a done round has neither; the owed block is outside a folded card (bookHtml with folded true has no lore line, but has the road line)');
  it.todo('hudQuest(g) with the round pinned gives the same card fields as questCard: no `round`, and owedUniques is not called (spy on questrewards is not needed: compare the object)');
});
```
Check: `tests/questbook.test.ts tests/questrewards.test.ts tests/riddlenews.test.ts tests/questcues.test.ts tests/questpin3a.test.ts`, then `tests/noticeboard.test.ts`.

### W2.3, W2.4, W3.1, W3.2, W3.3: tests
Each `it.todo` title is the whole rule: turn every one into an `it(...)` of the same title (shorten it if it is long, keep every case it lists), after the worked example of its file. Add the imports you need. Where a comment says "removes this skip", delete the comment and
write `it(` for `it.skip(`. No `any` number typed that has a constant. **If a rule does not hold, do not bend the test or the game: stop and report the case and both values.** Done when the file has no `it.todo` and no `it.skip`, passes, and `npx tsc --noEmit` is clean.
- **W2.3** `tests/questowed.test.ts`: `openChest(g, def, cycle)` with `cycle` 0, 1, 2... gives another chest each time; it adds to `g.p.quests!.pity`. Import `chestIlvl, claimedUniques, openChest, rollChest, FOLLOW_FLOOR`. The loot line is a chat line with no speaker (`hear`). The `export` before `ROUND` goes.
  `tests/ruinuse.test.ts`: the dry count is `dry` in the player's ruin save (`src/game/ruins.ts`, the interface with `dry: number`; tests/ruins.test.ts and tests/s33-ruins.test.ts set it up). `rollRuin(seed, i, realmDay(g.now), ruins[i].z, dry)` is the roll to compare with.
- **W2.4** `tests/longround.test.ts`: the counter of Scorchwell is `atCounter()` in tests/outpost2_trade.test.ts (copy it). To run a given pair, find a week: loop `w` until `longRound(g, w)!.hand.id === 'factor'`, then `g.s.time = w * WEEK_LEN`.
- **W3.1** `tests/roundseen.test.ts`: camps as tests/monsters4.test.ts and `clearCamp` in tests/qa_0434.test.ts, with `a.id` for `'player'`; two players as `second` in tests/s32-rift.test.ts.
- **W3.2** `tests/questch3b.test.ts`: `play` and `deed` do most of it. Chat through the reader as in tests/qa_q11a.test.ts and tests/questtalk.test.ts.
- **W3.3** `tests/noticeboard.test.ts`: a slot is `questbookModel(g).board.find((s) => s.id === id)`. The words come from quests3b-text.md §4a and §5; the apostrophe is escaped in HTML text that goes through `esc`.

## 6. Checks (test-runner; one process at a time)
Bash, in C:\dev\wt-q11b. Never the full suite, never `--changed`, never port 8787.

**After every wave**
```
npm run typecheck
npx vite-node scripts/simhash.ts --expect 01db52c185ff4f9231f4851a8f3d45ffde274237
npx vite-node scripts/simhash.ts --core --expect 98775d57314816ffea689d683b4eb420e626b75a
HM_TEST_WORKERS=1 npx vitest run tests/questpin12.test.ts tests/questpin3a.test.ts
git diff --stat   (only the wave's files; the files of §5 "nobody" untouched)
```
(After a rebase on a newer main, take that main's two simhash values first.)

**After W1**
```
HM_TEST_WORKERS=1 npx vitest run tests/ruins.test.ts tests/s33-ruins.test.ts tests/landmarks4.test.ts tests/realm2places.test.ts tests/questrewards.test.ts tests/questowed.test.ts tests/quests.test.ts tests/questbook.test.ts tests/s32-rift.test.ts tests/s32-worldboss.test.ts tests/dungeon.test.ts tests/dungeon5.test.ts tests/delve4.test.ts tests/monsters4.test.ts
```
**After W2**
```
HM_TEST_WORKERS=1 npx vitest run tests/questtext.test.ts tests/questchap2.test.ts tests/questwrong.test.ts tests/qa_q11a.test.ts tests/notices.test.ts tests/noticeboard.test.ts tests/longround.test.ts tests/questowed.test.ts tests/ruinuse.test.ts tests/questbook.test.ts tests/questrewards.test.ts tests/riddlenews.test.ts tests/questcues.test.ts tests/qa_q10_notices.test.ts tests/qa_q10_server.test.ts tests/qa_q10_realm.test.ts
```
**After W3 (the gate)**
```
HM_TEST_WORKERS=1 npx vitest run tests/quest*.test.ts tests/notice*.test.ts tests/longround.test.ts tests/roundseen.test.ts tests/ruin*.test.ts tests/s33-ruins.test.ts tests/s32-rift.test.ts tests/s32-worldboss.test.ts tests/landmarks4.test.ts tests/riddlenews.test.ts tests/qa_q1*.test.ts tests/qa_q7_newcomer.test.ts tests/qa_0434.test.ts tests/qa_11.test.ts tests/dungeon5.test.ts tests/outpost2_trade.test.ts
npm run build        (and the server's own build and typecheck, docs/SERVER.md)
git grep -nE "it\.(todo|skip)" -- tests/longround.test.ts tests/questowed.test.ts tests/ruinuse.test.ts tests/roundseen.test.ts tests/noticeboard.test.ts tests/questch3b.test.ts   (no match)
DIAG=1 npx vitest run tests/diag.test.ts   (the round pays no gold: prices and flows as before)
```
**Shots** (shot-checker; not at the same time as the tests)
```
npm run shot -- --views town,mobile,classic --phone 360 --out <scratch>/q11b-tab --eval "(async () => { const g = __game; const { xpForLevel } = await import('/src/data/skills.ts'), { GOAL_ORDER } = await import('/src/game/goals.ts'), { longRound } = await import('/src/game/longround.ts'), { weekIndex } = await import('/src/game/notices.ts'), { seenOnRoad } = await import('/src/game/roundseen.ts'); g.p.goalsDone = GOAL_ORDER.map((x) => x.id); g.p.xp.combat = xpForLevel(60); g.p.quests = { v: 1, a: {}, d: ['q_bread_bristles', 'q_sleepers_count', 'q_palisade'], j: [], titles: [], seen: [], rc: {}, pity: 2, w: 1 }; seenOnRoad(g, longRound(g, weekIndex(g.now)).road.id, g.s.agents[0].name); const b = __ui.book; b.toggle(true); b.tab = 'notices'; b.unfolded.add('rq_round'); b.render(); b.el.querySelector('[data-qcard=rq_round]').scrollIntoView({ block: 'start' }); })()"
```
Read `custom.png` (3D), `custom-2d.png` (classic) and `custom-mobile.png` (360 px): the round's card with "New one in ...", the road line, "Last on this road: ..." ("Last seen: ..." on the phone), the reward with its 15%, then Fenn's Tally and Bramblecoat, each with
its lore under it, nothing cut or overlapping, the buttons 44 px high on the phone. The same again with `scrollIntoView` replaced by `b.el.scrollTop = 0` (`--out <scratch>/q11b-top`: the five tabs in their old order, the dim line, Bounties), and with `b.tab = 'journal'` and no `scrollIntoView`
(`--out <scratch>/q11b-journal`: "Owed to you" under the stirs line). No page errors.

**Already checked** with all of the src and test text above in place: typecheck; both simhash values equal; both pins; 16 quest, ruin, delve and camp test files (230 tests), and before that a wider run of 31 files whose only 9 failures are the four files W2.1 mends (three of
those only needed their `ruin` case or the new ids; `qa_q11a` named "chapters 1 and 2" by leaving two ids out); every state line of the tab, the four locked lines, the damaged book, the 23 goods sold, the 11 uniques, the lengths of all 16 cards (clue 229, journal 187, gloss 100 at most); the draw over 20,800 weeks.
**Not run**: both builds, the server typecheck, any shot (the look of the tab is unseen), diag, the full suite, the bodies of the `it.todo` tests.

## 7. Risks
- **Slice A's pin after a rebase**: it holds chest items and card HTML; a change of loot rolls or card markup on main moves it. Pin again on that main **without** this branch's commits, never on this branch.
- **`questpin12` was edited once**, before slice B's first line: it now plays only the notices of its day (the riddle and the rite). Its fixture did not change.
- **The round on the server**: not posted until the chunked realm has outposts (§0, 14). Check the round's caravan and factor there when they land. The mailbox is still one per realm on the server (S3.4): until then `owedUniques` reads that one.
- **The riddle speaks at every ruin** while it runs: by day with a shard, or without one, each click says so first. Wanted (a guess is never met with silence); it stops with the riddle.
- **A long card**: with all 11 owed, the round's card is long on a phone. It folds. If players find it heavy, show three and "and n more in the Journal".
- **Pity shared**: a miss on the round's chest raises the odds of the next chase chest, and the reverse. Wanted; watch how fast the 11 are filled.
- **A colossus or a Rift may not come twice in a week** in a quiet realm: the round of the week can be finished later and still pays.

## 8. Roadmap lines for the scribe
- [x] Quests Q11b (chapter 3, slice B): "The Long Round" (a weekly notice for the late game), "The Looping Hand" (riddle at the old ruins), uniques owed (Journal and the round's chest), the Notices tab holds all that rotates.
- [ ] Quests Q11c (slice C): `q_door_below`, `q_laid_table`; its chest pays owed uniques, so the Journal's line changes (docs/design/quests3b-build.md §0, 3); the `factor` icon is ready.
- [ ] The Long Round: a fifth road and a fifth hand (rows with `since`, a week still to come).
- [ ] Questbook: the claim toast of the week's riddle reads the new week's reward when an old one is claimed late (the chat line is right).
- [ ] Server: post the Long Round once the chunked realm has Scorchwell and its caravans.
- [ ] Questbook: should Available leave the notices to their own tab (quests3.md H9)? Ask after players have used the new tab.

## 9. Review (after wave 3): what changed from the text above
- **The draw's hash** (`src/game/longround.ts`, `hash`): plain FNV-1a scored weeks and rows that differ by a letter alike, so a road told of its hand (pairs 936 to 1,531 of 1,300) and one week told of the next. A last stir evens it (1,256 to 1,336). Done before
  the first release: **after it the hash must never change**, or the running week would.
- **The claim line was starved** (`src/game/chatdirector.ts` `questSaid`, `src/game/sim.ts` `farCheer`): a chest's rare piece or a level is remarked on first and silenced the whole area for the quest's own line (0 of 40 for the round, The Looping Hand and Letters for the Kiln; 2 to 4 of 40 lost for slice A's two). Now
  that remark still comes first and its speakers are done, but somebody else nearby may still speak of the quest. With one adventurer near, the remark alone is heard. `questSaid` reads one more runtime map; no budget and no dice of the sim move.
- **A closed book** is never drawn (`toggle` and `render` refuse it), so `noticeCards` needs no check of its own. The Welcome page has no Active line: the order is Available, Notices, Pin.
- Titles corrected: a realm has 4 ruins (two seeds make the 8); a ruin's finder is kept in `ruins.by`, there is no `rs.today`; a Need is filled by `playerFill`; an `rc.rq_round` from a week far off bars nothing and the next claim writes over it (wanted).
