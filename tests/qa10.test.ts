import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { MAT } from '../src/data/items';
import { RECIPE } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { makeGearContract, playerGearHandIn, tickGear } from '../src/game/contracts';
import { beginDelve, delveEntrance, SIGILS } from '../src/game/dungeon';
import { Game } from '../src/game/game';
import { ensureGranary, fillOrder, GRANARY_MAX, tickGranary } from '../src/game/granary';
import { addItem, addMat, countMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { migrate, newGame } from '../src/game/save';
import { World } from '../src/game/world';

const SEED = 1010;

function game(seed = SEED): Game {
  return new Game(newGame('Questor', seed), seed);
}
const roundTrip = (g: Game, mut?: (raw: any) => void) => {
  const raw = JSON.parse(JSON.stringify(g.s));
  mut?.(raw);
  return new Game(migrate(raw), SEED);
};
function badNumbers(v: unknown, path = 's', out: string[] = [], seen = new Set<unknown>()): string[] {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) out.push(`${path}=${v}`);
  } else if (v && typeof v === 'object' && !seen.has(v)) {
    seen.add(v);
    for (const [k, x] of Object.entries(v)) badNumbers(x, `${path}.${k}`, out, seen);
  }
  return out;
}
const at = (g: Game, id: Parameters<World['station']>[0]) => {
  const st = g.world.station(id);
  g.p.x = st.x + 0.5;
  g.p.y = st.y + 0.5;
  g.path = [];
};
const snapshot = (w: World) =>
  JSON.stringify({
    t: Array.from(w.tiles),
    s: Array.from(w.solid),
    z: Array.from(w.zone),
    r: Array.from(w.reach),
    n: w.nodes.map((n) => [n.idx, n.def.id, n.x, n.y, n.charges, n.respawnAt, n.users]),
    na: [...w.nodeAt.keys()],
    sp: w.spawners.map((s) => [s.idx, s.def.id, s.x, s.y, s.level, s.max, s.alive, s.nextAt]),
    st: w.stations,
    d: w.decor,
    wa: w.warrens,
    wk: [...w.warrenAt.keys()],
  });

describe('QA10: cached world generation', () => {
  it('a cached world is identical to a freshly generated one, and every copy owns its mutable state', () => {
    const fresh = new World(4242); // first world of this seed in this file: really generated
    const before = snapshot(fresh);
    const copy = new World(4242);
    expect(snapshot(copy)).toBe(before);
    // mutate everything a game touches at runtime on one copy
    copy.tiles[5000] = 99;
    copy.solid[5000] = 1;
    copy.nodes[0].charges = -7;
    copy.nodes[0].respawnAt = 1e9;
    copy.nodes[0].users = 3;
    copy.spawners[0].alive = 42;
    copy.spawners[0].nextAt = 77;
    copy.stations[0].x = -1;
    copy.warrens.length = 0;
    copy.nodeAt.clear();
    expect(snapshot(fresh)).toBe(before);
    expect(snapshot(new World(4242))).toBe(before);
    // node lookup points at this world's own nodes
    const w = new World(4242);
    for (const [k, n] of w.nodeAt) {
      expect(w.nodes.includes(n)).toBe(true);
      expect(w.idx(n.x, n.y)).toBe(k);
    }
    for (const [, x] of w.warrenAt) expect(w.warrens.includes(x)).toBe(true);
  });

  it('two games never share world state (a depleted node in one is fresh in the other)', () => {
    const a = game();
    const b = game();
    expect(a.world).not.toBe(b.world);
    a.world.nodes[3].charges = 0;
    a.world.nodes[3].respawnAt = 999;
    expect(b.world.nodes[3].charges).toBeGreaterThan(0);
    expect(b.world.nodes[3].respawnAt).toBe(0);
    expect(a.world.spawners.map((s) => s.alive)).toEqual(b.world.spawners.map((s) => s.alive));
  });
});

