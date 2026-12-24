import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { AFFIXES, BASE, MAT, RARITY_AFFIXES, type Item, type Rarity } from '../src/data/items';
import { CHAT } from '../src/data/names';
import { RECIPE, RECIPES, STATION_NAMES, craftedIlvl } from '../src/data/recipes';
import { SKILL_BY_ID, xpForLevel } from '../src/data/skills';
import { ITEM } from '../src/data/itembook';
import { TALISMAN, TALISMANS } from '../src/data/talismans';
import { Game } from '../src/game/game';
import { GOAL_TARGETS } from '../src/game/goalmarker';
import { GOALS } from '../src/game/goals';
import { addMat, countMat } from '../src/game/inventory';
import { WORLD_SEED, migrate, newGame } from '../src/game/save';
import { applyOp } from '../src/game/enchanting';
import { craftInputWants } from '../src/game/sim';
import { makeTalisman, talismanOf, virtueRange, virtueStrength, virtueValue } from '../src/game/talismanry';
import { TOWN_R, TOWN_X, TOWN_Y, World } from '../src/game/world';
import { lodgeIntroHtml, talismanRowHtml, talismanTipHtml } from '../src/ui/lodge';

const SEED = 4411;
const TROPHIES = new Set(['hide', 'essence', 'cinder', 'frost_shard', 'kite_pinion', 'champion_fang', 'tyrant_horn', 'coil_skin']); // + Monsters 6's pinion (the Kitewing Charm), Monsters 7's siltcoil skin (the Coilgrip Band)

/** Every talisman the realm holds: worn by adventurers, or listed on the post. */
function realmTalismans(g: Game): Item[] {
  const out: Item[] = [];
  for (const a of g.s.agents) for (const it of Object.values(a.gear)) if (it?.virtue) out.push(it);
  for (const l of g.s.market.listings) if (l.item.virtue) out.push(l.item);
  return out;
}

describe('talismanry: data', () => {
  it('defines the skill, the Trophy Lodge and a ring and an amulet pattern per tier', () => {
    expect(SKILL_BY_ID.talismanry.kind).toBe('crafting');
    expect(STATION_NAMES.lodge).toBe('Trophy Lodge');
    expect(new Set(TALISMANS.map((t) => t.id)).size).toBe(TALISMANS.length);
    for (const tier of [1, 2, 3, 4]) {
      // at least a ring and an amulet per tier (Monsters 6 adds a second tier-1 amulet: the Kitewing Charm)
      const at = TALISMANS.filter((t) => t.tier === tier && !t.mul); // trophies of the strong come on top
      expect([...new Set(at.map((t) => t.base))].sort()).toEqual(['amulet', 'ring']);
    }
    const lodge = RECIPES.filter((r) => r.station === 'lodge');
    expect(lodge.length).toBe(TALISMANS.length);
    for (const t of TALISMANS) {
      const r = RECIPE[t.id];
      expect(r.skill).toBe('talismanry');
      expect(r.outGear).toEqual({ base: t.base, tier: t.tier });
      expect(talismanOf(t.id)).toBe(t);
      for (const i of t.inputs) expect(MAT[i.id], i.id).toBeTruthy();
      // the virtue is an affix the slot can carry
      const def = AFFIXES.find((a) => a.stat === t.virtue)!;
      expect(!def.slots || def.slots.includes(BASE[t.base].slot), `${t.id} ${t.virtue}`).toBe(true);
      // every pattern carves at least one trophy (a monster drop or a critter good), set in raw ore, never in bars
      // (or, since the item book, a part or a find of it, or what a season left: got out there all the same, never made)
      expect(t.inputs.some((i) => TROPHIES.has(i.id) || i.id.startsWith('trap_') || i.id.startsWith('sn_') || !!ITEM[i.id]?.from), t.id).toBe(true);
      expect(t.inputs.some((i) => i.id.startsWith('bar_'))).toBe(false);
    }
    // the monster drops that had little use, and the trap lines, all feed the Lodge
    const used = new Set(TALISMANS.flatMap((t) => t.inputs.map((i) => i.id)));
    for (const id of TROPHIES) expect(used.has(id), id).toBe(true);
    expect([...used].filter((id) => id.startsWith('trap_')).length).toBeGreaterThanOrEqual(3);
    // patterns open up level by level, and the first one only needs hides
    expect(TALISMANS[0].level).toBe(1);
    expect(TALISMANS[0].inputs.map((i) => i.id)).toEqual(['hide']);
  });

  it('has goals that point at the Lodge, and chat lines with their placeholders', () => {
    const ids = GOALS.map((g) => g.id);
    expect(ids).toContain('talisman');
    expect(ids).toContain('virtue');
    expect(GOALS.find((g) => g.id === 'virtue')!.requires).toBe('talisman');
    expect(GOAL_TARGETS.talisman).toEqual({ station: 'lodge' });
    for (const line of CHAT.talisman) expect(line).toContain('{item}');
  });
});

