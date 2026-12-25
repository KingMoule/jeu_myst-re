// The home server stops, updates and starts again while pages are open: they say so, come back by themselves, and open the
// server's build when it is another one (src/net/realmclient.ts, newbuild.ts). A socket, a store and a clock of the test's own.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AWAY_TEXT, BYE_TEXT, NEW_BUILD } from '../src/net/bye';
import { AGAIN_MS, GONE_MS, LEFT_STORE, LOOK_MS, NewBuild, READ_MS, TYPING_MS, browserNewBuild, otherBuild } from '../src/net/newbuild';
import { TYPED_STORE, keepTyped, takeTyped } from '../src/net/typed';
import { LONG_S, RETRY_LONG_S, RETRY_S, RealmClient, type Away } from '../src/net/realmclient';

class FakeSocket {
  closed = 0;
  readyState = 1;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  send() {}
  close() {
    this.closed++;
  }
  hear(t: string, d: unknown = {}) {
    this.onmessage?.({ data: JSON.stringify({ t, d }) });
  }
  end() {
    this.readyState = 3;
    this.onclose?.();
  }
}
const settle = async () => {
  for (let k = 0; k < 4; k++) await new Promise((ok) => setTimeout(ok, 0));
};

/** A page that plays, on a server that is `up`, `down` or `starting`. */
async function page() {
  const all: FakeSocket[] = [];
  const waits: number[] = [];
  let next: (() => void) | null = null;
  const server = { is: 'up' as 'up' | 'down' | 'starting' };
  const c = new RealmClient(
    {
      api: async () => {
        if (server.is === 'down') throw new TypeError('Failed to fetch');
        return server.is === 'starting' ? new Response('{"ok":false,"error":"starting"}', { status: 503 }) : new Response('{"ok":true,"ticket":"t"}');
      },
      wsUrl: () => 'ws://x',
      WebSocket: class extends FakeSocket {
        constructor() {
          super();
          all.push(this);
        }
      } as unknown as typeof WebSocket,
      setTimeout: (fn, ms) => (waits.push(ms / 1000), (next = fn)),
    },
    'b',
  );
  c.view.apply = () => {};
  const told: string[] = [];
  const first = c.connect();
  await settle();
  all[0].hear('snap');
  await first;
  c.onLink = (up) => told.push(up ? 'up' : 'lost');
  c.onAway = (why: Away) => told.push(why);
  c.onStop = (r) => told.push(`stop ${r}`);
  /** The next try. */
  const again = async () => {
    const f = next;
    next = null;
    f?.();
    await settle();
  };
  return { c, all, waits, told, server, again, waiting: () => next !== null };
}

