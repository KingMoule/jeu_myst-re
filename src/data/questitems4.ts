// Items 2, wave 4 (docs/design/items2.md §5.6): the two quests on the steady goods and the motes. Pure data, in the shape
// of data/questweb.ts; the rows stand in QUESTS (data/quests.ts), spread as WEB_QUESTS is, behind the Kiln.
// Ids are content ids: never rename them once released.
import type { QuestDef } from './quests';

const CHEST_LINE = 'Reward chest: a chest with one piece of gear, rolled for your level.';

export const QUEST_ITEMS_4: QuestDef[] = [
  {
    id: 'q_roof_and_ledger',
    kind: 'chain',
    title: 'Lead for the Roof',
    giver: { person: 'registrar', station: 'guildhall' },
    found: 'Found at Highside, with Archivist Pell',
    zones: [0, 2],
    band: [21, 32],
    offerAt: 21,
    // (Pell's second errand: the names were read out first)
    needs: { quests: ['q_names_in_tin'] },
    gloss: ["Archivist Pell: keeper of the town's records.", CHEST_LINE],
    clue: '"A jackdaw has been at the roof," says Pell, "and it has begun to rain on the year of the two floods. I find I mind that." There is a bucket on the desk. "Lead, please, for the hole. Ochre, for the lines that ran. I would like those people to stay where they were written."',
    nudges: [
      'Both come out of rock you may know already. Look at what a vein can be worked for: copper has the yellow earth in it, and iron has the soft grey metal.',
      'Work a Copper Vein for 4 Vale Ochre (Mining 8) and an Iron Vein for 6 Soft Lead (Mining 21), or buy them at the Trading Post. Hand Archivist Pell the lead, then the ochre.',
    ],
    steps: [
      { text: 'Bring home 6 Soft Lead, out of an Iron Vein.', sys: 'mining', goal: { have: 'ore_lead', n: 6 }, mark: 'zone' },
      { text: 'Bring home 4 Vale Ochre, out of a Copper Vein.', sys: 'mining', goal: { have: 'ore_ochre', n: 4 }, mark: 'zone' },
      { text: 'Hand Pell the 6 Soft Lead, at the Guild Hall.', sys: 'adventurers', goal: { act: 'give', id: 'ore_lead', n: 6, extra: 'registrar' }, mark: { station: 'guildhall' } },
      { text: 'Hand Pell the 4 Vale Ochre, at the Guild Hall.', sys: 'adventurers', goal: { act: 'give', id: 'ore_ochre', n: 4, extra: 'registrar' }, mark: { station: 'guildhall' } },
    ],
    reward: { gold: 340, xp: [{ skill: 'mining', n: 1100 }], chest: true },
    journal: 'The roof is sound. Pell wrote the two floods again in ochre, every name, and read them to the bucket to be sure. The jackdaw has a nest in the bucket now. It has been entered in the ledger, under tenants.',
  },
  {
    id: 'q_second_drawer',
    kind: 'chain',
    title: 'The Second Drawer',
    giver: { person: 'vault_clerk', station: 'vault' },
    found: 'Found at the Vault, with Linus Thrupp',
    zones: [0],
    band: [16, 60],
    offerAt: 16,
    needs: { skill: ['enchanting', 14] },
    gloss: ['Linus Thrupp: clerk of the Vault.', CHEST_LINE],
    clue: 'Linus Thrupp slides out a drawer full of grey dust that hums. "Faint motes. People leave them. They are too small to spend and too pretty to throw away. I am told that three will make one, if somebody presses hard. I should so like to close this drawer."',
    nudges: [
      'Break old gear at the Runestone Circle for motes, or buy them. The Circle can press faint ones together, and bottle a few besides, in the right flask.',
      'At the Runestone Circle, press 3 Faint Motes into a Bright Mote, twice. Then bottle a Mote Lamp: 3 Faint Motes and 1 Glazed Flask, which the Kiln fires or the Trading Post sells. Hand Linus the lamp at the Vault.',
    ],
    steps: [
      { text: 'Press faint motes into 2 Bright Motes at the Runestone Circle.', sys: 'enchanting', goal: { act: 'craft', id: 'mote_bright', n: 2 }, mark: { station: 'runestone' } },
      { text: 'Bottle a Mote Lamp at the Runestone Circle (Enchanting 18).', sys: 'enchanting', goal: { act: 'craft', id: 'charm_motelamp', n: 1 }, mark: { station: 'runestone' } },
      { text: 'Hand Linus the Mote Lamp, at the Vault.', sys: 'adventurers', goal: { act: 'give', id: 'charm_motelamp', n: 1, extra: 'vault_clerk' }, mark: { station: 'vault' } },
    ],
    reward: { gold: 300, xp: [{ skill: 'enchanting', n: 900 }], chest: { small: true } },
    journal: 'The drawer is shut. The lamp stands on the counter, and Linus has taken to counting by it after hours. He says the motes hum when a sum is wrong. He has started leaving some wrong, for the company.',
  },
];
