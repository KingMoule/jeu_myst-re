# Quests chapter 3, slice B: final words (Q11b text, 2026-12-21, narrative-designer)

For docs/design/quests3.md §2 (Q4, Q6), §3 (owed uniques), §4 (H2, H5, H6, H7, H9, H16). Every block below is typed **as is**:
same quotes, same order, no word changed. Where these words differ from a draft in quests3.md, these win. Line numbers are
those of branch feat/q11b at b2d7e5c. Goals, counts and rewards are the spec's; `mark` values are a proposal the PLAN may change.

## 1. Quest row `q_looping_hand` (ticket B-W1.1, `src/data/quests.ts`)

Append at the end of `QUESTS`, after `q_twice_lost`.
```ts
  {
    id: 'q_looping_hand',
    kind: 'riddle',
    title: 'The Looping Hand',
    giver: { place: 'gw_cairn' },
    found: "Found at the Wayfarer's Cairn",
    zones: [2, 3],
    band: [28, 40],
    needs: { goals: ['cairn', 'embers'] },
    sites: ['gw_cairn'],
    gloss: ['Reward chest: a chest with one piece of gear, rolled for your level.'],
    clue: 'Archivist Pell\'s note, under a stone: "The cairn still beats me, but here is one old line in the same looping hand. \'We cut our names over every door. When the doors are down, bring a piece of one, its letters still sharp, to the pillars that will outlive us, as the day closes.\'"',
    nudges: [
      'An older realm raised pillars, not the standing stones, and a few still stand, broken, in the fen and in the ash. A piece of a doorway turns up beneath them now and then. The dial on your screen has a name for the hour after Day.',
      'A Graven Lintel-Shard, to any Old-realm ruins at Dusk. No shard yet? Search a ruin whenever one is fresh. With this riddle taken, the fourth search finds one at the latest.',
    ],
    facts: [
      { kind: 'item', v: 'Graven Lintel-Shard', via: 'a piece of one, its letters still sharp' },
      { kind: 'place', v: 'Old-realm ruins', via: 'the pillars that will outlive us' },
      { kind: 'part', v: 'Dusk', via: 'as the day closes' },
    ],
    steps: [
      {
        text: 'Answer the old line in Pell\'s note.',
        sys: 'place',
        goal: { act: 'use', id: 'ruin', n: 1 },
        when: { part: ['Dusk'] },
        guess: true,
        holding: [{ id: 'ruin_relic', qty: 1 }],
        take: true,
        miss: {
          time: 'The letters lie flat in this light, and the pillars keep quiet. The line names its hour: as the day closes.',
          items: 'The pillars wait. The line asks for a piece of a door, with the names still sharp on it.',
          place: 'Nothing here answers. The line asks for pillars, the ones that outlived the people who raised them.',
        },
        mark: 'zone',
      },
    ],
    reward: { gold: 460, chest: { slots: ['offhand'], chase: 'u_cairnward', odds: 0.05 }, title: 'Reader of Stones' },
    journal: 'You set a piece of a door down where the doors had stood, as the sky went red. The low light filled its letters one by one. Pell has filed the line, with your name in the margin.',
  },
```
- **`sys` stays `'place'`**, hover word "A place". The new `ruins` icon says "Old-realm ruins", and an offer shows its steps' icons with their
  names (`src/ui/questbook.ts` `aheadOnly`): on this row it would print the answer before the riddle is even taken.
- **Pell has not read the cairn.** The game says nobody in town can (`src/data/places.ts:102`, and again each Stillwhite, `:422`), and the cairn's own
  sentence is kept for a later land (docs/design/map2.md §2.11). So his line comes from elsewhere, "in the same looping hand".
- "When the doors are down" and "will outlive us" are new against the draft: the people who wrote the line were still there to write it.
- No line gives Pell a "he" or a "she": the game never does.

