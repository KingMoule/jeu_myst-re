import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { MAT } from '../src/data/items';
import { BUY_TALK, SELLER_ANSWER } from '../src/data/chatbank';
import { ANSWER_GAP, ANSWER_NEAR, BUY_AGENT_GAP, BUY_GAP, ChatDirector, type ChatHost, type ChatRng } from '../src/game/chatdirector';
import type { AgentState } from '../src/game/state';

const always: ChatRng = { pick: <T,>(a: T[]) => a[0], range: (a: number) => a, chance: () => true };

function host() {
  const q: { from: string; text: string; delay: number }[] = [];
  let mainDraws = 0;
  const h: ChatHost & { t: number } = {
    t: 0,
    get now() {
      return this.t;
    },
    quiet: false,
    pick: <T,>(a: T[]) => (mainDraws++, a[0]),
    range: (a: number) => (mainDraws++, a),
    chance: () => (mainDraws++, true),
    side: always,
    queue: (from, text, delay) => q.push({ from, text, delay }),
  };
  return { h, q, draws: () => mainDraws };
}
const ag = (name: string, x = 10, personality = 'casual') => ({ id: name, name, x, y: 10, online: true, lastChat: -999, personality, hp: 50 }) as unknown as AgentState;

/** A few adventurers online at the player's side, everyone else offline; purchase lines always speak. */
function realm(seed: number, n: number, forced = true) {
  const g = new Game(newGame('Hero', seed), seed);
  // the realm's population follows the hour: two runs on either side of a minute would differ (seen on GitHub, #395)
  g.wallClock = () => 1_700_000_000_000;
  for (const a of g.s.agents) a.online = false;
  const out = g.s.agents.slice(0, n);
  for (const a of out) {
    a.online = true;
    a.toggleAt = a.quitAt = g.now + 9e6;
    a.lastChat = -999;
    a.hp = 999;
    a.x = g.p.x + 1;
    a.y = g.p.y + 1;
  }
  if (forced) ((g.sim as any).director.h as { side: ChatRng }).side = always;
  const lines: { from: string; text: string }[] = [];
  g.on('chat', (m: any) => {
    if (m.from && !m.out) lines.push({ from: m.from, text: m.text });
  });
  return { g, out, lines };
}
const step = (g: Game, s: number) => {
  for (let i = 0; i < s * 10; i++) g.update(0.1);
};

describe('chat9: buyers talk about what they really bought', () => {
  it('the bank: 30+ lines, only the slots the call site fills', () => {
    let n = 0;
    for (const [c, b] of Object.entries(BUY_TALK)) {
      for (const t of [...b.any, ...Object.values(b.byPers).flat()]) {
        n++;
        for (const m of t.matchAll(/\{(\w+)\}/g)) expect(b.slots, `${c}: ${t}`).toContain(m[1]);
        expect(t.length).toBeLessThan(90);
      }
    }
    expect(n).toBeGreaterThanOrEqual(30);
  });

  it('a buyer line names the good, uses the side rng only, and never spends the shared budgets', () => {
    const { h, q, draws } = host();
    const d = new ChatDirector(h);
    const a = ag('Ann');
    expect(d.bought('good', a, '4x Copper Ore', 36, 0, 0, 1)).toBe(true);
    expect(q[0].from).toBe('Ann');
    expect(q[0].text).toContain('4x Copper Ore');
    expect(q[0].text).toContain('36');
    expect(draws()).toBe(0);
    expect(a.lastChat).toBe(-999);
    // the same buyer stays quiet for BUY_AGENT_GAP, even in another area
    h.t = BUY_GAP + 1;
    a.x = 500;
    expect(d.bought('gear', a, '[Oak Bow]', 90, 0, 0, 1)).toBe(false);
    h.t = BUY_AGENT_GAP + 1;
    expect(d.bought('gear', a, '[Oak Bow]', 90, 0, 0, 1)).toBe(true);
    expect(q[1].text).toContain('[Oak Bow]');
    // a bargain fills its own slots
    h.t += BUY_GAP + 1;
    expect(d.bought('bargain', ag('Bo', 900), '10x Ash Log', 20, 2, 5, 1)).toBe(true);
    expect(q[2].text).not.toMatch(/\{\w+\}/);
    expect(q[2].text).toContain('2g');
  });

  it('the area cap holds: one purchase line per area per BUY_GAP, then again', () => {
    const { h, q } = host();
    const d = new ChatDirector(h);
    expect(d.bought('good', ag('Ann'), '1x Ore', 9, 0, 0, 1)).toBe(true);
    expect(d.bought('good', ag('Bo'), '1x Ore', 9, 0, 0, 1)).toBe(false);
    expect(d.dropped).toBe(1);
    expect(d.bought('good', ag('Cy', 200), '1x Ore', 9, 0, 0, 1)).toBe(true); // another area
    h.t = BUY_GAP + 1;
    expect(d.bought('good', ag('Di'), '1x Ore', 9, 0, 0, 1)).toBe(true);
    expect(q.length).toBe(3);
    (h as { quiet: boolean }).quiet = true;
    h.t = 1e4;
    expect(d.bought('good', ag('Ed'), '1x Ore', 9, 0, 0, 1)).toBe(false);
  });

  it('in the sim: a fill speaks for the buyer and names the good; nobody speaks without a buy', () => {
    const { g, out, lines } = realm(4242, 3);
    const dir = (g.sim as any).director as ChatDirector;
    step(g, 2);
    expect(dir.buyLines).toBe(0); // nothing bought yet (the market of these few is idle for 2 s)
    const [b, s] = out;
    const mat = Object.keys(MAT)[0];
    const worth = b.beliefs[mat];
    g.sim.onTrade(mat, Math.max(1, worth), 3, b.id, s.id);
    step(g, 4);
    const said = lines.filter((l) => l.from === b.name && l.text.includes(MAT[mat].name));
    expect(said.length).toBe(1);
    expect(dir.buyLines).toBe(1);
  });

  it('a fill well under the buyer belief reads as a bargain', () => {
    const { g, out, lines } = realm(4243, 2);
    const [b, s] = out;
    const mat = Object.keys(MAT).find((m) => b.beliefs[m] >= 10)!;
    const worth = Math.round(b.beliefs[mat]);
    g.sim.onTrade(mat, Math.floor(worth / 2), 2, b.id, s.id);
    step(g, 4);
    // the line of the purchase: an ordinary word of the buyer's may come before it
    const l = lines.find((x) => x.from === b.name && x.text.includes(MAT[mat].name))!;
    expect(l).toBeDefined();
    expect(BUY_TALK.bargain.any.concat(...Object.values(BUY_TALK.bargain.byPers)).some((t) => l.text.startsWith(t.split('{')[0]))).toBe(true);
  });

  it('determinism: same seed, same purchase lines; and the trajectory does not depend on them', () => {
    const run = (forced: boolean) => {
      const { g, lines } = realm(777, 12, forced);
      step(g, 120);
      return { lines: lines.map((l) => `${l.from}: ${l.text}`), agents: JSON.stringify(g.s.agents.map((a) => [a.x, a.y, a.gold, a.lastChat])) };
    };
    const a = run(false);
    const b = run(false);
    expect(a.lines).toEqual(b.lines);
    // forcing every purchase line to speak changes nothing adventurers do
    const c = run(true);
    expect(c.agents).toBe(a.agents);
  });
});

