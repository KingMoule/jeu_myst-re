import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { AFFIXES, BASE, DROP_BASES, EVASION_CAP, MAT, RARITY_AFFIXES, type Item, type Rarity } from '../src/data/items';
import { LEATHER_CUTS, LEATHER_PATTERN, LEATHER_PATTERNS, LEATHER_TIERS, PACK, PACKS, PACK_STEP } from '../src/data/leather';
import { CHAT } from '../src/data/names';
import { BOOK_RECIPES } from '../src/data/itembook';
import { RECIPE, RECIPES, STATION_NAMES, craftedIlvl } from '../src/data/recipes';
import { SKILL_BY_ID, xpForLevel } from '../src/data/skills';
import { agentKnowsRecipe } from '../src/game/contracts';
import { applyOp } from '../src/game/enchanting';
import { Game } from '../src/game/game';
import { GOAL_TARGETS } from '../src/game/goalmarker';
import { GOALS } from '../src/game/goals';
import { addMat, countMat } from '../src/game/inventory';
import { grainRange, isLeather, leatherOf, makeLeather, packBlock, packOf } from '../src/game/leatherwork';
import { randomDrop } from '../src/game/loot';
import { WORLD_SEED, migrate, newGame } from '../src/game/save';
import { craftInputWants } from '../src/game/sim';
import { INV_SIZE, computeStats, type AgentState } from '../src/game/state';
import { virtueStrength } from '../src/game/talismanry';
import { T, TOWN_R, TOWN_X, TOWN_Y, World } from '../src/game/world';
import { leatherRowHtml, leatherTipHtml, packRowHtml, tanneryIntroHtml } from '../src/ui/tannery';

const SEED = 4411;
const LEATHERS = LEATHER_TIERS.map((t) => t.leather);

/** Every leather piece the realm holds: worn by adventurers, or listed on the post. */
function realmLeather(g: Game): Item[] {
  const out: Item[] = [];
  for (const a of g.s.agents) for (const it of Object.values(a.gear)) if (it && isLeather(it)) out.push(it);
  for (const l of g.s.market.listings) if (isLeather(l.item)) out.push(l.item);
  return out;
}

/** Stand the player at the Tannery's door, with the early goals done. */
function atTannery(name = 'Tan') {
  const g = new Game(newGame(name, SEED), SEED);
  const st = g.world.station('tannery');
  g.p.x = st.x + 0.5;
  g.p.y = st.y + 0.5;
  g.path = [];
  g.p.goalsDone.push('chop', 'slime', 'post', 'fish', 'cook', 'mine', 'smelt', 'gear', 'talisman', 'virtue');
  return g;
}

/** Run the craft queue to its end, with nothing around to interrupt it. */
function finish(g: Game) {
  for (let i = 0; i < 2000 && g.action; i++) {
    for (const m of g.monsters) m.dead = true;
    g.update(0.05);
  }
}

