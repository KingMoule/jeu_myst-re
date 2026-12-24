// What goes by on the roads (audio/roadear.ts, roadsound.ts), the Kiln told to the ear (kilncues.ts), the sounds the game asks
// for against those the engine has, and the lighter set of a phone (synth.ts Throng). Levels: scripts/soundcheck.mjs.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FieldSound } from '../src/audio/fieldsound';
import { KilnCues, LOOKED_AWAY, burnOf } from '../src/audio/kilncues';
import { questCue } from '../src/audio/questcues';
import { MOST_STROKES, ROAD_REACH, forgetRoad, newRoadEar, scanRoad, strokesFor } from '../src/audio/roadear';
import { ROAD_CAPS, RoadSound } from '../src/audio/roadsound';
import { IDLE_STOP } from '../src/audio/scene';
import { SFX_KINDS, Sfx, isSfxKind, type SfxKind } from '../src/audio/sfx';
import { LITE_ROOM, Throng, throng } from '../src/audio/synth';
import { Warnings } from '../src/audio/warnings';
import { WARE } from '../src/data/kiln';
import { caravanRuntime } from '../src/game/caravans';
import { Game } from '../src/game/game';
import { fireAt } from '../src/game/kilnfire';
import { campRuntime } from '../src/game/roadcamps';
import { WEEK_ID } from '../src/game/notices';
import { FORWARD_EVENTS } from '../src/game/realm/wire';
import { newGame } from '../src/game/save';
import { workSites } from '../src/render/workstages';
import { fake } from './fakeaudio';

beforeEach(() => {
  throng.lite = false;
});

function stage() {
  const g = new Game(newGame('Listener'));
  const ear = newRoadEar();
  const s = new RoadSound();
  const { ctx, out } = fake();
  const wagon = (x: number, y = 0) => (caravanRuntime(g).cv = { slot: 1, x: g.p.x + x, y: g.p.y + y } as never);
  /** `each` moves things before each look, four a second. */
  const run = (secs: number, how: { each?: (t: number) => void; out?: typeof out | null; back?: boolean } = {}) => {
    for (let i = 0; i < Math.round(secs * 20); i++) {
      ctx.currentTime += 0.05;
      if (i % 5 === 0) how.each?.(i / 20), scanRoad(g, ear);
      s.update(0.05, ear, how.out === undefined ? out : how.out, how.back);
      expect(s.busy(ctx.currentTime)).toBeLessThanOrEqual(Object.values(ROAD_CAPS).reduce((a, b) => a + b, 0));
    }
  };
  return { g, ear, s, ctx, wagon, run };
}

