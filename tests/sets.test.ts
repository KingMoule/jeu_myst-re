import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { BASE, type Item } from '../src/data/items';
import { SET, SETS, UNIQUE, UNIQUES } from '../src/data/uniques';
import { opBlocked } from '../src/game/enchanting';
import { Game, type Monster } from '../src/game/game';
import { itemPower, makeItem } from '../src/game/loot';
import { exportSave, importSave, newGame } from '../src/game/save';
import {
  computePowers,
  itemColor,
  itemRarityName,
  makeSetPiece,
  makeUnique,
  powerHarvestBonus,
  powerOnHurt,
  rollSpecialDrop,
  setTip,
} from '../src/game/sets';
import { computeStats, emptyXp } from '../src/game/state';

const r = () => new RNG(7);
const vigil = SET['s_ashen_vigil'];
const piece = (i: number) => makeSetPiece(r(), vigil, i, 30);

function plainMonster(g: Game): Monster {
  const sp = g.world.spawners.find((s) => s.level >= 5)!;
  const m = g.spawnMonster(sp.idx);
  m.elite = undefined;
  return m;
}

describe('uniques & sets: data', () => {
  it('has 8-10 uniques and 2-3 sets with valid bases and distinct slots', () => {
    const dropped = UNIQUES.filter((u) => u.campZone === undefined && !u.place && !u.quest && !u.regional); // camp trophies are counted in monsters4, landmark keepsakes in firsthours4, regional signatures in realm2landb
    expect(dropped.length).toBeGreaterThanOrEqual(8);
    expect(dropped.length).toBeLessThanOrEqual(10);
    expect(new Set(UNIQUES.map((u) => u.id)).size).toBe(UNIQUES.length);
    for (const u of UNIQUES) expect(BASE[u.base]).toBeTruthy();
    expect(SETS.length).toBeGreaterThanOrEqual(2);
    for (const s of SETS) {
      expect(s.pieces.length).toBeGreaterThanOrEqual(3);
      expect(new Set(s.pieces.map((p) => BASE[p.base].slot)).size).toBe(s.pieces.length);
    }
  });

  it('creates fixed-name items flagged as unique / set, with display rarity', () => {
    const u = makeUnique(r(), UNIQUE['u_mournspike'], 25);
    expect(u.name).toBe('Mournspike');
    expect(u.uniqueId).toBe('u_mournspike');
    expect(u.rarity).toBe(4);
    expect(itemRarityName(u)).toBe('Unique');
    const s = piece(0);
    expect(s.setId).toBe('s_ashen_vigil');
    expect(itemRarityName(s)).toBe('Set');
    expect(itemColor(s)).not.toBe(itemColor(u));
  });
});

describe('set bonuses', () => {
  it('applies the 2-piece bonus at 2 pieces and the full bonus at 4', () => {
    const xp = emptyXp();
    const p = [0, 1, 2, 3].map(piece);
    const one = computeStats(xp, { [BASE[p[0].base].slot]: p[0] });
    const two = computeStats(xp, { [BASE[p[0].base].slot]: p[0], [BASE[p[1].base].slot]: p[1] });
    const itemsHp = (its: Item[]) => its.reduce((s, it) => s + it.hp + it.affixes.filter((a) => a.stat === 'hp').reduce((t, a) => t + a.value, 0), 0);
    // 2-piece: +60 health on top of the items themselves
    expect(two.maxHp - one.maxHp).toBeCloseTo(itemsHp([p[1]]) + 60, -0.5);
    expect(two.powers?.killMend).toBeUndefined();
    const equip = Object.fromEntries(p.map((it) => [BASE[it.base].slot, it]));
    const four = computeStats(xp, equip);
    const three = computeStats(xp, Object.fromEntries(p.slice(0, 3).map((it) => [BASE[it.base].slot, it])));
    expect(four.crit - three.crit).toBeGreaterThanOrEqual(4);
    expect(four.powers?.killMend).toBe(3);
    const tip = setTip(p[0], equip, [])!;
    expect(tip.pieces.every((x) => x.state === 'equipped')).toBe(true);
    expect(tip.bonuses.every((b) => b.active)).toBe(true);
    const tip2 = setTip(p[0], { [BASE[p[0].base].slot]: p[0] }, [p[1]])!;
    expect(tip2.pieces.map((x) => x.state)).toEqual(['equipped', 'owned', 'missing', 'missing']);
    expect(tip2.bonuses[0].active).toBe(false);
  });
});

