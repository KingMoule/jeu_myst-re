// QA11: hunt on v0.199.2-v0.200.0 (the notice held after a return, shared bounty pay, `questRealm` repaired in
// migrate) and the Q10 follow-up `sanitizeBounties`. Headless scenarios; no wall-clock or timing asserts.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { exportSave, importSave, migrate, newGame, saveJson } from '../src/game/save';
import { charOf } from '../src/game/actor';
import { BOUNTY_BANDS, BOUNTY_LOG, BOUNTY_SLOT } from '../src/data/questboard';
import { BOUNTY_HOLD, bountyCall, bountyGold, bountyHeld, bountySlot, bountyTarget, claimOf, ensureBounties, liveNotices, sanitizeBounties } from '../src/game/questboard';
import { questRealm } from '../src/game/notices';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { questbookModel, noticeCards, noticeHtml } from '../src/ui/questbook';
import { hudSkill, togglePin } from '../src/ui/skillrow';
import type { GameState } from '../src/game/state';

const SEED = 1111;
const reload = (s: GameState, seed = SEED) => new Game(migrate(JSON.parse(saveJson(s))), seed);
const unaccounted = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};
/** Every claim well formed, one per band and slot, the log capped, the cursor not ahead of the clock. */
function boardOk(s: GameState) {
  const b = s.bounties!;
  expect(Number.isFinite(b.done)).toBe(true);
  expect(b.done).toBeLessThanOrEqual(bountySlot(s.time));
  expect(b.claims.length).toBeLessThanOrEqual(BOUNTY_LOG);
  const keys = b.claims.map((c) => `${c.band}|${c.slot}`);
  expect(new Set(keys).size).toBe(keys.length);
  for (const c of b.claims) {
    expect(typeof c.by).toBe('string');
    expect(c.by.length).toBeGreaterThan(0);
    expect(Number.isFinite(c.at) && Number.isFinite(c.slot)).toBe(true);
    expect(Array.isArray(c.shared) && c.shared.every((x) => typeof x === 'string' && x)).toBe(true);
    expect(BOUNTY_BANDS.some((x) => x.id === c.band)).toBe(true);
  }
}
/** A realm back from a long absence: the slot it lands in is held. */
function returned(seed = SEED) {
  const g = new Game(newGame('Tester', seed), seed);
  g.sim.catchUp(4.7 * BOUNTY_SLOT - g.now, { step: 600 });
  return g;
}

describe('QA11: `bounties` repaired in migrate (Q10 follow-up)', () => {
  it('a healthy board comes through migrate byte for byte; a missing one stays missing', { timeout: 120_000 }, () => {
    const g = returned();
    expect(ensureBounties(g.s).claims.length).toBeGreaterThan(0);
    const before = JSON.stringify(g.s.bounties);
    const s = migrate(JSON.parse(saveJson(g.s)));
    expect(JSON.stringify(s.bounties)).toBe(before);
    // and through the export string
    expect(JSON.stringify(importSave(exportSave(g.s)).bounties)).toBe(before);
    const fresh = migrate(JSON.parse(saveJson(newGame('N', SEED))));
    expect(fresh.bounties).toBeUndefined();
  });

  it('hostile shapes are repaired on load, and repairing twice changes nothing', () => {
    const base = newGame('H', SEED);
    base.time = 5 * BOUNTY_SLOT + 100;
    const cur = bountySlot(base.time);
    const good = { band: 't1', slot: cur - 1, by: 'Ama', at: 5, shared: ['Bo'] };
    const cases: unknown[] = [
      null,
      7,
      'x',
      [],
      { done: 'x', claims: 'no' },
      { done: 1e12, claims: [] },
      { done: cur - 1, claims: [null, 3, [], { band: 2 }, { band: 't1', slot: cur, by: 5, at: 1 }, good] },
      { done: cur - 1, claims: [good, { ...good, by: 'Dup' }] },
      { done: cur - 1, claims: [{ ...good, shared: 'Bo', line: 9, paid: 'x', offline: 'yes' }] },
      { done: cur - 1, claims: Array.from({ length: 30 }, (_, i) => ({ ...good, slot: cur - 1 - i })) },
    ];
    for (const c of cases) {
      const raw = JSON.parse(saveJson(base));
      raw.bounties = c;
      const s = migrate(raw);
      boardOk(s);
      const once = JSON.stringify(s.bounties);
      sanitizeBounties(s);
      expect(JSON.stringify(s.bounties), JSON.stringify(c)).toBe(once);
    }
    const raw = JSON.parse(saveJson(base));
    raw.bounties = { done: cur - 1, claims: [good, { ...good, by: 'Dup' }, { ...good, shared: [1, 'Cy'], line: 9, slot: cur - 2 }] };
    const s = migrate(raw);
    expect(s.bounties!.claims).toEqual([good, { ...good, slot: cur - 2, shared: ['Cy'] }]);
    expect(s.bounties!.done).toBe(cur - 1);
  });

  it('a junk claim on the live slot (a number for a name) no longer reaches the board book', () => {
    const g = new Game(newGame('H', SEED), SEED);
    g.s.time = 3 * BOUNTY_SLOT + 50;
    (g.s as any).bounties = { done: 2, claims: [{ band: 't1', slot: 3, by: 5, at: 'x', line: 4 }] };
    const back = reload(g.s);
    expect(back.s.bounties!.claims).toEqual([]);
    back.update(0.05);
    expect(() => noticeCards(back).map(noticeHtml)).not.toThrow();
    expect(() => questbookModel(back)).not.toThrow();
    expect(liveNotices(back).every((n) => !n.claim)).toBe(true);
  });
});

