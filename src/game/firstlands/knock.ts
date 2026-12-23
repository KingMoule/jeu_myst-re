// The Knocking Stone (docs/design/first-lands.md §2): it names the fullest vein and the fullest crag near it, true at that
// moment. The worked example of an `act` place: free, no day, no state.
import { KNOCK_RANGE } from '../../data/firstlands';
import { dist } from '../../core/util';
import type { LandHandler } from '../firstlands';
import { compass } from '../places';
import type { Game } from '../game';
import type { GatherNode, PlaceSite } from '../world';
import { markFound } from './common';

/** The fullest awake node of a skill within reach of the stone (the nearest of equals), or null: all are spent. */
export function fullest(g: Game, site: PlaceSite, skill: 'mining' | 'stonewright'): GatherNode | null {
  let best: GatherNode | null = null;
  for (const n of g.world.nodes) {
    if (n.def.skill !== skill || n.charges <= 0 || n.respawnAt > g.now || g.level(skill) < n.def.level) continue;
    if (dist(n.x, n.y, site.x, site.y) > KNOCK_RANGE) continue;
    if (!best || n.charges > best.charges || (n.charges === best.charges && dist(n.x, n.y, site.x, site.y) < dist(best.x, best.y, site.x, site.y))) best = n;
  }
  return best;
}

export const knock: LandHandler = {
  line: (_g, def) => ({ text: def.hint, spent: false }),
  acts: () => [{ act: 'knock', label: 'Knock', cost: '', gain: 'Where the fullest vein and crag are' }],
  run(g, _def, _act, site) {
    if (markFound(g, site.id)) g.system('The Knocking Stone: strike it and the ground answers, near or far, full or hollow. Miners swear by it. Masons swear at it.', '#e8d8a8');
    const said = (['mining', 'stonewright'] as const).flatMap((skill) => {
      const n = fullest(g, site, skill);
      return n ? [`${n.def.name}, ${n.charges} left, ${Math.round(dist(n.x, n.y, site.x, site.y))} tiles ${compass(site.x, site.y, n.x, n.y)}`] : [];
    });
    g.toast(said.length ? `It rings: ${said.join('. ')}.` : 'It gives you back a dull sound. Nothing full near here.', said.length ? '#d8cfb0' : '#cccccc');
    g.addFx('levelup', site.x + 0.5, site.y + 0.5);
    g.emit('sfx', 'ring', said.length > 0);
    return undefined;
  },
};
