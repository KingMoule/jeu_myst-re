// L2, the realm's first morning (what QA found at the launch gate): a click on a door is the door's, talk of what is
// closed, the goals counted, a first arrival. The road to Sallowmere is in qa_launch.test.ts and realm2content.test.ts.
import { describe, expect, it } from 'vitest';
import { THREADS } from '../src/data/chatbank';
import { MATERIALS } from '../src/data/items';
import { CLOSED_TALK } from '../src/data/realmclosed';
import { REALM2_MONSTERS, MONSTERS } from '../src/data/monsters';
import { ChatDirector, type ChatHost } from '../src/game/chatdirector';
import { Game } from '../src/game/game';
import { goalCount, justArrived } from '../src/game/goalmarker';
import { GOALS, REALM_CLOSED_GOALS } from '../src/game/goals';
import { pickAgent } from '../src/game/profile';
import { newGame } from '../src/game/save';
import { newHoverHit, pickHover } from '../src/render/hover';
import { peopled } from './r2live-kit';

describe('a click on a door', () => {
  it('on the realm opens the station whoever stands there, at every station; beside the door, or off it, the adventurer', () => {
    const g = peopled(3);
    g.monsters.length = 0;
    const [a, ...rest] = g.s.agents;
    for (const b of rest) b.online = false;
    a.online = true;
    expect(g.world.stations.length).toBeGreaterThan(8);
    // (the croft's station is an open yard, not a door: S3.5b, below)
    for (const s of g.world.stations.filter((q) => q.id !== 'homestead')) {
      a.x = s.x + 0.5;
      a.y = s.y + 0.5;
      for (const [x, y] of [[a.x, a.y - 0.4], [a.x, a.y + 0.1], [s.bx + s.w / 2, s.by + s.h - 0.5]]) {
        expect(pickAgent(g, x, y), s.id).toBeNull();
        expect(pickHover(g, x, y, newHoverHit()).obj, s.id).toBe(s);
      }
      g.clickWorld(a.x, a.y - 0.4);
      expect(g.action, s.id).toMatchObject({ type: 'station', station: s });
    }
    // two tiles in front of the forge, and beside its door
    const f = g.world.stations.find((s) => s.id === 'forge')!;
    for (const [x, y] of [[f.x + 0.5, f.y + 2.5], [f.x + 1.5, f.y + 0.5]]) {
      a.x = x;
      a.y = y;
      expect(pickAgent(g, x, y - 0.4)).toBe(a);
      expect(pickHover(g, x, y - 0.4, newHoverHit()).obj).toBe(a);
    }
    // and in the croft's yard: open ground; its fence is the croft's
    const c = g.world.croft!;
    a.x = c.gx + 0.5;
    a.y = c.by + 4.5;
    expect(pickAgent(g, a.x, a.y - 0.4)).toBe(a);
    a.x = c.bx + 0.5;
    expect(pickAgent(g, a.x, a.y - 0.4)).toBeNull();
  });

  it('in the solo game it is the adventurer, as before', () => {
    const g = new Game(newGame('Tester', 1));
    g.monsters.length = 0;
    const s = g.world.stations.find((q) => q.id === 'forge')!;
    const a = g.s.agents[0];
    for (const b of g.s.agents) b.online = b === a;
    a.x = s.x + 0.5;
    a.y = s.y + 0.5;
    expect(pickAgent(g, a.x, a.y - 0.4)).toBe(a);
  });
});

describe('talk of what is closed on the realm', () => {
  it('a boss, a colossus, teaming up are closed; no monster met there is, and no good but what the rifts and stairs give', () => {
    for (const t of ['the next boss is mine, you will see', 'that boss was nasty', 'two bosses tonight', 'the colossi wake', 'raiders at my warren', '{p}, still want to team up some day?']) expect(CLOSED_TALK.test(t), t).toBe(true);
    for (const n of [...MATERIALS.map((m) => m.name).filter((n) => !/^(Rift|Colossus) /.test(n)), ...MONSTERS.map((m) => m.name), ...REALM2_MONSTERS.map((m) => m.name)]) expect(CLOSED_TALK.test(`${n} for sale`), n).toBe(false);
    // (S3.5b: the crofts are open there; what the solo wood and roads have is not)
    for (const t of ["{p}'s croft smells of honey", 'picked up some eggs at the croft gate']) expect(CLOSED_TALK.test(t), t).toBe(false);
    expect(CLOSED_TALK.test('You can hear the whole Greenwood from your fence.')).toBe(true);
  });

  it('a talk between two with one closed turn is never begun: no answer is left hanging', () => {
    const said: string[] = [];
    let now = 1e6;
    let k = 0;
    const host: ChatHost = { get now() { return now; }, quiet: false, pick: (x) => x[k++ % x.length], range: (a) => a, chance: () => true, queue: (_f, t) => void said.push(t), closed: (t) => CLOSED_TALK.test(t) };
    const d = new ChatDirector(host);
    const [a, b] = peopled(2).s.agents;
    a.online = b.online = true;
    for (let i = 0; i < 40; i++) {
      a.lastChat = b.lastChat = 0;
      now += 5000;
      d.thread('bond', a, b);
    }
    const shut = THREADS.bond.threads.filter((t) => t.some((l) => CLOSED_TALK.test(l)));
    expect(shut.length).toBe(2);
    expect(said.length).toBeGreaterThan(20);
    for (const l of shut.flat()) expect(said).not.toContain(l.split('{p}').join(b.name));
    expect(said).not.toContain('sure, just whistle');
  });
});

describe('the goals panel and a first arrival', () => {
  it('the realm counts the goals it can give; solo counts them all', () => {
    const open = GOALS.length - REALM_CLOSED_GOALS.size;
    expect(goalCount([], true)).toEqual({ done: 0, of: open });
    expect(goalCount(['chop', 'slime', 'stair'], true)).toEqual({ done: 2, of: open });
    expect(goalCount(GOALS.map((x) => x.id), true)).toEqual({ done: open, of: open });
    expect(goalCount(['chop', 'slime', 'stair'], false)).toEqual({ done: 3, of: GOALS.length });
  });

  it('a character who has done nothing yet has just arrived; one deed later they have not', () => {
    const p = newGame('Wick', 1).player;
    expect(justArrived(p)).toBe(true);
    for (const s of ['gathered', 'kills', 'deaths'] as const) expect(justArrived({ ...p, stats: { ...p.stats, [s]: 1 } })).toBe(false);
    expect(justArrived({ ...p, goalsDone: ['chop'] })).toBe(false);
    // (nor when they come back, having only looked round: the greeting is said once)
    expect(justArrived({ ...p, stats: { ...p.stats, playSeconds: 3 } })).toBe(false);
  });
});
