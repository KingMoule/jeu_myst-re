# Quests chapter 3, slice C: final words (Q11c text, 2026-12-21, narrative-designer)

For docs/design/quests3.md §2 (Q5, Q3), §3 (owed uniques), §4 (H1, H14). Every block below is typed **as is**: same quotes, same
order, no word changed. Where these words differ from a draft in quests3.md, these win. Line numbers are those of branch feat/q11c
at 5d52be4. Goals, counts and rewards are the spec's; `mark` values are a proposal the PLAN may change.

## 1. Quest rows (ticket C-W1.1, `src/data/quests.ts`)

Append at the end of `QUESTS`, after `q_looping_hand`: Q5 first, then Q3. They need `RoleDef.eats` (H14) and the `SysIcon` `croft` (§6.2).

### 1a. `q_door_below`
```ts
  {
    id: 'q_door_below',
    kind: 'chain',
    title: 'The Door Below the Door',
    giver: { place: 'ar_forge' },
    found: 'Found at the Banked Forge',
    zones: [2, 3],
    band: [34, 46],
    needs: { goals: ['embers', 'stair', 'outpost'] },
    sites: ['ar_forge', 'forge', 'scorch_factor'],
    gloss: [
      'Ruins: Old-realm ruins stand in the Mirefen and the Ashen Reach. Each gives up one search a day.',
      'Factor: trades in Scorchwell Redoubt, in the Ashen Reach, and only in goods on the board there.',
      'Sigil: a key, broken at the Hollow Stair for one descent. If you fall, the next try needs a new one.',
      'Reward chest: a chest with one piece of gear, rolled for your level.',
    ],
    clue: 'The embers show Edda Coalhand selling a door. Not the wood of it: the way through. Find what is left of the frame, learn what the Reach pays for things, cut the key again, and walk where it opens. Then come back after dark and tell her fire what was behind it.',
    nudges: [
      'A Forge can set a piece of an old doorway into a key, so keep one if the ruins give it up. What the fire likes to be fed is carried by beasts in the same land as the fire, and its card says how it feels in the hand.',
      'The key is a Gloam Sigil. The fire wants 4 Cinder Cores, at Night: beasts of the Ashen Reach drop them, and the factor at Scorchwell sells them.',
    ],
    steps: [
      {
        text: 'Search 2 Old-realm ruins that nobody has picked over today.',
        sys: 'ruins',
        goal: { act: 'search', id: 'ruin', n: 2 },
        mark: 'zone',
      },
      {
        text: 'Sell 6 goods to the factor at the Factor\'s Counter in Scorchwell Redoubt.',
        sys: 'factor',
        goal: { act: 'sell', n: 6, extra: 'factor' },
        mark: { station: 'scorch_factor' },
      },
      {
        text: 'Carve a Gloam Sigil at the Forge, or buy one on the Trading Post.',
        sys: 'forge',
        goal: { any: [{ act: 'craft', id: 'sigil_gloam', n: 1 }, { act: 'buy', id: 'sigil_gloam', n: 1, extra: 'book' }] },
        mark: { station: 'forge' },
      },
      {
        text: 'Break it at the Hollow Stair, and walk 3 floors of the Gloamwell Deeps.',
        sys: 'dungeon',
        goal: { act: 'delve', id: 'gloamwell', n: 3 },
        mark: { spot: 'stair' },
      },
      {
        text: 'After dark, feed the Banked Forge 4 things the Reach\'s beasts leave behind, still warm.',
        sys: 'place',
        goal: { act: 'use', id: 'ar_forge', n: 1 },
        when: { part: ['Night'] },
        where: { site: 'ar_forge', r: 4 },
        holding: [{ id: 'cinder', qty: 4 }],
        take: true,
        miss: {
          time: 'The coals keep their pictures to themselves in this light. This story is one for after dark.',
          items: 'The coals lean toward your pack, then sink. They want four, and every one of them still warm.',
        },
        mark: { spot: 'ar_forge' },
      },
    ],
    reward: { gold: 720, xp: [{ skill: 'smithing', n: 1200 }], chest: { owed: true }, keepsake: 'ks_lintel_rubbing', title: 'Doorwright' },
    journal: 'The coals took all four, and the picture came back: Edda at her anvil, a stranger with a chipped key, and blue light on a stair going down. She never asked what was at the bottom. Now her fire knows.',
  },
```
- **Steps 1 to 4 are plain, step 5 is the riddle.** It names the place and the hour (the card counts down to Night anyway) and holds back the goods.
- **"still warm" is the item card**, word for word: Cinder Core, "Still warm." (`src/data/items.ts:84`). The week's riddle says "a coal that is still
  warm" for the same thing (`src/data/questrites.ts:261`), and goal `beacon` says "a live Cinder Core from the beasts of the Reach" (`src/game/goals.ts:69`).
