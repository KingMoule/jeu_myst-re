import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { FACTOR_SAYS, OUTPOST_ID, SCORCH_ASH_GOODS, SCORCH_ID, SCORCH_LORE, SCORCH_TOWN_GOODS } from '../src/data/outpost';
import { MAT } from '../src/data/items';
import {
  FACTOR_GOODS,
  M_ASH,
  M_EASE,
  M_MAX,
  M_MIN,
  M_STEP,
  M_TOWN,
  PURSE_CAP,
  PURSE_START,
  factorBuy,
  factorPurse,
  factorQuotes,
  factorSell,
  mNow,
  portSave,
  townPrice,
} from '../src/game/factor';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { ensureOutpost, fireFront, outpostFound, outpostSeen, outpostTick, respawnPoint, restMul } from '../src/game/outpost';
import { WORLD_SEED, exportSave, importSave, migrate, newGame } from '../src/game/save';
import type { OutpostSite } from '../src/game/world';

const scorch = (g: Game): OutpostSite => g.world.outposts.find((o) => o.id === SCORCH_ID)!;

function atCounter(): Game {
  const g = new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
  const st = g.world.stations.find((s) => s.id === 'scorch_factor')!;
  g.p.x = st.x + 0.5;
  g.p.y = st.y + 0.5;
  g.p.gold = 200000;
  return g;
}
const q = (g: Game, good: string) => factorQuotes(g).find((x) => x.good === good)!;