### 1a. Where each fact can be checked
| Words in the clue | Answer | What the game says, and where |
|---|---|---|
| "a piece of one [a door], its letters still sharp" | Graven Lintel-Shard | Item card, `src/data/items.ts:161`: "A carved fragment from the doorway of an older realm, its script still sharp." No other card names a doorway. A player who never held one reads the card in the Trading Post's goods list (`src/ui/ui.ts:1716`, card at `:1748`) |
| "the pillars that will outlive us" | Old-realm ruins | Broken pillars stand at the ruins and nowhere else (`src/game/world.ts:1763`); the hover names them "Old-realm ruins" (`src/render/renderer.ts:2221`). The Trading Post lists the shard under that same heading (`src/ui/ui.ts:1716`), so item and place point at each other. The embers of the Banked Forge, which goal `embers` made the player read, can show "Broken pillars glow in the ash" and which way (`src/data/places.ts:224`) |
| "as the day closes" | Dusk | The dial's "Dusk" (`src/render/daylight.ts:89`). The week's riddle uses the phrase for Dusk only (`src/data/questrites.ts:300`) |
| "the looping hand" (no fact, the setting) | the cairn's script | `src/data/places.ts:102`: "carved in a looping script nobody in town can read" |
| hint 1, "in the fen and in the ash" | the Mirefen, the Ashen Reach | World gen puts up to two ruins in each (`src/game/world.ts:1750`). The card names both lands from the start (`zones`) |
| hint 1, "not the standing stones" | the rings are a wrong guess | A ring answers nothing on this step (nothing is clicked there), so the hint rules it out in words |
| hint 2, "the fourth search finds one at the latest" | H2's guarantee | True only once H2 is built: a find is certain at `dry` 3. **If the number moves in the build, this line moves with it** |

**On a phone** nothing is lost: touch shows no hover, but the Trading Post list carries both names, and a tap on the pillars says "You search the
ruins" or "You have already searched these ruins today" (`src/game/ruins.ts:156`, `:177`).

## 2. The Long Round `rq_round` (ticket B-W1.2, new `src/data/questround.ts`)