describe('talismanry: the Trophy Lodge', () => {
  it('stands just outside the west gate, solid, with a reachable door', () => {
    const w = new World(WORLD_SEED);
    const st = w.station('lodge');
    expect(st).toBeTruthy();
    // west of the west wall, within a short walk of the gate
    expect(st.bx + st.w).toBeLessThanOrEqual(TOWN_X - TOWN_R);
    expect(Math.hypot(st.x - (TOWN_X - TOWN_R), st.y - TOWN_Y)).toBeLessThan(20);
    for (let y = st.by; y < st.by + st.h; y++) for (let x = st.bx; x < st.bx + st.w; x++) expect(w.walkable(x, y)).toBe(false);
    expect(w.walkable(st.x, st.y)).toBe(true);
    expect(w.findPath(TOWN_X, TOWN_Y, st.x, st.y, 8000)).toBeTruthy();
    // clear of nodes, warrens and the other buildings (with a tile of room around)
    for (let y = st.by - 1; y <= st.by + st.h; y++)
      for (let x = st.bx - 1; x <= st.bx + st.w; x++) {
        expect(w.nodeAt.has(w.idx(x, y))).toBe(false);
        expect(w.warrenAt.has(w.idx(x, y))).toBe(false);
      }
    for (const o of w.stations) if (o !== st) expect(o.bx + o.w < st.bx - 1 || o.bx > st.bx + st.w || o.by + o.h < st.by - 1 || o.by > st.by + st.h).toBe(true);
  });

  it('is placed (with a reachable door) in other realms too, deterministically', () => {
    for (const seed of [1, 42, 777, 2207, 12345]) {
      const w = new World(seed);
      const st = w.stations.find((s) => s.id === 'lodge');
      expect(st, `seed ${seed}`).toBeTruthy();
      expect(w.findPath(TOWN_X, TOWN_Y, st!.x, st!.y, 8000), `seed ${seed}`).toBeTruthy();
      const again = new World(seed).stations.find((s) => s.id === 'lodge')!;
      expect([again.bx, again.by]).toEqual([st!.bx, st!.by]);
    }
  });
});

