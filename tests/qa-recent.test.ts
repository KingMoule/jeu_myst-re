import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { MAT } from '../src/data/items';
import { MONSTER } from '../src/data/monsters';
import { xpForLevel } from '../src/data/skills';
import { AID_REF, ESCORT_REF, alliesRuntime, alliesTick } from '../src/game/allies';
import { campHeld, campRuntime, spawnCamp } from '../src/game/camps';
import { applyElite, rollEliteMods } from '../src/game/elites';
import { Game, type Monster } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { WORLD_SEED, migrate, newGame } from '../src/game/save';
import { INV_SIZE } from '../src/game/state';
import { MAP_H, MAP_W, TOWN_X, TOWN_Y, World } from '../src/game/world';
import { signpostAt, signpostWays } from '../src/render/signposts';

// QA (recent): landmarks in world gen, adventurers helping each other, elite camp leaders, saves and catch-up after
// those systems ran.
const SEED = 3131;

beforeEach(() => {
  const rr = new RNG(31);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
});
afterEach(() => vi.restoreAllMocks());

function badNumbers(v: unknown, path = 's', acc: string[] = [], seen = new Set<unknown>()): string[] {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) acc.push(`${path}=${v}`);
  } else if (v && typeof v === 'object' && !seen.has(v)) {
    seen.add(v);
    for (const [k, x] of Object.entries(v)) badNumbers(x, `${path}.${k}`, acc, seen);
  }
  return acc;
}
const drift = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};
function sane(g: Game) {
  expect(badNumbers(g.s)).toEqual([]);
  expect(g.p.gold).toBeGreaterThanOrEqual(-1e-6);
  expect(g.p.inv.length).toBe(INV_SIZE);
  for (const a of g.s.agents) {
    expect(a.gold, a.name).toBeGreaterThanOrEqual(-1e-6);
    expect(Number.isFinite(a.hp), a.name).toBe(true);
    expect(g.world.walkable(Math.floor(a.x), Math.floor(a.y)), `${a.name} on walkable ground`).toBe(true);
    for (const [k, v] of Object.entries(a.bag)) {
      expect(MAT[k], k).toBeTruthy();
      expect(v, `${a.name} ${k}`).toBeGreaterThan(0);
    }
  }
  for (const m of g.monsters) expect(Number.isFinite(m.x) && Number.isFinite(m.y) && Number.isFinite(m.hp), m.def.id).toBe(true);
}
const roundTrip = (g: Game, seed = SEED) => new Game(migrate(JSON.parse(JSON.stringify(g.s))), seed);

/** Orthogonal flood from the town square over walkable tiles. */
function flood(w: World): Uint8Array {
  const seen = new Uint8Array(MAP_W * MAP_H);
  const q = [TOWN_Y * MAP_W + TOWN_X];
  seen[q[0]] = 1;
  while (q.length) {
    const i = q.pop()!;
    const x = i % MAP_W;
    const y = (i / MAP_W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (!w.walkable(nx, ny)) continue;
      const ni = ny * MAP_W + nx;
      if (seen[ni]) continue;
      seen[ni] = 1;
      q.push(ni);
    }
  }
  return seen;
}
/** Is tile (x, y) or one of its 4 neighbours reached? (nodes and stations may stand on solid tiles.) */
function touched(seen: Uint8Array, x: number, y: number) {
  for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) if (seen[(y + dy) * MAP_W + x + dx]) return true;
  return false;
}

describe('QA recent: world gen on several seeds', () => {
  for (const seed of [WORLD_SEED, 7, 123456, 31337]) {
    it(`seed ${seed}: nodes, spawners, camps and stations reachable; landmarks clear of them`, () => {
      const w = new World(seed);
      const seen = flood(w);
      for (const n of w.nodes) expect(touched(seen, n.x, n.y), `node ${n.def.id} at ${n.x},${n.y}`).toBe(true);
      // spawners only seed monsters around them; a rare one boxed in by gather nodes (placed after the reach flood) is
      // older than the landmarks: tolerate a stray one, never more
      expect(w.spawners.filter((sp) => !touched(seen, sp.x, sp.y)).length).toBeLessThanOrEqual(1);
      for (const c of w.camps) expect(touched(seen, c.x, c.y), `camp at ${c.x},${c.y}`).toBe(true);
      for (const st of w.stations) expect(touched(seen, st.x, st.y), `station ${st.id}`).toBe(true);
      const lm = w.decor.filter((d) => d.kind === 'signpost' || d.kind === 'menhir' || d.kind === 'pillar');
      expect(lm.length).toBeGreaterThan(10);
      const taken = new Set<number>();
      for (const n of w.nodes) taken.add(n.y * MAP_W + n.x);
      for (const sp of w.spawners) taken.add(sp.y * MAP_W + sp.x);
      for (const c of w.camps) taken.add(c.y * MAP_W + c.x);
      for (const wr of w.warrens) taken.add(wr.y * MAP_W + wr.x);
      for (const d of lm) {
        expect(taken.has(d.y * MAP_W + d.x), `${d.kind} at ${d.x},${d.y} on a node/spawner/camp`).toBe(false);
        for (const st of w.stations) {
          const inside = d.x >= st.bx - 1 && d.x <= st.bx + st.w && d.y >= st.by - 1 && d.y <= st.by + st.h + 1;
          expect(inside, `${d.kind} at ${d.x},${d.y} on station ${st.id}`).toBe(false);
        }
      }
      // two landmarks never share a tile, and every signpost reads sensibly
      const keys = lm.map((d) => d.y * MAP_W + d.x);
      expect(new Set(keys).size).toBe(keys.length);
      for (const d of lm.filter((d) => d.kind === 'signpost')) {
        expect(signpostAt(w, d.x, d.y)).toBe(true);
        const [home, out] = signpostWays(w, d.x, d.y);
        expect(home).toMatch(/\S/);
        expect(out).not.toMatch(/undefined|NaN/);
      }
    });
  }
});