describe('Outpost 2: the Factor’s Counter at Scorchwell', () => {
  it('data: every good on the board exists; ash goods quoted cheap, town goods dear', () => {
    for (const id of [...SCORCH_ASH_GOODS, ...SCORCH_TOWN_GOODS]) expect(MAT[id], id).toBeTruthy();
    expect(FACTOR_GOODS.length).toBe(SCORCH_ASH_GOODS.length + SCORCH_TOWN_GOODS.length);
    const g = atCounter();
    const c = q(g, 'cinder');
    expect(c.ash).toBe(true);
    expect(c.m).toBe(M_ASH);
    expect(c.buy).toBe(Math.ceil(townPrice(g, 'cinder') * M_ASH));
    expect(c.sell).toBeLessThanOrEqual(c.buy);
    const p = q(g, 'pot_heal_2');
    expect(p.ash).toBe(false);
    expect(p.buy).toBe(Math.ceil(townPrice(g, 'pot_heal_2') * M_TOWN - 1e-9));
    // nothing is saved by looking at the board
    expect(portSave(g.s)).toBeUndefined();
    expect(factorPurse(g)).toBe(PURSE_START);
  });

  it('buying raises m a step a unit, selling lowers it; buying and selling back never makes gold; clamps hold', () => {
    const g = atCounter();
    const gold0 = g.p.gold;
    expect(factorBuy(g, 'cinder', 20)).toBe(20);
    expect(countMat(g.p.inv, 'cinder')).toBe(20);
    expect(mNow(g.s, 'cinder')).toBeCloseTo(M_ASH + 20 * M_STEP, 6);
    // the worked example: ~20 cinder from 36 up to ~40, a little under 800 gold
    const spent = gold0 - g.p.gold;
    const t = townPrice(g, 'cinder');
    expect(spent).toBeGreaterThan(20 * t * M_ASH);
    expect(spent).toBeLessThan(20 * t * (M_ASH + 0.2) + 20);
    // the float was logged once, and the purse took the gold
    expect(g.s.ledger.goldIn['outpost float']).toBe(PURSE_START);
    expect(factorPurse(g)).toBe(PURSE_START + spent);
    expect(factorSell(g, 'cinder', 20)).toBe(20);
    expect(mNow(g.s, 'cinder')).toBeCloseTo(M_ASH, 6);
    expect(g.p.gold).toBeLessThanOrEqual(gold0);
    expect(countMat(g.p.inv, 'cinder')).toBe(0);
    // one at a time, back and forth: never a profit
    for (let i = 0; i < 30; i++) {
      const before = g.p.gold;
      factorBuy(g, 'pot_heal_1', 1);
      factorSell(g, 'pot_heal_1', 1);
      expect(g.p.gold).toBeLessThanOrEqual(before);
    }
    // clamps
    addMat(g.p.inv, 'herb_emberthistle', 80);
    factorSell(g, 'herb_emberthistle', 80);
    expect(mNow(g.s, 'herb_emberthistle')).toBeCloseTo(M_MIN, 6);
    for (let i = 0; i < 4; i++) {
      factorBuy(g, 'food_minnow', 25);
      g.p.inv = g.p.inv.map((e) => (e && e.kind === 'mat' && e.id === 'food_minnow' ? null : e));
    }
    expect(mNow(g.s, 'food_minnow')).toBeCloseTo(M_MAX, 6);
  });

  it('the board eases back to base, 2% of the gap per minute, offline too (only the clock moves)', () => {
    const g = atCounter();
    factorBuy(g, 'ore_cobalt', 25);
    const m0 = mNow(g.s, 'ore_cobalt');
    expect(m0).toBeCloseTo(M_ASH + 0.25, 6);
    g.s.time += 60;
    expect(mNow(g.s, 'ore_cobalt')).toBeCloseTo(M_ASH + 0.25 * (1 - M_EASE), 6);
    g.s.time += 59 * 60;
    expect(Math.abs(mNow(g.s, 'ore_cobalt') - M_ASH)).toBeLessThan(0.25 * 0.35);
    // eight hours away: back at base, a trade then starts from base
    g.s.time += 8 * 3600;
    expect(mNow(g.s, 'ore_cobalt')).toBeCloseTo(M_ASH, 4);
    factorBuy(g, 'ore_cobalt', 1);
    expect(mNow(g.s, 'ore_cobalt')).toBeCloseTo(M_ASH + M_STEP, 4);
    expect(Object.keys(portSave(g.s)!.m)).toEqual(['ore_cobalt']);
  });

  it('the purse pays sellers and never goes below zero; gold is conserved across 1000 random trades', () => {
    const g = atCounter();
    g.p.inv = g.p.inv.map(() => null);
    const r = new RNG(7);
    const total = () => g.p.gold + factorPurse(g) + (g.s.ledger.goldOut['outpost surplus'] ?? 0) - (g.s.ledger.goldIn['outpost float'] ?? 0);
    factorBuy(g, 'cinder', 1);
    factorSell(g, 'cinder', 1);
    const t0 = total();
    for (let i = 0; i < 1000; i++) {
      const good = FACTOR_GOODS[r.int(0, FACTOR_GOODS.length - 1)];
      if (r.chance(0.5)) factorBuy(g, good, r.int(1, 12));
      else {
        addMat(g.p.inv, good, r.int(1, 12));
        factorSell(g, good, r.int(1, 12));
      }
      g.p.inv = g.p.inv.map((e) => (r.chance(0.2) ? null : e));
      if (r.chance(0.1)) g.s.time += r.range(10, 600);
      expect(factorPurse(g)).toBeGreaterThanOrEqual(0);
      expect(factorPurse(g)).toBeLessThanOrEqual(PURSE_CAP);
      for (const id of Object.keys(portSave(g.s)!.m)) {
        expect(portSave(g.s)!.m[id]).toBeGreaterThanOrEqual(M_MIN);
        expect(portSave(g.s)!.m[id]).toBeLessThanOrEqual(M_MAX);
      }
    }
    expect(total()).toBe(t0);
    // an empty purse cannot pay
    const toasts: string[] = [];
    g.on('toast', (t: string) => toasts.push(t));
    portSave(g.s)!.purse = 5;
    addMat(g.p.inv, 'snare_sinew', 1);
    const gold = g.p.gold;
    expect(factorSell(g, 'snare_sinew', 1)).toBe(0);
    expect(g.p.gold).toBe(gold);
    expect(countMat(g.p.inv, 'snare_sinew')).toBeGreaterThanOrEqual(1);
    expect(toasts).toContain(FACTOR_SAYS.broke);
    // a full purse sends the surplus to town (a sink)
    portSave(g.s)!.purse = PURSE_CAP - 10;
    factorBuy(g, 'cinder', 5);
    expect(factorPurse(g)).toBe(PURSE_CAP);
    expect(g.s.ledger.goldOut['outpost surplus']).toBeGreaterThan(0);
  });

  it('only at the counter, only goods on the board', () => {
    const g = atCounter();
    expect(factorBuy(g, 'ore_copper', 1)).toBe(0);
    g.p.x += 10;
    expect(factorBuy(g, 'cinder', 1)).toBe(0);
    addMat(g.p.inv, 'cinder', 3);
    expect(factorSell(g, 'cinder', 3)).toBe(0);
    expect(portSave(g.s)).toBeUndefined();
  });
});