describe('leatherwork: data', () => {
  it('defines the skill, the Tannery, a curing per tier, four cuts per tier and four packs', () => {
    expect(SKILL_BY_ID.leatherwork.kind).toBe('crafting');
    expect(STATION_NAMES.tannery).toBe('Tannery');
    const tan = RECIPES.filter((r) => r.station === 'tannery' && !BOOK_RECIPES.includes(r)); // (the item book's rows: tests/itemrules.test.ts)
    // (+3: ML2's stitcher's roll, a mending kit; the leather cured in bark, Kilncraft; the cure of a sloughed coil, monster lore)
    expect(tan.length).toBe(LEATHER_TIERS.length + LEATHER_PATTERNS.length + PACKS.length + 3);
    expect(new Set(tan.map((r) => r.id)).size).toBe(tan.length);
    for (const r of tan) {
      expect(r.skill).toBe('leatherwork');
      for (const i of r.inputs) expect(MAT[i.id], `${r.id} ${i.id}`).toBeTruthy();
      expect(!!r.outMat || !!r.outGear || !!r.outBags, r.id).toBe(true);
    }
    // curing: hides and one agent from another trade (bark, a fen herb, a pelt, a rime shard), worth more than its inputs
    for (const T of LEATHER_TIERS) {
      const r = RECIPE[`tan_cure_${T.tier}`];
      expect(r.outMat).toEqual({ id: T.leather, qty: 2 });
      expect(r.level).toBe(T.level);
      expect(r.inputs[0]).toEqual({ id: 'hide', qty: 3 });
      expect(MAT[T.leather].tier).toBe(T.tier);
      const cost = r.inputs.reduce((s, i) => s + MAT[i.id].baseValue * i.qty, 0);
      expect(MAT[T.leather].baseValue * 2).toBeGreaterThan(cost);
      expect(r.inputs.some((i) => i.id.startsWith('log_'))).toBe(true);
    }
    expect(LEATHER_TIERS.map((t) => t.level)).toEqual([1, 15, 30, 45]);
    // patterns: one per cut and tier, each base a leather slot piece with its grain
    expect(LEATHER_PATTERNS.length).toBe(LEATHER_TIERS.length * LEATHER_CUTS.length);
    expect(new Set(LEATHER_CUTS.map((c) => BASE[c.base].slot))).toEqual(new Set(['head', 'chest', 'hands', 'feet']));
    expect(new Set(LEATHER_CUTS.map((c) => c.grain))).toEqual(new Set(['crit', 'evasion', 'gatherYield', 'moveSpeed']));
    for (const p of LEATHER_PATTERNS) {
      const r = RECIPE[p.id];
      expect(r.outGear).toEqual({ base: p.base, tier: p.tier });
      expect(leatherOf(p.id)).toBe(p);
      expect(r.inputs[0].id).toBe(LEATHER_TIERS[p.tier - 1].leather);
      expect(BASE[p.base].leather).toBe(true);
      // the grain is an affix the slot can carry, except evasion, which only a jerkin's grain gives
      const def = AFFIXES.find((a) => a.stat === p.grain)!;
      if (p.grain === 'evasion') expect(def.slots).toEqual([]);
      else expect(def.slots!.includes(BASE[p.base].slot), p.id).toBe(true);
    }
    // leather is light: about half a smith's plate, and never dropped by monsters
    expect(BASE.lth_jerkin.armor!).toBeLessThan(BASE.cuirass.armor! * 0.6);
    expect(DROP_BASES.some((b) => b.leather)).toBe(false);
    const r = new RNG(3);
    for (let i = 0; i < 400; i++) expect(isLeather(randomDrop(r, 30, 1))).toBe(false);
    // packs: one row of bags each, in order
    expect(PACKS.map((p) => p.bags)).toEqual([INV_SIZE + PACK_STEP, INV_SIZE + 2 * PACK_STEP, INV_SIZE + 3 * PACK_STEP, INV_SIZE + 4 * PACK_STEP]);
    for (const p of PACKS) {
      expect(packOf(p.id)).toBe(p);
      expect(RECIPE[p.id].outBags).toBe(p.bags);
      expect(p.inputs.some((i) => LEATHERS.includes(i.id))).toBe(true);
    }
  });

  it('has goals that point at the Tannery, and chat lines with their placeholders', () => {
    const ids = GOALS.map((g) => g.id);
    expect(ids).toContain('tan');
    expect(ids).toContain('satchel');
    expect(GOALS.find((g) => g.id === 'satchel')!.requires).toBe('tan');
    expect(GOAL_TARGETS.tan).toEqual({ station: 'tannery' });
    expect(GOAL_TARGETS.satchel).toEqual({ station: 'tannery' });
    for (const line of CHAT.leather) expect(line).toContain('{item}');
  });
});

