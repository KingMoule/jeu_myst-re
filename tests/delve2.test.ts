import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import {
  BAND,
  beginDelve,
  delveAdvice,
  DELVE_BIOMES,
  biomeFor,
  delveClick,
  delveEntrance,
  delveTick,
  depthLevel,
  descend,
  enterDelve,
  floorPalette,
  generateFloor,
  leaveDelve,
  populateFloor,
  startDepths,
  DT_FLOOR,
} from '../src/game/dungeon';
import { monsterStats } from '../src/data/monsters';
import { xpForLevel } from '../src/data/skills';

const SEED = 2207;

function killWarden(g: Game) {
  const w = g.monsters.find((m) => m.id === g.delve!.wardenId)!;
  g.p.x = w.x;
  g.p.y = w.y;
  g.hitMonster(w, 1e9, 'player');
}

/** First band (>= 1) whose modifier is `id`. */
function bandWith(id: string): number {
  for (let b = 1; b < 400; b++) if (biomeFor(b * BAND).mod.id === id) return b;
  throw new Error(`no band with ${id}`);
}

describe('Hollow Stair biomes', () => {
  it('are deterministic per 5-floor band, independent of the run', () => {
    expect(biomeFor(1).def.id).toBe('upper');
    expect(biomeFor(4).mod.id).toBe('none');
    for (let d = 5; d < 200; d++) {
      const b = biomeFor(d);
      expect(b).toEqual(biomeFor(d));
      expect(b).toEqual(biomeFor(Math.floor(d / BAND) * BAND)); // same for the whole band
      expect(b.mod.id).not.toBe('none');
      expect(b.def.id).not.toBe('upper');
      expect(b.def.id).not.toBe(biomeFor(d - BAND).def.id); // never the same biome twice in a row
    }
    expect(generateFloor(7, 1).biome).toEqual(generateFloor(7, 999).biome);
    // a spread of biomes and modifiers shows up
    const seen = new Set<string>();
    const mods = new Set<string>();
    for (let b = 1; b < 60; b++) (seen.add(biomeFor(b * BAND).def.id), mods.add(biomeFor(b * BAND).mod.id));
    expect(seen.size).toBeGreaterThanOrEqual(DELVE_BIOMES.length - 2);
    expect(mods.size).toBeGreaterThanOrEqual(6);
  });

  it('tints the floor tiles with the biome palette', () => {
    const f = generateFloor(BAND * 3, 42);
    expect(floorPalette(f.world)?.[DT_FLOOR]).toBe(f.biome.def.floor);
  });

  it('applies modifiers when populating a floor', () => {
    const b = bandWith('bloodtithe');
    const f = generateFloor(b * BAND, 11);
    const { monsters, wardenId } = populateFloor(f, new RNG(3));
    const base = monsterStats(depthLevel(f.depth), { hpMul: 1, dmgMul: 1 });
    for (const m of monsters) expect(Number.isFinite(m.dmg) && m.dmg > 0).toBe(true);
    // same layout and RNG without the modifier: damage is 35% lower
    const plain = populateFloor({ ...f, biome: biomeFor(1) }, new RNG(3));
    expect(plain.monsters.length).toBe(monsters.length);
    monsters.forEach((m, i) => expect(m.dmg).toBeCloseTo(plain.monsters[i].dmg * 1.35, 5));
    expect(base.dmg).toBeGreaterThan(0);
    expect(wardenId).toBeGreaterThan(0);

    const t = bandWith('teeming');
    const tf = generateFloor(t * BAND, 11);
    const teem = populateFloor(tf, new RNG(3)).monsters.length;
    expect(teem).toBeGreaterThan(populateFloor({ ...tf, biome: biomeFor(1) }, new RNG(3)).monsters.length);

    const q = bandWith('quickened');
    const qf = generateFloor(q * BAND, 11);
    const fast = populateFloor(qf, new RNG(3)).monsters;
    const slow = populateFloor({ ...qf, biome: biomeFor(1) }, new RNG(3)).monsters;
    expect(fast[0].def.speed).toBeCloseTo(slow[0].def.speed * 1.33, 5);
  });

  it('mending monsters regenerate below ground', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.p.checkpoint = bandWith('mending') * BAND;
    const run = enterDelve(g, g.p.checkpoint, 77);
    expect(run.floor.biome.mod.id).toBe('mending');
    const m = g.monsters.find((x) => x.id !== run.wardenId)!;
    m.hp = m.maxHp * 0.5;
    m.x = m.y = 0; // out of the way
    delveTick(g, 1);
    expect(m.hp).toBeGreaterThan(m.maxHp * 0.5);
  });

  it('a buried hoard chest holds more treasure', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.p.checkpoint = bandWith('hoard') * BAND;
    enterDelve(g, g.p.checkpoint, 5);
    g.loot = [];
    const [cx, cy] = g.delve!.floor.chest;
    g.p.x = cx + 0.5;
    g.p.y = cy + 1.5;
    delveClick(g, cx + 0.5, cy + 0.5);
    for (let i = 0; i < 40 && !g.delve!.chestOpened; i++) g.update(0.1);
    expect(g.delve!.chestOpened).toBe(true);
    const items = g.loot.filter((l) => l.entry && l.entry.kind === 'item').length;
    expect(items).toBeGreaterThanOrEqual(Math.min(5, 2 + Math.floor(g.delve!.depth / 5)) + 2);
  });
});

