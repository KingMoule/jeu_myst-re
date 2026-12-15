import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { addMat, countMat } from '../src/game/inventory';
import { RECIPES } from '../src/data/recipes';
import { MAT } from '../src/data/items';
import { makeItem } from '../src/game/loot';
import { RNG } from '../src/core/rng';
import { BAND, beginDelve, biomeFor, delveTick, descend, enterDelve, leaveDelve, startDepths } from '../src/game/dungeon';
import { playerEnchant, opCost } from '../src/game/enchanting';
import { WEEK, grandDeliver, makeContract, tickContracts, playerHandIn, PATRONS, REP_TIERS } from '../src/game/contracts';
import { activeWorldBoss, spawnWorldBoss } from '../src/game/worldboss';
import { listItem } from '../src/game/market';
import { durability, maxDurability } from '../src/game/repair';
import { BASE } from '../src/data/items';

const SEED = 5150;
const seeded = (seed = SEED) => new Game(newGame('QA5', seed), seed);
const unaccounted = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};
const rcp = RECIPES.find((r) => r.level <= 1 && r.inputs.length === 1 && r.inputs[0].qty >= 2 && r.outMat)!;
const emptyBags = (g: Game) => (g.p.inv = g.p.inv.map(() => null));
function standAt(g: Game, id: string, dx = 0, dy = 0) {
  const st = g.world.station(id as any)!;
  g.p.x = st.x + 0.5 + dx;
  g.p.y = st.y + 0.5 + dy;
}
function killWarden(g: Game) {
  const w = g.monsters.find((m) => m.id === g.delve!.wardenId)!;
  g.p.x = w.x;
  g.p.y = w.y;
  g.hitMonster(w, 1e9, 'player');
}
function bandWith(id: string): number {
  for (let b = 1; b < 400; b++) if (biomeFor(b * BAND).mod.id === id) return b;
  throw new Error(`no band with ${id}`);
}

describe('QA5: crafting from the Vault', () => {
  it('every spot where a station is usable also reaches the Vault (no flicker at the town edge)', () => {
    const g = seeded();
    for (const st of g.world.stations) {
      for (let dy = -3; dy <= 3; dy += 0.5)
        for (let dx = -3; dx <= 3; dx += 0.5) {
          g.p.x = st.x + 0.5 + dx;
          g.p.y = st.y + 0.5 + dy;
          // the stockade's stations out in the fen are far from any Vault (outpost.ts)
          if (g.nearStation(st.id)) expect(g.vaultInReach(), `${st.id} @ ${dx},${dy}`).toBe(!st.site);
        }
    }
    // far out in the wilds: never
    g.p.x = 2;
    g.p.y = 2;
    expect(g.vaultInReach()).toBe(false);
  });

  it('exact bag + vault boundary: n-1 refuses and takes nothing, n crafts and empties both', () => {
    const g = seeded();
    standAt(g, rcp.station);
    g.stats.craftSave = 0;
    emptyBags(g);
    const inp = rcp.inputs[0];
    g.p.inv[3] = { kind: 'mat', id: inp.id, qty: 1 };
    g.p.stash[7] = { kind: 'mat', id: inp.id, qty: inp.qty - 2 };
    expect(g.craftHave(inp.id)).toBe(inp.qty - 1);
    expect(g.hasInputs(rcp)).toBe(false);
    expect(g.takeCraftMat(inp.id, inp.qty)).toBe(false);
    expect(countMat(g.p.inv, inp.id) + countMat(g.p.stash, inp.id)).toBe(inp.qty - 1);
    g.craftStart(rcp.id, 1);
    expect(g.action).toBeNull();
    // one more in the vault: exactly enough
    (g.p.stash[7] as any).qty++;
    expect(g.maxCraftable(rcp)).toBe(1);
    g.craftStart(rcp.id, 5);
    for (let i = 0; i < 400 && g.action; i++) g.update(0.1);
    expect(countMat(g.p.inv, inp.id)).toBe(0);
    expect(countMat(g.p.stash, inp.id)).toBe(0);
    expect(g.p.stash[7]).toBeNull();
    expect(countMat(g.p.inv, rcp.outMat!.id)).toBe(rcp.outMat!.qty);
    expect(g.action).toBeNull();
  });

  it('inside a delve the vault is out of reach even for the circle; enchant costs draw bags then vault in town', () => {
    const g = seeded();
    emptyBags(g);
    const it = makeItem(new RNG(3), 'sword', 1, 10, 1, 'QA');
    g.p.inv[0] = { kind: 'item', item: it };
    const cost = opCost('temper', it);
    for (const c of cost) g.p.stash.splice(10 + cost.indexOf(c), 1, { kind: 'mat', id: c.id, qty: c.qty });
    g.p.inv[1] = { kind: 'mat', id: cost[0].id, qty: 1 };
    standAt(g, 'runestone');
    const before = cost.map((c) => countMat(g.p.inv, c.id) + countMat(g.p.stash, c.id));
    expect(playerEnchant(g, 0, 'temper')).toBeTruthy();
    cost.forEach((c, i) => expect(countMat(g.p.inv, c.id) + countMat(g.p.stash, c.id)).toBe(before[i] - c.qty));
    expect(countMat(g.p.inv, cost[0].id)).toBe(0); // the bag stack went first
    enterDelve(g, 1);
    expect(g.vaultInReach()).toBe(false);
    expect(g.craftHave(cost[0].id)).toBe(countMat(g.p.inv, cost[0].id));
    expect(playerEnchant(g, 0, 'temper')).toBeNull(); // no circle below ground, nothing thrown
    leaveDelve(g);
  });
});