describe('leatherwork: the Tannery', () => {
  it('stands outside the north wall with a front yard, solid, with a reachable door', () => {
    const w = new World(WORLD_SEED);
    const st = w.station('tannery');
    expect(st).toBeTruthy();
    expect(st.by + st.h).toBeLessThanOrEqual(TOWN_Y - TOWN_R);
    expect(Math.hypot(st.x - TOWN_X, st.y - (TOWN_Y - TOWN_R))).toBeLessThan(20);
    for (let y = st.by; y < st.by + st.h; y++) for (let x = st.bx; x < st.bx + st.w; x++) expect(w.walkable(x, y)).toBe(false);
    expect(w.walkable(st.x, st.y)).toBe(true);
    expect(w.findPath(TOWN_X, TOWN_Y, st.x, st.y, 8000)).toBeTruthy();
    // its door never faces a wall or a building: two open rows in front of it, off the town's walls
    for (let y = st.y + 1; y <= st.y + 2; y++) {
      expect(w.tile(st.x, y)).not.toBe(T.WALL);
      expect(y < TOWN_Y - TOWN_R || st.x < TOWN_X - TOWN_R || st.x > TOWN_X + TOWN_R).toBe(true);
      for (const o of w.stations) expect(st.x >= o.bx && st.x < o.bx + o.w && y >= o.by && y < o.by + o.h).toBe(false);
    }
    // no node or warren under it or at the door; no other building within a tile
    for (let y = st.by; y < st.by + st.h; y++)
      for (let x = st.bx; x < st.bx + st.w; x++) {
        expect(w.nodeAt.has(w.idx(x, y))).toBe(false);
        expect(w.warrenAt.has(w.idx(x, y))).toBe(false);
      }
    expect(w.nodeAt.has(w.idx(st.x, st.y))).toBe(false);
    for (const o of w.stations) if (o !== st) expect(o.bx + o.w < st.bx - 1 || o.bx > st.bx + st.w || o.by + o.h < st.by - 1 || o.by > st.by + st.h).toBe(true);
  });

  it('is placed north of the wall in other realms too, deterministically, with every open tile around it still reachable', () => {
    for (const seed of [WORLD_SEED, 1, 42, 777, 2207, 12345]) {
      const w = new World(seed);
      const st = w.stations.find((s) => s.id === 'tannery')!;
      expect(st, `seed ${seed}`).toBeTruthy();
      expect(st.by + st.h, `seed ${seed}`).toBeLessThanOrEqual(TOWN_Y - TOWN_R);
      expect(w.findPath(TOWN_X, TOWN_Y, st.x, st.y, 8000), `seed ${seed}`).toBeTruthy();
      const again = new World(seed).stations.find((s) => s.id === 'tannery')!;
      expect([again.bx, again.by]).toEqual([st.bx, st.by]);
      // flood from the door: every walkable tile in a band around the house links to it
      const seen = new Set<number>([w.idx(st.x, st.y)]);
      const q = [[st.x, st.y]];
      const R = 12;
      while (q.length) {
        const [x, y] = q.pop()!;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx;
          const ny = y + dy;
          if (Math.abs(nx - st.x) > R || Math.abs(ny - st.y) > R || !w.walkable(nx, ny) || seen.has(w.idx(nx, ny))) continue;
          seen.add(w.idx(nx, ny));
          q.push([nx, ny]);
        }
      }
      for (let y = st.by - 2; y < st.by + st.h + 2; y++)
        for (let x = st.bx - 2; x < st.bx + st.w + 2; x++) if (w.walkable(x, y) && w.reach[w.idx(x, y)]) expect(seen.has(w.idx(x, y)), `seed ${seed} ${x},${y}`).toBe(true);
    }
  });
});