- **`miss.items` counts and does not name.** It shows for three cores as for none, so it says "four" and stays true for both.
- **No `miss.place`**: a click on the forge is always within reach of it, so the line could never show (slice A dropped Q1's for the same reason).
- The clue adds "Coalhand" and "after dark" to the draft. That Edda sold a way through is new, and nothing in `FORGE_TALE` denies it: "nobody knows what she
  promised them" stays unanswered, and no line here answers it.

### 1b. `q_laid_table`
```ts
  {
    id: 'q_laid_table',
    kind: 'chain',
    title: 'A Table Laid for Strangers',
    giver: { board: true },
    found: 'Found at the Contract Board',
    zones: [0, 1],
    band: [20, 32],
    needs: { goals: ['skep'] },
    sites: ['hearth'],
    gloss: [
      'Gate stall: at your croft. It holds one kind of goods at a time, sold to passers-by at your price.',
      'Gathering: a patron hosts one by the Contract Board now and then. The chat says when.',
      'Need: something an adventurer is short of, posted on the Contract Board.',
      'Reward chest: a chest with one piece of gear, rolled for your level.',
    ],
    clue: 'A notice in a neat hand: "Somebody once meant to lay a table at Thistledown for whoever came by, and never got past the brambles. You have. Grow it, bake it, sell the spare at the gate, do a neighbour a good turn, and keep a plate for whoever asks."',
    nudges: [
      'Bees fill their combs faster beside sown beds, and they carry on while you are away. Nobody stops at a gate for a price they would not pay in town. A neighbour is anyone with a notice up.',
      'A Honeycake takes 2 honeycombs and 1 Moonbarley. Price the stall a little under the Trading Post. With no gathering on, fill any Need on the Contract Board.',
    ],
    steps: [
      {
        text: 'Harvest 6 Moonbarley, from your croft\'s garden or the Tilled Field.',
        sys: 'field',
        goal: { act: 'harvest', id: 'crop_moonbarley', n: 6 },
        mark: { station: 'field' },
      },
      {
        text: 'Take 8 honeycombs from the hive at your croft. Bees work faster beside sown beds.',
        sys: 'croft',
        goal: { act: 'harvest', id: 'honeycomb', n: 8 },
        mark: { station: 'homestead' },
      },
      {
        text: 'Bake 4 Honeycakes at the Hearth: three to give, and one to see if they are any good.',
        sys: 'hearth',
        goal: { act: 'cook', id: 'food_honeycake', n: 4 },
        mark: { station: 'hearth' },
      },
      {
        text: 'Sell 4 crops, combs or eggs from the stall at your croft\'s gate.',
        sys: 'croft',
        goal: { act: 'sell', n: 4, extra: 'stall' },
        mark: { station: 'homestead' },
      },
      {
        text: 'Bring a gift to a patron\'s gathering, or fill an adventurer\'s Need on the Contract Board.',
        sys: 'contracts',
        goal: { any: [{ act: 'give', n: 1, extra: 'gathering' }, { act: 'contract', n: 1, extra: 'need' }] },
        mark: { station: 'contracts' },
      },
      {
        text: 'Share 3 Honeycakes with {guest}, whose Need is pinned to the Contract Board.',
        sys: 'adventurers',
        goal: { any: [{ act: 'give', id: 'food_honeycake', n: 3, extra: 'role' }, { act: 'give', id: 'food_honeycake', n: 3, extra: 'cook' }] },
        role: {
          key: 'guest',
          standIn: 'cook',
          alone: 'Share 3 Honeycakes with the cook at the Hearth, who feeds everybody and sits down last.',
          why: 'a supper in company',
          eats: true,
        },
        mark: { station: 'hearth' },
      },
    ],
    reward: {
      gold: 420,
      xp: [{ skill: 'cultivation', n: 700 }, { skill: 'cooking', n: 500 }],
      chest: true,
      keepsake: 'ks_table_card',
      title: 'Good Neighbour',
    },
    journal: 'Barley from the rows, honey from the hive, a coin box at the gate, and three cakes gone to whoever asked. Thistledown has its table now. The card still says "whoever comes by", and people do.',
  },
```
- **The draft's history is wrong**: it says Thistledown "used to feed whoever came by". The game says it is ground "that someone once meant to farm"
  (`CLAIM_LORE`, `src/data/homestead.ts`). Here somebody *meant* to lay a table.
- **"whoever asks", not "someone you do not know"**: the runner may pick a friend as the guest. The title keeps "Strangers", as the notice's own word.
- **No miss lines**: no step is timed or asks for goods in hand (spec §2 Q3). A full bag, a bare hive and the wrong good on the stall already answer in their own words.
- **Marks**: the spec has "none" on steps 2, 4, 5 and 6. The croft is a station (`homestead`, as goal `kitchen` uses it), and gatherings are held by the
  Contract Board (`src/game/gatherings.ts:343`). On step 6 a guest's Need already moves the marker to the board, so the Hearth shows only for the cook.

### 1c. Hints: when they show
Two each, at 20 and 60 minutes of play with the quest taken, as for riddles. **Errands have no hint clock today**: §6.1. They may arrive on any step, so none
says "this step". Hint 1 names no answer; hint 2 names them.

### 1d. Where each step can be checked
| Quest, step | Words | What the game says, and where |
|---|---|---|
| Q5, 1 | "what is left of the frame" | The step names the ruins; Graven Lintel-Shard: "from the doorway of an older realm" (`src/data/items.ts:161`) |
| Q5, 2 | "only in goods on the board" | `SCORCH_ASH_GOODS`, `SCORCH_TOWN_GOODS` (`src/data/outpost.ts:101`). Cinder Core is the first of them |
| Q5, 3 | "cut the key again"; hint 1, "set a piece of an old doorway" | Recipe "Set a lintel-shard in a gloam sigil" at the Forge (`src/data/recipes.ts:126`); the shard's card says it too |
| Q5, 4 | "walk where it opens" | The sigil's card: "open the Gloamwell Deeps for one descent" (`src/data/items.ts:156`) |
| Q5, 5 | "after dark", "still warm" | The card's countdown to Night; the item card "Still warm." |
| Q5, journal | "blue light" | The Gloamwell's torches (`src/game/dungeon.ts:180`) |
| Q3, 2 | "faster beside sown beds" | Goal `skep` (`src/game/goals.ts:89`), `HIVE_BLOOM` |
| Q3, 3 | 2 honeycombs, 1 Moonbarley | `cook_honeycake` (`src/data/recipes.ts:172`) |
| Q3, 4 | "one kind of goods at a time", the price | `stockStall`, `stallWants` (`src/game/homestead.ts:1144`, `:1185`); the stall's own panel text |
| Q3, 5 | "a patron's gathering" | Announced in the chat; the Contract Board lists the gifts wanted |

### 1e. What the HUD and the chat print from these rows
The HUD has no words of its own: it shows the title, the step's text, the count and "Night in 12 min". Title and step together reach 115 characters at
most, the longest already shipped. At claim, the runner writes:
- `Quest reward: The Door Below the Door (720g, 1200 Smithing xp, {item}, the keepsake Lintel Rubbing, the title Doorwright).`
- `Quest reward: A Table Laid for Strangers (420g, 700 Cultivation xp, 500 Cooking xp, {item}, the keepsake Place Card, the title Good Neighbour).`

### 1f. Before, during, after
| | On the card | On the Journal tab |
|---|---|---|
| Before (on offer) | The clue, the steps as icons, the glosses, the reward | Nothing. Taken or not, a quest writes no page until it is claimed |
| During | The clue, hints as they open, done steps and the current one | Nothing |
| Every step done | `Every step done.` and the claim button (existing words) | Nothing |
| After | The `journal` text | The same text as a page; the title to wear; the keepsake. Q5 never adds a name to "Owed to you", and neither does Q3: no chase item of their own |

## 2. Keepsakes (ticket C-W1.2, `src/data/homestead.ts`)
Append to `KEEPSAKES`:
```ts
  { id: 'ks_lintel_rubbing', name: 'Lintel Rubbing', icon: '🚪', quest: 'q_door_below', how: 'Finish the quest "The Door Below the Door".' },
  { id: 'ks_table_card', name: 'Place Card', icon: '🍯', quest: 'q_laid_table', how: 'Finish the quest "A Table Laid for Strangers".' },
```
No other lore line is owed: neither quest adds a unique, a place or an item, and a keepsake has no lore field. The 11 owed uniques of quests3b-text.md §4b stand.

## 3. Uniques owed, now that two chests pay them (`src/ui/questbook.ts`)

| State | Where | Text |
|---|---|---|
| No quest with a unique claimed yet | Journal | Nothing: the section stays hidden (as today) |
| Some owed | Journal, under the title | `Uniques from quests you have finished, and do not have now. When a reward chest may hold one, its card says so. Other quests' unique chests, and bounties, can turn one up too.` |
| None owed, which is the same as all found | Journal | `Nothing is owed to you: you have every unique your finished quests can pay. If one leaves your hands, it is owed again.` |
| Some owed | Q5's card, reward line | `a reward chest ({n}% chance of a unique owed to you)` (the round's words) |
| Some owed | Q5's card, above the names | `The chest may hold one of these:` then each name with its lore line (the round's block) |
| None owed | Q5's card, reward line | `a reward chest` |
| None owed | Q5's card, under it | `Nothing is owed to you now, so the chest holds a piece of gear rolled for your level.` |
| The chest pays one | Loot line | `. The realm pays what it owed you.` (as today) |

