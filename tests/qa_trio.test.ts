// QA of the three joined lots (bodies, the held page, chat), by scenarios of its own.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MONSTER } from '../src/data/monsters';
import { xpForLevel } from '../src/data/skills';
import { RNG } from '../src/core/rng';
import { behaviorOnHit, blowReach, initBehavior, midMove, winded } from '../src/game/behaviors';
import { fillLine, partOfDay, saidPlace } from '../src/game/chatter';
import { Game } from '../src/game/game';
import { startFolk } from '../src/game/realm/folk';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { makeRegional } from '../src/game/regionals';
import { newTown } from '../src/game/townwork';
import { RealmClient } from '../src/net/realmclient';
import { RealmView, bindGame } from '../src/net/realmview';
import { WIND_UP, follow, newGait, sight, stepOf } from '../src/render/bodylang';
import { DAY_CYCLE_MS, daylight } from '../src/render/daylight';
import { WICK, as, open, put, viewer, type Opened } from './s36-kit';

describe('a creature busy with its own move', () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-qatrio-'));
  let o: Opened;
  let at: [number, number];
  beforeAll(async () => {
    o = await open(join(root, 'r'), { folk: 0 });
    await o.host.join(WICK, 'Wick');
    at = o.host.world.approachTile(856, 931, 858, 931)!;
    put(o.host, WICK, at[0], at[1]);
    for (let k = 0; k < 30; k++) o.host.tick();
  }, 60_000);
  afterAll(async () => {
    await o.close();
    rmSync(root, { recursive: true, force: true });
  });

  it('strikes no plain blow, and its page has none to draw back for', () => {
    const cfg = harnessRealm();
    const world = buildHarnessWorld(cfg);
    let held = 0;
    for (const id of ['fen_leaper', 'siltcoil', 'bramblekite', 'slagheaver', 'stonebrow_ram', 'shingle_urchin', 'old_clatterjack', 'hollin_stag', 'reedback_snapper', 'gristlejaw']) {
      const h = o.host;
      const g = h.game;
      const ref = g.roster[0].ref;
      g.monsters = [];
      g.projectiles = [];
      put(h, WICK, at[0], at[1]);
      const m = g.spawnLoose(MONSTER[id], 30, at[0] + 2, at[1] + 0.5);
      initBehavior(m);
      makeRegional(m);
      m.maxHp = m.hp = 1e8;
      const v = new RealmView();
      let clk = 0;
      v.clock = () => clk;
      const wire = (t: string, d: unknown) => v.apply(JSON.parse(JSON.stringify({ t, d })));
      const vw = viewer(h, WICK);
      wire('snap', vw.snap());
      const st = harnessState('Wick', 7);
      st.player = v.player!;
      st.time = v.time;
      const page = new Game(st, 7, cfg, world);
      const { step } = bindGame(page, v, { send: () => {} });
      const tick = g.updateMonsters.bind(g);
      g.updateMonsters = (dt: number) => {
        const [was, busy] = [m.atkTimer, midMove(g, m)];
        tick(dt);
        if (busy && midMove(g, m) && !winded(g, m) && was - dt <= 0) expect(m.atkTimer, `${id} struck in the middle of its move`).not.toBeCloseTo(m.boss ? 1.3 : 1.6, 6);
      };
      let told = 0;
      try {
        for (let f = 0; f < 350; f++) {
          as(h, WICK, () => {
            g.p.xp.combat = xpForLevel(60);
            g.p.hp = g.stats.maxHp = 1e6;
            g.invuln = 0;
            g.path = [];
            g.action = null;
            g.p.x = at[0] + 0.5;
            g.p.y = at[1] + 0.5;
          });
          g.monsters = g.monsters.filter((q) => q === m);
          m.target ??= ref;
          if (f % 20 === 0) behaviorOnHit(g, m, ref, false, 1);
          clk = f / 10 + 0.1;
          wire('d', vw.frame(2));
          step(0.1);
          const q = page.monsters.find((x) => x.id === m.id)!;
          if (q.target && q.atkTimer > 0 && q.atkTimer < WIND_UP && Math.hypot(page.p.x - q.x, page.p.y - q.y) <= blowReach(q) + 0.3) (told++, midMove(page, q) && held++);
        }
      } finally {
        delete (g as Partial<Game>).updateMonsters;
      }
      expect(told, id).toBeGreaterThan(5);
    }
    // (what the page would have shown without `midMove`: the timer runs on through a volley, a wave, a sweep)
    expect(held).toBeGreaterThan(10);
  }, 120_000);
});

