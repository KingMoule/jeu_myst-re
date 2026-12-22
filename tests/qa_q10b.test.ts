// Q10b gate: the fixes of the phase 2 quest defects (docs/design/quests.md "Q10b fixes") judged as a player meets them.
// The book's own words; a finished work as an endless sink and never a faucet; the C5 step's marker; a fresh riddle told
// apart from a rite; a v0.205 book; and on a realm server (port 0): the level gate, raw hostile frames, a flood of ops
// and a restart in the middle of a riddle.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer, VERSION, type ServerApp } from '../server/app';
import { adminKeyFile } from '../server/auth';
import { defaultConfig, type ServerConfig } from '../server/config';
import { RULES } from '../server/limits';
import type { RealmHost } from '../server/realm';
import { RealmClient, type RealmClientEnv } from '../src/net/realmclient';
import { Game } from '../src/game/game';
import { migrate, newGame, saveJson } from '../src/game/save';
import { addMat, countMat } from '../src/game/inventory';
import { xpForLevel } from '../src/data/skills';
import { GOAL_ORDER } from '../src/game/goals';
import { QUEST, QUESTS } from '../src/data/quests';
import { RITES } from '../src/data/questrites';
import { WORK, workTotal } from '../src/data/works';
import { coursesDone, deliverBlocks, ensureWorks, laidOn, myShare, plaque } from '../src/game/works';
import { findTarget } from '../src/game/goalmarker';
import { accept, claim, markSeen, markerSpec, newOffers, offer, offerSeen, pinQuest, questStatus, questView, sanitizeQuests } from '../src/game/quests';
import { freshRiddle } from '../src/ui/questbook';
import { dayPhase, timeOfDay, type DayPart } from '../src/render/daylight';
import { WEEK_ID, WEEK_LEN, firstSolver, weekRiddle } from '../src/game/notices';
import { oneActs } from './s36-kit';

const SEED = 4242;
const C5 = 'q_masons_debt';
const FEN = 'wk_fen_footing';
const noStamp = (j: string) => j.replace(/"savedAt":\d+/, '"savedAt":0');
/** Two saves byte for byte; a failure shows the first difference, not half a megabyte. */
function sameBytes(a: string, b: string, what: string) {
  if (a === b) return;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  expect(a.slice(Math.max(0, i - 100), i + 60), what).toBe(b.slice(Math.max(0, i - 100), i + 60));
}
const wallAt = (part: DayPart): number => {
  for (let t = 1_700_000_000_000; ; t += 60_000) if (timeOfDay(dayPhase(t)).part === part) return t;
};
/** A player past the guided goals with the book's first page done, at Combat `cl`. */
function hero(cl = 60): Game {
  const g = new Game(newGame('Q', SEED), SEED);
  g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
  g.p.xp.combat = xpForLevel(cl);
  g.p.quests = sanitizeQuests(g.p);
  g.p.quests.d.push('q_bread_bristles');
  g.p.quests.w = 1;
  return g;
}
const says = (g: Game) => {
  const out: string[] = [];
  g.on('chat', (m: { text: string }) => out.push(m.text));
  return out;
};
const atYard = (g: Game) => {
  const st = g.world.station('yard');
  g.p.x = st.x + 0.5;
  g.p.y = st.y + 0.5;
};

describe("Q10b gate: the book's words", () => {
  it('taking and finishing a quest are said with their exact lines', () => {
    const g = hero(20);
    const lines = says(g);
    accept(g, C5);
    g.p.quests!.a[C5].s = QUEST[C5].steps.length - 1;
    g.wallClock = () => wallAt('Dusk');
    atYard(g);
    g.act('use', 'yard');
    expect(questStatus(g, C5)).toBe('ready');
    expect(lines).toContain("Quest taken: The Mason's Debt.");
    expect(lines).toContain("Quest complete: The Mason's Debt. Claim your reward in the Questbook.");
  });
});

