# Build plan Q11c: quests chapter 3, slice C (2026-12-21, gameplay-programmer)

Spec: docs/design/quests3.md (§2 Q3 and Q5, §3, §4 H1 and H14, §5 slice C). Words: docs/design/quests3c-text.md. Where this plan differs from either, **this plan wins**.
The rows of W1.1 were put in once, linted and taken out (§7). **The src diffs were written from the source and not compiled or run**: a type error in one is a handback, not a licence to change what it does.

## 0. Rulings
| # | Subject | Decision |
|---|---|---|
| 1 | Hints on an errand | Writer's way. The clock runs for riddles and rites as today, and for an errand **that has `nudges`**. An errand without them saves no `p`: shipped runs keep their bytes. The card's line ends "with this errand taken." |
| 2 | What that costs | Q5's second hint names the Cinder Cores at 60 minutes of play, maybe before step 5 asks. Accepted: it is an errand, help comes before mystery, and the clock is the one players know |
| 3 | Icon `croft` | Added: 🏡, "Your croft" (kernel; its name in W2.2) |
| 4 | Q5's card and what is owed | `QuestCard.owed`, for **any** card whose chest has `owed`, set by `withBook` (was `withRound`), so `questCard` and the HUD still never look. `round.owed` goes. A **done** card says "a reward chest" with no odds: that chest is open (the round's done card too) |
| 5 | Barter over the gate stall | Counts, in any goods. A swap of seed for produce does not: nothing is sold |
| 6 | Chat for a step done, or a miss | None: H8 hears accept and claim only |
| 7 | "The coals have shown you all" | Not said when the click counts for a quest. The act is sent **after** the place's own use (`game.ts`, case `place`), so slice B's "asked, then answered" cannot see it: the forge asks first, with `actCounts` (kernel). By day, or short of cores, both lines show, as at the ruins |
| 8 | Tests that follow | The writer's four files, and `qa_q11a` (its list of offers) and `qa_q11b` (`round.owed`), found by running. `questwrong` stays green |
| 9 | QA: a unique listed for sale | It is still the player's: **held, not owed**, until sold (W1.4). Else a chest could pay a second copy while the first is on the shelf |
| 10 | Same function, the mailbox | Read through `mailboxOf(g)` (S3.4a), so each player on a server has their own. Solo: the same object |
| 11 | QA: no price hint for a sigil on the round's card | Not ours: a game-designer's call (§9) |
| 12 | Q3 and whose croft | Row change: `needs: { goals: ['skep'], croft: true }` and `sites: ['hearth', 'homestead']`. See §3 |
| 13 | The spec's "role Need fix" | Done since by S3.4b: `dropOrphanNeeds`, `roleNeed` and `withdrawRoleNeed` go by the player's ref. Nothing to do; a test holds it (W2.1) |
| 14 | Saves | **No `SAVE_VERSION` bump.** No new field. New values only: two quest ids in `quests.a` / `d`, and `p` on their runs, all optional and of shapes that exist |

## 1. The hooks
| Hook | Writes | Reads | Where |
|---|---|---|---|
| H1 harvest | `harvest` with the crop, `honeycomb` or `croft_egg` and what reached the bags; from the acting player | the running step | `harvestBed`, `takeHoney`, `collectEggs` in `src/game/homestead.ts` (W1.2) |
| H1 sale | `sell`, the good, n, `stall`; from **the croft's owner** | same | `stallSale` (live, a guest's stop, and while away: one place) |
| H1 away line | one chat line | `countingStep(g, 'sell', good, 'stall')` | `awayReport` |
| H14 the guest | the holder's bag and deeds; two lines | `RoleDef.eats` | `assignRole`, `roleServed` in `src/game/quests.ts` (W2.1) |
| Hints | `run.p`; the `nudge` event | `def.nudges` | `tickQuests` (W2.1), `questCard` (W2.2) |
| Coals | nothing | `actCounts(g, 'use', 'ar_forge')` | `src/game/places.ts` (W1.3) |
| Owed | nothing | the market's listings by the player's ref | `owedUniques` (W1.4) |

- **Wanted side effect**: a garden pepper counts for Letters for the Kiln (its step says "a Tilled Field"; the garden is a second way).
- **Server path**: the croft's `home*` ops and the `quest*` ops of `src/game/ops.ts` exist and run inside `withActor`. **No edit to ops.ts.**
- **Offline**: sales in `Sim.catchUp` send their act as a caravan's coarse trip already does (`caravans.ts`). The act draws no random number. With no quest running it does nothing: both simhash values stand.
- **Cost**: an act per sale or per click. `actCounts` and `countingStep` run on a click and once at the return. `owedUniques` runs when a chest opens and when the open book is drawn; the listings are one more pass there.

## 2. Hints
One rule in the runner, `def.kind !== 'chain' || def.nudges`, and one on the card, `v.kind !== 'rite'` (rites never showed the line). The toast and the cue on `nudge` exist and name no kind.

## 3. The croft: what is solo-only, and what S3.5b changes
Until S3.5b `g.s.homestead` is the realm's one croft. Everything of slice C that asks "whose?" goes through **one function**, `croftOwner(g)` (homestead.ts, kernel): today the actor with the solo ref.
| Piece | Today | With S3.5b |
|---|---|---|
| `q_laid_table` on offer | Only to `croftOwner(g)`: solo, and the S2 host's one player. A joiner (`p:<n>`) never sees it. A realm with no croft has no `homestead` station: offered to nobody | `croftOwner` gives the acting player who has a croft: offered to each |
| `stallSale`'s act | Sent as the owner, whoever acts in the realm phase | The same line. Its `g.credit(refOf(g), ...)` just above is S3.5b's to move to the owner |
| The away line | The owner's running step | The same line, per owner, at their join |
| `harvest` acts | From whoever clicks | Nothing to change |
**S3.5b edits the body of `croftOwner`** (inside its loop over owners, that owner) and no caller. It must keep green: "whose croft it is" and "the sale is its owner's deed" (tests/croftacts.test.ts), "a croft of one's own" (tests/questeats.test.ts), whose second player then gets a croft of their own first.
Q5 needs no gate: `scorch_factor` in its `sites` keeps it off a realm without Scorchwell.