- **"None owed" and "all found" are one state.** `owedUniques` is every unique of the claimed quests, minus those held, so an empty list means the player has them
  all. Today's line ("If a quest's chest comes up without its unique ...") reads as if nothing had been won yet: this one replaces it.
- "leaves your hands" covers sold and lost, and not the vault or the mailbox, which count as held.
- The Long Round's card keeps every word. Q5 takes the same block so that "their cards say so" is true of both.

## 4. Chat lines (ticket C-W1.2, `src/data/questchat.ts`)

The only slot is `{p}`. `accept` lines are for the `quest` event `accept` with that id, `claim` lines for `claim`, nothing else. No line names what the fire is fed,
the sigil or the Stair, or says which way a step was done. Append after `q_looping_hand`, before the notices:
```ts
  q_door_below: {
    accept: [
      '{p} saw something in the banked forge\'s coals and has gone to look for it',
      'a door in the coals, {p}? I only ever see my own supper in there',
      'so Edda sold somebody a way through. {p} wants to know through what',
      'careful, {p}. the old forge never shows anyone the hard half first',
      'if you do find that door, {p}, knock',
    ],
    claim: [
      '{p} found the door, went through it, and came back to tell the fire. gz',
      'whatever Edda sold, {p} has walked it now. well done',
      '{p} knows what was behind that door and will not tell me. fair enough',
      'a door below a door, {p}? I would have stopped at the first one',
      'Edda Coalhand would have liked {p}. she never liked anybody, they say',
    ],
  },
  q_laid_table: {
    accept: [
      '{p} took the notice about the table. I am hungry already',
      'a table for strangers, {p}? I can be a stranger. I have had practice',
      'somebody is laying a table at Thistledown at last, and it is {p}',
      'good of {p} to take that one. half of us live on trail bread',
      '{p} is out to feed people. somebody tell the bees to hurry up',
    ],
    claim: [
      'Thistledown has its table. well done, {p}',
      'gz {p}. that was a lot of honey to spend on other people',
      '{p} fed somebody and never asked where they came from',
      'they will be talking about that supper for a week, {p}',
      'next time I am hungry, {p}, I know whose gate to walk past slowly',
    ],
  },
```
20 lines, 10 for each key. A step done and a miss have no line: §6.5.