describe('Q10b gate: a finished work', () => {
  it('is a sink and nothing else: 200 rounds pay no gold, xp, standing or goods, and the work stands as it was', () => {
    const g = hero(20);
    atYard(g);
    ensureWorks(g.s).laid[FEN] = workTotal(WORK[FEN]);
    const rest = () => JSON.stringify({ ...g.p, inv: 0 });
    const marks = JSON.stringify(g.s.works!.marks);
    const before = rest();
    const contracts = JSON.stringify(g.s.contracts);
    const goldIn = JSON.stringify(g.s.ledger.goldIn);
    const lines = says(g);
    for (let k = 0; k < 200; k++) {
      addMat(g.p.inv, 'blk_slate', 7);
      expect(deliverBlocks(g, FEN, 1e6)).toBe(7);
      expect(countMat(g.p.inv, 'blk_slate')).toBe(0);
    }
    expect(rest()).toBe(before);
    expect(JSON.stringify(g.s.contracts)).toBe(contracts);
    expect(JSON.stringify(g.s.ledger.goldIn)).toBe(goldIn);
    expect(JSON.stringify(g.s.works!.marks)).toBe(marks);
    expect(lines).toEqual([]);
    expect(laidOn(g.s, FEN)).toBe(workTotal(WORK[FEN]));
    expect(coursesDone(g.s, FEN)).toBe(3);
    expect(myShare(g.s, FEN)).toBeLessThanOrEqual(1);
    expect(plaque(g.s, FEN, g.p.name)[0]).toMatchObject({ you: true, n: workTotal(WORK[FEN]) });
  });

  it('C5 step 5 counts across the finish line: 2 blocks of room, then 2 on the finished work, and only once', () => {
    const g = hero(20);
    accept(g, C5);
    g.p.quests!.a[C5].s = 4;
    atYard(g);
    ensureWorks(g.s).laid[FEN] = workTotal(WORK[FEN]) - 2;
    addMat(g.p.inv, 'blk_slate', 4);
    expect(deliverBlocks(g, FEN, 4)).toBe(2);
    expect(g.p.quests!.a[C5]).toMatchObject({ s: 4, c: 2 });
    expect(coursesDone(g.s, FEN)).toBe(3);
    expect(deliverBlocks(g, FEN, 1)).toBe(1);
    expect(deliverBlocks(g, FEN, 1)).toBe(1);
    expect(g.p.quests!.a[C5]).toMatchObject({ s: 5, c: 0 });
    // (more stone after it moves nothing in the book)
    addMat(g.p.inv, 'blk_slate', 4);
    deliverBlocks(g, FEN, 4);
    expect(g.p.quests!.a[C5]).toMatchObject({ s: 5, c: 0 });
  });

  it("the marker of C5 step 5 leads to the Mason's Yard, where the blocks are really laid", () => {
    const g = hero(20);
    accept(g, C5);
    g.p.quests!.a[C5].s = 4;
    pinQuest(g, C5);
    const w = g.world;
    const t = findTarget(markerSpec(g)!.spec, { px: g.p.x, py: g.p.y, nodes: [], stations: w.stations, monsters: [], zoneAt: (x, y) => w.zoneAt(x, y), mapW: w.mapW, mapH: w.mapH })!;
    expect(t).toMatchObject({ kind: 'station', ref: 'yard', label: "Mason's Yard" });
    g.p.x = t.x;
    g.p.y = t.y;
    addMat(g.p.inv, 'blk_slate', 4);
    expect(deliverBlocks(g, FEN, 4)).toBe(4);
    expect(g.p.quests!.a[C5].s).toBe(5);
  });

  it('a work id that is a name every object has lays nothing and does not throw', () => {
    const g = hero(20);
    atYard(g);
    addMat(g.p.inv, 'blk_slate', 4);
    for (const id of ['constructor', '__proto__', 'toString', 'nope']) expect(deliverBlocks(g, id, 4), id).toBe(0);
    expect(countMat(g.p.inv, 'blk_slate')).toBe(4);
  });
});

