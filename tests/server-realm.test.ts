// S2.1: the realm runs on the home server, behind a flag (server/realm.ts). Headless, in Node, temp folders only:
// the flag off leaves the server as it was (no realm, S1's tick placeholder); the flag on boots the realm after the
// server listens (`/status` answers during the warm-up), ticks at a fixed rate, keeps several minutes of realm time
// within the tick budget with a player walking the road, and saves on close; the realm and a player come back the same
// after a restart (woven lands, works, beacons, a regional elite's and a camp's timers, ruins and places, the clock,
// the rolls, the character where it stood); the documents carry versions and a migration hook.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RNG } from '../src/core/rng';
import { BASES } from '../src/data/items';
import { xpForLevel } from '../src/data/skills';
import { makeItem } from '../src/game/loot';
import { REALM2_BEACONS } from '../src/data/realm2';
import { REGIONAL_RESPAWN, realm2Anchors } from '../src/game/realm/content';
import { startServer, type ServerApp } from '../server/app';
import { defaultConfig, loadConfig, type ServerConfig } from '../server/config';
import { RealmHost } from '../server/realm';
import { PLAYER_DOC_VERSION, REALM_DOC_VERSION, migratePlayerDoc, migrateRealmDoc, openPlayer } from '../server/realmdocs';
import { DataFormatError, openStorage } from '../server/storage';
import { oneActs } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-realm-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
const fresh = (tag = 'd') => join(root, `${tag}${++n}`);
const configFor = (o: Partial<ServerConfig> = {}): ServerConfig => {
  const home = fresh('home');
  return { ...defaultConfig(home, join(root, 'app')), port: 0, folk: 0, buildDir: join(root, 'no-build'), dataDir: join(home, 'data'), ...o };
};
const status = async (app: ServerApp) => (await (await fetch(`${app.url}/status`)).json()) as Record<string, any>;
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const CLOCK = 1_800_000_000_000;