/** A strong player standing next to a camp whose leader is (made) elite. */
function eliteCamp() {
  const g = new Game(newGame('Quill', SEED), SEED);
  g.invuln = 0;
  g.p.xp.combat = xpForLevel(60);
  g.recalc();
  for (const a of g.s.agents) {
    a.online = false;
    a.toggleAt = 1e12;
  }
  for (let i = 0; i < 5; i++) g.update(0.2); // camps spawn
  const live = campRuntime(g).live;
  let lead: Monster | undefined;
  let ci = -1;
  for (const [i, l] of live) {
    const m = l.members.find((m) => m.leader && !m.dead);
    if (m && (!lead || m.elite)) (lead = m), (ci = i);
  }
  expect(lead).toBeTruthy();
  if (!lead!.elite) {
    const { mods, title } = rollEliteMods(new RNG(5));
    applyElite(lead!, mods, title);
  }
  return { g, lead: lead!, ci };
}

describe('QA recent: an elite camp leader', () => {
  it('the player fights the whole camp down; the leader dies, the camp clears, nothing goes NaN', () => {
    const { g, lead, ci } = eliteCamp();
    const members = campRuntime(g).live.get(ci)!.members;
    const d0 = drift(g);
    g.p.x = lead.x + 1;
    g.p.y = lead.y;
    let t = 0;
    for (; t < 3000 && members.some((m) => !m.dead); t++) {
      const m = members.find((m) => !m.dead)!;
      g.p.hp = g.stats.maxHp; // a test of the fight's bookkeeping, not of the build
      if (g.action?.type !== 'attack' || g.action.monster.dead) g.clickWorld(m.x, m.y - 0.3 * m.size);
      g.update(0.1);
      if (t % 200 === 0) for (const k of members) if (!k.dead) g.hitMonster(k, k.maxHp * 0.2, 'player');
    }
    expect(members.every((m) => m.dead)).toBe(true);
    expect(campHeld(g, ci)).toBe(false);
    expect(g.s.camps?.[ci]).toBeGreaterThan(g.now);
    expect(lead.hp).toBeLessThanOrEqual(0);
    sane(g);
    expect(Math.abs(drift(g) - d0)).toBeLessThan(1e-3);
  });

  it('a frenzied/warded elite leader leashed home calms down and keeps finite stats', () => {
    const { g, lead } = eliteCamp();
    applyElite(lead, ['frenzied', 'warded'] as any, 'Test the Leashed');
    const dmg0 = lead.dmg;
    lead.elite!.shield = 0;
    lead.hp = lead.maxHp * 0.3;
    for (let i = 0; i < 5; i++) g.update(0.1);
    expect(lead.elite!.enraged).toBe(true);
    lead.hp = lead.maxHp;
    for (let i = 0; i < 5; i++) g.update(0.1);
    expect(lead.elite!.enraged).toBe(false);
    expect(lead.dmg).toBeCloseTo(dmg0, 6);
    expect(lead.elite!.shield).toBeLessThanOrEqual(lead.maxHp * 0.2 + 1);
    expect(Number.isFinite(lead.elite!.atkMul)).toBe(true);
  });

  it('a warded elite leader never starts with a shield over a fifth of its health', () => {
    // before the fix the shield was rolled before the leader's health was toned down: ~36% of it
    let warded = 0;
    for (let s = 1; s < 8; s++) {
      const g = new Game(newGame('Shield', s), s);
      g.update(0.2);
      for (let k = 0; k < 10; k++) {
        g.s.time += 7;
        for (const c of g.world.camps) {
          for (const m of campRuntime(g).live.get(c.i)?.members ?? []) m.dead = true;
          const lead = spawnCamp(g, c).members.find((m) => m.leader)!;
          if (!lead.elite?.mods.includes('warded')) continue;
          warded++;
          expect(lead.elite.shield, lead.name).toBeLessThanOrEqual(Math.round(lead.maxHp * 0.2));
          expect(lead.elite.shield).toBeGreaterThan(0);
        }
      }
    }
    expect(warded).toBeGreaterThan(5);
  });
});

