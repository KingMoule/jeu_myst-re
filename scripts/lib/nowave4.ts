/** `--before`: the item book without its fourth wave; `--without id,id`: without those of its goods and rows (without charm_motelamp nobody unpicks). Import it FIRST (see nobook.ts). */
import { SHELVES } from '../../src/data/book/shelves';
import { W4_GEAR } from '../../src/data/book/w4gear';
import { W4_MADE } from '../../src/data/book/w4made';
import { W4_RAW } from '../../src/data/book/w4raw';

const out = process.argv.includes('--without') ? process.argv[process.argv.indexOf('--without') + 1].split(',') : [];
if (out.length)
  for (const s of [W4_RAW, W4_MADE, W4_GEAR]) {
    s.goods = s.goods?.filter((e) => !out.includes(e.id));
    s.rows = s.rows?.filter((r) => !out.includes(r.id));
  }
if (process.argv.includes('--before')) for (const s of [W4_RAW, W4_MADE, W4_GEAR]) SHELVES.splice(SHELVES.indexOf(s), 1);
