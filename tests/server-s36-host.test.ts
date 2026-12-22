// S3.6a (docs/design/server-s3.md "Build plan S3.6"): the realm host's documents and seats, on the documents an S2 host
// wrote (tests/s36-kit.ts): the split of its one player's world, crashes between and inside the writes, joins and leaves
// that cross, writes that fail.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { NameError } from '../server/realm';
import type { PlayerDoc } from '../server/realmdocs';
import { RealmFull, Seats } from '../server/seats';
import { openStorage, type Storage } from '../server/storage';
import { BRYN, WICK, as, doc, layOut, open, put, v1, wealth } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-s36h-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
const fresh = () => join(root, `d${++n}`);
const laid = async (docs = v1()) => {
  const dir = fresh();
  await layOut(dir, docs);
  return dir;
};

describe('S3.6a: the split of an S2 realm', () => {
  it('the one who played it comes up with everything the realm kept for "the player"; nothing is left under that name', async () => {
    const o = await open(await laid());
    const g = o.host.game;
    const w = JSON.stringify({ ...o.host.realmDoc().world, chronicle: 0, history: 0 });
    expect(w).not.toMatch(/"player"|"owner":"sponsor"/);
    await o.host.join(WICK);
    as(o.host, WICK, () => {
      expect(g.p.gold).toBe(1234);
      const m = g.actor.mine;
      expect(m.ruins).toMatchObject({ d: { A_ruin_2: 3, A_ruin_1: 2 }, dry: 4, n: 9, relics: 1, moon: 5 });
      expect(m.places).toMatchObject({ found: ['gw_lookout', 'mf_shrine'], stones: 0 });
      expect(m.outpost).toMatchObject({ found: ['sallowmere'], tally: 0 });
      expect(m.contracts).toMatchObject({ byPlayer: 6, grandsDone: 1, gearDone: 2, rivalLost: 3, sponsored: 1 });
      expect(m.season).toMatchObject({ keepsakes: 2 });
      expect(Object.values(m.works!.mine)).toEqual([20]);
      expect(m.mailbox).toMatchObject({ gold: 55, mats: { hide: 3 } });
      expect(m.favor).toMatchObject({ onTime: 2 });
      expect(m.tele!.p.gold.loot).toBe(321);
    });
    expect(g.s.market.orders.map((x) => x.owner)).toEqual(['p:2', 'p:2', 'sponsor:p:2', 'a1']);
    expect(g.s.market.listings.map((x) => x.seller)).toEqual(['p:2']);
    expect(g.s.sponsorCargo!.by).toBe('p:2');
    expect(g.s.places!.stones).toBe(7);
    expect(g.s.outpost!.tally).toBe(12);
    expect(g.s.agents.map((a) => a.bonds)).toEqual([{ 'p:2': 30, a2: 5 }, { 'p:2': -20, a1: 5 }]);
    expect(o.errors).toEqual([]);
    await o.host.leave(WICK);
    const b = await o.host.join(BRYN);
    expect(b.gold).toBe(77);
    as(o.host, BRYN, () => expect(Object.keys(g.actor.mine)).toEqual(['realm2']));
    await o.close();
  });

  it('a crash at any step of any write of a session gives back one moment of the realm and everyone in it, and never a coin or a thing more or less', async () => {
    /** Where everything is: the book, and each character's purse, bags and mailbox. */
    const placed = (t: ReturnType<typeof totalOf>) => JSON.stringify([t.state.market.orders, t.people.map((p) => [p.character.gold, p.character.inv, p.world?.mailbox])]);
    const all = wealth({ state: v1().state.world, people: Object.values(v1().players) as never });
    const ref = await open(await laid());
    const start = placed(totalOf(ref.host, await onDisk(ref.storage)));
    await ref.close();
    const found = new Set<string>();
    let crashes = 0;
    for (let k = 1; ; k++) {
      expect(k, 'a session of a bounded number of writes').toBeLessThan(120);
      const dir = await laid();
      let steps = 0;
      let dead = false;
      const failAt = () => {
        // from the crash on, nothing reaches the disk
        if (dead || ++steps === k) (dead = true), fail('crash');
      };
      const moments = new Set<string>([start]);
      try {
        const o = await open(dir, {}, { failAt });
        const h = o.host;
        const disk = await onDisk(o.storage);
        const note = () => moments.add(placed(totalOf(h, disk)));
        await h.join(WICK);
        for (let i = 0; i < 20; i++) h.tick();
        const post = h.world.stations.find((s) => s.id === 'market')!;
        put(h, WICK, post.x, post.y);
        const op = (name: string, args: unknown[]) => (expect(h.op(WICK, name, args)).toEqual({ err: null }), note());
        const quiet = () => {};
        const a = h.save('a').catch(quiet);
        op('marketSell', ['log_ash', 9, 30]);
        await a;
        const b = h.save('b').catch(quiet);
        op('claimMailbox', []);
        op('marketSell', ['log_ash', 11, 4]); // (the realm's book and their bags, both changed since save b)
        const l = h.leave(WICK).catch(quiet);
        await b;
        await h.join(WICK);
        op('marketBuy', ['hide', 2, 7]);
        await l;
        await h.save('c').catch(quiet);
        if (!dead) {
          await o.close();
          break;
        }
      } catch (e) {
        if (!dead) throw e; // (else the crash came during the boot's own write)
      }
      crashes++;
      // the machine is back (the old process holds nothing)
      const o = await open(dir, {}, { isAlive: () => false });
      const t = totalOf(o.host, await onDisk(o.storage));
      expect(wealth(t), `crash at step ${k}`).toBe(all);
      expect(moments, `crash at step ${k}`).toContain(placed(t));
      found.add(placed(t));
      expect(o.errors).toEqual([]);
      await o.close();
    }
    expect(crashes).toBeGreaterThan(20);
    expect(found.size).toBeGreaterThan(3);
  }, 180_000);
});

