// QA gate for Quests Q7 (bounties, rework): the edge cases the review asked for, driven headlessly.
import { describe, expect, it } from 'vitest';
import { ruinWalkRuntime } from '../src/game/ruinwalks';
import { Game } from '../src/game/game';
import { exportSave, importSave, newGame } from '../src/game/save';
import { BOUNTY_BANDS, BOUNTY_LOG, BOUNTY_PULL_MAX, BOUNTY_SLOT } from '../src/data/questboard';
import { BOUNTY_REF, bountyCall, bountyFor, bountySlot, bountyTarget, ensureBounties } from '../src/game/questboard';
import { enterDelve, leaveDelve } from '../src/game/dungeon';
import { xpForLevel } from '../src/data/skills';

/** A realm that lived a while, set at the start of a fresh bounty slot, with the live targets posted. */
function liveRealm(seed?: number): Game {
  const g = new Game(newGame('Tester', seed));
  g.sim.catchUp(6 * 3600, { step: 600 });
  g.s.time = (bountySlot(g.now) + 1) * BOUNTY_SLOT + 5;
  g.update(0.05);
  return g;
}

const liveTargets = (g: Game) => g.monsters.filter((m) => m.bounty && !m.dead);

/** Force one free online adventurer of the band onto the hunt (keenness is a chance: retry). */
function forceHunter(g: Game, band: string) {
  const on = g.s.agents.filter((a) => a.online);
  for (const a of on) (a.xp.combat = xpForLevel(20)), (a.personality = 'hunter');
  g.update(1.1);
  const a = on.find((x) => !x.task.ref)!;
  for (let k = 0; k < 400 && a.task.ref !== BOUNTY_REF; k++) {
    a.task = { kind: 'idle', until: g.now - 1 };
    bountyCall(g, a);
  }
  expect(a.task.ref, band).toBe(BOUNTY_REF);
  return a;
}

function claimsSane(g: Game) {
  const s = ensureBounties(g.s);
  expect(s.claims.length).toBeLessThanOrEqual(BOUNTY_LOG);
  const keys = new Set<string>();
  const cur = bountySlot(g.now);
  for (const c of s.claims) {
    const k = `${c.band}:${c.slot}`;
    expect(keys.has(k), k).toBe(false);
    keys.add(k);
    expect(c.slot).toBeLessThanOrEqual(cur);
    // no time travel: the kill falls inside its slot and never after now
    expect(c.at).toBeGreaterThanOrEqual(c.slot * BOUNTY_SLOT);
    expect(c.at).toBeLessThanOrEqual(Math.min(g.now, (c.slot + 1) * BOUNTY_SLOT));
    expect(1 + c.shared.length).toBeLessThanOrEqual(BOUNTY_PULL_MAX);
  }
  expect(s.done).toBeLessThanOrEqual(cur);
}