## 5. Hooks

### H14, the guest eats (ticket C-W1.4)
New keys of `ROLE_LINES` (`src/data/quests.ts`), used in place of `post`, `thanks` and `used` when `RoleDef.eats` is set. Slots as today: `{p}`, `{goods}` ("3 Honeycakes"),
`{why}` ("a supper in company"), `{at}` ("the Brindlehollow board").
```ts
  /** A role that eats what it is given (RoleDef.eats): the Need posted, the thanks (a whisper), and the plate empty. */
  eatPost: [
    'Pinned a Need at {at}: {goods}, for {why}. I have the coin. What I do not have is an oven.',
    '{goods} wanted, for {why}. My Need is up at {at}, and I will not be fussy.',
    'My Need is up at {at}: {goods}, for {why}. I would bake them myself, but I have met my baking.',
  ],
  eatThanks: [
    '{goods}, {p}? Thank you. I had made my peace with bread and a cold corner.',
    'You are a good neighbour, {p}. {goods}, still sticky, and not one bite missing.',
    'Thank you, {p}. {goods}, and I had planned on nothing at all today.',
  ],
  eaten: [
    '{goods}, gone. {p} brought them, and I am not sorry.',
    'So that was {why}. Thank {p}, and mind the honey on my sleeve.',
    'If {p} asks, I ate slowly. {goods}, and I did not eat slowly.',
  ],
```
| What | Text |
|---|---|
| The guest's deed, in place of "Was given ..." and "Laid ... into ..." | `Shared {goods} with {p}.` |
| The Need on the board (existing shape, from `why`) | `for a supper in company · at the Brindlehollow board · waits for you` |
| Hover note, toast | None new. "Need filled for {name}: +{gold}g" and "You hand 3 Honeycakes to the cook." already say it |

