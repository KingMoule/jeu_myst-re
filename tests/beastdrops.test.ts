// Monster lore, the revised tables (docs/design/monster-lore.md §3, ticket B1).
import { describe, expect, it } from 'vitest';
import { BEAST_TUNING, QUICK_STUDY, RARE_ROW } from '../src/data/beastlore';
import { ELITE_CHANCE, ELITE_LOOT, ELITE_MIN_LEVEL } from '../src/data/elites';
import { BASE, DROP_BASES, MAT } from '../src/data/items';
import { MONSTER, MONSTERS, ZONES, monsterStats, type DropRow } from '../src/data/monsters';
import { REALM2_SEED } from '../src/data/realm2';
import { RECIPES } from '../src/data/recipes';
import { SEASONS } from '../src/data/seasons';
import { UNIQUE } from '../src/data/uniques';
import { applyElite, onEliteDeath } from '../src/game/elites';
import { Game } from '../src/game/game';
import { realm2Chunk } from '../src/game/realm/chunk';
import { realm2Plan } from '../src/game/realm/plan';
import { newGame } from '../src/game/save';
import { absentGoods } from '../src/game/sim';
import { ROWS_BEFORE as BEFORE } from './beast-rows-before';

const KINDS = Object.values(MONSTER).filter((d) => !d.regional);

/** What an hour with a kind is worth, coin and goods at base value (monster-lore.md §3.6), its elites under the rule of the time. */
function hour(kind: string, rows: DropRow[], again: number): number {
  const def = MONSTER[kind];
  const level = def.band?.[0] ?? ZONES[def.zone].minLevel + def.levelOffset;
  let goods = 0;
  rows.forEach((d, i) => {
    const qty = (d.min + d.max) / 2;
    goods += (d.chance * qty + ELITE_CHANCE * (i === 0 || !again ? d.max * ELITE_LOOT.matMul : Math.min(1, d.chance * again) * qty)) * MAT[d.id].baseValue;
  });
  return (3600 / (10 * def.hpMul + 8)) * (monsterStats(level, def).gold + goods);
}

/** An elite of a kind felled by the player: what it left, gear as its unique or base. */
function fell(g: Game, kind: string, level: number): { id: string; qty: number }[] {
  const m = g.spawnLoose(MONSTER[kind], level, g.p.x, g.p.y);
  applyElite(m, ['hardened'], 'X the Stubborn');
  const from = g.loot.length;
  onEliteDeath(g, m, g.actor.ref, [{ a: g.actor, w: 1 }]);
  g.monsters.splice(g.monsters.indexOf(m), 1);
  return g.loot.splice(from).flatMap((l) => (l.entry?.kind === 'mat' ? [{ id: l.entry.id, qty: l.entry.qty }] : l.entry?.kind === 'item' ? [{ id: l.entry.item.uniqueId ?? l.entry.item.base, qty: 1 }] : []));
}

/** The named beast a unique is the signature of (not of the general pool), if any. */
const ownOf = (id: string) => (UNIQUE[id] as { regional?: string }).regional;

