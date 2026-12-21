// Q10 (quests phase 2 QA) on the realm server path: the Questbook's ops (`act`, ui/questbook.ts questOp) sent to a
// realm host on port 0 (temp folders, the realm loop off, the test ticks it). A chapter 2 quest is taken, set aside,
// resumed and claimed through ops with both copies agreeing; the notices (the week's riddle, the season's rite) through
// the same ops are a failing test (D7: the server's quest-argument check knows only the authored quests).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer, VERSION, type ServerApp } from '../server/app';
import { adminKeyFile } from '../server/auth';
import { defaultConfig, type ServerConfig } from '../server/config';
import type { RealmHost } from '../server/realm';
import { RealmClient, type RealmClientEnv } from '../src/net/realmclient';
import { Game } from '../src/game/game';
import { HARNESS_START, buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { bindGame } from '../src/net/realmview';
import { act, OPS, opArgs } from '../src/game/ops';
import { offer, questStatus, sanitizeQuests } from '../src/game/quests';
import { BOOK_GOAL, QUEST } from '../src/data/quests';
import { RITES } from '../src/data/questrites';
import { GOAL_ORDER } from '../src/game/goals';
import { WEEK_ID } from '../src/game/notices';
import { newGame } from '../src/game/save';

const root = mkdtempSync(join(tmpdir(), 'hm-q10-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const configFor = (): ServerConfig => {
  const home = join(root, 'home');
  return { ...defaultConfig(home, join(root, 'app')), port: 0, buildDir: join(root, 'no-build'), dataDir: join(home, 'data'), realm: true };
};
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
const envFor = (app: ServerApp, key: string): RealmClientEnv => ({
  api: (path, init) => fetch(app.url + path, { method: init.method ?? 'GET', body: init.body, headers: { 'X-HM-Key': key, 'Content-Type': 'application/json' } }),
  wsUrl: (t) => `ws://127.0.0.1:${app.port}/ws?t=${encodeURIComponent(t)}`,
  WebSocket: globalThis.WebSocket,
  setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 20)),
});