describe('leatherwork: curing and stitching', () => {
  it('the player cures hides into Barktan Leather at the Tannery, and the goal follows', () => {
    const g = atTannery();
    addMat(g.p.inv, 'hide', 7);
    addMat(g.p.inv, 'log_pine', 2);
    g.craftStart('tan_cure_1', 2);
    expect(g.action?.type).toBe('craft');
    finish(g);
    expect(countMat(g.p.inv, 'leather_barktan')).toBe(4);
    expect(countMat(g.p.inv, 'hide')).toBe(1);
    expect(countMat(g.p.inv, 'log_pine')).toBe(0);
    expect(g.p.xp.leatherwork).toBe(2 * RECIPE.tan_cure_1.xp);
    expect(g.p.goalsDone).toContain('tan');
    // tanning needs the Tannery: away from it, nothing starts
    addMat(g.p.inv, 'hide', 3);
    addMat(g.p.inv, 'log_pine', 1);
    g.p.x = TOWN_X + 0.5;
    g.p.y = TOWN_Y + 0.5;
    g.craftStart('tan_cure_1', 1);
    expect(g.action?.type).not.toBe('craft');
  });

  it('a leather piece always carries its grain first, never plain, named for its grain and tannage', () => {
    const r = new RNG(9);
    for (const p of LEATHER_PATTERNS)
      for (const rarity of [0, 1, 2, 3] as Rarity[])
        for (let k = 0; k < 8; k++) {
          const lvl = p.level + k * 4;
          const it = makeLeather(r, p, lvl, rarity, 'Tanner');
          expect(it.base).toBe(p.base);
          expect(it.tier).toBe(p.tier);
          expect(it.ilvl).toBe(craftedIlvl(p.tier, lvl));
          expect(it.crafter).toBe('Tanner');
          expect(it.grain).toBe(p.grain);
          expect(it.affixes[0].stat).toBe(p.grain);
          expect(it.affixes[0].value).toBeGreaterThan(0);
          expect(new Set(it.affixes.map((a) => a.stat)).size).toBe(it.affixes.length);
          expect(it.rarity).toBe(Math.max(1, rarity));
          expect(it.affixes.length).toBeGreaterThanOrEqual(RARITY_AFFIXES[it.rarity][0]);
          expect(it.affixes.length).toBeLessThanOrEqual(RARITY_AFFIXES[it.rarity][1]);
          expect(it.name).toContain(BASE[p.base].name);
          expect(it.name).toContain(['', 'Barktan', 'Miretan', 'Smokecured', 'Rimecured'][p.tier]);
          if (p.grain === 'evasion') expect(it.name.startsWith('Elusive ')).toBe(true);
          // the grain stays within its affix's bounds
          expect(it.affixes[0].value).toBeLessThanOrEqual(AFFIXES.find((a) => a.stat === p.grain)!.cap ?? Infinity);
        }
  });

  it('a master works in more of the grain than a novice', () => {
    const p = LEATHER_PATTERN.tan_jerkin_3;
    const mean = (lvl: number) => {
      const r = new RNG(5);
      let s = 0;
      for (let i = 0; i < 300; i++) s += makeLeather(r, p, lvl, 1).affixes[0].value;
      return s / 300;
    };
    expect(mean(p.level + 20)).toBeGreaterThan(mean(p.level) * 1.5);
    expect(virtueStrength(p.level + 20, p.level)).toBe(1);
    for (const q of LEATHER_PATTERNS) {
      const [lo, hi] = grainRange(q, q.level + 5);
      expect(lo).toBeGreaterThan(0);
      expect(hi).toBeGreaterThanOrEqual(lo);
    }
  });

  it('the player stitches a Barktan Hood, wears it, and sees its grain', () => {
    const g = atTannery();
    addMat(g.p.inv, 'leather_barktan', 2);
    g.p.xp.leatherwork = xpForLevel(LEATHER_PATTERN.tan_hood_1.level);
    const crit0 = g.stats.crit;
    g.craftStart('tan_hood_1', 1);
    finish(g);
    expect(countMat(g.p.inv, 'leather_barktan')).toBe(0);
    const slot = g.p.inv.findIndex((e) => e?.kind === 'item' && e.item.base === 'lth_hood');
    expect(slot).toBeGreaterThanOrEqual(0);
    const hood = (g.p.inv[slot] as { kind: 'item'; item: Item }).item;
    expect(hood.grain).toBe('crit');
    expect(hood.crafter).toBe('Tan');
    g.equip(slot);
    expect(g.p.equip.head).toBe(hood);
    expect(g.stats.crit).toBeGreaterThan(crit0);
  });

  it('enchanting rerolls around the grain: Reforge keeps it', () => {
    const r = new RNG(21);
    for (let k = 0; k < 40; k++) {
      const it = makeLeather(r, LEATHER_PATTERN.tan_boots_2, 40, 3, 'Tanner');
      const v = it.affixes[0].value;
      const n = it.affixes.length;
      const res = applyOp(r, 'reforge', it, 99);
      expect(res.ok).toBe(true);
      expect(it.affixes.length).toBe(n);
      expect(it.affixes.filter((a) => a.stat === 'moveSpeed')).toEqual([{ stat: 'moveSpeed', value: v }]);
      expect(it.grain).toBe('moveSpeed');
    }
  });
});