One card each week: the clue is `lead` + the road's `clue` + the hand's `clue`, joined by one space; the glosses are the road's, then the
hand's, then `gloss`; the steps are the road's two, then the hand's one; the journal is the road's `journal` + the hand's `journal` + `tail`.
The shape is a proposal, the words are final.
```ts
/** The Long Round (docs/design/quests3.md §2 Q6, words in quests3b-text.md): each week one road and one hand. Pure data. */
import type { SkillId } from './skills';
import { campActId, type StepDef } from './quests';

export interface RoundRow {
  /** Content id (hashed by the week's draw): never rename one once released. */
  id: string;
  /** Short name ("This week: Rime Lair, then Scorchwell"), 18 characters at most. */
  label: string;
  /** Its sentence in the card's clue. */
  clue: string;
  gloss: string[];
  steps: StepDef[];
  journal: string;
  /** The first week it may be drawn in (absent: from the start). */
  since?: number;
}
export interface RoundRoad extends RoundRow {
  /** The skill the round's xp goes to. */
  skill: SkillId;
}

export const ROUND = {
  title: 'The Long Round',
  found: 'Posted on the Contract Board, new each week',
  lead: 'One long road, one good turn.',
  gloss: 'Reward chest: a chest with one piece of gear, rolled for your level.',
  tail: 'The board has another round ready. It always does.',
};

export const ROUND_ROADS: RoundRoad[] = [
  {
    id: 'thorn',
    label: 'Thornwake Barrow',
    skill: 'smithing',
    clue: 'The Thornwake Barrow has fierce wardens and a door of its own. Get its sigil, then walk it deep.',
    gloss: [
      'Sigil: a key, broken at the Hollow Stair for one descent. If you fall, the next try needs a new one.',
      'Checkpoint: every fifth depth you reach. A descent may start from your deepest one.',
    ],
    steps: [
      {
        text: 'Carve a Thornwake Sigil at the Forge, or buy one on the Trading Post.',
        sys: 'forge',
        goal: { any: [{ act: 'craft', id: 'sigil_thorn', n: 1 }, { act: 'buy', id: 'sigil_thorn', n: 1, extra: 'book' }] },
        mark: { station: 'forge' },
      },
      {
        text: 'Break it at the Hollow Stair. Walk 4 floors of the Thornwake Barrow, at depth 10 or deeper.',
        sys: 'dungeon',
        goal: { act: 'delve', id: 'thornwake', n: 4, from: 10 },
        mark: { spot: 'stair' },
      },
    ],
    journal: 'You walked the Thornwake Barrow, and lived to complain about it.',
  },
  {
    id: 'gilt',
    label: 'Gilded Sepulchre',
    skill: 'smithing',
    clue: 'There is gold in the Gilded Sepulchre, and it hits back. Get its sigil, then walk it deep.',
    gloss: [
      'Sigil: a key, broken at the Hollow Stair for one descent. If you fall, the next try needs a new one.',
      'Checkpoint: every fifth depth you reach. A descent may start from your deepest one.',
    ],
    steps: [
      {
        text: 'Carve a Gilded Sigil at the Forge, or buy one on the Trading Post.',
        sys: 'forge',
        goal: { any: [{ act: 'craft', id: 'sigil_gilt', n: 1 }, { act: 'buy', id: 'sigil_gilt', n: 1, extra: 'book' }] },
        mark: { station: 'forge' },
      },
      {
        text: 'Break it at the Hollow Stair. Walk 4 floors of the Gilded Sepulchre, at depth 10 or deeper.',
        sys: 'dungeon',
        goal: { act: 'delve', id: 'gildsepulchre', n: 4, from: 10 },
        mark: { spot: 'stair' },
      },
    ],
    journal: 'You walked the Gilded Sepulchre, and some of it came home in your boots.',
  },
  {
    id: 'rime',
    label: 'Rime Lair',
    skill: 'cooking',
    clue: 'The Whitewold is no place for an empty stomach. Get two Frostgourd Roasts, then clear the Rime Lair twice.',
    gloss: ['Rime Lair: a monster camp in the Whitewold, led by Old Rimeback. Cleared, it fills again in time.'],
    steps: [
      {
        text: 'Cook 2 Frostgourd Roasts at the Hearth, or buy them on the Trading Post.',
        sys: 'hearth',
        goal: { any: [{ act: 'cook', id: 'food_gourdfeast', n: 2 }, { act: 'buy', id: 'food_gourdfeast', n: 2, extra: 'book' }] },
        mark: { station: 'hearth' },
      },
      {
        text: 'Clear a Rime Lair in the Whitewold, twice. The same one will do, once it fills again.',
        sys: 'camp',
        goal: { act: 'camp', id: campActId(4), n: 2 },
        mark: 'zone',
      },
    ],
    journal: 'Old Rimeback lost his lair twice, and you were there both times.',
  },
  {
    id: 'giant',
    label: 'Colossi and Rifts',
    skill: 'alchemy',
    clue: 'Big things are best met with a Thornveil Draught in you. Get two, then help bring down two of the biggest.',
    gloss: [
      'Colossus: a huge beast that wakes in the wilds now and then. Do enough damage to earn a share.',
      'Rift guardian: what comes out of a Rift. Do a fair part of the damage to earn a share.',
    ],
    steps: [
      {
        text: 'Brew 2 Thornveil Draughts at the Alembic, or buy them on the Trading Post.',
        sys: 'alembic',
        goal: { any: [{ act: 'brew', id: 'pot_ward', n: 2 }, { act: 'buy', id: 'pot_ward', n: 2, extra: 'book' }] },
        mark: { station: 'alembic' },
      },
      {
        text: 'Earn a share of 2 great kills: a colossus or a Rift guardian, in any mix.',
        sys: 'worldboss',
        goal: { any: [{ act: 'boss', n: 2 }, { act: 'rift', n: 2 }] },
        mark: 'none',
      },
    ],
    journal: 'Two great things fell, and you had a hand in both.',
  },
];

export const ROUND_HANDS: RoundRow[] = [
  {
    id: 'need',
    label: 'Contract Board',
    clue: 'After that, fill two Needs on the Contract Board. Somebody pinned those up hoping.',
    gloss: ['Need: something an adventurer is short of, posted on the Contract Board.'],
    steps: [
      {
        text: 'Fill 2 adventurers\' Needs on the Contract Board.',
        sys: 'contracts',
        goal: { act: 'contract', n: 2, extra: 'need' },
        mark: { station: 'contracts' },
      },
    ],
    journal: 'Two Needs came down from the Contract Board, filled.',
  },
  {
    id: 'factor',
    label: 'Scorchwell',
    clue: 'After that, sell ten goods to the factor at Scorchwell, which is a long way from everything.',
    gloss: ['Factor: trades at the Factor\'s Counter in Scorchwell Redoubt, and only in goods on the board there.'],
    steps: [
      {
        text: 'Sell 10 goods to the factor at the Factor\'s Counter in Scorchwell Redoubt.',
        sys: 'market',
        goal: { act: 'sell', n: 10, extra: 'factor' },
        mark: { station: 'scorch_factor' },
      },
    ],
    journal: 'Ten more goods sit on the shelves at Scorchwell.',
  },
  {
    id: 'ruins',
    label: 'Old-realm ruins',
    clue: 'After that, search two Old-realm ruins, before somebody else turns them over.',
    gloss: ['Ruins: Old-realm ruins stand in the Mirefen and the Ashen Reach. Each gives up one search a day.'],
    steps: [
      {
        text: 'Search 2 Old-realm ruins that nobody has picked over today.',
        sys: 'ruins',
        goal: { act: 'search', id: 'ruin', n: 2 },
        mark: { zone: [2, 3] },
      },
    ],
    journal: 'Two old ruins were searched, and left nearly as you found them.',
  },
  {
    id: 'wagon',
    label: 'Trade caravan',
    clue: 'After that, guard a trade caravan until it is home. The drovers would call that a good turn.',
    gloss: ['Caravan: a wagon that musters at the town gate. Keep close and fight for it to earn a share.'],
    steps: [
      {
        text: 'Guard a trade caravan and bring it home. One that turns back short does not count.',
        sys: 'caravans',
        goal: { act: 'caravan', n: 1 },
        mark: 'none',
      },
    ],
    journal: 'A wagon came home that might not have.',
  },
];
```
- **No hints, no miss lines**: nothing here is a riddle, and no step is timed or asks for goods in hand (spec §2 Q6). `kind: 'chain'`, so the
  card's kind word is "Errand" and no hint timer runs.
