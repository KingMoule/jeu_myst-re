import { describe, expect, it } from 'vitest';
import { REALM2_MONSTERS } from '../src/data/monsters';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { loadGame, migrate, newGame, saveGame, saveJson, setSaveStorage } from '../src/game/save';
import { KIT_IDS, agentRepair, applyKit, durability, kitValue, maxDurability, repairCost } from '../src/game/repair';
import { realm2Kinds, realm2Level, spawnRealm2 } from '../src/game/regionals';
import { rollUpBadges } from '../src/ui/menusheet';

const SEED = 777;
const game = (name = 'QA') => new Game(newGame(name, SEED), SEED);

describe('qa 0734: kits and saves', () => {
  it('kits in the bags and in agents\' packs survive a save round trip with worn gear', () => {
    const g = game();
    for (const id of KIT_IDS) addMat(g.p.inv, id, 3);
    const helm = makeItem(g.r, 'helm', 2, 25, 1);
    helm.dur = 12.5;
    g.p.equip.head = helm;
    const a = g.s.agents[0];
    a.bag.kit_mend_2 = 2;
    const back = migrate(JSON.parse(saveJson(g.s)));
    expect(back.player.equip.head!.dur).toBe(12.5);
    expect(back.agents[0].bag.kit_mend_2).toBe(2);
    const g2 = new Game(back, SEED);
    for (const id of KIT_IDS) expect(countMat(g2.p.inv, id)).toBe(3);
  });

  it('save/load through storage keeps kits', () => {
    const mem = new Map<string, string>();
    setSaveStorage({ getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) } as any);
    try {
      const g = game();
      addMat(g.p.inv, 'kit_mend_3', 4);
      saveGame(g.s);
      const s = loadGame();
      expect(s).toBeTruthy();
      expect(new Game(s!, SEED).p.inv.some((e) => e?.kind === 'mat' && e.id === 'kit_mend_3')).toBe(true);
    } finally {
      setSaveStorage(null);
    }
  });

  it('applyKit never overshoots, never touches whole gear, kitValue is 0 for non-kits', () => {
    const g = game();
    const it = makeItem(g.r, 'helm', 2, 25, 1);
    it.dur = maxDurability(it) - 0.005;
    expect(applyKit({ head: it }, 'kit_mend_1')).toBe(0);
    expect(kitValue({ head: it }, 'bar_iron')).toBe(0);
    it.dur = 0;
    applyKit({ head: it }, 'kit_mend_3');
    expect(durability(it)).toBeLessThanOrEqual(maxDurability(it));
    expect(durability(it)).toBeGreaterThan(0);
  });

  it('agentRepair spends at most 30% of the purse and never negative', () => {
    const g = game();
    for (const gold of [0, 0.5, 1, 10, 1000, 1e6]) {
      const gear = { head: makeItem(g.r, 'helm', 2, 40, 2), chest: makeItem(g.r, 'cuirass', 2, 40, 2) };
      for (const it of Object.values(gear)) it.dur = 0;
      const spent = agentRepair(gear, gold);
      expect(spent).toBeGreaterThanOrEqual(0);
      expect(spent).toBeLessThanOrEqual(gold * 0.3 + 1e-9);
      for (const it of Object.values(gear)) expect(Number.isFinite(durability(it))).toBe(true);
      if (gold >= 1e6) for (const it of Object.values(gear)) expect(repairCost(it)).toBe(0);
    }
  });
});

describe('qa 0734: long sim and offline', () => {
  it('long live sim + offline catch-up: gold stays finite and non-negative, repair/kits are sinks', () => {
    const g = game('Long');
    g.p.goalsDone.push('chop', 'slime', 'post', 'fish', 'cook', 'mine', 'smelt', 'gear');
    for (let i = 0; i < 20 * 60 * 10; i++) g.update(0.05);
    g.sim.catchUp(72 * 3600);
    for (const a of g.s.agents) {
      expect(Number.isFinite(a.gold)).toBe(true);
      expect(a.gold).toBeGreaterThanOrEqual(0);
      for (const it of Object.values(a.gear)) if (it) {
        expect(Number.isFinite(durability(it))).toBe(true);
        expect(it.dur === undefined || (it.dur >= 0 && it.dur <= maxDurability(it))).toBe(true);
      }
      for (const [k, n] of Object.entries(a.bag)) expect(n, k).toBeGreaterThan(0);
    }
    const out = g.s.ledger.goldOut ?? {};
    expect(out.repair ?? 0).toBeGreaterThan(0);
    expect(g.s.ledger.matOut?.kits ?? 0).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(g.s)).not.toContain('NaN');
  });
});

describe('qa 0734: regionals', () => {
  it('every realm2 kind spawns at its default level and a regional is an elite', () => {
    const g = game();
    for (const def of REALM2_MONSTERS) {
      const m = spawnRealm2(g, def.id, g.p.x, g.p.y);
      expect(m.level).toBe(realm2Level(def));
      expect(m.hp).toBeGreaterThan(0);
      expect(!!m.elite).toBe(!!def.regional);
      for (let i = 0; i < 40; i++) g.update(0.05);
    }
    expect(realm2Kinds('nowhere')).toEqual([]);
    expect(() => spawnRealm2(g, 'slime', 0, 0)).toThrow();
  });
});

describe('qa 0734: menu badge roll-up edges', () => {
  it('odd badge strings', () => {
    expect(rollUpBadges(['9+'])).toBe('9');
    expect(rollUpBadges(['-1'])).toBe('');
    expect(rollUpBadges(['abc', null])).toBe('');
    expect(rollUpBadges(['0', '0'])).toBeNull();
    expect(rollUpBadges(['5', '5'])).toBe('9+');
    expect(rollUpBadges(['9', '0'])).toBe('9');
  });
});
