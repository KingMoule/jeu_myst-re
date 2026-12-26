// QA scenarios of the Lost-and-Found Thorn (v0.270.0) on the server's realm, two players: a card left open while the day, the
// pegs or the bags change under it, full bags, restarts, damaged realm data, passers-by and players on the same pegs.
// And one of the realm's payout rule: a beast healed by its own bites.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { THORN } from '../src/data/firstlands';
import { MAT, MATERIALS } from '../src/data/items';
import { MONSTER } from '../src/data/monsters';
import { xpForLevel } from '../src/data/skills';
import { mine, refOf } from '../src/game/actor';
import { applyElite } from '../src/game/elites';
import { landAct, landCard } from '../src/game/firstlands';
import { thornPass, thornPegs, thornTakes } from '../src/game/firstlands/thorn';
import { countMat } from '../src/game/inventory';
import { mailboxOf } from '../src/game/mail';
import { ensurePlaces } from '../src/game/places';
import { startFolk } from '../src/game/realm/folk';
import { untilNextDay } from '../src/game/ruins';
import { killPayees } from '../src/game/shares';
import { type Hand, begin, both, bryn, hour, o, realm, restart, tick, wick } from './landkit';
import { WICK } from './s36-kit';
// (one drawn world for every host of this file: making its chunks is most of a boot's time)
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
realm('hm-qathorn-');

const ID = 'fl_thorn';
const QUEST = 'q_other_glove';
const swap = (h: Hand, id: string) => h.land(ID, `swap:${id}`);
const card = (h: Hand) => h.me((g) => landCard(g, ID)!.acts);
const row = (h: Hand, id: string) => card(h).find((a) => a.act === `swap:${id}`);
const pegs = () => thornPegs(o.host.game);
const nextDay = () => void (o.host.game.s.time += untilNextDay(o.host.game.now) + 1);
const stand = (h: Hand) => {
  const at = h.me((g) => g.world.placeSpot!(ID, true)!);
  h.put(at.x + 0.5, at.y + 1.5);
  tick();
};
/** Every plain good there is between the pegs, the two bags and their mailboxes. */
const held = () => {
  const n: Record<string, number> = {};
  const add = (id: string, q: number) => q && (n[id] = (n[id] ?? 0) + q);
  for (const p of pegs()) add(p.id, 1);
  for (const h of both)
    h.me((g) => {
      for (const m of MATERIALS) if (thornTakes(m.id)) add(m.id, countMat(g.p.inv, m.id) + (mailboxOf(g).mats[m.id] ?? 0));
    });
  return n;
};
/** What this player is told while `fn` runs. */
function hear(h: Hand, fn: () => void): string[] {
  const g = o.host.game;
  const out: string[] = [];
  const me = h.me((x) => x.actor.ref);
  let on = true;
  g.on('chat', (m: { text?: string }) => void (on && g.actor.ref === me && m?.text && out.push(m.text)));
  fn();
  on = false;
  return out;
}

beforeEach(() => {
  hour('Day');
  nextDay();
  if (o.host.game.s.places) {
    delete o.host.game.s.places.pegs;
    delete o.host.game.s.places.passers;
  }
  for (const h of both)
    h.me((g) => {
      g.p.inv.fill(null);
      g.p.gold = 100;
      g.p.quests = undefined;
      g.p.xp.combat = xpForLevel(12);
      mailboxOf(g).mats = {};
      delete mine(g).places;
    });
});

describe('a card left open', () => {
  it('over the turn of the day: the row that was shut opens, and the one swap is the new day\'s', () => {
    wick.give('hide', 3);
    expect(swap(wick, 'log_pine').err).toBeNull();
    expect(row(wick, 'ore_copper')!.why).toMatch(/today/);
    // (a second before the turn it is still shut)
    o.host.game.s.time += untilNextDay(o.host.game.now) - 1;
    expect(swap(wick, 'ore_copper')).toMatchObject({ err: 'refused' });
    o.host.game.s.time += 2;
    expect(row(wick, 'ore_copper')!.why).toBeUndefined();
    expect([swap(wick, 'ore_copper').err, swap(wick, 'herb_red').err]).toEqual([null, 'refused']);
    expect(wick.has('hide')).toBe(1);
  });

  it('with the good it would hang sold in the meantime: refused, and nothing moves', () => {
    wick.give('log_oak', 1);
    stand(wick);
    expect(row(wick, 'hide')!.why).toBeUndefined();
    wick.by('trader');
    expect(wick.op('marketSell', 'log_oak', 9999, 1).err).toBeNull();
    const was = held();
    expect(swap(wick, 'hide')).toMatchObject({ err: 'refused', msg: expect.stringMatching(/worth as much/) });
    expect(held()).toEqual(was);
    // the day is not spent by a refusal
    wick.give('ore_iron', 1);
    expect(swap(wick, 'hide').err).toBeNull();
  });

  it('pressed twice, or by both at once: one swap each at most, and no good is made or lost', () => {
    for (const h of both) h.give('log_oak', 2);
    const was = held();
    const id = 'hide';
    const got = [swap(wick, id), swap(wick, id), swap(bryn, id), swap(bryn, id)].map((r) => r.err);
    const n = THORN.pegs.filter((p) => p === id).length;
    expect(got.filter((e) => e === null)).toHaveLength(Math.min(2, n));
    expect(held()).toEqual(was);
    expect(pegs()).toHaveLength(6);
  });
});

