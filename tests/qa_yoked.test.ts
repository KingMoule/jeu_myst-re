// QA scenarios of the Slagyoke (v0.269.0) on the server's realm, two players: a run cut short by a death, a leave or a
// restart, a pair shared out, what a page is left with, its goods from the drop to the sale; and who is paid for a beast
// that has healed since.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RECIPE } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { refOf } from '../src/game/actor';
import { Game, type Monster } from '../src/game/game';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { spawnRealm2 } from '../src/game/regionals';
import { killPayees } from '../src/game/shares';
import { WIDOW_SLOW, chainWindup } from '../src/game/wild/yoked';
import { RealmView, bindGame } from '../src/net/realmview';
import { type Hand, both, bryn, o, realm, restart, tick, wick } from './landkit';
import { viewer } from './s36-kit';

vi.mock('../src/game/realm/bigworld', async (load) => {
  const real = await load<typeof import('../src/game/realm/bigworld')>();
  const made = new Map<string, InstanceType<typeof real.BigWorld>>();
  const BigWorld = new Proxy(real.BigWorld, {
    construct(T, [plan, cfg]: ConstructorParameters<typeof real.BigWorld>) {
      const key = JSON.stringify([plan.state(), cfg?.seed]);
      if (!made.has(key)) made.set(key, new T(plan, cfg));
      return made.get(key)!;
    },
  });
  return { ...real, BigWorld };
});
realm('hm-qayoke-');

const YOKE = 'slagyoke';
/** Open ground far from any safe place (a haunt of theirs on this seed). */
const AT: [number, number] = [902.5, 690.5];
const ref = (h: Hand) => h.me((g) => refOf(g));
const seconds = (s: number, each?: () => void) => {
  for (let i = 0; i < s * 20; i++) (each?.(), tick());
};
/** Two of them on open ground, `hp` each; nobody else about. */
function stage(hp = 1e7, n = 2): Monster[] {
  const g = o.host.game;
  g.world.follow?.(AT[0], AT[1], 99);
  g.quietGround = () => false;
  // (this ground's haunts keep still)
  for (const sp of g.world.spawners) sp.nextAt = Infinity;
  g.monsters = [];
  for (let k = 0; k < n; k++) {
    const m = spawnRealm2(g, YOKE, AT[0] - k, AT[1]);
    m.hp = m.maxHp = hp;
    // (one round for both, which keeps no count: nothing here comes back)
    m.spawner = -1;
  }
  return [...g.monsters];
}
const stand = (h: Hand, dx: number, dy = 0) => (h.put(AT[0] + dx, AT[1] + dy), h.me((g) => void (g.invuln = 0)));
/** The pair on `h`, just parting. */
function parting(h: Hand, hp?: number): Monster[] {
  const pair = stage(hp);
  stand(h, 3);
  tick(25);
  pair[0].target = ref(h);
  for (let i = 0; i < 400 && !pair[0].chain; i++) (tick(), h.me((g) => void (g.p.hp = g.stats.maxHp)));
  expect(pair[0].chain, 'a run is laid').toBeTruthy();
  return pair;
}
beforeEach(() => {
  o.host.game.world.walkable = () => true;
  for (const h of both) {
    h.me((g) => ((g.p.xp.combat = xpForLevel(36)), g.recalc()));
    h.put(AT[0] + 200, AT[1]);
  }
});

