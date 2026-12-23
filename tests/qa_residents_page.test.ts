// QA of the residents' page (docs/design/town/ui.md §4, §5): what a card said that was not so when it was played for real.
// Both tests fail until the defect is mended.
import { describe, expect, it } from 'vitest';
import { DAY_CYCLE_MS, dayPhase } from '../src/render/daylight';
import { ensureNeeds } from '../src/game/needs';
import { DAWN_AT } from '../src/game/realm/townsfolk';
import { townAnswer } from '../src/game/townanswers';
import { beltPlan } from '../src/game/townanswers/gear';
import { setTownWire, type TownWire } from '../src/game/townkit';
import { deskOf } from '../src/ui/townsfolk';
import { peopled } from './r2live-kit';

const from = 1_800_000_000_000;
const NOON = from + Math.round((((DAWN_AT + 0.3) % 1) - dayPhase(from) + 1) % 1 * DAY_CYCLE_MS);

function town(over: Partial<TownWire> = {}) {
  const g = peopled(3);
  g.monsters.length = 0;
  g.wallClock = () => NOON;
  g.s.market.orders = [];
  g.s.contracts.open = [];
  ensureNeeds(g.s).open = [];
  g.p.inv.fill(null);
  g.p.stash.fill(null);
  setTownWire(g, { beasts: [], pot: [0, []], marks: [], heads: 0, news: [], fair: {}, ...over });
  const t = g.world.towns![0];
  const stand = (x: number, y: number) => void ([g.p.x, g.p.y] = [t.x + x + 0.5, t.y + y + 0.5]);
  return { g, t, stand };
}

describe('a card never lies', () => {
  it('Dorcas: a purse that covers a part of the basket does not fill the belt', () => {
    const { g, t } = town();
    const s = g.world.stations.find((q) => q.id === 'alembic' && Math.hypot(q.x - t.x, q.y - t.y) < 60)!;
    [g.p.x, g.p.y] = [s.x + 0.5, s.y + 0.5];
    g.s.market.orders.push({ id: 1, owner: 'a1', side: 'sell', mat: 'pot_heal_1', price: 5, qty: 10, created: g.now });
    g.p.gold = 15;
    const rows = () => townAnswer(g, 'apothecary', g.now).rows;
    const at = rows().findIndex((r) => r.id === 'belt:fill');
    expect(rows()[at].text).toBe('What your purse covers');
    const desk = deskOf(g, 'apothecary');
    desk.press(rows()[at], at, 'go', 0);
    desk.press(rows()[at], at, 'pay', 1000);
    expect(g.p.gold).toBe(0);
    expect(beltPlan(g).halves.map((h) => h.lack)).toEqual([7, 10]);
    // (it reads "✓ Belt filled · 15g" over two rows that say 7 and 10 are lacking)
    expect(desk.done!.text).not.toContain('Belt filled');
  });

  it("the wardens' tiles by road are counted from where the player stands, as the road's chip counts them", () => {
    const { g, t, stand } = town();
    g.p.goalsDone = ['gear']; // (a beginner is not told of a beast too strong)
    setTownWire(g, { beasts: [['gristlejaw', 1]], haunts: { gristlejaw: [t.x + 144, t.y, 14, 147] }, pot: [0, []], marks: [], heads: 0, news: [], fair: {} });
    const tiles = () => Number(/(\d+) tiles by road/.exec(townAnswer(g, 'gate_wardens', g.now).rows[0].sub!)![1]);
    stand(0, 0);
    const square = tiles();
    stand(44, 0);
    // (at the wardens' own gate, 44 tiles nearer: the row still says 147, the chip over it 120)
    expect(tiles()).toBeLessThan(square - 20);
  });
});
