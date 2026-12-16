import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { MATERIALS, RARITY_AFFIXES, type Item, type Rarity } from '../src/data/items';
import { addItem, addMat, countMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { MOTES, affixPool, opBlocked, playerDisenchant, playerEnchant } from '../src/game/enchanting';
import { delveEntrance, descend, enterDelve, leaveDelve } from '../src/game/dungeon';
import { SNAP_CAP, ledgerTotals, moneySupply } from '../src/game/history';
import { ISSUE_CAP } from '../src/game/chronicle';
import { TOWN_X, TOWN_Y } from '../src/game/world';
import { xpForLevel } from '../src/data/skills';

const SEED = 424242;
const seeded = (name = 'QA', seed = SEED) => new Game(newGame(name, seed), seed);

/** money supply minus net ledger flow: must stay constant when every gold change is accounted for. */
const unaccounted = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};

function atCircle(g: Game) {
  const st = g.world.station('runestone');
  g.p.x = st.x + 0.5;
  g.p.y = st.y + 0.5;
  g.path = [];
}

function give(g: Game, rarity: Rarity, base = 'ring', ilvl = 30): number {
  const it = makeItem(g.r, base, base === 'ring' ? 0 : 2, ilvl, rarity);
  addItem(g.p.inv, it);
  return g.p.inv.findIndex((e) => e?.kind === 'item' && e.item.uid === it.uid);
}
const itemAt = (g: Game, slot: number) => (g.p.inv[slot] as { kind: 'item'; item: Item }).item;

function finiteDeep(v: unknown, path = '$', out: string[] = []): string[] {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) out.push(path);
  } else if (Array.isArray(v)) v.forEach((x, i) => finiteDeep(x, `${path}[${i}]`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) finiteDeep(x, `${path}.${k}`, out);
  return out;
}

/** Stable view of a state for equality checks (uids come from Math.random and timestamps from the clock). */
function fingerprint(g: Game) {
  return JSON.stringify(g.s, (k, v) => (k === 'uid' || k === 'savedAt' || k === 'created' ? undefined : v));
}

describe('QA2: seedable RNG', () => {
  it('two games with the same seed evolve identically (live + offline)', () => {
    const a = seeded();
    const b = seeded();
    expect(fingerprint(a)).toBe(fingerprint(b));
    for (let i = 0; i < 600; i++) (a.update(0.1), b.update(0.1));
    a.sim.catchUp(6 * 3600);
    b.sim.catchUp(6 * 3600);
    expect(fingerprint(a)).toBe(fingerprint(b));
  });

  it('a different seed gives a different realm', () => {
    const a = seeded('QA', 1);
    const b = seeded('QA', 2);
    expect(a.s.agents.map((x) => x.name)).not.toEqual(b.s.agents.map((x) => x.name));
  });
});