describe('a server that stops and comes back', () => {
  it('its last word is not the end: said as a restart, tried until it is up, back with the next snapshot', async () => {
    const w = await page();
    w.server.is = 'down';
    w.all[0].hear('bye', { reason: 'closing' });
    w.all[0].end();
    expect(w.told).toEqual(['lost', 'restart']);
    await w.again();
    w.server.is = 'starting';
    await w.again();
    w.server.is = 'up';
    await w.again();
    expect(w.all.length).toBe(2);
    w.all[1].hear('snap');
    expect([w.told, w.c.live, w.waiting()]).toEqual([['lost', 'restart', 'up'], true, false]);
    // the next restart is said again
    w.all[1].hear('bye', { reason: 'closing' });
    w.all[1].end();
    expect(w.told.slice(3)).toEqual(['lost', 'restart']);
  });
  it('a crash says no word: the page learns of the restart from the realm that still starts', async () => {
    const w = await page();
    w.server.is = 'starting';
    w.all[0].end();
    expect(w.told).toEqual(['lost']);
    await w.again();
    await w.again();
    expect(w.told).toEqual(['lost', 'restart']);
  });
  it('ten minutes away, or for ever: every few seconds at first, then every half minute, said once, never given up', async () => {
    const w = await page();
    w.server.is = 'down';
    w.all[0].hear('bye', { reason: 'closing' });
    w.all[0].end();
    for (let k = 0; k < 50; k++) await w.again();
    expect(w.told).toEqual(['lost', 'restart', 'long']);
    let sum = 0;
    for (const s of w.waits) {
      expect(s).toBeLessThanOrEqual(sum < LONG_S ? RETRY_S : RETRY_LONG_S);
      sum += s;
    }
    expect([sum > 600, w.waits.at(-1), w.waiting()]).toEqual([true, RETRY_LONG_S, true]);
    w.server.is = 'up';
    await w.again();
    w.all[1].hear('snap');
    expect(w.told.at(-1)).toBe('up');
  });
  it('a server that stops again while the page joins (its socket not closed yet): tried again', async () => {
    for (const reason of ['closing', 'starting', 'error']) {
      const w = await page();
      w.all[0].end();
      await w.again();
      w.all[1].hear('bye', { reason });
      await settle();
      expect([reason, w.waiting(), w.all[1].closed]).toEqual([reason, true, 1]);
      w.all[1].end();
      await settle();
      expect(w.waits.length).toBe(2); // (once, not twice)
      await w.again();
      w.all[2].hear('snap');
      expect(w.c.live).toBe(true);
    }
  });
  it('another build, a character that is gone and a tab that took over end the trying', async () => {
    for (const [d, stop] of [[{ reason: 'update' }, 'update'], [{ reason: 'proto' }, 'proto'], [{ reason: 'name', why: 'short' }, 'name'], [{ reason: 'elsewhere' }, 'elsewhere']] as const) {
      const w = await page();
      w.all[0].end();
      await w.again();
      w.all[1].hear('bye', d);
      w.all[1].end();
      await settle();
      expect([w.told, w.waiting()]).toEqual([['lost', `stop ${stop}`], false]);
    }
  });
  it('has words for each', () => {
    for (const t of [AWAY_TEXT.restart, AWAY_TEXT.long, NEW_BUILD, BYE_TEXT.update, BYE_TEXT.proto]) expect(t).toMatch(/^The realm|^A new version/);
    expect(['update', 'proto', 'closing', 'elsewhere', 'full'].filter(otherBuild)).toEqual(['update', 'proto']);
  });
});

describe('a page that is still loading when the server stops', () => {
  /** A page that has not joined, on a clock that moves with its waits. */
  function loading(answer: () => Promise<Response>) {
    let t = 0;
    let sockets = 0;
    const waits: number[] = [];
    const c = new RealmClient(
      {
        api: answer,
        wsUrl: () => 'ws://x',
        WebSocket: class extends FakeSocket {
          constructor() {
            super();
            sockets++;
            setTimeout(() => this.hear('snap'), 0);
          }
        } as unknown as typeof WebSocket,
        setTimeout: (fn, ms) => (waits.push(ms / 1000), (t += ms / 1000), setTimeout(fn, 0)),
      },
      'b',
    );
    c.view.apply = () => {};
    c.view.clock = () => t;
    return { c, waits, sockets: () => sockets, at: () => t };
  }
  it('half an hour away: every 2 s at first, then every half minute, each said once, and in when it is back', async () => {
    const w = loading(async () => {
      if (w.at() > 1800) return new Response('{"ok":true,"ticket":"t"}');
      // (no server at all, then what stands before it answers with a page, then the realm starts)
      if (w.at() < 600) throw new TypeError('Failed to fetch');
      return w.at() < 1500 ? new Response('<html>Bad gateway</html>', { status: 502 }) : new Response('{"ok":false,"error":"starting"}', { status: 503 });
    });
    const told: string[] = [];
    await w.c.join((why?: Away) => void told.push(String(why)));
    expect([told, w.sockets(), w.c.live]).toEqual([['restart', 'long'], 1, true]);
    expect([w.waits[0], w.waits.at(-1)]).toEqual([2, RETRY_LONG_S]);
    expect(w.waits.filter((s) => s < RETRY_LONG_S).length * 2).toBe(LONG_S);
  });
  it('a key that no longer works is not asked again', async () => {
    const w = loading(async () => new Response('{"ok":false,"error":"unauthorized"}', { status: 401 }));
    await expect(w.c.join()).rejects.toThrow('unauthorized');
    expect(w.waits).toEqual([]);
  });
});

