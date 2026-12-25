// What a realm's sealed lands keep to themselves (items2.md, "Wave 2 through the gate"): nobody asks a player for it, and
// it trades all the same. Everything here is read off the realm's plan and the lands' table, no good and no land by name:
// the day a land is unsealed there is nothing to change.
import { beforeAll, describe, expect, it } from 'vitest';
import { ITEMS } from '../src/data/itembook';
import { MONSTER } from '../src/data/monsters';
import { REALM2_REGIONS, type RegionId } from '../src/data/realm2';
import { RECIPES } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { notAsked, shutHere } from '../src/game/bookfolk';
import { oddAsk } from '../src/game/contracts';
import type { Game } from '../src/game/game';
import type { RealmGameWorld } from '../src/game/realm/harness';
import { peopled } from './r2live-kit';

/** The lands a beast is met in. */
const home = (beast: string): RegionId[] => {
  const d = MONSTER[beast];
  return REALM2_REGIONS.filter((r) => (d.region ? r.id === d.region : r.family === d.zone)).map((r) => r.id);
};
/** The goods that come off beasts and from nothing else, with every land that has them. */
const PARTS = ITEMS.filter((e) => e.from?.length && e.from.every((f) => 'beast' in f && MONSTER[f.beast]) && !e.fired && !RECIPES.some((r) => r.outMat?.id === e.id)).map((e) => ({
  id: e.id,
  asked: !!e.ask,
  lands: [...new Set(e.from!.flatMap((f) => ('beast' in f ? home(f.beast) : [])))],
}));

let g: Game;
let plan: RealmGameWorld['big']['plan'];
beforeAll(() => {
  g = peopled(12);
  plan = (g.world as RealmGameWorld).big.plan;
}, 120_000);

/** The strange goods the board asks a seasoned hunter for, over many notices. */
function asked(): Set<string> {
  const ch = { ...g.p, xp: { ...g.p.xp, combat: xpForLevel(60) } };
  const out = new Set<string>();
  for (let id = 0; id < 3000; id++) {
    const c = oddAsk({ ...g.s, contracts: { ...g.s.contracts, open: [] } }, id, 0, [{ ref: 'player', ch }] as never, notAsked(g));
    if (c) out.add(c.mat);
  }
  return out;
}

describe('sealed lands', () => {
  it('nobody asks a player for what only they have, land by land as they open; every beast\'s leavings still trade', () => {
    const first = plan.state().woven;
    const order = REALM2_REGIONS.filter((r) => !first.includes(r.id)).sort((a, b) => (a.seal!.order || 99) - (b.seal!.order || 99));
    const open: RegionId[] = [...first];
    for (let k = 0; k <= order.length; k++) {
      const no = notAsked(g);
      expect(PARTS.filter((p) => no.has(p.id)).map((p) => p.id)).toEqual(PARTS.filter((p) => !p.lands.some((r) => open.includes(r))).map((p) => p.id));
      // (what is made of nothing but them goes with them: no row whose every input may be asked for makes a good that may not)
      for (const r of RECIPES) if (r.outMat && no.has(r.outMat.id)) expect([r.id, r.inputs.some((i) => no.has(i.id))]).toEqual([r.id, true]);
      const board = asked();
      expect([...board].filter((id) => no.has(id))).toEqual([]);
      expect(board.size).toBeGreaterThan(0);
      if (k < order.length) (plan.weave(order[k].id), open.push(order[k].id));
    }
    // every land open: only what the realm has nowhere is left out, as in its trade
    expect([...notAsked(g)].sort()).toEqual([...shutHere(true)].sort());
    const top = PARTS.filter((p) => p.asked && p.lands.every((r) => !first.includes(r))).map((p) => p.id);
    const now = asked();
    expect(top.filter((id) => !now.has(id))).toEqual([]);
    expect(PARTS.filter((p) => shutHere(true).has(p.id))).toEqual([]);
    (g.world as RealmGameWorld).big.setWoven(first);
  }, 120_000);

  it('in the solo game the whole land is open', () => {
    expect([...notAsked({ chunked: false, world: {} })]).toEqual([...shutHere(false)]);
  });
});