## 4. The guest eats here
`playerFill` puts the goods in the holder's bag, then sends `give`; `roleServed` with `eats` takes exactly those goods out again, writes one deed (`Shared 3 Honeycakes with {p}.`), whispers the thanks (2 s) and says the plate is empty (7 s, only if they are in the game). No entry in `USED`, no walk.
The cook's branch is the shipped stand-in's (`handOverTo`): goods to `matOut.quest`, no deed.

## 5. The card
Order on an open card, unchanged: ..., reward line, then the owed block, then the buttons. Classes that exist only; **`style.css` is not edited**. The phone rule is today's: a folded card has no reward line and no owed block.

## 6. Waves
Files **nobody** may touch: `tests/questpin12*`, `tests/questpin3a*`, `tests/questpin3b*`, everything in `tests/fixtures/`, `tests/tzpin.ts`, `tests/questkit.ts`, `tests/s33b-kit.ts`, `src/game/ops.ts`, `game.ts`, `sim.ts`, `save.ts`, `state.ts`, `needs.ts`, `longround.ts`, `campbarter.ts`,
`src/data/questround.ts`, `src/ui/style.css`, `src/audio/*`, package.json, docs/. If a step seems to need one: stop and report.

**How to read a diff**: a line with `-` goes, a line with `+` comes, the others show where. Type exactly that, nothing else. Line numbers are the kernel commit's; if they have moved (a restack), find the place by its lines. If the lines are not there, stop and report.
Every builder: `npx tsc --noEmit`, and only the test files the ticket names, `HM_TEST_WORKERS=1`, one vitest at a time. No commit. No file of another ticket.
**Tests**: each `it.todo` title is the whole rule. Turn it into an `it(...)` of the same title (shorten it if long, keep every case it lists). Where a comment says "removes this skip", delete the comment and write `it(` for `it.skip(`. Delete the file's last line `void [...]` once its names are used. No number typed that has a constant.
**If a rule does not hold, do not bend the test or the game: stop and report the case and both values.** Done: no `it.todo`, no `it.skip`, no `void [` in the ticket's test files.

| Wave | Ticket | Agent | Files |
|---|---|---|---|
| 1 | W1.1 Rows and lines | `data-clerk` | `src/data/quests.ts`, `src/data/homestead.ts`, `src/data/questchat.ts` |
| 1 | W1.2 The croft's deeds | `builder` | `src/game/homestead.ts`, `tests/croftacts.test.ts` |
| 1 | W1.3 Places already read today | `builder` | `src/game/places.ts`, `src/game/ruins.ts`, `src/render/renderer.ts`, `tests/ruinuse.test.ts` |
| 1 | W1.4 Listed is not owed | `builder` | `src/game/questrewards.ts`, `tests/questowed.test.ts` |
| 2 | W2.1 The guest eats; hints on errands | `builder` | `src/game/quests.ts`, `tests/questeats.test.ts` |
| 2 | W2.2 The card and the Journal | `builder` | `src/ui/questbook.ts`, `tests/owedcard.test.ts`, `tests/noticeboard.test.ts`, `tests/qa_q11b.test.ts` |
| 2 | W2.3 Old tests that follow | `data-clerk` | `tests/questtext.test.ts`, `tests/questchap2.test.ts`, `tests/qa_q11a.test.ts` |
| 3 | W3.1 Slice C played | `builder` | `tests/questch3c.test.ts` |

Between W1 and W2, `questtext` and `qa_q11a` are red (one test each): expected.

### W1.1 Rows and lines (`data-clerk`)
Source: docs/design/quests3c-text.md. Copy each block character for character, except where said.
1. `src/data/quests.ts`: the block of **§1a**, then the block of **§1b**, at the end of `QUESTS`: after the last row's `  },` (`q_looping_hand`) and before `];`. **Two changes, both in §1b**:
   `needs: { goals: ['skep'] },` becomes `needs: { goals: ['skep'], croft: true },` and `sites: ['hearth'],` becomes `sites: ['hearth', 'homestead'],`.
   In the comment above `QUESTS`, ` * Chapter 3 (Q11): q_smoke_first (chain), q_twice_lost (riddle), q_looping_hand (riddle).` becomes two lines: ` * Chapter 3 (Q11): q_smoke_first (chain), q_twice_lost (riddle), q_looping_hand (riddle), q_door_below (chain),` and ` * q_laid_table (chain).`
2. `src/data/homestead.ts`: the two rows of **§2** at the end of `KEEPSAKES`, after `ks_cordial_vial`.
3. `src/data/questchat.ts`, in `QUEST_BY_ID`: the block of **§4** just before the line `  // ---- Notices (the week's riddle and the season rites, by their notice ids) ----`.
**Not to type**: `ROLE_LINES` (§5) and `POST_AWAY_QUEST` (§5) are in the kernel.
Check: `npx tsc --noEmit` is clean; `git diff --stat` shows these three files, 139 + 2 + 32 lines added or one or two more; no test to run.