describe('talismanry: carving', () => {
  it('a talisman always carries its virtue, on top of its rarity, named after its pattern', () => {
    const r = new RNG(9);
    for (const t of TALISMANS)
      for (const rarity of [0, 1, 2, 3] as Rarity[])
        for (let k = 0; k < 12; k++) {
          const lvl = t.level + k * 3;
          const it = makeTalisman(r, t, lvl, rarity, 'Carver');
          expect(it.base).toBe(t.base);
          expect(it.tier).toBe(0);
          expect(it.ilvl).toBe(craftedIlvl(t.tier, lvl));
          expect(it.name).toBe(t.name);
          expect(it.crafter).toBe('Carver');
          expect(it.virtue).toBe(t.virtue);
          expect(it.affixes[0].stat).toBe(t.virtue);
          expect(it.affixes[0].value).toBeGreaterThan(0);
          expect(new Set(it.affixes.map((a) => a.stat)).size).toBe(it.affixes.length);
          // the virtue is one of the rarity's affixes, so a talisman is never plain
          expect(it.rarity).toBe(Math.max(1, rarity));
          expect(it.affixes.length).toBeGreaterThanOrEqual(1);
          expect(it.affixes.length).toBeGreaterThanOrEqual(RARITY_AFFIXES[it.rarity][0]);
          expect(it.affixes.length).toBeLessThanOrEqual(RARITY_AFFIXES[it.rarity][1]);
        }
  });

  it('a master draws out more of the virtue than a novice', () => {
    expect(virtueStrength(10, 10)).toBeCloseTo(0.3);
    expect(virtueStrength(30, 10)).toBe(1);
    expect(virtueStrength(99, 10)).toBe(1);
    expect(virtueStrength(1, 30)).toBe(0.15);
    expect(virtueStrength(NaN, 1)).toBe(0.15);
    const t = TALISMAN.tal_cinderheart;
    // measured against a middling roll at the talisman's own item level, so only the mastery differs
    const mean = (lvl: number) => {
      const r = new RNG(5);
      let s = 0;
      for (let i = 0; i < 300; i++) {
        const it = makeTalisman(r, t, lvl, 0);
        s += it.affixes[0].value / virtueValue(t.virtue, it.ilvl, 0.5);
      }
      return s / 300;
    };
    expect(mean(30)).toBeLessThan(1);
    expect(mean(50)).toBeGreaterThan(1.2);
    expect(mean(50)).toBeGreaterThan(mean(30) * 1.1);
    for (const p of TALISMANS) {
      const [lo, hi] = virtueRange(p, p.level + 7);
      expect(lo).toBeGreaterThan(0);
      expect(hi).toBeGreaterThanOrEqual(lo);
    }
  });

  it('the player carves a Hidebound Band at the Lodge, wears it, and the goals follow', () => {
    const g = new Game(newGame('Tal', SEED), SEED);
    const st = g.world.station('lodge');
    g.p.x = st.x + 0.5;
    g.p.y = st.y + 0.5;
    g.path = [];
    g.p.goalsDone.push('chop', 'slime', 'post', 'fish', 'cook', 'mine', 'smelt', 'gear');
    addMat(g.p.inv, 'hide', 3);
    const hp0 = g.stats.maxHp;
    g.craftStart('tal_hidebound', 1);
    expect(g.action?.type).toBe('craft');
    for (let i = 0; i < 400 && g.action; i++) {
      for (const m of g.monsters) m.dead = true; // nothing interrupts the carving
      g.update(0.05);
    }
    expect(countMat(g.p.inv, 'hide')).toBe(1);
    expect(g.p.xp.talismanry).toBe(TALISMAN.tal_hidebound.xp);
    expect(g.p.goalsDone).toContain('talisman');
    const slot = g.p.inv.findIndex((e) => e?.kind === 'item' && e.item.virtue === 'hp');
    expect(slot).toBeGreaterThanOrEqual(0);
    const band = (g.p.inv[slot] as { kind: 'item'; item: Item }).item;
    expect(band.name).toBe('Hidebound Band');
    expect(band.crafter).toBe('Tal');
    g.equip(slot);
    expect(g.p.equip.ring).toBe(band);
    expect(g.p.goalsDone).toContain('virtue');
    expect(g.stats.maxHp).toBeGreaterThan(hp0);
    // carving needs the Lodge: away from it, nothing starts
    addMat(g.p.inv, 'hide', 2);
    g.p.x = TOWN_X + 0.5;
    g.p.y = TOWN_Y + 0.5;
    g.craftStart('tal_hidebound', 1);
    expect(g.action?.type).not.toBe('craft');
  });

  it('enchanting rerolls around the virtue: Reforge keeps it, the name stays the pattern\'s', () => {
    const r = new RNG(21);
    for (let k = 0; k < 40; k++) {
      const it = makeTalisman(r, TALISMAN.tal_foxfire, 50, 3, 'Carver');
      const v = it.affixes[0].value;
      const n = it.affixes.length;
      applyOp(r, 'reforge', it, 99);
      expect(it.affixes.length).toBe(n);
      expect(it.affixes.filter((a) => a.stat === 'critDmg')).toEqual([{ stat: 'critDmg', value: v }]);
      expect(it.name).toBe('Foxfire Pendant');
      applyOp(r, 'ascend', it, 99);
      expect(it.name).toBe('Foxfire Pendant');
      expect(it.affixes.some((a) => a.stat === 'critDmg')).toBe(true);
    }
  });

  it('the Lodge window shows each pattern with its virtue and mastery', () => {
    const t = TALISMAN.tal_cinderheart;
    expect(talismanRowHtml(t, 30)).toContain('Damage');
    const tip = talismanTipHtml(t, 30);
    expect(tip).toContain('Virtue strength 30%');
    expect(tip).toContain('Cinder Core');
    expect(tip).toContain('Cobalt Ore');
    expect(talismanTipHtml(t, 60)).toContain('mastered');
    expect(lodgeIntroHtml(1)).toContain('Quillspur Locket');
  });
});

