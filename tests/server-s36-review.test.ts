// S3.6a review (docs/design/server-s3.md "Build plan S3.6"): the rules the first tests left open. The realm of an owner's
// test server, as the hosts of v0.188 and v0.190 really wrote it (tests/fixtures/realm-v0188.json and -v0190.json: one
// character, Orla, with an order and a mailbox under `player`); numbers and names over failed joins and restarts; and two
// players over real sockets, one of them hostile or badly connected.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { connect, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, VERSION, type ServerApp } from '../server/app';
import { adminKeyFile } from '../server/auth';
import { defaultConfig } from '../server/config';
import { NameError, type RealmHost } from '../server/realm';
import { OWN_CONTRACTS } from '../server/realmdocs';
import { openStorage } from '../server/storage';
import { countMat } from '../src/game/inventory';
import { mailboxOf } from '../src/game/mail';
import { PROTO } from '../src/game/realm/wire';
import { BRYN, WICK, as, doc, layOut, open, put, v1, wealth } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-s36r-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
const fresh = () => join(root, `d${++n}`);
const read = async (dir: string, names: string[]) => {
  const st = await openStorage({ dataDir: dir, saveVersionsKeep: 2 });
  const out = await Promise.all(names.map(async (x) => (await st.readDoc<any>(doc(x)))?.doc));
  await st.close();
  return out;
};
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

describe('S3.6a: the realm of a test server, as older hosts wrote it', () => {
  const ORLA = 'p_cccccccccc';
  for (const from of ['0188', '0190'])
    it(`v${from}: its one character has all of it, start after start; the files from before stay as they were`, async () => {
      const old = JSON.parse(readFileSync(new URL(`./fixtures/realm-v${from}.json`, import.meta.url), 'utf8'));
      const dir = fresh();
      const st = await openStorage({ dataDir: dir, saveVersionsKeep: 2 });
      await st.writeDoc(doc('state'), old.state);
      if (old.names) await st.writeDoc(doc('names'), old.names);
      await st.writeDoc(doc(`players/${ORLA}`), old.players[ORLA]);
      await st.close();
      const all = wealth({ state: old.state.world, people: [{ character: old.players[ORLA].character, world: {} }] });
      for (let k = 0; k < 4; k++) {
        const o = await open(dir);
        expect(o.host.game.s.market.orders.map((x) => [x.owner, x.price, x.qty])).toEqual([['p:1', 9, 10]]);
        expect(o.host.game.s.market.mailbox.gold).toBe(0);
        // (the first start: nobody comes)
        if (k) {
          const ch = await o.host.join(ORLA);
          expect([ch.name, ch.gold]).toEqual(['Orla', 4711]);
          as(o.host, ORLA, (g) => {
            expect(mailboxOf(g)).toMatchObject({ gold: 33, mats: { hide: 2 } });
            expect(g.actor.mine.realm2!.explored).toBe((old.players[ORLA].explored ?? old.state.world.realm2.explored) as string);
          });
          for (let i = 0; i < 5; i++) o.host.tick();
          for (let i = 0; i < 3; i++) await o.host.save('again');
        }
        expect(o.errors).toEqual([]);
        await o.close();
        const [state, own] = await read(dir, ['state', `players/${ORLA}`]);
        expect(own.n).toBe(1);
        expect(wealth({ state: state.world, people: [own] })).toBe(all);
      }
      const kept = await read(dir, ['v1/state', 'v1/names', `v1/players/${ORLA}`]);
      expect(JSON.stringify(kept)).toBe(JSON.stringify([old.state, old.names ?? undefined, old.players[ORLA]]));
      // a new name gets the next number
      const o = await open(dir, { maxPlayers: 2 });
      await o.host.join(ORLA);
      await o.host.join('p_new', 'Nia');
      expect(o.host.game.roster.map((a) => a.ref)).toEqual(['p:1', 'p:2']);
      await o.close();
    });

  it('what the character got is gone from the realm: no second copy is left to hand out', async () => {
    const dir = fresh();
    await layOut(dir, v1());
    const o = await open(dir);
    const w = (await o.storage.readDoc<any>(doc('state')))!.doc.world;
    expect([w.favor, w.rivalry, w.market.mailbox, w.works.mine, w.outpost.found, w.places.found]).toEqual([undefined, undefined, { gold: 0, mats: {}, items: [] }, {}, [], []]);
    expect([w.tele.p.gold, w.season.keepsakes, w.season.flair]).toEqual([{}, undefined, undefined]);
    expect(OWN_CONTRACTS.filter((k) => k !== 'grand' && w.contracts[k] !== undefined && !(typeof w.contracts[k] === 'object' ? !Object.keys(w.contracts[k]).length : !w.contracts[k]))).toEqual([]);
    // (of the ruins, the days an adventurer was there first)
    expect(Object.keys(w.ruins.d)).toEqual(Object.keys(v1().state.world.ruins.by));
    expect([w.ruins.n, w.ruins.relics, w.ruins.dry]).toEqual([0, 0, 0]);
    await o.close();
    // (no adventurer was: the realm has no ruins to speak of)
    const alone = v1();
    delete alone.state.world.ruins.by;
    const there = fresh();
    await layOut(there, alone);
    const q = await open(there);
    expect((await q.storage.readDoc<any>(doc('state')))!.doc.world.ruins).toBeUndefined();
    await q.close();
  });

  it('the split is on disk before anyone plays', async () => {
    const dir = fresh();
    await layOut(dir, v1());
    const o = await open(dir);
    const state = (await o.storage.readDoc<any>(doc('state')))!.doc;
    expect([state.v, state.world.market.mailbox.gold, (await o.storage.readDoc<any>(doc(`players/${WICK}`)))!.doc.world.mailbox.gold]).toEqual([2, 0, 55]);
    await o.close();
  });

  it('the heir only: everyone else comes up with nothing of the realm’s, also when they come first and after a restart', async () => {
    const dir = fresh();
    await layOut(dir, v1());
    for (let k = 0; k < 3; k++) {
      const o = await open(dir, { maxPlayers: 2 });
      await o.host.join(BRYN);
      as(o.host, BRYN, (g) => expect([g.p.gold, Object.keys(g.actor.mine)]).toEqual([77, ['realm2']]));
      await o.host.join(WICK);
      as(o.host, WICK, (g) => expect([g.p.gold, mailboxOf(g).gold]).toEqual([1234, 55]));
      expect(o.host.game.s.market.orders.filter((x) => x.owner === 'p:2').length).toBe(2);
      await o.close();
    }
  });
});