### W1.2 The croft's deeds
`src/game/homestead.ts`
```diff
@@ -46,6 +46,7 @@
   HOMEFIRE,
   HOME_DOING,
   HOME_LINES,
+  POST_AWAY_QUEST,
   POST_BIG,
   POST_GAP,
   POST_LINES,
@@ -91,6 +92,7 @@
 import { free } from './hunters';
 import { addMat, canAddMat, countMat, removeMat } from './inventory';
 import { avgPrice, bestBid, placeOrder } from './market';
+import { QUEST_COLOR, countingStep } from './quests';
 import { realmDay, untilNextDay } from './ruins';
 import type { AgentState, GameState, PlotState, Stats } from './state';
 import type { CroftSite } from './world';
@@ -1119,6 +1121,7 @@
   if (cr) g.float(cr.bx + b.x + 0.5, cr.by + b.y - 0.2, `+${q} ${c.name}${seed ? ' +1 seed' : ''}`, MAT[c.id].color);
   g.addXp('cultivation', hv.xp);
   playerFieldLore(g, cropLore(c.id), 1, cr ? cr.bx + b.x : g.p.x, cr ? cr.by + b.y : g.p.y);
+  g.act('harvest', c.id, q);
   g.emit('sfx', 'gather', 'herbalism');
   g.emit('inv');
   g.emit('homestead');
@@ -1229,6 +1232,9 @@
     aw.n += n;
     aw.gold += gold;
   }
+  // the sale is its owner's deed (Q11c H1), whoever acts while the realm ticks
+  const owner = croftOwner(g);
+  if (owner) g.withActor(owner, () => g.act('sell', id, n, 'stall'));
   g.emit('homestead');
   return n;
 }
@@ -1292,7 +1298,12 @@
   const aw = rt.away;
   if (!aw) return;
   rt.away = undefined;
-  if (aw.n > 0 && MAT[aw.id]) g.system(fill(POST_LINES.away[0], { crop: MAT[aw.id].name, n: aw.n, gold: aw.gold }), '#ffd700');
+  if (!(aw.n > 0) || !MAT[aw.id]) return;
+  g.system(fill(POST_LINES.away[0], { crop: MAT[aw.id].name, n: aw.n, gold: aw.gold }), '#ffd700');
+  // they counted for a quest's step that is not done yet (a step they finished has said so itself)
+  const owner = croftOwner(g);
+  const q = owner && g.withActor(owner, () => countingStep(g, 'sell', aw.id, 'stall'));
+  if (q) g.system(fill(POST_AWAY_QUEST, { quest: q.title, have: q.have, need: q.need }), QUEST_COLOR);
 }
 
 // ------------------------------------------------------------------ Homestead 3: a guest who stays the night
@@ -1436,6 +1447,7 @@
   g.addXp('cultivation', n * HIVE_XP);
   const c = croftOf(g);
   if (c) g.float(c.bx + HIVE_SPOT.x + 0.5, c.by + HIVE_SPOT.y - 0.4, `+${n} honeycomb${wax ? ` +${wax} wax` : ''}`, MAT.honeycomb.color);
+  g.act('harvest', 'honeycomb', n);
   g.emit('sfx', 'gather', 'herbalism');
   g.emit('inv');
   g.emit('homestead');
@@ -1558,6 +1570,7 @@
   if (n > 0) g.addXp('cultivation', n * COOP_XP);
   const c = croftOf(g);
   if (c) g.float(c.bx + COOP_SPOT.x + 0.5, c.by + COOP_SPOT.y - 0.4, `${n ? `+${n} egg${n === 1 ? '' : 's'}` : ''}${n && nf ? ' ' : ''}${nf ? `+${nf} feather${nf === 1 ? '' : 's'}` : ''}`, MAT.croft_egg.color);
+  if (n > 0) g.act('harvest', 'croft_egg', n);
   g.emit('sfx', 'gather', 'herbalism');
   g.emit('inv');
   g.emit('homestead');
```
Tests: `tests/croftacts.test.ts` (9 rules, 2 skips). `homeRuntime` is exported by homestead.ts. A grower who swaps: copy the staging of tests/stallseed.test.ts. Full bags: `fillBags` in tests/qa_q11b.test.ts.
Check: `HM_TEST_WORKERS=1 npx vitest run tests/croftacts.test.ts tests/questpin3b.test.ts tests/homestead2.test.ts tests/homestead3.test.ts tests/homestead4.test.ts tests/stallseed.test.ts tests/croftguests.test.ts`

### W1.3 Places already read today
`src/game/places.ts`
```diff
@@ -118,6 +118,7 @@
 import { UNIQUE } from '../data/uniques';
 import { makeUnique } from './sets';
 import { charOf, everyBelow, mine, refOf, someMine, type Actor, type PlayerWorld } from './actor';
+import { actCounts } from './quests';
 import type { Payee } from './shares';
 
 /**
@@ -603,7 +604,8 @@
     case 'forge': {
       const day = realmDay(g.now);
       if (save.d[site.id] === day) {
-        g.toast(`The coals have shown you all they will today. They brighten again in ${hoursLeft(g)}h.`, '#cccccc');
+        // (a click that feeds the fire for a quest, sent just after this, is not told it came for nothing)
+        if (!actCounts(g, 'use', site.id)) g.toast(`The coals have shown you all they will today. They brighten again in ${hoursLeft(g)}h.`, '#cccccc');
         return 'done';
       }
       save.d[site.id] = day;
```
`src/game/ruins.ts`
```diff
@@ -168,7 +168,7 @@
     const h = Math.ceil(untilNextDay(g.now) / 3600);
     const by = save.by?.[k];
     // (a click that answered a riddle is not told it came for nothing)
-    if (!answered) g.toast(by ? `Already picked over today by ${by}. Come back in ${h}h.` : `You have already searched these ruins today. Come back in ${h}h.`, '#cccccc');
+    if (!answered) g.toast(by ? `Already picked over today by ${by}. New finds in ${h}h.` : `You have already searched these ruins today. New finds in ${h}h.`, '#cccccc');
     return 'done';
   }
   const res = rollRuin(g.s.seed, ruinSeedOf(site, i), day, site.z, save.dry);
```
`src/render/renderer.ts`
```diff
@@ -2217,7 +2217,7 @@
       const site = this.hot as LandmarkSite;
       const i = g.world.ruins.indexOf(site);
       const by = ruinSearched(g, i) ? g.s.ruins?.by?.[ruinKey(site, i)] : undefined;
-      const line = ruinSearched(g, i) ? `${by ? `Picked over by ${by}` : 'Searched today'} · back in ${Math.ceil(untilNextDay(g.now) / 3600)}h` : 'Click to search (once a day)';
+      const line = ruinSearched(g, i) ? `${by ? `Picked over by ${by}` : 'Searched today'} · new finds in ${Math.ceil(untilNextDay(g.now) / 3600)}h` : 'Click to search (once a day)';
       this.badge('Old-realm ruins', site.x + 0.5, site.y - 1.6, '#e8d8a8');
       this.badge(line, site.x + 0.5, site.y - 1.15, ruinSearched(g, i) ? '#a8a090' : '#cfc6b0');
     }
```
`tests/ruinuse.test.ts`
```diff
@@ -235,7 +235,7 @@
         heard.length = 0;
         act.mockClear();
         expect(searchRuin(g, i)).toBe('done');
-        expect(heard).toEqual([`You have already searched these ruins today. Come back in ${Math.ceil(untilNextDay(g.now) / 3600)}h.`]);
+        expect(heard).toEqual([`You have already searched these ruins today. New finds in ${Math.ceil(untilNextDay(g.now) / 3600)}h.`]);
         expect(act.mock.calls).toEqual([['use', 'ruin']]);
       }
     }
```
The other places' "back in Nh" (`src/render/places.ts`) stay.
Check: `HM_TEST_WORKERS=1 npx vitest run tests/ruinuse.test.ts tests/ruins.test.ts tests/s33-ruins.test.ts tests/landmarks4.test.ts tests/questpin3b.test.ts` and `git grep -n "Come back in" -- src` (no match)