describe('Q10: phase 2 quests through the realm server (port 0)', () => {
  let app: ServerApp;
  let host: RealmHost;
  let client: RealmClient;
  let cg: Game;
  const answers: { o: string; ok: boolean; err?: string; msg?: string }[] = [];
  const flow = async (ticks = 4) => {
    for (let k = 0; k < ticks; k++) {
      host.tick();
      if (k % 2) await sleep(1);
      cg?.update(1 / 20);
    }
    for (let k = 0; k < 20; k++) await sleep(2);
    cg?.update(1 / 60);
  };
  const ask = async (fn: () => unknown) => {
    const n = answers.length;
    fn();
    for (let k = 0; k < 3000 && answers.length === n; k++) await sleep(2);
    expect(answers.length, 'an answer came').toBe(n + 1);
    await flow();
    return answers[n];
  };
  const same = () => expect(JSON.stringify(cg.p.quests)).toBe(JSON.stringify(host.game.p.quests));

  beforeAll(async () => {
    app = await startServer(configFor(), { log: () => {}, deps: { realm: { warm: 'none', loop: false }, realmHelloMs: 2000 } });
    await app.realmReady;
    host = app.realm!;
    host.game.wallClock = () => 1_700_000_000_000;
    const r = await admin(app, '/api/admin/invites', { label: 'q10' });
    const key = String(r.link).split('#k=')[1];
    client = new RealmClient(envFor(app, key), VERSION);
    client.name = 'Quester';
    await client.connect();
    const v = client.view;
    const cfg = harnessRealm();
    const world = buildHarnessWorld(cfg, HARNESS_START, v.sites.plan as never);
    const state = harnessState(v.player!.name);
    state.player = v.player!;
    state.time = v.time;
    cg = new Game(state, 7, cfg, world);
    bindGame(cg, v, client);
    const prev = v.onOpAnswer;
    v.onOpAnswer = (o, ok, err, msg) => (answers.push({ o, ok, err, msg }), prev?.(o, ok, err, msg));
    // past goal gear, the book's first page done, combat 60 (the realm's side; the client follows)
    const g = host.game;
    const p = g.p;
    p.goalsDone = GOAL_ORDER.map((x) => x.id);
    p.xp.combat = 99_999_999;
    p.quests = sanitizeQuests(p);
    p.quests.d.push('q_bread_bristles');
    p.quests.w = 1;
    g.emit('goals');
    g.emit('quests');
    await flow();
  }, 120_000);
  afterAll(() => {
    client?.close();
    return app?.close();
  });

  it('a chapter 2 quest the realm offers: taken, set aside, resumed and claimed through ops; both copies agree', async () => {
    const g = host.game;
    const p = g.p;
    void BOOK_GOAL;
    const ch2 = ['q_threefold', 'q_ring_company', 'q_sleepers_count', 'q_masons_debt', 'q_kiln_letters', 'q_borrowed_beat'];
    const on = offer(g).map((d) => d.id);
    if (process.env.DIAG) console.log('server realm offers:', on.join(' '));
    // (the realm-server world is the Realm 2.0 harness: a quest whose `sites` it lacks is simply not offered)
    const id = ch2.find((x) => on.includes(x)) ?? 'q_ring_company';
    if (!on.includes(id)) expect(questStatus(g, id)).toBe('locked');
    if (!on.includes(id)) return;
    expect(await ask(() => act(cg, 'questAccept', id))).toMatchObject({ o: 'questAccept', ok: true });
    p.quests!.a[id].s = 1;
    g.emit('quests');
    await flow();
    expect(await ask(() => act(cg, 'questAbandon', id))).toMatchObject({ ok: true });
    expect(p.quests!.a[id]).toMatchObject({ s: 1, x: 1 });
    expect(await ask(() => act(cg, 'questAccept', id))).toMatchObject({ ok: true });
    expect(p.quests!.a[id].s).toBe(1);
    p.quests!.a[id].s = QUEST[id].steps.length;
    g.emit('quests');
    await flow();
    const gold = p.gold;
    expect(await ask(() => act(cg, 'questClaim', id))).toMatchObject({ o: 'questClaim', ok: true });
    expect(p.gold).toBe(gold + QUEST[id].reward.gold!);
    expect(p.quests!.d).toContain(id);
    expect(await ask(() => act(cg, 'questClaim', id))).toMatchObject({ ok: false });
    await flow();
    same();
  }, 120_000);

  // D7 (builder): ops.ts `isQuest` accepts only ids in QUEST, so the server refuses every op on a notice as a bad
  // shape: `questAccept('rq_week')`, `questAccept('rt_<season>')`, `questClaim`, and `questSeen` of the book's offer list
  // (which includes the notices, so the "!" badge of a server player never clears). Solo play is unaffected (`act` runs
  // locally without the check). The server's realm DOES post the week's riddle: a server player sees it and cannot take it.
  it.fails('D7: the server takes the notices through the Questbook ops (the week\'s riddle, a rite, the seen list)', async () => {
    // the harness realm posts the week's riddle (its Available tab shows it), but the server refuses its Take
    expect(offer(host.game).map((d) => d.id)).toContain(WEEK_ID);
    expect(await ask(() => act(cg, 'questAccept', WEEK_ID))).toMatchObject({ o: 'questAccept', ok: true });
    const g = new Game(newGame('Q', 4242), 4242);
    for (const id of [WEEK_ID, RITES[0].id]) {
      expect(opArgs(OPS.questAccept, [id], g), id).not.toBeNull();
      expect(opArgs(OPS.questClaim, [id], g), id).not.toBeNull();
    }
    expect(opArgs(OPS.questSeen, [[WEEK_ID, 'q_red_hour']], g)).not.toBeNull();
    // and over the wire
    const r = await ask(() => cg.remoteOp!('questSeen', [[WEEK_ID]]));
    expect(r).toMatchObject({ ok: true });
  }, 60_000);

  // docs/design/quests.md "Q10b fixes", the op table (ticket W2.2). On opArgs, for questAccept, questAbandon, questPin,
  // questClaim and questHandOver: [WEEK_ID] fits; refused (null): 'constructor', '__proto__', 'toString', 'rq_week_3',
  // 'rt_', '', 7, {}, [WEEK_ID], a 5000-letter string, and [WEEK_ID, 1]. questSeen: every quest and notice id together
  // fits (32 at most); refused: a repeat, a list with 'constructor', a list of 33. Over the wire: questAccept of a rite
  // out of season answers refused with 'That quest is not on offer.'; the same questSeen twice answers ok both times.
  it.todo('Q10b: hostile shapes on a notice op are refused, a repeated seen list is not an error');
});
