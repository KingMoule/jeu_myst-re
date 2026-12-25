// S3.6b (docs/design/server-s3.md "Build plan S3.6b" §2, "Last words"): the page's side: which last words are final, what it
// says of them, and how it says goodbye. A WebSocket and a clock of the test's own; no server.
import { describe, expect, it } from 'vitest';
import { BYE_TEXT } from '../src/net/bye';
import { RealmClient } from '../src/net/realmclient';

class FakeSocket {
  static all: FakeSocket[] = [];
  readyState = 1;
  sent: string[] = [];
  closedWith: unknown[] | null = null;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  send(t: string) {
    this.sent.push(t);
  }
  close(...a: unknown[]) {
    this.closedWith = a;
  }
}
/** A client whose first connection is open and waits; `later` holds the reconnections it asks for. */
async function client() {
  FakeSocket.all = [];
  const later: (() => void)[] = [];
  const c = new RealmClient(
    {
      api: async () => new Response(JSON.stringify({ ok: true, ticket: 't' })),
      wsUrl: (t) => `ws://x/ws?t=${t}`,
      WebSocket: FakeSocket as unknown as typeof WebSocket,
      setTimeout: (fn) => later.push(fn),
    },
    'b',
  );
  const first = c.connect();
  first.catch(() => {});
  await new Promise((ok) => setTimeout(ok, 0));
  const ws = FakeSocket.all[0];
  ws.onopen!();
  const bye = (reason: string) => ws.onmessage!({ data: JSON.stringify({ t: 'bye', d: { reason } }) });
  return { c, ws, first, later, bye };
}

/** Lets what `connect` awaits (the session, its answer) happen. */
const settle = () => new Promise((ok) => setTimeout(ok, 0));
/** A client that has had its snapshot: from here a lost socket is connected again. */
async function playing() {
  const w = await client();
  w.c.view.apply = () => {}; // (the view's own work is not under test)
  w.ws.onmessage!({ data: JSON.stringify({ t: 'snap', d: {} }) });
  await w.first;
  return w;
}