### W1.4 Listed is not owed
`src/game/questrewards.ts`
```diff
@@ -21,6 +21,7 @@
 import { itemName, itemValue, makeItem, rollRarity, tierForIlvl } from './loot';
 import { isSpecial, itemColor, itemRarityName, makeUnique } from './sets';
 import { virtueValue } from './talismanry';
+import { mailboxOf } from './mail';
 import { teleLoot } from './telemetry';
 import type { Game } from './game';
 import type { QuestSave } from './quests';
@@ -58,7 +59,7 @@
 
 /**
  * Q11b: the uniques owed to the player: those of the quests they have claimed that they do not have now, worn, in the
- * bags, in the vault or in the mailbox. In the order of the claims. Worked out on read, never saved: call it when a
+ * bags, in the vault, in the mailbox or listed for sale at the Trading Post. In the order of the claims. Worked out on read, never saved: call it when a
  * chest opens or the book is drawn, not from a tick.
  */
 export function owedUniques(g: Game): UniqueDef[] {
@@ -66,7 +67,9 @@
   if (!due.size) return [];
   for (const it of Object.values(g.p.equip)) if (it?.uniqueId) due.delete(it.uniqueId);
   for (const bag of [g.p.inv, g.p.stash]) for (const e of bag) if (e?.kind === 'item' && e.item.uniqueId) due.delete(e.item.uniqueId);
-  for (const it of g.s.market.mailbox.items) if (it.uniqueId) due.delete(it.uniqueId);
+  for (const it of mailboxOf(g).items) if (it.uniqueId) due.delete(it.uniqueId);
+  const me = refOf(g);
+  for (const l of g.s.market.listings) if (l.seller === me && l.item.uniqueId) due.delete(l.item.uniqueId);
   return [...due].map((id) => UNIQUE[id]);
 }
 
```
`tests/questowed.test.ts`
```diff
@@ -6,6 +6,9 @@
 import { UNIQUE } from '../src/data/uniques';
 import { Game } from '../src/game/game';
 import { newGame } from '../src/game/save';
+import { SOLO_REF } from '../src/game/actor';
+import { mailboxOf } from '../src/game/mail';
+import { listItem } from '../src/game/market';
 import { isSpecial, makeUnique } from '../src/game/sets';
 import { WEEK_ID } from '../src/game/notices';
 import { accept, questStatus, type QuestSave } from '../src/game/quests';
@@ -110,6 +113,33 @@
     expect(JSON.stringify(g.s)).toBe(before);
     expect(owed(reload(g))).toEqual(mine);
   });
+
+  it('one listed for sale is still theirs; sold, it is owed again; another\'s listing holds nothing for the player', () => {
+    const g = claimed('q_palisade');
+    const sell = (who: string) => listItem(g.s.market, g.now, who, who, item('u_bramblecoat'), 100);
+    const other = sell(g.s.agents[0].id);
+    expect(owed(g)).toEqual(['u_bramblecoat']);
+    const own = sell(SOLO_REF);
+    expect(owed(g)).toEqual([]);
+    expect(owed(reload(g))).toEqual([]);
+    g.s.market.listings = g.s.market.listings.filter((l) => l !== own);
+    expect(g.s.market.listings).toContain(other);
+    expect(owed(g)).toEqual(['u_bramblecoat']);
+  });
+
+  it('two players: a piece in one\'s own mailbox, or listed by them, is held by that player alone', () => {
+    const g = claimed('q_palisade');
+    const ch = newGame('Bryn', SEED).player;
+    const b = g.addActor('bryn', 'p:Bryn', ch);
+    ch.quests = { v: 1, a: {}, d: ['q_palisade'], j: [], titles: [], seen: [], rc: {}, pity: 0, w: 1 };
+    const both = () => [owed(g), g.withActor(b, () => owed(g))];
+    expect(both()).toEqual([['u_bramblecoat'], ['u_bramblecoat']]);
+    g.withActor(b, () => mailboxOf(g).items.push(item('u_bramblecoat')));
+    expect(both()).toEqual([['u_bramblecoat'], []]);
+    g.withActor(b, () => (mailboxOf(g).items.length = 0));
+    listItem(g.s.market, g.now, b.ref, 'Bryn', item('u_bramblecoat'), 100);
+    expect(both()).toEqual([['u_bramblecoat'], []]);
+  });
 });
 
 describe('a chest that pays what is owed', () => {
```
Check: `HM_TEST_WORKERS=1 npx vitest run tests/questowed.test.ts tests/questrewards.test.ts tests/questpin3b.test.ts`

