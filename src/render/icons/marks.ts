/**
 * Marks and accents: what sets one bottle, sigil or hide apart from the next (icon kit, docs/design/look2.md).
 * A mark is a small sign cut or painted where the shape has room for it: '#' the sign, '+' its lit side. At most 5 by 5.
 */
export const MARKS = {
  drop: ['..#..', '..#..', '.###.', '.+##.', '..#..'],
  flame: ['..#..', '.##..', '.#+#.', '#++#.', '.##..'],
  leaf: ['...##', '.###.', '.##+.', '##+..', '#....'],
  star: ['..#..', '..#..', '##+##', '..#..', '..#..'],
  eye: ['.....', '.###.', '##+##', '.###.', '.....'],
  skull: ['.###.', '#+#+#', '#####', '.###.', '.#.#.'],
  sun: ['#.#.#', '.###.', '##+##', '.###.', '#.#.#'],
  moon: ['.##..', '##...', '##...', '##..#', '.###.'],
  cross: ['..#..', '..#..', '#####', '..#..', '..#..'],
  bolt: ['..##.', '.##..', '####.', '..#..', '.#...'],
  rune: ['#...#', '##.#.', '#.#..', '#..#.', '#...#'],
  ring: ['.###.', '#...#', '#...#', '#...#', '.###.'],
  fang: ['#...#', '##.##', '##.##', '.#.#.', '.....'],
  wave: ['.....', '.#..#', '#.##.', '.#..#', '#.##.'],
  flake: ['#.#.#', '.#.#.', '#.+.#', '.#.#.', '#.#.#'],
  shield: ['#####', '##+##', '##+##', '.###.', '..#..'],
  hand: ['.#.#.', '.#.#.', '.####', '#####', '.###.'],
  crown: ['.....', '#.#.#', '#####', '#+#+#', '.....'],
} satisfies Record<string, string[]>;
export type MarkName = keyof typeof MARKS;

/** What has happened to a thing, over any shape: where it came from and what it can do. Painted by kit.ts. */
export const ACCENTS = ['ember', 'frost', 'moss', 'gilt', 'glow', 'spark', 'crack', 'blood', 'soot'] as const;
export type AccentName = (typeof ACCENTS)[number];
