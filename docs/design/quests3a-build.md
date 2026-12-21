# Build plan Q11a: quests chapter 3, slice A (2026-12-21, gameplay-programmer)

Spec: docs/design/quests3.md (§2 Q1 and Q2, §4 hooks, §5 slice A). Words: docs/design/quests3a-text.md. Where this plan differs from
either, **this plan wins**. Every src and test replacement below was applied once in this worktree, checked (§8 "Already checked"),
then taken out again: type it as is.

## 1. Rulings and decisions
| # | Subject | Decision |
|---|---|---|
| 1 | Phones have no hover | The toast of a second click on the lit lantern names Mirewort too (`src/game/places.ts`, ticket A2.5) |
| 2 | Q1's `miss.place` | Dropped from the row (A2.1) and not tested. H11 is not widened: chains never answer a wrong place |
| 3 | The bell and the rift omen | The omen makes no sound: only its **line** could be confused ("rings twice on its own: for the lost"). The draft's "with no hand on it" says the same thing, so it goes, and the line now opens with its cause. Final line in §2.1, in the shrine's green `#cfe0d0`, never the omen's violet. The cue plays for Q2 only. What could be confused by ear is the board's far bounty bell (`bountyFar`, one D4): the brief in A2.6 rules it out |
| 4 | `accept` in the chat bank | `QUEST_BY_ID: Record<string, { claim: string[]; accept?: string[]; nudge?: string[] }>` (kernel). Keys are quest ids or notice ids. A quest without `accept` uses the general lines |
| 5 | Tests nobody owned | `tests/questtext.test.ts`: A3.1. `tests/questchap2.test.ts`: A3.3. **Found while checking**: `tests/qa_q10_notices.test.ts:114` pins the week's riddle's silence at a wrong place: A2.4 |
| 6 | Which riddles answer a wrong place | An opt-in flag, `StepDef.guess`. quests3.md §2 names Q2, Q4 and the week's riddle; chapters 1 and 2 must play the same, and `q_threefold`'s line ("These only glow") only makes sense at a forge. So the ten shipped quests keep their silence |
| 7 | Who speaks (H8) | One adventurer in sight of the player (`PLAYER_SIGHT`), else one friend (bond of `FRIEND` or more) wherever they are, else nobody. No line for a set-aside quest taken up again: it is no news, and the general bank says "a new errand" |
| 8 | Skeleton rows | None. The words are final, so A2.1 types whole rows; a half row in `QUESTS` would be on offer to players |

## 2. The hooks
### 2.1 H8, the chat reader, and H13's line (ticket A1)
- **Writer**: the runner's `quest` event (`accept`, `claim`, `ready`; already emitted, unchanged). **Reader**: new `src/game/questtalk.ts`, wired by one call at the end of the `Game` constructor.
- **Budget**: new `ChatDirector.questSaid`, a copy of `bought()`: `side` rng only; `lastChat` and `areaLast` are read, never written; its own gap `QUEST_GAP` = 60 s per area **of the player's**. It never touches `recentThreads` (the threads' own draw reads it).
- **Words**: the quest's own lines at odds 0.6 when it has some, else a personality line at 0.4, else the general bank by tone. The bank's `step`, `ready`, `nudge` and `QUEST_CLAIM_EXTRA` lines stay unused.
- **Never twice on the server path**: the client's Game gets `quest` again through `FORWARD_EVENTS`, so the hook returns at once when `g.remoteOp` is set.
- **The bell line** goes with it: a `system` line on `ready` of `q_twice_lost`, right after "Quest complete: The Half-Cut Notch." It is harmless until Q2 exists.

