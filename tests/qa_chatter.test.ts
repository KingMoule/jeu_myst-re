import { describe, expect, it } from 'vitest';
import { TOWN_TALK } from '../src/data/chattown';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';

/** An exchange of several people is under way: who has a line still to say. */
function underWay(): { g: Game; waiting: AgentState[] } {
  const g = new Game(newGame('T', 7), 7);
  g.wallClock = () => 1_797_000_000_000 + g.now * 1000;
  const queue = (g.sim as unknown as { replyQueue: { at: number; from: string }[] }).replyQueue;
  const c = g.sim.chatter as unknown as { exchange(...a: unknown[]): number | null };
  const real = c.exchange.bind(c);
  let begun = false;
  c.exchange = (...a) => {
    const at = real(...a);
    if (at !== null) begun = true;
    return at;
  };
  for (let i = 0; i < 6000 && !begun; i++) g.update(0.1);
  expect(begun).toBe(true);
  const names = new Set(queue.filter((q) => q.at > g.now + 1).map((q) => q.from));
  return { g, waiting: g.s.agents.filter((a) => names.has(a.name)) };
}

describe('qa: an exchange whose speaker is gone', () => {
  for (const how of ['logs out', 'dies'] as const)
    it(`stops when a speaker ${how}: nothing more is said by them, and nobody answers`, () => {
      const { g, waiting } = underWay();
      expect(waiting.length).toBeGreaterThan(0);
      const heard: string[] = [];
      g.on('chat', (m: { from: string }) => m.from && heard.push(m.from));
      for (const a of waiting) {
        if (how === 'logs out') g.sim.setOnline(a, false), g.sim.schedule(a, g.now + 9999);
        else a.hp = 0;
      }
      for (let i = 0; i < 20; i++) (g.sim as unknown as { sayQueued(): void }).sayQueued(), (g.s.time += 1);
      expect(heard.filter((n) => waiting.some((a) => a.name === n))).toEqual([]);
    });
});

describe('qa: talk of the spot is held on the spot', () => {
  it('every exchange about a street or a resident near by asks for people who stand there', () => {
    const far = Object.entries(TOWN_TALK).filter(([id, t]) => /^(street|near)\./.test(id) && t.many && !t.here).map(([id]) => id);
    expect(far).toEqual([]);
  });
});
