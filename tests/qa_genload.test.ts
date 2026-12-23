// QA of "Opening the realm no longer stops the page": the save's one text against the old way over 200 random states, the
// bytes on the disk included; a save broken at every step; the page's worker, link and world by every path.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { MATERIALS } from '../src/data/items';
import { saveJson } from '../src/game/save';
import { RealmClient } from '../src/net/realmclient';
import { inSlices } from '../src/render/breathe';
import { RealmDawn } from '../src/render/realmdawn';
import { BRYN, WICK, as, layOut, open, v1 } from './s36-kit';

const dirs: string[] = [];
const folder = () => (dirs.push(mkdtempSync(join(tmpdir(), 'hm-qagen-'))), dirs[dirs.length - 1]);
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const onDisk = (dir: string) => gunzipSync(readFileSync(join(dir, 'realms', 'realm2', 'state.json.gz'))).toString('utf8');

/** The realm's document as main wrote it (v0.217.0 server/realm.ts `realmDoc`, `writeAll`). */
function oldDoc(host: any): Record<string, unknown> {
  const g = host.game;
  const world = JSON.parse(saveJson(g.s)) as Record<string, unknown>;
  delete world.player;
  delete world.camps;
  return { v: 2, id: host.id, seed: host.config.seed >>> 0, genVersion: undefined, next: undefined, plan: host.big.plan.state(), timers: host.world.savedTimers(g.s.camps, g.now), rng: g.r.state, world };
}

const ODD = ['é"\\\n\u2028\u2029', '\ud800 alone', '},"world":{', '","seq":0,"carry":{', '\u0000\u001f', '__proto__', '😀', '</script>'];
const NUMS = [-0, NaN, Infinity, -Infinity, 1e21, 1e-7, 0.1 + 0.2, Number.MAX_SAFE_INTEGER, 5e-324];

describe('the save pass', () => {
  it('200 random states: the file is the old way\'s, byte for byte', async () => {
    const dir = folder();
    await layOut(dir, v1());
    let t = 1_800_000_000_000;
    const o = await open(dir, {}, { now: () => t });
    const h = o.host as any;
    await o.host.join(WICK);
    await o.host.join(BRYN);
    const r = new RNG(77);
    const g = o.host.game;
    const texts = new Set<string>();
    for (let k = 0; k < 200; k++) {
      t += 1000;
      for (let i = r.int(0, 6); i > 0; i--) h.tick?.();
      const s = g.s as any;
      const a = s.agents[r.int(0, Math.max(0, s.agents.length - 1))];
      if (a) {
        a.beliefs[MATERIALS[r.int(0, MATERIALS.length - 1)].id] = r.pick(NUMS);
        a.qa = { [r.pick(ODD)]: r.pick(ODD), 7: 1, 3: undefined, n: r.pick(NUMS), l: [undefined, r.pick(NUMS)] };
      }
      s.qa = { [r.pick(ODD)]: r.pick(NUMS), 12: r.pick(ODD), 2: [r.pick(ODD)] };
      s['9' + r.int(0, 5)] = r.pick(ODD); // (a number for a key: it goes first in the copy and in the text)
      if (k % 7 === 0) delete s.history;
      as(o.host, r.pick([WICK, BRYN]), (gg) => void ((gg.p.gold += r.int(0, 50)), ((gg.p as any).qa = r.pick(ODD))));
      // what the old way writes at this very moment
      const seen: { was?: string } = {};
      const carryOf = h.seats.carry.bind(h.seats);
      h.seats.carry = (f: any) => {
        const carry = carryOf(f);
        const { v, genVersion, next } = JSON.parse(h.realmText({}));
        const was = { ...oldDoc(h), v, genVersion, next, seq: h.seq, carry };
        seen.was = JSON.stringify(was);
        return carry;
      };
      const p = o.host.save('qa');
      h.seats.carry = carryOf;
      // the realm goes on while the bytes are packed: nothing of it may reach the file
      s.qa = 'later';
      g.r.state = (g.r.state + 1) >>> 0;
      await p;
      const text = onDisk(dir);
      const head = /^\{"format":1,"rev":\d+,"savedAt":\d+,"doc":/.exec(text)![0];
      expect(text.slice(head.length, -1) === seen.was, `state ${k}`).toBe(true);
      texts.add(text);
    }
    expect(texts.size).toBe(200);
    await o.close();
  }, 300_000);

  it('broken at every step (a kill, a full disk): the last good save or the new one is read, whole, and the next save works', async () => {
    for (const step of ['temp-written', 'version-copied', 'renamed'] as const) {
      const dir = folder();
      await layOut(dir, v1());
      let bad = false;
      const o = await open(dir, {}, { failAt: (s, name) => { if (bad && s === step && name.endsWith('/state')) throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }); } });
      await o.host.join(WICK);
      await o.host.save('good');
      const good = onDisk(dir);
      as(o.host, WICK, (g) => void (g.p.gold += 1234));
      bad = true;
      await expect(o.host.save('bad')).rejects.toThrow('ENOSPC');
      const left = onDisk(dir);
      if (step !== 'renamed') expect(left).toBe(good);
      expect(() => JSON.parse(left)).not.toThrow();
      bad = false;
      // a stop in the middle of a save
      const p = o.host.save('mid');
      const c = o.host.close();
      await Promise.all([p, c]);
      await o.storage.close();
      const again = await open(dir);
      await again.host.join(WICK);
      expect(as(again.host, WICK, (g) => g.p.gold)).toBe(JSON.parse(onDisk(dir)).doc.carry?.[WICK]?.character.gold ?? as(again.host, WICK, (g) => g.p.gold));
      expect(again.errors).toEqual([]);
      await again.close();
    }
  }, 120_000);
});