### W2.1 The guest eats; hints on errands
`src/game/quests.ts`
```diff
@@ -47,7 +47,7 @@
   t: number;
   /** The adventurer playing the current step's role (Q1b): an agent id, or STAND_IN while the stand-in holds it. */
   who?: string;
-  /** Seconds of play with it running (riddles: the nudges). */
+  /** Seconds of play with it running (riddles, rites and errands with nudges: when they show). */
   p?: number;
   /** Shelved (abandoned): back in Available, its progress kept. */
   x?: 1;
@@ -533,7 +533,7 @@
   if (changed) g.emit('quests');
 }
 
-/** Once a second (Game.update): state checks of the running steps, the riddles' play time, the journal. */
+/** Once a second (Game.update): state checks of the running steps, the play time that opens the nudges, the journal. */
 export function tickQuests(g: Game) {
   const q = g.p.quests;
   if (!q) return;
@@ -543,7 +543,8 @@
     const run = q.a[id];
     const def = defOf(g, id);
     if (run.x || !def || run.s >= def.steps.length) continue;
-    if (def.kind !== 'chain') {
+    // (an errand keeps a clock only when it has nudges to show, Q11c: the saved runs of the others stay as they were)
+    if (def.kind !== 'chain' || def.nudges) {
       const before = run.p ?? 0;
       run.p = before + 1;
       if ((before < NUDGE_AT[0] && run.p >= NUDGE_AT[0]) || (before < NUDGE_AT[1] && run.p >= NUDGE_AT[1])) g.emit('quest', 'nudge', id), (changed = true);
@@ -658,7 +659,7 @@
   if (b?.id && !g.sim.isQuiet) {
     const vars = { goods: qtyName(b.id, b.n), why: st.role!.why, at: HUB_NAMES[NEED_HUB], p: g.p.name };
     a.lastChat = g.now;
-    g.sim.queueLine(a.name, fillLine(pickLine(ROLE_LINES.post, `${qid}|${a.id}`), vars), 2);
+    g.sim.queueLine(a.name, fillLine(pickLine(st.role!.eats ? ROLE_LINES.eatPost : ROLE_LINES.post, `${qid}|${a.id}`), vars), 2);
   }
 }
 
@@ -753,12 +754,30 @@
 }
 const USED = new WeakMap<Actor, UsedWatch[]>();
 
-/** The role was served (the player filled the holder's Need): thanks, and the holder sets off to use what they got. */
+/** Seconds from a guest's thanks to the word that the plate is empty. */
+const EATEN_AFTER = 7;
+
+/**
+ * The role was served (the player filled the holder's Need): thanks, and the holder sets off to use what they got. One who
+ * eats it (RoleDef.eats, Q11c) does so where they stand: the goods are gone at once, one deed, a word when the plate is empty.
+ */
 function roleServed(g: Game, qid: string, st: StepDef, who: string, b: ActCond) {
   const a = g.sim.byId(who);
   if (!a || !b.id || !st.role) return;
   const vars = { goods: qtyName(b.id, b.n), why: st.role.why, p: g.p.name, o: OUTPOST_SHORT };
-  if (!g.sim.isQuiet) g.sim.queueLine(a.name, fillLine(pickLine(ROLE_LINES.thanks, `${qid}|${who}|t`), vars), 2, 'whisper');
+  const eats = st.role.eats;
+  if (!g.sim.isQuiet) g.sim.queueLine(a.name, fillLine(pickLine(eats ? ROLE_LINES.eatThanks : ROLE_LINES.thanks, `${qid}|${who}|t`), vars), 2, 'whisper');
+  if (eats) {
+    const left = (a.bag[b.id] ?? 0) - b.n;
+    if (left > 0) a.bag[b.id] = left;
+    else delete a.bag[b.id];
+    g.sim.recordDeed(a, `Shared ${vars.goods} with ${g.p.name}.`);
+    if (a.online && !g.sim.isQuiet) {
+      a.lastChat = g.now;
+      g.sim.queueLine(a.name, fillLine(pickLine(ROLE_LINES.eaten, `${qid}|${who}|e`), vars), EATEN_AFTER);
+    }
+    return;
+  }
   g.sim.recordDeed(a, `Was given ${qtyName(b.id, b.n)} by ${g.p.name} for ${st.role.why}.`);
   const list = USED.get(g.actor) ?? [];
   USED.set(g.actor, list);
```
Tests: `tests/questeats.test.ts` (13 rules, 1 skip). The cook is at `g.world.stations.find((s) => s.id === 'hearth')`, `handOverTo` is exported by quests.ts. The planks: `atRoleStep` in tests/questroles.test.ts shows the staging. Quiet: `(g.sim as unknown as { quiet: boolean }).quiet = true`.
Check: `HM_TEST_WORKERS=1 npx vitest run tests/questeats.test.ts tests/questroles.test.ts tests/quests.test.ts tests/s34b-needs.test.ts tests/questpin12.test.ts tests/questpin3a.test.ts tests/questpin3b.test.ts`

