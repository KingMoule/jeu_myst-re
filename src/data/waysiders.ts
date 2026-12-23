// The waysiders (docs/design/first-lands.md §3): three people outside the walls of the starting town, at every hour, with a
// lantern at Night. No counter, no station, no mark; they walk through no gate. Data only; ids are content ids. Where they
// are at any moment: src/game/realm/waysiders.ts; their words: src/data/waysidelines.ts; their card: townanswers/wayside.ts.

export type WaysideId = 'cutter' | 'weirkeeper' | 'sparrer';
/** What a body does where it stands. `step`: out of the sack's ring and back, on the sack's own clock. */
export type WaysidePose = 'stand' | 'chop' | 'fish' | 'sit' | 'step';

export interface WaysideDef {
  id: WaysideId;
  /** The card's title, always two words; the sub-title; where a quest says they are; the question on every card. */
  name: string;
  trade: string;
  place: string;
  question: string;
  bodies: readonly { key: string; name: string }[];
  /** The guided goals they serve: they speak first at these alone, once a goal, within 8 tiles; never after `gear`. */
  goals: readonly string[];
  /** The first land they stand by (their spots count from its piece); without one, from the town's middle. */
  by?: string;
  spots: readonly (readonly [number, number])[];
  /** Their round, over and over by the wall clock: a pose at a spot for so many seconds, the walk there included. */
  round: readonly { pose: WaysidePose; spot: number; s: number; face: readonly [number, number] }[];
}

export const WAYSIDERS: Readonly<Record<WaysideId, WaysideDef>> = {
  cutter: {
    id: 'cutter', name: 'Hessa Loy', trade: 'firewood cutter', place: 'outside Croft Gate', question: 'Which one?',
    bodies: [{ key: 'cutter', name: 'Hessa Loy' }], goals: ['chop', 'plank', 'slime'],
    spots: [[-2, 39], [0, 41]],
    round: [
      { pose: 'chop', spot: 0, s: 9, face: [-1, 0] },
      { pose: 'stand', spot: 0, s: 4, face: [0, 1] },
      { pose: 'chop', spot: 1, s: 9, face: [1, 0] },
      { pose: 'stand', spot: 1, s: 5, face: [0, 1] },
    ],
  },
  weirkeeper: {
    id: 'weirkeeper', name: 'Marten Withy', trade: 'weir-keeper', place: 'by the Withy Weir', question: 'What does the water give?',
    bodies: [{ key: 'weirkeeper', name: 'Marten Withy' }], goals: ['fish', 'cook'], by: 'fl_weir',
    spots: [[-1, -2]],
    round: [
      { pose: 'sit', spot: 0, s: 26, face: [0, 1] },
      { pose: 'fish', spot: 0, s: 18, face: [0, 1] },
      { pose: 'sit', spot: 0, s: 16, face: [0, 1] },
    ],
  },
  sparrer: {
    id: 'sparrer', name: 'Dunstan Cobb', trade: 'sparring hand', place: 'by the Swinging Sack', question: 'How do I not get hit?',
    bodies: [{ key: 'sparrer', name: 'Dunstan Cobb' }], goals: ['pinion', 'rootgrubber'], by: 'fl_sack',
    spots: [[-1, 2]],
    // (whole swings: SACK.every)
    round: [
      { pose: 'step', spot: 0, s: 40, face: [1, -1] },
      { pose: 'stand', spot: 0, s: 20, face: [0, 1] },
    ],
  },
};
export const WAYSIDE_IDS = Object.keys(WAYSIDERS) as WaysideId[];
export const isWayside = (id: string): id is WaysideId => Object.hasOwn(WAYSIDERS, id);
