// The first lands' quests (docs/design/first-lands.md §4, wave 1 G): the first night's three chains and a riddle, written for the places of
// data/firstlands.ts and the waysiders of data/waysiders.ts. Pure data, in the shape of data/questtown.ts; they stand at the
// end of QUESTS (data/quests.ts), and tests/questtext.test.ts reads them with the rest. `early` opens the book on
// nothing but the goal bar's line (the first three are offered before the goal `gear`).
// The gauge and the weir take their goods themselves, before the act is told (game/firstlands.ts `landAct`), and say on
// their card what is missing: a step there asks for no `holding` (the goods would have to be carried twice). The weir gives
// from its Dawn on, at any hour: that step has no `when` (it would refuse a basket lifted by Day, and the fish be gone).
import type { QuestDef } from './quests';

const LAND_ZONES = [0, 1];
const CHEST_LINE = 'Reward chest: a chest with one piece of gear, rolled for your level.';

export const LAND_QUESTS: QuestDef[] = [
  {
    id: 'q_cold_morning',
    kind: 'chain',
    title: 'Wood for a Cold Morning',
    giver: { person: 'cutter' },
    found: 'Found at Croft Gate, with Hessa Loy',
    early: true,
    band: [1, 4],
    needs: { goals: ['chop'] },
    zones: LAND_ZONES,
    clue: '"Twenty doors on my round and one back. Take a load for me, only the one. Then make a plank or two of what\'s left: Ressa\'s bench has lost a leg."',
    steps: [
      {
        text: 'Leave 10 Pine Logs at the Back-Load Gauge, north-west of town, out of Kindling Gate.',
        sys: 'logging',
        goal: { act: 'use', id: 'fl_gauge', n: 1, extra: 'load' },
        mark: 'zone',
      },
      {
        text: 'Saw 2 Pine Planks at the Workbench. Each one takes 2 Pine Logs.',
        sys: 'workbench',
        goal: { act: 'craft', id: 'plank_pine', n: 2 },
        mark: 'none',
      },
      {
        text: 'Give Ressa the 2 Pine Planks, at the Hearth. Her bench is a leg short.',
        sys: 'hearth',
        goal: { act: 'give', id: 'plank_pine', n: 2, extra: 'innkeeper' },
        mark: 'none',
      },
      {
        text: 'Tell Hessa Loy it is done. She is cutting pine just outside Croft Gate.',
        sys: 'adventurers',
        goal: { act: 'talk', id: 'cutter', n: 1 },
        mark: 'none',
      },
    ],
    reward: { gold: 25, xp: [{ skill: 'logging', n: 60 }, { skill: 'woodcraft', n: 60 }] },
    journal: 'You carried a load for Hessa Loy, and Ressa\'s bench stands on all its legs again. Hessa cuts any pine but the one nearest the gate. She told you to go ahead. "It\'s only me," she said, and did not say why.',
  },
  {
    id: 'q_what_weir_keeps',
    kind: 'chain',
    title: 'What the Weir Keeps',
    giver: { person: 'weirkeeper' },
    found: 'Found at the Withy Weir, with Marten Withy',
    early: true,
    band: [2, 6],
    needs: { goals: ['fish'] },
    zones: LAND_ZONES,
    clue: '"My stone went downstream in the spring, and the gap\'s as wide as a hand. One new stone and it shuts, and by first light it\'s holding supper. I\'d fetch one. The crags are all uphill."',
    steps: [
      {
        text: 'Cut 1 Fieldstone from a crag. Grey crags stand all round the town, past the walls.',
        sys: 'crag',
        goal: { act: 'gather', id: 'st_fieldstone', n: 1 },
        mark: 'none',
      },
      {
        text: 'Set the Fieldstone in the gap of the Withy Weir, beside Marten. It holds fish from the next Dawn.',
        sys: 'fishing',
        goal: { act: 'use', id: 'fl_weir', n: 1, extra: 'stone' },
        mark: 'zone',
      },
      {
        text: 'While it fills: catch 4 Raw Minnows in the stream, and grill them at the Hearth.',
        sys: 'hearth',
        goal: { act: 'cook', id: 'food_minnow', n: 4 },
        mark: 'none',
      },
      {
        text: 'Give the wardens 2 Grilled Minnows, at the Contract Board. They eat standing up.',
        sys: 'contracts',
        goal: { act: 'give', id: 'food_minnow', n: 2, extra: 'gate_wardens' },
        mark: 'none',
      },
      {
        text: 'Once a Dawn has passed, lift the basket out of the Withy Weir and see what it caught.',
        sys: 'fishing',
        goal: { act: 'use', id: 'fl_weir', n: 1, extra: 'lift' },
        mark: 'zone',
      },
    ],
    reward: { gold: 35, xp: [{ skill: 'fishing', n: 80 }, { skill: 'cooking', n: 60 }, { skill: 'stonewright', n: 60 }] },
    journal: 'You shut the weir with one stone, and by first light it was holding supper. Then Marten found his old stone. The water never took it. It was up on the bank, set down neatly, and stones do not do that.',
  },
  {
    id: 'q_three_clean',
    kind: 'chain',
    title: 'Three Clean',
    giver: { person: 'sparrer' },
    found: 'Found at the Swinging Sack, with Dunstan Cobb',
    early: true,
    band: [3, 8],
    needs: { goals: ['slime'] },
    zones: LAND_ZONES,
    gloss: [CHEST_LINE],
    clue: '"Eleven days I went out there, same as you. I never got past the ring. Step up, three clean. Then go and do it to something with feathers, and tell me what it\'s like."',
    steps: [
      {
        text: 'Step up to the Swinging Sack, in close. When its ring shows, step out of it. 3 times in a row.',
        sys: 'combat',
        goal: { act: 'use', id: 'fl_sack', n: 1, extra: 'clean3' },
        mark: 'zone',
      },
      {
        text: 'Bring down 4 Bramblekites (Lv 3-5), out past the sack. Same ring. Bring food.',
        sys: 'combat',
        goal: { act: 'kill', id: 'bramblekite', n: 4 },
        mark: 'zone',
      },
      {
        text: 'Have 2 Kite Pinions, to show for it. Kites drop them, or try the Trading Post.',
        sys: 'trapping',
        goal: { have: 'kite_pinion', n: 2 },
        mark: 'none',
      },
      {
        text: 'Back to the Swinging Sack: 6 clean in a row. After the third, the ring gives you less time.',
        sys: 'combat',
        goal: { act: 'use', id: 'fl_sack', n: 1, extra: 'clean6' },
        mark: 'zone',
      },
      {
        text: 'Tell Dunstan Cobb what it was like. He is beside the sack, as ever.',
        sys: 'adventurers',
        goal: { act: 'talk', id: 'sparrer', n: 1 },
        mark: 'none',
      },
    ],
    reward: { gold: 60, xp: [{ skill: 'combat', n: 200 }], chest: { small: true, slots: ['feet'] }, title: 'Light on Their Feet' },
    journal: 'Three clean, four kites, then six clean, and Dunstan Cobb counted every one. He had money put by for a sword. He has spent it on flour, and is sewing a second sack.',
  },
  {
    // Four facts are the most a riddle may hold: three places the guided goals have already sent the player to (`needs`), and
    // whom to ask. No hour and no goods, so every click there counts: a stump long empty, a stone already laid today.
    id: 'q_button_short',
    kind: 'riddle',
    title: 'One Button Short',
    giver: { person: 'weirkeeper' },
    found: 'Found at the Withy Weir, with Marten Withy',
    band: [5, 11],
    needs: { quests: ['q_what_weir_keeps', 'q_three_clean'], goals: ['cache', 'cairn'] },
    sites: ['gw_lookout', 'gw_cairn', 'gw_cache'],
    zones: LAND_ZONES,
    gloss: [CHEST_LINE],
    clue: '"The water gave me a horn button. Somebody\'s scratched the back, small. \'One of six. Two held on. One climbed up to see the view. One left the road a stone. One hid where a poacher would. Our coat minds a gate, and has company.\' Whose is it?"',
    nudges: [
      'Three lines, three places, and you have been to all of them. Your map still shows them. Go up to each one and do what the button did. Then think who stands at a gate all day, two together.',
      'The Old Lookout, then Wayfarer\'s Cairn, then the Hollow Stump. All three lie on the east side of town. Use each one, in that order. Then ask Wilf and Tib.',
    ],
    facts: [
      { kind: 'place', v: 'The Old Lookout', via: 'climbed up to see the view' },
      { kind: 'place', v: "Wayfarer's Cairn", via: 'left the road a stone' },
      { kind: 'place', v: 'Hollow Stump', via: 'hid where a poacher would' },
      { kind: 'who', v: 'Wilf and Tib', via: 'Our coat minds a gate, and has company' },
    ],
    steps: [
      {
        text: 'Find the button that climbed. Go where its line says, and do what it did.',
        sys: 'place',
        goal: { act: 'use', id: 'gw_lookout', n: 1 },
        where: { site: 'gw_lookout', r: 4 },
        guess: true,
        miss: { place: 'No button here. This one wanted a view, and climbed for it.' },
        mark: 'zone',
      },
      {
        text: 'It was on the top rail, facing out. Next, find the button that left the road a stone.',
        sys: 'place',
        goal: { act: 'use', id: 'gw_cairn', n: 1 },
        where: { site: 'gw_cairn', r: 4 },
        guess: true,
        miss: { place: 'Stones, and no button. It never went this far: look at the cairn nearest the town.' },
        mark: 'zone',
      },
      {
        text: 'It lay between two stones, like a third. Next, find the button that hid.',
        sys: 'place',
        goal: { act: 'use', id: 'gw_cache', n: 1 },
        where: { site: 'gw_cache', r: 4 },
        guess: true,
        miss: { place: 'No button here. This one hid, and it hid where somebody once hid a sack.' },
        mark: 'zone',
      },
      {
        text: 'It was down the hollow, in the dark. That makes four. Ask whose coat they came off.',
        sys: 'adventurers',
        goal: { act: 'talk', id: 'gate_wardens', n: 1 },
        guess: true,
        miss: { place: 'Every button of theirs is on. The coat you want minds a gate, and is four short.' },
        mark: 'none',
      },
    ],
    reward: { gold: 110, chest: { small: true, slots: ['ring'] }, title: 'Sharp-Eyed', keepsake: 'ks_horn_button' },
    journal: 'The coat was Wilf\'s. He sewed on three, there, on watch, and left the last loop empty. "That one isn\'t lost," he said, and put the sixth button back in your hand. Tib, for once, had nothing to add.',
  },
];
