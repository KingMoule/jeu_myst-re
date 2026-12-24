// Items 2, wave 1 (docs/design/items2.md §2.6, "Two quests"): the odd ask that asks for the book's goods, as two chains.
// Pure data, in the shape of data/questweb.ts; the rows stand at the end of QUESTS (data/quests.ts), spread as WEB_QUESTS
// is, behind the Kiln. Ids are content ids: never rename them once released.
import type { QuestDef } from './quests';

const CHEST_LINE = 'Reward chest: a chest with one piece of gear, rolled for your level.';

export const QUEST_ITEMS: QuestDef[] = [
  {
    id: 'q_hook_by_the_door',
    kind: 'chain',
    title: 'The Hook by the Door',
    giver: { person: 'smith', station: 'forge' },
    found: 'Found at the Forge, with Hilde Toll',
    zones: [0, 1],
    band: [6, 14],
    offerAt: 6,
    needs: { skill: ['smithing', 9] },
    gloss: ["Hilde Toll: the town's smith.", "Kit Arley: the town's courier.", CHEST_LINE],
    clue: 'Hilde nods at a bare nail by the door. "There was a hook on that. It takes a tusk or a ruff off a beast and leaves it fit to use. You swing, I skin, that was the arrangement, and then my knees went. Make your own. Then find Kit something warm for the neck."',
    nudges: [
      'The tusk comes off a Thornback Boar, once in a while, and tougher boars part with one more often. The flint hides in a Fieldstone Crag. Keep at it: neither can hide for ever.',
      "1 Copper Bar, 1 Thornback Tusk and 1 Heart Flint make a Paring Hook at the Forge. Carry it while you hunt Grey Wolves for a Wolf's Ruff, then stand by the Contract Board and hand it to Kit from this book.",
    ],
    steps: [
      { text: 'Take a Thornback Tusk from a boar.', sys: 'combat', goal: { have: 'pt_boartusk', n: 1 }, mark: 'zone' },
      { text: 'Find a Heart Flint in a Fieldstone Crag.', sys: 'crag', goal: { have: 'fd_heartflint', n: 1 }, mark: 'zone' },
      { text: 'Forge a Paring Hook.', sys: 'forge', goal: { act: 'craft', id: 'tool_paringhook', n: 1 }, mark: { station: 'forge' } },
      { text: "Take a Wolf's Ruff, and hand it to Kit.", sys: 'adventurers', goal: { act: 'give', id: 'pt_wolfruff', n: 1, extra: 'courier' }, mark: { station: 'contracts' } },
    ],
    reward: { gold: 90, xp: [{ skill: 'smithing', n: 260 }], chest: { small: true } },
    journal: 'The nail by Hilde\'s door is still bare. She says she likes it that way, it gives people ideas. Kit has not taken the ruff off since, indoors or out, and answers to "wolf".',
  },
  {
    id: 'q_names_in_tin',
    kind: 'chain',
    title: 'Names in Tin',
    giver: { person: 'registrar', station: 'guildhall' },
    found: 'Found at Highside, with Archivist Pell',
    zones: [0, 2],
    band: [19, 29],
    offerAt: 19,
    gloss: ["Archivist Pell: keeper of the town's records.", CHEST_LINE, 'Elite: a stronger beast with a name and a glow.'],
    clue: 'Pell turns a tin tag to the light. "Husks wear these. Somebody scratched a name on each, so that its owner could be sent home, and then nobody was sent. I cannot send them. I can read them out, and cut them where rain will not reach. Four, if you can bear it. And slate."',
    nudges: [
      'Rotting Husks walk the Mirefen, and one in a while still has its tag. An elite is three times as likely to. The slate must be dressed square, which takes Stonewright 15 at the Mason\'s Yard. The Trading Post seldom has any.',
      "Gather 4 Husk's Name-Tins and 2 Slate Blocks. Hand Archivist Pell the blocks first, then the tins, standing where the guilds sign in.",
    ],
    steps: [
      { text: "Bring home 4 Husk's Name-Tins.", sys: 'combat', goal: { have: 'pt_nametin', n: 4 }, mark: 'zone' },
      { text: 'Have 2 Slate Blocks ready to cut.', sys: 'yard', goal: { have: 'blk_slate', n: 2 }, mark: { station: 'yard' } },
      { text: 'Hand Pell the 2 Slate Blocks.', sys: 'adventurers', goal: { act: 'give', id: 'blk_slate', n: 2, extra: 'registrar' }, mark: { station: 'guildhall' } },
      { text: 'Hand Pell the 4 Name-Tins.', sys: 'adventurers', goal: { act: 'give', id: 'pt_nametin', n: 4, extra: 'registrar' }, mark: { station: 'guildhall' } },
    ],
    reward: { gold: 380, xp: [{ skill: 'stonewright', n: 700 }, { skill: 'combat', n: 500 }], chest: true, title: 'Reader of Tins' },
    journal: 'Pell read them out from the top of the stairs, to nobody. By the third name the street had stopped to listen. The fourth had sold ribbons. An old man at the back took off his hat, and put his hand on the slate.',
  },
];
