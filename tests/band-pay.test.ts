// Ticket B1.4 (docs/design/realm-parties.md §2.5, §2.6): what a kill pays a company, and how a named beast meets one. The company
// is a fake with fixed answers (band-kit.ts), on the solo map: nothing here asks for the realm.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { ELITE_MARKS, beastAt } from '../src/data/beastlore';
import { MONSTER } from '../src/data/monsters';
import { ELITE_FANG } from '../src/data/talismans';
import { xpForLevel } from '../src/data/skills';
import type { Actor } from '../src/game/actor';
import { THORN_BURST_COMPANY, THORN_BURST_EVERY } from '../src/game/behaviors';
import { applyElite } from '../src/game/elites';
import { Game, type Monster, type Ref } from '../src/game/game';
import { spawnRealm2 } from '../src/game/regionals';
import { newGame } from '../src/game/save';
import { killPayees, unscale } from '../src/game/shares';
import { isSpecial } from '../src/game/sets';
import type { AgentState } from '../src/game/state';
import { FakeBand } from './band-kit';

const SEED = 3202;
const ME: Ref = 'player';

beforeEach(() => {
  // (the Sim's and the guilds' rolls are begun on the clock)
  vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
  const r = new RNG(5);
  vi.spyOn(Math, 'random').mockImplementation(() => r.next());
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** A game with nothing about; the player and `n` adventurers online, all of Combat level `lv`, in a company that is told what they get. */
function company(n = 1, lv = 20) {
  const g = new Game(newGame('Wick', SEED), SEED);
  g.monsters = [];
  g.p.goalsDone = [];
  g.checkGoals = () => {};
  g.p.xp.combat = xpForLevel(lv);
  g.recalc();
  const mates = g.s.agents.slice(0, n);
  for (const a of g.s.agents) a.online = false;
  for (const a of mates) {
    a.online = true;
    a.hp = 1e6;
    a.xp.combat = xpForLevel(lv);
    a.bag = {};
  }
  const band = new FakeBand(...mates);
  g.sim.band = band;
  return { g, band, mates };
}
const outsider = (g: Game): Actor => g.addActor('bryn', 'p:Bryn', newGame('Bryn', SEED).player);
const pays = (w: number, ...refs: Ref[]) => new Map(refs.map((r) => [r, w] as const));
const mob = (g: Game, level = 20): Monster => {
  return g.spawnLoose({ ...MONSTER.moss_slime, behavior: undefined, drops: [{ id: 'hide', chance: 0.5, min: 1, max: 1 }] }, level, g.p.x + 1, g.p.y);
};
const rolled = (g: Game): Monster => {
  const m = mob(g);
  applyElite(m, ['frenzied'], 'Grim the Test');
  return m;
};
const beast = (g: Game, level: number): Monster => spawnRealm2(g, 'hackthorn', g.p.x + 1, g.p.y, level);
const earned = (b: FakeBand, ref: Ref) => b.log.filter((l) => l[0] === 'earned' && l[1] === ref).map((l) => l.slice(2) as [xp: number, gold: number, gear: number]);

/** Fells `runs` of a kind with the same company and sums what lay on the ground for the player, and what each mate got. */
function many(runs: number, w: number, make: (g: Game) => Monster, lv = 20) {
  const { g, band, mates } = company(1, lv);
  const [a] = mates;
  band.paid = pays(w, ME, a.id);
  const you = { kills: runs, xp: 0, gold: 0, gear: 0, special: 0, goods: 0, fang: 0, gearMin: Infinity };
  const mate = { gear: 0, goods: 0, fang: 0 };
  const xp0 = g.p.xp.combat;
  for (let i = 0; i < runs; i++) {
    const m = make(g);
    g.loot.length = 0;
    band.log.length = 0;
    a.bag = {};
    g.p.xp.combat = xp0;
    a.xp.combat = xpForLevel(lv);
    g.killMonster(m, a.id);
    let gear = 0;
    for (const l of g.loot) {
      you.gold += l.gold;
      if (l.entry?.kind === 'item') {
        gear++;
        if (isSpecial(l.entry.item)) you.special++;
      } else if (l.entry?.kind === 'mat') l.entry.id === ELITE_FANG ? you.fang++ : you.goods++;
    }
    you.gear += gear;
    you.gearMin = Math.min(you.gearMin, gear);
    you.xp += g.p.xp.combat - xp0;
    // what the card is told is what lay there
    const told = earned(band, ME);
    expect(told).toHaveLength(1);
    expect(told[0][2]).toBe(gear);
    expect(told[0][0]).toBeCloseTo(g.p.xp.combat - xp0, 6);
    expect(told[0][1]).toBe(g.loot.reduce((s, l) => s + l.gold, 0));
    const his = earned(band, a.id);
    expect(his).toHaveLength(1);
    mate.gear += his[0][2];
    mate.fang += a.bag[ELITE_FANG] ?? 0;
    mate.goods += a.bag.hide ?? 0;
  }
  return { you, mate };
}

describe('company: band-pay', () => {
  it('common: xp and gold by the weight, for the player and the mate; the chances of goods and gear too', () => {
    const N = 1500;
    const all = many(N, 1, mob);
    const part = many(N, 0.65, mob);
    expect(part.you.xp / all.you.xp).toBeCloseTo(0.65, 6);
    expect(part.you.gold / all.you.gold).toBeGreaterThan(0.6);
    expect(part.you.gold / all.you.gold).toBeLessThan(0.7);
    for (const [got, whole] of [[part.you.goods, all.you.goods], [part.mate.goods, all.mate.goods]]) {
      expect(whole / N).toBeCloseTo(0.5, 1);
      expect(got / whole).toBeGreaterThan(0.57);
      expect(got / whole).toBeLessThan(0.73);
    }
    for (const [got, whole] of [[part.you.gear, all.you.gear], [part.mate.gear, all.mate.gear]]) {
      expect(got / whole).toBeGreaterThan(0.5);
      expect(got / whole).toBeLessThan(0.82);
    }
  });

  it('a rolled elite: the first piece whole; the second, each good and the fang by the weight; a mate their one extra piece whole', () => {
    const N = 4000;
    const all = many(N, 1, rolled);
    const part = many(N, 0.42, rolled);
    // (whole: two pieces and its good each time)
    expect(all.you.gearMin).toBeGreaterThanOrEqual(2);
    expect(part.you.gearMin).toBe(1);
    const more = part.you.gear / N - 1; // the second piece, and what a common kill gives
    expect(more).toBeGreaterThan(0.42);
    expect(more).toBeLessThan(0.62);
    expect(all.you.goods / N).toBeGreaterThan(1.4);
    expect(part.you.goods / N).toBeGreaterThan(0.55);
    expect(part.you.goods / N).toBeLessThan(0.7);
    for (const [got, whole] of [[part.you.fang, all.you.fang], [part.mate.fang, all.mate.fang]]) {
      expect(got / whole).toBeGreaterThan(0.3);
      expect(got / whole).toBeLessThan(0.55);
    }
    expect(all.you.special).toBeGreaterThan(20);
    expect(part.you.special / all.you.special).toBeLessThan(0.75);
    expect(part.mate.gear).toBeGreaterThanOrEqual(N);
    expect(part.mate.gear).toBeLessThan(all.mate.gear);
  });

  it('a named beast: its spoils whole for everybody; 6 levels or more over whoever is paid: for that person the weight', () => {
    const w = (you: number, mate: number) => {
      const { g, band, mates: [a] } = company(1);
      g.p.xp.combat = xpForLevel(you);
      a.xp.combat = xpForLevel(mate);
      band.paid = pays(0.65, ME, a.id);
      const m = beast(g, 30);
      const part = killPayees(g, m, ME, false, band.paid)[0].part;
      const reward = vi.spyOn(g.sim, 'rewardAgentKill');
      const player = vi.spyOn(g, 'rewardPlayerKill');
      const spoils = vi.spyOn(g.sim as unknown as { onAgentEliteKill(a: AgentState, m: Monster, w: number): void }, 'onAgentEliteKill');
      g.killMonster(m, ME);
      expect(player).toHaveBeenCalledTimes(1);
      expect(reward).toHaveBeenCalledTimes(1);
      // (xp and gold: as the company says, band-life.test.ts)
      expect(reward.mock.calls[0][2]).toBeCloseTo(m.xp * 0.65, 9);
      expect([player.mock.calls[0][2], reward.mock.calls[0][9]]).toEqual([0.65, 0.65]);
      return [part, spoils.mock.calls[0][2]];
    };
    expect(w(25, 25)).toEqual([1, 1]);
    expect(w(24, 25)).toEqual([0.65, 1]);
    expect(w(25, 24)).toEqual([1, 0.65]);
    // and its spoils: two pieces and both goods each time, or by the weight
    const near = many(150, 0.65, (g) => beast(g, 30), 25);
    expect(near.you.gearMin).toBeGreaterThanOrEqual(2);
    const over = many(150, 0.65, (g) => beast(g, 30), 24);
    expect(over.you.gearMin).toBe(1);
    expect(over.you.goods).toBeLessThan(near.you.goods);
  });

  it('each is paid once, whoever struck last; a weight of 0 pays nothing; who is not of the company is paid for the last blow as ever', () => {
    for (const last of [0, 1, 2]) {
      const { g, band, mates: [a, b] } = company(2);
      band.paid = pays(0.42, ME, a.id, b.id);
      const by = [ME, a.id, b.id][last];
      const m = mob(g);
      const gold = [a.gold, b.gold];
      g.hitMonster(m, 1e6, by);
      expect(m.dead).toBe(true);
      expect(band.log.map((l) => l[1])).toEqual([a.id, b.id, ME, m.def.id]); // (`killed` last)
      expect([a.kills, b.kills].every((k) => k > 0)).toBe(true);
      expect(a.gold - gold[0]).toBeCloseTo(earned(band, a.id)[0][1], 0);
      expect(earned(band, b.id)[0][1]).toBeGreaterThan(0);
    }
    const { g, band, mates: [a, b] } = company(2);
    band.paid = new Map([[ME, 0], [a.id, 0]]);
    const paid = vi.spyOn(g.sim, 'rewardAgentKill');
    const player = vi.spyOn(g, 'rewardPlayerKill');
    g.killMonster(mob(g), a.id);
    expect(paid).not.toHaveBeenCalled();
    expect(player).not.toHaveBeenCalled();
    g.killMonster(mob(g), b.id);
    expect(paid.mock.calls.map((c) => [(c[0] as AgentState).id, c[9]])).toEqual([[b.id, 1]]); // (the whole of it: said since the call says after it whether the beast was of a camp)
  });

  it('only who struck an elite down says so; each remembers it', () => {
    const { g, band, mates: [a, b] } = company(2);
    band.paid = pays(0.42, ME, a.id, b.id);
    a.deeds = [];
    b.deeds = [];
    g.killMonster(rolled(g), b.id);
    expect(JSON.stringify(a.deeds)).toContain('Helped bring down the elite Grim the Test.');
    expect(JSON.stringify(b.deeds)).toContain('Slew the elite Grim the Test.');
  });

  it('a ground feeds a company as it feeds one: the beast comes back as many times sooner as are paid; an elite of the land never', () => {
    const back = (paid: Map<Ref, number> | null, respawn?: number) => {
      const { g, band } = company(2);
      band.paid = paid;
      const sp = g.world.spawners[0];
      Object.assign(sp, { nextAt: 0, respawn });
      const m = mob(g);
      m.spawner = 0;
      vi.spyOn((g as unknown as { r: RNG }).r, 'range').mockImplementation(() => 10);
      g.killMonster(m, ME);
      return sp.nextAt - g.now;
    };
    const [a, b] = company(2).mates.map((x) => x.id);
    expect(back(null)).toBeCloseTo(30, 6);
    expect(back(pays(0.65, ME, a))).toBeCloseTo(15, 6);
    expect(back(pays(0.42, ME, a, b))).toBeCloseTo(10, 6);
    // (only one of them had a part in it)
    expect(back(new Map([[ME, 0], [a, 1]]))).toBeCloseTo(30, 6);
    expect(back(pays(0.65, ME, a), 1800)).toBeCloseTo(1810, 6);
  });

  it("the kill counts for the player's tally, whoever struck last, and though they never struck it", () => {
    const { g, band, mates: [a] } = company(1);
    band.paid = pays(0.65, ME, a.id);
    const m = mob(g);
    g.p.town = { tally: { day: 1, left: 0, run: { mob: m.def.id, lv: 20, n: 3 } } };
    g.hitMonster(m, 1e6, a.id);
    expect(g.p.town.tally!.run!.n).toBe(4);
  });

  it("the player's notes on beasts fill from what falls for them, once a paid kill, whoever struck last; nothing for a kill they are not paid", () => {
    const kind = { ...MONSTER.moss_slime, behavior: undefined, lean: ['sword', 'boots'], carry: 'u_hearthstride' };
    const { g, band, mates: [a] } = company(1);
    const make = (elite: boolean) => {
      const m = g.spawnLoose(kind, 60, g.p.x + 1, g.p.y);
      if (elite) applyElite(m, ['frenzied'], 'Grim the Test');
      return m;
    };
    band.paid = pays(0.65, ME, a.id);
    const own = new Set<string>();
    const cap = beastAt(MONSTER.moss_slime).at(-1)!;
    let marks = 0;
    for (let i = 0; i < 40; i++) {
      const elite = i % 4 === 3;
      g.loot.length = 0;
      const dry = g.p.beastDry?.[kind.id] ?? 0;
      g.hitMonster(make(elite), 1e9, i % 2 ? a.id : ME);
      for (const l of g.loot) if (l.entry) own.add(l.entry.kind === 'mat' ? l.entry.id : (l.entry.item.uniqueId ?? l.entry.item.base));
      expect(g.p.beasts![kind.id]).toBe((marks = Math.min(cap, marks + (elite ? ELITE_MARKS : 1))));
      expect((g.p.beastDry?.[kind.id] ?? 0) - dry).toBeLessThanOrEqual(elite ? 1 : 0);
      const listed = [...own].filter((id) => kind.carry === id || kind.lean.includes(id) || kind.drops.some((d) => d.id === id));
      const seen = g.p.beastSeen?.[kind.id] ?? {};
      expect(Object.keys(seen).sort()).toEqual(listed.sort());
      expect(Object.values(seen).every((v) => typeof v === 'number')).toBe(true);
    }
    expect(own.size).toBeGreaterThan(1);
    const before = JSON.stringify([g.p.beasts, g.p.beastSeen, g.p.beastDry]);
    band.paid = new Map([[ME, 0], [a.id, 1]]);
    g.hitMonster(make(true), 1e9, a.id);
    expect(JSON.stringify([g.p.beasts, g.p.beastSeen, g.p.beastDry])).toBe(before);
  });

  it('a player outside the company who struck it is paid as today, the company one player beside them', () => {
    const { g, band, mates: [a] } = company(1);
    const b = outsider(g);
    const m = mob(g);
    m.contrib.set(ME, 40).set(b.ref, 40).set(a.id, 40);
    const one = mob(g);
    one.contrib.set(ME, 80).set(b.ref, 40);
    const today = killPayees(g, one, ME, false).find((p) => p.a === b)!;
    band.paid = pays(0.65, ME, a.id);
    const now = killPayees(g, m, a.id, false, band.paid);
    expect(now.find((p) => p.a === b)).toEqual(today);
    expect(now.map((p) => [p.a.ref, p.w])).toEqual([[b.ref, today.w], [ME, 0.65]]);
    // an elite's spoils stay whole for them, whatever their share
    const e = rolled(g);
    e.contrib.set(ME, 90).set(b.ref, 10);
    g.killMonster(e, ME);
    expect(g.loot.filter((l) => l.owner === b.ref && l.entry?.kind === 'item').length).toBeGreaterThanOrEqual(2);
    expect(earned(band, b.ref)).toEqual([]);
  });

  /** The fake's `strikers`, as the real one counts: who of the company is on the beast. */
  const counted = (band: FakeBand) => {
    band.strikers = (m) => [ME, ...band.mates].filter((r) => m.contrib.has(r)).length;
  };

  it("a named beast's health: +60% for each mate who struck it, +50% for each further player; its own again when it gives up", () => {
    const { g, band, mates: [a, b] } = company(2);
    counted(band);
    const m = beast(g, 30);
    m.maxHp = m.hp = 1000;
    g.hitMonster(m, 10, ME);
    expect(m.maxHp).toBe(1000);
    g.hitMonster(m, 10, a.id);
    expect(m.maxHp).toBe(1600);
    g.hitMonster(m, 10, a.id);
    expect(m.maxHp).toBe(1600);
    g.hitMonster(m, 10, b.id);
    expect(m.maxHp).toBe(2200);
    const c = outsider(g);
    g.hitMonster(m, 10, c.ref);
    expect(m.maxHp).toBe(2700);
    let taken = 0;
    for (const v of m.contrib.values()) taken += v;
    expect(m.hp).toBeCloseTo(2700 - taken, 6);
    unscale(m);
    expect([m.maxHp, m.scaledFor]).toEqual([1000, 1]);
    // the blow that fells it fells it
    const n = beast(g, 30);
    g.hitMonster(n, 10, ME);
    g.hitMonster(n, 1e7, a.id);
    expect(n.dead).toBe(true);
    // a rolled elite grows for players only
    const e = rolled(g);
    e.maxHp = e.hp = 1e5;
    g.hitMonster(e, 10, ME);
    g.hitMonster(e, 10, a.id);
    expect(e.maxHp).toBe(1e5);
  });

  it('Hackthorn bursts on the second coat with two of a company on it, on the third alone', () => {
    const bursts = (on: number) => {
      const { g, band } = company(1);
      band.on = on;
      g.p.hp = 1e9;
      g.world.safeAt = () => false;
      const m = beast(g, 30);
      const out: boolean[] = [];
      for (let k = 0; k < 6; k++) {
        m.target = ME;
        m.thornUntil = m.thornOff = m.thornBurst = undefined;
        m.thornAt = g.now;
        g.updateMonsters(0.02);
        out.push(!!m.thornBurst);
      }
      expect(m.thornCoats).toBe(6);
      return out;
    };
    expect([THORN_BURST_COMPANY, THORN_BURST_EVERY]).toEqual([2, 3]);
    const third = [false, false, true, false, false, true];
    expect(bursts(0)).toEqual(third);
    expect(bursts(1)).toEqual(third);
    expect(bursts(2)).toEqual([false, true, false, true, false, true]);
  });

  it('without a company on it no roll more than before: no link, and one that answers null, leave the same state', () => {
    const run = (link: boolean) => {
      const { g, band, mates: [a] } = company(1);
      g.sim.band = link ? band : null;
      for (const by of [ME, a.id]) for (const m of [mob(g), rolled(g), beast(g, 22)]) (g.hitMonster(m, 5, ME), g.hitMonster(m, 5, a.id), g.killMonster(m, by));
      return [g.r.next(), g.sim.r.next(), JSON.stringify(g.loot), g.p.xp.combat, JSON.stringify(a)];
    };
    expect(run(true)).toEqual(run(false));
  });
});
