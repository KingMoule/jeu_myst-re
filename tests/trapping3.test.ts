import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { MAT } from '../src/data/items';
import { RECIPE } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { RAID_PACK, RAID_STAY, TRAP_TIERS } from '../src/data/trapping';
import { activeRaid, raidRuntime, raidedWarren, startRaid, warrenScarce, RAID_REF } from '../src/game/raids';
import { tendWarren } from '../src/game/trapping';
import type { Warren } from '../src/game/world';

const SEED = 3301;
const t1 = TRAP_TIERS[0];

function standAt(g: Game, w: Warren) {
  const ap = g.world.approachTile(w.x, w.y, w.x, w.y + 1)!;
  g.p.x = ap[0] + 0.5;
  g.p.y = ap[1] + 0.5;
  g.path = [];
}
function fresh() {
  const g = new Game(newGame('T', SEED), SEED);
  const w = g.world.warrens.filter((x) => x.tier === 1)[0];
  return { g, w };
}
const killAll = (g: Game, by: 'player' | string) => {
  for (const m of activeRaid(g)!.pack) g.hitMonster(m, m.maxHp * 50, by);
};

describe('trapping 3.0: warren raids', () => {
  it('a raid sends a pack from the zone to the warren, marks it and announces it', () => {
    const { g, w } = fresh();
    const r = startRaid(g, w.i)!;
    expect(r).toBeTruthy();
    expect(raidedWarren(g)).toBe(w.i);
    expect(r.pack.length).toBe(RAID_PACK);
    for (const m of r.pack) {
      expect(m.raid).toBe(w.i);
      expect(m.elite).toBeUndefined();
      expect(Math.hypot(m.x - w.x, m.y - w.y)).toBeLessThan(6);
      expect(g.monsters).toContain(m);
    }
    expect(g.chat.some((c) => c.kind === 'event' && c.text.includes(`raiding the ${t1.name}`))).toBe(true);
    // only one raid at a time
    expect(startRaid(g, w.i)).toBeNull();
  });

  it('driving the pack off drops the warren larder for the player, never costing their snare', () => {
    const { g, w } = fresh();
    g.p.xp.trapping = xpForLevel(5);
    standAt(g, w);
    const now = 1_800_000_000_000;
    expect(tendWarren(g, w.i, now)).toBe('set');
    startRaid(g, w.i);
    const before = g.loot.length;
    killAll(g, 'player');
    g.update(0.05);
    expect(activeRaid(g)).toBeNull();
    expect(raidRuntime(g).repelled).toBe(1);
    expect(g.p.stats.raids).toBe(1);
    const spoils = g.loot.slice(before).filter((l) => l.entry?.kind === 'mat' && (l.entry.id === t1.good || l.entry.id === t1.rareGood));
    expect(spoils.length).toBeGreaterThan(0);
    expect(g.chat.some((c) => c.kind === 'event' && c.text.includes('driven off'))).toBe(true);
    // the snare is untouched and still set
    expect(g.p.snares!.find((s) => s.w === w.i)!.at).toBe(now);
  });

  it('an unanswered pack slinks off after its stay with no spoils', () => {
    const { g, w } = fresh();
    const r = startRaid(g, w.i)!;
    const loot = g.loot.length;
    g.s.time += RAID_STAY + 1;
    g.update(0.05);
    expect(activeRaid(g)).toBeNull();
    expect(r.pack.every((m) => m.dead)).toBe(true);
    expect(raidRuntime(g).fled).toBe(1);
    expect(g.loot.length).toBe(loot);
    expect(g.chat.some((c) => c.text.includes('slinks away'))).toBe(true);
  });

  it('adventurers answer the call, and defenders bag the spoils and a deed', () => {
    const { g, w } = fresh();
    const a = g.s.agents[0];
    a.online = true;
    a.personality = 'hunter';
    a.xp.combat = xpForLevel(40);
    a.hp = 1e6;
    a.x = w.x + 2.5;
    a.y = w.y + 0.5;
    // working that very warren: a trapper always turns on the raiders (an idle hunter only answers 90% of calls, so
    // an idle one left the check to the RNG stream's luck)
    a.task = { kind: 'trap', tx: w.x, ty: w.y, until: g.now + 999 };
    startRaid(g, w.i);
    expect(a.task.ref).toBe(RAID_REF);
    expect(a.task.kind).toBe('fight');
    const before = a.bag[t1.good] ?? 0;
    killAll(g, a.id);
    g.update(0.05);
    expect(activeRaid(g)).toBeNull();
    expect((a.bag[t1.good] ?? 0) - before).toBeGreaterThanOrEqual(2);
    expect(a.deeds?.some((d) => d.text.includes(t1.name))).toBe(true);
    expect(a.task.ref).toBeUndefined();
  });

  it('raided warrens are scarce for trap lines and skipped when choosing one', () => {
    const { g, w } = fresh();
    startRaid(g, w.i);
    expect(warrenScarce(g, w.x, w.y)).toBe(true);
    const other = g.world.warrens.find((x) => x.i !== w.i)!;
    expect(warrenScarce(g, other.x, other.y)).toBe(false);
    // an adventurer trapping at the raided warren moves the line rather than bagging catches
    const a = g.s.agents.find((x) => x.personality === 'gatherer') ?? g.s.agents[1];
    a.online = true;
    a.xp.combat = 0;
    a.xp.trapping = xpForLevel(3);
    a.x = w.x + 0.5;
    a.y = w.y + 1.5;
    a.task = { kind: 'trap', until: g.now + 999, tx: w.x, ty: w.y };
    const rt = (g.sim as any).runtime(a);
    rt.path = [];
    rt.timer = 30;
    const bag = a.bag[t1.good] ?? 0;
    (g.sim as any).doTrap(a, rt, 0.05);
    expect(a.bag[t1.good] ?? 0).toBe(bag);
    expect(a.task.tx).toBeUndefined();
  });

  it('raids start on their own and the catch-up ends a live one quietly', () => {
    const { g } = fresh();
    raidRuntime(g).nextAt = g.now;
    g.update(0.05);
    expect(activeRaid(g)).toBeTruthy();
    const pack = activeRaid(g)!.pack;
    g.sim.catchUp(600);
    expect(activeRaid(g)).toBeNull();
    expect(pack.every((m) => m.dead)).toBe(true);
    expect(g.s.agents.some((a) => a.task.ref === RAID_REF)).toBe(false);
    expect(raidRuntime(g).nextAt).toBeGreaterThan(g.now);
  });
});