describe('S3.6a: seats', () => {
  it('the lock: joins of one character run one after the other, in order, a failed one too; one on their way in holds a seat', async () => {
    const seats = new Seats(1);
    const said: string[] = [];
    const slow = (what: string, ok = true) => async () => {
      said.push(`${what} in`);
      await new Promise((go) => setTimeout(go, 5));
      said.push(`${what} out`);
      if (!ok) throw new Error(what);
      return what;
    };
    const a = seats.enter('pa', slow('a', false));
    const b = seats.enter('pa', slow('b'));
    await expect(seats.enter('pb', slow('c'))).rejects.toBeInstanceOf(RealmFull);
    await expect(a).rejects.toThrow('a');
    expect(await b).toBe('b');
    expect(said).toEqual(['a in', 'a out', 'b in', 'b out']);
    expect(await seats.enter('pb', slow('d'))).toBe('d'); // (nobody sat down: the seat is free again)
  });

  it('two at once: each their own actor, bags and loot; a third is refused; a name is never taken twice', async () => {
    const o = await open(fresh(), { maxPlayers: 2 });
    const h = o.host;
    const a = await h.join('pa', 'Ann');
    const last = h.join('pb', 'Bob'); // (on their way in: their seat is held)
    await expect(h.join('pc', 'Cat')).rejects.toBeInstanceOf(RealmFull);
    await last;
    await h.leave('pb');
    await expect(h.join('pc', 'ANN')).rejects.toBeInstanceOf(NameError);
    const two = await Promise.all([h.join('pc', 'Cat'), h.join('pc', 'Cat')]);
    expect(two[0]).toBe(two[1]);
    expect(h.game.roster.map((x) => x.ref)).toEqual(['p:1', 'p:3']);
    expect(a.equip.weapon!.uid).not.toBe(two[0].equip.weapon!.uid);
    as(h, 'pa', (g) => g.dropLoot(a.x + 3, a.y, null, 9));
    const l = h.game.loot[h.game.loot.length - 1];
    expect([h.intent('pc', { t: 'loot', id: l.id }), h.intent('pa', { t: 'loot', id: l.id })]).toEqual(['gone', null]);
    for (let i = 0; i < 40; i++) h.tick();
    expect(o.errors).toEqual([]);
    await o.close();
  });

  it('a document that cannot be written: the character stays carried, and comes back from the realm\'s own document', async () => {
    const dir = await laid();
    let bad = false;
    const o = await open(dir, {}, { failAt: (step, name) => { if (bad && step === 'temp-written' && name.includes('/players/')) fail('disk'); } });
    await o.host.join(WICK);
    bad = true;
    as(o.host, WICK, (g) => (g.p.gold = 4321));
    await expect(o.host.leave(WICK)).rejects.toThrow('disk');
    expect((await o.host.join(WICK)).gold).toBe(4321);
    await o.host.leave(WICK).catch(() => {});
    await o.close();
    const st = await openStorage({ dataDir: dir, saveVersionsKeep: 2 });
    expect(((await st.readDoc<any>(doc(`players/${WICK}`)))!.doc.character.gold)).toBe(1234);
    await st.close();
    const back = await open(dir);
    expect((await back.host.join(WICK)).gold).toBe(4321);
    await back.close();
  });
});

const fail = (why: string): never => {
  throw new Error(why);
};
const onDisk = (st: Storage) => Promise.all([WICK, BRYN].map(async (pid) => (await st.readDoc<any>(doc(`players/${pid}`)))!.doc));
/** Everything the realm and its characters own right now: in the realm, parked, else as their document (`disk`) says. */
function totalOf(h: Awaited<ReturnType<typeof open>>['host'], disk: any[]) {
  const r = h as unknown as { seats: Seats; playerDoc(s: any): PlayerDoc };
  const people = new Map<string, any>(disk.map((d) => [d.id, d]));
  for (const [k, d] of r.seats.parked) people.set(k, d);
  for (const [k, s] of r.seats.in) people.set(k, r.playerDoc(s));
  return { state: h.realmDoc().world as any, people: [...people.values()] };
}
