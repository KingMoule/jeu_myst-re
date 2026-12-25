// Company on the realm, played by two real clients against the built server (docs/design/realm-parties.md §1): its own process,
// a spare port, a scratch folder; keys by `admin.js invite`. Two brand new characters, each a page without a screen (the page's
// own net code and view, over a socket), who go about it as a player does: the tally, a name on the card, the press, the walk,
// the fight. In the middle: a lost connection (the outing goes on), a page closed (it ends), a server stopped and started
// (it ends, nothing else is lost), a parting. Never the owner's server.
//   npm run server:build, then: npx vite-node scripts/realmcompany.ts [--port 8931] [--folk 800] [--minutes 9]
import { execFileSync, fork, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { whyWords } from '../src/data/bandlines';
import { levelForXp } from '../src/data/skills';
import { Game } from '../src/game/game';
import { bandOf } from '../src/game/realm/bandkit';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { tallyView } from '../src/game/tally';
import { TALLY_KILLS } from '../src/game/townkit';
import { RealmClient } from '../src/net/realmclient';
import { applyPlan, bindGame } from '../src/net/realmview';
import { VERSION } from '../server/app';

const arg = (k: string, d: number) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? Number(process.argv[i + 1]) : d;
};
const [port, folk, minutes] = [arg('port', 8931), arg('folk', 800), arg('minutes', 9)];
if (port === 8787) throw new Error('8787 is the owner\'s');
const home = mkdtempSync(join(tmpdir(), 'hm-company-'));
writeFileSync(join(home, 'config.json'), '{}'); // (its own: without one the host reads the owner's)
const env = { ...process.env, HM_REALM: '1', HM_PORT: String(port), HM_HOST: '127.0.0.1', HM_DATA_DIR: join(home, 'data'), HM_BACKUP_DIR: join(home, 'backups'), HM_FOLK: String(folk), HM_CONFIG: join(home, 'config.json') };
const url = `http://127.0.0.1:${port}`;
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const t0 = Date.now();
const say = (...x: unknown[]) => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s`, ...x);
const bad: string[] = [];
const check = (what: string, ok: boolean, more = '') => {
  say(ok ? 'ok  ' : 'BAD ', what, more);
  if (!ok) bad.push(what);
};

let server: ChildProcess;
async function start() {
  server = fork(resolve('dist-server/main.js'), [], { env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], cwd: home, execArgv: ['--max-old-space-size=900'] });
  const hear = (b: Buffer) => String(b).split('\n').forEach((l) => /error|exception/i.test(l) && (bad.push(l.trim()), say('SERVER', l.trim())));
  server.stdout!.on('data', hear);
  server.stderr!.on('data', hear);
  for (let i = 0; i < 240; i++) {
    const h = await fetch(`${url}/api/health`).then((r) => r.json(), () => null);
    if (h) return;
    await sleep(500);
  }
  throw new Error('the server never came up');
}
async function stop() {
  const gone = new Promise((ok) => server.once('exit', ok));
  server.send({ cmd: 'shutdown' });
  await gone;
}
const invite = (label: string) => /#k=(\S+)/.exec(execFileSync(process.execPath, [resolve('dist-server/admin.js'), 'invite', label], { env, cwd: home, encoding: 'utf8' }))![1];

/** A player at their page. */
class Page {
  g!: Game;
  c: RealmClient;
  step!: (dt: number) => void;
  heard: string[] = [];
  private timer?: ReturnType<typeof setInterval>;
  constructor(readonly name: string, readonly key: string) {
    this.c = new RealmClient(
      {
        api: (path, init) => fetch(url + path, { method: init.method ?? 'GET', body: init.body, headers: { 'X-HM-Key': key, 'Content-Type': 'application/json' } }),
        wsUrl: (t) => `ws://127.0.0.1:${port}/ws?t=${encodeURIComponent(t)}`,
        WebSocket: globalThis.WebSocket,
        setTimeout: (fn, ms) => setTimeout(fn, ms),
      },
      VERSION,
    );
    this.c.name = name;
  }
  async open() {
    await this.c.join(() => {});
    this.c.hold();
    const v = this.c.view;
    const cfg = harnessRealm();
    const world = buildHarnessWorld(cfg);
    applyPlan(world, v.sites.plan as never);
    const st = harnessState(v.player!.name);
    st.player = v.player!;
    st.time = v.time;
    this.g = new Game(st, undefined, cfg, world);
    this.step = bindGame(this.g, v, this.c).step;
    this.g.on('chat', (x: { kind?: string; from?: string; text?: string }) => x?.kind === 'whisper' && this.heard.push(`${x.from}: ${x.text}`));
    this.c.release();
    let was = performance.now();
    this.timer = setInterval(() => {
      const now = performance.now();
      this.step(Math.min(0.25, (now - was) / 1000));
      was = now;
    }, 50);
    await sleep(800);
  }
  close() {
    clearInterval(this.timer);
    this.c.close();
  }
  get run() {
    return bandOf(this.g)?.run ?? null;
  }
  get tally() {
    return this.g.p.town?.tally?.run;
  }
  far = (x: number, y: number) => Math.hypot(this.g.p.x - x, this.g.p.y - y);
  async until(secs: number, done: () => boolean, each?: () => void) {
    for (const end = Date.now() + secs * 1000; Date.now() < end; await sleep(200)) {
      if (done()) return true;
      each?.();
    }
    return done();
  }
  /** On foot: a click ten steps on along the way, again and again. */
  async walk(x: number, y: number, near = 3, secs = 150, stop: () => boolean = () => false) {
    let last = 0;
    return this.until(secs, () => this.far(x, y) <= near || stop(), () => {
      if (Date.now() - last < 1200) return;
      last = Date.now();
      const { p, world } = this.g;
      const d = this.far(x, y);
      const f = Math.min(1, 40 / d);
      for (const [dx, dy] of [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6], [10, 10], [-10, -10], [10, -10], [-10, 10]]) {
        const way = world.findPath(p.x, p.y, Math.floor(p.x + (x - p.x) * f) + dx, Math.floor(p.y + (y - p.y) * f) + dy, 20_000);
        if (!way?.length) continue;
        const [wx, wy] = way[Math.min(way.length - 1, 11)];
        return void this.c.send({ t: 'walk', x: wx, y: wy });
      }
    });
  }
  /** Fights the tally's kind until `done`. */
  hunt(secs: number, done: () => boolean) {
    const t = this.tally!;
    const left = new Map<number, number>();
    let [on, hp, since] = [0, 0, 0];
    const at = tallyView(this.g, this.g.now)!.at!;
    let roam = 0;
    return this.until(secs, done, () => {
      const { g } = this;
      const now = Date.now();
      if (g.p.hp < g.stats.maxHp * 0.6) this.c.send({ t: 'eat' });
      const m = g.monsters.find((x) => x.id === on && !x.dead);
      if (m && m.hp !== hp) [hp, since] = [m.hp, now];
      if (m && now - since < 6000) return;
      if (m) left.set(m.id, now + 30_000);
      const next = g.monsters.filter((x) => !x.dead && x.def.id === t.mob && !((left.get(x.id) ?? 0) > now)).sort((a, b) => this.far(a.x, a.y) - this.far(b.x, b.y))[0];
      if (next) return void (([on, hp, since] = [next.id, next.hp, now]), this.c.send({ t: 'atk', id: next.id }));
      if (now - roam > 5000) (roam = now), void this.walk(at[1] + ((now / 1000) % 17) - 8, at[2] + ((now / 1300) % 17) - 8, 2, 4);
    });
  }
  /** The wardens' card: the tally if none runs, then the first who would come. */
  async ask(secs = 90): Promise<string | null> {
    if (!this.tally) this.c.op('tallyTake', []);
    const most = this.run?.mates.length ?? 0;
    let why = '';
    let asked = 0;
    const came = await this.until(secs, () => (this.run?.mates.length ?? 0) > most, () => {
      const o = bandOf(this.g)?.offers.find((x) => x.key === 'tally');
      if (!o || Date.now() - asked < 3300) return;
      asked = Date.now();
      why = `${o.name}, level ${o.lv} ${o.pers}: ${whyWords(o)}`;
      this.c.op('bandAsk', ['tally', o.n]);
    });
    if (!came) say(`nobody for ${this.name}:`, JSON.stringify(bandOf(this.g)), JSON.stringify(this.tally), 'at', Math.round(this.g.p.x), Math.round(this.g.p.y), 'online', this.g.sim.online().length);
    return came ? why : null;
  }
  mates = () => (this.run?.mates ?? []).map((m) => `${m.name} ${m.doing} ${m.far} tiles ${m.hp}%`).join(', ');
}

