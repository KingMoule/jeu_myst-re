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
