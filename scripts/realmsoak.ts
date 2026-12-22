// S3.6a: a soak of the realm over real sockets: a server of its own (a temp folder, a free port; never a live one), more
// players than seats, who trade at the Trading Post, lose their connection in the middle of it, come back from a second
// device, wait for a seat, while the server saves, closes and starts again on the same folder. After every start the
// realm and its characters must own exactly what they owned before; no error line; nobody holds two seats.
//   npx vite-node scripts/realmsoak.ts [--secs 60] [--players 4] [--seats 2] [--grace 1500] [--seed 1] [--folk 0]
// `--folk`: adventurers in the realm. They earn, find and use up things of their own, so the count of what everyone owns is
// only held against the one before without them (0); with them the run is about seats, saves and restarts.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RNG } from '../src/core/rng';
import { addMat } from '../src/game/inventory';
import { RealmClient } from '../src/net/realmclient';
import { VERSION, startServer, type ServerApp } from '../server/app';
import { adminKeyFile } from '../server/auth';
import { defaultConfig } from '../server/config';
import { openStorage } from '../server/storage';
import { doc, put, wealth } from '../tests/s36-kit';

const arg = (k: string, d: number) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? Number(process.argv[i + 1]) : d;
};
const [secs, players, seats, graceMs, seed, folk] = [arg('secs', 60), arg('players', 4), arg('seats', 2), arg('grace', 1500), arg('seed', 1), arg('folk', 0)];
const home = mkdtempSync(join(tmpdir(), 'hm-soak-'));
const cfg = { ...defaultConfig(home, join(home, 'app')), port: 0, buildDir: join(home, 'none'), dataDir: join(home, 'data'), realm: true, folk };
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const bad: string[] = [];
const r = new RNG(seed);
let app: ServerApp;

const start = async () => {
  app = await startServer(cfg, { log: (l) => void (/error/i.test(l) && bad.push(l)), deps: { realm: { warm: 'none', maxPlayers: seats, graceMs, saveEveryS: 3 } } });
  await app.realmReady;
};
const invite = (label: string) =>
  new Promise<{ id: string; key: string }>((ok, fail) => {
    const text = JSON.stringify({ label });
    const headers = { 'X-HM-Admin': readFileSync(adminKeyFile(cfg.dataDir), 'utf8').trim(), 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) };
    const req = request({ socketPath: app.adminPath, path: '/api/admin/invites', method: 'POST', headers }, (res) => {
      let t = '';
      res.on('data', (c) => (t += c));
      res.on('end', () => ((j) => ok({ id: j.player.id, key: String(j.link).split('#k=')[1] }))(JSON.parse(t)));
    });
    req.on('error', fail);
    req.end(text);
  });
/** What the folder of a stopped server holds, every character's own document against the realm's. */
const onDisk = async (ids: string[]) => {
  const st = await openStorage({ dataDir: cfg.dataDir, saveVersionsKeep: 2 });
  const state = (await st.readDoc<any>(doc('state')))!.doc.world;
  const people = [];
  for (const id of ids) people.push((await st.readDoc<any>(doc(`players/${id}`)))?.doc);
  await st.close();
  return wealth({ state, people: people.filter(Boolean) });
};

try {
  await start();
  const who: { id: string; key: string }[] = [];
  for (let i = 0; i < players; i++) {
    who.push(await invite(`soak${i}`));
    if (i > 3) await sleep(550); // (the admin calls are limited: 2 a second)
  }
  const device = (i: number) => {
    const c = new RealmClient(
      {
        api: (path, init) => fetch(app.url + path, { method: init.method ?? 'GET', body: init.body, headers: { 'X-HM-Key': who[i].key, 'Content-Type': 'application/json' } }),
        wsUrl: (t) => `ws://127.0.0.1:${app.port}/ws?t=${encodeURIComponent(t)}`,
        WebSocket: globalThis.WebSocket,
        setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 50)),
      },
      VERSION,
    );
    c.name = `Soaker ${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[i]}`;
    return c;
  };
  const on: (RealmClient | null)[] = who.map(() => null);
  const seen: Record<string, number> = {};
  const tally = (k: string) => (seen[k] = (seen[k] ?? 0) + 1);
  /** Another device of player i (the one before hears `elsewhere`), or a refusal. */
  const come = async (i: number) => {
    const c = device(i);
    try {
      await c.connect();
      on[i]?.close();
      on[i] = c;
      tally('joined');
      const h = app.realm!;
      const post = h.world.stations.find((s) => s.id === 'market');
      if (h.seated(who[i].id) && post) put(h, who[i].id, post.x, post.y);
    } catch (e) {
      c.close();
      tally(`refused: ${(e as Error).message}`);
    }
  };
  // everyone's first visit: a full bag to trade from
  for (let i = 0; i < players; i++) {
    await come(i);
    const h = app.realm!;
    h.as(who[i].id, () => addMat(h.game.p.inv, 'log_ash', 60));
    on[i]!.close();
    on[i] = null;
    await sleep(300);
  }
  await app.close();
  const all = await onDisk(who.map((w) => w.id));
  await start();
  const end = Date.now() + secs * 1000;
  let restarts = 0;
  let p95 = 0;
  while (Date.now() < end) {
    for (let k = 0; k < 150 && Date.now() < end; k++) {
      const i = r.int(0, players - 1);
      const c = on[i];
      const what = r.int(0, 9);
      if (!c || what === 0) await come(i);
      else if (what === 1) c.ws?.close(), tally('dropped');
      else if (what === 2) c.close(), (on[i] = null), tally('left');
      else if (what < 7) c.op('marketSell', ['log_ash', 900 + r.int(0, 9), r.int(1, 5)]), tally('sold');
      else {
        const o = app.realm!.game.s.market.orders.find((x) => x.owner === app.realm!.game.players.get(who[i].id)?.ref);
        if (o) c.op('cancelMyOrder', [o.id]), tally('cancelled');
      }
      if (app.realm!.status().players > seats) bad.push('more players than seats');
      await sleep(r.int(1, 30));
    }
    p95 = Math.max(p95, app.realm!.tickStatus().p95Ms);
    await app.close(); // (with everyone in the middle of something)
    on.forEach((c, i) => (c?.close(), (on[i] = null)));
    const now = await onDisk(who.map((w) => w.id));
    if (!folk && now !== all) bad.push(`after restart ${restarts}: ${now}, not ${all}`);
    restarts++;
    await start();
  }
  await app.close();
  console.log(`soak: ${restarts} restarts, ${JSON.stringify(seen)}, worst tick p95 ${p95} ms`);
} finally {
  await sleep(200);
  rmSync(home, { recursive: true, force: true });
}
for (const b of bad.slice(0, 10)) console.log(`FAIL ${b.slice(0, 600)}`);
console.log(bad.length ? 'soak: FAILED' : 'soak: ok');
process.exit(bad.length ? 1 : 0);