`src/game/questtalk.ts`, whole file:
```ts
/**
 * What the realm says of the player's quests (Q11 H8, H13; docs/design/quests3a-build.md §2). It only listens to the
 * runner's `quest` events (quests.ts): one adventurer may remark on a quest just taken or claimed, in the words of
 * data/questchat.ts, and the Drowned Shrine's bell answers one riddle.
 *
 * It never moves the sim: the chat director's `questSaid` draws from the `side` rng and only reads the shared budgets;
 * nothing here writes an adventurer or the save. Per player: a realm server runs it as the acting player, and the
 * client's copy of the game (`remoteOp`), which hears the same events again, stays quiet. DOM-free.
 */
import { dist } from '../core/util';
import { QUEST_BY_ID, QUEST_TALK } from '../data/questchat';
import type { AnswerTone } from '../data/chatbank';
import { refOf } from './actor';
import { FRIEND, GRUDGE, affinity } from './bonds';
import { PLAYER_SIGHT, type ChatRng } from './chatdirector';
import { defOf } from './quests';
import type { Game } from './game';
import type { AgentState } from './state';

/** The riddle the shrine's bell answers (the cue is audio/questcues.ts). */
export const BELL_QUEST = 'q_twice_lost';
export const BELL_LINE = "The Stilt Lantern's last notch is cut through. Far out in the Mirefen, the Drowned Shrine's bell rings twice. {p} knows who it is for.";
/** The shrine's own colour (never the violet of its rift omen). */
export const BELL_COLOR = '#cfe0d0';
/** An adventurer this fond of the player speaks as a friend (sim.ts FOND_OF_PLAYER). */
const FOND = 10;
/** Odds of the quest's own lines (QUEST_BY_ID) over the general ones, when it has some. */
export const OWN_ODDS = 0.6;

/** One call, at the end of the Game's constructor. */
export function hookQuestTalk(g: Game) {
  g.on('quest', (kind: string, id: string) => {
    if (g.remoteOp) return;
    if (kind === 'accept' || kind === 'claim') remark(g, kind, id);
    else if (kind === 'ready' && id === BELL_QUEST) g.system(BELL_LINE.split('{p}').join(g.p.name), BELL_COLOR);
  });
}

/** Who can speak of it: whoever stands in sight of the player, else the player's friends, wherever they are. */
function speakers(g: Game): AgentState[] {
  const near: AgentState[] = [];
  const friends: AgentState[] = [];
  const me = refOf(g);
  for (const a of g.sim.online()) {
    if (a.hp <= 0) continue;
    if (!g.delve && dist(a.x, a.y, g.p.x, g.p.y) <= PLAYER_SIGHT) near.push(a);
    else if (affinity(a, me) >= FRIEND) friends.push(a);
  }
  return near.length ? near : friends;
}

function remark(g: Game, cause: 'accept' | 'claim', id: string) {
  const def = defOf(g, id);
  // (a set-aside quest taken up again is no news: its run is older than this moment)
  if (!def || g.sim.isQuiet || (cause === 'accept' && g.p.quests?.a[id]?.t !== g.now)) return;
  g.sim.director.questSaid(g.p.x, g.p.y, speakers(g), (a: AgentState, r: ChatRng) => {
    const own = QUEST_BY_ID[id]?.[cause];
    const bank = QUEST_TALK[cause];
    const pers = bank.byPers[a.personality];
    const v = affinity(a, refOf(g));
    const tone: AnswerTone = v >= FOND ? 'friend' : v <= GRUDGE ? 'rival' : 'plain';
    const text = r.pick(own?.length && r.chance(OWN_ODDS) ? own : pers && r.chance(0.4) ? pers : bank.open[tone]);
    return text.split('{p}').join(g.p.name).split('{quest}').join(def.title);
  });
}
```
`src/game/chatdirector.ts`, four edits:
1. In the head comment, before ` * Dropped lines are counted (`:
```
 *  - the player's quests (Q11): one line when a quest is taken or claimed, per area per `QUEST_GAP` s; like the purchases,
 *    they draw from `side` and only READ the shared budgets.
```
2. Before `/** Quests Q7: realm-wide silence between two bounty-claim lines. */`:
```ts
/** Quests Q11: silence an area needs between two remarks on the player's quests. */
export const QUEST_GAP = 60;

```
3. After `  gatherLines = 0;` (the field, just above the constructor):
```ts
  /** Quests Q11: remarks on the player's quests, by area, and how many were said (diag). */
  private areaQuest = new Map<number, number>();
  questLines = 0;
```
4. As the class's last method, after `needGather`:
```ts
  /**
   * Quests Q11: the player, at (`x`, `y`), really just took or claimed a quest; one of `pool` remarks on it in the words
   * `line` picks. Built like `bought`: the shared budgets (the speaker's last line, their area's) are only READ, the gap
   * is its own (`QUEST_GAP` per area of the player's), and every draw is the host's `side` rng.
   */
  questSaid(x: number, y: number, pool: readonly AgentState[], line: (a: AgentState, r: ChatRng) => string): boolean {
    const now = this.h.now;
    if (this.h.quiet) return false;
    const free = pool.filter((a) => a.online && now - a.lastChat >= PLAYER_QUIET && now - (this.areaLast.get(areaKey(a.x, a.y)) ?? -1e9) >= AREA_GAP[Prio.Need]);
    if (!free.length) return false;
    const k = areaKey(x, y);
    if (now - (this.areaQuest.get(k) ?? -1e9) < QUEST_GAP) return this.drop();
    const r: ChatRng = this.h.side ?? this.h;
    this.areaQuest.set(k, now);
    const a = r.pick(free);
    this.h.queue(a.name, line(a, r), r.range(1.5, 4));
    this.said++;
    this.questLines++;
    return true;
  }
```
`src/game/game.ts`, two edits: after `import { onAct, tickQuests } from './quests';` add `import { hookQuestTalk } from './questtalk';`; in the constructor, after `this.history = new History(this);` (its last line) add `    hookQuestTalk(this);`.

