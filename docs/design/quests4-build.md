# Quests phase 4, release A: the build (2026-12-23, game-designer)

Spec: `quests4.md`. **Base**: the Kilncraft branch `feat/kiln-open` at `31f39002`, or main once it is released. Everything
below was typed on that base and run before it was written down (results in §9), so a ticket is: put this content in, run
its tests, report. If a line does not fit where the diff says, the base has moved: put it at the same place by meaning, and
if that is not plain, stop and report. No design call is left open; change no text.

## 1. Tickets
| Ticket | Role | Wave | Files | Content |
|---|---|---|---|---|
| A1 The rows | data-clerk | 1 | new `src/data/questweb.ts` | §2 |
| A2 The words round them | data-clerk | 1 | `src/data/homestead.ts`, `src/data/questchat.ts`, `src/data/townlines.ts` | §3 |
| A3 A batch of ten | builder | 1 | `src/game/kiln.ts` | §4 |
| A4 The seam, the gates, the hand-over | builder | 2 (needs A1) | `src/data/quests.ts`, `src/game/quests.ts` | §5 |
| A5 "Not yet" in the Questbook | builder | 3 (needs A4) | `src/ui/questbook.ts` | §6 |
| A6 The plays | builder | 3 (needs A1 to A4; its book cases need A5) | new `tests/questweb.test.ts` | §7 |
| A7 Older lists | data-clerk | 3 | `tests/qa_q11a.test.ts`, `tests/questbook.test.ts`, `tests/questlines.test.ts`, `tests/questpeople.test.ts`, `tests/quests.test.ts`, `tests/questtext.test.ts`, `tests/realmfar.test.ts`, `tests/townlines.test.ts` | §8 |

No two tickets share a file. Afterwards: test-runner (§9), shot-checker (the Questbook, tab Available, desktop and phone, with
one and with three gate lines), then review and the critics.
**Cut first, in this order**: the town lines of §3 (with their pairs in `tests/townlines.test.ts`); quest 4's keepsake; the gate
lines (A5, `gates` in A4, `WEB_THREADS`). Never cut: the seam, quests 1 and 2, the hand-over's check.

**What each change does**
- `giver.station` on a `person` giver: where `residentsTown(g)` is null (solo) the quest is offered from the book and its goods are handed over at that station. Without `station`, nothing changes: the older residents' quests stay out of solo.
- `gates(g)`: for each thread of `WEB_THREADS`, its first quest not done, if it is `locked` by levels alone and the thread is begun (an earlier quest done, or some experience in the skill its first quest asks for). Nothing before the book opens.
- `handOverTo`: a step's `holding`, `when` and `where` are read before the goods are taken; the step's own `miss` line is the answer.
- `kilnDraw`: extra `true` on a batch of ten, tended or banked by trained hands.
- `whenKiln(WEB_QUESTS)`: with the Kiln shut the four do not exist, so older pins that play without it hold untouched.
- **Shared realm**: Kit, Ressa, Dorcas and Hilde are residents of the starting town, met in person; `gw_lookout` and `gw_beetree` are already in the open lands; the realm has words of its own only for where Blue Clay is dug (§10). **Solo**: Contract Board, Hearth, Alembic, Forge; the Kiln's marker falls back to the Mason's Yard.