/** A browser tab: its store outlives its pages. `served`: the build the server's page carries. */
function tab(served: string) {
  const kept = new Map<string, string>();
  const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  const t = { served, build: served, reloads: 0, typing: false, up: true, waits: [] as number[], next: null as (() => void) | null, kept, page: null as unknown as NewBuild };
  const open = () => {
    t.build = t.served;
    t.page = new NewBuild(
      {
        store,
        typing: () => t.typing,
        answers: async () => t.up,
        reload: () => (t.reloads++, open()),
        setTimeout: (fn, ms) => (t.waits.push(ms), (t.next = fn)),
      },
      t.build,
    );
  };
  open();
  const pass = async (n = 1) => {
    for (; n > 0; n--) {
      const f = t.next;
      t.next = null;
      f?.();
      await settle();
    }
  };
  return Object.assign(t, { pass });
}

describe('the server runs another build', () => {
  it('the page opens it once, after a moment, and a joined page starts afresh', async () => {
    const t = tab('1');
    t.served = '2';
    expect([t.page.go(), t.page.go(), t.reloads, t.waits]).toEqual([true, true, 0, [READ_MS]]);
    await t.pass();
    expect([t.reloads, t.build, t.waits.length]).toEqual([1, '2', 1]);
    t.page.joined();
    expect(t.kept.has(LEFT_STORE)).toBe(false);
    // rolled back later: the older one is opened as well
    t.served = '1';
    expect(t.page.go()).toBe(true);
    await t.pass();
    expect([t.reloads, t.build]).toEqual([2, '1']);
  });
  it('waits for a line being typed, and for a server that went away again', async () => {
    const t = tab('1');
    t.typing = true;
    t.page.go();
    await t.pass(5);
    expect([t.reloads, t.waits.at(-1)]).toEqual([0, LOOK_MS]);
    t.typing = t.up = false;
    await t.pass(3);
    expect([t.reloads, t.waits.at(-1)]).toEqual([0, GONE_MS]);
    t.up = true;
    await t.pass();
    expect(t.reloads).toBe(1);
  });
  it('never in a loop: a page that comes back as it was, or two builds in turn, are left to the player', async () => {
    const t = tab('1'); // (the server says "another build", its page is still this one)
    for (let k = 0; k < 10 && t.page.go(); k++) await t.pass();
    expect(t.reloads).toBe(1);
    const u = tab('1');
    for (let k = 0; k < 10; k++) {
      u.served = u.build === '1' ? '2' : '1';
      if (!u.page.go()) break;
      await u.pass();
    }
    expect(u.reloads).toBe(2);
  });
  it('without a store of its own the page does not reload by itself', () => {
    const p = new NewBuild({ store: null, typing: () => false, answers: async () => true, reload: () => expect.fail('reloaded'), setTimeout: () => expect.fail('waits') }, '1');
    expect(p.go()).toBe(false);
  });
});

describe('a page whose own code did not all come', () => {
  it('is opened again once the server answers, asked every half minute, with no mark left', async () => {
    const t = tab('1');
    t.up = false;
    t.page.again();
    t.page.again();
    await t.pass(8);
    expect([t.reloads, new Set(t.waits), t.waits.length]).toEqual([0, new Set([AGAIN_MS]), 9]);
    t.up = true;
    await t.pass();
    expect([t.reloads, t.kept.has(LEFT_STORE)]).toEqual([1, false]);
  });
});