### W2.2 The card and the Journal
`src/ui/questbook.ts`
```diff
@@ -85,6 +85,7 @@
   ruins: 'Old-realm ruins',
   rift: 'Rifts',
   factor: "Factor's Counter",
+  croft: 'Your croft',
 };
 export const sysName = (s: SysIcon) => SYS_NAME[s] ?? s.charAt(0).toUpperCase() + s.slice(1);
 
@@ -136,7 +137,7 @@
   zones: string[];
   clue?: string;
   nudges: string[];
-  /** Riddles: when the next hint unlocks ("Next hint after 14 more minutes with this riddle running."). */
+  /** Riddles, and errands with hints: when the next one unlocks ("A hint after 14 more minutes with this riddle taken."). */
   nextHint?: string;
   gloss: string[];
   steps: StepCard[];
@@ -154,9 +155,9 @@
   journal: string;
   /** The current step's goods can go to its stand-in here: the button's words (Quests Q1b). */
   handOver?: string;
-  /** The Long Round: its road and hand, who was last seen on the road, what its chest may pay (`withRound`). */
-  round?: { names: string; now: boolean; last: string | null; owed: OwedLine[] };
-  /** Q11c: what its chest may pay, on a card not yet done whose chest pays what is owed (`withOwed`); [] when nothing is. */
+  /** The Long Round: its road and hand, who was last seen on the road (`withBook`). */
+  round?: { names: string; now: boolean; last: string | null };
+  /** Q11c: what its chest may pay, on a card not yet done whose chest pays what is owed (`withBook`); [] when nothing is. */
   owed?: OwedLine[];
   /** On the Notices tab: the time it has left, and the phone's shorter words. */
   notice?: { line: string; short: string };
@@ -206,22 +207,29 @@
   const w = waitLine(v);
   if (w && v.status === 'active') c.wait = w;
   if (v.handOver) c.handOver = v.handOver;
-  if (v.kind === 'riddle' && v.status === 'active' && def.nudges && v.nudges.length < def.nudges.length) {
+  if (v.kind !== 'rite' && v.status === 'active' && def.nudges && v.nudges.length < def.nudges.length) {
     const left = Math.max(1, Math.ceil((NUDGE_AT[v.nudges.length] - (run?.p ?? 0)) / 60));
-    c.nextHint = `${v.nudges.length ? 'Another hint' : 'A hint'} after ${left} more minute${left > 1 ? 's' : ''} with this riddle taken.`;
+    c.nextHint = `${v.nudges.length ? 'Another hint' : 'A hint'} after ${left} more minute${left > 1 ? 's' : ''} with this ${v.kind === 'riddle' ? 'riddle' : 'errand'} taken.`;
   }
   return c;
 }
 
-/** The Long Round's own lines on its card (any other card comes back as it is). Not in `questCard`: the HUD never needs them. */
-function withRound(g: Game, c: QuestCard, owed: OwedLine[]): QuestCard {
+/**
+ * What only the book shows on a card: what is owed, when its chest pays that (until the quest is done), and the Long
+ * Round's own lines. Any other card comes back as it is. Not in `questCard`: the HUD never needs them.
+ */
+function withBook(g: Game, c: QuestCard, owed: OwedLine[]): QuestCard {
+  const reward = defOf(g, c.id)!.reward;
+  if (c.status !== 'done' && chestSpec(reward.chest)?.owed) {
+    c.owed = owed;
+    c.reward = rewardBits(reward, g.p.quests?.pity ?? 0, owed.length);
+  }
   if (c.id !== ROUND_ID) return c;
   const run = g.p.quests?.a[c.id];
   const week = weekIndex(g.now);
   const r = longRound(g, run && !run.x ? weekIndex(run.t) : week);
   if (!r) return c;
-  c.round = { names: `${r.road.label}, then ${r.hand.label}`, now: r.week === week, last: lastOnRoad(g, r.road.id), owed };
-  c.reward = rewardBits(r.def.reward, g.p.quests?.pity ?? 0, owed.length);
+  c.round = { names: `${r.road.label}, then ${r.hand.label}`, now: r.week === week, last: lastOnRoad(g, r.road.id) };
   return c;
 }
 
@@ -310,7 +318,7 @@
 export function questbookModel(g: Game) {
   const L = questbookLists(g);
   const owed = owedUniques(g).map((u): OwedLine => ({ name: u.name, lore: u.lore }));
-  const card = (v: QuestView) => withRound(g, questCard(g, v), owed);
+  const card = (v: QuestView) => withBook(g, questCard(g, v), owed);
   const q = g.p.quests;
   const done = L.done.map(card);
   return {
@@ -446,7 +454,7 @@
   return rows.length ? `<ol class="q-steps">${rows.join('')}</ol>` : '';
 }
 
-/** The uniques owed to the player: each name, its lore line under it (the Journal, and the Long Round's card). */
+/** The uniques owed to the player: each name, its lore line under it (the Journal, and the card of a chest that pays them). */
 const owedHtml = (list: readonly OwedLine[]): string => list.map((u) => `<div class="q-page"><b>${esc(u.name)}</b><div class="q-journal">${esc(u.lore)}</div></div>`).join('');
 
 /** Under a card's head: a notice's time left (Notices tab), the Long Round's road and hand and who was last seen on it. */
@@ -504,7 +512,7 @@
     : '';
   const steps = c.status === 'available' ? aheadOnly(c) : c.status === 'done' ? '' : stepsHtml(c);
   const reward = c.reward.length ? `<div class="q-reward"><span class="dim">Reward:</span> ${c.reward.map(esc).join(' · ')}</div>` : '';
-  const owed = !c.round || c.status === 'done' ? '' : c.round.owed.length ? `<div class="q-gloss">The chest may hold one of these:</div>${owedHtml(c.round.owed)}` : '<div class="q-gloss">Nothing is owed to you now, so the chest holds a piece of gear rolled for your level.</div>';
+  const owed = !c.owed ? '' : c.owed.length ? `<div class="q-gloss">The chest may hold one of these:</div>${owedHtml(c.owed)}` : '<div class="q-gloss">Nothing is owed to you now, so the chest holds a piece of gear rolled for your level.</div>';
   const journal = c.status === 'done' ? `<div class="q-journal">${esc(c.journal)}</div>` : '';
   const set = c.status === 'active' ? `<button class="small q-aside" data-qa="abandon" data-q="${c.id}" title="Back to Available. Your progress is kept.">Set aside</button>` : '';
   const acts = btns.length || set ? `<div class="q-acts">${btns.join('')}<span class="spacer"></span>${set}</div>` : '';
@@ -553,8 +561,8 @@
     parts.push(
       `<div class="sect title">Owed to you</div>${
         J.owed.length
-          ? `<div class="q-sub dim fs-xs">Uniques from quests you have finished, and do not have now. The chest of the Long Round may hold one. The board posts that notice from Combat 46.</div>${owedHtml(J.owed)}`
-          : '<div class="q-sub dim fs-xs">Nothing is owed to you. If a quest\'s chest comes up without its unique, the unique is kept in mind here.</div>'
+          ? `<div class="q-sub dim fs-xs">Uniques from quests you have finished, and do not have now. Some reward chests may still hold one: their cards say so.</div>${owedHtml(J.owed)}`
+          : '<div class="q-sub dim fs-xs">Nothing is owed to you: you have every unique your finished quests can pay. If one leaves your hands, it is owed again.</div>'
       }`,
     );
   if (J.keepsakes.length)
```
`tests/noticeboard.test.ts`
```diff
@@ -248,12 +248,12 @@
     expect(questbookModel(g).journal.owed).toEqual(due.map((u) => ({ name: u.name, lore: u.lore })));
     const owing = journal(g);
     expect(owing).toContain('<div class="sect title">Owed to you</div>');
-    expect(owing).toContain(`Uniques from quests you have finished, and do not have now. The chest of the Long Round may hold one. The board posts that notice from Combat ${ROUND_COMBAT}.`);
+    expect(owing).toContain('Uniques from quests you have finished, and do not have now. Some reward chests may still hold one: their cards say so.');
     for (const u of due) expect(owing).toContain(row(u));
     due.forEach((u, i) => (g.p.inv[i] = { kind: 'item', item: makeUnique(new RNG(3), u, 50) }));
     const held = journal(g);
     expect(held).toContain('<div class="sect title">Owed to you</div>');
-    expect(held).toContain("Nothing is owed to you. If a quest's chest comes up without its unique, the unique is kept in mind here.");
+    expect(held).toContain('Nothing is owed to you: you have every unique your finished quests can pay. If one leaves your hands, it is owed again.');
     for (const u of due) expect(held).not.toContain(u.lore);
   });
   it('the round\'s card with nothing owed: "a reward chest" alone, and "Nothing is owed to you now, ..."; a done round has neither; the owed block is outside a folded card (bookHtml with folded true has no lore line, but has the road line)', () => {
```
`tests/qa_q11b.test.ts`
```diff
@@ -326,7 +326,7 @@
     let longest = 0;
     for (; w < 400 && paid.length < due0.length; w++) {
       toWeek(g, w);
-      const named = card(g).round!.owed.map((o) => o.name);
+      const named = card(g).owed!.map((o) => o.name);
       expect(named).toEqual(owedUniques(g).map((u) => u.name));
       const pct = Math.round(Math.min(PITY_CAP, OWED_ODDS + 0.05 * g.p.quests!.pity) * 100);
       expect(card(g).reward.join()).toContain(`a reward chest (${pct}% chance of a unique owed to you)`);
@@ -443,7 +443,7 @@
       g.p.xp.combat = xpForLevel(50);
       g.p.quests = { v: 1, a: {}, d: ['q_bread_bristles', 'q_palisade'], j: [], titles: [], seen: [], rc: {}, pity: 4, w: 1 };
     });
-    const names = (x: typeof a) => as(g, x, () => card(g).round!.owed.length);
+    const names = (x: typeof a) => as(g, x, () => card(g).owed!.length);
     expect([names(a), names(b)]).toEqual([11, 1]);
     for (const x of [a, b]) as(g, x, () => expect(accept(g, ROUND_ID)).toBe(true));
     as(g, a, () => (run(g).s = 3));
```
Tests: `tests/owedcard.test.ts` (8 rules, 1 skip). A rite that is not posted can be put in `g.p.quests!.a` by hand: `{ s: 0, c: 0, t: g.now }`. In HTML, text through `esc` has its apostrophes escaped.
Check: `HM_TEST_WORKERS=1 npx vitest run tests/owedcard.test.ts tests/noticeboard.test.ts tests/qa_q11b.test.ts tests/questbook.test.ts tests/questpin3a.test.ts tests/questpin3b.test.ts`