## 2. A1: the rows
```ts
// The three threads (docs/design/quests4.md, quests4-build.md): quests that open one another. Each thread is one
// townsperson's, and a later quest of it waits for the one before and for a skill. Pure data, in the shape of
// data/questtown.ts; the rows stand at the end of QUESTS (data/quests.ts) and tests/questtext.test.ts reads them.
// A giver here has a `station` too: where nobody lives in the town (the solo game), the quest is offered there and the
// goods are handed over there, so each card says in one line who the giver is.
import type { QuestDef } from './quests';

const CHEST_LINE = 'Reward chest: a chest with one piece of gear, rolled for your level.';

export const WEB_QUESTS: QuestDef[] = [
  {
    id: 'q_feathers_opinion',
    kind: 'riddle',
    title: "A Feather's Opinion",
    giver: { person: 'courier', station: 'contracts' },
    found: 'Found at the Contract Board, with Kit Arley',
    zones: [1],
    band: [3, 10],
    offerAt: 1,
    sites: ['gw_lookout'],
    gloss: ["Kit Arley: the town's courier.", CHEST_LINE],
    clue: 'Kit leans. "Tale. Not mine. A carter\'s. He had a feather, stiff, barred like a hedge. It still wanted to be in the air. So he climbed, high as anyone can in the Greenwood. Early. Before the day had warmed. Opened his hand. It chose. Which way? He won\'t say. Find out."',
    nudges: [
      'Bramblekites drop the feather: brown birds of the Greenwood that leave you be until you strike. A hen\'s never wanted the air. One old place in that wood can be climbed. The dial on your screen names the hour before Day.',
      '1 Kite Pinion, up the Old Lookout, at Dawn. The lookout stands in the Greenwood, a short walk outside the walls.',
    ],
    facts: [
      { kind: 'item', v: 'Kite Pinion', via: 'It still wanted to be in the air' },
      { kind: 'place', v: 'The Old Lookout', via: 'high as anyone can in the Greenwood' },
      { kind: 'part', v: 'Dawn', via: 'Before the day had warmed' },
    ],
    steps: [
      {
        text: 'Ask a feather which way it wants to go, as the carter did.',
        sys: 'place',
        goal: { act: 'use', id: 'gw_lookout', n: 1 },
        when: { part: ['Dawn'] },
        where: { site: 'gw_lookout', r: 4 },
        guess: true,
        holding: [{ id: 'kite_pinion', qty: 1 }],
        take: true,
        miss: {
          time: 'The feather lies flat. The carter was up before the day had warmed.',
          items: 'A fine view, and nothing in your hands that wants to be in it. A hen\'s feather would only fall.',
          place: 'The feather only tugs upward. It wants somewhere that can be climbed.',
        },
        mark: 'zone',
      },
    ],
    reward: { gold: 60, xp: [{ skill: 'combat', n: 60 }], chest: { small: true } },
    journal: 'You opened your hand at the top of the Old Lookout, at Dawn, and the feather did not fall. It went north, over the trees, until it was a speck. Kit had you tell it twice, then asked what is north.',
  },
  {
    id: 'q_pot_with_a_lid',
    kind: 'chain',
    title: 'A Pot With a Lid',
    giver: { person: 'innkeeper', station: 'hearth' },
    found: 'Found at the Hearth, with Mother Ressa',
    zones: [0, 1],
    band: [4, 12],
    offerAt: 1,
    needs: { skill: ['kilncraft', 4] },
    gloss: ["Mother Ressa: the innkeeper, who feeds the town.", CHEST_LINE],
    clue: 'Ressa points the spoon at you. "My stewpot has a crack you could post a letter through. Squat pots, heavy lids, steam stays in: four. You have clay to the elbows, so it is you I am asking. And cook something hot while they bake. Nobody works hungry in front of me."',
    nudges: [
      'Red Clay is dug where the bank is cut open beside the water. The Kiln lists a pot with a lid at Kilncraft 4, and the colour of the fire tells you how the batch is doing. Something hot is a stew, or a grilled fish.',
      '16 Red Clay make one batch of Hearth Crocks. Cook 2 Hearthroot Stews, or 2 Grilled Minnows. Then stand by the Hearth with 4 Hearth Crocks and hand them over from this book.',
    ],
    steps: [
      { text: 'Dig 16 Red Clay, where the bank is cut open beside the water.', sys: 'kiln', goal: { act: 'gather', id: 'clay_red', n: 16 }, mark: 'none' },
      { text: 'Fire a batch of Hearth Crocks at the Kiln.', sys: 'kiln', goal: { act: 'craft', id: 'ware_crock', n: 8 }, mark: { station: 'kiln' } },
      { text: 'Cook 2 Hearthroot Stews, or 2 Grilled Minnows.', sys: 'hearth', goal: { any: [{ act: 'cook', id: 'food_rootstew', n: 2 }, { act: 'cook', id: 'food_minnow', n: 2 }] }, mark: { station: 'hearth' } },
      { text: 'Hand Ressa 4 Hearth Crocks.', sys: 'adventurers', goal: { act: 'give', id: 'ware_crock', n: 4, extra: 'innkeeper' }, mark: { station: 'hearth' } },
    ],
    reward: { gold: 110, xp: [{ skill: 'kilncraft', n: 400 }, { skill: 'cooking', n: 120 }], chest: { small: true } },
    journal: 'Four pots, four lids, not a wisp out of any of them. Ressa put the cracked one on the sill with a flower in it. Hilde, in for supper, flicked one of yours with a fingernail, listened, and asked who had fired it.',
  },
  {
    id: 'q_not_even_the_smell',
    kind: 'riddle',
    title: 'Not Even the Smell',
    giver: { person: 'apothecary', station: 'alembic' },
    found: 'Found at the Alembic, with Dorcas Venn',
    zones: [1, 2],
    band: [12, 24],
    needs: { skill: ['kilncraft', 16] },
    sites: ['gw_beetree'],
    gloss: ["Dorcas Venn: the town's apothecary.", CHEST_LINE],
    clue: 'Dorcas opens her book of patients. "My very old one: split, standing, hums. I want one breath of it, for bad sleepers. A cork lets it out again. Take a thing burnt to glass all over. Go at the hour I take my own walk, or in the dark after it. Never by day: they are out."',
    nudges: [
      'The patient is a split oak in the Greenwood, and what hums in it can sting. Dorcas shuts her book when the sky goes red. One flask from the Kiln has a card that boasts about smells: read them all.',
      '1 Glazed Flask, to the Bee Tree, at Dusk or at Night. It is fired at Kilncraft 16 from 4 Pine Resin and 8 Blue Clay, dug by the pool west of Thistledown Croft, just before the fen. 3 Pine Logs carried keep the bees asleep.',
    ],
    facts: [
      { kind: 'place', v: 'The Bee Tree', via: 'split, standing, hums' },
      { kind: 'item', v: 'Glazed Flask', via: 'burnt to glass all over' },
      { kind: 'part', v: 'Dusk', via: 'the hour I take my own walk' },
      { kind: 'part', v: 'Night', via: 'in the dark after it' },
    ],
    steps: [
      {
        text: 'Catch one breath of her patient, in something that will hold it.',
        sys: 'place',
        goal: { act: 'use', id: 'gw_beetree', n: 1 },
        when: { part: ['Dusk', 'Night'] },
        where: { site: 'gw_beetree', r: 4 },
        guess: true,
        holding: [{ id: 'ware_flask_glazed', qty: 1 }],
        take: true,
        miss: {
          time: 'Half of them are out at work. Dorcas said never by day.',
          items: 'One warm breath, and nothing here that would keep it. Dorcas wants glass all over, not a cork.',
          place: 'No breath here to catch. Her patient hums.',
        },
        mark: 'zone',
      },
    ],
    reward: { gold: 240, xp: [{ skill: 'kilncraft', n: 900 }, { skill: 'alchemy', n: 300 }], chest: { small: true, slots: ['ring'] }, keepsake: 'ks_stoppered_hum' },
    journal: 'You held the flask to the split bark and counted a hundred slow breaths. Stoppered, it still hums against your ear. Dorcas poured off a dose and gave you back the rest: once, at bedtime, and never before a watch.',
  },
  {
    id: 'q_held_to_straw',
    kind: 'chain',
    title: 'Held to Straw',
    giver: { person: 'smith', station: 'forge' },
    found: 'Found at the Forge, with Hilde Toll',
    zones: [0, 1, 2],
    band: [28, 38],
    offerAt: 18,
    needs: { quests: ['q_pot_with_a_lid'], skill: ['kilncraft', 22] },
    gloss: ["Hilde Toll: the town's smith.", 'Elite: a named monster with a special trait, tougher than its kin.', 'Smithing: 15 smelts iron, 16 makes the pouches, 22 pours with a crucible. Plain bars count too.', CHEST_LINE],
    clue: 'Hilde flicks one of Ressa\'s crocks and listens. "Honest. Mine must hold iron. Blue clay, brought up to straw and held there. Let the colour wander and two of the ten sound dead. Then pour with them, hit something hard, and bring me three pouches of rivets to judge."',
    nudges: [
      'Blue Clay is dug by the pool west of Thistledown Croft, just before the fen. Once the fire is at straw, throw Pine or Pitchwood each time it starts to sink: Oak leaps past it. Bars and rivets come off the Forge.',
      'Hold straw to the ring: ten pieces is a true batch. A Blue Crucible pours 6 Iron Bars from 8 Iron Ore, so 3 pours do. A Rivet Pouch is 1 Iron Bar and 2 Rough Hide. Hand over 3, with 2 crucibles still in your bags.',
    ],
    steps: [
      { text: 'Hold 16 Blue Clay, dug by the pool west of Thistledown Croft, just before the fen.', sys: 'kiln', goal: { have: 'clay_blue', n: 16 }, mark: 'zone' },
      { text: 'Fire a true batch of Blue Crucibles: all ten. Let the colour wander and it gives eight.', sys: 'kiln', goal: { act: 'craft', id: 'ware_crucible_blue', n: 10, extra: 'true' }, miss: { some: 'Eight, not ten: this fire was not held at straw. Tend it yourself, and once it is there throw Pine or Pitchwood, not Oak.' }, mark: { station: 'kiln' } },
      { text: 'Smelt 18 Iron Bars at the Forge. Keep 2 crucibles for Hilde.', sys: 'forge', goal: { act: 'craft', id: 'bar_iron', n: 18 }, mark: { station: 'forge' } },
      { text: 'Fell an elite, in any land.', sys: 'elites', goal: { act: 'kill', n: 1, extra: 'elite' }, mark: 'none' },
      {
        text: 'Hand Hilde 3 Rivet Pouches, and the 2 Blue Crucibles with them.',
        sys: 'forge',
        goal: { act: 'give', id: 'kit_mend_1', n: 3, extra: 'smith' },
        holding: [{ id: 'ware_crucible_blue', qty: 2 }],
        take: true,
        miss: { items: 'Hilde looks past the rivets for the pots they were poured from. She wants 2, and blue.' },
        mark: { station: 'forge' },
      },
    ],
    reward: { gold: 520, xp: [{ skill: 'kilncraft', n: 1400 }, { skill: 'smithing', n: 1400 }], chest: true },
    journal: 'Hilde flicked the rim of one crucible and listened for longer than was polite. Then she took down her oldest, forty years of slag on it, and hung yours on the nail. "Come back when you can pour stars," she said.',
  },
];

/** The threads, first quest to last: the Questbook tells the next locked quest of each one begun (game/quests.ts `gates`). */
export const WEB_THREADS: readonly (readonly string[])[] = [
  ['q_feathers_opinion'],
  ['q_pot_with_a_lid', 'q_held_to_straw'],
  ['q_not_even_the_smell'],
];
```