### 2.2 The rows and the words (A2.1, A2.2)
Rows from quests3a-text.md §1a and §1b, bank from §2. `sys: 'tannery'` shows its name by itself (`sysName`); `questbook.ts` needs no edit.

### 2.3 H4, the `raid` act (A2.3)
- **Writer**: `endRaid` in `src/game/raids.ts`, in the `if (isMe(g, id))` branch. **Reader**: `Game.act`, then `onAct`. No id, no extra, n 1. One line after `g.p.stats.raids = (g.p.stats.raids ?? 0) + 1;`: `      g.act('raid');`
- A fled pack returns before it; `raidCoarse` (catch-up) never comes here.

### 2.4 H11, the wrong place and the count (in the kernel; A2.4 finishes it)
- `strayWord` (`src/game/quests.ts`): a `use` of a named place (`PLACE`) that is not the step's, with **every** good of `holding` in full in the bags, on a step with `guess`, says `miss.place`. One toast an act at most, and none when any running step asked for that act (so finishing one quest never sounds like failing another). The hour does not matter.
- `stepCount`: among an `any`'s deeds only those with the largest n are shown. No shipped row has unequal n (all of `QUESTS` and `RITES` were scanned), so no shipped card changes.
- A2.4 adds the flag to the week's riddle.

### 2.5 H12, the lantern's words (A2.5): three strings, exact in the ticket. Reader: the hover badge (3D and 2D) and the toast.
### 2.6 H13, the cue (A2.6, last wave): `questBell` beside `questReady`, for Q2 only.

