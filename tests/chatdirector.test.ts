import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { xpForLevel } from '../src/data/skills';
import { THREADS } from '../src/data/chatbank';
import { AGENT_GAP, ChatDirector, Prio, THREAD_GAP, type ChatHost } from '../src/game/chatdirector';
import type { AgentState } from '../src/game/state';

/** A fake host: a clock, a deterministic pick, a queue we can read. */
function host() {
  const q: { from: string; text: string; delay: number }[] = [];
  let i = 0;
  const h: ChatHost & { t: number } = {
    t: 0,
    get now() {
      return this.t;
    },
    quiet: false,
    pick: <T,>(a: T[]) => a[i++ % a.length],
    range: (a: number) => a,
    chance: () => true,
    queue: (from, text, delay) => q.push({ from, text, delay }),
  };
  return { h, q };
}
const ag = (name: string, x = 10, y = 10) => ({ name, x, y, online: true, lastChat: -999 }) as unknown as AgentState;

describe('chat director (N6)', () => {
  it('per-adventurer gap, per-area gap, priority wins over budget', () => {
    const { h } = host();
    const d = new ChatDirector(h);
    const a = ag('A');
    const b = ag('B');
    const far = ag('C', 200, 200);
    expect(d.allow(a, Prio.Ambient)).toBe(true);
    h.t = 1;
    expect(d.allow(b, Prio.Ambient)).toBe(false); // same area, 4 s gap
    expect(d.allow(far, Prio.Ambient)).toBe(true); // another area has its own budget
    expect(d.allow(b, Prio.Addressed)).toBe(true); // addressed to the player goes through
    h.t = 10;
    expect(d.allow(a, Prio.Ambient)).toBe(false); // A spoke 10 s ago
    h.t = AGENT_GAP + 1;
    expect(d.allow(a, Prio.Ambient)).toBe(true);
    expect(d.dropped).toBe(2);
    (h as { quiet: boolean }).quiet = true;
    h.t = 1000;
    expect(d.allow(a, Prio.Addressed, true)).toBe(false); // catch-up: nobody speaks
  });

  it('threads alternate two speakers, fill {p} with the other one, and avoid repeating openers', () => {
    const { h, q } = host();
    const d = new ChatDirector(h);
    const a = ag('Ann');
    const b = ag('Bo');
    expect(d.thread('bond', a, b)).toBe(true);
    expect(q.length).toBeGreaterThanOrEqual(2);
    expect(q.length).toBeLessThanOrEqual(4);
    expect(q[0].from).toBe('Ann');
    expect(q[1].from).toBe('Bo');
    expect(q[1].delay).toBeGreaterThan(q[0].delay);
    expect(q[0].text).toContain('Bo');
    for (const l of q) expect(l.text).not.toMatch(/\{\w+\}/);
    // one thread per area per THREAD_GAP
    expect(d.thread('bond', ag('X'), ag('Y'))).toBe(false);
    const openers = new Set([q[0].text]);
    for (let k = 1; k < 5; k++) {
      h.t += THREAD_GAP + AGENT_GAP;
      q.length = 0;
      expect(d.thread('bond', a, b)).toBe(true);
      openers.add(q[0].text);
    }
    expect(openers.size).toBe(5);
  });

  it('every thread turn fits the chat line limit', () => {
    for (const c of Object.values(THREADS)) for (const t of c.threads) for (const l of t) expect(l.length).toBeLessThanOrEqual(100);
  });

  it('a live town talks more than before, without spam (lines/min near the player)', () => {
    const g = new Game(newGame('Probe', 4242), 4242);
    for (let i = 0; i < 15 * 60; i++) g.update(1 / 15);
    let n = 0;
    const per = new Map<string, number[]>();
    g.on('chat', (m: any) => {
      if (!m.from || m.out || m.kind === 'whisper') return;
      n++;
      expect(m.text.length).toBeLessThanOrEqual(140);
      expect(m.text).not.toMatch(/\{(p|mat|qty|price)\}/);
      if (!per.has(m.from)) per.set(m.from, []);
      per.get(m.from)!.push(g.now);
    });
    const mins = 4;
    for (let i = 0; i < 15 * 60 * mins; i++) g.update(1 / 15);
    const rate = n / mins;
    expect(rate).toBeGreaterThan(5);
    expect(rate).toBeLessThan(24);
    // nobody floods: no adventurer says more than ~1 line per 15 s on average
    for (const ts of per.values()) expect(ts.length).toBeLessThanOrEqual((mins * 60) / 15 + 4);
    expect(g.sim.director.said).toBeGreaterThan(0);
  });

  it('partymates answer the player on the party channel', () => {
    const SEED = 2218;
    const g = new Game(newGame('Tester', SEED), SEED);
    for (const a of g.s.agents) a.online = false;
    const a = g.s.agents.find((x) => x.personality === 'grinder' || x.personality === 'hunter')!;
    a.online = true;
    a.toggleAt = a.quitAt = g.now + 9e6;
    a.bonds = {};
    a.x = g.p.x + 1;
    a.y = g.p.y + 1;
    a.task = { kind: 'fight', until: g.now + 9999 };
    a.xp.combat = xpForLevel(Math.max(1, (g.sim as any).combatLevel?.(a) ?? 1));
    g.p.xp.combat = a.xp.combat;
    g.recalc();
    const r = g.sim.parties.inviteAgent(a.id);
    expect(r.ok).toBe(true);
    g.sim.onPlayerChat('hello team');
    for (let i = 0; i < 15 * 10; i++) g.update(1 / 15);
    const reply = g.chat.find((m) => m.from === a.name && m.kind === 'party');
    expect(reply).toBeTruthy();
  });
});