## 3. A2: the words round them
```diff
diff --git a/src/data/homestead.ts b/src/data/homestead.ts
index 6da523b5..f95c0bbc 100644
--- a/src/data/homestead.ts
+++ b/src/data/homestead.ts
@@ -176,2 +176,3 @@ export const KEEPSAKES: KeepsakeDef[] = [
   { id: 'ks_horn_button', name: 'The Sixth Button', icon: '🔘', quest: 'q_button_short', how: 'Finish the quest "One Button Short".' },
+  { id: 'ks_stoppered_hum', name: 'The Stoppered Hum', icon: '🍶', quest: 'q_not_even_the_smell', how: 'Finish the quest "Not Even the Smell".' },
 ];
diff --git a/src/data/questchat.ts b/src/data/questchat.ts
index f2bab793..25720f61 100644
--- a/src/data/questchat.ts
+++ b/src/data/questchat.ts
@@ -235,2 +235,55 @@ export const QUEST_BY_ID: Record<string, { claim: string[]; accept?: string[]; n
   },
+  // ---- The three threads (data/questweb.ts) ----
+  q_feathers_opinion: {
+    accept: [
+      '{p} is off to ask a feather for directions. I have followed worse guides',
+      'so {p} heard the carter\'s tale too. nobody ever gets the end of it out of him',
+      'ask it nicely, {p}. a feather remembers who was rude to it',
+    ],
+    claim: [
+      '{p} let a feather go and will not say which way it went. typical',
+      'gz {p}. I would have kept the feather',
+      'the carter\'s tale has an end now, and {p} knows it',
+      'a feather with an opinion, {p}? you should have asked it about prices',
+    ],
+  },
+  q_pot_with_a_lid: {
+    accept: [
+      'clay up to the elbows and in a hurry, {p}? somebody must have asked you nicely',
+      '{p} is firing pots for the Hearth. about time that stew had a lid',
+      'a pot with a lid, {p}. there are harder ways to earn a supper',
+    ],
+    claim: [
+      'the stew stays in the pot these days. that is {p}\'s doing',
+      'gz {p}. a good lid beats a good sword, if you are hungry enough',
+      '{p} fired the new pots at the Hearth. square work, and the lids fit',
+      'first pots, first customer. watch out, {p}, it only gets busier',
+    ],
+  },
+  q_not_even_the_smell: {
+    accept: [
+      '{p} is after something a cork cannot hold. I gave up after the first cork',
+      'an errand for the apothecary, {p}? do exactly what she says, and only as often',
+      'go gently, {p}. her patients do not like to be hurried',
+    ],
+    claim: [
+      '{p} came back with something that hums. I am not asking',
+      'gz {p}. who else would carry a breath across a wood',
+      'the apothecary has something new for bad sleepers. ask {p} how it got there',
+      '{p} has held something to one ear all evening. it must be good',
+    ],
+  },
+  q_held_to_straw: {
+    accept: [
+      '{p} wants a fire that does not wander. good luck, mine all do',
+      'blue clay on your boots, {p}? then it is the smith who is asking',
+      'a whole batch and not one dull piece, {p}? that I would like to see',
+    ],
+    claim: [
+      '{p} held a fire steady from the first log to the ring. the smith went quiet',
+      'gz {p}. iron runs out of those as clean as water',
+      'every one of {p}\'s pots rang the same note. I heard the smith checking',
+      '{p} fires, the forge pours. I would not stand between them',
+    ],
+  },
   rt_sapwake: {
diff --git a/src/data/townlines.ts b/src/data/townlines.ts
index bf3a1634..94dbba15 100644
--- a/src/data/townlines.ts
+++ b/src/data/townlines.ts
@@ -161,2 +161,5 @@ export const LINES = {
     q_old_patient_end: r(1, '', 'All three dressings? Good. For stings, a cold spoon, twice. For pride, nothing.'),
+    /** The three threads (data/questweb.ts): on offer, just claimed. */
+    q_not_even_the_smell_ask: r(1, '', "I need one breath fetched, {player}. One. Don't laugh. I've thought about the dose.", true),
+    q_not_even_the_smell_end: r(1, '', 'One breath, well stoppered. At bedtime, twice a week. Never before a watch.'),
     /** Quests2: on offer. */
@@ -181,2 +184,4 @@ export const LINES = {
     mirewort: r(2, '', "Is that Mirewort, {player}? If ever it's spare, I burn a little. Don't ask."),
+    /** The three threads (data/questweb.ts): done. */
+    q_not_even_the_smell_done: r(2, '', "It still hums, {player}. I hold it to my ear once a day. No more than that. / One hum, then the stopper back. I tell them that twice. It isn't soup.*"),
     /** Quests2: done. */
@@ -204,2 +209,5 @@ export const LINES = {
     q_truer_note_end: r(1, '', "Nobody turned round. Only us two. If you still hear it, {player}, don't tell me."),
+    /** The three threads (data/questweb.ts): on offer, just claimed. */
+    q_held_to_straw_ask: r(1, '', "Somebody fired a pot that rings true, {player}. Hear it? I want a word with you.", true),
+    q_held_to_straw_end: r(1, '', 'Flick the rim. No, listen. That is a pot nobody ever lied to.'),
     /** Quests2: on offer. */
@@ -232,2 +240,4 @@ export const LINES = {
     dusk: r(2, '', 'That was the dusk bell. Tired? Yes. You have a good ear. Leave it there.*'),
+    /** The three threads (data/questweb.ts): done. */
+    q_held_to_straw_done: r(2, '', "Yours is on the nail, {player}. Quiet when it pours. Quiet iron is good iron.* / You can hear a cracked crucible across the street. I don't hear yours."),
     /** Quests2: done. */
@@ -346,2 +356,5 @@ export const LINES = {
     q_no_name_end: r(1, '', "Read it again. The bit about the water. Slower. Good. I've got it by heart now."),
+    /** The three threads (data/questweb.ts): on offer, just claimed. */
+    q_feathers_opinion_ask: r(1, '', "Got a tale. Not mine. A carter's. Got a minute? It's short. Most of it.", true),
+    q_feathers_opinion_end: r(1, '', "North. Over the trees. You're sure? What's north, {player}? Nobody ever says."),
     /** Quests2: on offer. */
@@ -368,2 +381,4 @@ export const LINES = {
     nothing: r(1, '', "You don't need a thing. Strange. Go somewhere anyway."),
+    /** The three threads (data/questweb.ts): done. */
+    q_feathers_opinion_done: r(2, '', "Asked the next carter. Same tale. Same hush at the end. That makes two. And you.* / Your feather went north. I lean that way now. Have you noticed?"),
     /** Quests2: done. */
@@ -395,2 +410,5 @@ export const LINES = {
     q_twenty_three_end: r(1, '', 'Take this hook home, {player}. Put your own cup on it. Then come back here and eat.'),
+    /** The three threads (data/questweb.ts): on offer, just claimed. */
+    q_pot_with_a_lid_ask: r(1, '', "There's clay on your sleeves, {player}. Good. Don't you dare wash it off yet.", true),
+    q_pot_with_a_lid_end: r(1, '', 'Four pots, four lids. Now sit down, {player}, and let somebody feed you for once.'),
     /** Quests2: on offer. */
@@ -423,2 +441,4 @@ export const LINES = {
     chair: r(2, '', "Sit anywhere. Not there. Anywhere else, love, there's plenty."),
+    /** The three threads (data/questweb.ts): done. */
+    q_pot_with_a_lid_done: r(2, '', "Your lids hold, {player}. I lift one and the steam says thank you.* / That cracked pot has a flower in it now. It suits it. Sit, sit."),
     /** Quests2: done. */
```

## 4. A3: a batch of ten
```diff
diff --git a/src/game/kiln.ts b/src/game/kiln.ts
index 115ff883..607714b3 100644
--- a/src/game/kiln.ts
+++ b/src/game/kiln.ts
@@ -288,3 +288,3 @@ export function kilnDraw(g: Game): string {
   g.addXp('kilncraft', ware.xp * (rung ? pieces : KILN_BATCH));
-  g.act('craft', ware.id, pieces);
+  g.act('craft', ware.id, pieces, pieces === KILN_TRUE ? 'true' : undefined);
   g.emit('sfx', 'kilnring');
```

