// S1.3: the client's server mode (src/net/server.ts) with a fake page, storage and fetch. The GitHub Pages build has
// no tag: nothing may run there. In server mode the key leaves the address, and saves follow the rev/timestamp rules.
import { describe, expect, it } from 'vitest';
import { connectServer, KEY_STORE, PUT_GAP_MS, SYNC_STORE, type NetEnv } from '../src/net/server';
import { newGame, saveJson } from '../src/game/save';

const KEY = 'hm1_' + 'a'.repeat(43);

interface Fake {
  env: NetEnv;
  calls: { url: string; method: string; key: string; body?: any }[];
  store: Map<string, string>;
  urls: string[];
  timers: (() => void)[];
  clock: { t: number };
  /** The answers, in order: a status and a body, or 'down' (network error). */
  replies: ({ status: number; body: unknown } | 'down')[];
  touched: string[];
}

function fake(o: { meta?: boolean; hash?: string; search?: string; store?: Record<string, string> } = {}): Fake {
  const f: Fake = { calls: [], store: new Map(Object.entries(o.store ?? {})), urls: [], timers: [], clock: { t: 1_000_000 }, replies: [], touched: [] } as unknown as Fake;
  f.env = {
    hasMeta: () => o.meta ?? true,
    location: { pathname: '/', search: o.search ?? '', hash: o.hash ?? '' },
    replaceUrl: (u) => f.urls.push(u),
    storage: {
      getItem: (k) => (f.touched.push(k), f.store.get(k) ?? null),
      setItem: (k, v) => (f.touched.push(k), void f.store.set(k, v)),
      removeItem: (k) => (f.touched.push(k), void f.store.delete(k)),
    },
    fetch: async (url, init) => {
      const h = init.headers as Record<string, string>;
      f.calls.push({ url, method: init.method ?? 'GET', key: h['X-HM-Key'], body: init.body ? JSON.parse(init.body as string) : undefined });
      const r = f.replies.shift() ?? 'down';
      if (r === 'down') throw new TypeError('Failed to fetch');
      return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'Content-Type': 'application/json' } });
    },
    now: () => f.clock.t,
    setTimeout: (fn) => void f.timers.push(fn),
  };
  return f;
}
const flush = () => new Promise((r) => setTimeout(r, 0));
const state = (name: string, savedAt: number, time = 100) => Object.assign(newGame(name, 1), { savedAt, time });