describe('QA5: checkpoints', () => {
  it('a checkpoint survives death; re-entering at it works and a bogus depth falls back to 1', () => {
    const g = seeded();
    g.p.checkpoint = 0;
    enterDelve(g, 4);
    killWarden(g);
    expect(descend(g)).toBe(true);
    expect(g.p.checkpoint).toBe(5);
    expect(startDepths(g)).toEqual([1, 5]);
    g.playerDie('a test');
    expect(g.delve).toBeNull();
    expect(g.p.inDelve).toBeUndefined();
    expect(g.world.inTown(g.p.x, g.p.y)).toBe(true);
    expect(g.p.checkpoint).toBe(5);
    const run = beginDelve(g, 5);
    expect(run.depth).toBe(5);
    expect(run.floor.biome.band).toBe(1);
    leaveDelve(g);
    expect(beginDelve(g, 7).depth).toBe(1);
    leaveDelve(g);
    expect(beginDelve(g, 10).depth).toBe(1);
    leaveDelve(g);
  });

  it('a damaged checkpoint in a save is clamped to a real, earned band boundary', () => {
    const raw = JSON.parse(JSON.stringify(newGame('QA5', SEED)));
    raw.player.deepest = 12;
    raw.player.checkpoint = 37; // not a multiple of 5, deeper than ever reached
    const s = migrate(raw);
    expect(s.player.checkpoint! % BAND).toBe(0);
    expect(s.player.checkpoint!).toBeLessThanOrEqual(s.player.deepest!);
    const raw2 = JSON.parse(JSON.stringify(newGame('QA5', SEED)));
    raw2.player.deepest = 12;
    delete raw2.player.checkpoint;
    expect(migrate(raw2).player.checkpoint).toBe(10);
  });

  it('a week offline while standing at a checkpoint depth keeps the run and the overworld intact', () => {
    const g = seeded();
    g.p.checkpoint = 10;
    g.p.deepest = 10;
    const run = beginDelve(g, 10);
    const floorWorld = g.world;
    const u0 = unaccounted(g);
    g.sim.catchUp(7 * 86400, { maxSeconds: 7 * 86400, step: 1200 });
    expect(g.delve).toBe(run);
    expect(g.world).toBe(floorWorld);
    expect(run.over.world.inTown(run.over.world.station('vault').x, run.over.world.station('vault').y)).toBe(true);
    for (const a of g.s.agents) {
      expect(Number.isFinite(a.x) && Number.isFinite(a.gold)).toBe(true);
      expect(run.over.world.inBounds(Math.floor(a.x), Math.floor(a.y))).toBe(true);
    }
    expect(Math.abs(unaccounted(g) - u0)).toBeLessThan(1);
    leaveDelve(g);
    expect(g.world).toBe(run.over.world);
  }, 60000);
});

describe('QA5: biome modifiers x elites x world bosses', () => {
  it('every modifier band keeps hp finite, regen capped at max, and survives a world boss waking above', () => {
    for (const mod of ['mending', 'omen', 'bloodtithe', 'teeming', 'quickened', 'hoard', 'lightless']) {
      const g = seeded(SEED + mod.length);
      g.p.checkpoint = 0;
      const depth = bandWith(mod) * BAND + 2;
      enterDelve(g, depth);
      expect(g.delve!.floor.biome.mod.id).toBe(mod);
      for (const m of g.monsters) {
        expect(Number.isFinite(m.hp) && m.hp > 0 && m.hp === m.maxHp, `${mod} ${m.name}`).toBe(true);
        expect(Number.isFinite(m.dmg) && Number.isFinite(m.def.speed)).toBe(true);
        m.hp = m.maxHp * 0.5; // wound them all
      }
      // a colossus wakes in the overworld while we are below
      const over = g.delve!.over;
      const saved = { world: g.world, monsters: g.monsters };
      Object.assign(g, { world: over.world, monsters: over.monsters });
      const boss = spawnWorldBoss(g, 1, g.now + 600);
      over.monsters = g.monsters;
      Object.assign(g, saved);
      g.invuln = 1e9;
      for (let i = 0; i < 200; i++) {
        delveTick(g, 0.25);
        for (const m of g.monsters) {
          expect(Number.isFinite(m.hp)).toBe(true);
          expect(m.hp).toBeLessThanOrEqual(m.maxHp);
        }
      }
      expect(Number.isFinite(boss.hp) && boss.hp <= boss.maxHp).toBe(true);
      if (mod === 'mending') expect(g.monsters.every((m) => m.hp > m.maxHp * 0.5 || m.dead)).toBe(true);
      leaveDelve(g);
      expect(activeWorldBoss(g) === null || Number.isFinite(activeWorldBoss(g)!.boss.hp)).toBe(true);
    }
  });
});