describe('Outpost 2: Scorchwell seen, found, rest and wake', () => {
  it('pinned when in sight, found when walked in; Sallowmere untouched; the well rests, its brazier wakes you', () => {
    const g = new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
    const o = scorch(g);
    const msgs: string[] = [];
    g.on('chat', (m: { text?: string }) => m?.text && msgs.push(m.text));
    g.p.x = o.bx + o.w / 2;
    g.p.y = o.by + o.h + 6;
    outpostTick(g, true);
    expect(outpostSeen(g, SCORCH_ID)).toBe(true);
    expect(outpostFound(g, SCORCH_ID)).toBe(false);
    expect(outpostSeen(g)).toBe(false);
    g.p.x = o.fx + 0.5;
    g.p.y = o.fy + 1.5;
    outpostTick(g, true);
    expect(outpostFound(g, SCORCH_ID)).toBe(true);
    expect(outpostFound(g, OUTPOST_ID)).toBe(false);
    expect(g.s.outpost!.found).toEqual([SCORCH_ID]);
    expect(msgs).toContain(SCORCH_LORE);
    // by the Steaming Well: twice the regen; out in the yard far from it: none
    const well = g.world.stations.find((s) => s.id === 'scorch_well')!;
    g.p.x = well.x + 0.5;
    g.p.y = well.y + 0.5;
    expect(restMul(g)).toBe(2);
    g.p.x = o.bx + o.w - 2;
    g.p.y = o.by + o.h - 2;
    expect(restMul(g)).toBe(1);
    // falling nearer to it than to town: wake in front of its brazier, on walkable ground
    g.p.x = o.bx + o.w / 2 + 8;
    g.p.y = o.by + o.h + 8;
    const w = respawnPoint(g);
    expect([w.x, w.y]).toEqual(fireFront(o));
    expect(g.world.walkable(Math.floor(w.x), Math.floor(w.y))).toBe(true);
    expect(w.where).toContain('Scorchwell');
    // near Sallowmere (not found): town
    const s = g.world.outpost!;
    g.p.x = s.bx + 3;
    g.p.y = s.by + s.h + 3;
    expect(respawnPoint(g).where).toBe('Brindlehollow');
    ensureOutpost(g.s).found.push(OUTPOST_ID);
    expect(respawnPoint(g).where).toContain('Sallowmere');
  });
});

describe('Outpost 2: saves', () => {
  it('a round trip keeps the factor’s board and purse', () => {
    const g = atCounter();
    factorBuy(g, 'cinder', 12);
    addMat(g.p.inv, 'pot_heal_3', 4);
    factorSell(g, 'pot_heal_3', 4);
    ensureOutpost(g.s).seen.push(SCORCH_ID);
    const back = importSave(exportSave(g.s))!;
    expect(back.outpost!.ports![SCORCH_ID]).toEqual(g.s.outpost!.ports![SCORCH_ID]);
    expect(back.outpost!.seen).toContain(SCORCH_ID);
  });

  it('old saves: a Sallowmere-only outpost save loads untouched; a damaged board is repaired', () => {
    const fresh = newGame('Old', WORLD_SEED);
    const old = JSON.parse(JSON.stringify(fresh));
    old.outpost = { seen: [OUTPOST_ID], found: [OUTPOST_ID], tally: 17 };
    const a = migrate(old);
    expect(a.outpost).toEqual({ seen: [OUTPOST_ID], found: [OUTPOST_ID], tally: 17 });
    const bad = JSON.parse(JSON.stringify(fresh));
    bad.time = 1000;
    bad.outpost = {
      seen: [OUTPOST_ID, SCORCH_ID, 'nowhere'],
      found: [SCORCH_ID],
      tally: 3,
      ports: { [SCORCH_ID]: { purse: 99999, m: { cinder: 9, ore_copper: 1.1, pot_heal_1: 'x', log_ash: 0.7 }, at: 5e9 }, nowhere: { purse: 1 } },
    };
    const b = migrate(bad);
    expect(b.outpost!.seen).toEqual([OUTPOST_ID, SCORCH_ID]);
    expect(Object.keys(b.outpost!.ports!)).toEqual([SCORCH_ID]);
    const p = b.outpost!.ports![SCORCH_ID];
    expect(p.purse).toBe(PURSE_CAP);
    expect(p.m).toEqual({ cinder: M_MAX, log_ash: 0.7 });
    expect(p.at).toBe(1000);
    const c = JSON.parse(JSON.stringify(fresh));
    c.outpost = { seen: [], found: [], tally: 0, ports: [1, 2] };
    expect(migrate(c).outpost!.ports).toBeUndefined();
  });
});
