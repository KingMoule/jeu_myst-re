// QA S3.6c (docs/design/server-s3.md "Build plan S3.6c"): attacks beyond the build's own tests. A deletion of somebody who has not
// been back since the S2 realm, stopped half way; restarts at every step of a rift, an omen and a find; damaged fields; every way
// to put an order on the book, by chance, with nothing lost; a full realm and those who try to get a seat out of an active player.
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { NameError, type RealmHost } from '../server/realm';
import { IDLE_MS, RealmFull } from '../server/seats';
import { RNG } from '../src/core/rng';
import { OUTPOST_ID, SCORCH_ID } from '../src/data/outpost';
import { charOf, type Actor } from '../src/game/actor';
import { forgetPlayer } from '../src/game/forget';
import { Game, type Monster } from '../src/game/game';
import { claimCroft } from '../src/game/homestead';
import { addMat, countMat } from '../src/game/inventory';
import { PLAYER_ORDERS, ordersBy, placeOrder } from '../src/game/market';
import { OPS } from '../src/game/ops';
import { ensureOutpost, outpostFoundByAny, outpostTick } from '../src/game/outpost';
import { placesTick } from '../src/game/places';
import { marketBuy, marketSell } from '../src/game/playerops';
import { migrate, newGame, saveJson } from '../src/game/save';
import { BRYN, WICK, as as hostAs, doc, layOut, open, put as putHost, v1 } from './s36-kit';
import { SEED, as, openRift, withKeeper, witness } from './s33b-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-qa36c-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
const laid = async () => {
  const dir = join(root, `d${++n}`);
  await layOut(dir, v1());
  return dir;
};
const CASS = 'p_cccccccccc';

function restarted(g: Game): Game {
  const g2 = new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
  g2.r = new RNG(7);
  g2.wallClock = g.wallClock;
  const ch = newGame('Keeper', SEED).player;
  ch.x = ch.y = 1.5;
  g2.useKeeper(ch);
  return g2;
}
/** Player `a` of `from` comes back into `g`, as the host brings them: their document of that moment. */
const back = (g: Game, from: Game, a: Actor) => {
  const b = g.addActor(a.id === 'player' ? 'wick' : a.id, a.ref === 'player' ? 'p:Wick' : a.ref, JSON.parse(JSON.stringify(charOf(from, a))), JSON.parse(JSON.stringify(a.mine === (from.s as unknown) ? {} : a.mine)));
  b.rt.invuln = 1e9;
  return b;
};
const rift = (g: Game) => (g.sim as unknown as { updateRift(): void }).updateRift();
const guardian = (g: Game) => (g.sim as unknown as { riftBoss: Monster | null }).riftBoss;

describe('QA S3.6c deleting somebody who has not been back since the S2 realm', () => {
  // Bryn's document is still a version 1 one: no number in it, so `isGone(d.n)` does not know it (and the register has her name in small letters)
  it('the power goes after the register is written: the next start has nothing of them', async () => {
    const dir = await laid();
    const o = await open(dir);
    const st = o.storage as unknown as Record<'writeDoc' | 'removeDoc', (name: string, d?: unknown) => Promise<unknown>>;
    let cut = false;
    for (const k of ['writeDoc', 'removeDoc'] as const) {
      const real = st[k].bind(o.storage);
      st[k] = (name, d) => ((cut ||= name === doc('state')) ? Promise.reject(new Error('the power went')) : real(name, d));
    }
    await o.host.deleteCharacter(BRYN, 'bryn');
    expect(cut).toBe(true);
    await o.close().catch(() => {});
    const b = await open(dir);
    expect(await b.host.hasCharacter(BRYN)).toBe(false);
    await expect(b.host.join(BRYN)).rejects.toBeInstanceOf(NameError);
    await b.close();
  });
  it('their document cannot be removed just now: they do not come back in with it', async () => {
    const o = await open(await laid());
    (o.storage as { removeDoc(name: string): Promise<void> }).removeDoc = () => Promise.reject(new Error('EPERM'));
    await o.host.deleteCharacter(BRYN, 'bryn');
    expect(await o.host.hasCharacter(BRYN)).toBe(false);
    await expect(o.host.join(BRYN)).rejects.toBeInstanceOf(NameError);
    await o.close();
  });
});