describe('QA5: contracts 2.0', () => {
  it('grand contract: piecemeal delivery, full bags send the reward to the mailbox, gold through the ledger', () => {
    const g = seeded();
    g.s.time = 3 * WEEK + 100;
    tickContracts(g.s);
    const gc = g.s.contracts.grand!;
    expect(gc.week).toBe(3);
    emptyBags(g);
    const [a, b, c] = gc.lines;
    addMat(g.p.inv, a.mat, a.qty - 1);
    expect(grandDeliver(g, a.mat)).toBe('ok');
    expect(a.got).toBe(a.qty - 1);
    expect(grandDeliver(g, a.mat)).toBe('missing');
    expect(grandDeliver(g, 'log_pine' === a.mat ? 'ore_copper' : 'log_pine')).toBe('none');
    addMat(g.p.inv, a.mat, 5);
    expect(grandDeliver(g, a.mat)).toBe('ok');
    expect(a.got).toBe(a.qty);
    expect(countMat(g.p.inv, a.mat)).toBe(4); // only one was taken
    expect(grandDeliver(g, a.mat)).toBe('none');
    addMat(g.p.inv, b.mat, b.qty);
    expect(grandDeliver(g, b.mat)).toBe('ok');
    addMat(g.p.inv, c.mat, c.qty);
    // fill every free slot with junk that cannot stack with the reward
    for (let i = 0; i < g.p.inv.length; i++) if (!g.p.inv[i]) g.p.inv[i] = { kind: 'item', item: makeItem(new RNG(i), 'sword', 1, 5, 0, 'QA') };
    const gold = g.p.gold;
    const u0 = unaccounted(g);
    const reward = gc.reward[0];
    const mail0 = g.s.market.mailbox.mats[reward.mat] ?? 0;
    expect(grandDeliver(g, c.mat)).toBe('done');
    expect(g.p.gold - gold).toBe(gc.gold);
    expect(unaccounted(g)).toBeCloseTo(u0, 3);
    expect((g.s.market.mailbox.mats[reward.mat] ?? 0) - mail0 + countMat(g.p.inv, reward.mat)).toBe(reward.qty);
    expect(g.s.contracts.grandsDone).toBe(1);
    for (const p of PATRONS) expect(g.s.contracts.rep![p.id]).toBeGreaterThanOrEqual(gc.rep);
    expect(grandDeliver(g, c.mat)).toBe('none');
  });

  it('an unfinished grand contract rolls over to a fresh one across a week spent offline', () => {
    const g = seeded();
    g.s.time = WEEK - 3600;
    tickContracts(g.s);
    const old = g.s.contracts.grand!;
    old.lines[0].got = 1;
    g.sim.catchUp(2 * 86400, { maxSeconds: 2 * 86400, step: 900 });
    const gc = g.s.contracts.grand!;
    expect(gc.week).toBe(Math.floor(g.s.time / WEEK));
    expect(gc).not.toBe(old);
    expect(gc.lines.every((l) => l.got === 0)).toBe(true);
    expect(gc.done).toBe(false);
    // delivering into the stale order is impossible
    addMat(g.p.inv, old.lines[0].mat, 50);
    g.s.contracts.grand = old;
    expect(grandDeliver(g, old.lines[0].mat)).toBe('none');
  });

  it('commissions expire, agents never take them, and the player gets a clean "gone"', () => {
    const g = seeded();
    for (const p of PATRONS) g.s.contracts.rep![p.id] = REP_TIERS[3].at;
    let c = null;
    for (let id = 1; id < 400 && !c; id++) {
      const x = makeContract(g.s, id, g.s.time);
      if (x.forYou) c = x;
    }
    expect(c).toBeTruthy();
    g.s.contracts.open = [c!];
    for (const a of g.s.agents) a.bag[c!.mat] = 999;
    for (let i = 0; i < 40; i++) g.update(0.5);
    expect(g.s.contracts.open.some((x) => x.id === c!.id)).toBe(c!.expiresAt > g.s.time);
    addMat(g.p.inv, c!.mat, c!.qty);
    g.s.time = c!.expiresAt + 1;
    g.s.contracts.open.push(c!); // even if still pinned on the board
    expect(playerHandIn(g, c!.id)).toBe('gone');
    expect(countMat(g.p.inv, c!.mat)).toBeGreaterThanOrEqual(c!.qty);
    const expired = tickContracts(g.s);
    expect(expired.some((x) => x.id === c!.id)).toBe(true);
  });
});