### W2.3 Old tests that follow (`data-clerk`)
`tests/questtext.test.ts`
```diff
@@ -102,7 +102,7 @@
     expect(QUESTS.map((q) => q.id)).toEqual([
       'q_bread_bristles', 'q_red_hour', 'q_drowned_asks', 'q_palisade',
       'q_threefold', 'q_ring_company', 'q_sleepers_count', 'q_masons_debt', 'q_kiln_letters', 'q_borrowed_beat',
-      'q_smoke_first', 'q_twice_lost', 'q_looping_hand',
+      'q_smoke_first', 'q_twice_lost', 'q_looping_hand', 'q_door_below', 'q_laid_table',
     ]);
     expect(new Set(QUESTS.map((q) => q.id)).size).toBe(QUESTS.length);
     for (const d of QUESTS) expect(d.id).toMatch(/^q_[a-z0-9_]+$/);
```
`tests/questchap2.test.ts`
```diff
@@ -142,7 +142,7 @@
     for (const id of ['q_threefold', 'q_ring_company', 'q_sleepers_count', 'q_masons_debt', 'q_kiln_letters', 'q_borrowed_beat']) expect(QUEST_BY_ID[id].claim.length, id).toBeGreaterThanOrEqual(2);
     for (const id of ['q_threefold', 'q_ring_company', 'q_sleepers_count']) expect(QUEST_BY_ID[id].nudge!.length, id).toBeGreaterThanOrEqual(2);
     // chapter 3 and the notices have both; every rite and the week's riddle is there
-    for (const id of ['q_smoke_first', 'q_twice_lost', 'q_looping_hand', WEEK_ID, ROUND_ID, ...RITES.map((r) => r.id)]) for (const k of ['accept', 'claim'] as const) expect(QUEST_BY_ID[id]?.[k]?.length, `${id}.${k}`).toBeGreaterThanOrEqual(4);
+    for (const id of ['q_smoke_first', 'q_twice_lost', 'q_looping_hand', 'q_door_below', 'q_laid_table', WEEK_ID, ROUND_ID, ...RITES.map((r) => r.id)]) for (const k of ['accept', 'claim'] as const) expect(QUEST_BY_ID[id]?.[k]?.length, `${id}.${k}`).toBeGreaterThanOrEqual(4);
     expect(Object.keys(QUEST_TALK).sort()).toEqual(['accept', 'claim', 'ready', 'step']);
   });
   it('never hand over a riddle\'s answer (no item or place of its facts, no numbers)', () => {
```
`tests/qa_q11a.test.ts`
```diff
@@ -98,12 +98,12 @@
     }
   });
 
-  it('a save with every quest of chapters 1 and 2 claimed is offered exactly the two and slice B\'s riddle (and its notices), once each', () => {
+  it('a save with every quest of chapters 1 and 2 claimed is offered exactly the two, slice B\'s riddle and slice C\'s two errands (and its notices), once each', () => {
     const g = hero(60);
     g.p.quests = { v: 1, a: {}, d: [...CH12], j: [], titles: [], seen: [], rc: {}, pity: 2, w: 1 };
     const b = reload(g);
     const notices = postedNotices(b).map((d) => d.id);
-    expect(offer(b).map((d) => d.id).filter((id) => !notices.includes(id))).toEqual([Q1, Q2, 'q_looping_hand']);
+    expect(offer(b).map((d) => d.id).filter((id) => !notices.includes(id))).toEqual([Q1, Q2, 'q_looping_hand', 'q_door_below', 'q_laid_table']);
     expect(b.p.quests!.pity).toBe(2);
   });
 
```
Check: `HM_TEST_WORKERS=1 npx vitest run tests/questtext.test.ts tests/questchap2.test.ts tests/qa_q11a.test.ts tests/questwrong.test.ts`

### W3.1 Slice C played
`tests/questch3c.test.ts` only (14 rules, 1 skip). Copy a helper, do not import a test file: `clickRuin` (tests/questch3b.test.ts), `atCounter` (tests/outpost2_trade.test.ts, with `hero(45)`), `make` (tests/qa_q11b.test.ts), `farmer` and `stocked` (tests/croftacts.test.ts), `atTable` (tests/questeats.test.ts).
Check: `HM_TEST_WORKERS=1 npx vitest run tests/questch3c.test.ts`

## 7. Checks (test-runner; one process at a time)
Bash, in C:\dev\wt-q11c. Never the full suite, never `--changed`, never port 8787. After the restack, take that main's two simhash values first and use them below.

