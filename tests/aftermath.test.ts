import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { AFTERMATH, AFTERMATH_GAP, AFTERMATH_LIFE, AFTERMATH_MAX } from '../src/data/aftermath';
import { CONTRACT_GOODS, MAX_CONTRACTS, agentsTakeContracts } from '../src/game/contracts';
import { aftermathGoods, postAftermath } from '../src/game/aftermath';
import { WB_STAY, ensureWorldBoss, slotDef, slotStart, spawnWorldBoss } from '../src/game/worldboss';

const SEED = 4242;

beforeEach(() => {
  const rr = new RNG(42);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
});
afterEach(() => vi.restoreAllMocks());

const aftermaths = (g: Game) => g.s.contracts.open.filter((c) => c.from);

describe('aftermath orders', () => {
  it('every good is a crafted contract good, by tier', () => {
    const goods = new Set(CONTRACT_GOODS.map((x) => x.mat));
    for (const def of Object.values(AFTERMATH))
      for (const n of def.needs)
        for (const m of n.goods) {
          expect(goods.has(m)).toBe(true);
          expect(/^(food|pot|plank|bar)_/.test(m)).toBe(true);
        }
    expect(aftermathGoods('camp', 3, 0).mat).toBe('plank_ash');
    expect(aftermathGoods('camp', 0, 0).mat).toBe('plank_pine');
  });

  it('a world boss falling posts an urgent order an adventurer fills inside the window, paid on the contracts line', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    const slot = 4;
    g.s.time = slotStart(g.s.seed, slot) + 5;
    ensureWorldBoss(g.s).done = slot - 1;
    const def = slotDef(slot);
    const m = spawnWorldBoss(g, slot, g.now + WB_STAY);
    const a = g.s.agents[0];
    a.online = true;
    m.contrib.set(a.id, m.maxHp);
    const chat0 = g.chat.length;
    g.killMonster(m, a.id);
    const [c] = aftermaths(g);
    expect(c).toBeTruthy();
    expect(c.from).toBe('boss');
    expect(AFTERMATH.boss.needs.some((n) => n.goods[Math.min(4, def.zone) - 1] === c.mat)).toBe(true);
    expect(c.expiresAt - g.now).toBeGreaterThanOrEqual(AFTERMATH_LIFE[0] - 1);
    expect(g.chat.slice(chat0).some((x) => x.text.includes('urgent order') && x.text.includes(c.why!))).toBe(true);
    // an adventurer carrying the goods answers it before it expires
    const b = g.s.agents[1];
    b.online = true;
    b.bag[c.mat] = c.qty + 1;
    for (const o of g.s.agents) if (o !== b) delete o.bag[c.mat];
    const before = g.s.ledger.goldIn.contracts ?? 0;
    const gold0 = b.gold;
    const r = new RNG(7);
    const chat1 = g.chat.length;
    for (let i = 0; i < 200 && aftermaths(g).length; i++) agentsTakeContracts(g, r, 0.006, true);
    expect(aftermaths(g).length).toBe(0);
    expect(g.now).toBeLessThan(c.expiresAt);
    expect(b.bag[c.mat]).toBe(1);
    expect(b.gold - gold0).toBe(c.gold);
    expect((g.s.ledger.goldIn.contracts ?? 0) - before).toBe(c.gold);
    expect(g.s.contracts.aftermathFilled).toBe(1);
    expect(g.chat.slice(chat1).some((x) => x.text.includes(b.name) && x.text.includes(c.why!))).toBe(true);
  });

  it('a cleared camp can post one; the board is rate-limited and capped', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    let posted = 0;
    // clear camps until one posts (chance per clear), with time moving past the gap each try
    for (let k = 0; k < 40 && !posted; k++) {
      g.s.time += 60;
      const c = g.world.camps[k % g.world.camps.length];
      const members = g.monsters.filter((m) => m.camp === c.i && !m.dead);
      if (!members.length) continue;
      for (const m of members) g.hitMonster(m, 1e9, 'player');
      posted = aftermaths(g).length;
    }
    expect(posted).toBe(1);
    const c = aftermaths(g)[0];
    expect(c.from).toBe('camp');
    expect(/^(plank|bar)_/.test(c.mat)).toBe(true);
    // a second event right after is held back by the gap
    expect(postAftermath(g, 'boss', 2, 'X')).toBeNull();
    g.s.time += AFTERMATH_GAP;
    expect(postAftermath(g, 'boss', 2, 'X')).not.toBeNull();
    g.s.time += AFTERMATH_GAP;
    expect(postAftermath(g, 'boss', 2, 'X')).toBeNull(); // AFTERMATH_MAX open
    expect(aftermaths(g).length).toBe(AFTERMATH_MAX);
    expect(g.s.contracts.open.length).toBeLessThanOrEqual(MAX_CONTRACTS + 1);
  });

  it('survives a save round trip; a junk tag is dropped on load', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    g.s.time += 100;
    const c = postAftermath(g, 'boss', 2, 'Murkmother Vessa')!;
    expect(c).toBeTruthy();
    const raw = JSON.parse(JSON.stringify(g.s));
    const s2 = migrate(raw);
    const c2 = s2.contracts.open.find((x) => x.id === c.id)!;
    expect(c2.from).toBe('boss');
    expect(c2.why).toBe(c.why);
    expect(s2.contracts.aftermathAt).toBe(g.s.contracts.aftermathAt);
    const bad = JSON.parse(JSON.stringify(g.s));
    bad.contracts.open[bad.contracts.open.length - 1].from = 'dragon';
    bad.contracts.aftermathAt = 'soon';
    const s3 = migrate(bad);
    expect(s3.contracts.open.find((x) => x.id === c.id)!.from).toBeUndefined();
    expect(s3.contracts.aftermathAt).toBeUndefined();
    // an old save without any of it loads untouched
    const old = JSON.parse(JSON.stringify(newGame('Old', SEED)));
    expect(migrate(old).contracts.aftermaths).toBeUndefined();
  });

  it('the offline catch-up posts orders coarsely and silently', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    const chat0 = g.chat.length;
    g.sim.catchUp(12 * 3600, { step: 600 });
    expect(g.s.contracts.aftermaths ?? 0).toBeGreaterThan(0);
    expect(g.chat.slice(chat0).some((x) => x.text.includes('urgent order on the Contract Board'))).toBe(false);
  }, 60000);
});