describe('QA S3.6c after a tombstone', () => {
  const stuck = (o: Awaited<ReturnType<typeof open>>) => ((o.storage as { removeDoc(name: string): Promise<void> }).removeDoc = () => Promise.reject(new Error('EPERM')));
  it('the same key begins anew, though the old version 1 document is still there: the old one never comes back', async () => {
    const dir = await laid();
    const o = await open(dir);
    stuck(o);
    await o.host.deleteCharacter(BRYN, 'BRYN');
    expect((await o.host.join(BRYN, 'Brynja')).name).toBe('Brynja');
    // (a crash before the new one's first document: the old one is still on the disk, and the register knows the key again)
    const dead = join(root, `d${++n}`);
    cpSync(dir, dead, { recursive: true });
    const c = await open(dead, {}, { isAlive: () => false });
    expect(await c.host.hasCharacter(BRYN)).toBe(false);
    await expect(c.host.join(BRYN)).rejects.toBeInstanceOf(NameError);
    expect((await c.host.join(BRYN, 'Brynja')).name).toBe('Brynja');
    await c.close();
    await o.close();
    const b = await open(dir);
    expect(await b.host.hasCharacter(BRYN)).toBe(true);
    expect((await b.host.join(BRYN)).name).toBe('Brynja');
    await b.close();
  });
  it('one written without a pid still loads and holds by its number', async () => {
    const dir = await laid();
    const o = await open(dir);
    await o.host.join(WICK);
    await o.host.leave(WICK);
    await o.host.save('x');
    stuck(o);
    await o.host.deleteCharacter(WICK, 'Wick');
    const names = (await o.storage.readDoc<{ gone: { pid?: string }[] }>(doc('names')))!.doc;
    delete names.gone[0].pid;
    await o.storage.writeDoc(doc('names'), names);
    await o.close();
    const b = await open(dir);
    expect(await b.host.hasCharacter(WICK)).toBe(false);
    await expect(b.host.join(WICK, 'Wick')).rejects.toBeInstanceOf(NameError);
    await b.close();
  });
});

describe('QA S3.6c deleting while the realm saves', () => {
  it('a leave and a periodic save under way write nothing of them after they are gone', async () => {
    const dir = await laid();
    const o = await open(dir);
    await o.host.join(WICK);
    const p = o.host.save('periodic');
    const l = o.host.leave(WICK);
    const d = o.host.deleteCharacter(WICK, 'Wick');
    const q = o.host.save('periodic');
    await Promise.all([p, l, d, q]);
    await o.host.save('again');
    expect(await o.storage.readDoc(doc(`players/${WICK}`))).toBeNull();
    expect(JSON.stringify((await o.storage.readDoc(doc('state')))!.doc)).not.toMatch(/"(sponsor:)?p:2"|p_aaaaaaaaaa/);
    expect(o.errors).toEqual([]);
    await o.close();
  });
  it('no trace of their ref in any form, in a realm that knew them well', () => {
    const { g, a, b } = withKeeper();
    const s = g.s;
    const C = s.contracts;
    C.gathering = { id: 5, patron: C.open[0]?.patron ?? 'the Quartermaster', x: 5, y: 5, at: g.now + 50, ends: g.now + 500, by: { [b.ref]: 3, a1: 2 }, came: [b.ref, 'a1'], sponsor: b.ref, sponsorName: 'Bryn', repBy: { [b.ref]: 4 } } as never;
    s.agents.forEach((w, i) => (w.bonds = { ...(w.bonds ?? {}), [b.ref]: 20 + i }));
    s.agents[0].duels = [{ vs: b.ref, won: 1, lost: 0 } as never, { vs: a.ref, won: 0, lost: 1 } as never];
    g.sim.guilds.list[0]?.members.push(b.ref);
    for (let i = 0; i < 200; i++) g.update(0.1);
    g.removeActor(b.id);
    forgetPlayer(g, b.ref);
    expect(saveJson(s)).not.toContain(b.ref);
    const g2 = restarted(g);
    for (let i = 0; i < 6000; i++) g2.update(0.1); // (past the end of the gathering)
    expect(saveJson(g2.s)).not.toContain(b.ref);
  });
});

