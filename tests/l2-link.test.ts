// L2: the page while its connection is gone (src/net/realmclient.ts, realmview.ts): it says so until it is back, notices a network
// that went without a word, and nothing the player does meanwhile looks as if it had worked. A socket and a clock of the test's own.
import { describe, expect, it } from 'vitest';
import type { Game } from '../src/game/game';
import { Game as RealGame } from '../src/game/game';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { DEAD_S, JOIN_DEAD_S, QUIET_S, RealmClient } from '../src/net/realmclient';
import { bindGame } from '../src/net/realmview';
import { TALK_SAID } from '../src/net/realmtalk';

class FakeSocket {
  readyState = 1;
  sent: any[] = [];
  closed = 0;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(all: FakeSocket[]) {
    all.push(this);
  }
  send(t: string) {
    this.sent.push(JSON.parse(t));
  }
  close() {
    this.closed++;
  }
  hear(m: unknown) {
    this.onmessage?.({ data: JSON.stringify(m) });
  }
  end() {
    this.readyState = 3;
    this.onclose?.();
  }
}
const settle = () => new Promise((ok) => setTimeout(ok, 0));

/** A client that plays (its first snapshot is there); `pass(s)`: time goes by, a beat every frame. */
async function playing(snap: unknown = {}, real = false) {
  const all: FakeSocket[] = [];
  const later: (() => void)[] = [];
  const answer = { status: 200, body: { ok: true, ticket: 't' } as unknown };
  const c = new RealmClient(
    {
      api: async () => new Response(JSON.stringify(answer.body), { status: answer.status }),
      wsUrl: () => 'ws://x',
      WebSocket: class extends FakeSocket {
        constructor() {
          super(all);
        }
      } as unknown as typeof WebSocket,
      setTimeout: (fn) => later.push(fn),
    },
    'b',
  );
  let t = 100;
  c.view.clock = () => t;
  if (!real) c.view.apply = () => {};
  const links: boolean[] = [];
  const stops: string[] = [];
  c.onStop = (r) => stops.push(r);
  const first = c.connect();
  await settle();
  all[0].hear({ t: 'snap', d: snap });
  await first;
  c.beat();
  c.onLink = (up) => links.push(up);
  const pass = (s: number) => {
    for (let k = 0; k < Math.round(s * 20); k++) (t += 0.05), c.beat();
  };
  const jump = (s: number) => ((t += s), c.beat());
  return { c, all, later, links, stops, answer, pass, jump };
}