## 5. A4: the seam, the gates, the hand-over
```diff
diff --git a/src/data/quests.ts b/src/data/quests.ts
index d4ba72df..04569d04 100644
--- a/src/data/quests.ts
+++ b/src/data/quests.ts
@@ -9,2 +9,4 @@ import { TOWN_QUESTS } from './questtown';
 import { LAND_QUESTS } from './questlands';
+import { WEB_QUESTS } from './questweb';
+import { whenKiln } from './kilnopen';
 
@@ -24,3 +26,3 @@ export type ActKind =
  * - gather: the material got (a node's yield, a snare's catch). craft / cook / brew / carve: the material or gear base
- *   made (n = how many; carve: a talisman from the Trophy Lodge, extra 'recarve' for a re-carve).
+ *   made (n = how many; a kiln's batch of ten: extra 'true'; carve: a talisman from the Trophy Lodge, extra 'recarve' for a re-carve).
  * - eat (food) / quaff (a draught or a tonic): the material. plant: the seed; harvest: the crop's material (n = how many).
@@ -70,3 +72,3 @@ export type SysIcon =
   | 'dungeon' | 'enchanting' | 'fishing' | 'mining' | 'forge' | 'combat' | 'talismans' | 'tannery'
-  | 'ruins' | 'rift' | 'factor' | 'croft';
+  | 'ruins' | 'rift' | 'factor' | 'croft' | 'kiln';
 
@@ -77,3 +79,3 @@ export const SYS_ICON: Record<SysIcon, string> = {
   forge: '🔨', combat: '⚔', talismans: '🦴', tannery: '🧵',
-  ruins: '🏺', rift: '🌀', factor: '💰', croft: '🏡',
+  ruins: '🏺', rift: '🌀', factor: '💰', croft: '🏡', kiln: '🔥',
 };
@@ -81,4 +83,4 @@ export const SYS_ICON: Record<SysIcon, string> = {
 /** Who gives the quest (where it starts: Q2 shows "Found at ..."). */
-/** `person`: a resident of the starting town (people.md §9): offered only in a realm where they live. */
-export type Giver = { place: string } | { station: string } | { factor: string } | { tale: true } | { board: true } | { person: PersonId };
+/** `person`: a resident of the starting town (people.md §9): offered only in a realm where they live, or, with a `station`, at that station where nobody does. */
+export type Giver = { place: string } | { station: string } | { factor: string } | { tale: true } | { board: true } | { person: PersonId; station?: string };
 
@@ -1066,2 +1068,4 @@ export const QUESTS: QuestDef[] = [
   ...LAND_QUESTS,
+  // the three threads (data/questweb.ts): they need the Kiln
+  ...whenKiln(WEB_QUESTS),
 ];
diff --git a/src/game/quests.ts b/src/game/quests.ts
index 6fa26899..1cab792c 100644
--- a/src/game/quests.ts
+++ b/src/game/quests.ts
@@ -36,3 +36,3 @@ import { PLACE } from '../data/places';
 import { isNotice, noteSolve, noticeCycle, noticeDef, noticePosted, postedNotices, realmPlace, weekIndex, WEEK_ID } from './notices';
-import { SKILL_BY_ID } from '../data/skills';
+import { SKILL_BY_ID, type SkillId } from '../data/skills';
 import { PERSON, type PersonId } from '../data/townsfolk';
@@ -42,2 +42,3 @@ import { thank } from './townthanks';
 import { newTown } from './townwork';
+import { WEB_THREADS } from '../data/questweb';
 import { BOOK_GOAL, MAX_ACTIVE, NUDGE_AT, QUEST, QUESTS, REALM_CLOSED_QUESTS, REALM_QUEST, ROLE_AWAY, ROLE_LINES, STAND_INS, SYS_ICON, type ActKind, type Choice, type Cond, type QuestDef, type StepDef } from '../data/quests';
@@ -231,3 +232,3 @@ function needsMet(g: Game, def: QuestDef): boolean {
   if (shut(def.id)) return false;
-  if ('person' in def.giver && !residentsTown(g)) return false;
+  if ('person' in def.giver && !def.giver.station && !residentsTown(g)) return false;
   if (n?.choice && g.p.quests?.ch?.[n.choice[0]] !== n.choice[1]) return false;
@@ -260,2 +261,32 @@ export const offer = (g: Game): QuestDef[] => (bookOpen(g) ? [...QUESTS, ...post
 
+/** A thread's next quest, held back by levels alone: whose it is, and the levels still to reach. */
+export interface Gate {
+  id: string;
+  who: string;
+  needs: [SkillId, number][];
+}
+
+/**
+ * The next locked quest of each thread begun (WEB_THREADS): one of its quests is done, or its first waits on a skill the
+ * player has started. A quest held back by anything but levels (a place this realm has not, a goal) is not told.
+ */
+export function gates(g: Game): Gate[] {
+  if (!bookOpen(g)) return [];
+  const done = g.p.quests?.d ?? [];
+  const out: Gate[] = [];
+  for (const ids of WEB_THREADS) {
+    const i = ids.findIndex((id) => !done.includes(id));
+    const def = i < 0 ? undefined : defOf(g, ids[i]);
+    if (!def || !('person' in def.giver) || questStatus(g, def.id) !== 'locked') continue;
+    const skill = def.needs?.skill;
+    if (i === 0 && !(skill && (g.p.xp[skill[0]] ?? 0) > 0)) continue;
+    if (!needsMet(g, { ...def, offerAt: 0, needs: { ...def.needs, skill: undefined } })) continue;
+    const at = def.offerAt ?? def.band[0] - 3;
+    const needs: Gate['needs'] = skill && g.level(skill[0]) < skill[1] ? [skill] : [];
+    if (g.level('combat') < at) needs.push(['combat', at]);
+    out.push({ id: def.id, who: STAND_INS[def.giver.person].name, needs });
+  }
+  return out;
+}
+
 /** Running (or ready to claim) quests. */
@@ -563,3 +594,3 @@ export function onAct(g: Game, kind: ActKind, id: string | undefined, n: number,
       const who = kind === 'talk' ? id : kind === 'give' ? extra : undefined;
-      if (who && Object.hasOwn(PERSON, who)) missBy(g, who as PersonId, qid, st, why);
+      if (who && Object.hasOwn(PERSON, who) && residentsTown(g)) missBy(g, who as PersonId, qid, st, why);
       else g.toast(st.miss?.[why] ?? MISS_DEFAULT[why], '#cfc0a0');
@@ -902,3 +933,3 @@ function giveBlock(g: Game, h: StandInGive): 'far' | 'short' | null {
   const { person } = STAND_INS[h.c.extra!];
-  if (person) {
+  if (person && residentsTown(g)) {
     if (!g.nearSeat(person)) return 'far';
@@ -922,5 +953,8 @@ export function handOverTo(g: Game, qid: string): true | string {
   const { person } = STAND_INS[h.c.extra!];
-  if (why === 'far' && person) return findFirst(person);
+  if (why === 'far' && person && residentsTown(g)) return findFirst(person);
   if (why === 'far') return `${who} waits at the ${standInAt(g, h.c.extra!)?.name ?? 'stockade'}. Go there first.`;
   if (why === 'short') return `${who} is waiting for ${qtyName(h.c.id!, h.want)}.`;
+  // (its hour and its other goods before anything is taken: the act would refuse, and the goods be gone)
+  const miss = missWhy(g, h.st);
+  if (miss) return h.st.miss?.[miss] ?? MISS_DEFAULT[miss];
   removeMat(g.p.inv, h.c.id!, h.want);
```

## 6. A5: "Not yet" in the Questbook
Existing classes only (`sect title`, `q-card`, `q-next dim fs-xs`); not counted in the tab's number, no badge.
```diff
diff --git a/src/ui/questbook.ts b/src/ui/questbook.ts
index 34bdcf02..88556e2c 100644
--- a/src/ui/questbook.ts
+++ b/src/ui/questbook.ts
@@ -15,3 +15,3 @@
 import type { Game } from '../game/game';
-import { STAND_IN, bookOpen, defOf, newOffers, offer, offerSeen, questbookLists, questHud, questView, stepZones, welcomeDue, type QuestView } from '../game/quests';
+import { STAND_IN, bookOpen, defOf, gates, newOffers, offer, offerSeen, questbookLists, questHud, questView, stepZones, welcomeDue, type QuestView } from '../game/quests';
 import { roleNeed } from '../game/needs';
@@ -329,2 +329,3 @@ export function questbookModel(g: Game) {
     available: L.available.map(card),
+    gates: gates(g).map((x) => `${x.who}: ${x.needs.map(([s, n]) => `${SKILL_BY_ID[s].name} ${n}`).join(', ')}`),
     done,
@@ -632,5 +633,6 @@ export function bookHtml(m: QuestbookModel, tab: BookTab, isFolded: (id: string)
   const body = tab === 'notices' ? noticesHtml(m, isFolded) : list ? (list.length ? list.map((c) => cardHtml(c, isFolded(c.id))).join('') : `<div class="q-empty dim">${EMPTY[tab]}</div>`) : journalHtml(m);
+  const gated = tab === 'available' && m.gates.length ? `<div class="sect title">Not yet</div><div class="q-card">${m.gates.map((t) => `<div class="q-next dim fs-xs">${esc(t)}</div>`).join('')}</div>` : '';
   const tally = bookTally(m.active);
   const sub = tally ? `<span class="sub">${tally}</span>` : '';
-  return `<h2 class="title">${BOOK_ICON} Questbook${sub}${close}</h2><div class="q-tabs" role="tablist">${tabs}</div><div class="q-body">${body}</div>`;
+  return `<h2 class="title">${BOOK_ICON} Questbook${sub}${close}</h2><div class="q-tabs" role="tablist">${tabs}</div><div class="q-body">${body}${gated}</div>`;
 }
```