describe('QA S3.6c a restart at every step', () => {
  it('of a rift two players fight: one guardian, no blow lost or counted twice, one reward each', () => {
    const t = withKeeper();
    let g = t.g;
    let ps: Actor[] = [t.a, t.b];
    g.s.rift.opensAt = g.now;
    rift(g);
    const level = g.s.rift.level;
    const refs = ['p:Wick', 'p:Bryn'];
    const own = guardian(g)!.maxHp;
    let dealt = 0;
    const rifts = () => ps.map((p) => charOf(g, p).stats.rifts);
    const before = rifts();
    for (let k = 0; ; k++) {
      expect(k).toBeLessThan(400);
      // a stop and a start, without a clean one: only what was saved
      const old = g;
      const was = ps;
      g = restarted(old);
      ps = was.map((p) => back(g, old, p));
      expect(ps.map((p) => p.ref)).toEqual(refs);
      rift(g);
      const m = guardian(g);
      expect(g.s.rift.active).toBe(true);
      expect(g.monsters.filter((x) => x.boss && !x.worldBoss && !x.dead)).toHaveLength(1);
      expect(m!.level).toBe(level);
      expect(m!.maxHp - m!.hp).toBeCloseTo(dealt, 3);
      const hp = m!.hp;
      const big = m!.maxHp;
      as(g, ps[k % 2], () => g.hitMonster(m!, own / 12, ps[k % 2].ref));
      dealt += hp + (m!.maxHp - big) - Math.max(0, m!.hp);
      if (m!.dead) break;
    }
    expect(dealt).toBeCloseTo(Math.round(own * 1.7), 0);
    expect(g.s.rift.active).toBe(false);
    expect(rifts()).toEqual(before.map((x) => x + 1));
    // and what is saved after the kill does not bring it back
    const g2 = restarted(g);
    rift(g2);
    expect([g2.s.rift.active, guardian(g2)]).toEqual([false, null]);
  });
  it('of an omen: one deed for the event, whoever is in; it still passes, and the next event is answered', () => {
    let { g } = withKeeper();
    const id = witness(g, 'ar_beacon').id;
    const deeds = () => (g.s.agents.find((a) => a.id === id)!.deeds ?? []).filter((d) => JSON.stringify(d).includes('flare for a rift')).length;
    openRift(g, 'ar_beacon');
    placesTick(g, true);
    expect(deeds()).toBe(1);
    for (let k = 0; k < 6; k++) {
      g = restarted(g);
      witness(g, 'ar_beacon');
      if (k === 3) g.s.rift.active = false;
      placesTick(g, true);
      g.s.time += 1;
      placesTick(g, true);
      expect(deeds()).toBe(1);
      expect(g.s.omens!.ar_beacon[1] > 0).toBe(k >= 3);
    }
    openRift(g, 'ar_beacon');
    placesTick(g, true);
    expect(deeds()).toBe(2);
  });
  it('on the server, a crash (the folder as it is after a save): an outpost known stays known, a deleted character stays deleted, nothing said is an error', async () => {
    const dir = await laid();
    const o = await open(dir);
    await o.host.join(WICK);
    await o.host.join(CASS, 'Cass');
    ensureOutpost(o.host.game.s).known = [SCORCH_ID]; // (its map has no outposts yet: `outpostTick` finds none there)
    await o.host.leave(CASS);
    await o.host.save('x');
    const dead = join(root, `d${++n}`);
    cpSync(dir, dead, { recursive: true });
    await o.close();
    const b = await open(dead, {}, { isAlive: () => false });
    expect(outpostFoundByAny(b.host.game, SCORCH_ID)).toBe(true);
    await b.host.deleteCharacter(CASS, 'Cass');
    await b.close();
    const c = await open(dead);
    expect(await c.host.hasCharacter(CASS)).toBe(false);
    expect([...b.errors, ...c.errors]).toEqual([]);
    await c.close();
  });
});

describe('QA S3.6c damaged fields', () => {
  const rows: [string, (s: any) => void][] = [
    ['omens a string', (s) => (s.omens = 'x')], ['omens null', (s) => (s.omens = null)], ['omens rows', (s) => (s.omens = { ar_beacon: null, mf_shrine: [], ww_harp: ['k', 'x'] })],
    ['known a string', (s) => (s.outpost = { ...s.outpost, known: 'x' })], ['known odd ids', (s) => (s.outpost = { ...s.outpost, known: [1, null, OUTPOST_ID, OUTPOST_ID] })],
    ['bossHp', (s) => (s.rift.bossHp = 'x')], ['bossMaxHp', (s) => (s.rift.bossMaxHp = null)], ['bossIdx', (s) => (s.rift.bossIdx = -1)],
    ['contrib null', (s) => (s.rift.contrib = null)], ['contrib rows', (s) => (s.rift.contrib = { 'p:Wick': 'x', a1: null, a2: -4 })], ['contrib gone', (s) => delete s.rift.contrib],
  ];
  for (const [name, hurt] of rows)
    it(`${name}: loads, ticks, and nothing throws`, () => {
      const { g } = withKeeper();
      g.s.rift.opensAt = g.now;
      rift(g);
      const raw = JSON.parse(saveJson(g.s));
      hurt(raw);
      const g2 = new Game(migrate(raw), SEED);
      g2.wallClock = g.wallClock;
      g2.useKeeper(newGame('Keeper', SEED).player);
      for (let i = 0; i < 40; i++) g2.update(0.1);
      placesTick(g2, true);
      outpostTick(g2, true);
      const m = guardian(g2);
      if (m) expect([m.hp > 0, m.hp <= m.maxHp, [...m.contrib.values()].every((v) => Number.isFinite(v))]).toEqual([true, true, true]);
      expect(() => migrate(JSON.parse(saveJson(g2.s)))).not.toThrow();
    });
});

