/**
 * Shapes of what is worn and held (icon kit, docs/design/look2.md, ticket L1). As shapes.ts: at most 14 by 14, a letter
 * names a part. Part `a` is what the piece is made of and takes the colour of its tier; its material is the look's.
 */
import type { IconShape } from './shapes';

export const GEAR_SHAPES = {
  // worked example: blade (a) with a cut fuller, guard (b), grip (c), pommel (b)
  sword: { mat: 'metal', with: { b: 'brass', c: 'strap' }, rows: [
    '...........AAa',
    '..........AAaa',
    '.........AA0a.',
    '........AA0a..',
    '.......AA0a...',
    '......AA0a....',
    '.b...AA0a.....',
    '.bb.AA0a......',
    '..bBa0a.......',
    '...bBa........',
    '..cCbBb.......',
    '.cCc.bbb......',
    'bBc....b......',
    'bb............',
  ] },
} satisfies Record<string, IconShape>;

/** By base id (data/items.ts BASES). */
export const GEAR_LOOKS: Readonly<Record<string, string>> = { sword: 'sword' };
/** What a piece of each tier is coloured: as on the bodies that wear it (figures.ts METAL and HIDE), and bare wood. */
export const GEAR_TINT = {
  metal: ['#8b7b6a', '#d4854a', '#a9b1bd', '#4d82e6', '#bcb3e6'],
  leather: ['#7a5636', '#8d5f38', '#5f6a42', '#54504e', '#8fa9bd'],
  wood: ['#8a6a48', '#c39a62', '#96683e', '#b3b1a2', '#667082'],
} as const;