## 7. A6: the plays
Scenarios, each in the solo game and in the realm's town unless said:
1. Threads and needs agree; every giver has a station that stands in solo, and a gloss that opens with their name.
2. Offers: Combat, Kilncraft and the quest before are each enough to refuse. An older resident's quest still never shows in solo.
3. Riddles 1 and 4 **from the card's text alone**: the good, the place and the hours are read out of the hints, compared with the row, then played with real clicks at each hour. Empty hands, every wrong hour and a wrong place are answered with their own line, and nothing is taken.
4. The hen's feather is refused and kept (solo). Quest 4 and `q_old_patient` on one Dusk visit: each takes its own goods (realm).
5. Quest 2 whole: a fired batch, one stew and one fish count together, a trout does not, refused away from Ressa, four taken.
6. Quest 6 whole: 15 lumps are not 16; a batch fed on Oak alone gives eight and does not count; Oak then Pine gives ten and does; a common wolf is no elite; pouches with 0 or 1 crucible are refused and kept.
7. Trained hands: a banked batch counts after ten true firings, not after nine (solo).
8. Gate lines: none, two, one, two again, none, as levels and quests go; under Available only.
9. A save in mid-quest loads where it stood (solo).
```ts
// The three threads (docs/design/quests4.md, quests4-build.md): the four quests of the first release, each played whole
// with the player's own clicks and buttons, in the solo game and in the realm's town; each riddle from what its card says
// alone, with every wrong guess answered; the kiln's ten pieces; and the levels the Questbook tells.
import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { WARE } from '../src/data/kiln';
import { PLACE } from '../src/data/places';
import { QUEST, STAND_INS, type QuestDef } from '../src/data/quests';
import { WEB_QUESTS, WEB_THREADS } from '../src/data/questweb';
import { xpForLevel, type SkillId } from '../src/data/skills';
import { PERSON, type PersonId } from '../src/data/townsfolk';
import { Game } from '../src/game/game';
import { addMat, countMat, removeMat } from '../src/game/inventory';
import { fireAt } from '../src/game/kilnfire';
import { act } from '../src/game/ops';
import { accept, claim, gates, handOverTo, newQuestSave, offer, questStatus, questView, tickQuests } from '../src/game/quests';
import { newGame } from '../src/game/save';
import { bookHtml, questbookModel } from '../src/ui/questbook';
import type { DayPart } from '../src/render/daylight';
import { GOAL_ORDER } from '../src/game/goals';
import { clickPlace, hear, hero, reload, SEED, setPart, standAt } from './questkit';
import { peopled } from './r2live-kit';

const [FEATHER, POT, SMELL, STRAW] = WEB_QUESTS.map((d) => d.id);
const PARTS: DayPart[] = ['Dawn', 'Day', 'Dusk', 'Night'];
const level = (g: Game, s: SkillId, n: number) => void (g.p.xp[s] = xpForLevel(n));

/** The same player in either world: past the guided goals, these levels, empty bags. */
function solo(cl: number, kiln = 1): Game {
  const g = hero(cl);
  g.p.inv.fill(null);
  g.monsters.length = 0;
  if (kiln > 1) level(g, 'kilncraft', kiln);
  return g;
}
function realm(cl: number, kiln = 1): Game {
  const g = peopled(0);
  g.monsters.length = 0;
  g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
  level(g, 'combat', cl);
  g.p.inv.fill(null);
  if (kiln > 1) level(g, 'kilncraft', kiln);
  setPart(g, 'Day');
  return g;
}
const WORLDS = [['solo', solo], ['the realm', realm]] as const;

/** Beside whom a step gives to: their person in the realm's town, their station in the solo game. */
function beside(g: Game, who: PersonId) {
  const at = g.chunked ? PERSON[who].bodies.map((b) => g.residentAt(b.key)).find((x) => x) : null;
  if (at) return void ([g.p.x, g.p.y] = [at.x, at.y]);
  const st = g.world.stations.find((s) => s.id === STAND_INS[who].station)!;
  standAt(g, st.x, st.y);
}
/** The click on a named place, wherever it stands (a chunked realm wakes the ground first). */
function visit(g: Game, id: string) {
  if (g.chunked) {
    const p = g.world.placeSpot!(id, true)!;
    [g.p.x, g.p.y] = [p.x + 0.5, p.y + 0.5];
    for (let i = 0; i < 60 && !g.world.places!.some((s) => s.id === id); i++) (g.update(1 / 30), (g.monsters.length = 0));
  }
  clickPlace(g, id);
}
const at = (g: Game, id: string) => g.p.quests!.a[id].s;
const row = (id: string): QuestDef => QUEST[id];

describe('the rows', () => {
  it('one thread each at most, in an order their needs agree with', () => {
    const all = WEB_THREADS.flat();
    expect([...all].sort()).toEqual(WEB_QUESTS.map((d) => d.id).sort());
    for (const ids of WEB_THREADS) ids.forEach((id, i) => expect(row(id).needs?.quests ?? [], id).toEqual(i ? [ids[i - 1]] : []));
  });
  it('each says who the giver is, at a station the giver has in both worlds', () => {
    const g = solo(1);
    for (const d of WEB_QUESTS) {
      const giver = d.giver as { person: PersonId; station: string };
      expect(giver.station, d.id).toBe(PERSON[giver.person].station);
      expect(g.world.stations.some((s) => s.id === giver.station), d.id).toBe(true);
      expect(d.gloss![0].startsWith(`${PERSON[giver.person].name}: `), d.gloss![0]).toBe(true);
    }
  });
});

describe('who is offered them', () => {
  for (const [name, make] of WORLDS)
    it(`${name}: the level, the skill and the quest before, each alone enough to refuse`, () => {
      const g = make(60, 60);
      expect(WEB_QUESTS.map((d) => questStatus(g, d.id))).toEqual(['available', 'available', 'available', 'locked']);
      accept(g, POT);
      g.p.quests!.a[POT].s = row(POT).steps.length;
      expect(claim(g, POT)).toBe(true);
      expect(questStatus(g, STRAW)).toBe('available');
      level(g, 'combat', 17);
      expect(questStatus(g, STRAW)).toBe('locked');
      level(g, 'combat', 18);
      level(g, 'kilncraft', 21);
      expect([STRAW, SMELL].map((id) => questStatus(g, id))).toEqual(['locked', 'available']);
      level(g, 'kilncraft', 15);
      expect(questStatus(g, SMELL)).toBe('locked');
      const low = make(8, 60);
      expect([FEATHER, POT, SMELL].map((id) => questStatus(low, id))).toEqual(['available', 'available', 'locked']);
      expect(offer(make(9, 16)).some((d) => d.id === SMELL)).toBe(true);
    });
  it('an older quest of a resident still waits for the town they live in', () => {
    const g = solo(60, 60);
    for (const id of ['q_no_name', 'q_old_patient', 'q_fair_day', 'q_gate_sticks', 'q_cold_morning']) expect(questStatus(g, id), id).toBe('locked');
  });
});

/** What a riddle's card has said by its second hint: every fact must be found in it, and nothing else is read below. */
const told = (d: QuestDef) => [d.clue!, ...d.nudges!].join(' ');

describe('the riddles, from their cards alone', () => {
  for (const [name, make] of WORLDS)
    for (const id of [FEATHER, SMELL])
      it(`${name}: ${id}, every wrong guess answered, solved at each of its hours`, () => {
        const d = row(id);
        const st = d.steps[0];
        const text = told(d);
        // read off the card, not off the row: the good, the place and the hours it names
        const good = Object.values(MAT).filter((m) => m.name.length > 5 && d.nudges![1].startsWith(`1 ${m.name},`))[0];
        const place = Object.values(PLACE).filter((p) => d.nudges![1].includes(p.name.replace(/^The /, '')))[0];
        const parts = PARTS.filter((p) => d.nudges![1].includes(`at ${p}`));
        expect([good?.id, place?.id, parts]).toEqual([st.holding![0].id, st.where!.site, st.when!.part]);
        for (const f of d.facts!) expect(text.toLowerCase(), f.v).toContain(f.v.toLowerCase().replace(/^the /, ''));
        for (const part of parts) {
          const g = make(24, 24);
          expect(accept(g, id)).toBe(true);
          const heard = hear(g);
          const said = () => heard.splice(0).filter((x) => Object.values(st.miss!).includes(x));
          // the right place and hour, empty hands
          setPart(g, part);
          visit(g, place.id);
          expect(said()).toEqual([st.miss!.items]);
          // the right good at every wrong hour
          addMat(g.p.inv, good.id, 1);
          for (const wrong of PARTS.filter((p) => !parts.includes(p))) {
            setPart(g, wrong);
            visit(g, place.id);
            expect(said(), wrong).toEqual([st.miss!.time]);
          }
          // the right good and hour at a wrong place
          setPart(g, part);
          visit(g, 'gw_cairn');
          expect(said()).toEqual([st.miss!.place]);
          expect([at(g, id), countMat(g.p.inv, good.id)]).toEqual([0, 1]);
          visit(g, place.id);
          expect([questStatus(g, id), countMat(g.p.inv, good.id)]).toEqual(['ready', 0]);
          expect(claim(g, id)).toBe(true);
          expect(questStatus(g, id)).toBe('done');
        }
      });
  it('the hen\'s feather is no answer to the first', () => {
    const g = solo(5);
    accept(g, FEATHER);
    addMat(g.p.inv, 'hen_feather', 3);
    setPart(g, 'Dawn');
    const heard = hear(g);
    visit(g, 'gw_lookout');
    expect(heard).toContain(row(FEATHER).steps[0].miss!.items);
    expect(countMat(g.p.inv, 'hen_feather')).toBe(3);
  });
  it('the flask and the old patient\'s dressing: one visit at Dusk with both ends both, each taking its own', () => {
    const g = realm(24, 24);
    accept(g, SMELL);
    expect(accept(g, 'q_old_patient')).toBe(true);
    addMat(g.p.inv, 'ware_flask_glazed', 1);
    addMat(g.p.inv, 'weaver_silk', 3);
    setPart(g, 'Dusk');
    visit(g, 'gw_beetree');
    expect([at(g, SMELL), at(g, 'q_old_patient'), countMat(g.p.inv, 'ware_flask_glazed'), countMat(g.p.inv, 'weaver_silk')]).toEqual([1, 1, 0, 0]);
  });
});

/**
 * A batch set, fed and drawn by the kiln's own ops, a log each time the fire is low or sinking, as the hint says.
 * `steady`: Oak up to the colour and Pine to hold it there; else Oak alone, which leaps past straw.
 */
function fire(g: Game, ware: string, steady: boolean) {
  const st = g.world.stations.find((s) => s.id === 'kiln') ?? g.world.station('yard');
  standAt(g, st.x, st.y);
  addMat(g.p.inv, 'log_oak', 30);
  addMat(g.p.inv, 'log_pine', 30);
  expect(act(g, 'kilnSet', ware)).toBe('ok');
  for (let i = 0; i < 4000; i++) {
    const f = fireAt(g.p.kiln!, WARE[ware], g.level('kilncraft'), g.now);
    if (f.done) break;
    if (!f.burning && (f.cue === 'low' || f.cue === 'sinking')) expect(act(g, 'kilnFeed', steady && f.held ? 'log_pine' : 'log_oak')).toBe('ok');
    g.p.hp = g.stats.maxHp;
    for (let k = 0; k < 10; k++) g.update(0.1);
  }
  for (const id of ['log_oak', 'log_pine']) removeMat(g.p.inv, id, countMat(g.p.inv, id));
  const had = countMat(g.p.inv, ware);
  expect(act(g, 'kilnDraw')).toBe('ok');
  return countMat(g.p.inv, ware) - had;
}

describe('the chains, step by step', () => {
  for (const [name, make] of WORLDS) {
    it(`${name}: A Pot With a Lid`, () => {
      const g = make(3, 4);
      expect(accept(g, POT)).toBe(true);
      addMat(g.p.inv, 'clay_red', 16);
      for (let i = 0; i < 16; i++) g.act('gather', 'clay_red', 1);
      expect(at(g, POT)).toBe(1);
      expect(fire(g, 'ware_crock', false)).toBeGreaterThanOrEqual(8);
      expect(at(g, POT)).toBe(2);
      // a stew and a fish are one count, whatever the mix
      g.act('cook', 'food_rootstew', 1);
      g.act('cook', 'food_trout', 1);
      expect(at(g, POT)).toBe(2);
      g.act('cook', 'food_minnow', 1);
      expect(at(g, POT)).toBe(3);
      const far = g.world.stations.find((s) => s.id === 'market')!;
      standAt(g, far.x + 9, far.y + 9);
      expect(handOverTo(g, POT)).toMatch(/Ressa/);
      beside(g, 'innkeeper');
      expect(questView(g, POT)!.handOver).toBe('Hand 4 Hearth Crocks to Ressa');
      const had = countMat(g.p.inv, 'ware_crock');
      expect(handOverTo(g, POT)).toBe(true);
      expect([questStatus(g, POT), countMat(g.p.inv, 'ware_crock')]).toEqual(['ready', had - 4]);
      expect(claim(g, POT)).toBe(true);
    });

    it(`${name}: Held to Straw: a batch that wandered does not count, a true one does; Hilde wants both her goods`, () => {
      const g = make(30, 22);
      g.p.quests = { ...newQuestSave(), d: [POT] };
      expect(accept(g, STRAW)).toBe(true);
      addMat(g.p.inv, 'clay_blue', 15);
      tickQuests(g);
      expect(at(g, STRAW)).toBe(0);
      addMat(g.p.inv, 'clay_blue', 1);
      tickQuests(g);
      expect(at(g, STRAW)).toBe(1);
      expect(fire(g, 'ware_crucible_blue', false)).toBe(8);
      expect(at(g, STRAW)).toBe(1);
      addMat(g.p.inv, 'clay_blue', 16);
      expect(fire(g, 'ware_crucible_blue', true)).toBe(10);
      expect(at(g, STRAW)).toBe(2);
      for (let i = 0; i < 3; i++) g.act('craft', 'bar_iron', 6);
      expect(at(g, STRAW)).toBe(3);
      g.act('kill', 'wolf', 1);
      expect(at(g, STRAW)).toBe(3);
      g.act('kill', 'wolf', 1, 'elite');
      expect(at(g, STRAW)).toBe(4);
      // three pouches and no crucible, then one crucible: nothing is taken, and she says what is missing
      removeMat(g.p.inv, 'ware_crucible_blue', countMat(g.p.inv, 'ware_crucible_blue'));
      addMat(g.p.inv, 'kit_mend_1', 3);
      beside(g, 'smith');
      for (const n of [0, 1]) {
        addMat(g.p.inv, 'ware_crucible_blue', n);
        expect(handOverTo(g, STRAW), `${n} crucibles`).toBe(row(STRAW).steps[4].miss!.items);
        expect([at(g, STRAW), countMat(g.p.inv, 'kit_mend_1')], `${n} crucibles`).toEqual([4, 3]);
      }
      addMat(g.p.inv, 'ware_crucible_blue', 1);
      expect(handOverTo(g, STRAW)).toBe(true);
      expect([questStatus(g, STRAW), countMat(g.p.inv, 'kit_mend_1'), countMat(g.p.inv, 'ware_crucible_blue')]).toEqual(['ready', 0, 0]);
      expect(claim(g, STRAW)).toBe(true);
    });
  }
  it('trained hands: a banked batch of ten counts as true, a banked batch of eight does not', () => {
    for (const [hands, step] of [[9, 1], [10, 2]]) {
      const g = solo(30, 22);
      g.p.quests = { ...newQuestSave(), d: [POT] };
      accept(g, STRAW);
      addMat(g.p.inv, 'clay_blue', 16);
      addMat(g.p.inv, 'log_pine', 8);
      tickQuests(g);
      const yard = g.world.station('yard');
      standAt(g, yard.x, yard.y);
      expect(act(g, 'kilnBank', 'ware_crucible_blue')).toBe('ok');
      g.p.kiln!.t = { ware_crucible_blue: hands };
      g.s.time += 300;
      expect(act(g, 'kilnDraw')).toBe('ok');
      expect(at(g, STRAW), `${hands} true batches before`).toBe(step);
    }
  });
});

describe('the levels the Questbook tells', () => {
  const lines = (g: Game) => questbookModel(g).gates;
  for (const [name, make] of WORLDS)
    it(`${name}: one line for each thread begun, gone once its quest is on offer`, () => {
      const g = make(5);
      expect(lines(g)).toEqual([]);
      g.p.xp.kilncraft = 10; // one lump of clay
      expect(lines(g)).toEqual(['Ressa: Kilncraft 4', 'Dorcas: Kilncraft 16, Combat 9']);
      level(g, 'kilncraft', 4);
      level(g, 'combat', 9);
      expect(lines(g)).toEqual(['Dorcas: Kilncraft 16']);
      accept(g, POT);
      expect(gates(g).map((x) => x.id)).toEqual([SMELL]);
      g.p.quests!.a[POT].s = row(POT).steps.length;
      claim(g, POT);
      expect(lines(g)).toEqual(['Hilde: Kilncraft 22, Combat 18', 'Dorcas: Kilncraft 16']);
      level(g, 'kilncraft', 22);
      level(g, 'combat', 18);
      expect(lines(g)).toEqual([]);
    });
  it('stands under Available alone, an empty list or not; nothing before the book opens', () => {
    const g = solo(5);
    g.p.xp.kilncraft = 10;
    g.p.quests = { ...newQuestSave(), w: 1 };
    const m = questbookModel(g);
    expect(bookHtml(m, 'available', () => null)).toContain('Ressa: Kilncraft 4');
    expect(bookHtml({ ...m, available: [] }, 'available', () => true)).toContain('Ressa: Kilncraft 4');
    for (const tab of ['active', 'done', 'journal', 'notices'] as const) expect(bookHtml(m, tab, () => null), tab).not.toContain('Kilncraft 4');
    const young = new Game(newGame('Y', SEED), SEED);
    young.p.xp.kilncraft = 10;
    expect(gates(young)).toEqual([]);
  });
});

describe('saves', () => {
  it('a run of each, saved and loaded, stands where it stood', () => {
    const g = solo(30, 22);
    for (const id of [FEATHER, POT, SMELL]) accept(g, id);
    g.act('gather', 'clay_red', 7);
    const b = reload(g);
    expect(b.p.quests!.a).toEqual(g.p.quests!.a);
    expect(questView(b, POT)).toMatchObject({ have: 7, need: 16, status: 'active' });
  });
});
```

