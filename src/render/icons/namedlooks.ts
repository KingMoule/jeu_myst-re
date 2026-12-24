/**
 * Gear with a name of its own has a picture of its own (docs/design/look2.md, "A picture for named gear"). The row that
 * names it says which: `look: 'rosesword~#b8424e'` in data/book/w*gear.ts, data/talismans.ts or data/uniques.ts. A row that
 * says nothing may have its picture in LOOKS, by its id; else the piece looks like any other of its base.
 */
import { PATTERNS } from '../../data/itembook';
import { TALISMANS } from '../../data/talismans';
import { SETS, UNIQUES } from '../../data/uniques';
import { readLook } from './kit';

/** Pictures given from here, by the row's id. An id that no row has yet does nothing. */
export const LOOKS: Readonly<Record<string, string>> = {
  pat_stormstaff: 'forkstaff~#8fd0ff#54483c',
  pat_tendergloves: 'mossgloves~#7da65a',
  pat_wickstaff: 'wickstaff',
  pat_clawgauntlets: 'clawgauntlet',
  pat_coalgloves: 'coalgloves',
  pat_jawbow: 'toothbow#b8ab88',
  pat_braidsword: 'braidsword~#c0503c',
  pat_heavershield: 'slabshield~#c9a060#8a8580',
  pat_clinkercuirass: 'grateplate#5a5260',
  pat_woolhood: 'woolhood~#8a6ab0#cfc6dc',
  pat_bulwarkhelm: 'greathelm~#8a7440',
  pat_ringbow: 'ringbow~#d8b04a',
  pat_maskhood: 'maskhood~#f4f2ee',
  pat_starsword: 'starsword+spark~#f0d070',
  pat_breathstaff: 'hoopstaff+frost~#cdeeff',
  pat_quietboots: 'pawboots~#e4e8f0#5f7890',
  pat_knucklegreaves: 'knucklegreaves~#8fd0ee',
  pat_bulwarkshield: 'towershield~#8a7440',
  pat_snowcuirass: 'furcuirass+frost~#eef4fa',
  pat_pearljerkin: 'pearljerkin~#e8e4ff#3c4470',
  tal_wick: 'cordcandle~#4d82e6#efe2b0',
  tal_digger: 'ringpaw~#4d82e6#6a5648',
  tal_shedtail: 'cordtail:scale~#4d82e6#6fb48a',
  tal_twinspark: 'ringsparks+spark~#bcb3e6#ffe27a',
  tal_pellet: 'cordpellet~#bcb3e6#8a7f78',
  tal_nightpearl: 'ringpearl~#bcb3e6#5a5fa8',
  tal_knuckle: 'cordbone~#bcb3e6#b8dcec',
};

export interface Named {
  /** The pattern's, talisman's or unique's id; for a set's piece the set's and its base (`s_wayfarer-helm`). */
  id: string;
  base: string;
  name: string;
  look: string;
}
const rows = [...PATTERNS, ...TALISMANS, ...UNIQUES, ...SETS.flatMap((s) => s.pieces.map((p) => ({ ...p, id: `${s.id}-${p.base}` })))];
/** Every named piece that has a picture. */
export const NAMED: readonly Named[] = rows.flatMap(({ id, base, name, look = LOOKS[id] }) => (look && readLook(look) ? [{ id, base, name, look }] : []));

const byBase = new Map<string, Map<string, Named>>();
for (const n of NAMED) byBase.set(n.base, (byBase.get(n.base) ?? new Map<string, Named>()).set(n.name, n));
/** The named piece that a piece of gear is, by its base and its name (asked every frame: builds nothing). */
export const namedPiece = (base: string, name: string | undefined): Named | undefined => (name === undefined ? undefined : byBase.get(base)?.get(name));