- "in any mix" is what the runner does: branches of the same n share one count (`src/game/quests.ts` `onAct`), so one colossus and one guardian finish it.
- **Xp and claim line**: no new words. `rewardBits` already writes "5000 Smithing xp", and the claim already says "Quest reward: The Long Round (...)".
- The `ruins` gloss names the lands but not the pillars, so it does not solve The Looping Hand for a player who has both.

### 2a. The 16 cards, measured
Clue length with `lead` (limit 280), journal length with `tail` (limit 220):

| | `need` | `factor` | `ruins` | `wagon` |
|---|---|---|---|---|
| `thorn` | 209 / 168 | 219 / 164 | 204 / 179 | 219 / 154 |
| `gilt` | 203 / 176 | 213 / 172 | 198 / 187 | 213 / 162 |
| `rime` | 219 / 168 | 229 / 164 | 214 / 179 | 229 / 154 |
| `giant` | 219 / 154 | 229 / 150 | 214 / 165 | 229 / 140 |

Example (`rime` + `factor`): "One long road, one good turn. The Whitewold is no place for an empty stomach. Get two Frostgourd Roasts, then
clear the Rime Lair twice. After that, sell ten goods to the factor at Scorchwell, which is a long way from everything."

### 2b. Where each fact can be checked
| Words | What the game says, and where |
|---|---|
| Thornwake Sigil, "fierce wardens" | `src/data/items.ts:157`: "wardens are far fiercer"; biome "Thornwake Barrow", `src/game/dungeon.ts:178` |
| Gilded Sigil, "gold ... hits back" | `src/data/items.ts:158`: "creatures strike a fifth harder, but drop twice the gold"; "Gilded Sepulchre", `src/game/dungeon.ts:177` |
| "a new one" after a fall | The sigil is spent at the threshold, `src/game/dungeon.ts:567` |
| "every fifth depth" | `BAND` = 5, `src/game/dungeon.ts:92`; a descent starts at depth 1 or the checkpoint, `:199` |
| Frostgourd Roast, Thornveil Draught | `src/data/items.ts:122`, `:100`; recipes at the Hearth and the Alembic, `src/data/recipes.ts:87`, `:81` |
| Rime Lair, Old Rimeback, "fills again" | `src/data/monsters.ts:271`; `CAMP_RESPAWN`, `src/game/camps.ts` |
| "colossus", "Rift guardian" | Goals `colossus` and `rift`, `src/game/goals.ts:47`, `:46` |
| "only in goods on the board there" | `SCORCH_ASH_GOODS`, `SCORCH_TOWN_GOODS`, `src/data/outpost.ts:101`: 23 goods, none else is bought |
| "musters at the town gate", "turns back short" | `src/game/caravans.ts:475`; a turned wagon sends no act, `:999` |
| "nobody has picked over today" | Hover "Picked over by {name}", `src/render/renderer.ts:2220`; toast, `src/game/ruins.ts:156` |