## 8. A7: older lists
Tests that name every quest, giver or line exactly. Only these lines change; any other red test is reported, not edited.
```diff
diff --git a/tests/qa_q11a.test.ts b/tests/qa_q11a.test.ts
index 1103d1d4..04af5c2e 100644
--- a/tests/qa_q11a.test.ts
+++ b/tests/qa_q11a.test.ts
@@ -107,3 +107,3 @@ describe('old and damaged saves', () => {
     const notices = postedNotices(b).map((d) => d.id);
-    expect(offer(b).map((d) => d.id).filter((id) => !notices.includes(id))).toEqual([Q1, Q2, 'q_looping_hand', 'q_door_below', 'q_laid_table']);
+    expect(offer(b).map((d) => d.id).filter((id) => !notices.includes(id))).toEqual([Q1, Q2, 'q_looping_hand', 'q_door_below', 'q_laid_table', 'q_feathers_opinion']);
     expect(b.p.quests!.pity).toBe(2);
diff --git a/tests/questbook.test.ts b/tests/questbook.test.ts
index 15d58efa..76207ec1 100644
--- a/tests/questbook.test.ts
+++ b/tests/questbook.test.ts
@@ -161,3 +161,3 @@ describe('questbook: the cards', () => {
     g.p.xp.combat = 0;
-    expect(questbookModel(g).available.map((c) => c.id)).toEqual([C4]);
+    expect(questbookModel(g).available.map((c) => c.id)).toEqual([C4, 'q_feathers_opinion']);
   });
@@ -168,3 +168,3 @@ describe('questbook: the cards', () => {
     expect(freshRiddle(g)?.id).toBe(R1);
-    questOp(g, 'questSeen', [R1]);
+    questOp(g, 'questSeen', [R1, 'q_feathers_opinion']);
     expect(freshRiddle(g)).toBeNull();
diff --git a/tests/questlines.test.ts b/tests/questlines.test.ts
index 6b731e7d..703c9db6 100644
--- a/tests/questlines.test.ts
+++ b/tests/questlines.test.ts
@@ -6,2 +6,3 @@ import { hash2 } from '../src/core/rng';
 import { QUEST, QUESTS, REALM_QUEST, type QuestDef } from '../src/data/quests';
+import { WEB_QUESTS } from '../src/data/questweb';
 import { LINES, type Bank } from '../src/data/townlines';
@@ -43,5 +44,6 @@ const before = { list: [...QUESTS], one: new Map<string, [QuestDef | undefined,
 beforeAll(() => {
+  // (without the threads' quests, which the same people offer: tests/questweb.test.ts)
   const all = [...MADE, PLAIN];
   // (first in the list: a resident offers theirs before any other of their own)
-  QUESTS.splice(0, QUESTS.length, ...all, ...before.list.filter((d) => !all.some((x) => x.id === d.id)));
+  QUESTS.splice(0, QUESTS.length, ...all, ...before.list.filter((d) => ![...all, ...WEB_QUESTS].some((x) => x.id === d.id)));
   for (const d of all) {
diff --git a/tests/questpeople.test.ts b/tests/questpeople.test.ts
index bd4d777c..7780e94e 100644
--- a/tests/questpeople.test.ts
+++ b/tests/questpeople.test.ts
@@ -76,3 +76,3 @@ describe('a person as giver', () => {
     expect(questStatus(g, 'q_light_owed')).toBe('available');
-    expect(scrollsOf(g)).toEqual(new Set(['gate_wardens', 'registrar']));
+    expect(scrollsOf(g)).toEqual(new Set(['gate_wardens', 'registrar', 'courier']));
     expect(questFor(g, 'registrar')!.acts).toEqual([{ label: 'Take it on', op: 'questAccept', args: ['q_light_owed'] }]);
@@ -100,5 +100,5 @@ describe('q_light_owed, the worked example', () => {
     const { g, heard, by } = toLinus();
-    expect(scrollsOf(g)).toEqual(new Set(['gate_wardens']));
+    expect(scrollsOf(g)).toEqual(new Set(['gate_wardens', 'courier']));
     // (whoever has something of their own keeps it, and the question is a button more)
-    for (const seat of SEATS) expect(questFor(g, seat)!.acts.at(-1), seat).toEqual({ label: seat === 'gate_wardens' ? 'Ask about A Light Owed' : 'Ask', op: 'townTalk', args: [seat, 'q_light_owed', ''] });
+    for (const seat of SEATS) expect(questFor(g, seat)!.acts.at(-1), seat).toEqual({ label: seat === 'gate_wardens' || seat === 'courier' ? 'Ask about A Light Owed' : 'Ask', op: 'townTalk', args: [seat, 'q_light_owed', ''] });
     expect(questFor(g, 'gate_wardens')).toMatchObject({ acts: [{ op: 'questAccept' }, {}] });
diff --git a/tests/quests.test.ts b/tests/quests.test.ts
index e6fe837a..8ae21dde 100644
--- a/tests/quests.test.ts
+++ b/tests/quests.test.ts
@@ -412,3 +412,4 @@ describe('quests: saves', () => {
     // (B2-14: the residents' quests are offered in their town alone, so no solo book can take them: their own bound is below)
-    const solo = QUESTS.filter((d) => !('person' in d.giver));
+    const solo = QUESTS.filter((d) => !('person' in d.giver) || d.giver.station);
+    g.p.xp.kilncraft = xpForLevel(22);
     for (const d of solo) {
@@ -428,3 +429,3 @@ describe('quests: saves', () => {
     g.p.xp.combat = xpForLevel(60);
-    const town = QUESTS.filter((d) => 'person' in d.giver);
+    const town = QUESTS.filter((d) => 'person' in d.giver && !d.giver.station);
     for (const d of town) {
diff --git a/tests/questtext.test.ts b/tests/questtext.test.ts
index 22479120..703680af 100644
--- a/tests/questtext.test.ts
+++ b/tests/questtext.test.ts
@@ -125,2 +125,4 @@ describe('quest text: every card', () => {
       'q_cold_morning', 'q_what_weir_keeps', 'q_three_clean', 'q_button_short',
+      // (quests4.md, the three threads: data/questweb.ts)
+      'q_feathers_opinion', 'q_pot_with_a_lid', 'q_not_even_the_smell', 'q_held_to_straw',
     ]);
diff --git a/tests/realmfar.test.ts b/tests/realmfar.test.ts
index ce611051..9d806177 100644
--- a/tests/realmfar.test.ts
+++ b/tests/realmfar.test.ts
@@ -62,3 +62,3 @@ describe('the quests of a chunked realm', () => {
     // (quests2.md: and the residents' eight; first-lands.md: and the three first of the people outside the walls)
-    expect(book(atHub('scorchwell'))).toEqual(['q_cold_morning', 'q_drowned_asks', 'q_fair_day', 'q_gate_sticks', 'q_laid_table', 'q_left_over', 'q_light_owed', 'q_looping_hand', 'q_masons_debt', 'q_no_name', 'q_old_patient', 'q_red_hour', 'q_ring_company', 'q_three_answers', 'q_three_clean', 'q_threefold', 'q_tibs_list', 'q_truer_note', 'q_twenty_three', 'q_twice_lost', 'q_what_weir_keeps']);
+    expect(book(atHub('scorchwell'))).toEqual(['q_cold_morning', 'q_drowned_asks', 'q_fair_day', 'q_feathers_opinion', 'q_gate_sticks', 'q_laid_table', 'q_left_over', 'q_light_owed', 'q_looping_hand', 'q_masons_debt', 'q_no_name', 'q_not_even_the_smell', 'q_old_patient', 'q_pot_with_a_lid', 'q_red_hour', 'q_ring_company', 'q_three_answers', 'q_three_clean', 'q_threefold', 'q_tibs_list', 'q_truer_note', 'q_twenty_three', 'q_twice_lost', 'q_what_weir_keeps']);
     const g = atHub('brindlehollow');
diff --git a/tests/townlines.test.ts b/tests/townlines.test.ts
index f481384f..c8ef8dbe 100644
--- a/tests/townlines.test.ts
+++ b/tests/townlines.test.ts
@@ -106,2 +106,4 @@ describe('the banks', () => {
       ['q_twenty_three', 'innkeeper'], ['q_truer_note', 'smith'], ['q_three_answers', 'registrar'], ['q_tibs_list', 'gate_wardens'],
+      // (data/questweb.ts)
+      ['q_feathers_opinion', 'courier'], ['q_pot_with_a_lid', 'innkeeper'], ['q_not_even_the_smell', 'apothecary'], ['q_held_to_straw', 'smith'],
     ];
```

