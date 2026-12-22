# Quests chapter 3, slice A: final words (Q11a text, 2026-12-21, narrative-designer)

For docs/design/quests3.md §2 (Q1, Q2), §4 (H8, H11, H12, H13). Every block below is typed **as is**: same quotes, same order,
no word changed. Where these words differ from a draft in quests3.md, these win. Line numbers are those of main v0.207.1.

## 1. Quest rows (ticket A2.1, `src/data/quests.ts`)

Append both rows at the end of `QUESTS`, after `q_borrowed_beat`, Q1 first. They need `ActKind` `'raid'` and `SysIcon`
`'tannery'` from the skeleton (H4, H7).

### 1a. `q_smoke_first`
```ts
  // ---- Chapter 3 (Q11; docs/design/quests3.md, words in quests3a-text.md) ----
  {
    id: 'q_smoke_first',
    kind: 'chain',
    title: 'Smoke First',
    giver: { place: 'gw_beetree' },
    found: 'Found at the Bee Tree',
    zones: [0, 1],
    band: [10, 18],
    needs: { goals: ['snare', 'tan'] },
    sites: ['gw_beetree', 'hearth', 'tannery'],
    gloss: [
      'Warren: a burrow out in the wilds where you set a snare. Raiders dig one up now and then.',
      'Road camp: a fire by the road where adventurers spend the night. Click the fire to trade.',
      'Reward chest: a chest with one piece of gear, rolled for your level.',
    ],
    clue: 'A honey-hunter cut SMOKE FIRST into this bark, and he knew why. Raiders had his snares, and old wax has cracked his pouch. Bait a line as he did, cure a hide, stitch something to wear, trade for news at a road fire, then bring his tree a patch.',
    steps: [
      {
        text: 'Make 2 Hearthroot Mash at the Hearth, or buy them on the Trading Post.',
        sys: 'hearth',
        goal: { any: [{ act: 'craft', id: 'bait_rootmash', n: 2 }, { act: 'buy', id: 'bait_rootmash', n: 2, extra: 'book' }] },
        mark: { station: 'hearth' },
      },
      {
        text: 'Snare 8 Thistlehog Quills, snare or buy a Silverspine Quill, or drive raiders off a warren.',
        sys: 'trapping',
        goal: {
          any: [
            { act: 'gather', id: 'trap_quill', n: 8 },
            { act: 'raid', n: 1 },
            { act: 'gather', id: 'trap_silverquill', n: 1 },
            { act: 'buy', id: 'trap_silverquill', n: 1, extra: 'book' },
          ],
        },
        mark: 'none',
      },
      { text: 'Cure 4 Barktan Leather at the Tannery.', sys: 'tannery', goal: { act: 'craft', id: 'leather_barktan', n: 4 }, mark: { station: 'tannery' } },
      {
        text: 'Stitch a leather hood or gloves at the Tannery. Keep one Barktan Leather for the tree.',
        sys: 'tannery',
        goal: { any: [{ act: 'craft', id: 'lth_hood', n: 1 }, { act: 'craft', id: 'lth_gloves', n: 1 }] },
        mark: { station: 'tannery' },
      },
      {
        text: 'After dusk, buy from or sell to a camper at the fire of a lit road camp.',
        sys: 'party',
        goal: { any: [{ act: 'sell', n: 1, extra: 'barter' }, { act: 'buy', n: 1, extra: 'barter' }] },
        mark: 'none',
      },
      {
        text: 'Bring a Barktan Leather to the Bee Tree. Smoke first: carry 3 Pine Logs, or be stung.',
        sys: 'place',
        goal: { act: 'use', id: 'gw_beetree', n: 1 },
        where: { site: 'gw_beetree', r: 4 },
        holding: [{ id: 'leather_barktan', qty: 1 }],
        take: true,
        miss: {
          items: 'The old pouch still gapes at the seam. It wants a patch: one piece of Barktan Leather.',
          place: 'Wrong tree. This one does not hum.',
        },
        mark: { spot: 'gw_beetree' },
      },
    ],
    reward: { gold: 180, xp: [{ skill: 'trapping', n: 300 }, { skill: 'leatherwork', n: 300 }], chest: { chase: 'u_old_wren', odds: 0.03 }, title: 'Smokehand' },
    journal: 'Mash for the line, bark for the hide, a trade by a road fire, and a patch on an old pouch. ASK ME HOW I KNOW, he cut under the rest. You could answer for him now.',
  },
```
Icon of step 5: `party` (its hover word is "Company"), because `market` reads "Trading Post" and `camp` means a hideout.

