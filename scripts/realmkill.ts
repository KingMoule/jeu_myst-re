// QA of S3.6a: the server's process killed for real (SIGKILL; on Windows TerminateProcess: no close, no handler), while a
// player trades and a second device comes and goes, at every step of the writes of a save (before the temp file, between
// it and the older version's copy, before the rename, after it: so between the documents too), then started again on the
// folder it left. Every time: it comes up, the coins, the goods and the gear are what they were to the last one, and the
// realm and its character are of one moment, at most one save old. Port 0, temp folders; never a live server.
//   npx vite-node scripts/realmkill.ts [--runs 40] [--every 1] [--built 0]
// --runs n: kills at steps 1, 1 + every, 1 + 2 * every... of a session · --built n: also n kills at a random moment of the built server
// (dist-server/main.js as the owner runs it, `npm run server:build` first)
import { spawn, type ChildProcess } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { RNG } from '../src/core/rng';
import { PROTO } from '../src/game/realm/wire';
import { VERSION, startServer, type ServerApp } from '../server/app';
import { adminKeyFile } from '../server/auth';
import { defaultConfig, type ServerConfig } from '../server/config';
import { BRYN, WICK, layOut, open, v1, wealth, type V1Docs } from '../tests/s36-kit';

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : d;
};
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const SAVE_S = 1;
const cfgFor = (home: string, realm: boolean): ServerConfig => ({ ...defaultConfig(home, join(home, 'app')), port: 0, folk: 0, buildDir: join(home, 'none'), dataDir: join(home, 'data'), backupDir: join(home, 'backups'), realm });

// ------------------------------------------------------------------ the server that dies
if (process.argv.includes('--child')) {
  const at = Number(arg('kill', '0'));
  let k = 0;
  let armed = false; // (from the realm's boot on: the split of the S2 realm is the first of its writes)
  const step = (what: string) => {
    if (!armed || ++k !== at) return;
    writeSync(1, `dies ${what}\n`);
    process.kill(process.pid, 'SIGKILL');
  };
  // (the storage asks the clock once a write, before its temp file: the step no hook names)
  const app = await startServer(cfgFor(arg('child', ''), true), {
    log: (l) => console.log(l),
    deps: {
      storage: { failAt: (s, name) => step(`${s} ${name.replace(/p_\w+/, 'x')}`), now: () => (step('before-temp'), Date.now()) },
      realm: { warm: 'none', saveEveryS: SAVE_S, graceMs: 0 },
    },
  });
  armed = true;
  await app.realmReady;
  console.log(`ready ${app.port}`);
  await new Promise(() => {});
}

// ------------------------------------------------------------------ the one who kills it and counts
const home = mkdtempSync(join(tmpdir(), 'hm-kill-'));
const bad: string[] = [];
const invite = (app: ServerApp, label: string) =>
  new Promise<{ id: string; key: string }>((ok, fail) => {
    const text = JSON.stringify({ label });
    const headers = { 'X-HM-Admin': readFileSync(adminKeyFile(app.storage.dataDir), 'utf8').trim(), 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) };
    const req = request({ socketPath: app.adminPath, path: '/api/admin/invites', method: 'POST', headers }, (res) => {
      let t = '';
      res.on('data', (c) => (t += c));
      res.on('end', () => ((j) => ok({ id: j.player.id, key: String(j.link).split('#k=')[1] }))(JSON.parse(t)));
    });
    req.on('error', fail);
    req.end(text);
  });

let post = { x: 0, y: 0 };
let who: { id: string; key: string }[] = [];
/** The owner's folder of today: an S1 server's, with an S2 realm of two characters (no adventurer trades in it). */
async function base() {
  await layOut(join(home, 'look'), v1());
  const o = await open(join(home, 'look'));
  await o.host.join(WICK); // (stations are known where the realm is awake)
  for (let i = 0; i < 20; i++) o.host.tick();
  post = o.host.world.stations.find((s) => s.id === 'market')!;
  await o.close();
  const cfg = cfgFor(join(home, 'base'), false);
  mkdirSync(cfg.dataDir, { recursive: true });
  const app = await startServer(cfg, { log: () => {} });
  who = [await invite(app, 'one'), await invite(app, 'two')];
  await app.close();
  const d = JSON.parse(JSON.stringify(v1()).replaceAll(WICK, who[0].id).replaceAll(BRYN, who[1].id)) as V1Docs;
  d.state.world.agents = [];
  d.state.world.nextAgentAt = 1e12;
  for (const p of Object.values(d.players)) (p.character.x = post.x + 0.5), (p.character.y = post.y + 0.5);
  await layOut(cfg.dataDir, d);
  return { all: wealth({ state: d.state.world, people: Object.values(d.players) as never }), next: d.state.world.market.nextId as number };
}