## 9. Acceptance
**Run on the typed release at `31f39002` + §2 to §8** (2026-12-23), to be run again on the branch it is built on:
- `npx --no-install vitest run tests/quest*.test.ts tests/qa_q*.test.ts tests/qa_0434.test.ts tests/qa0431.test.ts tests/town*.test.ts tests/fl-*.test.ts tests/realmfar.test.ts tests/s35b-*.test.ts tests/kiln*.test.ts tests/noticeboard.test.ts tests/longround.test.ts`. The wide run left eight red. Seven were lists of §8 or faults of `questweb.test.ts`; they were mended and their files run again, green.
- **One stays red and is not ours**: `questtown2.test.ts`, `q_truer_note` played ("bought: expected 0 to be 1", line 650). It fails the same way on `31f39002` without a line of this. For the Kilncraft ticket.
- `scripts/simhash.ts`: `8afb551419a895a26d99910edfebb0b6d3598a83`, `--core` `768a89f30c7e0af16990de4f7d2ee6d2a0505727`, the same with and without the release. (They are the Kilncraft branch's own, not v0.230.0's.) The adventurers' lives must not move.
- `npx --no-install tsc --noEmit -p .`: clean on the typed release. Not run again after the last edits (the wording of quest 6's hint 1, and lines of the test files); those files' tests did run.

**Not run**: `npm run build`, the server played live, any screen. The gate lines have been seen as HTML by a test only.

**A player can**, in either world: take each quest from its giver's place, solve 1 and 4 with the card alone, be answered in words on every wrong try, and read in the Questbook what the next quest of a begun thread waits for.

## 10. After QA (2026-12-23)
§2 above has the new rows; these go with them (A4's files).
- **Where Blue Clay is.** On the realm the nearest is at a Trout Run in the Greenwood, 235 tiles east of the town; the fen's are 276 and more. In solo it is by the pool west of Thistledown Croft (`BLUE_BANK` in `src/data/kiln.ts`, on the Kilncraft branch: these words need it); the fen's own is among beasts of 25 and more. `REALM_WORDS` in `src/data/quests.ts` gives the realm its own:
```ts
  // (its nearest blue clay is not the fen's, but beside the trout east of the town)
  q_not_even_the_smell: {
    nudges: [
      'The patient is a split oak in the Greenwood, and what hums in it can sting. Dorcas shuts her book when the sky goes red. One flask from the Kiln has a card that boasts about smells: read them all.',
      '1 Glazed Flask, to the Bee Tree, at Dusk or at Night. It is fired at Kilncraft 16 from 4 Pine Resin and 8 Blue Clay, dug beside a Trout Run in the Greenwood, far east of Brindlehollow. 3 Pine Logs carried keep the bees asleep.',
    ],
  },
  q_held_to_straw: {
    nudges: [
      'Blue Clay is dug beside a Trout Run in the Greenwood, far east of Brindlehollow. Once the fire is at straw, throw Pine or Pitchwood each time it starts to sink: Oak leaps past it. Bars and rivets come off the Forge.',
      'Hold straw to the ring: ten pieces is a true batch. A Blue Crucible pours 6 Iron Bars from 8 Iron Ore, so 3 pours do. A Rivet Pouch is 1 Iron Bar and 2 Rough Hide. Hand over 3, with 2 crucibles still in your bags.',
    ],
    steps: { 0: 'Hold 16 Blue Clay, dug beside a Trout Run in the Greenwood, far east of Brindlehollow.' },
  },
```
- **The Smithing it asks for** (15, 16, 22) is a gloss line of quest 6, shown on the offer.
- **A batch of eight is answered at once.** A `craft` step with an `extra` and a `miss.some` says that line when the ware is made without the `extra`, and its first hint opens there and then (`run.p` moves to the first hint's time: no new saved field). In `onAct`, `src/game/quests.ts`:
```ts
    if (!b) {
      // (the right thing made, but not the way the step asks, as a kiln's batch of eight: told why, and its first hint opens now)
      if (kind === 'craft' && st.miss?.some && leaves(st.goal).some((c) => 'act' in c && c.act === kind && c.id === id && c.extra !== undefined)) {
        g.toast(st.miss.some, '#cfc0a0');
        if (def.nudges && (run.p ?? 0) < NUDGE_AT[0]) (run.p = NUDGE_AT[0]), (changed = true), g.emit('quest', 'nudge', qid);
      }
      stray ??= strayWord(g, st, kind, id);
```
- Plays added to `tests/questweb.test.ts`: the words of each world, the realm's nearest cut against them, and the answer to an Oak-fed batch. §7's listing is the first version: the file on the branch is the one that counts.
