// Q7 / S3 / Q8 follow-ups: the newest notice held for a returning player, every paid player paid on a shared
// bounty kill (and the mark kept off the wire), a damaged `questRealm` repaired by `migrate`.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { exportSave, importSave, migrate, newGame, saveJson } from '../src/game/save';
import { charOf } from '../src/game/actor';
import { BOUNTY_BANDS, BOUNTY_SHARER_CUT, BOUNTY_SLOT } from '../src/data/questboard';
import { BOUNTY_HOLD, bountyCall, bountyGold, bountyHeld, bountySlot, bountyTarget, claimOf, ensureBounties } from '../src/game/questboard';
import { monsterExtra } from '../src/game/realm/wire';
import { questRealm } from '../src/game/notices';

const SEED = 3102;

describe('Q7 follow-up: the newest notice waits for a returning player', () => {
  it('the catch-up claims older slots but never the one the return lands in; live hunters wait, then hunt', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    // away two days and a bit: the return lands well past a quarter of its slot
    const end = 4 * BOUNTY_SLOT + 0.7 * BOUNTY_SLOT;
    g.sim.catchUp(end - g.now, { step: 600 });
    const held = bountySlot(g.now);
    expect(bountyHeld(g, held)).toBe(true);
    const claims = ensureBounties(g.s).claims;
    expect(claims.some((c) => c.slot < held)).toBe(true);
    for (const b of BOUNTY_BANDS) expect(claimOf(g.s, b.id, held)).toBeUndefined();
    expect(ensureBounties(g.s).done).toBe(held - 1);
    // live: the targets walk, but no adventurer is pulled while the hold lasts
    g.update(0.05);
    expect(BOUNTY_BANDS.some((b) => bountyTarget(g, b.id))).toBe(true);
    for (let k = 0; k < 20; k++) for (const a of g.sim.agents) if (a.online) expect(bountyCall(g, a)).toBe(false);
    // once it is over, the realm hunts again
    g.s.time += BOUNTY_HOLD + 1;
    expect(bountyHeld(g, held)).toBe(false);
    let pulled = false;
    for (let k = 0; k < 40 && !pulled; k++) for (const a of g.sim.agents) if (a.online && bountyCall(g, a)) pulled = true;
    expect(pulled).toBe(true);
  });

  it('a later absence may still claim the held slot (the hold is only for the return)', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    g.sim.catchUp(4.7 * BOUNTY_SLOT - g.now, { step: 600 });
    const held = bountySlot(g.now);
    g.sim.catchUp(2 * BOUNTY_SLOT, { step: 600 });
    expect(ensureBounties(g.s).done).toBeGreaterThanOrEqual(held);
    expect(bountyHeld(g, held)).toBe(false);
  });

  it('a short absence (a hidden tab, a quick reload) holds nothing, and a hold is never extended', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    g.sim.catchUp(4.7 * BOUNTY_SLOT - g.now, { step: 600 });
    const g2 = new Game(newGame('Tester', SEED), SEED);
    g2.s.time = 4.7 * BOUNTY_SLOT;
    g2.sim.catchUp(30);
    expect(bountyHeld(g2, bountySlot(g2.now))).toBe(false);
    // on the long return's game: a 30 s gap does not renew, a later long-enough one in the same slot does not extend
    const held = bountySlot(g.now);
    g.s.time += BOUNTY_HOLD - 60;
    g.sim.catchUp(BOUNTY_HOLD, { step: 120 });
    expect(bountySlot(g.now)).toBe(held);
    expect(bountyHeld(g, held)).toBe(false);
  });

  it('deterministic: the same absence twice gives the same claims', () => {
    const run = () => {
      const g = new Game(newGame('Tester', SEED), SEED);
      g.sim.catchUp(4.7 * BOUNTY_SLOT, { step: 600 });
      return JSON.stringify(ensureBounties(g.s));
    };
    expect(run()).toBe(run());
  });
});