### 1b. `q_twice_lost`
```ts
  {
    id: 'q_twice_lost',
    kind: 'riddle',
    title: 'The Half-Cut Notch',
    giver: { place: 'mf_lantern' },
    found: 'Found at the Stilt Lantern',
    zones: [2],
    band: [18, 28],
    needs: { goals: ['ferryman', 'lantern'] },
    sites: ['mf_lantern', 'mf_skiff', 'mf_shrine'],
    gloss: ['Reward chest: a chest with one piece of gear, rolled for your level.'],
    clue: 'Scratched under the lamp, in a cramped hand: "The last notch is the ferryman\'s, and only half cut. When the day is new, bring his boat two leaves of what this lamp drinks, and a bite that keeps for ever. Then somebody can finish it."',
    nudges: [
      'The ferryman drew his boat up on the bank and never came back for it. The lamp burns a bitter marsh leaf, and the bite is smoked meat. The dial on your screen has a name for the hour after Night.',
      '2 Mirewort and a Fenland Jerky, to the Ferryman\'s Skiff at Dawn. What you cannot gather or smoke, the Trading Post sells.',
    ],
    facts: [
      { kind: 'place', v: "The Ferryman's Skiff", via: 'his boat' },
      { kind: 'item', v: 'Mirewort', via: 'what this lamp drinks' },
      { kind: 'item', v: 'Fenland Jerky', via: 'a bite that keeps for ever' },
      { kind: 'part', v: 'Dawn', via: 'When the day is new' },
    ],
    steps: [
      {
        text: 'Answer the scratches under the lamp.',
        sys: 'place',
        goal: { act: 'use', id: 'mf_skiff', n: 1 },
        when: { part: ['Dawn'] },
        where: { site: 'mf_skiff', r: 4 },
        holding: [
          { id: 'herb_mirewort', qty: 2 },
          { id: 'food_fenjerky', qty: 1 },
        ],
        take: true,
        miss: {
          time: 'The boat lies heavy in the mud and nothing stirs. It is waiting for a new day.',
          items: 'The boat rocks once and lies still. The scratches ask for two leaves and a bite that keeps.',
          some: 'The boat leans toward the water, then settles. Something is still missing, or there is too little of it.',
          place: 'Nothing here answers. The last notch is the ferryman\'s, and the scratches ask for his boat.',
        },
        mark: 'zone',
      },
    ],
    reward: { gold: 280, chest: { slots: ['feet'], chase: 'u_hearthstride', odds: 0.05 }, title: "Ferryman's Friend" },
    journal: 'Two leaves and a bite, laid on bare boards as the day came up. Out in the fen the old bell rang twice, as it does for the lost, and Hesk\'s last notch is cut clean through.',
  },
```
- `miss.place` is H11's wrong-place answer, for the shrine guess and any other. It names no place, so it is true wherever it shows.
- "two leaves" is new against the draft: the step takes 2 Mirewort, and the draft asked for two without ever saying so.
- `QuestDef.nudges` holds two hints, not three.