describe('QA Q7: bounties at the edges', () => {
  it('a hunter who logs off mid-hunt: no crash, not counted, released at the next slot', () => {
    const g = liveRealm();
    const a = forceHunter(g, 't2');
    a.online = false;
    a.toggleAt = g.now + 1e9;
    for (let i = 0; i < 200; i++) g.update(0.05);
    expect(g.sim.agents.filter((x) => x.online && x.task.ref === BOUNTY_REF).length).toBeLessThanOrEqual(BOUNTY_PULL_MAX * BOUNTY_BANDS.length);
    g.s.time = (bountySlot(g.now) + 1) * BOUNTY_SLOT + 1;
    g.update(0.05);
    expect(a.task.ref).not.toBe(BOUNTY_REF);
  });

  it('a save taken mid-hunt reloads: hunters freed, the target walks again, no duplicate', () => {
    const g = liveRealm();
    forceHunter(g, 't2');
    const name = bountyTarget(g, 't2')!.name;
    const s2 = importSave(exportSave(g.s));
    const g2 = new Game(s2);
    g2.update(0.05);
    expect(liveTargets(g2).filter((m) => m.bounty!.band === 't2')).toHaveLength(1);
    expect(bountyTarget(g2, 't2')!.name).toBe(name);
    for (let i = 0; i < 400; i++) g2.update(0.05);
    expect(liveTargets(g2).length).toBeLessThanOrEqual(BOUNTY_BANDS.length);
  });

  it('the slot rolls over during a fight: the old target leaves unpaid, a new one is posted', () => {
    const g = liveRealm();
    const m = bountyTarget(g, 't1')!;
    const slot = m.bounty!.slot;
    const gold0 = g.p.gold;
    g.hitMonster(m, 5, 'player');
    g.s.time = (slot + 1) * BOUNTY_SLOT + 1;
    for (let i = 0; i < 40; i++) g.update(0.05);
    expect(m.dead).toBe(true);
    expect(g.monsters.includes(m)).toBe(false);
    expect(ensureBounties(g.s).claims.find((c) => c.slot === slot)).toBeUndefined();
    expect(g.p.gold).toBe(gold0);
    const n = bountyTarget(g, 't1')!;
    expect(n).toBeTruthy();
    expect(n.bounty!.slot).toBe(slot + 1);
    expect(n.name).toBe(bountyFor(g.s.seed, slot + 1, 0).name);
  });

  it('a claim while the player is below: the target stays on the surface, the claim lands, nothing leaks below', () => {
    const g = liveRealm();
    const m = bountyTarget(g, 't1')!;
    const over = g.monsters;
    enterDelve(g, 1, 5);
    for (let i = 0; i < 40; i++) g.update(0.05);
    expect(g.monsters.some((x) => x.bounty)).toBe(false);
    // an adventurer lands the blow on the surface while the player is below
    const a = g.s.agents.find((x) => x.online)!;
    g.hitMonster(m, m.hp + 1e6, a.id);
    expect(ensureBounties(g.s).claims[0]).toMatchObject({ band: 't1', by: a.name });
    // the slot rolls over below: the new targets go to the overworld
    g.s.time = (bountySlot(g.now) + 1) * BOUNTY_SLOT + 1;
    for (let i = 0; i < 40; i++) g.update(0.05);
    expect(g.monsters.some((x) => x.bounty)).toBe(false);
    leaveDelve(g);
    expect(g.monsters).not.toBe(undefined);
    for (let i = 0; i < 40; i++) g.update(0.05);
    expect(liveTargets(g).length).toBeGreaterThan(0);
    expect(liveTargets(g).every((x) => x.bounty!.slot === bountySlot(g.now))).toBe(true);
    void over;
  });

  it('an old save without `bounties` loads, plays and saves', () => {
    const g0 = new Game(newGame('Old', 99));
    g0.sim.catchUp(3 * 3600, { step: 600 });
    const raw = JSON.parse(decodeURIComponent(escape(atob(exportSave(g0.s)))));
    delete raw.bounties;
    const text = btoa(unescape(encodeURIComponent(JSON.stringify(raw))));
    const s = importSave(text);
    expect(s.bounties).toBeUndefined();
    const g = new Game(s);
    g.sim.catchUp(86400);
    for (let i = 0; i < 200; i++) g.update(0.05);
    const back = importSave(exportSave(g.s));
    expect(back.bounties).toBeDefined();
    expect(Array.isArray(back.bounties!.claims)).toBe(true);
    claimsSane(g);
  });

  it('a quiet realm where targets never fall: one target per band at most, no leak over many slots', () => {
    const g = liveRealm(4242);
    const base = g.monsters.length;
    for (let k = 0; k < 6; k++) {
      for (const m of liveTargets(g)) (m.maxHp *= 1e6), (m.hp = m.maxHp);
      for (let i = 0; i < 100; i++) g.update(0.05);
      expect(liveTargets(g).length).toBeLessThanOrEqual(BOUNTY_BANDS.length);
      g.s.time = (bountySlot(g.now) + 1) * BOUNTY_SLOT + 1;
      g.update(0.05);
    }
    expect(g.monsters.length).toBeLessThan(base + 2 * BOUNTY_BANDS.length);
    expect(ensureBounties(g.s).claims.filter((c) => !c.offline)).toEqual([]);
  });

  it('determinism: the same seed twice gives the same realm after a catch-up and live play', () => {
    const run = () => {
      const g = new Game(newGame('Det', 31337), 31337);
      g.wallClock = () => 1797000000000; // (the realm is busier by the real hour)
      g.sim.catchUp(2 * 86400, { step: 1800 });
      for (let i = 0; i < 30 * 60; i++) g.update(1 / 30);
      return JSON.stringify({ b: g.s.bounties, gold: g.s.agents.map((a) => Math.round(a.gold)), tasks: g.s.agents.map((a) => a.task), r: g.sim.r.state, led: g.s.ledger });
    };
    expect(run()).toBe(run());
  });

  it('determinism: the moon the adventurers walk under is the game\'s clock, not the computer\'s', () => {
    const g = new Game(newGame('Moon', 31337), 31337);
    g.wallClock = () => 1797000000000;
    expect(ruinWalkRuntime(g).clock()).toBe(1797000000000);
  });

  it('catch-ups of 30 min, 2 days and 30 days: bounded claims, no time travel', () => {
    const g = new Game(newGame('Away', 4242));
    g.sim.catchUp(1800);
    expect(ensureBounties(g.s).claims).toEqual([]);
    claimsSane(g);
    g.sim.catchUp(2 * 86400);
    claimsSane(g);
    const n2 = ensureBounties(g.s).claims.length;
    expect(n2).toBeGreaterThan(0);
    for (let i = 0; i < 100; i++) g.update(0.05);
    g.sim.catchUp(30 * 86400, { step: 3600 });
    claimsSane(g);
    // bounty gold stays a small faucet
    const gin = Object.values(g.s.ledger.goldIn as Record<string, number>).reduce((s, v) => s + v, 0);
    expect((g.s.ledger.goldIn.bounty ?? 0) / gin).toBeLessThan(0.03);
    // the live board after the long absence: at most one target per band, of the current slot
    for (let i = 0; i < 40; i++) g.update(0.05);
    expect(liveTargets(g).length).toBeLessThanOrEqual(BOUNTY_BANDS.length);
    expect(liveTargets(g).every((m) => m.bounty!.slot === bountySlot(g.now))).toBe(true);
  });
});