describe("Q10b gate: a fresh riddle and a v0.205 book", () => {
  it('D6: with the rite and every quest seen this cycle, the new week adds exactly one new offer, the riddle', () => {
    const g = hero();
    let w = 2;
    const posted = (k: number) => ((g.s.time = WEEK_LEN * k + 100), offer(g).some((d) => d.id === WEEK_ID));
    while (!posted(w) || !posted(w + 1)) w++;
    posted(w);
    markSeen(g);
    expect(newOffers(g)).toBe(0);
    posted(w + 1);
    // (a season is shorter than a week: the rite posted now is another one; it is seen, so only the riddle is left)
    markSeen(g, offer(g).map((d) => d.id).filter((id) => id !== WEEK_ID));
    expect(offerSeen(g, WEEK_ID)).toBe(false);
    expect(offer(g).filter((d) => !offerSeen(g, d.id)).map((d) => d.id)).toEqual([WEEK_ID]);
    expect(newOffers(g)).toBe(1);
    expect(questView(g, WEEK_ID)!.fresh).toBe(true);
    expect(freshRiddle(g)?.id).toBe(WEEK_ID);
    markSeen(g, [WEEK_ID]);
    expect(newOffers(g)).toBe(0);
    expect(freshRiddle(g)).toBeNull();
  });

  it('a v0.205 save (bare ids in `seen`, a riddle answered but not claimed): nothing lost or doubled, byte-stable', () => {
    const g0 = hero();
    const w = 3;
    g0.s.time = WEEK_LEN * w + 100;
    g0.p.quests!.a[WEEK_ID] = { s: 1, c: 0, t: WEEK_LEN * w + 10 };
    g0.p.quests!.seen = [...QUESTS.map((q) => q.id), WEEK_ID, ...RITES.map((r) => r.id)].sort();
    g0.p.quests!.rc = { [RITES[0].id]: 0 };
    const j = noStamp(saveJson(g0.s));
    const g = new Game(migrate(JSON.parse(j)), SEED);
    sameBytes(noStamp(saveJson(g.s)), j, 'loaded in a Game');
    sameBytes(noStamp(saveJson(migrate(JSON.parse(j)))), j, 'loaded alone');
    expect(questStatus(g, WEEK_ID)).toBe('ready');
    const gold = g.p.gold;
    expect(claim(g, WEEK_ID)).toBe(true);
    expect(g.p.gold).toBe(gold + weekRiddle(g, w)!.def.reward.gold!);
    expect(claim(g, WEEK_ID)).toBe(false);
    markSeen(g);
    const j2 = noStamp(saveJson(g.s));
    sameBytes(noStamp(saveJson(migrate(JSON.parse(j2)))), j2, 'after the claim');
    // every authored id is still there once, the authored part untouched
    for (const q of QUESTS) expect(g.p.quests!.seen.filter((x) => x === q.id), q.id).toHaveLength(1);
  });

  it('a damaged questRealm or seen list loads into a book that saves the same bytes every time after', () => {
    for (const [qr, seen] of [
      [null, null],
      ['x', 'x'],
      [[], [1, null, {}, 'constructor', '__proto__', 'rq_week', 'rq_week', 'rq_week_2']],
      [{ first: { w3: { by: 'Corin', t: 5, agent: 1 }, w4: { by: 7, t: 1 }, __proto__x: 1 } }, ['z'.repeat(5000)]],
      [{ first: { w3: { by: 'Corin', t: 5, agent: 1, more: 1 } }, extra: 1 }, Array.from({ length: 999 }, (_, i) => `q_${i}`)],
    ] as [unknown, unknown][]) {
      const raw = JSON.parse(saveJson(hero().s));
      raw.questRealm = qr;
      raw.player.quests.seen = seen;
      const j = noStamp(saveJson(new Game(migrate(raw), SEED).s));
      sameBytes(noStamp(saveJson(new Game(migrate(JSON.parse(j)), SEED).s)), j, String(JSON.stringify(qr)));
      const s = migrate(JSON.parse(j));
      if (qr && typeof qr === 'object' && 'first' in qr) expect(firstSolver(s, 3)).toBe('Corin');
      expect(s.player.quests!.seen.length).toBeLessThanOrEqual(256);
    }
  });
});

// ---------------------------------------------------------------- the realm server, port 0, temp folders