describe('S3.6a: the newer copy of a character', () => {
  it('their own document wins over an older carried copy (a realm put back from a backup), and the next save is newer than both', async () => {
    const dir = fresh();
    let o = await open(dir);
    await o.host.join('pa', 'Ann');
    await o.close();
    const st = await openStorage({ dataDir: dir, saveVersionsKeep: 2 });
    const own = (await st.readDoc<any>(doc('players/pa')))!.doc;
    await st.writeDoc(doc('players/pa'), { ...own, seq: 50, character: { ...own.character, gold: 999 } });
    await st.close();
    expect((await read(dir, ['state']))[0].carry.pa.character.gold).not.toBe(999);
    o = await open(dir);
    expect((await o.host.join('pa')).gold).toBe(999);
    await o.close();
    const [state, after] = await read(dir, ['state', 'players/pa']);
    expect([state.seq > 50, after.seq > 50, state.carry.pa.character.gold]).toEqual([true, true, 999]);
  });
});

describe('S3.6a: a damaged own world', () => {
  it('the character comes in without the damaged part, and their document as it was is kept aside', async () => {
    const dir = fresh();
    let o = await open(dir);
    await o.host.join('pa', 'Ann');
    as(o.host, 'pa', (g) => (mailboxOf(g).gold = 8));
    await o.close();
    const st = await openStorage({ dataDir: dir, saveVersionsKeep: 2 });
    const own = (await st.readDoc<any>(doc('players/pa')))!.doc;
    const hurt = { ...own, seq: own.seq + 9, world: { ...own.world, places: 'no' } };
    await st.writeDoc(doc('players/pa'), hurt);
    await st.close();
    o = await open(dir);
    await o.host.join('pa');
    expect(as(o.host, 'pa', (g) => mailboxOf(g).gold)).toBe(8);
    expect(o.lines.some((l) => /pa joins without places/.test(l))).toBe(true);
    await o.close();
    expect((await read(dir, ['damaged/pa']))[0]).toEqual(hurt);
  });
});