describe('S3.6b: the page and the last word', () => {
  it('a server that is starting refuses the connection, which is not final: the caller hears the reason', async () => {
    const w = await client();
    let stopped = '';
    w.c.onStop = (r) => (stopped = r);
    w.bye('starting');
    await expect(w.first).rejects.toThrow('starting');
    expect(stopped).toBe('');
  });

  it('`broken`, `idle`, `flood`, `revoked` and `full` are final: `onStop` hears the reason once, and nothing connects again after the socket closes', async () => {
    for (const reason of ['broken', 'idle', 'flood', 'revoked', 'full']) {
      const w = await playing();
      const stops: string[] = [];
      w.c.onStop = (r) => stops.push(r);
      w.bye(reason);
      w.ws.onclose!();
      await settle();
      expect([reason, stops, w.later.length, FakeSocket.all.length]).toEqual([reason, [reason], 0, 1]);
    }
  });
  it('`error` after a snapshot is not final: the page connects again', async () => {
    const w = await playing();
    const stops: string[] = [];
    w.c.onStop = (r) => stops.push(r);
    w.bye('error');
    w.ws.onclose!();
    expect(stops).toEqual([]);
    expect(w.later.length).toBe(1);
    w.later[0]();
    await settle();
    expect(FakeSocket.all.length).toBe(2);
  });
  it('`close()` closes with code 1000 (a goodbye), and connects no more', async () => {
    const w = await playing();
    w.c.close();
    expect(w.ws.closedWith).toEqual([1000]);
    w.ws.onclose!();
    await settle();
    expect([w.later.length, FakeSocket.all.length]).toEqual([0, 1]);
    // closed while a reconnection waits: it does not happen
    const x = await playing();
    x.ws.onclose!();
    expect(x.later.length).toBe(1);
    x.c.close();
    x.later[0]();
    await settle();
    expect([x.later.length, FakeSocket.all.length]).toEqual([1, 1]);
  });
  it('BYE_TEXT (src/net/bye.ts) has words for every final reason a player can meet: update, elsewhere, full, broken, idle, flood, revoked; none names the game\'s insides or a host', () => {
    // the game's insides (the code's own words) and a host (an address, a port, a domain)
    const insides = /\b(actor|socket|websocket|snapshot|tick|ticket|intent|op|bye|proto|keeper|exception|stack)\b/i;
    const host = /:\/\/|localhost|\d+\.\d+\.\d+\.\d+|:\d{2,5}\b|\w\.(com|net|org|io|local)\b/i;
    for (const reason of ['update', 'elsewhere', 'full', 'broken', 'idle', 'flood', 'revoked']) {
      const words = BYE_TEXT[reason];
      expect(words, reason).toMatch(/\S/);
      expect(words, reason).not.toMatch(insides);
      expect(words, reason).not.toMatch(host);
    }
  });

  /** A client whose session requests get these answers in turn (the last one repeats), then a socket that joins. */
  const joining = (answers: (() => Response | Error)[]) => {
    FakeSocket.all = [];
    const waits: number[] = [];
    let asked = 0;
    const c = new RealmClient(
      {
        api: async () => {
          const a = answers[Math.min(asked++, answers.length - 1)]();
          if (a instanceof Error) throw a;
          return a;
        },
        wsUrl: (t) => `ws://x/ws?t=${t}`,
        WebSocket: class extends FakeSocket {
          constructor(url: string) {
            super(url);
            setTimeout(() => this.onmessage!({ data: JSON.stringify({ t: 'snap', d: {} }) }), 0);
          }
        } as unknown as typeof WebSocket,
        setTimeout: (fn, ms) => (waits.push(ms), setTimeout(fn, 0)),
      },
      'b',
    );
    c.view.apply = () => {};
    return { c, waits, asked: () => asked };
  };
  const starting = () => new Response(JSON.stringify({ ok: false, error: 'starting' }), { status: 503 });
  const ticket = () => new Response(JSON.stringify({ ok: true, ticket: 't' }));

  it('a page opened while the server starts waits for it, and says so once', async () => {
    const w = joining([() => new TypeError('Failed to fetch'), starting, starting, ticket]);
    let told = 0;
    await w.c.join(() => told++);
    expect([w.asked(), told, w.waits]).toEqual([4, 1, [2000, 2000, 2000]]);
  });

  it('a refusal that does not pass is told at once; a server that stays asleep is never given up on', async () => {
    const no = joining([() => new Response(JSON.stringify({ ok: false, error: 'key' }), { status: 401 })]);
    await expect(no.c.join()).rejects.toThrow('key');
    expect([no.asked(), no.waits]).toEqual([1, []]);
    const slow = joining([...Array.from({ length: 100 }, () => starting), ticket]);
    slow.c.view.clock = () => slow.waits.reduce((a, b) => a + b, 0) / 1000;
    const told: string[] = [];
    await slow.c.join((why) => told.push(why));
    expect(slow.asked()).toBe(101); // (every 2 s for two minutes, then every 30 s: 20 minutes more)
    expect(slow.waits).toEqual([...Array(60).fill(2000), ...Array(40).fill(30_000)]);
    expect(told).toEqual(['restart', 'long']);
    expect(BYE_TEXT.starting).toMatch(/waking up/);
  });
});

describe('the page between its game and those who listen to it', () => {
  it('hears nothing of what the server says while it holds, then in order; of a lost socket nothing, the new one\'s words from its start', async () => {
    const w = await playing();
    const heard: string[] = [];
    w.c.view.apply = (m: { t: string }) => void heard.push(m.t);
    const stops: string[] = [];
    w.c.onStop = (r) => stops.push(r);
    const say = (ws: FakeSocket, t: string, d: unknown = {}) => ws.onmessage!({ data: JSON.stringify({ t, d }) });
    w.c.hold();
    say(w.ws, 'a');
    say(w.ws, 'b');
    w.ws.onclose!();
    w.later[0]();
    await settle();
    w.c.hold(); // (twice is once)
    say(FakeSocket.all[1], 'snap');
    expect([heard, w.c.live]).toEqual([[], false]);
    w.c.release();
    expect([heard, w.c.live]).toEqual([['snap'], true]); // ('a' and 'b' went with their socket)
    say(FakeSocket.all[1], 'c');
    w.c.hold();
    say(FakeSocket.all[1], 'bye', { reason: 'full' });
    expect(stops).toEqual([]);
    w.c.release();
    expect([heard, stops]).toEqual([['snap', 'c', 'bye'], ['full']]);
    w.c.release();
    expect(heard.length).toBe(3);
  });
});