describe('QA S3.6c 40 orders, by chance', () => {
  it('3,000 orders from two players and the adventurers: never a 41st of a player, never a coin or a log out of place when refused', () => {
    const { g, a, b } = withKeeper();
    const m = g.s.market;
    m.orders.length = 0;
    const r = new RNG(99);
    const c = g.world.croft!;
    const mats = ['log_pine', 'log_oak', 'hide', 'food_minnow'];
    for (const p of [a, b]) {
      Object.assign(charOf(g, p), { gold: 1e6, x: c.bx + 4.5, y: c.by + 4.5 });
      as(g, p, () => expect(claimCroft(g)).toBe(true));
    }
    let refused = 0;
    let through = 0;
    const seen = { buy: 0, sell: 0, cart: 0 };
    for (let i = 0; i < 3000; i++) {
      const mat = r.pick(mats);
      const price = r.pick([0.1, 0.14, 2.05, 2.15, 3, 3.33, 4.999, 7, 50]);
      const qty = r.int(1, 9);
      if (i % 5 === 4) {
        const w = g.s.agents[r.int(0, 5)].id;
        placeOrder(m, g.settlement, g.now, w, r.chance(0.5) ? 'buy' : 'sell', mat, price, qty, true, r.chance(0.5));
        continue;
      }
      const p = i % 2 ? a : b;
      as(g, p, () => {
        for (const x of mats) if (countMat(g.p.inv, x) < 9) addMat(g.p.inv, x, 20);
        const bag = JSON.stringify([g.p.gold, g.p.inv]);
        const book = JSON.stringify(m.orders);
        const full = ordersBy(m, p.ref).length;
        const way = r.pick(['buy', 'sell', 'cart'] as const);
        let no = false;
        if (way === 'buy') no = OPS.marketBuy.ok(marketBuy(g, mat, price, qty)) === 'refused';
        else if (way === 'sell') no = OPS.marketSell.ok(marketSell(g, mat, price, qty)) === 'refused';
        else {
          const h = (p.mine as { homestead: { ready: Record<string, number> } }).homestead;
          h.ready = { [mat]: qty };
          OPS.homeCart.run(g);
          no = h.ready[mat] === qty;
          h.ready = {};
        }
        if (no) {
          refused++;
          seen[way]++;
          expect(full).toBe(PLAYER_ORDERS);
          expect([JSON.stringify([g.p.gold, g.p.inv]), JSON.stringify(m.orders)]).toEqual([bag, book]);
        } else if (full === PLAYER_ORDERS) through++;
        expect(ordersBy(m, p.ref).length).toBeLessThanOrEqual(PLAYER_ORDERS);
      });
    }
    expect(Object.values(seen).every((v) => v > 0)).toBe(true);
    expect(refused).toBeGreaterThan(100);
    expect(through).toBeGreaterThan(5);
  });
  it('through the server: the answer is refused, with the words', async () => {
    const o = await open(await laid());
    const h = o.host;
    await h.join(WICK);
    h.tick();
    const post = h.world.stations.find((s) => s.id === 'market')!;
    putHost(h, WICK, post.x, post.y);
    hostAs(h, WICK, (g) => void ((g.p.gold = 9000), addMat(g.p.inv, 'log_ash', 9)));
    let k = 0;
    while (h.op(WICK, 'marketBuy', ['hide', 0.5, 1]).err === null) expect(++k).toBeLessThan(50);
    expect(ordersBy(h.game.s.market, 'p:2')).toHaveLength(PLAYER_ORDERS);
    const gold = hostAs(h, WICK, (g) => g.p.gold);
    for (const [op, args] of [['marketBuy', ['hide', 0.5, 1]], ['marketSell', ['log_ash', 900, 3]]] as const) expect(h.op(WICK, op, args)).toEqual({ err: 'refused', msg: expect.stringContaining('40 orders') });
    expect(hostAs(h, WICK, (g) => g.p.gold)).toBe(gold);
    await o.close();
  });
});

