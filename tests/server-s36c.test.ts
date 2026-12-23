// S3.6c (docs/design/server-s3.md "Build plan S3.6c") on the server: a deleted character (the host, a stop at each step, the CLI),
// a newcomer who goes while the realm looks at them, the counters of /status. No loop: the tests tick.
import { mkdtempSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { runAdmin } from '../server/admin';
import { VERSION, startServer, type ServerApp } from '../server/app';
import { defaultConfig } from '../server/config';
import { DeleteError, NameError, type RealmHost } from '../server/realm';
import { migrateNamesDoc } from '../server/realmdocs';
import { IDLE_MS, NobodyThere, RealmFull } from '../server/seats';
import { openStorage } from '../server/storage';
import { PROTO } from '../src/game/realm/wire';
import { BRYN, WICK, as, doc, layOut, open, v1 } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-s36c-'));
const apps: ServerApp[] = [];
afterAll(async () => {
  for (const a of apps) await a.close();
  rmSync(root, { recursive: true, force: true });
});
let n = 0;
const laid = async () => {
  const dir = join(root, `d${++n}`);
  await layOut(dir, v1());
  return dir;
};
const CASS = 'p_cccccccccc';
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const until = async (what: () => boolean, ms = 5000) => {
  for (const end = Date.now() + ms; Date.now() < end && !what(); ) await sleep(5);
  return what();
};
const world = (h: RealmHost) => JSON.stringify(h.realmDoc().world);
const why = (p: Promise<unknown>) => p.then(() => 'done', (e) => (e instanceof DeleteError ? [e.why, e.character] : e));

describe('S3.6c: storage.removeDoc', () => {
  it('takes a document and its older versions; it can be written again; none is no error; never a path outside', async () => {
    const st = await openStorage({ dataDir: join(root, `d${++n}`), saveVersionsKeep: 3 });
    for (let i = 0; i < 4; i++) await st.writeDoc('realms/x/players/p_a', { i });
    await st.writeDoc('realms/x/players/p_b', { b: 1 });
    await st.removeDoc('realms/x/players/p_a');
    expect(await st.readDoc('realms/x/players/p_a')).toBeNull();
    expect(await st.listDocs('realms/x/players')).toEqual(['p_b']);
    await st.removeDoc('realms/x/players/p_a');
    await st.writeDoc('realms/x/players/p_a', { i: 9 });
    expect((await st.readDoc<{ i: number }>('realms/x/players/p_a'))!.doc.i).toBe(9);
    await expect(Promise.resolve().then(() => st.removeDoc('../x'))).rejects.toThrow();
    await st.close();
  });
});

describe('S3.6c: deleting a character', () => {
  it('not while they play, not without their name; then nothing of theirs is left but their name and number; their key begins anew, with another number', async () => {
    const dir = await laid();
    const o = await open(dir);
    const h = o.host;
    await h.join(WICK);
    await h.join(BRYN);
    expect(await why(h.deleteCharacter(WICK, 'Wick'))).toEqual(['in_realm', undefined]);
    expect(await why(h.deleteCharacter(CASS, 'Cass'))).toEqual(['not_found', undefined]);
    await h.leave(WICK);
    expect(await why(h.deleteCharacter(WICK, 'Wic'))).toEqual(['name', 'Wick']);
    expect(world(h)).toContain('p:2"');
    expect(await h.deleteCharacter(WICK, 'wICK')).toEqual({ n: 2, name: 'Wick' }); // (the case is not minded)

    expect(world(h)).not.toContain('p:2"');
    expect(await o.storage.readDoc(doc(`players/${WICK}`))).toBeNull();
    const names = migrateNamesDoc((await o.storage.readDoc(doc('names')))!.doc);
    expect([names.gone, names.who[WICK], names.next > 2]).toEqual([[{ n: 2, name: 'Wick', pid: WICK }], undefined, true]);
    expect(await h.hasCharacter(WICK)).toBe(false);
    expect(await why(h.deleteCharacter(WICK, 'Wick'))).toEqual(['not_found', undefined]);
    // (nobody is Wick again)
    for (const pid of [WICK, CASS]) await expect(h.join(pid, 'wick')).rejects.toBeInstanceOf(NameError);
    const ch = await h.join(WICK, 'Wren');
    expect([ch.name, ch.gold < 1234]).toEqual(['Wren', true]);
    expect(as(h, WICK, () => h.game.actor.ref)).toBe(`p:${names.next}`);
    for (let i = 0; i < 20; i++) h.tick();
    expect(o.errors).toEqual([]);
    await o.close();

    const back = await open(dir);
    expect((await back.host.join(WICK)).name).toBe('Wren');
    expect(world(back.host)).not.toContain('p:2"');
    await back.close();
  });

  it('a stop at any write of it: the next start has either all of the character or none', async () => {
    for (const stop of ['names', 'state', `players/${WICK}`]) {
      const dir = await laid();
      const o = await open(dir);
      await o.host.join(WICK);
      await o.host.leave(WICK);
      const st = o.storage as unknown as Record<'writeDoc' | 'removeDoc', (name: string, d?: unknown) => Promise<unknown>>;
      let cut = false;
      for (const k of ['writeDoc', 'removeDoc'] as const) {
        const real = st[k].bind(o.storage);
        st[k] = (name, d) => (cut ||= name === doc(stop) ? true : false) ? Promise.reject(new Error('the power went')) : real(name, d);
      }
      const r = await why(o.host.deleteCharacter(WICK, 'Wick'));
      expect(cut).toBe(true);
      await o.host.close().catch(() => {});
      await o.storage.close();

      const back = await open(dir);
      if (stop === 'names') {
        expect(r).toBeInstanceOf(Error);
        expect((await back.host.join(WICK)).gold).toBe(1234);
        expect(world(back.host)).toContain('p:2"');
      } else {
        expect(r).toBe('done');
        expect(await back.host.hasCharacter(WICK)).toBe(false);
        expect(world(back.host)).not.toContain('p:2"');
        expect(await back.storage.readDoc(doc(`players/${WICK}`))).toBeNull();
        await expect(back.host.join(WICK)).rejects.toBeInstanceOf(NameError);
      }
      await back.close();
    }
  }, 60_000);

  it('nobody comes in as a character being deleted, and nobody gives a seat up for them', async () => {
    const clock = { t: 1_800_000_000_000 };
    const o = await open(await laid(), { maxPlayers: 1, now: () => clock.t });
    await o.host.join(WICK);
    await o.host.leave(WICK);
    await o.host.join(BRYN);
    clock.t += IDLE_MS;
    const gone = o.host.deleteCharacter(WICK, 'Wick');
    await expect(o.host.join(WICK, 'Wren')).rejects.toMatchObject({ code: 'EBUSY' });
    await gone;
    expect(o.host.seated(BRYN)).toBe(true);
    await o.close();
  });
});

describe('S3.6c: a full realm and a newcomer who goes', () => {
  it('the idle player keeps their seat; if the newcomer is still there they give it up', async () => {
    const clock = { t: 1_800_000_000_000 };
    const o = await open(await laid(), { maxPlayers: 2, now: () => clock.t });
    await o.host.join(WICK);
    await o.host.join(BRYN);
    await expect(o.host.join(CASS, 'Cass', () => true)).rejects.toBeInstanceOf(RealmFull);
    clock.t += IDLE_MS;
    let there = true;
    const coming = o.host.join(CASS, 'Cass', () => there);
    there = false;
    await expect(coming).rejects.toBeInstanceOf(NobodyThere);
    expect([o.host.seated(WICK), o.host.seated(BRYN), o.host.status().out.idle]).toEqual([true, true, 0]);
    expect((await o.host.join(CASS, 'Cass', () => true)).name).toBe('Cass');
    expect(o.host.status().out).toEqual({ broken: 0, idle: 1, revoked: 0, flood: 0 });
    await o.close();
  });
});

describe('S3.6c: over the server', () => {
  const served = async (seats: number, idleMs: number) => {
    const home = join(root, `h${++n}`);
    const lines: string[] = [];
    const cfg = { ...defaultConfig(home, join(home, 'app')), port: 0, folk: 0, buildDir: join(home, 'none'), dataDir: join(home, 'data'), realm: true };
    const app = await startServer(cfg, { log: (l) => lines.push(l), deps: { realm: { warm: 'none', loop: false, maxPlayers: seats, idleMs } } });
    apps.push(app);
    await app.realmReady;
    const cli = async (argv: string[]) => {
      const out: string[] = [];
      const code = await runAdmin(argv, (l) => out.push(l), { env: { HM_DATA_DIR: join(home, 'data') }, home, appRoot: join(home, 'app'), cwd: home });
      await sleep(550); // (these calls are limited: 2 a second)
      return { code, out };
    };
    const invite = async (label: string) => {
      const { out } = await cli(['invite', label]);
      const key = out.find((l) => l.includes('#k='))!.split('#k=')[1].trim();
      const me = (await (await fetch(`${app.url}/api/me`, { headers: { 'X-HM-Key': key } })).json()) as { player: { id: string } };
      return { key, id: me.player.id };
    };
    /** A raw socket that says hello and nothing more. */
    const phone = async (key: string, name: string) => {
      const { ticket } = (await (await fetch(`${app.url}/api/session`, { method: 'POST', headers: { 'X-HM-Key': key } })).json()) as { ticket: string };
      const s = connect(app.port, '127.0.0.1');
      s.on('error', () => {});
      let text = '';
      s.on('data', (d) => (text += d.toString('latin1')));
      s.write(`GET /ws?t=${ticket} HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`);
      await until(() => text.includes('\r\n\r\n'));
      const body = Buffer.from(JSON.stringify({ t: 'hello', d: { proto: PROTO, build: VERSION, name } }));
      s.write(Buffer.concat([Buffer.from([0x81, 0x80 | body.length, 0, 0, 0, 0]), body]));
      return s;
    };
    return { app, host: app.realm!, lines, cli, invite, phone };
  };

  it('a newcomer whose socket is cut while the realm reads them costs nobody their seat; /status says so; the CLI says whose character it is, then deletes it', async () => {
    const w = await served(1, 1);
    const [aa, bb] = [await w.invite('a'), await w.invite('b')];
    const first = await w.phone(aa.key, 'Alder');
    expect(await until(() => w.host.seated(aa.id))).toBe(true);
    await sleep(20); // (idle from now on)
    // the look at the newcomer lasts until the test says
    const h = w.host as unknown as { canEnter(pid: string, name?: string): Promise<void> };
    const real = h.canEnter.bind(w.host);
    let looked = false;
    let go = () => {};
    const wait = new Promise<void>((ok) => (go = ok));
    h.canEnter = async (pid, name) => (await real(pid, name), (looked = true), await wait);
    const second = await w.phone(bb.key, 'Birch');
    expect(await until(() => looked)).toBe(true);
    second.destroy();
    await sleep(100);
    go();
    await sleep(100);
    expect([w.host.seated(aa.id), w.host.seated(bb.id)]).toEqual([true, false]);
    expect(w.lines.filter((l) => l.startsWith('error'))).toEqual([]);

    const st = (await (await fetch(`${w.app.url}/status`)).json()) as { realm: { out: unknown; faucets: unknown } };
    expect(st.realm.out).toEqual({ broken: 0, idle: 0, revoked: 0, flood: 0 });
    expect(st.realm.faucets).toMatchObject({ players: 1, made: 0, traded: 0 });
    expect(JSON.stringify(st.realm)).not.toContain('Alder');

    let r = await w.cli(['delete', aa.id]);
    expect([r.code, r.out.length]).toEqual([1, 1]);
    first.destroy();
    await w.host.leave(aa.id);
    r = await w.cli(['delete', aa.id]);
    expect(r.code).toBe(1);
    expect(r.out[0]).toContain('"Alder"');
    r = await w.cli(['delete', aa.id, 'Birch']);
    expect(r.code).toBe(1);
    expect(await w.host.hasCharacter(aa.id)).toBe(true);
    r = await w.cli(['delete', aa.id, 'Alder']);
    expect(r.code).toBe(0);
    expect(await w.host.hasCharacter(aa.id)).toBe(false);
    r = await w.cli(['delete', bb.id, 'Birch']);
    expect(r).toEqual({ code: 1, out: ['error: not_found'] });
    expect((await w.cli(['delete'])).code).toBe(2);
  }, 30_000);
});