describe('client server mode (S1.3)', () => {
  it('the GitHub Pages build (no tag) stays solo: no request, no storage, the address untouched', () => {
    const f = fake({ meta: false, hash: '#k=' + KEY });
    expect(connectServer(f.env)).toBeNull();
    expect(f.calls).toEqual([]);
    expect(f.touched).toEqual([]);
    expect(f.urls).toEqual([]);
    // ?solo forces solo on the server's own address
    expect(connectServer(fake({ search: '?solo' }).env)).toBeNull();
  });

  it('moves the #k= key into storage and strips it from the address', () => {
    const f = fake({ hash: '#k=' + KEY, search: '?2d' });
    const link = connectServer(f.env)!;
    expect(link.key).toBe(KEY);
    expect(f.store.get(KEY_STORE)).toBe(KEY);
    expect(f.urls).toEqual(['/?2d']);
    // a later load without the fragment uses the stored key
    expect(connectServer(fake({ store: { [KEY_STORE]: KEY } }).env)!.key).toBe(KEY);
    // a malformed key is stripped too, never stored; other fragment parts stay
    const bad = fake({ hash: '#x=1&k=nope' });
    expect(connectServer(bad.env)!.key).toBeNull();
    expect(bad.store.has(KEY_STORE)).toBe(false);
    expect(bad.urls).toEqual(['/#x=1']);
  });

  it('round trip: a new character is sent with baseRev null, then on the rev the server returns', async () => {
    const f = fake({ store: { [KEY_STORE]: KEY } });
    const link = connectServer(f.env)!;
    f.replies.push({ status: 200, body: { ok: true, rev: null, savedAt: null, packed: null } });
    expect(await link.load(null)).toBeNull();
    expect(f.calls[0]).toMatchObject({ url: '/api/save', method: 'GET', key: KEY });
    const s = state('Rowan', 5000, 10);
    f.replies.push({ status: 200, body: { ok: true, rev: 1 } });
    link.push(saveJson(s), s.savedAt, s.time);
    await flush();
    expect(f.calls[1].method).toBe('PUT');
    expect(f.calls[1].body).toMatchObject({ baseRev: null, savedAt: 5000 });
    expect(JSON.parse(f.calls[1].body.packed).player.name).toBe('Rowan');
    expect(link.rev).toBe(1);
    expect(JSON.parse(f.store.get(SYNC_STORE)!)).toEqual({ rev: 1 });
    // the next save waits for the 10 s gap, and only the newest copy goes
    link.push('{"a":1}', 6000, 11);
    link.push('{"a":2}', 7000, 12);
    await flush();
    expect(f.calls.length).toBe(2);
    expect(f.timers.length).toBe(1);
    f.clock.t += PUT_GAP_MS;
    f.replies.push({ status: 200, body: { ok: true, rev: 2 } });
    f.timers.shift()!();
    await flush();
    expect(f.calls[2].body).toEqual({ baseRev: 1, savedAt: 7000, packed: '{"a":2}' });
    // a tab whose game did not run since (same world time) sends nothing
    f.clock.t += PUT_GAP_MS;
    link.push('{"a":2}', 8000, 12);
    await flush();
    expect(f.calls.length).toBe(3);
    // the local copy records the rev it descends from
    expect(JSON.parse(f.store.get(SYNC_STORE)!)).toEqual({ rev: 2 });
  });

  it('picks the copy to load: server rev first, then the newest savedAt within the same rev', async () => {
    const remote = state('Server', 9000);
    const reply = { status: 200, body: { ok: true, rev: 4, savedAt: 9000, packed: saveJson(remote) } };
    // same rev, this device saved later (its last copy never reached the server): keep this device's
    let f = fake({ store: { [KEY_STORE]: KEY, [SYNC_STORE]: '{"rev":4}' } });
    f.replies.push(reply);
    let link = connectServer(f.env)!;
    expect((await link.load(state('Local', 9500)))!.player.name).toBe('Local');
    expect(link.rev).toBe(4);
    // an older rev: another device saved since, the server's copy wins (with a notice when this one looked newer)
    f = fake({ store: { [KEY_STORE]: KEY, [SYNC_STORE]: '{"rev":2}' } });
    f.replies.push(reply);
    link = connectServer(f.env)!;
    const notes: string[] = [];
    link.onNotice((t) => notes.push(t));
    expect((await link.load(state('Local', 9500)))!.player.name).toBe('Server');
    expect(notes.length).toBe(1);
    // the server unreachable: this device's copy, and a notice
    f = fake({ store: { [KEY_STORE]: KEY } });
    link = connectServer(f.env)!;
    expect((await link.load(state('Local', 1)))!.player.name).toBe('Local');
    const later: string[] = [];
    link.onNotice((t) => later.push(t)); // notices raised before the UI existed are delivered then
    expect(later).toEqual(['The server is unreachable: playing from this device for now.']);
    // after Delete character: a new character even though the server still holds the old one
    f = fake({ store: { [KEY_STORE]: KEY, [SYNC_STORE]: '{"rev":4,"wiped":true}' } });
    f.replies.push(reply);
    link = connectServer(f.env)!;
    expect(await link.load(state('Local', 1))).toBeNull();
    expect(link.rev).toBe(4);
  });

  it('a late response cannot undo a delete or overwrite a newer sync marker', async () => {
    for (const marker of [{ rev: null, wiped: true }, { rev: 9 }]) {
      const f = fake({ store: { [KEY_STORE]: KEY } });
      const link = connectServer(f.env)!;
      f.replies.push({ status: 200, body: { rev: 1 } });
      link.push('{}', 1234, 1);
      f.store.set(SYNC_STORE, JSON.stringify(marker));
      await flush();
      expect(JSON.parse(f.store.get(SYNC_STORE)!)).toEqual(marker);
    }
  });

  it('does not overwrite an unreadable remote copy with the automatic local fallback', async () => {
    const f = fake({ store: { [KEY_STORE]: KEY } });
    const link = connectServer(f.env)!;
    const local = state('Local', 1);
    f.replies.push({ status: 200, body: { rev: 3, savedAt: 4, packed: '{}' } });
    expect(await link.load(local)).toBe(local);
    link.push(saveJson(local), 5, 1);
    await flush();
    expect(link.active).toBe(false);
    expect(f.calls.map(c => c.method)).toEqual(['GET']);
    expect(JSON.parse(f.store.get(SYNC_STORE)!)).toEqual({ rev: null });
  });

  it('a 409 while playing stops sending, keeps the server copy, and says so (again every minute)', async () => {
    const f = fake({ store: { [KEY_STORE]: KEY, [SYNC_STORE]: '{"rev":3}' } });
    const link = connectServer(f.env)!;
    const notes: string[] = [];
    link.onNotice((t) => notes.push(t));
    f.replies.push({ status: 200, body: { ok: true, rev: null, savedAt: null, packed: null } });
    await link.load(null);
    link.rev = 3;
    f.replies.push({ status: 409, body: { ok: false, error: 'conflict', rev: 5, savedAt: 1 } });
    link.push('{"x":1}', 100, 1);
    await flush();
    expect(link.active).toBe(false);
    expect(notes).toEqual(['This game was saved on another device. Reload to continue from the newest save.']);
    // the local copy keeps saving with the old lineage: the next load takes the server's newer rev
    link.push('{"x":2}', 200, 2);
    await flush();
    expect(f.calls.filter((c) => c.method === 'PUT').length).toBe(1);
    expect(JSON.parse(f.store.get(SYNC_STORE)!).rev).toBe(3);
    f.clock.t += 60_000;
    link.push('{"x":3}', 300, 3);
    expect(notes.length).toBe(2);
  });

  it('sends a report to the server (S1.4): the encoded block only, with the key', async () => {
    const f = fake({ store: { [KEY_STORE]: KEY } });
    const link = connectServer(f.env)!;
    f.replies.push({ status: 202, body: { ok: true, id: 'r_1' } }, { status: 429, body: {} }, 'down');
    expect(await link.report('HMR1:abc=')).toBe(true);
    expect(f.calls[0]).toEqual({ url: '/api/report', method: 'POST', key: KEY, body: { kind: 'player-report', data: 'HMR1:abc=' } });
    expect(await link.report('HMR1:abc=')).toBe(false);
    expect(await link.report('HMR1:abc=')).toBe(false);
    // no key: nothing is sent
    const solo = connectServer(fake().env)!;
    expect(await solo.report('HMR1:x')).toBe(false);
  });

  it('a bad key (401) keeps the game on this device only', async () => {
    const f = fake({ store: { [KEY_STORE]: KEY } });
    const link = connectServer(f.env)!;
    f.replies.push({ status: 401, body: { ok: false, error: 'unauthorized' } });
    const local = state('Local', 1);
    expect(await link.load(local)).toBe(local);
    expect(link.active).toBe(false);
    link.push('{}', 2, 2);
    await flush();
    expect(f.calls.length).toBe(1);
  });
});