const root = mkdtempSync(join(tmpdir(), 'hm-q10b-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const home = join(root, 'home');
const config = (): ServerConfig => ({ ...defaultConfig(home, join(root, 'app')), port: 0, folk: 0, buildDir: join(root, 'no-build'), dataDir: join(home, 'data'), realm: true });
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
function admin(app: ServerApp, path: string, body: unknown): Promise<any> {
  const key = readFileSync(adminKeyFile((app.storage as unknown as { dataDir: string }).dataDir), 'utf8').trim();
  const text = JSON.stringify(body);
  return new Promise((ok, fail) => {
    const req = request({ socketPath: app.adminPath, path, method: 'POST', headers: { 'X-HM-Admin': key, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) } }, (res) => {
      let t = '';
      res.on('data', (c) => (t += c));
      res.on('end', () => ok(JSON.parse(t)));
    });
    req.on('error', fail);
    req.end(text);
  });
}

describe('Q10b gate: the quest ops of a realm server', () => {
  let app: ServerApp;
  let host: RealmHost;
  let client: RealmClient;
  let key = '';
  const acks: { s: number; ok: boolean; err?: string; msg?: string }[] = [];
  const boot = async () => {
    app = await startServer(config(), { log: () => {}, deps: { realm: { warm: 'none', loop: false, maxPlayers: 1, graceMs: 0 }, realmHelloMs: 2000 } });
    await app.realmReady;
    host = oneActs(app.realm!);
    host.game.wallClock = () => 1_700_000_000_000;
  };
  const enter = async () => {
    const at = app;
    const env: RealmClientEnv = {
      api: (path, init) => fetch(at.url + path, { method: init.method ?? 'GET', body: init.body, headers: { 'X-HM-Key': key, 'Content-Type': 'application/json' } }),
      wsUrl: (t) => `ws://127.0.0.1:${at.port}/ws?t=${encodeURIComponent(t)}`,
      WebSocket: globalThis.WebSocket,
      setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 20)),
    };
    client = new RealmClient(env, VERSION);
    client.name = 'Riddler';
    await client.connect();
    (client as unknown as { ws: WebSocket }).ws.addEventListener('message', (e: MessageEvent) => {
      const m = JSON.parse(String(e.data));
      if (m.t === 'ack') acks.push(m.d);
    });
  };
  let seq = 500_000;
  /** A frame straight on the socket, past every check the client makes; its answer. */
  const raw = async (d: string) => {
    const s = ++seq;
    (client as unknown as { ws: WebSocket }).ws.send(`{"t":"op","s":${s},"d":${d}}`);
    for (let k = 0; k < 1500 && !acks.some((a) => a.s === s); k++) await sleep(2);
    await sleep(55); // (stay under the socket's 20 a second)
    return acks.find((a) => a.s === s);
  };
  const op = (o: string, ...a: unknown[]) => raw(JSON.stringify({ o, a }));

  beforeAll(async () => {
    await boot();
    key = String((await admin(app, '/api/admin/invites', { label: 'q10b' })).link).split('#k=')[1];
    await enter();
    const p = host.game.p;
    p.goalsDone = GOAL_ORDER.map((x) => x.id);
    p.quests = sanitizeQuests(p);
    p.quests.d.push('q_bread_bristles');
    p.quests.w = 1;
  }, 120_000);
  afterAll(async () => {
    client?.close();
    await app?.close();
  });

  it('a riddle above the player\'s level is refused (it is not on offer), and taken once they reach it', async () => {
    const g = host.game;
    let w = 0;
    while (weekRiddle(g, w)!.site.band[0] - 3 <= 1) w++;
    g.s.time = WEEK_LEN * w + 100;
    g.p.xp.combat = 0;
    const need = weekRiddle(g, w)!.site.band[0] - 3;
    expect(questStatus(g, WEEK_ID)).toBe('locked');
    expect(await op('questAccept', WEEK_ID)).toMatchObject({ ok: false, err: 'refused', msg: 'That quest is not on offer.' });
    expect(g.p.quests!.a[WEEK_ID]).toBeUndefined();
    g.p.xp.combat = xpForLevel(need);
    expect(await op('questAccept', WEEK_ID)).toMatchObject({ ok: true });
    expect(questStatus(g, WEEK_ID)).toBe('active');
  }, 60_000);

  it('raw hostile frames on every Questbook op: refused as bad, nothing changes, no name leaks onto Object', async () => {
    const g = host.game;
    const book = () => JSON.stringify(g.p.quests, (k, v) => (k === 'p' ? undefined : v));
    const before = book();
    const errors0 = Object.keys(Object.prototype).length;
    const bad = [
      '{"o":"questAccept","a":["__proto__"]}',
      '{"o":"questAccept","a":[{"toString":"rq_week"}]}',
      '{"o":"questAccept","a":{"0":"rq_week","length":1}}',
      '{"o":"questAccept","a":"rq_week"}',
      '{"o":"questPin","a":[["rq_week"]]}',
      '{"o":"questAbandon","a":["constructor"]}',
      '{"o":"questClaim","a":["hasOwnProperty"]}',
      '{"o":"questClaim","a":["RQ_WEEK"]}',
      '{"o":"questHandOver","a":["rq_week\\u0000"]}',
      '{"o":"questSeen","a":[{"__proto__":["rq_week"],"length":1}]}',
      `{"o":"questSeen","a":[${JSON.stringify(Array(500).fill('rq_week'))}]}`,
      `{"o":"questTitle","a":[${JSON.stringify('t'.repeat(4000))}]}`,
      '{"o":"questWelcome","a":[1]}',
      '{"o":"__proto__","a":[]}',
      '{"o":"constructor","a":[]}',
      '{"o":"questAccept","a":["rq_week",1,2,3,4,5,6,7,8]}',
    ];
    for (const d of bad) expect(await raw(d), d.slice(0, 60)).toMatchObject({ ok: false, err: 'bad' });
    // well formed, but not theirs to wear
    for (const t of ['constructor', '__proto__', 'Slatehand']) expect(await op('questTitle', t), t).toMatchObject({ ok: false });
    expect(book()).toBe(before);
    expect(Object.keys(Object.prototype).length).toBe(errors0);
  }, 60_000);

  it('a flood of quest ops is dropped at the socket and leaves the book bounded', async () => {
    await sleep(2500); // a full bucket
    const count = () => (host as unknown as { opsCount: { ok: number; refused: number } }).opsCount;
    const n0 = count().ok + count().refused;
    const ws = (client as unknown as { ws: WebSocket }).ws;
    const t0 = Date.now();
    const kinds = [`{"o":"questSeen","a":[["${WEEK_ID}"]]}`, `{"o":"questAbandon","a":["${WEEK_ID}"]}`, `{"o":"questAccept","a":["${WEEK_ID}"]}`, '{"o":"questAccept","a":["constructor"]}'];
    for (let k = 0; k < 900; k++) ws.send(`{"t":"op","s":${++seq},"d":${kinds[k % kinds.length]}}`);
    await sleep(600);
    const ran = count().ok + count().refused - n0;
    expect(ran).toBeGreaterThan(0);
    expect(ran).toBeLessThanOrEqual(RULES.intents.burst + Math.ceil(((Date.now() - t0) / 1000) * RULES.intents.perS) + 1);
    const q = host.game.p.quests!;
    expect(Object.keys(q.a)).toEqual([WEEK_ID]);
    expect(q.seen.filter((x) => x.startsWith(WEEK_ID))).toHaveLength(1);
    // the next one after a breath is answered as ever
    await sleep(2500);
    expect(await op('questSeen', [WEEK_ID])).toMatchObject({ ok: true });
  }, 60_000);

  it('a restart in the middle of a riddle: the same run, clue and answer, whatever chunks are awake; it still pays once', async () => {
    if (questStatus(host.game, WEEK_ID) !== 'active') expect(await op('questAccept', WEEK_ID)).toMatchObject({ ok: true });
    const g = host.game;
    const w = Math.floor(g.now / WEEK_LEN);
    const r = weekRiddle(g, w)!;
    const run = { ...g.p.quests!.a[WEEK_ID] };
    const later = [1, 2, 3].map((k) => weekRiddle(g, w + k)!.def);
    client.close();
    await app.close();
    await boot();
    await enter();
    const h = host.game;
    expect(h).not.toBe(g);
    expect(questStatus(h, WEEK_ID)).toBe('active');
    expect(h.p.quests!.a[WEEK_ID]).toMatchObject({ s: run.s, c: run.c, t: run.t });
    const r2 = weekRiddle(h, w)!;
    expect(r2.def).toEqual(r.def);
    expect([r2.x, r2.y, r2.item, r2.part]).toEqual([r.x, r.y, r.item, r.part]);
    expect([1, 2, 3].map((k) => weekRiddle(h, w + k)!.def)).toEqual(later);
    // the answer given after the restart, at its place
    h.p.quests!.a[WEEK_ID].s = 1;
    const gold = h.p.gold;
    expect(await op('questClaim', WEEK_ID)).toMatchObject({ ok: true });
    expect(await op('questClaim', WEEK_ID)).toMatchObject({ ok: false });
    expect(h.p.gold).toBe(gold + r.def.reward.gold!);
  }, 120_000);
});

