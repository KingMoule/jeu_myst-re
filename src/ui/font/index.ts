import type { FontSource } from '../../../scripts/lib/ttf';
import { BLOCK } from './block';
import { LINE } from './line';

/** Every typeface of ours. `npx vite-node scripts/font.ts` writes `<file>.ttf` and `font.css` beside this list; the game loads only those. */
export const FONTS: FontSource[] = [LINE, BLOCK];
