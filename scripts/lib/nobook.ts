/** `--old`: the item book empty (src/data/book/shelves.ts). Import it FIRST: the game's tables are built from the shelves as they load. */
import { SHELVES } from '../../src/data/book/shelves';

if (process.argv.includes('--old')) SHELVES.length = 0;