describe('QA2: enchanting edge cases', () => {
  it('refuses without motes and consumes nothing', () => {
    const g = seeded();
    atCircle(g);
    const slot = give(g, 2);
    const before = JSON.stringify(itemAt(g, slot));
    expect(playerEnchant(g, slot, 'temper')).toBeNull();
    expect(JSON.stringify(itemAt(g, slot))).toBe(before);
    expect(g.p.xp.enchanting).toBe(0);
  });

  it('handles empty, out-of-range and junk slots / affix indices', () => {
    const g = seeded();
    atCircle(g);
    for (const id of MOTES) addMat(g.p.inv, id, 200);
    expect(playerEnchant(g, 999, 'temper')).toBeNull();
    expect(playerEnchant(g, -1, 'temper')).toBeNull();
    expect(playerDisenchant(g, 999)).toBe(false);
    // a material stack is not an item
    const matSlot = g.p.inv.findIndex((e) => e?.kind === 'mat');
    expect(playerDisenchant(g, matSlot)).toBe(false);
    expect(playerEnchant(g, matSlot, 'temper')).toBeNull();
    const slot = give(g, 3);
    for (const idx of [-5, 99, NaN, 1.7]) {
      const res = playerEnchant(g, slot, 'temper', idx);
      expect(res?.ok).toBe(true);
      expect(finiteDeep(itemAt(g, slot))).toEqual([]);
    }
  });

  it('inscribe stops at the rarity cap; ascend stops at legendary; item stays valid', () => {
    const g = seeded();
    atCircle(g);
    g.p.xp.enchanting = xpForLevel(99);
    for (const id of MOTES) addMat(g.p.inv, id, 5000);
    addMat(g.p.inv, 'rift_ember', 500);
    const slot = give(g, 0, 'sword', 40);
    for (let i = 0; i < 400 && itemAt(g, slot).rarity < 4; i++) playerEnchant(g, slot, 'ascend');
    const it = itemAt(g, slot);
    expect(it.rarity).toBe(4);
    expect(opBlocked('ascend', it, 99)).not.toBeNull();
    expect(playerEnchant(g, slot, 'ascend')).toBeNull();
    for (let i = 0; i < 20; i++) playerEnchant(g, slot, 'inscribe');
    expect(it.affixes.length).toBe(Math.min(RARITY_AFFIXES[4][1], affixPool(it).length));
    expect(playerEnchant(g, slot, 'inscribe')).toBeNull();
    for (let i = 0; i < 30; i++) playerEnchant(g, slot, 'reforge');
    const stats = it.affixes.map((a) => a.stat);
    expect(new Set(stats).size).toBe(stats.length);
    expect(it.affixes.length).toBeLessThanOrEqual(RARITY_AFFIXES[4][1]);
    expect(finiteDeep(it)).toEqual([]);
    // a mythic can't be ascended further either
    const m = give(g, 5, 'sword', 60);
    expect(playerEnchant(g, m, 'ascend')).toBeNull();
    for (const id of MOTES) expect(countMat(g.p.inv, id)).toBeGreaterThanOrEqual(0);
  });

  it('nothing happens away from the Runestone Circle', () => {
    const g = seeded();
    for (const id of MOTES) addMat(g.p.inv, id, 50);
    const slot = give(g, 2);
    g.p.x = TOWN_X + 40;
    expect(playerDisenchant(g, slot)).toBe(false);
    expect(playerEnchant(g, slot, 'temper')).toBeNull();
    expect(countMat(g.p.inv, 'mote_faint')).toBe(50);
  });
});