describe('the revised tables (B1)', () => {
  it('awake: hearsay and the elites\' rule', () => {
    expect(BEAST_TUNING).toEqual({ hearsay: 0.1, eliteRow: 3 });
  });

  it('every kind: its goods exist in MAT, the first row is 4% or more, lean is one or two of DROP_BASES, carry a unique of the general pool', () => {
    for (const d of Object.values(MONSTER)) {
      expect(d.drops[0].chance, d.id).toBeGreaterThanOrEqual(0.04);
      expect(new Set(d.drops.map((r) => r.id)).size, d.id).toBe(d.drops.length);
      for (const r of d.drops) {
        expect(MAT[r.id], `${d.id} ${r.id}`).toBeTruthy();
        expect(r.min >= 1 && r.max >= r.min && r.chance > 0 && r.chance <= 1, `${d.id} ${r.id}`).toBe(true);
      }
      if (d.regional) expect(d.lean, d.id).toBeUndefined();
      else expect(d.lean!.length === 1 || d.lean!.length === 2, d.id).toBe(true);
      for (const b of d.lean ?? []) expect(DROP_BASES.some((x) => x.id === b), `${d.id} ${b}`).toBe(true);
      if (d.carry) {
        const u = UNIQUE[d.carry];
        expect(u && u.campZone === undefined && !u.place && !u.quest && [undefined, d.id].includes(ownOf(d.carry)), `${d.id} ${d.carry}`).toBe(true);
      }
    }
    // the kinds are told apart by more than one good
    expect(new Set(Object.values(MONSTER).flatMap((d) => d.drops.map((r) => r.id))).size).toBeGreaterThanOrEqual(42);
  });

  it('what gatherers bring falls to players only; the realm\'s absent goods and the seasons\' fall from none', () => {
    const theirs = /^(ore|bar|log|herb|crop|seed|st)_|^mote_/;
    // (rows of before the revision, or a beast that is made of it: a stump's logs, a shell's fish)
    const kept = new Set(['snagroot log_pine', 'snagroot log_oak']);
    for (const d of KINDS)
      for (const r of d.drops) {
        const fish = r.id.startsWith('fish_') && r.id !== 'fish_minnow';
        if (!kept.has(`${d.id} ${r.id}`)) expect(!!r.own, `${d.id} ${r.id}`).toBe(theirs.test(r.id) || fish);
      }
    const g = new Game(newGame('Wick', 5), 5);
    const absent = absentGoods(Object.assign(Object.create(g), { chunked: true }) as Game)!;
    const never = new Set([...absent, ...SEASONS.flatMap((s) => [s.mat, s.tonic])]);
    for (const d of Object.values(MONSTER)) for (const r of d.drops) expect(never.has(r.id), `${d.id} ${r.id}`).toBe(false);
  });

  it('an adventurer of the realm weighs a beast by the rows they get, not by a player\'s own', () => {
    const g = new Game(newGame('Wick', 5), 5);
    const a = g.s.agents[0];
    a.beliefs.ore_cobalt = MAT.ore_cobalt.baseValue * 3;
    const pull = (d: DropRow[]) => (g.sim as unknown as { dropPull(x: typeof a, d: DropRow[]): number }).dropPull(a, d);
    expect(pull(MONSTER.golem.drops)).toBe(pull(MONSTER.golem.drops.filter((r) => !r.own)));
  });

  it('each solo land has a kind that leans to each of the twelve bases\' slots', () => {
    const slots = new Set(DROP_BASES.map((b) => b.slot));
    for (const z of ZONES.slice(1)) {
      const got = new Set(MONSTERS.filter((m) => m.zone === z.id && !m.realm).flatMap((m) => m.lean ?? []).map((b) => BASE[b].slot));
      expect([...slots].filter((s) => !got.has(s)), z.name).toEqual([]);
    }
  });

  it('QUICK_STUDY is exactly the ordinary kinds with no row under RARE_ROW and no carry', () => {
    const quick = Object.values(MONSTER).filter((d) => !d.regional && !d.campOnly && !d.carry && d.drops.every((r) => r.chance >= RARE_ROW)).map((d) => d.id);
    expect(quick.sort()).toEqual([...QUICK_STUDY].sort());
  });

  it('each carrier can hold its unique, in solo and on the realm: elites of it spawn at minIlvl - 1 or above', () => {
    const need = (d: { carry?: string }) => Math.max(ELITE_MIN_LEVEL, UNIQUE[d.carry!].minIlvl - 1);
    const carriers = Object.values(MONSTER).filter((d) => d.carry);
    expect(new Set(carriers.map((d) => d.carry!).filter((id) => !ownOf(id))).size).toBe(9);
    const world = new Game(newGame('Wick', 5), 5).world;
    const solo = new Set(world.spawners.filter((s) => s.def.carry && s.level >= need(s.def)).map((s) => s.def.id));
    for (const d of carriers) if (!d.realm) expect(solo.has(d.id), `solo ${d.id}`).toBe(true);
    // the realm: chunk by chunk, until each has been met
    const left = new Set(carriers.map((d) => d.id));
    const plan = realm2Plan(REALM2_SEED);
    for (let i = 0; i < 1024 && left.size; i++) {
      const k = (i * 421) % 1024;
      for (const s of realm2Chunk(plan, k % 32, k >> 5).spawners) if (s.def.carry && s.level >= need(s.def)) left.delete(s.def.id);
    }
    expect([...left]).toEqual([]);
  });

  it('worth by kind and by land against a frozen copy of the rows before: inside §3.6, the exceptions by name', () => {
    // (the worst pay of their lands; and pennies, in a newcomer's first minutes)
    const more: Record<string, number> = { bandit: 0.3, raider: 0.12, moss_slime: 0.16, thicket_whelp: 0.08 };
    const land: Record<string, [number, number]> = {};
    // (the wild ones, docs/design/wild2.md, were made after the revision: they have no rows of before)
    const then = KINDS.filter((d) => !d.wild);
    expect(Object.keys(BEFORE).sort()).toEqual(then.map((d) => d.id).sort());
    for (const d of then) {
      const [was, now] = [hour(d.id, BEFORE[d.id], 0), hour(d.id, d.drops.filter((r) => !r.late), BEAST_TUNING.eliteRow)];
      expect(now / was, d.id).toBeGreaterThan(0.9);
      expect(now / was, d.id).toBeLessThan(1 + (more[d.id] ?? 0.06));
      const l = (land[d.realm ? 'realm' : d.zone] ??= [0, 0]);
      l[0] += was;
      l[1] += now;
    }
    for (const [k, [was, now]] of Object.entries(land)) expect(Math.abs(now / was - 1), k).toBeLessThan(0.06);
  });

  it('an elite golem: 4 cinders, cobalt one time in five', () => {
    const g = new Game(newGame('Wick', 5), 5);
    let cobalt = 0;
    const N = 600;
    for (let i = 0; i < N; i++) {
      const got = fell(g, 'golem', 34);
      expect(got.filter((x) => x.id === 'cinder')).toEqual([{ id: 'cinder', qty: 4 }]);
      const c = got.filter((x) => x.id === 'ore_cobalt');
      if (c.length) (cobalt++, expect(c[0].qty >= 1 && c[0].qty <= 2).toBe(true));
    }
    expect(cobalt / N).toBeGreaterThan(0.15);
    expect(cobalt / N).toBeLessThan(0.27);
  });

  it('20,000 paid elite wraiths: the general roll gives as many uniques as before, the Sliver comes by its own count besides, never more than 100 kills apart by much', () => {
    const g = new Game(newGame('Wick', 5), 5);
    let [others, slivers, dry, worst] = [0, 0, 0, 0];
    const N = 20_000;
    for (let i = 0; i < N; i++) {
      const got = fell(g, 'wraith', 45);
      dry++;
      for (const x of got) {
        if (x.id === 'u_pale_sliver') (slivers++, (worst = Math.max(worst, dry)), (dry = 0));
        else if (UNIQUE[x.id]) others++;
      }
      if (i % 500 === 0) g.floaters.length = 0;
    }
    // today's roll: 1% (its magic find besides), one in nine of it the Sliver
    expect(others).toBeGreaterThan(N * 0.01 * (8 / 9) * 0.8);
    expect(others).toBeLessThan(N * 0.01 * (8 / 9) * 1.35);
    // its own count: one in 33 elites or so, and none waits for very long
    expect(N / slivers).toBeGreaterThan(24);
    expect(N / slivers).toBeLessThan(40);
    expect(worst).toBeLessThan(150);
  });

  it('the new recipes cost less than they give at base value', () => {
    for (const id of ['tan_cure_coil', 'brew_shardphilter']) {
      const r = RECIPES.find((x) => x.id === id)!;
      const cost = r.inputs.reduce((s, i) => s + MAT[i.id].baseValue * i.qty, 0);
      const gives = MAT[r.outMat!.id].baseValue * r.outMat!.qty;
      expect(cost, id).toBeLessThan(gives);
      expect(cost, id).toBeGreaterThan(gives * 0.6);
    }
  });
});
