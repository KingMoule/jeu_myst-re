/** The odd ones (icon kit, docs/design/look2.md, ticket L2): curios and crops that share their shape with nothing. As shapes.ts. */
import type { IconShape } from './shapes';

export const ODD_SHAPES = {
  // worked example: a ribbed gourd (a), its stalk (c)
  gourd: { mat: 'crust', with: { c: 'green' }, rows: [
    '......cC.....',
    '.....Cc......',
    '.....cc......',
    '...aA0aaa....',
    '.AAa0AAa0aa..',
    '.AA0AAaa0aaa.',
    'AAa0AAaa0aaa0',
    'AAa0AAaa0aaa0',
    'Aaa0Aaaa0aaa0',
    'aaa0aaaa0aa00',
    '.aa0aaaa0aa0.',
    '..aa0aa0aa0..',
    '....00000....',
  ] },
} satisfies Record<string, IconShape>;

/** By item id. */
export const ODD_LOOKS: Readonly<Record<string, string>> = { crop_frostgourd: 'gourd+frost' };