describe('Hollow Stair checkpoints', () => {
  it('unlock at every fifth depth and let a run start there', () => {
    const g = new Game(newGame('T', SEED), SEED);
    expect(startDepths(g)).toEqual([1]);
    // without a checkpoint, a deep start falls back to depth 1
    beginDelve(g, 10);
    expect(g.delve!.depth).toBe(1);
    for (let d = 1; d < 5; d++) {
      killWarden(g);
      expect(descend(g)).toBe(true);
    }
    expect(g.delve!.depth).toBe(5);
    expect(g.p.checkpoint).toBe(5);
    expect(g.chat.some((c) => /Checkpoint unlocked/.test(c.text))).toBe(true);
    expect(g.chat.some((c) => c.text.includes(biomeFor(5).def.name))).toBe(true);
    leaveDelve(g);
    expect(startDepths(g)).toEqual([1, 5]);
    const run = beginDelve(g, 5);
    expect(run.depth).toBe(5);
    expect(run.floor.biome).toEqual(biomeFor(5));
    expect(g.monsters.find((m) => m.id === run.wardenId)!.level).toBe(depthLevel(5) + 2);
    leaveDelve(g);
    // non-checkpoint depths are refused
    expect(beginDelve(g, 7).depth).toBe(1);
    leaveDelve(g);
  });

  it('the entrance asks where to begin when a listener exists, else starts at depth 1', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.p.checkpoint = 10;
    let asked: number[] | null = null;
    g.on('delveChoice', (d: number[]) => (asked = d));
    const [ex, ey] = delveEntrance(g.world);
    g.p.x = ex + 0.5;
    g.p.y = ey + 1.5;
    delveClick(g, ex + 0.5, ey + 0.5);
    for (let i = 0; i < 30 && !asked; i++) g.update(0.1);
    expect(asked).toEqual([1, 10]);
    expect(g.delve).toBeNull();
  });

  it('a lone newcomer is told what waits below before they go, and nobody strong enough is', () => {
    const at = (lvl: number) => {
      const g = new Game(newGame('T', SEED), SEED);
      g.p.xp.combat = xpForLevel(lvl);
      return g;
    };
    const says = (lvl: number) => delveAdvice(at(lvl));
    expect(says(1)).toBe('On the first floor the beasts are about level 5 and their warden level 7; each floor below adds 3. Below Combat 5, or without a full set of gear and some food, you will most likely fall. The stair back up stays open.');
    expect(says(4)).toBe(says(1));
    expect([says(5), says(40)]).toEqual([null, null]);
    // (the numbers are the floor's own)
    const g = at(1);
    const run = beginDelve(g, 1);
    const warden = g.monsters.find((m) => m.id === run.wardenId)!;
    expect(warden.level).toBe(7);
    for (const m of g.monsters) if (m !== warden) expect(Math.abs(m.level - 5)).toBeLessThanOrEqual(1);
    leaveDelve(g);
    // the page is asked first; with no page (or strong and alone) they go straight down
    const down = (lvl: number, page: boolean) => {
      const h = at(lvl);
      h.sim.agents.length = 0;
      let asked = 0;
      if (page) h.on('delveChoice', () => asked++);
      const [ex, ey] = delveEntrance(h.world);
      h.p.x = ex + 0.5;
      h.p.y = ey + 1.5;
      delveClick(h, ex + 0.5, ey + 0.5);
      for (let i = 0; i < 30 && !asked && !h.delve; i++) h.update(0.1);
      return [asked, !!h.delve];
    };
    expect([down(1, true), down(1, false), down(5, true)]).toEqual([[1, false], [0, true], [0, true]]);
  });

  it('old saves without the field load, earning checkpoints from their record', () => {
    const raw = JSON.parse(JSON.stringify(newGame('Old', 1)));
    delete raw.player.checkpoint;
    raw.player.deepest = 12;
    expect(migrate(raw).player.checkpoint).toBe(10);
    const raw2 = JSON.parse(JSON.stringify(newGame('Older', 1)));
    delete raw2.player.checkpoint;
    delete raw2.player.deepest;
    const s = migrate(raw2);
    expect(s.player.checkpoint).toBe(0);
    const g = new Game(s, 1);
    expect(startDepths(g)).toEqual([1]);
  });
});
