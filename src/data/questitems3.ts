// Items 2, wave 3 (docs/design/items2.md §4.5): the two quests on the trophies and the lures. Pure data, in the shape of
// data/questweb.ts; the rows stand in QUESTS (data/quests.ts), spread as WEB_QUESTS is, behind the Kiln.
// Ids are content ids: never rename them once released.
import type { QuestDef } from './quests';

const CHEST_LINE = 'Reward chest: a chest with one piece of gear, rolled for your level.';

export const QUEST_ITEMS_3: QuestDef[] = [
  {
    id: 'q_captains_plume',
    kind: 'chain',
    title: "The Captain's Plume",
    giver: { person: 'gate_wardens', station: 'contracts' },
    found: 'Found at the Contract Board, with Wilf and Tib',
    zones: [0, 1],
    band: [12, 24],
    offerAt: 12,
    // (the rag's own level: nobody takes a quest whose first step they cannot do)
    needs: { skill: ['leatherwork', 13] },
    gloss: ['Camp leader: the strongest one in a monster camp, by the banner.', "Kit Arley: the town's courier.", CHEST_LINE],
    clue: '"He writes to us," says Wilf. "The Briar Captain. Rude letters, lovely hand." Tib shows one. "And he signs with a feather. We would like the feather. Not to keep. We would like to write back. Make a Scent Rag first, and practise on a proud wolf. He is prouder."',
    nudges: [
      'Briar Hideouts lie in the Greenwood, under a green banner. Take company if you have any. The plume does not always survive the hat, but it will not hide for ever.',
      "At the Tannery, 1 Wolf's Ruff, 1 Thornback Tusk and 1 Dawnpetal make a Scent Rag. Then clear Briar Hideouts until the Captain leaves a Captain's Plume, and hand it to Kit at the Contract Board.",
    ],
    steps: [
      { text: 'Rub up a Scent Rag at the Tannery.', sys: 'tannery', goal: { act: 'craft', id: 'lure_scentrag', n: 1 }, mark: { station: 'tannery' } },
      { text: 'Clear a Briar Hideout in the Greenwood.', sys: 'camp', goal: { act: 'camp', id: 'camp_1', n: 1 }, mark: 'zone' },
      { text: "Take the Captain's Plume from a Briar Captain.", sys: 'combat', goal: { have: 'tr_captainplume', n: 1 }, mark: 'zone' },
      { text: "Hand Kit the Captain's Plume, at the Contract Board.", sys: 'adventurers', goal: { act: 'give', id: 'tr_captainplume', n: 1, extra: 'courier' }, mark: { station: 'contracts' } },
    ],
    reward: { gold: 260, xp: [{ skill: 'combat', n: 700 }, { skill: 'leatherwork', n: 420 }], chest: { small: true } },
    journal: 'The answer was two words long, and it took Wilf and Tib all evening. Kit left it on a stump. In the morning the stump was gone. There has been no letter since, and Tib admits that he misses them.',
  },
  {
    id: 'q_three_for_the_rail',
    kind: 'chain',
    title: 'Three for the Rail',
    giver: { person: 'smith', station: 'forge' },
    found: 'Found at the Forge, with Hilde Toll',
    zones: [0, 2],
    band: [22, 34],
    offerAt: 22,
    // (Hilde's second errand; the bell's own level)
    needs: { quests: ['q_hook_by_the_door'], skill: ['smithing', 26] },
    gloss: ["Hilde Toll: the town's smith.", 'Elite: a stronger beast with a name and a glow.', CHEST_LINE],
    clue: '"Anybody can wait for a proud beast to come by," says Hilde. "My mother called hers. She had a bell with no tongue in it, and three fangs on that rail to show for it. The rail is still up." It is. It is quite bare. "The bell went in with her."',
    nudges: [
      'The bell is cast at the Forge. Something in the camps of the Mirefen swallows the stone that goes in it. Use the bell near an ordinary beast of the fen, and be ready.',
      '1 Iron Bar, 1 Gullet Stone and 1 Dim Essence make a Bog Bell. Mud Gulpers swallow the stones. Use the bell in the Mirefen to call an elite, and beat it: it leaves a Champion Fang. Bring that to Hilde.',
    ],
    steps: [
      { text: 'Cast a Bog Bell at the Forge.', sys: 'forge', goal: { act: 'craft', id: 'lure_bogbell', n: 1 }, mark: { station: 'forge' } },
      // (the called elite's fang is sure while this step is open: game/lures.ts fangSure)
      { text: 'Ring it in the Mirefen, and beat the elite that comes.', sys: 'elites', goal: { act: 'kill', id: 'lured', n: 1 }, mark: 'zone' },
      { text: 'Pick up the Champion Fang it left.', sys: 'combat', goal: { have: 'champion_fang', n: 1 }, mark: 'zone' },
      { text: 'Hand Hilde the Champion Fang, at the Forge.', sys: 'adventurers', goal: { act: 'give', id: 'champion_fang', n: 1, extra: 'smith' }, mark: { station: 'forge' } },
    ],
    reward: { gold: 520, xp: [{ skill: 'smithing', n: 1300 }, { skill: 'combat', n: 900 }], chest: true },
    journal: 'The fang is on the rail. Hilde hung it herself, a little to the left, so there is room. "Two more and it is a set," she said, and went back to hitting something.',
  },
];