describe('leatherwork: evasion', () => {
  it('a jerkin gives evasion, capped; a slipped blow does no harm, and nothing is rolled without it', () => {
    const jerkin = makeLeather(new RNG(4), LEATHER_PATTERN.tan_jerkin_4, 80, 2);
    const st = computeStats({ combat: xpForLevel(40) } as never, { chest: jerkin });
    expect(st.evasion).toBeGreaterThan(0);
    expect(st.evasion).toBe(jerkin.affixes[0].value);
    expect(computeStats({ combat: xpForLevel(40) } as never, {}).evasion).toBe(0);

    const g = new Game(newGame('Ev', SEED), SEED);
    let slipped = 0;
    for (let i = 0; i < 400; i++) {
      g.p.hp = 1e9;
      g.stats.evasion = 99;
      g.hurtPlayer(5, 1, 'test');
      if (g.p.hp === 1e9) slipped++;
    }
    // capped at EVASION_CAP percent
    expect(slipped).toBeGreaterThan(400 * (EVASION_CAP / 100) * 0.6);
    expect(slipped).toBeLessThan(400 * (EVASION_CAP / 100) * 1.5);
    // without evasion every blow lands
    for (let i = 0; i < 100; i++) {
      g.p.hp = 1e9;
      g.stats.evasion = 0;
      g.hurtPlayer(5, 1, 'test');
      expect(g.p.hp).toBeLessThan(1e9);
    }
  });
});

describe('leatherwork: packs', () => {
  it('a Hide Satchel makes the bags a row bigger, once; the next pack needs it first', () => {
    const g = atTannery('Pack');
    g.p.goalsDone.push('tan');
    g.p.xp.leatherwork = xpForLevel(PACK.tan_pack_2.level);
    addMat(g.p.inv, 'leather_barktan', 12);
    addMat(g.p.inv, 'plank_pine', 4);
    addMat(g.p.inv, 'leather_miretan', 8);
    addMat(g.p.inv, 'bar_iron', 2);
    expect(g.p.inv.length).toBe(INV_SIZE);
    expect(packBlock(g.p.inv, PACK.tan_pack_2)).toBeTruthy();
    expect(g.maxCraftable(RECIPE.tan_pack_2)).toBe(0);
    g.craftStart('tan_pack_2', 1);
    expect(g.action?.type).not.toBe('craft');
    // the satchel: one only, whatever was asked
    expect(g.maxCraftable(RECIPE.tan_pack_1)).toBe(1);
    g.craftStart('tan_pack_1', 5);
    expect(g.action?.type).toBe('craft');
    finish(g);
    expect(g.p.inv.length).toBe(INV_SIZE + PACK_STEP);
    expect(countMat(g.p.inv, 'leather_barktan')).toBe(6);
    expect(g.p.goalsDone).toContain('satchel');
    expect(g.maxCraftable(RECIPE.tan_pack_1)).toBe(0);
    g.craftStart('tan_pack_1', 1);
    expect(g.action?.type).not.toBe('craft');
    // now the Miretan Pack
    g.craftStart('tan_pack_2', 1);
    finish(g);
    expect(g.p.inv.length).toBe(INV_SIZE + 2 * PACK_STEP);
    // bigger bags survive a save round-trip
    const s = migrate(JSON.parse(JSON.stringify(g.s)));
    expect(s.player.inv.length).toBe(INV_SIZE + 2 * PACK_STEP);
  });

  it('the Tannery window shows grains, mastery and packs', () => {
    const p = LEATHER_PATTERN.tan_jerkin_2;
    expect(leatherRowHtml(p, p.level)).toContain('Evasion');
    const tip = leatherTipHtml(p, p.level);
    expect(tip).toContain('Grain strength 30%');
    expect(leatherTipHtml(p, p.level + 30)).toContain('mastered');
    expect(packRowHtml(PACK.tan_pack_1, INV_SIZE)).toContain('ready to sew');
    expect(packRowHtml(PACK.tan_pack_2, INV_SIZE)).toContain('Hide Satchel');
    expect(tanneryIntroHtml(1, INV_SIZE)).toContain('Hide Satchel');
  });
});