describe('the realm on the server (S2.1)', () => {
  it('is off by default; with the flag off the server has no realm and S1 tick numbers', async () => {
    expect(defaultConfig(fresh('home')).realm).toBe(false);
    expect(loadConfig({ env: { HM_REALM: '1' }, argv: [], home: fresh('home') }).config.realm).toBe(true);
    const app = await startServer(configFor(), { log: () => {} });
    try {
      expect(app.realm).toBeNull();
      const s = await status(app);
      expect(s.realm).toBeUndefined();
      expect(s.tick).toEqual({ hz: 0, p50Ms: 0, p95Ms: 0, overruns: 0 });
      expect(await app.storage.readDoc('realms/realm2/state')).toBeNull();
    } finally {
      await app.close();
    }
  });

  describe('the flag on: the full boot', () => {
    let app: ServerApp;
    const lines: string[] = [];
    const seen = new Set<string>();
    /** `/status` answers (ok, with the version) while the realm said it was booting. */
    let bootAnswers = 0;
    beforeAll(async () => {
      app = await startServer(configFor({ realm: true }), { log: (l) => lines.push(l) });
      // the server listens before the realm is ready: /status answers through the warm-up
      for (let k = 0; k < 600 && app.realm!.state === 'booting'; k++) {
        const s = await status(app);
        seen.add(s.realm.state);
        if (s.realm.state === 'booting' && s.ok === true && typeof s.version === 'string') bootAnswers++;
        await sleep(100);
      }
      await app.realmReady;
    }, 120_000);
    afterAll(() => app?.close());

    it('builds the realm after listening, then ticks at a fixed rate', async () => {
      // the warm-up yields between slices: /status is served while the realm boots (however far it got by then)
      expect(seen.has('booting')).toBe(true);
      expect(bootAnswers).toBeGreaterThan(0);
      const host = app.realm!;
      expect(host.state).toBe('running');
      expect(host.big.store.size).toBe(1024); // every chunk made, portals too
      expect(host.boot.ms).toBeLessThan(60_000);
      expect(lines.some((l) => /^realm realm2: ready in [\d.]+ s/.test(l))).toBe(true);
      const t0 = host.tickStatus().ticks;
      await sleep(600);
      const st = host.tickStatus();
      expect(st.ticks - t0).toBeGreaterThanOrEqual(5); // ~12 at 20 Hz
      const s = await status(app);
      expect(s.tick).toMatchObject({ hz: 20, overruns: expect.any(Number), awakeChunks: 0, monsters: 0 });
      expect(s.tick.meanMs).toBeLessThan(5); // nobody in: next to nothing a tick
      expect(s.realm).toMatchObject({ state: 'running', players: 0, boot: { chunks: 1024, of: 1024 } });
      // numbers and fixed words only
      const leaves: unknown[] = [];
      const walk = (v: unknown) => (v && typeof v === 'object' ? Object.values(v).forEach(walk) : leaves.push(v));
      walk(s);
      for (const v of leaves) if (typeof v === 'string') expect([s.version, 'running', 'test']).toContain(v);
    });

    it('ticks five minutes of realm time within budget, a player walking the road', async () => {
      const host = oneActs(app.realm!);
      const p = await host.join('walker', 'Walker');
      host.game.wallClock = () => CLOCK;
      p.xp.combat = xpForLevel(30);
      host.game.recalc();
      p.hp = host.game.stats.maxHp;
      const plan = host.big.plan;
      const to = plan.hub('hollin_cross')!;
      const home = plan.hub('brindlehollow')!;
      expect(host.walk('walker', to.musterX, to.musterY)).toBe(true);
      // the loop's timer cannot run between these synchronous ticks (it drops the backlog afterwards)
      const costs: number[] = [];
      let arrived = 0;
      for (let k = 0; k < 5 * 60 * host.hz; k++) {
        costs.push(host.tick());
        if (!host.game.path.length && !host.status().paths.queued) {
          const there = Math.hypot(p.x - to.musterX, p.y - to.musterY) < 20;
          if (there) arrived++;
          host.walk('walker', there ? home.musterX : to.musterX, there ? home.musterY : to.musterY);
        }
      }
      costs.sort((a, b) => a - b);
      const mean = costs.reduce((a, b) => a + b, 0) / costs.length;
      const p95 = costs[Math.floor(costs.length * 0.95)];
      const max = costs[costs.length - 1];
      const step = 1000 / host.hz;
      expect(arrived).toBeGreaterThanOrEqual(1); // the road walked (planned and refined within the path budget)
      expect(host.status().paths.pieces).toBeGreaterThan(2);
      expect(mean).toBeLessThan(step / 10);
      expect(p95).toBeLessThan(step / 4);
      expect(max).toBeLessThan(step * 2);
      const st = host.tickStatus();
      expect(st.awakeChunks).toBeGreaterThan(0);
      expect(st.monsters).toBeGreaterThan(0);
      await host.leave('walker');
      host.tick();
      expect(host.tickStatus().awakeChunks).toBe(0); // nobody in: every chunk asleep
      expect(host.tickStatus().monsters).toBe(0);
    }, 120_000);

    it('saves the realm on close, and the player on leaving', async () => {
      const dataDir = (app.storage as { dataDir: string }).dataDir;
      await app.close();
      expect(app.realm!.state).toBe('stopped');
      const storage = await openStorage({ dataDir, saveVersionsKeep: 2 });
      try {
        const realm = await storage.readDoc<Record<string, unknown>>('realms/realm2/state');
        expect(realm?.doc.v).toBe(REALM_DOC_VERSION);
        expect(await storage.readDoc('realms/realm2/players/walker')).not.toBeNull();
      } finally {
        await storage.close();
      }
    });
  });

  it('a restart brings back the same realm and the player where they stood', async () => {
    const dataDir = fresh('data');
    const open = async () => {
      const storage = await openStorage({ dataDir, saveVersionsKeep: 2 });
      const host = oneActs(await RealmHost.open({ storage, log: () => {}, warm: 'none', loop: false }));
      host.game.wallClock = () => CLOCK;
      return { storage, host };
    };
    let { storage, host } = await open();
    const p = await host.join('p1', 'Tester');
    // a seasoned wanderer in fair gear (as the gate walk's): the elite's pocket is no place for a beginner
    p.xp.combat = xpForLevel(30);
    const r = new RNG(5);
    const done = new Set<string>();
    for (const b of BASES) if (!done.has(b.slot) && !b.leather) done.add(b.slot), (p.equip[b.slot] = makeItem(r, b.id, 2, 24, 3));
    host.game.recalc();
    p.hp = host.game.stats.maxHp;
    const g = host.game;
    const w = host.world;
    const plan = host.big.plan;
    // the realm state: a work built (its land woven), a beacon lit
    const work = plan.works().find((x) => x.available && x.def.weaves)!;
    host.big.build(work.def.id);
    plan.setLit(REALM2_BEACONS[0].id, true);
    // a regional elite slain: a hop near its anchor, the ring awake round it, the kill
    const a = realm2Anchors(plan).find((x) => x.kind === 'elite' && plan.regions()[x.region].id === 'A')!;
    let at: [number, number] | null = null;
    for (let k = 0; k < 16 && !at; k++) {
      const x = Math.round(a.x + Math.cos((k * Math.PI) / 8) * 20);
      const y = Math.round(a.y + Math.sin((k * Math.PI) / 8) * 20);
      if (w.big.walkable(x, y) && !w.big.safeAt(x, y)) at = [x, y];
    }
    p.x = at![0] + 0.5;
    p.y = at![1] + 0.5;
    for (let k = 0; k < 40; k++) host.tick();
    expect(p.stats.deaths).toBe(0);
    const alive = () => host.game.monsters.filter((m) => m.def.id === a.id && !m.dead);
    expect(alive().length).toBe(1);
    g.killMonster(alive()[0], 'p:1');
    for (let k = 0; k < 2; k++) host.tick();
    const away = host.world.spawners.find((s) => s.def.id === a.id)!.nextAt;
    expect(away).toBeGreaterThan(g.now + 600);
    // a camp held, a ruin searched, a cairn stone laid
    const camp = w.awakeCamps()[0];
    expect(camp).toBeTruthy();
    (g.s.camps ??= {})[camp.i] = g.now + 900;
    g.s.ruins = { d: { A_ruin_2: 3 }, dry: 2, n: 5, relics: 1 };
    g.s.places = { found: ['gw_lookout'], seen: ['gw_lookout'], d: {}, stones: 7 };
    for (let k = 0; k < 20; k++) host.tick();
    const doc = JSON.stringify(host.realmDoc());
    const ch = JSON.stringify(p);
    const time = g.now;
    const campAt = { x: camp.x, y: camp.y };
    await host.close();
    await storage.close();

    ({ storage, host } = await open());
    try {
      // the realm as saved, before anyone comes in (timers wait for their chunks to wake)
      expect(JSON.stringify(host.realmDoc())).toBe(doc);
      expect(host.game.now).toBe(time);
      expect(host.big.plan.isWoven(work.def.weaves!)).toBe(true);
      expect(host.big.plan.works().find((x) => x.def.id === work.def.id)!.built).toBe(true);
      expect(host.big.plan.line().find((b) => b.id === REALM2_BEACONS[0].id)!.lit).toBe(true);
      expect(host.game.s.ruins).toMatchObject({ d: { A_ruin_2: 3 }, n: 5 });
      expect(host.game.s.places!.stones).toBe(7);
      // the player comes back where they stood, as they were
      const back = await host.join('p1');
      expect(JSON.stringify(back)).toBe(ch);
      for (let k = 0; k < 40; k++) host.tick();
      // the elite is still away (its timer, not a fresh spawner), the camp still held
      expect(alive().length).toBe(0);
      expect(host.world.spawners.find((s) => s.def.id === a.id)!.nextAt).toBe(away);
      const camp2 = host.world.camps.find((c) => c.x === campAt.x && c.y === campAt.y)!;
      expect(host.game.s.camps?.[camp2.i]).toBeGreaterThan(host.game.now);
      // ~30 min on (its jitter too): the elite is back
      expect(away - time).toBeLessThan(REGIONAL_RESPAWN + 30);
      host.game.s.time += REGIONAL_RESPAWN + 30;
      for (let k = 0; k < 30; k++) host.tick();
      expect(alive().length).toBe(1);
    } finally {
      await host.close();
      await storage.close();
    }
  }, 120_000);

  it('documents carry a version: a newer one is refused, unknown ids are dropped, characters migrate', () => {
    expect(() => migrateRealmDoc({ v: REALM_DOC_VERSION + 1 })).toThrow(DataFormatError);
    // an old-format fixture: version 1, a content id this build does not know, a broken timer
    const old = migrateRealmDoc({
      v: 1,
      id: 'realm2',
      seed: 1122,
      genVersion: 1,
      plan: { woven: ['A', 'not_a_land'], built: ['not_a_work'], lit: [REALM2_BEACONS[0].id, 'x'] },
      timers: { elites: [[5, 100], ['bad', 1]], camps: [] },
      rng: 42,
      world: { time: 12 },
    });
    expect(old.plan).toEqual({ woven: ['A'], built: [], lit: [REALM2_BEACONS[0].id] });
    expect(old.timers.elites).toEqual([[5, 100]]);
    expect(old.rng).toBe(42);
    expect(() => migratePlayerDoc({ v: 99, character: {} })).toThrow(DataFormatError);
    // a character from an older document: the game's own migrations fill what it lacks
    const pd = migratePlayerDoc({ v: 1, id: 'p1', character: { name: 'Old', x: 10.5, y: 12.5, hp: 50, gold: 3, xp: {}, inv: [], equip: {}, stats: {}, goalsDone: [] } });
    expect([pd.v, pd.n, pd.seq, pd.world]).toEqual([PLAYER_DOC_VERSION, 0, 0, {}]);
    const old2 = openPlayer(pd, { time: 0, agents: [] }).character;
    expect(old2.name).toBe('Old');
    expect(old2.x).toBe(10.5);
    expect(Array.isArray(old2.stash)).toBe(true);
    expect(Array.isArray(old2.tonics)).toBe(true);
  });
});