describe('the roads', () => {
  it('with nothing on them nothing is built', () => {
    const { s, ctx, run, ear } = stage();
    const before = ctx.nodes;
    run(30);
    expect([ear.on, s.built, ctx.nodes]).toEqual([false, false, before]);
  });

  it('wheels are heard only while the wagon rolls; where it stands, the ox and its harness', () => {
    const { s, ear, wagon, run } = stage();
    wagon(4);
    run(900);
    expect(ear.rolls).toBe(false);
    expect(Object.keys(s.played).sort()).toEqual(['bell', 'harness', 'snort']);
    const t = stage();
    t.run(120, { each: (at) => t.wagon(4 + (at % 2 < 1 ? at % 1 : 1 - (at % 1))) });
    expect(t.s.played.wheels).toBeGreaterThan(15);
    expect(t.s.played.hoof).toBeGreaterThan(8);
    expect(t.s.played.snort).toBeUndefined();
  });

  it('the bell carries furthest, and is rung most by one that draws near', () => {
    const { ear, wagon, run } = stage();
    run(20, { each: (t) => wagon(40 - 1.3 * t) });
    expect([ear.nears, ear.wheels.v > 0, ear.bell.v > 0]).toEqual([true, true, true]);
    expect(ear.bell.pan).toBeGreaterThan(0.5);
    const was = ear.bell.v;
    run(20, { each: (t) => wagon(-14 - 1.3 * t) });
    expect(ear.nears).toBe(false);
    expect(ear.bell.pan).toBeLessThan(-0.5);
    expect([ear.wheels.v, ear.bell.v > 0, ear.bell.v < was]).toEqual([0, true, true]);
    const rung = (from: number, per: number) => {
      let n = 0;
      for (let k = 0; k < 6; k++) {
        const q = stage();
        q.run(25, { each: (t) => q.wagon(from + per * t) });
        n += q.s.played.bell ?? 0;
      }
      return n;
    };
    expect(rung(38, -1.3)).toBeGreaterThan(rung(6, 1.3));
    wagon(ROAD_REACH.bell[1] + 1);
    run(1);
    expect(ear.on).toBe(false);
  });

  it('another wagon, or one seen for the first time, has not rolled', () => {
    const { g, ear, wagon } = stage();
    wagon(3);
    scanRoad(g, ear);
    expect(ear.rolls).toBe(false);
    (caravanRuntime(g).cv as unknown as { slot: number; x: number }).slot = 2;
    caravanRuntime(g).cv!.x += 5;
    scanRoad(g, ear);
    expect(ear.rolls).toBe(false);
  });

  it('a fire by the road crackles once it is lit, from its side, and not when it is only laid', () => {
    const { g, ear, s, run } = stage();
    const camp = { x: g.p.x - 5, y: g.p.y, lit: 0 };
    campRuntime(g).camps.push(camp as never);
    run(20);
    expect([ear.on, s.built]).toEqual([false, false]);
    camp.lit = 1;
    run(60);
    expect(ear.fire.pan).toBeLessThan(-0.2);
    expect(s.played.crackle).toBeGreaterThan(8);
    campRuntime(g).camps.length = 0;
    const had = s.played.crackle;
    run(IDLE_STOP + 4);
    expect([s.played.crackle, s.built]).toEqual([had, false]);
  });

  it('a work is hammered at when something is laid on it, once for each delivery, and only then', () => {
    const { g, ear, s, run } = stage();
    const site = workSites(g.world)[0];
    g.p.x = site.x + 4;
    g.p.y = site.y;
    const kept = JSON.stringify(g.s.works);
    run(60);
    expect(s.played).toEqual({});
    // (looking makes no record)
    expect(JSON.stringify(g.s.works)).toBe(kept);
    g.s.works ??= { laid: {}, marks: {}, mine: {} };
    g.s.works.laid[site.id] = 3;
    run(20);
    expect(s.played).toEqual({ laying: 1 });
    (g.s.works.fit ??= {})[site.id] = 1;
    run(20);
    expect(s.played).toEqual({ laying: 1, fitting: 1 });
    // what was laid while nobody listened, or far away, is not told late
    g.s.works.laid[site.id] = 9;
    forgetRoad(ear);
    run(10);
    g.p.x += 200;
    g.s.works.laid[site.id] = 12;
    run(10);
    g.p.x -= 200;
    run(10);
    expect(s.played).toEqual({ laying: 1, fitting: 1 });
    expect([strokesFor(0), strokesFor(1), strokesFor(500)]).toEqual([0, 2, MOST_STROKES]);
  });

  it('silent below ground, with the sound off, and while a creature gives warning', () => {
    const { g, ear, s, wagon, run } = stage();
    wagon(3);
    run(30, { out: null });
    run(30, { back: true });
    expect(s.played).toEqual({});
    g.delve = {} as never;
    scanRoad(g, ear);
    expect(ear.on).toBe(false);
  });
});

describe('the Kiln with the picture hidden', () => {
  const flask = WARE.ware_flask;

  it('a fire tended from cold to its ring tells each turn once', () => {
    const cues = new KilnCues();
    const told: [string, unknown][] = [];
    const burns = new Set<string | undefined>();
    const k = { w: flask.id, at: 0, h: 66 } as Parameters<typeof fireAt>[0];
    let logs = 0;
    let t = 0;
    for (; t < 900; t++) {
      const f = fireAt(k, flask, 1, t);
      cues.hear(flask.id, f, t, (kind, arg) => told.push([kind, arg]));
      burns.add(burnOf(f));
      if (f.done) break;
      // tended by ear: a log when the last one has fallen and the fire is not above its colour, held off once for the spits
      if (!f.burning && (burnOf(f) === 'low' || burnOf(f) === 'sinking')) {
        Object.assign(k, { at: t, h: f.heat, q: f.held, o: f.off, f: 1 });
        logs++;
      }
    }
    expect(logs).toBeGreaterThan(1);
    expect(told.filter(([x]) => x === 'kilndone')).toHaveLength(1);
    expect(told.at(-1)![0]).toBe('kilndone');
    // (every log but one that still burns at the ring is heard to fall)
    const fell = told.filter(([x]) => x === 'kilnfall').length;
    expect(fell === logs || fell === logs - 1).toBe(true);
    expect(burns).toContain('low');
    expect(burns).toContain('steady');
    expect(burns).toContain('sinking');
  });

  it('each place of the fire by its colour sounds unlike the others', () => {
    const { ctx } = fake();
    const s = new Sfx();
    const said: string[] = [];
    for (const burn of ['low', 'steady', 'sinking', 'climbing', 'high'] as const) {
      const notes: number[] = [];
      const c = Object.assign(Object.create(ctx), {
        state: 'running',
        createOscillator: () => Object.assign(ctx.createOscillator(), { frequency: { setValueAtTime: (v: number) => notes.push(v), exponentialRampToValueAtTime: (v: number) => notes.push(v) } }),
        createBufferSource: () => (notes.push(0), ctx.createBufferSource()),
      });
      Object.assign(s, { ctx: c, master: ctx.createGain() });
      expect(s.kilnFire(150, burn)).toBe(true);
      said.push(notes.join());
    }
    expect(new Set(said).size).toBe(5);
  });

  it('what happened while the window was closed is not told late, but a ware that has rung says so as it opens', () => {
    const cues = new KilnCues();
    const play = vi.fn();
    const fire = (burning: number, done = false) => ({ burning, done, trueFired: true });
    cues.hear('a', fire(3), 0, play);
    cues.hear('a', fire(0), LOOKED_AWAY + 1, play);
    expect(play).not.toHaveBeenCalled();
    cues.hear('a', fire(0, true), 100, play);
    cues.hear('a', fire(0, true), 101, play);
    expect(play.mock.calls).toEqual([['kilndone', true]]);
    cues.hear('', null, 102, play);
    cues.hear('a', fire(4), 103, play);
    // (another ware on the fire)
    cues.hear('b', fire(0), 104, play);
    expect(play).toHaveBeenCalledTimes(1);
  });
});