## 3. Chat lines (ticket B-W1.2, `src/data/questchat.ts`)

The only slot is `{p}`. Same rules as slice A: `accept` lines for the `quest` event `accept` with that id, `claim` lines for `claim`, nothing else.
The Looping Hand's lines name only what its giver shows (the cairn, Pell, the script). The Long Round has one bank for all 16 cards, so no
line names a road or a hand.

Append after `q_twice_lost`, before the notices:
```ts
  q_looping_hand: {
    accept: [
      'a note from Archivist Pell at the cairn, and {p} is the one who bent down to look',
      'that looping hand has beaten everyone I know. your turn, {p}',
      '{p} is moving lips over an old line of Pell\'s. leave them be, it is going well',
      'Archivist Pell never wastes a word, {p}. I would read that note twice',
      'I only ever left a stone at that cairn. {p} came away with homework',
    ],
    claim: [
      '{p} answered a line that had been waiting longer than the town has. gz',
      'Archivist Pell will talk of nothing else for weeks. well done, {p}',
      'so the looping hand does say something. trust {p} to find out what',
      '{p} can read old stones, and I can barely read my own shopping list',
      'one line read, {p}. the cairn is still keeping the rest to itself',
    ],
  },
```
Append after `rq_week`, before `rt_sapwake`:
```ts
  rq_round: {
    accept: [
      '{p} took the long round. pack a second pair of socks',
      'the board\'s long round has {p} now. see you when you are back, then',
      'three jobs on one notice, {p}. the board drives a hard bargain',
      'I read the long round, sat down again, and then {p} took it',
      'somebody has to walk the long round, {p}. good of you to be somebody',
    ],
    claim: [
      '{p} finished the long round. somebody give up the good chair',
      'the long round is done and {p} is still upright. gz',
      'well walked, {p}. the board will have another round up, it always does',
      '{p} did the whole long round and never once complained. not near me, anyway',
      'long round done, {p}? come on then, what was in the chest',
    ],
  },
```
20 lines: 10 for each key, as many a key as slice A's quests.

## 4. Owed uniques (tickets B-W1.5, B-W2.2)