describe('a run cut short', () => {
  for (const when of ['parting', 'running'] as const)
    for (const how of ['dies', 'leaves'] as const)
      it(`its quarry ${how} while they are ${when}: the run ends, they go home and are whole again`, async () => {
        const g = o.host.game;
        const pair = parting(wick, 1000);
        for (const m of pair) m.hp = 600;
        if (when === 'running') while (chainWindup(g.now, pair[0]) >= 0) tick();
        if (how === 'dies') wick.me((x) => x.playerDie('a Slagyoke'));
        else await o.host.leave(wick.pid);
        seconds(4);
        expect(pair.map((m) => [m.chain, m.target])).toEqual([[undefined, null], [undefined, null]]);
        seconds(25);
        for (const m of pair) {
          expect(m.hp).toBe(m.maxHp);
          expect(Math.hypot(m.x - m.homeX, m.y - m.homeY)).toBeLessThan(6);
        }
        expect([pair[0].mate, pair[1].mate]).toEqual([pair[1].id, pair[0].id]);
        if (how === 'leaves') await o.host.join(wick.pid, 'Wick');
        expect(o.errors).toEqual([]);
      });

  it('both felled in one frame while they run: no chain, no widow, and each pays once', () => {
    const pair = parting(wick);
    const g = o.host.game;
    while (chainWindup(g.now, pair[0]) >= 0) tick();
    const xp = wick.me((x) => x.p.xp.combat);
    wick.me((x) => {
      for (const m of pair) (m.contrib.set(refOf(x), m.maxHp), x.killMonster(m, refOf(x)));
    });
    const once = wick.me((x) => x.p.xp.combat) - xp;
    expect(once).toBeGreaterThan(0);
    seconds(2);
    expect(pair.map((m) => m.chain)).toEqual([undefined, undefined]);
    expect(pair.some((m) => g.monsters.includes(m))).toBe(false);
    expect(wick.me((x) => x.p.xp.combat) - xp).toBe(once);
  });

  it('the realm restarts in mid-run: whoever stood there comes back, and nothing is left of it', async () => {
    parting(wick);
    await restart();
    seconds(2);
    expect(o.errors).toEqual([]);
    expect(o.host.game.monsters.filter((m) => m.chain)).toEqual([]);
  });
});

describe('a pair shared out', () => {
  it('two players each take one: it still runs as a pair at one of them, and the widow turns on whoever is left', () => {
    const pair = stage();
    stand(wick, 2, -2);
    stand(bryn, 2, 2);
    tick(25);
    pair[0].target = ref(wick);
    pair[1].target = ref(bryn);
    let runs = 0;
    let was = false;
    seconds(25, () => {
      for (const h of both) h.me((g) => void (g.p.hp = g.stats.maxHp));
      const on = !!pair[0].chain;
      if (on && !was) runs++;
      was = on;
      expect(!!pair[1].chain).toBe(on);
    });
    expect(runs).toBeGreaterThan(1);
    expect(pair.map((m) => m.target)).toEqual([ref(wick), ref(bryn)]);
    o.host.game.killMonster(pair[0], ref(wick));
    tick();
    expect([pair[1].mate, pair[1].slowPct, pair[1].chain, pair[1].target]).toEqual([-1, WIDOW_SLOW, undefined, ref(bryn)]);
  });

  it('one pulled to the end of its leash lets go, and is taken up again only by a blow or its mate', () => {
    const pair = stage(1000);
    stand(wick, 2);
    tick(25);
    pair[0].target = ref(wick);
    // (led off in a straight line, out of its swing)
    for (let i = 0; i < 600 && pair.some((m) => m.target); i++) {
      const lead = Math.max(...pair.map((m) => m.x));
      wick.put(lead + 4, AT[1]);
      tick();
    }
    seconds(20);
    expect(pair.map((m) => [m.target, m.chain, m.hp])).toEqual([[null, undefined, 1000], [null, undefined, 1000]]);
  });
});