try {
  await start();
  say('server up on', url);
  let [a, b] = [new Page('Hesper', invite('company a')), new Page('Orrick', invite('company b'))];
  await a.open();
  await b.open();
  say('two new characters', [a.g.p.x, a.g.p.y].map(Math.round).join(), 'level', levelForXp(a.g.p.xp.combat), 'online', a.g.s.agents.filter((x) => x.online).length);

  // (by their names both are given a kind whose ground is near: tally.ts `tallyOffer`)
  // the wardens' card
  const seat = async (p: Page) => {
    const s = p.g.world.stations.find((x) => x.id === 'contracts')!;
    await p.walk(s.x, s.y, 2.2);
    return p.g.nearSeat('gate_wardens');
  };
  check('both walk to the wardens', (await Promise.all([seat(a), seat(b)])).every(Boolean));
  const [ra, rb] = await Promise.all([a.ask(), b.ask()]);
  check('somebody would come with each, and comes', !!ra && !!rb, `${ra} | ${rb}`);
  const second = await a.ask(25);
  say('a second one with Hesper:', second ?? 'nobody');
  check('nobody is with both', !a.run!.mates.some((m) => b.run?.mates.some((x) => x.n === m.n)));
  const [ta, tb] = [tallyView(a.g, a.g.now)!, tallyView(b.g, b.g.now)!];
  say('tallies', ta.mob, Math.round(a.far(ta.at![1], ta.at![2])), 'tiles;', tb.mob, Math.round(b.far(tb.at![1], tb.at![2])), 'tiles');

  // the walk; B's connection is cut on the way
  const n = a.run!.mates.length;
  const walkA = a.walk(ta.at![1], ta.at![2], 9);
  const walkB = (async () => {
    await b.walk(tb.at![1], tb.at![2], 9, 8);
    const was = b.run?.mates[0]?.n;
    b.c.ws?.close();
    await sleep(300);
    const back = await b.until(20, () => b.c.live);
    await sleep(1500);
    check('a lost connection: B is back in the same company', back && was !== undefined && b.run?.mates[0]?.n === was, b.mates());
    return b.walk(tb.at![1], tb.at![2], 9);
  })();
  check('both get there', (await Promise.all([walkA, walkB])).every(Boolean));
  await sleep(1500);
  check('their people with them', a.run?.mates.length === n && a.run.mates.every((m) => m.far < 14), `${a.mates()} | ${b.mates()}`);

  // the fight, then the server stops in the middle of it
  const xp = a.g.p.xp.combat;
  const four = await Promise.all([a.hunt(120, () => (a.tally?.n ?? 0) >= 4), b.hunt(120, () => (b.tally?.n ?? 0) >= 4)]);
  check('four fall for each', four.every(Boolean), `${a.tally?.n} and ${b.tally?.n}; ${a.mates()} | ${b.mates()}`);
  check('they are paid', a.g.p.xp.combat > xp);
  await sleep(1000);
  const had = [a, b].map((p) => ({ n: p.tally!.n, xp: p.g.p.xp.combat, gold: p.g.p.gold, inv: p.g.p.inv.filter(Boolean).length }));
  await stop();
  await sleep(1000);
  await start();
  // (a realm that closes tells the page so, for good: each player opens it again)
  check('a restart: each page was told', [a, b].every((p) => !p.c.live));
  a.close();
  b.close();
  [a, b] = [new Page(a.name, a.key), new Page(b.name, b.key)];
  await Promise.all([a.open(), b.open()]);
  await sleep(1500);
  check('the outings are over, nothing else is lost', [a, b].every((p, i) => !p.run && p.tally?.n === had[i].n && p.g.p.xp.combat >= had[i].xp && p.g.p.gold >= had[i].gold && p.g.p.inv.filter(Boolean).length >= had[i].inv), JSON.stringify(had));

  // asked again, and to the end of it; B closes the page on the way
  check('back at the wardens', (await Promise.all([seat(a), seat(b)])).every(Boolean));
  const again = await Promise.all([a.ask(), b.ask()]);
  check('asked again', again.every(Boolean), again.join(' | '));
  const goA = a.walk(ta.at![1], ta.at![2], 9);
  await b.walk(tb.at![1], tb.at![2], 9, 12);
  const left = b.run?.mates[0]?.name;
  b.close();
  const b2 = new Page('Orrick', b.key);
  await sleep(18_000); // (the seat is held 15 s)
  await b2.open();
  check('a page closed for good: that outing is over', !b2.run && !!left, left);
  await goA;
  check('twelve', await a.hunt(Math.max(60, minutes * 60 - (Date.now() - t0) / 1000), () => a.run?.done === 1 || (a.tally?.n ?? 0) >= TALLY_KILLS), `${a.tally?.n}; ${a.mates()}`);
  await sleep(1500);
  check('it is done', a.run?.done === 1, a.mates());
  a.c.op('bandPart', []);
  await a.until(5, () => !a.run && !!bandOf(a.g)?.end);
  const end = bandOf(a.g)?.end;
  check('they part, and the card says what came of it', !a.run && !!end && end.kills > 0 && end.xp > 0, JSON.stringify(end));
  a.c.op('bandSeen', [end?.id]);
  await a.until(4, () => !bandOf(a.g)?.end);
  check('read once', !bandOf(a.g)?.end);
  say('said to Hesper:', a.heard.slice(0, 12).join(' / '));
  say('MB in', (a.c.bytesIn / 1e6).toFixed(1), (b.c.bytesIn / 1e6).toFixed(1), 'corrections', a.c.connects, b.c.connects);
  a.close();
  b2.close();
  await sleep(300);
  await stop();
} catch (e) {
  bad.push(String((e as Error).stack ?? e));
  server!?.kill();
} finally {
  await sleep(300);
  rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
if (bad.length) console.log('BAD:', bad.join('\n'));
else console.log('all well');
process.exit(bad.length ? 1 : 0);
