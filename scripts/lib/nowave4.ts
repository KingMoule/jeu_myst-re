/** `--before`: the item book without its fourth wave. Import it FIRST (see nobook.ts). */
import { SHELVES } from '../../src/data/book/shelves';
import { W4_GEAR } from '../../src/data/book/w4gear';
import { W4_MADE } from '../../src/data/book/w4made';
import { W4_RAW } from '../../src/data/book/w4raw';

if (process.argv.includes('--before')) for (const s of [W4_RAW, W4_MADE, W4_GEAR]) SHELVES.splice(SHELVES.indexOf(s), 1);
