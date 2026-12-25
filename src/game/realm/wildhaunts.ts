// The haunts of the wild between the towns (docs/design/wild2.md §3): some of a land's ordinary haunts, picked by a hash of
// their own, are its wild beasts' instead (data/wildlands.ts WILD_HAUNTS). No haunt is added or moved and no stream is
// drawn: nothing else of a chunk changes, and a realm made before them has them from its next start.
// Exact maths only (tests/realm2chunk.test.ts scans this file).
import { REALM2_MONSTERS, type MonsterDef } from '../../data/monsters';
import { REALM2_REGIONS } from '../../data/realm2';
import { WILD_HAUNTS, type WildHaunt } from '../../data/wildlands';
import { signatureFits, type ContentCtx } from './content';
import { geoMix } from './geo';

interface Row extends WildHaunt {
  def: MonsterDef;
  region: number;
  /** It goes for whoever comes near (a cairn does, by night): it takes over only haunts of kinds that do, which keep off the roads. */
  hunts: boolean;
}
const ROWS: readonly Row[] = WILD_HAUNTS.map((h) => {
  const def = REALM2_MONSTERS.find((d) => d.id === h.kind)!;
  return { ...h, def, region: REALM2_REGIONS.findIndex((r) => r.id === def.region), hunts: def.aggro > 0 || def.behavior === 'cairn' };
});

/**
 * After placeFirstHaunts (whose hunting grounds keep their own kinds) and clearVerges: a haunt cleared off a road's side
 * is not back there because a quiet kind had taken it first.
 */
export function placeWildHaunts(ctx: Pick<ContentCtx, 'plan' | 'seed' | 'c'>): void {
  const { plan, c } = ctx;
  for (const s of c.spawners) {
    if (s.kind !== 'common') continue;
    for (const row of ROWS) {
      const [lo, hi] = row.def.band!;
      if (row.hunts && s.def.aggro === 0) continue;
      if (row.region !== s.region || s.level < lo || s.level > hi) continue;
      const d = c.district[(s.y - c.cy * 64) * 64 + s.x - c.cx * 64] - 1;
      if (!signatureFits(plan.districts()[d].band, row.def.band!)) continue;
      if (geoMix(geoMix(ctx.seed, row.salt), s.idx) % 100 >= row.share) continue;
      if (plan.wildAt(s.x, s.y, d)) break;
      s.def = row.def;
      s.kind = 'signature';
      s.max = row.max;
      break;
    }
  }
}
