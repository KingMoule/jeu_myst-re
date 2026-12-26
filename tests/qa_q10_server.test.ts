// Q10 (quests phase 2 QA) on the realm server path: the Questbook's ops (`act`, ui/questbook.ts questOp) sent to a
// realm host on port 0 (temp folders, the realm loop off, the test ticks it). A chapter 2 quest is taken, set aside,
// resumed and claimed through ops with both copies agreeing; the notices (the week's riddle, the season's rite) through
// the same ops (D7, fixed in Q10b), and what those ops refuse.
import { REALM_CLOSED_QUESTS } from '../src/data/quests';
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
import { defOf, offer, questStatus, sanitizeQuests } from '../src/game/quests';
import { BOOK_GOAL, MAX_ACTIVE, QUEST } from '../src/data/quests';
import { RITES } from '../src/data/questrites';
import { GOAL_ORDER } from '../src/game/goals';
import { WEEK_ID, weekIndex } from '../src/game/notices';
import { seasonDef, seasonIndex } from '../src/game/seasons';
import { newGame } from '../src/game/save';
import { oneActs } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-q10-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const configFor = (): ServerConfig => {
  const home = join(root, 'home');
  return { ...defaultConfig(home, join(root, 'app')), port: 0, folk: 0, buildDir: join(root, 'no-build'), dataDir: join(home, 'data'), realm: true };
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
    app = await startServer(configFor(), { log: () => {}, deps: { realm: { warm: 'none', loop: false, maxPlayers: 1, graceMs: 0 }, realmHelloMs: 2000 } });
    await app.realmReady;
    host = oneActs(app.realm!);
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

  // D7, fixed in Q10b: the quest ops take a notice id as well as an authored one, and a notice's sites are the whole realm's.
  it('D7: the server takes the notices through the Questbook ops (the week\'s riddle, a rite, the seen list)', async () => {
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

  // docs/design/quests.md "Q10b fixes", the op table: the server's argument checks, then the same over the wire.
  const ONE_ID = ['questAccept', 'questAbandon', 'questPin', 'questClaim', 'questHandOver'] as const;
  const NOTICES = [WEEK_ID, ...RITES.map((r) => r.id)];
  const op = (o: string, ...a: unknown[]) => ask(() => cg.remoteOp!(o, a));
  /** The book without the riddle's play-time count (it ticks by itself). */
  const book = () => JSON.stringify(host.game.p.quests, (k, v) => (k === 'p' ? undefined : v));

  it('Q10b: hostile shapes on a notice op are refused, a repeated seen list is not an error', async () => {
    const g = new Game(newGame('Q', 4242), 4242);
    expect(NOTICES).toHaveLength(5);
    const hostile: unknown[] = ['constructor', '__proto__', 'toString', 'rq_week_3', 'rt_', '', 7, true, {}, [WEEK_ID], [WEEK_ID, 1], 'a'.repeat(5000)];
    for (const o of ONE_ID) {
      for (const id of NOTICES) expect(opArgs(OPS[o], [id], g), `${o} ${id}`).toEqual([id]);
      hostile.forEach((v, i) => expect(opArgs(OPS[o], [v], g), `${o} hostile #${i}`).toBeNull());
      expect(opArgs(OPS[o], [WEEK_ID, 1], g), `${o}: an extra argument`).toBeNull();
      expect(opArgs(OPS[o], WEEK_ID, g), `${o}: not a list of arguments`).toBeNull();
      // none at all: only the pin takes it (unpin)
      for (const none of [[], [null], [undefined]]) expect(opArgs(OPS[o], none, g), `${o}: no id`).toEqual(o === 'questPin' ? [undefined] : null);
    }

    const all = [...Object.keys(QUEST), ...NOTICES];
    expect(all.length).toBeLessThanOrEqual(256);
    expect(opArgs(OPS.questSeen, [all], g)).toEqual([all]);
    const lists: unknown[] = [[WEEK_ID, WEEK_ID], [WEEK_ID, 'constructor'], ['__proto__'], ['toString'], ['rq_week_3'], ['rt_'], [''], [7], [{}], [null], [[WEEK_ID]], ['a'.repeat(5000)], Array(257).fill(WEEK_ID)];
    lists.forEach((l, i) => expect(opArgs(OPS.questSeen, [l], g), `list #${i}`).toBeNull());
    for (const v of [WEEK_ID, 7, true, {}, { length: 1, 0: WEEK_ID }, null, undefined]) expect(opArgs(OPS.questSeen, [v], g), `not a list: ${JSON.stringify(v)}`).toBeNull();
    expect(opArgs(OPS.questSeen, [[WEEK_ID], 1], g), 'an extra argument').toBeNull();
    // the cap alone: this build has fewer than 257 ids, so lend it some (256 distinct known ids fit, 257 do not)
    const lent = Array.from({ length: 257 }, (_, i) => `q_cap_${i}`);
    try {
      for (const id of lent) QUEST[id] = QUEST.q_red_hour;
      expect(opArgs(OPS.questSeen, [lent.slice(0, 256)], g)).not.toBeNull();
      expect(opArgs(OPS.questSeen, [lent], g)).toBeNull();
    } finally {
      for (const id of lent) delete QUEST[id];
    }

    // over the wire: a bad shape answers 'bad' and nothing changes
    const before = book();
    for (const o of ONE_ID) {
      for (const v of ['constructor', '__proto__', 7]) expect(await op(o, v), `${o} ${v}`).toMatchObject({ ok: false, err: 'bad' });
      expect(await op(o, WEEK_ID, 1), `${o}: an extra argument`).toMatchObject({ ok: false, err: 'bad' });
    }
    expect(await op('questSeen', [WEEK_ID, WEEK_ID])).toMatchObject({ ok: false, err: 'bad' });
    expect(await op('questSeen', ['constructor'])).toMatchObject({ ok: false, err: 'bad' });
    expect(book()).toBe(before);

    // a seen list with nothing new in it is done, not refused; a notice keeps one entry
    expect(await op('questSeen', [WEEK_ID])).toMatchObject({ o: 'questSeen', ok: true });
    const seen = [...host.game.p.quests!.seen];
    expect(await op('questSeen', [WEEK_ID])).toMatchObject({ o: 'questSeen', ok: true });
    expect(host.game.p.quests!.seen).toEqual(seen);
    expect(seen.filter((x) => x.startsWith(WEEK_ID))).toHaveLength(1);
  }, 120_000);

  it('Q10b: a notice op refuses what the book does not allow: not on offer, 8 running, not running, not ready, paid once', async () => {
    const g = host.game;
    const p = g.p;
    const no = { ok: false, err: 'refused' };
    const notOnOffer = { ...no, msg: 'That quest is not on offer.' };
    const season = seasonDef(seasonIndex(g.now)).id;
    const inSeason = RITES.find((r) => r.season === season)!.id;
    const outOfSeason = RITES.find((r) => r.season !== season)!.id;
    // (the riddle was taken by the D7 test above)
    expect(questStatus(g, WEEK_ID)).toBe('active');

    // questAccept: not posted now, or its `needs` not met
    expect(await op('questAccept', outOfSeason)).toMatchObject(notOnOffer);
    const done = p.quests!.d;
    // (the realm does not offer that page yet and does not wait for it: opened here, so the gate itself is tried)
    REALM_CLOSED_QUESTS.delete('q_bread_bristles');
    p.quests!.d = done.filter((x) => x !== 'q_bread_bristles');
    expect(await op('questAccept', inSeason)).toMatchObject(notOnOffer);
    p.quests!.d = done;
    // at most MAX_ACTIVE running
    const kept = JSON.stringify(p.quests);
    const others = Object.keys(QUEST).filter((id) => !p.quests!.a[id] && !p.quests!.d.includes(id)).slice(0, MAX_ACTIVE - 1);
    for (const id of others) p.quests!.a[id] = { s: 0, c: 0, t: g.now };
    expect(await op('questAccept', inSeason)).toMatchObject({ ...no, msg: `You can follow ${MAX_ACTIVE} quests at once. Set one aside first.` });
    expect(p.quests!.a[inSeason]).toBeUndefined();
    p.quests = JSON.parse(kept);
    sanitizeQuests(p);

    // not running: nothing to set aside, pin or claim; no notice has a stand-in; running is not ready
    for (const o of ['questAbandon', 'questPin', 'questClaim']) expect(await op(o, inSeason), o).toMatchObject(no);
    expect(await op('questHandOver', WEEK_ID)).toMatchObject({ ...no, msg: 'Nobody here is waiting for that.' });
    expect(await op('questClaim', WEEK_ID)).toMatchObject(no);

    // ready: paid once, the run goes and `rc` holds the week; it cannot be taken again that week
    const run = p.quests!.a[WEEK_ID];
    const week = weekIndex(run.t);
    const reward = defOf(g, WEEK_ID)!.reward.gold!;
    run.s = 1;
    g.emit('quests');
    await flow();
    const gold = p.gold;
    expect(await op('questClaim', WEEK_ID)).toMatchObject({ o: 'questClaim', ok: true });
    expect(p.gold).toBe(gold + reward);
    expect(p.quests!.a[WEEK_ID]).toBeUndefined();
    expect(p.quests!.rc[WEEK_ID]).toBe(week);
    expect(await op('questClaim', WEEK_ID)).toMatchObject(no);
    expect(await op('questAccept', WEEK_ID)).toMatchObject(notOnOffer);
    expect(p.gold).toBe(gold + reward);
    same();
  }, 120_000);
});