## 3. Invariants
1. `npx vite-node scripts/simhash.ts` = `01db52c185ff4f9231f4851a8f3d45ffde274237`, with `--core` = `98775d57314816ffea689d683b4eb420e626b75a` (main's), after every wave. It runs no quests: the proof for H8 is the on-against-off test in `tests/questtalk.test.ts`.
2. No `SAVE_VERSION` bump, no new saved field, no migration. Runs use `quests.a`, done ones `quests.d`.
3. Chapters 1 and 2 play the same: `tests/questpin12.test.ts` holds the lines, counts, book bytes and pay of a scripted session of the ten quests, the week's riddle and a rite, pinned on v0.207.1 before any edit (commit ad415fe). **Nobody edits its fixture or `tests/questpin12.ts`.** The one wanted difference is the week's riddle answering a wrong place (decision 6).
4. Adventurers do nothing new; no rng of the sim or the game is drawn (`side` only); no per-frame work.
5. Every chat line comes from a real `quest` event. Q2's lines never give an answer.

## 4. Server, offline, old saves
- Quest state is per player. Accept, set aside and claim keep going through the `OPS` table (`questAccept`, `questAbandon`, `questClaim` in `src/game/ops.ts`): no new op, `ops.ts` is not touched.
- The realm runs `questtalk.ts` as the acting player; the lines and the bell reach that player's view as chat. The gap is per area, so two players side by side share it.
- `endRaid` pays through `isMe`, as the spoils do today. When the server's sweep gives each defender their share (`withActor`), the act sits in the same branch and goes with it: a note for S3, nothing to do here.
- Offline: no raid, no `use`, no line (`isQuiet`). Snares fill while away and count when taken.
- An old save loads with no trace of either quest and is offered them by goals and level.

## 5. Tests: the kit and the worked examples
`tests/questkit.ts` (kernel): `hero(cl)`, `at`, `setPart`, `clickPlace` (the real click, through `Game.update`), `standAt`, `hear` (toasts, speakerless lines, `!kind:id` events), `reload`. In a `hero` realm **nobody is online**: set `a.online = true` (with `a.toggleAt = g.now + 1e9; a.quitAt = Infinity`) on those you need. `hear` also catches news lines (bounties, seasons): use `toContain` or filter, never `toEqual` on a whole session with `clickPlace` in it.
Worked examples: `tests/questwrong.test.ts` (two tests written), `tests/questchap2.test.ts` ("Q9 R3"), `tests/campertrade.test.ts` (`setup`), `tests/chatbuy.test.ts` (`host`, `realm`), `tests/questch1.test.ts` (book purchases, about line 265), `tests/trapping3.test.ts` (raids).

## 6. Waves
| Wave | Tickets | Files |
|---|---|---|
| kernel, done | gameplay-programmer | `src/data/quests.ts`, `src/data/questchat.ts` (types), `src/game/quests.ts`, test skeletons |
| W1, alone | A1 builder | `questtalk.ts`, `chatdirector.ts`, `game.ts`, its test. Can be released alone |
| W2 | A2.1, A2.2 data-clerk; A2.3, A2.4, A2.5 builder | below, no file shared |
| W3 | A3.1, A3.2 builder; A3.3 data-clerk | tests only |
| W4, after feat/sound7 is on main and this branch is rebased on it | A2.6 sound-designer | `src/audio/*`, `docs/design/sound.md`, its test |

`src/game/quests.ts` has no ticket: its edits are in the kernel. `src/game/game.ts`: A1 only. `src/game/sim.ts` is not needed. While W2 runs, a neighbour's half-typed file can break your test run for a moment: run again before you report it. `tests/questtext.test.ts` and `tests/questchap2.test.ts` are **red between W2 and W3** on purpose (the id list, the `qty`, the notice ids).

## 7. Swarm tickets
```
Swarm ticket Q11a-W1.1 (A1) · builder
Worktree: C:\dev\wt-q11-chapter3 (shared: no commit) · Plan: docs/design/quests3a-build.md "Build plan Q11a" §2.1
Files (only these): src/game/questtalk.ts (new), src/game/chatdirector.ts, src/game/game.ts, tests/questtalk.test.ts
Do: type §2.1's module, its four edits of chatdirector.ts and its two of game.ts, as they are.
Tests: fill the 11 todos of tests/questtalk.test.ts, titles unchanged.
 - "questSaid" (3): copy `host()` and `ag()` of tests/chatbuy.test.ts; `line` returns a fixed string. Check draws() is 0 and lastChat is untouched. To fill
   an area's shared budget first, call `d.allow(ag('Zed'), 0)` at the same spot and time.
 - "remarks" (5): hero(20) of tests/questkit.ts; put one or two adventurers online 2 tiles from the player with lastChat -999; accept(g, 'q_red_hour'), then g.update(0.1)
   for 6 s and read the chat lines with a speaker that name g.p.name. For claim: set the run's `s` to steps.length first, and let 61 s of g.s.time pass after an accept.
   Tests of silence count `g.sim.director.questLines`. Friend: a.bonds = { player: 30 }, 60 tiles off. "every line": build the allowed set from QUEST_BY_ID and QUEST_TALK
   with {p} and {quest} filled, over 40 seeds of one event. Client: g.remoteOp = () => undefined. Catch-up: (g.sim as any).quiet = true.
 - "never moves the sim" (1): two runs with Date.now pinned (vi.spyOn, restored): hero(20), g.sim.catchUp(6 * 3600, { step: 600 }), three online adventurers moved beside the player,
   accept q_red_hour, 65 s of g.update(0.05), move three beside again, set the run done and claim, 25 s more. The second run first empties (g as any).listeners.quest.
   Equal: JSON of g.s.agents and g.s.market, (g.sim as any).r.state, (g.r as any).state. The first run's questLines is at least 1, the second's 0.
 - "the bell" (2): g.emit('quest', 'ready', 'q_twice_lost') and the same for 'q_red_hour'. The line: contains "last notch" before "bell"; matches neither /skiff|boat|ferryman|on its own|no hand/i
   nor a dash; differs from OMEN_LORE.mf_shrine.rift; BELL_COLOR is '#cfe0d0'.
Done when: no todo left in the file; it and tests/questpin12, chatdirector, chatbuy, quests pass; npx tsc --noEmit is clean.
```
```
Swarm ticket Q11a-W2.1 (A2.1) · data-clerk
Worktree: C:\dev\wt-q11-chapter3 (shared: no commit) · Plan: docs/design/quests3a-build.md "Build plan Q11a" §2.2
Files (only these): src/data/quests.ts
Do: append at the end of QUESTS, after the row q_borrowed_beat and before the closing `];`, the block of docs/design/quests3a-text.md §1a (with its "Chapter 3" comment), then the
 block of §1b, byte for byte, with exactly two changes:
 1. in q_smoke_first, step 6, delete the whole line `          place: 'Wrong tree. This one does not hum.',`
 2. in q_twice_lost, after `        where: { site: 'mf_skiff', r: 4 },` add the line `        guess: true,`
 Then in the comment above QUESTS, after the line "q_borrowed_beat C3. The rites ...", add: ` * Chapter 3 (Q11): q_smoke_first (chain), q_twice_lost (riddle).`
Tests: none. Done when: npx tsc --noEmit is clean; QUESTS has 12 rows, the two new ones last, Q1 first; git diff shows added lines only.
```
```
Swarm ticket Q11a-W2.2 (A2.2) · data-clerk
Worktree: C:\dev\wt-q11-chapter3 (shared: no commit) · Plan: docs/design/quests3a-build.md "Build plan Q11a" §2.2
Files (only these): src/data/questchat.ts
Do: append inside QUEST_BY_ID, after the key q_borrowed_beat and before the closing `};`, the whole second code block of docs/design/quests3a-text.md §2 (from
 "// ---- Chapter 3 ----" to the end of rt_stillwhite), byte for byte. The type is already there: do not touch it.
Tests: none. Done when: npx tsc --noEmit is clean; 7 new keys, 62 new lines of text; git diff shows added lines only.
```
```
Swarm ticket Q11a-W2.3 (A2.3) · builder
Worktree: C:\dev\wt-q11-chapter3 (shared: no commit) · Plan: docs/design/quests3a-build.md "Build plan Q11a" §2.3
Files (only these): src/game/raids.ts, tests/raids_act.test.ts
Do: in endRaid, after `      g.p.stats.raids = (g.p.stats.raids ?? 0) + 1;` add `      g.act('raid');`
Tests: fill the 3 todos, titles unchanged. Listen with g.on('act', ...) (kind, id, n, extra). Copy `killAll` and the set-up of tests/trapping3.test.ts (hits by 'player', by an adventurer's id,
 and g.s.time += RAID_STAY + 1 for a pack that leaves). At the moment the act arrives, g.p.stats.raids is already 1. Catch-up: startRaid, then raidCoarse(g).
Done when: no todo left; raids_act and trapping3 pass.
```
```
Swarm ticket Q11a-W2.4 (A2.4) · builder
Worktree: C:\dev\wt-q11-chapter3 (shared: no commit) · Plan: docs/design/quests3a-build.md "Build plan Q11a" §2.4
Files (only these): src/game/notices.ts, tests/questwrong.test.ts, tests/qa_q10_notices.test.ts
Do: 1. notices.ts, weekRiddle: after `          where: { site: site.place, r: 4 },` add `          guess: true,`
 2. tests/qa_q10_notices.test.ts: in the title of the test at line 95, "a wrong place is silent (as R1)" becomes "a wrong place answers once a click (Q11 H11)"; line 114 becomes
    `    expect(toasts.filter((t) => t === r.def.steps[0].miss!.place).length).toBe(2); // (one for each click with the item)`