describe('QA10: new player, granary and gear orders', () => {
  it('a fresh character plays 15 minutes of live realm: boards fill, nothing goes NaN, a save round-trips', () => {
    const g = game();
    for (let t = 0; t < 900; t += 0.25) g.update(0.25);
    const b = ensureGranary(g.s);
    expect(b.open.length).toBeGreaterThan(0);
    expect(b.open.length).toBeLessThanOrEqual(GRANARY_MAX);
    expect((g.s.contracts.gear ?? []).length).toBeGreaterThan(0);
    expect(badNumbers(g.s)).toEqual([]);
    const h = roundTrip(g);
    expect(h.s.granary).toEqual(g.s.granary);
    expect(h.s.contracts.gear).toEqual(g.s.contracts.gear);
    expect(h.s.contracts.gearNextId).toBe(g.s.contracts.gearNextId);
  });

  it('hands in a gear order, survives a save, and the same order cannot be paid twice', () => {
    const g = game();
    const gc = makeGearContract(g.s, 1, g.now);
    g.s.contracts.gear = [gc];
    g.s.contracts.gearNextId = 2;
    const it = makeItem(new RNG(3), gc.base, 3, gc.minIlvl + 2, gc.minRarity);
    addItem(g.p.inv, it);
    const h = roundTrip(g);
    const gold = h.p.gold;
    expect(playerGearHandIn(h, 1)).toBe('ok');
    expect(h.p.gold).toBeGreaterThan(gold);
    expect(playerGearHandIn(h, 1)).toBe('gone');
    const k = roundTrip(h);
    expect((k.s.contracts.gear ?? []).some((x) => x.id === 1)).toBe(false);
    expect(k.s.contracts.gearDone).toBe(1);
  });

  it('damaged gear-order ids never leave two orders sharing an id (one hand-in would clear both)', () => {
    const g = game();
    const o1 = makeGearContract(g.s, 1, g.now);
    const o2 = { ...makeGearContract(g.s, 2, g.now), id: 1 };
    g.s.contracts.gear = [o1, o2];
    const h = roundTrip(g, (raw) => (raw.contracts.gearNextId = 1));
    const ids = (h.s.contracts.gear ?? []).map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(h.s.contracts.gearNextId!).toBeGreaterThan(Math.max(...ids));
    // the board keeps posting fresh, unique ids
    h.s.contracts.gear = (h.s.contracts.gear ?? []).slice(0, 1);
    h.s.contracts.gearNextAt = 0;
    tickGear(h.s);
    const ids2 = (h.s.contracts.gear ?? []).map((x) => x.id);
    expect(new Set(ids2).size).toBe(ids2.length);
  });

  it('a damaged granary board (bad ids, absurd seed counts) repairs into fillable orders', () => {
    const g = game();
    const h = roundTrip(g, (raw) => {
      raw.granary = {
        open: [
          { id: 'x', patron: 'p', mat: 'crop_hearthroot', qty: 5, gold: 50, xp: 10, seeds: { id: 'seed_hearthroot', qty: 1e12 }, postedAt: 0 },
          { id: 4, patron: 'p', mat: 'crop_hearthroot', qty: 5, gold: 50, xp: 10, seeds: { id: 'seed_hearthroot', qty: '3' }, postedAt: 0 },
          { id: 4, patron: 'p', mat: 'food_rootstew', qty: 3, gold: 50, xp: 10, seeds: { id: 'seed_hearthroot', qty: 2 }, postedAt: 0 },
        ],
        nextId: 2,
        nextAt: 0,
        filled: 0,
        byPlayer: 0,
      };
    });
    const b = ensureGranary(h.s);
    expect(Number.isFinite(b.nextId)).toBe(true);
    const ids = b.open.map((o) => o.id);
    for (const id of ids) expect(Number.isInteger(id)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    for (const o of b.open) expect(Number.isInteger(o.seeds.qty) && o.seeds.qty >= 1 && o.seeds.qty <= 10).toBe(true);
    // every order can be filled
    at(h, 'field');
    for (const o of [...b.open]) {
      addMat(h.p.inv, o.mat, o.qty);
      expect(fillOrder(h, o.id)).toBe(true);
    }
    expect(b.open.length).toBe(0);
    // and new ones post with valid ids
    b.nextAt = 0;
    tickGranary(h, new RNG(1));
    expect(Number.isInteger(b.open[0].id)).toBe(true);
    expect(badNumbers(h.s)).toEqual([]);
  });

  it('filling a granary order with full bags mails the seeds instead of losing them', () => {
    const g = game();
    const b = ensureGranary(g.s);
    b.open = [{ id: 1, patron: 'the Low Lantern inn', mat: 'crop_hearthroot', qty: 10, gold: 80, xp: 50, seeds: { id: 'seed_hearthroot', qty: 3 }, postedAt: g.now }];
    for (let i = 0; i < g.p.inv.length; i++) g.p.inv[i] = null;
    // one stack of 15: handing in 10 frees no slot
    addMat(g.p.inv, 'crop_hearthroot', 15);
    for (let i = 0; i < g.p.inv.length; i++) if (!g.p.inv[i]) g.p.inv[i] = { kind: 'mat', id: 'ore_copper', qty: 99 } as any;
    at(g, 'field');
    const earned = g.p.stats.goldEarned;
    expect(fillOrder(g, 1)).toBe(true);
    expect(countMat(g.p.inv, 'seed_hearthroot')).toBe(0);
    expect(g.s.market.mailbox.mats.seed_hearthroot).toBe(3);
    expect(g.p.stats.goldEarned - earned).toBe(80);
  });
});

describe('QA10: sigils and delves', () => {
  it('carve a sigil at the Forge, break it at the Stair, save mid-descent: it is spent and the player is back outside', () => {
    const g = game();
    g.p.xp.smithing = xpForLevel(20);
    g.recalc();
    const rcp = RECIPE.forge_sigil_gloam;
    for (const i of rcp.inputs) addMat(g.p.inv, i.id, i.qty);
    at(g, 'forge');
    g.craftStart(rcp.id, 1);
    for (let t = 0; t < 10 && countMat(g.p.inv, 'sigil_gloam') === 0; t += 0.1) g.update(0.1);
    expect(countMat(g.p.inv, 'sigil_gloam')).toBe(1);
    const run = beginDelve(g, 1, 'sigil_gloam');
    expect(run.sigil).toBe('sigil_gloam');
    expect(countMat(g.p.inv, 'sigil_gloam')).toBe(0);
    for (let t = 0; t < 5; t += 0.25) g.update(0.25);
    const h = roundTrip(g);
    expect(h.delve).toBeNull();
    expect(h.p.inDelve).toBeUndefined();
    const [ex, ey] = delveEntrance(h.world);
    expect(Math.floor(h.p.x)).toBe(ex);
    expect(Math.floor(h.p.y)).toBe(ey + 1);
    expect(countMat(h.p.inv, 'sigil_gloam')).toBe(0);
    expect(h.world.walkable(Math.floor(h.p.x), Math.floor(h.p.y))).toBe(true);
  });

  it('a week offline while below ground: the realm catches up on the overworld and the run is intact', () => {
    const g = game();
    for (let t = 0; t < 60; t += 0.5) g.update(0.5);
    const over = g.world;
    beginDelve(g, 1);
    const floorWorld = g.world;
    const px = g.p.x;
    g.sim.catchUp(86400 * 7, { step: 400 });
    expect(g.delve).not.toBeNull();
    expect(g.world).toBe(floorWorld);
    expect(g.delve!.over.world).toBe(over);
    expect(g.p.x).toBe(px);
    expect(badNumbers(g.s)).toEqual([]);
    expect(ensureGranary(g.s).open.length).toBeLessThanOrEqual(GRANARY_MAX);
    expect((g.s.contracts.gear ?? []).length).toBeLessThanOrEqual(2);
    for (const a of g.s.agents) {
      for (const id of ['warden_shard', ...SIGILS.map((s) => s.id)]) expect(a.bag[id] ?? 0).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(a.deepest ?? 0)).toBe(true);
    }
    const h = roundTrip(g);
    expect(badNumbers(h.s)).toEqual([]);
  });

  it('damaged delve fields on load: bogus checkpoint, inDelve flag, agent depth records', () => {
    const g = game();
    for (let t = 0; t < 30; t += 0.5) g.update(0.5);
    const h = roundTrip(g, (raw) => {
      raw.player.deepest = 'deep';
      raw.player.checkpoint = 1e9;
      raw.player.inDelve = 'yes';
      for (const a of raw.agents) {
        a.deepest = 'NaN';
        a.bag.sigil_gloam = -3;
      }
    });
    expect(h.p.deepest).toBe(0);
    expect(h.p.checkpoint).toBe(0);
    expect(h.p.inDelve).toBeUndefined();
    for (const a of h.s.agents) {
      expect(a.deepest === undefined || (Number.isFinite(a.deepest) && a.deepest >= 0)).toBe(true);
      expect((a.bag.sigil_gloam ?? 0) >= 0).toBe(true);
    }
    h.sim.catchUp(86400, { step: 600 });
    expect(badNumbers(h.s)).toEqual([]);
    expect(Object.keys(MAT).includes('sigil_gloam')).toBe(true);
  });
});