**After every wave**
```
npm run typecheck
npx vite-node scripts/simhash.ts --expect 01db52c185ff4f9231f4851a8f3d45ffde274237
npx vite-node scripts/simhash.ts --core --expect 98775d57314816ffea689d683b4eb420e626b75a
HM_TEST_WORKERS=1 npx vitest run tests/questpin12.test.ts tests/questpin3a.test.ts tests/questpin3b.test.ts
git diff --stat   (only the wave's files; the files of §6 "nobody" untouched)
```
**After W3 (the gate)**
```
HM_TEST_WORKERS=1 npx vitest run tests/quest*.test.ts tests/notice*.test.ts tests/croft*.test.ts tests/homestead*.test.ts tests/stallseed.test.ts tests/owedcard.test.ts tests/longround.test.ts tests/roundseen.test.ts tests/ruin*.test.ts tests/landmarks4.test.ts tests/qa_q1*.test.ts tests/qa_q7_newcomer.test.ts tests/outpost2_trade.test.ts
HM_TEST_WORKERS=1 npx vitest run tests/needs.test.ts tests/s33-ruins.test.ts tests/s33b-keeper.test.ts tests/s34-keeper.test.ts tests/s34b-needs.test.ts tests/s34b-keeper.test.ts tests/s34c-keeper.test.ts tests/s24-homestead-ops.test.ts tests/s24-homestead-yard.test.ts tests/qa_s34c.test.ts
npm run build        (and the server's own build, docs/SERVER.md)
git grep -nE "it\.(todo|skip)|^void \[" -- tests/croftacts.test.ts tests/questeats.test.ts tests/owedcard.test.ts tests/questch3c.test.ts   (no match)
DIAG=1 npx vitest run tests/diag.test.ts   (720g and 420g once each; prices and flows as before)
```
**Shots** (shot-checker; not at the same time as the tests)
```
npm run shot -- --views town,mobile,classic --phone 360 --out <scratch>/q11c-door --eval "(async () => { const g = __game; const { xpForLevel } = await import('/src/data/skills.ts'), { GOAL_ORDER } = await import('/src/game/goals.ts'); g.p.goalsDone = GOAL_ORDER.map((x) => x.id); g.p.xp.combat = xpForLevel(45); g.p.quests = { v: 1, a: {}, d: ['q_bread_bristles', 'q_sleepers_count', 'q_palisade'], j: [], titles: [], seen: [], rc: {}, pity: 2, w: 1 }; const b = __ui.book; b.toggle(true); b.tab = 'available'; b.unfolded.add('q_door_below'); b.render(); b.el.querySelector('[data-qcard=q_door_below]').scrollIntoView({ block: 'start' }); })()"
```
Read `custom.png` (3D), `custom-2d.png` (classic) and `custom-mobile.png` (360 px): five step icons, four gloss lines, the reward with "15% chance of a unique owed to you", then two names with their lore, the button whole. The same with `q_laid_table` for `q_door_below` (twice in the text;
`--out <scratch>/q11c-table`: six icons, the 🏡 twice, no owed block), and with `b.tab = 'journal'` and no `scrollIntoView` (`--out <scratch>/q11c-journal`: the new line under "Owed to you"). No page errors.

**Already checked**: the kernel (typecheck, both simhash values equal, all three pins, `questtext`, `questroles`); the pin also in a UTC+9 zone; the rows of W1.1 with §0.12 in place, over 37 quest, notice, homestead and QA test files: only the two tests of W2.3 fail, and the text lint passes on both new cards. Every diff applies to the kernel commit.
**Not run**: the src diffs (not compiled), the bodies of the rules, both builds, any shot, diag, the second test list of the gate.

## 8. Risks
- **An import cycle grows**: `homestead.ts` and `places.ts` now import `quests.ts`, which imports both. All uses are inside functions. If a test file fails at import ("Cannot access ... before initialization"), stop and report.
- **Restack over S3.5a**: it edits `renderer.ts`, `game.ts`, `sim.ts`, `actor.ts` and `state.ts`, not our lines. `croftOwner` reads `actorOf` and `SOLO_REF`, which it keeps. The three pins must be green on that main **before** wave 1.
- **The act in `stallSale` during a catch-up** can finish a step: its "... done." line is then in the chat before the away report. Wanted.
- **Step 1 of Q5 needs two fresh ruins**: adventurers may have been there first. The rule of slice B; the hover now says "new finds in".
- **A guest's Need for 3 Honeycakes is paid from their purse** (`rolePay`): a transfer, not new gold.
- **The done card of the Long Round** loses its odds (§0.4): the one visible change to slice B.

## 9. Roadmap lines for the scribe
- [x] Quests Q11c (chapter 3, slice C): "The Door Below the Door" and "A Table Laid for Strangers"; the croft's harvest, hive, eggs and gate stall count for quests, also while away; hints on errands; a unique listed for sale is not owed.
- [ ] Server S3.5b: give `croftOwner` (src/game/homestead.ts) the player whose croft it is; quests need no other change (docs/design/quests3c-build.md §3).
- [ ] Quests (game-designer): should the Long Round's card hint at what its sigil costs at the Trading Post?
- [ ] Quests: watch how many players open the second hint of The Door Below the Door before its last step; if most do, start an errand's clock at the step the hints are for.

## 10. Review (gameplay-programmer, after wave 3)

**ACCEPT.** The seven source files are the diffs of §6 to the line; the rows, keepsakes and chat lines are the words file's (with §0.12's `croft: true` and `homestead`). No source line was changed in review.

Rulings on what the builders interpreted:

1. `src/game/places.ts` "The wick is still drinking. Come back in {h}h.": right to leave it. It is the Stilt Lantern's own line and the click has no second meaning there. The plan's grep was too broad; the rule is about ruins.
2. The fourth line in `tests/questeats.test.ts` is wanted: the reader's remark on a quest just taken (slice A, H8), by the one adventurer about.
3. The second player's run staged by state: right. They own no croft, so the quest is refused to them; that is the rule §3 asks for.
4. `away and full bags` apart and together, `farmer()` with seeded dice: right.
5. The bare acts are fine for one rule at a time. Added: `tests/questplay3c.test.ts` plays each quest from the Questbook's button to the claim by map clicks and the panels' own calls only, each from where its op may be made; the Table's stall sells during a four-hour absence.

Mutations: 47 single rules over the six files. 37 died at once. Eight more were gaps, closed in `tests/questplay3c.test.ts`: the away line's owner (H9) and colour (H11), "picked over by" at a ruin (R1), a set-aside quest in `asking` (Q2), the empty bag entry (Q11), the wait and the quiet after the meal (Q14, Q15), the pity on the Door's card (B5). Two are equivalent: `awayReport`'s two guards (`stallSale` records only sales of 1 or more of a good it knows).

Import cycle: every module of `src/game`, loaded first in a fresh graph and followed by one `Game.update`, starts clean. The bundles themselves are the QA gate's.

The Door's second hint does name the Cinder Cores and the hour after 60 minutes with the errand taken, whatever the step, so it can come before step 5 asks. Kept (§0.2): it says "Hint 2", the clock is announced on the card, and holding it back would make the card's own countdown untrue. The roadmap line of §9 stands.