describe('QA11: the notice held after a return', () => {
  it('a save and reload inside the hold keeps the board as it was: the held slot unclaimed, nothing paid twice', { timeout: 120_000 }, () => {
    const g = returned();
    const held = bountySlot(g.now);
    expect(bountyHeld(g, held)).toBe(true);
    for (let i = 0; i < 20; i++) g.update(0.05);
    const board = JSON.stringify(g.s.bounties);
    const back = reload(g.s);
    // a reload with no absence: the hold is runtime only, the saved board is the same
    expect(JSON.stringify(back.s.bounties)).toBe(board);
    // the reload's own short catch-up (a quick reload) claims nothing of the held slot
    back.sim.catchUp(30);
    for (const b of BOUNTY_BANDS) expect(claimOf(back.s, b.id, held)).toBeUndefined();
    for (let i = 0; i < 30; i++) back.update(0.05);
    expect(BOUNTY_BANDS.some((b) => bountyTarget(back, b.id))).toBe(true);
    boardOk(back.s);
  });

  it('a return shorter than the hold holds nothing; a longer one holds the slot it lands in', { timeout: 120_000 }, () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    g.s.time = 3 * BOUNTY_SLOT + 0.5 * BOUNTY_SLOT;
    g.sim.catchUp(BOUNTY_HOLD - 1, { step: 120 });
    expect(bountyHeld(g, bountySlot(g.now))).toBe(false);
    const g2 = new Game(newGame('Tester', SEED), SEED);
    g2.s.time = 3 * BOUNTY_SLOT + 0.5 * BOUNTY_SLOT;
    g2.sim.catchUp(BOUNTY_HOLD, { step: 120 });
    const held = bountySlot(g2.now);
    expect(bountyHeld(g2, held)).toBe(true);
    // the hold ends BOUNTY_HOLD seconds of play after the return
    g2.update(0.05);
    for (const a of g2.sim.agents) if (a.online) expect(bountyCall(g2, a)).toBe(false);
    g2.s.time += BOUNTY_HOLD;
    expect(bountyHeld(g2, held)).toBe(false);
  });

  it('two long absences in a row: the first slot is claimed by the second, the second slot is held', { timeout: 120_000 }, () => {
    const g = returned();
    const first = bountySlot(g.now);
    for (let i = 0; i < 20; i++) g.update(0.05);
    g.sim.catchUp(BOUNTY_SLOT, { step: 600 });
    const second = bountySlot(g.now);
    expect(second).toBe(first + 1);
    expect(bountyHeld(g, second)).toBe(true);
    expect(bountyHeld(g, first)).toBe(false);
    expect(ensureBounties(g.s).done).toBe(second - 1);
    for (const b of BOUNTY_BANDS) expect(claimOf(g.s, b.id, second)).toBeUndefined();
    boardOk(g.s);
  });
});