- `eatThanks` goes out when the Need is filled, `eaten` a few seconds later as an open line where the guest stands. Neither says where that is: the player is at the board, the guest may not be.
- The first `eatPost` says "I have the coin" because a filled Need pays from the guest's own purse. The other two do not mention pay.

### H1, the croft's acts (ticket C-W1.3)
Live, nothing new: the harvest and honey floats and `{name} bought {n} {crop} at your gate stall` say it, and the book adds "3/4".
Offline, one new line, after `POST_LINES.away`, only while a running quest's current step counted those sales and is not yet done:
```ts
/** After POST_LINES.away: those sales counted for a quest's step ({quest} its title, {have} of {need}). */
export const POST_AWAY_QUEST = 'Those sales count toward "{quest}": {have} of {need}.';
```
If the sales finished the step, the runner's own "... done." line says so and this one is left out.

### Ruins, after a search (raised at slice B's review; with C-W1.3 or a ticket of its own)
The place is spent for loot, not for a riddle. "back in 5h" says to leave, so say what is gone instead:
| File | Now | Final |
|---|---|---|
| `src/render/renderer.ts:2220`, hover | `Picked over by {by} · back in {h}h` | `Picked over by {by} · new finds in {h}h` |
| same line, no name | `Searched today · back in {h}h` | `Searched today · new finds in {h}h` |
| `src/game/ruins.ts:171`, toast | `Already picked over today by {by}. Come back in {h}h.` | `Already picked over today by {by}. New finds in {h}h.` |
| same line, no name | `You have already searched these ruins today. Come back in {h}h.` | `You have already searched these ruins today. New finds in {h}h.` |

The same words for everybody, riddle or not: a hover that changed for a solver would point at the answer.

## 6. Open words
1. **Hints on an errand.** The clock skips chains (`src/game/quests.ts`, `tickQuests`: `def.kind !== 'chain'`) and the card's "A hint after ..." line is for riddles
   (`src/ui/questbook.ts:207`). Recommendation: key both on `def.nudges`, which only riddles have today, so no shipped quest changes; the line ends "with this errand taken." on a
   chain. If ruled out: drop both `nudges`, and make Q5's step 5 plain, `After dark, give 4 Cinder Cores to the Banked Forge.`
2. **Icon `croft`.** H7 names it but it was not built (`SYS_ICON` has `ruins`, `rift`, `factor`, `tannery`). Recommendation: `croft: '🏡'`, `SYS_NAME` `Your croft`. Fallback: `field`, whose
   hover "Tilled Field" is the wrong place for a hive.
3. **Q5's card cannot say what is owed yet.** `questCard` calls `rewardBits` without the owed count, and the names are drawn for the round only (`withRound`). Without a change the card reads
   "a reward chest" and §3's Journal line is false. Recommendation: give both to any card whose chest has `owed`.
4. **What counts at the stall.** `sell` with `stall` also comes from a barter over the gate stall (`src/game/campbarter.ts:202`), in any goods, and feathers sell there too.
   Recommendation: let them count. The card names the plain way, and nobody is refused for doing more.
5. **A step done, a miss seen nearby.** The ticket lists both as chat events. The reader speaks on `accept` and `claim` only (quests3.md H8), and a miss is a toast with no event.
   Recommendation: keep it so. The guest's three lines already speak at Q3's last step, and a remark on a wrong try would be a hint nobody asked for.
6. **The coals can refuse and accept at once.** If the embers were read earlier that day, the click that ends Q5 also toasts "The coals have shown you all they will today."
   (`src/game/places.ts`, case `forge`), before the act is sent. Recommendation: as slice B's ruling 1, leave that toast out when the click finished a step.
7. **Tests that must follow** (no design change): the id list in `tests/questtext.test.ts`; both new ids in the accept and claim list of `tests/questchap2.test.ts`; the two Journal texts in
   `tests/noticeboard.test.ts:251` and `:256`; the toast in `tests/ruinuse.test.ts:238`.
