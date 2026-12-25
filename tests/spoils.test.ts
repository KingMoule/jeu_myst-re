// What things have left the player (src/game/spoils.ts, docs/design/wiki.md §2.1): the record under the encyclopedia's tables.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { CROPS } from '../src/data/crops';
import { BASE, MAT, NODE_DEFS } from '../src/data/items';
import { LORE_BY_NODE } from '../src/data/lore';
import { CAMP_KINDS, MONSTER, RIFT_BOSSES } from '../src/data/monsters';
import { TRAP_TIERS } from '../src/data/trapping';
import { SET, UNIQUE, UNIQUES } from '../src/data/uniques';
import { WORLD_BOSS } from '../src/data/worldbosses';
import { SOLO_REF, charOf } from '../src/game/actor';
import { campRuntime, spawnCamp } from '../src/game/camps';
import { enterDelve } from '../src/game/dungeon';
import { applyElite } from '../src/game/elites';
import { harvest } from '../src/game/farming';
import { Game, type Monster } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { playerHarvest } from '../src/game/lore';
import { placeSite, rootgrubber, usePlace } from '../src/game/places';
import { spawnRealm2 } from '../src/game/regionals';
import { HARNESS_START, buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { migrate, newGame, saveJson } from '../src/game/save';
import { makeUnique } from '../src/game/sets';
import { fellFrom, gotCount, haulKeys, haulOf, noteHarvest, sanitizeSpoils, xpEach } from '../src/game/spoils';
import { tendWarren } from '../src/game/trapping';
import { WB_STAY, spawnWorldBoss } from '../src/game/worldboss';
import { RealmView, bindGame } from '../src/net/realmview';
import { FakeBand } from './band-kit';
import { BRYN, WICK, as, layOut, open, v1, viewer } from './s36-kit';

const SEED = 4102;
const undo: (() => unknown)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const f of undo.splice(0).reverse()) await f();
});

/** A game with nothing about, the player's own drops only. */
function field(seed = SEED): Game {
  const g = new Game(newGame('Wick', seed), seed);
  g.monsters = [];
  g.checkGoals = () => {};
  for (const a of g.s.agents) a.online = false;
  g.r = new RNG(seed);
  return g;
}
/** A beast of a kind beside the player, struck by them alone (or by those of `by`, in equal parts). */
function beast(g: Game, kind: string, o: { elite?: boolean; leader?: boolean; by?: string[]; level?: number } = {}): Monster {
  const m = g.spawnLoose(MONSTER[kind], o.level ?? 12, g.p.x, g.p.y);
  if (o.elite) applyElite(m, ['hardened'], 'X the Stubborn');
  if (o.leader) m.leader = true;
  for (const r of o.by ?? [g.actor.ref]) m.contrib.set(r, m.maxHp / (o.by?.length ?? 1));
  return m;
}
/** What lies on the ground, by id, and its coin; the ground is cleared. */
function ground(g: Game) {
  const by: Record<string, number> = {};
  let coin = 0;
  for (const l of g.loot) {
    coin += l.gold;
    const e = l.entry;
    if (e) by[e.kind === 'mat' ? e.id : e.item.uniqueId ?? e.item.setId ?? e.item.base] = (by[e.kind === 'mat' ? e.id : e.item.uniqueId ?? e.item.setId ?? e.item.base] ?? 0) + (e.kind === 'mat' ? e.qty : 1);
  }
  g.loot = [];
  return { by, coin };
}
const qtys = (g: Game, key: string, p = g.p) => Object.fromEntries((haulOf(p, key)?.finds ?? []).map((f) => [f.id, f.qty]));
const sumOf = (a: Record<string, number>, b: Record<string, number>) => {
  const out = { ...a };
  for (const [k, n] of Object.entries(b)) out[k] = (out[k] ?? 0) + n;
  return out;
};