describe('a body that comes back into view', () => {
  it('starts from rest: no steps for the ground covered unseen, no blow drawn back for long ago', () => {
    const b = newGait(10, 10);
    for (let t = 0; t < 1; t += 1 / 60) (sight(b, 10 + t * 2, 10, t), follow(b, 10 + t * 2, 10, 1 / 60, 1.5));
    expect(b.walk).toBe(1);
    b.back = 0.9;
    for (let t = 21; t < 21.5; t += 1 / 60) {
      sight(b, 13, 10, t);
      follow(b, 13, 10, 1 / 60, 1.5);
      expect([stepOf(b), b.v, b.back]).toEqual([0, 0, 0]);
    }
  });
});

describe('the held page over 400 random evenings', () => {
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
  const turn = async () => {
    for (let k = 0; k < 12; k++) await Promise.resolve();
  };
  it('hears all of the socket it ends on, in order, whatever breaks; a last word once, and no socket after it', async () => {
    for (let seed = 1; seed <= 400; seed++) {
      const r = new RNG(seed);
      Sock.all = [];
      let later: (() => void)[] = [];
      const c = new RealmClient({ api: async () => ({ ok: true, json: async () => ({ ok: true, ticket: 't' }) }) as unknown as Response, wsUrl: () => 'ws://x', WebSocket: Sock as unknown as typeof WebSocket, setTimeout: (f) => later.push(f) }, 'b');
      const heard: string[] = [];
      let n = 0;
      let broke = 0;
      const stops: string[] = [];
      c.onError = () => void broke++;
      c.onStop = (why) => (stops.push(why), heard.push('stop'));
      c.view.apply = (m: { t: string; d?: { n?: number } }) => {
        heard.push(`${m.t}${m.d?.n}`);
        if (m.t === 'x') throw new Error('broke');
      };
      const say = (t: string, d: object = {}) => {
        const id = ++n;
        Sock.all[Sock.all.length - 1].onmessage!({ data: JSON.stringify({ t, d: { n: id, ...d } }) });
        return `${t}${id}`;
      };
      const first = c.connect();
      await turn();
      let sent = [say('snap')];
      await first;
      c.hold();
      const before = heard.length;
      let up = true;
      let over = false;
      for (let k = r.int(3, 25); k > 0 && !over; k--) {
        const what = r.next();
        if (!up) {
          const go = later;
          later = [];
          go.forEach((f) => f());
          await turn();
          up = true;
          sent = [];
          if (r.chance(0.7)) sent.push(say('snap'));
        } else if (what < 0.25) {
          Sock.all[Sock.all.length - 1].onclose!();
          await turn();
          up = false;
        } else if (what < 0.32) {
          sent.push(say('bye', { reason: 'revoked' }), 'stop');
          over = true;
        } else sent.push(say(what < 0.5 ? 'x' : 'd'));
      }
      const sockets = Sock.all.length;
      if (over && r.chance(0.6)) Sock.all[sockets - 1].onclose!();
      expect(heard.length, `seed ${seed}: nothing is heard while held`).toBe(before);
      c.release();
      const want = up ? sent : [];
      expect(heard.slice(before), `seed ${seed}`).toEqual(want[0] === heard[0] ? want.slice(1) : want);
      expect(stops, `seed ${seed}`).toEqual(over ? ['revoked'] : []);
      later.forEach((f) => f());
      await turn();
      if (over) expect(Sock.all.length, `seed ${seed}: no socket after a last word`).toBe(sockets);
      if (want.some((w) => w.startsWith('x'))) expect(broke).toBeGreaterThan(0);
    }
  });
});

describe('chat at its hour', () => {
  it('says midday when the sun stands high, never as it sets, and speaks of the lamps out of the daylight', () => {
    const cfg = harnessRealm();
    const g = new Game(harnessState('T', 7), 7, cfg, buildHarnessWorld(cfg));
    let phase = 0;
    g.wallClock = () => DAY_CYCLE_MS * (1000 + phase);
    startFolk(g, 60);
    g.s.town = newTown();
    const a = g.sim.online()[0];
    const ids = () => (g.sim.chatter as unknown as { facts(a: unknown): { id: string }[] }).facts(a).map((f) => f.id);
    let noon = 0;
    for (phase = 0; phase < 1; phase += 0.01) {
      const said = ids();
      if (said.includes('hour.midday')) {
        noon++;
        expect(partOfDay(g.wallClock()), `phase ${phase}`).toBe('day');
        expect(Math.abs(daylight(phase).sunX), `phase ${phase}`).toBeLessThan(8);
      }
      expect(said.some((id) => id.startsWith('mark.lamps')), `phase ${phase}`).toBe(partOfDay(g.wallClock()) !== 'day');
    }
    expect(noon).toBeGreaterThan(5);
  }, 60_000);
  it("puts one article before a guild's name", () => {
    expect(fillLine('the colours of {guild}', { guild: saidPlace('The Quiet Antler') })).toBe('the colours of the Quiet Antler');
  });
});