Tests: fill the 4 todos of tests/questwrong.test.ts, titles unchanged; copy its two written tests; do not touch src/game/quests.ts.
 - "another running quest": lend q_red_hour (as written) and accept the real q_drowned_asks too; carry Q2's goods; stand at mf_shrine, act('use', 'mf_shrine'): only q_drowned_asks' own line.
   Then lend q_drowned_asks the same way (keep its real def and restore it in afterEach) and use 'gw_cairn': one toast.
 - "the week's riddle": hero(60); accept q_bread_bristles, set its run's `s` to 6, claim; accept WEEK_ID; r = weekRiddle(g, weekIndex(g.now)); use another named place than r.site.place: nothing;
   add r.item; again: r.def.steps[0].miss.place, once.
 - "no quest of chapters 1 and 2": the first ten of QUESTS; then for every step of QUESTS and the week's def with `guess`: goal act 'use' with an id in PLACE, holding, miss.place.
 - "8 quills": both orders of the two deeds; act('gather', 'trap_quill') eight times.
Done when: no todo left; questwrong, qa_q10_notices, questpin12 pass.
```
```
Swarm ticket Q11a-W2.5 (A2.5) · builder
Worktree: C:\dev\wt-q11-chapter3 (shared: no commit) · Plan: docs/design/quests3a-build.md "Build plan Q11a" §2.5
Files (only these): src/data/places.ts, src/render/places.ts, src/game/places.ts, tests/firsthours5.test.ts
Do: three strings, nothing else on their lines:
 - src/data/places.ts, `spent` of mf_lantern: 'The lantern burns low and steady. Trim it again tomorrow' -> 'It burns Mirewort, low and steady. Trim it again tomorrow'
 - src/render/places.ts, case 'lantern': "Click to trim the wick for Lampwright's Path" -> "It burns Mirewort. Click to trim the wick for Lampwright's Path"
 - src/game/places.ts, useLantern's first toast: `The lantern burns low and steady. Trim it again in ${hoursLeft(g)}h.` -> `The lantern burns its Mirewort low and steady. Trim it again in ${hoursLeft(g)}h.`
Tests: in tests/firsthours5.test.ts, test "scraped, filled, lit ...", replace its last `expect(usePlace(g, s)).toBe('tend');` by:
    // Q11 H12: lit, it names what it burns, on the hover in both states and (a phone has no hover) in a second click's toast
    expect(placeBadge(g, s)[1]).toBe("It burns Mirewort. Click to trim the wick for Lampwright's Path");
    expect(usePlace(g, s)).toBe('tend');
    expect(placeBadge(g, s)[1]).toMatch(/^It burns Mirewort, low and steady\. Trim it again tomorrow · back in \d+h$/);
    const told: string[] = [];
    g.on('toast', (t: string) => told.push(t));
    expect(usePlace(g, s)).toBe('done');
    expect(told[0]).toMatch(/^The lantern burns its Mirewort low and steady\. Trim it again in \d+h\.$/);