### 4a. The words
| Where | Text |
|---|---|
| Journal tab, section title (under the "realm stirs" line) | `Owed to you` |
| Under the title | `Uniques from quests you have finished, and do not have now. The chest of the Long Round may hold one. The board posts that notice from Combat 46.` |
| Each row | the unique's `name`, then its `lore` on the line below, both read from `src/data/uniques.ts` (never retyped) |
| Empty state | `Nothing is owed to you. If a quest's chest comes up without its unique, the unique is kept in mind here.` |
| Round's card, reward (`rewardBits`), with something owed | `a reward chest ({n}% chance of a unique owed to you)` |
| Round's card, reward, with nothing owed | `a reward chest` (as today) |
| Round's card, above the names | `The chest may hold one of these:` |
| Round's card, with nothing owed | `Nothing is owed to you now, so the chest holds a piece of gear rolled for your level.` |
| The claim's loot line, when the chest pays an owed unique (H5) | `. The realm pays what it owed you.` in place of `. The realm stirs, and settles.` (`src/game/questrewards.ts`, `openChest`) |

Show the Journal section only once a quest with a chase chest has been claimed. Before that the empty state would explain something the player has never met.

### 4b. Every unique the derivation can produce (11)
Quests of `src/data/quests.ts` whose chest has a `chase` or a `chaseBy`, with this slice's row added:

| Unique | Name | Owed by | Lore line (already in the data) |
|---|---|---|---|
| `u_grieving_lantern` | The Grieving Lantern | `q_drowned_asks` | Its flame leans toward whatever has just died, and drinks. |
| `u_bramblecoat` | Bramblecoat | `q_palisade` | Grown, not stitched. It does not like being touched. |
| `u_mournspike` | Mournspike | `q_threefold` | Forged for a funeral that never ended. It still keeps the beat. |
| `u_whisperwillow` | Whisperwillow | `q_threefold` (bow) | Every arrow it looses is followed by a softer one, like a rumour. |
| `u_cobaltbough` | Cobaltbough | `q_threefold` (staff) | Ash wood banded in three metals, quenched in one breath. It still remembers being a blade. |
| `u_fenn_tally` | Fenn's Tally | `q_sleepers_count` | A brother's ring, kept under a stone that moves. Whoever wears it counts their steps home, and gets there. |
| `u_tallow_crown` | Crown of the Tallow King | `q_kiln_letters` | He ruled a kingdom of candles and melted with it. The gold stayed. |
| `u_pale_sliver` | Sliver of the Pale Moon | `q_borrowed_beat` | A shard of cold light that only shines on the dying. |
| `u_old_wren` | Old Wren's Patient Hands | `q_smoke_first` | Old Wren never rushed a root, and the roots remembered. |
| `u_hearthstride` | Hearthstride | `q_twice_lost` | Whoever wore these last was always in a hurry to get home. |
| `u_cairnward` | Cairnward | `q_looping_hand` | Each stone on its face was laid by someone who refused to fall. |

Quests that never owe: `q_bread_bristles`, `q_red_hour` (small chests), `q_ring_company`, `q_masons_debt` (no chase item). The longest lore line is
`u_fenn_tally`'s, two lines on a phone. No lore line gives a quest away: a unique is owed only once its quest is claimed.

## 5. The Notices tab (ticket B-W2.2, `src/ui/questbook.ts`)

`{t}` is a time left: `2d 3h` from a day up, `3h 20m` from an hour up, else `20m`. Today's `hm()` stops at hours: it needs the day form.
A phone text is given where the desktop one can pass 18 characters; "same" means it cannot.

