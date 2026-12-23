// The quests of the starting town's residents (docs/design/town/people.md §9, slice B2). Pure data, in the shape of
// data/quests.ts, whose rules and lint hold here too (tests/questtext.test.ts). TOWN_QUESTS stands at the end of QUESTS:
// they are offered where the residents live (the realm's town), never in the solo game (tests/questpeople.test.ts).
//
// `q_light_owed` is the worked example of what the runner learned for them: a person as giver, `who` as a fact, a `talk`
// whose answer is the riddle (`guess`: every card offers to be asked, no scroll shows), and a choice that is kept
// (`choices`, `keep`, `later`). Their keepsakes (`ks_green_glass`, `ks_old_hinge`) are rows of data/homestead.ts KEEPSAKES.
import type { QuestDef } from './quests';

export const TOWN_QUESTS: QuestDef[] = [
  {
    id: 'q_light_owed',
    kind: 'riddle',
    title: 'A Light Owed',
    giver: { person: 'registrar' },
    found: 'Found at Highside, with Archivist Pell',
    zones: [0, 1],
    band: [10, 18],
    sites: ['gw_lookout'],
    gloss: ['Reward chest: a chest with one piece of gear, rolled for your level.'],
    clue: 'A receipt, filed under nothing: "Owed, one light: rolled, not poured. To be burned on the one high place a traveller may climb, as the day closes. Then see the man who counts everything twice, while he is trying his locks."',
    nudges: [
      'A poured light is a candle. The Workbench rolls another kind. From the high place you can see the whole Vale, and the town has only one clerk who tries every lock before supper.',
      'The light is a Tallow Taper, the place is The Old Lookout, and both visits are for Dusk. The man keeps the Vault.',
    ],
    facts: [
      { kind: 'item', v: 'Tallow Taper', via: 'rolled, not poured' },
      { kind: 'place', v: 'The Old Lookout', via: 'the one high place a traveller may climb' },
      { kind: 'part', v: 'Dusk', via: 'as the day closes' },
      { kind: 'who', v: 'Linus Thrupp', via: 'the man who counts everything twice' },
    ],
    steps: [
      {
        text: 'Pay the light the receipt asks for, where and when it says.',
        sys: 'place',
        goal: { act: 'use', id: 'gw_lookout', n: 1 },
        when: { part: ['Dusk'] },
        where: { site: 'gw_lookout', r: 4 },
        guess: true,
        holding: [{ id: 'gift_taper', qty: 1 }],
        take: true,
        miss: {
          time: 'A light nobody could see from the road. The receipt names an hour, and this is not it.',
          items: 'You have nothing to burn here that was rolled and not poured.',
          place: 'A fine spot, and not the one. The receipt says a high place, and one you may climb.',
        },
        mark: 'zone',
      },
      {
        text: 'See the man the receipt names, while he is at what it says.',
        sys: 'adventurers',
        goal: { act: 'talk', id: 'vault_clerk', n: 1 },
        when: { part: ['Dusk'] },
        guess: true,
        miss: {
          time: 'He counts his keys, twice, and says to come back when he locks up.',
          place: 'They have never owed anybody a light. It is somebody who counts everything twice.',
        },
        mark: 'none',
      },
      {
        text: 'A second receipt lies in the box, dated ahead. Leave it with Linus, or declare it to Pell.',
        sys: 'adventurers',
        goal: { any: [{ act: 'talk', id: 'vault_clerk', n: 1, extra: 'leave' }, { act: 'talk', id: 'registrar', n: 1, extra: 'declare' }] },
        choices: [
          { id: 'leave', label: 'Leave it in the box', keep: true },
          { id: 'declare', label: 'Declare it to Pell', keep: true, later: true },
        ],
        mark: 'none',
      },
    ],
    reward: { gold: 150, chest: { small: true, slots: ['ring'] }, title: 'Paid in Light' },
    journal: 'You burned a taper on The Old Lookout for a debt nobody would sign, and Linus opened the box with no name. There was a second receipt in it, in the same hand, for a night that has not come yet.',
  },
  {
    // The lantern was lit by the player (goal `lantern`), so the place, its leaf and its maker are known; four facts are the
    // most a riddle may hold, so Dorcas may be asked at any hour she is out of doors.
    id: 'q_light_kept',
    kind: 'riddle',
    title: 'A Light Kept',
    giver: { person: 'registrar' },
    found: 'Found at Highside, with Archivist Pell',
    zones: [0, 2],
    band: [14, 20],
    needs: { goals: ['lantern'], choice: ['q_light_owed', 'declare'] },
    sites: ['mf_lantern'],
    gloss: [
      'Mirefen: a long walk from town. Set out well before Dusk.',
      'Reward chest: a chest with one piece of gear, rolled for your level.',
    ],
    clue: 'The second receipt, with your name on it now: "Owed, one light. When night has fallen, go to the lamp that stands on long legs. Give it two of the leaves it burns. Then have this signed by the woman who tells the sick how much to take, and how often."',
    nudges: [
      'The lamp stands in the mud of the Mirefen, for people lost in the fog. You have lit it before, and filled it with a bitter leaf. The woman lives in town. She is the one to ask if you are ready to leave.',
      '2 Mirewort, to The Stilt Lantern, at Night. Then see Dorcas Venn, the apothecary. She stays indoors at Night, but any other hour will do.',
    ],
    facts: [
      { kind: 'item', v: 'Mirewort', via: 'the leaves it burns' },
      { kind: 'place', v: 'The Stilt Lantern', via: 'the lamp that stands on long legs' },
      { kind: 'part', v: 'Night', via: 'When night has fallen' },
      { kind: 'who', v: 'Dorcas Venn', via: 'the woman who tells the sick how much to take' },
    ],
    steps: [
      {
        text: 'Pay the light the second receipt asks for, where and when it says.',
        sys: 'place',
        goal: { act: 'use', id: 'mf_lantern', n: 1 },
        when: { part: ['Night'] },
        where: { site: 'mf_lantern', r: 4 },
        guess: true,
        holding: [{ id: 'herb_mirewort', qty: 2 }],
        take: true,
        miss: {
          time: 'Nobody needs this lamp yet. The receipt says to come when night has fallen.',
          items: 'The lamp could burn longer. The receipt asks for two of its leaves, and you do not have two.',
          place: 'You have the right leaves, but this is no lamp on long legs.',
        },
        mark: 'zone',
      },
      {
        text: 'Have the receipt signed by the woman it means.',
        sys: 'adventurers',
        goal: { act: 'talk', id: 'apothecary', n: 1 },
        guess: true,
        miss: { place: 'Not the right name to sign it. It is the woman who tells the sick how much to take, and how often.' },
        mark: 'none',
      },
    ],
    reward: { gold: 260, chest: true, keepsake: 'ks_green_glass' },
    journal: 'Two leaves for the lamp in the fen. Dorcas signed for them, and never asked what the light was for. One lamp in Tailboard Lane burns the same green, and it is on nobody\'s list.',
  },
  {
    // (its words hold whatever state the gate is in: whole, it takes no bars, and Hilde keeps them for its next wear)
    id: 'q_gate_sticks',
    kind: 'chain',
    title: 'The Gate That Sticks',
    giver: { person: 'gate_wardens' },
    found: 'Found at the Bridge Gate, with Wilf and Tib',
    zones: [0, 1],
    band: [14, 22],
    needs: { goals: ['firstcourse'] },
    sites: ['forge', 'yard'],
    gloss: ['Reward chest: a chest with one piece of gear, rolled for your level.'],
    clue: '"Somebody takes a toll on our road," says Wilf. "It\'s a free road," says Tib. "So we want him stopped. And iron for the gate." "And stone for the road." "And supper." "He always says supper." "He always eats it."',
    steps: [
      { text: 'Bring down 10 Hedge Bandits. One of them must carry some sign of who takes the toll.', sys: 'combat', goal: { act: 'kill', id: 'bandit', n: 10 }, mark: 'zone' },
      {
        text: 'A bent token: a smile, its teeth of the first metal a miner digs. Tell the wardens whose it is.',
        sys: 'adventurers',
        goal: { act: 'talk', id: 'gate_wardens', n: 1, extra: 'wat_coppersmile' },
        choices: [
          { id: 'gristlejaw', label: 'Gristlejaw' },
          { id: 'old_clatterjack', label: 'Old Clatterjack' },
          { id: 'wat_coppersmile', label: 'Wat Coppersmile' },
          { id: 'hackthorn', label: 'Hackthorn' },
        ],
        miss: { answer: '"Not him," says Wilf. "Think of the first ore you ever dug," says Tib. "What metal was in it?"' },
        mark: 'none',
      },
      { text: 'Have 6 Iron Bars: smelted, bought, or already yours.', sys: 'forge', goal: { have: 'bar_iron', n: 6 }, mark: { station: 'forge' } },
      { text: 'Give Hilde the 6 Iron Bars for the hinges of the Bridge Gate.', sys: 'forge', goal: { act: 'give', id: 'bar_iron', n: 6, extra: 'smith' }, into: 'gate', mark: { station: 'forge' } },
      { text: 'Lay 10 Fieldstone Blocks on the Brindle Waystone. Finished or not, it takes your stone.', sys: 'works', goal: { act: 'lay', id: 'blk_field', n: 10 }, mark: { station: 'yard' } },
      { text: 'Bring down Wat Coppersmile. The wardens know when he is about, and where.', sys: 'combat', goal: { act: 'kill', id: 'wat_coppersmile', n: 1, extra: 'regional' }, mark: 'none' },
      {
        text: 'Bring Wilf and Tib 2 Hearthroot Stews at Night. It is a long watch, and they have no supper.',
        sys: 'hearth',
        goal: { act: 'talk', id: 'gate_wardens', n: 1 },
        when: { part: ['Night'] },
        holding: [{ id: 'food_rootstew', qty: 2 }],
        take: true,
        miss: {
          time: '"Not now," says Wilf. "We\'d eat it now," says Tib. "And then it\'d be Night, with no supper."',
          items: '"Two of us," says Wilf. "Two bowls," says Tib. "Hearthroot Stew. We did talk about it."',
        },
        mark: 'none',
      },
    ],
    reward: { gold: 340, xp: [{ skill: 'smithing', n: 600 }], chest: { slots: ['offhand'] }, keepsake: 'ks_old_hinge', title: 'Friend of the Gate' },
    journal: 'Ten bandits, one bent token, six bars, ten blocks and a copper smile wiped off, for now. You had supper with the watch, and Tib gave you the gate\'s old hinge. It still sticks.',
  },
];