interface Done {
  at: number;
  /** The player's orders on the book after it, by id. */
  book: string;
}
/** A character's devices: they sell, bid, take back and empty the mailbox, lose their line and come back, until the server is dead. */
async function play(port: number, r: RNG, firstId: number, dead: () => boolean): Promise<{ done: Done[]; joins: number }> {
  const book = new Set<number>([1, 2]);
  const done: Done[] = [{ at: Date.now(), book: [...book].join() }];
  let next = firstId;
  let joins = 0;
  while (!dead()) {
    let ws: WebSocket;
    const acks = new Map<number, (d: { ok: boolean; err?: string }) => void>();
    const gone = { now: false };
    try {
      const t = (await (await fetch(`http://127.0.0.1:${port}/api/session`, { method: 'POST', headers: { 'X-HM-Key': who[0].key } })).json()) as { ticket?: string; retryInS?: number };
      if (!t.ticket) {
        await sleep(250);
        continue;
      }
      ws = new WebSocket(`ws://127.0.0.1:${port}/ws?t=${t.ticket}`);
      await new Promise<void>((ok, fail) => {
        ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', d: { proto: PROTO, build: VERSION } }));
        ws.onclose = ws.onerror = () => ((gone.now = true), fail(new Error('closed')), acks.forEach((f) => f({ ok: false, err: 'closed' })));
        ws.onmessage = (e) => {
          const m = JSON.parse(String(e.data));
          if (m.t === 'snap') ok();
          else if (m.t === 'ack') acks.get(m.d.s)?.(m.d), acks.delete(m.d.s);
          else if (m.t === 'bye') fail(new Error(m.d.reason));
        };
      });
    } catch {
      await sleep(20);
      continue;
    }
    joins++;
    for (let s = 1, n = r.int(3, 25); s <= n && !gone.now; s++) {
      const what = r.int(0, 9);
      const old = [...book].filter((i) => i > 2);
      const [o, a, then] =
        what < 5 || !old.length ? (['marketSell', ['log_ash', 1000 + next, r.int(1, 2)], () => book.add(next++)] as const)
        : what === 5 ? (['marketBuy', ['hide', 1, r.int(1, 3)], () => book.add(next++)] as const)
        : what === 6 ? (['claimMailbox', [], () => {}] as const)
        : ((id) => ['cancelMyOrder', [id], () => book.delete(id)] as const)(r.pick(old));
      const d = await new Promise<{ ok: boolean; err?: string }>((ok) => {
        acks.set(s, ok);
        ws.send(JSON.stringify({ t: 'op', s, d: { o, a } }));
      });
      if (d.err === 'closed') {
        // (cut before the answer: it may have been done; that is a moment of the realm too)
        then();
        done.push({ at: Date.now(), book: [...book].sort((x, y) => x - y).join() });
        break;
      }
      if (d.ok) then(), done.push({ at: Date.now(), book: [...book].sort((x, y) => x - y).join() });
      await sleep(r.int(45, 90)); // (20 a second is all a socket may say)
    }
    ws.close();
  }
  return { done, joins };
}

/** Starts the server on the folder the dead one left, and counts everything in it. */
async function count(dir: string) {
  const lines: string[] = [];
  const app = await startServer(cfgFor(dir, true), { log: (l) => lines.push(l), deps: { realm: { warm: 'none', loop: false, maxPlayers: 2, graceMs: 0 } } });
  await app.realmReady;
  const h = app.realm!;
  const up = h.state;
  let had = '';
  let book = '';
  const ledger = JSON.stringify(up === 'running' ? (h.game.s as unknown as { ledger: unknown }).ledger : null);
  if (up === 'running') {
    const people = [];
    for (const w of who) {
      const character = await h.join(w.id);
      people.push(h.as(w.id, () => JSON.parse(JSON.stringify({ character, world: h.game.actor.mine }))));
    }
    had = wealth({ state: h.realmDoc().world as never, people });
    book = h.game.s.market.orders.filter((o) => o.owner === h.game.players.get(who[0].id)!.ref).map((o) => o.id).sort((x, y) => x - y).join();
  }
  await app.close();
  return { up, had, book, ledger, lines };
}

