// The Lost-and-Found Thorn (docs/design/first-lands.md §2): six pegs, a real good on each, the same six for everybody.
import { THORN } from '../../data/firstlands';
import type { Game } from '../game';
import type { LandHandler } from '../firstlands';

export interface Peg {
  id: string;
  /** Who hung it: '' when nobody remembers. */
  by: string;
}

/** What hangs there now: always six, in the order of the pegs. Not to be written to. */
export function thornPegs(g: Game): Peg[] {
  return g.s.places?.pegs ?? THORN.pegs.map((id) => ({ id, by: '' }));
}

export const thorn: LandHandler = {
  line: (_g, def) => ({ text: def.hint, spent: false }),
  acts: () => [],
  run: () => false,
};