Done when: firsthours5 passes; no other line of the three src files changed.
```
```
Swarm ticket Q11a-W3.1 (A3.1) · builder
Worktree: C:\dev\wt-q11-chapter3 (shared: no commit) · Plan: docs/design/quests3a-build.md "Build plan Q11a" §5
Files (only these): tests/questtext.test.ts
Do: 1. LIVE_ACTS: add 'raid' after 'party'. idKnown: after the case 'caravan' line add `    case 'raid': return false; // (a raid has no id)`
 2. "has the chapter 1 and 2 quests with immutable-looking ids" becomes "has the quests of chapters 1 to 3 with immutable-looking ids"; its list gains 'q_smoke_first', 'q_twice_lost' at the end.
 3. playStep: `for (const id of items) addMat(g.p.inv, id, 1);` becomes
      const qty = (id: string) => st.holding!.find((h) => h.id === id)!.qty;
      for (const id of items) addMat(g.p.inv, id, qty(id));
    (the "one short" part below stays: it takes 1 away and gives 1 back)
 4. In "shows each step's waits and near-miss lines", after the riddle's miss.place line, add:
          // Q11: a step that answers a wrong place (`guess`) is a riddle's use of a named place, with goods to tell a guess by
          if (st.guess) {
            expect(d.kind, `${at} guess`).toBe('riddle');
            expect('act' in st.goal && st.goal.act === 'use' && !!PLACE[st.goal.id!], `${at} guess: a use at a named place`).toBe(true);
            expect(st.holding?.length, `${at} guess: goods`).toBeGreaterThan(0);
          }
