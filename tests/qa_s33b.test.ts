// QA S3.3b (places in the player's own world): attacks beyond the swarm's tests. docs/design/server-s3.md "Build plan
// S3.3b" §4, §8. Three players in every order, a day that turns while one is below, leaving and rejoining mid-omen and
// mid-fight, a seeded storm of joins / leaves / threats / uses under a set of invariants, a keeper over 10 minutes, the
// S2 realm host (one actor, a restart with a live omen). Staging: tests/s33b-kit.ts.
import { createHash } from 'crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { openStorage } from '../server/storage';
import { RealmHost } from '../server/realm';
import { RNG } from '../src/core/rng';
import { OMEN_AFTER, OMEN_RANGE, OMEN_SITES, PLACES, ROOTGRUBBER_GOLD } from '../src/data/places';
import { REALM2_SEED } from '../src/data/realm2';
import { charOf, type Actor, type PlayerWorld } from '../src/game/actor';
import { Game } from '../src/game/game';
import {
  PLACE_REF, ensurePlaces, omenReady, placeFound, placeOmen, placeStage, placeVisitAct, placesRuntime, placesTick, rootgrubber, usePlace,
} from '../src/game/places';
import { realm2Anchors } from '../src/game/realm/content';
import { realm2Plan } from '../src/game/realm/plan';
import { RUIN_DAY } from '../src/game/ruins';
import { migrate, newGame, saveJson } from '../src/game/save';
import type { AgentState, PlayerState } from '../src/game/state';
import { as, bossNear, closeRift, fresh, openRift, put, SEED, second, site, standBy, withKeeper, witness } from './s33b-kit';

