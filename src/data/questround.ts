/** The Long Round (docs/design/quests3.md §2 Q6, words in quests3b-text.md §2): each week one road and one hand. Pure data. */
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
  /** The first week it may be drawn in. Every row added after the first release needs one, a week still to come. */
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
  {
    id: 'edge',
    label: 'Elites',
    skill: 'stonewright',
    clue: 'Elites have thick hides and long memories. Get two Slate Hones for your blade, then fell three of them.',
    gloss: [
      'Slate Hone: whets your weapon for a while. The edge counts double against elites.',
      'Elite: a monster with a name of its own, stronger than its kin and better paid.',
    ],
    steps: [
      {
        text: "Bind 2 Slate Hones at the Mason's Yard, or buy them on the Trading Post.",
        sys: 'hones',
        goal: { any: [{ act: 'craft', id: 'hone_slate', n: 2 }, { act: 'buy', id: 'hone_slate', n: 2, extra: 'book' }] },
        mark: { station: 'yard' },
      },
      {
        text: 'Fell 3 elites or camp leaders, anywhere in the realm.',
        sys: 'elites',
        goal: { any: [{ act: 'kill', n: 3, extra: 'elite' }, { act: 'kill', n: 3, extra: 'leader' }, { act: 'kill', n: 3, extra: 'regional' }] },
        mark: 'none',
      },
    ],
    journal: 'Three elites fell, and your whetstone is thinner for it.',
    since: 3,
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
        sys: 'factor',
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
  {
    id: 'stone',
    label: "Mason's Yard",
    clue: "After that, lay six blocks on one of the realm's works. Any stone will do, if it is square.",
    gloss: ["Work: a thing the whole realm builds, course by course. Blocks are laid from the Mason's Yard."],
    steps: [
      {
        text: "Lay 6 stone blocks of any kind on the realm's works, from the Mason's Yard.",
        sys: 'works',
        goal: { act: 'lay', n: 6 },
        mark: { station: 'yard' },
      },
    ],
    journal: 'Six more blocks stand where the realm needed them.',
    since: 3,
  },
];
