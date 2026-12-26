// The wild's quest (docs/design/wild2.md §4): what the places between two towns are for, at the middle levels. Pure data, in
// the shape of data/questlands.ts; it stands last in QUESTS (data/quests.ts). The realm only: its giver keeps no station,
// and its places (data/wildlands.ts) stand nowhere in the solo world.
// The lamp takes its Pitchwood itself, says by day when Night is, and keeps what came in from its Dawn on at any hour: its
// steps ask for no `holding` and no `when` (first-lands.md §4, the weir's rule).
import type { QuestDef } from './quests';

export const WILD_QUESTS: QuestDef[] = [
  {
    id: 'q_crate_off_gullwick',
    kind: 'chain',
    title: 'The Crate Off Gullwick',
    giver: { person: 'trader' },
    found: 'Found at the Cartmarket, with Sabeth Crane',
    band: [11, 17],
    offerAt: 10,
    needs: { skill: ['logging', 11] },
    sites: ['wl_reeds', 'wl_lamp'],
    zones: [0, 1, 2],
    gloss: ['Reward chest: a chest with one piece of gear, rolled for your level.'],
    clue: '"One crate, lost off Gullwick in a swell. My captain swears it sank. He also swears he was sober. They say the reeds past Sallowmere only sing for what is still afloat. Go and ask. If it floats, I know a lamp that can call it in."',
    steps: [
      {
        text: 'Answer all three calls at the Answering Reeds, on the shore north-east of Sallowmere.',
        sys: 'place',
        goal: { act: 'use', id: 'wl_reeds', n: 1, extra: 'sung' },
        where: { site: 'wl_reeds', r: 6 },
        said: "In what it left on the bank: a slat with Sabeth's mark, wet but whole. The crate is afloat.",
        mark: { spot: 'wl_reeds' },
      },
      {
        text: 'Bring down 5 Whinhares (Lv 4-12) on the heath north-west of Gullwick. Strike once their ears drop.',
        sys: 'combat',
        goal: { act: 'kill', id: 'whinhare', n: 5 },
        mark: { haunt: 'whinhare' },
      },
      {
        text: 'Cut 2 Pitchwood for the lamp. While you cut a pine, choose Pitchwood (Logging 11).',
        sys: 'logging',
        goal: { act: 'gather', id: 'log_pitch', n: 2 },
        mark: { node: 'tree_pine' },
      },
      {
        text: "At Night, light the Wreckers' Lamp, on the shore north-east of Gullwick. It burns 2 Pitchwood.",
        sys: 'place',
        goal: { act: 'use', id: 'wl_lamp', n: 1, extra: 'light' },
        where: { site: 'wl_lamp', r: 6 },
        mark: { spot: 'wl_lamp' },
      },
      {
        text: "Once a Dawn has passed, search the shingle by the Wreckers' Lamp. It keeps until you come.",
        sys: 'place',
        goal: { act: 'use', id: 'wl_lamp', n: 1, extra: 'gather' },
        where: { site: 'wl_lamp', r: 6 },
        said: "Among the flotsam: a crate with Sabeth's mark, its lid still nailed down.",
        mark: { spot: 'wl_lamp' },
      },
    ],
    reward: { gold: 250, xp: [{ skill: 'combat', n: 1100 }, { skill: 'logging', n: 420 }], chest: { small: true, slots: ['offhand'] } },
    journal: 'The sea believed the lamp and gave the crate back. In it were forty lamps, packed in straw, not one cracked. Sabeth sold thirty-nine. The last went to Gullwick for nothing, to hang where there is a harbour.',
  },
];