describe('the record of what fell', () => {
  it('no id is two things, and no kind of beast is a kind of node', () => {
    const ids = [MAT, UNIQUE, SET, BASE].flatMap((t) => Object.keys(t));
    expect(new Set(ids).size).toBe(ids.length);
    const kinds = [...Object.keys(MONSTER), ...NODE_DEFS.map((d) => d.id), ...Object.keys(WORLD_BOSS), ...RIFT_BOSSES.map((b) => b.id)];
    expect(new Set(kinds).size).toBe(kinds.length);
  });

  it('solo: exactly what falls is recorded, left on the ground or not, and picking it up adds nothing', () => {
    const g = field();
    for (const k of ['felled', 'spoils', 'got']) expect(k in g.p, k).toBe(false);
    let all: Record<string, number> = {};
    let coin = 0;
    for (let i = 0; i < 60; i++) {
      g.killMonster(beast(g, 'moss_slime'), SOLO_REF);
      const left = ground(g);
      all = sumOf(all, left.by);
      coin += left.coin;
    }
    const h = haulOf(g.p, 'moss_slime')!;
    expect(h).toMatchObject({ kills: 60, coin, coinEach: coin / 60, before: [] });
    expect(qtys(g, 'moss_slime')).toEqual(all);
    for (const f of h.finds) {
      expect(f.times <= 60 && f.qty >= f.times && f.first >= 1 && f.first <= 60 && f.rate === f.times / 60, f.id).toBe(true);
      expect(f.name && f.icon, f.id).toBeTruthy();
    }
    expect(h.sinceNew).toBe(60 - Math.max(...h.finds.map((f) => f.first)));
    expect(h.gear).toBe(h.finds.filter((f) => f.what === 'gear').reduce((s, f) => s + f.qty, 0));

    // full bags: it fell all the same; empty ones: nothing is counted twice
    g.p.inv.fill({ kind: 'item', item: makeUnique(new RNG(1), UNIQUES[0], 20) });
    vi.spyOn(g.r, 'chance').mockReturnValue(true);
    g.killMonster(beast(g, 'moss_slime'), SOLO_REF);
    const after = JSON.stringify([g.p.felled, g.p.spoils, g.p.got]);
    expect(haulOf(g.p, 'moss_slime')!.kills).toBe(61);
    for (const l of g.loot.slice()) g.pickUp(l);
    g.p.inv.fill(null);
    for (const l of g.loot.slice()) g.pickUp(l);
    expect(JSON.stringify([g.p.felled, g.p.spoils, g.p.got])).toBe(after);
    // a kill nobody is paid for is nobody's
    g.killMonster(beast(g, 'moss_slime', { by: [] }), 'a1');
    expect(haulOf(g.p, 'moss_slime')!.kills).toBe(61);
  });

  it('counts the XP a kill gave, from the first kill after it was counted', () => {
    const g = field();
    // (a record from before XP was counted)
    g.p.felled = { moss_slime: [40, 90] };
    expect(xpEach(g.p, 'moss_slime')).toBeNull();
    const had = g.p.xp.combat;
    for (let i = 0; i < 5; i++) g.killMonster(beast(g, 'moss_slime'), SOLO_REF);
    const won = g.p.xp.combat - had;
    expect(won).toBeGreaterThan(0);
    const [kills, , xp, paid] = g.p.felled.moss_slime;
    expect([kills, paid]).toEqual([45, 5]);
    expect(Math.abs(xp! - won)).toBeLessThanOrEqual(3);
    expect(xpEach(g.p, 'moss_slime')).toBe(xp! / 5);
    // the save keeps it
    const again = migrate(JSON.parse(saveJson(g.s)))!;
    expect(again.player.felled!.moss_slime).toEqual(g.p.felled.moss_slime);
  });

  it('over a long run the observed rates come near the true ones, for the ordinary and for the elites', () => {
    const g = field();
    const N = 4000;
    const kind = 'bandit';
    for (let i = 0; i < N; i++) {
      g.killMonster(beast(g, kind), SOLO_REF);
      g.loot = [];
      g.floaters = [];
      g.monsters = [];
    }
    const h = haulOf(g.p, kind)!;
    for (const d of MONSTER[kind].drops) {
      const f = h.finds.find((x) => x.id === d.id);
      expect(Math.abs((f?.rate ?? 0) - d.chance), d.id).toBeLessThan(4 * Math.sqrt((d.chance * (1 - d.chance)) / N));
      if (f) expect(Math.abs(f.qty / f.times - (d.min + d.max) / 2), d.id).toBeLessThan(0.25);
    }
    expect(Math.abs(h.gear / N - (0.16 + (MONSTER[kind].aggro ? 0.04 : 0)))).toBeLessThan(0.03);

    for (let i = 0; i < 300; i++) {
      g.killMonster(beast(g, kind, { elite: true }), SOLO_REF);
      g.loot = [];
      g.floaters = [];
      g.monsters = [];
    }
    const e = haulOf(g.p, `${kind}*`)!;
    expect(e.kills).toBe(300);
    // (its first row is sure and may fall twice over: still once a kill)
    expect(e.finds.find((f) => f.id === MONSTER[kind].drops[0].id)).toMatchObject({ times: 300, rate: 1 });
    for (const f of e.finds) expect(f.times, f.id).toBeLessThanOrEqual(300);
    expect(haulOf(g.p, kind)!.kills).toBe(N);
  }, 60_000);

  it('elites and captains have the starred record, a named beast its own, a hoarwisp and its halves one kill', () => {
    const g = field();
    g.killMonster(beast(g, 'bandit'), SOLO_REF);
    g.killMonster(beast(g, 'bandit', { leader: true }), SOLO_REF);
    g.killMonster(beast(g, 'bandit', { elite: true }), SOLO_REF);
    expect([haulOf(g.p, 'bandit')!.kills, haulOf(g.p, 'bandit*')!.kills]).toEqual([1, 2]);

    const m = spawnRealm2(g, 'hackthorn', g.p.x, g.p.y, 20);
    m.contrib.set(SOLO_REF, m.maxHp);
    g.killMonster(m, SOLO_REF);
    expect(haulOf(g.p, 'hackthorn')!.kills).toBe(1);
    expect(haulOf(g.p, 'hackthorn*')).toBeNull();

    g.monsters = [];
    ground(g);
    vi.spyOn(g.r, 'chance').mockReturnValue(true);
    for (const elite of [false, true]) {
      g.killMonster(beast(g, 'hoarwisp', { elite }), SOLO_REF);
      const halves = g.monsters.filter((o) => o.half && !o.dead);
      expect(halves).toHaveLength(2);
      for (const h of halves) {
        h.contrib.set(SOLO_REF, h.maxHp);
        g.killMonster(h, SOLO_REF);
      }
      const h = haulOf(g.p, elite ? 'hoarwisp*' : 'hoarwisp')!;
      expect(h.kills).toBe(1);
      const left = ground(g);
      expect([qtys(g, h.key), h.coin]).toEqual([left.by, left.coin]);
      for (const f of h.finds) expect(f.times).toBe(1);
    }
  });

  it('bosses: each rift guardian and colossus by itself, the Stair\'s warden, Old Rootgrubber with his hoard, a camp\'s cache apart from its beasts', () => {
    const g = field();
    for (const b of RIFT_BOSSES) {
      const m = g.spawnBoss(g.p.x, g.p.y, 20, b.name, b.color, b.accent);
      g.s.rift.active = true;
      g.s.rift.contrib = { [SOLO_REF]: 100 };
      m.contrib.set(SOLO_REF, m.maxHp);
      g.killMonster(m, SOLO_REF);
      const left = ground(g);
      expect(haulOf(g.p, b.id)).toMatchObject({ kills: 1, coin: left.coin });
      expect(qtys(g, b.id)).toEqual(left.by);
      expect(left.by.rift_ember).toBeGreaterThan(0);
    }
    const wb = spawnWorldBoss(g, 4, g.now + WB_STAY);
    wb.contrib.set(SOLO_REF, wb.maxHp);
    g.killMonster(wb, SOLO_REF);
    let left = ground(g);
    expect(haulOf(g.p, wb.worldBoss!)).toMatchObject({ kills: 1, coin: left.coin });
    expect(qtys(g, wb.worldBoss!)).toEqual(left.by);

    // (his hoard comes once, into the bags, and is his as much as his hide)
    const den = placeSite(g, 'gw_den')!;
    [g.p.x, g.p.y] = [den.x + 0.5, den.y + 1.5];
    expect(usePlace(g, den)).toBe('wake');
    const boar = rootgrubber(g)!;
    boar.contrib.set(SOLO_REF, boar.maxHp);
    const bags = g.p.inv.filter(Boolean).length;
    g.killMonster(boar, SOLO_REF);
    left = ground(g);
    const hoard = haulOf(g.p, 'gw_den')!;
    expect(hoard).toMatchObject({ kills: 1, coin: left.coin });
    expect(g.p.inv.filter(Boolean).length).toBe(bags + 1);
    expect(hoard.gear).toBe(1 + Object.keys(left.by).filter((id) => BASE[id]).length);

    g.p.inv.fill(null);
    const c = g.world.camps.find((x) => x.zone === 1)!;
    campRuntime(g).live.delete(c.i);
    const members = spawnCamp(g, c).members;
    const lead = members.find((m) => m.leader)!;
    if (!lead.elite) applyElite(lead, ['hardened'], 'X the Stubborn');
    ground(g);
    members.forEach((m, i) => {
      m.contrib.set(SOLO_REF, m.maxHp);
      g.killMonster(m, SOLO_REF);
      if (i === members.length - 1) return;
      expect(haulOf(g.p, 'camp1')).toBeNull();
      ground(g);
    });
    const camp = haulOf(g.p, 'camp1')!;
    expect(camp.kills).toBe(1);
    expect(camp.finds.map((f) => f.id)).toContain(CAMP_KINDS[0].cache.mat);
    // (the last of them and the cache lie together: both records, and nothing more)
    left = ground(g);
    expect(left.coin).toBeGreaterThan(camp.coin);
    expect(g.fallen).toBeNull();

    const run = enterDelve(g, 1, 77);
    const w = g.monsters.find((m) => m.id === run.wardenId)!;
    const had = haulOf(g.p, w.def.id)?.kills ?? 0;
    ground(g);
    w.contrib.set(SOLO_REF, w.maxHp);
    g.killMonster(w, SOLO_REF);
    left = ground(g);
    expect(qtys(g, 'stair_warden')).toEqual(left.by);
    expect(left.by.warden_shard).toBeGreaterThan(0);
    expect(haulOf(g.p, w.def.id)?.kills ?? 0).toBe(had);
  });

  it('a shared kill is one kill for each player it paid, and each has what fell for them; in a company at any weight, the adventurers\' never', () => {
    const g = field();
    const ch = newGame('Bryn', SEED).player;
    ch.x = g.p.x;
    ch.y = g.p.y;
    const b = g.addActor('bryn', 'p:Bryn', ch);
    for (let i = 0; i < 40; i++) g.killMonster(beast(g, 'bandit', { by: [SOLO_REF, b.ref], elite: i % 2 === 0 }), SOLO_REF);
    for (const a of [g.actor, b]) {
      const p = charOf(g, a);
      expect([haulOf(p, 'bandit')!.kills, haulOf(p, 'bandit*')!.kills]).toEqual([20, 20]);
      const own: Record<string, number> = {};
      for (const l of g.loot) if (l.owner === a.ref && l.entry) {
        const e = l.entry;
        const id = e.kind === 'mat' ? e.id : e.item.uniqueId ?? e.item.setId ?? e.item.base;
        own[id] = (own[id] ?? 0) + (e.kind === 'mat' ? e.qty : 1);
      }
      expect(sumOf(qtys(g, 'bandit', p), qtys(g, 'bandit*', p))).toEqual(own);
    }

    const solo = field(7);
    const mate = solo.s.agents[0];
    Object.assign(mate, { online: true, hp: 1e6, bag: {} });
    const band = new FakeBand(mate);
    solo.sim.band = band;
    band.paid = new Map([[SOLO_REF, 0.5], [mate.id, 0.5]]);
    for (let i = 0; i < 30; i++) solo.killMonster(beast(solo, 'bandit', { by: [mate.id] }), mate.id);
    const left = ground(solo);
    expect(haulOf(solo.p, 'bandit')).toMatchObject({ kills: 30, coin: left.coin });
    expect(qtys(solo, 'bandit')).toEqual(left.by);
  });

  it('gathering: harvests, finds and curios by the kind of node, the seed back, the rare critter, and what came by one\'s own hands', () => {
    const g = field();
    const def = NODE_DEFS.find((d) => LORE_BY_NODE[d.id])!;
    const node = g.world.nodes.find((n) => n.def.id === def.id)!;
    g.p.inv.fill(null);
    const ap = g.world.approachTile(node.x, node.y, node.x, node.y + 1)!;
    [g.p.x, g.p.y] = [ap[0] + 0.5, ap[1] + 0.5];
    g.path = [];
    g.action = { type: 'gather', node, timer: 1e9 };
    g.update(0.05);
    expect(haulOf(g.p, def.id)!.kills).toBe(1);
    expect(gotCount(g.p, def.yields)).toBeGreaterThanOrEqual(1);
    // (the plain good is not a find)
    expect(qtys(g, def.id)[def.yields]).toBeUndefined();
    // the curio comes in the end, once in so many harvests
    let n = 1;
    let curio: string | null = null;
    while (!curio && n < 5000) (noteHarvest(g, def.id), n++, (curio = playerHarvest(g, node).curio));
    expect(haulOf(g.p, def.id)!.finds.find((f) => f.id === curio)).toMatchObject({ times: 1, qty: 1, first: n });
    expect(fellFrom(g.p, curio!)).toEqual([def.id]);

    vi.spyOn(g.r, 'chance').mockReturnValue(true);
    const c = CROPS[0];
    const st = g.world.stations.find((s) => s.id === 'field')!;
    [g.p.x, g.p.y] = [st.bx + st.w / 2, st.by + st.h / 2];
    g.p.plots = [{ crop: c.id, at: 0 }];
    const q = harvest(g, 0, c.grow * 1000 + 1);
    expect(q).toBeGreaterThan(0);
    expect(haulOf(g.p, c.id)).toMatchObject({ kills: 1, finds: expect.arrayContaining([expect.objectContaining({ id: c.seed, qty: 1 })]) });
    expect([gotCount(g.p, c.id), gotCount(g.p, c.seed)]).toEqual([q, 1]);

    const t = TRAP_TIERS[0];
    const w = g.world.warrens.find((x) => x.tier === 1)!;
    const at = g.world.approachTile(w.x, w.y, w.x, w.y + 1)!;
    [g.p.x, g.p.y] = [at[0] + 0.5, at[1] + 0.5];
    addMat(g.p.inv, 'hide', 1);
    expect(tendWarren(g, w.i, 0)).toBe('set');
    vi.spyOn(g.r, 'next').mockReturnValue(0);
    const goods = countMat(g.p.inv, t.rareGood);
    expect(tendWarren(g, w.i, t.every * 2.5 * 1000)).toBe('collect');
    const key = haulKeys(g.p).find((k) => k.startsWith('warren_'))!;
    const rare = countMat(g.p.inv, t.rareGood) - goods;
    expect(rare).toBeGreaterThan(0);
    expect(haulOf(g.p, key)!.finds.find((f) => f.id === t.rareGood)).toMatchObject({ times: rare, qty: rare, rate: rare / haulOf(g.p, key)!.kills });
    expect(gotCount(g.p, t.rareGood)).toBe(rare);
  });

  it('a save keeps it; an old one invents no count, and what was found before stays found', () => {
    const g = field();
    g.killMonster(beast(g, 'bandit', { elite: true }), SOLO_REF);
    const again = migrate(JSON.parse(saveJson(g.s)));
    expect([again.player.felled, again.player.spoils, again.player.got]).toEqual([g.p.felled, g.p.spoils, g.p.got]);

    const old = field(9);
    const [first, other] = MONSTER.bandit.drops.map((d) => d.id);
    const lean = MONSTER.bandit.lean![0];
    old.p.beasts = { bandit: 40 };
    old.p.beastSeen = { bandit: { [first]: 3, [lean]: 'Wren Tallow', [other]: 0 } } as never;
    old.p.lore = { n: { tree_pine: 300 }, dry: {}, found: ['cur_sapbeetle'] };
    const p = migrate(JSON.parse(saveJson(old.s))).player;
    for (const k of ['felled', 'spoils', 'got']) expect(k in p, k).toBe(false);
    const h = haulOf(p, 'bandit')!;
    expect(h).toMatchObject({ kills: 0, coin: 0, finds: [], sinceNew: 0 });
    expect(h.before.map((t) => t.id).sort()).toEqual([first, other].sort());
    for (const t of h.before) for (const k of ['times', 'qty', 'rate']) expect(k in t).toBe(false);
    expect(haulOf(p, 'bandit*')).toBeNull();
    expect(haulOf(p, 'tree_pine')!.before.map((t) => t.id)).toEqual(['cur_sapbeetle']);
    expect(haulKeys(p).sort()).toEqual(['bandit', 'tree_pine']);
    expect(fellFrom(p, lean)).toEqual([]);

    // it falls again: a count of its own, marked as no first; the rest is still known
    old.r.chance = () => true;
    old.killMonster(beast(old, 'bandit'), SOLO_REF);
    const now = haulOf(old.p, 'bandit')!;
    expect(now.kills).toBe(1);
    expect(now.finds.find((f) => f.id === first)).toMatchObject({ times: 1, first: 0 });
    expect(now.before.map((t) => t.id)).not.toContain(first);
  });

  it('a view is given nothing of what has not been found', () => {
    const g = field();
    expect(haulOf(g.p, 'bandit')).toBeNull();
    expect(haulKeys(g.p)).toEqual([]);
    vi.spyOn(g.r, 'chance').mockReturnValue(false);
    g.killMonster(beast(g, 'bandit'), SOLO_REF);
    const h = haulOf(g.p, 'bandit')!;
    expect(h).toEqual({ key: 'bandit', kills: 1, coin: h.coin, coinEach: h.coin, sinceNew: 1, finds: [], gear: 0, before: [] });
  });

  it('a broken record is mended, and none is made', () => {
    const p: Record<string, unknown> = {};
    sanitizeSpoils(p);
    expect(p).toEqual({});
    const q = {
      felled: { wolf: [10.7, 'x'], 'wolf*': [0, 5], nobody: [3, 3], 'hackthorn*': [2, 2], camp2: [1, 40], golem: 'x', boar: [6, 9, 60.5, 4], bandit: [6, 9, 60, 9], moss_slime: [6, 9, 'x', 2] },
      spoils: { wolf: { hide: [40, 2, 99], nothing: [1, 1, 1], ring: 'x', essence: [2, 5, -1] }, 'wolf*': { hide: [1, 1, 1] }, golem: { hide: [1, 1, 1] } },
      got: { hide: 3.5, nothing: 2, essence: -1 },
    };
    sanitizeSpoils(q);
    expect(q).toEqual({ felled: { wolf: [10, 0], camp2: [1, 40], boar: [6, 9, 60, 4], bandit: [6, 9, 60, 6], moss_slime: [6, 9] }, spoils: { wolf: { hide: [10, 10, 10], essence: [2, 5, 0] } }, got: { hide: 3 } });
    for (const bad of [[], 'x', 5, null]) {
      const r = { felled: bad, spoils: bad, got: bad } as Record<string, unknown>;
      sanitizeSpoils(r);
      expect(r).toEqual({});
    }
  });

  it('a realm: the server keeps each player\'s, their page is sent only the keys that changed, and the player\'s document carries it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hm-spoils-'));
    undo.push(() => rmSync(dir, { recursive: true, force: true }));
    await layOut(dir, v1());
    const o = await open(dir, { folk: 0 });
    undo.push(() => o.close());
    await o.host.join(WICK, 'Wick');
    const socket = viewer(o.host, WICK);
    const view = new RealmView();
    view.apply({ t: 'snap', d: JSON.parse(JSON.stringify(socket.snap())) });
    const cfg = harnessRealm();
    const state = harnessState(view.player!.name);
    state.player = view.player!;
    state.time = view.time;
    const page = new Game(state, undefined, cfg, buildHarnessWorld(cfg, HARNESS_START, view.sites.plan as never));
    let told = 0;
    page.on('spoils', () => told++);
    bindGame(page, view, { send: () => {} });
    const next = () => {
      const d = JSON.parse(JSON.stringify(socket.frame()));
      view.apply({ t: 'd', d } as never);
      return d.me?.p?.pk as Record<string, Record<string, unknown>> | undefined;
    };
    const both = (kind: string) =>
      as(o.host, WICK, (g) => {
        const m = g.spawnLoose(MONSTER[kind], 5, g.p.x, g.p.y);
        for (const a of g.roster) m.contrib.set(a.ref, m.maxHp / g.roster.length);
        g.killMonster(m, g.actor.ref);
      });
    both('wolf');
    next();
    await o.host.join(BRYN, 'Bryn');
    const at = told;
    both('boar');
    const pk = next()!;
    expect(Object.keys(pk.felled)).toEqual(['boar']);
    expect(told).toBeGreaterThan(at);
    const kept = as(o.host, WICK, (g) => JSON.parse(JSON.stringify([g.p.felled, g.p.spoils, g.p.got])));
    expect(JSON.parse(JSON.stringify([page.p.felled, page.p.spoils, page.p.got]))).toEqual(kept);
    expect(haulOf(page.p, 'wolf')!.kills).toBe(1);
    expect(as(o.host, BRYN, (g) => Object.keys(g.p.felled!))).toEqual(['boar']);
    expect(o.errors).toEqual([]);

    await o.close();
    const back = await open(dir, { folk: 0 });
    undo.push(() => back.close());
    await back.host.join(WICK, 'Wick');
    expect(as(back.host, WICK, (g) => JSON.parse(JSON.stringify([g.p.felled, g.p.spoils, g.p.got])))).toEqual(kept);
  }, 60_000);
});
