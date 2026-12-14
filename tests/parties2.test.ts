import { afterEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { ELITE_ENGAGE_GAP } from '../src/game/parties';
import { newGame } from '../src/game/save';
import { randomDrop, makeItem } from '../src/game/loot';
import type { AgentState } from '../src/game/state';

const SEED = 2207;

/** Fully pinned realm: parts of the sim read Math.random and the wall clock. */
function pin() {
  const rr = new RNG(SEED);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
}
afterEach(() => vi.restoreAllMocks());

function fighters(g: Game, n: number): AgentState[] {
  const out: AgentState[] = [];
  for (const a of g.s.agents) {
    if (out.length >= n) break;
    if (a.personality !== 'grinder' && a.personality !== 'hunter') continue;
    a.online = true;
    a.toggleAt = g.now + 99999;
    a.x = g.p.x + out.length * 0.5;
    a.y = g.p.y + 2;
    a.task = { kind: 'fight', until: g.now + 9999 };
    out.push(a);
  }
  return out;
}

describe('parties 2: bigger groups, paced elite hunts, loot rolls', () => {
  it('3-4 member groups are common and elite engagements are rate-limited realm-wide', () => {
    pin();
    const g = new Game(newGame('Tester', SEED), SEED);
    g.sim.catchUp(3600);
    for (const a of g.s.agents) if (a.personality === 'grinder' || a.personality === 'hunter' || a.personality === 'casual') {
      a.online = true;
      a.toggleAt = g.now + 99999;
    }
    const sizes = new Map<number, number>();
    const focusAt: number[] = [];
    const lastFocus = new Map<number, unknown>();
    const t0 = g.now;
    for (let t = 0; t < 900; t += 0.1) {
      g.update(0.1);
      for (const p of g.sim.parties.list) {
        expect(p.members.length).toBeLessThanOrEqual(4);
        sizes.set(p.id, Math.max(sizes.get(p.id) ?? 0, p.members.length));
        if (p.focus && lastFocus.get(p.id) !== p.focus) focusAt.push(g.now);
        lastFocus.set(p.id, p.focus);
      }
    }
    const all = [...sizes.values()];
    const big = all.filter((n) => n >= 3).length;
    expect(all.length).toBeGreaterThan(4);
    expect(big / all.length).toBeGreaterThanOrEqual(0.4);
    // never two new elite hunts closer than the realm-wide gap allows (with its jitter)
    for (let i = 1; i < focusAt.length; i++) expect(focusAt[i] - focusAt[i - 1]).toBeGreaterThanOrEqual(ELITE_ENGAGE_GAP * 0.8 - 0.01);
    const perMin = focusAt.length / ((g.now - t0) / 60);
    expect(perMin).toBeLessThanOrEqual(60 / (ELITE_ENGAGE_GAP * 0.8) + 0.1);
  }, 60000);

  it('a forced loot roll resolves to exactly one winner, who gets the item, and the party talks about it', () => {
    pin();
    const g = new Game(newGame('Tester', SEED), SEED);
    const group = fighters(g, 3);
    const P = g.sim.parties;
    const p = P.form(group)!;
    expect(p.members.length).toBe(3);
    const lines: { from: string; text: string }[] = [];
    g.on('chat', (m: { from: string; text: string }) => lines.push(m));
    const rolls: unknown[] = [];
    g.on('partyRoll', (w: string, _it: unknown, r: unknown[]) => rolls.push([w, r]));
    const r = new RNG(3);
    let it = randomDrop(r, 20, 0, 3);
    if (it.rarity < 2) it = makeItem(r, it.base, it.tier, it.ilvl, 2);
    const win = P.lootRoll(group[0], it);
    expect(group.map((a) => a.id)).toContain(win);
    expect(rolls.length).toBe(1);
    const [w, rs] = rolls[0] as [string, { ref: string; n: number }[]];
    expect(w).toBe(win);
    expect(rs.length).toBe(3);
    expect(rs.filter((x) => x.ref === win).length).toBe(1);
    for (const x of rs) expect(x.n).toBeGreaterThanOrEqual(1);
    // chat came from the real roll: the winner names the item
    const winner = g.sim.byId(win)!;
    expect(lines.some((m) => m.from === winner.name && m.text.includes(it.name))).toBe(true);
    // the sim hands the item to whoever won, once
    const recv = vi.spyOn(g.sim, 'receiveItem').mockImplementation(() => {});
    vi.spyOn(P, 'lootRoll').mockReturnValue(group[2].id);
    (g.sim as any).partyLoot(group[0], it);
    expect(recv).toHaveBeenCalledTimes(1);
    expect(recv.mock.calls[0][0]).toBe(group[2]);
  });

  it('the player rolls too when in the party, and sees the result', () => {
    pin();
    const g = new Game(newGame('Tester', SEED), SEED);
    const group = fighters(g, 2);
    const P = g.sim.parties;
    const p = P.form(group)!;
    P.sendInvite(p);
    expect(P.acceptInvite()).toBe(true);
    const toasts: string[] = [];
    g.on('toast', (t: string) => toasts.push(t));
    const lines: string[] = [];
    g.on('chat', (m: { text: string }) => lines.push(m.text));
    const r = new RNG(9);
    const it = makeItem(r, randomDrop(r, 10, 0).base, 1, 10, 2);
    const inv = JSON.stringify(g.p.inv).length;
    const win = P.lootRoll(group[0], it);
    expect(lines.some((t) => t.startsWith(`Party roll for [${it.name}]`) && t.includes('You '))).toBe(true);
    if (win === 'player') {
      g.giveItem('player', it);
      expect(JSON.stringify(g.p.inv).length).toBeGreaterThan(inv);
    }
    expect(toasts.length + lines.length).toBeGreaterThan(0);
  });
});