describe('talismanry: the realm', () => {
  it('hunters and artisans stock trophies and raw ore for their best patterns', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const a = g.s.agents.find((x) => x.personality === 'hunter') ?? g.s.agents[0];
    a.personality = 'hunter';
    for (const k of Object.keys(a.xp) as (keyof typeof a.xp)[]) if (k !== 'combat') a.xp[k] = 0;
    a.xp.talismanry = xpForLevel(36);
    const needs: Record<string, number> = {};
    const maxPay: Record<string, number> = {};
    craftInputWants(a, g.s.market, g.now, undefined, needs, maxPay, {});
    // Foxfire Pendant and Cinderheart Band are its best two
    expect(needs.cinder).toBeGreaterThan(0);
    expect(needs.trap_emberpelt).toBeGreaterThan(0);
    expect(needs.ore_cobalt).toBeGreaterThan(0);
    expect(maxPay.cinder).toBeGreaterThan(0);
  });

  it('adventurers train Talismanry, carve talismans offline, and wear or sell them', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const xp0 = g.s.agents.reduce((s, a) => s + a.xp.talismanry, 0);
    expect(g.s.agents.some((a) => a.xp.talismanry >= xpForLevel(5))).toBe(true);
    g.sim.catchUp(18 * 3600);
    const xp1 = g.s.agents.reduce((s, a) => s + a.xp.talismanry, 0);
    expect(xp1).toBeGreaterThan(xp0);
    const tals = realmTalismans(g);
    expect(tals.length).toBeGreaterThan(0);
    for (const it of tals) {
      expect(TALISMANS.some((t) => t.name === it.name)).toBe(true);
      expect(it.affixes.some((a) => a.stat === it.virtue)).toBe(true);
      expect(typeof it.crafter).toBe('string');
    }
    // the ledger stays finite with the Lodge at work
    for (const v of [...Object.values(g.s.ledger.goldIn), ...Object.values(g.s.ledger.goldOut)]) expect(Number.isFinite(v)).toBe(true);
    for (const a of g.s.agents) expect(Number.isFinite(a.gold)).toBe(true);
  }, 90000);
});

describe('talismanry: saves', () => {
  it('an old save without Talismanry loads with it at zero; a worn talisman keeps its virtue', () => {
    const g = new Game(newGame('Old', SEED), SEED);
    g.sim.catchUp(3600);
    const band = makeTalisman(new RNG(3), TALISMAN.tal_hidebound, 10, 1, 'Old');
    g.p.equip.ring = band;
    const raw = JSON.parse(JSON.stringify(g.s));
    // the shape of a save made before the skill existed
    delete raw.player.xp.talismanry;
    for (const a of raw.agents) delete a.xp.talismanry;
    const s = migrate(raw);
    expect(s.player.xp.talismanry).toBe(0);
    for (const a of s.agents) expect(a.xp.talismanry).toBe(0);
    expect(s.player.equip.ring?.virtue).toBe('hp');
    expect(s.player.equip.ring?.affixes[0].stat).toBe('hp');
    const g2 = new Game(s, SEED);
    expect(g2.world.station('lodge')).toBeTruthy();
    expect(g2.level('talismanry')).toBe(1);
    // a damaged xp value is repaired too
    const raw2 = JSON.parse(JSON.stringify(g.s));
    raw2.player.xp.talismanry = 'lots';
    expect(migrate(raw2).player.xp.talismanry).toBe(0);
  });
});