describe('S3 follow-up: a shared bounty pays every paid player', () => {
  /** A realm that lived a while, at the start of a fresh slot (past the hold), with a second player beside the first. */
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

  it('two players engaged: the killer gets the bounty, the other the sharer cut', () => {
    const { g, b } = sharedRealm();
    const m = bountyTarget(g, 't1')!;
    expect(m).toBeTruthy();
    const solo = g.players.get('player')!;
    const gA = charOf(g, solo).gold;
    const gB = charOf(g, b).gold;
    // Bryn deals a good third of its health (the second player grows the elite), Wick lands the killing blow
    while ((m.contrib.get('p:Bryn') ?? 0) < m.maxHp * 0.35) g.hitMonster(m, m.maxHp * 0.1, 'p:Bryn');
    g.hitMonster(m, m.hp + 1e6, 'player');
    const gold = bountyGold(BOUNTY_BANDS[0], m.elite!.mods[0]);
    expect(charOf(g, solo).gold - gA).toBe(gold);
    expect(charOf(g, b).gold - gB).toBe(Math.round(gold * BOUNTY_SHARER_CUT));
    const c = ensureBounties(g.s).claims[0];
    expect(c).toMatchObject({ band: 't1', by: 'Wick', paid: gold });
    expect(c.shared).toContain('Bryn');
  });

  it('a lone player who is not the acting one is still paid the sharer cut when an adventurer kills', () => {
    const { g, b } = sharedRealm();
    const m = bountyTarget(g, 't1')!;
    const gB = charOf(g, b).gold;
    while ((m.contrib.get('p:Bryn') ?? 0) < m.maxHp * 0.4) g.hitMonster(m, m.maxHp * 0.1, 'p:Bryn');
    const a = g.sim.agents.find((x) => x.online) ?? g.sim.agents[0];
    g.hitMonster(m, m.hp + 1e6, a.id);
    const gold = bountyGold(BOUNTY_BANDS[0], m.elite!.mods[0]);
    expect(charOf(g, b).gold - gB).toBe(Math.round(gold * BOUNTY_SHARER_CUT));
    const c = ensureBounties(g.s).claims[0];
    expect(c).toMatchObject({ band: 't1', by: a.name });
    expect(c.shared).toContain('Bryn');
  });

  it('the target mark never travels to clients', () => {
    const { g } = sharedRealm();
    const m = bountyTarget(g, 't1')!;
    expect(m.bounty).toBeTruthy();
    expect(monsterExtra(m)?.bounty).toBeUndefined();
  });
});

describe('Q8 open item: migrate repairs questRealm', () => {
  const load = (qr: unknown) => {
    const raw = JSON.parse(saveJson(new Game(newGame('Tester', SEED), SEED).s));
    raw.questRealm = qr;
    return migrate(raw);
  };

  it('a broken shape becomes the empty book, never throws', () => {
    for (const bad of [null, 7, 'x', [], { first: null }, { first: [1, 2] }, { first: 'w1' }, {}]) {
      const s = load(bad);
      expect(s.questRealm).toEqual({ first: {} });
      expect(questRealm(s)).toEqual({ first: {} });
    }
  });

  it('keeps well-formed solvers, drops malformed ones; a missing book stays missing', () => {
    const s = load({ first: { w3: { by: 'Ama', t: 120, agent: 1 }, w4: { by: 'Wick', t: 9 }, w5: { by: '', t: 1 }, w6: { by: 'X' }, w7: null, zz: { by: 'Y', t: 2 } } });
    expect(s.questRealm).toEqual({ first: { w3: { by: 'Ama', t: 120, agent: 1 }, w4: { by: 'Wick', t: 9 } } });
    expect(load(undefined).questRealm).toBeUndefined();
    // and it round-trips
    const back = importSave(exportSave(s));
    expect(back.questRealm).toEqual(s.questRealm);
  });
});