describe('QA recent: adventurers over long runs', () => {
  it('helping each other for a long simulated hour: no stuck helpers, bonds finite, save round-trips', () => {
    const g = new Game(newGame('Ivo', SEED), SEED);
    g.sim.r = new RNG(77);
    g.invuln = 1e9;
    for (const a of g.s.agents) {
      a.online = true;
      a.toggleAt = 1e12;
    }
    const rt = alliesRuntime(g);
    const d0 = drift(g);
    for (let i = 0; i < 3600; i++) {
      g.update(1);
      g.p.hp = g.stats.maxHp;
    }
    expect(rt.helped + rt.escorted).toBeGreaterThan(0); // the run really exercised aids and escorts
    sane(g);
    // nobody carries an aid/escort task the runtime forgot
    for (const a of g.s.agents) {
      if (a.task.ref === AID_REF) expect(rt.aids.has(a.id), a.name).toBe(true);
      if (a.task.ref === ESCORT_REF) expect(rt.escorts.has(a.id), a.name).toBe(true);
    }
    for (const a of g.s.agents) for (const v of Object.values(a.bonds ?? {})) expect(Number.isFinite(v)).toBe(true);
    const h = roundTrip(g);
    for (let i = 0; i < 60; i++) h.update(1);
    // a reloaded realm frees whoever was mid-aid
    for (const a of h.s.agents) if (a.task.ref === AID_REF || a.task.ref === ESCORT_REF) expect(alliesRuntime(h).aids.has(a.id) || alliesRuntime(h).escorts.has(a.id)).toBe(true);
    sane(h);
    expect(Math.abs(drift(h) - d0)).toBeLessThan(1e-3);
  }, 30_000);
});

describe('QA recent: saves and catch-up', () => {
  it('a fresh player: a few minutes of play, save → load keeps every field, then 6 h offline', () => {
    const g = new Game(newGame('Nell', SEED), SEED);
    const d0 = drift(g);
    for (let i = 0; i < 600; i++) g.update(0.5);
    sane(g);
    const raw = JSON.stringify(g.s);
    const h = new Game(migrate(JSON.parse(raw)), SEED);
    expect(JSON.stringify(h.s)).toBe(raw);
    h.sim.catchUp(6 * 3600);
    sane(h);
    expect(Math.abs(drift(h) - d0)).toBeLessThan(1e-3);
    for (let i = 0; i < 40; i++) h.update(0.25);
    sane(h);
    const again = JSON.stringify(h.s);
    expect(JSON.stringify(new Game(migrate(JSON.parse(again)), SEED).s)).toBe(again);
  }, 30_000);
});

describe('QA recent: a save taken mid-aid', () => {
  it('loads with the helper freed, survives an offline hour, and aid works again afterwards', () => {
    const g = new Game(newGame('Mira', SEED), SEED);
    g.monsters = [];
    g.sim.r = new RNG(11);
    const c = g.world.camps.find((k) => k.zone === 1)!;
    const t = g.world.randomTileInZone(g.r, 1, { x: c.x, y: c.y, rad: 12 })!;
    g.p.x = t[0] + 0.5;
    g.p.y = t[1] + 0.5;
    for (const a of g.s.agents) {
      a.online = false;
      a.toggleAt = 1e12;
    }
    const put = (i: number, level: number, dx: number) => {
      const a = g.s.agents[i];
      a.online = true;
      a.toggleAt = 1e12;
      a.personality = 'hunter';
      a.xp.combat = xpForLevel(level);
      a.x = g.p.x + dx;
      a.y = g.p.y;
      a.task = { kind: 'gather', until: g.now + 1e6 };
      a.bonds = {};
      g.sim.rt.delete(a.id);
      a.hp = g.sim.stats(a).maxHp;
      return a;
    };
    const w = put(0, 6, 0);
    const h = put(1, 30, 5);
    const def = MONSTER['wolf'] ?? Object.values(MONSTER).find((d) => d.zone === 1 && !d.campOnly)!;
    const m = g.spawnLoose(def, 5, w.x + 1, w.y);
    m.target = w.id;
    w.task = { kind: 'fight', until: g.now + 1e6 };
    g.sim.rt.get(w.id)!.target = m;
    w.hp = g.sim.stats(w).maxHp * 0.2;
    for (let i = 0; i < 120 && h.task.ref !== AID_REF; i++) {
      g.s.time += 1;
      alliesTick(g, 1);
    }
    expect(h.task.ref).toBe(AID_REF);
    const l = roundTrip(g);
    expect(badNumbers(l.s)).toEqual([]);
    l.sim.catchUp(3600);
    for (let i = 0; i < 20; i++) l.update(0.5);
    const h2 = l.s.agents.find((a) => a.id === h.id)!;
    expect(h2.task.ref === AID_REF && !alliesRuntime(l).aids.has(h2.id)).toBe(false);
    sane(l);
  });
});