Tests: the file itself. Done when: it passes. A red text check on Q1 or Q2 is a typing slip of W2.1: compare with quests3a-text.md and hand back; never bend the lint.
```
```
Swarm ticket Q11a-W3.2 (A3.2) · builder
Worktree: C:\dev\wt-q11-chapter3 (shared: no commit) · Plan: docs/design/quests3a-build.md "Build plan Q11a" §5
Files (only these): tests/questch3a.test.ts
Do: fill its 15 todos, titles unchanged, with tests/questkit.ts (import it, do not edit it). No src edit: a scenario that fails is a hand-back.
 Recipes (seed 4242, hero(18) for Q1, hero(24) for Q2; tried, except the Bee Tree with smoke, the gloves as a real craft and the silver quill):
 - offered: Q1 from Combat 7 (6: locked), Q2 from 15 (14: locked); drop a goal from g.p.goalsDone: locked.
 - craft: stand at g.world.station(id), g.openStation = it, g.craftStart(recipe, n), then g.update(0.1) until g.action is null. cook_rootmash 1 (2 crop_hearthroot; cooking 10) gives 2 mash;
   tan_cure_1 2 (6 hide, 2 log_pine) gives 4 leather; tan_hood_1 / tan_gloves_1 1 (2 leather; leatherwork 6). Set the skills with xpForLevel.
 - book: tests/questch1.test.ts about line 265 (placeOrder by an online adventurer holding the goods, after removing that good's orders; marketBuy). Vendor: g.act('buy', id, n, 'vendor').
 - quills: g.act('gather', 'trap_quill', 8) is what tendWarren sends; the silver one, g.act('gather', 'trap_silverquill', 1). Raid: tests/trapping3.test.ts (startRaid, killAll, g.update(0.05)).
 - barter: the `setup` of tests/campertrade.test.ts with this kit's g at Dusk (runtime, idle task, bag { ore_copper: 12 }, gold 1000, beliefs.ore_copper 10, pitchCamp(g, 0, keep, true), seatPos, lit, raidAt).
 - Bee Tree and skiff: clickPlace. "smoked, stung or already cross": 3 log_pine in the bags; none; a second click the same day. The first click on the skiff also gives its satchel (2 jerky):
   put 'mf_skiff' in the found list first (ensurePlaces(g.s).found.push) when a test needs empty hands. "one leaf short": 1 Mirewort and the jerky: miss.some.
 - the bell: BELL_LINE of src/game/questtalk.ts with the name filled, once, after "Quest complete: The Half-Cut Notch...".
 - save and load: reload(g) after each step; JSON.stringify(g.p.quests) and questView(g, id) equal before and after, then play on in the new Game.
 - old save: tests/questch1.test.ts about line 514 (unpackSave, migrate).
 - in sight: one adventurer 2 tiles away, lastChat -999; 6 s of g.update(0.1); the line is in QUEST_BY_ID or QUEST_TALK for that event; Q2's never contain a fact's `v`.
Tests: the 15 todos. Done when: none left, the file passes in under 60 s with HM_TEST_WORKERS=1. If it passes 300 lines, say so; do not split it.
```
```
Swarm ticket Q11a-W3.3 (A3.3) · data-clerk
Worktree: C:\dev\wt-q11-chapter3 (shared: no commit) · Plan: docs/design/quests3a-build.md "Build plan Q11a" §1.5
Files (only these): tests/questchap2.test.ts
Do: five edits:
 1. after the import from '../src/data/questchat' add: import { WEEK_ID } from '../src/game/notices';
 2. after the line `    for (const s of v.claim) lines.push(...)` of QUEST_BY_ID's loop add:
    for (const s of v.accept ?? []) lines.push({ s, slots: ['p'], at: `${id}.accept` });
 3. `const ids = new Set(QUESTS.map((q) => q.id));` becomes: const ids = new Set([...QUESTS.map((q) => q.id), WEEK_ID, ...RITES.map((r) => r.id)]);
 4. before `    expect(Object.keys(QUEST_TALK).sort())` add:
    // chapter 3 and the notices have both; every rite and the week's riddle is there
    for (const id of ['q_smoke_first', 'q_twice_lost', WEEK_ID, ...RITES.map((r) => r.id)]) for (const k of ['accept', 'claim'] as const) expect(QUEST_BY_ID[id]?.[k]?.length, `${id}.${k}`).toBeGreaterThanOrEqual(4);
 5. the `const mine = ...` line becomes:
      const mine = [...(QUEST_BY_ID[d.id]?.claim ?? []), ...(QUEST_BY_ID[d.id]?.accept ?? []), ...(QUEST_BY_ID[d.id]?.nudge ?? [])];
Tests: the file itself. Done when: it passes. A red line of text is a typing slip of W2.2: compare with quests3a-text.md §2 and hand back.
```
```
Swarm ticket Q11a-W4.1 (A2.6) · sound-designer · start only when feat/sound7 is on main and this branch is rebased on it
Worktree: C:\dev\wt-q11-chapter3 (shared: no commit) · Plan: docs/design/quests3a-build.md "Build plan Q11a" §2.6 · Brief: quests3a-text.md §3 "Brief for the sound-designer"
Files (only these): src/audio/sfx.ts, src/audio/questcues.ts, tests/questcues.test.ts, docs/design/sound.md
Brief in one line: two slow strokes of a small old bronze bell across a mile of water, the second softer, clearly lower than the bounty board's D4 (`bounty`, `bountyFar`) and with a bell's inharmonic partial, so nobody takes it for a bounty.
Do: 1. sfx.ts: SfxKind 'questBell', GAP 3, its case. `questReady` plays at the same moment and lasts about 0.55 s: the first stroke starts at t + 0.9 or later, the second 1.6 to 2.4 s after it. Peak under 0.06.
 2. questcues.ts, in the `quest` listener after `if (cue) play(cue);`: `if (kind === 'ready' && id === BELL_QUEST) play('questBell');` with BELL_QUEST imported from '../game/questtalk'. questCue() stays as sound7 left it.
 3. sound.md: its row and its level. Used for Q2 only: never for the rift omen, never for the shrine's daily ring.
Tests: add 'questBell' to CUES; new test "the bell answers one riddle": ready of q_twice_lost gives ['questReady', 'questBell'], ready of 'q_red_hour' gives ['questReady'], ready of WEEK_ID gives sound7's cue alone, accept and claim of q_twice_lost give no bell.
Done when: questcues passes; levels rendered as in sound.md; say that nobody has listened yet, if so.
```

## 8. Checks after each wave (test-runner; one process at a time)
Bash, in C:\dev\wt-q11-chapter3. Never the full suite, never `--changed`, never port 8787.

**Every wave**
```
npm run typecheck
npx vite-node scripts/simhash.ts --expect 01db52c185ff4f9231f4851a8f3d45ffde274237
npx vite-node scripts/simhash.ts --core --expect 98775d57314816ffea689d683b4eb420e626b75a
npm run build
git diff --stat   (only the wave's files; tests/fixtures/questpin12.json, tests/questpin12.ts and tests/questkit.ts untouched)
```
(After a rebase on a newer main, take that main's two simhash values first.)

**After W1**
```
HM_TEST_WORKERS=1 npx vitest run tests/questtalk.test.ts tests/questpin12.test.ts tests/chatdirector.test.ts tests/chatbuy.test.ts tests/chat7.test.ts tests/chat8.test.ts tests/quests.test.ts tests/questchap2.test.ts tests/questtext.test.ts tests/server-realm.test.ts tests/server-realmops.test.ts
```
**After W2** (not questtext, not questchap2: red until W3)
```
HM_TEST_WORKERS=1 npx vitest run tests/questpin12.test.ts tests/questtalk.test.ts tests/questwrong.test.ts tests/raids_act.test.ts tests/trapping3.test.ts tests/qa_q10_notices.test.ts tests/firsthours5.test.ts tests/quests.test.ts tests/questbook.test.ts
```
Then the shots (shot-checker; not at the same time as the tests). **Trimmed today**, the hover and the toast:
```
npm run shot -- --views town,mobile,classic --out <scratch>/lantern-spent --eval "(async () => { const g = __game, R = __renderer, P = await import('/src/game/places.ts'), { realmDay } = await import('/src/game/ruins.ts'); const s = g.world.places.find((p) => p.id === 'mf_lantern'); const sv = P.ensurePlaces(g.s); sv.n = { ...sv.n, mf_lantern: 3 }; if (!sv.found.includes('mf_lantern')) sv.found.push('mf_lantern'); sv.d.mf_lantern = realmDay(g.now); const t = g.world.approachTile(s.x, s.y, s.x, s.y + 3); g.p.x = t[0] + 0.5; g.p.y = t[1] + 0.5; g.path = []; g.invuln = 1e9; setInterval(() => (R.hover = { wx: s.x + 0.5, wy: s.y + 0.5 }), 30); setTimeout(() => P.usePlace(g, s), 900); })()"
```
**Not trimmed**: the same with `realmDay(g.now) - 1`, without the `setTimeout(...)`, `--out <scratch>/lantern-ready`.
Read `custom.png` (3D), `custom-2d.png` (classic) and `custom-mobile.png` (phone) of each: the badge says "It burns Mirewort, low and steady. Trim it again tomorrow · back in Nh", or "It burns Mirewort. Click to trim the wick for Lampwright's Path"; the
first run also shows the toast "The lantern burns its Mirewort low and steady. Trim it again in Nh.", whole, on two lines on the phone. No page errors. (On the phone the hover line runs edge to edge: the eval forces a hover that touch never shows. Judge the toast there.)

**After W3**
```
HM_TEST_WORKERS=1 npx vitest run tests/questtext.test.ts tests/questchap2.test.ts tests/questch3a.test.ts tests/questpin12.test.ts tests/questwrong.test.ts tests/questtalk.test.ts tests/quests.test.ts tests/questch1.test.ts tests/questroles.test.ts tests/questbook.test.ts tests/questrewards.test.ts tests/qa_q10b.test.ts tests/qa_q10_notices.test.ts tests/qa_0434.test.ts
git grep -n "it.todo" -- tests/questtalk.test.ts tests/raids_act.test.ts tests/questwrong.test.ts tests/questch3a.test.ts   (no match)
```
and one shot of the Questbook's Available tab with both cards, desktop and phone (`--views town,mobile`; goals done and Combat 24 through `__game`).

**After W4**: `HM_TEST_WORKERS=1 npx vitest run tests/questcues.test.ts tests/questtalk.test.ts tests/riddlenews.test.ts`

**Already checked** on the full src text above, before it was taken out: typecheck; both simhash values equal; the pin; the lint on both rows with W3.1's edits; the bank with W3.3's; the reader on against off (same state, sim and game rng, 2 lines against 0); both quests played to the claim (Q1's crafts, book purchase, raid and barter by the real actions, each on its own; some steps between by a bare `act`); the v1 save (both locked); a coarse raid (no act); the trimmed lantern in the three views.
**Not run**: `npm run build`, the server typecheck, the lantern not yet trimmed, the Questbook shot, W4 (no sound written), the full suite.

## 9. Risks
- **Branches in flight**: S3.3b to S3.4c edit `src/game/quests.ts`, `src/game/game.ts` and `src/game/places.ts` in other places than ours. Text conflicts would be small; whoever lands second rebases and runs "Every wave" and "After W3" again.
- **The pin after a rebase**: it holds chest items, so a change of loot rolls on main moves it. Then pin again **on that main without this branch's commits**, never on this branch.
- **The week's riddle speaks more**: carrying its item, every visit to another named place answers. It is one flag in `notices.ts` if players find it loud.
- **Chat volume**: at most one line a minute in the player's area. Lines are not kept from repeating between two remarks; with 5 lines a bank it will show on a player who claims many quests.
- **Q1 step 5** waits for a lit camp with a willing camper (a fire each night, 36 min cycle). Watch the days from accept to claim.
- **Not played by a person yet**: whether H12's hover and the clue's "what this lamp drinks" meet in a player's mind.

## 10. Roadmap lines for the scribe
- [x] Quests Q11a (chapter 3, slice A): "Smoke First" and "The Half-Cut Notch"; adventurers speak of the player's quests (taken, claimed), notices included; a riddle's wrong place answers; the lit lantern names its oil.
- [ ] Quests Q11a sound: the shrine's bell for "The Half-Cut Notch" (`questBell`), after Sound 7. (Strike it once W4 lands.)
- [ ] Quests Q11b (slice B): "The Long Round" and "The Looping Hand", owed uniques (docs/design/quests3.md §5).
- [ ] Quest chat, second step: `QUEST_CLAIM_EXTRA` (a title, keepsake or unique just paid) in place of some claim lines; a small guard against repeats; the `step` and `ready` lines if the channel has room.
- [ ] Quests: let `q_drowned_asks` and `q_threefold` answer a wrong place too (`guess`), once their `miss.place` lines are rewritten to be read anywhere.
- [ ] Server S3: when a raid pays each defender through `withActor`, check that the `raid` act goes with it.