describe('what is typed when the page opens another build', () => {
  /** A page with its boxes, as browserNewBuild sees it. */
  function real(blocked = false) {
    vi.useFakeTimers();
    const kept = new Map<string, string>();
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
    const box = (value = '') => ({ value, isConnected: true, matches: () => true });
    const boxes: Record<string, ReturnType<typeof box> | undefined> = { '#chatin': box() };
    let input: (e: unknown) => void = () => {};
    const body = { matches: () => false };
    const doc = { activeElement: body as unknown, addEventListener: (_: string, fn: typeof input) => void (input = fn), querySelector: (s: string) => boxes[s] ?? null };
    const reload = vi.fn();
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', {
      get sessionStorage() {
        if (blocked) throw new Error('blocked');
        return store;
      },
    });
    vi.stubGlobal('location', { reload });
    vi.stubGlobal('fetch', async () => new Response('{}'));
    const page = browserNewBuild('1');
    const type = (sel: string, text: string) => {
      const el = (boxes[sel] ??= box());
      el.value = text;
      doc.activeElement = el;
      input({ target: el });
    };
    return { page, boxes, box, store, kept, reload, type, leave: () => void (doc.activeElement = body), pass: (ms: number) => vi.advanceTimersByTimeAsync(ms) };
  }
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('a line left in a box that lost the focus holds it as well, for as long as one being typed, then goes with the page', async () => {
    const w = real();
    w.type('#chatin', 'meet me at the well');
    w.leave();
    w.page.go();
    await w.pass(TYPING_MS - 1000);
    expect(w.reload).not.toHaveBeenCalled();
    await w.pass(3000);
    expect(w.reload).toHaveBeenCalledTimes(1);
    expect(takeTyped(w.store)).toEqual({ chat: 'meet me at the well' });
    expect(takeTyped(w.store)).toEqual({}); // (once)
  });
  it('a line that was sent, or a window that was closed, holds nothing', async () => {
    const w = real();
    w.type('#rtext', 'a report');
    w.boxes['#rtext']!.isConnected = false;
    delete w.boxes['#rtext'];
    w.type('#chatin', 'hello');
    w.boxes['#chatin']!.value = '';
    w.page.go();
    await w.pass(READ_MS + 100);
    expect([w.reload.mock.calls.length, w.kept.has(TYPED_STORE)]).toEqual([1, false]);
  });
  it('an open report goes with its kind, however long ago it was typed', async () => {
    const w = real();
    w.type('#rtext', 'The door\nis stuck.');
    w.boxes['input[name="rkind"]:checked'] = w.box('idea');
    w.leave();
    await w.pass(TYPING_MS * 4);
    w.page.go();
    await w.pass(READ_MS + 100);
    expect(w.reload).toHaveBeenCalledTimes(1);
    expect(takeTyped(w.store)).toEqual({ report: { kind: 'idea', text: 'The door\nis stuck.' } });
  });
  it('an invite key is never written, nor is a broken store trusted', () => {
    const { store, kept } = real();
    const key = `hm1_${'aB3_-'.repeat(9)}`.slice(0, 47);
    keepTyped(store, { chat: `my link is #k=${key}`, report: { kind: 'bug', text: `${key} does not work` } });
    expect([...kept.values()].join()).not.toMatch(/hm1_|aB3/);
    expect(takeTyped(store)).toEqual({ chat: 'my link is #k=', report: { kind: 'bug', text: ' does not work' } });
    for (const v of ['{', 'null', '3', '{"chat":7,"report":"x"}', '{"report":{"kind":"?","text":["a"]}}']) {
      kept.set(TYPED_STORE, v);
      expect([v, takeTyped(store), kept.size]).toEqual([v, {}, 0]);
    }
  });
  it('without a store nothing breaks: the page stays, for the player to reload', async () => {
    const w = real(true);
    w.type('#chatin', 'hello');
    expect(w.page.go()).toBe(false);
    keepTyped(null, { chat: 'hello' });
    expect(takeTyped(null)).toEqual({});
    const full = { getItem: () => null, setItem: () => { throw new Error('full'); }, removeItem: () => {} };
    expect(() => keepTyped(full, { chat: 'hello' })).not.toThrow();
  });
});