describe('L2: the connection is lost', () => {
  it('said at once when the socket ends, gone with the next snapshot, not before; what is sent between is refused', async () => {
    const w = await playing();
    expect(w.c.live).toBe(true);
    w.all[0].end();
    expect([w.links, w.c.live, w.c.op('sortBags', []), w.c.chat('hi', false)]).toEqual([[false], false, false, false]);
    w.later.shift()!();
    await settle();
    const ws = w.all[1];
    ws.hear({ t: 'welcome', d: {} });
    // (joining: the server drops what comes now)
    expect([w.links, w.c.op('sortBags', [])]).toEqual([[false], false]);
    w.c.send({ t: 'stop' });
    expect(ws.sent).toEqual([]);
    ws.hear({ t: 'snap', d: {} });
    expect([w.links, w.c.op('sortBags', [])]).toEqual([[false, true], true]);
    expect(ws.sent.map((m) => m.t)).toEqual(['op']);
  });
  it('a silent network: said after QUIET_S, another socket after DEAD_S; one that was only slow goes on; a page that slept is not fooled', async () => {
    const w = await playing();
    w.jump(3600);
    w.pass(QUIET_S - 1);
    expect(w.links).toEqual([]);
    w.pass(1.1);
    expect([w.links, w.later.length]).toEqual([[false], 0]);
    w.all[0].hear({ t: 'd', d: {} });
    w.pass(0.1);
    expect([w.links, w.c.live]).toEqual([[false, true], true]);
    w.pass(DEAD_S + 1);
    expect([w.links, w.all[0].closed, w.later.length]).toEqual([[false, true, false], 1, 1]);
    // the old socket's end, whenever it comes, starts nothing
    w.all[0].end();
    expect(w.later.length).toBe(1);
    w.later.shift()!();
    await settle();
    // the new one opens and brings nothing: closed too
    w.pass(JOIN_DEAD_S + 1);
    expect(w.all[1].closed).toBeGreaterThan(0);
    w.all[1].end();
    await settle();
    expect(w.later.length).toBe(1);
    w.later.shift()!();
    await settle();
    w.all[2].hear({ t: 'snap', d: {} });
    expect(w.links).toEqual([false, true, false, true]);
  });
  it('a last word, or a key that no longer works, ends the trying: `onStop` alone is told', async () => {
    const w = await playing();
    w.all[0].hear({ t: 'bye', d: { reason: 'idle' } });
    w.all[0].end();
    expect([w.links, w.stops, w.later.length, w.c.live]).toEqual([[], ['idle'], 0, false]);
    const r = await playing();
    r.all[0].end();
    Object.assign(r.answer, { status: 401, body: { ok: false, error: 'unauthorized' } });
    r.later.shift()!();
    await settle();
    await settle();
    expect([r.links, r.stops, r.later.length]).toEqual([[false], ['revoked'], 0]);
  });
});

describe('L2: the game while not connected', () => {
  it('a click, a held key and an ability start nothing, a walk stops, a panel says it is out of reach, a line that got no answer is owned up to', async () => {
    const cfg = harnessRealm();
    const state = harnessState('Me');
    const g: Game = new RealGame(state, undefined, cfg, buildHarnessWorld(cfg));
    const { x, y } = g.p;
    const me = { full: JSON.parse(JSON.stringify(g.p)), x, y, hp: g.p.hp, sp: 4, mv: 0 };
    const w = await playing({ k: 1, time: 1, me, ents: [], loot: [], w: {}, n: [] }, true);
    bindGame(g, w.c.view, w.c);
    const toasts: string[] = [];
    g.on('toast', (t: string) => toasts.push(t));
    const lines = () => g.chat.map((m) => m.text);
    const spot = [[2, 0], [-2, 0], [0, 2], [0, -2]].map(([a, b]) => [Math.floor(x) + a + 0.5, Math.floor(y) + b + 0.5]).find(([a, b]) => g.world.walkable(Math.floor(a), Math.floor(b)))!;
    // connected: the click walks at once
    g.clickWorld(spot[0], spot[1]);
    expect(g.path.length).toBeGreaterThan(0);
    g.realmTalk!.typed('anyone there?');
    const ws = w.all[0];
    expect(ws.sent.map((m) => m.t)).toEqual(['walk', 'chat']);
    expect(lines()).toEqual([]); // (said when the server says it)

    ws.end();
    expect(lines()).toEqual([TALK_SAID.lost]);
    g.update(0.05);
    expect([g.path.length, g.moving]).toEqual([0, false]);
    const at = [g.p.x, g.p.y];
    g.clickWorld(spot[0], spot[1]);
    g.keys.x = 1;
    g.useAbility(0);
    for (let i = 0; i < 40; i++) g.update(0.05);
    expect([g.path.length, g.moving, g.action]).toEqual([0, false, null]);
    expect(Math.hypot(g.p.x - at[0], g.p.y - at[1])).toBeLessThan(0.5);
    g.remoteOp!('sortBags', []);
    expect(toasts).toEqual(['The realm is out of reach for a moment.']);
    g.realmTalk!.typed('hello?');
    expect(lines()).toEqual([TALK_SAID.lost, TALK_SAID.down]);
    expect(ws.sent.length).toBe(2);
  }, 60_000);
});