describe('QA S3.6c a full realm', () => {
  const full = async () => {
    const clock = { t: 1_800_000_000_000 };
    const o = await open(await laid(), { maxPlayers: 2, now: () => clock.t });
    await o.host.join(WICK);
    await o.host.join(BRYN);
    return { o, h: o.host as RealmHost, clock };
  };
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('six newcomers at once (%i), some gone, some with no name or a bad one: the active player keeps their seat, one idle seat is given once', async () => {
    const { o, h, clock } = await full();
    clock.t += IDLE_MS;
    h.op(WICK, 'nonsense', []); // (Wick is there)
    const r = await Promise.allSettled([
      h.join('p_dddddddddd', 'Dara', () => false), h.join('p_eeeeeeeeee'), h.join('p_ffffffffff', '<b>'), h.join('p_gggggggggg', 'Wick'),
      h.join(CASS, 'Cass', () => true), h.join('p_hhhhhhhhhh', 'Hale', () => true),
    ]);
    // (Cass or Hale: whoever's look ended first)
    expect(r.slice(0, 4).map((x) => x.status)).toEqual(Array(4).fill('rejected'));
    const late = r.slice(4).filter((x): x is PromiseRejectedResult => x.status === 'rejected');
    expect(late.map((x) => x.reason instanceof RealmFull)).toEqual([true]);
    expect([h.seated(WICK), h.seated(BRYN), h.seated(CASS) !== h.seated('p_hhhhhhhhhh'), h.status().out.idle]).toEqual([true, false, true, 1]);
    await o.close();
  });
  it('the window of a few ms: the newcomer goes after the seat was made; the idle player and the newcomer both keep all they had', async () => {
    const { o, h, clock } = await full();
    const had = hostAs(h, WICK, (g) => JSON.stringify([g.p.gold, g.p.inv, g.p.equip, g.actor.mine.mailbox]));
    const book = JSON.stringify(h.game.s.market.orders);
    clock.t += IDLE_MS;
    h.op(BRYN, 'nonsense', []);
    await h.join(CASS, 'Cass', () => true); // (their socket is cut now: realmws.ts makes them leave)
    await h.leave(CASS);
    expect([h.seated(WICK), h.seated(CASS)]).toEqual([false, false]);
    await h.join(WICK);
    expect(hostAs(h, WICK, (g) => JSON.stringify([g.p.gold, g.p.inv, g.p.equip, g.actor.mine.mailbox]))).toBe(had);
    expect(JSON.stringify(h.game.s.market.orders)).toBe(book);
    await h.leave(WICK);
    expect((await h.join(CASS)).name).toBe('Cass');
    expect(o.errors).toEqual([]);
    await o.close();
  });
});

describe.runIf(!!process.env.OLD_DIR)('QA S3.6c a store v0.216.0 wrote (OLD_DIR)', () => {
  it('loads: 46 orders kept and no more taken, the find known once its finder is back', async () => {
    const o = await open(process.env.OLD_DIR!);
    const h = o.host;
    expect(o.host.game.s.omens).toBeUndefined();
    const mine = () => ordersBy(h.game.s.market, 'p:2').length;
    const had = mine();
    expect(had).toBeGreaterThan(45);
    await h.join(WICK);
    hostAs(h, WICK, (g) => expect(marketBuy(g, 'hide', 0.5, 1)).toBe(-2));
    expect(mine()).toBe(had);
    await h.join(BRYN);
    for (let i = 0; i < 40; i++) h.tick();
    hostAs(h, BRYN, (g) => expect(g.actor.mine.outpost!.found).toContain(SCORCH_ID));
    await h.deleteCharacter(CASS, 'Cass');
    await o.close();
    expect(o.errors).toEqual([]);
    const b = await open(process.env.OLD_DIR!);
    expect([ordersBy(b.host.game.s.market, 'p:2').length, await b.host.hasCharacter(CASS), (await b.host.join(BRYN)).name]).toEqual([had, false, 'Bryn']);
    await b.close();
  });
});