// the wall clock and Math.random pinned (saves carry `savedAt`): the determinism checks compare whole saves
let rnd = 1;
beforeAll(() => {
  vi.useFakeTimers({ now: 1797000000000, toFake: ['Date'] });
  vi.spyOn(Math, 'random').mockImplementation(() => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x80000000));
});
afterAll(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
const three = () => {
  const g = fresh();
  g.s.time = 100;
  return { g, ps: [g.actor, second(g), second(g, 'Cara')] };
};
/** A player's own places (without the first actor's realm half, the stones: laying one makes the empty rest). */
const own = (p: Actor) => {
  const { stones: _realm, ...w } = p.mine.places ?? ensurePlaces({});
  return JSON.stringify(w);
};
const use = (g: Game, p: Actor, id: string) => {
  const s = standBy(g, p, id);
  return as(g, p, () => usePlace(g, s));
};
/** What the server would keep of a player who leaves: their character and their world, through JSON. */
interface Doc { ch: PlayerState; w: PlayerWorld }
function leave(g: Game, p: Actor): Doc {
  g.removeActor(p.id);
  return JSON.parse(JSON.stringify({ ch: p.ch, w: p.mine }));
}
const back = (g: Game, d: Doc) => g.addActor(d.ch.name.toLowerCase(), `p:${d.ch.name}`, d.ch, d.w);
/** An adventurer's visit to place `id`: the arrival. */
function visit(g: Game, w: AgentState, id: string) {
  const s = site(g, id);
  const [x, y] = g.world.approachTile(s.x, s.y, s.x, s.y + 3)!;
  w.x = x + 0.5;
  w.y = y + 0.5;
  placesRuntime(g).done.delete(w.id);
  g.sim.rt.get(w.id)!.path = [];
  w.task = { kind: 'idle', ref: PLACE_REF, until: g.now + 99, tx: s.x, ty: s.y };
  placeVisitAct(g, w);
}
const goods = (g: Game, p: Actor) => {
  for (const [id, n] of [['log_ash', 6], ['cinder', 1], ['hide', 2], ['herb_mirewort', 4], ['log_pine', 3]] as const) as(g, p, () => g.giveMat(p.ref, id, n));
};
const USABLE = PLACES.filter((d) => d.id !== 'gw_den').map((d) => d.id);

describe('QA S3.3b finds and days with three players', () => {
  for (const order of orders)
    it(`order ${order.join('')}: every place, used by one player at a time, moves that player's world only; the realm gains their stone`, () => {
      const { g, ps } = three();
      const alone: string[] = [];
      for (const i of order) {
        const p = ps[i];
        goods(g, p);
        for (const id of USABLE) {
          const others = ps.filter((x) => x !== p);
          const before = others.map(own);
          const stones = g.s.places?.stones ?? 0;
          const did = use(g, p, id);
          expect(others.map(own), `${id} by ${p.ref}`).toEqual(before);
          expect((g.s.places?.stones ?? 0) - stones, id).toBe(did === 'stone' ? 1 : 0);
          expect(as(g, p, () => placeFound(g, id)), id).toBe(true);
        }
        alone[i] = own(p);
      }
      // the same visits give each player the same story, whoever came first
      expect(alone[1]).toBe(alone[0]);
      expect(alone[2]).toBe(alone[0]);
      expect(g.s.places!.stones).toBe(3);
      expect([ps[1].mine.places!.stones, ps[2].mine.places!.stones]).toEqual([0, 0]);
      expect(Object.keys(ps[1].mine)).not.toContain('player');
    });

  it('the realm day turns while b is below the Stair: b lays the new day\'s stone once back up; a\'s day and stages are theirs', () => {
    const { g, ps: [a, b] } = three();
    for (const p of [a, b]) expect([use(g, p, 'gw_cairn'), use(g, p, 'mf_shrine')]).toEqual(['stone', 'clear']);
    b.rt.delve = {} as never;
    const kept = own(b);
    g.s.time += RUIN_DAY;
    expect(use(g, b, 'gw_cairn')).toBe('none'); // below: nothing of the overworld answers
    expect([use(g, a, 'gw_cairn'), use(g, a, 'mf_shrine')]).toEqual(['stone', 'clear']);
    placesTick(g, true);
    expect(own(b)).toBe(kept);
    b.rt.delve = null;
    expect([use(g, b, 'gw_cairn'), use(g, b, 'gw_cairn'), use(g, b, 'mf_shrine')]).toEqual(['stone', 'done', 'clear']);
    expect([a, b].map((p) => as(g, p, () => placeStage(g, 'mf_shrine')))).toEqual([2, 2]);
    expect(g.s.places!.stones).toBe(4);
  });

  it('a player who leaves and rejoins the same day keeps their day, finds and stages: no second stone, sack or string', () => {
    const { g, ps: [, b] } = three();
    goods(g, b);
    expect(['gw_cairn', 'gw_cache', 'ww_harp', 'gw_beetree'].map((id) => use(g, b, id))).toEqual(['stone', 'found', 'string', 'smoke']);
    const kept = own(b);
    const b2 = back(g, leave(g, b));
    placesTick(g, true);
    expect(own(b2)).toBe(kept);
    expect(['gw_cairn', 'gw_cache', 'ww_harp', 'gw_beetree'].map((id) => use(g, b2, id))).toEqual(['done', 'done', 'done', 'done']);
    expect(g.s.places!.stones).toBe(1);
  });

  it('an adventurer\'s visit to any place writes no player\'s world, whoever acts at that moment: a stone at the cairn, nothing else', () => {
    const { g, ps } = three();
    placesTick(g, true);
    for (const actor of ps)
      for (const id of USABLE) {
        const w = witness(g, id);
        const before = ps.map(own);
        const stones = g.s.places?.stones ?? 0;
        as(g, actor, () => visit(g, w, id));
        expect(ps.map(own), id).toEqual(before);
        expect((g.s.places?.stones ?? 0) - stones, id).toBe(id === 'gw_cairn' ? 1 : 0);
      }
  });
});

describe('QA S3.3b omens: leaving and rejoining', () => {
  it('b leaves mid-omen and is back while it lives: the same omen (at, mark), no new line or deed; they helped, so theirs is kept', () => {
    const { g, ps: [a, b] } = three();
    const w = witness(g, 'ar_beacon');
    openRift(g, 'ar_beacon');
    placesTick(g, true);
    const deeds = w.deeds!.length;
    const om = JSON.stringify(b.mine.places!.om);
    const doc = leave(g, b);
    g.s.time += 30;
    placesTick(g, true);
    const b2 = back(g, doc);
    placesTick(g, true);
    expect(JSON.stringify(b2.mine.places!.om)).toBe(om);
    expect(w.deeds!.length).toBe(deeds);
    charOf(g, b2).stats.rifts++;
    closeRift(g);
    g.s.time += 2;
    placesTick(g, true);
    expect(as(g, b2, () => placeOmen(g, 'ar_beacon'))).toMatchObject({ kept: true, endAt: g.now });
    expect(as(g, a, () => placeOmen(g, 'ar_beacon'))).toMatchObject({ kept: false, endAt: g.now });
    // read once: gone from their save, and a second rejoin does not bring it back
    expect(use(g, b2, 'ar_beacon')).toBe('omen');
    expect(b2.mine.places!.om).toBeUndefined();
    const b3 = back(g, leave(g, b2));
    placesTick(g, true);
    expect(as(g, b3, () => omenReady(g, 'ar_beacon'))).toBe(false);
    expect(as(g, a, () => omenReady(g, 'ar_beacon'))).toBe(true);
  });

  it('b leaves mid-omen, the threat ends, b is back after it faded for the others: it passes on their return, readable once', () => {
    const { g, ps: [a, b] } = three();
    openRift(g, 'mf_shrine');
    placesTick(g, true);
    const doc = leave(g, b);
    closeRift(g);
    placesTick(g, true);
    g.s.time += OMEN_AFTER + 5;
    placesTick(g, true);
    expect(as(g, a, () => placeOmen(g, 'mf_shrine'))).toBeUndefined();
    const b2 = back(g, doc);
    placesTick(g, true);
    expect(as(g, b2, () => placeOmen(g, 'mf_shrine'))).toMatchObject({ kept: false, endAt: g.now });
    expect(as(g, a, () => omenReady(g, 'mf_shrine'))).toBe(false);
  });

  it('a restart with a live omen, the first player back has it: the realm answers nothing twice', () => {
    const { g, ps: [, b] } = three();
    witness(g, 'ar_beacon');
    openRift(g, 'ar_beacon');
    placesTick(g, true);
    const doc = leave(g, b);
    const g2 = new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
    const w = witness(g2, 'ar_beacon');
    const deeds = (w.deeds ?? []).length;
    placesTick(g2, true);
    back(g2, doc);
    placesTick(g2, true);
    expect((w.deeds ?? []).length).toBe(deeds);
  });

  // KNOWN (planned for S3.6, the realm document): the realm's `{ key, endAt }` per place is not saved, only guessed from
  // the `om` of the players present at the first tick. Turn into `it` once the realm keeps its own answered events.
  it.fails('a restart with a live omen, a newcomer in first and its holder later: still one deed for the event', () => {
    const { g, ps: [, b] } = three();
    witness(g, 'ar_beacon');
    openRift(g, 'ar_beacon');
    placesTick(g, true);
    const doc = leave(g, b);
    const s = JSON.parse(saveJson(g.s));
    s.places = { stones: s.places.stones }; // S3.6's realm document
    s.player = newGame('Newcomer', SEED).player;
    const g2 = new Game(migrate(s), SEED);
    const w = witness(g2, 'ar_beacon');
    const deeds = (w.deeds ?? []).length;
    placesTick(g2, true);
    back(g2, doc);
    placesTick(g2, true);
    expect((w.deeds ?? []).length).toBe(deeds);
  });
});

describe('QA S3.3b Old Rootgrubber: leaving and rejoining', () => {
  const tough = () => {
    const t = three();
    for (const p of t.ps) charOf(t.g, p).xp.combat = 9000;
    return t;
  };
  const hoards = (g: Game, ref: string) => g.loot.filter((l) => l.owner === ref && l.gold === ROOTGRUBBER_GOLD).length;

  it('the waker leaves with half the damage done, c fights on: he stays awake and falls to c, who alone is paid; back again, the waker may wake him', () => {
    const { g, ps: [a, b, c] } = tough();
    expect(use(g, b, 'gw_den')).toBe('wake');
    const m = rootgrubber(g)!;
    m.contrib.set(b.ref, m.maxHp / 2);
    standBy(g, c, 'gw_den');
    g.hitMonster(m, 5, c.ref);
    const doc = leave(g, b);
    placesTick(g, true);
    expect(rootgrubber(g)).toBe(m);
    m.contrib.set(c.ref, m.maxHp / 2);
    m.hp = 1;
    g.hitMonster(m, 1e6, c.ref);
    expect([a, c].map((p) => as(g, p, () => placeFound(g, 'gw_den')))).toEqual([false, true]);
    const b2 = back(g, doc);
    expect(as(g, b2, () => placeFound(g, 'gw_den'))).toBe(false);
    expect([hoards(g, b2.ref), hoards(g, c.ref)]).toEqual([0, 1]);
    expect(use(g, c, 'gw_den')).toBe('done');
    expect(use(g, b2, 'gw_den')).toBe('wake');
  });

  it('the waker leaves and is back mid-fight under the same ref: still his player (their blows count, their first kill is theirs)', () => {
    const { g, ps: [, b, c] } = tough();
    use(g, b, 'gw_den');
    const m = rootgrubber(g)!;
    m.contrib.set(b.ref, m.maxHp / 2);
    standBy(g, c, 'gw_den');
    g.hitMonster(m, 5, c.ref);
    const doc = leave(g, b);
    placesTick(g, true);
    const b2 = back(g, doc);
    standBy(g, c, 'gw_cairn'); // c far or near no longer matters: b is by the wallow
    put(g, c, 5, 5);
    placesTick(g, true);
    expect(rootgrubber(g)).toBe(m);
    m.contrib.set(c.ref, m.maxHp / 2);
    m.hp = 1;
    g.hitMonster(m, 1e6, b2.ref);
    for (const p of [b2, c]) {
      expect(p.mine.places!.found).toContain('gw_den');
      expect(hoards(g, p.ref)).toBe(1);
    }
    expect(g.s.places?.found ?? []).not.toContain('gw_den');
  });

  it('three payees, one of whom had him already: two hoards, two marks, everyone is paid the kill', () => {
    const { g, ps: [a, b, c] } = tough();
    Object.assign(ensurePlaces(c.mine), { found: ['gw_den'], seen: ['gw_den'] });
    const was = own(c);
    use(g, b, 'gw_den');
    const m = rootgrubber(g)!;
    for (const p of [c, a, b]) m.contrib.set(p.ref, m.maxHp / 3);
    m.hp = 1;
    g.hitMonster(m, 1e6, c.ref);
    expect([a, b, c].map((p) => hoards(g, p.ref))).toEqual([1, 1, 0]);
    expect([a, b, c].map((p) => as(g, p, () => placeFound(g, 'gw_den')))).toEqual([true, true, true]);
    expect([a, b, c].map((p) => charOf(g, p).stats.kills)).toEqual([1, 1, 1]);
    expect(own(c)).toBe(was);
  });

  it('the waker leaves in the very tick he dies: the striker is paid, no crash, nothing kept of him', () => {
    const { g, ps: [a, b] } = tough();
    use(g, b, 'gw_den');
    const m = rootgrubber(g)!;
    const doc = leave(g, b);
    expect(() => g.hitMonster(m, 1e6, a.ref)).not.toThrow();
    placesTick(g, true);
    expect(rootgrubber(g)).toBeNull();
    expect(g.s.places!.found).toContain('gw_den');
    expect(doc.w.places?.found ?? []).not.toContain('gw_den');
    const b2 = back(g, doc);
    expect(use(g, b2, 'gw_den')).toBe('wake');
  });
});

describe('QA S3.3b a storm of players', () => {
  /** 250 seeded steps: joins, leaves, trips below, rifts, colossi, uses, visits, the boar; the invariants after each. */
  function storm(seed: number): string {
    rnd = 1;
    const g = fresh();
    const a = g.actor;
    g.s.time = 100;
    const r = new RNG(seed);
    const docs = new Map<string, Doc>();
    for (const name of ['Bryn', 'Cara']) docs.set(name, { ch: Object.assign(newGame(name, SEED).player, { x: g.p.x, y: g.p.y }), w: {} });
    for (const ch of [a.ch, ...[...docs.values()].map((d) => d.ch)]) ch.xp.combat = 9000;
    const w = g.s.agents[0];
    for (const x of g.s.agents) x.online = x === w;
    const rt = placesRuntime(g);
    let boss: ReturnType<typeof bossNear> | null = null;
    let event = 0; // counts threats; the realm logs each one at most once per place
    const logged = new Set<string>();
    const reads = new Set<string>();
    const hoard = new Map<string, number>();
    let log = 0;
    const tick = () => {
      // the overworld's tick changes nothing of a player below
      const below = g.roster.filter((x) => x.rt.delve);
      const kept = below.map(own);
      placesTick(g, true);
      expect(below.map(own), `seed ${seed}: a player below`).toEqual(kept);
      for (const o of rt.omenLog.slice(log)) {
        const key = `${o.site}:${o.kind}:${o.kind === 'rift' ? g.s.rift.closesAt : boss!.id}`;
        expect(logged.has(key), `seed ${seed}: ${key} answered twice`).toBe(false);
        logged.add(key);
      }
      rt.omenLog.length = 0;
      log = 0;
    };
    const live = () => (g.s.rift.active ? 1 : 0) + (boss && !boss.dead ? 1 : 0);
    for (let step = 0; step < 250; step++) {
      const p = g.roster[r.int(0, g.roster.length - 1)];
      const rest = () => g.roster.filter((x) => x !== p);
      const k = r.int(0, 13);
      const before = rest().map(own);
      const stones = g.s.places?.stones ?? 0;
      let laid = 0;
      if (k === 0 && p !== a) docs.set(p.ch.name, leave(g, p));
      else if (k === 1 && docs.size) {
        const [name, d] = [...docs][r.int(0, docs.size - 1)];
        docs.delete(name);
        const was = JSON.stringify(d.w.places ?? null);
        expect(JSON.stringify(back(g, d).mine.places ?? null)).toBe(was);
      } else if (k === 2) p.rt.delve = p.rt.delve ? null : ({} as never);
      else if (k === 3 && !g.s.rift.active) (openRift(g, r.pick(OMEN_SITES)), (g.s.rift.closesAt = 1e6 + ++event));
      else if (k === 4 && g.s.rift.active) {
        for (const x of g.roster) if (r.chance(0.5)) charOf(g, x).stats.rifts++;
        closeRift(g);
      } else if (k === 5) {
        if (boss && !boss.dead) boss.dead = true;
        else boss = bossNear(g, r.pick(OMEN_SITES));
      } else if (k <= 8) {
        const id = r.pick(USABLE);
        const om = as(g, p, () => placeOmen(g, id));
        const key = om && `${p.ref}:${id}:${om.key}`;
        const did = use(g, p, id);
        if (did === 'omen') {
          expect(reads.has(key!), `seed ${seed}: ${key} read twice`).toBe(false);
          reads.add(key!);
        }
        if (did === 'stone') laid = 1;
        if (p.rt.delve) expect(did).toBe('none');
      } else if (k === 9) {
        const id = r.pick(USABLE);
        as(g, p, () => visit(g, w, id));
        if (id === 'gw_cairn') laid = 1;
      } else if (k === 10) {
        charOf(g, p).hp = 60;
        if (use(g, p, 'gw_den') === 'wake') expect(p.mine.places!.found).not.toContain('gw_den');
      } else if (k === 11 && rootgrubber(g) && !p.rt.delve) {
        const m = rootgrubber(g)!;
        const found = new Map(g.roster.map((x) => [x.ref, !!x.mine.places?.found.includes('gw_den')]));
        g.loot.length = 0;
        g.hitMonster(m, r.chance(0.5) ? 5 : 1e6, r.chance(0.2) ? w.id : p.ref);
        for (const l of g.loot) {
          if (l.gold !== ROOTGRUBBER_GOLD) continue;
          const ref = l.owner ?? a.ref;
          expect(found.get(ref), `seed ${seed}: a second hoard for ${ref}`).toBe(false);
          hoard.set(ref, (hoard.get(ref) ?? 0) + 1);
        }
      }
      // (a kill pays the others on him too; everything else is the one player's or the realm's)
      if (k !== 11 && k > 2) expect(rest().map(own), `seed ${seed} step ${step} kind ${k}`).toEqual(before);
      expect((g.s.places?.stones ?? 0) - stones, `seed ${seed} step ${step} kind ${k}`).toBe(laid);
      g.s.time += r.chance(0.05) ? RUIN_DAY : r.int(1, 90);
      tick();
      expect(a.mine).toBe(g.s);
      for (const x of g.roster) {
        if (x !== a) expect(x.mine.places?.stones ?? 0).toBe(0);
        const om = x.mine.places?.om ?? [];
        expect(new Set(om.map((o) => o.site)).size).toBe(om.length);
        if (x.rt.delve) continue;
        // above ground: no omen of theirs outlives its threat unread as "live", and every threat by a place has one there
        expect(om.filter((o) => o.endAt === 0).every((o) => (o.kind === 'rift' ? g.s.rift.active : !!boss && !boss.dead))).toBe(true);
        for (const id of live() ? OMEN_SITES : []) {
          const s = site(g, id);
          const near = (q: { x: number; y: number }) => Math.hypot(q.x - s.x - 0.5, q.y - s.y - 0.5) <= OMEN_RANGE;
          if ((g.s.rift.active && near(g.s.rift)) || (boss && !boss.dead && near(boss)))
            expect(as(g, x, () => placeOmen(g, id))?.endAt, `seed ${seed} step ${step}: ${x.ref} has no omen at ${id}`).toBe(0);
        }
      }
      const m = rootgrubber(g);
      if (m) expect(g.roster.some((x) => !x.rt.delve && (x.ref === rt.boarBy || m.contrib.has(x.ref))) || g.roster.every((x) => !!x.rt.delve)).toBe(true);
    }
    for (const n of hoard.values()) expect(n).toBe(1);
    expect(logged.size).toBeGreaterThan(0);
    return JSON.stringify([g.s.places, g.roster.map((x) => [x.ref, x.mine]), [...docs.values()].map((d) => d.w), [...reads], [...logged], [...hoard]]);
  }

  it('10 seeds: no leak between players or into the realm, one answer and one reading per event, one hoard each; the same seed twice is the same', () => {
    const outs: string[] = [];
    for (let seed = 1; seed <= 10; seed++) outs.push(storm(seed));
    expect(storm(1)).toBe(outs[0]);
    expect(new Set(outs).size).toBe(outs.length);
    // the storms went through it all
    const all = outs.map((o) => JSON.parse(o));
    expect(all.some((o) => o[3].length > 0)).toBe(true);
    expect(all.some((o) => o[5].length > 1)).toBe(true);
  }, 120_000);
});

describe('QA S3.3b the keeper over 10 minutes', () => {
  const run = (ticks: number, trace: boolean) => {
    rnd = 1;
    const { g, a, b, k } = withKeeper();
    for (const p of [a, b]) charOf(g, p).xp.combat = 9000;
    const w = g.s.agents[0];
    let doc: Doc | null = null;
    let c: Actor | null = b;
    const bad = new Set<string>();
    if (trace)
      g.onStray = () => {
        const line = (new Error().stack ?? '').split('\n').find((l) => /game[\\/]places\.ts/.test(l));
        if (line) bad.add(line.trim());
      };
    const limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 60;
    try {
      const rt = placesRuntime(g);
      for (let i = 0; i < ticks; i++) {
        if (i % 60 === 0) rt.nextVisitAt = rt.nextWildAt = 0;
        if (i === 100) bossNear(g, 'gw_cairn');
        // b comes and goes every 40 s; whoever is in uses the next place, a too; the wallow now and then
        if (i % 800 === 400) (doc = leave(g, c!), (c = null));
        if (i % 800 === 600) (c = back(g, doc!), (c.rt.invuln = 1e9));
        if (i % 150 === 50) use(g, a, USABLE[(i / 150) % USABLE.length | 0]);
        if (i % 150 === 120 && c) use(g, c, i % 300 === 120 ? 'gw_den' : USABLE[(i / 150) % USABLE.length | 0]);
        if (i % 700 === 350) visit(g, w, 'gw_cairn');
        g.update(0.1);
      }
      const h = createHash('sha1').update(saveJson(g.s)).update(JSON.stringify([c?.mine, c && charOf(g, c), doc])).digest('hex');
      return { g, k, rt, bad: [...bad], h, w: c?.mine ?? doc!.w };
    } finally {
      Error.stackTraceLimit = limit;
    }
  };

  // (2000 ticks by default: a stack per stray read is slow; S33B_LIVE=1 runs the 10 minutes, ~50 s)
  it('b leaving and rejoining: no stray read under a places function, the keeper\'s world stays {}, both players played their own', () => {
    const o = run(process.env.S33B_LIVE ? 6000 : 2000, true);
    expect(o.bad).toEqual([]);
    expect(o.g.strayP).toBeGreaterThan(0); // (the hook runs: other systems still read the player there)
    expect(o.k.mine).toEqual({});
    expect(o.rt.wakes).toBeGreaterThan(0);
    expect(o.rt.visits + o.rt.wildVisits).toBeGreaterThan(5);
    expect(o.g.s.places!.found.length).toBeGreaterThan(5);
    expect(o.w.places!.found.length).toBeGreaterThan(3);
    expect(o.w.places!.stones).toBe(0);
    expect(saveJson(o.g.s)).not.toContain('~keeper');
  }, 180_000);

  it('the same script twice (1500 ticks) saves the same bytes', () => {
    expect(run(1500, false).h).toBe(run(1500, false).h);
  }, 120_000);
});

describe('QA S3.3b the S2 realm host', () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-qa33b-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('one actor whose world is the realm\'s through join, leave and a restart; an omen live at the restart gives no second deed, passes and is read once', async () => {
    const open = async () => {
      const storage = await openStorage({ dataDir: join(root, 'data'), saveVersionsKeep: 2 });
      const host = await RealmHost.open({ storage, log: () => {}, warm: 'none', loop: false });
      host.game.wallClock = () => 1797000000000;
      return { storage, host };
    };
    const one = (h: RealmHost) => {
      expect([h.game.roster.length, h.game.keeper]).toEqual([1, null]);
      expect(h.game.actor.mine).toBe(h.game.s);
    };
    const at = realm2Anchors(realm2Plan(REALM2_SEED)).find((x) => x.kind === 'place' && x.id === 'mf_shrine')!;
    const saw = (g: Game) => g.s.agents.flatMap((x) => x.deeds ?? []).filter((d) => d.text.includes('flare for a rift')).length;
    /** The player beside the shrine, its chunk awake. */
    const beside = async (h: RealmHost, name?: string) => {
      const p = await h.join('p1', name);
      p.x = at.x + 0.5;
      p.y = at.y + 1.5;
      h.game.invuln = 1e9;
      for (let i = 0; i < 40; i++) h.tick();
      expect(h.game.world.places!.some((s) => s.id === 'mf_shrine')).toBe(true);
      return p;
    };
    let { storage, host } = await open();
    one(host);
    await beside(host, 'Tester');
    one(host);
    // a realm of S2 has no adventurers nor rifts yet: one of each, by hand
    const who = JSON.parse(JSON.stringify(fresh().s.agents[0])) as AgentState;
    Object.assign(who, { online: true, x: at.x + 3.5, y: at.y + 0.5, deeds: [] });
    host.game.s.agents.push(who);
    Object.assign(host.game.s.rift, { active: true, x: at.x + 5, y: at.y + 3, zone: 2, bossName: 'The Hollow Mother', closesAt: host.game.now + 480, contrib: {} });
    for (let i = 0; i < 40; i++) host.tick();
    expect(host.game.s.places!.om).toMatchObject([{ site: 'mf_shrine', kind: 'rift', endAt: 0 }]);
    const deeds = saw(host.game);
    const places = JSON.stringify(host.game.s.places);
    await host.leave('p1');
    one(host);
    await host.close();
    await storage.close();

    ({ storage, host } = await open());
    try {
      one(host);
      expect(JSON.stringify(host.game.s.places)).toBe(places);
      await beside(host);
      one(host);
      expect(saw(host.game)).toBe(deeds);
      expect(deeds).toBe(1);
      expect(host.siteState().places).toBe(host.game.s.places);
      host.game.s.rift.active = false;
      for (let i = 0; i < 40; i++) host.tick();
      expect(omenReady(host.game, 'mf_shrine')).toBe(true);
      const s = host.game.world.places!.find((x) => x.id === 'mf_shrine')!;
      host.game.p.x = s.x + 0.5;
      host.game.p.y = s.y + 1.5;
      expect(usePlace(host.game, s)).toBe('omen');
      expect(host.game.s.places!.om).toBeUndefined();
    } finally {
      await host.close();
      await storage.close();
    }
  }, 120_000);
});
