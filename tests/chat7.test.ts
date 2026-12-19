import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { PLAYER_TALK } from '../src/data/chatbank';
import { ChatDirector, PLAYER_GAP, PLAYER_SIGHT, type ChatHost } from '../src/game/chatdirector';
import { FRIEND } from '../src/game/bonds';
import type { AgentState } from '../src/game/state';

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
const ag = (name: string, personality = 'casual') => ({ id: name, name, x: 10, y: 10, online: true, lastChat: -999, personality }) as unknown as AgentState;

describe('chat7: threads about the player', () => {
  it('a nearby onlooker comments, a second answers the first, one thread per area per PLAYER_GAP', () => {
    const { h, q } = host();
    const d = new ChatDirector(h);
    const a = ag('Ann');
    const b = ag('Bo');
    expect(d.aboutPlayer('drop', 10, 10, a, 'fond', b, 'friend', { p: 'Hero', item: 'Ember Edge', rarity: 'rare' })).toBe(true);
    expect(q.length).toBe(2);
    expect(q[0].from).toBe('Ann');
    expect(q[1].from).toBe('Bo');
    expect(q[1].delay).toBeGreaterThan(q[0].delay);
    for (const l of q) expect(l.text).not.toMatch(/\{\w+\}/);
    // the area has had its thread about the player
    h.t = 5;
    expect(d.aboutPlayer('level', 10, 10, ag('Cy'), 'plain', null, 'plain', { p: 'Hero', skill: 'Mining', lvl: 20 })).toBe(false);
    h.t = PLAYER_GAP + 1;
    q.length = 0;
    expect(d.aboutPlayer('level', 10, 10, ag('Cy'), 'plain', null, 'plain', { p: 'Hero', skill: 'Mining', lvl: 20 })).toBe(true);
    expect(q.length).toBe(1);
    (h as { quiet: boolean }).quiet = true;
    h.t = 1000;
    expect(d.aboutPlayer('elite', 10, 10, ag('Di'), 'plain', null, 'plain', { p: 'Hero', mob: 'Grimtooth', kind: 'wolf' })).toBe(false);
  });

  it('every template fills only its slots and fits a chat line', () => {
    for (const c of Object.values(PLAYER_TALK)) {
      const all = [...Object.values(c.open).flat(), ...Object.values(c.byPers).flat(), ...Object.values(c.answer).flat()];
      for (const l of all) {
        expect(l.length).toBeLessThanOrEqual(100);
        for (const m of l.matchAll(/\{(\w+)\}/g)) expect(c.slots).toContain(m[1]);
      }
      // the opener never names itself ({a} is for answers)
      for (const l of [...Object.values(c.open).flat(), ...Object.values(c.byPers).flat()]) expect(l).not.toContain('{a}');
    }
  });

  it('live: the player kills elites beside two friends, who talk about it; nobody far away does', () => {
    const SEED = 777;
    const g = new Game(newGame('Hero', SEED), SEED);
    // everyone else stays offline for the whole test (a bystander logging in near the player may speak validly)
    for (const a of g.s.agents) {
      a.online = false;
      a.toggleAt = g.now + 9e6;
    }
    // ... and no newcomer arrives (a new arrival is placed online near the town, where the player stands)
    g.s.nextAgentAt = g.now + 9e6;
    const [x, y, far] = g.s.agents.slice(0, 3);
    for (const a of [x, y, far]) {
      a.online = true;
      a.toggleAt = a.quitAt = g.now + 9e6;
      a.lastChat = -999;
      a.hp = 999;
    }
    x.bonds = { [y.id]: FRIEND + 5 };
    y.bonds = { [x.id]: FRIEND + 5 };
    far.x = g.p.x + PLAYER_SIGHT * 4;
    far.y = g.p.y + PLAYER_SIGHT * 4;
    const lines: { from: string; text: string }[] = [];
    g.on('chat', (m: any) => {
      if (m.from && !m.out) lines.push({ from: m.from, text: m.text });
    });
    let threads = 0;
    for (let k = 0; k < 12 && threads < 3; k++) {
      // keep the friends at the player's side (they would wander off on their own errands)
      x.x = g.p.x + 1;
      x.y = g.p.y;
      y.x = g.p.x;
      y.y = g.p.y + 1;
      // and the far one far (it would walk into sight on its errands)
      far.x = g.p.x + PLAYER_SIGHT * 4;
      far.y = g.p.y + PLAYER_SIGHT * 4;
      const before = g.sim.director.playerThreads;
      g.sim.reactToPlayerElite({ name: 'Grimtooth', def: { name: 'Wolf' } });
      threads += g.sim.director.playerThreads - before;
      for (let i = 0; i < 15 * (PLAYER_GAP + 2); i++) g.update(1 / 15);
    }
    expect(threads).toBeGreaterThanOrEqual(2);
    const about = lines.filter((l) => /Grimtooth|wolf|Hero|gz|kill|well fought|take notes|a word/.test(l.text));
    expect(about.length).toBeGreaterThanOrEqual(2);
    for (const l of about) expect([x.name, y.name]).toContain(l.from);
    // a friend answered the opener at least once (the friendly answers name the opener)
    expect(lines.some((l) => l.text.includes(x.name) || l.text.includes(y.name))).toBe(true);
    expect(lines.some((l) => l.from === far.name && /Grimtooth|Hero/.test(l.text))).toBe(false);
  });

  it('catch-up is silent and nobody comments from inside the quiet sim', () => {
    const g = new Game(newGame('Hero', 31), 31);
    const n = g.chat.length;
    (g.sim as any).quiet = true;
    g.sim.reactToPlayerElite({ name: 'Grimtooth', def: { name: 'Wolf' } });
    g.sim.reactToPlayerLevel('mining', 20);
    (g.sim as any).quiet = false;
    for (let i = 0; i < 15 * 10; i++) g.update(1 / 15);
    expect(g.chat.slice(n).some((m) => m.from && /Grimtooth|Mining 20|20 mining/i.test(m.text))).toBe(false);
  });
});