describe('QA5: save round trip + long run', () => {
  it('keeps checkpoint, stash names, reputation and the grand contract through JSON', () => {
    const g = seeded();
    g.p.checkpoint = 15;
    g.p.deepest = 17;
    g.p.stashNames = ['Ores', 'Gems'];
    tickContracts(g.s);
    g.s.contracts.rep!.wynna = 77;
    g.s.contracts.grand!.lines[1].got = 2;
    g.s.contracts.grandsDone = 3;
    const s2 = migrate(JSON.parse(JSON.stringify(g.s)));
    expect(s2.player.checkpoint).toBe(15);
    expect(s2.player.stashNames![0]).toBe('Ores');
    expect(s2.contracts.rep!.wynna).toBe(77);
    expect(s2.contracts.grand!.lines[1].got).toBe(2);
    expect(s2.contracts.grandsDone).toBe(3);
    // older save without the contracts 2.0 fields still runs
    const raw = JSON.parse(JSON.stringify(g.s));
    delete raw.contracts.rep;
    delete raw.contracts.grand;
    delete raw.contracts.grandsDone;
    const g3 = new Game(migrate(raw), SEED);
    for (let i = 0; i < 200; i++) g3.update(0.25);
    expect(g3.s.contracts.grand).toBeTruthy();
    const c = g3.s.contracts.open[0];
    addMat(g3.p.inv, c.mat, c.qty);
    expect(playerHandIn(g3, c.id)).toBe('ok');
  });

  it('agents never buy a broken listing, even with deep pockets', () => {
    const g = seeded();
    g.sim.catchUp(86400, { maxSeconds: 86400, step: 600 });
    const m = g.s.market;
    m.listings = [];
    const it = makeItem(new RNG(11), 'sword', 1, 5, 3, 'QA');
    it.dur = 0;
    const l = listItem(m, g.now, 'player', 'QA5', it, 1);
    for (const a of g.s.agents) a.gold = Math.max(a.gold, 5000);
    for (let i = 0; i < 2400; i++) g.update(0.5);
    expect(m.listings.some((x) => x.id === l.id)).toBe(true);
    expect(durability(it)).toBe(0);
    expect(maxDurability(it)).toBeGreaterThan(0);
    expect(BASE[it.base]).toBeTruthy();
    // an adventurer throwing out a broken piece never lists it
    const a = g.s.agents[0];
    const junk = makeItem(new RNG(12), 'sword', 1, 5, 2, 'QA');
    junk.dur = 0;
    const n = m.listings.length;
    const u0 = unaccounted(g);
    for (let k = 0; k < 20; k++) (g.sim as any).disposeItem(a, { ...junk });
    expect(m.listings.filter((x) => x.seller === a.id && x.item.dur === 0).length).toBe(0);
    expect(m.listings.length).toBe(n);
    expect(Math.abs(unaccounted(g) - u0)).toBeLessThan(1e-6);
  });

  it('a long seeded run with a delve, crafting from the vault and contracts keeps the ledger balanced', () => {
    const g = seeded(SEED + 1);
    g.sim.catchUp(86400, { maxSeconds: 86400, step: 600 });
    const u0 = unaccounted(g);
    for (let i = 0; i < 3600; i++) {
      g.update(0.5);
      if (i === 600) enterDelve(g, 1);
      if (i === 1200 && g.delve) leaveDelve(g);
      if (i === 1800) {
        tickContracts(g.s);
        const c = g.s.contracts.open[0];
        if (c) {
          addMat(g.p.inv, c.mat, c.qty);
          playerHandIn(g, c.id);
        }
      }
    }
    expect(Number.isFinite(g.p.gold)).toBe(true);
    for (const a of g.s.agents) expect(Number.isFinite(a.gold) && a.gold >= -1e-6).toBe(true);
    for (const id of Object.keys(MAT)) for (const a of g.s.agents) if (a.beliefs[id] !== undefined) expect(Number.isFinite(a.beliefs[id])).toBe(true);
    expect(Math.abs(unaccounted(g) - u0)).toBeLessThan(1);
  });
});