describe('leatherwork: the realm', () => {
  it('adventurers never sew packs; tanners stock hides and their curing agents', () => {
    const g = new Game(newGame('T', SEED), SEED);
    for (const p of PACKS) expect(agentKnowsRecipe(g.s.agents[0], RECIPE[p.id])).toBe(false);
    const a: AgentState = g.s.agents.find((x) => x.personality === 'crafter') ?? g.s.agents[0];
    a.personality = 'crafter';
    for (const k of Object.keys(a.xp) as (keyof typeof a.xp)[]) if (k !== 'combat') a.xp[k] = 0;
    a.xp.leatherwork = xpForLevel(33);
    const needs: Record<string, number> = {};
    const maxPay: Record<string, number> = {};
    craftInputWants(a, g.s.market, g.now, undefined, needs, maxPay, {});
    expect(Object.keys(needs).some((id) => id === 'hide' || LEATHERS.includes(id) || id === 'trap_emberpelt' || id === 'log_ash')).toBe(true);
  });

  it('adventurers train Leatherwork, cure and stitch offline, and wear or sell their pieces', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const xp0 = g.s.agents.reduce((s, a) => s + a.xp.leatherwork, 0);
    expect(g.s.agents.some((a) => a.xp.leatherwork >= xpForLevel(5))).toBe(true);
    g.sim.catchUp(18 * 3600);
    const xp1 = g.s.agents.reduce((s, a) => s + a.xp.leatherwork, 0);
    expect(xp1).toBeGreaterThan(xp0);
    const pieces = realmLeather(g);
    expect(pieces.length).toBeGreaterThan(0);
    for (const it of pieces) {
      expect(it.grain).toBeTruthy();
      expect(it.affixes.some((a) => a.stat === it.grain)).toBe(true);
      expect(typeof it.crafter).toBe('string');
    }
    // leather itself changes hands too: in bags or on the book
    const held = g.s.agents.reduce((s, a) => s + LEATHERS.reduce((t, id) => t + (a.bag[id] ?? 0), 0), 0);
    const booked = g.s.market.orders.filter((o) => LEATHERS.includes(o.mat)).length;
    expect(held + booked + pieces.length).toBeGreaterThan(0);
    for (const v of [...Object.values(g.s.ledger.goldIn), ...Object.values(g.s.ledger.goldOut)]) expect(Number.isFinite(v)).toBe(true);
    for (const a of g.s.agents) expect(Number.isFinite(a.gold)).toBe(true);
  }, 90000);
});

describe('leatherwork: saves', () => {
  it('an old save without Leatherwork loads with it at zero; a worn jerkin keeps its grain', () => {
    const g = new Game(newGame('Old', SEED), SEED);
    g.sim.catchUp(3600);
    const jerkin = makeLeather(new RNG(3), LEATHER_PATTERN.tan_jerkin_1, 12, 1, 'Old');
    g.p.equip.chest = jerkin;
    const raw = JSON.parse(JSON.stringify(g.s));
    delete raw.player.xp.leatherwork;
    for (const a of raw.agents) delete a.xp.leatherwork;
    const s = migrate(raw);
    expect(s.player.xp.leatherwork).toBe(0);
    for (const a of s.agents) expect(a.xp.leatherwork).toBe(0);
    expect(s.player.equip.chest?.grain).toBe('evasion');
    expect(s.player.equip.chest?.affixes[0].stat).toBe('evasion');
    expect(s.player.inv.length).toBe(INV_SIZE);
    for (const id of LEATHERS) expect(s.agents[0].beliefs[id]).toBeGreaterThan(0);
    const g2 = new Game(s, SEED);
    expect(g2.world.station('tannery')).toBeTruthy();
    expect(g2.level('leatherwork')).toBe(1);
    expect(g2.stats.evasion).toBeGreaterThan(0);
  });
});