describe('S3.6a: joins and saves that fail half-way', () => {
  it('what the realm holds for an absent player is still held after a join that failed, and handed over once', async () => {
    const o = await open(fresh());
    const g = o.host.game;
    const purse = (await o.host.join('pa', 'Ann')).gold;
    await o.host.leave('pa');
    g.s.market.away = { 'p:1': { gold: 40, mats: { hide: 2 }, items: [], sales: 1, notes: [] } };
    const add = g.addActor;
    g.addActor = (...a) => {
      add.apply(g, a); // (the mail is handed over in there)
      throw new Error('no');
    };
    await expect(o.host.join('pa')).rejects.toThrow('no');
    expect([o.host.seated('pa'), g.roster.length, g.s.market.away?.['p:1']?.gold]).toEqual([false, 0, 40]);
    g.addActor = add;
    const ch = await o.host.join('pa');
    expect([ch.gold - purse, countMat(ch.inv, 'hide'), g.s.market.away]).toEqual([40, 2, undefined]);
    await o.close();
  });

  it('new things never take the id of one a character brings from a newer document; two new characters share none', async () => {
    const dir = fresh();
    let o = await open(dir, { maxPlayers: 2 });
    const ids = [await o.host.join('pa', 'Ann'), await o.host.join('pb', 'Bob')].flatMap((c) => Object.values(c.equip).map((it) => it?.uid)).filter(Boolean);
    expect(new Set(ids).size).toBe(ids.length);
    await o.close();
    const st = await openStorage({ dataDir: dir, saveVersionsKeep: 2 });
    const own = (await st.readDoc<any>(doc('players/pa')))!.doc;
    own.character.equip.weapon.uid = 'it_zz'; // (base 36, far ahead of the realm's own count)
    await st.writeDoc(doc('players/pa'), { ...own, seq: own.seq + 9 });
    await st.close();
    o = await open(dir);
    await o.host.join('pa');
    expect(o.host.game.s.idSeq).toBeGreaterThan(parseInt('zz', 36));
    await o.close();
  });

  it('a realm that fails while a save waits writes nothing more; one bad document does not keep the others from the disk', async () => {
    const dir = fresh();
    let bad = '';
    const o = await open(dir, { maxPlayers: 2 }, { failAt: (step, name) => { if (bad && step === 'temp-written' && name.endsWith(bad)) throw new Error('disk'); } });
    const [a, b] = [await o.host.join('pa', 'Ann'), await o.host.join('pb', 'Bob')];
    bad = '/pa';
    [a.gold, b.gold] = [501, 502];
    await expect(o.host.save('x')).rejects.toThrow('disk');
    bad = '';
    const gold = async () => (await Promise.all(['pa', 'pb'].map((p) => o.storage.readDoc<any>(doc(`players/${p}`))))).map((d) => d?.doc.character.gold);
    expect(await gold()).toEqual([undefined, 502]);
    const one = o.host.save('one');
    const two = o.host.save('two');
    b.gold = 9;
    o.host.state = 'failed';
    await Promise.all([one, two]);
    expect(await gold()).toEqual([501, 502]);
    await o.close();
    expect((await read(dir, ['state']))[0].carry.pb.character.gold).toBe(502);
  });
});

