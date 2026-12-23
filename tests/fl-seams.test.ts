// Ticket I, the seams (docs/design/first-lands.md §5): the two ops of the cards as the realm server answers them, and the
// post's best run over a restart. The drawing and the tap are looked at in a browser.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { addMat, countMat } from '../src/game/inventory';
import { ensurePlaces } from '../src/game/places';
import { as, open, type Opened } from './s36-kit';

const PID = 'p_cccccccccc';
const dir = mkdtempSync(join(tmpdir(), 'hm-flseams-'));
let realm: Opened;
afterAll(async () => {
  await realm?.close();
  rmSync(dir, { recursive: true, force: true });
});

const stand = (x: number, y: number) =>
  as(realm.host, PID, (g) => {
    g.path = [];
    g.action = null;
    [g.p.x, g.p.y] = [x, y];
    g.world.follow?.(x, y, 99);
  });
const have = (id: string) => as(realm.host, PID, (g) => countMat(g.p.inv, id));

describe('the cards through the realm server', () => {
  it('`landAct` and `waysideSwap`: refused from afar with words, done from beside', async () => {
    realm = await open(dir);
    await realm.host.join(PID, 'Ada');
    const home = as(realm.host, PID, (g) => {
      g.p.inv.fill(null);
      addMat(g.p.inv, 'log_pine', 12);
      addMat(g.p.inv, 'fish_minnow', 1);
      return { x: g.p.x, y: g.p.y };
    });
    const far = { err: 'refused', msg: 'Go closer first.' };
    expect(realm.host.op(PID, 'landAct', ['fl_gauge', 'load10'])).toEqual(far);
    expect(realm.host.op(PID, 'waysideSwap', [])).toEqual(far);
    expect([have('log_pine'), have('fish_minnow')]).toEqual([12, 1]);

    const gauge = as(realm.host, PID, (g) => g.world.placeSpot!('fl_gauge', true)!);
    stand(gauge.x + 0.5, gauge.y + 1.5);
    expect(realm.host.op(PID, 'landAct', ['fl_gauge', 'load10'])).toEqual({ err: null });
    expect(have('log_pine')).toBe(2);

    const weir = as(realm.host, PID, (g) => g.world.placeSpot!('fl_weir', true)!);
    stand(weir.x + 0.5, weir.y + 0.5);
    const marten = as(realm.host, PID, (g) => ({ ...g.residentAt('weirkeeper')! }));
    stand(marten.x, marten.y + 1);
    expect(realm.host.op(PID, 'waysideSwap', [])).toEqual({ err: null });
    expect([have('fish_minnow'), have('food_minnow')]).toEqual([0, 1]);
    expect(realm.host.op(PID, 'waysideSwap', [])).toMatchObject({ err: 'refused', msg: expect.stringMatching(/tomorrow/) });
    stand(home.x, home.y);
  }, 120_000);

  it('the best run on the sack post is the realm’s after a restart', async () => {
    ensurePlaces(realm.host.game.s).best = { n: 7, name: 'Ada' };
    await realm.close();
    realm = await open(dir);
    expect(realm.host.game.s.places?.best).toEqual({ n: 7, name: 'Ada' });
  }, 120_000);
});