describe('QA11: shared bounty pay', () => {
  function sharedRealm() {
    const g = new Game(newGame('Wick', SEED), SEED);
    g.sim.catchUp(6 * 3600, { step: 600 });
    g.s.time = (bountySlot(g.now) + 1) * BOUNTY_SLOT + 5;
    const ch = newGame('Bryn', SEED).player;
    ch.x = g.p.x;
    ch.y = g.p.y;
    const b = g.addActor('bryn', 'p:Bryn', ch);
    g.update(0.05);
    return { g, b };
  }

  it('a player who left mid-kill is not paid, not named, and the killer is paid as a solo kill', { timeout: 120_000 }, () => {
    const { g, b } = sharedRealm();
    const m = bountyTarget(g, 't1')!;
    expect(m).toBeTruthy();
    while ((m.contrib.get('p:Bryn') ?? 0) < m.maxHp * 0.35) g.hitMonster(m, m.maxHp * 0.1, 'p:Bryn');
    const gB = charOf(g, b).gold;
    g.removeActor('bryn');
    const gA = g.p.gold;
    const u0 = unaccounted(g);
    expect(() => g.hitMonster(m, m.hp + 1e6, 'player')).not.toThrow();
    const gold = bountyGold(BOUNTY_BANDS[0], m.elite!.mods[0]);
    expect(g.p.gold - gA).toBe(gold);
    expect(charOf(g, b).gold).toBe(gB);
    const c = ensureBounties(g.s).claims[0];
    expect(c).toMatchObject({ band: 't1', by: 'Wick', paid: gold });
    expect(c.shared).not.toContain('Bryn');
    expect(c.shared).not.toContain('');
    // the bounty's gold is all ledgered (the elite's own drops are loot on the ground, not gold)
    expect(unaccounted(g)).toBeCloseTo(u0, 6);
  });

  it('an adventurer kills after the only player who struck it left: nobody is paid by the board', { timeout: 120_000 }, () => {
    const { g, b } = sharedRealm();
    const m = bountyTarget(g, 't2')!;
    expect(m).toBeTruthy();
    while ((m.contrib.get('p:Bryn') ?? 0) < m.maxHp * 0.4) g.hitMonster(m, m.maxHp * 0.1, 'p:Bryn');
    g.removeActor('bryn');
    const gB = charOf(g, b).gold;
    const gA = g.p.gold;
    const a = g.sim.agents.find((x) => x.online) ?? g.sim.agents[0];
    expect(() => g.hitMonster(m, m.hp + 1e6, a.id)).not.toThrow();
    expect(g.p.gold).toBe(gA);
    expect(charOf(g, b).gold).toBe(gB);
    const c = claimOf(g.s, 't2', bountySlot(g.now))!;
    expect(c).toMatchObject({ by: a.name });
    expect(c.paid).toBeUndefined();
    boardOk(g.s);
  });
});

describe('QA11: long catch-up invariants and the rest of the release', () => {
  it('two days away then a day: the board stays well formed, its gold all ledgered, and repair is a no-op', { timeout: 180_000 }, () => {
    const g = new Game(newGame('Long', SEED), SEED);
    const u0 = unaccounted(g);
    g.sim.catchUp(2 * 86400, { step: 600 });
    for (let i = 0; i < 40; i++) g.update(0.1);
    g.sim.catchUp(86400, { step: 900 });
    boardOk(g.s);
    expect(ensureBounties(g.s).claims.length).toBeGreaterThan(0);
    const json = JSON.stringify(g.s.bounties);
    sanitizeBounties(g.s);
    expect(JSON.stringify(g.s.bounties)).toBe(json);
    expect(unaccounted(g)).toBeCloseTo(u0, 3);
    // questRealm repaired in migrate leaves a used book alone
    questRealm(g.s).first.w3 = { by: 'Ama', t: 5 };
    expect(reload(g.s).s.questRealm).toEqual(g.s.questRealm);
  });

  it('the health frame follows a pinned skill, else the last trained; a second tap unpins', () => {
    expect(hudSkill(null, 'mining')).toBe('mining');
    let pin = togglePin(null, 'fishing');
    expect(hudSkill(pin, 'mining')).toBe('fishing');
    pin = togglePin(pin, 'combat');
    expect(hudSkill(pin, 'mining')).toBe('combat');
    pin = togglePin(pin, 'combat');
    expect(pin).toBeNull();
    expect(hudSkill(pin, 'woodcutting')).toBe('woodcutting');
  });
});
