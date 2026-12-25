/**
 * The shelves of the item book (src/data/itembook.ts; docs/design/items2.md, "How items are managed"): three files a wave
 * (raw: found and fought for; made: made to be used; gear: named gear, and more rows for older goods), in the order they
 * came. Add rows at the END of a shelf and shelves at the end of this list; never rename a released id. With this list empty
 * the realm plays exactly as it did before the book (`npx vite-node scripts/simhash.ts --old`).
 */
import type { Shelf } from '../itembook';
import { W1_RAW } from './w1raw';
import { W1_MADE } from './w1made';
import { W1_GEAR } from './w1gear';
import { W2_RAW } from './w2raw';
import { W2_MADE } from './w2made';
import { W2_GEAR } from './w2gear';
import { W3_RAW } from './w3raw';
import { W3_MADE } from './w3made';
import { W3_GEAR } from './w3gear';
import { W4_RAW } from './w4raw';
import { W4_MADE } from './w4made';
import { W4_GEAR } from './w4gear';
import { WILD2 } from './wild2';

export const SHELVES: Shelf[] = [W1_RAW, W1_MADE, W1_GEAR, W2_RAW, W2_MADE, W2_GEAR, W3_RAW, W3_MADE, W3_GEAR, W4_RAW, W4_MADE, W4_GEAR, WILD2];
