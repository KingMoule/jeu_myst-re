// Whose each home of Brindlehollow is (docs/design/town/people.md §1), by its plot's `key` in the plan. Apart from
// townlines.ts: a hover says it, and the residents' own lines are loaded only when one is met.
/** A home nobody named lives in. */
export const NOBODY_HOME = 'Nobody you know lives here.';
/**
 * What a click on a home says, whole, by the plot's `key` (not its id) in the plan (voice.md "A click on a home"). A plot
 * that is not here says NOBODY_HOME.
 */
export const HOME_LINES: Readonly<Record<string, string>> = {
  i: 'Sabeth Crane lives here. The step is swept.',
  a: 'Linus Thrupp lives here. Three locks on one small door.',
  v: 'Dorcas Venn lives here. The window smells of mint.',
  '1': 'Hilde Toll lives here. The knocker is a small bell, and it rings true.',
  p: 'Wilf and Tib live here. The sign has been corrected.',
  l: 'Mother Ressa lives here. She is hardly ever in.',
  y: 'Kit Arley lives here, over the horses, as near the gate as can be.',
  u: `${NOBODY_HOME} The lime on the roof is fresh.`,
  x: `${NOBODY_HOME} Seeds are drying on the sill.`,
  o: `${NOBODY_HOME} Every sill is full.`,
  k: `${NOBODY_HOME} The door fits better than any other in the street.`,
  '3': `${NOBODY_HOME} The step is dead level.`,
  t: `${NOBODY_HOME} The chair by the door faces the wall.`,
  w: 'The Lamp-House. The only window in town with no shutter.',
  R: 'The Hall of Records. Wipe your feet. Note: both.',
  h: "Widow Pell's bakehouse. No relation.",
  q: 'The Hedge School. It has a roof now. It kept the hedge.',
  O: "Osgood's Stores. Flour, feed, no credit, some credit.",
  r: "The keeper's hut. Other people's shoes, in pairs.",
  '2': 'Second Axle. Built by the man who said to carry a spare.',
  c: 'A barn. It smells of last summer.',
  d: 'A barn. It smells of last summer.',
  j: `${NOBODY_HOME} Exactly one wagon wide.`,
  m: `${NOBODY_HOME} The side wall was a wagon's end.`,
  s: `${NOBODY_HOME} All the washing is out.`,
  '4': `${NOBODY_HOME} They know you by your boots.`,
};

/** What a click on a home says. */
export const homeLine = (plotKey: string): string => HOME_LINES[plotKey] ?? NOBODY_HOME;