describe('QA2: the Hollow Stair', () => {
  it('enter / descend / leave restores the overworld exactly', () => {
    const g = seeded();
    const over = { world: g.world, monsters: g.monsters, n: g.monsters.length };
    enterDelve(g, 1, 77);
    expect(g.world).not.toBe(over.world);
    for (let i = 0; i < 200; i++) g.update(0.1);
    leaveDelve(g);
    expect(g.world).toBe(over.world);
    expect(g.monsters.every((m) => !m.dead)).toBe(true);
    expect(g.world.walkable(Math.floor(g.p.x), Math.floor(g.p.y))).toBe(true);
    // leaving twice is a no-op
    leaveDelve(g);
    expect(g.world).toBe(over.world);
    expect(descend(g)).toBe(false);
  });

  it('the overworld and economy keep living below, with consistent gold', () => {
    const g = seeded();
    g.sim.catchUp(3600);
    const u0 = unaccounted(g);
    const t0 = g.now;
    enterDelve(g, 2, 99);
    for (let i = 0; i < 3000; i++) g.update(0.1);
    expect(g.now - t0).toBeGreaterThan(299);
    expect(g.delve).not.toBeNull();
    expect(unaccounted(g)).toBeCloseTo(u0, 0);
  });

  it('an offline catch-up while below keeps agents on overworld tiles and the player below', () => {
    const g = seeded();
    const over = g.world;
    enterDelve(g, 1, 5);
    const below = g.world;
    const px = g.p.x;
    g.sim.catchUp(4 * 3600);
    // the player is still in the dungeon
    expect(g.delve).not.toBeNull();
    expect(g.world).toBe(below);
    expect(g.p.x).toBe(px);
    // agents were placed using the overworld map, not the dungeon floor
    for (const a of g.s.agents) expect(over.walkable(Math.floor(a.x), Math.floor(a.y)), `${a.name} ${a.x},${a.y}`).toBe(true);
    const spots = new Set(g.s.agents.map((a) => `${a.x.toFixed(2)},${a.y.toFixed(2)}`));
    expect(spots.size).toBeGreaterThan(g.s.agents.length / 2);
    leaveDelve(g);
    expect(g.world).toBe(over);
    for (let i = 0; i < 100; i++) g.update(0.1);
  });

  it('dying below costs 10% gold once and lands in town; save→load below resumes at the entrance', () => {
    const g = seeded();
    g.p.gold = 1000;
    enterDelve(g, 3, 1);
    g.invuln = 0;
    g.hurtPlayer(1e9, 999, 'QA');
    expect(g.delve).toBeNull();
    expect(g.p.gold).toBe(900);
    expect(Math.floor(g.p.x)).toBe(TOWN_X);
    enterDelve(g, 1, 2);
    const g2 = new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED);
    const [ex, ey] = delveEntrance(g2.world);
    expect(Math.floor(g2.p.x)).toBe(ex);
    expect(Math.floor(g2.p.y)).toBe(ey + 1);
    expect(g2.world.walkable(Math.floor(g2.p.x), Math.floor(g2.p.y))).toBe(true);
  });
});

describe('QA2: history & chronicle over long absences', () => {
  it('multi-day catch-ups keep buffers bounded, finite and ordered', () => {
    const g = seeded();
    for (let d = 0; d < 2; d++) g.sim.catchUp(2 * 86400, { step: 600 });
    const h = g.s.history!;
    expect(h.snaps.length).toBeLessThanOrEqual(SNAP_CAP);
    // (the save's diet: older snapshots thin out to hourly, then 6-hourly, so 4 days fit with room to spare)
    expect(h.snaps.length).toBeGreaterThan(60);
    expect(h.snaps[h.snaps.length - 1].t - h.snaps[0].t).toBeGreaterThan(3 * 86400);
    for (let i = 1; i < h.snaps.length; i++) expect(h.snaps[i].t).toBeGreaterThan(h.snaps[i - 1].t);
    expect(h.snaps[h.snaps.length - 1].t).toBeGreaterThan(g.now - 3600);
    const c = g.s.chronicle!;
    expect(c.issues.length).toBeLessThanOrEqual(ISSUE_CAP);
    expect(c.issues.length).toBeGreaterThan(0);
    const nos = c.issues.map((i) => i.no);
    expect(new Set(nos).size).toBe(nos.length);
    expect(c.pending ?? 0).toBe(0);
    expect(c.nextAt).toBeGreaterThan(g.now);
    for (const iss of c.issues) for (const s of [iss.headline, ...iss.stories]) expect(s).not.toMatch(/\{|\}|NaN|undefined|Infinity/);
    expect(finiteDeep(h)).toEqual([]);
    // the chat log stays bounded too
    expect(g.chat.length).toBeLessThan(1000);
  });

  it('a catch-up longer than the cap is truncated, not looped', () => {
    const g = seeded();
    const t0 = g.now;
    g.sim.catchUp(30 * 86400, { step: 1800 });
    expect(g.now - t0).toBeLessThanOrEqual(2 * 86400 + 1200);
  });
});