describe('bags', () => {
  const fill = (h: Hand) =>
    h.me((g) => {
      for (let i = 0; i < g.p.inv.length; i++) g.p.inv[i] ??= { kind: 'mat', id: 'ore_cobalt', qty: 1 };
    });
  it('full, but for a slot the last one hung leaves: what is taken lies in it, and no mail is spoken of', () => {
    wick.give('log_oak', 1);
    fill(wick);
    const was = held();
    const told = hear(wick, () => expect(swap(wick, 'hide').err).toBeNull());
    expect([wick.has('hide'), wick.me((g) => mailboxOf(g).mats.hide ?? 0)]).toEqual([1, 0]);
    expect(told.filter((t) => /mailbox/.test(t))).toEqual([]);
    expect(held()).toEqual(was);
  });
  it('full: it waits in the mailbox, they are told, and it is there after a restart', async () => {
    wick.give('log_oak', 2);
    fill(wick);
    const was = held();
    const told = hear(wick, () => expect(swap(wick, 'hide').err).toBeNull());
    expect([wick.has('hide'), wick.has('log_oak')]).toEqual([0, 1]);
    expect(told.filter((t) => /mailbox/.test(t))).toHaveLength(1);
    await restart();
    expect(wick.me((g) => mailboxOf(g).mats.hide ?? 0)).toBe(1);
    expect(held()).toEqual(was);
  }, 60_000);
});

describe('what is kept', () => {
  it('a restart after a swap keeps the peg, who hung it, the goods and the spent day', async () => {
    wick.give('log_oak', 2);
    expect(swap(wick, 'hide').err).toBeNull();
    const [was, on] = [held(), JSON.stringify(pegs())];
    await restart();
    expect([held(), JSON.stringify(pegs())]).toEqual([was, on]);
    expect(swap(wick, 'log_pine')).toMatchObject({ err: 'refused' });
    expect(bryn.me((g) => landCard(g, ID))).toBeTruthy();
    bryn.give('ore_iron', 1);
    expect(swap(bryn, 'log_oak').err).toBeNull();
  }, 60_000);

  it.each([
    ['nothing of it', undefined, undefined],
    ['a good no longer known', [{ id: 'no_such_good', by: 'Una' }, { id: 'hide', by: 'Una' }], { d: 1, who: ['nobody', 7, null] }],
    ['too few, too many, not even objects', [null, 3, 'x', [], { by: 'Una' }, { id: '__proto__' }, { id: 'hide', by: '' }], { d: 'x', who: 'y' }],
    ['no list at all', { 0: { id: 'hide' } }, []],
  ])('a realm opened on %s has six pegs that swap', async (_n, p, w) => {
    const s = ensurePlaces(o.host.game.s) as unknown as Record<string, unknown>;
    [s.pegs, s.passers] = [p, w];
    // (nobody looks at it between the damage and the boot)
    await restart();
    expect(pegs()).toHaveLength(6);
    for (const x of pegs()) expect(thornTakes(x.id)).toBe(true);
    wick.give('burl_oak', 1);
    stand(wick);
    const open = card(wick).filter((a) => !a.why);
    expect(open.length).toBeGreaterThan(0);
    const was = held();
    expect(wick.land(ID, open[0].act).err).toBeNull();
    expect(held()).toEqual(was);
    const g = o.host.game;
    for (const a of g.s.agents.slice(0, 8)) expect(() => thornPass(g, a)).not.toThrow();
    tick(5);
    expect(o.errors).toEqual([]);
  }, 60_000);
});

describe('its quest', () => {
  it('a refused swap or a taper too soon moves no step; set aside and taken up again, it keeps what was done', () => {
    begin(QUEST);
    stand(wick);
    expect(card(wick).every((a) => a.why)).toBe(true);
    wick.give('gift_taper', 1);
    hour('Dusk', 1);
    expect(wick.land(ID, 'taper')).toMatchObject({ err: 'refused' });
    expect([wick.s(QUEST), wick.has('gift_taper')]).toEqual([0, 1]);
    // set aside after the swap: its progress waits, and the day's one swap is spent for good
    wick.give('leather_barktan', 2);
    expect(swap(wick, 'hide').err).toBeNull();
    expect(wick.s(QUEST)).toBe(1);
    expect(wick.op('questAbandon', QUEST).err).toBeNull();
    expect(swap(wick, 'log_pine')).toMatchObject({ err: 'refused' });
    expect(wick.press('trader', QUEST)).toBeNull();
    expect(swap(wick, 'log_pine')).toMatchObject({ err: 'refused' });
    expect([wick.s(QUEST), wick.has('leather_barktan')]).toEqual([1, 1]);
  }, 60_000);

  it('set aside at its last light, the thorn offers no taper: it would burn none and count for nothing', () => {
    begin(QUEST);
    wick.me((g) => void (g.p.quests!.a[QUEST].s = 4));
    wick.give('gift_taper', 1);
    hour('Dusk', 1);
    stand(wick);
    const lights = () => card(wick).filter((a) => a.act === 'taper').map((a) => a.why);
    expect(lights()).toEqual([undefined]);
    expect(wick.op('questAbandon', QUEST).err).toBeNull();
    expect(lights()).toEqual([]);
    expect(wick.land(ID, 'taper')).toMatchObject({ err: 'refused' });
    expect([wick.has('gift_taper'), wick.s(QUEST)]).toEqual([1, 4]);
    // (taken up again, it is there)
    hour('Day', 2);
    expect(wick.press('trader', QUEST)).toBeNull();
    hour('Dusk', 2);
    expect([wick.land(ID, 'taper').err, wick.has('gift_taper'), wick.s(QUEST)]).toEqual([null, 0, 5]);
  }, 60_000);
});