describe('trapping 3.0: bait glut and rare goods demand', () => {
  it('cooks stop mashing hearthroot bait while the post is flooded with it', () => {
    const { g } = fresh();
    const a = g.s.agents[0];
    a.xp.trapping = 0;
    const r = RECIPE['cook_rootmash'];
    const m = g.s.market;
    m.history['bait_rootmash'] = [{ t: g.now, p: 1, q: 10 }];
    expect((g.sim as any).baitGlut(a, r)).toBe(true);
    m.history['bait_rootmash'] = [{ t: g.now, p: MAT.bait_rootmash.baseValue * 1.2, q: 10 }];
    expect((g.sim as any).baitGlut(a, r)).toBe(false);
    // a non-bait recipe is never held back
    expect((g.sim as any).baitGlut(a, RECIPE['brew_tracker'])).toBe(false);
  });

  it('trappers want a rare critter good as a charm and spend it on their lines', () => {
    const { g, w } = fresh();
    const a = g.s.agents[0];
    a.online = true;
    a.personality = 'gatherer';
    a.xp.trapping = xpForLevel(12);
    a.gold = 5000;
    // charm pinned when a line starts (20% per line): over many lines some are spent
    a.bag[t1.rareGood] = 50;
    const rt = (g.sim as any).runtime(a);
    let spent = 0;
    for (let i = 0; i < 60; i++) {
      a.x = w.x + 0.5;
      a.y = w.y + 1.5;
      a.task = { kind: 'trap', until: g.now + 999 };
      rt.path = [];
      const b = a.bag[t1.rareGood] ?? 0;
      (g.sim as any).doTrap(a, rt, 0.05);
      spent += b - (a.bag[t1.rareGood] ?? 0);
    }
    expect(spent).toBeGreaterThan(3);
    // at the post with none left, the trapper bids for one
    delete a.bag[t1.rareGood];
    g.sim.tradeAtPost(a);
    expect(g.s.market.orders.some((o) => o.owner === a.id && o.side === 'buy' && o.mat === t1.rareGood)).toBe(true);
  });
});
