import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { addMat, countMat } from '../src/game/inventory';
import { MAT } from '../src/data/items';
import { RNG } from '../src/core/rng';
import {
  PATRONS,
  PATRON_BY_NAME,
  REP_TIERS,
  WEEK,
  agentHandIn,
  agentsTakeContracts,
  grandDeliver,
  makeContract,
  makeGrand,
  playerHandIn,
  playerReward,
  repOf,
  repTier,
  tickContracts,
} from '../src/game/contracts';

const SEED = 1109;

describe('contracts 2.0: patrons, reputation, grand contract', () => {
  it('raises reputation with the patron and pays the tier bonus', () => {
    const g = new Game(newGame('T', SEED), SEED);
    tickContracts(g.s);
    const c = g.s.contracts.open[0];
    const patron = PATRON_BY_NAME[c.patron];
    expect(patron).toBeTruthy();
    expect(playerReward(g.s, c)).toBe(c.gold);
    addMat(g.p.inv, c.mat, c.qty);
    expect(playerHandIn(g, c.id)).toBe('ok');
    expect(repOf(g.s, patron.id)).toBeGreaterThan(0);
    // jump to Trusted: rewards from that patron go up by the tier bonus
    g.s.contracts.rep![patron.id] = REP_TIERS[2].at;
    expect(repTier(repOf(g.s, patron.id))).toBe(2);
    const c2 = { ...c, id: 999 };
    expect(playerReward(g.s, c2)).toBe(Math.round(c.gold * (1 + REP_TIERS[2].bonus)));
    g.s.contracts.open.push(c2);
    addMat(g.p.inv, c2.mat, c2.qty);
    const gold = g.p.gold;
    const ledger = g.s.ledger.goldIn.contracts ?? 0;
    const expected = playerReward(g.s, c2);
    expect(playerHandIn(g, c2.id)).toBe('ok');
    expect(g.p.gold - gold).toBe(expected);
    expect((g.s.ledger.goldIn.contracts ?? 0) - ledger).toBe(g.p.gold - gold);
  });

  it('gates finer commissions behind reputation, and only the player may take them', () => {
    const s = newGame('T', SEED);
    for (let id = 1; id < 300; id++) expect(MAT[makeContract(s, id, 0).mat].tier).toBeLessThanOrEqual(2);
    for (const p of PATRONS) s.contracts.rep![p.id] = REP_TIERS[2].at; // Trusted everywhere
    let t3 = 0;
    for (let id = 1; id < 300; id++) {
      const c = makeContract(s, id, 0);
      expect(MAT[c.mat].tier).toBeLessThanOrEqual(3);
      if (c.forYou) expect(PATRON_BY_NAME[c.patron].special).toContain(c.mat);
      if (MAT[c.mat].tier === 3) t3++;
    }
    expect(t3).toBeGreaterThan(10);
    for (const p of PATRONS) s.contracts.rep![p.id] = REP_TIERS[3].at; // Honoured
    let t4 = 0;
    for (let id = 1; id < 300; id++) if (MAT[makeContract(s, id, 0).mat].tier === 4) t4++;
    expect(t4).toBeGreaterThan(5);

    const g = new Game(s, SEED);
    const c = { ...makeContract(s, 5, 0), forYou: true, expiresAt: 9999 };
    g.s.contracts.open = [c];
    const a = g.sim.addAgent(5);
    a.online = true;
    a.bag[c.mat] = c.qty;
    expect(agentHandIn(g, a, c.id, false)).toBe(false);
    expect(agentsTakeContracts(g, new RNG(1), 1, false)).toBe(0);
    addMat(g.p.inv, c.mat, c.qty);
    expect(playerHandIn(g, c.id)).toBe('ok');
  });

  it('runs a weekly grand contract: piecemeal delivery, one big reward, weekly rollover', () => {
    const g = new Game(newGame('T', SEED), SEED);
    tickContracts(g.s);
    const gc = g.s.contracts.grand!;
    expect(gc.week).toBe(0);
    expect(gc.lines.length).toBe(3);
    expect(makeGrand(g.s, 0)).toEqual(gc);
    const value = gc.lines.reduce((v, l) => v + MAT[l.mat].baseValue * l.qty, 0);
    expect(gc.gold).toBeGreaterThan(value);
    expect(gc.gold).toBeLessThan(value * 1.6);
    expect(grandDeliver(g, gc.lines[0].mat)).toBe('missing');
    // partial delivery
    addMat(g.p.inv, gc.lines[0].mat, 2);
    expect(grandDeliver(g, gc.lines[0].mat)).toBe('ok');
    expect(gc.lines[0].got).toBe(2);
    expect(countMat(g.p.inv, gc.lines[0].mat)).toBe(0);
    const gold = g.p.gold;
    const motes = countMat(g.p.inv, 'mote_radiant');
    for (const l of gc.lines) addMat(g.p.inv, l.mat, l.qty + 1);
    let last = '';
    for (const l of gc.lines) last = grandDeliver(g, l.mat);
    expect(last).toBe('done');
    expect(gc.done).toBe(true);
    expect(g.p.gold).toBe(gold + gc.gold);
    expect(countMat(g.p.inv, 'mote_radiant')).toBe(motes + 1);
    expect(g.s.ledger.goldIn.contracts).toBe(gc.gold);
    for (const p of PATRONS) expect(repOf(g.s, p.id)).toBeGreaterThanOrEqual(gc.rep);
    expect(grandDeliver(g, gc.lines[0].mat)).toBe('none');
    expect(g.s.contracts.grandsDone).toBe(1);
    // next week brings a fresh order
    g.s.time = WEEK + 10;
    tickContracts(g.s);
    expect(g.s.contracts.grand!.week).toBe(1);
    expect(g.s.contracts.grand!.done).toBe(false);
  });

  it('loads an old contracts save without reputation or grand fields', () => {
    const raw: any = JSON.parse(JSON.stringify(newGame('Old', SEED)));
    raw.contracts = { open: [{ id: 1, patron: 'Cooper Haldric', mat: 'plank_pine', qty: 5, gold: 70, skill: 'woodcraft', xp: 30, postedAt: 0, expiresAt: 3000 }], nextId: 2, nextAt: 0, fulfilled: 3, byPlayer: 1 };
    const s = migrate(raw);
    const g = new Game(s, SEED);
    for (let i = 0; i < 100; i++) g.update(0.05);
    expect(g.s.contracts.grand).toBeTruthy();
    addMat(g.p.inv, 'plank_pine', 5);
    expect(playerHandIn(g, 1)).toBe('ok');
    expect(repOf(g.s, 'haldric')).toBeGreaterThan(0);
  });
});
