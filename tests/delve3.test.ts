import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { MAT } from '../src/data/items';
import { RECIPE } from '../src/data/recipes';
import { addMat, countMat } from '../src/game/inventory';
import {
  BAND,
  SIGILS,
  agentDelve,
  agentSigilWants,
  beginDelve,
  biomeFor,
  delveClick,
  delveEntrance,
  delveCoarse,
  descend,
  enterDelve,
  floorPalette,
  generateFloor,
  leaveDelve,
  openChest,
  populateFloor,
  DT_FLOOR,
  DELVE_BIOMES,
} from '../src/game/dungeon';

const SEED = 3301;

function killWarden(g: Game) {
  const w = g.monsters.find((m) => m.id === g.delve!.wardenId)!;
  g.p.x = w.x;
  g.p.y = w.y;
  g.hitMonster(w, 1e9, 'player');
}
const groundMat = (g: Game, id: string) => g.loot.reduce((s, l) => s + (l.entry?.kind === 'mat' && l.entry.id === id ? l.entry.qty : 0), 0);

describe('warden splinters and sigils', () => {
  it('are tradeable goods, and the Forge carves sigils from splinters', () => {
    for (const id of ['warden_shard', 'sigil_gloam', 'sigil_thorn', 'sigil_gilt']) expect(MAT[id]?.baseValue).toBeGreaterThan(0);
    for (const s of SIGILS) {
      const r = Object.values(RECIPE).find((x) => x.outMat?.id === s.id)!;
      expect(r.station).toBe('forge');
      expect(r.inputs.some((i) => i.id === 'warden_shard')).toBe(true);
      // carving is worth it at base values
      expect(MAT[s.id].baseValue).toBeGreaterThan(r.inputs.reduce((t, i) => t + MAT[i.id].baseValue * i.qty, 0));
      // sigil biomes are their own, never rolled for a band
      expect(DELVE_BIOMES.some((b) => b.id === s.biome.id)).toBe(false);
    }
  });

  it('every slain warden sheds splinters', () => {
    const g = new Game(newGame('T', SEED), SEED);
    enterDelve(g, 1, 99);
    g.loot = [];
    killWarden(g);
    expect(groundMat(g, 'warden_shard')).toBe(1);
    leaveDelve(g);
  });
});

describe('sigiled descents', () => {
  it('a sigil is spent at the threshold and bends every floor into its biome', () => {
    const g = new Game(newGame('T', SEED), SEED);
    addMat(g.p.inv, 'sigil_thorn', 2);
    const run = beginDelve(g, 1, 'sigil_thorn');
    expect(countMat(g.p.inv, 'sigil_thorn')).toBe(1);
    expect(run.sigil).toBe('sigil_thorn');
    expect(run.floor.biome.def.id).toBe('thornwake');
    expect(run.floor.biome.mod.id).toBe('wrathward');
    expect(floorPalette(run.floor.world)?.[DT_FLOOR]).toBe(run.floor.biome.def.floor);
    expect(g.chat.some((c) => /Thornwake Sigil/.test(c.text))).toBe(true);
    // wrathful wardens shed extra splinters and an extra treasure
    g.loot = [];
    killWarden(g);
    expect(groundMat(g, 'warden_shard')).toBe(3);
    expect(g.loot.filter((l) => l.entry?.kind === 'item').length).toBeGreaterThanOrEqual(2);
    // deeper floors (past a band boundary) keep the sigil's biome
    for (let d = 1; d < BAND + 1; d++) {
      if (d > 1) killWarden(g);
      expect(descend(g)).toBe(true);
    }
    expect(g.delve!.depth).toBe(BAND + 1);
    expect(g.delve!.floor.biome.def.id).toBe('thornwake');
    leaveDelve(g);
    // the next run without a sigil is the plain Stair again
    expect(beginDelve(g, 1).floor.biome).toEqual(biomeFor(1));
    leaveDelve(g);
  });

  it('a sigil not in the bags is ignored', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const run = beginDelve(g, 1, 'sigil_gilt');
    expect(run.sigil).toBeUndefined();
    expect(run.floor.biome.def.id).toBe('upper');
    leaveDelve(g);
    expect(beginDelve(g, 1, 'not_a_sigil').sigil).toBeUndefined();
  });

  it('modifiers: hoarded dark, gilded tithe', () => {
    const f = generateFloor(7, 11, 'sigil_gloam');
    const plain = { ...f, biome: biomeFor(1) };
    const a = populateFloor(f, new RNG(3)).monsters;
    const b = populateFloor(plain, new RNG(3)).monsters;
    a.forEach((m, i) => expect(m.maxHp).toBe(Math.round(b[i].maxHp * 1.25)));
    const gf = generateFloor(7, 11, 'sigil_gilt');
    const gm = populateFloor(gf, new RNG(3)).monsters;
    const pm = populateFloor({ ...gf, biome: biomeFor(1) }, new RNG(3)).monsters;
    gm.forEach((m, i) => {
      expect(m.gold).toBe(Math.round(pm[i].gold * 2));
      expect(m.dmg).toBeCloseTo(pm[i].dmg * 1.2, 5);
    });

    // a gloam chest holds two extra treasures
    const g = new Game(newGame('T', SEED), SEED);
    addMat(g.p.inv, 'sigil_gloam', 1);
    beginDelve(g, 1, 'sigil_gloam');
    g.loot = [];
    openChest(g);
    expect(g.loot.filter((l) => l.entry?.kind === 'item').length).toBeGreaterThanOrEqual(4);
  });

  it('the entrance asks when a sigil is in the bags, even without a checkpoint', () => {
    const g = new Game(newGame('T', SEED), SEED);
    addMat(g.p.inv, 'sigil_gloam', 1);
    let asked: number[] | null = null;
    g.on('delveChoice', (d: number[]) => (asked = d));
    const [ex, ey] = delveEntrance(g.world);
    g.p.x = ex + 0.5;
    g.p.y = ey + 1.5;
    delveClick(g, ex + 0.5, ey + 0.5);
    for (let i = 0; i < 30 && !asked; i++) g.update(0.1);
    expect(asked).toEqual([1]);
    expect(g.delve).toBeNull();
  });
});