| What | Desktop | Phone |
|---|---|---|
| Tab label | `Notices` | same |
| Line at the top of the tab | `What the board posts for a while. When one goes, another takes its place.` | same (it wraps) |
| Empty state (`EMPTY.notices`) | `Nothing is pinned up right now. Bounties, the week's riddle, the season's rite and the Long Round are posted here.` | same (it wraps) |
| Section, bounties | `Bounties` | same |
| Section, riddle and round | `This week` | same |
| Section, rite | `This season` | same |
| Riddle or round, not taken | `New one in {t}` | same (17 at most) |
| Riddle or round, running, this week's | `Yours until it is done · the board changes in {t}` | `Yours to finish` |
| Riddle or round, running, an earlier week's | `From an earlier week · it still pays` | `It still pays` |
| Riddle or round, claimed this week | `Done this week · next one in {t}` | `Next one in {t}` |
| Rite, not taken | `Leaves with the season, in {t}` | `Leaves in {t}` |
| Rite, running, an earlier season's | `From an earlier season · it still pays` | `It still pays` |
| Rite, claimed this season | `Done this season · next rite in {t}` | `Next one in {t}` |
| Riddle or rite, before the book's first page is done | `Opens after "Bread and Bristles"` | `Not open yet` |
| Round, below Combat 46 | `Opens at Combat 46` | same (18) |
| Round, Combat 46 but goal `stair` not done | `Opens once you have been down the Hollow Stair` | `Not open yet` |
| Round's card, this week's draw | `This week: {road}, then {hand}` (the rows' `label`) | `{road}, then {hand}` on a line of its own |
| Round's card, last seen (H16) | `Last on this road: {name}` | `Last seen: {name}` |
| Round's card, nobody stamped | nothing: the line is left out | nothing |

- **Never "Nobody yet" for the last line**: the stamp is lost on a reload, so that would be false.
- **Level**: `band: [46, 99]` would print "Level 46-99". Print `Level 46+` when the band's top is 99 and its foot is above 1, and `Any level` when it is 1 (the rites, "Level 1-99" today).
- Bounty cards keep their words ("Open · leaves the board in {t}").
- **Welcome page** (`welcomeHtml`), one new line after **Available**: `<li><b>Notices</b>: what comes and goes by the day, the week and the season.</li>`

New `SysIcon` words (H7, `SYS_NAME`), slice B's two: `ruins` "Old-realm ruins", `rift` "Rifts". No step of this slice uses `rift`: the
round's kill step keeps `worldboss`, since one step has one icon.

## 6. Realm lines, toasts, sound
- **H2**: none. A guaranteed find says what a lucky one says ("Under a fallen lintel: a Graven Lintel-Shard!"), and nothing should tell them apart.
- **H6**: none. The week's riddle turns without a realm line, and the round does the same; the book's "New" tag tells the player.
- **H5**: one changed ending, in §4a. **H16**: none (the card only).
- **Sound**: no new cue. Both quests use the ordinary accept, step, ready and claim cues, and the Drowned Shrine's bell stays Q2's alone.

## 7. Open words
1. **A click can say two things at once (H2).** Solving at a ruin already searched today also toasts "You have already searched these ruins today. Come
   back in 5h.", which reads like a refusal on top of "Quest complete". Recommendation: send `use ruin` first, and leave that toast out when it finished a step.
   The same order would keep a first search from solving the riddle with the shard it has just found; the player clicks once more. If the PLAN prefers one click, the words still hold.
2. **The factor step's icon.** `market` reads "Trading Post", which is the wrong counter. Recommendation: a `SysIcon` `factor`, "Factor's Counter" (slice C's Q5 needs it too). Until then `market` stays.
3. **"The chest of the Long Round may hold one"** is true for slice B only. Slice C's `q_door_below` pays owed uniques too: change the §4a line then to
   `Some reward chests may still hold one: their cards say so.`
4. **The Long Round's own chat lines.** The spec says the round "adds no line", which I read as no line about the road or who walks it. The accept and claim
   lines in §3 come from the player's own events, through the slice A reader. If the orchestrator reads it more strictly, drop the `rq_round` key: the general bank then speaks.
5. **Tests that must follow** (no design change):
   - `tests/questtext.test.ts`: `idKnown` must take `use` `ruin`; `placeNames` "Old-realm ruins"; the `guess` check wants a named place (`PLACE`), and the "exactly the facts" check wants `where.site` or `ring`: both need a ruin case, as does the headless driver (H10).
   - `tests/questchap2.test.ts`: the known ids must include `rq_round`, and the list of keys with both banks should gain `q_looping_hand` and `rq_round`.