describe('a beast that drank itself whole', () => {
  it('has forgotten whoever left it so: they have no part in it when somebody else kills it', async () => {
    const g = o.host.game;
    const [x, y] = [902.5, 690.5];
    const ref = (h: Hand) => h.me((v) => refOf(v));
    g.world.follow?.(x, y, 99);
    for (const sp of g.world.spawners) sp.nextAt = Infinity;
    g.monsters = [];
    const walks = g.world.walkable;
    g.world.walkable = () => true;
    bryn.put(x + 200, y);
    const m = g.spawnLoose(MONSTER.wolf, 14, x, y);
    applyElite(m, ['vampiric'], 'Thirsting');
    wick.put(x + 1, y);
    wick.me((v) => ((v.invuln = 0), v.hitMonster(m, m.maxHp * 0.4, refOf(v))));
    expect([m.hp < m.maxHp, m.contrib.has(ref(wick))]).toEqual([true, true]);
    // (they stand and take it until a bite makes it whole, and are gone from the realm)
    for (let i = 0; i < 6000 && m.hp < m.maxHp; i++) (wick.me((v) => void (v.p.hp = v.stats.maxHp)), tick());
    expect([m.target, m.hp, wick.me((v) => v.p.hp > 0)]).toEqual([ref(wick), m.maxHp, true]);
    await o.host.leave(WICK);
    for (let i = 0; i < 40; i++) tick();
    expect([m.target, m.hp]).toEqual([null, m.maxHp]);
    await o.host.join(WICK, 'Wick');
    bryn.put(x + 1, y);
    bryn.me((v) => v.hitMonster(m, m.maxHp * 0.3, refOf(v)));
    expect(bryn.me((v) => killPayees(v, m, refOf(v), false).map((p) => p.a.ref))).toEqual([ref(bryn)]);
    g.monsters = [];
    g.world.walkable = walks;
  }, 60_000);
});

describe('passers-by and players on the same pegs', () => {
  it('over ten days no good is made or lost but what is claimed at the day\'s turn, and nobody goes past the day\'s cap', () => {
    const g = o.host.game;
    startFolk(g, 14);
    stand(wick);
    const at = g.world.placeSpot!(ID, true)!;
    const who = g.s.agents.slice(0, 14);
    expect(who).toHaveLength(14);
    const goods = ['log_oak', 'leather_barktan', 'hide', 'ore_iron', 'burl_oak'];
    who.forEach((a, i) => ((a.bag = { [goods[i % 5]]: 3, [goods[(i + 2) % 5]]: 1 }), (a.beliefs = Object.fromEntries(goods.map((x, k) => [x, 1 + ((i * 3 + k * 5) % 7)])))));
    wick.give('leather_barktan', 5);
    wick.give('burl_oak', 9);
    const all = () => {
      const n = held();
      for (const a of who) for (const id in a.bag) n[id] = (n[id] ?? 0) + a.bag[id];
      return n;
    };
    let swaps = 0;
    // (no tick from here on: only the thorn's own hand is in their bags)
    for (let d = 0; d < 10; d++) {
      nextDay();
      const was = all();
      let today = 0;
      for (let t = 0; t < 14_000; t += 1) {
        g.s.time += 1;
        const a = who[t % who.length];
        [a.x, a.y, a.hp] = [at.x + 2, at.y + 2, 50];
        if (thornPass(g, a)) today++;
        if (t === 7000) {
          const open = card(wick).find((r) => !r.why);
          if (open) expect(wick.me((x) => landAct(x, ID, open.act))).toBe(true);
        }
      }
      expect(today).toBeLessThanOrEqual(THORN.folkADay);
      expect(all()).toEqual(was);
      swaps += today;
    }
    expect(swaps).toBeGreaterThan(5);
    for (const a of who) for (const id in a.bag) expect(a.bag[id]).toBeGreaterThan(0);
    for (const p of pegs()) expect(MAT[p.id].baseValue).toBeLessThanOrEqual(THORN.value[1]);
  }, 60_000);
});