describe('simulated delvers', () => {
  it('spend a sigil from their bag and bring back its spoils', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const a = g.s.agents[0];
    a.xp.combat = 2e5;
    for (const s of SIGILS) {
      a.bag = { [s.id]: 1 };
      const gold0 = a.gold;
      const in0 = g.s.ledger.goldIn.delve ?? 0;
      const res = agentDelve(g, a, new RNG(5));
      expect(res.sigil).toBe(s.id);
      expect(a.bag[s.id] ?? 0).toBe(0);
      const line = g.chat[g.chat.length - 1];
      expect(line.from).toBe(a.name);
      expect(line.text).toContain(s.biome.name);
      if (!res.died && res.depth > 0) {
        if (s.mod === 'gildtithe') {
          expect(res.gold).toBeGreaterThan(0);
          expect(a.gold - gold0).toBeCloseTo(res.gold, 5);
          expect((g.s.ledger.goldIn.delve ?? 0) - in0).toBeCloseTo(res.gold, 5);
        }
        if (s.mod === 'wrathward') expect(res.shards).toBeGreaterThanOrEqual(2);
        if (s.mod === 'hoarddark') expect(res.item).toBeTruthy();
      }
      expect(res.shards).toBe(a.bag.warden_shard ?? 0);
    }
  });

  it('want sigils that fit their level and purse', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const a = g.s.agents[0];
    a.gold = 100;
    expect(agentSigilWants(a, 40)).toEqual([]);
    a.gold = 5000;
    expect(agentSigilWants(a, 10)).toEqual([]);
    expect(agentSigilWants(a, 20)).toEqual(['sigil_gloam']);
    const fav = agentSigilWants(a, 50);
    expect(SIGILS.map((s) => s.id)).toContain(fav[0]);
    // a cheap gloam sigil is picked up on the side
    a.beliefs.sigil_gloam = 40;
    expect(agentSigilWants(a, 50)).toContain('sigil_gloam');
  });

  it('delve during offline catch-up quietly, and splinters and sigils reach the market', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const chat0 = g.chat.length;
    const a = g.s.agents.find((x) => g.sim.combatLevel(x) >= 8) ?? g.s.agents[0];
    a.xp.combat = 2e5;
    const r = new RNG(1);
    let shards = 0;
    for (let i = 0; i < 40; i++) {
      (g.sim as any).quiet = true;
      const before = a.bag.warden_shard ?? 0;
      delveCoarse(g, a, r, 9000);
      shards += (a.bag.warden_shard ?? 0) - before;
    }
    (g.sim as any).quiet = false;
    expect(shards).toBeGreaterThan(0);
    expect(g.chat.length).toBe(chat0);
    g.sim.catchUp(3 * 86400, { maxSeconds: 3 * 86400, step: 1800 });
    expect(g.s.market.history.warden_shard?.length ?? 0).toBeGreaterThan(0);
  }, 30000);

  it('no save shape change: old saves load and new goods get beliefs', () => {
    const raw = JSON.parse(JSON.stringify(newGame('Old', 1)));
    for (const a of raw.agents) for (const id of ['warden_shard', 'sigil_gloam', 'sigil_thorn', 'sigil_gilt']) delete a.beliefs[id];
    const s = migrate(raw);
    for (const a of s.agents) expect(a.beliefs.sigil_gilt).toBeGreaterThan(0);
  });
});