describe('what a page is left with', () => {
  it('one that comes in mid-run sees the lane, and none of it once they have gone', async () => {
    const h = o.host;
    const pair = parting(wick);
    const vw = viewer(h, wick.pid);
    const v = new RealmView();
    let clk = 0;
    v.clock = () => clk;
    const wire = (t: string, d: unknown) => v.apply(JSON.parse(JSON.stringify({ t, d })));
    wire('snap', vw.snap());
    const cfg = harnessRealm();
    const st = harnessState('Wick', 7);
    st.player = v.player!;
    st.time = v.time;
    const page = new Game(st, 7, cfg, buildHarnessWorld(cfg));
    const { step } = bindGame(page, v, { send: () => {} });
    const frame = () => ((clk += 0.1), wire('d', vw.frame(2)), step(0.1));
    frame();
    const lanes = () => page.monsters.filter((m) => m.chain && !m.dead && pair.some((p) => p.id === m.id)).length;
    expect(lanes()).toBe(2);
    // one is gone without a death (its part of the land fell asleep): neither its mate nor the page keeps the lane
    h.game.monsters = h.game.monsters.filter((m) => m !== pair[1]);
    for (let i = 0; i < 4; i++) frame();
    expect([lanes(), pair[0].chain]).toEqual([0, undefined]);
    h.game.monsters = [];
    for (let i = 0; i < 4; i++) frame();
    expect(page.monsters.filter((m) => m.def.id === YOKE && !m.dead)).toEqual([]);
  });
});

describe('its goods', () => {
  it('a link is made into greaves, melted, or sold; none of the three without it', () => {
    wick.me((g) => {
      g.p.inv.fill(null);
      g.p.xp.smithing = xpForLevel(37);
    });
    for (const id of ['pat_yokegreaves', 'smelt_yokelink'] as const) {
      const r = RECIPE[id];
      expect(r.inputs.map((q) => q.id)).toContain('pt_yokelink');
      for (const q of r.inputs) wick.give(q.id, q.qty);
    }
    const gear = () => wick.me((g) => g.p.inv.filter((e) => e?.kind === 'item').length);
    wick.craft('', 1, 'pat_yokegreaves');
    expect([gear(), wick.has('pt_yokelink')]).toEqual([1, 1]);
    const bars = wick.has('bar_cobalt');
    wick.craft('', 1, 'smelt_yokelink');
    expect([wick.has('bar_cobalt') - bars, wick.has('pt_yokelink')]).toEqual([2, 0]);
    wick.give('pt_yokelink', 2);
    // two links to the board of the town, and the other player buys one of them there
    const board = o.host.game.world.stations.find((x) => x.id === 'market')!;
    for (const h of [wick, bryn]) h.put(board.x + 0.5, board.y + 0.5);
    tick();
    bryn.me((g) => (g.p.gold = 5000));
    const gold = wick.me((g) => g.p.gold);
    expect(wick.op('marketSell', 'pt_yokelink', 400, 2).err).toBeNull();
    expect(wick.has('pt_yokelink')).toBe(0);
    expect(bryn.op('marketBuy', 'pt_yokelink', 400, 1).err).toBeNull();
    expect([bryn.has('pt_yokelink'), wick.me((g) => g.p.gold) > gold + 300]).toEqual([1, true]);
  });
});

describe('a beast that healed', () => {
  const wound = (h: Hand, m: Monster, part: number) => h.me((g) => g.hitMonster(m, (m.maxHp * part) / 0.9, refOf(g)));
  const paid = (m: Monster, by: Hand) => by.me((g) => killPayees(g, m, refOf(g), false).map((p) => p.a.ref));
  it('is nobody else\'s kill once it is whole again; until then, whoever wounded it has a part', () => {
    const [m] = stage(1000, 1);
    m.def = { ...m.def, aggro: 0 };
    stand(wick, 1);
    wound(wick, m, 0.5);
    expect(m.contrib.get(ref(wick))).toBeGreaterThan(300);
    // it lost its quarry at home (a death there), and nobody comes near
    wick.put(AT[0] + 200, AT[1]);
    m.target = null;
    seconds(4);
    expect(m.hp).toBeLessThan(m.maxHp);
    expect(m.contrib.has(ref(wick))).toBe(true);
    seconds(20);
    expect([m.hp, m.contrib.size]).toEqual([m.maxHp, 0]);
    stand(bryn, 1);
    wound(bryn, m, 0.6);
    expect(paid(m, bryn)).toEqual([ref(bryn)]);
  });
});