describe('unique powers', () => {
  it('kills heal with the Grieving Lantern', () => {
    const g = new Game(newGame('T'));
    g.p.equip.amulet = makeUnique(r(), UNIQUE['u_grieving_lantern'], 20);
    g.recalc();
    expect(computePowers(g.p.equip).killMend).toBe(6);
    g.p.hp = 10;
    const m = plainMonster(g);
    g.hitMonster(m, m.maxHp * 100, 'player');
    expect(m.dead).toBe(true);
    expect(g.p.hp).toBeGreaterThan(10 + g.stats.maxHp * 0.05);
  });

  it('every 5th hit with Mournspike releases a nova on nearby foes', () => {
    const g = new Game(newGame('T'));
    g.p.equip.weapon = makeUnique(r(), UNIQUE['u_mournspike'], 25);
    g.recalc();
    g.monsters = [];
    const a = plainMonster(g);
    const b = plainMonster(g);
    a.maxHp = a.hp = b.maxHp = b.hp = 1e9;
    b.x = a.x + 1;
    b.y = a.y;
    for (let i = 0; i < 4; i++) g.hitMonster(a, 1, 'player');
    expect(b.hp).toBe(1e9);
    g.hitMonster(a, 1, 'player');
    expect(b.hp).toBeLessThan(1e9);
  });

  it('thorns reflect melee damage and harvest echo adds yield', () => {
    const g = new Game(newGame('T'));
    g.p.equip.chest = makeUnique(r(), UNIQUE['u_bramblecoat'], 25);
    g.recalc();
    const m = plainMonster(g);
    m.maxHp = m.hp = 1e6;
    const melee = { ...m.def, ranged: false };
    m.def = melee;
    powerOnHurt(g, m, 1000);
    expect(m.hp).toBeLessThan(1e6);
    g.stats.powers = { harvestEcho: 100 };
    expect(powerHarvestBonus(g)).toBe(1);
    g.stats.powers = {};
    expect(powerHarvestBonus(g)).toBe(0);
  });
});

describe('drop gating', () => {
  it('never drops below the minimum item level', () => {
    const rng = new RNG(3);
    for (let i = 0; i < 5000; i++) expect(rollSpecialDrop(rng, 5, 'rift')).toBeNull();
  });

  it('is rare, and respects each item minimum level', () => {
    const rng = new RNG(11);
    let u = 0;
    let s = 0;
    const N = 20000;
    for (let i = 0; i < N; i++) {
      const it = rollSpecialDrop(rng, 20, 'elite');
      if (!it) continue;
      if (it.uniqueId) {
        u++;
        expect(UNIQUE[it.uniqueId].minIlvl).toBeLessThanOrEqual(20);
      } else {
        s++;
        expect(SET[it.setId!].minIlvl).toBeLessThanOrEqual(20);
      }
    }
    expect(u / N).toBeGreaterThan(0.004);
    expect(u / N).toBeLessThan(0.02);
    expect(s / N).toBeGreaterThan(0.01);
    expect(s / N).toBeLessThan(0.05);
  });
});

describe('enchanting and old items', () => {
  it('blocks reforge/inscribe/ascend on uniques and sets but allows temper', () => {
    const u = makeUnique(r(), UNIQUE['u_hearthstride'], 20);
    const s = piece(1);
    for (const it of [u, s]) {
      expect(opBlocked('reforge', it, 99)).toBeTruthy();
      expect(opBlocked('inscribe', it, 99)).toBeTruthy();
      expect(opBlocked('ascend', it, 99)).toBeTruthy();
      expect(opBlocked('temper', it, 99)).toBeNull();
    }
    const plain = makeItem(r(), 'boots', 2, 20, 2);
    expect(opBlocked('reforge', plain, 99)).toBeNull();
  });

  it('leaves ordinary items and their stats untouched; saves round-trip', () => {
    const it = makeItem(r(), 'sword', 2, 20, 3);
    expect(it.uniqueId).toBeUndefined();
    expect(it.setId).toBeUndefined();
    expect(computePowers({ weapon: it })).toEqual({});
    const st = computeStats(emptyXp(), { weapon: it });
    const dmgFlat = it.affixes.filter((a) => a.stat === 'dmgFlat').reduce((t, a) => t + a.value, 0);
    const dmgPct = it.affixes.filter((a) => a.stat === 'dmgPct').reduce((t, a) => t + a.value, 0);
    expect(st.dmg).toBeCloseTo((2 + 1 * 2 + it.dmg + dmgFlat) * (1 + dmgPct / 100));
    const raw = itemPower(it);
    expect(itemPower({ ...it, uniqueId: 'u_mournspike' })).toBeGreaterThan(raw);
    const s = newGame('T');
    s.player.equip.ring = makeUnique(r(), UNIQUE['u_pale_sliver'], 40);
    const back = importSave(exportSave(s));
    expect(back.player.equip.ring?.uniqueId).toBe('u_pale_sliver');
  });
});

describe('agents', () => {
  it('announce a unique or set find in chat from the real event', () => {
    const g = new Game(newGame('T'));
    const a = g.sim.agents[0];
    a.online = true;
    let found = false;
    for (let i = 0; i < 400 && !found; i++) {
      (g.sim as any).maybeSpecial(a, 40, 'rift', 'a test boss');
      found = g.chat.some((c) => c.text.startsWith(`${a.name} found `) && /(Unique|Set) \[/.test(c.text));
    }
    expect(found).toBe(true);
    expect((a.deeds ?? []).some((d) => d.text.includes('item ['))).toBe(true);
  });
});