### 1c. Where each fact can be checked
| Quest | Words in the clue | Answer | What the game says, and where |
|---|---|---|---|
| Q2 | "his boat" (the ferryman's, named one sentence earlier) | The Ferryman's Skiff | Name on the hover: `src/data/places.ts:56` "The Ferryman's Skiff". The Questbook's Journal tab lists it by name once found (`src/ui/questbook.ts:294`), and goal `ferryman` means it was found. No other named place is a boat |
| Q2 | "what this lamp drinks" | Mirewort | The lit lantern's hover after H12 (§3): "It burns Mirewort", trimmed or not (an omen near the lamp replaces the line while it lasts). Item card, `src/data/items.ts:88`: "A bitter bog leaf that drinks the damp out of the air." |
| Q2 | "two leaves" | 2 of them | The same card calls it a "leaf"; one unit is one leaf |
| Q2 | "a bite that keeps for ever" | Fenland Jerky | Item card, `src/data/items.ts:130`: "Chewy, salty, keeps for ever." No other item's card says it |
| Q2 | "When the day is new" | Dawn | The dial's "Dawn" (`src/render/daylight.ts:84`). The week's riddle uses the phrase for Dawn only (`src/data/questrites.ts:298`) |
| Q1 | "SMOKE FIRST" | Pine Logs at the tree | Tree's hover, `src/render/places.ts:719`: "bring 3 Pine Log for smoke, or get stung". The bark is `src/data/places.ts:168`; the ask quotes it, so nobody has to remember it |
| Q1 | "a patch" | Barktan Leather | Named outright in steps 4 and 6 |

## 2. Chat lines (ticket A2.2, `src/data/questchat.ts`)

The only slot is `{p}`. The type of `QUEST_BY_ID` gains one optional key (skeleton):
```ts
export const QUEST_BY_ID: Record<string, { claim: string[]; accept?: string[]; nudge?: string[] }> = {
```
Append these keys after `q_borrowed_beat`. Each `accept` line is for the `quest` event `accept` with that id, each `claim` line for
`claim` with that id, and nothing else. A set-aside quest taken up again also sends `accept`: no accept line says it is new or
names a step. No claim line names a branch the player may not have taken, or gives a riddle's answer.
```ts
  // ---- Chapter 3 ----
  q_smoke_first: {
    accept: [
      '{p} is out to mend the honey-hunter\'s pouch. about time somebody did',
      'heard {p} took up the bee tree\'s errand. green pine, {p}, and plenty of it',
      'smoke first, {p}. the man cut it into a tree so you would not have to learn it',
      'going back to that bee tree on purpose, {p}? you have my respect',
      '{p} is running errands for a tree now. I have worked for worse',
    ],
    claim: [
      'the honey-hunter\'s pouch has its patch, and {p} cured the leather. nice work',
      'bait, leather, a trade by the fire: {p} put in the old hunter\'s whole day. gz',
      'that bee tree finally got its patch. {p} brought it, stings or no stings',
      '{p} did right by a man who only left us good advice. gz',
      'you smell of bark and wet hide, {p}. wear it proudly',
    ],
  },
  q_twice_lost: {
    accept: [
      '{p} is reading the scratches under the stilt lantern. better eyes than mine',
      'a half-cut notch, and {p} cannot leave it alone. I know the feeling',
      'that count at the stilt lantern has waited long enough. go on, {p}',
      '{p} is puzzling over Hesk\'s tally. slowly, {p}, Hesk did not waste words',
      'if you want help with that lantern, {p}, I only know it is green and a long walk',
    ],
    claim: [
      '{p} finished the count at the stilt lantern. that last notch always bothered me',
      'Hesk can rest. {p} closed the tally',
      'no half notches left at the stilt lantern. well done, {p}',
      'the old bell in the fen rang for {p}, they say. twice',
      '{p} remembered somebody the fen forgot. gz, and I mean it',
    ],
  },
  // ---- Notices (the week's riddle and the season rites, by their notice ids) ----
  rq_week: {
    accept: [
      '{p} took the week\'s riddle. no hints from me, that would spoil it',
      'the board\'s riddle has {p} now. read every word twice',
      'look at {p}, squinting at the week\'s riddle. a place, an hour and a thing, as ever',
      '{p} is on the week\'s riddle. if you know it, keep it to yourself',
      'good luck with the board\'s riddle, {p}. it means exactly what it says',
    ],
    claim: [
      '{p} cracked the board\'s riddle. do not tell me, I am still thinking',
      'the riddle paid out for {p}. so it did have an answer',
      'riddle answered, {p}. the board will have to try harder',
      'gz {p} on the riddle. I would have stood in the wrong place all day',
      '{p} got the riddle\'s gold, fair and square. the next one is mine',
    ],
  },
  rt_sapwake: {
    accept: [
      '{p} took the Sapwake rite. the woods are loud, go and listen',
      'the Sapwake rite, {p}? mind the sap, it never washes out',
      'good of {p} to keep the Sapwake rite. too many of us forget it',
      'the Sapwake asks for small things, {p}, but it does ask',
    ],
    claim: [
      '{p} gave the Sapwake its due. may the sap run sweet',
      '{p} kept the Sapwake rite. the woods notice that sort of thing',
      'sap on your sleeves and a rite well kept, {p}',
      'that is the Sapwake thanked properly. cheers, {p}',
    ],
  },
  rt_cinderwane: {
    accept: [
      '{p} took the Cinderwane rite. warm hills, warm hands, off you go',
      'the Cinderwane rite, {p}? bring gloves, that glass holds its heat',
      'glad to see {p} keep the Cinderwane rite. old fires like good manners',
      'the hills are smoking and {p} has a rite to keep. fitting',
    ],
    claim: [
      '{p} kept the Cinderwane rite. a little warmth goes a long way',
      'the Cinderwane is paid its courtesy, and {p} did the paying',
      'soot on your nose, {p}, and a rite well kept',
      'somebody will be glad of what {p} did for the Cinderwane rite',
    ],
  },
  rt_greyrun: {
    accept: [
      '{p} took the Greyrun rite. if you lose the path in that mist, shout',
      'the Greyrun rite, {p}? go slowly. the mist does',
      'mist up to the knees and {p} has a rite to keep. rather you than me',
      'the mist has a visitor coming. be polite to it, {p}',
    ],
    claim: [
      '{p} kept the Greyrun rite. now go and wring out that cloak',
      'the mist got its due from {p}. it is owed more than people think',
      'the Greyrun rite, done? then the valleys are in good hands, {p}',
      'well kept, {p}. the Greyrun has time for patient people',
    ],
  },
  rt_stillwhite: {
    accept: [
      '{p} took the Stillwhite rite. wear the thick socks',
      'the Stillwhite rite for {p}, then. quiet work for cold fingers',
      'frost on every bough, and {p} has the Stillwhite rite to keep. good',
      'the Stillwhite likes things done quietly, {p}. so do I',
    ],
    claim: [
      '{p} kept the Stillwhite rite. come and thaw out',
      'somebody gave the Stillwhite something for once, and it was {p}',
      'that was a cold errand kept well, {p}',
      '{p} did right by the Stillwhite. the frost has no complaints, and it would say',
    ],
  },
```
62 lines: 10 for Q1, 10 for Q2, 10 for the week's riddle, 8 for each rite. Bounties send `bounty`, not `quest`, and keep their own
lines (`BOUNTY_CLAIM_LINES`).

## 3. Hover, realm line, bell

### H12, the lit lantern (ticket A2.5)
| File | Now | Final |
|---|---|---|
| `src/data/places.ts:66`, `spent` of `mf_lantern` | `'The lantern burns low and steady. Trim it again tomorrow'` | `'It burns Mirewort, low and steady. Trim it again tomorrow'` |
| `src/render/places.ts:710`, the untrimmed line | `"Click to trim the wick for Lampwright's Path"` | `"It burns Mirewort. Click to trim the wick for Lampwright's Path"` |
| `src/game/places.ts:912`, the toast of a second click. **Not in A2.5's file list, see §4.1** | `` `The lantern burns low and steady. Trim it again in ${hoursLeft(g)}h.` `` | `` `The lantern burns its Mirewort low and steady. Trim it again in ${hoursLeft(g)}h.` `` |

### H13, the realm line (ticket A2.6, `src/game/questtalk.ts`)
Said once, as a system line, on the `quest` event `ready` with id `q_twice_lost`. `{p}` is the solver's name, as in the quest chat bank.
```ts
export const BELL_LINE = "Far out in the Mirefen, the Drowned Shrine's bell rings twice, with no hand on it. {p} knows who it is for.";
```
It keeps to the shrine's own words ("twice for the lost", `src/data/places.ts:196`) and gives the riddle's answer to nobody else.

### Brief for the sound-designer
Two slow strokes of a small, old bronze bell, green with age, heard across a mile of still water: the second a little softer, as if it were the answer.
It should feel like someone being let go, not like an alarm or a prize; leave quiet around it, and keep it apart from the shrine's own daily bell.

## 4. Open words
1. **On a phone Q2's Mirewort is not shown.** Touch never sets the hover (`src/ui/touch.ts:100` stops the mouse events), so H12's two
   hover lines reach mouse players only. Change: add `src/game/places.ts` to A2.5 and use the toast in §3. A tap on the lamp, already
   trimmed that day, then says it. Until then, a phone player learns the leaf from hint 1.
2. **Q1's `miss.place` can never show.** H11 answers a wrong place for riddles only, and Q1 is a chain, so "each miss line is reached"
   (§5) fails for it. Change: let H11 cover any step with a `use` at a named place, or drop the line and its check. The lint does not require it.
3. **The rift omen already rings the shrine's bell twice** (`src/data/places.ts:489`, "for the lost"). The realm line names the solver so
   the two read apart. If the cue is ever used for the omen too, the beat is lost: keep it for Q2.
4. **Tests that must follow these words** (no design change):
   - `tests/questtext.test.ts:404` puts 1 of each good in the bags; Q2 takes 2 Mirewort. It must add the step's own `qty` (A3.1).
   - `tests/questchap2.test.ts:137` accepts only ids in `QUESTS`; it must also accept `rq_week` and the `RITES` ids. Its loop at line 121 must read
     `accept` too (slots `['p']`), and the answer check at line 145 must include it. No ticket owns this file yet.