describe('QA2: parties', () => {
  function party(g: Game) {
    const fighters = g.s.agents.filter((a) => ['grinder', 'hunter', 'casual'].includes(a.personality));
    for (const a of fighters.slice(0, 3)) {
      a.online = true;
      a.toggleAt = g.now + 9999;
      a.task = { kind: 'fight', until: g.now + 9999 };
      a.x = TOWN_X + 20;
      a.y = TOWN_Y;
    }
    return g.sim.parties.form(fighters.slice(0, 3))!;
  }

  it('members that log off leave; the party disbands when one remains', () => {
    const g = seeded();
    const p = party(g);
    expect(p.members.length).toBe(3);
    const [, b, c] = p.members.map((id) => g.sim.byId(id)!);
    b.online = false;
    g.sim.parties.update(0.1);
    expect(p.members).not.toContain(b.id);
    expect(g.sim.parties.partyOf(b.id)).toBeNull();
    c.online = false;
    g.sim.parties.update(0.1);
    expect(g.sim.parties.list).not.toContain(p);
  });

  it('the player can join and leave; a catch-up disbands all parties', () => {
    const g = seeded();
    const p = party(g);
    g.sim.parties.sendInvite(p);
    expect(g.sim.parties.acceptInvite()).toBe(true);
    expect(g.sim.parties.playerParty).toBe(p);
    g.sim.catchUp(3600);
    expect(g.sim.parties.playerParty).toBeNull();
    expect(g.sim.parties.list.length).toBe(0);
    const q = party(g);
    g.sim.parties.sendInvite(q);
    g.sim.parties.acceptInvite();
    g.sim.parties.leave();
    expect(g.sim.parties.playerParty).toBeNull();
  });

  it('a member removed from the realm leaves the party cleanly', () => {
    const g = seeded();
    const p = party(g);
    const gone = p.members[2];
    g.s.agents = g.s.agents.filter((a) => a.id !== gone);
    // the sim index is rebuilt from a fresh Game in real loads; here we just tick parties
    (g.sim as any).index.delete(gone);
    g.sim.parties.update(0.1);
    expect(p.members).not.toContain(gone);
  });
});

describe('QA2: long-run integrity', () => {
  it('live play + offline days: no NaN, no negative gold, ledger balanced, save round-trips', () => {
    const g = seeded();
    g.p.xp.combat = xpForLevel(20);
    g.recalc();
    const u0 = unaccounted(g);
    for (let i = 0; i < 4000; i++) g.update(0.1);
    expect(unaccounted(g)).toBeCloseTo(u0, 0);
    g.sim.catchUp(2 * 86400, { step: 600 });
    expect(unaccounted(g)).toBeCloseTo(u0, -1);
    for (let i = 0; i < 2000; i++) g.update(0.1);
    expect(unaccounted(g)).toBeCloseTo(u0, -1);

    for (const a of g.s.agents) {
      expect(Number.isFinite(a.gold) && a.gold >= -1e-6, `${a.name} gold ${a.gold}`).toBe(true);
      for (const [k, q] of Object.entries(a.bag)) expect(Number.isFinite(q) && q >= 0, `${a.name} ${k}=${q}`).toBe(true);
    }
    expect(g.p.gold).toBeGreaterThanOrEqual(0);
    for (const o of g.s.market.orders) expect(o.price > 0 && o.qty > 0 && Number.isFinite(o.price)).toBe(true);
    expect(finiteDeep(g.s)).toEqual([]);

    // save → load → save is stable (after enchanting / delve / history / chronicle state exists)
    const json = JSON.stringify(g.s);
    const g2 = new Game(migrate(JSON.parse(json)), SEED);
    expect(JSON.stringify(g2.s)).toBe(JSON.stringify(migrate(JSON.parse(json))));
    const back = JSON.parse(JSON.stringify(g2.s));
    expect(back.history.snaps.length).toBe(g.s.history!.snaps.length);
    expect(back.chronicle.issues.length).toBe(g.s.chronicle!.issues.length);
    expect(back.agents.length).toBe(g.s.agents.length);
    expect(Math.round(moneySupply(back))).toBe(Math.round(moneySupply(g.s)));
    for (const m of MATERIALS) expect(back.agents.every((a: any) => a.beliefs[m.id] > 0)).toBe(true);
  });
});