describe('the page\'s link while it is held', () => {
  class Sock {
    static all: Sock[] = [];
    readyState = 1;
    onopen: (() => void) | null = null;
    onmessage: ((e: { data: string }) => void) | null = null;
    onclose: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor() {
      Sock.all.push(this);
    }
    send() {}
    close() {}
  }
  const joined = async () => {
    Sock.all = [];
    const later: (() => void)[] = [];
    const c = new RealmClient({ api: async () => new Response(JSON.stringify({ ok: true, ticket: 't' })), wsUrl: () => 'ws://x', WebSocket: Sock as unknown as typeof WebSocket, setTimeout: (f) => later.push(f) }, 'b');
    c.view.apply = () => {};
    const first = c.connect();
    await new Promise((ok) => setTimeout(ok, 0));
    const say = (t: string, ws = Sock.all[Sock.all.length - 1]) => ws.onmessage!({ data: JSON.stringify({ t, d: {} }) });
    say('snap');
    await first;
    return { c, say, later };
  };

  it('one word that a listener chokes on does not cost the others, nor the page its start', async () => {
    const { c, say } = await joined();
    const heard: string[] = [];
    c.view.apply = (m: { t: string }) => {
      if (m.t === 'x') throw new Error('a listener broke');
      heard.push(m.t);
    };
    c.hold();
    for (const t of ['a', 'x', 'b']) say(t);
    expect(() => c.release()).not.toThrow();
    expect(heard).toEqual(['a', 'b']);
  });

  it('the last word of the server, then the end of the socket (the same player opened another tab): this page does not come back and take the seat again', async () => {
    const { c, say, later } = await joined();
    const stops: string[] = [];
    c.onStop = (r) => stops.push(r);
    c.hold();
    Sock.all[0].onmessage!({ data: JSON.stringify({ t: 'bye', d: { reason: 'elsewhere' } }) });
    Sock.all[0].onclose!();
    expect(later.length).toBe(0);
    c.release();
    expect(stops).toEqual(['elsewhere']);
    void say;
  });

  it('a second socket lost as well before the release: the page does not think itself connected', async () => {
    const { c, say, later } = await joined();
    c.hold();
    Sock.all[0].onclose!();
    later.shift()!();
    await new Promise((ok) => setTimeout(ok, 0));
    say('snap');
    Sock.all[1].onclose!();
    await new Promise((ok) => setTimeout(ok, 0));
    expect(c.ws).toBe(null);
    c.release();
    expect(c.live).toBe(false);
    expect(later.length).toBe(1); // (it tries again)
  });

  it('what a lost socket said is not heard; the next one\'s is, in order, none twice', async () => {
    const { c, say, later } = await joined();
    const heard: string[] = [];
    c.view.apply = (m: { t: string }) => void heard.push(m.t);
    c.hold();
    for (const t of ['a', 'b']) say(t);
    Sock.all[0].onclose!();
    later.shift()!();
    await new Promise((ok) => setTimeout(ok, 0));
    for (const t of ['snap', 'c', 'd']) say(t);
    c.release();
    expect(heard).toEqual(['snap', 'c', 'd']);
    expect(c.live).toBe(true);
  });
});

describe('a hidden page', () => {
  afterEach(() => (vi.unstubAllGlobals(), vi.useRealTimers()));

  it('waits on no timer, and still takes its turn where a step waits for something', async () => {
    vi.stubGlobal('document', { hidden: true });
    vi.useFakeTimers(); // (none is ever run: a wait on one would never end)
    let there = false;
    let turns = 0;
    let done = false;
    await inSlices(
      (function* () {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => ((there = true), port1.close());
        port2.postMessage(0);
        for (let i = 0; i < 100; i++) yield;
        while (!there && turns < 10_000) (turns++, yield true);
        done = true;
      })(),
    );
    expect([there, done, vi.getTimerCount()]).toEqual([true, true, 0]);
    expect(turns).toBeLessThan(10_000);
  });
});

describe('the worker of the first world', () => {
  class W {
    static all: W[] = [];
    onmessage: ((e: { data: object }) => void) | null = null;
    onerror: (() => void) | null = null;
    gone = false;
    asked: { t: string; id?: number }[] = [];
    constructor() {
      W.all.push(this);
    }
    postMessage(m: { t: string }) {
      this.asked.push(m);
    }
    terminate() {
      this.gone = true;
    }
  }
  afterEach(() => vi.unstubAllGlobals());

  it('a join refused before the plan is made: the worker is ended, not left behind (main.ts, its catch)', () => {
    vi.stubGlobal('Worker', W);
    const d = new RealmDawn();
    d.leave()?.worker.terminate(); // (what main.ts does)
    expect(W.all[W.all.length - 1].gone).toBe(true);
  });

  it('ended while the page waits on it: the wait is over', async () => {
    vi.stubGlobal('Worker', W);
    const d = new RealmDawn();
    const plan = d.plan();
    expect(d.leave()).toBe(null);
    expect(await plan).toBe(null);
  });

  it('breaking between the plan and its last chunk: those that came are kept, and nobody waits', async () => {
    vi.stubGlobal('Worker', W);
    const d = new RealmDawn();
    const w = W.all[W.all.length - 1];
    const plan = d.plan();
    w.onmessage!({ data: { t: 'core', core: { core: 1 } } });
    w.onmessage!({ data: { t: 'ready', ms: 1 } });
    expect(await plan).toEqual({ core: 1 });
    d.ask([1, 2, 3]);
    const made = d.chunks();
    w.onmessage!({ data: { t: 'full', id: 1, p: { id: 1 } } });
    w.onmessage!({ data: { t: 'error', id: 2, msg: 'x' } });
    expect((await made).map((p) => p.id)).toEqual([1]);
    expect([w.gone, d.leave()]).toEqual([true, null]);
  });
});