describe('Chat 8: the seller answers a bargain', () => {
  const sold = (d: ChatDirector, b: AgentState, s: AgentState | undefined) => d.bought('bargain', b, '10x Ash Log', 20, 2, 5, 1, s);

  it('the bank: eight lines or more, only the slots the call site fills', () => {
    const all = [...SELLER_ANSWER.any, ...Object.values(SELLER_ANSWER.byPers).flat()];
    expect(all.length).toBeGreaterThanOrEqual(8);
    for (const t of all) for (const m of t.matchAll(/\{(\w+)\}/g)) expect(SELLER_ANSWER.slots, t).toContain(m[1]);
  });

  it('once, after the buyer, by name; from the side rng, spending no shared budget; then quiet for ANSWER_GAP', () => {
    const { h, q, draws } = host();
    const d = new ChatDirector(h);
    const s = ag('Sol', 12);
    expect(sold(d, ag('Ann'), s)).toBe(true);
    expect(q.map((l) => l.from)).toEqual(['Ann', 'Sol']);
    expect(q[1].delay).toBeGreaterThan(q[0].delay + 2);
    expect(q[1].text).not.toMatch(/\{\w+\}/);
    expect([draws(), s.lastChat, d.sellerLines]).toEqual([0, -999, 1]);
    // another buyer's bargain from the same seller: said, not answered, until the gap is over
    h.t = BUY_GAP + 1;
    expect(sold(d, ag('Bo'), s)).toBe(true);
    expect(d.sellerLines).toBe(1);
    h.t = ANSWER_GAP + BUY_GAP;
    expect(sold(d, ag('Cy'), s)).toBe(true);
    expect(d.sellerLines).toBe(2);
  });

  it('silent when the buyer said nothing, or it was no bargain; when the seller is far, offline, just spoke, or unlucky', () => {
    const fresh = (side: ChatRng = always) => {
      const { h } = host();
      return new ChatDirector({ ...h, side, now: 0, quiet: false } as ChatHost);
    };
    const mute = fresh();
    expect(mute.bought('bargain', { ...ag('Ann'), lastChat: -1 }, '1x Ore', 2, 2, 5, 1, ag('Sol'))).toBe(false);
    expect(mute.sellerLines).toBe(0);
    const good = fresh();
    expect(good.bought('good', ag('Ann'), '1x Ore', 2, 0, 0, 1, ag('Sol'))).toBe(true);
    expect(good.sellerLines).toBe(0);
    for (const s of [ag('Sol', 11 + ANSWER_NEAR), { ...ag('Sol'), online: false }, { ...ag('Sol'), lastChat: -1 }, undefined]) {
      const d = fresh();
      expect(sold(d, ag('Ann'), s)).toBe(true);
      expect(d.sellerLines).toBe(0);
    }
    const d = fresh({ ...always, chance: (p) => p > 0.4 });
    expect(sold(d, ag('Ann'), ag('Sol'))).toBe(true);
    expect(d.sellerLines).toBe(0);
  });

  it('in the sim: the seller of the fill answers the buyer', () => {
    const { g, out, lines } = realm(4243, 2);
    const [b, s] = out;
    const mat = Object.keys(MAT).find((m) => b.beliefs[m] >= 10)!;
    // (no trade thread of their own over this fill: the purchase line speaks)
    (g.sim as any).director.thread = () => false;
    const each = Math.floor(b.beliefs[mat] / 2);
    g.sim.onTrade(mat, each, 2, b.id, s.id);
    step(g, 12);
    const i = lines.findIndex((l) => l.from === b.name && l.text.includes(MAT[mat].name));
    const j = lines.findIndex((l) => l.from === s.name && [...SELLER_ANSWER.any, ...Object.values(SELLER_ANSWER.byPers).flat()].some((t) => l.text === t.split('{b}').join(b.name).split('{each}').join(String(each))));
    expect(i).toBeGreaterThanOrEqual(0);
    expect(j).toBeGreaterThan(i);
  });
});