describe('the sounds asked for and the sounds there are', () => {
  const SRC = join(__dirname, '../src');
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []));
  const words = (arg: string) => [...arg.matchAll(/'([A-Za-z]+)'/g)].map((m) => m[1]);

  it('are the same list, both ways', () => {
    const asked = new Set<string>();
    const passed: string[] = [];
    for (const f of walk(SRC)) {
      if (f.endsWith('sfx.ts')) continue;
      const text = readFileSync(f, 'utf8');
      for (const m of text.matchAll(/emit(?:Near|Seen)?\('sfx',([^;\n]*)/g)) {
        const kind = m[1].split(',')[0].replace(/[^?:]*\?(?!\?)/g, '');
        const said = words(kind);
        said.forEach((k) => asked.add(k));
        // (a kind that is handed on: its callers may only hand on what the type lists)
        if (!said.length) passed.push(`${f.slice(SRC.length + 1).replaceAll('\\', '/')}:${kind.trim()}`);
      }
      // what the page plays of itself
      for (const m of text.matchAll(/\bplay\((b\.[^?]*\?)?\s*('[^;\n]*?)\)/g)) words(m[2].split(', ')[0]).forEach((k) => asked.add(k));
    }
    // (keepingpool.ts: `done(g, site, sfx: 'pickup' | 'rare')`)
    expect(passed).toEqual(['game/keepingpool.ts:sfx)']);
    for (const k of ['accept', 'step', 'ready', 'claim', 'nudge']) asked.add(questCue(k)!);
    asked.add(questCue('ready', WEEK_ID)!);
    expect([...asked].sort()).toEqual([...SFX_KINDS].sort());
  });

  it('every event a sound hangs on reaches the page of a realm', () => {
    const main = readFileSync(join(SRC, 'main.ts'), 'utf8');
    const heard = [...main.matchAll(/g\.on\('(\w+)',[^\n]*\bplay\(/g)].map((m) => m[1]);
    const cues = [...readFileSync(join(SRC, 'audio/questcues.ts'), 'utf8').matchAll(/g\.on\('(\w+)'/g)].map((m) => m[1]);
    expect(heard.sort()).toEqual(['death', 'gold', 'hurt', 'levelup', 'sfx']);
    expect(cues.sort()).toEqual(['bounty', 'quest', 'questRealm']);
    for (const ev of [...heard, ...cues]) expect(FORWARD_EVENTS).toContain(ev);
  });

  it('a page is not troubled by a sound or an event only a later server knows', () => {
    const g = new Game(newGame('Old Page'));
    expect(() => g.emit('an event of tomorrow', 1, 2)).not.toThrow();
    const { ctx } = fake();
    const s = new Sfx();
    Object.assign(s, { ctx: Object.assign(Object.create(ctx), { state: 'running' }), master: ctx.createGain() });
    const before = ctx.nodes;
    for (const k of ['asoundoftomorrow', 'toString', '']) {
      expect(isSfxKind(k)).toBe(false);
      expect(s.play(k as SfxKind)).toBe(false);
    }
    expect(ctx.nodes).toBe(before);
    expect(s.play('click')).toBe(true);
  });
});

describe('the lighter set of a phone', () => {
  it('holds back the least first, and a warning never', () => {
    const { ctx } = fake();
    const c = ctx as unknown as BaseAudioContext;
    const t = new Throng();
    const many = (rank: 'first' | 'near' | 'small', n = 20) => Array.from({ length: n }, () => t.take(c, rank, ctx.currentTime, 1)).filter(Boolean).length;
    expect(many('small', 50)).toBe(50);
    t.lite = true;
    expect(many('small')).toBe(LITE_ROOM.small);
    expect(many('near')).toBe(LITE_ROOM.near - LITE_ROOM.small);
    expect(many('first')).toBe(20);
    expect([many('near'), many('small')]).toEqual([0, 0]);
    ctx.currentTime = 1.1;
    expect(many('small')).toBe(LITE_ROOM.small);
    // (another context, another clock)
    expect(t.take(fake().ctx as unknown as BaseAudioContext, 'small', 0, 1)).toBe(true);
  });

  it('in a crowd that fills it, a creature that gathers itself is still told of, and the crowd gives way', () => {
    throng.lite = true;
    const { ctx, out } = fake();
    const field = new FieldSound() as unknown as { begin(o: unknown, near: boolean): boolean; at(pool: string, s: object, dur: number, kind: string): object | null };
    const spot = { v: 1, hz: 5000, pan: 0 };
    field.begin(out, true);
    const small = new RoadSound() as unknown as typeof field;
    small.begin(out, true);
    for (const pool of ['blow', 'blow', 'blow', 'beast', 'beast']) expect(field.at(pool, spot, 2, 'x')).not.toBeNull();
    expect(small.at('fire', spot, 1, 'x')).toBeNull();
    const m = { id: 1, x: 4, y: 0, dead: false, hp: 5, maxHp: 10, size: 1, target: 'player', def: { shape: 'beast', aggro: 5 }, leapOff: 101.5 };
    const others = [1, 2, 3].map((i) => ({ ...m, id: 1 + i, x: 4 + i }));
    const g = { p: { x: 0, y: 0 }, now: 100, monsters: [m, ...others], actor: { ref: 'player' }, stray() {} } as unknown as Game;
    const w = new Warnings();
    w.update(0.2, g, out);
    expect([w.played.growl, w.busy(ctx.currentTime), w.telling]).toEqual([2, 2, true]);
    // (and what it takes, the rest goes without)
    expect(field.at('work', spot, 1, 'x')).toBeNull();
    // a stroke held back does not keep its channel
    throng.lite = false;
    for (let i = 0; i < 2; i++) expect(small.at('fire', spot, 1, 'x')).not.toBeNull();
  });

  it('through a minute of the thickest fight a phone tells of as many blows as a desktop does, on time, whoever else sounds', () => {
    const fight = (lite: boolean) => {
      throng.lite = lite;
      const held = throng.held;
      const { ctx, out } = fake();
      type Any = { begin(o: unknown, near: boolean): boolean; at(pool: string, s: object, dur: number, kind: string): object | null };
      const field = new FieldSound() as unknown as Any;
      const road = new RoadSound() as unknown as Any;
      const w = new Warnings();
      const spot = { v: 1, hz: 5000, pan: 0 };
      const monsters = [0, 1, 2, 3, 4].map((i) => ({ id: i, x: 3 + i, y: 0, dead: false, hp: 5, maxHp: 10, size: 1, target: i < 3 ? 'player' : 'other', def: { shape: 'beast', aggro: 5 }, leapOff: 0 }));
      const g = { p: { x: 0, y: 0 }, now: 100, monsters, actor: { ref: 'player' }, stray() {} } as unknown as Game;
      const told: number[] = [];
      for (let i = 0; i < 60 * 20; i++) {
        ctx.currentTime = i / 20;
        (g as { now: number }).now = 100 + i / 20;
        field.begin(out, true);
        road.begin(out, true);
        // (each creature gathers itself every 4 seconds, for 1.2: one after another)
        for (const m of monsters) if ((i + 16 * m.id) % 80 === 0) m.leapOff = g.now + 1.2;
        // the crowd asks first, for all it can get
        for (const pool of ['blow', 'beast', 'work']) field.at(pool, spot, 0.6, 'x');
        for (const pool of ['wagon', 'bell', 'fire', 'site']) road.at(pool, spot, 0.8, 'x');
        w.update(0.05, g, out);
        told.push(Object.values(w.played).reduce((a, b) => a + b, 0));
      }
      return { told, held: throng.held - held };
    };
    const desk = fight(false);
    const phone = fight(true);
    expect(phone.held).toBeGreaterThan(100);
    expect(desk.held).toBe(0);
    // (all 45 blows meant for the player; of the 30 meant for others, one at a time: warnings.ts WARN_CAPS)
    expect(desk.told.at(-1)).toBe(60);
    expect(phone.told).toEqual(desk.told);
  });
});
