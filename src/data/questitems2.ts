// Items 2, wave 2 (docs/design/items2.md §3.6): the two quests on the finds and parts of the ash and the snow. Pure data,
// in the shape of data/questweb.ts; the rows stand in QUESTS (data/quests.ts), spread as WEB_QUESTS is, behind the Kiln.
// Ids are content ids: never rename them once released.
import type { QuestDef } from './quests';

const CHEST_LINE = 'Reward chest: a chest with one piece of gear, rolled for your level.';

export const QUEST_ITEMS_2: QuestDef[] = [
  {
    id: 'q_fire_that_keeps',
    kind: 'chain',
    title: 'A Fire That Keeps',
    giver: { person: 'innkeeper', station: 'hearth' },
    found: 'Found at the Hearth, with Mother Ressa',
    zones: [0, 3],
    band: [30, 42],
    offerAt: 30,
    gloss: ["Mother Ressa: keeper of the town's inn.", CHEST_LINE],
    clue: '"There is a room at the back I do not let," says Ressa. "It is cold in there in June. I have tried logs, and I have tried singing. Somebody told me of bricks that do not know the fire is out. And a coal with a temper, to mind them. Bring me those, and I will let the room."',
    nudges: [
      "Cinder Cores and a Slate Block go to the Mason's Yard and come back as bricks. The coal is carried by something on four legs that burns, in the camps of the Ashen Reach.",
      "Press 3 Slow Bricks at the Mason's Yard: 2 Cinder Cores and 1 Slate Block. Kindlehounds carry Hound-Coal. Hand Mother Ressa the bricks, then the coal, at the Hearth.",
    ],
    steps: [
      { text: 'Press 3 Slow Bricks.', sys: 'yard', goal: { act: 'craft', id: 'brick_slow', n: 3 }, mark: { station: 'yard' } },
      { text: 'Take a Hound-Coal from a Kindlehound.', sys: 'combat', goal: { have: 'pt_houndcoal', n: 1 }, mark: 'zone' },
      { text: 'Hand Ressa the 3 Slow Bricks.', sys: 'adventurers', goal: { act: 'give', id: 'brick_slow', n: 3, extra: 'innkeeper' }, mark: { station: 'hearth' } },
      { text: 'Hand Ressa the Hound-Coal.', sys: 'adventurers', goal: { act: 'give', id: 'pt_houndcoal', n: 1, extra: 'innkeeper' }, mark: { station: 'hearth' } },
    ],
    reward: { gold: 620, xp: [{ skill: 'stonewright', n: 1600 }, { skill: 'combat', n: 900 }], chest: true },
    journal: 'The back room is let. The guest is a carter with a bad hip, who asked for one night and is still there. He says something under the hearthstone growls at him when he snores, and that he has never slept so well.',
  },
  {
    // (solo until the snow opens on the realm: data/quests.ts REALM_CLOSED_QUESTS)
    id: 'q_breath_let_go',
    kind: 'chain',
    title: 'A Breath Let Go',
    giver: { person: 'apothecary', station: 'alembic' },
    found: 'Found at the Alembic, with Dorcas Venn',
    zones: [0, 4],
    band: [46, 60],
    offerAt: 46,
    gloss: ["Dorcas Venn: the town's apothecary.", CHEST_LINE],
    clue: 'Dorcas does not look up. "My brother went up the Whitewold in the bad year. They say the cold keeps a last breath, and that wraiths hoard them. I do not need to know whose. Bring one down. And a rimebell that never rang, to hold beside it. I would like it to be quiet."',
    nudges: [
      'Frost Wraiths keep what they took. The flower grows where rimebells grow, one among many: pick on, and it cannot hide for ever.',
      'Take 1 Held Breath from a Frost Wraith and find 1 Mute Bell in the Rimebell Clusters. Hand Dorcas the bell first, then the breath, at the Alembic.',
    ],
    steps: [
      { text: 'Bring down a Held Breath.', sys: 'combat', goal: { have: 'pt_heldbreath', n: 1 }, mark: 'zone' },
      { text: 'Find a Mute Bell among the rimebells.', sys: 'alembic', goal: { have: 'fd_mutebell', n: 1 }, mark: 'zone' },
      { text: 'Hand Dorcas the Mute Bell.', sys: 'adventurers', goal: { act: 'give', id: 'fd_mutebell', n: 1, extra: 'apothecary' }, mark: { station: 'alembic' } },
      { text: 'Hand Dorcas the Held Breath.', sys: 'adventurers', goal: { act: 'give', id: 'pt_heldbreath', n: 1, extra: 'apothecary' }, mark: { station: 'alembic' } },
    ],
    reward: { gold: 1100, xp: [{ skill: 'alchemy', n: 4200 }, { skill: 'combat', n: 2400 }], chest: true, title: 'Breathbearer' },
    journal: 'She opened it by the window. It took no longer than a breath does. The bell did not ring. Dorcas put both hands on the sill for a while, and then she asked whether you had eaten.',
  },
];