describe('S3.6a: numbers and names', () => {
  it('a number is never given twice: not after a join that failed, a restart, or a lost or older register', async () => {
    const dir = fresh();
    let o = await open(dir, { maxPlayers: 4 });
    const refOf = async (pid: string, name?: string) => {
      await o.host.join(pid, name);
      return o.host.game.players.get(pid)!.ref;
    };
    expect(await refOf('pa', 'Ann')).toBe('p:1');
    // Bob's join fails once he has a number: it stays his
    const add = o.host.game.addActor;
    o.host.game.addActor = () => {
      throw new Error('no');
    };
    await expect(o.host.join('pb', 'Bob')).rejects.toThrow('no');
    o.host.game.addActor = add;
    expect(o.host.seated('pb')).toBe(false);
    await expect(o.host.join('pc', 'bOB')).rejects.toBeInstanceOf(NameError);
    expect(await refOf('pc', 'Cat')).toBe('p:3');
    await o.close();
    o = await open(dir, { maxPlayers: 4 });
    expect(await refOf('pd', 'Dan')).toBe('p:4');
    expect(await refOf('pb', 'Bob')).toBe('p:2');
    expect(await refOf('pc')).toBe('p:3');
    await o.close();
    // the register is lost: the realm's own document still knows how far the numbers went, and each document its own
    const st = await openStorage({ dataDir: dir, saveVersionsKeep: 2 });
    await st.writeDoc(doc('names'), { v: 2, next: 1, who: {} });
    await st.close();
    o = await open(dir, { maxPlayers: 4 });
    expect(await refOf('pe', 'Eve')).toBe('p:5');
    expect([await refOf('pd'), await refOf('pa')]).toEqual(['p:4', 'p:1']);
    await o.close();
  });

  it('a document whose number the register gives to somebody else gets a new one: never two characters of one ref', async () => {
    const dir = fresh();
    let o = await open(dir, { maxPlayers: 2 });
    await o.host.join('pa', 'Ann');
    await o.close();
    const st = await openStorage({ dataDir: dir, saveVersionsKeep: 2 });
    await st.writeDoc(doc('names'), { v: 2, next: 2, who: { pz: { n: 1, name: 'Zed' } } });
    await st.close();
    o = await open(dir, { maxPlayers: 2 });
    await o.host.join('pz', 'Zed');
    await o.host.join('pa');
    expect(o.host.game.roster.map((a) => a.ref)).toEqual(['p:1', 'p:2']);
    await o.close();
  });

  it('two new characters asking for one name at once: one gets it', async () => {
    const o = await open(fresh(), { maxPlayers: 4 });
    const r = await Promise.allSettled([o.host.join('pa', 'Ann'), o.host.join('pb', 'ANN')]);
    expect(r.map((x) => x.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(o.host.game.roster.length).toBe(1);
    await o.close();
  });
});

describe('S3.6a: two players over sockets', () => {
  let app: ServerApp;
  let host: RealmHost;
  const home = fresh();
  beforeAll(async () => {
    app = await startServer(
      { ...defaultConfig(home, join(home, 'app')), port: 0, folk: 0, buildDir: join(home, 'none'), dataDir: join(home, 'data'), realm: true },
      { log: () => {}, deps: { realm: { warm: 'none', loop: false, maxPlayers: 2, graceMs: 0 } } },
    );
    await app.realmReady;
    host = app.realm!;
  }, 60_000);
  afterAll(() => app?.close());

  const invite = (label: string) =>
    new Promise<{ id: string; key: string }>((ok, no) => {
      const text = JSON.stringify({ label });
      const headers = { 'X-HM-Admin': readFileSync(adminKeyFile(join(home, 'data')), 'utf8').trim(), 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) };
      const req = request({ socketPath: app.adminPath, path: '/api/admin/invites', method: 'POST', headers }, (res) => {
        let t = '';
        res.on('data', (c) => (t += c));
        res.on('end', () => ((j) => ok({ id: j.player.id, key: String(j.link).split('#k=')[1] }))(JSON.parse(t)));
      });
      req.on('error', no);
      req.end(text);
    });
  const ticket = async (key: string) => ((await (await fetch(`${app.url}/api/session`, { method: 'POST', headers: { 'X-HM-Key': key } })).json()) as { ticket: string }).ticket;
  const until = async (what: () => boolean) => {
    for (let k = 0; k < 500 && !what(); k++) await sleep(10);
    expect(what()).toBe(true);
  };
  /** A WebSocket client by hand: `got` holds every message; `raw` its socket. */
  const client = async (key: string, hello: Record<string, unknown>) => {
    const got: any[] = [];
    const t = await ticket(key);
    const ws = new WebSocket(`ws://127.0.0.1:${app.port}/ws?t=${t}`);
    ws.onmessage = (e) => void got.push(JSON.parse(String(e.data)));
    await new Promise((ok) => (ws.onopen = ok));
    const say = (m: unknown) => ws.send(JSON.stringify(m));
    say({ t: 'hello', d: { proto: PROTO, build: VERSION, ...hello } });
    return { ws, got, say, ticket: t, snap: () => until(() => got.some((m) => m.t === 'snap')) };
  };
  /** A device that says hello and then never answers again, not even a close. */
  const silent = async (key: string, name: string) => {
    const s: Socket = connect({ port: app.port, host: '127.0.0.1', allowHalfOpen: true });
    s.on('error', () => {});
    let text = '';
    s.on('data', (d) => (text += d.toString('latin1')));
    s.write(`GET /ws?t=${await ticket(key)} HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`);
    await until(() => text.includes('\r\n\r\n'));
    const body = Buffer.from(JSON.stringify({ t: 'hello', d: { proto: PROTO, build: VERSION, name } }));
    s.write(Buffer.concat([Buffer.from([0x81, 0x80 | body.length, 0, 0, 0, 0]), body])); // (masked with zeros)
    return s;
  };

  it('a socket acts and reads only as the character of its ticket, whatever it says; a ticket works once', async () => {
    const [a, b] = [await invite('a'), await invite('b')];
    const ca = await client(a.key, { name: 'Ann' });
    await ca.snap();
    const cb = await client(b.key, { name: 'Bob', pid: a.id, id: a.id, ref: 'p:1' });
    await cb.snap();
    expect([host.seated(a.id), host.seated(b.id)]).toEqual([true, true]);
    expect(cb.got.find((m) => m.t === 'welcome').d.pid).toBe(b.id);
    for (let i = 0; i < 20; i++) host.tick(); // (the hub's chunks wake)
    const post = host.world.stations.find((s) => s.id === 'market')!;
    for (const x of [a, b]) put(host, x.id, post.x, post.y);
    as(host, a.id, (g) => ((g.p.gold = 5000), (mailboxOf(g).gold = 70)));
    as(host, b.id, (g) => (g.p.gold = 100));
    ca.say({ t: 'op', s: 1, d: { o: 'marketBuy', a: ['hide', 3, 5] } });
    await until(() => host.game.s.market.orders.some((o) => o.owner === 'p:1'));
    const order = host.game.s.market.orders.find((o) => o.owner === 'p:1')!;
    cb.say({ t: 'op', s: 1, pid: a.id, d: { o: 'cancelMyOrder', a: [order.id], pid: a.id } });
    cb.say({ t: 'op', s: 2, d: { o: 'claimMailbox', a: [] } });
    cb.say({ t: 'op', s: 3, d: { o: 'marketBuy', a: ['hide', 3, 1] } });
    await until(() => cb.got.filter((m) => m.t === 'ack').length === 3);
    expect(host.game.s.market.orders.map((o) => o.owner).sort()).toEqual(['p:1', 'p:2']);
    expect(as(host, a.id, (g) => [g.p.gold, mailboxOf(g).gold])).toEqual([5000 - 15, 70]);
    expect(as(host, b.id, (g) => g.p.gold)).toBe(100 - 3);
    // each one's messages hold their own purse
    for (let i = 0; i < 30; i++) host.tick(), await sleep(1);
    const gold = (c: typeof ca) => c.got.flatMap((m) => [...JSON.stringify(m).matchAll(/"(?:player|p)":\{[^}]*?"gold":(\d+)/g)].map((x) => Number(x[1])));
    expect(gold(ca)).toContain(4985);
    expect(gold(cb)).toContain(97);
    expect(gold(cb).some((x) => x > 1000)).toBe(false);
    const again = new WebSocket(`ws://127.0.0.1:${app.port}/ws?t=${ca.ticket}`);
    expect(await new Promise((ok) => ((again.onopen = () => ok('open')), (again.onerror = () => ok('refused'))))).toBe('refused');
    ca.ws.close();
    cb.ws.close();
    await until(() => host.status().players === 0);
  }, 30_000);

  it('a second device of a character takes over: the first is told and hears no more, and there is one seat', async () => {
    const d = await invite('d');
    const one = await client(d.key, { name: 'Dora' });
    await one.snap();
    const two = await client(d.key, {});
    await two.snap();
    await until(() => one.got.some((m) => m.t === 'bye'));
    expect(one.got.at(-1)).toMatchObject({ t: 'bye', d: { reason: 'elsewhere' } });
    await until(() => one.ws.readyState === 3);
    for (let i = 0; i < 6; i++) host.tick(), await sleep(2);
    expect(one.got.at(-1).t).toBe('bye');
    expect(two.got.at(-1).t).toBe('d');
    expect([host.seated(d.id), host.status().players, app.sockets!.stats().playing]).toEqual([true, 1, 1]);
    two.ws.close();
    await until(() => host.status().players === 0);
  }, 30_000);

  it('a device that went silent, a second one cut while it comes in: the character is let go and their seat is free', async () => {
    const c = await invite('c');
    const one = await silent(c.key, 'Cat');
    await until(() => host.seated(c.id));
    // the second device's join takes a moment, and its connection is cut meanwhile
    const enter = host.join.bind(host);
    let joining = false;
    host.join = async (pid, name) => {
      await host.leave(pid);
      joining = true;
      await sleep(150);
      return enter(pid, name);
    };
    const two = await silent(c.key, 'Cat');
    await until(() => joining);
    two.write(Buffer.from([0x88, 0x80, 0, 0, 0, 0])); // (a clean close)
    await sleep(50);
    expect([joining, app.sockets!.stats().sockets]).toEqual([true, 1]); // (the first device, told and never answering: it lingers 2 s)
    await sleep(400);
    host.join = enter;
    expect(host.seated(c.id)).toBe(false);
    // neither device ever closes its own side: the server lets both go by itself, or it could never stop
    const t = Date.now();
    await app.close();
    expect(Date.now() - t).toBeLessThan(8000);
    one.destroy();
    two.destroy();
  }, 30_000);
});