const live = new Set<ChildProcess>();
/** One life of the server: started, played on, killed; what the folder holds after. */
async function life(label: string, kid: ChildProcess, dir: string, all: string, next: number, seed: number, saveS: number, killAfter?: number) {
  live.add(kid);
  let said = '';
  let dead = false;
  let deadAt = 0;
  kid.stdout!.on('data', (d) => (said += d));
  kid.stderr!.on('data', (d) => (said += d));
  kid.on('exit', () => ((dead = true), (deadAt = Date.now()), live.delete(kid)));
  const port = () => Number(/^ready (\d+)/m.exec(said)?.[1] ?? (/realm realm2: ready/.test(said) ? /127\.0\.0\.1:(\d+)/.exec(said)?.[1] : 0));
  for (const end = Date.now() + 90_000; !dead && !port() && Date.now() < end; ) await sleep(20);
  if (killAfter !== undefined) setTimeout(() => kid.kill('SIGKILL'), killAfter);
  const guard = setTimeout(() => kid.kill('SIGKILL'), 45_000);
  const p = port() ? await play(port(), new RNG(seed), next, () => dead) : { done: [], joins: 0 };
  while (!dead) await sleep(20);
  clearTimeout(guard);
  const c = await count(dir);
  const step = /^dies (.*)$/m.exec(said)?.[1] ?? 'at a random moment';
  const i = p.done.map((d) => d.book).lastIndexOf(c.book);
  const lostOps = i < 0 ? -1 : p.done.length - 1 - i;
  const lostMs = lostOps > 0 ? deadAt - p.done[i + 1].at : 0;
  if (c.up !== 'running') bad.push(`${label} (${step}): the realm is ${c.up}`);
  else if (c.had !== all) bad.push(`${label} (${step}): ${c.had}, not ${all}`);
  else if (p.done.length && i < 0) bad.push(`${label} (${step}): the book ${c.book} is no moment of the session`);
  else if (lostMs > saveS * 1000 + 1500) bad.push(`${label} (${step}): ${lostMs} ms of play lost`);
  if (c.lines.some((l) => /error/i.test(l))) bad.push(`${label} (${step}): ${c.lines.find((l) => /error/i.test(l))}`);
  console.log(`${label}: killed ${step}; ${p.joins} joins, ${p.done.length} trades; up again, ${lostOps} trades (${lostMs} ms) rolled back; goods and gold ${c.had === all ? 'the same' : 'DIFFERENT'}`);
  return { step, lostMs, lostOps, ledger: c.ledger };
}

try {
  const { all, next } = await base();
  console.log(`before: ${all}`);
  const steps = new Map<string, number>();
  let worst = 0;
  const ledgers = new Set<string>();
  const runs = Number(arg('runs', '40'));
  const every = Number(arg('every', '1'));
  const note = (r: Awaited<ReturnType<typeof life>>) => (steps.set(r.step, (steps.get(r.step) ?? 0) + 1), (worst = Math.max(worst, r.lostMs)), ledgers.add(r.ledger));
  for (let k = 0; k < runs; k++) {
    const dir = join(home, `s${k}`);
    cpSync(join(home, 'base'), dir, { recursive: true });
    const kid = spawn(process.execPath, [resolve('node_modules/vite-node/vite-node.mjs'), resolve('scripts/realmkill.ts'), '--child', dir, '--kill', String(1 + k * every)], { stdio: ['ignore', 'pipe', 'pipe'] });
    note(await life(`step ${1 + k * every}`, kid, dir, all, next, k + 1, SAVE_S));
    rmSync(dir, { recursive: true, force: true });
  }
  const r = new RNG(77);
  for (let k = 0; k < Number(arg('built', '0')); k++) {
    const dir = join(home, `b${k}`);
    cpSync(join(home, 'base'), dir, { recursive: true });
    const c = cfgFor(dir, true);
    const env = { ...process.env, HM_REALM: '1', HM_PORT: '0', HM_DATA_DIR: c.dataDir, HM_BUILD_DIR: c.buildDir, HM_BACKUP_DIR: c.backupDir };
    const kid = spawn(process.execPath, ['--max-old-space-size=512', resolve('dist-server/main.js')], { env, stdio: ['ignore', 'pipe', 'pipe'], cwd: dir });
    note(await life(`built ${k + 1}`, kid, dir, all, next, 100 + k, 60, r.int(300, 12_000)));
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(`kills by step: ${JSON.stringify(Object.fromEntries(steps))}`);
  console.log(`most play rolled back: ${worst} ms; different ledgers after: ${ledgers.size}`);
} finally {
  for (const kid of live) kid.kill('SIGKILL');
  await sleep(300);
  rmSync(home, { recursive: true, force: true });
}
for (const b of bad.slice(0, 12)) console.log(`FAIL ${b.slice(0, 700)}`);
console.log(bad.length ? 'kill: FAILED' : 'kill: ok');
process.exit(bad.length ? 1 : 0);
